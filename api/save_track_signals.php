<?php
require_once __DIR__ . '/config.php';
api_headers();

// Поддержка preflight OPTIONS
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    die(json_encode(['success' => false, 'error' => 'Method not allowed']));
}

$data = json_decode(file_get_contents('php://input'), true);
if (json_last_error() !== JSON_ERROR_NONE || !isset($data['user_id'])) {
    http_response_code(400);
    die(json_encode(['success' => false, 'error' => 'Invalid JSON or missing user_id']));
}

$userId = (int)$data['user_id'];
if ($userId <= 0) {
    http_response_code(400);
    die(json_encode(['success' => false, 'error' => 'Invalid user_id']));
}

// action: 'save' — сохранить данные трека, 'clear' — обнулить конкретный трек
$action   = $data['action']   ?? 'save';   // 'save' | 'clear'
$audioPath = isset($data['audio']) ? trim($data['audio']) : null;

if (!$audioPath) {
    http_response_code(400);
    die(json_encode(['success' => false, 'error' => 'audio path required']));
}

$db = db_connect();

try {
    // Создаём таблицу если не существует (идемпотентно)
    $db->query("
        CREATE TABLE IF NOT EXISTS user_track_signals (
            id           INT AUTO_INCREMENT PRIMARY KEY,
            user_id      INT NOT NULL,
            audio        VARCHAR(500) NOT NULL,
            skips        INT NOT NULL DEFAULT 0,
            listen_total INT NOT NULL DEFAULT 0,
            listen_weighted FLOAT NOT NULL DEFAULT 0,
            updated_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY unique_user_audio (user_id, audio(255))
        )
    ");

    if ($action === 'clear') {
        // Сброс сигналов трека в ноль (при снятии дизлайка)
        $stmt = $db->prepare("
            INSERT INTO user_track_signals (user_id, audio, skips, listen_total, listen_weighted)
            VALUES (?, ?, 0, 0, 0)
            ON DUPLICATE KEY UPDATE skips = 0, listen_total = 0, listen_weighted = 0
        ");
        $stmt->bind_param('is', $userId, $audioPath);
        $stmt->execute();
        $stmt->close();

        echo json_encode(['success' => true, 'action' => 'cleared', 'audio' => $audioPath]);

    } elseif ($action === 'save') {
        // Сохраняем скипы и listen-историю (полный upsert)
        $skips          = (int)($data['skips']          ?? 0);
        $listenTotal    = (int)($data['listen_total']   ?? 0);
        $listenWeighted = (float)($data['listen_weighted'] ?? 0);

        $stmt = $db->prepare("
            INSERT INTO user_track_signals (user_id, audio, skips, listen_total, listen_weighted)
            VALUES (?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                skips           = VALUES(skips),
                listen_total    = VALUES(listen_total),
                listen_weighted = VALUES(listen_weighted)
        ");
        $stmt->bind_param('isid', $userId, $audioPath, $skips, $listenTotal);
        // listen_weighted — float, биндим отдельно через execute с массивом не поддерживается,
        // поэтому делаем через prepared statement с типом d
        $stmt->close();

        // Пересобираем с правильными типами
        $stmt = $db->prepare("
            INSERT INTO user_track_signals (user_id, audio, skips, listen_total, listen_weighted)
            VALUES (?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                skips           = VALUES(skips),
                listen_total    = VALUES(listen_total),
                listen_weighted = VALUES(listen_weighted)
        ");
        $stmt->bind_param('isiid', $userId, $audioPath, $skips, $listenTotal, $listenWeighted);
        $stmt->execute();
        $stmt->close();

        echo json_encode(['success' => true, 'action' => 'saved', 'audio' => $audioPath]);

    } else {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => "Unknown action: $action"]);
    }

} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
?>
