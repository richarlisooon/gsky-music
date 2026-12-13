<?php
require_once __DIR__ . '/config.php';
api_headers();

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

$db = db_connect();

$method = $_SERVER['REQUEST_METHOD'];

// Для GET — читаем из $_GET, для POST — из php://input
if ($method === 'GET') {
    $input = $_GET;
} else {
    $input = json_decode(file_get_contents('php://input'), true) ?? [];
}

// Проверяем, что запрашивающий — администратор
$requesterId = (int)($input['requester_id'] ?? 0);
if (!$requesterId) {
    http_response_code(403);
    echo json_encode(['success' => false, 'error' => 'Необходима авторизация']);
    exit;
}

$roleCheck = $db->prepare("SELECT role FROM users WHERE id = ? LIMIT 1");
$roleCheck->bind_param('i', $requesterId);
$roleCheck->execute();
$requester = $roleCheck->get_result()->fetch_assoc();
$roleCheck->close();

if (!$requester || $requester['role'] !== 'admin') {
    http_response_code(403);
    echo json_encode(['success' => false, 'error' => 'Недостаточно прав']);
    exit;
}

// GET: список пользователей с ролями
if ($method === 'GET') {
    $result = $db->query("SELECT id, username, avatar, role, created_at FROM users ORDER BY id ASC");
    $users = [];
    while ($row = $result->fetch_assoc()) {
        $users[] = [
            'id'         => (int)$row['id'],
            'username'   => $row['username'],
            'avatar'     => $row['avatar'] ?: 'images/default-avatar.png',
            'role'       => $row['role'] ?? 'user',
            'created_at' => $row['created_at'],
        ];
    }
    echo json_encode(['success' => true, 'users' => $users], JSON_UNESCAPED_UNICODE);
    $db->close();
    exit;
}

// POST: изменить роль пользователя
if ($method === 'POST') {
    $targetId = (int)($input['user_id'] ?? 0);
    $newRole  = $input['role'] ?? '';

    if (!$targetId || !in_array($newRole, ['admin', 'unlimited', 'user'], true)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Неверные параметры']);
        $db->close();
        exit;
    }

    if ($targetId === $requesterId) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Нельзя изменить собственную роль']);
        $db->close();
        exit;
    }

    $stmt = $db->prepare("UPDATE users SET role = ? WHERE id = ?");
    $stmt->bind_param('si', $newRole, $targetId);
    $stmt->execute();
    $stmt->close();

    echo json_encode(['success' => true, 'message' => 'Роль обновлена'], JSON_UNESCAPED_UNICODE);
    $db->close();
    exit;
}

http_response_code(405);
echo json_encode(['success' => false, 'error' => 'Method not allowed']);
$db->close();