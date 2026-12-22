<?php
require_once __DIR__ . '/config.php';
api_headers();
header('Cache-Control: private, no-store');

$db = db_connect();

if ($db->connect_error) {
    http_response_code(500);
    die(json_encode([
        'success' => false,
        'error'   => 'DB connection failed',
        'details' => $db->connect_error,
    ]));
}

require_once __DIR__ . '/achievement_charts.php';
refresh_chart_achievements($db);

if (isset($_GET['latest_id'])) {
    $latest = $db->query('SELECT ua.id FROM user_achievements ua JOIN users u ON u.id=ua.user_id
        ORDER BY ua.earned_at DESC, ua.id DESC LIMIT 1');
    if ($latest && (int)($latest->fetch_row()[0] ?? 0) === (int)$_GET['latest_id']) {
        echo json_encode(['success' => true, 'unchanged' => true]);
        exit;
    }
}

// ── Описания ачивок (имя, описание, иконка, редкость) ─────────
$ACHIEVEMENTS = [
    'rate_50'                 => ['name'=>'Знаток',              'desc'=>'Оценил 50 треков',                                            'rarity'=>'bronze'],
    'rate_100'                => ['name'=>'Критик',              'desc'=>'Оценил 100 треков',                                           'rarity'=>'silver'],
    'rate_250'                => ['name'=>'Эксперт',             'desc'=>'Оценил 250 треков',                                           'rarity'=>'gold'],
    'rate_500'                => ['name'=>'Оракул Вкуса',        'desc'=>'Оценил 500 треков',                                           'rarity'=>'legendary'],
    'upload_10'                => ['name'=>'Дебютант',            'desc'=>'Выложил 10 треков',                                           'rarity'=>'bronze'],
    'upload_25'                => ['name'=>'Резидент',            'desc'=>'Выложил 25 треков',                                           'rarity'=>'bronze'],
    'upload_50'                => ['name'=>'Продюсер',            'desc'=>'Выложил 50 треков',                                           'rarity'=>'silver'],
    'upload_100'               => ['name'=>'Мастер Студии',       'desc'=>'Выложил 100 треков',                                          'rarity'=>'gold'],
    'upload_250'               => ['name'=>'Легенда Сцены',       'desc'=>'Выложил 250 треков',                                          'rarity'=>'legendary'],
    'listen_100'               => ['name'=>'Меломан',             'desc'=>'Прослушал 100 треков',                                        'rarity'=>'bronze'],
    'listen_250'               => ['name'=>'Слухач',              'desc'=>'Прослушал 250 треков',                                        'rarity'=>'silver'],
    'listen_500'               => ['name'=>'Аудиофил',            'desc'=>'Прослушал 500 треков',                                        'rarity'=>'silver'],
    'listen_1000'              => ['name'=>'Одержимый',           'desc'=>'Прослушал 1000 треков',                                       'rarity'=>'gold'],
    'listen_2500'              => ['name'=>'Вечный Слушатель',    'desc'=>'Прослушал 2500 треков',                                       'rarity'=>'legendary'],
    'streak_14'                => ['name'=>'Верный',              'desc'=>'Стрик 14 дней',                                               'rarity'=>'bronze'],
    'streak_30'                => ['name'=>'Постоянный',          'desc'=>'Стрик 30 дней',                                               'rarity'=>'silver'],
    'streak_60'                => ['name'=>'Неудержимый',         'desc'=>'Стрик 60 дней',                                               'rarity'=>'gold'],
    'streak_90'                => ['name'=>'Стальная Воля',       'desc'=>'Стрик 90 дней',                                               'rarity'=>'gold'],
    'streak_120'               => ['name'=>'Бессмертный',         'desc'=>'Стрик 120 дней',                                              'rarity'=>'legendary'],
    'legendary_track'          => ['name'=>'Создатель Шедевра',   'desc'=>'Один из твоих треков стал легендарным (95+)',                 'rarity'=>'legendary'],
    'plays_250'                => ['name'=>'На Радаре',           'desc'=>'Твои треки прослушали 250 раз',                               'rarity'=>'bronze'],
    'plays_500'                => ['name'=>'В Ротации',           'desc'=>'Твои треки прослушали 500 раз',                               'rarity'=>'silver'],
    'plays_1000'               => ['name'=>'Хит Сезона',          'desc'=>'Твои треки прослушали 1000 раз',                              'rarity'=>'gold'],
    'plays_2500'               => ['name'=>'Живая Легенда',       'desc'=>'Твои треки прослушали 2500 раз',                              'rarity'=>'legendary'],
    'gold_tracks_50'           => ['name'=>'Золотой Каталог',     'desc'=>'50 треков с рейтингом 80+',                                   'rarity'=>'gold'],
    'legendary_tracks_5'       => ['name'=>'Пантеон Легенд',      'desc'=>'5 легендарных треков (95+)',                                  'rarity'=>'legendary'],
    'anniversary_1y'           => ['name'=>'Старожил',            'desc'=>'Год на сайте',                                                'rarity'=>'gold'],
    'ever_top1'                => ['name'=>'Король Горы',         'desc'=>'Хотя бы раз занимал 1-е место',                               'rarity'=>'legendary'],
    'award_top1'               => ['name'=>'Лучший Артист',       'desc'=>'Занял 1-е место в рейтинге артистов',                         'rarity'=>'legendary'],
    'award_top5'               => ['name'=>'Элита',               'desc'=>'Вошёл в топ-5 рейтинга артистов',                             'rarity'=>'gold'],
    'award_gold80'             => ['name'=>'Золотой Артист',      'desc'=>'Финальный рейтинг артиста 80+ (с учётом количества треков)', 'rarity'=>'gold'],
    'feat_10'                  => ['name'=>'Приглашённый гость',       'desc'=>'Участвовал в 10 совместных треках', 'rarity'=>'bronze'],
    'feat_20'                  => ['name'=>'Желанный коллаборатор',    'desc'=>'Участвовал в 20 совместных треках', 'rarity'=>'silver'],
    'feat_40'                  => ['name'=>'Душа компании',            'desc'=>'Участвовал в 40 совместных треках', 'rarity'=>'gold'],
    'feat_75'                  => ['name'=>'Легенда Коллабораций',     'desc'=>'Участвовал в 75 совместных треках', 'rarity'=>'legendary'],
    'chess_wins_3'              => ['name'=>'Дебютант Доски',    'desc'=>'Одержи 3 победы в шахматах',          'rarity'=>'bronze'],
    'chess_wins_5'              => ['name'=>'Тактик',            'desc'=>'Одержи 5 побед в шахматах',           'rarity'=>'silver'],
    'chess_wins_10'             => ['name'=>'Гроссмейстер',      'desc'=>'Одержи 10 побед в шахматах',          'rarity'=>'gold'],
    'chess_wins_25'             => ['name'=>'Вечный Шах',        'desc'=>'Одержи 25 побед в шахматах',          'rarity'=>'legendary'],
    'gt_easy_5'                 => ['name'=>'Меломан на Разминке', 'desc'=>'5 побед в «Угадай песню» (лёгкий)',   'rarity'=>'bronze'],
    'gt_medium_2'               => ['name'=>'На Слух',             'desc'=>'2 победы в «Угадай песню» (средний)', 'rarity'=>'silver'],
    'gt_hard_2'                 => ['name'=>'Абсолютный Слух',     'desc'=>'2 победы в «Угадай песню» (сложный)', 'rarity'=>'gold'],
    'gt_hard_5'                 => ['name'=>'Музыкальный Оракул',  'desc'=>'5 побед в «Угадай песню» (сложный)',  'rarity'=>'legendary'],
    'award_best_artist_2025'   => ['name'=>'Лучший Артист 2025',  'desc'=>'Лучший артист платформы по итогам 2025 года',  'rarity'=>'legendary'],
    'award_best_track_2025'    => ['name'=>'Лучший Трек 2025',    'desc'=>'Лучший трек платформы по итогам 2025 года',    'rarity'=>'legendary'],
    'award_best_album_2025'    => ['name'=>'Лучший Альбом 2025',  'desc'=>'Лучший альбом платформы по итогам 2025 года',  'rarity'=>'legendary'],
    'award_best_cover_2025'    => ['name'=>'Лучшая Обложка 2025', 'desc'=>'Лучшая обложка платформы по итогам 2025 года', 'rarity'=>'legendary'],
    'secret_true_fan'          => ['name'=>'Истинный фанат',      'desc'=>'Прослушал «Камон денс» от начала до конца, ни разу не отвлёкшись', 'rarity'=>'secret', 'is_secret'=>true],
    'secret_pisyun_story'      => ['name'=>'Летописец',           'desc'=>'Прослушал «История о писюне» от начала до конца, ни разу не отвлёкшись', 'rarity'=>'secret', 'is_secret'=>true],
    'secret_random_luck'       => ['name'=>'Искра удачи',         'desc'=>'Выпадает случайно — крошечный шанс словить её есть при прослушивании любого трека', 'rarity'=>'secret', 'is_secret'=>true],
    'secret_gas_addiction'     => ['name'=>'На всех парах',       'desc'=>'Прослушал все треки со словом «газ» в названии (в любом падеже)', 'rarity'=>'secret', 'is_secret'=>true],
    'secret_connection'        => ['name'=>'Связь',               'desc'=>'Написал сообщение администратору сайта',                           'rarity'=>'secret', 'is_secret'=>true],
    'secret_melomaniac'        => ['name'=>'Меломан',             'desc'=>'Лайкнул хотя бы один трек каждого исполнителя платформы',          'rarity'=>'secret', 'is_secret'=>true],
    'secret_bad_taste'         => ['name'=>'Испорченный вкус',    'desc'=>'Поставил треку 0 баллов',                                          'rarity'=>'secret', 'is_secret'=>true],
    'rg_1600_5'                => ['name'=>'Чуткое Ухо',          'desc'=>'5 раз набрал 1600+ очков в «Угадай оценку»', 'rarity'=>'bronze'],
    'rg_1800_5'                => ['name'=>'Точный Прогноз',      'desc'=>'5 раз набрал 1800+ очков в «Угадай оценку»', 'rarity'=>'silver'],
    'rg_1900_5'                => ['name'=>'Идеальное Чутьё',     'desc'=>'5 раз набрал 1900+ очков в «Угадай оценку»', 'rarity'=>'gold'],
    'ms_easy_3'               => ['name'=>'Юный Сапёр', 'desc'=>'Пройти лёгкий режим в сапёре 3 раза', 'rarity'=>'bronze'],
    'ms_medium_3'             => ['name'=>'Опытный Сапёр', 'desc'=>'Пройти средний режим в сапёре 3 раза', 'rarity'=>'silver'],
    'ms_hard_2'               => ['name'=>'Мастер Разминирования', 'desc'=>'Пройти сложный режим в сапёре 2 раза', 'rarity'=>'gold'],
    'ms_ultra_1'              => ['name'=>'Повелитель Мин', 'desc'=>'Пройти ультрасложный режим в сапёре', 'rarity'=>'legendary'],
    'ms_hard_fast'            => ['name'=>'Сапёр-Скороход', 'desc'=>'Пройти сложный режим в сапёре быстрее чем за 10 минут', 'rarity'=>'silver'],
    'ms_medium_blitz'         => ['name'=>'Блиц-Разминирование', 'desc'=>'Пройти средний режим в сапёре за 2 минуты', 'rarity'=>'silver'],
    'm3_bomber'               => ['name'=>'Подрывник', 'desc'=>'Создать каждый бустер в «Три в ряд»: линию, бомбу 3×3 и радугу', 'rarity'=>'bronze'],
    'm3_chain'                => ['name'=>'Цепная реакция', 'desc'=>'Собрать комбо ×3 в «Три в ряд» на среднем или сложном уровне', 'rarity'=>'silver'],
    'm3_1000'                 => ['name'=>'Тысяча троек', 'desc'=>'Собрать 1000 объединений в «Три в ряд» суммарно', 'rarity'=>'silver'],
    'm3_hardcore'             => ['name'=>'Хардкорщик', 'desc'=>'Набрать 2000 очков на сложном в «Три в ряд»', 'rarity'=>'gold'],
    'm3_rainbow_rain'         => ['name'=>'Радужный дождь', 'desc'=>'Использовать радугу 25 раз суммарно в «Три в ряд»', 'rarity'=>'gold'],
    'm3_triple_crown'         => ['name'=>'Тройная корона', 'desc'=>'Рекорды в «Три в ряд»: 9000 на лёгком, 4500 на среднем и 2500 на сложном', 'rarity'=>'legendary'],
    'bb_last_chance' => ['name'=>'Последний шанс', 'desc'=>'Сделать 50 размещений за одну игру Block Blast', 'rarity'=>'bronze'],
    'bb_combinator' => ['name'=>'Комбинатор', 'desc'=>'Очистить 3 линии одним размещением в Block Blast', 'rarity'=>'silver'],
    'bb_regular' => ['name'=>'Завсегдатай', 'desc'=>'Сыграть 100 партий в Block Blast', 'rarity'=>'gold'],
    'bb_architect' => ['name'=>'Архитектор легенд', 'desc'=>'Набрать 5 000 очков за одну игру Block Blast', 'rarity'=>'legendary'],
    'mg_each_5'               => ['name'=>'Всего понемногу', 'desc'=>'Сыграть в каждую мини-игру хотя бы по 5 раз', 'rarity'=>'bronze'],
    'mg_any_100'              => ['name'=>'Азарт', 'desc'=>'Сыграть в любую мини-игру 100 раз', 'rarity'=>'silver'],
    'mg_any_200'              => ['name'=>'Марафонец', 'desc'=>'Сыграть в любую мини-игру 200 раз', 'rarity'=>'gold'],
    'mg_any_500'              => ['name'=>'Король Аркады', 'desc'=>'Сыграть в любую мини-игру 500 раз', 'rarity'=>'legendary'],
    'top5_album_ever'          => ['name'=>'Альбом Хит-Парада',   'desc'=>'Альбом хотя бы раз попадал в топ-5 альбомов на главной', 'rarity'=>'legendary'],
    'top5_track_ever'          => ['name'=>'Хит Платформы',       'desc'=>'Трек хотя бы раз попадал в топ-5 треков на главной', 'rarity'=>'legendary'],
    'top5_artist_ever'         => ['name'=>'Топ Сцены',           'desc'=>'Хотя бы раз входил в топ-5 артистов на главной', 'rarity'=>'gold'],
    'secret_search_secret'     => ['name'=>'Секретный Поиск',     'desc'=>'Ввёл в поиск заветное слово и нашёл кнопку',  'rarity'=>'secret', 'is_secret'=>true],
    'secret_new_year_album'    => ['name'=>'Зимняя сказка',   'desc'=>'Прослушал все треки новогоднего альбома. Награда — новогодняя тема оформления', 'rarity'=>'secret', 'is_secret'=>true],
];
require_once __DIR__ . '/premia_results.php';
$ACHIEVEMENTS += premia_achievements();
premia_ensure_awards($db);
$SECRET_KEYS = [];
foreach ($ACHIEVEMENTS as $k => $a) { if (!empty($a['is_secret'])) $SECRET_KEYS[] = $k; }
$ACH_ICONS = require __DIR__ . '/achievement_icons.php';
foreach ($ACHIEVEMENTS as $k => &$a) { if (isset($ACH_ICONS[$k])) $a['icon'] = $ACH_ICONS[$k]; }
unset($a);


try {
    $limit    = isset($_GET['limit']) ? min(50, max(1, (int)$_GET['limit'])) : 10;
    $viewerId = isset($_GET['viewer_id']) ? (int)$_GET['viewer_id'] : 0;

    // Секретные ачивки, которые сам смотрящий уже получил — их можно показывать в открытую
    $viewerSecretSet = [];
    if ($viewerId && !empty($SECRET_KEYS)) {
        $ph = implode(',', array_fill(0, count($SECRET_KEYS), '?'));
        $types = 'i' . str_repeat('s', count($SECRET_KEYS));
        $stmtV = $db->prepare("SELECT achievement_key FROM user_achievements WHERE user_id=? AND achievement_key IN ($ph)");
        $bindParams = array_merge([$types, $viewerId], $SECRET_KEYS);
        $bindRefs = [];
        foreach ($bindParams as $i => $v) { $bindRefs[$i] = &$bindParams[$i]; }
        call_user_func_array([$stmtV, 'bind_param'], $bindRefs);
        $stmtV->execute();
        $resV = $stmtV->get_result();
        while ($row = $resV->fetch_assoc()) $viewerSecretSet[$row['achievement_key']] = true;
        $stmtV->close();
    }

    $query = "
        SELECT
            ua.id              AS id,
            ua.user_id         AS user_id,
            ua.achievement_key AS achievement_key,
            ua.earned_at       AS earned_at,
            u.username         AS username,
            u.avatar           AS avatar
        FROM user_achievements ua
        JOIN users u ON u.id = ua.user_id
        ORDER BY ua.earned_at DESC, ua.id DESC
        LIMIT {$limit}
    ";

    $result = $db->query($query);
    if (!$result) throw new Exception('Query failed: ' . $db->error);

    $achievements = [];
    while ($row = $result->fetch_assoc()) {
        $key  = $row['achievement_key'];
        $meta = $ACHIEVEMENTS[$key] ?? ['name'=>$key, 'desc'=>'', 'icon'=>'🏅', 'rarity'=>'bronze'];
        $isSecret = !empty($meta['is_secret']);
        $isOwner  = $viewerId && $viewerId === (int)$row['user_id'];

        // Секретное достижение чужого пользователя, которое сам смотрящий не получал —
        // показываем обезличенно, без названия и описания
        if ($isSecret && !$isOwner && !isset($viewerSecretSet[$key])) {
            $meta = ['name'=>'Секретное достижение', 'desc'=>'', 'icon'=>$ACH_ICONS['_secret_lock'], 'rarity'=>'secret'];
        }

        $achievements[] = [
            'id'              => (int)$row['id'],
            'achievement_key' => $key,
            'name'            => $meta['name'],
            'desc'            => $meta['desc'],
            'icon'            => $meta['icon'],
            'rarity'          => $meta['rarity'],
            'earned_at'       => $row['earned_at'],
            'user'            => [
                'id'       => (int)$row['user_id'],
                'username' => $row['username'],
                'avatar'   => $row['avatar'] ?: 'images/default-avatar.png',
            ],
        ];
    }
    $result->free();

    echo json_encode([
        'success'      => true,
        'achievements' => $achievements,
    ], JSON_UNESCAPED_UNICODE);

} catch (Exception $e) {
    echo json_encode([
        'success'      => false,
        'error'        => 'Ошибка загрузки последних достижений: ' . $e->getMessage(),
        'achievements' => [],
    ]);
}

$db->close();