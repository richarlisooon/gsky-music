<?php
session_start();
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST');
header('Access-Control-Allow-Headers: Content-Type');

require_once '../config.php';

// Включаем отображение ошибок для отладки
ini_set('display_errors', 1);
error_reporting(E_ALL);

try {
    // Подключение к базе данных через config
    $db = new mysqli(DB_HOST, DB_USER, DB_PASS, DB_NAME);
    
    if ($db->connect_error) {
        throw new Exception('Database connection failed: ' . $db->connect_error);
    }
    
    $db->set_charset("utf8mb4");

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
    if (isset($db) && $db) {
        $db->close();
    }
}
?>