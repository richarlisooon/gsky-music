<?php
// delete_release.php — удаление релиза (альбома/сингла) вместе со всеми треками.
// POST JSON { user_id, album_id, confirm_title }
//
// Условия удаления (проверяются на сервере, интерфейс — лишь удобство):
//   1) пользователь с user_id существует и имеет роль admin (роль берётся из БД, а не от клиента);
//   2) confirm_title в точности совпадает с названием релиза.
require_once __DIR__ . '/scheduled_common.php';
api_headers();

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'error' => 'Method not allowed']);
    exit;
}

$input        = json_decode(file_get_contents('php://input'), true) ?: [];
$userId       = (int)($input['user_id']  ?? 0);
$albumId      = (int)($input['album_id'] ?? 0);
$confirmTitle = trim((string)($input['confirm_title'] ?? ''));

$db   = db_connect();
$inTx = false;
try {
    if ($userId <= 0 || $albumId <= 0) {
        http_response_code(400);
        throw new Exception('Неверные параметры запроса');
    }

    // ── 1. Только администратор ─────────────────────────────
    $stmt = $db->prepare('SELECT role FROM users WHERE id = ? LIMIT 1');
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $user = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$user || ($user['role'] ?? 'user') !== 'admin') {
        http_response_code(403);
        throw new Exception('Удалять релизы может только администратор');
    }

    // ── 2. Релиз существует и название подтверждено ─────────
    $stmt = $db->prepare('SELECT id, title, cover FROM albums WHERE id = ? LIMIT 1');
    $stmt->bind_param('i', $albumId);
    $stmt->execute();
    $album = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$album) {
        http_response_code(404);
        throw new Exception('Релиз не найден');
    }
    if ($confirmTitle === '' || $confirmTitle !== trim((string)$album['title'])) {
        http_response_code(400);
        throw new Exception('Название релиза введено неверно');
    }

    // ── 3. Удаление в одной транзакции ──────────────────────
    $tracks = sr_album_tracks($db, $albumId);
    $files  = [$album['cover']];

    $db->begin_transaction();
    $inTx = true;

    foreach ($tracks as $tid => $t) {
        $files[] = $t['audio'];
        $files[] = $t['cover'];
        // Данные, привязанные к id трека (фиты, плейлисты и избранное чистит sr_delete_track)
        sr_try_exec($db, 'DELETE FROM track_play_log WHERE track_id = ?', 'i', (int)$tid);
        sr_try_exec($db, 'DELETE FROM track_tags WHERE track_id = ?', 'i', (int)$tid);
        sr_delete_track($db, (int)$tid);
    }

    // Данные, привязанные к аудиофайлу (оценки, дизлайки, настройки умного плейлиста) —
    // чистим, только если этим файлом больше не пользуется ни один трек.
    foreach (array_unique(array_filter(array_column($tracks, 'audio'))) as $audio) {
        $stmt = $db->prepare('SELECT COUNT(*) AS c FROM tracks WHERE audio = ?');
        $stmt->bind_param('s', $audio);
        $stmt->execute();
        $stillUsed = (int)$stmt->get_result()->fetch_assoc()['c'] > 0;
        $stmt->close();
        if ($stillUsed) continue;

        sr_try_exec($db, 'DELETE FROM users_rating WHERE song_id = ?', 's', $audio);
        sr_try_exec($db, 'DELETE FROM track_dislikes WHERE track_audio = ?', 's', $audio);
        sr_try_exec($db, 'DELETE FROM user_track_prefs WHERE audio = ?', 's', $audio);
        sr_try_exec($db, 'DELETE FROM user_track_signals WHERE audio = ?', 's', $audio);
    }

    sr_try_exec($db, 'DELETE FROM album_likes WHERE album_id = ?', 'i', $albumId);

    $stmt = $db->prepare('DELETE FROM albums WHERE id = ?');
    $stmt->bind_param('i', $albumId);
    if (!$stmt->execute()) throw new Exception('Не удалось удалить релиз: ' . $stmt->error);
    $stmt->close();

    $db->commit();
    $inTx = false;

    // Файлы удаляем уже после успешного коммита и только если на них никто не ссылается
    foreach (array_unique(array_filter($files)) as $f) sr_delete_media_if_unused($db, $f);

    echo json_encode([
        'success'        => true,
        'album_id'       => $albumId,
        'title'          => $album['title'],
        'deleted_tracks' => count($tracks),
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    if ($inTx) $db->rollback();
    echo json_encode(['success' => false, 'error' => $e->getMessage()], JSON_UNESCAPED_UNICODE);
}
$db->close();
