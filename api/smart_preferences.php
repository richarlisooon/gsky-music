<?php
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
// CREATE TABLE выполняется один раз при деплое (см. create_indexes.sql)
$method = $_SERVER['REQUEST_METHOD'];

// ── GET: загрузить предпочтения ──────────────────────────────
if ($method === 'GET') {
    $userId = isset($_GET['user_id']) ? (int)$_GET['user_id'] : 0;
    if (!$userId) {
        die(json_encode(['success' => false, 'error' => 'user_id required']));
    }

    $stmt = $db->prepare("SELECT prefs_json FROM smart_preferences WHERE user_id = ?");
    $stmt->bind_param("i", $userId);
    $stmt->execute();
    $result = $stmt->get_result();

    if ($row = $result->fetch_assoc()) {
        echo json_encode(['success' => true, 'preferences' => json_decode($row['prefs_json'], true)]);
    } else {
        echo json_encode(['success' => true, 'preferences' => null]); // нет сохранённых — вернём null
    }
    $db->close();
    exit;
}

// ── POST: сохранить предпочтения ─────────────────────────────
if ($method === 'POST') {
    $json = file_get_contents('php://input');
    $data = json_decode($json, true);

    if (!isset($data['user_id']) || !isset($data['preferences'])) {
        http_response_code(400);
        die(json_encode(['success' => false, 'error' => 'user_id and preferences required']));
    }

    $userId    = (int)$data['user_id'];
    $prefsJson = json_encode($data['preferences']);

    // Upsert
    $stmt = $db->prepare("
        INSERT INTO smart_preferences (user_id, prefs_json)
        VALUES (?, ?)
        ON DUPLICATE KEY UPDATE prefs_json = VALUES(prefs_json)
    ");
    $stmt->bind_param("is", $userId, $prefsJson);

    if ($stmt->execute()) {
        echo json_encode(['success' => true]);
    } else {
        http_response_code(500);
        echo json_encode(['success' => false, 'error' => $stmt->error]);
    }
    $db->close();
    exit;
}

http_response_code(405);
echo json_encode(['success' => false, 'error' => 'Method not allowed']);
$db->close();
?>