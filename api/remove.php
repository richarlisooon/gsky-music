<?php
session_start();
header('Content-Type: application/json');

require_once __DIR__ . '/config.php';
$db = db_connect();

if ($db->connect_error) {
    die(json_encode(['success' => false, 'error' => 'Database connection failed']));
}

if (empty($_SESSION['user_id'])) {
    http_response_code(401);
    die(json_encode(['success' => false, 'error' => 'Unauthorized']));
}

$input = json_decode(file_get_contents('php://input'), true);

if (empty($input['track_id'])) {
    die(json_encode(['success' => false, 'error' => 'Track ID is required']));
}

$userId = $_SESSION['user_id'];
$trackId = $input['track_id'];

$stmt = $db->prepare("DELETE FROM favorites WHERE user_id = ? AND track_id = ?");
$stmt->bind_param('ii', $userId, $trackId);

if ($stmt->execute()) {
    echo json_encode(['success' => true]);
} else {
    echo json_encode(['success' => false, 'error' => $db->error]);
}
?>