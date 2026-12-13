<?php
// live_status.php — лёгкий «отпечаток» состояния сайта для динамического обновления.
// Клиент (js/live-updates.js) раз в ~30 секунд спрашивает этот файл и сравнивает ответ
// с предыдущим: что изменилось — то и перерисовывается. Только агрегаты по индексам
// (COUNT/MAX/SUM), без выборки строк, поэтому запрос дешёвый.
require_once __DIR__ . '/config.php';
api_headers();
header('Cache-Control: no-store');

$db = db_connect();
if ($db->connect_error) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'DB connection failed']);
    exit;
}

$userId = (int)($_GET['user_id'] ?? 0);

function one(mysqli $db, string $sql): array {
    $res = $db->query($sql);
    if (!$res) return [];
    $row = $res->fetch_assoc();
    $res->free();
    return $row ?: [];
}

try {
    ensure_rating_history_columns($db);
    ensure_publish_at_columns($db);

    $t = one($db, "SELECT COUNT(*) AS c, COALESCE(MAX(id),0) AS m, COALESCE(SUM(play_count),0) AS plays FROM tracks WHERE " . sql_published());
    $a = one($db, "SELECT COUNT(*) AS c, COALESCE(MAX(id),0) AS m FROM albums WHERE " . sql_published());
    $r = one($db, "SELECT COUNT(*) AS c, COALESCE(MAX(id),0) AS m,
                          COALESCE(MAX(COALESCE(updated_at, created_at)), '') AS last
                   FROM users_rating");
    $v = one($db, "SELECT COUNT(*) AS c, COALESCE(MAX(id),0) AS m FROM videos");

    $out = [
        'success' => true,
        'tracks'  => ($t['c'] ?? 0) . ':' . ($t['m'] ?? 0),
        'plays'   => (string)($t['plays'] ?? 0),
        'albums'  => ($a['c'] ?? 0) . ':' . ($a['m'] ?? 0),
        'ratings' => ($r['c'] ?? 0) . ':' . ($r['m'] ?? 0) . ':' . ($r['last'] ?? ''),
        'videos'  => ($v['c'] ?? 0) . ':' . ($v['m'] ?? 0),
    ];

    if ($userId > 0) {
        $u = one($db, "SELECT coins, diamonds FROM users WHERE id = " . $userId . " LIMIT 1");
        if ($u) {
            $out['coins']    = (int)$u['coins'];
            $out['diamonds'] = (int)($u['diamonds'] ?? 0);
        }
    }

    echo json_encode($out, JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'server error']);
}
