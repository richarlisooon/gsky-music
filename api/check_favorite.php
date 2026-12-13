<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();

$trackId = isset($_GET['track_id']) ? intval($_GET['track_id']) : null;
$userId = isset($_GET['user_id']) ? intval($_GET['user_id']) : null;

if (!$trackId || !$userId) {
    die(json_encode(['success' => false, 'error' => 'Track ID and User ID are required']));
}

try {
    $stmt = $db->prepare("SELECT id FROM favorites WHERE user_id = ? AND track_id = ?");
    $stmt->bind_param('ii', $userId, $trackId);
    $stmt->execute();
    $result = $stmt->get_result();
    
    $isFavorite = $result->num_rows > 0;
    
    echo json_encode(['success' => true, 'isFavorite' => $isFavorite]);
    
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
?>