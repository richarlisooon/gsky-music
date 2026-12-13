<?php
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/db.php';

$user_id = isset($_GET['user_id']) ? intval($_GET['user_id']) : 0;

if (!$user_id) {
    echo json_encode(['success' => false, 'error' => 'user_id required']);
    exit;
}

try {
    // Находим общий чат (первый group-чат)
    $stmt = $pdo->prepare("SELECT id, name FROM conversations WHERE type = 'group' ORDER BY id ASC LIMIT 1");
    $stmt->execute();
    $groupChat = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$groupChat) {
        // Создаём если не существует
        $pdo->prepare("INSERT INTO conversations (type, name) VALUES ('group', 'Общий чат')")->execute();
        $groupChat = ['id' => $pdo->lastInsertId(), 'name' => 'Общий чат'];
    }

    // Добавляем пользователя если ещё не участник
    $check = $pdo->prepare("SELECT id FROM conversation_members WHERE conversation_id = ? AND user_id = ?");
    $check->execute([$groupChat['id'], $user_id]);

    if (!$check->fetch()) {
        $pdo->prepare("INSERT INTO conversation_members (conversation_id, user_id, last_read_at) VALUES (?, ?, NOW())")
            ->execute([$groupChat['id'], $user_id]);
    }

    echo json_encode([
        'success' => true,
        'conversation_id' => intval($groupChat['id']),
        'name' => $groupChat['name']
    ]);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
