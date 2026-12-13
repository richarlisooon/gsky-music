<?php
/**
 * setup_genre.php — Установка моделей для определения жанра
 * 
 * Скачивает модели Essentia (~20МБ) и проверяет зависимости.
 * ⚠️ Удали этот файл после установки!
 * 
 * Использование: открой в браузере https://example.com/api/setup_genre.php
 */

set_time_limit(300);
ignore_user_abort(true);
header('Content-Type: text/html; charset=utf-8');

$python   = 'python3';
$base_dir = realpath(__DIR__ . '/..');         // корень сайта
$models_dir = $base_dir . '/models';
$analyze_py = $base_dir . '/analyze.py';

// ── Модели для скачивания ─────────────────────────────────────────────
$models = [
    [
        'name' => 'EffNet-Discogs (feature extractor)',
        'url'  => 'https://essentia.upf.edu/models/feature-extractors/discogs-effnet/discogs-effnet-bs64-1.pb',
        'file' => 'discogs-effnet-bs64-1.pb',
        'size' => '~18 МБ',
    ],
    [
        'name' => 'Genre Discogs400 (classification head)',
        'url'  => 'https://essentia.upf.edu/models/classification-heads/genre_discogs400/genre_discogs400-discogs-effnet-1.pb',
        'file' => 'genre_discogs400-discogs-effnet-1.pb',
        'size' => '~1.6 МБ',
    ],
    [
        'name' => 'Genre Discogs400 metadata (400 классов)',
        'url'  => 'https://essentia.upf.edu/models/classification-heads/genre_discogs400/genre_discogs400-discogs-effnet-1.json',
        'file' => 'genre_discogs400-discogs-effnet-1.json',
        'size' => '~15 КБ',
    ],
];
?>
<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>Установка жанровой классификации</title>
<style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Courier New', monospace; background: #0a0a14; color: #e0e0e0; padding: 20px; line-height: 1.6; }
    h2 { color: #00eeff; margin-bottom: 16px; }
    h3 { color: #00ff9d; margin: 20px 0 8px; font-size: 14px; text-transform: uppercase; letter-spacing: 1px; }
    .box { background: #12121f; border: 1px solid #1e1e3a; border-radius: 10px; padding: 16px; margin: 10px 0; }
    .ok   { color: #00ff9d; }
    .err  { color: #ff4444; }
    .warn { color: #ffaa00; }
    .info { color: #00eeff; }
    .skip { color: #666; }
    .step { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-bottom: 1px solid #1a1a2e; }
    .step:last-child { border-bottom: none; }
    .icon { font-size: 18px; width: 28px; text-align: center; }
    .label { flex: 1; }
    .size { color: #666; font-size: 12px; }
    .progress { background: #1a1a2e; border-radius: 4px; height: 6px; margin-top: 4px; overflow: hidden; }
    .progress-fill { background: linear-gradient(90deg, #00eeff, #00ff9d); height: 100%; transition: width 0.3s; border-radius: 4px; }
    pre { background: #0d0d1a; padding: 12px; border-radius: 6px; overflow-x: auto; font-size: 13px; margin: 6px 0; border: 1px solid #1e1e3a; }
    .btn { display: inline-block; padding: 10px 24px; background: linear-gradient(135deg, #00eeff22, #00ff9d22); border: 1px solid #00eeff; border-radius: 8px; color: #00eeff; text-decoration: none; cursor: pointer; font-family: inherit; font-size: 14px; transition: all 0.2s; margin: 4px; }
    .btn:hover { background: linear-gradient(135deg, #00eeff44, #00ff9d44); transform: translateY(-1px); }
    .btn-danger { border-color: #ff4444; color: #ff4444; }
    .btn-danger:hover { background: #ff444422; }
    .summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin: 12px 0; }
    .summary-item { background: #1a1a2e; padding: 10px; border-radius: 8px; text-align: center; }
    .summary-value { font-size: 20px; font-weight: bold; }
    .warn-box { background: #ff990011; border: 1px solid #ffaa0044; border-radius: 8px; padding: 12px; margin: 10px 0; }
</style>
</head>
<body>

<h2>🎵 Установка жанровой классификации</h2>

<?php
// ═══════════════════════════════════════════════════════════════
//  ШАГ 0: Действие
// ═══════════════════════════════════════════════════════════════
$action = $_GET['action'] ?? 'check';

if ($action === 'install') {
    // Устанавливаем
    install_models($models_dir, $models, $python, $analyze_py);
} elseif ($action === 'install_essentia') {
    install_essentia($python);
} elseif ($action === 'test') {
    run_test($python, $analyze_py, $base_dir);
} else {
    // Показываем статус
    show_status($models_dir, $models, $python, $analyze_py, $base_dir);
}

// ═══════════════════════════════════════════════════════════════
//  ФУНКЦИИ
// ═══════════════════════════════════════════════════════════════

function show_status($models_dir, $models, $python, $analyze_py, $base_dir) {
    echo '<div class="box">';
    echo '<h3>📋 Проверка системы</h3>';

    $checks = [];

    // 1. Python
    $py_version = trim(shell_exec("$python --version 2>&1") ?? '');
    $py_ok = str_contains($py_version, 'Python 3');
    $checks['python'] = $py_ok;
    echo '<div class="step">';
    echo '<span class="icon">' . ($py_ok ? '✅' : '❌') . '</span>';
    echo '<span class="label">Python3: ' . ($py_ok ? htmlspecialchars($py_version) : 'не найден') . '</span>';
    echo '</div>';

    // 2. librosa
    $librosa = trim(shell_exec("$python -c \"import librosa; print(librosa.__version__)\" 2>&1") ?? '');
    $librosa_ok = !str_contains($librosa, 'Error') && !str_contains($librosa, 'No module') && !empty($librosa);
    $checks['librosa'] = $librosa_ok;
    echo '<div class="step">';
    echo '<span class="icon">' . ($librosa_ok ? '✅' : '❌') . '</span>';
    echo '<span class="label">librosa: ' . ($librosa_ok ? "v$librosa" : 'не установлена') . '</span>';
    echo '</div>';

    // 3. essentia-tensorflow
    $essentia = trim(shell_exec("$python -c \"import essentia; print(essentia.__version__)\" 2>&1") ?? '');
    $essentia_ok = !str_contains($essentia, 'Error') && !str_contains($essentia, 'No module') && !empty($essentia);
    $checks['essentia'] = $essentia_ok;
    echo '<div class="step">';
    echo '<span class="icon">' . ($essentia_ok ? '✅' : '⚠️') . '</span>';
    echo '<span class="label">essentia-tensorflow: ' . ($essentia_ok ? "v$essentia" : '<span class="warn">не установлена</span>') . '</span>';
    echo '</div>';

    // 4. numpy
    $numpy = trim(shell_exec("$python -c \"import numpy; print(numpy.__version__)\" 2>&1") ?? '');
    $numpy_ok = !str_contains($numpy, 'Error') && !str_contains($numpy, 'No module') && !empty($numpy);
    $checks['numpy'] = $numpy_ok;
    echo '<div class="step">';
    echo '<span class="icon">' . ($numpy_ok ? '✅' : '❌') . '</span>';
    echo '<span class="label">numpy: ' . ($numpy_ok ? "v$numpy" : 'не установлена') . '</span>';
    echo '</div>';

    // 5. analyze.py
    $analyze_ok = file_exists($analyze_py);
    $checks['analyze'] = $analyze_ok;
    echo '<div class="step">';
    echo '<span class="icon">' . ($analyze_ok ? '✅' : '❌') . '</span>';
    echo '<span class="label">analyze.py: ' . ($analyze_ok ? $analyze_py : '<span class="err">не найден!</span>') . '</span>';
    echo '</div>';

    // 6. Модели
    $models_ready = 0;
    $models_total = count($GLOBALS['models']);
    foreach ($GLOBALS['models'] as $m) {
        $path = $GLOBALS['models_dir'] . '/' . $m['file'];
        if (file_exists($path)) $models_ready++;
    }
    $models_ok = $models_ready === $models_total;
    $checks['models'] = $models_ok;
    echo '<div class="step">';
    echo '<span class="icon">' . ($models_ok ? '✅' : '⬇️') . '</span>';
    echo '<span class="label">Модели: ' . $models_ready . '/' . $models_total;
    if ($models_ok) {
        echo ' <span class="ok">(все на месте)</span>';
    } else {
        echo ' <span class="warn">(нужна загрузка)</span>';
    }
    echo '</span>';
    echo '</div>';

    // 7. Папка models (права записи)
    $dir_exists = is_dir($GLOBALS['models_dir']);
    if (!$dir_exists) {
        $can_create = is_writable(dirname($GLOBALS['models_dir']));
        echo '<div class="step">';
        echo '<span class="icon">' . ($can_create ? '📁' : '❌') . '</span>';
        echo '<span class="label">Папка models/: ещё не создана' . ($can_create ? '' : ' <span class="err">(нет прав на создание!)</span>') . '</span>';
        echo '</div>';
    }

    echo '</div>'; // .box

    // Сводка
    echo '<div class="summary">';
    echo '<div class="summary-item"><div class="summary-value ' . ($checks['python'] && $checks['librosa'] ? 'ok' : 'err') . '">' . ($checks['python'] && $checks['librosa'] ? '✅' : '❌') . '</div><div>Базовый анализ</div></div>';
    echo '<div class="summary-item"><div class="summary-value ' . ($checks['essentia'] ? 'ok' : 'warn') . '">' . ($checks['essentia'] ? '✅' : '⚠️') . '</div><div>Essentia</div></div>';
    echo '<div class="summary-item"><div class="summary-value ' . ($models_ok ? 'ok' : 'warn') . '">' . ($models_ok ? '✅' : '⬇️') . '</div><div>Модели AI</div></div>';
    echo '</div>';

    // Действия
    echo '<div class="box">';
    echo '<h3>🚀 Действия</h3>';

    if (!$models_ok) {
        echo '<a class="btn" href="?action=install">⬇️ Скачать модели (' . ($models_total - $models_ready) . ' файлов)</a>';
    }

    if (!$checks['essentia']) {
        echo '<a class="btn" href="?action=install_essentia">📦 Установить essentia-tensorflow</a>';
    }

    if ($models_ok && $checks['essentia']) {
        echo '<a class="btn" href="?action=test">🧪 Тест на треке из БД</a>';
    } elseif ($models_ok && !$checks['essentia']) {
        echo '<div class="warn-box">';
        echo '⚠️ Модели скачаны, но <b>essentia-tensorflow</b> не установлена.<br>';
        echo 'Без неё analyze.py работает, но жанр определяться не будет.<br>';
        echo 'Нажми кнопку выше или выполни на сервере: <code>pip install essentia-tensorflow</code>';
        echo '</div>';
        echo '<a class="btn" href="?action=test">🧪 Тест (без жанра)</a>';
    }

    if ($models_ok && $checks['essentia']) {
        echo '<div style="margin-top: 12px; padding-top: 12px; border-top: 1px solid #1e1e3a">';
        echo '<span class="ok">🎉 Всё готово! Жанры будут определяться автоматически при анализе.</span><br>';
        echo '<span class="warn">⚠️ Удали setup_genre.php с сервера после проверки.</span>';
        echo '</div>';
    }

    echo '</div>';
}


function install_models($models_dir, $models, $python, $analyze_py) {
    echo '<div class="box">';
    echo '<h3>⬇️ Загрузка моделей</h3>';

    // Создаём папку
    if (!is_dir($models_dir)) {
        if (!@mkdir($models_dir, 0755, true)) {
            echo '<div class="step"><span class="icon">❌</span>';
            echo '<span class="label err">Не удалось создать папку: ' . htmlspecialchars($models_dir) . '<br>';
            echo 'Создай вручную: <code>mkdir -p ' . htmlspecialchars($models_dir) . '</code></span></div>';
            echo '</div>';
            return;
        }
        echo '<div class="step"><span class="icon">📁</span>';
        echo '<span class="label ok">Папка создана: ' . htmlspecialchars($models_dir) . '</span></div>';
    }

    $ok = 0;
    $total = count($models);

    foreach ($models as $i => $m) {
        $target = $models_dir . '/' . $m['file'];
        $n = $i + 1;

        echo '<div class="step">';

        if (file_exists($target)) {
            echo '<span class="icon">✅</span>';
            echo '<span class="label skip">' . $m['name'] . ' — уже скачан (' . format_bytes(filesize($target)) . ')</span>';
            $ok++;
            echo '</div>';
            continue;
        }

        echo '<span class="icon">⬇️</span>';
        echo '<span class="label">' . $m['name'] . ' <span class="size">(' . $m['size'] . ')</span></span>';
        echo '</div>';
        flush();

        // Скачиваем через file_get_contents или curl
        $data = download_file($m['url']);

        if ($data === false || strlen($data) < 100) {
            echo '<div class="step"><span class="icon">❌</span>';
            echo '<span class="label err">Ошибка загрузки! Попробуй скачать вручную:<br>';
            echo '<code>curl -L -o ' . htmlspecialchars($target) . ' ' . htmlspecialchars($m['url']) . '</code></span></div>';
            continue;
        }

        if (file_put_contents($target, $data) === false) {
            echo '<div class="step"><span class="icon">❌</span>';
            echo '<span class="label err">Не удалось записать файл! Проверь права доступа.</span></div>';
            continue;
        }

        $size = format_bytes(filesize($target));
        echo '<div class="step"><span class="icon">✅</span>';
        echo '<span class="label ok">' . $m['name'] . ' — скачан (' . $size . ')</span></div>';
        $ok++;
        flush();
    }

    echo '</div>';

    // Итог
    echo '<div class="box">';
    if ($ok === $total) {
        echo '<span class="ok">🎉 Все модели установлены!</span><br>';
        echo '<a class="btn" href="?action=check">← Проверить статус</a> ';
        echo '<a class="btn" href="?action=test">🧪 Тест</a>';
    } else {
        echo '<span class="warn">⚠️ Установлено ' . $ok . ' из ' . $total . '</span><br>';
        echo '<a class="btn" href="?action=install">🔄 Повторить</a> ';
        echo '<a class="btn" href="?action=check">← Назад</a>';
    }
    echo '</div>';
}


function install_essentia($python) {
    echo '<div class="box">';
    echo '<h3>📦 Установка essentia-tensorflow</h3>';
    echo '<p class="info">Запускаю pip install...</p>';
    echo '</div>';
    flush();

    // Пробуем несколько вариантов
    $commands = [
        "$python -m pip install essentia-tensorflow --break-system-packages 2>&1",
        "pip3 install essentia-tensorflow --break-system-packages 2>&1",
        "$python -m pip install essentia-tensorflow --user 2>&1",
    ];

    $success = false;
    foreach ($commands as $cmd) {
        echo '<div class="box">';
        echo '<pre>$ ' . htmlspecialchars($cmd) . '</pre>';
        flush();

        $output = shell_exec($cmd);
        echo '<pre>' . htmlspecialchars($output ?? 'нет вывода') . '</pre>';

        // Проверяем результат
        $check = trim(shell_exec("$python -c \"import essentia; print('ok')\" 2>&1") ?? '');
        if ($check === 'ok') {
            echo '<p class="ok">✅ essentia-tensorflow установлена!</p>';
            $success = true;
            echo '</div>';
            break;
        } else {
            echo '<p class="warn">⚠️ Пробуем другой способ...</p>';
        }
        echo '</div>';
        flush();
    }

    echo '<div class="box">';
    if ($success) {
        echo '<span class="ok">🎉 Готово!</span><br>';
    } else {
        echo '<span class="err">❌ Автоматическая установка не удалась.</span><br>';
        echo '<p>Попробуй установить вручную через SSH:</p>';
        echo '<pre>pip install essentia-tensorflow</pre>';
        echo '<p>Или через virtualenv:</p>';
        echo '<pre>';
        echo "cd " . htmlspecialchars(dirname($GLOBALS['analyze_py'])) . "\n";
        echo "python3 -m venv venv\n";
        echo "source venv/bin/activate\n";
        echo "pip install essentia-tensorflow librosa numpy\n";
        echo '</pre>';
        echo '<p class="warn">⚠️ Если используешь venv, обнови путь к python в PHP файлах на <code>venv/bin/python3</code></p>';
    }
    echo '<a class="btn" href="?action=check">← Проверить статус</a>';
    echo '</div>';
}


function run_test($python, $analyze_py, $base_dir) {
    echo '<div class="box">';
    echo '<h3>🧪 Тестовый анализ</h3>';

    if (!file_exists($analyze_py)) {
        echo '<p class="err">❌ analyze.py не найден: ' . htmlspecialchars($analyze_py) . '</p>';
        echo '</div>';
        return;
    }

    // Берём рандомный трек из БД
    require_once __DIR__ . '/config.php';
    $db = new mysqli(DB_HOST, DB_USER, DB_PASS, DB_NAME);
    $db->set_charset('utf8mb4');

    if ($db->connect_error) {
        echo '<p class="err">❌ Ошибка БД: ' . $db->connect_error . '</p></div>';
        return;
    }

    $res = $db->query("SELECT id, title, artist, audio FROM tracks ORDER BY RAND() LIMIT 1");
    $track = $res->fetch_assoc();

    if (!$track) {
        echo '<p class="err">❌ Нет треков в базе данных</p></div>';
        return;
    }

    $file_path = realpath($base_dir . '/' . ltrim($track['audio'], '/'));
    echo '<p><b>Трек:</b> #' . $track['id'] . ' — ' . htmlspecialchars($track['artist'] . ' — ' . $track['title']) . '</p>';
    echo '<p><b>Файл:</b> ' . htmlspecialchars($track['audio']) . '</p>';

    if (!$file_path || !file_exists($file_path)) {
        echo '<p class="err">❌ Файл не найден: ' . htmlspecialchars($track['audio']) . '</p></div>';
        return;
    }

    echo '<p class="info">⏳ Анализирую... (может занять 10-30 секунд)</p>';
    flush();

    $escaped = escapeshellarg($file_path);
    $start = microtime(true);
    $output = shell_exec("$python $analyze_py $escaped 2>&1");
    $elapsed = round(microtime(true) - $start, 1);

    echo '<p><b>Время:</b> ' . $elapsed . ' сек</p>';

    if (!$output) {
        echo '<p class="err">❌ Python не вернул данных</p></div>';
        return;
    }

    $data = json_decode($output, true);

    if (!$data) {
        echo '<p class="err">❌ Невалидный JSON:</p>';
        echo '<pre>' . htmlspecialchars($output) . '</pre>';
        echo '</div>';
        return;
    }

    if (!empty($data['error'])) {
        echo '<p class="err">❌ Ошибка: ' . htmlspecialchars($data['error']) . '</p></div>';
        return;
    }

    // Показываем результат красиво
    echo '<div style="margin-top: 12px">';

    // Теги
    echo '<p><b>🏷 Теги:</b></p>';
    echo '<div style="display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0;">';
    foreach ($data['tags'] ?? [] as $tag) {
        echo '<span style="background: #00eeff22; border: 1px solid #00eeff44; padding: 4px 10px; border-radius: 20px; font-size: 13px;">' . htmlspecialchars($tag) . '</span>';
    }
    echo '</div>';

    // BPM
    echo '<p><b>🥁 BPM:</b> ' . ($data['bpm'] ?? '—') . '</p>';

    // Жанры
    if (!empty($data['genres'])) {
        echo '<p><b>🎸 Жанры (AI):</b></p>';
        foreach ($data['genres'] as $g) {
            $pct = round($g['confidence'] * 100, 1);
            $bar_w = min(100, $pct * 2);
            echo '<div style="margin: 4px 0;">';
            echo '<span class="info">' . htmlspecialchars($g['genre']) . '</span>';
            if ($g['style'] !== $g['genre']) {
                echo ' → <b>' . htmlspecialchars($g['style']) . '</b>';
            }
            echo ' <span class="size">(' . $pct . '%)</span>';
            echo '<div class="progress"><div class="progress-fill" style="width: ' . $bar_w . '%"></div></div>';
            echo '</div>';
        }
    } else {
        echo '<p class="warn">⚠️ Жанр не определён';
        if (!empty($data['genre_note'])) {
            echo ' — ' . htmlspecialchars($data['genre_note']);
        }
        echo '</p>';
    }

    echo '</div>';

    // Raw JSON
    echo '<details style="margin-top: 12px"><summary style="cursor:pointer;color:#666">Полный JSON ответ</summary>';
    echo '<pre>' . htmlspecialchars(json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE)) . '</pre>';
    echo '</details>';

    echo '</div>';
    echo '<div class="box"><a class="btn" href="?action=test">🔄 Другой трек</a> <a class="btn" href="?action=check">← Назад</a></div>';

    $db->close();
}


// ── Утилиты ───────────────────────────────────────────────────────────

function download_file($url) {
    // Пробуем curl
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_MAXREDIRS      => 5,
            CURLOPT_TIMEOUT        => 120,
            CURLOPT_SSL_VERIFYPEER => false,
            CURLOPT_USERAGENT      => 'Mozilla/5.0 (setup_genre.php)',
        ]);
        $data = curl_exec($ch);
        $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($code === 200 && $data !== false) return $data;
    }

    // Фолбэк на file_get_contents
    $ctx = stream_context_create([
        'http' => [
            'timeout' => 120,
            'user_agent' => 'Mozilla/5.0 (setup_genre.php)',
        ],
        'ssl' => [
            'verify_peer' => false,
            'verify_peer_name' => false,
        ],
    ]);

    return @file_get_contents($url, false, $ctx);
}

function format_bytes($bytes) {
    if ($bytes >= 1048576) return round($bytes / 1048576, 1) . ' МБ';
    if ($bytes >= 1024) return round($bytes / 1024, 1) . ' КБ';
    return $bytes . ' Б';
}
?>

<div style="margin-top: 20px; padding-top: 12px; border-top: 1px solid #1e1e3a; text-align: center; color: #444; font-size: 12px;">
    setup_genre.php — удали после установки
</div>

</body>
</html>
