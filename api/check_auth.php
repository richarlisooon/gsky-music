<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();

$input = json_decode(file_get_contents('php://input'), true);

if (empty($input['id'])) {
    echo json_encode(['success' => false, 'error' => 'User ID is required']);
    exit;
}

try {
    $stmt = $db->prepare("
        SELECT id, username, avatar, created_at, is_entered, role
        FROM users
        WHERE id = ? AND is_entered = 1
        LIMIT 1
    ");
    $stmt->bind_param('i', $input['id']);
    $stmt->execute();
    $user = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    if ($user) {
        echo json_encode([
            'success' => true,
            'user' => [
                'id'         => (int)$user['id'],
                'username'   => $user['username'],
                'avatar'     => $user['avatar'] ?: 'images/default-avatar.png',
                'is_entered' => (bool)$user['is_entered'],
                'created_at' => $user['created_at'],
                'role'       => $user['role'] ?? 'user',
            ],
        ], JSON_UNESCAPED_UNICODE);
    } else {
        echo json_encode(['success' => false, 'error' => 'User not found or not authorized']);
    }
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
} finally {
    $db->close();
}
