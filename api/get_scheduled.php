<?php
// get_scheduled.php — запланированные (ещё не вышедшие) релизы пользователя.
// GET ?user_id=123 → { success, data: [ { id, title, artist, cover, track_count, publish_at (ISO, UTC),
//                                         tracks: [ { id, title, audio, cover, track_number } ] } ] }
require_once __DIR__ . '/scheduled_common.php';
require_once __DIR__ . '/release_themes.php';
api_headers();
header('Cache-Control: no-store');

$userId = (int)($_GET['user_id'] ?? 0);
if ($userId <= 0) {
    echo json_encode(['success' => false, 'error' => 'user_id is required']);
    exit;
}

$db = db_connect();
try {
    ensure_release_theme_column($db);
    ensure_publish_at_columns($db);

    $stmt = $db->prepare('SELECT username FROM users WHERE id = ? LIMIT 1');
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $user = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$user) throw new Exception('User not found');

    $stmt = $db->prepare("
        SELECT a.id, a.release_theme, a.title, a.artist, a.cover, a.publish_at
        FROM albums a
        WHERE a.artist = ? AND a.publish_at IS NOT NULL AND a.publish_at > UTC_TIMESTAMP()
        ORDER BY a.publish_at ASC, a.id ASC
    ");
    $stmt->bind_param('s', $user['username']);
    $stmt->execute();
    $res = $stmt->get_result();
    $stmt->close();

    $out = [];
    while ($row = $res->fetch_assoc()) {
        $out[] = sr_album_payload($db, $row);
    }
    echo json_encode(['success' => true, 'data' => $out], JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()], JSON_UNESCAPED_UNICODE);
}
$db->close();
