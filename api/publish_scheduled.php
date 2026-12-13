<?php
// publish_scheduled.php — опубликовать запланированный релиз досрочно («сейчас»).
// POST JSON { user_id, album_id }. Релиз должен принадлежать этому пользователю.
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/achievement_checker.php';
api_headers();

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

$input   = json_decode(file_get_contents('php://input'), true) ?: [];
$userId  = (int)($input['user_id']  ?? 0);
$albumId = (int)($input['album_id'] ?? 0);
if ($userId <= 0 || $albumId <= 0) {
    echo json_encode(['success' => false, 'error' => 'user_id and album_id are required']);
    exit;
}

$db = db_connect();
try {
    ensure_publish_at_columns($db);

    $stmt = $db->prepare('SELECT username FROM users WHERE id = ? LIMIT 1');
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $user = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$user) throw new Exception('User not found');

    $stmt = $db->prepare('SELECT artist, publish_at FROM albums WHERE id = ? LIMIT 1');
    $stmt->bind_param('i', $albumId);
    $stmt->execute();
    $album = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$album) throw new Exception('Release not found');
    if (mb_strtolower(trim($album['artist'])) !== mb_strtolower(trim($user['username']))) {
        throw new Exception('You can only publish your own releases');
    }
    if ($album['publish_at'] === null) {
        throw new Exception('Release is already published');
    }

    $now = date('Y-m-d H:i:s');
    $day = date('Y-m-d');

    $db->begin_transaction();
    $upA = $db->prepare('UPDATE albums SET publish_at = NULL, created_at = ?, release_date = ? WHERE id = ?');
    $upA->bind_param('ssi', $now, $day, $albumId);
    if (!$upA->execute()) throw new Exception('Failed to publish release: ' . $upA->error);
    $upA->close();

    $upT = $db->prepare('UPDATE tracks SET publish_at = NULL WHERE album_id = ?');
    $upT->bind_param('i', $albumId);
    if (!$upT->execute()) throw new Exception('Failed to publish tracks: ' . $upT->error);
    $upT->close();

    // Релиз становится самым последним: новый id у альбома и album_id у всех его треков
    $newAlbumId = promote_release_to_latest($db, $albumId);
    $db->commit();

    // Релиз вышел — теперь можно проверить ачивки за загрузку
    check_user_achievements($db, $userId);

    echo json_encode(['success' => true, 'album_id' => $newAlbumId, 'old_album_id' => $albumId]);
} catch (Exception $e) {
    $db->rollback();
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
$db->close();