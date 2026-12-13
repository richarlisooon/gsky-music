<?php
/**
 * achievement_checker.php
 *
 * Раньше выдача обычных ачивок происходила ТОЛЬКО внутри get_achievements.php,
 * который дергается лишь при заходе на страницу профиля (своего или чужого).
 * Из-за этого запись в user_achievements (а значит и уведомление в
 * achievement_notifications) появлялась только когда кто-то открывал профиль —
 * иногда через дни после того, как условие достижения было выполнено.
 *
 * Эта функция выносит "дешёвую" часть проверки (пороги по счётчикам, не
 * требующие пересчёта рейтинга/места по всей платформе) в переиспользуемый
 * хелпер, который можно дёрнуть сразу в момент события: после оценки трека,
 * после аплоада, после прослушивания, после победы в мини-игре и т.д.
 *
 * Намеренно НЕ считает тут: award_top1 / award_top5 / award_gold80 / ever_top1 —
 * они требуют пересчёта позиции пользователя среди ВСЕХ артистов платформы
 * (тяжёлый запрос по всем users), это остаётся в get_achievements.php и
 * по-прежнему считается лениво при просмотре профиля/топа — для них небольшая
 * задержка не критична и пересчитывать на каждое действие слишком дорого.
 *
 * Использование:
 *   require_once __DIR__ . '/achievement_checker.php';
 *   check_user_achievements($db, $userId);
 */

/**
 * Троттлинг тяжёлых подсчётов: true, если для пользователя тяжёлую проверку
 * можно запускать (не запускалась последние $ttl секунд). Состояние хранится
 * во временном файле (mtime). Если временная папка недоступна — всегда true,
 * т.е. поведение как раньше.
 */
function ach_heavy_due(int $userId, int $ttl = 300): bool {
    $f = sys_get_temp_dir() . '/ach_heavy_' . $userId;
    $m = @filemtime($f);
    if ($m !== false && (time() - $m) < $ttl) return false;
    @touch($f);
    return true;
}

/**
 * Список артистов платформы (username-ы пользователей, у которых есть треки или фиты).
 * Запрос тяжёлый (полный скан tracks/track_feats/users), а список меняется редко,
 * поэтому кешируем результат на 10 минут во временном файле.
 *
 * @return string[]
 */
function ach_platform_artists(mysqli $db, int $ttl = 600): array {
    $f = sys_get_temp_dir() . '/ach_platform_artists.json';
    $m = @filemtime($f);
    if ($m !== false && (time() - $m) < $ttl) {
        $raw = @file_get_contents($f);
        $arr = ($raw !== false) ? json_decode($raw, true) : null;
        if (is_array($arr) && !empty($arr)) return $arr;
    }

    $names = [];
    $res = $db->query("
        SELECT DISTINCT u.username AS artist_name
        FROM (
            SELECT artist COLLATE utf8mb4_general_ci AS artist FROM tracks WHERE artist IS NOT NULL AND TRIM(artist) != ''
            UNION
            SELECT username COLLATE utf8mb4_general_ci AS artist FROM track_feats WHERE username IS NOT NULL AND TRIM(username) != ''
        ) AS platform_artists
        JOIN users u ON u.username COLLATE utf8mb4_general_ci = platform_artists.artist
    ");
    if ($res) while ($row = $res->fetch_assoc()) $names[] = $row['artist_name'];

    if (!empty($names)) @file_put_contents($f, json_encode($names, JSON_UNESCAPED_UNICODE), LOCK_EX);
    return $names;
}

/**
 * Проверяет пороговые ачивки пользователя и сохраняет новые в user_achievements
 * (INSERT IGNORE — дубли безопасны). Дальше существующий механизм
 * (achievement_notifications.php / feat_invite.php get_all_notifications + SSE)
 * сам подхватит новые строки из user_achievements и мгновенно отправит уведомление.
 *
 * @return string[] ключи новых ачивок, реально добавленных в этом вызове (могут быть пустыми)
 */
function check_user_achievements(mysqli $db, int $userId): array {
    if ($userId <= 0) return [];

    $earned = [];

    // ── Данные пользователя ──────────────────────────────────
    $stmt = $db->prepare('SELECT username, created_at FROM users WHERE id=?');
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $stmt->bind_result($username, $createdAt);
    $stmt->fetch();
    $stmt->close();

    if (!$username) return [];

    // ── Уже полученные ачивки ────────────────────────────────
    // Полученные ачивки не отзываются (строки не удаляются), поэтому заново считать
    // их условия не нужно — особенно тяжёлые. Один дешёвый запрос по индексу user_id.
    $have = [];
    $hs = $db->prepare('SELECT achievement_key FROM user_achievements WHERE user_id=?');
    if ($hs) {
        $hs->bind_param('i', $userId);
        $hs->execute();
        $hr = $hs->get_result();
        while ($hr && ($hrow = $hr->fetch_assoc())) $have[$hrow['achievement_key']] = true;
        $hs->close();
    }
    $need = function (string ...$keys) use (&$have): bool {
        foreach ($keys as $k) if (!isset($have[$k])) return true;
        return false;
    };

    // ── Слушательская статистика ─────────────────────────────
    $tracksListened = 0; $streakDays = 0; $lastActive = null;
    $s = $db->prepare('SELECT tracks_listened, streak_days, last_active FROM user_listen_stats WHERE user_id=?');
    if ($s) {
        $s->bind_param('i', $userId);
        $s->execute();
        $s->bind_result($tracksListened, $streakDays, $lastActive);
        $s->fetch();
        $s->close();
    }
    // Единое правило пропуска дня (с учётом «Сохранения стрика») — см. streak.php
    require_once __DIR__ . '/streak.php';
    $streakDays = streak_resolve($db, $userId)['streak'];

    // ── Оценки ────────────────────────────────────────────────
    $ratingsCnt = 0;
    $s = $db->prepare('SELECT COUNT(*) FROM users_rating WHERE user_id=?');
    $s->bind_param('i', $userId);
    $s->execute();
    $s->bind_result($ratingsCnt);
    $s->fetch();
    $s->close();

    // ── Статы артиста (свои треки + фиты) ────────────────────
    $safe = $db->real_escape_string($username);

    $featTrackIds = [];
    $ftRes = $db->query("SELECT track_id FROM track_feats WHERE user_id=$userId");
    if ($ftRes) while ($r = $ftRes->fetch_assoc()) $featTrackIds[] = (int)$r['track_id'];

    $initiatedTrackIds = [];
    $fiRes = $db->query("SELECT DISTINCT track_id FROM feat_invites WHERE from_user_id=$userId AND status='accepted'");
    if ($fiRes) while ($r = $fiRes->fetch_assoc()) $initiatedTrackIds[] = (int)$r['track_id'];

    $allFeatTrackIds = array_values(array_unique(array_merge($featTrackIds, $initiatedTrackIds)));
    $featIdsStr = empty($allFeatTrackIds) ? '0' : implode(',', $allFeatTrackIds);
    $hasFeat    = !empty($allFeatTrackIds);
    $featCount  = count($allFeatTrackIds);

    $trackWhere = $hasFeat
        ? "t.artist = '$safe' OR (t.id IN ($featIdsStr) AND t.artist != '$safe')"
        : "t.artist = '$safe'";

    $ownTracksCnt = 0;
    $s = $db->prepare('SELECT COUNT(*) FROM tracks WHERE artist=?');
    $s->bind_param('s', $username);
    $s->execute();
    $s->bind_result($ownTracksCnt);
    $s->fetch();
    $s->close();
    if ($hasFeat) {
        $r = $db->query("SELECT COUNT(*) AS c FROM tracks WHERE id IN ($featIdsStr) AND artist != '$safe'");
        if ($r) $ownTracksCnt += (int)$r->fetch_assoc()['c'];
    }

    $totalOwnPlays = 0;
    $r = $db->query("SELECT COALESCE(SUM(t.play_count),0) AS s FROM tracks t WHERE $trackWhere");
    if ($r) $totalOwnPlays = (int)$r->fetch_assoc()['s'];

    $goldTracksCnt = 0;
    $legendaryTracksCnt = 0;
    // Тяжёлые агрегаты по ВСЕМ оценкам треков пользователя (AVG, оконная функция).
    // Считаем только пока ачивки не получены и не чаще раза в 5 минут на пользователя:
    // оценки меняются медленно, а легендарность вообще требует 3 дней выдержки.
    $heavyDue = $need('gold_tracks_50', 'legendary_track', 'legendary_tracks_5')
                && ach_heavy_due($userId, 300);

    if ($heavyDue && $need('gold_tracks_50')) {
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
        if ($goldRes && $gr = $goldRes->fetch_assoc()) $goldTracksCnt = (int)$gr['gold'];
    }

    if ($heavyDue && $need('legendary_track', 'legendary_tracks_5')) {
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
    }

    // ── Пороговые ачивки ──────────────────────────────────────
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

    if ($featCount >= 10) $earned[] = 'feat_10';
    if ($featCount >= 20) $earned[] = 'feat_20';
    if ($featCount >= 40) $earned[] = 'feat_40';
    if ($featCount >= 75) $earned[] = 'feat_75';

    // ── Мини-игры ─────────────────────────────────────────────
    $mgStats = [];
    $mgRes = $db->query("SELECT game, wins FROM user_minigame_stats WHERE user_id=$userId");
    if ($mgRes) while ($row = $mgRes->fetch_assoc()) $mgStats[$row['game']] = (int)$row['wins'];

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

    // Три в ряд (счётчики пишет api/minigames.php: record_m3_progress / record_m3_score)
    foreach (m3_earned_keys($mgStats) as $m3Key) $earned[] = $m3Key;

    // Block Blast: лучший показатель за одну партию и общее число завершённых партий.
    if (($mgStats['blockblast_placements_best'] ?? 0) >= 50) $earned[] = 'bb_last_chance';
    if (($mgStats['blockblast_lines_combo_best'] ?? 0) >= 3) $earned[] = 'bb_combinator';
    if (($mgStats['mg_plays_blockblast'] ?? 0) >= 100) $earned[] = 'bb_regular';
    if (($mgStats['blockblast_best_score'] ?? 0) >= 5000) $earned[] = 'bb_architect';

    // Количество сыгранных партий в мини-играх (счётчики пишет api/minigames.php: record_play)
    foreach (mgplays_earned_keys($mgStats) as $mgpKey) $earned[] = $mgpKey;

    // Сапёр
    if ($need('ms_easy_3', 'ms_medium_3', 'ms_hard_2', 'ms_ultra_1', 'ms_hard_fast', 'ms_medium_blitz')) {
        foreach (ms_earned_keys(ms_achievement_stats($db, $userId)) as $msKey) $earned[] = $msKey;
    }

    // ── Секретные (недорогие) ────────────────────────────────
    // "Связь" — написал сообщение админу (user_id = 1)
    if ($userId !== 1 && $need('secret_connection')) {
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

    // "Испорченный вкус" — оценил трек на 0
    if ($need('secret_bad_taste')) {
        $badRes = $db->query("SELECT 1 FROM users_rating WHERE user_id = $userId AND rating = 0 LIMIT 1");
        if ($badRes && $badRes->num_rows > 0) $earned[] = 'secret_bad_taste';
    }

    // "На всех парах" (секретное) — прослушал все треки со словом «газ» в названии
    // (в любой форме): "газ в топ" (709), "Дави на газ" (1316), "дал газу" (1356).
    $gasTrackIds = [709, 1316, 1356];
    $gasPh = implode(',', $gasTrackIds);
    if ($need('secret_gas_addiction')) {
        $gasRes = $db->query("SELECT COUNT(DISTINCT track_id) AS c FROM track_play_log WHERE listener_id = $userId AND track_id IN ($gasPh)");
        if ($gasRes && ($gasRow = $gasRes->fetch_assoc()) && (int)$gasRow['c'] >= count($gasTrackIds)) {
            $earned[] = 'secret_gas_addiction';
        }
    }

    // "Меломан" (секретное) — лайкнул хотя бы 1 трек каждого артиста платформы.
    // Считаем только пока ачивка не получена; список артистов платформы берётся из кеша.
    if ($need('secret_melomaniac')) {
        $reqArtists = array_flip(ach_platform_artists($db));

        if (!empty($reqArtists)) {
            $likedArtistsRes = $db->query("
                SELECT DISTINCT u.username AS artist_name
                FROM (
                    SELECT t.artist COLLATE utf8mb4_general_ci AS artist
                    FROM favorites f JOIN tracks t ON t.id = f.track_id
                    WHERE f.user_id = $userId AND t.artist IS NOT NULL AND TRIM(t.artist) != ''
                    UNION
                    SELECT tf.username COLLATE utf8mb4_general_ci AS artist
                    FROM favorites f JOIN track_feats tf ON tf.track_id = f.track_id
                    WHERE f.user_id = $userId AND tf.username IS NOT NULL AND TRIM(tf.username) != ''
                ) AS user_liked_artists
                JOIN users u ON u.username COLLATE utf8mb4_general_ci = user_liked_artists.artist
            ");
            $likedArtists = [];
            if ($likedArtistsRes) while ($row = $likedArtistsRes->fetch_assoc()) $likedArtists[$row['artist_name']] = true;

            $missingArtists = array_diff(array_keys($reqArtists), array_keys($likedArtists));
            if (empty($missingArtists)) $earned[] = 'secret_melomaniac';
        }
    }

    // ── Сохраняем новые ───────────────────────────────────────
    // Раньше INSERT IGNORE выполнялся для ВСЕХ выполненных ачивок при каждом вызове
    // (десятки лишних запросов с блокировками). Теперь вставляем только те ключи,
    // которых у пользователя ещё нет, и возвращаем реально добавленные.
    $newKeys = [];
    foreach (array_unique($earned) as $key) {
        if (!isset($have[$key])) $newKeys[] = $key;
    }
    if (empty($newKeys)) return [];

    $added = [];
    $ins = $db->prepare('INSERT IGNORE INTO user_achievements (user_id, achievement_key) VALUES (?,?)');
    foreach ($newKeys as $key) {
        $ins->bind_param('is', $userId, $key);
        $ins->execute();
        if ($ins->affected_rows > 0) $added[] = $key;
    }
    $ins->close();

    return $added;
}


/**
 * Статистика сапёра для ачивок.
 *  - easy / medium / hard / ultra — число побед по режимам. Считается по строкам
 *    coin_transactions (reason='minesweeper_win', ref_id = режим), поэтому
 *    учитывает и победы, сыгранные до появления этих ачивок.
 *  - hard_u10  — победы на сложном быстрее 10 минут (< 600 с);
 *    medium_u2 — победы на среднем за 2 минуты (<= 120 с).
 *    Время партии известно только в момент победы (api/minigames.php,
 *    minesweeper_win), там и пишутся счётчики 'ms_hard_u10' / 'ms_medium_u2'
 *    в user_minigame_stats.
 */
function ms_achievement_stats(mysqli $db, int $userId): array {
    $out = ['easy'=>0, 'medium'=>0, 'hard'=>0, 'ultra'=>0, 'hard_u10'=>0, 'medium_u2'=>0];
    if ($userId <= 0) return $out;

    $s = $db->prepare("SELECT ref_id, COUNT(*) AS c FROM coin_transactions
                       WHERE user_id=? AND reason='minesweeper_win' GROUP BY ref_id");
    if ($s) {
        $s->bind_param('i', $userId);
        $s->execute();
        $res = $s->get_result();
        while ($res && ($r = $res->fetch_assoc())) {
            if (array_key_exists($r['ref_id'], $out)) $out[$r['ref_id']] = (int)$r['c'];
        }
        $s->close();
    }

    $s = $db->prepare("SELECT game, wins FROM user_minigame_stats
                       WHERE user_id=? AND game IN ('ms_hard_u10','ms_medium_u2')");
    if ($s) {
        $s->bind_param('i', $userId);
        $s->execute();
        $res = $s->get_result();
        while ($res && ($r = $res->fetch_assoc())) {
            if ($r['game'] === 'ms_hard_u10')  $out['hard_u10']  = (int)$r['wins'];
            if ($r['game'] === 'ms_medium_u2') $out['medium_u2'] = (int)$r['wins'];
        }
        $s->close();
    }
    return $out;
}

/** Ключи ачивок сапёра, выполненных по статистике из ms_achievement_stats(). */
function ms_earned_keys(array $st): array {
    $k = [];
    if (($st['easy']   ?? 0) >= 3) $k[] = 'ms_easy_3';
    if (($st['medium'] ?? 0) >= 3) $k[] = 'ms_medium_3';
    if (($st['hard']   ?? 0) >= 2) $k[] = 'ms_hard_2';
    if (($st['ultra']  ?? 0) >= 1) $k[] = 'ms_ultra_1';
    if (($st['hard_u10']  ?? 0) >= 1) $k[] = 'ms_hard_fast';
    if (($st['medium_u2'] ?? 0) >= 1) $k[] = 'ms_medium_blitz';
    return $k;
}


/**
 * Ключи ачивок «Три в ряд» по счётчикам из user_minigame_stats (массив game => wins).
 *   m3_best_<easy|medium|hard> — рекорд по сложности (record_m3_score);
 *   m3_made_line / m3_made_bomb / m3_made_rainbow — 1, если бустер хоть раз создан;
 *   m3_combo3        — 1, если на среднем/сложном собрано комбо ×3 и выше;
 *   m3_matches_total — всего объединений;
 *   m3_rainbow_uses  — сколько раз радугу обменяли с клеткой.
 * Используется и здесь, и в get_achievements.php (единый источник условий).
 */
function m3_earned_keys(array $mg): array {
    $k = [];
    if (($mg['m3_made_line'] ?? 0) >= 1 && ($mg['m3_made_bomb'] ?? 0) >= 1 && ($mg['m3_made_rainbow'] ?? 0) >= 1) $k[] = 'm3_bomber';
    if (($mg['m3_combo3'] ?? 0) >= 1)           $k[] = 'm3_chain';
    if (($mg['m3_matches_total'] ?? 0) >= 1000) $k[] = 'm3_1000';
    if (($mg['m3_best_hard'] ?? 0) >= 2000)     $k[] = 'm3_hardcore';
    if (($mg['m3_rainbow_uses'] ?? 0) >= 25)    $k[] = 'm3_rainbow_rain';
    if (($mg['m3_best_easy'] ?? 0) >= 9000 && ($mg['m3_best_medium'] ?? 0) >= 4500 && ($mg['m3_best_hard'] ?? 0) >= 2500) {
        $k[] = 'm3_triple_crown';
    }
    return $k;
}


/**
 * Игры, партии которых считаются для ачивок «по количеству сыгранных партий».
 * Ключи счётчиков в user_minigame_stats: 'mg_plays_<игра>' (пишет api/minigames.php → record_play).
 */
const MG_PLAY_GAMES = ['chess', 'guess_song', 'rate_guess', 'minesweeper', 'match3', 'blockblast'];

/**
 * Ключи ачивок за количество сыгранных (доведённых до конца) партий в мини-играх.
 *   mg_each_5   — в КАЖДОЙ мини-игре сыграно хотя бы 5 партий;
 *   mg_any_100 / mg_any_200 / mg_any_500 — столько партий в ОДНОЙ (любой) мини-игре.
 * Используется и здесь, и в get_achievements.php (единый источник условий).
 */
function mgplays_earned_keys(array $mg): array {
    $counts = [];
    foreach (MG_PLAY_GAMES as $g) $counts[] = (int)($mg['mg_plays_' . $g] ?? 0);
    $k = [];
    if (min($counts) >= 5) $k[] = 'mg_each_5';
    $best = max($counts);
    if ($best >= 100) $k[] = 'mg_any_100';
    if ($best >= 200) $k[] = 'mg_any_200';
    if ($best >= 500) $k[] = 'mg_any_500';
    return $k;
}
