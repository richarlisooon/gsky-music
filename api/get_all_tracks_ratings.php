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

try {
    // Получаем все треки с рейтингами
    $query = "SELECT id, rating FROM tracks WHERE rating > 0 ORDER BY rating DESC";
    $result = $db->query($query);
    
    $tracks = [];
    while ($row = $result->fetch_assoc()) {
        $tracks[] = [
            'id' => (int)$row['id'],
            'rating' => (float)$row['rating']
        ];
    }
    
    $result->free();
    
    echo json_encode([
        'success' => true,
        'tracks' => $tracks,
        'count' => count($tracks)
    ]);
    
} catch (Exception $e) {
    echo json_encode([
        'success' => false,
        'error' => $e->getMessage()
    ]);
} finally {
    $db->close();
}
?>