<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/achievement_checker.php';
api_headers();

$db = db_connect();
ensure_track_play_log_table($db);

$input = json_decode(file_get_contents('php://input'), true);

if (!$input || empty($input['track_id']) || !is_numeric($input['track_id'])) {
    http_response_code(400);
    die(json_encode(['success' => false, 'error' => 'Invalid track_id']));
}

$trackId    = (int)$input['track_id'];
$listenerId = (!empty($input['user_id']) && is_numeric($input['user_id'])) ? (int)$input['user_id'] : null;

try {
    // Атомарный UPDATE + получение нового значения одним запросом
    $stmt = $db->prepare('UPDATE tracks SET play_count = play_count + 1 WHERE id = ?');
    $stmt->bind_param('i', $trackId);
    $stmt->execute();

    if ($stmt->affected_rows === 0) {
        http_response_code(404);
        die(json_encode(['success' => false, 'error' => 'Track not found']));
    }
    $stmt->close();

    // Журналируем прослушивание (для статистики релизов: топ треков/альбомов/слушателей,
    // разбивка "за всё время" / "за последние 2 недели")
    if ($listenerId !== null) {
        $log = $db->prepare('INSERT INTO track_play_log (track_id, listener_id) VALUES (?, ?)');
        $log->bind_param('ii', $trackId, $listenerId);
        $log->execute();
        $log->close();
    } else {
        $log = $db->prepare('INSERT INTO track_play_log (track_id, listener_id) VALUES (?, NULL)');
        $log->bind_param('i', $trackId);
        $log->execute();
        $log->close();
    }

    // Секретная ачивка «Зимняя сказка»: прослушаны все треки новогоднего альбома (id=351)
    if ($listenerId !== null) {
        check_new_year_album_achievement($db, $listenerId);
    }

    // Читаем обновлённое значение
    $sel = $db->prepare('SELECT play_count FROM tracks WHERE id = ?');
    $sel->bind_param('i', $trackId);
    $sel->execute();
    $sel->bind_result($playCount);
    $sel->fetch();
    $sel->close();

    // Прослушивание чужого трека влияет на ачивки его АВТОРА (plays_*, gold/legendary),
    // а не слушателя — находим владельца по artist -> username и проверяем его ачивки.
    $ownerRes = $db->query("
        SELECT u.id
        FROM tracks t
        JOIN users u ON u.username = t.artist
        WHERE t.id = $trackId
        LIMIT 1
    ");
    if ($ownerRes && $ownerRow = $ownerRes->fetch_assoc()) {
        check_user_achievements($db, (int)$ownerRow['id']);
    }

    echo json_encode(['success' => true, 'track_id' => $trackId, 'play_count' => (int)$playCount]);

} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
} finally {
    $db->close();
}
