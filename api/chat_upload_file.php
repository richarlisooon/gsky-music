<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
$userId = intval($_POST['user_id'] ?? 0);
$convId = intval($_POST['conversation_id'] ?? 0);

if (!$userId || !$convId) {
    die(json_encode(['success' => false, 'error' => 'user_id and conversation_id required']));
}

if (!isset($_FILES['file'])) {
    die(json_encode(['success' => false, 'error' => 'No file provided']));
}

$file = $_FILES['file'];
$maxSize = 50 * 1024 * 1024; // 50 MB

if ($file['size'] > $maxSize) {
    die(json_encode(['success' => false, 'error' => 'File too large (max 50 MB)']));
}

if ($file['error'] !== UPLOAD_ERR_OK) {
    die(json_encode(['success' => false, 'error' => 'Upload error: ' . $file['error']]));
}

// Оригинальное имя файла (sanitize)
$originalName = preg_replace('/[^\w\s\.\-\(\)]/u', '_', basename($file['name']));
if (strlen($originalName) > 200) {
    $ext = pathinfo($originalName, PATHINFO_EXTENSION);
    $originalName = substr(pathinfo($originalName, PATHINFO_FILENAME), 0, 190) . '.' . $ext;
}

// Расширение
$ext = strtolower(pathinfo($originalName, PATHINFO_EXTENSION));
if (!$ext) $ext = 'bin';

// Уникальное имя на сервере
$dir = '../uploads/chat_files/';
if (!is_dir($dir)) mkdir($dir, 0777, true);

$serverName = 'file_' . $userId . '_' . time() . '_' . bin2hex(random_bytes(4)) . '.' . $ext;
$path = $dir . $serverName;

if (!move_uploaded_file($file['tmp_name'], $path)) {
    die(json_encode(['success' => false, 'error' => 'Upload failed']));
}

$fileUrl = 'uploads/chat_files/' . $serverName;
$fileSize = $file['size'];

// Формат сообщения: [file:url|originalName|size]
$text = '[file:' . $fileUrl . '|' . $originalName . '|' . $fileSize . ']';

try {
    // Проверяем что пользователь — участник диалога
    $check = $db->prepare("SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?");
    $check->bind_param('ii', $convId, $userId);
    $check->execute();
    if (!$check->get_result()->fetch_assoc()) {
        // Удаляем загруженный файл если нет доступа
        @unlink($path);
        die(json_encode(['success' => false, 'error' => 'Access denied']));
    }
    $check->close();

    $stmt = $db->prepare("INSERT INTO messages (conversation_id, sender_id, text) VALUES (?, ?, ?)");
    $stmt->bind_param('iis', $convId, $userId, $text);
    $stmt->execute();
    $msgId = $db->insert_id;
    $stmt->close();

    $db->query("UPDATE conversations SET updated_at = NOW() WHERE id = $convId");
    $readStmt = $db->prepare("UPDATE conversation_members SET last_read_at = NOW() WHERE conversation_id = ? AND user_id = ?");
    $readStmt->bind_param('ii', $convId, $userId);
    $readStmt->execute();
    $readStmt->close();

    $msg = $db->prepare("
        SELECT m.id, m.sender_id, m.text, m.created_at,
               u.username AS sender_name, u.avatar AS sender_avatar
        FROM messages m
        INNER JOIN users u ON u.id = m.sender_id
        WHERE m.id = ?
    ");
    $msg->bind_param('i', $msgId);
    $msg->execute();
    $message = $msg->get_result()->fetch_assoc();
    $msg->close();

    echo json_encode(['success' => true, 'message' => $message, 'file_url' => $fileUrl]);
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
?>
