<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST');
header('Access-Control-Allow-Headers: Content-Type');

require_once __DIR__ . '/config.php';

$db = new mysqli(DB_HOST, DB_USER, DB_PASS, DB_NAME);
$db->set_charset('utf8mb4');

// Добавляем колонку gain если её нет (один раз, потом операция мгновенная).
// NOTE: синтаксис "ADD COLUMN IF NOT EXISTS" есть только в MariaDB —
// на MySQL 8.x запрос падает с syntax error (на PHP 8+ ещё и исключением),
// поэтому проверяем наличие колонки вручную.
$gainCol = $db->query("SHOW COLUMNS FROM tracks LIKE 'gain'");
if ($gainCol && $gainCol->num_rows === 0) {
    $db->query("ALTER TABLE tracks ADD COLUMN gain FLOAT NULL DEFAULT NULL");
}

$method = $_SERVER['REQUEST_METHOD'];

// ── GET ?ids[]=1&ids[]=2&ids[]=3
// Возвращает { "1": 1.23, "5": 0.87, ... } — только треки у которых gain уже есть
if ($method === 'GET') {
    $ids = array_filter(array_map('intval', (array)($_GET['ids'] ?? [])));
    if (empty($ids)) {
        echo json_encode(['success' => true, 'data' => (object)[]]);
        exit;
    }
    $ids = array_slice($ids, 0, 200);
    $placeholders = implode(',', array_fill(0, count($ids), '?'));
    $types = str_repeat('i', count($ids));

    $stmt = $db->prepare("SELECT id, gain FROM tracks WHERE id IN ($placeholders) AND gain IS NOT NULL");
    $stmt->bind_param($types, ...$ids);
    $stmt->execute();
    $result = $stmt->get_result();

    $data = [];
    while ($row = $result->fetch_assoc()) {
        $data[(string)$row['id']] = (float)$row['gain'];
    }

    echo json_encode(['success' => true, 'data' => $data]);
    exit;
}

// ── POST { "id": 42, "gain": 1.23 }
// или батч: { "batch": [ { "id": 42, "gain": 1.23 }, ... ] }
if ($method === 'POST') {
    $input = json_decode(file_get_contents('php://input'), true);
    if (!$input) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Invalid JSON']);
        exit;
    }

    $items = isset($input['batch']) ? $input['batch'] : [$input];

    $stmt = $db->prepare("UPDATE tracks SET gain = ? WHERE id = ?");
    $saved = 0;
    foreach ($items as $item) {
        if (!isset($item['id'], $item['gain'])) continue;
        $gain = (float)$item['gain'];
        $id   = (int)$item['id'];
        if ($id <= 0 || $gain <= 0) continue;
        $stmt->bind_param('di', $gain, $id);
        $stmt->execute();
        if ($stmt->affected_rows > 0) $saved++;
    }

    echo json_encode(['success' => true, 'saved' => $saved]);
    exit;
}

http_response_code(405);
echo json_encode(['success' => false, 'error' => 'Method not allowed']);