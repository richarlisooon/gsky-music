<?php
// get_track_raters.php — все пользователи, оценившие трек, и их оценки.
// GET ?track_id=<id>  →  { success, track_id, count, average, raters: [{user_id, username, avatar, rating}] }
require_once __DIR__ . '/config.php';
api_headers();

$trackId = isset($_GET['track_id']) ? (int)$_GET['track_id'] : 0;
if ($trackId <= 0) {
    echo json_encode(['success' => false, 'error' => 'Invalid track ID']);
    exit;
}

$db = db_connect();
if ($db->connect_error) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Database connection failed']);
    exit;
}

try {
    // Оценки хранятся по пути аудио (users_rating.song_id = tracks.audio)
    $stmt = $db->prepare("
        SELECT u.id AS user_id, u.username, u.avatar, ur.rating
        FROM tracks t
        JOIN users_rating ur ON ur.song_id = t.audio
        JOIN users u         ON u.id = ur.user_id
        WHERE t.id = ?
        ORDER BY ur.rating DESC, u.username ASC
    ");
    $stmt->bind_param('i', $trackId);
    $stmt->execute();
    $res = $stmt->get_result();

    $raters = [];
    $sum = 0.0;
    while ($row = $res->fetch_assoc()) {
        $rating = round((float)$row['rating'], 1);
        $sum += $rating;
        $raters[] = [
            'user_id'  => (int)$row['user_id'],
            'username' => $row['username'],
            'avatar'   => $row['avatar'] ?: 'images/default-avatar.png',
            'rating'   => $rating,
        ];
    }
    $stmt->close();

    $count = count($raters);
    echo json_encode([
        'success' => true,
        'track_id' => $trackId,
        'count'   => $count,
        'average' => $count ? round($sum / $count, 1) : 0,
        'raters'  => $raters,
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Failed to load ratings']);
} finally {
    $db->close();
}
