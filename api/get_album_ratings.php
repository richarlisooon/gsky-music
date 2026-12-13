<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();

if ($db->connect_error) {
    http_response_code(500);
    die(json_encode([
        'success' => false,
        'error' => 'DB connection failed',
        'details' => $db->connect_error
    ]));
}

try {
    // Запрос: рейтинг альбома = простое среднее средних рейтингов треков
    $query = "
        SELECT 
            a.id AS album_id,
            a.title AS album_title,
            a.artist AS album_artist,
            IFNULL(AVG(track_avgs.avg_rating), 0) AS album_rating,
            COUNT(DISTINCT t.id) AS track_count,
            IFNULL(SUM(track_avgs.rating_count), 0) AS rating_count,
            GROUP_CONCAT(DISTINCT t.id) AS track_ids
        FROM 
            albums a
        LEFT JOIN 
            tracks t ON a.id = t.album_id
        LEFT JOIN (
            SELECT t2.id AS track_id, AVG(ur2.rating) AS avg_rating, COUNT(ur2.id) AS rating_count
            FROM tracks t2
            JOIN users_rating ur2 ON t2.audio = ur2.song_id
            GROUP BY t2.id
        ) AS track_avgs ON track_avgs.track_id = t.id
        GROUP BY 
            a.id
    ";
    
    $result = $db->query($query);
    
    if (!$result) {
        throw new Exception("Query failed: " . $db->error);
    }
    
    $albums = [];
    while ($row = $result->fetch_assoc()) {
        // Получаем детали треков для альбома
        $tracks = [];
        if (!empty($row['track_ids'])) {
            $trackQuery = "
                SELECT 
                    t.id,
                    t.title,
                    t.audio,
                    t.artist,
                    IFNULL(AVG(ur.rating), 0) AS rating,
                    COUNT(ur.id) AS rating_count
                FROM 
                    tracks t
                LEFT JOIN 
                    users_rating ur ON t.audio = ur.song_id
                WHERE 
                    t.id IN ({$row['track_ids']})
                GROUP BY 
                    t.id
            ";
            
            $trackResult = $db->query($trackQuery);
            while ($track = $trackResult->fetch_assoc()) {
                $tracks[] = [
                    'id' => $track['id'],
                    'audio' => $track['audio'],
                    'title' => $track['title'],
                    'artist' => $track['artist'],
                    'rating' => round((float)$track['rating'], 1),
                    'ratingCount' => (int)$track['rating_count']
                ];
            }
        }
        
        $albums[] = [
            'id' => (int)$row['album_id'],
            'title' => $row['album_title'],
            'artist' => $row['album_artist'],
            'averageRating' => round((float)$row['album_rating'], 1),
            'ratingCount' => (int)$row['rating_count'],
            'trackCount' => (int)$row['track_count'],
            'tracks' => $tracks
        ];
    }
    
    echo json_encode([
        'success' => true,
        'data' => $albums
    ]);
    
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'Server error',
        'message' => $e->getMessage(),
        'query_error' => isset($db) ? $db->error : null
    ]);
}

if (isset($db)) {
    $db->close();
}
?>