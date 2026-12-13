<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/achievement_rewards.php';
require_once __DIR__ . '/daily_wheel.php';
api_headers();

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

$db = db_connect();
$input = json_decode(file_get_contents('php://input'), true);
$action = $input['action'] ?? ($_GET['action'] ?? '');
$userId = (int)($input['user_id'] ?? 0);

if (!$userId) {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'user_id required']);
    exit;
}

/**
 * Возвращает данные монет пользователя с учётом сброса дневного лимита.
 */
function getUserCoins(mysqli $db, int $userId): array {
    // Ленивая проверка/начисление бриллиантов за легендарные треки (95+, старше 3 дней) —
    // дёшево (один запрос с LEFT JOIN), достаточно дёргать при каждом обращении к балансу.
    grant_legendary_diamonds($db);

    $stmt = $db->prepare("SELECT coins, coins_earned_today, coins_date, daily_bonus_date, role, diamonds FROM users WHERE id = ? LIMIT 1");
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$row) return ['coins' => 0, 'diamonds' => 0, 'earned_today' => 0, 'daily_bonus_claimed' => false, 'role' => 'user'];

    $today = date('Y-m-d');
    // Сбрасываем дневной лимит при смене дня
    if ($row['coins_date'] !== $today) {
        $upd = $db->prepare("UPDATE users SET coins_earned_today = 0, coins_date = ? WHERE id = ?");
        $upd->bind_param('si', $today, $userId);
        $upd->execute();
        $upd->close();
        $row['coins_earned_today'] = 0;
    }

    return [
        'coins'               => (int)$row['coins'],
        'diamonds'            => (int)($row['diamonds'] ?? 0),
        'earned_today'        => (int)$row['coins_earned_today'],
        'daily_bonus_claimed' => ($row['daily_bonus_date'] === $today),
        'role'                => $row['role'] ?? 'user',
        'earned_total_today'  => getEarnedTotalToday($db, $userId),
    ];
}

/**
 * Возвращает сумму ВСЕХ монет, заработанных пользователем сегодня:
 * ежедневный бонус + монеты за прослушивания + монеты за прослушивания его треков слушателями.
 */
function getEarnedTotalToday(mysqli $db, int $userId): int {
    $stmt = $db->prepare(
        "SELECT COALESCE(SUM(amount), 0) AS total FROM coin_transactions
         WHERE user_id = ? AND amount > 0
           AND reason IN ('daily_bonus', 'listen', 'author_listen')
           AND DATE(created_at) = CURDATE()"
    );
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $total = (int)($stmt->get_result()->fetch_assoc()['total'] ?? 0);
    $stmt->close();
    return $total;
}

/**
 * Начисляет +1 монету автору трека (по совпадению tracks.artist = users.username)
 * и +1 монету каждому фитующему (из таблицы track_feats), без дневного лимита.
 * Не начисляет монету за собственные прослушивания.
 */
function rewardTrackAuthor(mysqli $db, int $trackId, int $listenerId): void {
    // Собираем всех получателей: основного автора + всех, кто указан на фите
    $recipientIds = [];

    $stmt = $db->prepare(
        "SELECT u.id FROM tracks t
         JOIN users u ON u.username = t.artist
         WHERE t.id = ? LIMIT 1"
    );
    $stmt->bind_param('i', $trackId);
    $stmt->execute();
    $author = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if ($author) {
        $recipientIds[] = (int)$author['id'];
    }

    $featStmt = $db->prepare(
        "SELECT DISTINCT COALESCE(tf.user_id, u.id) AS uid
         FROM track_feats tf
         LEFT JOIN users u ON u.username = tf.username
         WHERE tf.track_id = ?"
    );
    $featStmt->bind_param('i', $trackId);
    $featStmt->execute();
    $featRes = $featStmt->get_result();
    while ($row = $featRes->fetch_assoc()) {
        if (!empty($row['uid'])) {
            $recipientIds[] = (int)$row['uid'];
        }
    }
    $featStmt->close();

    // Убираем дубли и самого слушателя
    $recipientIds = array_unique($recipientIds);
    $recipientIds = array_filter($recipientIds, fn($id) => $id !== $listenerId);

    if (empty($recipientIds)) return;

    $bonus = 1;
    $trackIdStr = (string)$trackId;

    $upd = $db->prepare("UPDATE users SET coins = coins + ? WHERE id = ?");
    $log = $db->prepare("INSERT INTO coin_transactions (user_id, amount, reason, ref_id) VALUES (?, ?, 'author_listen', ?)");

    foreach ($recipientIds as $recipientId) {
        $upd->bind_param('ii', $bonus, $recipientId);
        $upd->execute();

        $log->bind_param('iis', $recipientId, $bonus, $trackIdStr);
        $log->execute();
    }

    $upd->close();
    $log->close();
}

// ────────────────────────────────────────────────
// GET: получить баланс
// ────────────────────────────────────────────────
if ($action === 'balance') {
    echo json_encode(['success' => true] + getUserCoins($db, $userId));
    $db->close();
    exit;
}

// ────────────────────────────────────────────────
// POST: ежедневный бонус — «Колесо удачи» (см. daily_wheel.php)
// Приз выбирается здесь, на сервере: монеты 50/75/100/150, редко бриллиант,
// ещё реже предмет оформления. Крутить можно один раз в день (daily_bonus_date).
// 'daily_spin' — синоним для нового клиента.
// ────────────────────────────────────────────────
if ($action === 'daily_bonus' || $action === 'daily_spin') {
    // ALTER/CREATE TABLE делают неявный commit — выполняем ДО begin_transaction
    ensure_shop_columns($db);
    ensure_diamond_system($db);
    daily_wheel_ensure_tables($db);

    $today = date('Y-m-d');
    // Атомарная проверка + начисление
    $stmt = $db->prepare("SELECT coins, diamonds, daily_bonus_date, " . daily_wheel_user_columns() . " FROM users WHERE id = ? LIMIT 1 FOR UPDATE");
    $db->begin_transaction();

    try {
        $stmt->bind_param('i', $userId);
        $stmt->execute();
        $row = $stmt->get_result()->fetch_assoc();
        $stmt->close();

        if (!$row) {
            $db->rollback();
            echo json_encode(['success' => false, 'error' => 'User not found']);
            $db->close();
            exit;
        }

        if ($row['daily_bonus_date'] === $today) {
            $db->rollback();
            echo json_encode(['success' => false, 'error' => 'already_claimed', 'coins' => (int)$row['coins'], 'diamonds' => (int)($row['diamonds'] ?? 0)]);
            $db->close();
            exit;
        }

        $prize = daily_wheel_roll($row);

        $addCoins    = $prize['type'] === 'coins'   ? $prize['amount'] : 0;
        $addDiamonds = $prize['type'] === 'diamond' ? $prize['amount'] : 0;

        $upd = $db->prepare("UPDATE users SET coins = coins + ?, diamonds = diamonds + ?, daily_bonus_date = ? WHERE id = ?");
        $upd->bind_param('iisi', $addCoins, $addDiamonds, $today, $userId);
        $upd->execute();
        $upd->close();

        if ($addCoins > 0) {
            // reason 'daily_bonus' — по нему считается «Всего за день» (getEarnedTotalToday)
            $log = $db->prepare("INSERT INTO coin_transactions (user_id, amount, reason) VALUES (?, ?, 'daily_bonus')");
            $log->bind_param('ii', $userId, $addCoins);
            $log->execute();
            $log->close();
        }

        if ($addDiamonds > 0) {
            $logD = $db->prepare("INSERT INTO diamond_transactions (user_id, amount, reason) VALUES (?, ?, 'daily_wheel')");
            $logD->bind_param('ii', $userId, $addDiamonds);
            $logD->execute();
            $logD->close();
        }

        $prizeValue = $prize['type'] === 'item'
            ? $prize['item']['type'] . ':' . $prize['item']['id']
            : (string)$prize['amount'];

        if ($prize['type'] === 'item') {
            daily_wheel_grant_item($db, $userId, $row, $prize['item']);
        }

        $spinLog = $db->prepare("INSERT INTO daily_wheel_spins (user_id, prize_type, prize_value) VALUES (?, ?, ?)");
        $spinLog->bind_param('iss', $userId, $prize['type'], $prizeValue);
        $spinLog->execute();
        $spinLog->close();

        $db->commit();
    } catch (Throwable $e) {
        $db->rollback();
        error_log('daily_wheel failed: ' . $e->getMessage());
        http_response_code(500);
        echo json_encode(['success' => false, 'error' => 'wheel_failed']);
        $db->close();
        exit;
    }

    $sel = $db->prepare("SELECT coins, diamonds FROM users WHERE id = ? LIMIT 1");
    $sel->bind_param('i', $userId);
    $sel->execute();
    $fresh = $sel->get_result()->fetch_assoc();
    $sel->close();

    echo json_encode([
        'success'            => true,
        'prize'              => $prize,             // {type, amount, item:{type,id,wheel_only}|null, fallback}
        'earned'             => $addCoins,          // совместимость со старым клиентом
        'coins'              => (int)$fresh['coins'],
        'diamonds'           => (int)$fresh['diamonds'],
        'earned_total_today' => getEarnedTotalToday($db, $userId),
    ]);
    $db->close();
    exit;
}

// ────────────────────────────────────────────────
// POST: монетки за прослушивание
// ────────────────────────────────────────────────
if ($action === 'earn_listen') {
    $trackId = (int)($input['track_id'] ?? 0);
    if (!$trackId) {
        echo json_encode(['success' => false, 'error' => 'track_id required']);
        $db->close();
        exit;
    }

    $today = date('Y-m-d');
    $db->begin_transaction();

    $stmt = $db->prepare("SELECT coins, coins_earned_today, coins_date FROM users WHERE id = ? LIMIT 1 FOR UPDATE");
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    if (!$row) {
        $db->rollback();
        echo json_encode(['success' => false, 'error' => 'User not found']);
        $db->close();
        exit;
    }

    // Сбрасываем дневной счётчик при смене дня
    $earnedToday = ($row['coins_date'] === $today) ? (int)$row['coins_earned_today'] : 0;

    $dailyMax = 100;
    $perListen = 5;
    $trackIdStr = (string)$trackId;

    // Проверяем дубль за сегодня для этого трека (проверяем до лимита,
    // т.к. автор трека должен получать монету даже если слушатель уже упёрся в дневной лимит)
    $chk = $db->prepare("SELECT id FROM coin_transactions WHERE user_id = ? AND reason = 'listen' AND ref_id = ? AND DATE(created_at) = ? LIMIT 1");
    $chk->bind_param('iss', $userId, $trackIdStr, $today);
    $chk->execute();
    $chk->store_result();
    if ($chk->num_rows > 0) {
        $chk->close();
        $db->rollback();
        echo json_encode(['success' => false, 'error' => 'already_earned', 'coins' => (int)$row['coins'], 'earned_today' => $earnedToday]);
        $db->close();
        exit;
    }
    $chk->close();

    $reachedLimit = ($earnedToday >= $dailyMax);
    $newEarned = $earnedToday;

    if (!$reachedLimit) {
        // Начисляем слушателю
        $newEarned = $earnedToday + $perListen;
        $upd = $db->prepare("UPDATE users SET coins = coins + ?, coins_earned_today = ?, coins_date = ? WHERE id = ?");
        $upd->bind_param('iisi', $perListen, $newEarned, $today, $userId);
        $upd->execute();
        $upd->close();

        $log = $db->prepare("INSERT INTO coin_transactions (user_id, amount, reason, ref_id) VALUES (?, ?, 'listen', ?)");
        $log->bind_param('iis', $userId, $perListen, $trackIdStr);
        $log->execute();
        $log->close();
    } else {
        // Слушатель уже достиг дневного лимита — просто фиксируем факт прослушивания (дедуп),
        // монеты слушателю не начисляем, но автор трека всё равно получит свою монету ниже.
        $zero = 0;
        $log = $db->prepare("INSERT INTO coin_transactions (user_id, amount, reason, ref_id) VALUES (?, ?, 'listen', ?)");
        $log->bind_param('iis', $userId, $zero, $trackIdStr);
        $log->execute();
        $log->close();
    }

    // Начисляем автору трека +1 монету (без дневного лимита)
    rewardTrackAuthor($db, $trackId, $userId);

    $db->commit();

    if ($reachedLimit) {
        echo json_encode(['success' => false, 'error' => 'daily_limit', 'coins' => (int)$row['coins'], 'earned_today' => $earnedToday, 'earned_total_today' => getEarnedTotalToday($db, $userId)]);
        $db->close();
        exit;
    }

    $sel = $db->prepare("SELECT coins FROM users WHERE id = ? LIMIT 1");
    $sel->bind_param('i', $userId);
    $sel->execute();
    $newCoins = (int)$sel->get_result()->fetch_assoc()['coins'];
    $sel->close();

    echo json_encode([
        'success'            => true,
        'earned'             => $perListen,
        'coins'              => $newCoins,
        'earned_today'       => $newEarned,
        'earned_total_today' => getEarnedTotalToday($db, $userId),
    ]);
    $db->close();
    exit;
}

// ────────────────────────────────────────────────
// POST: потратить монеты (upload / rate)
// ────────────────────────────────────────────────
if ($action === 'spend') {
    $reason  = $input['reason'] ?? '';   // 'upload_track', 'upload_album', 'rate_track'
    $refId   = $input['ref_id'] ?? '';   // track_id или album_id (строка)
    $trackCount = (int)($input['track_count'] ?? 1); // для альбома

    $validReasons = ['upload_track', 'upload_album', 'rate_track'];
    if (!in_array($reason, $validReasons)) {
        echo json_encode(['success' => false, 'error' => 'invalid reason']);
        $db->close();
        exit;
    }

    // Стоимость
    $cost = 0;
    if ($reason === 'upload_track')  $cost = 200;
    if ($reason === 'upload_album')  $cost = 200 * max(1, $trackCount);
    if ($reason === 'rate_track')    $cost = 150;

    $db->begin_transaction();

    $stmt = $db->prepare("SELECT coins, role FROM users WHERE id = ? LIMIT 1 FOR UPDATE");
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    if (!$row) {
        $db->rollback();
        echo json_encode(['success' => false, 'error' => 'User not found']);
        $db->close();
        exit;
    }

    $role = $row['role'] ?? 'user';
    $coins = (int)$row['coins'];

    // Привилегированные роли не тратят монеты
    $freeRole = ($role === 'admin' || $role === 'unlimited');

    if (!$freeRole) {
        if ($coins < $cost) {
            $db->rollback();
            echo json_encode([
                'success' => false,
                'error'   => 'not_enough_coins',
                'coins'   => $coins,
                'cost'    => $cost,
            ]);
            $db->close();
            exit;
        }
        $spend = -$cost;
        $upd = $db->prepare("UPDATE users SET coins = coins + ? WHERE id = ?");
        $upd->bind_param('ii', $spend, $userId);
        $upd->execute();
        $upd->close();

        $log = $db->prepare("INSERT INTO coin_transactions (user_id, amount, reason, ref_id) VALUES (?, ?, ?, ?)");
        $log->bind_param('iiss', $userId, $spend, $reason, $refId);
        $log->execute();
        $log->close();
    }

    $db->commit();

    $sel = $db->prepare("SELECT coins FROM users WHERE id = ? LIMIT 1");
    $sel->bind_param('i', $userId);
    $sel->execute();
    $newCoins = (int)$sel->get_result()->fetch_assoc()['coins'];
    $sel->close();

    echo json_encode(['success' => true, 'coins' => $newCoins, 'spent' => $freeRole ? 0 : $cost, 'free' => $freeRole]);
    $db->close();
    exit;
}

// ────────────────────────────────────────────────
// POST: забрать монеты за достижение (один раз на достижение)
// Бронза 100 · серебро 200 · золото 300 · легенда 500
// «Забрано» хранится в coin_transactions (reason='achievement_reward', ref_id=ключ)
// ────────────────────────────────────────────────
if ($action === 'claim_achievement') {
    $key = (string)($input['achievement_key'] ?? '');
    $reward = preg_match('/^[a-z0-9_]{1,64}$/', $key) ? achievement_reward_for_key($key) : 0;
    if ($reward <= 0) {
        echo json_encode(['success' => false, 'error' => 'not_rewardable']);
        $db->close();
        exit;
    }

    try {
        $db->begin_transaction();

        // Блокируем строку пользователя: два одновременных клика не начислят дважды
        $stmt = $db->prepare("SELECT coins FROM users WHERE id = ? LIMIT 1 FOR UPDATE");
        $stmt->bind_param('i', $userId);
        $stmt->execute();
        $u = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if (!$u) {
            $db->rollback();
            echo json_encode(['success' => false, 'error' => 'User not found']);
            $db->close();
            exit;
        }

        // Достижение действительно получено?
        $stmt = $db->prepare("SELECT id FROM user_achievements WHERE user_id = ? AND achievement_key = ? LIMIT 1");
        $stmt->bind_param('is', $userId, $key);
        $stmt->execute();
        $has = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if (!$has) {
            $db->rollback();
            echo json_encode(['success' => false, 'error' => 'not_earned']);
            $db->close();
            exit;
        }

        // Уже забирал?
        $stmt = $db->prepare("SELECT id FROM coin_transactions WHERE user_id = ? AND reason = 'achievement_reward' AND ref_id = ? LIMIT 1");
        $stmt->bind_param('is', $userId, $key);
        $stmt->execute();
        $done = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if ($done) {
            $db->rollback();
            echo json_encode(['success' => false, 'error' => 'already_claimed', 'coins' => (int)$u['coins']]);
            $db->close();
            exit;
        }

        $upd = $db->prepare("UPDATE users SET coins = coins + ? WHERE id = ?");
        $upd->bind_param('ii', $reward, $userId);
        $upd->execute();
        $upd->close();

        $reason = 'achievement_reward';
        $log = $db->prepare("INSERT INTO coin_transactions (user_id, amount, reason, ref_id) VALUES (?, ?, ?, ?)");
        $log->bind_param('iiss', $userId, $reward, $reason, $key);
        $log->execute();
        $log->close();

        $db->commit();

        echo json_encode(['success' => true, 'reward' => $reward, 'coins' => (int)$u['coins'] + $reward]);
    } catch (Throwable $e) {
        try { $db->rollback(); } catch (Throwable $e2) {}
        echo json_encode(['success' => false, 'error' => 'server error']);
    }
    $db->close();
    exit;
}

http_response_code(400);
echo json_encode(['success' => false, 'error' => 'Unknown action']);
$db->close();
?>