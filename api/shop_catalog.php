<?php
/**
 * shop_catalog.php — каталог предметов магазина (единый источник цен и ключей).
 *
 * Только данные, без функций и побочных эффектов: файл подключается и из shop.php
 * (на глобальном уровне), и из daily_wheel.php (внутри функции, через require) —
 * колесо удачи берёт предметы-призы отсюда, поэтому список не дублируется.
 * Ключи и цены должны совпадать с js/shop.js.
 */

// Темы, доступные бесплатно всем изначально
$FREE_THEMES = ['cyberpunk', 'retrowave', 'minimal', 'emerald', 'ruby'];

// Платные темы (все по 1000 монет) — старые + новые
$PAID_THEMES = [
    'album', 'sapphire', 'gold', 'neon', 'cosmic', 'plasma',
    'sunset', 'ocean', 'forest', 'vampire', 'arctic', 'toxic', 'royal', 'candy',
];
$THEME_PRICE = 625;
$CUSTOM_COLOR_PRICE = 3125;
$STREAK_SAVER_PRICE = 750;

// Цена рамки — ['coins' => монеты, 'diamonds' => бриллианты (0, если не нужны)]
$FRAMES = [
    'inferno' => ['coins' => 1250, 'diamonds' => 0],
    'glacier' => ['coins' => 1375, 'diamonds' => 0],
    'toxic'   => ['coins' => 1500, 'diamonds' => 0],
    'royal'   => ['coins' => 1875, 'diamonds' => 0],
    'aurora'  => ['coins' => 2200, 'diamonds' => 0],
    // Премиальные рамки за монеты + бриллианты (выдаются за легендарные треки, 95+)
    'ruby'          => ['coins' => 1800, 'diamonds' => 1],
    'sapphire_gem'  => ['coins' => 2000, 'diamonds' => 1],
    'emerald_shard' => ['coins' => 2000, 'diamonds' => 2],
    'amethyst'      => ['coins' => 2200, 'diamonds' => 2],
    'diamond_prime' => ['coins' => 2500, 'diamonds' => 3],
];

$ARTIST_BG = [
    'midnight' => 1250,
    'sunset'   => 1375,
    'emerald'  => 1500,
    'bloodmoon'=> 1750,
    'galaxy'   => 2000,
    // Оформления за монеты + бриллианты: значение — массив ['coins' => .., 'diamonds' => ..]
    // (число = только монеты, как у старых фонов выше)
    'cherry_dusk'       => ['coins' => 1500, 'diamonds' => 0],
    'deep_sea'          => ['coins' => 1625, 'diamonds' => 0],
    'desert_dune'       => ['coins' => 1750, 'diamonds' => 0],
    'retro_grid'        => ['coins' => 2000, 'diamonds' => 0],
    'nebula_ink'        => ['coins' => 2200, 'diamonds' => 1],
    'molten_core'       => ['coins' => 2400, 'diamonds' => 2],
    'crystal_cave'      => ['coins' => 2600, 'diamonds' => 2],
    'golden_vault'      => ['coins' => 3000, 'diamonds' => 3],
];

// Цвета никнейма. Формат как у рамок: ['coins' => монеты, 'diamonds' => бриллианты].
// ВАЖНО: цены и список ключей дублируются в js/shop.js (SHOP_NICK_COLORS), сами градиенты — в css/nick-colors.css.
$NICK_COLORS = [
    // Обычные: лёгкий двухцветный градиент
    'coral'  => ['coins' => 750,  'diamonds' => 0],
    'amber'  => ['coins' => 750,  'diamonds' => 0],
    'lime'   => ['coins' => 800,  'diamonds' => 0],
    'mint'   => ['coins' => 800,  'diamonds' => 0],
    'sky'    => ['coins' => 875,  'diamonds' => 0],
    'indigo' => ['coins' => 875,  'diamonds' => 0],
    'orchid' => ['coins' => 1000, 'diamonds' => 0],
    'rose'   => ['coins' => 1000, 'diamonds' => 0],
    // Необычные (анимированные): монеты + бриллианты
    'gold_foil' => ['coins' => 1800, 'diamonds' => 2],
    'prism'     => ['coins' => 2500, 'diamonds' => 3],
];

$RELEASE_THEMES = [
    'lagoon' => 2000,
    'dusk'   => 2250,
    'peach'  => 2500,
    'prism'  => 2750,
    'aurora' => 3000,
];

$PROFILE_THEMES = [
    'noir'  => 1800,
    'aurum' => 2000,
    'abyss' => 2200,
    'ember' => 2400,
    'bloom' => 2600,
];

// ══════════════════════════════════════════════════
//  ПРЕДМЕТЫ, КОТОРЫЕ ВЫПАДАЮТ ТОЛЬКО В КОЛЕСЕ УДАЧИ (ежедневный бонус)
//  В магазине не продаются (нет в $FRAMES/$ARTIST_BG → buy вернёт invalid_item).
//  Выдаются в инвентарь (shop_owned_frames / shop_owned_artist_bg), надеваются
//  обычным equip. Оформление — css/shop.css, список для UI — js/shop.js (SHOP_WHEEL_*).
// ══════════════════════════════════════════════════
$WHEEL_FRAMES = ['wheel_fortune'];   // рамка «Фортуна»
$WHEEL_BG     = ['lucky_confetti'];  // оформление карточки «Конфетти удачи»
