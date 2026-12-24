<?php
require_once __DIR__ . '/shop_catalog.php';

// Старые релизы без темы сохраняют оформление сайта. DDL выполняется до транзакций.
function ensure_release_theme_column(mysqli $db): void {
    if (!$db->query("SHOW COLUMNS FROM albums LIKE 'release_theme'")->num_rows) {
        try {
            $db->query("ALTER TABLE albums ADD COLUMN release_theme VARCHAR(32) NULL DEFAULT NULL");
        } catch (mysqli_sql_exception $e) {
            if ($e->getCode() !== 1060) throw $e; // параллельный первый запрос
        }
    }
}

// Для постоянных тем достаточно истории покупок. У релиза нет глобального «надетого» предмета.
function release_themes_owned(mysqli $db, int $userId): array {
    global $RELEASE_THEMES;
    if (!$userId) return [];
    $stmt = $db->prepare("SELECT DISTINCT item_id FROM shop_purchases WHERE user_id=? AND item_type='release_theme'");
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $ids = array_column($stmt->get_result()->fetch_all(MYSQLI_ASSOC), 'item_id');
    return array_values(array_intersect(array_merge(array_keys($RELEASE_THEMES), ['annual_release']), $ids));
}

function release_theme_allowed(mysqli $db, int $userId, string $artist, string $theme): bool {
    if (!$userId || !in_array($theme, release_themes_owned($db, $userId), true)) return false;
    $stmt = $db->prepare('SELECT username FROM users WHERE id=?');
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    return ($stmt->get_result()->fetch_assoc()['username'] ?? null) === $artist;
}
