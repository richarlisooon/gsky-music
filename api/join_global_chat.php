<?php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit; }

// Подключение к базе данных MySQL
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
if ($db->connect_error) {
    echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $db->connect_error]);
    exit;
}

$input = json_decode(file_get_contents('php://input'), true);
$user_id = intval($input['user_id'] ?? 0);

if (!$user_id) {
    echo json_encode(['success' => false, 'error' => 'user_id required']);
    $db->close();
    exit;
}

try {
    // Находим общий чат (первый групповой)
    $stmt = $db->prepare("SELECT id FROM conversations WHERE type = 'group' ORDER BY id ASC LIMIT 1");
    if (!$stmt) {
        throw new Exception('Prepare failed: ' . $db->error);
    }
    $stmt->execute();
    $result = $stmt->get_result();
    $chat = $result->fetch_assoc();
    $stmt->close();

    if (!$chat) {
        // Создаём общий чат если не существует
        $stmt = $db->prepare("INSERT INTO conversations (type, name) VALUES ('group', 'Общий чат')");
        if (!$stmt) {
            throw new Exception('Prepare failed: ' . $db->error);
        }
        $stmt->execute();
        $chat_id = $db->insert_id;
        $stmt->close();
    } else {
        $chat_id = $chat['id'];
    }

    // Добавляем пользователя если не участник
    $check = $db->prepare("SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?");
    if (!$check) {
        throw new Exception('Prepare failed: ' . $db->error);
    }
    $check->bind_param('ii', $chat_id, $user_id);
    $check->execute();
    $checkResult = $check->get_result();
    
    if (!$checkResult->fetch_assoc()) {
        $check->close();
        $insert = $db->prepare("INSERT INTO conversation_members (conversation_id, user_id, last_read_at) VALUES (?, ?, NOW())");
        if (!$insert) {
            throw new Exception('Prepare failed: ' . $db->error);
        }
        $insert->bind_param('ii', $chat_id, $user_id);
        $insert->execute();
        $insert->close();
    } else {
        $check->close();
    }

    echo json_encode(['success' => true, 'conversation_id' => intval($chat_id)]);

} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
?>