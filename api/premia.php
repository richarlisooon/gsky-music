<?php
// Премия 2026: расчёт голосов и остатков по номинациям.
require_once __DIR__ . '/config.php';
api_headers();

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
function premia_nominees(mysqli $db, string $category): array {
    $ids = PREMIA_NOMINEES[$category];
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
        foreach (premia_rows($db, "SELECT t.id, t.title, COALESCE(NULLIF(t.artist, ''), al.artist) AS artist,
                COALESCE(NULLIF(t.cover, ''), al.cover) AS cover, a.r AS rating,
                (SELECT GROUP_CONCAT(tf.username ORDER BY tf.id SEPARATOR ', ')
                   FROM track_feats tf WHERE tf.track_id = t.id) AS feats
                FROM tracks t LEFT JOIN albums al ON al.id = t.album_id
                LEFT JOIN $avg a ON a.track_id = t.id
                WHERE t.id IN ($in) AND $pub") as $row) {
            $items[(int)$row['id']] = [
                'title'  => $row['title'],
                'image'  => $row['cover'],
                'artist' => $row['artist'],
                'feats'  => $row['feats'] ?: '',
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
            // Фиты как в релизах сайта: у сингла/EP все гости, у альбома — гость на 80%+ треков
            $min = (int)$row['tracks_count'] < 4 ? 1 : (int)ceil($row['tracks_count'] * 0.8);
            $feats = premia_rows($db, "SELECT tf.username FROM track_feats tf
                JOIN tracks t ON t.id = tf.track_id AND $pub WHERE t.album_id = " . (int)$row['id'] . "
                GROUP BY tf.username HAVING COUNT(DISTINCT t.id) >= $min ORDER BY MIN(tf.id)");
            $items[(int)$row['id']] = [
                'title'  => $row['title'],
                'image'  => $row['cover'],
                'artist' => $row['artist'],
                'feats'  => implode(', ', array_column($feats, 'username')),
                'rating' => premia_rating($row['rating']),
            ];
        }
    }

    $ordered = [];
    foreach ($ids as $id) {
        if (isset($items[$id])) $ordered[] = ['id' => $id] + $items[$id];
    }
    return $ordered;
}

// Порог для N-го бонусного голоса: N² + 4N → 5, 12, 21, 32, 45, 60, 77, 96, 117, 140…
function premia_threshold(int $n): int { return $n * $n + 4 * $n; }

function premia_bonus_votes(int $tracks): int {
    $n = 0;
    while ($tracks >= premia_threshold($n + 1)) $n++;
    return $n;
}

$isVote = $_SERVER['REQUEST_METHOD'] === 'POST';
$input  = $isVote ? (json_decode(file_get_contents('php://input'), true) ?: []) : $_GET;
$userId = (int)($input['user_id'] ?? 0);
if ($userId <= 0) {
    http_response_code(403);
    echo json_encode(['success' => false, 'error' => 'Раздел пока недоступен'], JSON_UNESCAPED_UNICODE);
    exit;
}

try {
    $db = db_connect();
    ensure_track_play_log_table($db);

    // Потраченные голоса. Будущее голосование пишет сюда, остаток считается сам.
    $db->query("CREATE TABLE IF NOT EXISTS premia_votes (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        user_id     INT NOT NULL,
        year        SMALLINT NOT NULL,
        category    VARCHAR(20) NOT NULL,
        nominee_id  INT NOT NULL,
        votes       INT UNSIGNED NOT NULL,
        created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_vote (user_id, year, category, nominee_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

    // Разные треки за год: повторы одного трека не накручивают голоса
    $from = PREMIA_YEAR . '-01-01 00:00:00';
    $to   = (PREMIA_YEAR + 1) . '-01-01 00:00:00';
    $stmt = $db->prepare('SELECT COUNT(DISTINCT track_id) AS c FROM track_play_log
                          WHERE listener_id = ? AND played_at >= ? AND played_at < ?');
    $stmt->bind_param('iss', $userId, $from, $to);
    $stmt->execute();
    $tracks = (int)$stmt->get_result()->fetch_assoc()['c'];
    $stmt->close();

    $bonus = premia_bonus_votes($tracks);
    $total = 1 + $bonus;

    $year = PREMIA_YEAR;

    if ($isVote) {
        $category = (string)($input['category'] ?? '');
        $nominee  = (int)($input['nominee_id'] ?? 0);
        if (!in_array($nominee, PREMIA_NOMINEES[$category] ?? [], true)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Такого номинанта нет'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        // Блокировка: параллельные клики не потратят больше, чем есть.
        // Освобождается сама при закрытии соединения.
        $lock = "premia_vote_$userId";
        if ((int)premia_rows($db, "SELECT GET_LOCK('$lock', 5) AS l")[0]['l'] !== 1) {
            throw new Exception('lock');
        }
        $stmt = $db->prepare('SELECT COALESCE(SUM(votes), 0) AS s FROM premia_votes
                              WHERE user_id = ? AND year = ? AND category = ?');
        $stmt->bind_param('iis', $userId, $year, $category);
        $stmt->execute();
        $spent = (int)$stmt->get_result()->fetch_assoc()['s'];
        $stmt->close();
        if ($spent >= $total) {
            http_response_code(409);
            echo json_encode(['success' => false, 'error' => 'Голоса в этой номинации закончились'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $stmt = $db->prepare('INSERT INTO premia_votes (user_id, year, category, nominee_id, votes)
                              VALUES (?, ?, ?, ?, 1) ON DUPLICATE KEY UPDATE votes = votes + 1');
        $stmt->bind_param('iisi', $userId, $year, $category, $nominee);
        if (!$stmt->execute()) throw new Exception($stmt->error);
        $stmt->close();
        $db->query("SELECT RELEASE_LOCK('$lock')");
    }

    // У каждой номинации свой полный запас голосов
    $left = array_fill_keys(array_keys(PREMIA_NOMINEES), $total);
    $mine = array_fill_keys(array_keys(PREMIA_NOMINEES), []);
    // Только свои голоса: общие суммы по номинантам наружу не отдаются
    $stmt = $db->prepare('SELECT category, nominee_id, votes FROM premia_votes
                          WHERE user_id = ? AND year = ?');
    $stmt->bind_param('ii', $userId, $year);
    $stmt->execute();
    $res = $stmt->get_result();
    while ($row = $res->fetch_assoc()) {
        if (isset($left[$row['category']])) {
            $left[$row['category']] = max(0, $left[$row['category']] - (int)$row['votes']);
            $mine[$row['category']][(int)$row['nominee_id']] = (int)$row['votes'];
        }
    }
    $stmt->close();

    $nominees = [];
    if (!$isVote) {
        ensure_publish_at_columns($db);
        foreach (array_keys(PREMIA_NOMINEES) as $c) $nominees[$c] = premia_nominees($db, $c);
    }
    $db->close();

    echo json_encode([
        'success' => true,
        'tracks'  => $tracks,
        'total'   => $total,
        'next_at' => premia_threshold($bonus + 1),
        'left'    => $left,
        'mine'    => $mine,
    ] + ($isVote ? [] : ['nominees' => $nominees]), JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    http_response_code(500);
    error_log('premia: ' . $e->getMessage());
    // detail — временно, для отладки; убрать перед открытием всем
    echo json_encode(['success' => false, 'error' => 'Ошибка сервера:', 'detail' => $e->getMessage()], JSON_UNESCAPED_UNICODE);
}
