<?php
// Игровая статистика пользователя для вкладки «Игровая статистика» в профиле.
// GET ?user_id=N
//
// Источники данных:
//   chess                        — user_minigame_stats.game='chess' (победы)
//   guess_song_<diff>            — число прохождений «Угадай трек» на максимум (100% ответов)
//   guess_song_best_<diff>       — лучший счёт «Угадай трек» (пишет record_gt_score)
//   rate_guess_best              — лучший счёт «Угадай оценку» (пишет record_rg_score)
//   rate_guess_2000              — число прохождений «Угадай оценку» на максимум (2000)
//   rate_guess_1600/1800/1900    — старые счётчики порогов (нижняя оценка лучшего результата
//                                  для игр, сыгранных до появления rate_guess_best)
//   m3_best_<diff>               — лучший счёт «Три в ряд» по сложности (пишет record_m3_score)
//   coin_transactions            — победы в сапёре по режимам (reason='minesweeper_win')
//   ms_best_time_<режим>         — лучшее время сапёра в секундах (пишет minesweeper_win)
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();

$userId = isset($_GET['user_id']) ? (int)$_GET['user_id'] : 0;
if ($userId <= 0) {
    echo json_encode(['success' => false, 'error' => 'user_id required']);
    exit;
}

const GS_GT_MAX = 2000; // 20 вопросов × 100 очков
const GS_RG_MAX = 2000; // 10 раундов × 200 очков

try {
    // Все счётчики мини-игр одним запросом
    $mg = [];
    $s = $db->prepare('SELECT game, wins FROM user_minigame_stats WHERE user_id = ?');
    $s->bind_param('i', $userId);
    $s->execute();
    $res = $s->get_result();
    while ($res && ($r = $res->fetch_assoc())) $mg[$r['game']] = (int)$r['wins'];
    $s->close();

    // ── Угадай трек ──
    $guessTrack = [];
    foreach (['easy', 'medium', 'hard'] as $diff) {
        $perfect = $mg['guess_song_' . $diff] ?? 0;
        $best    = $mg['guess_song_best_' . $diff] ?? null;
        if ($perfect > 0) $best = GS_GT_MAX; // максимум набран — лучший результат очевиден
        $guessTrack[$diff] = [
            'perfect_runs' => $perfect,
            'best_score'   => $best,
        ];
    }

    // ── Угадай оценку ──
    $rgPerfect = $mg['rate_guess_2000'] ?? 0;
    $rgBest    = $mg['rate_guess_best'] ?? null;
    $rgApprox  = false;
    // Игры, сыгранные до появления rate_guess_best, известны только по порогам
    $bound = 0;
    foreach ([1900, 1800, 1600] as $t) {
        if (($mg['rate_guess_' . $t] ?? 0) > 0) { $bound = $t; break; }
    }
    if ($bound > 0 && ($rgBest === null || $bound > $rgBest)) {
        $rgBest = $bound;
        $rgApprox = true; // «не меньше N»
    }
    if ($rgPerfect > 0) { $rgBest = GS_RG_MAX; $rgApprox = false; }

    // ── Сапёр ──
    $ms = [];
    foreach (['easy', 'medium', 'hard', 'ultra'] as $lvl) {
        $t = $mg['ms_best_time_' . $lvl] ?? null;
        $ms[$lvl] = ['wins' => 0, 'best_time' => ($t !== null && $t > 0) ? $t : null];
    }
    $s = $db->prepare("SELECT ref_id, COUNT(*) AS c FROM coin_transactions
                       WHERE user_id = ? AND reason = 'minesweeper_win' GROUP BY ref_id");
    $s->bind_param('i', $userId);
    $s->execute();
    $res = $s->get_result();
    while ($res && ($r = $res->fetch_assoc())) {
        if (isset($ms[$r['ref_id']])) $ms[$r['ref_id']]['wins'] = (int)$r['c'];
    }
    $s->close();

    // ── Три в ряд ──
    $m3 = [];
    foreach (['easy', 'medium', 'hard'] as $lvl) {
        $v = $mg['m3_best_' . $lvl] ?? null;
        $m3[$lvl] = ['best_score' => ($v !== null && $v > 0) ? $v : null];
    }

    echo json_encode([
        'success' => true,
        'data' => [
            'chess'       => ['wins' => $mg['chess'] ?? 0],
            'guess_track' => ['max_score' => GS_GT_MAX, 'levels' => $guessTrack],
            'rate_guess'  => [
                'max_score'    => GS_RG_MAX,
                'perfect_runs' => $rgPerfect,
                'best_score'   => $rgBest,
                'best_approx'  => $rgApprox,
            ],
            'minesweeper' => ['levels' => $ms],
            'match3'      => ['levels' => $m3],
            'blockblast'  => ['best_score' => $mg['blockblast_best_score'] ?? null, 'games_played' => $mg['mg_plays_blockblast'] ?? 0],
        ],
    ]);
} catch (Throwable $e) {
    echo json_encode(['success' => false, 'error' => 'server error']);
}

$db->close();