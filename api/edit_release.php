<?php
require_once __DIR__ . '/scheduled_common.php';
require_once __DIR__ . '/release_themes.php';
require_once __DIR__ . '/achievement_checker.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);

function edit_require(bool $ok, string $message, int $status = 400): void {
    if (!$ok) throw new DomainException($message, $status);
}

function edit_query(mysqli $db, string $sql, string $types = '', ...$args): mysqli_stmt {
    $q = $db->prepare($sql);
    if ($types !== '') $q->bind_param($types, ...$args);
    $q->execute();
    return $q;
}

function edit_tracks(mysqli $db, int $albumId): array {
    $rows = edit_query($db, "SELECT id, title, audio, cover, artist, " . sql_published('t') . " AS published
        FROM tracks t WHERE album_id=? ORDER BY (track_number IS NULL), track_number, id FOR UPDATE",
        'i', $albumId)->get_result();
    $tracks = [];
    while ($row = $rows->fetch_assoc()) {
        edit_require((bool)$row['published'], 'В релизе есть неопубликованные треки');
        $tracks[(int)$row['id']] = $row;
    }
    return $tracks;
}

function edit_remove_album(mysqli $db, int $albumId): void {
    edit_query($db, 'DELETE FROM album_likes WHERE album_id=?', 'i', $albumId);
    edit_query($db, 'DELETE FROM albums WHERE id=?', 'i', $albumId);
}

function edit_remove_track(mysqli $db, array $track): void {
    $id = (int)$track['id'];
    foreach (['track_play_log','track_tags','track_labels','track_features','analyze_queue'] as $table) {
        sr_try_exec($db, "DELETE FROM $table WHERE track_id=?", 'i', $id);
    }
    sr_delete_track($db, $id);
    $audio = $track['audio'];
    if (edit_query($db, 'SELECT id FROM tracks WHERE audio=? LIMIT 1', 's', $audio)->get_result()->num_rows) return;
    edit_query($db, 'DELETE FROM users_rating WHERE song_id=?', 's', $audio);
    sr_try_exec($db, 'DELETE FROM track_dislikes WHERE track_audio=?', 's', $audio);
    sr_try_exec($db, 'DELETE FROM user_track_prefs WHERE audio=?', 's', $audio);
    sr_try_exec($db, 'DELETE FROM user_track_signals WHERE audio=?', 's', $audio);
}

function edit_add_track(mysqli $db, array $album, array $item): int {
    $title = trim((string)($item['title'] ?? ''));
    edit_require($title !== '' && mb_strlen($title) <= 255 && !preg_match('/[<>]/', $title), 'Проверьте название трека');
    $audio = sr_valid_media_path($item['audio'] ?? '', 'audio');
    $cover = empty($item['cover']) ? $album['cover'] : sr_valid_media_path($item['cover'], 'image');
    $used = edit_query($db, 'SELECT id FROM tracks WHERE audio=? LIMIT 1 FOR UPDATE', 's', $audio)->get_result();
    edit_require(!$used->num_rows, 'Этот аудиофайл уже опубликован');
    $duration = sr_audio_duration(__DIR__ . '/../' . $audio);
    $q = edit_query($db, 'INSERT INTO tracks (title, artist, audio, cover, album_id, tags, duration)
        VALUES (?,?,?,?,?,?,?)', 'ssssisi', $title, $album['artist'], $audio, $cover, $album['id'],
        (string)($item['tags'] ?? ''), $duration);
    $id = (int)$q->insert_id;
    foreach (array_unique($item['feat_user_ids'] ?? []) as $feat) {
        edit_require($album['owner_id'] && (int)$feat !== (int)$album['owner_id'], 'Проверьте список соавторов');
        $invite = edit_query($db, 'INSERT INTO feat_invites (track_id,from_user_id,to_user_id)
            SELECT ?,?,id FROM users WHERE id=?', 'iii', $id, $album['owner_id'], $feat);
        edit_require($invite->affected_rows === 1, 'Соавтор не найден');
    }
    return $id;
}

function edit_move_single(mysqli $db, array $album, array $item): int {
    $source = (int)($item['album_id'] ?? 0);
    $single = edit_query($db, 'SELECT id FROM albums a WHERE id=? AND id<>? AND BINARY artist=? AND '
        . sql_published('a') . ' FOR UPDATE', 'iis', $source, $album['id'], $album['artist'])->get_result();
    edit_require($single->num_rows === 1, 'Можно перенести только вышедший сингл автора');
    $rows = edit_tracks($db, $source);
    $id = (int)($item['id'] ?? 0);
    edit_require(count($rows) === 1 && isset($rows[$id]) && $rows[$id]['audio'] === ($item['audio'] ?? null)
        && ($rows[$id]['artist'] ?: $album['artist']) === $album['artist'], 'Состав сингла изменился', 409);
    edit_query($db, 'UPDATE tracks SET album_id=?, cover=? WHERE id=?', 'isi', $album['id'], $album['cover'], $id);
    edit_remove_album($db, $source);
    return $id;
}

$inTx = false;
try {
    edit_require($_SERVER['REQUEST_METHOD'] === 'POST', 'Нужен POST', 405);
    $type = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
    if ($type === 'multipart/form-data') {
        edit_require(($_SERVER['HTTP_X_RELEASE_EDIT'] ?? '') === '1', 'Неверный запрос');
        edit_require(!empty($_POST) || !empty($_FILES), 'Обложка слишком большая для сервера', 413);
        edit_require(is_string($_POST['payload'] ?? null), 'Нет данных релиза');
        $input = json_decode($_POST['payload'], true);
        edit_require(($input['action'] ?? '') === 'details' && ($input['change_cover'] ?? false) === true, 'Неверный запрос');
    } else {
        edit_require($type === 'application/json', 'Неподдерживаемый формат запроса', 415);
        $input = json_decode(file_get_contents('php://input'), true);
    }
    session_start(['read_and_close'=>true]);
    $uid = (int)($_SESSION['user_id'] ?? 0);
    edit_require($uid && $uid === (int)($input['user_id'] ?? 0), 'Подтвердите вход в аккаунт', 401);
    $aid = (int)($input['album_id'] ?? 0);
    $action = $input['action'] ?? '';
    edit_require($aid > 0 && in_array($action, ['check','add','order','delete','theme','details'], true), 'Неизвестное действие');

    $db = db_connect();
    if ($action === 'check' || $action === 'theme') {
        ensure_release_theme_column($db);
        ensure_shop_columns($db);
    }
    if ($action === 'delete' || $action === 'add') ensure_album_likes_table($db);
    $db->begin_transaction();
    $inTx = true;
    $user = edit_query($db, 'SELECT username, role, coins FROM users WHERE id=? FOR UPDATE', 'i', $uid)->get_result()->fetch_assoc();
    $album = edit_query($db, 'SELECT a.*, u.id AS owner_id FROM albums a LEFT JOIN users u ON BINARY u.username=a.artist
        WHERE a.id=? AND ' . sql_published('a') . ' FOR UPDATE', 'i', $aid)->get_result()->fetch_assoc();
    edit_require((bool)$album, 'Релиз не найден или ещё не опубликован', 404);
    edit_require($user && ($user['role'] === 'admin' || (int)$album['owner_id'] === $uid), 'Нет прав на редактирование', 403);
    $tracks = edit_tracks($db, $aid);
    $snapshot = array_map(fn($t) => [(int)$t['id'], $t['audio'], $t['title']], array_values($tracks));
    edit_require($snapshot === ($input['snapshot'] ?? null) && $album['title'] === ($input['title'] ?? null)
        && $album['artist'] === ($input['artist'] ?? null), 'Релиз изменился. Обновите страницу и откройте его заново', 409);

    $order = [];
    $files = [];
    $new = 0;
    $cost = 0;
    $owned = [];
    if ($action === 'check' || $action === 'theme') {
        $owned = release_themes_owned($db, (int)$album['owner_id']);
    }
    if ($action === 'details') {
        edit_require(($input['previous_cover'] ?? '') === ($album['cover'] ?? ''), 'Обложка уже изменилась. Откройте редактор заново', 409);
        $title = is_string($input['new_title'] ?? null) ? trim($input['new_title']) : '';
        edit_require($title !== '' && mb_strlen($title) <= 255 && !preg_match('/[<>\x00-\x1f]/', $title), 'Проверьте название релиза');
        $cover = $album['cover'];
        if (!empty($input['change_cover'])) {
            $file = $_FILES['cover'] ?? null;
            edit_require(($file['error'] ?? null) === UPLOAD_ERR_OK && $file['size'] <= 10485760, 'Не удалось загрузить обложку. Максимум 10 МБ');
            $info = @getimagesize($file['tmp_name']);
            $ext = [IMAGETYPE_JPEG => 'jpg', IMAGETYPE_GIF => 'gif'][$info[2] ?? 0] ?? null;
            edit_require($ext !== null, 'Неверный формат обложки');
            $cover = 'images/arts/release_' . bin2hex(random_bytes(16)) . '.' . $ext;
            edit_query($db, "UPDATE tracks SET cover=? WHERE album_id=? AND (cover IS NULL OR cover='' OR BINARY cover=?)",
                'sis', $cover, $aid, $album['cover']);
            edit_require(move_uploaded_file($file['tmp_name'], __DIR__ . '/../' . $cover), 'Не удалось сохранить обложку');
        }
        edit_query($db, 'UPDATE albums SET title=?, cover=? WHERE id=?', 'ssi', $title, $cover, $aid);
    } elseif ($action === 'theme') {
        $theme = $input['release_theme'] ?? null;
        edit_require(is_string($theme) && ($theme === '' || in_array($theme, $owned, true)), 'Эта тема не куплена автором', 403);
        edit_require(($input['previous_theme'] ?? null) === ($album['release_theme'] ?? ''), 'Тема уже изменилась. Откройте редактор заново', 409);
        edit_query($db, 'UPDATE albums SET release_theme=? WHERE id=?', 'si', $theme === '' ? null : $theme, $aid);
    } elseif ($action === 'delete') {
        $confirm = $input['confirm'] ?? [];
        edit_require(is_array($confirm) && count($confirm) > 0, 'Выберите треки');
        foreach ($confirm as $id => $title) {
            edit_require(isset($tracks[$id]) && is_string($title) && trim($title) !== '' && trim($title) === trim($tracks[$id]['title']),
                'Название трека введено неверно');
        }
        foreach ($tracks as $id => $track) {
            if (!isset($confirm[$id])) {
                $order[] = $id;
                continue;
            }
            edit_remove_track($db, $track);
            array_push($files, $track['audio'], $track['cover']);
        }
        if (!$order) {
            edit_require(($input['delete_album'] ?? false) === true, 'Подтвердите удаление релиза');
            edit_remove_album($db, $aid);
            $files[] = $album['cover'];
        }
    } elseif ($action !== 'check') {
        $remaining = $tracks;
        edit_require(is_array($input['order'] ?? null), 'Неверный список треков');
        foreach ($input['order'] as $item) {
            $kind = $item['kind'] ?? '';
            if ($kind === 'existing') {
                $id = (int)($item['id'] ?? 0);
                edit_require(isset($remaining[$id]), 'Неверный список треков');
                unset($remaining[$id]);
                $order[] = $id;
            } elseif ($action === 'add' && $kind === 'single') {
                $order[] = edit_move_single($db, $album, $item);
            } elseif ($action === 'add' && $kind === 'new') {
                $order[] = edit_add_track($db, $album, $item);
                ++$new;
            } else {
                throw new DomainException('Неверный тип трека', 400);
            }
        }
        edit_require($order && !$remaining, 'В списке должны быть все исходные треки');
        edit_require($action !== 'add' || count($order) > count($tracks), 'Добавьте хотя бы один трек');
        // Тариф обычного загрузчика. Списание и добавление — в одной транзакции.
        if ($new && !in_array($user['role'], ['admin','unlimited'], true)) {
            $cost = 200 * $new;
            edit_require($user['coins'] >= $cost, "Недостаточно монет. Нужно $cost");
            edit_query($db, 'UPDATE users SET coins=coins-? WHERE id=?', 'ii', $cost, $uid);
            edit_query($db, 'INSERT INTO coin_transactions (user_id,amount,reason,ref_id) VALUES (?,?,?,?)',
                'iiss', $uid, -$cost, $new > 1 ? 'upload_album' : 'upload_track', (string)$aid);
        }
    }
    if ($order) {
        foreach ($order as $i => $id) {
            edit_query($db, 'UPDATE tracks SET track_number=? WHERE id=? AND album_id=?', 'iii', $i+1, $id, $aid);
        }
        edit_query($db, 'UPDATE albums SET track_count=? WHERE id=?', 'ii', count($order), $aid);
    }
    $db->commit();
    $inTx = false;
    foreach (array_unique($files) as $path) sr_delete_media_if_unused($db, $path);
    if ($new && $album['owner_id']) {
        try { check_user_achievements($db, (int)$album['owner_id']); }
        catch (Throwable $e) { error_log($e->getMessage()); }
    }
    $response = [
        'success' => true,
        'details_updated' => $action === 'details',
        'deleted' => $action === 'delete' && !$order,
        'coins' => (int)$user['coins'] - $cost,
        'owner_id' => (int)$album['owner_id'],
    ];
    if ($action === 'check') {
        $response['cover'] = $album['cover'] ?? '';
        $response['owned_release_themes'] = $owned;
        $response['release_theme'] = $album['release_theme'];
    } elseif ($action === 'theme') {
        $response['release_theme'] = $theme;
    }
    echo json_encode($response);
} catch (Throwable $e) {
    if ($inTx) $db->rollback();
    $known = $e instanceof DomainException;
    if (!$known) error_log($e->getMessage());
    http_response_code($known ? $e->getCode() : 500);
    echo json_encode(['success'=>false, 'error'=>$known ? $e->getMessage() : 'Не удалось сохранить изменения. Проверьте файлы и повторите попытку']);
}
