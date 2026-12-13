<?php
/**
 * suggestions_common.php — общие функции «Предложки».
 * Подключается из suggestions.php, feat_invite.php (снапшот уведомлений)
 * и chat_stream.php (SSE-пуш уведомлений администраторам).
 */

const SUGGESTION_MAX_LEN = 2000;

/** Создаёт таблицы предложки при первом обращении, если их ещё нет — ручная миграция не нужна. */
function ensure_suggestions_tables(mysqli $db): void {
    static $done = false;
    if ($done) return;
    $done = true;

    $db->query("CREATE TABLE IF NOT EXISTS suggestions (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        message TEXT NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_sugg_created (created_at),
        INDEX idx_sugg_user (user_id, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    $db->query("CREATE TABLE IF NOT EXISTS suggestion_notifications (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        admin_id INT NOT NULL,
        suggestion_id INT UNSIGNED NOT NULL,
        is_read TINYINT(1) NOT NULL DEFAULT 0,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_admin_sugg (admin_id, suggestion_id),
        INDEX idx_admin_unread (admin_id, is_read)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
}

/** Является ли пользователь администратором. */
function suggestions_is_admin(mysqli $db, int $userId): bool {
    if ($userId <= 0) return false;
    $stmt = $db->prepare("SELECT role FROM users WHERE id = ? LIMIT 1");
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    return $row && ($row['role'] ?? '') === 'admin';
}

/**
 * Непрочитанные уведомления о предложениях для администратора.
 * Для не-админов (и если таблиц ещё нет) возвращает пустой массив,
 * поэтому безопасно вызывать для любого пользователя.
 */
function fetch_suggestion_notifications(mysqli $db, int $userId): array {
    if ($userId <= 0) return [];
    try {
        $stmt = $db->prepare("
            SELECT sn.id, sn.suggestion_id, s.message, s.user_id AS from_user_id,
                   UNIX_TIMESTAMP(s.created_at) AS ts, u.username, u.avatar
            FROM suggestion_notifications sn
            JOIN users me ON me.id = sn.admin_id AND me.role = 'admin'
            JOIN suggestions s ON s.id = sn.suggestion_id
            LEFT JOIN users u ON u.id = s.user_id
            WHERE sn.admin_id = ? AND sn.is_read = 0
            ORDER BY sn.id DESC
            LIMIT 50
        ");
        if (!$stmt) return [];
        $stmt->bind_param('i', $userId);
        $stmt->execute();
        $rows = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);
        $stmt->close();
    } catch (Throwable $e) {
        return []; // таблиц ещё нет — уведомлений тоже
    }

    $out = [];
    foreach ($rows as $r) {
        $msg = (string)$r['message'];
        $out[] = [
            'id'            => (int)$r['id'],
            'suggestion_id' => (int)$r['suggestion_id'],
            'username'      => $r['username'] ?? 'Удалённый пользователь',
            'avatar'        => $r['avatar'] ?: 'images/default-avatar.png',
            'preview'       => mb_strlen($msg) > 140 ? mb_substr($msg, 0, 140) . '…' : $msg,
            'ts'            => (int)$r['ts'],
        ];
    }
    return $out;
}
