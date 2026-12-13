<?php
// debug_analyze.php — смотрим что реально возвращает python
// ⚠️ Удали после использования!
header('Content-Type: text/html; charset=utf-8');

$python      = 'python3';
$script_path = __DIR__ . '/../analyze.py';
$web_root    = __DIR__ . '/../';

require_once __DIR__ . '/config.php';
$db = db_connect();
$db->set_charset('utf8mb4');

// Берём первые 3 трека
$res = $db->query("SELECT id, title, audio FROM tracks LIMIT 3");
$tracks = $res->fetch_all(MYSQLI_ASSOC);
?>
<!DOCTYPE html>
<html><head><meta charset="utf-8">
<style>
body { font-family: monospace; background:#111; color:#eee; padding:20px; }
pre  { background:#1e1e1e; padding:12px; border-radius:6px; white-space:pre-wrap; word-break:break-all; }
.ok  { color:#4caf50; } .err { color:#f44336; } .warn { color:#ff9800; }
</style></head><body>
<h2>🔍 Диагностика analyze.py</h2>

<h3>Пути</h3>
<pre>script_path: <?= $script_path ?>

exists: <?= file_exists($script_path) ? '✅ да' : '❌ НЕТ' ?>

web_root: <?= $web_root ?>
</pre>

<h3>Python версия</h3>
<pre><?= shell_exec("$python --version 2>&1") ?></pre>

<h3>Тест на треках</h3>
<?php foreach ($tracks as $t): ?>
<?php
    $file_path = realpath($web_root . ltrim($t['audio'], '/'));
    echo "<h4>#{$t['id']} — " . htmlspecialchars($t['title']) . "</h4>";
    echo "<pre>audio поле: " . htmlspecialchars($t['audio']) . "\n";
    echo "abs path:   " . ($file_path ?: '❌ realpath вернул false') . "\n";
    echo "exists:     " . ($file_path && file_exists($file_path) ? '✅ да' : '❌ нет') . "</pre>";

    if ($file_path && file_exists($file_path)) {
        $escaped = escapeshellarg($file_path);
        $cmd = "$python $script_path $escaped 2>&1";
        echo "<pre>CMD: " . htmlspecialchars($cmd) . "</pre>";
        $output = shell_exec($cmd);
        echo "<pre>RAW OUTPUT:\n" . htmlspecialchars($output) . "</pre>";

        // Пробуем парсить JSON
        $json = json_decode($output, true);
        if ($json) {
            echo "<p class='ok'>✅ JSON валидный: " . htmlspecialchars(json_encode($json, JSON_UNESCAPED_UNICODE)) . "</p>";
        } else {
            echo "<p class='err'>❌ JSON невалидный. Причина: " . json_last_error_msg() . "</p>";

            // Ищем JSON в выводе (если перед ним есть мусор)
            preg_match('/\{.*\}/s', $output, $matches);
            if ($matches) {
                $clean = json_decode($matches[0], true);
                echo "<p class='warn'>⚠️ Нашли JSON внутри вывода: " . htmlspecialchars($matches[0]) . "</p>";
            }
        }
    }
?>
<?php endforeach; ?>

<h3>Тест librosa напрямую</h3>
<pre><?= shell_exec("$python -c \"import librosa; print('librosa ok:', librosa.__version__)\" 2>&1") ?></pre>

<h3>Stderr отдельно (через тmp файл)</h3>
<?php
$track = $tracks[0];
$file_path = realpath($web_root . ltrim($track['audio'], '/'));
if ($file_path && file_exists($file_path)) {
    $escaped = escapeshellarg($file_path);
    $tmp_out = '/tmp/analyze_stdout.txt';
    $tmp_err = '/tmp/analyze_stderr.txt';
    exec("$python $script_path $escaped > $tmp_out 2> $tmp_err");
    echo "<b>STDOUT:</b><pre>" . htmlspecialchars(file_get_contents($tmp_out)) . "</pre>";
    echo "<b>STDERR:</b><pre>" . htmlspecialchars(file_get_contents($tmp_err)) . "</pre>";
}
?>

</body></html>