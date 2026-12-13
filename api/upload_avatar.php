<?php
session_start();
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST');
header('Access-Control-Allow-Headers: Content-Type');

require_once __DIR__ . '/config.php';
$db = db_connect();

if ($db->connect_error) {
    die(json_encode([
        'success' => false,
        'error' => 'Database connection failed: ' . $db->connect_error
    ]));
}

// Получаем данные из POST (user_id может приходить из формы)
$user_id = $_POST['user_id'] ?? $_SESSION['user_id'] ?? null;

if (empty($user_id)) {
    http_response_code(401);
    die(json_encode(['success' => false, 'error' => 'User ID is required']));
}

// Папка для загрузки — в корне сайта, не внутри api/
$uploadDir = $_SERVER['DOCUMENT_ROOT'] . '/images/avatars/';
if (!file_exists($uploadDir)) {
    if (!mkdir($uploadDir, 0755, true)) {
        die(json_encode(['success' => false, 'error' => 'Failed to create upload directory']));
    }
}

// Проверка метода запроса и наличия файла
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !isset($_FILES['avatar'])) {
    http_response_code(400);
    die(json_encode(['success' => false, 'error' => 'Invalid request']));
}

$file = $_FILES['avatar'];

// Проверка ошибок загрузки
if ($file['error'] !== UPLOAD_ERR_OK) {
    http_response_code(400);
    die(json_encode([
        'success' => false,
        'error' => 'File upload error: ' . $file['error']
    ]));
}

// === ИСПРАВЛЕНИЕ: Добавлен WebP и улучшен вывод ошибки ===
$allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
$fileInfo = finfo_open(FILEINFO_MIME_TYPE);
$mimeType = finfo_file($fileInfo, $file['tmp_name']);
finfo_close($fileInfo);

if (!in_array($mimeType, $allowedTypes)) {
    http_response_code(400);
    die(json_encode([
        'success' => false,
        // Теперь вы увидите реальный тип файла, если он не пройдет проверку
        'error' => 'Invalid file type. Allowed: JPG, PNG, GIF, WebP. Server detected: ' . $mimeType
    ]));
}
// ========================================================

// Проверка размера файла (максимум 2MB)
if ($file['size'] > 2097152) {
    http_response_code(400);
    die(json_encode(['success' => false, 'error' => 'File size exceeds 2MB limit']));
}

// Генерация уникального имени файла
$extension = pathinfo($file['name'], PATHINFO_EXTENSION);
$filename = 'avatar_' . $user_id . '_' . bin2hex(random_bytes(8)) . '.' . $extension;
$destination = $uploadDir . $filename;

// Перемещение файла
if (!move_uploaded_file($file['tmp_name'], $destination)) {
    http_response_code(500);
    die(json_encode(['success' => false, 'error' => 'Failed to move uploaded file']));
}

// Обновление пути в БД (относительный путь для веб-доступа)
$relativePath = 'images/avatars/' . $filename;
$stmt = $db->prepare("UPDATE users SET avatar = ? WHERE id = ?");
$stmt->bind_param("si", $relativePath, $user_id);

if (!$stmt->execute()) {
    // Если запись в БД не удалась, удаляем загруженный файл, чтобы не мусорить
    if (file_exists($destination)) {
        unlink($destination);
    }
    http_response_code(500);
    die(json_encode(['success' => false, 'error' => 'Database error: ' . $stmt->error]));
}

echo json_encode([
    'success' => true,
    'avatarUrl' => $relativePath
]);
?>