<?php
// Временный диагностический скрипт.
// Использование: debug_feat_coins.php?track_id=684
// После диагностики — удалить с сервера.

require_once __DIR__ . '/config.php';
header('Content-Type: application/json; charset=utf-8');

$db = db_connect();
$trackId = (int)($_GET['track_id'] ?? 0);
if (!$trackId) {
    echo json_encode(['error' => 'track_id required']);
    exit;
}

$out = [];

// 1. Данные трека и автора
$r = $db->query("SELECT t.id, t.title, t.artist, u.id AS author_id
                  FROM tracks t
                  LEFT JOIN users u ON u.username = t.artist
                  WHERE t.id = $trackId");
$out['track'] = $r ? $r->fetch_all(MYSQLI_ASSOC) : $db->error;

// 2. Строки в track_feats для этого трека
$r = $db->query("SELECT * FROM track_feats WHERE track_id = $trackId");
$out['track_feats'] = $r ? $r->fetch_all(MYSQLI_ASSOC) : $db->error;

// 3. Тот же запрос, что использует coins.php для сбора получателей
$stmt = $db->prepare(
    "SELECT DISTINCT COALESCE(tf.user_id, u.id) AS uid, tf.user_id AS tf_user_id, tf.username AS tf_username, u.id AS matched_user_id
     FROM track_feats tf
     LEFT JOIN users u ON u.username = tf.username
     WHERE tf.track_id = ?"
);
$stmt->bind_param('i', $trackId);
$stmt->execute();
$out['recipient_query_result'] = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);
$stmt->close();

// 4. Последние транзакции author_listen по этому треку
$trackIdStr = (string)$trackId;
$stmt2 = $db->prepare(
    "SELECT ct.*, u.username
     FROM coin_transactions ct
     LEFT JOIN users u ON u.id = ct.user_id
     WHERE ct.reason = 'author_listen' AND ct.ref_id = ?
     ORDER BY ct.created_at DESC LIMIT 20"
);
$stmt2->bind_param('s', $trackIdStr);
$stmt2->execute();
$out['author_listen_transactions'] = $stmt2->get_result()->fetch_all(MYSQLI_ASSOC);
$stmt2->close();

// 5. Последние транзакции listen по этому треку (кто и когда слушал)
$stmt3 = $db->prepare(
    "SELECT ct.*, u.username
     FROM coin_transactions ct
     LEFT JOIN users u ON u.id = ct.user_id
     WHERE ct.reason = 'listen' AND ct.ref_id = ?
     ORDER BY ct.created_at DESC LIMIT 20"
);
$stmt3->bind_param('s', $trackIdStr);
$stmt3->execute();
$out['listen_transactions'] = $stmt3->get_result()->fetch_all(MYSQLI_ASSOC);
$stmt3->close();

echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
$db->close();