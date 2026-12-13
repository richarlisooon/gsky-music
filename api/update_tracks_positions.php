<?php
header('Content-Type: application/json');

require_once __DIR__ . '/config.php';
$db = db_connect();

if ($db->connect_error) {
    die(json_encode(['success' => false, 'error' => 'DB connection failed']));
}

try {
    $db->query("CALL update_tracks_positions()");
    echo json_encode(['success' => true]);
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

$db->close();
?>