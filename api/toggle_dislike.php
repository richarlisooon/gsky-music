<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
// CREATE TABLE выполняется один раз при деплое (см. create_indexes.sql)
$input = json_decode(file_get_contents('php://input'), true);

if (empty($input['user_id']) || empty($input['track_audio'])) {
    http_response_code(400);
    die(json_encode(['success' => false, 'error' => 'user_id and track_audio are required']));
}

$userId     = (int) $input['user_id'];
$trackAudio = $input['track_audio'];

try {
    // Проверяем — есть ли уже дизлайк
    $check = $db->prepare('SELECT id FROM track_dislikes WHERE user_id = ? AND track_audio = ?');
    $check->bind_param('is', $userId, $trackAudio);
    $check->execute();
    $check->store_result();
    $exists = $check->num_rows > 0;
    $check->close();

    if ($exists) {
        // Убираем дизлайк
        $stmt = $db->prepare('DELETE FROM track_dislikes WHERE user_id = ? AND track_audio = ?');
        $stmt->bind_param('is', $userId, $trackAudio);
        $stmt->execute();
        $stmt->close();

        // Синхронизируем с плейлистом "Не рекомендуемые"
        $dlPl = $db->query("SELECT id FROM playlists WHERE user_id=$userId AND is_dislike=1 LIMIT 1");
        if ($dlPl && $dlRow = $dlPl->fetch_assoc()) {
            $dlPlId = (int)$dlRow['id'];
            $safeAudio3 = $db->real_escape_string($trackAudio);
            $trackRes = $db->query("SELECT id FROM tracks WHERE audio='$safeAudio3' LIMIT 1");
            if ($trackRes && $tRow = $trackRes->fetch_assoc()) {
                $tId = (int)$tRow['id'];
                $db->query("DELETE FROM playlist_tracks WHERE playlist_id=$dlPlId AND track_id=$tId");
            }
        }

        echo json_encode(['success' => true, 'disliked' => false]);
    } else {
        // Добавляем дизлайк
        $stmt = $db->prepare('INSERT INTO track_dislikes (user_id, track_audio) VALUES (?, ?)');
        $stmt->bind_param('is', $userId, $trackAudio);
        $stmt->execute();
        $stmt->close();

        // Синхронизируем с плейлистом "Не рекомендуемые" (создаём если не существует)
        $dlPl = $db->query("SELECT id FROM playlists WHERE user_id=$userId AND is_dislike=1 LIMIT 1");
        $dlRow2 = ($dlPl && $dlPl->num_rows > 0) ? $dlPl->fetch_assoc() : null;
        if (!$dlRow2) {
            $db->query("INSERT INTO playlists (user_id, name, is_dislike) VALUES ($userId, 'Заблокированные', 1)");
            $dlPlId = (int)$db->insert_id;
        } else {
            $dlPlId = (int)$dlRow2['id'];
        }
        $safeAudio2 = $db->real_escape_string($trackAudio);
        // Точный путь
        $trackRes = $db->query("SELECT id FROM tracks WHERE audio='$safeAudio2' LIMIT 1");
        if ($trackRes && $tRow = $trackRes->fetch_assoc()) {
            $tId = (int)$tRow['id'];
            $db->query("INSERT IGNORE INTO playlist_tracks (playlist_id, track_id) VALUES ($dlPlId, $tId)");
        } else {
            // Fallback: по имени файла
            $safeFilename = $db->real_escape_string(basename($trackAudio));
            $trackRes2 = $db->query("SELECT id FROM tracks WHERE audio LIKE '%/$safeFilename' OR audio='$safeFilename' LIMIT 1");
            if ($trackRes2 && $tRow2 = $trackRes2->fetch_assoc()) {
                $tId2 = (int)$tRow2['id'];
                $db->query("INSERT IGNORE INTO playlist_tracks (playlist_id, track_id) VALUES ($dlPlId, $tId2)");
            }
        }

        echo json_encode(['success' => true, 'disliked' => true]);
    }

} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
?>