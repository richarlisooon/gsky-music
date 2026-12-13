<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/achievement_meta.php';
api_headers();

$db = db_connect();

// Создаём таблицу уведомлений об ачивках если не существует
// Таблица achievement_notifications создаётся при деплое, проверка убрана для производительности
$action = isset($_GET['action']) ? $_GET['action'] : 'get';
$input  = json_decode(file_get_contents('php://input'), true) ?: [];

// Описания ачивок (минимально нужный список для уведомлений) — теперь в achievement_meta.php
$_UNUSED_ACHIEVEMENTS = [
    'rate_50'            => ['name' => 'Знаток',             'icon' => '⭐',  'rarity' => 'bronze'],
    'rate_100'           => ['name' => 'Критик',             'icon' => '🌟',  'rarity' => 'silver'],
    'rate_250'           => ['name' => 'Эксперт',            'icon' => '💫',  'rarity' => 'gold'],
    'rate_500'           => ['name' => 'Оракул Вкуса',       'icon' => '🔮',  'rarity' => 'legendary'],
    'upload_10'          => ['name' => 'Дебютант',           'icon' => '🎵',  'rarity' => 'bronze'],
    'upload_25'          => ['name' => 'Резидент',           'icon' => '🎶',  'rarity' => 'bronze'],
    'upload_50'          => ['name' => 'Продюсер',           'icon' => '🎙️', 'rarity' => 'silver'],
    'upload_100'         => ['name' => 'Мастер Студии',      'icon' => '🏆',  'rarity' => 'gold'],
    'upload_250'         => ['name' => 'Легенда Сцены',      'icon' => '👑',  'rarity' => 'legendary'],
    'listen_100'         => ['name' => 'Меломан',            'icon' => '👂',  'rarity' => 'bronze'],
    'listen_250'         => ['name' => 'Слухач',             'icon' => '🎧',  'rarity' => 'silver'],
    'listen_500'         => ['name' => 'Аудиофил',           'icon' => '🔊',  'rarity' => 'silver'],
    'listen_1000'        => ['name' => 'Одержимый',          'icon' => '🌀',  'rarity' => 'gold'],
    'listen_2500'        => ['name' => 'Вечный Слушатель',   'icon' => '♾️', 'rarity' => 'legendary'],
    'streak_14'          => ['name' => 'Верный',             'icon' => '🔥',  'rarity' => 'bronze'],
    'streak_30'          => ['name' => 'Постоянный',         'icon' => '💥',  'rarity' => 'silver'],
    'streak_60'          => ['name' => 'Неудержимый',        'icon' => '⚡',  'rarity' => 'gold'],
    'streak_90'          => ['name' => 'Стальная Воля',      'icon' => '🗡️', 'rarity' => 'gold'],
    'streak_120'         => ['name' => 'Бессмертный',        'icon' => '💎',  'rarity' => 'legendary'],
    'legendary_track'    => ['name' => 'Создатель Шедевра',  'icon' => '🌈',  'rarity' => 'legendary'],
    'plays_250'          => ['name' => 'На Радаре',          'icon' => '📻',  'rarity' => 'bronze'],
    'plays_500'          => ['name' => 'В Ротации',          'icon' => '📡',  'rarity' => 'silver'],
    'plays_1000'         => ['name' => 'Хит Сезона',         'icon' => '🎤',  'rarity' => 'gold'],
    'plays_2500'         => ['name' => 'Живая Легенда',      'icon' => '🌍',  'rarity' => 'legendary'],
    'gold_tracks_50'     => ['name' => 'Золотой Каталог',    'icon' => '💛',  'rarity' => 'gold'],
    'legendary_tracks_5' => ['name' => 'Пантеон Легенд',     'icon' => '🌌',  'rarity' => 'legendary'],
    'anniversary_1y'     => ['name' => 'Старожил',           'icon' => '🎂',  'rarity' => 'gold'],
    'ever_top1'          => ['name' => 'Король Горы',         'icon' => '👑',  'rarity' => 'legendary'],
    'award_top1'         => ['name' => 'Лучший Артист',       'icon' => '🥇',  'rarity' => 'legendary'],
    'award_top5'         => ['name' => 'Элита',               'icon' => '🎖️', 'rarity' => 'gold'],
    'award_gold80'       => ['name' => 'Золотой Артист',      'icon' => '🏅',  'rarity' => 'gold'],
    'feat_10'            => ['name' => 'Приглашённый гость',  'icon' => '🤝',  'rarity' => 'bronze'],
    'feat_20'            => ['name' => 'Желанный коллаборатор','icon' => '🎙️','rarity' => 'silver'],
    'feat_40'            => ['name' => 'Душа компании',        'icon' => '🌟',  'rarity' => 'gold'],
    'feat_75'            => ['name' => 'Легенда Коллабораций', 'icon' => '👑',  'rarity' => 'legendary'],
    'award_best_artist_2025' => ['name' => 'Лучший Артист 2025', 'icon' => '🏆', 'rarity' => 'legendary'],
    'award_best_track_2025'  => ['name' => 'Лучший Трек 2025',   'icon' => '🎵', 'rarity' => 'legendary'],
    'award_best_album_2025'  => ['name' => 'Лучший Альбом 2025', 'icon' => '💿', 'rarity' => 'legendary'],
    'award_best_cover_2025'  => ['name' => 'Лучшая Обложка 2025','icon' => '🎨', 'rarity' => 'legendary'],
    'secret_true_fan'        => ['name' => 'Истинный фанат',     'icon' => '🟣', 'rarity' => 'secret'],
    'secret_pisyun_story'    => ['name' => 'Летописец',          'icon' => '🍆', 'rarity' => 'secret'],
    'secret_random_luck'     => ['name' => 'Искра удачи',        'icon' => '✨', 'rarity' => 'secret'],
    'secret_gas_addiction'   => ['name' => 'На всех парах',      'icon' => '🍃', 'rarity' => 'secret'],
    'secret_connection'      => ['name' => 'Связь',              'icon' => '🟣', 'rarity' => 'secret'],
    'secret_melomaniac'      => ['name' => 'Меломан',            'icon' => '🟣', 'rarity' => 'secret'],
    'secret_bad_taste'       => ['name' => 'Испорченный вкус',   'icon' => '🟣', 'rarity' => 'secret'],
    'secret_new_year_album'  => ['name' => 'Зимняя сказка',   'icon' => '🎄', 'rarity' => 'secret'],
];

// ── GET: получить непрочитанные уведомления ────────────────────
if ($action === 'get') {
    $userId = isset($_GET['user_id']) ? (int)$_GET['user_id'] : 0;
    if (!$userId) die(json_encode(['success' => false, 'error' => 'user_id required']));

    // Синхронизируем: проверяем user_achievements и создаём уведомления для новых
    $res = $db->query("
        SELECT ua.achievement_key
        FROM user_achievements ua
        LEFT JOIN achievement_notifications an 
            ON an.user_id = ua.user_id AND an.achievement_key = ua.achievement_key
        WHERE ua.user_id = $userId AND an.id IS NULL
    ");
    if ($res && $res->num_rows > 0) {
        $ins = $db->prepare("INSERT IGNORE INTO achievement_notifications (user_id, achievement_key, is_read) VALUES (?, ?, 0)");
        while ($row = $res->fetch_assoc()) {
            $key = $row['achievement_key'];
            $ins->bind_param('is', $userId, $key);
            $ins->execute();
        }
        $ins->close();
    }

    // Возвращаем непрочитанные
    $stmt = $db->prepare("
        SELECT an.id, an.achievement_key, an.created_at
        FROM achievement_notifications an
        WHERE an.user_id = ? AND an.is_read = 0
        ORDER BY an.created_at DESC
        LIMIT 50
    ");
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $result = $stmt->get_result();

    $notifications = [];
    while ($row = $result->fetch_assoc()) {
        $key  = $row['achievement_key'];
        $meta = get_achievement_meta($key);
        $notifications[] = [
            'id'              => (int)$row['id'],
            'achievement_key' => $key,
            'name'            => $meta['name'],
            'icon'            => $meta['icon'],
            'rarity'          => $meta['rarity'],
            'earned_at'       => $row['created_at'],
        ];
    }
    $stmt->close();

    echo json_encode(['success' => true, 'notifications' => $notifications, 'count' => count($notifications)]);
}

// ── POST mark_read: пометить уведомления как прочитанные ───────
elseif ($action === 'mark_read') {
    $userId = isset($input['user_id']) ? (int)$input['user_id'] : 0;
    if (!$userId) die(json_encode(['success' => false, 'error' => 'user_id required']));

    $ids = isset($input['ids']) ? array_map('intval', $input['ids']) : [];

    if (!empty($ids)) {
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $types = str_repeat('i', count($ids) + 1);
        $params = array_merge([$userId], $ids);
        $stmt = $db->prepare("UPDATE achievement_notifications SET is_read=1 WHERE user_id=? AND id IN ($placeholders)");
        $stmt->bind_param($types, ...$params);
        $stmt->execute();
        $stmt->close();
    } else {
        // Пометить все
        $stmt = $db->prepare("UPDATE achievement_notifications SET is_read=1 WHERE user_id=?");
        $stmt->bind_param('i', $userId);
        $stmt->execute();
        $stmt->close();
    }

    echo json_encode(['success' => true]);
}

// ── POST notify: создать уведомление вручную (для будущего использования) ─
elseif ($action === 'notify') {
    $userId = isset($input['user_id']) ? (int)$input['user_id'] : 0;
    $key    = isset($input['achievement_key']) ? $input['achievement_key'] : '';
    if (!$userId || !$key) die(json_encode(['success' => false, 'error' => 'user_id and achievement_key required']));

    $stmt = $db->prepare("INSERT IGNORE INTO achievement_notifications (user_id, achievement_key, is_read) VALUES (?, ?, 0)");
    $stmt->bind_param('is', $userId, $key);
    $stmt->execute();
    $stmt->close();

    echo json_encode(['success' => true]);
}

$db->close();
