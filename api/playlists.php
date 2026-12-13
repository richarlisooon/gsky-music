<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();

// Таблицы создаются один раз при деплое, не на каждый запрос.
// Если нужно создать — раскомментируй и запусти один раз вручную:
// // CREATE TABLE выполняется один раз при деплое (см. create_indexes.sql)
// // CREATE TABLE выполняется один раз при деплое (см. create_indexes.sql)

$action = $_GET['action'] ?? '';
$input  = json_decode(file_get_contents('php://input'), true) ?? [];
$action = $action ?: ($input['action'] ?? '');

// SELECT-часть для карточек опубликованных плейлистов (автор, лайки, «выбор авторов»)
function sharedPlaylistsSelect(int $viewerId): string {
    return "
        SELECT p.id, p.user_id, p.name, p.cover, p.shared_at,
               u.username, u.avatar, u.role,
               (SELECT COUNT(*) FROM playlist_tracks pt WHERE pt.playlist_id = p.id) AS track_count,
               (SELECT COUNT(*) FROM playlist_likes pl WHERE pl.playlist_id = p.id) AS like_count,
               (SELECT COUNT(*) FROM playlist_likes pl2 WHERE pl2.playlist_id = p.id AND pl2.user_id = $viewerId) AS liked_by_me
        FROM playlists p
        JOIN users u ON u.id = p.user_id
    ";
}
function mapSharedPlaylistRow(array $r): array {
    return [
        'id'          => (int)$r['id'],
        'user_id'     => (int)$r['user_id'],
        'name'        => $r['name'],
        'cover'       => $r['cover'],
        'shared_at'   => $r['shared_at'],
        'track_count' => (int)$r['track_count'],
        'like_count'  => (int)$r['like_count'],
        'liked_by_me' => (int)$r['liked_by_me'] > 0,
        'author'      => [
            'id'       => (int)$r['user_id'],
            'username' => $r['username'],
            'avatar'   => $r['avatar'] ?: 'images/default-avatar.png',
        ],
        // «Выбор авторов сайта» — плейлист пользователя с ролью admin
        'is_staff_pick' => ($r['role'] ?? 'user') === 'admin',
    ];
}

// ── Вспомогательная функция: синхронизация дизлайков одним запросом ──
function syncDislikes(mysqli $db, int $playlistId, int $userId): void {
    // Один INSERT ... SELECT вместо цикла SELECT + INSERT на каждый дизлайк
    $db->query("
        INSERT IGNORE INTO playlist_tracks (playlist_id, track_id)
        SELECT $playlistId, t.id
        FROM track_dislikes td
        JOIN tracks t ON t.audio = td.track_audio
        WHERE td.user_id = $userId
    ");
}

// ── ПОЛУЧИТЬ ПЛЕЙЛИСТЫ ПОЛЬЗОВАТЕЛЯ ──────────────────────────
if ($action === 'get_user_playlists') {
    $userId = (int)($input['user_id'] ?? $_GET['user_id'] ?? 0);
    if (!$userId) die(json_encode(['success'=>false,'error'=>'user_id required']));

    // Гарантируем наличие плейлиста "Любимые треки"
    $check = $db->prepare("SELECT id FROM playlists WHERE user_id=? AND is_favorite=1");
    $check->bind_param('i', $userId);
    $check->execute();
    $checkRes = $check->get_result();
    if ($checkRes->num_rows === 0) {
        $ins = $db->prepare("INSERT INTO playlists (user_id, name, is_favorite) VALUES (?, 'Любимые треки', 1)");
        $ins->bind_param('i', $userId);
        $ins->execute();
        $ins->close();
        $favPlaylistId = (int)$db->insert_id;
    } else {
        $favPlaylistId = (int)$checkRes->fetch_assoc()['id'];
    }
    $check->close();

    // Синхронизируем "Любимые треки" одним запросом
    if ($favPlaylistId) {
        $db->query("
            INSERT IGNORE INTO playlist_tracks (playlist_id, track_id)
            SELECT $favPlaylistId, f.track_id
            FROM favorites f
            WHERE f.user_id = $userId
        ");
    }

    // Гарантируем наличие плейлиста "Заблокированные"
    $dcheck = $db->prepare("SELECT id FROM playlists WHERE user_id=? AND is_dislike=1");
    $dcheck->bind_param('i', $userId);
    $dcheck->execute();
    $dcheckRes = $dcheck->get_result();
    if ($dcheckRes->num_rows === 0) {
        $dins = $db->prepare("INSERT INTO playlists (user_id, name, is_dislike) VALUES (?, 'Заблокированные', 1)");
        $dins->bind_param('i', $userId);
        $dins->execute();
        $dins->close();
        $dislikePlaylistId = (int)$db->insert_id;
    } else {
        $dislikePlaylistId = (int)$dcheckRes->fetch_assoc()['id'];
    }
    $dcheck->close();

    // Синхронизируем дизлайки одним запросом (было: цикл N SELECT + N INSERT)
    if ($dislikePlaylistId) {
        syncDislikes($db, $dislikePlaylistId, $userId);
    }

    $res = $db->prepare("
        SELECT p.id, p.name, p.cover, p.is_favorite, p.is_dislike, p.created_at, p.is_shared,
               COUNT(pt.id) AS track_count,
               (SELECT COUNT(*) FROM playlist_likes pl WHERE pl.playlist_id = p.id) AS like_count
        FROM playlists p
        LEFT JOIN playlist_tracks pt ON pt.playlist_id = p.id
        WHERE p.user_id = ?
        GROUP BY p.id
        ORDER BY p.is_favorite DESC, p.is_dislike DESC, p.created_at ASC
    ");
    $res->bind_param('i', $userId);
    $res->execute();
    $rows = $res->get_result()->fetch_all(MYSQLI_ASSOC);
    $res->close();

    $playlists = array_map(fn($r) => [
        'id'          => (int)$r['id'],
        'name'        => $r['name'],
        'cover'       => $r['cover'],
        'is_favorite' => (bool)$r['is_favorite'],
        'is_dislike'  => (bool)$r['is_dislike'],
        'track_count' => (int)$r['track_count'],
        'created_at'  => $r['created_at'],
        'is_shared'   => (bool)$r['is_shared'],
        'like_count'  => (int)$r['like_count'],
    ], $rows);

    echo json_encode(['success'=>true,'playlists'=>$playlists]);
}

// ── ПОЛУЧИТЬ ТРЕКИ ПЛЕЙЛИСТА ─────────────────────────────────
elseif ($action === 'get_tracks') {
    $playlistId = (int)($input['playlist_id'] ?? $_GET['playlist_id'] ?? 0);
    if (!$playlistId) die(json_encode(['success'=>false,'error'=>'playlist_id required']));

    // Синхронизируем системные плейлисты одним запросом
    $plInfo = $db->query("SELECT user_id, is_dislike, is_favorite FROM playlists WHERE id=$playlistId LIMIT 1");
    if ($plInfo && $plRow = $plInfo->fetch_assoc()) {
        $plUserId = (int)$plRow['user_id'];
        if ($plRow['is_dislike'] && $plUserId) {
            // Было: цикл N SELECT + N INSERT — стало: один INSERT...SELECT
            syncDislikes($db, $playlistId, $plUserId);
        }
        if ($plRow['is_favorite'] && $plUserId) {
            $db->query("
                INSERT IGNORE INTO playlist_tracks (playlist_id, track_id)
                SELECT $playlistId, f.track_id
                FROM favorites f
                WHERE f.user_id = $plUserId
            ");
        }
    }

    $res = $db->query("
        SELECT t.id, t.title, t.audio, t.duration, t.play_count, t.artist,
               t.cover AS track_cover, a.cover AS album_cover, a.title AS album_title, a.id AS album_id,
               COALESCE(AVG(ur.rating),0) AS avg_rating
        FROM playlist_tracks pt
        JOIN tracks t ON t.id = pt.track_id
        LEFT JOIN albums a ON a.id = t.album_id
        LEFT JOIN users_rating ur ON ur.song_id = t.audio
        WHERE pt.playlist_id = $playlistId
        GROUP BY t.id, t.title, t.audio, t.duration, t.play_count, t.artist, t.cover, a.cover, a.title, a.id
        ORDER BY pt.added_at DESC, pt.track_id DESC
    ");
    $tracks = [];
    if ($res) while ($row = $res->fetch_assoc()) {
        $tracks[] = [
            'id'          => (int)$row['id'],
            'title'       => $row['title'],
            'audio'       => $row['audio'],
            'duration'    => (int)$row['duration'],
            'play_count'  => (int)$row['play_count'],
            'artist'      => $row['artist'],
            'cover'       => !empty($row['track_cover']) ? $row['track_cover'] : $row['album_cover'],
            'album_title' => $row['album_title'],
            'album_id'    => (int)$row['album_id'],
            'rating'      => round((float)$row['avg_rating'], 1),
        ];
    }
    echo json_encode(['success'=>true,'tracks'=>$tracks]);
}

// ── СОЗДАТЬ ПЛЕЙЛИСТ ──────────────────────────────────────────
elseif ($action === 'create') {
    $userId = (int)($input['user_id'] ?? 0);
    $name   = trim($input['name'] ?? '');
    $cover  = $input['cover'] ?? null;
    if (!$userId || !$name) die(json_encode(['success'=>false,'error'=>'user_id and name required']));

    $stmt = $db->prepare("INSERT INTO playlists (user_id, name, cover) VALUES (?,?,?)");
    $stmt->bind_param('iss', $userId, $name, $cover);
    $stmt->execute();
    $id = $db->insert_id;
    $stmt->close();
    echo json_encode(['success'=>true,'id'=>(int)$id]);
}

// ── ПЕРЕИМЕНОВАТЬ ПЛЕЙЛИСТ ────────────────────────────────────
elseif ($action === 'rename') {
    $playlistId = (int)($input['playlist_id'] ?? 0);
    $userId     = (int)($input['user_id'] ?? 0);
    $name       = trim($input['name'] ?? '');
    if (!$playlistId || !$userId || !$name) die(json_encode(['success'=>false,'error'=>'Missing params']));

    $stmt = $db->prepare("UPDATE playlists SET name=? WHERE id=? AND user_id=? AND is_favorite=0 AND is_dislike=0");
    $stmt->bind_param('sii', $name, $playlistId, $userId);
    $stmt->execute();
    echo json_encode(['success'=>true]);
}

// ── СМЕНИТЬ ОБЛОЖКУ ──────────────────────────────────────────
elseif ($action === 'set_cover') {
    $playlistId = (int)($input['playlist_id'] ?? 0);
    $userId     = (int)($input['user_id'] ?? 0);
    $cover      = $input['cover'] ?? null;
    if (!$playlistId || !$userId) die(json_encode(['success'=>false,'error'=>'Missing params']));

    $stmt = $db->prepare("UPDATE playlists SET cover=? WHERE id=? AND user_id=? AND is_favorite=0 AND is_dislike=0");
    $stmt->bind_param('sii', $cover, $playlistId, $userId);
    $stmt->execute();
    echo json_encode(['success'=>true]);
}

// ── УДАЛИТЬ ПЛЕЙЛИСТ ─────────────────────────────────────────
elseif ($action === 'delete') {
    $playlistId = (int)($input['playlist_id'] ?? 0);
    $userId     = (int)($input['user_id'] ?? 0);
    if (!$playlistId || !$userId) die(json_encode(['success'=>false,'error'=>'Missing params']));

    $stmt = $db->prepare("DELETE FROM playlists WHERE id=? AND user_id=? AND is_favorite=0 AND is_dislike=0");
    $stmt->bind_param('ii', $playlistId, $userId);
    $stmt->execute();
    // Чистим связанные данные только если плейлист реально удалён (и принадлежал этому пользователю)
    if ($stmt->affected_rows > 0) {
        $db->query("DELETE FROM playlist_tracks WHERE playlist_id=$playlistId");
        $db->query("DELETE FROM playlist_likes WHERE playlist_id=$playlistId");
    }
    $stmt->close();
    echo json_encode(['success'=>true]);
}

// ── ДОБАВИТЬ ТРЕК В ПЛЕЙЛИСТ(Ы) ──────────────────────────────
elseif ($action === 'add_track') {
    $playlistIds = array_map('intval', $input['playlist_ids'] ?? []);
    $trackId     = (int)($input['track_id'] ?? 0);
    $userId      = (int)($input['user_id'] ?? 0);
    if (empty($playlistIds) || !$trackId || !$userId) die(json_encode(['success'=>false,'error'=>'Missing params']));

    // Было: SELECT внутри foreach для каждого плейлиста
    // Стало: один SELECT всех разрешённых плейлистов, потом batch INSERT
    $ids     = implode(',', $playlistIds);
    $allowed = $db->query("SELECT id FROM playlists WHERE id IN ($ids) AND user_id=$userId");
    $ins     = $db->prepare("INSERT IGNORE INTO playlist_tracks (playlist_id, track_id) VALUES (?,?)");
    if ($allowed) {
        while ($row = $allowed->fetch_assoc()) {
            $pid = (int)$row['id'];
            $ins->bind_param('ii', $pid, $trackId);
            $ins->execute();
        }
    }
    $ins->close();
    echo json_encode(['success'=>true]);
}

// ── УБРАТЬ ТРЕК ИЗ ПЛЕЙЛИСТА ─────────────────────────────────
elseif ($action === 'remove_track') {
    $playlistId = (int)($input['playlist_id'] ?? 0);
    $trackId    = (int)($input['track_id'] ?? 0);
    $userId     = (int)($input['user_id'] ?? 0);
    if (!$playlistId || !$trackId || !$userId) die(json_encode(['success'=>false,'error'=>'Missing params']));

    $chk = $db->query("SELECT is_favorite, is_dislike FROM playlists WHERE id=$playlistId AND user_id=$userId");
    if ($chk && $row = $chk->fetch_assoc()) {
        if ($row['is_favorite']) {
            $db->query("DELETE FROM favorites WHERE user_id=$userId AND track_id=$trackId");
        }
        if ($row['is_dislike']) {
            $audioRes = $db->query("SELECT audio FROM tracks WHERE id=$trackId LIMIT 1");
            if ($audioRes && $audioRow = $audioRes->fetch_assoc()) {
                $safeAudio = $db->real_escape_string($audioRow['audio']);
                $db->query("DELETE FROM track_dislikes WHERE user_id=$userId AND track_audio='$safeAudio'");
            }
        }
    }
    $db->query("DELETE FROM playlist_tracks WHERE playlist_id=$playlistId AND track_id=$trackId");
    echo json_encode(['success'=>true]);
}

// ── ПОЛУЧИТЬ СОСТОЯНИЕ ТРЕКА В ПЛЕЙЛИСТАХ ────────────────────
elseif ($action === 'get_track_playlists') {
    $trackId = (int)($input['track_id'] ?? $_GET['track_id'] ?? 0);
    $userId  = (int)($input['user_id'] ?? $_GET['user_id'] ?? 0);
    if (!$trackId || !$userId) die(json_encode(['success'=>false,'error'=>'Missing params']));

    $res = $db->query("
        SELECT p.id, p.name, p.is_favorite, p.is_dislike,
               (SELECT COUNT(*) FROM playlist_tracks pt WHERE pt.playlist_id=p.id AND pt.track_id=$trackId) AS has_track
        FROM playlists p
        WHERE p.user_id = $userId
        ORDER BY p.is_favorite DESC, p.created_at ASC
    ");
    $playlists = [];
    if ($res) while ($row = $res->fetch_assoc()) {
        $playlists[] = [
            'id'          => (int)$row['id'],
            'name'        => $row['name'],
            'is_favorite' => (bool)$row['is_favorite'],
            'is_dislike'  => (bool)$row['is_dislike'],
            'has_track'   => (bool)$row['has_track'],
        ];
    }
    echo json_encode(['success'=>true,'playlists'=>$playlists]);
}

// ── ОПУБЛИКОВАТЬ / СНЯТЬ С ПУБЛИКАЦИИ ПЛЕЙЛИСТ ───────────────
elseif ($action === 'share') {
    $playlistId = (int)($input['playlist_id'] ?? 0);
    $userId     = (int)($input['user_id'] ?? 0);
    $shared     = !empty($input['shared']) ? 1 : 0;
    if (!$playlistId || !$userId) die(json_encode(['success'=>false,'error'=>'Missing params']));

    $stmt = $db->prepare("SELECT id, is_favorite, is_dislike FROM playlists WHERE id=? AND user_id=? LIMIT 1");
    $stmt->bind_param('ii', $playlistId, $userId);
    $stmt->execute();
    $pl = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    if (!$pl) die(json_encode(['success'=>false,'error'=>'Плейлист не найден']));
    if ($pl['is_favorite'] || $pl['is_dislike']) {
        die(json_encode(['success'=>false,'error'=>'Этот плейлист нельзя опубликовать']));
    }
    if ($shared) {
        $cnt = (int)$db->query("SELECT COUNT(*) AS c FROM playlist_tracks WHERE playlist_id=$playlistId")->fetch_assoc()['c'];
        if ($cnt === 0) die(json_encode(['success'=>false,'error'=>'Нельзя поделиться пустым плейлистом — сначала добавьте треки']));
    }

    if ($shared) {
        $upd = $db->prepare("UPDATE playlists SET is_shared=1, shared_at=UTC_TIMESTAMP() WHERE id=? AND user_id=?");
    } else {
        $upd = $db->prepare("UPDATE playlists SET is_shared=0, shared_at=NULL WHERE id=? AND user_id=?");
    }
    $upd->bind_param('ii', $playlistId, $userId);
    $upd->execute();
    $upd->close();
    echo json_encode(['success'=>true, 'is_shared'=>(bool)$shared]);
}

// ── ОПУБЛИКОВАННЫЕ ПЛЕЙЛИСТЫ (главная страница) ───────────────
elseif ($action === 'get_shared_playlists') {
    $viewerId = (int)($input['user_id'] ?? $_GET['user_id'] ?? 0);
    $limit    = (int)($input['limit'] ?? $_GET['limit'] ?? 12);
    if ($limit < 1)  $limit = 12;
    if ($limit > 50) $limit = 50;

    // Плейлисты администраторов («Выбор авторов сайта») идут первыми, дальше — свежие
    $res = $db->query(sharedPlaylistsSelect($viewerId) . "
        WHERE p.is_shared = 1 AND p.is_favorite = 0 AND p.is_dislike = 0
          AND EXISTS (SELECT 1 FROM playlist_tracks x WHERE x.playlist_id = p.id)
        ORDER BY (u.role = 'admin') DESC, p.shared_at DESC, p.id DESC
        LIMIT $limit
    ");
    $out = [];
    if ($res) while ($row = $res->fetch_assoc()) $out[] = mapSharedPlaylistRow($row);
    echo json_encode(['success'=>true,'playlists'=>$out], JSON_UNESCAPED_UNICODE);
}

// ── ЛАЙК / СНЯТЬ ЛАЙК С ПЛЕЙЛИСТА ─────────────────────────────
elseif ($action === 'toggle_like') {
    $playlistId = (int)($input['playlist_id'] ?? 0);
    $userId     = (int)($input['user_id'] ?? 0);
    if (!$playlistId || !$userId) die(json_encode(['success'=>false,'error'=>'Missing params']));

    $u = $db->query("SELECT id FROM users WHERE id=$userId LIMIT 1");
    if (!$u || $u->num_rows === 0) die(json_encode(['success'=>false,'error'=>'Пользователь не найден']));

    $stmt = $db->prepare("SELECT user_id FROM playlists WHERE id=? AND is_shared=1 AND is_favorite=0 AND is_dislike=0 LIMIT 1");
    $stmt->bind_param('i', $playlistId);
    $stmt->execute();
    $pl = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$pl) die(json_encode(['success'=>false,'error'=>'Плейлист не найден или недоступен']));
    if ((int)$pl['user_id'] === $userId) {
        die(json_encode(['success'=>false,'error'=>'Нельзя лайкнуть собственный плейлист']));
    }

    $chk = $db->prepare("SELECT id FROM playlist_likes WHERE user_id=? AND playlist_id=? LIMIT 1");
    $chk->bind_param('ii', $userId, $playlistId);
    $chk->execute();
    $liked = $chk->get_result()->num_rows > 0;
    $chk->close();

    if ($liked) {
        $q = $db->prepare("DELETE FROM playlist_likes WHERE user_id=? AND playlist_id=?");
    } else {
        $q = $db->prepare("INSERT IGNORE INTO playlist_likes (user_id, playlist_id) VALUES (?,?)");
    }
    $q->bind_param('ii', $userId, $playlistId);
    $q->execute();
    $q->close();

    $likeCount = (int)$db->query("SELECT COUNT(*) AS c FROM playlist_likes WHERE playlist_id=$playlistId")->fetch_assoc()['c'];
    echo json_encode(['success'=>true, 'liked'=>!$liked, 'like_count'=>$likeCount]);
}

// ── ПОНРАВИВШИЕСЯ ПЛЕЙЛИСТЫ ПОЛЬЗОВАТЕЛЯ (вкладка профиля) ────
elseif ($action === 'get_liked_playlists') {
    $userId = (int)($input['user_id'] ?? $_GET['user_id'] ?? 0);
    if (!$userId) die(json_encode(['success'=>false,'error'=>'user_id required']));

    // Если автор снял плейлист с публикации — он пропадает и из понравившихся
    // (запись о лайке сохраняется и вернётся, если плейлист опубликуют снова)
    $res = $db->query(sharedPlaylistsSelect($userId) . "
        JOIN playlist_likes mylike ON mylike.playlist_id = p.id AND mylike.user_id = $userId
        WHERE p.is_shared = 1 AND p.is_favorite = 0 AND p.is_dislike = 0
        ORDER BY mylike.created_at DESC, mylike.id DESC
    ");
    $out = [];
    if ($res) while ($row = $res->fetch_assoc()) $out[] = mapSharedPlaylistRow($row);
    echo json_encode(['success'=>true,'playlists'=>$out], JSON_UNESCAPED_UNICODE);
}

else {
    echo json_encode(['success'=>false,'error'=>'Unknown action']);
}

$db->close();
