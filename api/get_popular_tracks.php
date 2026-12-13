<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST');
header('Access-Control-Allow-Headers: Content-Type');

require_once __DIR__ . '/config.php';
$db = db_connect();

if ($db->connect_error) {
    http_response_code(500);
    die(json_encode([
        'success' => false,
        'error' => 'Database connection failed: ' . $db->connect_error,
        'data' => []
    ]));
}

ensure_publish_at_columns($db);

try {
    $offset = isset($_GET['offset']) ? max(0, (int)$_GET['offset']) : 0;
    $limit  = isset($_GET['limit'])  ? min(100, max(1, (int)$_GET['limit'])) : 0;

    $countResult = $db->query("SELECT COUNT(*) as total FROM tracks WHERE play_count > 0 AND " . sql_published());
    $totalCount = $countResult ? (int)$countResult->fetch_assoc()['total'] : 0;
    $countResult->free();

    $query = "SELECT id, title, artist, rating, audio, cover, play_count, current_position, previous_position, duration, gain
              FROM tracks
              WHERE play_count > 0 AND " . sql_published() . "
              ORDER BY play_count DESC, id ASC";

    if ($limit > 0) {
        $query .= " LIMIT {$limit} OFFSET {$offset}";
    }

    $result = $db->query($query);

    if (!$result) {
        throw new Exception('Database query failed: ' . $db->error);
    }

    $tracks = [];
    while ($row = $result->fetch_assoc()) {
        $tracks[] = [
            'id'                => (int)$row['id'],
            'title'             => $row['title'],
            'artist'            => $row['artist'],
            'rating'            => (float)$row['rating'],
            'audio'             => $row['audio'],
            'cover'             => $row['cover'] ?: 'images/default-cover.png',
            'play_count'        => (int)$row['play_count'],
            'current_position'  => isset($row['current_position'])  ? (int)$row['current_position']  : null,
            'previous_position' => isset($row['previous_position']) ? (int)$row['previous_position'] : null,
            'duration'          => (float)($row['duration'] ?? 0),
            'gain'              => isset($row['gain']) ? (float)$row['gain'] : null
        ];
    }

    $result->free();

    if ($limit === 0) {
        echo json_encode(['success' => true, 'data' => $tracks]);
    } else {
        echo json_encode([
            'success'  => true,
            'data'     => $tracks,
            'total'    => $totalCount,
            'offset'   => $offset,
            'limit'    => $limit,
            'has_more' => ($offset + $limit) < $totalCount
        ]);
    }

} catch (Exception $e) {
    echo json_encode([
        'success' => false,
        'error'   => 'Ошибка загрузки треков: ' . $e->getMessage(),
        'data'    => [],
        'total'   => 0
    ]);
}

$db->close();
?>