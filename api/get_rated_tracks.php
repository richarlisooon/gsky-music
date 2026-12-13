<?php
header('Content-Type: application/json');

// Подключение к базе данных MySQL
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
// Проверка соединения
if ($db->connect_error) {
    http_response_code(500);
    die(json_encode([
        'success' => false,
        'error' => 'Database connection failed: ' . $db->connect_error
    ]));
}

// Получаем ID пользователя из GET-параметра
$userId = isset($_GET['user_id']) ? (int)$_GET['user_id'] : 0;

if ($userId <= 0) {
    http_response_code(400);
    die(json_encode([
        'success' => false,
        'error' => 'Invalid user ID'
    ]));
}

// Используем подготовленные запросы для безопасности
$query = "SELECT song_id, rating FROM users_rating WHERE user_id = ?";
$stmt = $db->prepare($query);

if (!$stmt) {
    http_response_code(500);
    die(json_encode([
        'success' => false,
        'error' => 'Prepare failed: ' . $db->error
    ]));
}

// Привязываем параметры и выполняем запрос
$stmt->bind_param('i', $userId);
if (!$stmt->execute()) {
    http_response_code(500);
    die(json_encode([
        'success' => false,
        'error' => 'Execute failed: ' . $stmt->error
    ]));
}

// Получаем результат
$result = $stmt->get_result();
$ratedTracks = [];

while ($row = $result->fetch_assoc()) {
    $ratedTracks[] = [
        'song_id' => $row['song_id'],
        'rating'  => (float)$row['rating'],
    ];
}


$stmt->close();
$db->close();

// Возвращаем результат в том же формате, что и ваш пример
echo json_encode([
    'success' => true,
    'ratedTracks' => $ratedTracks
]);
?>