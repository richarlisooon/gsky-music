<?php
/**
 * shop.php — магазин монеток GAYSKY MUSIC
 *
 * Категории товаров:
 *   theme          — кастомные темы оформления (1000 монет)
 *   custom_color   — разблокировка "свой цвет" (5000 монет)
 *   frame          — рамки для аватарки (от 2000 монет)
 *   release_theme  — многоразовое оформление релизов, хранится в истории покупок
 *   artist_bg      — оформления карточки артиста (за монеты, часть — за монеты + бриллианты)
 *   streak_saver   — расходуемый предмет «Сохранение стрика» (750 монет). При пропуске
 *                    одного дня сохраняет стрик и сгорает. Одновременно можно держать
 *                    только одно (повторная покупка → already_owned). Списание
 *                    происходит в api/streak.php.
 *   nick_color     — цвет никнейма (карточка на странице «Артисты» и топ-5 артистов на главной).
 *                    Обычные — за монеты, два необычных (анимированных) — за монеты + бриллианты.
 *                    Радужный ник выдаётся за легендарную ачивку «Тройная корона» (см. $ACH_NICK).
 *   profile_theme  — оформление страницы профиля (пользователя и артиста), от 1500 монет,
 *                    либо выдаётся за секретное достижение (см. $ACH_PROFILE).
 *                    Все оформления построены на CSS-переменных активной темы сайта
 *                    (--accent-primary/--gradient-start и т.п.), поэтому одинаково
 *                    хорошо смотрятся при любой включённой теме — см. css/customization.css.
 *
 * Действия (action):
 *   state  — вернуть инвентарь пользователя (что куплено/надето) + баланс
 *   popular — самые покупаемые предметы (для главной магазина)
 *   buy    — купить товар
 *   equip  — надеть/снять рамку, фон карточки, цвет ника или оформление профиля
 */

require_once __DIR__ . '/config.php';
api_headers();

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

$db = db_connect();
$input = json_decode(file_get_contents('php://input'), true);
$action = $input['action'] ?? ($_GET['action'] ?? '');
$userId = (int)($input['user_id'] ?? ($_GET['user_id'] ?? 0));

if (!$userId) {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'user_id required']);
    exit;
}

// ══════════════════════════════════════════════════
//  КАТАЛОГ (единственный источник цен — сервер!)
// ══════════════════════════════════════════════════
// Каталог (цены/ключи) вынесен в shop_catalog.php — им же пользуется колесо удачи (daily_wheel.php)
require_once __DIR__ . '/release_themes.php';

if ($action === 'release_access' || ($action === 'buy' && ($input['item_type'] ?? '') === 'release_theme')) {
    session_start(['read_and_close' => true]);
    if ((int)($_SESSION['user_id'] ?? 0) !== $userId) {
        echo json_encode(['success'=>false, 'error'=>'login_required']);
        exit;
    }
    if ($action === 'release_access') {
        ensure_shop_columns($db);
        $ok = release_theme_allowed($db, $userId, (string)($input['artist'] ?? ''), (string)($input['item_id'] ?? ''));
        echo json_encode(['success'=>$ok, 'error'=>$ok ? null : 'not_owned']);
        exit;
    }
}

// ══════════════════════════════════════════════════
//  ПРЕДМЕТЫ ЗА ДОСТИЖЕНИЯ (не покупаются, выдаются автоматически)
//  item_id => achievement_key (см. api/get_achievements.php)
// ══════════════════════════════════════════════════
$ACH_FRAMES = [
    'oracle_taste'  => 'rate_500',           // Оракул вкуса (обычная)
    'oldtimer'      => 'anniversary_1y',     // Старожил (обычная)
    'immortal'      => 'streak_120',         // Бессмертный (уникальная)
    'pantheon'      => 'legendary_tracks_5', // Пантеон легенд (уникальная)
    'eternal_check' => 'chess_wins_25',      // Вечный шах (элитная)
    'music_oracle'  => 'gt_hard_5',          // Музыкальный оракул (уникальная)
    'bomb_fuse'     => 'ms_ultra_1',         // Бикфордов шнур (уникальная)
    'max_love'      => 'secret_melomaniac',  // Максимум любви (секретная)
    'true_bronze'   => 'secret_bad_taste',   // Истинная бронза (секретная)
    'eggplant_quill' => 'secret_pisyun_story', // Баклажан (секретная)
    'search_secret'  => 'secret_search_secret', // В поисках секрета (секретная)
];
$ACH_BG = [
    'eternal_listener' => 'listen_2500',     // Вечный слушатель (обычная)
    'stage_legend'      => 'upload_250',     // Легенда сцены (элитная)
    'living_legend'      => 'plays_2500',    // Живая легенда (элитная)
    'king_hill'           => 'ever_top1',    // Король горы (элитная)
    'collab_legend'       => 'feat_75',      // Легенда коллабораций (обычная)
    'chart_album'         => 'top5_album_ever', // Альбом хит-парада (уникальная)
    'platform_hit'        => 'top5_track_ever', // Хит платформы (уникальная)
    'friendly'            => 'secret_connection', // Дружелюбная (секретная)
    'komon_dance'         => 'secret_true_fan',   // Камон дэнс:) (секретная)
    'lucky_spark'         => 'secret_random_luck', // Джекпот (секретная)
    'blockblast_legend'   => 'bb_architect',        // Block Blast — Архитектор легенд (легендарная)
];
$ACH_PROFILE = [
    'gas_haze' => 'secret_gas_addiction', // На всех парах (секретная)
    'arcade'   => 'mg_any_500',           // Аркада — «Король Аркады», 500 партий в мини-игре (уникальная)
];
$ACH_THEMES = [
    'masterpiece' => 'legendary_track',      // Создатель шедевра (элитная)
    'newyear'     => 'secret_new_year_album', // Новогодняя ночь (секретная)
];
// Цвета ника за достижения (в магазине не продаются; стили — css/nick-colors.css, список — js/shop.js SHOP_ACH_NICK)
$ACH_NICK = [
    'rainbow' => 'm3_triple_crown',          // Радужный ник — «Тройная корона» в «Три в ряд» (легендарная)
];

function shop_earned_achievement_keys(mysqli $db, int $userId): array {
    $keys = [];
    $res = $db->query("SELECT achievement_key FROM user_achievements WHERE user_id=" . (int)$userId);
    if ($res) { while ($r = $res->fetch_assoc()) $keys[] = $r['achievement_key']; }
    return $keys;
}

function shop_achieved_ids(array $map, array $earned): array {
    $out = [];
    foreach ($map as $id => $achKey) { if (in_array($achKey, $earned, true)) $out[] = $id; }
    return $out;
}

// ══════════════════════════════════════════════════
//  ХЕЛПЕРЫ
// ══════════════════════════════════════════════════
ensure_shop_columns($db);
// Ленивая выдача бриллиантов за легендарные треки (95+, старше 3 дней) —
// дёргаем при каждом обращении к магазину, отдельный cron не нужен (см. config.php).
grant_legendary_diamonds($db);

function shop_get_user(mysqli $db, int $userId): ?array {
    $stmt = $db->prepare("SELECT coins, diamonds, role, shop_owned_themes, shop_custom_unlocked, shop_owned_frames, equipped_frame, shop_owned_artist_bg, equipped_artist_bg, shop_owned_profile_themes, equipped_profile_theme, shop_owned_nick_colors, equipped_nick_color, shop_streak_saver FROM users WHERE id = ? LIMIT 1");
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if ($row) $row['owned_release_themes'] = release_themes_owned($db, $userId);
    return $row ?: null;
}

function shop_json_list($val): array {
    if (!$val) return [];
    $arr = json_decode($val, true);
    return is_array($arr) ? $arr : [];
}

function shop_state_payload(array $row, array $earnedAch = [], array $ACH_FRAMES = [], array $ACH_BG = [], array $ACH_THEMES = [], array $ACH_PROFILE = [], array $ACH_NICK = []): array {
    $achFrameIds = shop_achieved_ids($ACH_FRAMES, $earnedAch);
    $achBgIds    = shop_achieved_ids($ACH_BG, $earnedAch);
    $achThemeIds = shop_achieved_ids($ACH_THEMES, $earnedAch);
    $achProfileIds = shop_achieved_ids($ACH_PROFILE, $earnedAch);
    $achNickIds    = shop_achieved_ids($ACH_NICK, $earnedAch);

    return [
        'coins'               => (int)$row['coins'],
        'diamonds'            => (int)($row['diamonds'] ?? 0),
        'owned_themes'        => array_values(array_unique(array_merge(shop_json_list($row['shop_owned_themes']), $achThemeIds))),
        'custom_unlocked'     => (bool)$row['shop_custom_unlocked'],
        'owned_frames'        => array_values(array_unique(array_merge(shop_json_list($row['shop_owned_frames']), $achFrameIds))),
        'equipped_frame'      => $row['equipped_frame'],
        'owned_release_themes' => $row['owned_release_themes'],
        'owned_artist_bg'     => array_values(array_unique(array_merge(shop_json_list($row['shop_owned_artist_bg']), $achBgIds))),
        'equipped_artist_bg'  => $row['equipped_artist_bg'],
        'owned_profile_themes'   => array_values(array_unique(array_merge(shop_json_list($row['shop_owned_profile_themes']), $achProfileIds))),
        'equipped_profile_theme' => $row['equipped_profile_theme'],
        'owned_nick_colors'   => array_values(array_unique(array_merge(shop_json_list($row['shop_owned_nick_colors'] ?? null), $achNickIds))),
        'equipped_nick_color' => $row['equipped_nick_color'] ?? null,
        'streak_saver'        => (bool)($row['shop_streak_saver'] ?? 0),
        'achievement_frames'  => $achFrameIds,
        'achievement_bg'      => $achBgIds,
        'achievement_themes'  => $achThemeIds,
        'achievement_profile' => $achProfileIds,
        'achievement_nick'    => $achNickIds,
    ];
}

// ────────────────────────────────────────────────
// state: инвентарь + баланс
// ────────────────────────────────────────────────
if ($action === 'state') {
    $row = shop_get_user($db, $userId);
    if (!$row) {
        echo json_encode(['success' => false, 'error' => 'User not found']);
        $db->close(); exit;
    }
    echo json_encode(['success' => true] + shop_state_payload($row, shop_earned_achievement_keys($db, $userId), $ACH_FRAMES, $ACH_BG, $ACH_THEMES, $ACH_PROFILE, $ACH_NICK));
    $db->close(); exit;
}

// ────────────────────────────────────────────────
// popular: самые покупаемые предметы оформления (для главной магазина)
// Считаем по таблице shop_purchases. Расходники и «свой цвет» не выводим —
// в витрине только визуальные предметы. Ключи, которых уже нет в каталоге, пропускаем.
// ────────────────────────────────────────────────
if ($action === 'popular') {
    $limit = max(1, min(20, (int)($input['limit'] ?? ($_GET['limit'] ?? 10))));
    $catalog = [
        'theme'         => $PAID_THEMES,
        'frame'         => array_keys($FRAMES),
        'release_theme' => array_keys($RELEASE_THEMES),
        'artist_bg'     => array_keys($ARTIST_BG),
        'nick_color'    => array_keys($NICK_COLORS),
        'profile_theme' => array_keys($PROFILE_THEMES),
    ];
    $items = [];
    $res = $db->query("SELECT item_type, item_id, COUNT(*) AS cnt
                       FROM shop_purchases
                       WHERE item_type IN ('theme','frame','release_theme','artist_bg','nick_color','profile_theme')
                       GROUP BY item_type, item_id
                       ORDER BY cnt DESC, MAX(created_at) DESC
                       LIMIT 60");
    if ($res) {
        while ($r = $res->fetch_assoc()) {
            $t = $r['item_type'];
            if (!isset($catalog[$t]) || !in_array($r['item_id'], $catalog[$t], true)) continue;
            $items[] = ['item_type' => $t, 'item_id' => $r['item_id'], 'count' => (int)$r['cnt']];
            if (count($items) >= $limit) break;
        }
    }
    echo json_encode(['success' => true, 'items' => $items]);
    $db->close(); exit;
}

// ────────────────────────────────────────────────
// buy: купить товар
// ────────────────────────────────────────────────
if ($action === 'buy') {
    $itemType = $input['item_type'] ?? ''; // theme | custom_color | frame | artist_bg | release_theme | nick_color | profile_theme | streak_saver
    $itemId   = $input['item_id'] ?? '';

    $price = null;          // цена в монетах (int) — для theme/custom_color/artist_bg/profile_theme
    $priceDiamonds = 0;     // цена в бриллиантах — для frame и части artist_bg
    if ($itemType === 'theme') {
        if (!in_array($itemId, $PAID_THEMES, true)) $price = null;
        else $price = $itemId === 'album' ? 1750 : $THEME_PRICE;
    } elseif ($itemType === 'custom_color') {
        $itemId = 'custom_color';
        $price = $CUSTOM_COLOR_PRICE;
    } elseif ($itemType === 'streak_saver') {
        $itemId = 'streak_saver';
        $price = $STREAK_SAVER_PRICE;
    } elseif ($itemType === 'frame') {
        $frameCost = $FRAMES[$itemId] ?? null;
        if ($frameCost !== null) {
            $price = (int)$frameCost['coins'];
            $priceDiamonds = (int)$frameCost['diamonds'];
        }
    } elseif ($itemType === 'release_theme') {
        $price = $RELEASE_THEMES[$itemId] ?? null;
    } elseif ($itemType === 'artist_bg') {
        $bgCost = $ARTIST_BG[$itemId] ?? null;
        if ($bgCost !== null) {
            if (is_array($bgCost)) {
                $price = (int)$bgCost['coins'];
                $priceDiamonds = (int)($bgCost['diamonds'] ?? 0);
            } else {
                $price = (int)$bgCost;
            }
        }
    } elseif ($itemType === 'nick_color') {
        $nickCost = $NICK_COLORS[$itemId] ?? null;
        if ($nickCost !== null) {
            $price = (int)$nickCost['coins'];
            $priceDiamonds = (int)$nickCost['diamonds'];
        }
    } elseif ($itemType === 'profile_theme') {
        $price = $PROFILE_THEMES[$itemId] ?? null;
    }

    if ($price === null) {
        echo json_encode(['success' => false, 'error' => 'invalid_item']);
        $db->close(); exit;
    }

    $db->begin_transaction();
    $stmt = $db->prepare("SELECT coins, diamonds, role, shop_owned_themes, shop_custom_unlocked, shop_owned_frames, equipped_frame, shop_owned_artist_bg, equipped_artist_bg, shop_owned_profile_themes, equipped_profile_theme, shop_owned_nick_colors, equipped_nick_color, shop_streak_saver FROM users WHERE id = ? LIMIT 1 FOR UPDATE");
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    if (!$row) {
        $db->rollback();
        echo json_encode(['success' => false, 'error' => 'User not found']);
        $db->close(); exit;
    }

    $coins    = (int)$row['coins'];
    $diamonds = (int)($row['diamonds'] ?? 0);
    $role     = $row['role'] ?? 'user';
    // В магазине платят все роли (admin/unlimited раньше покупали бесплатно)
    $freeRole = false;

    // Строка пользователя уже заблокирована, две покупки одной темы не пройдут.
    if ($itemType === 'release_theme' && in_array($itemId, release_themes_owned($db, $userId), true)) {
        $db->rollback();
        echo json_encode(['success'=>false, 'error'=>'already_owned']);
        $db->close(); exit;
    }

    // Проверка на уже купленное
    if ($itemType === 'theme') {
        $owned = shop_json_list($row['shop_owned_themes']);
        if (in_array($itemId, $owned, true)) {
            $db->rollback();
            echo json_encode(['success' => false, 'error' => 'already_owned']);
            $db->close(); exit;
        }
    } elseif ($itemType === 'custom_color') {
        if ((bool)$row['shop_custom_unlocked']) {
            $db->rollback();
            echo json_encode(['success' => false, 'error' => 'already_owned']);
            $db->close(); exit;
        }
    } elseif ($itemType === 'streak_saver') {
        // Одновременно можно иметь только одно сохранение стрика
        if ((int)($row['shop_streak_saver'] ?? 0) === 1) {
            $db->rollback();
            echo json_encode(['success' => false, 'error' => 'already_owned']);
            $db->close(); exit;
        }
    } elseif ($itemType === 'frame') {
        $owned = shop_json_list($row['shop_owned_frames']);
        if (in_array($itemId, $owned, true)) {
            $db->rollback();
            echo json_encode(['success' => false, 'error' => 'already_owned']);
            $db->close(); exit;
        }
    } elseif ($itemType === 'artist_bg') {
        $owned = shop_json_list($row['shop_owned_artist_bg']);
        if (in_array($itemId, $owned, true)) {
            $db->rollback();
            echo json_encode(['success' => false, 'error' => 'already_owned']);
            $db->close(); exit;
        }
    } elseif ($itemType === 'nick_color') {
        $owned = shop_json_list($row['shop_owned_nick_colors'] ?? null);
        if (in_array($itemId, $owned, true)) {
            $db->rollback();
            echo json_encode(['success' => false, 'error' => 'already_owned']);
            $db->close(); exit;
        }
    } elseif ($itemType === 'profile_theme') {
        $owned = shop_json_list($row['shop_owned_profile_themes']);
        if (in_array($itemId, $owned, true)) {
            $db->rollback();
            echo json_encode(['success' => false, 'error' => 'already_owned']);
            $db->close(); exit;
        }
    }


    // Проверка баланса (монеты + бриллианты, для рамок с ценой в бриллиантах)
    if (!$freeRole && ($coins < $price || $diamonds < $priceDiamonds)) {
        $db->rollback();
        echo json_encode([
            'success'  => false,
            'error'    => 'not_enough_coins',
            'coins'    => $coins,
            'diamonds' => $diamonds,
        ]);
        $db->close(); exit;
    }

    $reason = 'shop_' . $itemType;

    if (!$freeRole && $price > 0) {
        $spend = -$price;
        $upd = $db->prepare("UPDATE users SET coins = coins + ? WHERE id = ?");
        $upd->bind_param('ii', $spend, $userId);
        $upd->execute();
        $upd->close();

        $log = $db->prepare("INSERT INTO coin_transactions (user_id, amount, reason, ref_id) VALUES (?, ?, ?, ?)");
        $log->bind_param('iiss', $userId, $spend, $reason, $itemId);
        $log->execute();
        $log->close();
    }

    if (!$freeRole && $priceDiamonds > 0) {
        $spendDiamonds = -$priceDiamonds;
        $updD = $db->prepare("UPDATE users SET diamonds = diamonds + ? WHERE id = ?");
        $updD->bind_param('ii', $spendDiamonds, $userId);
        $updD->execute();
        $updD->close();

        $logD = $db->prepare("INSERT INTO diamond_transactions (user_id, amount, reason, ref_id) VALUES (?, ?, ?, ?)");
        $logD->bind_param('iiss', $userId, $spendDiamonds, $reason, $itemId);
        $logD->execute();
        $logD->close();
    }

    // Записываем покупку в инвентарь
    if ($itemType === 'theme') {
        $owned = shop_json_list($row['shop_owned_themes']);
        $owned[] = $itemId;
        $json = json_encode(array_values(array_unique($owned)));
        $upd = $db->prepare("UPDATE users SET shop_owned_themes = ? WHERE id = ?");
        $upd->bind_param('si', $json, $userId);
        $upd->execute(); $upd->close();
    } elseif ($itemType === 'streak_saver') {
        $upd = $db->prepare("UPDATE users SET shop_streak_saver = 1 WHERE id = ?");
        $upd->bind_param('i', $userId);
        $upd->execute(); $upd->close();
    } elseif ($itemType === 'custom_color') {
        $upd = $db->prepare("UPDATE users SET shop_custom_unlocked = 1 WHERE id = ?");
        $upd->bind_param('i', $userId);
        $upd->execute(); $upd->close();
    } elseif ($itemType === 'frame') {
        $owned = shop_json_list($row['shop_owned_frames']);
        $owned[] = $itemId;
        $json = json_encode(array_values(array_unique($owned)));
        $upd = $db->prepare("UPDATE users SET shop_owned_frames = ? WHERE id = ?");
        $upd->bind_param('si', $json, $userId);
        $upd->execute(); $upd->close();
    } elseif ($itemType === 'artist_bg') {
        $owned = shop_json_list($row['shop_owned_artist_bg']);
        $owned[] = $itemId;
        $json = json_encode(array_values(array_unique($owned)));
        $upd = $db->prepare("UPDATE users SET shop_owned_artist_bg = ? WHERE id = ?");
        $upd->bind_param('si', $json, $userId);
        $upd->execute(); $upd->close();
    } elseif ($itemType === 'nick_color') {
        $owned = shop_json_list($row['shop_owned_nick_colors'] ?? null);
        $owned[] = $itemId;
        $json = json_encode(array_values(array_unique($owned)));
        $upd = $db->prepare("UPDATE users SET shop_owned_nick_colors = ? WHERE id = ?");
        $upd->bind_param('si', $json, $userId);
        $upd->execute(); $upd->close();
    } elseif ($itemType === 'profile_theme') {
        $owned = shop_json_list($row['shop_owned_profile_themes']);
        $owned[] = $itemId;
        $json = json_encode(array_values(array_unique($owned)));
        $upd = $db->prepare("UPDATE users SET shop_owned_profile_themes = ? WHERE id = ?");
        $upd->bind_param('si', $json, $userId);
        $upd->execute(); $upd->close();
    }

    // Лог покупки (для истории)
    $log2 = $db->prepare("INSERT INTO shop_purchases (user_id, item_type, item_id, price) VALUES (?, ?, ?, ?)");
    $log2->bind_param('issi', $userId, $itemType, $itemId, $price);
    $log2->execute();
    $log2->close();

    $db->commit();

    $freshRow = shop_get_user($db, $userId);
    echo json_encode(['success' => true, 'spent' => $freeRole ? 0 : $price, 'spent_diamonds' => $freeRole ? 0 : $priceDiamonds] + shop_state_payload($freshRow, shop_earned_achievement_keys($db, $userId), $ACH_FRAMES, $ACH_BG, $ACH_THEMES, $ACH_PROFILE, $ACH_NICK));
    $db->close(); exit;
}

// ────────────────────────────────────────────────
// equip: надеть/снять рамку или фон карточки
// ────────────────────────────────────────────────
if ($action === 'equip') {
    $itemType = $input['item_type'] ?? ''; // frame | artist_bg | nick_color | profile_theme
    $itemId   = $input['item_id'] ?? null; // null/'' = снять

    if (!in_array($itemType, ['frame', 'artist_bg', 'nick_color', 'profile_theme'], true)) {
        echo json_encode(['success' => false, 'error' => 'invalid_item_type']);
        $db->close(); exit;
    }

    $row = shop_get_user($db, $userId);
    if (!$row) {
        echo json_encode(['success' => false, 'error' => 'User not found']);
        $db->close(); exit;
    }

    $columnMap = [
        'frame'         => 'shop_owned_frames',
        'artist_bg'     => 'shop_owned_artist_bg',
        'nick_color'    => 'shop_owned_nick_colors',
        'profile_theme' => 'shop_owned_profile_themes',
    ];
    $equipColMap = [
        'frame'         => 'equipped_frame',
        'artist_bg'     => 'equipped_artist_bg',
        'nick_color'    => 'equipped_nick_color',
        'profile_theme' => 'equipped_profile_theme',
    ];
    $column = $columnMap[$itemType];
    $equipCol = $equipColMap[$itemType];
    $owned = shop_json_list($row[$column]);

    // Учитываем предметы, выданные за достижения
    $earnedAch = shop_earned_achievement_keys($db, $userId);
    $achMap = $itemType === 'frame' ? $ACH_FRAMES
            : ($itemType === 'artist_bg' ? $ACH_BG
            : ($itemType === 'nick_color' ? $ACH_NICK : $ACH_PROFILE));
    $owned = array_merge($owned, shop_achieved_ids($achMap, $earnedAch));

    if ($itemId && !in_array($itemId, $owned, true)) {
        echo json_encode(['success' => false, 'error' => 'not_owned']);
        $db->close(); exit;
    }

    $itemIdOrNull = $itemId ?: null;
    $upd = $db->prepare("UPDATE users SET $equipCol = ? WHERE id = ?");
    $upd->bind_param('si', $itemIdOrNull, $userId);
    $upd->execute();
    $upd->close();

    $freshRow = shop_get_user($db, $userId);
    echo json_encode(['success' => true] + shop_state_payload($freshRow, shop_earned_achievement_keys($db, $userId), $ACH_FRAMES, $ACH_BG, $ACH_THEMES, $ACH_PROFILE, $ACH_NICK));
    $db->close(); exit;
}

http_response_code(400);
echo json_encode(['success' => false, 'error' => 'Unknown action']);
$db->close();