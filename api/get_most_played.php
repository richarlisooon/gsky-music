<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
ensure_publish_at_columns($db);
ensure_track_play_log_table($db);

try {
    $days  = isset($_GET['days'])  ? max(1, min(90, (int)$_GET['days']))   : 14;
    $limit = isset($_GET['limit']) ? max(1, min(100, (int)$_GET['limit'])) : 20;

    // Считаем прослушивания за период из журнала track_play_log —
    // это и есть "самые прослушиваемые треки за последние N дней",
    // в отличие от tracks.play_count, который копится за всё время.
    // ВАЖНО: COUNT(DISTINCT tpl.id) — из-за LEFT JOIN track_feats строка лога
    // дублируется на каждого фит-артиста, и обычный COUNT завышал бы прослушивания
    // треков с фитами (×число фитов), из-за чего они обгоняли треки с большим числом плеев.
    $query = "
        SELECT t.id, t.title, t.artist, t.rating, t.audio, t.cover, t.tags, t.duration, t.gain,
               t.play_count AS total_play_count,
               COUNT(DISTINCT tpl.id) AS period_plays,
               GROUP_CONCAT(DISTINCT tf.username SEPARATOR ', ') AS feat_artists
        FROM track_play_log tpl
        INNER JOIN tracks t ON t.id = tpl.track_id
        LEFT JOIN track_feats tf ON tf.track_id = t.id
        WHERE tpl.played_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
          AND " . sql_published('t') . "
        GROUP BY t.id
        ORDER BY period_plays DESC, t.id ASC
        LIMIT ?
    ";

    $stmt = $db->prepare($query);
    $stmt->bind_param('ii', $days, $limit);
    $stmt->execute();
    $result = $stmt->get_result();

    $tracks = [];
    while ($row = $result->fetch_assoc()) {
        $track = [
            'id' => (int)$row['id'],
            'title' => $row['title'],
            'artist' => $row['artist'],
            'rating' => (float)$row['rating'],
            'audio' => $row['audio'],
            'cover' => $row['cover'] ?: 'images/default-cover.png',
            'duration' => (float)($row['duration'] ?: 0),
            'tags' => $row['tags'] ?: '',
            'gain' => isset($row['gain']) ? (float)$row['gain'] : null,
            'play_count' => (int)($row['period_plays'] ?? 0),
            'total_play_count' => (int)($row['total_play_count'] ?? 0),
        ];
        if (!empty($row['feat_artists'])) {
            $track['feat_artists'] = $row['feat_artists'];
        }
        $tracks[] = $track;
    }

    $stmt->close();

    echo json_encode([
        'success' => true,
        'data' => $tracks,
        'total' => count($tracks),
        'days' => $days
    ]);

} catch (Exception $e) {
    echo json_encode([
        'success' => false,
        'error' => $e->getMessage(),
        'data' => []
    ]);
}

$db->close();