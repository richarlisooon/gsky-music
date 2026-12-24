<?php
require_once __DIR__ . '/royale_invites.php';
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/achievement_checker.php';
api_headers();

$db = db_connect();
if ($db->connect_error) die(json_encode(['success'=>false,'error'=>'DB connection failed']));

// Таблицы создаются один раз через migration_minigames.sql
// CREATE TABLE убран отсюда — он выполнялся при каждом запросе и тормозил polling

$rawInput = file_get_contents('php://input');
$input    = json_decode($rawInput, true) ?: [];
$action   = $_GET['action'] ?? ($input['action'] ?? 'ping');

// ── helpers ──────────────────────────────────────────────────
function resp($arr){ echo json_encode($arr); exit; }
function uid(){ global $input; return (int)($input['user_id'] ?? 0); }

if ($action === 'ping') {
    resp(['success'=>true]);
}

// ── INVITE: отправить приглашение ────────────────────────────
if ($action === 'invite') {
    $from = uid();
    $to   = (int)($input['to_user'] ?? 0);
    if (!$from || !$to || $from===$to) resp(['success'=>false,'error'=>'bad params']);

    // Отменяем старые pending от этого же from→to
    $db->query("UPDATE chess_invites SET status='cancelled' WHERE from_user=$from AND to_user=$to AND status='pending'");

    $s = $db->prepare("INSERT INTO chess_invites (from_user,to_user) VALUES (?,?)");
    $s->bind_param('ii',$from,$to); $s->execute();
    $id = $s->insert_id; $s->close();
    resp(['success'=>true,'invite_id'=>$id]);
}

// ── GET_INVITES: получить входящие pending-приглашения ────────
if ($action === 'get_invites') {
    $uid = (int)($_GET['user_id'] ?? 0);
    if (!$uid) resp(['success'=>false,'error'=>'user_id required']);
    $res = $db->query("
        SELECT ci.id, ci.from_user, ci.created_at,
               u.username, u.avatar
        FROM chess_invites ci
        JOIN users u ON u.id = ci.from_user
        WHERE ci.to_user=$uid AND ci.status='pending'
        ORDER BY ci.created_at DESC LIMIT 20
    ");
    $rows = [];
    while($r=$res->fetch_assoc()) $rows[]=$r;
    resp(['success'=>true,'invites'=>array_merge(royale_invites($db,$uid), $rows)]);
}

// ── RESPOND: принять / отклонить ─────────────────────────────
if ($action === 'respond') {
    try {
        $uid      = uid();
        $invId    = (int)($input['invite_id'] ?? 0);
        // JSON boolean true/false → явная проверка, не через (bool) которая даёт true для ""
        $accept   = isset($input['accept']) ? (bool)$input['accept'] : false;
        if (!$uid || !$invId) resp(['success'=>false,'error'=>'bad params','debug'=>"uid=$uid invId=$invId"]);

        $s = $db->prepare("SELECT * FROM chess_invites WHERE id=? AND to_user=? AND status='pending'");
        if (!$s) resp(['success'=>false,'error'=>'prepare failed: '.$db->error]);
        $s->bind_param('ii',$invId,$uid); $s->execute();
        $inv = $s->get_result()->fetch_assoc(); $s->close();
        if (!$inv) resp(['success'=>false,'error'=>'invite not found','debug'=>"invite_id=$invId to_user=$uid"]);

        if (!$accept) {
            $db->query("UPDATE chess_invites SET status='declined' WHERE id=$invId");
            resp(['success'=>true,'accepted'=>false]);
        }

        $db->query("UPDATE chess_invites SET status='accepted' WHERE id=$invId");
        if ($db->error) resp(['success'=>false,'error'=>'update failed: '.$db->error]);

        // Начальная FEN позиция
        $startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
        // Случайным образом кто белые
        $whites = (rand(0,1)==0) ? (int)$inv['from_user'] : $uid;
        $blacks = ($whites === (int)$inv['from_user']) ? $uid : (int)$inv['from_user'];

        $s = $db->prepare("INSERT INTO chess_games (invite_id,white_id,black_id,fen) VALUES (?,?,?,?)");
        if (!$s) resp(['success'=>false,'error'=>'insert prepare failed: '.$db->error]);
        $s->bind_param('iiis',$invId,$whites,$blacks,$startFen);
        if (!$s->execute()) resp(['success'=>false,'error'=>'insert execute failed: '.$s->error]);
        $gameId = $s->insert_id; $s->close();
        resp(['success'=>true,'accepted'=>true,'game_id'=>$gameId,'white_id'=>$whites,'black_id'=>$blacks]);
    } catch (Throwable $e) {
        resp(['success'=>false,'error'=>$e->getMessage(),'trace'=>$e->getLine()]);
    }
}

// ── GET_GAME: состояние игры ─────────────────────────────────
if ($action === 'get_game') {
    $gameId = (int)($_GET['game_id'] ?? $input['game_id'] ?? 0);
    if (!$gameId) resp(['success'=>false,'error'=>'game_id required']);
    $res = $db->query("
        SELECT g.*, 
               uw.username AS white_name, uw.avatar AS white_avatar,
               ub.username AS black_name, ub.avatar AS black_avatar
        FROM chess_games g
        JOIN users uw ON uw.id=g.white_id
        JOIN users ub ON ub.id=g.black_id
        WHERE g.id=$gameId
    ");
    $game = $res->fetch_assoc();
    if (!$game) resp(['success'=>false,'error'=>'game not found']);
    resp(['success'=>true,'game'=>$game]);
}

// ── GET_MY_GAME: найти активную игру для пользователя ────────
if ($action === 'get_my_game') {
    $uid = (int)($_GET['user_id'] ?? $input['user_id'] ?? 0);
    if (!$uid) resp(['success'=>false,'error'=>'user_id required']);
    $res = $db->query("
        SELECT g.*,
               uw.username AS white_name, uw.avatar AS white_avatar,
               ub.username AS black_name, ub.avatar AS black_avatar
        FROM chess_games g
        LEFT JOIN users uw ON uw.id=g.white_id
        LEFT JOIN users ub ON ub.id=g.black_id
        WHERE (g.white_id=$uid OR g.black_id=$uid) AND g.status='active'
        ORDER BY g.updated_at DESC LIMIT 1
    ");
    if ($db->error) resp(['success'=>false,'error'=>$db->error]);
    $game = $res ? $res->fetch_assoc() : null;
    resp(['success'=>true,'game'=>$game ?: null]);
}

// ── MOVE: сделать ход ────────────────────────────────────────
if ($action === 'move') {
    $uid    = uid();
    $gameId = (int)($input['game_id'] ?? 0);
    $from   = $input['from']    ?? '';
    $to     = $input['to']      ?? '';
    $promo  = $input['promo']   ?? '';
    $newFen = $input['fen']     ?? '';
    $newStatus = $input['status'] ?? 'active';
    $newTurn   = $input['turn']   ?? 'white';
    if (!$uid || !$gameId || !$from || !$to || !$newFen) resp(['success'=>false,'error'=>'bad params']);

    $s = $db->prepare("SELECT * FROM chess_games WHERE id=? AND status='active'");
    $s->bind_param('i',$gameId); $s->execute();
    $game = $s->get_result()->fetch_assoc(); $s->close();
    if (!$game) resp(['success'=>false,'error'=>'game not found or finished']);

    // Проверяем, что ходит нужный игрок
    $isWhite = ((int)$game['white_id'] === $uid);
    $isBlack = ((int)$game['black_id'] === $uid);
    if (!$isWhite && !$isBlack) resp(['success'=>false,'error'=>'not your game']);
    if ($game['turn']==='white' && !$isWhite) resp(['success'=>false,'error'=>'not your turn']);
    if ($game['turn']==='black' && !$isBlack) resp(['success'=>false,'error'=>'not your turn']);

    $moveStr = $from.$to.($promo?$promo:'');
    $moves = $game['moves'] ? $game['moves'].','.$moveStr : $moveStr;

    $safeFen    = $db->real_escape_string($newFen);
    $safeMoves  = $db->real_escape_string($moves);
    $safeStatus = $db->real_escape_string($newStatus);
    $safeTurn   = $db->real_escape_string($newTurn);

    $db->query("UPDATE chess_games SET fen='$safeFen', moves='$safeMoves', status='$safeStatus', turn='$safeTurn', draw_offer='none' WHERE id=$gameId");
    resp(['success'=>true]);
}

// ── RESIGN: сдаться ──────────────────────────────────────────
if ($action === 'resign') {
    $uid    = uid();
    $gameId = (int)($input['game_id'] ?? 0);
    if (!$uid || !$gameId) resp(['success'=>false,'error'=>'bad params']);

    $s = $db->prepare("SELECT * FROM chess_games WHERE id=? AND status='active'");
    $s->bind_param('i',$gameId); $s->execute();
    $game = $s->get_result()->fetch_assoc(); $s->close();
    if (!$game) resp(['success'=>false,'error'=>'game not found']);

    $newStatus = ((int)$game['white_id']===$uid) ? 'resigned_white' : 'resigned_black';
    $db->query("UPDATE chess_games SET status='$newStatus' WHERE id=$gameId");
    resp(['success'=>true,'status'=>$newStatus]);
}

// ── DRAW_OFFER / DRAW_RESPOND ────────────────────────────────
if ($action === 'draw_offer') {
    $uid    = uid();
    $gameId = (int)($input['game_id'] ?? 0);

    $s = $db->prepare("SELECT * FROM chess_games WHERE id=? AND status='active'");
    $s->bind_param('i',$gameId); $s->execute();
    $game = $s->get_result()->fetch_assoc(); $s->close();
    if (!$game) resp(['success'=>false,'error'=>'game not found']);

    $side = ((int)$game['white_id']===$uid) ? 'white' : 'black';
    $db->query("UPDATE chess_games SET draw_offer='$side' WHERE id=$gameId");
    resp(['success'=>true]);
}

if ($action === 'draw_respond') {
    $uid     = uid();
    $gameId  = (int)($input['game_id'] ?? 0);
    $accept  = (bool)($input['accept'] ?? false);

    if ($accept) {
        $db->query("UPDATE chess_games SET status='draw' WHERE id=$gameId");
    } else {
        $db->query("UPDATE chess_games SET draw_offer='none' WHERE id=$gameId");
    }
    resp(['success'=>true]);
}

// ── RECORD_WIN: записать победу в минигайме ──────────────────
if ($action === 'record_win') {
    $uid  = uid();
    $game = $db->real_escape_string($input['game'] ?? '');
    $allowed = ['chess', 'guess_song_easy', 'guess_song_medium', 'guess_song_hard', 'rate_guess'];
    if (!$uid || !in_array($game, $allowed)) resp(['success'=>false,'error'=>'bad params']);

    $db->query("
        INSERT INTO user_minigame_stats (user_id, game, wins)
        VALUES ($uid, '$game', 1)
        ON DUPLICATE KEY UPDATE wins = wins + 1
    ");
    // Вернём актуальное количество побед
    $res = $db->query("SELECT wins FROM user_minigame_stats WHERE user_id=$uid AND game='$game'");
    $wins = $res ? (int)$res->fetch_assoc()['wins'] : 1;

    // Проверяем игровые ачивки сразу, не дожидаясь захода на профиль
    check_user_achievements($db, $uid);

    resp(['success'=>true,'wins'=>$wins]);
}

// ── RECORD_RG_SCORE: зафиксировать результат «Угадай оценку» ─
// В отличие от record_win (который просто считает победы), здесь нужно
// накапливать отдельные счётчики за каждый порог очков (1600/1800/1900
// из 2000 максимум), т.к. пороги независимы и не взаимоисключающие —
// набрав 1900+, игрок одновременно засчитывает и 1600+, и 1800+.
if ($action === 'record_rg_score') {
    $uid   = uid();
    $score = isset($input['score']) ? (int)$input['score'] : -1;
    if (!$uid || $score < 0 || $score > 2000) resp(['success'=>false,'error'=>'bad params']);

    $thresholds = [1600, 1800, 1900];
    foreach ($thresholds as $t) {
        if ($score >= $t) {
            $game = 'rate_guess_' . $t;
            $db->query("
                INSERT INTO user_minigame_stats (user_id, game, wins)
                VALUES ($uid, '$game', 1)
                ON DUPLICATE KEY UPDATE wins = wins + 1
            ");
        }
    }

    // Для вкладки «Игровая статистика» в профиле: лучший результат и число
    // прохождений на максимум (2000 из 2000). Лучший счёт храним в wins под
    // отдельным ключом (GREATEST — только растёт).
    $s = $db->prepare("INSERT INTO user_minigame_stats (user_id, game, wins) VALUES (?, 'rate_guess_best', ?)
                       ON DUPLICATE KEY UPDATE wins = GREATEST(wins, VALUES(wins))");
    $s->bind_param('ii', $uid, $score); $s->execute(); $s->close();
    if ($score >= 2000) {
        $db->query("
            INSERT INTO user_minigame_stats (user_id, game, wins)
            VALUES ($uid, 'rate_guess_2000', 1)
            ON DUPLICATE KEY UPDATE wins = wins + 1
        ");
    }

    // Проверяем игровые ачивки сразу, не дожидаясь захода на профиль
    check_user_achievements($db, $uid);

    resp(['success'=>true]);
}

// ── RECORD_GT_SCORE: лучший результат «Угадай трек» по сложности ─
// Победы на максимум (100% ответов) считает record_win ('guess_song_<diff>'),
// а здесь хранится лучший счёт — чтобы профиль мог показать результат там,
// где максимум ещё не набран. Ключ 'guess_song_best_<diff>', значение только растёт.
if ($action === 'record_gt_score') {
    $uid   = uid();
    $diff  = (string)($input['difficulty'] ?? '');
    $score = isset($input['score']) ? (int)$input['score'] : -1;
    if (!$uid || !in_array($diff, ['easy','medium','hard'], true) || $score < 0 || $score > 2000) {
        resp(['success'=>false,'error'=>'bad params']);
    }
    $key = 'guess_song_best_' . $diff;
    $s = $db->prepare("INSERT INTO user_minigame_stats (user_id, game, wins) VALUES (?, ?, ?)
                       ON DUPLICATE KEY UPDATE wins = GREATEST(wins, VALUES(wins))");
    $s->bind_param('isi', $uid, $key, $score); $s->execute(); $s->close();
    resp(['success'=>true]);
}

// ── RECORD_M3_SCORE: лучший результат «Три в ряд» по сложности ─
// Хранится как 'm3_best_<diff>' в user_minigame_stats.wins (значение только растёт).
// Новых таблиц не нужно. Читает рекорды api/get_game_stats.php.
if ($action === 'record_m3_score') {
    $uid   = uid();
    $diff  = (string)($input['difficulty'] ?? '');
    $score = isset($input['score']) ? (int)$input['score'] : -1;
    if (!$uid || !in_array($diff, ['easy','medium','hard'], true) || $score < 0 || $score > 5000000) {
        resp(['success'=>false,'error'=>'bad params']);
    }
    $key = 'm3_best_' . $diff;
    $s = $db->prepare("INSERT INTO user_minigame_stats (user_id, game, wins) VALUES (?, ?, ?)
                       ON DUPLICATE KEY UPDATE wins = GREATEST(wins, VALUES(wins))");
    $s->bind_param('isi', $uid, $key, $score); $s->execute(); $s->close();

    $s = $db->prepare("SELECT wins FROM user_minigame_stats WHERE user_id=? AND game=? LIMIT 1");
    $s->bind_param('is', $uid, $key); $s->execute();
    $row = $s->get_result()->fetch_assoc(); $s->close();

    // Ачивки «Хардкорщик» и «Тройная корона» зависят от рекордов — проверяем сразу.
    // Ошибка проверки не должна ломать ответ: рекорд уже сохранён.
    $newAch = [];
    try { $newAch = check_user_achievements($db, $uid); } catch (Throwable $eAch) {}

    resp(['success'=>true,'best'=>(int)($row['wins'] ?? $score),'new_achievements'=>$newAch]);
}

// ── RECORD_M3_PROGRESS: накопительная статистика «Три в ряд» для ачивок ─
// Клиент присылает приращения за промежуток игры (не за партию целиком, чтобы прогресс
// не терялся, если игрок вышел посреди партии). Всё хранится в user_minigame_stats:
//   m3_matches_total — всего объединений            («Тысяча троек»)
//   m3_rainbow_uses  — обменов радуги с клеткой      («Радужный дождь»)
//   m3_made_line / m3_made_bomb / m3_made_rainbow — 1, если бустер хоть раз создан («Подрывник»)
//   m3_combo3        — 1, если на среднем/сложном собрано комбо ×3 («Цепная реакция»)
// Приращения ограничены сверху, чтобы одним запросом нельзя было накрутить счётчик.
if ($action === 'record_m3_progress') {
    $uid = uid();
    if (!$uid) resp(['success'=>false,'error'=>'bad params']);

    $matches = max(0, min(300, (int)($input['matches'] ?? 0)));
    $rainbow = max(0, min(60,  (int)($input['rainbow_uses'] ?? 0)));
    $diff    = (string)($input['difficulty'] ?? '');
    $combo   = (float)($input['max_combo'] ?? 0);

    $add = function ($key, $delta) use ($db, $uid) {
        if ($delta <= 0) return;
        $s = $db->prepare("INSERT INTO user_minigame_stats (user_id, game, wins) VALUES (?, ?, ?)
                           ON DUPLICATE KEY UPDATE wins = wins + VALUES(wins)");
        $s->bind_param('isi', $uid, $key, $delta); $s->execute(); $s->close();
    };
    $flag = function ($key) use ($db, $uid) {
        $s = $db->prepare("INSERT INTO user_minigame_stats (user_id, game, wins) VALUES (?, ?, 1)
                           ON DUPLICATE KEY UPDATE wins = GREATEST(wins, 1)");
        $s->bind_param('is', $uid, $key); $s->execute(); $s->close();
    };

    $add('m3_matches_total', $matches);
    $add('m3_rainbow_uses',  $rainbow);
    if (!empty($input['made_line']))    $flag('m3_made_line');
    if (!empty($input['made_bomb']))    $flag('m3_made_bomb');
    if (!empty($input['made_rainbow'])) $flag('m3_made_rainbow');
    // комбо ×3 засчитывается только на среднем и сложном
    if ($combo >= 3 && in_array($diff, ['medium', 'hard'], true)) $flag('m3_combo3');

    $newAch = [];
    try { $newAch = check_user_achievements($db, $uid); } catch (Throwable $eAch) {}
    resp(['success'=>true,'new_achievements'=>$newAch]);
}

// ── BLOCK BLAST: прогресс одной партии + накопительные рекорды для достижений ──
if ($action === 'record_blockblast_progress') {
    $uid = uid();
    $placements = max(0, min(5000, (int)($input['placements'] ?? 0)));
    $lines = max(0, min(8, (int)($input['lines_cleared'] ?? 0)));
    $score = max(0, min(5000000, (int)($input['score'] ?? 0)));
    if (!$uid) resp(['success'=>false,'error'=>'bad params']);

    $saveMax = function(string $key, int $value) use ($db, $uid) {
        $q = $db->prepare("INSERT INTO user_minigame_stats (user_id, game, wins) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE wins = GREATEST(wins, VALUES(wins))");
        $q->bind_param('isi', $uid, $key, $value); $q->execute(); $q->close();
    };
    $saveMax('blockblast_placements_best', $placements);
    $saveMax('blockblast_lines_combo_best', $lines);
    $saveMax('blockblast_best_score', $score);

    $newAch = [];
    try { $newAch = check_user_achievements($db, $uid); } catch (Throwable $eAch) {}
    resp(['success'=>true,'new_achievements'=>$newAch]);
}

// ── RECORD_PLAY: засчитать сыгранную (доведённую до конца) партию ─────────
// Счётчик 'mg_plays_<игра>' в user_minigame_stats.wins. Игры: см. MG_PLAY_GAMES
// (achievement_checker.php). Победа/поражение/ничья не важны — считается сама партия.
// От накрутки: не чаще одной партии в 5 секунд на пользователя и игру
// (если временная папка недоступна — троттлинг просто не работает).
function mg_play_due(int $uid, string $game, int $ttl = 5): bool {
    $f = sys_get_temp_dir() . '/mg_play_' . $uid . '_' . $game;
    $m = @filemtime($f);
    if ($m !== false && (time() - $m) < $ttl) return false;
    @touch($f);
    return true;
}

if ($action === 'record_play') {
    $uid  = uid();
    $game = (string)($input['game'] ?? '');
    if (!$uid || !in_array($game, MG_PLAY_GAMES, true)) resp(['success'=>false,'error'=>'bad params']);

    if (!mg_play_due($uid, $game)) resp(['success'=>true,'throttled'=>true]);

    $key = 'mg_plays_' . $game;
    $s = $db->prepare("INSERT INTO user_minigame_stats (user_id, game, wins) VALUES (?, ?, 1)
                       ON DUPLICATE KEY UPDATE wins = wins + 1");
    $s->bind_param('is', $uid, $key); $s->execute(); $s->close();

    // Ошибка проверки ачивок не должна ломать ответ: партия уже посчитана.
    $newAch = [];
    try { $newAch = check_user_achievements($db, $uid); } catch (Throwable $eAch) {}
    resp(['success'=>true,'new_achievements'=>$newAch]);
}

// ── НАГРАДЫ ЗА МИНИ-ИГРЫ ────────────────────────────────────
// Начисление на сервере; повторный запрос с тем же session_id не дублирует монеты.
if ($action === 'reward_minigame') {
    $uid = uid();
    $game = (string)($input['game'] ?? '');
    $difficulty = (string)($input['difficulty'] ?? '');
    $score = isset($input['score']) ? (int)$input['score'] : 0;
    $moves = isset($input['moves']) ? (int)$input['moves'] : 0;
    $sessionId = preg_replace('/[^a-zA-Z0-9_-]/', '', (string)($input['session_id'] ?? ''));
    if (!$uid || strlen($sessionId) < 8 || strlen($sessionId) > 80) resp(['success'=>false,'error'=>'bad params']);
    switch ($game) {
        case 'chess': if ($moves < 0 || $moves > 10000) resp(['success'=>false,'error'=>'bad params']);
            $reward = $moves; break;
        case 'guess_song':
            $divisors = ['easy'=>100, 'medium'=>75, 'hard'=>50];
            if (!isset($divisors[$difficulty]) || $score < 0 || $score > 2000) resp(['success'=>false,'error'=>'bad params']);
            $reward = (int)floor($score / $divisors[$difficulty]); break;
        case 'rate_guess':
            if ($score < 0 || $score > 2000) resp(['success'=>false,'error'=>'bad params']);
            $reward = (int)floor($score / 100); break;
        case 'match3':
            $divisors = ['easy'=>300, 'medium'=>200, 'hard'=>100];
            if (!isset($divisors[$difficulty]) || $score < 0 || $score > 5000000) resp(['success'=>false,'error'=>'bad params']);
            $reward = (int)floor($score / $divisors[$difficulty]); break;
        case 'blockblast':
            if ($score < 0 || $score > 5000000) resp(['success'=>false,'error'=>'bad params']);
            $reward = (int)floor($score / 100); break;
        default: resp(['success'=>false,'error'=>'bad params']);
    }
    if ($reward <= 0) resp(['success'=>true,'reward'=>0]);
    try {
        $reason = 'minigame_' . $game . '_reward';
        $db->begin_transaction();
        $s = $db->prepare("SELECT id FROM coin_transactions WHERE user_id=? AND reason=? AND ref_id=? LIMIT 1 FOR UPDATE");
        $s->bind_param('iss', $uid, $reason, $sessionId); $s->execute();
        $existing = $s->get_result()->fetch_assoc(); $s->close();
        if ($existing) {
            $db->commit();
            $s = $db->prepare("SELECT coins FROM users WHERE id=? LIMIT 1");
            $s->bind_param('i', $uid); $s->execute(); $row = $s->get_result()->fetch_assoc(); $s->close();
            resp(['success'=>true,'reward'=>0,'already_awarded'=>true,'coins'=>(int)($row['coins'] ?? 0)]);
        }
        $s = $db->prepare("INSERT INTO coin_transactions (user_id, amount, reason, ref_id) VALUES (?, ?, ?, ?)");
        $s->bind_param('iiss', $uid, $reward, $reason, $sessionId); $s->execute(); $s->close();
        $s = $db->prepare("UPDATE users SET coins=coins+? WHERE id=?");
        $s->bind_param('ii', $reward, $uid); $s->execute(); $s->close();
        $db->commit();
        $s = $db->prepare("SELECT coins FROM users WHERE id=? LIMIT 1");
        $s->bind_param('i', $uid); $s->execute(); $row = $s->get_result()->fetch_assoc(); $s->close();
        resp(['success'=>true,'reward'=>$reward,'coins'=>(int)($row['coins'] ?? 0)]);
    } catch (Throwable $e) {
        try { $db->rollback(); } catch (Throwable $e2) {}
        resp(['success'=>false,'error'=>'server error']);
    }
}

// ── САПЁР ────────────────────────────────────────────────────
// Новых таблиц и миграций не нужно: партия хранится как строка в существующей
// coin_transactions. При старте — строка 'minesweeper_start' (amount 0); при победе
// она превращается в 'minesweeper_win' с суммой награды (поэтому награду за одну
// партию получить дважды нельзя).
// Награда и минимально возможное время победы (слишком быстрые «победы» не засчитываются).
function ms_levels() {
    return [
        'easy'   => ['reward' => 20,  'min_sec' => 2],
        'medium' => ['reward' => 50,  'min_sec' => 8],
        'hard'   => ['reward' => 100, 'min_sec' => 30],
        'ultra'  => ['reward' => 250, 'min_sec' => 90],
    ];
}

// Старт партии: вызывается клиентом после первого клика по полю.
if ($action === 'minesweeper_start') {
    $uid  = uid();
    $diff = (string)($input['difficulty'] ?? '');
    $lv   = ms_levels();
    if (!$uid || !isset($lv[$diff])) resp(['success'=>false,'error'=>'bad params']);

    try {
        // Незавершённые прошлые партии пользователя удаляем
        $s = $db->prepare("DELETE FROM coin_transactions WHERE user_id=? AND reason='minesweeper_start'");
        $s->bind_param('i', $uid); $s->execute(); $s->close();

        $reason = 'minesweeper_start';
        $zero   = 0;
        $s = $db->prepare("INSERT INTO coin_transactions (user_id, amount, reason, ref_id) VALUES (?, ?, ?, ?)");
        $s->bind_param('iiss', $uid, $zero, $reason, $diff); $s->execute();
        $gameId = $s->insert_id; $s->close();

        resp(['success'=>true,'game_id'=>$gameId]);
    } catch (Throwable $e) {
        resp(['success'=>false,'error'=>'server error']);
    }
}

// Победа: начисляем монетки (10 / 20 / 50 / 100 в зависимости от сложности).
if ($action === 'minesweeper_win') {
    $uid    = uid();
    $gameId = (int)($input['game_id'] ?? 0);
    if (!$uid || !$gameId) resp(['success'=>false,'error'=>'bad params']);

    try {
        $db->begin_transaction();

        $s = $db->prepare("SELECT id, ref_id, TIMESTAMPDIFF(SECOND, created_at, NOW()) AS elapsed
                           FROM coin_transactions
                           WHERE id=? AND user_id=? AND reason='minesweeper_start' LIMIT 1 FOR UPDATE");
        $s->bind_param('ii', $gameId, $uid); $s->execute();
        $g = $s->get_result()->fetch_assoc(); $s->close();

        $lv  = ms_levels();
        $cfg = $g ? ($lv[$g['ref_id']] ?? null) : null;
        if (!$g || !$cfg) {
            $db->rollback();
            resp(['success'=>false,'error'=>'game_not_found']);
        }

        // Слишком быстрая «победа» — награду не даём, партию закрываем
        if ((int)$g['elapsed'] < $cfg['min_sec']) {
            $db->query("DELETE FROM coin_transactions WHERE id=" . (int)$g['id']);
            $db->commit();
            resp(['success'=>false,'error'=>'too_fast']);
        }

        $reward = (int)$cfg['reward'];

        $s = $db->prepare("UPDATE coin_transactions SET reason='minesweeper_win', amount=? WHERE id=?");
        $s->bind_param('ii', $reward, $g['id']); $s->execute(); $s->close();

        $s = $db->prepare("UPDATE users SET coins = coins + ? WHERE id=?");
        $s->bind_param('ii', $reward, $uid); $s->execute(); $s->close();

        // Быстрые победы для ачивок: время партии известно только здесь (старт → победа).
        //   сложный  — быстрее 10 минут (< 600 с)  → счётчик 'ms_hard_u10'
        //   средний  — за 2 минуты      (<= 120 с) → счётчик 'ms_medium_u2'
        $elapsedSec = (int)$g['elapsed'];
        $fastKey = null;
        if ($g['ref_id'] === 'hard'   && $elapsedSec < 600)  $fastKey = 'ms_hard_u10';
        if ($g['ref_id'] === 'medium' && $elapsedSec <= 120) $fastKey = 'ms_medium_u2';
        if ($fastKey !== null) {
            $s = $db->prepare("INSERT INTO user_minigame_stats (user_id, game, wins) VALUES (?, ?, 1)
                               ON DUPLICATE KEY UPDATE wins = wins + 1");
            $s->bind_param('is', $uid, $fastKey); $s->execute(); $s->close();
        }

        // Лучшее время по режиму (секунды) — для вкладки «Игровая статистика».
        // Ключ 'ms_best_time_<режим>', LEAST — значение только уменьшается.
        $timeKey = 'ms_best_time_' . $g['ref_id'];
        $s = $db->prepare("INSERT INTO user_minigame_stats (user_id, game, wins) VALUES (?, ?, ?)
                           ON DUPLICATE KEY UPDATE wins = LEAST(wins, VALUES(wins))");
        $s->bind_param('isi', $uid, $timeKey, $elapsedSec); $s->execute(); $s->close();

        $db->commit();

        $s = $db->prepare("SELECT coins FROM users WHERE id=? LIMIT 1");
        $s->bind_param('i', $uid); $s->execute();
        $row = $s->get_result()->fetch_assoc(); $s->close();

        // Ачивки сапёра выдаём сразу, не дожидаясь захода в профиль.
        // Ошибка проверки не должна ломать ответ: награда уже зафиксирована.
        try { check_user_achievements($db, $uid); } catch (Throwable $eAch) {}
        resp(['success'=>true,'reward'=>$reward,'coins'=>(int)($row['coins'] ?? 0)]);
    } catch (Throwable $e) {
        try { $db->rollback(); } catch (Throwable $e2) {}
        resp(['success'=>false,'error'=>'server error']);
    }
}

resp(['success'=>false,'error'=>'unknown action']);