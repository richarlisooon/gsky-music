<?php
require_once __DIR__ . '/config.php';
api_headers();

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

$db = db_connect();

$input = json_decode(file_get_contents('php://input'), true);

if (!is_array($input)) {
    echo json_encode(['success' => false, 'error' => 'Invalid JSON received'], JSON_UNESCAPED_UNICODE);
    exit;
}

$username = trim($input['username'] ?? '');
$password = $input['password'] ?? '';
$confirmPassword = $input['confirm_password'] ?? $password;

if (strlen($username) < 3) {
    echo json_encode(['success' => false, 'error' => 'Username must be at least 3 characters'], JSON_UNESCAPED_UNICODE);
    exit;
}

if (strlen($password) < 6) {
    echo json_encode(['success' => false, 'error' => 'Password must be at least 6 characters'], JSON_UNESCAPED_UNICODE);
    exit;
}
if ($password !== $confirmPassword) {
    echo json_encode(['success' => false, 'error' => 'Passwords do not match'], JSON_UNESCAPED_UNICODE);
    exit;
}

$check = $db->prepare("SELECT id FROM users WHERE username = ? LIMIT 1");
$check->bind_param('s', $username);
$check->execute();
$check->store_result();
if ($check->num_rows > 0) {
    $check->close();
    echo json_encode(['success' => false, 'error' => 'Username already exists'], JSON_UNESCAPED_UNICODE);
    exit;
}
$check->close();

$passwordHash = password_hash($password, PASSWORD_DEFAULT);

// Новые пользователи получают роль 'user' по умолчанию
$stmt = $db->prepare("INSERT INTO users (username, password, created_at, is_entered, role) VALUES (?, ?, NOW(), 1, 'user')");
$stmt->bind_param('ss', $username, $passwordHash);
if (!$stmt->execute()) {
    echo json_encode(['success' => false, 'error' => 'Registration failed: ' . $stmt->error], JSON_UNESCAPED_UNICODE);
    $stmt->close();
    $db->close();
    exit;
}
$userId = $stmt->insert_id;
$stmt->close();

$sel = $db->prepare("SELECT id, username, avatar, role FROM users WHERE id = ? LIMIT 1");
$sel->bind_param('i', $userId);
$sel->execute();
$user = $sel->get_result()->fetch_assoc();
$sel->close();
$db->close();

session_start(['cookie_httponly'=>true, 'cookie_samesite'=>'Lax', 'use_strict_mode'=>true]);
session_regenerate_id(true);
$_SESSION['user_id'] = (int)$user['id'];
session_write_close();

echo json_encode([
    'success' => true,
    'message' => 'Registration successful',
    'user'    => [
        'id'       => (int)$user['id'],
        'username' => $user['username'],
        'avatar'   => $user['avatar'] ?? 'images/default-avatar.png',
        'role'     => $user['role'] ?? 'user',
    ],
], JSON_UNESCAPED_UNICODE);
