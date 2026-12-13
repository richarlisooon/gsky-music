<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
ensure_publish_at_columns($db);

try {
    $result = $db->query("
        SELECT
            t.id, t.title, t.artist, t.audio, t.cover, t.tags,
            a.title AS album_title,
            GROUP_CONCAT(DISTINCT tf.username ORDER BY tf.id SEPARATOR ', ') AS feat_artists
        FROM tracks t
        LEFT JOIN track_feats tf ON tf.track_id = t.id
        LEFT JOIN albums a ON a.id = t.album_id
        WHERE " . sql_published('t') . "
        GROUP BY t.id
        ORDER BY t.rating DESC
    ");

    if (!$result) throw new Exception('Query failed: ' . $db->error);

    $tracks = [];
    while ($row = $result->fetch_assoc()) {
        $track = [
            'id'     => (int)$row['id'],
            'title'  => $row['title'],
            'artist' => $row['artist'],
            'audio'  => $row['audio'] ?: '',
            'cover'  => $row['cover'] ?: 'images/default-cover.png',
            // Альбом и жанры нужны игре «Угадай трек»: по ним поиск фильтруется под подсказки
            'tags'        => $row['tags'] ?: '',
            'album_title' => $row['album_title'] ?: '',
        ];
        if (!empty($row['feat_artists'])) {
            $track['feat_artists'] = $row['feat_artists'];
        }
        $tracks[] = $track;
    }
    $result->free();

    echo json_encode([
        'success' => true,
        'data'    => $tracks,
        'count'   => count($tracks),
    ], JSON_UNESCAPED_UNICODE);

} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage(), 'data' => [], 'count' => 0]);
}

$db->close();