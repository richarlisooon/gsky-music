<?php
// delete_scheduled.php — удалить запланированный релиз вместе с его треками и файлами.
// POST JSON { user_id, album_id }. Удалить можно только свой релиз, который ещё не вышел.
require_once __DIR__ . '/scheduled_common.php';
api_headers();

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

$input   = json_decode(file_get_contents('php://input'), true) ?: [];
$userId  = (int)($input['user_id']  ?? 0);
$albumId = (int)($input['album_id'] ?? 0);

$db   = db_connect();
$inTx = false;
try {
    ensure_publish_at_columns($db);
    $album  = sr_load_owned_scheduled($db, $userId, $albumId);
    $tracks = sr_album_tracks($db, $albumId);

    $files = [$album['cover']];
    $db->begin_transaction();
    $inTx = true;

    foreach ($tracks as $tid => $t) {
        $files[] = $t['audio'];
        $files[] = $t['cover'];
        sr_delete_track($db, (int)$tid);
    }

    sr_try_exec($db, 'DELETE FROM album_likes WHERE album_id = ?', 'i', $albumId);

    $stmt = $db->prepare('DELETE FROM albums WHERE id = ?');
    $stmt->bind_param('i', $albumId);
    if (!$stmt->execute()) throw new Exception('Не удалось удалить релиз: ' . $stmt->error);
    $stmt->close();

    $db->commit();
    $inTx = false;

    foreach (array_unique(array_filter($files)) as $f) sr_delete_media_if_unused($db, $f);

    echo json_encode(['success' => true, 'album_id' => $albumId]);
} catch (Throwable $e) {
    if ($inTx) $db->rollback();
    echo json_encode(['success' => false, 'error' => $e->getMessage()], JSON_UNESCAPED_UNICODE);
}
$db->close();
