<?php
header('Content-Type: text/plain; charset=utf-8');
require_once __DIR__ . '/config.php';

$db = new mysqli(DB_HOST, DB_USER, DB_PASS, DB_NAME);
if ($db->connect_error) die('DB error: ' . $db->connect_error);
$db->set_charset('utf8mb4');

$userId = (int)($_GET['user_id'] ?? 0);
if (!$userId) die('Добавь ?user_id=ХХХ к URL');

// Шаг 1: первый дизлайк
$r = $db->query("SELECT track_audio FROM track_dislikes WHERE user_id=$userId LIMIT 1");
$firstDislike = $r->fetch_assoc()['track_audio'];
echo "Первый дизлайк: $firstDislike\n";

// Шаг 2: ищем точно
$safe = $db->real_escape_string($firstDislike);
$r2 = $db->query("SELECT id, audio FROM tracks WHERE audio='$safe' LIMIT 1");
echo "Точный поиск: " . ($r2->num_rows > 0 ? "НАЙДЕН id=".$r2->fetch_assoc()['id'] : "НЕ НАЙДЕН") . "\n";

// Шаг 3: ищем по LIKE
$filename = basename($firstDislike);
$safeF = $db->real_escape_string($filename);
$r3 = $db->query("SELECT id, audio FROM tracks WHERE audio LIKE '%$safeF%' LIMIT 3");
echo "LIKE поиск по '$filename': " . $r3->num_rows . " результатов\n";
while ($row = $r3->fetch_assoc()) echo "  -> " . $row['audio'] . "\n";

// Шаг 4: простой count без JOIN
$r4 = $db->query("SELECT COUNT(*) as cnt FROM track_dislikes WHERE user_id=$userId");
echo "\nВсего дизлайков: " . $r4->fetch_assoc()['cnt'] . "\n";

$r5 = $db->query("SELECT COUNT(*) as cnt FROM tracks WHERE audio LIKE 'music/mp3/track_%'");
echo "Треков типа track_XXXXX в tracks: " . $r5->fetch_assoc()['cnt'] . "\n";

// Шаг 5: пересечение вручную — берём 10 дизлайков и проверяем каждый
echo "\nПроверка первых 10 дизлайков по одному:\n";
$r6 = $db->query("SELECT track_audio FROM track_dislikes WHERE user_id=$userId LIMIT 10");
while ($row = $r6->fetch_assoc()) {
    $a = $db->real_escape_string($row['track_audio']);
    $check = $db->query("SELECT id FROM tracks WHERE audio='$a' LIMIT 1");
    $found = ($check && $check->num_rows > 0) ? "OK" : "НЕТ";
    echo "  [$found] " . $row['track_audio'] . "\n";
}

$db->close();