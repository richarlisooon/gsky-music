<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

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

// Получаем ID трека из GET-параметра
$trackId = isset($_GET['track_id']) ? intval($_GET['track_id']) : 0;

if ($trackId <= 0) {
    echo json_encode([
        'success' => false,
        'error' => 'Invalid track ID'
    ]);
    exit;
}

try {
    // Получаем рейтинг трека из базы данных
    $query = "SELECT IFNULL(AVG(ur.rating), 0) AS rating 
          FROM tracks t
          LEFT JOIN users_rating ur ON t.audio = ur.song_id
          WHERE t.id = ?";
    $stmt = $db->prepare($query);
    $stmt->bind_param('i', $trackId);
    $stmt->execute();
    $stmt->bind_result($rating);
    $stmt->fetch();
    $stmt->close();
    
    if ($rating !== null) {
        echo json_encode([
            'success' => true,
            'rating' => (float)$rating,
            'track_id' => $trackId
        ]);
    } else {
        echo json_encode([
            'success' => false,
            'error' => 'Track not found',
            'track_id' => $trackId
        ]);
    }
    
} catch (Exception $e) {
    echo json_encode([
        'success' => false,
        'error' => $e->getMessage()
    ]);
} finally {
    $db->close();
}
?>