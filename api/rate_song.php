<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/achievement_checker.php';
require_once __DIR__ . '/achievement_charts.php';
api_headers();

// display_errors должен быть OFF в production — убрано намеренно
// error_reporting и display_errors управляются через php.ini

$db = db_connect();
ensure_rating_history_columns($db);

// Получение данных
$json = file_get_contents('php://input');
$data = json_decode($json, true);

if (json_last_error() !== JSON_ERROR_NONE) {
    http_response_code(400);
    die(json_encode(['success' => false, 'error' => 'Invalid JSON data']));
}

// Проверка полей
$requiredFields = ['audio', 'rating', 'title', 'artist', 'username', 'user_id'];
foreach ($requiredFields as $field) {
    if (!isset($data[$field])) {
        http_response_code(400);
        die(json_encode(['success' => false, 'error' => "Missing required field: $field"]));
    }
}

// Подготовка данных
$userId = (int)$data['user_id'];
$username = $db->real_escape_string($data['username']);
$songId = $db->real_escape_string($data['audio']);
$rating = (float)$data['rating'];
$title = $db->real_escape_string($data['title']);
$artist = $db->real_escape_string($data['artist']);
$forceUpdate = isset($data['force_update']) && $data['force_update'] === true;


// Проверка что пользователь существует
$roleStmt = $db->prepare("SELECT id FROM users WHERE id = ? LIMIT 1");
if ($roleStmt) {
    $roleStmt->bind_param('i', $userId);
    $roleStmt->execute();
    $roleRow = $roleStmt->get_result()->fetch_assoc();
    $roleStmt->close();
    if (!$roleRow) {
        http_response_code(401);
        echo json_encode(['success' => false, 'error' => 'User not found']);
        $db->close();
        exit;
    }
}
// Права на оценку теперь регулируются системой монеток (coins.php)

try {
    // Проверка существования пользователя
    $checkUser = $db->prepare("SELECT id FROM users WHERE id = ?");
    if (!$checkUser) throw new Exception("Prepare failed: " . $db->error);
    
    $checkUser->bind_param("i", $userId);
    if (!$checkUser->execute()) throw new Exception("Execute failed: " . $checkUser->error);
    
    $userResult = $checkUser->get_result();
    if ($userResult->num_rows === 0) {
        http_response_code(401);
        die(json_encode(['success' => false, 'error' => 'User not found']));
    }
    
    $db->begin_transaction();
    
    // Проверка существующей оценки
    $check = $db->prepare("SELECT id FROM users_rating WHERE user_id = ? AND song_id = ?");
    if (!$check) throw new Exception("Prepare failed: " . $db->error);
    
    $check->bind_param("is", $userId, $songId);
    if (!$check->execute()) throw new Exception("Execute failed: " . $check->error);
    
    $check->store_result();
    $alreadyRated = $check->num_rows > 0;
    
    if ($alreadyRated && !$forceUpdate) {
        http_response_code(409);
        die(json_encode(['success' => false, 'error' => 'already_rated', 'message' => 'You have already rated this track']));
    }
    
    if ($alreadyRated && $forceUpdate) {
        // Получаем старую оценку для пересчёта статистики
        $oldRatingStmt = $db->prepare("SELECT rating FROM users_rating WHERE user_id = ? AND song_id = ?");
        if (!$oldRatingStmt) throw new Exception("Prepare failed: " . $db->error);
        $oldRatingStmt->bind_param("is", $userId, $songId);
        $oldRatingStmt->execute();
        $oldRatingResult = $oldRatingStmt->get_result()->fetch_assoc();
        $oldRating = $oldRatingResult ? (float)$oldRatingResult['rating'] : $rating;
        $oldRatingStmt->close();
        
        // Обновляем оценку пользователя, сохраняя предыдущую оценку и время
        // изменения — используется в блоках "последние оценки" для показа
        // "старая оценка → новая оценка".
        $updateUser = $db->prepare("UPDATE users_rating SET rating = ?, old_rating = ?, updated_at = NOW() WHERE user_id = ? AND song_id = ?");
        if (!$updateUser) throw new Exception("Prepare failed: " . $db->error);
        $updateUser->bind_param("ddis", $rating, $oldRating, $userId, $songId);
        if (!$updateUser->execute()) throw new Exception("Execute failed: " . $updateUser->error);
        
        // Пересчитываем средний рейтинг трека (заменяем старую оценку на новую)
        $trackResult = $db->query("SELECT rating, scores FROM tracks WHERE audio = '$songId'");
        if ($trackResult && $trackResult->num_rows > 0) {
            $song = $trackResult->fetch_assoc();
            $scores = max(1, (int)$song['scores']);
            $newRating = (($song['rating'] * $scores) - $oldRating + $rating) / $scores;
            $newRating = max(0, min(100, $newRating));
            
            $updTrack = $db->prepare("UPDATE tracks SET rating = ? WHERE audio = ?");
            if (!$updTrack) throw new Exception("Prepare failed: " . $db->error);
            $updTrack->bind_param("ds", $newRating, $songId);
            if (!$updTrack->execute()) throw new Exception("Execute failed: " . $updTrack->error);
        }
        
        $db->commit();
        refresh_chart_achievements($db, true);
        echo json_encode([
            'success' => true,
            'message' => 'Rating updated successfully',
            'username' => $username,
            'rating' => $rating,
            'updated' => true
        ]);
        $db->close();
        exit;
    }
    
    // Сохранение новой оценки
    $stmt = $db->prepare("INSERT INTO users_rating (user_id, username, song_id, rating) VALUES (?, ?, ?, ?)");
    if (!$stmt) throw new Exception("Prepare failed: " . $db->error);
    
    $stmt->bind_param("issd", $userId, $username, $songId, $rating);
    if (!$stmt->execute()) throw new Exception("Execute failed: " . $stmt->error);
    
    // Обновление статистики трека
    $result = $db->query("SELECT rating, scores FROM tracks WHERE audio = '$songId'");
    if (!$result) throw new Exception("Query failed: " . $db->error);
    
    if ($result->num_rows === 0) {
        $insert = $db->prepare("INSERT INTO tracks (title, artist, audio, rating, scores) VALUES (?, ?, ?, ?, 1)");
        if (!$insert) throw new Exception("Prepare failed: " . $db->error);
        
        $insert->bind_param("sssd", $title, $artist, $songId, $rating);
        if (!$insert->execute()) throw new Exception("Execute failed: " . $insert->error);
    } else {
        $song = $result->fetch_assoc();
        $newScores = $song['scores'] + 1;
        $newRating = ($song['rating'] * $song['scores'] + $rating) / $newScores;
        
        $update = $db->prepare("UPDATE tracks SET rating = ?, scores = ? WHERE audio = ?");
        if (!$update) throw new Exception("Prepare failed: " . $db->error);
        
        $update->bind_param("dis", $newRating, $newScores, $songId);
        if (!$update->execute()) throw new Exception("Execute failed: " . $update->error);
    }
    
    $db->commit();
    refresh_chart_achievements($db, true);

    // Проверяем ачивки сразу, не дожидаясь захода на профиль
    check_user_achievements($db, $userId);

    echo json_encode([
        'success' => true,
        'message' => 'Rating saved successfully',
        'username' => $username,
        'rating' => $rating
    ]);
    
} catch (Exception $e) {
    $db->rollback();
    error_log("Error: " . $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Server error: ' . $e->getMessage()]);
}

$db->close();
?>