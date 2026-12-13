<?php
/**
 * auto_analyze.php
 * Вызывается после загрузки трека — анализирует файл и возвращает теги.
 * 
 * POST: { "file_path": "music/artist/track.mp3" }
 * Ответ: { "success": true, "tags": ["быстрая","минор",...], "bpm": 128, "genres": [{"genre":"Electronic","style":"Trap","confidence":0.45}] }
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

$python      = 'python3';
$script_path = __DIR__ . '/../analyze.py';
$web_root    = __DIR__ . '/../';

$input = json_decode(file_get_contents('php://input'), true);
$rel_path = $input['file_path'] ?? null;

if (!$rel_path) {
    echo json_encode(['success' => false, 'error' => 'file_path required']);
    exit;
}

$abs_path = realpath($web_root . ltrim($rel_path, '/'));

if (!$abs_path || !file_exists($abs_path)) {
    echo json_encode(['success' => false, 'error' => 'File not found: ' . $rel_path]);
    exit;
}

if (!file_exists($script_path)) {
    echo json_encode(['success' => false, 'error' => 'analyze.py not found']);
    exit;
}

$escaped = escapeshellarg($abs_path);
$output  = shell_exec("$python $script_path $escaped 2>&1");

if (!$output) {
    echo json_encode(['success' => false, 'error' => 'No output from python']);
    exit;
}

$data = json_decode($output, true);

if (!$data || !empty($data['error'])) {
    echo json_encode(['success' => false, 'error' => $data['error'] ?? 'Invalid response']);
    exit;
}

echo json_encode([
    'success' => true,
    'tags'    => $data['tags'],
    'bpm'     => $data['bpm'],
    'energy'  => $data['energy'],
    'genres'  => $data['genres'] ?? [],
]);
