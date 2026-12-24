<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/premia_awards.php';

const PREMIA_YEAR = 2026;
// cover и album — id релизов, track — id треков, freshman и artist — id пользователей
const PREMIA_NOMINEES = [
    'cover'    => [147, 148, 248, 261, 272, 277, 278, 288, 314, 354],
    'freshman' => [67, 55, 72, 51, 71],
    'artist'   => [67, 18, 9, 15, 34, 28, 44, 2, 5, 30],
    'album'    => [157, 182, 221, 298, 314, 320, 334, 343, 351, 238],
    'track'    => [319, 471, 767, 835, 886, 1056, 1164, 1181, 1251, 1671],
];

// Средняя оценка каждого трека — так же, как считают топы сайта
const PREMIA_TRACK_AVG = '(SELECT t2.id AS track_id, AVG(ur.rating) AS r FROM tracks t2
    JOIN users_rating ur ON t2.audio = ur.song_id WHERE %s GROUP BY t2.id)';

function premia_rows(mysqli $db, string $sql): array {
    $res = $db->query($sql);
    if (!$res) throw new Exception($db->error);
    return $res->fetch_all(MYSQLI_ASSOC);
}

function premia_rating($v): ?float { return $v === null ? null : round((float)$v, 1); }

// Карточки номинантов в порядке списка. Чужие голоса сюда не попадают.
function premia_nominees(mysqli $db, string $category, ?array $archiveIds = null): array {
    $ids = $archiveIds === null ? PREMIA_NOMINEES[$category] : array_map("intval", $archiveIds);
    $in  = implode(',', $ids);
    $pub = sql_published('t');
    $items = [];

    if ($category === 'artist' || $category === 'freshman') {
        $own = "SELECT u2.id AS user_id, t.id AS track_id FROM users u2
                JOIN tracks t ON t.artist = u2.username AND $pub WHERE u2.id IN ($in)
                UNION SELECT tf.user_id, tf.track_id FROM track_feats tf
                JOIN tracks t ON t.id = tf.track_id AND $pub WHERE tf.user_id IN ($in)";
        $avg = sprintf(PREMIA_TRACK_AVG, "t2.id IN (SELECT track_id FROM ($own) x)");
        foreach (premia_rows($db, "SELECT u.id, u.username, u.avatar, AVG(a.r) AS rating
                FROM users u LEFT JOIN ($own) o ON o.user_id = u.id
                LEFT JOIN $avg a ON a.track_id = o.track_id
                WHERE u.id IN ($in) GROUP BY u.id") as $row) {
            $items[(int)$row['id']] = [
                'title'  => $row['username'],
                'image'  => $row['avatar'] ?: 'images/default-avatar.png',
                'rating' => premia_rating($row['rating']),
            ];
        }
    } elseif ($category === 'track') {
        $avg = sprintf(PREMIA_TRACK_AVG, "t2.id IN ($in)");
        foreach (premia_rows($db, "SELECT t.id, t.title, COALESCE(NULLIF(t.artist, ''), al.artist COLLATE utf8mb4_general_ci) AS artist,
                COALESCE(NULLIF(t.cover, ''), al.cover) AS cover, a.r AS rating
                FROM tracks t LEFT JOIN albums al ON al.id = t.album_id
                LEFT JOIN $avg a ON a.track_id = t.id
                WHERE t.id IN ($in) AND $pub") as $row) {
            $items[(int)$row['id']] = [
                'title'  => $row['title'],
                'image'  => $row['cover'],
                'artist' => $row['artist'],
                'rating' => premia_rating($row['rating']),
            ];
        }
    } else {
        $avg = sprintf(PREMIA_TRACK_AVG, "t2.album_id IN ($in)");
        foreach (premia_rows($db, "SELECT al.id, al.title, al.artist, al.cover, AVG(a.r) AS rating,
                COUNT(t.id) AS tracks_count
                FROM albums al LEFT JOIN tracks t ON t.album_id = al.id AND $pub
                LEFT JOIN $avg a ON a.track_id = t.id
                WHERE al.id IN ($in) AND " . sql_published('al') . " GROUP BY al.id") as $row) {
            $items[(int)$row['id']] = [
                'title'  => $row['title'],
                'image'  => $row['cover'],
                'artist' => $row['artist'],
                'tracks_count' => (int)$row['tracks_count'],
                'rating' => premia_rating($row['rating']),
            ];
        }
    }

    // Один список соисполнителей и для карточки, и для выдачи наград.
    if (in_array($category, ['track', 'cover', 'album'], true)) {
        $key = $category === 'track' ? 't.id' : 't.album_id';
        $guests = premia_rows($db, "SELECT $key AS nominee, u.id, COALESCE(u.username, tf.username) AS name,
                COUNT(DISTINCT t.id) AS appearances
            FROM track_feats tf JOIN tracks t ON t.id = tf.track_id
            LEFT JOIN users linked ON linked.id = tf.user_id
            LEFT JOIN users u ON u.id = linked.id OR (linked.id IS NULL AND u.username = tf.username)
            WHERE $key IN ($in) AND $pub
            GROUP BY $key, u.id, COALESCE(u.username, tf.username) ORDER BY MIN(tf.id)");
        foreach ($guests as $guest) {
            $id = (int)$guest['nominee'];
            if (!isset($items[$id])) continue;
            $count = $items[$id]['tracks_count'] ?? 1;
            if ($count >= 4 && $guest['appearances'] * 5 < $count * 4) continue;
            $items[$id]['guests'][] = $guest;
        }
    }

    $ordered = [];
    foreach ($ids as $id) {
        if (!isset($items[$id])) continue;
        $item = $items[$id];
        $item['feats'] = implode(', ', array_column($item['guests'] ?? [], 'name'));
        $ordered[] = ['id' => $id] + $item;
    }
    return $ordered;
}

function premia_recipients(mysqli $db, array $item): array {
    if (!array_key_exists('artist', $item)) return [$item['id']];

    $stmt = $db->prepare('SELECT id FROM users WHERE username = TRIM(?)');
    $stmt->bind_param('s', $item['artist']);
    if (!$stmt->execute()) throw new RuntimeException($stmt->error);
    $author = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    $ids = array_column($item['guests'] ?? [], 'id');
    $ids[] = $author['id'] ?? null;
    if (in_array(null, $ids, true)) {
        error_log('premia: нет аккаунта участника у ' . $item['title']);
    }
    return array_unique(array_filter($ids));
}

// Голоса разных номинаций независимы, даже когда совпадают id номинантов.
function premia_count(mysqli $db, array &$awards): array {
    $scores = [];
    $year = PREMIA_YEAR;
    foreach (premia_rows($db, "SELECT category, nominee_id, SUM(votes) AS points
            FROM premia_votes WHERE year = $year GROUP BY category, nominee_id") as $row) {
        $scores[$row['category']][(int)$row['nominee_id']] = (int)$row['points'];
    }

    $results = [];
    foreach (PREMIA_NOMINEES as $category => $ids) {
        $points = array_intersect_key($scores[$category] ?? [], array_flip($ids));
        $best = $points ? max($points) : 0;
        $items = premia_nominees($db, $category);
        foreach ($items as &$item) {
            $item['points'] = $points[$item['id']] ?? 0;
            $item['winner'] = $best > 0 && $item['points'] === $best;
            if ($item['winner']) {
                foreach (premia_recipients($db, $item) as $id) {
                    $awards[premia_award_key($category)][$id] = true;
                }
            }
            unset($item['guests'], $item['tracks_count']);
        }
        unset($item);
        usort($items, fn($a, $b) => $b['points'] <=> $a['points']);
        $results[$category] = $items;
    }
    return $results;
}

// Состав фитов может измениться после премии. Сохраняем итог и выдаём
// постоянные награды в одной транзакции. Личные голоса в снимок не входят.
function premia_results(mysqli $db, bool $onlyEnsure = false): array {
    $year = PREMIA_YEAR;
    $field = $onlyEnsure ? 'year' : 'nominees';
    $sql = "SELECT $field FROM premia_results WHERE year = $year";
    try {
        $res = $db->query($sql);
        if (!$res && $db->errno !== 1146) throw new RuntimeException($db->error);
    } catch (mysqli_sql_exception $e) {
        if ($e->getCode() !== 1146) throw $e;
        $res = false;
    }
    if (!$res) {
        if (!$db->query("CREATE TABLE IF NOT EXISTS premia_results (
                year SMALLINT NOT NULL PRIMARY KEY,
                nominees MEDIUMTEXT NOT NULL,
                finalized_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4")) {
            throw new RuntimeException($db->error);
        }
    } elseif ($saved = $res->fetch_assoc()) {
        return $onlyEnsure ? [] : json_decode($saved['nominees'], true, 512, JSON_THROW_ON_ERROR);
    }

    if (!$db->begin_transaction()) throw new RuntimeException($db->error);
    try {
        // Уникальный год не даст двум одновременным запросам провести выдачу дважды.
        if (!$db->query("INSERT IGNORE INTO premia_results (year, nominees) VALUES ($year, '[]')")) {
            throw new RuntimeException($db->error);
        }
        if ($db->affected_rows === 0) {
            $db->rollback();
            $saved = premia_rows($db, $sql)[0];
            return $onlyEnsure ? [] : json_decode($saved['nominees'], true, 512, JSON_THROW_ON_ERROR);
        }
        $awards = [];
        $results = premia_count($db, $awards);
        if (!$awards) {
            $db->rollback();
            return $results;
        }
        $give = $db->prepare('INSERT INTO user_achievements (user_id, achievement_key) VALUES (?, ?)
                              ON DUPLICATE KEY UPDATE achievement_key = achievement_key');
        foreach ($awards as $key => $users) {
            foreach (array_keys($users) as $id) {
                $give->bind_param('is', $id, $key);
                if (!$give->execute()) throw new RuntimeException($give->error);
            }
        }
        $give->close();
        $json = json_encode($results, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
        $save = $db->prepare("UPDATE premia_results SET nominees = ? WHERE year = $year");
        $save->bind_param('s', $json);
        if (!$save->execute()) throw new RuntimeException($save->error);
        $save->close();
        if (!$db->commit()) throw new RuntimeException($db->error);
        return $results;
    } catch (Throwable $e) {
        $db->rollback();
        throw $e;
    }
}

function premia_ensure_awards(mysqli $db): void {
    try {
        premia_results($db, true);
    } catch (Throwable $e) {
        // Сбой премии не должен блокировать ленту и профили.
        error_log('premia awards: ' . $e->getMessage());
    }
}
