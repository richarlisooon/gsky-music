<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/achievement_checker.php';
require_once __DIR__ . '/streak.php';
api_headers();

$db = db_connect();


$input = json_decode(file_get_contents('php://input'), true);
if (empty($input['user_id'])) die(json_encode(['success'=>false,'error'=>'user_id required']));

$userId    = (int)$input['user_id'];
$seconds   = (int)($input['seconds'] ?? 0);   // секунды прослушано за этот трек
$addTrack  = !empty($input['add_track']) ? 1 : 0; // засчитать +1 трек

try {
    $today = date('Y-m-d');

    // Читаем текущие данные. streak_resolve() заодно применяет «Сохранение стрика»,
    // если вчера был пропущен день (тогда last_active сдвигается на «вчера»).
    $resolved   = streak_resolve($db, $userId);
    $lastActive = $resolved['last_active'];
    $streak     = $resolved['streak'];

    // Считаем стрик
    $newStreak = (int)($streak ?? 0);
    if ($lastActive === null) {
        $newStreak = 1;
    } elseif ($lastActive === $today) {
        // уже сегодня — стрик не меняем
    } elseif ($lastActive === date('Y-m-d', strtotime('-1 day'))) {
        $newStreak++;
    } else {
        $newStreak = 1; // сброс стрика
    }

    // Upsert
    $stmt = $db->prepare("
        INSERT INTO user_listen_stats (user_id, total_seconds, tracks_listened, last_active, streak_days)
        VALUES (?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
            total_seconds   = total_seconds   + VALUES(total_seconds),
            tracks_listened = tracks_listened + VALUES(tracks_listened),
            last_active     = VALUES(last_active),
            streak_days     = VALUES(streak_days)
    ");
    $stmt->bind_param('iiisi', $userId, $seconds, $addTrack, $today, $newStreak);
    $stmt->execute();
    $stmt->close();

    // Проверяем ачивки сразу, не дожидаясь захода на профиль
    check_user_achievements($db, $userId);

    echo json_encode(['success'=>true, 'streak'=>$newStreak]);
} catch(Exception $e) {
    http_response_code(500);
    echo json_encode(['success'=>false,'error'=>$e->getMessage()]);
}
$db->close();