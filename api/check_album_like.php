<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
ensure_album_likes_table($db);

$albumId = isset($_GET['album_id']) ? intval($_GET['album_id']) : null;
$userId  = isset($_GET['user_id']) ? intval($_GET['user_id']) : null;

if (!$albumId || !$userId) {
    die(json_encode(['success' => false, 'error' => 'Album ID and User ID are required']));
}

try {
    $stmt = $db->prepare("SELECT id FROM album_likes WHERE user_id = ? AND album_id = ?");
    $stmt->bind_param('ii', $userId, $albumId);
    $stmt->execute();
    $result = $stmt->get_result();

    $isLiked = $result->num_rows > 0;

    echo json_encode(['success' => true, 'isLiked' => $isLiked]);

} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
?>
