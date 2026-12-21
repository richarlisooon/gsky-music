<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/achievement_rewards.php';
require_once __DIR__ . '/achievement_checker.php';
api_headers();

$db = db_connect();

// Таблица user_achievements создаётся при деплое
$userId = isset($_GET['user_id']) ? (int)$_GET['user_id'] : 0;
if (!$userId) die(json_encode(['success'=>false,'error'=>'user_id required']));

// Кто смотрит профиль (для секретных ачивок) — по умолчанию сам владелец
$viewerId = isset($_GET['viewer_id']) ? (int)$_GET['viewer_id'] : $userId;

// ── Определения ачивок ───────────────────────────────────────
$ACHIEVEMENTS = [
    'rate_50'            => ['name'=>'Знаток',           'desc'=>'Оценил 50 треков',                           'rarity'=>'bronze'],
    'rate_100'           => ['name'=>'Критик',           'desc'=>'Оценил 100 треков',                          'rarity'=>'silver'],
    'rate_250'           => ['name'=>'Эксперт',          'desc'=>'Оценил 250 треков',                          'rarity'=>'gold'],
    'rate_500'           => ['name'=>'Оракул Вкуса',     'desc'=>'Оценил 500 треков',                          'rarity'=>'legendary'],
    'upload_10'          => ['name'=>'Дебютант',         'desc'=>'Выложил 10 треков',                          'rarity'=>'bronze'],
    'upload_25'          => ['name'=>'Резидент',         'desc'=>'Выложил 25 треков',                          'rarity'=>'bronze'],
    'upload_50'          => ['name'=>'Продюсер',         'desc'=>'Выложил 50 треков',                          'rarity'=>'silver'],
    'upload_100'         => ['name'=>'Мастер Студии',    'desc'=>'Выложил 100 треков',                         'rarity'=>'gold'],
    'upload_250'         => ['name'=>'Легенда Сцены',    'desc'=>'Выложил 250 треков',                         'rarity'=>'legendary'],
    'listen_100'         => ['name'=>'Меломан',          'desc'=>'Прослушал 100 треков',                       'rarity'=>'bronze'],
    'listen_250'         => ['name'=>'Слухач',           'desc'=>'Прослушал 250 треков',                       'rarity'=>'silver'],
    'listen_500'         => ['name'=>'Аудиофил',         'desc'=>'Прослушал 500 треков',                       'rarity'=>'silver'],
    'listen_1000'        => ['name'=>'Одержимый',        'desc'=>'Прослушал 1000 треков',                      'rarity'=>'gold'],
    'listen_2500'        => ['name'=>'Вечный Слушатель', 'desc'=>'Прослушал 2500 треков',                      'rarity'=>'legendary'],
    'streak_14'          => ['name'=>'Верный',           'desc'=>'Стрик 14 дней',                              'rarity'=>'bronze'],
    'streak_30'          => ['name'=>'Постоянный',       'desc'=>'Стрик 30 дней',                              'rarity'=>'silver'],
    'streak_60'          => ['name'=>'Неудержимый',      'desc'=>'Стрик 60 дней',                              'rarity'=>'gold'],
    'streak_90'          => ['name'=>'Стальная Воля',    'desc'=>'Стрик 90 дней',                              'rarity'=>'gold'],
    'streak_120'         => ['name'=>'Бессмертный',      'desc'=>'Стрик 120 дней',                             'rarity'=>'legendary'],
    'legendary_track'    => ['name'=>'Создатель Шедевра','desc'=>'Один из твоих треков стал легендарным (95+)', 'rarity'=>'legendary'],
    'plays_250'          => ['name'=>'На Радаре',        'desc'=>'Твои треки прослушали 250 раз',              'rarity'=>'bronze'],
    'plays_500'          => ['name'=>'В Ротации',        'desc'=>'Твои треки прослушали 500 раз',              'rarity'=>'silver'],
    'plays_1000'         => ['name'=>'Хит Сезона',       'desc'=>'Твои треки прослушали 1000 раз',             'rarity'=>'gold'],
    'plays_2500'         => ['name'=>'Живая Легенда',    'desc'=>'Твои треки прослушали 2500 раз',             'rarity'=>'legendary'],
    'gold_tracks_50'     => ['name'=>'Золотой Каталог',  'desc'=>'50 треков с рейтингом 80+',                  'rarity'=>'gold'],
    'legendary_tracks_5' => ['name'=>'Пантеон Легенд',   'desc'=>'5 легендарных треков (95+)',                  'rarity'=>'legendary'],
    'anniversary_1y'     => ['name'=>'Старожил',          'desc'=>'Год на сайте',                               'rarity'=>'gold'],
    'ever_top1'          => ['name'=>'Король Горы',       'desc'=>'Хотя бы раз занимал 1-е место',             'rarity'=>'legendary'],
    'award_top1'         => ['name'=>'Лучший Артист',     'desc'=>'Занял 1-е место в рейтинге артистов',       'rarity'=>'legendary', 'is_award'=>true],
    'award_top5'         => ['name'=>'Элита',             'desc'=>'Вошёл в топ-5 рейтинга артистов',           'rarity'=>'gold',      'is_award'=>true],
    'award_gold80'       => ['name'=>'Золотой Артист',    'desc'=>'Финальный рейтинг артиста 80+ (с учётом количества треков)', 'rarity'=>'gold', 'is_award'=>true],
    'feat_10'  => ['name'=>'Приглашённый гость',  'desc'=>'Участвовал в 10 совместных треках',  'rarity'=>'bronze'],
    'feat_20'  => ['name'=>'Желанный коллаборатор','desc'=>'Участвовал в 20 совместных треках',  'rarity'=>'silver'],
    'feat_40'  => ['name'=>'Душа компании',         'desc'=>'Участвовал в 40 совместных треках',  'rarity'=>'gold'],
    'feat_75'  => ['name'=>'Легенда Коллабораций',  'desc'=>'Участвовал в 75 совместных треках',  'rarity'=>'legendary'],
    // Шахматы
    'chess_wins_3'   => ['name'=>'Дебютант Доски',    'desc'=>'Одержи 3 победы в шахматах',              'rarity'=>'bronze'],
    'chess_wins_5'   => ['name'=>'Тактик',             'desc'=>'Одержи 5 побед в шахматах',               'rarity'=>'silver'],
    'chess_wins_10'  => ['name'=>'Гроссмейстер',       'desc'=>'Одержи 10 побед в шахматах',              'rarity'=>'gold'],
    'chess_wins_25'  => ['name'=>'Вечный Шах',         'desc'=>'Одержи 25 побед в шахматах',              'rarity'=>'legendary'],
    // Угадай песню
    'gt_easy_5'      => ['name'=>'Меломан на Разминке','desc'=>'5 побед в «Угадай песню» (лёгкий)',        'rarity'=>'bronze'],
    'gt_medium_2'    => ['name'=>'На Слух',             'desc'=>'2 победы в «Угадай песню» (средний)',     'rarity'=>'silver'],
    'gt_hard_2'      => ['name'=>'Абсолютный Слух',    'desc'=>'2 победы в «Угадай песню» (сложный)',     'rarity'=>'gold'],
    'gt_hard_5'      => ['name'=>'Музыкальный Оракул', 'desc'=>'5 побед в «Угадай песню» (сложный)',      'rarity'=>'legendary'],
    // Угадай оценку — 5 раз набрать 1600+/1800+/1900+ из 2000 очков за игру
    'rg_1600_5'      => ['name'=>'Чуткое Ухо',          'desc'=>'5 раз набрал 1600+ очков в «Угадай оценку»', 'rarity'=>'bronze'],
    'rg_1800_5'      => ['name'=>'Точный Прогноз',      'desc'=>'5 раз набрал 1800+ очков в «Угадай оценку»', 'rarity'=>'silver'],
    'rg_1900_5'      => ['name'=>'Идеальное Чутьё',     'desc'=>'5 раз набрал 1900+ очков в «Угадай оценку»', 'rarity'=>'gold'],
    // Сапёр
    'ms_easy_3'         => ['name'=>'Юный Сапёр', 'desc'=>'Пройти лёгкий режим в сапёре 3 раза', 'rarity'=>'bronze'],
    'ms_medium_3'       => ['name'=>'Опытный Сапёр', 'desc'=>'Пройти средний режим в сапёре 3 раза', 'rarity'=>'silver'],
    'ms_hard_2'         => ['name'=>'Мастер Разминирования', 'desc'=>'Пройти сложный режим в сапёре 2 раза', 'rarity'=>'gold'],
    'ms_ultra_1'        => ['name'=>'Повелитель Мин', 'desc'=>'Пройти ультрасложный режим в сапёре', 'rarity'=>'legendary'],
    'ms_hard_fast'      => ['name'=>'Сапёр-Скороход', 'desc'=>'Пройти сложный режим в сапёре быстрее чем за 10 минут', 'rarity'=>'silver'],
    'ms_medium_blitz'   => ['name'=>'Блиц-Разминирование', 'desc'=>'Пройти средний режим в сапёре за 2 минуты', 'rarity'=>'silver'],
    // Три в ряд
    'm3_bomber'        => ['name'=>'Подрывник',        'desc'=>'Создать каждый бустер: линию, бомбу 3×3 и радугу (в любых партиях)', 'rarity'=>'bronze'],
    'm3_chain'         => ['name'=>'Цепная реакция',   'desc'=>'Собрать комбо ×3 на среднем или сложном уровне', 'rarity'=>'silver'],
    'm3_1000'          => ['name'=>'Тысяча троек',     'desc'=>'Собрать 1000 объединений суммарно', 'rarity'=>'silver'],
    'm3_hardcore'      => ['name'=>'Хардкорщик',       'desc'=>'Набрать 2000 очков на сложном уровне', 'rarity'=>'gold'],
    'm3_rainbow_rain'  => ['name'=>'Радужный дождь',   'desc'=>'Использовать радугу 25 раз суммарно (обменять её с клеткой)', 'rarity'=>'gold'],
    'm3_triple_crown'  => ['name'=>'Тройная корона',   'desc'=>'Рекорды одновременно: 9000 очков на лёгком, 4500 на среднем и 2500 на сложном. Награда — радужный цвет ника', 'rarity'=>'legendary'],
    // Block Blast
    'bb_last_chance' => ['name'=>'Последний шанс', 'desc'=>'Сделать 50 размещений за одну игру Block Blast', 'rarity'=>'bronze'],
    'bb_combinator' => ['name'=>'Комбинатор', 'desc'=>'Очистить 3 линии одним размещением в Block Blast', 'rarity'=>'silver'],
    'bb_regular' => ['name'=>'Завсегдатай', 'desc'=>'Сыграть 100 партий в Block Blast', 'rarity'=>'gold'],
    'bb_architect' => ['name'=>'Архитектор легенд', 'desc'=>'Набрать 5 000 очков за одну игру Block Blast. Награда: уникальное оформление карточки артиста', 'rarity'=>'legendary'],
    // Мини-игры: количество сыгранных партий (считаются доведённые до конца партии, см. record_play в minigames.php)
    'mg_each_5' => ['name'=>'Всего понемногу', 'desc'=>'Сыграть в каждую мини-игру хотя бы по 5 раз', 'rarity'=>'bronze'],
    'mg_any_100' => ['name'=>'Азарт', 'desc'=>'Сыграть в любую мини-игру 100 раз', 'rarity'=>'silver'],
    'mg_any_200' => ['name'=>'Марафонец', 'desc'=>'Сыграть в любую мини-игру 200 раз', 'rarity'=>'gold'],
    'mg_any_500' => ['name'=>'Король Аркады', 'desc'=>'Сыграть в любую мини-игру 500 раз. Награда — оформление профиля «Аркада»', 'rarity'=>'legendary'],
    // Топ-5 на главной странице — фиксируются навсегда, как ever_top1
    'top5_album_ever'  => ['name'=>'Альбом Хит-Парада', 'desc'=>'Альбом хотя бы раз попадал в топ-5 альбомов на главной', 'rarity'=>'legendary'],
    'top5_track_ever'  => ['name'=>'Хит Платформы',     'desc'=>'Трек хотя бы раз попадал в топ-5 треков на главной', 'rarity'=>'legendary'],
    'top5_artist_ever' => ['name'=>'Топ Сцены',         'desc'=>'Хотя бы раз входил в топ-5 артистов на главной', 'rarity'=>'gold'],
    // Секретное — ввёл "Секрет" в поиск шапки сайта
    'secret_search_secret' => ['name'=>'Секретный Поиск', 'desc'=>'Ввёл в поиск заветное слово и нашёл кнопку',  'rarity'=>'secret', 'is_secret'=>true],
    'award_best_artist_2025' => ['name'=>'Лучший Артист 2025',  'desc'=>'Лучший артист платформы по итогам 2025 года',  'rarity'=>'legendary', 'is_award'=>true],
    'award_best_track_2025'  => ['name'=>'Лучший Трек 2025',    'desc'=>'Лучший трек платформы по итогам 2025 года',    'rarity'=>'legendary', 'is_award'=>true],
    'award_best_album_2025'  => ['name'=>'Лучший Альбом 2025',  'desc'=>'Лучший альбом платформы по итогам 2025 года',  'rarity'=>'legendary', 'is_award'=>true],
    'award_best_cover_2025'  => ['name'=>'Лучшая Обложка 2025', 'desc'=>'Лучшая обложка платформы по итогам 2025 года', 'rarity'=>'legendary', 'is_award'=>true],
    // ── Секретные достижения (не отображаются, пока не получены) ──
    'secret_true_fan'   => ['name'=>'Истинный фанат',   'desc'=>'Прослушал «Камон денс» от начала до конца, ни разу не отвлёкшись', 'rarity'=>'secret', 'is_secret'=>true],
    'secret_connection' => ['name'=>'Связь',            'desc'=>'Написал сообщение администратору сайта',                            'rarity'=>'secret', 'is_secret'=>true],
    'secret_melomaniac' => ['name'=>'Меломан',          'desc'=>'Лайкнул хотя бы один трек каждого исполнителя платформы',           'rarity'=>'secret', 'is_secret'=>true],
    'secret_bad_taste'  => ['name'=>'Испорченный вкус',  'desc'=>'Поставил треку 0 баллов',                                           'rarity'=>'secret', 'is_secret'=>true],
    'secret_pisyun_story' => ['name'=>'Летописец',        'desc'=>'Прослушал «История о писюне» от начала до конца, ни разу не отвлёкшись', 'rarity'=>'secret', 'is_secret'=>true],
    'secret_random_luck' => ['name'=>'Искра удачи',       'desc'=>'Выпадает случайно — крошечный шанс словить её есть при прослушивании любого трека', 'rarity'=>'secret', 'is_secret'=>true],
    'secret_new_year_album' => ['name'=>'Зимняя сказка', 'desc'=>'Прослушал все треки новогоднего альбома. Награда — новогодняя тема оформления', 'rarity'=>'secret', 'is_secret'=>true],
    'secret_gas_addiction' => ['name'=>'На всех парах',   'desc'=>'Прослушал все треки со словом «газ» в названии (в любом падеже)', 'rarity'=>'secret', 'is_secret'=>true],
];

// Ключи секретных достижений — нужны для фильтрации видимости ниже
require_once __DIR__ . '/premia_results.php';
$ACHIEVEMENTS += premia_achievements();
premia_ensure_awards($db);
$SECRET_KEYS = [];
foreach ($ACHIEVEMENTS as $k => $a) { if (!empty($a['is_secret'])) $SECRET_KEYS[] = $k; }
$ACH_ICONS = require __DIR__ . '/achievement_icons.php';
foreach ($ACHIEVEMENTS as $k => &$a) { if (isset($ACH_ICONS[$k])) $a['icon'] = $ACH_ICONS[$k]; }
unset($a);


// ── Данные пользователя ──────────────────────────────────────
$stmt = $db->prepare('SELECT username, created_at FROM users WHERE id=?');
$stmt->bind_param('i', $userId); $stmt->execute();
$stmt->bind_result($username, $createdAt); $stmt->fetch(); $stmt->close();

// ── Статы слушателя ──────────────────────────────────────────
$tracksListened = 0; $streakDays = 0; $lastActive = null;
$s = $db->prepare('SELECT tracks_listened, streak_days, last_active FROM user_listen_stats WHERE user_id=?');
if ($s) { $s->bind_param('i',$userId); $s->execute(); $s->bind_result($tracksListened,$streakDays,$lastActive); $s->fetch(); $s->close(); }

// Проверяем актуальность стрика (как в get_profile_stats.php)
$today     = date('Y-m-d');
$yesterday = date('Y-m-d', strtotime('-1 day'));
if ($lastActive !== null && $lastActive !== $today && $lastActive !== $yesterday) {
    $streakDays = 0;
}

$ratingsCnt = 0;
$s = $db->prepare('SELECT COUNT(*) FROM users_rating WHERE user_id=?');
$s->bind_param('i',$userId); $s->execute(); $s->bind_result($ratingsCnt); $s->fetch(); $s->close();

// ── Статы артиста (свои треки + фиты) ───────────────────────
function calcMultiplier(int $n): float {
    // Динамический коэффициент: старт 0.4, +0.01 за каждый трек, максимум 1
    return min(1.0, 0.4 + 0.01 * $n);
}

$ownTracksCnt = 0; $totalOwnPlays = 0; $legendaryTracksCnt = 0; $goldTracksCnt = 0;
$artistRank = 0; $artistFinalRating = 0.0;
$inAlbumTop5 = false; $inTrackTop5 = false;

if ($username) {
    $safe = $db->real_escape_string($username);

    // Feat-треки (чужие треки где пользователь на фите — принял приглашение)
    $featTrackIds = [];
    $ftRes = $db->query("SELECT track_id FROM track_feats WHERE user_id=$userId");
    if ($ftRes) while ($r = $ftRes->fetch_assoc()) $featTrackIds[] = (int)$r['track_id'];

    // Треки где пользователь был инициатором фита (и кто-то принял)
    $initiatedTrackIds = [];
    $fiRes = $db->query("SELECT DISTINCT track_id FROM feat_invites WHERE from_user_id=$userId AND status='accepted'");
    if ($fiRes) while ($r = $fiRes->fetch_assoc()) $initiatedTrackIds[] = (int)$r['track_id'];

    // Объединяем — уникальные треки где участвовал в фите (принял или пригласил)
    $allFeatTrackIds = array_values(array_unique(array_merge($featTrackIds, $initiatedTrackIds)));

    $featIdsStr = empty($allFeatTrackIds) ? '0' : implode(',', $allFeatTrackIds);
    $hasFeat = !empty($allFeatTrackIds);
    $featCount = count($allFeatTrackIds); // принял фит + пригласил на фит

    // WHERE для всех своих + feat треков
    $trackWhere = $hasFeat
        ? "t.artist = '$safe' OR (t.id IN ($featIdsStr) AND t.artist != '$safe')"
        : "t.artist = '$safe'";

    // Количество треков (свои + feat-only)
    $s = $db->prepare('SELECT COUNT(*) FROM tracks WHERE artist=?');
    $s->bind_param('s',$username); $s->execute(); $s->bind_result($ownTracksCnt); $s->fetch(); $s->close();
    if ($hasFeat) {
        $r = $db->query("SELECT COUNT(*) AS c FROM tracks WHERE id IN ($featIdsStr) AND artist != '$safe'");
        if ($r) $ownTracksCnt += (int)$r->fetch_assoc()['c'];
    }

    // Прослушивания (свои + feat)
    $r = $db->query("SELECT COALESCE(SUM(t.play_count),0) AS s FROM tracks t WHERE $trackWhere");
    if ($r) $totalOwnPlays = (int)$r->fetch_assoc()['s'];

    // Средний рейтинг (через users_rating, свои + feat)
    // Используем тот же метод что get_users.php: среднее средних рейтингов каждого трека
    $avgRes = $db->query("
        SELECT IFNULL(AVG(track_avg), 0) AS avg
        FROM (
            SELECT AVG(ur.rating) AS track_avg
            FROM tracks t
            JOIN users_rating ur ON t.audio = ur.song_id
            WHERE $trackWhere
            GROUP BY t.id
        ) AS sub
    ");
    $avgRating = $avgRes ? (float)$avgRes->fetch_assoc()['avg'] : 0.0;

    // Финальный рейтинг с коэффициентом
    $artistFinalRating = $avgRating * calcMultiplier($ownTracksCnt);

    // Золотых треков (через users_rating) — без изменений, порог 80+ без требования по времени
    $goldRes = $db->query("
        SELECT SUM(CASE WHEN avg_r >= 80 THEN 1 ELSE 0 END) AS gold
        FROM (
            SELECT AVG(ur.rating) AS avg_r
            FROM tracks t
            JOIN users_rating ur ON t.audio = ur.song_id
            WHERE $trackWhere
            GROUP BY t.id
        ) AS sub
    ");
    if ($goldRes && $gr = $goldRes->fetch_assoc()) {
        $goldTracksCnt = (int)$gr['gold'];
    }

    // Легендарных треков (рейтинг 95+): засчитываем трек, только если он не
    // просто ДОСТИГ среднего рейтинга 95+ сейчас, а держит его непрерывно уже
    // минимум 3 дня. Считаем "бегущее" среднее по хронологии оценок и находим
    // момент, когда оно впервые поднялось до 95 и больше с него не опускалось
    // (то есть текущее среднее тоже >= 95) — и этот момент должен быть не
    // позже, чем 3 дня назад.
    $legRes = $db->query("
        SELECT sub.track_id
        FROM (
            SELECT
                ur.song_id AS track_id,
                ur.rating,
                ur.created_at,
                AVG(ur.rating) OVER (
                    PARTITION BY ur.song_id
                    ORDER BY ur.created_at
                    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                ) AS running_avg
            FROM tracks t
            JOIN users_rating ur ON t.audio = ur.song_id
            WHERE $trackWhere
        ) AS sub
        GROUP BY sub.track_id
        HAVING
            AVG(sub.rating) >= 95
            AND MIN(CASE WHEN sub.running_avg >= 95 THEN sub.created_at END) <= (NOW() - INTERVAL 3 DAY)
    ");
    $legendaryTracksCnt = $legRes ? $legRes->num_rows : 0;

    // Ранг в топе артистов — такой же расчёт как в get_users.php (с учётом фитов)
    $ftTableExists = true; // track_feats таблица существует
    if ($ftTableExists) {
        $rankSql = "
            SELECT u.id, u.username,
                COUNT(DISTINCT all_tracks.track_id) AS songs_count,
                IFNULL(AVG(track_avgs.avg_rating), 0) AS avg_rating
            FROM users u
            LEFT JOIN (
                SELECT u2.id AS user_id, t.id AS track_id
                FROM users u2 JOIN tracks t ON t.artist = u2.username
                UNION
                SELECT tf.user_id, tf.track_id
                FROM track_feats tf
                JOIN tracks t ON t.id = tf.track_id
                JOIN users u3 ON u3.id = tf.user_id
                WHERE t.artist != u3.username
            ) AS all_tracks ON all_tracks.user_id = u.id
            LEFT JOIN (
                SELECT t2.id AS track_id, AVG(ur.rating) AS avg_rating
                FROM tracks t2 JOIN users_rating ur ON t2.audio = ur.song_id
                GROUP BY t2.id
            ) AS track_avgs ON track_avgs.track_id = all_tracks.track_id
            WHERE u.username IS NOT NULL AND u.username != ''
            GROUP BY u.id
            HAVING songs_count > 0
        ";
    } else {
        $rankSql = "
            SELECT u.id, u.username,
                COUNT(DISTINCT t.id) AS songs_count,
                COALESCE(AVG(track_avgs.avg_rating), 0) AS avg_rating
            FROM users u
            LEFT JOIN tracks t ON u.username = t.artist
            LEFT JOIN (
                SELECT t2.id AS track_id, AVG(ur.rating) AS avg_rating
                FROM tracks t2 JOIN users_rating ur ON t2.audio = ur.song_id
                GROUP BY t2.id
            ) AS track_avgs ON track_avgs.track_id = t.id
            WHERE u.username IS NOT NULL AND u.username != ''
            GROUP BY u.id
            HAVING songs_count > 0
        ";
    }

    $rankRes = $db->query($rankSql);
    $allUsers = [];
    while ($rankRes && $row = $rankRes->fetch_assoc()) {
        $allUsers[] = [
            'username'     => $row['username'],
            'final_rating' => (float)$row['avg_rating'] * calcMultiplier((int)$row['songs_count']),
        ];
    }
    usort($allUsers, fn($a,$b) => $b['final_rating'] <=> $a['final_rating']);
    foreach ($allUsers as $i => $u) {
        if (strtolower($u['username']) === strtolower($username)) {
            $artistRank        = $i + 1;
            $artistFinalRating = $u['final_rating'];
            break;
        }
    }

    // ── Топ-5 альбомов на главной (averageRating desc, только альбомы с 4+ треками) ──
    $albumTop5Res = $db->query("
        SELECT a.id AS album_id, a.artist AS album_artist,
               (a.release_date IS NULL OR a.release_date <= DATE_SUB(CURDATE(), INTERVAL 7 DAY)) AS is_aged,
               IFNULL(AVG(track_avgs.avg_rating), 0) AS averageRating,
               COUNT(DISTINCT t.id) AS trackCount
        FROM albums a
        LEFT JOIN tracks t ON a.id = t.album_id
        LEFT JOIN (
            SELECT t2.id AS track_id, AVG(ur.rating) AS avg_rating
            FROM tracks t2 JOIN users_rating ur ON t2.audio = ur.song_id
            GROUP BY t2.id
        ) AS track_avgs ON track_avgs.track_id = t.id
        GROUP BY a.id
        HAVING trackCount > 3
        ORDER BY averageRating DESC
        LIMIT 5
    ");
    if ($albumTop5Res) {
        while ($row = $albumTop5Res->fetch_assoc()) {
            // Ачивка выдаётся, только если альбом вышел не менее 7 дней назад
            if (strcasecmp((string)$row['album_artist'], $username) === 0 && (int)$row['is_aged'] === 1) { $inAlbumTop5 = true; break; }
        }
    }

    // ── Топ-5 треков на главной (rating desc) ─────────────────────
    $trackTop5Res = $db->query("
        SELECT t.id, t.artist,
               (al.release_date IS NULL OR al.release_date <= DATE_SUB(CURDATE(), INTERVAL 7 DAY)) AS is_aged
        FROM tracks t
        LEFT JOIN albums al ON al.id = t.album_id
        WHERE t.rating > 0
        ORDER BY t.rating DESC, t.id ASC
        LIMIT 5
    ");
    if ($trackTop5Res) {
        while ($row = $trackTop5Res->fetch_assoc()) {
            $isOwn  = (strcasecmp((string)$row['artist'], $username) === 0);
            $isFeat = $hasFeat && in_array((int)$row['id'], $allFeatTrackIds, true);
            // Ачивка выдаётся, только если релиз трека вышел не менее 7 дней назад
            if (($isOwn || $isFeat) && (int)$row['is_aged'] === 1) { $inTrackTop5 = true; break; }
        }
    }
}

// ── Вычисляем заработанные ачивки ────────────────────────────
$earned = [];

if ($ratingsCnt >= 50)  $earned[] = 'rate_50';
if ($ratingsCnt >= 100) $earned[] = 'rate_100';
if ($ratingsCnt >= 250) $earned[] = 'rate_250';
if ($ratingsCnt >= 500) $earned[] = 'rate_500';

if ($ownTracksCnt >= 10)  $earned[] = 'upload_10';
if ($ownTracksCnt >= 25)  $earned[] = 'upload_25';
if ($ownTracksCnt >= 50)  $earned[] = 'upload_50';
if ($ownTracksCnt >= 100) $earned[] = 'upload_100';
if ($ownTracksCnt >= 250) $earned[] = 'upload_250';

$tl = (int)$tracksListened;
if ($tl >= 100)  $earned[] = 'listen_100';
if ($tl >= 250)  $earned[] = 'listen_250';
if ($tl >= 500)  $earned[] = 'listen_500';
if ($tl >= 1000) $earned[] = 'listen_1000';
if ($tl >= 2500) $earned[] = 'listen_2500';

$streak = (int)$streakDays;
if ($streak >= 14)  $earned[] = 'streak_14';
if ($streak >= 30)  $earned[] = 'streak_30';
if ($streak >= 60)  $earned[] = 'streak_60';
if ($streak >= 90)  $earned[] = 'streak_90';
if ($streak >= 120) $earned[] = 'streak_120';

$tp = (int)$totalOwnPlays;
if ($tp >= 250)  $earned[] = 'plays_250';
if ($tp >= 500)  $earned[] = 'plays_500';
if ($tp >= 1000) $earned[] = 'plays_1000';
if ($tp >= 2500) $earned[] = 'plays_2500';

if ($goldTracksCnt >= 50)     $earned[] = 'gold_tracks_50';
if ($legendaryTracksCnt >= 5) $earned[] = 'legendary_tracks_5';
if ($legendaryTracksCnt >= 1) $earned[] = 'legendary_track';

if ($createdAt) {
    if ((new DateTime())->diff(new DateTime($createdAt))->days >= 365) $earned[] = 'anniversary_1y';
}

// Рейтинговые награды — считаются динамически, НЕ сохраняются в БД
$dynamicAwards = [];
if ($artistFinalRating >= 80.0) $dynamicAwards[] = 'award_gold80';
if ($artistRank === 1)           $dynamicAwards[] = 'award_top1';
if ($artistRank >= 1 && $artistRank <= 5) $dynamicAwards[] = 'award_top5';
foreach ($dynamicAwards as $k) $earned[] = $k;

// ever_top1 — навсегда если хоть раз был топ-1 (сохраняется в БД)
if ($artistRank === 1) {
    $earned[] = 'ever_top1';
} else {
    $chk = $db->query("SELECT id FROM user_achievements WHERE user_id=$userId AND achievement_key='ever_top1' LIMIT 1");
    if ($chk && $chk->num_rows > 0) $earned[] = 'ever_top1';
}

// top5_album_ever / top5_track_ever / top5_artist_ever — навсегда, если хоть раз были в топ-5
if ($inAlbumTop5) {
    $earned[] = 'top5_album_ever';
} else {
    $chk = $db->query("SELECT id FROM user_achievements WHERE user_id=$userId AND achievement_key='top5_album_ever' LIMIT 1");
    if ($chk && $chk->num_rows > 0) $earned[] = 'top5_album_ever';
}
if ($inTrackTop5) {
    $earned[] = 'top5_track_ever';
} else {
    $chk = $db->query("SELECT id FROM user_achievements WHERE user_id=$userId AND achievement_key='top5_track_ever' LIMIT 1");
    if ($chk && $chk->num_rows > 0) $earned[] = 'top5_track_ever';
}
if ($artistRank >= 1 && $artistRank <= 5) {
    $earned[] = 'top5_artist_ever';
} else {
    $chk = $db->query("SELECT id FROM user_achievements WHERE user_id=$userId AND achievement_key='top5_artist_ever' LIMIT 1");
    if ($chk && $chk->num_rows > 0) $earned[] = 'top5_artist_ever';
}

if ($featCount >= 10) $earned[] = 'feat_10';
if ($featCount >= 20) $earned[] = 'feat_20';
if ($featCount >= 40) $earned[] = 'feat_40';
if ($featCount >= 75) $earned[] = 'feat_75';

// ── Статистика минигр ────────────────────────────────────────
$mgStats = [];
$mgRes = $db->query("SELECT game, wins FROM user_minigame_stats WHERE user_id=$userId");
if ($mgRes) {
    while ($row = $mgRes->fetch_assoc()) {
        $mgStats[$row['game']] = (int)$row['wins'];
    }
}
$chessWins  = $mgStats['chess']             ?? 0;
$gtEasyWins = $mgStats['guess_song_easy']   ?? 0;
$gtMedWins  = $mgStats['guess_song_medium'] ?? 0;
$gtHardWins = $mgStats['guess_song_hard']   ?? 0;

if ($chessWins  >= 3)  $earned[] = 'chess_wins_3';
if ($chessWins  >= 5)  $earned[] = 'chess_wins_5';
if ($chessWins  >= 10) $earned[] = 'chess_wins_10';
if ($chessWins  >= 25) $earned[] = 'chess_wins_25';
if ($gtEasyWins >= 5)  $earned[] = 'gt_easy_5';
if ($gtMedWins  >= 2)  $earned[] = 'gt_medium_2';
if ($gtHardWins >= 2)  $earned[] = 'gt_hard_2';
if ($gtHardWins >= 5)  $earned[] = 'gt_hard_5';

// "Угадай оценку" — сколько раз набрал 1600+/1800+/1900+ очков за игру
$rg1600 = $mgStats['rate_guess_1600'] ?? 0;
$rg1800 = $mgStats['rate_guess_1800'] ?? 0;
$rg1900 = $mgStats['rate_guess_1900'] ?? 0;
if ($rg1600 >= 5) $earned[] = 'rg_1600_5';
if ($rg1800 >= 5) $earned[] = 'rg_1800_5';
if ($rg1900 >= 5) $earned[] = 'rg_1900_5';

// Сапёр: победы по режимам (из coin_transactions) + быстрые победы (счётчики в user_minigame_stats)
foreach (ms_earned_keys(ms_achievement_stats($db, $userId)) as $msKey) $earned[] = $msKey;

// Три в ряд: рекорды по сложностям и счётчики из user_minigame_stats (см. m3_earned_keys в achievement_checker.php)
foreach (m3_earned_keys($mgStats) as $m3Key) $earned[] = $m3Key;

// Block Blast — условия совпадают с achievement_checker.php
if (($mgStats['blockblast_placements_best'] ?? 0) >= 50) $earned[] = 'bb_last_chance';
if (($mgStats['blockblast_lines_combo_best'] ?? 0) >= 3) $earned[] = 'bb_combinator';
if (($mgStats['mg_plays_blockblast'] ?? 0) >= 100) $earned[] = 'bb_regular';
if (($mgStats['blockblast_best_score'] ?? 0) >= 5000) $earned[] = 'bb_architect';

// Количество сыгранных партий в мини-играх (см. mgplays_earned_keys в achievement_checker.php)
foreach (mgplays_earned_keys($mgStats) as $mgpKey) $earned[] = $mgpKey;

// ── Секретные достижения ────────────────────────────────────
// "Связь" — написал сообщение админу (user_id = 1) в личном диалоге
if ($userId !== 1) {
    $connRes = $db->query("
        SELECT 1
        FROM conversations c
        JOIN conversation_members cm1 ON cm1.conversation_id = c.id AND cm1.user_id = $userId
        JOIN conversation_members cm2 ON cm2.conversation_id = c.id AND cm2.user_id = 1
        JOIN messages m ON m.conversation_id = c.id AND m.sender_id = $userId
        WHERE c.type = 'private'
        LIMIT 1
    ");
    if ($connRes && $connRes->num_rows > 0) $earned[] = 'secret_connection';
}

// ── Секретное достижение "Меломан" ──────────────────────────
// 1. Собираем только тех артистов платформы, у которых есть существующий аккаунт в users
$reqArtistsRes = $db->query("
    SELECT DISTINCT u.username AS artist_name 
    FROM (
        SELECT artist COLLATE utf8mb4_general_ci AS artist FROM tracks WHERE artist IS NOT NULL AND TRIM(artist) != ''
        UNION
        SELECT username COLLATE utf8mb4_general_ci AS artist FROM track_feats WHERE username IS NOT NULL AND TRIM(username) != ''
    ) AS platform_artists
    JOIN users u ON u.username COLLATE utf8mb4_general_ci = platform_artists.artist
");

$reqArtists = [];
if ($reqArtistsRes) {
    while ($row = $reqArtistsRes->fetch_assoc()) {
        $reqArtists[$row['artist_name']] = true;
    }
}

if (!empty($reqArtists)) {
    // 2. Собираем артистов лайкнутых треков (только имеющих аккаунт)
    $likedArtistsRes = $db->query("
        SELECT DISTINCT u.username AS artist_name 
        FROM (
            SELECT t.artist COLLATE utf8mb4_general_ci AS artist 
            FROM favorites f
            JOIN tracks t ON t.id = f.track_id
            WHERE f.user_id = $userId AND t.artist IS NOT NULL AND TRIM(t.artist) != ''
            
            UNION
            
            SELECT tf.username COLLATE utf8mb4_general_ci AS artist 
            FROM favorites f
            JOIN track_feats tf ON tf.track_id = f.track_id
            WHERE f.user_id = $userId AND tf.username IS NOT NULL AND TRIM(tf.username) != ''
        ) AS user_liked_artists
        JOIN users u ON u.username COLLATE utf8mb4_general_ci = user_liked_artists.artist
    ");

    $likedArtists = [];
    if ($likedArtistsRes) {
        while ($row = $likedArtistsRes->fetch_assoc()) {
            $likedArtists[$row['artist_name']] = true;
        }
    }

    // 3. Проверяем, лайкнут ли каждый существующий артист
    $missingArtists = array_diff(array_keys($reqArtists), array_keys($likedArtists));
    
    if (empty($missingArtists)) {
        $earned[] = 'secret_melomaniac';
    }
}

// "Испорченный вкус" — оценил трек на 0 баллов
$badRes = $db->query("SELECT 1 FROM users_rating WHERE user_id = $userId AND rating = 0 LIMIT 1");
if ($badRes && $badRes->num_rows > 0) $earned[] = 'secret_bad_taste';

// "Истинный фанат" — выдаётся отдельным endpoint'ом (api/award_secret_achievement.php),
// т.к. требует непрерывного прослушивания на клиенте в реальном времени.
// Здесь просто подхватываем её, если она уже была выдана.
$fanChk = $db->query("SELECT id FROM user_achievements WHERE user_id=$userId AND achievement_key='secret_true_fan' LIMIT 1");
if ($fanChk && $fanChk->num_rows > 0) $earned[] = 'secret_true_fan';

// "Летописец" — тот же принцип, что и "Истинный фанат": непрерывное прослушивание
// трека «История о писюне» (id=1328), проверяется в award_secret_achievement.php.
$chronChk = $db->query("SELECT id FROM user_achievements WHERE user_id=$userId AND achievement_key='secret_pisyun_story' LIMIT 1");
if ($chronChk && $chronChk->num_rows > 0) $earned[] = 'secret_pisyun_story';

// "Искра удачи" — выдаётся случайно (тоже отдельным endpoint'ом), просто подхватываем.
$luckChk = $db->query("SELECT id FROM user_achievements WHERE user_id=$userId AND achievement_key='secret_random_luck' LIMIT 1");
if ($luckChk && $luckChk->num_rows > 0) $earned[] = 'secret_random_luck';

// "Секретный Поиск" — выдаётся отдельным endpoint'ом (award_secret_achievement.php)
// по кнопке в выпадашке поиска шапки, когда введено слово "Секрет". Подхватываем.
$searchSecretChk = $db->query("SELECT id FROM user_achievements WHERE user_id=$userId AND achievement_key='secret_search_secret' LIMIT 1");
if ($searchSecretChk && $searchSecretChk->num_rows > 0) $earned[] = 'secret_search_secret';

// "Зимняя сказка" — прослушаны все треки новогоднего альбома (id=351);
// считается по track_play_log, так что учитывает и старые прослушивания.
if (check_new_year_album_achievement($db, $userId)) $earned[] = 'secret_new_year_album';

// "На всех парах" (секретное) — прослушал все треки со словом «газ» в названии
// (в любой форме): "газ в топ" (709), "Дави на газ" (1316), "дал газу" (1356).
$gasTrackIds = [709, 767, 1061, 1157, 1158, 1159, 1160, 1161, 1316, 1356];
$gasPh = implode(',', $gasTrackIds);
$gasRes = $db->query("SELECT COUNT(DISTINCT track_id) AS c FROM track_play_log WHERE listener_id=$userId AND track_id IN ($gasPh)");
if ($gasRes && ($gasRow = $gasRes->fetch_assoc()) && (int)$gasRow['c'] >= count($gasTrackIds)) {
    $earned[] = 'secret_gas_addiction';
}

// Убираем дубли
$earned = array_unique($earned);

// ── Сохраняем новые (динамические рейтинговые не сохраняем) ─
$skipSave = ['award_top1', 'award_top5', 'award_gold80'];
$toSave = array_filter($earned, fn($k) => !in_array($k, $skipSave));
if (!empty($toSave)) {
    $ins = $db->prepare('INSERT IGNORE INTO user_achievements (user_id, achievement_key) VALUES (?,?)');
    foreach ($toSave as $key) { $ins->bind_param('is',$userId,$key); $ins->execute(); }
    $ins->close();
}

// ── Читаем даты + добавляем награды вручную выданные из БД ──
$skipSaveKeys = ['award_top1', 'award_top5', 'award_gold80'];
$dates = [];
$res = $db->query("SELECT achievement_key, earned_at FROM user_achievements WHERE user_id=$userId");
while ($row = $res->fetch_assoc()) {
    $dates[$row['achievement_key']] = $row['earned_at'];
    // Динамические рейтинговые — не берём из БД (считаются живо выше)
    if (in_array($row['achievement_key'], $skipSaveKeys)) continue;
    // Остальные (в т.ч. ручные award_best_*) — добавляем если нет
    if (!in_array($row['achievement_key'], $earned)) {
        $earned[] = $row['achievement_key'];
    }
}

// ── Видимость секретных достижений для текущего смотрящего ───
// Секретные ачивки, которые не получены владельцем профиля — не показываем никому вообще.
// Секретные ачивки, полученные владельцем — видны с полным описанием только тому, кто
// сам тоже получил именно эту ачивку (или самому владельцу). Остальным — как "???".
$viewerSecretSet = [];
if (!empty($SECRET_KEYS)) {
    if ($viewerId === $userId) {
        // Владелец смотрит свой профиль — он по определению "разблокировал" всё своё
        $viewerSecretSet = array_flip($earned);
    } else {
        $ph = implode(',', array_fill(0, count($SECRET_KEYS), '?'));
        $types = 'i' . str_repeat('s', count($SECRET_KEYS));
        $stmtV = $db->prepare("SELECT achievement_key FROM user_achievements WHERE user_id=? AND achievement_key IN ($ph)");
        $bindParams = [$types, $viewerId];
        foreach ($SECRET_KEYS as $sk) { $bindParams[] = $sk; }
        $bindRefs = [];
        foreach ($bindParams as $i => $v) { $bindRefs[$i] = &$bindParams[$i]; }
        call_user_func_array([$stmtV, 'bind_param'], $bindRefs);
        $stmtV->execute();
        $resV = $stmtV->get_result();
        while ($row = $resV->fetch_assoc()) $viewerSecretSet[$row['achievement_key']] = true;
        $stmtV->close();
    }
}

// ── Какие награды за достижения уже забраны (хранится в coin_transactions) ──
$claimedSet = [];
try {
    $cr = $db->query("SELECT ref_id FROM coin_transactions WHERE user_id=" . (int)$userId . " AND reason='achievement_reward'");
    if ($cr) while ($row = $cr->fetch_assoc()) $claimedSet[$row['ref_id']] = true;
} catch (Throwable $e) { /* нет таблицы монет — просто без кнопок */ }

// ── Формируем ответ ──────────────────────────────────────────
$earnedSet = array_flip($earned);
$result = [];
foreach ($ACHIEVEMENTS as $key => $ach) {
    $isEarned = isset($earnedSet[$key]);
    $isSecret = !empty($ach['is_secret']);

    // Ручные награды (award_best_*) не показываем если не получены
    if (!$isEarned && isset($ach['is_award']) && $ach['is_award']) continue;

    // Секретные достижения, не полученные владельцем — не показываем вообще (даже как заблокированные)
    if ($isSecret && !$isEarned) continue;

    // Секретное достижение получено владельцем, но смотрящий не получал его сам —
    // отдаём в урезанном виде: без названия/описания/иконки
    if ($isSecret && $isEarned && !isset($viewerSecretSet[$key])) {
        $result[] = [
            'key'       => $key,
            'name'      => 'Секретное достижение',
            'desc'      => '',
            'icon'      => $ACH_ICONS['_secret_lock'],
            'rarity'    => 'secret',
            'is_award'  => false,
            'is_secret' => true,
            'hidden'    => true,
            'earned'    => true,
            'earned_at' => $dates[$key] ?? null,
        ];
        continue;
    }

    $rewardAmt = $isEarned ? achievement_reward_for_key($key, $ach['rarity'] ?? '') : 0;
    $isClaimed = isset($claimedSet[$key]);

    $result[] = array_merge(['key'=>$key], $ach, [
        'earned'    => $isEarned,
        'earned_at' => $isEarned ? ($dates[$key] ?? null) : null,
        'is_award'  => $ach['is_award'] ?? false,
        'hidden'    => false,
        'reward'    => $rewardAmt,
        'claimed'   => $isClaimed,
        // кнопка «Забрать монеты» — только владельцу профиля и только пока не забрано
        'claimable' => ($isEarned && $rewardAmt > 0 && !$isClaimed && $viewerId === $userId),
    ]);
}

usort($result, function($a,$b) {
    if ($a['earned'] && !$b['earned']) return -1;
    if (!$a['earned'] && $b['earned']) return 1;
    if ($a['earned'] && $b['earned']) return strcmp($a['earned_at']??'',$b['earned_at']??'');
    return 0;
});

echo json_encode(['success'=>true,'achievements'=>$result,'secret_total'=>count($SECRET_KEYS)]);
$db->close();