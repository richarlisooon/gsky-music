<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();


try {
    ensure_publish_at_columns($db);
    $days = isset($_GET['days']) ? max(1, min(90, (int)$_GET['days'])) : 7;
    $limit = isset($_GET['limit']) ? max(1, min(100, (int)$_GET['limit'])) : 50;

    $query = "
        SELECT t.id, t.title, t.artist, t.rating, t.audio, t.cover, t.tags, t.duration, t.gain,
               t.play_count,
               a.release_date, a.title AS album_title,
               GROUP_CONCAT(tf.username SEPARATOR ', ') AS feat_artists
        FROM tracks t
        INNER JOIN albums a ON t.album_id = a.id
        LEFT JOIN track_feats tf ON tf.track_id = t.id
        WHERE a.release_date >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
          AND t.rating > 0
          AND " . sql_published('t') . "
        GROUP BY t.id
        ORDER BY t.rating DESC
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
            'play_count' => (int)($row['play_count'] ?? 0),
            'album_title' => $row['album_title'],
            'release_date' => $row['release_date']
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
?>
