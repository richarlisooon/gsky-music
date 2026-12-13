<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();

if ($db->connect_error) {
    echo json_encode(['success' => false, 'error' => 'Database connection failed']);
    exit;
}

$input = json_decode(file_get_contents('php://input'), true);
$message_id = intval($input['message_id'] ?? 0);
$user_id    = intval($input['user_id'] ?? 0);

if (!$message_id || !$user_id) {
    echo json_encode(['success' => false, 'error' => 'message_id and user_id required']);
    $db->close();
    exit;
}

try {
    // Проверяем что сообщение принадлежит этому пользователю
    $check = $db->prepare("SELECT id FROM messages WHERE id = ? AND sender_id = ?");
    $check->bind_param('ii', $message_id, $user_id);
    $check->execute();
    if (!$check->get_result()->fetch_assoc()) {
        echo json_encode(['success' => false, 'error' => 'Access denied']);
        $check->close();
        $db->close();
        exit;
    }
    $check->close();

    // Удаляем
    $stmt = $db->prepare("DELETE FROM messages WHERE id = ? AND sender_id = ?");
    $stmt->bind_param('ii', $message_id, $user_id);
    $stmt->execute();
    $stmt->close();

    echo json_encode(['success' => true]);

} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
?>
