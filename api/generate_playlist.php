<?php
require_once __DIR__ . '/config.php';
api_headers();

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

$userId = (int)($_GET['user_id'] ?? 0);
$count  = min(50, max(1, (int)($_GET['count'] ?? 20)));

// exclude — аудио-пути треков уже в очереди (через запятую), чтобы не повторяться
$excludeRaw = isset($_GET['exclude']) ? trim($_GET['exclude']) : '';
$excludeList = $excludeRaw
    ? array_filter(array_map('trim', explode(',', $excludeRaw)))
    : [];

if ($userId <= 0) {
    http_response_code(400);
    die(json_encode(['success' => false, 'error' => 'Invalid user_id']));
}

$db = db_connect();
ensure_publish_at_columns($db);

// Создаём таблицу если не существует
$db->query("
    CREATE TABLE IF NOT EXISTS user_track_prefs (
        user_id          INT NOT NULL,
        audio            VARCHAR(500) NOT NULL,
        skips            INT NOT NULL DEFAULT 0,
        listens_total    INT NOT NULL DEFAULT 0,
        listens_weighted FLOAT NOT NULL DEFAULT 0,
        updated_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, audio(255))
    )
");

try {
    // ── Один запрос: треки + сигналы пользователя ──────────────────────────
    // LEFT JOIN user_track_prefs — берём скипы и прослушивания
    // LEFT JOIN users_rating     — оценка пользователя (0–100)
    // LEFT JOIN favorites        — лайк (1/0)
    // LEFT JOIN track_dislikes   — дизлайк (исключаем)
    $result = $db->prepare("
        SELECT
            t.id, t.title, t.artist, t.audio, t.cover,
            t.tags, t.duration, t.gain, t.album_id,
            a.title AS album_title,
            COALESCE(utp.skips,            0)    AS skips,
            COALESCE(utp.listens_total,    0)    AS listens_total,
            COALESCE(utp.listens_weighted, 0)    AS listens_weighted,
            COALESCE(ur.rating,            NULL) AS user_rating,
            CASE WHEN f.id IS NOT NULL THEN 1 ELSE 0 END AS is_favorite,
            CASE WHEN td.id IS NOT NULL THEN 1 ELSE 0 END AS is_disliked
        FROM tracks t
        LEFT JOIN albums a            ON a.id = t.album_id
        LEFT JOIN user_track_prefs utp ON utp.user_id = ? AND utp.audio = t.audio
        LEFT JOIN users_rating ur      ON ur.user_id  = ? AND ur.song_id = t.audio
        LEFT JOIN favorites f          ON f.user_id   = ? AND f.track_id = t.id
        LEFT JOIN track_dislikes td    ON td.user_id  = ? AND td.track_audio = t.audio
        WHERE t.audio IS NOT NULL AND t.audio != ''
          AND " . sql_published('t') . "
    ");
    $result->bind_param('iiii', $userId, $userId, $userId, $userId);
    $result->execute();
    $rows = $result->get_result()->fetch_all(MYSQLI_ASSOC);
    $result->close();

    // ── Считаем вес каждого трека (зеркало trackWeight() из JS) ────────────
    $candidates = [];
    foreach ($rows as $row) {
        // Дизлайк — пропускаем
        if ((int)$row['is_disliked']) continue;

        // Exclude-список (уже в очереди)
        if ($excludeList && in_array($row['audio'], $excludeList)) continue;

        $weight = 1.0;

        // 1. Лайк
        if ((int)$row['is_favorite']) $weight *= 1.5;

        // 2. Оценка пользователя
        if ($row['user_rating'] !== null) {
            $r = (float)$row['user_rating'];
            // Нормализуем: БД хранит 0–100
            if ($r <= 30)       $weight *= 0.25;
            elseif ($r <= 50)   $weight *= 0.7;
            elseif ($r <= 70)   $weight *= 1.2;
            elseif ($r <= 85)   $weight *= 1.6;
            else                $weight *= 2.0;
        }

        // 3. Скипы — штраф
        $skips = (int)$row['skips'];
        if ($skips >= 3)      $weight *= 0.4;
        elseif ($skips === 2) $weight *= 0.6;
        elseif ($skips === 1) $weight *= 0.8;

        // 4. Прослушивания — буст (зеркало JS: avgMul = weighted/total, потолок 2.0)
        $lt = (int)$row['listens_total'];
        $lw = (float)$row['listens_weighted'];
        if ($lt > 0 && $lw > 0) {
            $avgMul = $lw / $lt;
            $weight *= min(2.0, $avgMul);
        }

        // Вес не может быть меньше 0.01 (трек остаётся в пуле, просто редко)
        $weight = max(0.01, $weight);

        $candidates[] = [
            'track'  => [
                'id'          => (int)$row['id'],
                'title'       => $row['title'],
                'artist'      => $row['artist'],
                'audio'       => $row['audio'],
                'cover'       => $row['cover'] ?: 'images/default-cover.png',
                'tags'        => $row['tags'] ?: '',
                'duration'    => (float)$row['duration'],
                'gain'        => $row['gain'] !== null ? (float)$row['gain'] : null,
                'album_id'    => $row['album_id'] ? (int)$row['album_id'] : null,
                'album_title' => $row['album_title'] ?: '',
            ],
            'weight' => $weight,
        ];
    }

    // ── Взвешенная выборка без повторений ──────────────────────────────────
    $playlist = [];
    $pool     = $candidates;
    $need     = min($count, count($pool));

    for ($i = 0; $i < $need && count($pool) > 0; $i++) {
        $total = array_sum(array_column($pool, 'weight'));
        $r     = (float)rand() / getrandmax() * $total;

        foreach ($pool as $idx => $item) {
            $r -= $item['weight'];
            if ($r <= 0) {
                $playlist[] = $item['track'];
                array_splice($pool, $idx, 1);
                break;
            }
        }
        // Float погрешность — берём последний
        if (count($playlist) === $i) {
            $last = array_pop($pool);
            $playlist[] = $last['track'];
        }
    }

    // ── Мягкое чередование артистов ────────────────────────────────────────
    // Если два трека одного артиста идут подряд — меняем второй местами
    // с ближайшим треком другого артиста
    for ($i = 1; $i < count($playlist); $i++) {
        if ($playlist[$i]['artist'] === $playlist[$i - 1]['artist']) {
            for ($j = $i + 1; $j < count($playlist); $j++) {
                if ($playlist[$j]['artist'] !== $playlist[$i - 1]['artist']) {
                    [$playlist[$i], $playlist[$j]] = [$playlist[$j], $playlist[$i]];
                    break;
                }
            }
        }
    }

    echo json_encode([
        'success'    => true,
        'playlist'   => $playlist,
        'count'      => count($playlist),
        'pool_size'  => count($candidates),
    ], JSON_UNESCAPED_UNICODE);

} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
?>
