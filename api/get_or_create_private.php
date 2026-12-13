<?php
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/db.php';

$input = json_decode(file_get_contents('php://input'), true);

$user_id = intval($input['user_id'] ?? 0);
$partner_id = intval($input['partner_id'] ?? 0);

if (!$user_id || !$partner_id) {
    echo json_encode(['success' => false, 'error' => 'user_id and partner_id required']);
    exit;
}

if ($user_id === $partner_id) {
    echo json_encode(['success' => false, 'error' => 'Cannot create conversation with yourself']);
    exit;
}

try {
    // Ищем существующую личную беседу между этими двумя пользователями
    $sql = "
        SELECT c.id FROM conversations c
        JOIN conversation_members cm1 ON cm1.conversation_id = c.id AND cm1.user_id = ?
        JOIN conversation_members cm2 ON cm2.conversation_id = c.id AND cm2.user_id = ?
        WHERE c.type = 'private'
        LIMIT 1
    ";
    $stmt = $pdo->prepare($sql);
    $stmt->execute([$user_id, $partner_id]);
    $existing = $stmt->fetch(PDO::FETCH_ASSOC);

    if ($existing) {
        echo json_encode(['success' => true, 'conversation_id' => intval($existing['id']), 'created' => false]);
        exit;
    }

    // Создаём новую беседу
    $pdo->beginTransaction();

    $stmt = $pdo->prepare("INSERT INTO conversations (type) VALUES ('private')");
    $stmt->execute();
    $convId = $pdo->lastInsertId();

    $stmt = $pdo->prepare("INSERT INTO conversation_members (conversation_id, user_id, last_read_at) VALUES (?, ?, NOW())");
    $stmt->execute([$convId, $user_id]);
    $stmt->execute([$convId, $partner_id]);

    $pdo->commit();

    echo json_encode(['success' => true, 'conversation_id' => intval($convId), 'created' => true]);
} catch (Exception $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
