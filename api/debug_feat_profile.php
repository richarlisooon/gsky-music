<?php
header('Content-Type: application/json');

require_once __DIR__ . '/config.php';
$db = db_connect();
if ($db->connect_error) die(json_encode(['error' => 'DB fail']));
$db->set_charset('utf8mb4');

$userId = isset($_GET['id']) ? intval($_GET['id']) : 55;

// 1. Пользователь
$r = $db->query("SELECT id, username FROM users WHERE id = $userId");
$user = $r->fetch_assoc();
$username = $user['username'];
$safe = $db->real_escape_string($username);

$out = ['user' => $user];

// 2. Feat треки
$tableCheck = $db->query("SHOW TABLES LIKE 'track_feats'");
$out['track_feats_table_exists'] = $tableCheck->num_rows > 0;

$r = $db->query("SELECT * FROM track_feats WHERE user_id = $userId");
$out['track_feats_rows'] = $r->fetch_all(MYSQLI_ASSOC);

$featIds = array_column($out['track_feats_rows'], 'track_id');
$out['feat_track_ids'] = $featIds;

if (empty($featIds)) {
    $out['result'] = 'NO FEAT TRACKS - feat_albums will be empty';
    echo json_encode($out, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
    exit;
}

$idsStr = implode(',', array_map('intval', $featIds));

// 3. Сырой SQL без фильтра 0.8 — все альбомы с соотношением
$r = $db->query("
    SELECT album_id, album_title, album_artist, total_tracks, feat_tracks,
           ROUND(feat_tracks * 1.0 / total_tracks, 2) AS ratio
    FROM (
        SELECT a.id AS album_id, a.title AS album_title, a.artist AS album_artist,
               COUNT(t.id) AS total_tracks,
               SUM(CASE WHEN t.id IN ($idsStr) THEN 1 ELSE 0 END) AS feat_tracks
        FROM albums a
        INNER JOIN tracks t ON t.album_id = a.id
        WHERE a.artist != '$safe'
        GROUP BY a.id, a.title, a.artist
    ) AS sub
    WHERE total_tracks > 0
    ORDER BY ratio DESC
    LIMIT 10
");
$out['all_albums_with_ratio'] = $r ? $r->fetch_all(MYSQLI_ASSOC) : $db->error;

// 4. С фильтром 0.8
$r = $db->query("
    SELECT album_id, album_title, album_artist, total_tracks, feat_tracks,
           ROUND(feat_tracks * 1.0 / total_tracks, 2) AS ratio
    FROM (
        SELECT a.id AS album_id, a.title AS album_title, a.artist AS album_artist,
               COUNT(t.id) AS total_tracks,
               SUM(CASE WHEN t.id IN ($idsStr) THEN 1 ELSE 0 END) AS feat_tracks
        FROM albums a
        INNER JOIN tracks t ON t.album_id = a.id
        WHERE a.artist != '$safe'
        GROUP BY a.id, a.title, a.artist
    ) AS sub
    WHERE total_tracks > 0 AND feat_tracks * 1.0 / total_tracks >= 0.8
");
$out['feat_albums_filtered'] = $r ? $r->fetch_all(MYSQLI_ASSOC) : $db->error;

// 5. Симулируем полный get_user_profile для feat_albums
$stmt = $db->prepare("SELECT track_id FROM track_feats WHERE user_id = ?");
$stmt->bind_param('i', $userId);
$stmt->execute();
$rows = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);
$stmt->close();
$featTrackIds = array_map('intval', array_column($rows, 'track_id'));
$hasFeatTracks = !empty($featTrackIds);
$featIdsStr2 = $hasFeatTracks ? implode(',', $featTrackIds) : '0';

$out['hasFeatTracks'] = $hasFeatTracks;
$out['featIdsStr'] = $featIdsStr2;

if ($hasFeatTracks) {
    $featAlbumRes = $db->query("
        SELECT album_id, album_title, album_cover, album_artist, release_date, total_tracks
        FROM (
            SELECT a.id AS album_id, a.title AS album_title, a.cover AS album_cover,
                   a.artist AS album_artist, a.release_date,
                   COUNT(t.id) AS total_tracks,
                   SUM(CASE WHEN t.id IN ($featIdsStr2) THEN 1 ELSE 0 END) AS feat_tracks
            FROM albums a
            INNER JOIN tracks t ON t.album_id = a.id
            WHERE a.artist != '$safe'
            GROUP BY a.id, a.title, a.cover, a.artist, a.release_date
        ) AS sub
        WHERE total_tracks > 0 AND feat_tracks * 1.0 / total_tracks >= 0.8
        ORDER BY release_date DESC, album_id DESC
    ");
    $out['feat_albums_from_profile_logic'] = $featAlbumRes ? $featAlbumRes->fetch_all(MYSQLI_ASSOC) : $db->error;
}

echo json_encode($out, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
$db->close();
?>