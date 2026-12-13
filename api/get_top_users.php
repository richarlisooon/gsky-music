<?php
require_once __DIR__ . '/config.php';
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

$db = db_connect();
if ($db->connect_error) {
    http_response_code(500);
    die(json_encode(['success' => false, 'error' => 'Database connection failed: ' . $db->connect_error]));
}
$db->set_charset('utf8mb4');
ensure_publish_at_columns($db);

try {
    $hasFeatTable = $db->query("SHOW TABLES LIKE 'track_feats'")->num_rows > 0;

    if ($hasFeatTable) {
        $sql = "
            SELECT
                u.id,
                u.username,
                u.avatar,
                COUNT(DISTINCT all_tracks.track_id) AS songs_count,
                IFNULL(AVG(track_avgs.avg_rating), 0) AS avg_rating
            FROM users u
            LEFT JOIN (
                SELECT u2.id AS user_id, t.id AS track_id
                FROM users u2
                JOIN tracks t ON t.artist = u2.username AND " . sql_published('t') . "
                UNION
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
            WHERE u.username IS NOT NULL AND u.username != ''
            GROUP BY u.id
            HAVING songs_count > 0
            ORDER BY avg_rating DESC
            LIMIT 5
        ";
    } else {
        $sql = "
            SELECT
                u.id,
                u.username,
                u.avatar,
                COUNT(DISTINCT t.id) AS songs_count,
                IFNULL(AVG(track_avgs.avg_rating), 0) AS avg_rating
            FROM users u
            LEFT JOIN tracks t ON u.username = t.artist AND " . sql_published('t') . "
            LEFT JOIN (
                SELECT t2.id AS track_id, AVG(ur.rating) AS avg_rating
                FROM tracks t2
                JOIN users_rating ur ON t2.audio = ur.song_id
                GROUP BY t2.id
            ) AS track_avgs ON track_avgs.track_id = t.id
            WHERE u.username IS NOT NULL AND u.username != ''
            GROUP BY u.id
            HAVING songs_count > 0
            ORDER BY avg_rating DESC
            LIMIT 5
        ";
    }

    $result = $db->query($sql);
    if (!$result) throw new Exception('Query failed: ' . $db->error);

    $users = [];
    while ($row = $result->fetch_assoc()) {
        $users[] = [
            'id'          => (int)$row['id'],
            'username'    => $row['username'],
            'avatar'      => !empty($row['avatar']) ? $row['avatar'] : 'images/default-avatar.png',
            'songs_count' => (int)$row['songs_count'],
            'avg_rating'  => round((float)$row['avg_rating'], 1),
        ];
    }

    echo json_encode(['success' => true, 'data' => $users, 'count' => count($users)]);

} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
