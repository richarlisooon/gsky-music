<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET');
header('Access-Control-Allow-Headers: Content-Type');

// Подключение к базе данных MySQL
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
ensure_publish_at_columns($db);
// Проверка соединения
if ($db->connect_error) {
    http_response_code(500);
    die(json_encode([
        'success' => false,
        'error' => 'Database connection failed: ' . $db->connect_error
    ]));
}

// Проверяем наличие ID
if (!isset($_GET['id'])) {
    echo json_encode([
        'success' => false,
        'error' => 'Track ID not provided'
    ]);
    exit;
}

$trackId = (int)$_GET['id'];

try {
    // Запрос с учетом вашей структуры БД
    $query = "SELECT 
                t.id, 
                t.title, 
                t.artist, 
                t.audio, 
                t.cover,
                t.tags,
                t.duration,
                t.gain,
                t.album_id,
                a.cover as album_cover,
                a.title as album_title
              FROM tracks t
              LEFT JOIN albums a ON t.album_id = a.id
              WHERE t.id = ? AND " . sql_published('t');

    $stmt = $db->prepare($query);
    if (!$stmt) {
        throw new Exception('Failed to prepare statement: ' . $db->error);
    }

    $stmt->bind_param("i", $trackId);
    $stmt->execute();
    $result = $stmt->get_result();

    if ($result->num_rows === 0) {
        echo json_encode([
            'success' => false,
            'error' => 'Track not found'
        ]);
        exit;
    }

    $row = $result->fetch_assoc();

    // Обрабатываем теги (в БД они хранятся как строка, например "быстрая,громкая,мажор")
    $tags = [];
    if (!empty($row['tags'])) {
        // Разделяем по запятой и убираем пробелы
        $tags = array_map('trim', explode(',', $row['tags']));
        // Убираем пустые значения
        $tags = array_filter($tags);
        // Переиндексируем массив
        $tags = array_values($tags);
    }

    // Определяем обложку
    $cover = !empty($row['cover']) ? $row['cover'] : 
             (!empty($row['album_cover']) ? $row['album_cover'] : 'images/default-cover.png');

    $track = [
        'id' => (int)$row['id'],
        'title' => $row['title'],
        'artist' => $row['artist'],
        'audio' => $row['audio'],
        'cover' => $cover,
        'tags' => $tags, // Теперь это массив
        'duration' => (int)$row['duration'] ?: 0,
        'album_id' => (int)$row['album_id'] ?: null,
        'album_title' => $row['album_title'] ?: '',
        'gain'        => isset($row['gain']) ? (float)$row['gain'] : null
    ];

    $stmt->close();

    echo json_encode([
        'success' => true,
        'track' => $track
    ]);

} catch (Exception $e) {
    echo json_encode([
        'success' => false,
        'error' => 'Error loading track: ' . $e->getMessage()
    ]);
}

$db->close();
?>