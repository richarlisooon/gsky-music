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

$user_id = isset($_GET['user_id']) ? intval($_GET['user_id']) : 0;

if (!$user_id) {
    echo json_encode(['success' => false, 'error' => 'user_id is required']);
    exit;
}

try {
    // Получаем все диалоги пользователя с последним сообщением и непрочитанными
    $sql = "
        SELECT 
            c.id,
            c.type,
            c.name,
            c.updated_at,
            cm.last_read_at,
            m.text AS last_message,
            m.created_at AS last_message_at,
            m.sender_id AS last_sender_id,
            u_sender.username AS last_sender_name,
            (
                SELECT COUNT(*) 
                FROM messages m2 
                WHERE m2.conversation_id = c.id 
                  AND cm.last_read_at IS NOT NULL
                  AND m2.created_at > cm.last_read_at
                  AND m2.sender_id != ?
            ) AS unread_count
        FROM conversations c
        INNER JOIN conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = ?
        LEFT JOIN messages m ON m.id = (
            SELECT MAX(m3.id) FROM messages m3 WHERE m3.conversation_id = c.id
        )
        LEFT JOIN users u_sender ON u_sender.id = m.sender_id
        ORDER BY COALESCE(m.created_at, c.created_at) DESC
    ";

    $stmt = $db->prepare($sql);
    if (!$stmt) {
        throw new Exception('Prepare failed: ' . $db->error);
    }
    
    $stmt->bind_param('ii', $user_id, $user_id);
    $stmt->execute();
    $result = $stmt->get_result();
    $conversations = $result->fetch_all(MYSQLI_ASSOC);
    $stmt->close();

    // Для личных чатов — подтягиваем данные собеседника
    foreach ($conversations as &$conv) {
        if ($conv['type'] === 'private') {
            $stmt2 = $db->prepare("
                SELECT u.id, u.username, u.avatar 
                FROM conversation_members cm 
                INNER JOIN users u ON u.id = cm.user_id 
                WHERE cm.conversation_id = ? AND cm.user_id != ?
                LIMIT 1
            ");
            if ($stmt2) {
                $stmt2->bind_param('ii', $conv['id'], $user_id);
                $stmt2->execute();
                $result2 = $stmt2->get_result();
                $partner = $result2->fetch_assoc();
                $conv['partner'] = $partner ?: null;
                $stmt2->close();
            }
        }
    }

    echo json_encode(['success' => true, 'data' => $conversations]);

} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
?>