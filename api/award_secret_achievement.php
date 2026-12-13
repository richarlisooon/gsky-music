<?php
// award_secret_achievement.php — выдача секретных ачивок, которые нельзя
// достоверно вычислить постфактум по агрегированной статистике и требуют
// проверки в момент события (например, непрерывное прослушивание трека).
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();

$input = json_decode(file_get_contents('php://input'), true);
if (!$input) die(json_encode(['success'=>false,'error'=>'Invalid JSON input']));

$userId = isset($input['user_id']) ? (int)$input['user_id'] : 0;
$key    = isset($input['key']) ? trim((string)$input['key']) : '';

if (!$userId || !$key) {
    http_response_code(400);
    die(json_encode(['success'=>false,'error'=>'user_id and key required']));
}

// Белый список ключей, которые можно выдавать через этот endpoint,
// и проверка условия для каждого из них.
$awarded = false;

if ($key === 'secret_true_fan') {
    // "Истинный фанат" — трек id=147 ("Камон денс") прослушан целиком, без перемотки.
    $trackId = 147;
    $seconds = isset($input['seconds']) ? (float)$input['seconds'] : 0;

    $stmt = $db->prepare('SELECT duration FROM tracks WHERE id = ?');
    $stmt->bind_param('i', $trackId);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    $duration = $row ? (float)$row['duration'] : 0;

    // Небольшой допуск на округление таймеров (3 секунды)
    if ($duration > 0 && $seconds >= ($duration - 3)) {
        $ins = $db->prepare('INSERT IGNORE INTO user_achievements (user_id, achievement_key) VALUES (?, ?)');
        $ins->bind_param('is', $userId, $key);
        $ins->execute();
        $ins->close();
        $awarded = true;
    }
} elseif ($key === 'secret_pisyun_story') {
    // "Летописец" — трек id=1328 ("История о писюне") прослушан целиком, без перемотки.
    // Условие в точности как у secret_true_fan.
    $trackId = 1328;
    $seconds = isset($input['seconds']) ? (float)$input['seconds'] : 0;

    $stmt = $db->prepare('SELECT duration FROM tracks WHERE id = ?');
    $stmt->bind_param('i', $trackId);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    $duration = $row ? (float)$row['duration'] : 0;

    // Небольшой допуск на округление таймеров (3 секунды)
    if ($duration > 0 && $seconds >= ($duration - 3)) {
        $ins = $db->prepare('INSERT IGNORE INTO user_achievements (user_id, achievement_key) VALUES (?, ?)');
        $ins->bind_param('is', $userId, $key);
        $ins->execute();
        $ins->close();
        $awarded = true;
    }
} elseif ($key === 'secret_random_luck') {
    // "Искра удачи" — небольшой случайный шанс при каждом полноценном прослушивании
    // ЛЮБОГО трека. Шанс намеренно проверяется только на сервере, чтобы его нельзя
    // было подсмотреть или подделать со стороны клиента.
    $already = $db->query("SELECT id FROM user_achievements WHERE user_id=$userId AND achievement_key='secret_random_luck' LIMIT 1");
    if ($already && $already->num_rows > 0) {
        $awarded = false; // уже есть — повторно не выдаём и не тратим "попытку" впустую
    } else {
        // ~1 шанс из 250 за каждое засчитанное (не менее 30 сек / 90% трека) прослушивание
        $ODDS = 250;
        if (random_int(1, $ODDS) === 1) {
            $ins = $db->prepare('INSERT IGNORE INTO user_achievements (user_id, achievement_key) VALUES (?, ?)');
            $ins->bind_param('is', $userId, $key);
            $ins->execute();
            $ins->close();
            $awarded = true;
        }
    }
} elseif ($key === 'secret_search_secret') {
    // "Секретный Поиск" — ввёл слово "Секрет" в поиск шапки и нажал кнопку
    // "Получить секрет". Условие уже полностью проверено на клиенте (сам факт
    // ввода слова), тут только фиксируем в БД — повторный вызов безопасен
    // благодаря INSERT IGNORE.
    $already = $db->query("SELECT id FROM user_achievements WHERE user_id=$userId AND achievement_key='secret_search_secret' LIMIT 1");
    if ($already && $already->num_rows > 0) {
        $awarded = false; // уже получена раньше
    } else {
        $ins = $db->prepare('INSERT IGNORE INTO user_achievements (user_id, achievement_key) VALUES (?, ?)');
        $ins->bind_param('is', $userId, $key);
        $ins->execute();
        $ins->close();
        $awarded = true;
    }
} else {
    http_response_code(400);
    die(json_encode(['success'=>false,'error'=>'Unknown or unsupported achievement key']));
}

echo json_encode(['success'=>true, 'awarded'=>$awarded]);
$db->close();
