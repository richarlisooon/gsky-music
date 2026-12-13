<?php
// get_release_stats.php — статистика релизов артиста для вкладки "Статистика релизов"
// GET params:
//   action    = summary | top_albums | top_tracks | top_listeners
//   user_id   = ID пользователя-артиста (обязателен)
//   period    = all | 2w  (по умолчанию all)
//   limit     = кол-во позиций в топах (по умолчанию 10, максимум 50)
require_once __DIR__ . '/config.php';
api_headers();
header('Cache-Control: no-store, no-cache, must-revalidate');
header('Pragma: no-cache');

$db = db_connect();
ensure_track_play_log_table($db);
ensure_rating_history_columns($db);

$userId = isset($_GET['user_id']) ? (int)$_GET['user_id'] : 0;
$action = isset($_GET['action']) ? $_GET['action'] : 'summary';
$period = (isset($_GET['period']) && $_GET['period'] === '2w') ? '2w' : 'all';
$limit  = isset($_GET['limit']) ? min(50, max(1, (int)$_GET['limit'])) : 10;

if (!$userId) {
    http_response_code(400);
    die(json_encode(['success' => false, 'error' => 'user_id required']));
}

// Условие периода для join с track_play_log.played_at
$periodCond = ($period === '2w') ? 'AND tpl.played_at >= (NOW() - INTERVAL 14 DAY)' : '';

try {
    // Имя артиста (треки/альбомы привязаны по полю artist = username)
    $stmt = $db->prepare('SELECT username FROM users WHERE id=?');
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $stmt->bind_result($username);
    $stmt->fetch();
    $stmt->close();

    if (!$username) {
        http_response_code(404);
        die(json_encode(['success' => false, 'error' => 'User not found']));
    }
    $safeUsername = $db->real_escape_string($username);

    // Треки, где пользователь указан как фит (feat) у другого артиста —
    // они тоже должны учитываться в статистике релизов (последние оценки,
    // топ треков/альбомов), а не только собственные треки пользователя.
    $featTrackIds = [];
    $stmt = $db->prepare('SELECT track_id FROM track_feats WHERE user_id = ?');
    if ($stmt) {
        $stmt->bind_param('i', $userId);
        $stmt->execute();
        $res = $stmt->get_result();
        while ($row = $res->fetch_assoc()) {
            $featTrackIds[] = (int)$row['track_id'];
        }
        $stmt->close();
    }
    // Условие "трек принадлежит артисту ИЛИ артист указан на нём фитом"
    $featIdsStr = !empty($featTrackIds) ? implode(',', $featTrackIds) : '0';
    $ownerOrFeatCond = "(t.artist = '$safeUsername' OR t.id IN ($featIdsStr))";

    switch ($action) {

        // ───────────────────────────────────────────────────────────
        // СВОДНАЯ СТАТИСТИКА: часы прослушивания, лайки/дизлайки, последние оценки
        // ───────────────────────────────────────────────────────────
        case 'summary': {
            // За всё время: берём накопленный счётчик tracks.play_count (без
            // привязки ко времени и без разбивки по слушателям — так как
            // track_play_log появилась недавно и не содержит старых данных).
            // За последние 2 недели: точные данные из журнала track_play_log;
            // собственные прослушивания артистом своих же треков не считаем —
            // это статистика про то, сколько вас слушают ДРУГИЕ.
            if ($period === 'all') {
                $allQ = "
                    SELECT COALESCE(SUM(t.play_count * t.duration), 0) AS total_seconds, COALESCE(SUM(t.play_count), 0) AS play_count
                    FROM tracks t
                    WHERE $ownerOrFeatCond
                ";
                $res = $db->query($allQ);
                $row = $res ? $res->fetch_assoc() : ['total_seconds' => 0, 'play_count' => 0];
                $totalSeconds = (float)($row['total_seconds'] ?? 0);
                $playCount    = (int)($row['play_count'] ?? 0);
            } else {
                $hoursQuery = "
                    SELECT COALESCE(SUM(t.duration), 0) AS total_seconds, COUNT(tpl.id) AS play_count
                    FROM track_play_log tpl
                    JOIN tracks t ON t.id = tpl.track_id
                    WHERE $ownerOrFeatCond
                      AND (tpl.listener_id IS NULL OR tpl.listener_id != $userId)
                      $periodCond
                ";
                $res = $db->query($hoursQuery);
                $row = $res ? $res->fetch_assoc() : ['total_seconds' => 0, 'play_count' => 0];
                $totalSeconds = (float)($row['total_seconds'] ?? 0);
                $playCount    = (int)($row['play_count'] ?? 0);
            }

            // Лайки (избранное) на треки пользователя
            $likesCount = 0;
            $hasFavCreated = table_has_column($db, 'favorites', 'created_at');
            $favPeriodCond = ($period === '2w' && $hasFavCreated) ? 'AND f.created_at >= (NOW() - INTERVAL 14 DAY)' : '';
            $favQ = "
                SELECT COUNT(*) AS c FROM favorites f
                JOIN tracks t ON t.id = f.track_id
                WHERE $ownerOrFeatCond $favPeriodCond
            ";
            $res = $db->query($favQ);
            if ($res) $likesCount = (int)($res->fetch_assoc()['c'] ?? 0);

            // Дизлайки на треки пользователя
            // Сравниваем по имени файла (а не по полному пути audio), т.к. в
            // track_dislikes.track_audio путь может храниться в другом базовом
            // формате, чем tracks.audio — так же, как это уже сделано в
            // toggle_dislike.php (фолбэк по basename) и в DislikeManager.isBlocked()
            // на фронтенде.
            // COLLATE обязателен: колонки tracks.audio и track_dislikes.track_audio
            // созданы с разными collation (utf8mb4_unicode_ci / utf8mb4_0900_ai_ci),
            // из-за чего прямое сравнение падает с ошибкой MySQL #1267.
            $dislikesCount = 0;
            $dlPeriodCond = ($period === '2w') ? 'AND d.created_at >= (NOW() - INTERVAL 14 DAY)' : '';
            $dlQ = "
                SELECT COUNT(*) AS c FROM track_dislikes d
                JOIN tracks t
                    ON SUBSTRING_INDEX(t.audio, '/', -1) COLLATE utf8mb4_unicode_ci
                     = SUBSTRING_INDEX(d.track_audio, '/', -1) COLLATE utf8mb4_unicode_ci
                WHERE $ownerOrFeatCond $dlPeriodCond
            ";
            $res = $db->query($dlQ);
            if ($res) {
                $dislikesCount = (int)($res->fetch_assoc()['c'] ?? 0);
            } else {
                // Фолбэк без условия периода на случай ошибки в запросе
                $res2 = $db->query("
                    SELECT COUNT(*) AS c FROM track_dislikes d
                    JOIN tracks t
                        ON SUBSTRING_INDEX(t.audio, '/', -1) COLLATE utf8mb4_unicode_ci
                         = SUBSTRING_INDEX(d.track_audio, '/', -1) COLLATE utf8mb4_unicode_ci
                    WHERE $ownerOrFeatCond
                ");
                if ($res2) $dislikesCount = (int)($res2->fetch_assoc()['c'] ?? 0);
            }

            // 10 последних оценок на треки пользователя (без фильтра периода — всегда последние 10)
            $ratings = [];
            $ratQ = "
                SELECT
                    ur.id AS rating_id, ur.rating AS rating,
                    ur.old_rating AS old_rating, ur.updated_at AS updated_at,
                    ur.created_at AS rated_at,
                    u.id AS user_id, u.username AS username, u.avatar AS avatar, u.equipped_frame AS equipped_frame,
                    t.id AS track_id, t.title AS track_title, t.artist AS track_artist,
                    t.audio AS track_audio, t.cover AS track_cover, t.duration AS track_duration
                FROM users_rating ur
                JOIN tracks t ON t.audio = ur.song_id
                JOIN users u ON u.id = ur.user_id
                WHERE $ownerOrFeatCond
                ORDER BY COALESCE(ur.updated_at, ur.created_at) DESC, ur.id DESC
                LIMIT 10
            ";
            $res = $db->query($ratQ);
            if ($res) {
                while ($r = $res->fetch_assoc()) {
                    $oldRating = null;
                    if ($r['old_rating'] !== null && (float)$r['old_rating'] !== (float)$r['rating']) {
                        $oldRating = round((float)$r['old_rating'], 1);
                    }
                    $ratings[] = [
                        'id'         => (int)$r['rating_id'],
                        'rating'     => round((float)$r['rating'], 1),
                        'old_rating' => $oldRating,
                        'rated_at'   => $r['updated_at'] ?: $r['rated_at'],
                        'user'     => [
                            'id'             => (int)$r['user_id'],
                            'username'       => $r['username'],
                            'avatar'         => $r['avatar'] ?: 'images/default-avatar.png',
                            'equipped_frame' => $r['equipped_frame'] ?: null,
                        ],
                        'track'    => [
                            'id'       => (int)$r['track_id'],
                            'title'    => $r['track_title'],
                            'artist'   => $r['track_artist'],
                            'audio'    => $r['track_audio'],
                            'cover'    => $r['track_cover'] ?: 'images/default-cover.png',
                            'duration' => (float)($r['track_duration'] ?: 0),
                        ],
                    ];
                }
            }

            echo json_encode([
                'success'        => true,
                'period'         => $period,
                'total_seconds'  => (int)$totalSeconds,
                'play_count'     => $playCount,
                'likes_count'    => $likesCount,
                'dislikes_count' => $dislikesCount,
                'recent_ratings' => $ratings,
                'has_favorites_period_data' => $hasFavCreated,
            ], JSON_UNESCAPED_UNICODE);
            break;
        }

        // ───────────────────────────────────────────────────────────
        // ТОП-10 САМЫХ ПРОСЛУШИВАЕМЫХ АЛЬБОМОВ ПОЛЬЗОВАТЕЛЯ
        // ───────────────────────────────────────────────────────────
        case 'top_albums': {
            $items = [];
            if ($period === 'all') {
                // За всё время считаем по накопленному счётчику tracks.play_count
                $q = "
                    SELECT a.id, a.title, a.cover, COALESCE(SUM(t.play_count), 0) AS plays
                    FROM albums a
                    JOIN tracks t ON t.album_id = a.id
                    WHERE $ownerOrFeatCond
                    GROUP BY a.id
                    HAVING plays > 0
                    ORDER BY plays DESC
                    LIMIT $limit
                ";
                $res = $db->query($q);
                if ($res) {
                    while ($r = $res->fetch_assoc()) {
                        $items[] = [
                            'id'    => (int)$r['id'],
                            'label' => $r['title'],
                            'cover' => $r['cover'] ?: 'images/default-cover.png',
                            'value' => (int)$r['plays'],
                        ];
                    }
                }
            } else {
                $q = "
                    SELECT a.id, a.title, a.cover, COUNT(tpl.id) AS plays
                    FROM albums a
                    JOIN tracks t ON t.album_id = a.id
                    JOIN track_play_log tpl ON tpl.track_id = t.id
                        AND (tpl.listener_id IS NULL OR tpl.listener_id != $userId)
                        $periodCond
                    WHERE $ownerOrFeatCond
                    GROUP BY a.id
                    HAVING plays > 0
                    ORDER BY plays DESC
                    LIMIT $limit
                ";
                $res = $db->query($q);
                if ($res) {
                    while ($r = $res->fetch_assoc()) {
                        $items[] = [
                            'id'    => (int)$r['id'],
                            'label' => $r['title'],
                            'cover' => $r['cover'] ?: 'images/default-cover.png',
                            'value' => (int)$r['plays'],
                        ];
                    }
                }
            }
            echo json_encode(['success' => true, 'period' => $period, 'items' => $items], JSON_UNESCAPED_UNICODE);
            break;
        }

        // ───────────────────────────────────────────────────────────
        // ТОП-10 САМЫХ ПРОСЛУШИВАЕМЫХ ТРЕКОВ ПОЛЬЗОВАТЕЛЯ
        // ───────────────────────────────────────────────────────────
        case 'top_tracks': {
            $items = [];
            if ($period === 'all') {
                // За всё время считаем по накопленному счётчику tracks.play_count
                $q = "
                    SELECT t.id, t.title, t.cover, t.play_count AS plays
                    FROM tracks t
                    WHERE $ownerOrFeatCond AND t.play_count > 0
                    ORDER BY t.play_count DESC
                    LIMIT $limit
                ";
                $res = $db->query($q);
                if ($res) {
                    while ($r = $res->fetch_assoc()) {
                        $items[] = [
                            'id'    => (int)$r['id'],
                            'label' => $r['title'],
                            'cover' => $r['cover'] ?: 'images/default-cover.png',
                            'value' => (int)$r['plays'],
                        ];
                    }
                }
            } else {
                $q = "
                    SELECT t.id, t.title, t.cover, COUNT(tpl.id) AS plays
                    FROM tracks t
                    JOIN track_play_log tpl ON tpl.track_id = t.id
                        AND (tpl.listener_id IS NULL OR tpl.listener_id != $userId)
                        $periodCond
                    WHERE $ownerOrFeatCond
                    GROUP BY t.id
                    HAVING plays > 0
                    ORDER BY plays DESC
                    LIMIT $limit
                ";
                $res = $db->query($q);
                if ($res) {
                    while ($r = $res->fetch_assoc()) {
                        $items[] = [
                            'id'    => (int)$r['id'],
                            'label' => $r['title'],
                            'cover' => $r['cover'] ?: 'images/default-cover.png',
                            'value' => (int)$r['plays'],
                        ];
                    }
                }
            }
            echo json_encode(['success' => true, 'period' => $period, 'items' => $items], JSON_UNESCAPED_UNICODE);
            break;
        }

        // ───────────────────────────────────────────────────────────
        // ТОП-10 ПОЛЬЗОВАТЕЛЕЙ, КОТОРЫЕ ЧАЩЕ ВСЕГО СЛУШАЮТ ТВОИ ТРЕКИ
        // ───────────────────────────────────────────────────────────
        case 'top_listeners': {
            // Полной истории прослушиваний на сайте нет: track_play_log появился
            // недавно, user_preferences и user_track_prefs устарели/неполны.
            // Поэтому для этого блока всегда показываем только последние 2 недели
            // из актуального журнала track_play_log, независимо от параметра period.
            $items = [];
            $q = "
                SELECT u.id, u.username, u.avatar, COUNT(tpl.id) AS plays
                FROM track_play_log tpl
                JOIN tracks t ON t.id = tpl.track_id
                JOIN users u ON u.id = tpl.listener_id
                WHERE $ownerOrFeatCond AND tpl.listener_id IS NOT NULL AND tpl.listener_id != $userId
                  AND tpl.played_at >= (NOW() - INTERVAL 14 DAY)
                GROUP BY u.id
                ORDER BY plays DESC
                LIMIT $limit
            ";
            $res = $db->query($q);
            if ($res) {
                while ($r = $res->fetch_assoc()) {
                    $items[] = [
                        'id'    => (int)$r['id'],
                        'label' => $r['username'],
                        'cover' => $r['avatar'] ?: 'images/default-avatar.png',
                        'value' => (int)$r['plays'],
                    ];
                }
            }
            echo json_encode(['success' => true, 'period' => '2w', 'items' => $items], JSON_UNESCAPED_UNICODE);
            break;
        }

        default:
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Unknown action']);
    }

} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();