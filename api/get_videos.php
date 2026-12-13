<?php
session_start();
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST');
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

try {
    // Получаем все видео
    $stmt = $db->prepare("
        SELECT id, title, description, thumbnail, video_url, author, views, created_at 
        FROM videos 
        ORDER BY created_at DESC
    ");
    
    if (!$stmt) {
        throw new Exception('Prepare failed: ' . $db->error);
    }
    
    if (!$stmt->execute()) {
        throw new Exception('Execute failed: ' . $stmt->error);
    }
    
    $result = $stmt->get_result();
    $videos = [];
    
    while ($row = $result->fetch_assoc()) {
        $videos[] = $row;
    }
    
    echo json_encode([
        'success' => true,
        'data' => $videos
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