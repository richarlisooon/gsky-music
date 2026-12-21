<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
ensure_shop_columns($db);
ensure_rating_history_columns($db);
ensure_publish_at_columns($db);

$userId = isset($_GET['id']) ? intval($_GET['id']) : null;
if (!$userId) {
    die(json_encode(['success' => false, 'error' => 'ID parameter is required']));
}

try {
    // ПОЛЬЗОВАТЕЛЬ
    $stmt = $db->prepare("SELECT id, username, avatar, equipped_frame, equipped_artist_bg, equipped_profile_theme FROM users WHERE id = ?");
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $userResult = $stmt->get_result();
    if ($userResult->num_rows === 0) {
        die(json_encode(['success' => false, 'error' => 'User not found']));
    }
    $userData = $userResult->fetch_assoc();
    $username = $userData['username'];
    $safeUsername = $db->real_escape_string($username);
    $stmt->close();

    // FEAT-ТРЕКИ ПОЛЬЗОВАТЕЛЯ
    $featTrackIds = [];
    if (true) {
        $stmt = $db->prepare("SELECT track_id FROM track_feats WHERE user_id = ?");
        $stmt->bind_param('i', $userId);
        $stmt->execute();
        $rows = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);
        $stmt->close();
        $featTrackIds = array_map('intval', array_column($rows, 'track_id'));
    }
    $hasFeatTracks = !empty($featTrackIds);
    $featIdsStr = $hasFeatTracks ? implode(',', $featTrackIds) : '0';

    // 1. ПРОСЛУШИВАНИЯ — свои + feat-треки (без дублей своих)
    $stmt = $db->prepare("SELECT COALESCE(SUM(play_count),0) AS total FROM tracks WHERE artist = ? AND " . sql_published());
    $stmt->bind_param('s', $username);
    $stmt->execute();
    $totalPlays = (int)$stmt->get_result()->fetch_assoc()['total'];
    $stmt->close();
    if ($hasFeatTracks) {
        $r = $db->query("SELECT COALESCE(SUM(play_count),0) AS total FROM tracks WHERE id IN ($featIdsStr) AND artist != '$safeUsername' AND " . sql_published());
        $totalPlays += (int)$r->fetch_assoc()['total'];
    }

    // 2. КОЛИЧЕСТВО ТРЕКОВ — свои + feat (без дублей)
    $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM tracks WHERE artist = ? AND " . sql_published());
    $stmt->bind_param('s', $username);
    $stmt->execute();
    $ownCount = (int)$stmt->get_result()->fetch_assoc()['cnt'];
    $stmt->close();
    $featOnlyCount = 0;
    if ($hasFeatTracks) {
        $r = $db->query("SELECT COUNT(*) AS cnt FROM tracks WHERE id IN ($featIdsStr) AND artist != '$safeUsername' AND " . sql_published());
        $featOnlyCount = (int)$r->fetch_assoc()['cnt'];
    }

    $userData['tracks_count']  = $ownCount + $featOnlyCount;
    $userData['total_plays']   = $totalPlays;
    $userData['ratings_count'] = 0;
    $userData['avg_rating']    = null;

    // 3. КОЛИЧЕСТВО ОЦЕНОК
    $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM users_rating WHERE user_id = ?");
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $userData['ratings_count'] = (int)$stmt->get_result()->fetch_assoc()['cnt'];
    $stmt->close();

    // 4. СРЕДНЯЯ ОЦЕНКА — свои + feat
    $avgSql = $hasFeatTracks ? "
        SELECT IFNULL(AVG(track_avg),0) AS avg FROM (
            SELECT AVG(ur.rating) AS track_avg
            FROM tracks t JOIN users_rating ur ON t.audio = ur.song_id
            WHERE t.artist = '$safeUsername' GROUP BY t.id
            UNION ALL
            SELECT AVG(ur.rating) AS track_avg
            FROM tracks t JOIN users_rating ur ON t.audio = ur.song_id
            WHERE t.id IN ($featIdsStr) AND t.artist != '$safeUsername' GROUP BY t.id
        ) AS x" : "
        SELECT IFNULL(AVG(track_avg),0) AS avg FROM (
            SELECT AVG(ur.rating) AS track_avg
            FROM tracks t JOIN users_rating ur ON t.audio = ur.song_id
            WHERE t.artist = '$safeUsername' GROUP BY t.id
        ) AS x";
    $avgRes = $db->query($avgSql);
    $avgVal = $avgRes ? (float)$avgRes->fetch_assoc()['avg'] : 0;
    $userData['avg_rating'] = $avgVal > 0 ? round($avgVal, 1) : null;

    // 5. ТОП ТРЕКОВ — свои + feat
    $trackWhere = $hasFeatTracks
        ? "t.artist = '$safeUsername' OR t.id IN ($featIdsStr)"
        : "t.artist = '$safeUsername'";
    $topRes = $db->query("
        SELECT t.id, t.title, t.audio, t.duration, t.play_count, t.artist AS track_artist,
               t.cover AS track_cover, a.cover AS album_cover, a.title AS album_title, a.id AS album_id,
               COALESCE(AVG(ur.rating),0) AS avg_rating, COUNT(ur.id) AS rating_count,
               u.id AS owner_id,
               GROUP_CONCAT(DISTINCT tf.user_id ORDER BY tf.id SEPARATOR ',') AS feat_user_ids
        FROM tracks t
        LEFT JOIN albums a ON t.album_id = a.id
        LEFT JOIN users_rating ur ON ur.song_id = t.audio
        LEFT JOIN users u ON u.username = t.artist
        LEFT JOIN track_feats tf ON tf.track_id = t.id
        WHERE ($trackWhere) AND " . sql_published('t') . "
        GROUP BY t.id, t.title, t.audio, t.duration, t.play_count, t.artist, t.cover, a.cover, a.title, a.id, u.id
        ORDER BY avg_rating DESC, rating_count DESC
    ");
    $userData['top_tracks'] = [];
    if ($topRes) {
        while ($row = $topRes->fetch_assoc()) {
            $userData['top_tracks'][] = [
                'id'           => (int)$row['id'],
                'title'        => $row['title'],
                'audio'        => $row['audio'],
                'duration'     => (int)$row['duration'],
                'play_count'   => (int)$row['play_count'],
                'cover'        => !empty($row['track_cover']) ? $row['track_cover'] : $row['album_cover'],
                'album_title'  => $row['album_title'],
                'album_id'     => (int)$row['album_id'],
                'artist'       => $row['track_artist'],
                'rating'       => round((float)$row['avg_rating'], 1),
                'rating_count' => (int)$row['rating_count'],
                'is_feat'      => ($row['track_artist'] !== $username),
            ];
        }
    }

    // 6. АЛЬБОМЫ (только свои)
    $stmt = $db->prepare("
        SELECT a.id, a.title, a.cover, a.release_date,
               COUNT(DISTINCT t.id) AS track_count,
               COALESCE(AVG(avgs.avg_rating),0) AS avg_rating
        FROM albums a
        LEFT JOIN tracks t ON t.album_id = a.id
        LEFT JOIN (
            SELECT t2.id AS track_id, AVG(ur.rating) AS avg_rating
            FROM tracks t2 JOIN users_rating ur ON t2.audio = ur.song_id
            GROUP BY t2.id
        ) AS avgs ON avgs.track_id = t.id
        WHERE a.artist = ? AND " . sql_published('a') . "
        GROUP BY a.id, a.title, a.cover, a.release_date
        ORDER BY a.release_date DESC, a.id DESC
    ");
    $stmt->bind_param('s', $username);
    $stmt->execute();
    $userData['albums'] = [];
    $result = $stmt->get_result();
    $stmt->close();
    while ($row = $result->fetch_assoc()) {
        $userData['albums'][] = [
            'id'           => (int)$row['id'],
            'title'        => $row['title'],
            'cover'        => $row['cover'],
            'release_date' => $row['release_date'],
            'track_count'  => (int)$row['track_count'],
            'avg_rating'   => round((float)$row['avg_rating'], 1),
        ];
    }

    // 7. ПОСЛЕДНИЕ ОЦЕНКИ
    $stmt = $db->prepare("
        SELECT r.id, t.id AS track_id, r.song_id, r.rating, r.old_rating, r.updated_at, r.created_at,
               t.title AS track_title, t.artist AS track_artist, t.audio,
               t.cover AS own_cover, a.cover AS album_cover, t.duration, t.play_count
        FROM users_rating r
        LEFT JOIN tracks t ON t.audio = r.song_id
        LEFT JOIN albums a ON t.album_id = a.id
        WHERE r.user_id = ?
        ORDER BY COALESCE(r.updated_at, r.created_at) DESC, r.id DESC
    ");
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $userData['ratings'] = [];
    $result = $stmt->get_result();
    $stmt->close();
    while ($row = $result->fetch_assoc()) {
        $oldRating = null;
        if ($row['old_rating'] !== null && (float)$row['old_rating'] !== (float)$row['rating']) {
            $oldRating = round((float)$row['old_rating'], 1);
        }
        $userData['ratings'][] = [
            'id'         => (int)$row['id'],
            'rating'     => (float)$row['rating'],
            'old_rating' => $oldRating,
            'song_id'    => $row['song_id'],
            'track_id'   => isset($row['track_id']) ? (int)$row['track_id'] : null,
            'title'      => $row['track_title'],
            'artist'     => $row['track_artist'],
            'audio'      => $row['audio'],
            'cover'      => !empty($row['own_cover']) ? $row['own_cover'] : $row['album_cover'],
            'duration'   => (int)$row['duration'],
            'play_count' => (int)$row['play_count'],
        ];
    }

    // 8. FEAT-АЛЬБОМЫ (чужие релизы где пользователь на фите в ≥80% треков)
    $userData['feat_albums'] = [];
    if ($hasFeatTracks) {
        $featAlbumRes = $db->query("
            SELECT album_id, album_title, album_cover, album_artist, release_date, total_tracks
            FROM (
                SELECT a.id AS album_id, a.title AS album_title, a.cover AS album_cover,
                       a.artist AS album_artist, a.release_date,
                       COUNT(t.id) AS total_tracks,
                       SUM(CASE WHEN t.id IN ($featIdsStr) THEN 1 ELSE 0 END) AS feat_tracks
                FROM albums a
                INNER JOIN tracks t ON t.album_id = a.id
                WHERE a.artist != '$safeUsername' AND " . sql_published('a') . "
                GROUP BY a.id, a.title, a.cover, a.artist, a.release_date
            ) AS sub
            WHERE total_tracks > 0 AND feat_tracks * 1.0 / total_tracks >= 0.8
            ORDER BY release_date DESC, album_id DESC
        ");
        if ($featAlbumRes) {
            while ($row = $featAlbumRes->fetch_assoc()) {
                $userData['feat_albums'][] = [
                    'id'           => (int)$row['album_id'],
                    'title'        => $row['album_title'],
                    'cover'        => $row['album_cover'],
                    'artist'       => $row['album_artist'],
                    'release_date' => $row['release_date'],
                    'track_count'  => (int)$row['total_tracks'],
                ];
            }
        }
    }

    echo json_encode(['success' => true, 'data' => $userData], JSON_UNESCAPED_UNICODE);

} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage(), 'db_error' => $db->error ?? '']);
}

$db->close();