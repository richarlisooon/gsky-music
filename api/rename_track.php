<?php
// rename_track.php — переименование трека.
// POST JSON { user_id, track_id, title }
//
// Кто может переименовать трек (проверяется на сервере, интерфейс — лишь удобство):
//   1) автор трека — пользователь, чей ник совпадает с полем tracks.artist (как и для «своих релизов»);
//   2) администратор (роль берётся из БД, а не от клиента).
//
// Если трек — единственный в релизе («сингл») и название релиза совпадало со старым названием
// трека, название релиза обновляется вместе с ним, чтобы они не разъехались.
// Оценки, избранное, плейлисты и статистика привязаны к id/аудиофайлу и не затрагиваются.
require_once __DIR__ . '/config.php';
api_headers();

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'error' => 'Method not allowed']);
    exit;
}

const RT_MAX_LEN = 150;

$input   = json_decode(file_get_contents('php://input'), true) ?: [];
$userId  = (int)($input['user_id']  ?? 0);
$trackId = (int)($input['track_id'] ?? 0);

// Нормализация названия: без управляющих символов, пробелы по краям и повторы схлопываются
$title = (string)($input['title'] ?? '');
$title = preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $title);
$title = trim(preg_replace('/\s+/u', ' ', (string)$title));

$db   = db_connect();
$inTx = false;
try {
    if ($userId <= 0 || $trackId <= 0) {
        http_response_code(400);
        throw new Exception('Неверные параметры запроса');
    }
    if ($title === '') {
        http_response_code(400);
        throw new Exception('Название не может быть пустым');
    }
    if (mb_strlen($title) > RT_MAX_LEN) {
        http_response_code(400);
        throw new Exception('Название слишком длинное (максимум ' . RT_MAX_LEN . ' символов)');
    }

    // ── Пользователь ────────────────────────────────────────
    $stmt = $db->prepare('SELECT username, role FROM users WHERE id = ? LIMIT 1');
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $user = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$user) {
        http_response_code(403);
        throw new Exception('Пользователь не найден');
    }

    // ── Трек ────────────────────────────────────────────────
    $stmt = $db->prepare('SELECT id, title, artist, album_id FROM tracks WHERE id = ? LIMIT 1');
    $stmt->bind_param('i', $trackId);
    $stmt->execute();
    $track = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$track) {
        http_response_code(404);
        throw new Exception('Трек не найден');
    }

    // ── Права: администратор или автор трека ────────────────
    $isAdmin  = ($user['role'] ?? 'user') === 'admin';
    $isAuthor = mb_strtolower(trim((string)$track['artist'])) === mb_strtolower(trim((string)$user['username']));
    if (!$isAdmin && !$isAuthor) {
        http_response_code(403);
        throw new Exception('Переименовать трек может только его автор или администратор');
    }

    $oldTitle = (string)$track['title'];
    if ($title === trim($oldTitle)) {
        echo json_encode([
            'success' => true, 'changed' => false,
            'track_id' => $trackId, 'title' => $oldTitle, 'old_title' => $oldTitle,
        ], JSON_UNESCAPED_UNICODE);
        $db->close();
        exit;
    }

    $db->begin_transaction();
    $inTx = true;

    $stmt = $db->prepare('UPDATE tracks SET title = ? WHERE id = ?');
    $stmt->bind_param('si', $title, $trackId);
    if (!$stmt->execute()) throw new Exception('Не удалось переименовать трек');
    $stmt->close();

    // ── Сингл: релиз называется так же, как трек — переименовываем и его ──
    $albumId      = $track['album_id'] !== null ? (int)$track['album_id'] : 0;
    $albumTitle   = null;
    $albumRenamed = false;
    if ($albumId > 0) {
        $stmt = $db->prepare('SELECT COUNT(*) AS c FROM tracks WHERE album_id = ?');
        $stmt->bind_param('i', $albumId);
        $stmt->execute();
        $count = (int)$stmt->get_result()->fetch_assoc()['c'];
        $stmt->close();

        $stmt = $db->prepare('SELECT title FROM albums WHERE id = ? LIMIT 1');
        $stmt->bind_param('i', $albumId);
        $stmt->execute();
        $album = $stmt->get_result()->fetch_assoc();
        $stmt->close();

        if ($album) {
            $albumTitle = $album['title'];
            if ($count === 1 && mb_strtolower(trim((string)$album['title'])) === mb_strtolower(trim($oldTitle))) {
                $stmt = $db->prepare('UPDATE albums SET title = ? WHERE id = ?');
                $stmt->bind_param('si', $title, $albumId);
                if (!$stmt->execute()) throw new Exception('Не удалось обновить название релиза');
                $stmt->close();
                $albumTitle   = $title;
                $albumRenamed = true;
            }
        }
    }

    $db->commit();
    $inTx = false;

    echo json_encode([
        'success'        => true,
        'changed'        => true,
        'track_id'       => $trackId,
        'title'          => $title,
        'old_title'      => $oldTitle,
        'album_id'       => $albumId ?: null,
        'album_title'    => $albumTitle,
        'album_renamed'  => $albumRenamed,
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    if ($inTx) $db->rollback();
    echo json_encode(['success' => false, 'error' => $e->getMessage()], JSON_UNESCAPED_UNICODE);
}
$db->close();
