<?php
require_once __DIR__ . '/config.php';
api_headers();

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

$db = db_connect();

$input = json_decode(file_get_contents('php://input'), true);

if (empty($input['username']) || empty($input['password'])) {
    echo json_encode(['success' => false, 'error' => 'Username and password are required']);
    exit;
}

$stmt = $db->prepare("SELECT id, username, password, avatar, role FROM users WHERE username = ? LIMIT 1");
$stmt->bind_param('s', $input['username']);
$stmt->execute();
$user = $stmt->get_result()->fetch_assoc();
$stmt->close();

if (!$user) {
    echo json_encode(['success' => false, 'error' => 'Invalid username or password']);
    exit;
}

if (!password_verify($input['password'], $user['password'])) {
    echo json_encode(['success' => false, 'error' => 'Invalid username or password']);
    exit;
}

// Обновляем статус входа
$upd = $db->prepare("UPDATE users SET is_entered = 1 WHERE id = ?");
$upd->bind_param('i', $user['id']);
$upd->execute();
$upd->close();
$db->close();

session_start(['cookie_httponly'=>true, 'cookie_samesite'=>'Lax', 'use_strict_mode'=>true]);
session_regenerate_id(true);
$_SESSION['user_id'] = (int)$user['id'];
session_write_close();

echo json_encode([
    'success' => true,
    'user' => [
        'id'       => (int)$user['id'],
        'username' => $user['username'],
        'avatar'   => $user['avatar'] ?? 'images/default-avatar.png',
        'role'     => $user['role'] ?? 'user',
    ],
], JSON_UNESCAPED_UNICODE);
