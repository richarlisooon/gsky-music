<?php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

// Подключение к базе данных MySQL
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
if ($db->connect_error) {
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $db->connect_error]);
    exit;
}

$conversation_id = isset($_GET['conversation_id']) ? intval($_GET['conversation_id']) : 0;
$user_id = isset($_GET['user_id']) ? intval($_GET['user_id']) : 0;
$before_id = isset($_GET['before_id']) ? intval($_GET['before_id']) : 0;
$limit = isset($_GET['limit']) ? min(intval($_GET['limit']), 100) : 50;

if (!$conversation_id || !$user_id) {
    echo json_encode(['success' => false, 'error' => 'conversation_id and user_id required']);
    exit;
}

try {
    // Проверяем, что пользователь — участник диалога
    $check = $db->prepare("SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?");
    if (!$check) {
        throw new Exception('Prepare failed: ' . $db->error);
    }
    $check->bind_param('ii', $conversation_id, $user_id);
    $check->execute();
    $checkResult = $check->get_result();
    if (!$checkResult->fetch_assoc()) {
        echo json_encode(['success' => false, 'error' => 'Access denied']);
        $check->close();
        $db->close();
        exit;
    }
    $check->close();

    // Получаем сообщения
    $sql = "
        SELECT m.id, m.sender_id, m.text, m.created_at, m.reply_to_id,
               u.username AS sender_name, u.avatar AS sender_avatar,
               r.text AS reply_text, ru.username AS reply_sender_name
        FROM messages m
        INNER JOIN users u ON u.id = m.sender_id
        LEFT JOIN messages r ON r.id = m.reply_to_id
        LEFT JOIN users ru ON ru.id = r.sender_id
        WHERE m.conversation_id = ?
    ";
    $params = [$conversation_id];
    $types = 'i';

    if ($before_id > 0) {
        $sql .= " AND m.id < ?";
        $params[] = $before_id;
        $types .= 'i';
    }

    $sql .= " ORDER BY m.id DESC LIMIT ?";
    $params[] = $limit;
    $types .= 'i';

    $stmt = $db->prepare($sql);
    if (!$stmt) {
        throw new Exception('Prepare failed: ' . $db->error);
    }
    
    $stmt->bind_param($types, ...$params);
    $stmt->execute();
    $result = $stmt->get_result();
    $messages = $result->fetch_all(MYSQLI_ASSOC);
    $stmt->close();

    // Переворачиваем, чтобы шли от старых к новым
    $messages = array_reverse($messages);

    // Обновляем last_read_at
    $update = $db->prepare("
        UPDATE conversation_members SET last_read_at = NOW() 
        WHERE conversation_id = ? AND user_id = ?
    ");
    if ($update) {
        $update->bind_param('ii', $conversation_id, $user_id);
        $update->execute();
        $update->close();
    }

    echo json_encode(['success' => true, 'data' => $messages]);

} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
?>