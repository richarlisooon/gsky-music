<?php
session_start();
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST');
header('Access-Control-Allow-Headers: Content-Type');

// Подключение к базе данных MySQL
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/release_themes.php';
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

// Валидация обязательных полей
if (empty($input['title']) || empty($input['artist']) || empty($input['track_count'])) {
    echo json_encode([
        'success' => false,
        'error' => 'Title, artist and track_count are required'
    ]);
    exit;
}

// Установка значений по умолчанию для необязательных полей
$cover = $input['cover'] ?? null;
$release_date = $input['release_date'] ?? date('Y-m-d');
$created_at = date('Y-m-d H:i:s'); // Текущая дата и время

// Отложенный выход: publish_at (ISO, UTC) — до этого момента релиз скрыт на сайте
ensure_publish_at_columns($db);
$publishAtSql = null;
try {
    $publishAt = parse_publish_at($input['publish_at'] ?? null);
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
    exit;
}
if ($publishAt) {
    $publishAtSql = $publishAt->format('Y-m-d H:i:s'); // в БД — UTC
    // Для сортировки «по новизне» релиз считается вышедшим в момент публикации
    $local = $publishAt->setTimezone(new DateTimeZone(date_default_timezone_get()));
    $release_date = $local->format('Y-m-d');
    $created_at   = $local->format('Y-m-d H:i:s');
}

try {
    ensure_release_theme_column($db);
    $theme = (string)($input['release_theme'] ?? '');
    if ($theme !== '') {
        ensure_shop_columns($db);
        if (!release_theme_allowed($db, (int)($_SESSION['user_id'] ?? 0), $input['artist'], $theme)) {
            throw new Exception('Эта тема недоступна автору релиза');
        }
    } else {
        $theme = null;
    }
    // Получаем новый id = MAX(id) + 1
    $result = $db->query("SELECT COALESCE(MAX(id), 0) + 1 AS new_id FROM albums");
    if (!$result) throw new Exception('Failed to get max id: ' . $db->error);
    $newId = (int)$result->fetch_assoc()['new_id'];

    // Подготавливаем запрос для вставки альбома
    $stmt = $db->prepare("
        INSERT INTO albums 
        (id, title, artist, cover, release_date, track_count, created_at, publish_at, release_theme)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ");
    
    if (!$stmt) {
        throw new Exception('Prepare failed: ' . $db->error);
    }

    $stmt->bind_param(
        'issssisss',
        $newId,
        $input['title'],
        $input['artist'],
        $cover,
        $release_date,
        $input['track_count'],
        $created_at,
        $publishAtSql, $theme);
    if (!$stmt->execute()) {
        throw new Exception('Execute failed: ' . $stmt->error);
    }
    $albumId = $newId;
    echo json_encode([
        'success' => true,
        'message' => 'Album added successfully',
        'album_id' => $albumId,
        'album_data' => [
            'title' => $input['title'],
            'artist' => $input['artist'],
            'release_theme' => $theme,
            'cover' => $cover,
            'release_date' => $release_date,
            'track_count' => $input['track_count'],
            'created_at' => $created_at,
            'publish_at' => $publishAt ? $publishAt->format('Y-m-d\\TH:i:s\\Z') : null
        ]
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