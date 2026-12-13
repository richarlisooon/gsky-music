<?php
/**
 * suggestions.php — «Предложка».
 *
 *   POST ?action=submit     {user_id, text}                — отправить предложение (любой вошедший пользователь)
 *   GET  ?action=list       requester_id[, before_id, limit] — список предложений (только admin)
 *   GET  ?action=notifications requester_id                — непрочитанные уведомления (только admin)
 *   POST ?action=delete     {requester_id, id}             — удалить предложение (только admin)
 *   POST ?action=mark_read  {requester_id[, ids]}          — отметить уведомления прочитанными (только admin)
 *
 * Авторизация — как в остальном API сайта (admin_roles.php): id пользователя
 * приходит от клиента, роль проверяется по таблице users.
 */
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/suggestions_common.php';
api_headers();

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

$db = db_connect();
ensure_suggestions_tables($db);

$action = $_GET['action'] ?? '';
$input  = $_SERVER['REQUEST_METHOD'] === 'GET'
    ? $_GET
    : (json_decode(file_get_contents('php://input'), true) ?: []);

function sg_fail(string $msg, int $code = 400): void {
    http_response_code($code);
    echo json_encode(['success' => false, 'error' => $msg], JSON_UNESCAPED_UNICODE);
    exit;
}

function sg_require_admin(mysqli $db, array $input): int {
    $uid = (int)($input['requester_id'] ?? 0);
    if (!$uid) sg_fail('Необходима авторизация', 403);
    if (!suggestions_is_admin($db, $uid)) sg_fail('Недостаточно прав', 403);
    return $uid;
}

try {

// ── ОТПРАВИТЬ ПРЕДЛОЖЕНИЕ ─────────────────────────────────────
if ($action === 'submit') {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') sg_fail('Method not allowed', 405);

    $userId = (int)($input['user_id'] ?? 0);
    if (!$userId) sg_fail('Необходима авторизация', 403);

    $text = (string)($input['text'] ?? '');
    $text = str_replace(["\r\n", "\r"], "\n", $text);
    $text = preg_replace('/(?![\n\t])\p{Cc}/u', '', $text) ?? '';     // убираем управляющие символы (эмодзи/ZWJ не трогаем)
    $text = preg_replace("/\n{4,}/", "\n\n\n", $text);              // не больше 2 пустых строк подряд
    $text = trim($text);

    if ($text === '') sg_fail('Напиши, что ты хочешь предложить');
    if (mb_strlen($text) > SUGGESTION_MAX_LEN) sg_fail('Слишком длинное сообщение (максимум ' . SUGGESTION_MAX_LEN . ' символов)');

    // Пользователь должен существовать
    $st = $db->prepare("SELECT id FROM users WHERE id = ? LIMIT 1");
    $st->bind_param('i', $userId);
    $st->execute();
    $exists = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$exists) sg_fail('Пользователь не найден', 403);

    // Защита от спама: не чаще раза в 30 секунд и не больше 20 в сутки
    $st = $db->prepare("
        SELECT SUM(created_at > NOW() - INTERVAL 30 SECOND) AS recent,
               COUNT(*) AS day_total
        FROM suggestions
        WHERE user_id = ? AND created_at > NOW() - INTERVAL 1 DAY
    ");
    $st->bind_param('i', $userId);
    $st->execute();
    $lim = $st->get_result()->fetch_assoc();
    $st->close();
    if ((int)($lim['recent'] ?? 0) > 0)    sg_fail('Подожди немного перед отправкой следующего предложения', 429);
    if ((int)($lim['day_total'] ?? 0) >= 20) sg_fail('Достигнут дневной лимит предложений. Попробуй завтра', 429);

    $db->begin_transaction();
    $st = $db->prepare("INSERT INTO suggestions (user_id, message) VALUES (?, ?)");
    $st->bind_param('is', $userId, $text);
    $st->execute();
    $suggestionId = (int)$db->insert_id;
    $st->close();

    // Уведомление каждому администратору (кроме автора, если он сам админ)
    $st = $db->prepare("
        INSERT INTO suggestion_notifications (admin_id, suggestion_id)
        SELECT id, ? FROM users WHERE role = 'admin' AND id <> ?
    ");
    $st->bind_param('ii', $suggestionId, $userId);
    $st->execute();
    $st->close();
    $db->commit();

    echo json_encode(['success' => true, 'id' => $suggestionId], JSON_UNESCAPED_UNICODE);
}

// ── СПИСОК (admin) ───────────────────────────────────────────
elseif ($action === 'list') {
    $adminId  = sg_require_admin($db, $input);
    $limit    = max(1, min(100, (int)($input['limit'] ?? 50)));
    $beforeId = (int)($input['before_id'] ?? 0);

    $sql = "
        SELECT s.id, s.user_id, s.message, s.created_at, UNIX_TIMESTAMP(s.created_at) AS ts,
               u.username, u.avatar,
               EXISTS(SELECT 1 FROM suggestion_notifications sn
                      WHERE sn.suggestion_id = s.id AND sn.admin_id = ? AND sn.is_read = 0) AS is_new
        FROM suggestions s
        LEFT JOIN users u ON u.id = s.user_id
        " . ($beforeId ? "WHERE s.id < ?" : "") . "
        ORDER BY s.id DESC
        LIMIT " . ($limit + 1);
    $st = $db->prepare($sql);
    if ($beforeId) $st->bind_param('ii', $adminId, $beforeId);
    else           $st->bind_param('i', $adminId);
    $st->execute();
    $rows = $st->get_result()->fetch_all(MYSQLI_ASSOC);
    $st->close();

    $hasMore = count($rows) > $limit;
    if ($hasMore) array_pop($rows);

    $items = array_map(fn($r) => [
        'id'         => (int)$r['id'],
        'text'       => $r['message'],
        'created_at' => $r['created_at'],
        'ts'         => (int)$r['ts'],
        'is_new'     => (bool)$r['is_new'],
        'user'       => [
            'id'       => (int)$r['user_id'],
            'username' => $r['username'] ?? 'Удалённый пользователь',
            'avatar'   => $r['avatar'] ?: 'images/default-avatar.png',
        ],
    ], $rows);

    $total = (int)$db->query("SELECT COUNT(*) FROM suggestions")->fetch_row()[0];

    $st = $db->prepare("SELECT COUNT(*) FROM suggestion_notifications WHERE admin_id = ? AND is_read = 0");
    $st->bind_param('i', $adminId);
    $st->execute();
    $unread = (int)$st->get_result()->fetch_row()[0];
    $st->close();

    echo json_encode([
        'success'     => true,
        'suggestions' => $items,
        'total'       => $total,
        'unread'      => $unread,
        'has_more'    => $hasMore,
    ], JSON_UNESCAPED_UNICODE);
}

// ── НЕПРОЧИТАННЫЕ УВЕДОМЛЕНИЯ (admin, для вкладки в колокольчике) ──
elseif ($action === 'notifications') {
    $adminId = sg_require_admin($db, $input);
    echo json_encode([
        'success'       => true,
        'notifications' => fetch_suggestion_notifications($db, $adminId),
    ], JSON_UNESCAPED_UNICODE);
}

// ── УДАЛИТЬ (admin) ──────────────────────────────────────────
elseif ($action === 'delete') {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') sg_fail('Method not allowed', 405);
    sg_require_admin($db, $input);
    $id = (int)($input['id'] ?? 0);
    if (!$id) sg_fail('Не указано предложение');

    $db->begin_transaction();
    $st = $db->prepare("DELETE FROM suggestions WHERE id = ?");
    $st->bind_param('i', $id);
    $st->execute();
    $deleted = $st->affected_rows;
    $st->close();
    $st = $db->prepare("DELETE FROM suggestion_notifications WHERE suggestion_id = ?");
    $st->bind_param('i', $id);
    $st->execute();
    $st->close();
    $db->commit();

    echo json_encode(['success' => true, 'deleted' => $deleted], JSON_UNESCAPED_UNICODE);
}

// ── ПРОЧИТАНО (admin) ────────────────────────────────────────
elseif ($action === 'mark_read') {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') sg_fail('Method not allowed', 405);
    $adminId = sg_require_admin($db, $input);
    $ids = isset($input['ids']) && is_array($input['ids']) ? array_values(array_filter(array_map('intval', $input['ids']))) : [];

    if ($ids) {
        $ph = implode(',', array_fill(0, count($ids), '?'));
        $st = $db->prepare("UPDATE suggestion_notifications SET is_read = 1 WHERE admin_id = ? AND id IN ($ph)");
        $st->bind_param(str_repeat('i', count($ids) + 1), $adminId, ...$ids);
    } else {
        $st = $db->prepare("UPDATE suggestion_notifications SET is_read = 1 WHERE admin_id = ?");
        $st->bind_param('i', $adminId);
    }
    $st->execute();
    $st->close();
    echo json_encode(['success' => true], JSON_UNESCAPED_UNICODE);
}

else {
    sg_fail('Неизвестное действие');
}

} catch (Throwable $e) {
    try { $db->rollback(); } catch (Throwable $e2) {}
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Ошибка сервера'], JSON_UNESCAPED_UNICODE);
}
$db->close();
