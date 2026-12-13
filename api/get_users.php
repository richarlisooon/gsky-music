<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
ensure_shop_columns($db);
ensure_publish_at_columns($db);

try {
    // Проверяем наличие таблицы track_feats
    $hasFeatTable = $db->query("SHOW TABLES LIKE 'track_feats'")->num_rows > 0;

    if ($hasFeatTable) {
        // Считаем треки и рейтинг с учётом feat-треков
        $query = "
            SELECT
                u.id,
                u.username,
                u.avatar,
                u.created_at,
                u.equipped_frame,
                u.equipped_artist_bg,
                u.equipped_nick_color,
                EXISTS(SELECT 1 FROM user_achievements ua WHERE ua.user_id=u.id AND ua.achievement_key='bb_architect') AS blockblast_skin_unlocked,
                COUNT(DISTINCT all_tracks.track_id) AS songs_count,
                IFNULL(AVG(track_avgs.avg_rating), 0) AS avg_rating,
                IFNULL(SUM(track_plays.play_count), 0) AS total_plays
            FROM users u
            LEFT JOIN (
                -- свои треки
                SELECT u2.id AS user_id, t.id AS track_id
                FROM users u2
                JOIN tracks t ON t.artist = u2.username AND " . sql_published('t') . "
                UNION
                -- feat-треки (только чужие)
                SELECT tf.user_id, tf.track_id
                FROM track_feats tf
                JOIN tracks t ON t.id = tf.track_id AND " . sql_published('t') . "
                JOIN users u3 ON u3.id = tf.user_id
                WHERE t.artist != u3.username
            ) AS all_tracks ON all_tracks.user_id = u.id
            LEFT JOIN (
                SELECT t2.id AS track_id, AVG(ur.rating) AS avg_rating
                FROM tracks t2
                JOIN users_rating ur ON t2.audio = ur.song_id
                GROUP BY t2.id
            ) AS track_avgs ON track_avgs.track_id = all_tracks.track_id
            LEFT JOIN tracks track_plays ON track_plays.id = all_tracks.track_id
            GROUP BY u.id
            ORDER BY avg_rating DESC
        ";
    } else {
        $query = "
            SELECT
                u.id,
                u.username,
                u.avatar,
                u.created_at,
                u.equipped_frame,
                u.equipped_artist_bg,
                u.equipped_nick_color,
                EXISTS(SELECT 1 FROM user_achievements ua WHERE ua.user_id=u.id AND ua.achievement_key='bb_architect') AS blockblast_skin_unlocked,
                AVG(track_avgs.avg_rating) AS avg_rating,
                COUNT(DISTINCT t.id) AS songs_count,
                IFNULL(SUM(t.play_count), 0) AS total_plays
            FROM users u
            LEFT JOIN tracks t ON u.username = t.artist AND " . sql_published('t') . "
            LEFT JOIN (
                SELECT t2.id AS track_id, AVG(ur.rating) AS avg_rating
                FROM tracks t2
                JOIN users_rating ur ON t2.audio = ur.song_id
                GROUP BY t2.id
            ) AS track_avgs ON track_avgs.track_id = t.id
            GROUP BY u.id
            ORDER BY avg_rating DESC
        ";
    }

    $result = $db->query($query);
    if (!$result) throw new Exception("Query failed: " . $db->error);

    $users = [];
    while ($row = $result->fetch_assoc()) {
        $users[] = [
            'id'                 => (int)$row['id'],
            'username'           => $row['username'],
            'avatar'             => $row['avatar'] ?: 'images/default-avatar.png',
            'avg_rating'         => round((float)$row['avg_rating'], 1),
            'songs_count'        => (int)$row['songs_count'],
            'total_plays'        => (int)$row['total_plays'],
            'created_at'         => $row['created_at'],
            'equipped_frame'     => $row['equipped_frame'] ?? null,
            'equipped_artist_bg' => $row['equipped_artist_bg'] ?? null,
            'equipped_nick_color' => $row['equipped_nick_color'] ?? null,
            'blockblast_skin_unlocked' => !empty($row['blockblast_skin_unlocked']),
        ];
    }

    echo json_encode(['success' => true, 'data' => $users]);

} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();