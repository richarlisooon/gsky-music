<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
ensure_publish_at_columns($db);

// Получаем user_id из GET параметра
$userId = isset($_GET['user_id']) ? intval($_GET['user_id']) : null;

if (!$userId) {
    http_response_code(400);
    die(json_encode(['success' => false, 'error' => 'User ID is required']));
}

try {
    // Проверяем существование пользователя
    $checkUser = $db->prepare("SELECT id FROM users WHERE id = ?");
    $checkUser->bind_param('i', $userId);
    $checkUser->execute();
    $userResult = $checkUser->get_result();
    
    if ($userResult->num_rows === 0) {
        http_response_code(401);
        die(json_encode(['success' => false, 'error' => 'User not found']));
    }

    $query = "
        SELECT t.id, t.title, t.artist, t.audio, t.duration, t.rating, t.tags,
               t.cover AS track_cover, a.cover AS album_cover
        FROM favorites f
        JOIN tracks t ON f.track_id = t.id
        LEFT JOIN albums a ON t.album_id = a.id
        WHERE f.user_id = ?
          AND " . sql_published('t') . "
        ORDER BY f.created_at DESC
    ";

    $stmt = $db->prepare($query);
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $result = $stmt->get_result();

    $favorites = [];
    while ($row = $result->fetch_assoc()) {
        // Собственная обложка трека в приоритете, обложка альбома — фолбэк
        $row['cover'] = !empty($row['track_cover'])
            ? $row['track_cover']
            : (!empty($row['album_cover']) ? $row['album_cover'] : 'images/default-cover.png');
        unset($row['track_cover'], $row['album_cover']);
        $favorites[] = $row;
    }

    echo json_encode(['success' => true, 'data' => $favorites]);
    
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
?>