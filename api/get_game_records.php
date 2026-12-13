<?php
// Рекорды сайта для страницы «Игры»: для каждой игры — топ пользователей по разным статистикам.
// GET без параметров. Те же источники данных, что и у api/get_game_stats.php (профили):
//   chess                          — победы в шахматах
//   guess_song_<diff>              — прохождения «Угадай трек» на максимум
//   guess_song_best_<diff>         — лучший счёт «Угадай трек»
//   rate_guess_best / _2000        — лучший счёт и число максимумов «Угадай оценку»
//   rate_guess_1600/1800/1900      — старые пороги (нижняя оценка результата для старых игр)
//   m3_best_<diff>                 — рекорд «Три в ряд»
//   ms_best_time_<режим>           — лучшее время сапёра (меньше — лучше)
//   coin_transactions              — победы в сапёре (reason='minesweeper_win', ref_id = режим)
//   blockblast_best_score          — рекорд Block Blast
//   mg_plays_blockblast            — сыграно партий Block Blast
//
// Ответ: { success, data: { boards: { "<игра>.<стат>[.<уровень>]": [ {rank,user_id,value,perfect,approx} ] },
//                           users:  { "<id>": {username, avatar, nick} } } }
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
ensure_shop_columns($db); // гарантирует users.equipped_nick_color

const GR_TOP    = 10;   // сколько мест отдаём на каждую таблицу
const GR_GT_MAX = 2000; // «Угадай трек»: 20 вопросов × 100
const GR_RG_MAX = 2000; // «Угадай оценку»: 10 раундов × 200

try {
    $diffs   = ['easy', 'medium', 'hard'];
    $msLevels = ['easy', 'medium', 'hard', 'ultra'];

    // ── Все нужные счётчики одним запросом ──
    $keys = ['chess', 'rate_guess_best', 'rate_guess_2000', 'rate_guess_1900', 'rate_guess_1800',
             'rate_guess_1600', 'blockblast_best_score', 'mg_plays_blockblast'];
    foreach ($diffs as $d) {
        $keys[] = 'guess_song_' . $d;
        $keys[] = 'guess_song_best_' . $d;
        $keys[] = 'm3_best_' . $d;
    }
    foreach ($msLevels as $l) $keys[] = 'ms_best_time_' . $l;

    $in = "'" . implode("','", array_map([$db, 'real_escape_string'], $keys)) . "'";
    $stats = []; // user_id => [game => value]
    $res = $db->query("SELECT user_id, game, wins FROM user_minigame_stats WHERE wins > 0 AND game IN ($in)");
    if (!$res) throw new Exception('stats query failed');
    while ($r = $res->fetch_assoc()) $stats[(int)$r['user_id']][$r['game']] = (int)$r['wins'];

    // ── Победы в сапёре по режимам ──
    $msWins = []; // user_id => [level => count]
    $lvIn = "'" . implode("','", $msLevels) . "'";
    $res = $db->query("SELECT user_id, ref_id, COUNT(*) AS c FROM coin_transactions
                       WHERE reason = 'minesweeper_win' AND ref_id IN ($lvIn) GROUP BY user_id, ref_id");
    if ($res) {
        while ($r = $res->fetch_assoc()) $msWins[(int)$r['user_id']][$r['ref_id']] = (int)$r['c'];
    }

    // ── Таблицы рекордов ──
    // $entries: user_id => [value, perfect (доп. сортировка/подпись), approx]
    $boards = [];
    $usedIds = [];

    $build = function (array $entries, bool $asc = false) use (&$usedIds) {
        $rows = [];
        foreach ($entries as $uid => $e) $rows[] = ['uid' => $uid] + $e;
        usort($rows, function ($a, $b) use ($asc) {
            if ($a['value'] !== $b['value']) return $asc ? $a['value'] <=> $b['value'] : $b['value'] <=> $a['value'];
            if ($a['perfect'] !== $b['perfect']) return $b['perfect'] <=> $a['perfect'];
            return $a['uid'] <=> $b['uid'];
        });
        $out = [];
        $prev = null; $rank = 0;
        foreach ($rows as $i => $r) {
            if ($i >= GR_TOP) break;
            $sig = $r['value'] . ':' . $r['perfect'];
            if ($sig !== $prev) { $rank = $i + 1; $prev = $sig; } // равные результаты делят место
            $out[] = [
                'rank'    => $rank,
                'user_id' => $r['uid'],
                'value'   => $r['value'],
                'perfect' => $r['perfect'],
                'approx'  => $r['approx'],
            ];
            $usedIds[$r['uid']] = true;
        }
        return $out;
    };
    $entry = fn(int $value, int $perfect = 0, bool $approx = false) => ['value' => $value, 'perfect' => $perfect, 'approx' => $approx];

    // Шахматы — победы
    $e = [];
    foreach ($stats as $uid => $s) if (($s['chess'] ?? 0) > 0) $e[$uid] = $entry($s['chess']);
    $boards['chess.wins'] = $build($e);

    // Угадай трек — лучший счёт и прохождения на максимум по сложностям
    foreach ($diffs as $d) {
        $best = []; $perf = [];
        foreach ($stats as $uid => $s) {
            $p = $s['guess_song_' . $d] ?? 0;
            $b = $p > 0 ? GR_GT_MAX : ($s['guess_song_best_' . $d] ?? 0);
            if ($b > 0) $best[$uid] = $entry($b, $p);
            if ($p > 0) $perf[$uid] = $entry($p);
        }
        $boards["guess.best.$d"]    = $build($best);
        $boards["guess.perfect.$d"] = $build($perf);
    }

    // Угадай оценку — лучший счёт (как в профиле: старые игры известны только по порогам) и максимумы
    $best = []; $perf = [];
    foreach ($stats as $uid => $s) {
        $p = $s['rate_guess_2000'] ?? 0;
        $b = $s['rate_guess_best'] ?? 0;
        $approx = false;
        $bound = 0;
        foreach ([1900, 1800, 1600] as $t) {
            if (($s['rate_guess_' . $t] ?? 0) > 0) { $bound = $t; break; }
        }
        if ($bound > 0 && $bound > $b) { $b = $bound; $approx = true; }
        if ($p > 0) { $b = GR_RG_MAX; $approx = false; }
        if ($b > 0) $best[$uid] = $entry($b, $p, $approx);
        if ($p > 0) $perf[$uid] = $entry($p);
    }
    $boards['rate.best']    = $build($best);
    $boards['rate.perfect'] = $build($perf);

    // Сапёр — лучшее время (меньше — лучше) и победы по режимам
    foreach ($msLevels as $l) {
        $time = []; $wins = [];
        foreach ($stats as $uid => $s) {
            $t = $s['ms_best_time_' . $l] ?? 0;
            if ($t > 0) $time[$uid] = $entry($t);
        }
        foreach ($msWins as $uid => $w) {
            if (($w[$l] ?? 0) > 0) $wins[$uid] = $entry($w[$l]);
        }
        $boards["mines.time.$l"] = $build($time, true);
        $boards["mines.wins.$l"] = $build($wins);
    }

    // Три в ряд — рекорды по сложностям
    foreach ($diffs as $d) {
        $e = [];
        foreach ($stats as $uid => $s) if (($s['m3_best_' . $d] ?? 0) > 0) $e[$uid] = $entry($s['m3_best_' . $d]);
        $boards["match3.best.$d"] = $build($e);
    }

    // Block Blast — рекорд и количество партий
    $best = []; $plays = [];
    foreach ($stats as $uid => $s) {
        if (($s['blockblast_best_score'] ?? 0) > 0) $best[$uid]  = $entry($s['blockblast_best_score']);
        if (($s['mg_plays_blockblast'] ?? 0) > 0)   $plays[$uid] = $entry($s['mg_plays_blockblast']);
    }
    $boards['blockblast.best']  = $build($best);
    $boards['blockblast.plays'] = $build($plays);

    // ── Данные пользователей, попавших в таблицы ──
    $users = [];
    $ids = array_keys($usedIds);
    if ($ids) {
        $idList = implode(',', array_map('intval', $ids));
        $res = $db->query("SELECT id, username, avatar, equipped_nick_color FROM users
                           WHERE id IN ($idList) AND username IS NOT NULL AND username != ''");
        if ($res) {
            while ($r = $res->fetch_assoc()) {
                $users[(string)(int)$r['id']] = [
                    'username' => $r['username'],
                    'avatar'   => !empty($r['avatar']) ? $r['avatar'] : 'images/default-avatar.png',
                    'nick'     => $r['equipped_nick_color'] ?: null,
                ];
            }
        }
    }
    // Удалённые/безымянные пользователи в таблицах не показываем (место остаётся за рангом)
    foreach ($boards as $k => $rows) {
        $boards[$k] = array_values(array_filter($rows, fn($r) => isset($users[(string)$r['user_id']])));
    }

    echo json_encode(['success' => true, 'data' => ['boards' => $boards, 'users' => (object)$users]]);
} catch (Throwable $e) {
    echo json_encode(['success' => false, 'error' => 'server error']);
}

$db->close();
