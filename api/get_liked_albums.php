<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
ensure_album_likes_table($db);
ensure_publish_at_columns($db);

$userId = isset($_GET['user_id']) ? intval($_GET['user_id']) : null;

if (!$userId) {
    http_response_code(400);
    die(json_encode(['success' => false, 'error' => 'User ID is required']));
}

try {
    $query = "SELECT
            a.id,
            a.title,
            a.artist,
            a.cover,
            a.release_date,
            COUNT(t.id) as track_count,
            MAX(al.created_at) as liked_at
          FROM album_likes al
          INNER JOIN albums a ON a.id = al.album_id
          LEFT JOIN tracks t ON a.id = t.album_id
          WHERE al.user_id = ?
            AND " . sql_published('a') . "
          GROUP BY a.id, a.title, a.artist, a.cover, a.release_date
          ORDER BY liked_at DESC";

    $stmt = $db->prepare($query);
    if (!$stmt) {
        throw new Exception('Prepare failed: ' . $db->error);
    }
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $result = $stmt->get_result();
    if ($result === false) {
        throw new Exception('Query failed: ' . $db->error);
    }

    $albums = [];
    while ($album = $result->fetch_assoc()) {
        $albums[] = [
            'id'           => (int)$album['id'],
            'title'        => $album['title'],
            'artist'       => $album['artist'],
            'cover'        => $album['cover'],
            'release_date' => $album['release_date'],
            'trackCount'   => (int)$album['track_count'],
            'likedAt'      => $album['liked_at'],
        ];
    }
    $stmt->close();

    echo json_encode(['success' => true, 'data' => $albums]);

} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
?>
