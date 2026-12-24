<?php
require_once __DIR__ . '/royale_invites.php';
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/achievement_meta.php';
require_once __DIR__ . '/suggestions_common.php';
api_headers();

$db = db_connect();
ensure_publish_at_columns($db);

// Таблица фит-приглашений
// CREATE TABLE выполняется один раз при деплое (см. create_indexes.sql)

// Таблица фит-артистов трека
// CREATE TABLE выполняется один раз при деплое (см. create_indexes.sql)

$action = $_GET['action'] ?? ($_POST['action'] ?? '');
$input  = json_decode(file_get_contents('php://input'), true) ?? [];
$action = $action ?: ($input['action'] ?? '');

// ── ОТПРАВИТЬ ПРИГЛАШЕНИЕ ──────────────────────────────────
if ($action === 'send') {
    $trackId    = (int)($input['track_id'] ?? 0);
    $fromUserId = (int)($input['from_user_id'] ?? 0);
    $toUserIds  = $input['to_user_ids'] ?? [];

    if (!$trackId || !$fromUserId || empty($toUserIds)) {
        die(json_encode(['success'=>false,'error'=>'Missing params']));
    }

    $ins = $db->prepare('INSERT IGNORE INTO feat_invites (track_id, from_user_id, to_user_id) VALUES (?,?,?)');
    foreach ($toUserIds as $toId) {
        $toId = (int)$toId;
        $ins->bind_param('iii', $trackId, $fromUserId, $toId);
        $ins->execute();
    }
    $ins->close();
    echo json_encode(['success'=>true]);
}

// ── ПОЛУЧИТЬ УВЕДОМЛЕНИЯ (pending invites) ────────────────
elseif ($action === 'get_notifications') {
    $userId = (int)($input['user_id'] ?? $_GET['user_id'] ?? 0);
    if (!$userId) die(json_encode(['success'=>false,'error'=>'user_id required']));

    $res = $db->prepare("
        SELECT fi.id, fi.track_id, fi.from_user_id, fi.created_at,
               t.title AS track_title, t.cover AS track_cover,
               u.username AS from_username
        FROM feat_invites fi
        JOIN tracks t  ON t.id = fi.track_id
        JOIN users  u  ON u.id = fi.from_user_id
        WHERE fi.to_user_id = ? AND fi.status = 'pending'
        ORDER BY fi.created_at DESC
    ");
    $res->bind_param('i', $userId);
    $res->execute();
    $rows = $res->get_result()->fetch_all(MYSQLI_ASSOC);
    $res->close();
    echo json_encode(['success'=>true,'invites'=>$rows]);
}

// ── ВСЕ УВЕДОМЛЕНИЯ СРАЗУ (фиты + ачивки + шахматные приглашения) ────
elseif ($action === 'get_all_notifications') {
    $userId = (int)($input['user_id'] ?? $_GET['user_id'] ?? 0);
    if (!$userId) die(json_encode(['success'=>false,'error'=>'user_id required']));

    // 1. Фит-приглашения
    $res = $db->prepare("
        SELECT fi.id, fi.track_id, fi.from_user_id, fi.created_at,
               t.title AS track_title, t.cover AS track_cover,
               u.username AS from_username
        FROM feat_invites fi
        JOIN tracks t ON t.id = fi.track_id
        JOIN users  u ON u.id = fi.from_user_id
        WHERE fi.to_user_id = ? AND fi.status = 'pending'
        ORDER BY fi.created_at DESC
    ");
    $res->bind_param('i', $userId);
    $res->execute();
    $featInvites = $res->get_result()->fetch_all(MYSQLI_ASSOC);
    $res->close();

    // 2. Ачивки — синхронизируем новые из user_achievements, затем отдаём непрочитанные
    $achievements = [];
    $achTableCheck = $db->query("SHOW TABLES LIKE 'achievement_notifications'");
    if ($achTableCheck && $achTableCheck->num_rows > 0) {
        $sync = $db->query("
            SELECT ua.achievement_key
            FROM user_achievements ua
            LEFT JOIN achievement_notifications an
                ON an.user_id = ua.user_id AND an.achievement_key = ua.achievement_key
            WHERE ua.user_id = $userId AND an.id IS NULL
        ");
        if ($sync && $sync->num_rows > 0) {
            $ins = $db->prepare("INSERT IGNORE INTO achievement_notifications (user_id, achievement_key, is_read) VALUES (?, ?, 0)");
            while ($row = $sync->fetch_assoc()) {
                $key = $row['achievement_key'];
                $ins->bind_param('is', $userId, $key);
                $ins->execute();
            }
            $ins->close();
        }

        $res2 = $db->prepare("
            SELECT id, achievement_key, created_at
            FROM achievement_notifications
            WHERE user_id = ? AND is_read = 0
            ORDER BY created_at DESC LIMIT 50
        ");
        if ($res2) {
            $res2->bind_param('i', $userId);
            $res2->execute();
            $rawAchievements = $res2->get_result()->fetch_all(MYSQLI_ASSOC);
            $res2->close();

            // Обогащаем каждую запись именем/иконкой/редкостью ачивки,
            // иначе на фронте показывается "undefined" вместо названия
            foreach ($rawAchievements as $row) {
                $meta = get_achievement_meta($row['achievement_key']);
                $achievements[] = [
                    'id'              => (int)$row['id'],
                    'achievement_key' => $row['achievement_key'],
                    'name'            => $meta['name'],
                    'icon'            => $meta['icon'],
                    'rarity'          => $meta['rarity'],
                    'earned_at'       => $row['created_at'],
                ];
            }
        }
    }

    // 3. Шахматные приглашения
    $chessInvites = [];
    $res3 = $db->query("SHOW TABLES LIKE 'chess_invites'");
    if ($res3 && $res3->num_rows > 0) {
        $s = $db->prepare("
            SELECT ci.id, ci.from_user, ci.created_at,
                   u.username, u.avatar
            FROM chess_invites ci
            JOIN users u ON u.id = ci.from_user
            WHERE ci.to_user = ? AND ci.status = 'pending'
            ORDER BY ci.created_at DESC LIMIT 20
        ");
        $s->bind_param('i', $userId);
        $s->execute();
        $chessInvites = $s->get_result()->fetch_all(MYSQLI_ASSOC);
        $s->close();
    }
    $chessInvites = array_merge(royale_invites($db,$userId), $chessInvites);

    // 4. Предложка — уведомления только для администраторов (для остальных пусто)
    $suggestionNotifs = fetch_suggestion_notifications($db, $userId);

    echo json_encode([
        'success'      => true,
        'invites'      => $featInvites,
        'notifications'=> $achievements,
        'game_invites' => $chessInvites,
        'suggestions'  => $suggestionNotifs,
    ]);
}

// ── ОТВЕТИТЬ НА ПРИГЛАШЕНИЕ ───────────────────────────────
elseif ($action === 'respond') {
    $inviteId = (int)($input['invite_id'] ?? 0);
    $userId   = (int)($input['user_id']   ?? 0);
    $accept   = !empty($input['accept']);

    if (!$inviteId || !$userId) die(json_encode(['success'=>false,'error'=>'Missing params']));

    // Читаем инвайт
    $s = $db->prepare('SELECT track_id, to_user_id FROM feat_invites WHERE id=? AND to_user_id=?');
    $s->bind_param('ii', $inviteId, $userId);
    $s->execute();
    $s->bind_result($trackId, $toUserId);
    $s->fetch();
    $s->close();

    if (!$trackId) die(json_encode(['success'=>false,'error'=>'Invite not found']));

    $status = $accept ? 'accepted' : 'declined';
    $upd = $db->prepare("UPDATE feat_invites SET status=? WHERE id=?");
    $upd->bind_param('si', $status, $inviteId);
    $upd->execute();
    $upd->close();

    if ($accept) {
        // Добавляем пользователя в фит
        $uname = $db->query("SELECT username FROM users WHERE id=$userId")->fetch_assoc()['username'];
        $ins = $db->prepare('INSERT IGNORE INTO track_feats (track_id, user_id, username) VALUES (?,?,?)');
        $ins->bind_param('iis', $trackId, $userId, $uname);
        $ins->execute();
        $ins->close();
    }

    echo json_encode(['success'=>true, 'status'=>$status]);
}

// ── ПОЛУЧИТЬ ФИТ-АРТИСТОВ ТРЕКА ───────────────────────────
elseif ($action === 'get_feats') {
    $trackId = (int)($_GET['track_id'] ?? $input['track_id'] ?? 0);
    if (!$trackId) die(json_encode(['success'=>false,'error'=>'track_id required']));

    $res = $db->query("SELECT username FROM track_feats WHERE track_id=$trackId");
    $names = [];
    while ($row = $res->fetch_assoc()) $names[] = $row['username'];
    echo json_encode(['success'=>true,'feats'=>$names]);
}

// ── ПОЛУЧИТЬ ФИТЫ ДЛЯ СПИСКА ТРЕКОВ ─────────────────────
elseif ($action === 'get_feats_bulk') {
    $trackIds = array_map('intval', $input['track_ids'] ?? []);
    if (empty($trackIds)) die(json_encode(['success'=>true,'feats'=>[]]));

    $ids = implode(',', $trackIds);
    $res = $db->query("SELECT track_id, username FROM track_feats WHERE track_id IN ($ids)");
    $map = [];
    while ($row = $res->fetch_assoc()) {
        $map[$row['track_id']][] = $row['username'];
    }
    echo json_encode(['success'=>true,'feats'=>$map]);
}

// ── АЛЬБОМЫ ГДЕ ПОЛЬЗОВАТЕЛЬ НА ФИТЕ В 80%+ ТРЕКОВ ──────────
elseif ($action === 'get_feat_albums') {
    $userId = (int)($input['user_id'] ?? $_GET['user_id'] ?? 0);
    if (!$userId) die(json_encode(['success'=>false,'error'=>'user_id required']));

    // Получаем треки где пользователь на фите
    $res = $db->query("SELECT track_id FROM track_feats WHERE user_id=$userId");
    $featTrackIds = [];
    while ($row = $res->fetch_assoc()) $featTrackIds[] = (int)$row['track_id'];

    if (empty($featTrackIds)) {
        echo json_encode(['success'=>true,'albums'=>[]]);
        $db->close();
        exit;
    }

    $ids = implode(',', $featTrackIds);

    // Для каждого альбома считаем: сколько всего треков и сколько из них наш фит
    $res = $db->query("
        SELECT
            a.id        AS album_id,
            a.title     AS album_title,
            a.cover     AS album_cover,
            a.artist    AS album_artist,
            a.release_date,
            COUNT(t.id) AS total_tracks,
            SUM(CASE WHEN t.id IN ($ids) THEN 1 ELSE 0 END) AS feat_tracks
        FROM albums a
        JOIN tracks t ON t.album_id = a.id
        WHERE " . sql_published('a') . "
        GROUP BY a.id, a.title, a.cover, a.artist, a.release_date
        HAVING feat_tracks / total_tracks >= 0.8
           AND total_tracks > 0
        ORDER BY a.release_date DESC, a.id DESC
    ");

    $albums = [];
    while ($row = $res->fetch_assoc()) {
        $albums[] = [
            'id'           => (int)$row['album_id'],
            'title'        => $row['album_title'],
            'cover'        => $row['album_cover'],
            'artist'       => $row['album_artist'],
            'release_date' => $row['release_date'],
            'track_count'  => (int)$row['total_tracks'],
        ];
    }
    echo json_encode(['success'=>true,'albums'=>$albums]);
}

else {
    echo json_encode(['success'=>false,'error'=>'Unknown action']);
}

$db->close();