<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
ensure_publish_at_columns($db);

try {
    $offset = isset($_GET['offset']) ? max(0, (int)$_GET['offset']) : 0;
    $limit  = isset($_GET['limit'])  ? min(500, max(1, (int)$_GET['limit'])) : 100;

    $countResult = $db->query("SELECT COUNT(*) as total FROM tracks WHERE " . sql_published());
    $totalCount  = $countResult ? (int)$countResult->fetch_assoc()['total'] : 0;
    $countResult->free();

    $result = $db->query("
        SELECT
            t.id, t.title, t.artist, t.rating, t.audio, t.cover,
            t.tags, t.duration, t.gain, t.play_count,
            t.album_id, a.title AS album_title,
            ANY_VALUE(u.id) AS owner_id,
            GROUP_CONCAT(DISTINCT tf.user_id ORDER BY tf.id SEPARATOR ',') AS feat_user_ids,
            GROUP_CONCAT(DISTINCT tf.username ORDER BY tf.id SEPARATOR ', ') AS feat_artists
        FROM tracks t
        LEFT JOIN users u ON u.username = t.artist
        LEFT JOIN track_feats tf ON tf.track_id = t.id
        LEFT JOIN albums a ON a.id = t.album_id
        WHERE " . sql_published('t') . "
        GROUP BY t.id
        ORDER BY t.rating DESC
        LIMIT {$limit} OFFSET {$offset}
    ");

    if (!$result) throw new Exception('Query failed: ' . $db->error);

    $tracks = [];
    while ($row = $result->fetch_assoc()) {
        $ownerId = $row['owner_id'] ? (int)$row['owner_id'] : null;
        $featIds = $row['feat_user_ids']
            ? array_map('intval', explode(',', $row['feat_user_ids']))
            : [];
        $allIds = $ownerId ? array_merge([$ownerId], $featIds) : $featIds;

        $track = [
            'id'          => (int)$row['id'],
            'title'       => $row['title'],
            'artist'      => $row['artist'],
            'rating'      => (float)$row['rating'],
            'audio'       => $row['audio'],
            'cover'       => $row['cover'] ?: 'images/default-cover.png',
            'duration'    => (float)$row['duration'] ?: 0,
            'tags'        => $row['tags'] ?: '',
            'gain'        => isset($row['gain']) ? (float)$row['gain'] : null,
            'play_count'  => (int)$row['play_count'],
            'album_id'    => $row['album_id'] ? (int)$row['album_id'] : null,
            'album_title' => $row['album_title'] ?: '',
            'user_ids'    => implode(',', $allIds),
            'owner_id'    => $ownerId,
        ];

        if (!empty($row['feat_artists'])) {
            $track['feat_artists']  = $row['feat_artists'];
            $track['feat_user_ids'] = $featIds;
        }
        $tracks[] = $track;
    }
    $result->free();

    echo json_encode([
        'success'  => true,
        'data'     => $tracks,
        'count'    => count($tracks),
        'total'    => $totalCount,
        'offset'   => $offset,
        'limit'    => $limit,
        'has_more' => ($offset + $limit) < $totalCount,
    ], JSON_UNESCAPED_UNICODE);

} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage(), 'data' => [], 'count' => 0]);
}

$db->close();