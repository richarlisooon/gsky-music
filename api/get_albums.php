<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

// Усиленная отладка
ini_set('display_errors', 1);
ini_set('display_startup_errors', 1);
error_reporting(E_ALL);

// Логирование ошибок
file_put_contents('debug.log', "\n[" . date('Y-m-d H:i:s') . "] Starting script", FILE_APPEND);

try {
    require_once __DIR__ . '/config.php';
    require_once __DIR__ . '/release_themes.php';
    $db = db_connect();
    $db->set_charset('utf8mb4');
    ensure_release_theme_column($db);
    ensure_track_number_column($db);
    ensure_publish_at_columns($db);
    
    file_put_contents('debug.log', "\nDB connection attempt", FILE_APPEND);
    
    if ($db->connect_error) {
        throw new Exception("Connect failed: " . $db->connect_error);
    }

    // Простой запрос для проверки таблицы albums
    $testQuery = "SELECT 1 FROM albums LIMIT 1";
    if (!$db->query($testQuery)) {
        throw new Exception("Test query failed: " . $db->error);
    }

    file_put_contents('debug.log', "\nTest query passed", FILE_APPEND);
    
    // Основной запрос
    $query = "SELECT 
            a.id, 
            a.title, 
            a.release_theme,
            a.artist, 
            a.cover,
            a.release_date,
            COUNT(t.id) as track_count
          FROM albums a
          LEFT JOIN tracks t ON a.id = t.album_id AND " . sql_published('t') . "
          WHERE " . sql_published('a') . "
          GROUP BY a.id
          ORDER BY a.release_date DESC, a.id DESC";
    
    file_put_contents('debug.log', "\nExecuting main query", FILE_APPEND);
    if (isset($_SESSION['user_id'])) {
    $query .= " LEFT JOIN favorites f ON t.id = f.track_id AND f.user_id = " . $_SESSION['user_id'];
    $selectFields .= ", CASE WHEN f.id IS NOT NULL THEN 1 ELSE 0 END as is_favorite";
}
    
    $result = $db->query($query);
    if (!$result) {
        throw new Exception("Main query failed: " . $db->error);
    }

    $albums = [];
    while ($album = $result->fetch_assoc()) {
        // Получаем треки для каждого альбома (+ фит-исполнители по track_feats)
        $tracksQuery = "SELECT 
                          t.id, 
                          t.title, 
                          t.audio, 
                          t.artist,
                          t.cover,
                          t.duration,
                          t.play_count,
                          GROUP_CONCAT(DISTINCT tf.user_id ORDER BY tf.id SEPARATOR ',') AS feat_user_ids,
                          GROUP_CONCAT(DISTINCT tf.username ORDER BY tf.id SEPARATOR ', ') AS feat_artists
                        FROM tracks t
                        LEFT JOIN track_feats tf ON tf.track_id = t.id
                        WHERE t.album_id = ? AND " . sql_published('t') . "
                        GROUP BY t.id
                        ORDER BY (t.track_number IS NULL), t.track_number ASC, t.id ASC";
        
        $stmt = $db->prepare($tracksQuery);
        $stmt->bind_param('i', $album['id']);
        $stmt->execute();
        $tracksResult = $stmt->get_result();
        
        $tracks = [];
        // Считаем, в скольких треках альбома участвует каждый фит-исполнитель,
        // чтобы определить "доминирующего" фит-гостя альбома (см. ниже).
        $featTrackCounts = []; // username => сколько треков альбома содержат его как фита
        while ($track = $tracksResult->fetch_assoc()) {
            $featArtists = $track['feat_artists'] ? explode(', ', $track['feat_artists']) : [];
            foreach (array_unique($featArtists) as $fa) {
                if ($fa === '') continue;
                $featTrackCounts[$fa] = ($featTrackCounts[$fa] ?? 0) + 1;
            }
            $tracks[] = [
                'id' => $track['id'],
                'title' => $track['title'],
                'audio' => $track['audio'],
                'cover' => $track['cover'],
                'duration' => $track['duration'],
                'artist' => $track['artist'] ?: $album['artist'],
                'play_count' => (int)$track['play_count'],
                'feat_artists' => $track['feat_artists'] ?: ''
            ];
        }

        // Определяем фит-подпись релиза.
        //
        // Синглы/EP (<4 треков, тот же порог что и во фронтовом getAlbumType()) —
        // там нормально иметь РАЗНЫХ фит-гостей на разных треках (например,
        // 2 трека в синьле, на каждом свой приглашённый артист). В этом случае
        // показываем всех, кто фитил хоть на одном треке, через запятую —
        // выбирать "доминирующего" тут не нужно и было бы неправильно.
        //
        // Полноформатные альбомы (4+ треков) — как и раньше, выделяем только
        // ОДНОГО доминирующего фит-гостя (участие в ≥80% треков, порог как в
        // get_user_profile.php), иначе на альбоме из 12 треков случайный гость
        // на одном треке ошибочно попадёт в подпись всего релиза.
        $albumFeatArtist = null;
        $albumFeatIsFull = false;
        $totalTracks = count($tracks);
        $isSingleOrEp  = $totalTracks < 4;

        if ($totalTracks > 0 && !empty($featTrackCounts)) {
            if ($isSingleOrEp) {
                // Все уникальные фит-гости релиза, в порядке появления в треклисте
                $albumFeatArtist = implode(', ', array_keys($featTrackCounts));
                // "Полный" фит для сингла/EP — если КАЖДЫЙ трек имеет хотя бы
                // одного фит-гостя (не обязательно одного и того же)
                $tracksWithAnyFeat = array_sum(array_map(
                    fn($t) => !empty($t['feat_artists']) ? 1 : 0,
                    $tracks
                ));
                $albumFeatIsFull = ($tracksWithAnyFeat === $totalTracks);
            } else {
                arsort($featTrackCounts);
                $topFeat  = array_key_first($featTrackCounts);
                $topCount = $featTrackCounts[$topFeat];
                if ($topCount / $totalTracks >= 0.8) {
                    $albumFeatArtist = $topFeat;
                    $albumFeatIsFull = ($topCount === $totalTracks);
                }
            }
        }
        
        $albums[$album['id']] = [
            'id' => (int)$album['id'],
            'release_theme' => $album['release_theme'],
            'title' => $album['title'],
            'artist' => $album['artist'],
            'cover' => $album['cover'],
            'release_date' => $album['release_date'],
            'trackCount' => (int)$album['track_count'],
            'tracks' => $tracks,
            'feat_artist' => $albumFeatArtist,
            'feat_is_full' => $albumFeatIsFull
        ];
    }

    echo json_encode([
        'success' => true,
        'data' => $albums
    ]);
    
    file_put_contents('debug.log', "\nSuccessfully returned data", FILE_APPEND);

} catch (Exception $e) {
    http_response_code(500);
    $error = [
        'success' => false,
        'error' => 'Server error',
        'message' => $e->getMessage(),
        'trace' => $e->getTraceAsString()
    ];
    
    file_put_contents('debug.log', "\nERROR: " . print_r($error, true), FILE_APPEND);
    
    echo json_encode($error);
} finally {
    if (isset($db)) {
        $db->close();
    }
}
?>