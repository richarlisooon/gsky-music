<?php
// Отрицательные номера не пересекаются с id шахматных уведомлений.
function royale_invites(mysqli $db, int $user): array {
    $table = $db->query("SHOW TABLES LIKE 'royale_matches'");
    if (!$table || !$table->num_rows) return [];
    $result = $db->query("SELECT -r.id AS id, 'royale' AS game, r.from_user, r.created_at, u.username, u.avatar
        FROM royale_matches r JOIN users u ON u.id=r.from_user
        WHERE r.to_user=$user AND r.status='pending' AND r.created_at > NOW() - INTERVAL 2 MINUTE
        ORDER BY r.id DESC LIMIT 20");
    return $result->fetch_all(MYSQLI_ASSOC);
}
