<?php
require_once __DIR__ . '/royale_invites.php';
// SSE endpoint — особые заголовки, не JSON
header('Content-Type: text/event-stream');
header('Cache-Control: no-cache');
header('Connection: keep-alive');
header('Access-Control-Allow-Origin: *');
header('X-Accel-Buffering: no'); // отключает буферизацию nginx

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/achievement_meta.php';
require_once __DIR__ . '/suggestions_common.php';

$db = new mysqli(DB_HOST, DB_USER, DB_PASS, DB_NAME);
if ($db->connect_error) {
    echo "data: " . json_encode(['error' => 'Database connection failed']) . "\n\n";
    exit;
}
$db->set_charset('utf8mb4');

$userId = isset($_GET['user_id']) ? (int)$_GET['user_id'] : 0;
$lastId = isset($_GET['last_id']) ? (int)$_GET['last_id'] : 0;

if (!$userId) {
    echo "data: " . json_encode(['error' => 'user_id required']) . "\n\n";
    exit;
}

// Отключаем буферизацию PHP
if (ob_get_level()) ob_end_clean();
set_time_limit(0);
ignore_user_abort(false);

$maxRuntime   = 55; // секунд до переподключения (меньше переподключений = меньше overlap)
$start        = time();
$pollInterval = 2;  // секунд между опросами (было 1 — вдвое меньше нагрузки на БД)

// ── Список бесед пользователя получаем ОДИН РАЗ при открытии соединения ──
// Раньше JOIN на conversation_members выполнялся в каждой итерации цикла (каждые 2 сек).
// Список бесед за время одной SSE-сессии практически не меняется, поэтому кэшируем id
// и дальше в цикле фильтруем сообщения через IN(...) без JOIN.
// Если пользователь вступит в новую беседу во время открытого стрима — она подхватится
// при следующем переподключении (максимум через $maxRuntime секунд).
$convStmt = $db->prepare("SELECT conversation_id FROM conversation_members WHERE user_id = ?");
$convStmt->bind_param('i', $userId);
$convStmt->execute();
$conversationIds = array_column($convStmt->get_result()->fetch_all(MYSQLI_ASSOC), 'conversation_id');
$convStmt->close();

if (empty($conversationIds)) {
    echo "data: " . json_encode(['error' => 'no conversations']) . "\n\n";
    exit;
}

// Плейсхолдеры под IN(...) — количество бесед у юзера обычно небольшое (десятки, не тысячи)
$convPlaceholders = implode(',', array_fill(0, count($conversationIds), '?'));
$convTypes = str_repeat('i', count($conversationIds));

// При первом подключении получаем max id чтобы не пересылать историю
if ($lastId === 0) {
    $init = $db->prepare("
        SELECT COALESCE(MAX(id), 0) AS max_id
        FROM messages
        WHERE conversation_id IN ($convPlaceholders)
    ");
    $init->bind_param($convTypes, ...$conversationIds);
    $init->execute();
    $lastId = (int)($init->get_result()->fetch_assoc()['max_id'] ?? 0);
    $init->close();
}

$stmt = $db->prepare("
    SELECT m.id, m.conversation_id, m.sender_id, m.text, m.created_at,
           u.username AS sender_name, u.avatar AS sender_avatar
    FROM messages m
    INNER JOIN users u ON u.id = m.sender_id
    WHERE m.conversation_id IN ($convPlaceholders) AND m.id > ?
    ORDER BY m.id ASC
    LIMIT 50
");
$stmtTypes = $convTypes . 'i';
$stmtParams = array_merge($conversationIds, [$lastId]);

// ── Уведомления (фит-приглашения, ачивки, шахматные приглашения) ──────
// Пушим через тот же SSE-канал вместо отдельного polling'a раз в 15 сек на клиенте.
// При старте соединения просто запоминаем текущие id — их клиент уже получил
// при первой загрузке страницы (get_all_notifications), повторно слать не нужно.
// Дальше в цикле шлём event: notifications только для новых id.

function fetch_pending_notifications(mysqli $db, int $userId): array {
    // 1. Фит-приглашения
    $res = $db->prepare("
        SELECT fi.id, fi.track_id, fi.from_user_id, fi.created_at,
               t.title AS track_title, t.cover AS track_cover,
               u.username AS from_username
        FROM feat_invites fi
        JOIN tracks t ON t.id = fi.track_id
        JOIN users  u ON u.id = fi.from_user_id
        WHERE fi.to_user_id = ? AND fi.status = 'pending'
        ORDER BY fi.created_at DESC
    ");
    $res->bind_param('i', $userId);
    $res->execute();
    $feats = $res->get_result()->fetch_all(MYSQLI_ASSOC);
    $res->close();

    // 2. Ачивки (синхронизация новых + непрочитанные)
    $achievements = [];
    $achTableCheck = $db->query("SHOW TABLES LIKE 'achievement_notifications'");
    if ($achTableCheck && $achTableCheck->num_rows > 0) {
        $sync = $db->query("
            SELECT ua.achievement_key
            FROM user_achievements ua
            LEFT JOIN achievement_notifications an
                ON an.user_id = ua.user_id AND an.achievement_key = ua.achievement_key
            WHERE ua.user_id = $userId AND an.id IS NULL
        ");
        if ($sync && $sync->num_rows > 0) {
            $ins = $db->prepare("INSERT IGNORE INTO achievement_notifications (user_id, achievement_key, is_read) VALUES (?, ?, 0)");
            while ($row = $sync->fetch_assoc()) {
                $key = $row['achievement_key'];
                $ins->bind_param('is', $userId, $key);
                $ins->execute();
            }
            $ins->close();
        }

        $res2 = $db->prepare("
            SELECT id, achievement_key, created_at
            FROM achievement_notifications
            WHERE user_id = ? AND is_read = 0
            ORDER BY created_at DESC LIMIT 50
        ");
        if ($res2) {
            $res2->bind_param('i', $userId);
            $res2->execute();
            $rawAchievements = $res2->get_result()->fetch_all(MYSQLI_ASSOC);
            $res2->close();

            // Обогащаем каждую запись именем/иконкой/редкостью ачивки,
            // иначе в toast-уведомлении показывается "undefined" вместо названия
            foreach ($rawAchievements as $row) {
                $meta = get_achievement_meta($row['achievement_key']);
                $achievements[] = [
                    'id'              => (int)$row['id'],
                    'achievement_key' => $row['achievement_key'],
                    'name'            => $meta['name'],
                    'icon'            => $meta['icon'],
                    'rarity'          => $meta['rarity'],
                    'earned_at'       => $row['created_at'],
                ];
            }
        }
    }

    // 3. Шахматные приглашения
    $chessInvites = [];
    $res3 = $db->query("SHOW TABLES LIKE 'chess_invites'");
    if ($res3 && $res3->num_rows > 0) {
        $s = $db->prepare("
            SELECT ci.id, ci.from_user, ci.created_at,
                   u.username, u.avatar
            FROM chess_invites ci
            JOIN users u ON u.id = ci.from_user
            WHERE ci.to_user = ? AND ci.status = 'pending'
            ORDER BY ci.created_at DESC LIMIT 20
        ");
        $s->bind_param('i', $userId);
        $s->execute();
        $chessInvites = $s->get_result()->fetch_all(MYSQLI_ASSOC);
        $s->close();
    }
    $chessInvites = array_merge(royale_invites($db,$userId), $chessInvites);

    // 4. Предложка (только для администраторов)
    $suggestions = fetch_suggestion_notifications($db, $userId);

    return ['feats' => $feats, 'achievements' => $achievements, 'games' => $chessInvites, 'suggestions' => $suggestions];
}

$baseline    = fetch_pending_notifications($db, $userId);
$knownFeatIds = array_column($baseline['feats'], 'id');
$knownAchIds  = array_column($baseline['achievements'], 'id');
$knownGameIds = array_column($baseline['games'], 'id');
$knownSuggIds = array_column($baseline['suggestions'], 'id');

$notifCheckEvery = 2; // проверяем уведомления раз в 2 итерации poll-цикла (~4 сек при $pollInterval=2)
$iteration = 0;

while (true) {
    if (connection_aborted()) break;
    if ((time() - $start) > $maxRuntime) {
        echo "event: reconnect\ndata: {}\n\n";
        flush();
        break;
    }

    try {
        $stmtParams = array_merge($conversationIds, [$lastId]);
        $stmt->bind_param($stmtTypes, ...$stmtParams);
        $stmt->execute();
        $messages = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);

        if (!empty($messages)) {
            $lastId = (int)end($messages)['id'];
            echo "data: " . json_encode(['messages' => $messages], JSON_UNESCAPED_UNICODE) . "\n\n";
            flush();
        } else {
            echo ": heartbeat\n\n";
            flush();
        }

        if ($iteration % $notifCheckEvery === 0) {
            $current = fetch_pending_notifications($db, $userId);

            $newFeats = array_filter($current['feats'], fn($f) => !in_array($f['id'], $knownFeatIds));
            $newAchs  = array_filter($current['achievements'], fn($a) => !in_array($a['id'], $knownAchIds));
            $newGames = array_filter($current['games'], fn($g) => !in_array($g['id'], $knownGameIds));
            $newSuggs = array_filter($current['suggestions'], fn($x) => !in_array($x['id'], $knownSuggIds));

            if (!empty($newFeats) || !empty($newAchs) || !empty($newGames) || !empty($newSuggs)) {
                echo "event: notifications\ndata: " . json_encode([
                    'invites'       => array_values($newFeats),
                    'notifications' => array_values($newAchs),
                    'game_invites'  => array_values($newGames),
                    'suggestions'   => array_values($newSuggs),
                    'counts'        => [
                        'feats'        => count($current['feats']),
                        'achievements' => count($current['achievements']),
                        'games'        => count($current['games']),
                        'suggestions'  => count($current['suggestions']),
                    ],
                ], JSON_UNESCAPED_UNICODE) . "\n\n";
                flush();
            }

            $knownFeatIds = array_column($current['feats'], 'id');
            $knownAchIds  = array_column($current['achievements'], 'id');
            $knownGameIds = array_column($current['games'], 'id');
            $knownSuggIds = array_column($current['suggestions'], 'id');
        }
    } catch (Exception $e) {
        echo "data: " . json_encode(['error' => $e->getMessage()]) . "\n\n";
        flush();
        break;
    }

    $iteration++;
    sleep($pollInterval);
}

$stmt->close();
$db->close();