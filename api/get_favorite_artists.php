<?php
/**
 * get_favorite_artists.php — «Любимые исполнители» пользователя за последние 30 дней.
 *
 * GET ?user_id=ID[&days=30][&limit=5]
 *
 * Считает по журналу track_play_log (одна строка = одно прослушивание трека
 * этим пользователем) и группирует по исполнителю трека (tracks.artist).
 * plays — сколько прослушиваний треков артиста за период (повторы одного
 * трека считаются, как и в общей статистике «Треков прослушано»).
 * Фиты (track_feats) здесь не учитываются — только основной исполнитель.
 */
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
ensure_track_play_log_table($db);

$userId = isset($_GET['user_id']) ? (int)$_GET['user_id'] : 0;
if (!$userId) {
    http_response_code(400);
    die(json_encode(['success' => false, 'error' => 'user_id required']));
}

$days  = isset($_GET['days'])  ? max(1, min(90, (int)$_GET['days']))  : 30;
$limit = isset($_GET['limit']) ? max(1, min(20, (int)$_GET['limit'])) : 5;

try {
    $stmt = $db->prepare("
        SELECT t.artist,
               COUNT(*)  AS plays,
               u.id      AS artist_user_id,
               u.avatar  AS avatar
        FROM track_play_log tpl
        INNER JOIN tracks t ON t.id = tpl.track_id
        LEFT JOIN users u   ON u.username = t.artist
        WHERE tpl.listener_id = ?
          AND tpl.played_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
          AND t.artist IS NOT NULL AND t.artist <> ''
        GROUP BY t.artist, u.id, u.avatar
        ORDER BY plays DESC, MAX(tpl.played_at) DESC
        LIMIT ?
    ");
    $stmt->bind_param('iii', $userId, $days, $limit);
    $stmt->execute();
    $res = $stmt->get_result();

    $artists = [];
    while ($row = $res->fetch_assoc()) {
        $artists[] = [
            'artist'  => $row['artist'],
            'plays'   => (int)$row['plays'],
            'user_id' => $row['artist_user_id'] !== null ? (int)$row['artist_user_id'] : null,
            'avatar'  => !empty($row['avatar']) ? $row['avatar'] : 'images/default-avatar.png',
        ];
    }
    $stmt->close();

    echo json_encode(['success' => true, 'days' => $days, 'artists' => $artists]);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
$db->close();
