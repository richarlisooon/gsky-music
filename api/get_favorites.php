<?php
header('Content-Type: application/json');

require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();

if ($db->connect_error) {
    http_response_code(500);
    die(json_encode([
        'success' => false,
        'error'   => 'Database connection failed: ' . $db->connect_error
    ]));
}

$userId = isset($_GET['user_id']) ? (int)$_GET['user_id'] : 0;

if ($userId <= 0) {
    http_response_code(400);
    die(json_encode([
        'success' => false,
        'error'   => 'Invalid user ID'
    ]));
}

$stmt = $db->prepare("SELECT track_id FROM favorites WHERE user_id = ?");

if (!$stmt) {
    http_response_code(500);
    die(json_encode([
        'success' => false,
        'error'   => 'Prepare failed: ' . $db->error
    ]));
}

$stmt->bind_param('i', $userId);

if (!$stmt->execute()) {
    http_response_code(500);
    die(json_encode([
        'success' => false,
        'error'   => 'Execute failed: ' . $stmt->error
    ]));
}

$result      = $stmt->get_result();
$favoriteIds = [];

while ($row = $result->fetch_assoc()) {
    $favoriteIds[] = (int)$row['track_id'];
}

$stmt->close();
$db->close();

echo json_encode([
    'success'     => true,
    'favoriteIds' => $favoriteIds   // массив int: [12, 47, 203, ...]
]);
?>
