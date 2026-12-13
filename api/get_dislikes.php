<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
// CREATE TABLE выполняется один раз при деплое (см. create_indexes.sql)
$userId = isset($_GET['user_id']) ? (int)$_GET['user_id'] : 0;

if (!$userId) {
    http_response_code(400);
    die(json_encode(['success' => false, 'error' => 'user_id is required']));
}

try {
    $stmt = $db->prepare('SELECT track_audio FROM track_dislikes WHERE user_id = ?');
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $result = $stmt->get_result();

    $dislikes = [];
    while ($row = $result->fetch_assoc()) {
        $dislikes[] = $row['track_audio'];
    }
    $stmt->close();

    echo json_encode(['success' => true, 'dislikes' => $dislikes]);

} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
?>