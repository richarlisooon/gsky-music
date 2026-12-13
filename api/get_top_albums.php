<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();

if ($db->connect_error) {
    http_response_code(500);
    die(json_encode([
        'success' => false,
        'error'   => 'Database connection failed: ' . $db->connect_error
    ]));
}

try {
    ensure_publish_at_columns($db);
    $limit = isset($_GET['limit']) ? min(500, max(1, (int)$_GET['limit'])) : 5;

    $query = "
        SELECT
            a.id AS album_id,
            a.title AS album_title,
            a.artist AS album_artist,
            IFNULL(AVG(track_avgs.avg_rating), 0) AS averageRating,
            COUNT(DISTINCT t.id) AS trackCount,
            IFNULL(SUM(track_avgs.rating_count), 0) AS ratingCount
        FROM albums a
        LEFT JOIN tracks t ON a.id = t.album_id
        LEFT JOIN (
            SELECT t2.id AS track_id, AVG(ur.rating) AS avg_rating, COUNT(ur.id) AS rating_count
            FROM tracks t2
            JOIN users_rating ur ON t2.audio = ur.song_id
            GROUP BY t2.id
        ) AS track_avgs ON track_avgs.track_id = t.id
        WHERE " . sql_published('a') . "
        GROUP BY a.id
        HAVING trackCount > 3
        ORDER BY averageRating DESC
        LIMIT $limit
    ";

    $result = $db->query($query);

    if (!$result) {
        throw new Exception('Query failed: ' . $db->error);
    }

    $albums = [];
    while ($row = $result->fetch_assoc()) {
        $albums[] = [
            'id'            => (int)$row['album_id'],
            'title'         => $row['album_title'],
            'artist'        => $row['album_artist'],
            'averageRating' => round((float)$row['averageRating'], 1),
            'ratingCount'   => (int)$row['ratingCount'],
            'trackCount'    => (int)$row['trackCount']
        ];
    }

    echo json_encode($albums);

} catch (Exception $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error'   => $e->getMessage()
    ]);
}

$db->close();
?>