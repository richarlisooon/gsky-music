<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();

$input    = json_decode(file_get_contents('php://input'), true);
$userId   = isset($input['user_id'])  ? intval($input['user_id'])  : null;
$username = isset($input['username']) ? trim($input['username'])    : null;

if (!$userId) {
    die(json_encode(['success' => false, 'message' => 'user_id required']));
}
if (!$username || mb_strlen($username) < 2) {
    die(json_encode(['success' => false, 'message' => 'Имя должно быть не короче 2 символов']));
}
if (mb_strlen($username) > 32) {
    die(json_encode(['success' => false, 'message' => 'Имя не должно превышать 32 символа']));
}

try {
    // Получаем текущее имя пользователя
    $stmt = $db->prepare('SELECT id, username FROM users WHERE id = ? LIMIT 1');
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $result = $stmt->get_result();
    $user   = $result->fetch_assoc();
    $stmt->close();

    if (!$user) {
        die(json_encode(['success' => false, 'message' => 'Пользователь не найден']));
    }

    $oldUsername = $user['username'];

    // Если имя не изменилось — сразу успех
    if ($oldUsername === $username) {
        die(json_encode(['success' => true, 'username' => $username]));
    }

    // Проверяем уникальность нового имени
    $stmt = $db->prepare('SELECT id FROM users WHERE username = ? AND id != ? LIMIT 1');
    $stmt->bind_param('si', $username, $userId);
    $stmt->execute();
    $stmt->store_result();
    $taken = $stmt->num_rows > 0;
    $stmt->close();

    if ($taken) {
        die(json_encode(['success' => false, 'message' => 'Это имя уже занято']));
    }

    // Транзакция — всё или ничего
    $db->begin_transaction();

    // 1. Обновляем имя пользователя
    $stmt = $db->prepare('UPDATE users SET username = ? WHERE id = ?');
    $stmt->bind_param('si', $username, $userId);
    $stmt->execute();
    $stmt->close();

    // 2. Каскадно переименовываем artist в треках
    $stmt = $db->prepare('UPDATE tracks SET artist = ? WHERE artist = ?');
    $stmt->bind_param('ss', $username, $oldUsername);
    $stmt->execute();
    $stmt->close();

    // 3. Каскадно переименовываем artist в альбомах
    $stmt = $db->prepare('UPDATE albums SET artist = ? WHERE artist = ?');
    $stmt->bind_param('ss', $username, $oldUsername);
    $stmt->execute();
    $stmt->close();

    $db->commit();

    echo json_encode(['success' => true, 'username' => $username]);

} catch (Exception $e) {
    $db->rollback();
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => $e->getMessage()]);
} finally {
    $db->close();
}
?>