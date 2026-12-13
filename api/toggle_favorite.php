<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/achievement_checker.php';
api_headers();

$db = db_connect();

$input = json_decode(file_get_contents('php://input'), true);

if (!$input) {
    die(json_encode(['success' => false, 'error' => 'Invalid JSON input']));
}

$trackId = $input['track_id'] ?? null;
$action = $input['action'] ?? null;
$userId = $input['user_id'] ?? null;

if (!$trackId || !$userId) {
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

    // Проверяем текущее состояние
    $checkFav = $db->prepare("SELECT id FROM favorites WHERE user_id = ? AND track_id = ?");
    $checkFav->bind_param('ii', $userId, $trackId);
    $checkFav->execute();
    $isCurrentlyFavorite = $checkFav->get_result()->num_rows > 0;
    $checkFav->close();

    // Если action не указан — true toggle
    if (!$action || !in_array($action, ['add', 'remove'])) {
        $action = $isCurrentlyFavorite ? 'remove' : 'add';
    }

    if ($action === 'add') {
        if ($isCurrentlyFavorite) {
            echo json_encode(['success' => true, 'isFavorite' => true]);
            $db->close();
            exit;
        }
        $stmt = $db->prepare("INSERT INTO favorites (user_id, track_id) VALUES (?, ?)");
        $stmt->bind_param('ii', $userId, $trackId);
        $stmt->execute();
        $stmt->close();
        // Синхронизируем с плейлистом "Любимые треки"
        $favPl = $db->query("SELECT id FROM playlists WHERE user_id=$userId AND is_favorite=1 LIMIT 1");
        if ($favPl && $row = $favPl->fetch_assoc()) {
            $plId = (int)$row['id'];
            $db->query("INSERT IGNORE INTO playlist_tracks (playlist_id, track_id) VALUES ($plId, $trackId)");
        }

        // Проверяем ачивки сразу (в первую очередь секретное "Меломан")
        check_user_achievements($db, (int)$userId);

        echo json_encode(['success' => true, 'isFavorite' => true]);
    } else {
        $stmt = $db->prepare("DELETE FROM favorites WHERE user_id = ? AND track_id = ?");
        $stmt->bind_param('ii', $userId, $trackId);
        $stmt->execute();
        $stmt->close();
        // Синхронизируем с плейлистом "Любимые треки"
        $favPl = $db->query("SELECT id FROM playlists WHERE user_id=$userId AND is_favorite=1 LIMIT 1");
        if ($favPl && $row = $favPl->fetch_assoc()) {
            $plId = (int)$row['id'];
            $db->query("DELETE FROM playlist_tracks WHERE playlist_id=$plId AND track_id=$trackId");
        }
        echo json_encode(['success' => true, 'isFavorite' => false]);
    }
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
?>
