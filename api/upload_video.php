<?php
session_start();
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST');
header('Access-Control-Allow-Headers: Content-Type');

// Подключение к базе данных MySQL
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
if ($db->connect_error) {
    die(json_encode([
        'success' => false,
        'error' => 'Database connection failed: ' . $db->connect_error
    ]));
}

// Получаем данные из POST-запроса
$input = json_decode(file_get_contents('php://input'), true);

if (!$input) {
    echo json_encode([
        'success' => false,
        'error' => 'Invalid JSON data'
    ]);
    exit;
}

// Валидация данных
if (empty($input['title']) || empty($input['video_url']) || empty($input['thumbnail']) || empty($input['author'])) {
    echo json_encode([
        'success' => false,
        'error' => 'Title, video URL, thumbnail and author are required'
    ]);
    exit;
}

try {
    // Подготавливаем запрос для вставки видео
    $stmt = $db->prepare("
        INSERT INTO videos 
        (title, description, thumbnail, video_url, author, views) 
        VALUES (?, ?, ?, ?, ?, ?)
    ");
    
    if (!$stmt) {
        throw new Exception('Prepare failed: ' . $db->error);
    }

    $title = $input['title'];
    $description = $input['description'] ?? '';
    $thumbnail = $input['thumbnail'];
    $video_url = $input['video_url'];
    $author = $input['author'];
    $views = 0;

    $stmt->bind_param('sssssi', $title, $description, $thumbnail, $video_url, $author, $views);

    if (!$stmt->execute()) {
        throw new Exception('Execute failed: ' . $stmt->error);
    }

    echo json_encode([
        'success' => true,
        'message' => 'Video uploaded successfully',
        'video_id' => $stmt->insert_id
    ]);

} catch (Exception $e) {
    echo json_encode([
        'success' => false,
        'error' => $e->getMessage()
    ]);
} finally {
    if (isset($stmt)) {
        $stmt->close();
    }
    $db->close();
}
?>