<?php
/**
 * download_models2.php — скачивает модели чистым PHP
 * Пробует: file_get_contents → curl → fopen stream
 * Удали после использования!
 */

set_time_limit(0);
ignore_user_abort(true);
header('Content-Type: text/html; charset=utf-8');

$base_dir   = realpath(__DIR__ . '/..');
$models_dir = $base_dir . '/models';

echo "<pre style='background:#111;color:#eee;padding:20px;font-family:monospace'>\n";

// Какой файл качаем (по одному чтобы не таймаутнуться)
$step = intval($_GET['step'] ?? 0);

$files = [
    [
        'name' => 'Metadata JSON (~15КБ)',
        'url'  => 'https://essentia.upf.edu/models/classification-heads/genre_discogs400/genre_discogs400-discogs-effnet-1.json',
        'file' => 'genre_discogs400-discogs-effnet-1.json',
    ],
    [
        'name' => 'Genre classifier (~1.6МБ)',
        'url'  => 'https://essentia.upf.edu/models/classification-heads/genre_discogs400/genre_discogs400-discogs-effnet-1.pb',
        'file' => 'genre_discogs400-discogs-effnet-1.pb',
    ],
    [
        'name' => 'EffNet-Discogs (~18МБ)',
        'url'  => 'https://essentia.upf.edu/models/feature-extractors/discogs-effnet/discogs-effnet-bs64-1.pb',
        'file' => 'discogs-effnet-bs64-1.pb',
    ],
];

if (!is_dir($models_dir)) {
    mkdir($models_dir, 0755, true);
    echo "📁 Создал models/\n";
}

// Диагностика
if ($step === 0) {
    echo "═══ ДИАГНОСТИКА ═══\n\n";
    echo "allow_url_fopen: " . (ini_get('allow_url_fopen') ? '✅ ON' : '❌ OFF') . "\n";
    echo "curl: " . (function_exists('curl_init') ? '✅ есть' : '❌ нет') . "\n";
    
    // Тест — качаем маленький файл
    echo "\nТест скачивания (httpbin)...\n";
    $test = @file_get_contents('https://httpbin.org/get');
    if ($test) {
        echo "✅ file_get_contents работает с HTTPS\n";
    } else {
        echo "❌ file_get_contents не работает\n";
    }
    
    if (function_exists('curl_init')) {
        $ch = curl_init('https://httpbin.org/get');
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_TIMEOUT, 10);
        curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
        $test2 = curl_exec($ch);
        $err = curl_error($ch);
        curl_close($ch);
        if ($test2) {
            echo "✅ PHP curl работает с HTTPS\n";
        } else {
            echo "❌ PHP curl не работает: $err\n";
        }
    }
    
    // Тест прямо на essentia.upf.edu
    echo "\nТест доступа к essentia.upf.edu...\n";
    $test3 = @file_get_contents('https://essentia.upf.edu/models.html', false, stream_context_create([
        'http' => ['timeout' => 10, 'user_agent' => 'Mozilla/5.0'],
        'ssl' => ['verify_peer' => false, 'verify_peer_name' => false],
    ]));
    if ($test3 && strlen($test3) > 100) {
        echo "✅ essentia.upf.edu доступен (" . strlen($test3) . " байт)\n";
    } else {
        echo "❌ essentia.upf.edu НЕ доступен\n";
        echo "   Хостинг блокирует внешние запросы?\n";
    }
    
    echo "\n═══════════════════\n\n";
    
    foreach ($files as $i => $f) {
        $path = $models_dir . '/' . $f['file'];
        $exists = file_exists($path) && filesize($path) > 100;
        $n = $i + 1;
        echo ($exists ? "✅" : "⬇️") . " [$n] {$f['name']}: " . ($exists ? round(filesize($path)/1048576, 2) . " МБ" : "нужно скачать") . "\n";
    }
    
    echo "\n<a href='?step=1' style='color:#00eeff'>▶ Начать скачивание (по одному файлу)</a>\n";
    echo "</pre>";
    exit;
}

// Скачиваем файл $step (1, 2, 3)
$idx = $step - 1;
if ($idx >= count($files)) {
    echo "🎉 Все файлы скачаны!\n\n";
    foreach ($files as $f) {
        $path = $models_dir . '/' . $f['file'];
        $size = file_exists($path) ? filesize($path) : 0;
        echo ($size > 100 ? "✅" : "❌") . " {$f['file']} — $size байт\n";
    }
    echo "\n<a href='../api/setup_genre.php?action=test' style='color:#00ff9d'>🧪 Перейти к тесту</a>\n";
    echo "</pre>";
    exit;
}

$f = $files[$idx];
$dest = $models_dir . '/' . $f['file'];
$next = $step + 1;

echo "[$step/3] Скачиваю: {$f['name']}\n";
echo "URL: {$f['url']}\n";
echo "Dest: $dest\n\n";
flush();

// Удаляем пустой файл если есть
if (file_exists($dest) && filesize($dest) === 0) {
    unlink($dest);
}

// Уже скачан?
if (file_exists($dest) && filesize($dest) > 100) {
    echo "✅ Уже есть! (" . round(filesize($dest)/1048576, 2) . " МБ)\n";
    echo "\n<a href='?step=$next' style='color:#00eeff'>▶ Следующий файл</a>\n";
    echo "</pre>";
    exit;
}

$success = false;

// Способ 1: PHP curl
if (!$success && function_exists('curl_init')) {
    echo "Способ 1: PHP curl... ";
    flush();
    
    $fp = fopen($dest, 'wb');
    $ch = curl_init($f['url']);
    curl_setopt_array($ch, [
        CURLOPT_FILE           => $fp,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_MAXREDIRS      => 5,
        CURLOPT_TIMEOUT        => 300,
        CURLOPT_SSL_VERIFYPEER => false,
        CURLOPT_USERAGENT      => 'Mozilla/5.0',
    ]);
    curl_exec($ch);
    $err  = curl_error($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    fclose($fp);
    
    if (file_exists($dest) && filesize($dest) > 100) {
        echo "✅ OK! (" . round(filesize($dest)/1048576, 2) . " МБ)\n";
        $success = true;
    } else {
        echo "❌ HTTP $code, err: $err\n";
        @unlink($dest);
    }
}

// Способ 2: file_get_contents
if (!$success) {
    echo "Способ 2: file_get_contents... ";
    flush();
    
    $ctx = stream_context_create([
        'http' => [
            'timeout'    => 300,
            'user_agent' => 'Mozilla/5.0',
        ],
        'ssl' => [
            'verify_peer'      => false,
            'verify_peer_name' => false,
        ],
    ]);
    
    $data = @file_get_contents($f['url'], false, $ctx);
    if ($data && strlen($data) > 100) {
        file_put_contents($dest, $data);
        echo "✅ OK! (" . round(strlen($data)/1048576, 2) . " МБ)\n";
        $success = true;
    } else {
        echo "❌ не получилось\n";
    }
}

// Способ 3: shell curl
if (!$success) {
    echo "Способ 3: shell curl... ";
    flush();
    
    $esc_url  = escapeshellarg($f['url']);
    $esc_dest = escapeshellarg($dest);
    shell_exec("curl -L -s -o $esc_dest $esc_url 2>&1");
    
    if (file_exists($dest) && filesize($dest) > 100) {
        echo "✅ OK! (" . round(filesize($dest)/1048576, 2) . " МБ)\n";
        $success = true;
    } else {
        echo "❌\n";
        @unlink($dest);
    }
}

// Способ 4: shell wget
if (!$success) {
    echo "Способ 4: shell wget... ";
    flush();
    
    $esc_url  = escapeshellarg($f['url']);
    $esc_dest = escapeshellarg($dest);
    shell_exec("wget -q -O $esc_dest $esc_url 2>&1");
    
    if (file_exists($dest) && filesize($dest) > 100) {
        echo "✅ OK! (" . round(filesize($dest)/1048576, 2) . " МБ)\n";
        $success = true;
    } else {
        echo "❌\n";
        @unlink($dest);
    }
}

echo "\n";
if ($success) {
    echo "<a href='?step=$next' style='color:#00eeff'>▶ Следующий файл ($next/3)</a>\n";
} else {
    echo "❌ Все способы не сработали.\n";
    echo "Хостинг блокирует внешние запросы к essentia.upf.edu\n\n";
    echo "Единственный вариант — скачай файлы на свой комп и залей через FTP:\n\n";
    echo "<a href='{$f['url']}' style='color:#00eeff'>📥 Скачать {$f['file']}</a>\n";
    echo "→ залей в папку models/ на сервере\n";
    echo "\n<a href='?step=$next' style='color:#666'>▶ Пропустить, следующий файл</a>\n";
}

echo "</pre>";
