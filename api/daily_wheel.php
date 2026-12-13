<?php
/**
 * daily_wheel.php — «Колесо удачи» вместо фиксированного ежедневного бонуса (+50 монет).
 *
 * Приз определяется ТОЛЬКО на сервере (random_int), клиент лишь рисует вращение до
 * уже выбранного сектора. Вызывается из coins.php (action=daily_bonus) внутри транзакции
 * с блокировкой строки пользователя — повторно за день крутить нельзя.
 *
 * ── Шансы (вес из 100; меняются константами ниже) ───────────────────────────
 *   монеты      90%  →  50 (38%) · 75 (26%) · 100 (16%) · 150 (10%)
 *   бриллиант    7%  →  +1 бриллиант
 *   предмет      3%  →  случайный предмет оформления, которого у пользователя ещё нет:
 *                        · 40% — предмет, который выпадает ТОЛЬКО в колесе
 *                          (рамка «Фортуна», карточка «Конфетти удачи» — см. shop_catalog.php);
 *                        · 60% — любой предмет из магазина (рамки, фоны карточки, цвета ника,
 *                          оформления профиля, платные темы). Чем дороже в бриллиантах — тем реже.
 *   Если предметов не осталось (всё уже куплено) — вместо предмета выдаётся DAILY_WHEEL_FALLBACK_COINS монет.
 */

require_once __DIR__ . '/config.php';

const DAILY_WHEEL_COIN_WEIGHTS     = [50 => 38, 75 => 26, 100 => 16, 150 => 10]; // сумма = 90
const DAILY_WHEEL_DIAMOND_WEIGHT   = 7;
const DAILY_WHEEL_ITEM_WEIGHT      = 3;
const DAILY_WHEEL_EXCLUSIVE_SHARE  = 40;  // % призов-предметов, отданных «только колесу»
const DAILY_WHEEL_FALLBACK_COINS   = 150; // если выпал предмет, а раздавать уже нечего

// Колонка с инвентарём для каждого типа предмета (те же, что использует shop.php)
const DAILY_WHEEL_OWNED_COLUMNS = [
    'frame'         => 'shop_owned_frames',
    'artist_bg'     => 'shop_owned_artist_bg',
    'nick_color'    => 'shop_owned_nick_colors',
    'profile_theme' => 'shop_owned_profile_themes',
    'theme'         => 'shop_owned_themes',
];

/** Колонки users, нужные для выбора и выдачи приза (добавляются в SELECT ... FOR UPDATE). */
function daily_wheel_user_columns(): string {
    return implode(', ', array_values(DAILY_WHEEL_OWNED_COLUMNS));
}

/**
 * Таблица истории круток (аудит и подсчёт реальных шансов).
 * CREATE TABLE делает неявный commit — вызывать ДО begin_transaction.
 */
function daily_wheel_ensure_tables(mysqli $db): void {
    static $done = false;
    if ($done) return;
    $done = true;
    $db->query("CREATE TABLE IF NOT EXISTS daily_wheel_spins (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        user_id     INT NOT NULL,
        prize_type  VARCHAR(20) NOT NULL,
        prize_value VARCHAR(60) NOT NULL,
        created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_dws_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

function daily_wheel_json_list($val): array {
    if (!$val) return [];
    $arr = json_decode($val, true);
    return is_array($arr) ? $arr : [];
}

/** Каталог из shop_catalog.php (require внутри функции — переменные остаются локальными). */
function daily_wheel_catalog(): array {
    require __DIR__ . '/shop_catalog.php';
    return [
        'theme'         => $PAID_THEMES,
        'frame'         => $FRAMES,
        'artist_bg'     => $ARTIST_BG,
        'nick_color'    => $NICK_COLORS,
        'profile_theme' => $PROFILE_THEMES,
        'wheel_frames'  => $WHEEL_FRAMES,
        'wheel_bg'      => $WHEEL_BG,
    ];
}

/** Цена предмета в бриллиантах (0 — у предметов только за монеты). */
function daily_wheel_diamond_cost($price): int {
    return is_array($price) ? (int)($price['diamonds'] ?? 0) : 0;
}

/**
 * Предметы, которые пользователь ещё может получить.
 * @return array{regular: array<int,array>, exclusive: array<int,array>}  элементы: ['type','id','weight']
 */
function daily_wheel_item_pool(array $row): array {
    $cat = daily_wheel_catalog();

    $owned = [];
    foreach (DAILY_WHEEL_OWNED_COLUMNS as $type => $col) {
        $owned[$type] = daily_wheel_json_list($row[$col] ?? null);
    }

    $regular = [];

    // Платные темы — списком ключей, без цен в бриллиантах
    foreach ($cat['theme'] as $id) {
        if (!in_array($id, $owned['theme'], true)) $regular[] = ['type' => 'theme', 'id' => $id, 'weight' => 4];
    }
    // Остальное — ассоциативные массивы id => цена
    foreach (['frame', 'artist_bg', 'nick_color', 'profile_theme'] as $type) {
        foreach ($cat[$type] as $id => $price) {
            if (in_array($id, $owned[$type], true)) continue;
            $dia = daily_wheel_diamond_cost($price);
            // дороже в бриллиантах — реже: 0 → 4, 1–2 → 2, 3+ → 1
            $weight = $dia >= 3 ? 1 : ($dia >= 1 ? 2 : 4);
            $regular[] = ['type' => $type, 'id' => $id, 'weight' => $weight];
        }
    }

    $exclusive = [];
    foreach ($cat['wheel_frames'] as $id) {
        if (!in_array($id, $owned['frame'], true)) $exclusive[] = ['type' => 'frame', 'id' => $id, 'weight' => 1];
    }
    foreach ($cat['wheel_bg'] as $id) {
        if (!in_array($id, $owned['artist_bg'], true)) $exclusive[] = ['type' => 'artist_bg', 'id' => $id, 'weight' => 1];
    }

    return ['regular' => $regular, 'exclusive' => $exclusive];
}

/** Выбор из списка по весам. */
function daily_wheel_pick_weighted(array $items): array {
    $sum = 0;
    foreach ($items as $it) $sum += $it['weight'];
    $r = random_int(1, $sum);
    foreach ($items as $it) {
        $r -= $it['weight'];
        if ($r <= 0) return $it;
    }
    return $items[count($items) - 1];
}

/**
 * Определяет приз. Ничего не пишет в БД.
 * @return array ['type' => 'coins'|'diamond'|'item', 'amount' => int, 'item' => ?array, 'fallback' => bool]
 */
function daily_wheel_roll(array $row): array {
    $coinsTotal = array_sum(DAILY_WHEEL_COIN_WEIGHTS);
    $total      = $coinsTotal + DAILY_WHEEL_DIAMOND_WEIGHT + DAILY_WHEEL_ITEM_WEIGHT;
    $r          = random_int(1, $total);

    if ($r <= $coinsTotal) {
        foreach (DAILY_WHEEL_COIN_WEIGHTS as $amount => $weight) {
            $r -= $weight;
            if ($r <= 0) return ['type' => 'coins', 'amount' => (int)$amount, 'item' => null, 'fallback' => false];
        }
    }
    if ($r <= $coinsTotal + DAILY_WHEEL_DIAMOND_WEIGHT) {
        return ['type' => 'diamond', 'amount' => 1, 'item' => null, 'fallback' => false];
    }

    // Предмет
    $pool = daily_wheel_item_pool($row);
    $useExclusive = !empty($pool['exclusive'])
        && (empty($pool['regular']) || random_int(1, 100) <= DAILY_WHEEL_EXCLUSIVE_SHARE);

    if ($useExclusive) {
        $pick = $pool['exclusive'][random_int(0, count($pool['exclusive']) - 1)];
    } elseif (!empty($pool['regular'])) {
        $pick = daily_wheel_pick_weighted($pool['regular']);
    } else {
        // Всё уже есть — не оставляем человека без приза
        return ['type' => 'coins', 'amount' => DAILY_WHEEL_FALLBACK_COINS, 'item' => null, 'fallback' => true];
    }

    $cat = daily_wheel_catalog();
    $isWheelOnly = ($pick['type'] === 'frame' && in_array($pick['id'], $cat['wheel_frames'], true))
                || ($pick['type'] === 'artist_bg' && in_array($pick['id'], $cat['wheel_bg'], true));

    return [
        'type'     => 'item',
        'amount'   => 0,
        'item'     => ['type' => $pick['type'], 'id' => $pick['id'], 'wheel_only' => $isWheelOnly],
        'fallback' => false,
    ];
}

/**
 * Записывает выпавший предмет в инвентарь пользователя. Вызывать внутри транзакции.
 * Каталожная цена не списывается; в shop_purchases пишется с item_type 'wheel_<тип>',
 * чтобы подарки из колеса не попадали в «самые покупаемые» (shop.php → popular).
 */
function daily_wheel_grant_item(mysqli $db, int $userId, array $row, array $item): void {
    $col = DAILY_WHEEL_OWNED_COLUMNS[$item['type']] ?? null;
    if ($col === null) throw new RuntimeException('wheel: unknown item type');

    $owned   = daily_wheel_json_list($row[$col] ?? null);
    $owned[] = $item['id'];
    $json    = json_encode(array_values(array_unique($owned)));

    $upd = $db->prepare("UPDATE users SET `$col` = ? WHERE id = ?");
    $upd->bind_param('si', $json, $userId);
    $upd->execute();
    $upd->close();

    $logType = 'wheel_' . $item['type'];
    $price   = 0;
    $log = $db->prepare("INSERT INTO shop_purchases (user_id, item_type, item_id, price) VALUES (?, ?, ?, ?)");
    $log->bind_param('issi', $userId, $logType, $item['id'], $price);
    $log->execute();
    $log->close();
}
