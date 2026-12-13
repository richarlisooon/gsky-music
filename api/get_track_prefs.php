<?php
require_once __DIR__ . '/config.php';
api_headers();

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

$userId = (int)($_GET['user_id'] ?? 0);
if ($userId <= 0) {
    http_response_code(400);
    die(json_encode(['success' => false, 'error' => 'Invalid user_id']));
}

$db = db_connect();

// Таблица могла не существовать если пользователь новый
$db->query("
    CREATE TABLE IF NOT EXISTS user_track_prefs (
        user_id          INT NOT NULL,
        audio            VARCHAR(500) NOT NULL,
        skips            INT NOT NULL DEFAULT 0,
        listens_total    INT NOT NULL DEFAULT 0,
        listens_weighted FLOAT NOT NULL DEFAULT 0,
        updated_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, audio(255))
    )
");

$stmt = $db->prepare("
    SELECT audio, skips, listens_total, listens_weighted
    FROM user_track_prefs
    WHERE user_id = ?
");
$stmt->bind_param('i', $userId);
$stmt->execute();
$result = $stmt->get_result();

$prefs = [];
while ($row = $result->fetch_assoc()) {
    $prefs[] = [
        'audio'            => $row['audio'],
        'skips'            => (int)$row['skips'],
        'listens_total'    => (int)$row['listens_total'],
        'listens_weighted' => (float)$row['listens_weighted'],
    ];
}

$stmt->close();
$db->close();

echo json_encode(['success' => true, 'prefs' => $prefs]);
?>
