<?php
header('Content-Type: application/json');

require_once __DIR__ . '/config.php';
$db = db_connect();
if ($db->connect_error) die(json_encode(['error' => 'DB fail']));
$db->set_charset('utf8mb4');

// Синхронизируем username в track_feats из таблицы users
$fixed = [];
$r = $db->query("SELECT tf.id, tf.user_id, tf.username AS old_name, u.username AS real_name
                 FROM track_feats tf
                 JOIN users u ON u.id = tf.user_id
                 WHERE tf.username != u.username");

if ($r) {
    while ($row = $r->fetch_assoc()) {
        $id = (int)$row['id'];
        $realName = $db->real_escape_string($row['real_name']);
        $db->query("UPDATE track_feats SET username='$realName' WHERE id=$id");
        $fixed[] = [
            'id' => $id,
            'user_id' => $row['user_id'],
            'old' => $row['old_name'],
            'new' => $row['real_name'],
        ];
    }
}

echo json_encode([
    'success' => true,
    'fixed_count' => count($fixed),
    'fixed' => $fixed,
], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);

$db->close();