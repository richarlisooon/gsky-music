<?php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit; }

// Подключение к базе данных MySQL
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/achievement_checker.php';
api_headers();

$db = db_connect();
if ($db->connect_error) {
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $db->connect_error]);
    exit;
}

$input = json_decode(file_get_contents('php://input'), true);
$conversation_id = intval($input['conversation_id'] ?? 0);
$sender_id = intval($input['sender_id'] ?? 0);
$text = trim($input['text'] ?? '');
$reply_to_id = isset($input['reply_to_id']) ? intval($input['reply_to_id']) : null;

if (!$conversation_id || !$sender_id || !$text) {
    echo json_encode(['success' => false, 'error' => 'conversation_id, sender_id, text required']);
    $db->close();
    exit;
}

// Ограничение длины
if (mb_strlen($text) > 2000) {
    echo json_encode(['success' => false, 'error' => 'Message too long (max 2000 chars)']);
    $db->close();
    exit;
}

try {
    // Проверяем, что пользователь — участник диалога
    $check = $db->prepare("SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?");
    if (!$check) {
        throw new Exception('Prepare failed: ' . $db->error);
    }
    $check->bind_param('ii', $conversation_id, $sender_id);
    $check->execute();
    $checkResult = $check->get_result();
    if (!$checkResult->fetch_assoc()) {
        echo json_encode(['success' => false, 'error' => 'Access denied']);
        $check->close();
        $db->close();
        exit;
    }
    $check->close();

    // Вставляем сообщение
    $stmt = $db->prepare("INSERT INTO messages (conversation_id, sender_id, text, reply_to_id) VALUES (?, ?, ?, ?)");
    if (!$stmt) {
        throw new Exception('Prepare failed: ' . $db->error);
    }
    $stmt->bind_param('iisi', $conversation_id, $sender_id, $text, $reply_to_id);
    $stmt->execute();
    $message_id = $db->insert_id;
    $stmt->close();

    // Обновляем updated_at диалога
    $updateConv = $db->prepare("UPDATE conversations SET updated_at = NOW() WHERE id = ?");
    if ($updateConv) {
        $updateConv->bind_param('i', $conversation_id);
        $updateConv->execute();
        $updateConv->close();
    }

    // Обновляем last_read_at отправителя
    $updateRead = $db->prepare("UPDATE conversation_members SET last_read_at = NOW() WHERE conversation_id = ? AND user_id = ?");
    if ($updateRead) {
        $updateRead->bind_param('ii', $conversation_id, $sender_id);
        $updateRead->execute();
        $updateRead->close();
    }

    // Получаем полное сообщение для ответа
    $msg = $db->prepare("
        SELECT m.id, m.sender_id, m.text, m.created_at, m.reply_to_id,
               u.username AS sender_name, u.avatar AS sender_avatar,
               r.text AS reply_text, ru.username AS reply_sender_name
        FROM messages m
        INNER JOIN users u ON u.id = m.sender_id
        LEFT JOIN messages r ON r.id = m.reply_to_id
        LEFT JOIN users ru ON ru.id = r.sender_id
        WHERE m.id = ?
    ");
    if (!$msg) {
        throw new Exception('Prepare failed: ' . $db->error);
    }
    $msg->bind_param('i', $message_id);
    $msg->execute();
    $msgResult = $msg->get_result();
    $message = $msgResult->fetch_assoc();
    $msg->close();

    // Проверяем ачивки сразу (в первую очередь секретное "Связь" — сообщение админу)
    check_user_achievements($db, $sender_id);

    echo json_encode(['success' => true, 'message' => $message]);

} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
?>