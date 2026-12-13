<?php
// update_scheduled.php — редактирование запланированного релиза.
// POST JSON {
//   user_id, album_id,
//   title?        — новое название релиза,
//   cover?        — новый путь к обложке (после upload_file.php),
//   publish_at?   — новое время выхода (ISO), только в будущем,
//   tracks?       — [ { id, title?, audio?, cover? } ]  (audio/cover — новые пути после upload_file.php),
//   remove_track_ids? — [ id, ... ]  (хотя бы один трек должен остаться)
// }
// Редактировать можно только свой релиз, который ещё не вышел.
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

    // ── Разбор и проверка входных данных ───────────────────────
    $newTitle = $album['title'];
    if (array_key_exists('title', $input)) {
        $newTitle = trim((string)$input['title']);
        if ($newTitle === '') throw new Exception('Название релиза не может быть пустым');
        if (mb_strlen($newTitle) > 200) throw new Exception('Название релиза слишком длинное');
    }

    $oldAlbumCover = $album['cover'];
    $newCover      = $oldAlbumCover;
    if (!empty($input['cover']) && $input['cover'] !== $oldAlbumCover) {
        $newCover = sr_valid_media_path($input['cover'], 'image');
    }

    $newPublishSql  = $album['publish_at'];
    $newReleaseDate = $album['release_date'];
    $newCreatedAt   = $album['created_at'];
    $rescheduled    = false;
    if (!empty($input['publish_at'])) {
        $dt = parse_publish_at($input['publish_at']);
        if ($dt === null) {
            throw new Exception('Время выхода должно быть в будущем. Чтобы выпустить релиз сейчас, нажмите «Опубликовать сейчас»');
        }
        $newPublishSql = $dt->format('Y-m-d H:i:s'); // UTC
        if ($newPublishSql !== $album['publish_at']) {
            $local          = $dt->setTimezone(new DateTimeZone(date_default_timezone_get()));
            $newReleaseDate = $local->format('Y-m-d');
            $newCreatedAt   = $local->format('Y-m-d H:i:s');
            $rescheduled    = true;
        }
    }

    $removeIds = [];
    if (!empty($input['remove_track_ids']) && is_array($input['remove_track_ids'])) {
        foreach ($input['remove_track_ids'] as $rid) {
            $rid = (int)$rid;
            if (!isset($tracks[$rid])) throw new Exception('Трек не принадлежит этому релизу');
            $removeIds[$rid] = $rid;
        }
    }
    if (count($removeIds) >= count($tracks)) {
        throw new Exception('Нельзя удалить все треки — удалите релиз целиком');
    }

    $trackEdits = [];
    if (!empty($input['tracks']) && is_array($input['tracks'])) {
        foreach ($input['tracks'] as $te) {
            $tid = (int)($te['id'] ?? 0);
            if (!isset($tracks[$tid])) throw new Exception('Трек не принадлежит этому релизу');
            if (isset($removeIds[$tid])) continue;

            $edit = [];
            if (array_key_exists('title', $te)) {
                $t = trim((string)$te['title']);
                if ($t === '') throw new Exception('Название трека не может быть пустым');
                if (mb_strlen($t) > 200) throw new Exception('Название трека слишком длинное');
                if ($t !== $tracks[$tid]['title']) $edit['title'] = $t;
            }
            if (!empty($te['audio']) && $te['audio'] !== $tracks[$tid]['audio']) {
                $edit['audio'] = sr_valid_media_path($te['audio'], 'audio');
            }
            if (!empty($te['cover']) && $te['cover'] !== $tracks[$tid]['cover']) {
                $edit['cover'] = sr_valid_media_path($te['cover'], 'image');
            }
            if ($edit) $trackEdits[$tid] = $edit;
        }
    }

    // ── Запись в БД ────────────────────────────────────────────
    $filesToCleanup = [];
    $db->begin_transaction();
    $inTx = true;

    // Треки, у которых обложка совпадала с обложкой альбома, переезжают на новую
    if ($newCover !== $oldAlbumCover) {
        $stmt = $db->prepare('UPDATE tracks SET cover = ? WHERE album_id = ? AND cover = ?');
        $stmt->bind_param('sis', $newCover, $albumId, $oldAlbumCover);
        if (!$stmt->execute()) throw new Exception('Не удалось обновить обложки треков: ' . $stmt->error);
        $stmt->close();
        $filesToCleanup[] = $oldAlbumCover;
    }

    foreach ($trackEdits as $tid => $edit) {
        if (isset($edit['title'])) {
            $stmt = $db->prepare('UPDATE tracks SET title = ? WHERE id = ?');
            $stmt->bind_param('si', $edit['title'], $tid);
            if (!$stmt->execute()) throw new Exception('Не удалось обновить трек: ' . $stmt->error);
            $stmt->close();
        }
        if (isset($edit['audio'])) {
            $duration = sr_audio_duration(__DIR__ . '/../' . $edit['audio']);
            $stmt = $db->prepare('UPDATE tracks SET audio = ?, duration = ? WHERE id = ?');
            $stmt->bind_param('sii', $edit['audio'], $duration, $tid);
            if (!$stmt->execute()) throw new Exception('Не удалось заменить аудио: ' . $stmt->error);
            $stmt->close();
            $filesToCleanup[] = $tracks[$tid]['audio'];
        }
        if (isset($edit['cover'])) {
            $stmt = $db->prepare('UPDATE tracks SET cover = ? WHERE id = ?');
            $stmt->bind_param('si', $edit['cover'], $tid);
            if (!$stmt->execute()) throw new Exception('Не удалось заменить обложку трека: ' . $stmt->error);
            $stmt->close();
            $filesToCleanup[] = $tracks[$tid]['cover'];
        }
    }

    foreach ($removeIds as $rid) {
        $filesToCleanup[] = $tracks[$rid]['audio'];
        $filesToCleanup[] = $tracks[$rid]['cover'];
        sr_delete_track($db, $rid);
    }

    if ($rescheduled) {
        $stmt = $db->prepare('UPDATE tracks SET publish_at = ? WHERE album_id = ?');
        $stmt->bind_param('si', $newPublishSql, $albumId);
        if (!$stmt->execute()) throw new Exception('Не удалось перенести дату выхода треков: ' . $stmt->error);
        $stmt->close();
    }

    $trackCount = count($tracks) - count($removeIds);
    $stmt = $db->prepare('UPDATE albums SET title = ?, cover = ?, track_count = ?, publish_at = ?, release_date = ?, created_at = ? WHERE id = ?');
    $stmt->bind_param('ssisssi', $newTitle, $newCover, $trackCount, $newPublishSql, $newReleaseDate, $newCreatedAt, $albumId);
    if (!$stmt->execute()) throw new Exception('Не удалось сохранить релиз: ' . $stmt->error);
    $stmt->close();

    $db->commit();
    $inTx = false;

    // Старые файлы удаляем только после успешного коммита и только если они нигде не используются
    foreach (array_unique(array_filter($filesToCleanup)) as $f) sr_delete_media_if_unused($db, $f);

    $stmt = $db->prepare('SELECT id, title, artist, cover, publish_at FROM albums WHERE id = ? LIMIT 1');
    $stmt->bind_param('i', $albumId);
    $stmt->execute();
    $fresh = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    echo json_encode(['success' => true, 'data' => sr_album_payload($db, $fresh)], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    if ($inTx) $db->rollback();
    echo json_encode(['success' => false, 'error' => $e->getMessage()], JSON_UNESCAPED_UNICODE);
}
$db->close();
