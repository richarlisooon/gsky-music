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
$partner_id = intval($input['partner_id'] ?? 0);

if (!$user_id || !$partner_id) {
    echo json_encode(['success' => false, 'error' => 'user_id and partner_id required']);
    $db->close();
    exit;
}

if ($user_id === $partner_id) {
    echo json_encode(['success' => false, 'error' => 'Cannot chat with yourself']);
    $db->close();
    exit;
}

try {
    // Ищем существующий приватный диалог между этими юзерами
    $sql = "
        SELECT c.id FROM conversations c
        INNER JOIN conversation_members cm1 ON cm1.conversation_id = c.id AND cm1.user_id = ?
        INNER JOIN conversation_members cm2 ON cm2.conversation_id = c.id AND cm2.user_id = ?
        WHERE c.type = 'private'
        LIMIT 1
    ";
    $stmt = $db->prepare($sql);
    if (!$stmt) {
        throw new Exception('Prepare failed: ' . $db->error);
    }
    $stmt->bind_param('ii', $user_id, $partner_id);
    $stmt->execute();
    $result = $stmt->get_result();
    $existing = $result->fetch_assoc();
    $stmt->close();

    if ($existing) {
        echo json_encode(['success' => true, 'conversation_id' => intval($existing['id']), 'created' => false]);
        $db->close();
        exit;
    }

    // Создаём новый диалог
    $db->begin_transaction();

    $insertConv = $db->prepare("INSERT INTO conversations (type) VALUES ('private')");
    if (!$insertConv) {
        throw new Exception('Prepare failed: ' . $db->error);
    }
    $insertConv->execute();
    $conv_id = $db->insert_id;
    $insertConv->close();

    $insertMember = $db->prepare("INSERT INTO conversation_members (conversation_id, user_id, last_read_at) VALUES (?, ?, NOW())");
    if (!$insertMember) {
        throw new Exception('Prepare failed: ' . $db->error);
    }
    $insertMember->bind_param('ii', $conv_id, $user_id);
    $insertMember->execute();
    $insertMember->bind_param('ii', $conv_id, $partner_id);
    $insertMember->execute();
    $insertMember->close();

    $db->commit();

    echo json_encode(['success' => true, 'conversation_id' => intval($conv_id), 'created' => true]);

} catch (Exception $e) {
    $db->rollback();
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
?>