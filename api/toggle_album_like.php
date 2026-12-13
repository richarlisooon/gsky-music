<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
ensure_album_likes_table($db);

$input = json_decode(file_get_contents('php://input'), true);

if (!$input) {
    die(json_encode(['success' => false, 'error' => 'Invalid JSON input']));
}

$albumId = $input['album_id'] ?? null;
$action  = $input['action'] ?? null;
$userId  = $input['user_id'] ?? null;

if (!$albumId || !$userId) {
    http_response_code(400);
    die(json_encode(['success' => false, 'error' => 'Invalid request']));
}

try {
    $checkUser = $db->prepare("SELECT id FROM users WHERE id = ?");
    $checkUser->bind_param('i', $userId);
    $checkUser->execute();
    if ($checkUser->get_result()->num_rows === 0) {
        http_response_code(401);
        die(json_encode(['success' => false, 'error' => 'User not found']));
    }
    $checkUser->close();

    $checkAlbum = $db->prepare("SELECT id FROM albums WHERE id = ?");
    $checkAlbum->bind_param('i', $albumId);
    $checkAlbum->execute();
    if ($checkAlbum->get_result()->num_rows === 0) {
        http_response_code(404);
        die(json_encode(['success' => false, 'error' => 'Album not found']));
    }
    $checkAlbum->close();

    // Проверяем текущее состояние
    $checkLike = $db->prepare("SELECT id FROM album_likes WHERE user_id = ? AND album_id = ?");
    $checkLike->bind_param('ii', $userId, $albumId);
    $checkLike->execute();
    $isCurrentlyLiked = $checkLike->get_result()->num_rows > 0;
    $checkLike->close();

    // Если action не указан — true toggle
    if (!$action || !in_array($action, ['add', 'remove'])) {
        $action = $isCurrentlyLiked ? 'remove' : 'add';
    }

    if ($action === 'add') {
        if ($isCurrentlyLiked) {
            echo json_encode(['success' => true, 'isLiked' => true]);
            $db->close();
            exit;
        }
        $stmt = $db->prepare("INSERT INTO album_likes (user_id, album_id) VALUES (?, ?)");
        $stmt->bind_param('ii', $userId, $albumId);
        $stmt->execute();
        $stmt->close();
        echo json_encode(['success' => true, 'isLiked' => true]);
    } else {
        $stmt = $db->prepare("DELETE FROM album_likes WHERE user_id = ? AND album_id = ?");
        $stmt->bind_param('ii', $userId, $albumId);
        $stmt->execute();
        $stmt->close();
        echo json_encode(['success' => true, 'isLiked' => false]);
    }
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
?>
