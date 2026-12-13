<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
$userId = intval($_POST['user_id'] ?? 0);
$convId = intval($_POST['conversation_id'] ?? 0);

if (!$userId || !$convId) {
    die(json_encode(['success' => false, 'error' => 'user_id and conversation_id required']));
}

if (!isset($_FILES['image'])) {
    die(json_encode(['success' => false, 'error' => 'No image provided']));
}

$file = $_FILES['image'];
$maxSize = 10 * 1024 * 1024; // 10 MB

if ($file['size'] > $maxSize) {
    die(json_encode(['success' => false, 'error' => 'File too large (max 10 MB)']));
}

$allowed = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
$finfo = finfo_open(FILEINFO_MIME_TYPE);
$mime = finfo_file($finfo, $file['tmp_name']);
finfo_close($finfo);

if (!in_array($mime, $allowed)) {
    die(json_encode(['success' => false, 'error' => 'Only JPEG, PNG, GIF, WebP allowed']));
}

$ext = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/gif' => 'gif', 'image/webp' => 'webp'][$mime];
$dir = '../uploads/chat/';
if (!is_dir($dir)) mkdir($dir, 0777, true);

$filename = 'chat_' . $userId . '_' . time() . '_' . bin2hex(random_bytes(4)) . '.' . $ext;
$path = $dir . $filename;

if (!move_uploaded_file($file['tmp_name'], $path)) {
    die(json_encode(['success' => false, 'error' => 'Upload failed']));
}

$imageUrl = 'uploads/chat/' . $filename;

// Вставляем сообщение с изображением (формат [img:url])
$text = '[img:' . $imageUrl . ']';

try {
    $check = $db->prepare("SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?");
    $check->bind_param('ii', $convId, $userId);
    $check->execute();
    if (!$check->get_result()->fetch_assoc()) {
        die(json_encode(['success' => false, 'error' => 'Access denied']));
    }
    $check->close();

    $stmt = $db->prepare("INSERT INTO messages (conversation_id, sender_id, text) VALUES (?, ?, ?)");
    $stmt->bind_param('iis', $convId, $userId, $text);
    $stmt->execute();
    $msgId = $db->insert_id;
    $stmt->close();

    $db->query("UPDATE conversations SET updated_at = NOW() WHERE id = $convId");
    $db->prepare("UPDATE conversation_members SET last_read_at = NOW() WHERE conversation_id = ? AND user_id = ?")
       ->bind_param('ii', $convId, $userId) || true;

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

    echo json_encode(['success' => true, 'message' => $message, 'image_url' => $imageUrl]);
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
?>
