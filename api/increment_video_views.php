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

if (!$input || empty($input['video_id'])) {
    echo json_encode([
        'success' => false,
        'error' => 'Video ID is required'
    ]);
    exit;
}

try {
    // Обновляем счетчик просмотров
    $stmt = $db->prepare("
        UPDATE videos 
        SET views = views + 1 
        WHERE id = ?
    ");
    
    if (!$stmt) {
        throw new Exception('Prepare failed: ' . $db->error);
    }

    $video_id = $input['video_id'];
    $stmt->bind_param('i', $video_id);

    if (!$stmt->execute()) {
        throw new Exception('Execute failed: ' . $stmt->error);
    }

    echo json_encode([
        'success' => true,
        'message' => 'View count incremented'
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