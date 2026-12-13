<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

require_once __DIR__ . '/config.php';
$db = db_connect();

if ($db->connect_error) {
    die(json_encode(['success' => false, 'error' => 'Database connection failed']));
}

$trackId = isset($_GET['track_id']) ? intval($_GET['track_id']) : 0;

if ($trackId <= 0) {
    http_response_code(400);
    die(json_encode(['success' => false, 'error' => 'Valid Track ID is required']));
}

try {
    $query = "SELECT lyrics FROM tracks WHERE id = ?";
    $stmt = $db->prepare($query);
    $stmt->bind_param('i', $trackId);
    $stmt->execute();
    $result = $stmt->get_result();

    if ($result->num_rows > 0) {
        $track = $result->fetch_assoc();
        echo json_encode([
            'success' => true,
            'lyrics' => $track['lyrics'] ?: 'Текст песни отсутствует'
        ]);
    } else {
        echo json_encode([
            'success' => false,
            'error' => 'Lyrics not found'
        ]);
    }
    
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => $e->getMessage()
    ]);
}

$db->close();
?>