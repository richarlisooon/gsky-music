<?php
require_once __DIR__ . '/config.php';
api_headers();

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

$db = db_connect();

// Создаём таблицу если не существует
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

$action = $data['action'] ?? 'save'; // 'save' | 'clear'
$audio  = isset($data['audio']) ? trim($data['audio']) : null;

try {
    if ($action === 'save' && $audio) {
        // Upsert одного трека
        $skips    = (int)($data['skips']            ?? 0);
        $total    = (int)($data['listens_total']    ?? 0);
        $weighted = (float)($data['listens_weighted'] ?? 0);

        $stmt = $db->prepare("
            INSERT INTO user_track_prefs (user_id, audio, skips, listens_total, listens_weighted)
            VALUES (?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                skips            = VALUES(skips),
                listens_total    = VALUES(listens_total),
                listens_weighted = VALUES(listens_weighted)
        ");
        $stmt->bind_param('isiid', $userId, $audio, $skips, $total, $weighted);
        $stmt->execute();
        $stmt->close();
        echo json_encode(['success' => true, 'action' => 'saved']);

    } elseif ($action === 'save_all') {
        // Массовый upsert — JS шлёт весь _signals разом
        // data['prefs'] = [ { audio, skips, listens_total, listens_weighted }, ... ]
        $prefs = $data['prefs'] ?? [];
        if (!is_array($prefs) || empty($prefs)) {
            echo json_encode(['success' => true, 'action' => 'save_all', 'saved' => 0]);
            $db->close(); exit;
        }

        $stmt = $db->prepare("
            INSERT INTO user_track_prefs (user_id, audio, skips, listens_total, listens_weighted)
            VALUES (?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                skips            = VALUES(skips),
                listens_total    = VALUES(listens_total),
                listens_weighted = VALUES(listens_weighted)
        ");

        $db->begin_transaction();
        $saved = 0;
        foreach ($prefs as $p) {
            $a = isset($p['audio']) ? trim($p['audio']) : null;
            if (!$a) continue;
            $s  = (int)($p['skips']            ?? 0);
            $t  = (int)($p['listens_total']    ?? 0);
            $w  = (float)($p['listens_weighted'] ?? 0);
            $stmt->bind_param('isiid', $userId, $a, $s, $t, $w);
            $stmt->execute();
            $saved++;
        }
        $db->commit();
        $stmt->close();
        echo json_encode(['success' => true, 'action' => 'save_all', 'saved' => $saved]);

    } elseif ($action === 'clear' && $audio) {
        // Обнулить конкретный трек (снятие дизлайка)
        $stmt = $db->prepare("
            INSERT INTO user_track_prefs (user_id, audio, skips, listens_total, listens_weighted)
            VALUES (?, ?, 0, 0, 0)
            ON DUPLICATE KEY UPDATE skips = 0, listens_total = 0, listens_weighted = 0
        ");
        $stmt->bind_param('is', $userId, $audio);
        $stmt->execute();
        $stmt->close();
        echo json_encode(['success' => true, 'action' => 'cleared']);

    } else {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Unknown action or missing audio']);
    }

} catch (Exception $e) {
    if ($db->in_transaction) $db->rollback();
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
?>
