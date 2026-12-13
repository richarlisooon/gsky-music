<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
ensure_publish_at_columns($db);

try {
    $offset = isset($_GET['offset']) ? max(0, (int)$_GET['offset']) : 0;
    $limit  = isset($_GET['limit'])  ? min(100, max(1, (int)$_GET['limit'])) : 0;

    $countResult = $db->query("SELECT COUNT(*) as total FROM tracks WHERE rating > 0 AND " . sql_published());
    $totalCount  = $countResult ? (int)$countResult->fetch_assoc()['total'] : 0;
    $countResult->free();

    $query = "
        SELECT t.id, t.title, t.artist, t.rating, t.audio, t.cover, t.tags, t.duration, t.gain,
               GROUP_CONCAT(tf.username SEPARATOR ', ') AS feat_artists
        FROM tracks t
        LEFT JOIN track_feats tf ON tf.track_id = t.id
        WHERE t.rating > 0 AND " . sql_published('t') . "
        GROUP BY t.id
        ORDER BY t.rating DESC, t.id ASC
    ";

    if ($limit > 0) {
        $query .= " LIMIT {$limit} OFFSET {$offset}";
    }

    $result = $db->query($query);
    if (!$result) throw new Exception('Query failed: ' . $db->error);

    $tracks = [];
    while ($row = $result->fetch_assoc()) {
        $track = [
            'id'       => (int)$row['id'],
            'title'    => $row['title'],
            'artist'   => $row['artist'],
            'rating'   => (float)$row['rating'],
            'audio'    => $row['audio'],
            'cover'    => $row['cover'] ?: 'images/default-cover.png',
            'duration' => (float)$row['duration'] ?: 0,
            'tags'     => $row['tags'] ?: '',
            'gain'     => isset($row['gain']) ? (float)$row['gain'] : null,
        ];
        if (!empty($row['feat_artists'])) {
            $track['feat_artists'] = $row['feat_artists'];
        }
        $tracks[] = $track;
    }
    $result->free();

    if ($limit === 0) {
        echo json_encode($tracks, JSON_UNESCAPED_UNICODE);
    } else {
        echo json_encode([
            'success'  => true,
            'data'     => $tracks,
            'total'    => $totalCount,
            'offset'   => $offset,
            'limit'    => $limit,
            'has_more' => ($offset + $limit) < $totalCount,
        ], JSON_UNESCAPED_UNICODE);
    }

} catch (Exception $e) {
    echo json_encode([
        'success' => false,
        'error'   => 'Ошибка загрузки треков: ' . $e->getMessage(),
        'data'    => [],
        'total'   => 0,
    ]);
}

$db->close();