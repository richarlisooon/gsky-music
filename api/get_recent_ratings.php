<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();

if ($db->connect_error) {
    http_response_code(500);
    die(json_encode([
        'success' => false,
        'error'   => 'DB connection failed',
        'details' => $db->connect_error,
    ]));
}
ensure_rating_history_columns($db);

try {
    $limit = isset($_GET['limit']) ? min(50, max(1, (int)$_GET['limit'])) : 20;

    $query = "
        SELECT
            ur.id          AS rating_id,
            ur.rating      AS rating,
            ur.old_rating  AS old_rating,
            ur.updated_at  AS updated_at,
            ur.song_id     AS song_id,
            ur.created_at  AS rated_at,
            u.id           AS user_id,
            u.username     AS username,
            u.avatar       AS avatar,
            u.equipped_frame AS equipped_frame,
            t.id           AS track_id,
            t.title        AS track_title,
            t.artist       AS track_artist,
            t.audio        AS track_audio,
            t.cover        AS track_cover,
            t.duration     AS track_duration
        FROM users_rating ur
        JOIN users  u ON u.id = ur.user_id
        LEFT JOIN tracks t ON t.audio = ur.song_id
        WHERE t.id IS NOT NULL
        ORDER BY COALESCE(ur.updated_at, ur.created_at) DESC, ur.id DESC
        LIMIT {$limit}
    ";

    $result = $db->query($query);
    if (!$result) throw new Exception('Query failed: ' . $db->error);

    $ratings = [];
    while ($row = $result->fetch_assoc()) {
        $oldRating = null;
        if ($row['old_rating'] !== null && (float)$row['old_rating'] !== (float)$row['rating']) {
            $oldRating = round((float)$row['old_rating'], 1);
        }
        $ratings[] = [
            'id'             => (int)$row['rating_id'],
            'rating'         => round((float)$row['rating'], 1),
            'old_rating'     => $oldRating,
            'rated_at'       => $row['updated_at'] ?: $row['rated_at'],
            'user'           => [
                'id'             => (int)$row['user_id'],
                'username'       => $row['username'],
                'avatar'         => $row['avatar'] ?: 'images/default-avatar.png',
                'equipped_frame' => $row['equipped_frame'] ?: null,
            ],
            'track'          => [
                'id'       => (int)$row['track_id'],
                'title'    => $row['track_title'],
                'artist'   => $row['track_artist'],
                'audio'    => $row['track_audio'],
                'cover'    => $row['track_cover'] ?: 'images/default-cover.png',
                'duration' => (float)($row['track_duration'] ?: 0),
            ],
        ];
    }
    $result->free();

    echo json_encode([
        'success' => true,
        'ratings' => $ratings,
    ], JSON_UNESCAPED_UNICODE);

} catch (Exception $e) {
    echo json_encode([
        'success' => false,
        'error'   => 'Ошибка загрузки последних оценок: ' . $e->getMessage(),
        'ratings' => [],
    ]);
}

$db->close();