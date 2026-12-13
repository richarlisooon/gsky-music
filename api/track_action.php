<?php
header('Content-Type: application/json');
require_once '../config.php';

$data = json_decode(file_get_contents('php://input'), true);

if (!$data || !isset($data['user_id']) || !isset($data['track_id']) || !isset($data['action'])) {
    echo json_encode(['success' => false, 'error' => 'Invalid data']);
    exit;
}

$db = new mysqli(DB_HOST, DB_USER, DB_PASS, DB_NAME);

if ($db->connect_error) {
    echo json_encode(['success' => false, 'error' => 'DB connection failed']);
    exit;
}

// Вставляем действие пользователя
$stmt = $db->prepare("INSERT INTO user_preferences (user_id, track_id, action, weight, created_at) VALUES (?, ?, ?, 1.0, NOW())");
$stmt->bind_param('iis', $data['user_id'], $data['track_id'], $data['action']);

if ($stmt->execute()) {
    echo json_encode(['success' => true]);
} else {
    echo json_encode(['success' => false, 'error' => $db->error]);
}

$db->close();
?>