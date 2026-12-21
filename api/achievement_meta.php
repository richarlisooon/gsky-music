<?php
// Общая функция для получения метаданных ачивки (имя, иконка, редкость) по ключу.
// Используется везде, где нужно показать уведомление об ачивке (достаточно короткого имени/иконки,
// а не полного SVG из get_achievements.php).
require_once __DIR__ . '/premia_awards.php';

function get_achievement_meta($key) {
    $ACHIEVEMENTS = [
    'rate_50'            => ['name' => 'Знаток',             'rarity' => 'bronze'],
    'rate_100'           => ['name' => 'Критик',             'rarity' => 'silver'],
    'rate_250'           => ['name' => 'Эксперт',            'rarity' => 'gold'],
    'rate_500'           => ['name' => 'Оракул Вкуса',       'rarity' => 'legendary'],
    'upload_10'          => ['name' => 'Дебютант',           'rarity' => 'bronze'],
    'upload_25'          => ['name' => 'Резидент',           'rarity' => 'bronze'],
    'upload_50'          => ['name' => 'Продюсер',           'rarity' => 'silver'],
    'upload_100'         => ['name' => 'Мастер Студии',      'rarity' => 'gold'],
    'upload_250'         => ['name' => 'Легенда Сцены',      'rarity' => 'legendary'],
    'listen_100'         => ['name' => 'Меломан',            'rarity' => 'bronze'],
    'listen_250'         => ['name' => 'Слухач',             'rarity' => 'silver'],
    'listen_500'         => ['name' => 'Аудиофил',           'rarity' => 'silver'],
    'listen_1000'        => ['name' => 'Одержимый',          'rarity' => 'gold'],
    'listen_2500'        => ['name' => 'Вечный Слушатель',   'rarity' => 'legendary'],
    'streak_14'          => ['name' => 'Верный',             'rarity' => 'bronze'],
    'streak_30'          => ['name' => 'Постоянный',         'rarity' => 'silver'],
    'streak_60'          => ['name' => 'Неудержимый',        'rarity' => 'gold'],
    'streak_90'          => ['name' => 'Стальная Воля',      'rarity' => 'gold'],
    'streak_120'         => ['name' => 'Бессмертный',        'rarity' => 'legendary'],
    'legendary_track'    => ['name' => 'Создатель Шедевра',  'rarity' => 'legendary'],
    'plays_250'          => ['name' => 'На Радаре',          'rarity' => 'bronze'],
    'plays_500'          => ['name' => 'В Ротации',          'rarity' => 'silver'],
    'plays_1000'         => ['name' => 'Хит Сезона',         'rarity' => 'gold'],
    'plays_2500'         => ['name' => 'Живая Легенда',      'rarity' => 'legendary'],
    'gold_tracks_50'     => ['name' => 'Золотой Каталог',    'rarity' => 'gold'],
    'legendary_tracks_5' => ['name' => 'Пантеон Легенд',     'rarity' => 'legendary'],
    'anniversary_1y'     => ['name' => 'Старожил',           'rarity' => 'gold'],
    'ever_top1'          => ['name' => 'Король Горы',         'rarity' => 'legendary'],
    'award_top1'         => ['name' => 'Лучший Артист',       'rarity' => 'legendary'],
    'award_top5'         => ['name' => 'Элита',               'rarity' => 'gold'],
    'award_gold80'       => ['name' => 'Золотой Артист',      'rarity' => 'gold'],
    'feat_10'            => ['name' => 'Приглашённый гость',  'rarity' => 'bronze'],
    'feat_20'            => ['name' => 'Желанный коллаборатор','rarity' => 'silver'],
    'feat_40'            => ['name' => 'Душа компании',        'rarity' => 'gold'],
    'feat_75'            => ['name' => 'Легенда Коллабораций', 'rarity' => 'legendary'],
    'award_best_artist_2025' => ['name' => 'Лучший Артист 2025', 'rarity' => 'legendary'],
    'award_best_track_2025'  => ['name' => 'Лучший Трек 2025',   'rarity' => 'legendary'],
    'award_best_album_2025'  => ['name' => 'Лучший Альбом 2025', 'rarity' => 'legendary'],
    'award_best_cover_2025'  => ['name' => 'Лучшая Обложка 2025','rarity' => 'legendary'],
    'secret_true_fan'        => ['name' => 'Истинный фанат',     'rarity' => 'secret'],
    'secret_pisyun_story'    => ['name' => 'Летописец',          'rarity' => 'secret'],
    'secret_random_luck'     => ['name' => 'Искра удачи',        'rarity' => 'secret'],
    'secret_gas_addiction'   => ['name' => 'На всех парах',      'rarity' => 'secret'],
    'secret_connection'      => ['name' => 'Связь',              'rarity' => 'secret'],
    'secret_melomaniac'      => ['name' => 'Меломан',            'rarity' => 'secret'],
    'secret_bad_taste'       => ['name' => 'Испорченный вкус',   'rarity' => 'secret'],
    // Шахматы
    'chess_wins_3'   => ['name' => 'Дебютант Доски',      'rarity' => 'bronze'],
    'chess_wins_5'   => ['name' => 'Тактик',               'rarity' => 'silver'],
    'chess_wins_10'  => ['name' => 'Гроссмейстер',         'rarity' => 'gold'],
    'chess_wins_25'  => ['name' => 'Вечный Шах',           'rarity' => 'legendary'],
    // Угадай песню
    'gt_easy_5'      => ['name' => 'Меломан на Разминке',  'rarity' => 'bronze'],
    'gt_medium_2'    => ['name' => 'На Слух',               'rarity' => 'silver'],
    'gt_hard_2'      => ['name' => 'Абсолютный Слух',       'rarity' => 'gold'],
    'gt_hard_5'      => ['name' => 'Музыкальный Оракул',    'rarity' => 'legendary'],
    // Угадай оценку
    'rg_1600_5'      => ['name' => 'Чуткое Ухо',            'rarity' => 'bronze'],
    'rg_1800_5'      => ['name' => 'Точный Прогноз',        'rarity' => 'silver'],
    'rg_1900_5'      => ['name' => 'Идеальное Чутьё',       'rarity' => 'gold'],
    // Сапёр
    'ms_easy_3'     => ['name' => 'Юный Сапёр', 'rarity' => 'bronze'],
    'ms_medium_3'   => ['name' => 'Опытный Сапёр', 'rarity' => 'silver'],
    'ms_hard_2'     => ['name' => 'Мастер Разминирования', 'rarity' => 'gold'],
    'ms_ultra_1'    => ['name' => 'Повелитель Мин', 'rarity' => 'legendary'],
    'ms_hard_fast'  => ['name' => 'Сапёр-Скороход', 'rarity' => 'silver'],
    'ms_medium_blitz'=> ['name' => 'Блиц-Разминирование', 'rarity' => 'silver'],
    // Три в ряд
    'm3_bomber'        => ['name' => 'Подрывник',          'rarity' => 'bronze'],
    'm3_chain'         => ['name' => 'Цепная реакция',     'rarity' => 'silver'],
    'm3_1000'          => ['name' => 'Тысяча троек',       'rarity' => 'silver'],
    'm3_hardcore'      => ['name' => 'Хардкорщик',         'rarity' => 'gold'],
    'm3_rainbow_rain'  => ['name' => 'Радужный дождь',     'rarity' => 'gold'],
    'm3_triple_crown'  => ['name' => 'Тройная корона',     'rarity' => 'legendary'],
    // Block Blast
    'bb_last_chance' => ['name' => 'Последний шанс', 'rarity' => 'bronze'],
    'bb_combinator' => ['name' => 'Комбинатор', 'rarity' => 'silver'],
    'bb_regular' => ['name' => 'Завсегдатай', 'rarity' => 'gold'],
    'bb_architect' => ['name' => 'Архитектор легенд', 'rarity' => 'legendary'],
    // Мини-игры: количество сыгранных партий
    'mg_each_5'        => ['name' => 'Всего понемногу',    'rarity' => 'bronze'],
    'mg_any_100'       => ['name' => 'Азарт',              'rarity' => 'silver'],
    'mg_any_200'       => ['name' => 'Марафонец',          'rarity' => 'gold'],
    'mg_any_500'       => ['name' => 'Король Аркады',      'rarity' => 'legendary'],
    // Топ-5 на главной
    'top5_album_ever'  => ['name' => 'Альбом Хит-Парада',   'rarity' => 'legendary'],
    'top5_track_ever'  => ['name' => 'Хит Платформы',       'rarity' => 'legendary'],
    'top5_artist_ever' => ['name' => 'Топ Сцены',           'rarity' => 'gold'],
    // Секретное — ввод "Секрет" в поиске
    'secret_search_secret' => ['name' => 'Секретный Поиск', 'rarity' => 'secret'],
    // Секретное — все треки новогоднего альбома (id=351) прослушаны целиком
    'secret_new_year_album' => ['name' => 'Зимняя сказка', 'rarity' => 'secret'],
];
    $ACHIEVEMENTS += premia_achievements();
    $ICONS = require __DIR__ . '/achievement_icons.php';
    $meta = $ACHIEVEMENTS[$key] ?? ['name' => $key, 'rarity' => 'bronze'];
    $meta['icon'] = $ICONS[$key] ?? '🏅';
    return $meta;
}