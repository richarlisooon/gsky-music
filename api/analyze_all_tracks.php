<?php
/**
 * analyze_all_tracks.php
 * Прогоняет все треки без тегов через analyze.py и записывает теги в БД.
 * Автоматически конвертирует не-MP3 файлы через ffmpeg перед анализом.
 * ⚠️ Удали этот файл после использования!
 */

set_time_limit(0);
ignore_user_abort(true);
header('Content-Type: text/html; charset=utf-8');

?><!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>Анализ треков</title>
<style>
    body  { font-family: monospace; background: #111; color: #eee; padding: 20px; }
    .ok   { color: #4caf50; }
    .err  { color: #f44336; }
    .warn { color: #ff9800; }
    .skip { color: #555; }
    .info { color: #2196f3; }
    .conv { color: #9c27b0; }
    #log  { max-height: 600px; overflow-y: auto; border: 1px solid #333; padding: 10px; margin: 10px 0; }
    #stats { position: sticky; top: 0; background: #1a1a1a; padding: 10px; border-bottom: 1px solid #333; margin-bottom: 10px; }
</style>
</head>
<body>
<h2>🎵 Автоматический анализ треков</h2>
<p class="warn">⚠️ Не закрывай страницу до завершения!</p>

<div id="stats">Загрузка...</div>
<div id="log"></div>

<?php
flush();

// ── Подключение к БД ──────────────────────────────────────────────────
require_once __DIR__ . '/config.php';
$db = new mysqli(DB_HOST, DB_USER, DB_PASS, DB_NAME);
$db->set_charset('utf8mb4');

if ($db->connect_error) {
    die("<p class='err'>❌ Ошибка подключения: " . $db->connect_error . "</p>");
}

// ── Пути ──────────────────────────────────────────────────────────────
$python      = 'python3';
$script_path = __DIR__ . '/../analyze.py';
$web_root    = __DIR__ . '/../';
$ffmpeg      = __DIR__ . '/../ffmpeg_bin/ffmpeg';
$has_ffmpeg  = file_exists($ffmpeg);

if (!file_exists($script_path)) {
    die("<p class='err'>❌ analyze.py не найден: $script_path</p>");
}

// ── Режим ─────────────────────────────────────────────────────────────
$mode = $_GET['mode'] ?? 'outdated';

$OLD_TAGS = ['спокойная', 'энергичная', 'без слов', 'аи', 'без аи', 'иностранное', 'ии', 'без ии'];

if ($mode === 'all') {
    $result = $db->query("SELECT id, title, artist, audio, tags FROM tracks ORDER BY id");
} elseif ($mode === 'outdated') {
    $result = $db->query("SELECT id, title, artist, audio, tags FROM tracks ORDER BY id");
} else {
    $result = $db->query("SELECT id, title, artist, audio, tags FROM tracks WHERE tags IS NULL OR tags = '' ORDER BY id");
}

$all_fetched = $result->fetch_all(MYSQLI_ASSOC);

if ($mode === 'outdated') {
    $all_fetched = array_filter($all_fetched, function($track) use ($OLD_TAGS) {
        $tags_raw = trim($track['tags'] ?? '');
        if ($tags_raw === '') return true;
        $track_tags = array_map('trim', explode(',', mb_strtolower($tags_raw)));
        $track_tags = array_filter($track_tags);
        foreach ($track_tags as $tag) {
            if (!in_array($tag, $OLD_TAGS)) return false;
        }
        return true;
    });
    $all_fetched = array_values($all_fetched);
}

$tracks = $all_fetched;
$total  = count($tracks);

if ($total === 0) {
    echo "<p class='ok'>✅ Нет треков с устаревшими или пустыми тегами!</p>";
    echo "<p>
        <a href='?mode=outdated'>Устаревшие / без тегов</a> &nbsp;|&nbsp;
        <a href='?mode=all'>Все треки заново</a>
    </p>";
    echo "</body></html>";
    exit;
}

$mode_label = match($mode) {
    'all'      => 'все треки',
    'outdated' => 'устаревшие / без тегов',
    default    => 'треки без тегов',
};
$ffmpeg_status = $has_ffmpeg ? '✅ ffmpeg найден' : '⚠️ ffmpeg не найден (конвертация недоступна)';
echo "<script>document.getElementById('stats').innerHTML = 'Режим: <b>$mode_label</b> &nbsp;|&nbsp; Найдено: <b>$total</b> &nbsp;|&nbsp; $ffmpeg_status';</script>";
flush();

// ── Вспомогательные функции ───────────────────────────────────────────
function updateStats($done, $total, $ok, $err, $skip, $converted) {
    $pct = $total > 0 ? round($done / $total * 100) : 0;
    echo "<script>document.getElementById('stats').innerHTML = " .
         "' Прогресс: <b>$done / $total</b> ($pct%) &nbsp;|&nbsp; " .
         "✅ $ok &nbsp; ❌ $err &nbsp; ⏭ $skip &nbsp; 🔄 конвертировано: $converted';</script>";
    echo "<script>var l=document.getElementById('log'); l.scrollTop=l.scrollHeight;</script>";
    flush();
}

function log_line($html) {
    echo "<script>document.getElementById('log').innerHTML += " . json_encode($html . "<br>") . ";</script>";
    flush();
}

// ── Главный цикл ──────────────────────────────────────────────────────
$done = $ok = $err = $skip = $converted = 0;

$stmt = $db->prepare("UPDATE tracks SET tags = ?, bpm = ? WHERE id = ?");

foreach ($tracks as $track) {
    $done++;
    $id    = $track['id'];
    $title = htmlspecialchars($track['title']);
    $audio = $track['audio'];

    // Строим абсолютный путь к файлу
    $file_path = realpath($web_root . ltrim($audio, '/'));

    if (!$file_path || !file_exists($file_path)) {
        log_line("<span class='skip'>⏭ #$id $title — файл не найден: $audio</span>");
        $skip++;
        updateStats($done, $total, $ok, $err, $skip, $converted);
        continue;
    }

    // Проверяем расширение — нужна ли конвертация
    $ext = strtolower(pathinfo($file_path, PATHINFO_EXTENSION));
    $audioExts = ['ogg', 'wav', 'm4a', 'flac', 'aac', 'wma', 'opus', 'mp4'];
    $tmp_mp3 = null;

    if (in_array($ext, $audioExts)) {
        if (!$has_ffmpeg) {
            log_line("<span class='err'>❌ #$id $title — формат .$ext не поддерживается, ffmpeg не найден</span>");
            $err++;
            updateStats($done, $total, $ok, $err, $skip, $converted);
            continue;
        }

        // Конвертируем во временный MP3
        $tmp_mp3 = sys_get_temp_dir() . '/track_' . $id . '_' . time() . '.mp3';
        $esc_in  = escapeshellarg($file_path);
        $esc_out = escapeshellarg($tmp_mp3);
        shell_exec("$ffmpeg -y -i $esc_in -codec:a libmp3lame -qscale:a 2 $esc_out 2>&1");

        if (!file_exists($tmp_mp3)) {
            log_line("<span class='err'>❌ #$id $title — не удалось конвертировать из .$ext</span>");
            $err++;
            updateStats($done, $total, $ok, $err, $skip, $converted);
            continue;
        }

        log_line("<span class='conv'>🔄 #$id $title — конвертирован из .$ext в mp3</span>");
        $converted++;
        $analyze_path = $tmp_mp3;
    } else {
        $analyze_path = $file_path;
    }

    // Запускаем анализ
    $escaped = escapeshellarg($analyze_path);
    $output  = shell_exec("$python $script_path $escaped 2>&1");

    // Удаляем временный файл если был
    if ($tmp_mp3 && file_exists($tmp_mp3)) {
        unlink($tmp_mp3);
    }

    if (!$output) {
        log_line("<span class='err'>❌ #$id $title — нет ответа от python</span>");
        $err++;
        updateStats($done, $total, $ok, $err, $skip, $converted);
        continue;
    }

    $data = json_decode($output, true);

    if (!$data || !empty($data['error'])) {
        $msg = $data['error'] ?? 'invalid JSON';
        log_line("<span class='err'>❌ #$id $title — $msg</span>");
        $err++;
        updateStats($done, $total, $ok, $err, $skip, $converted);
        continue;
    }

    // Сохраняем в БД
    $tags_str = implode(',', $data['tags']);
    $bpm      = $data['bpm'] ?? null;

    $stmt->bind_param('sdi', $tags_str, $bpm, $id);
    $stmt->execute();

    $tags_display = implode(', ', $data['tags']);
    $genre_display = '';
    if (!empty($data['genres'])) {
        $genre_parts = array_map(fn($g) => $g['style'] . ' (' . round($g['confidence'] * 100) . '%)', $data['genres']);
        $genre_display = ' | Жанр: ' . implode(', ', $genre_parts);
    }
    log_line("<span class='ok'>✅ #$id $title</span> — <span class='info'>$tags_display</span> | BPM: {$data['bpm']}$genre_display");
    $ok++;
    updateStats($done, $total, $ok, $err, $skip, $converted);

    usleep(200000); // 0.2 сек
}

$stmt->close();
$db->close();

echo "<script>document.getElementById('stats').innerHTML = " .
     "'<span style=\"color:#4caf50\">✅ Готово! Обработано: $total | Успешно: $ok | Ошибок: $err | Пропущено: $skip | Конвертировано: $converted</span>';</script>";

log_line("<br><b class='ok'>🎉 Анализ завершён!</b>");
log_line("<span class='warn'>⚠️ Удали analyze_all_tracks.php с сервера!</span>");
?>

<p>
    <a href="?mode=outdated" style="color:#ff9800">Устаревшие / без тегов</a> &nbsp;|&nbsp;
    <a href="?" style="color:#2196f3">Только без тегов</a> &nbsp;|&nbsp;
    <a href="?mode=all" style="color:#f44336">Все треки заново</a>
</p>
</body>
</html>