<?php
/**
 * download_models.php — скачивает модели через curl в фоне
 * Кинь в api/ и открой в браузере. Удали после использования!
 */

header('Content-Type: text/html; charset=utf-8');
set_time_limit(0);
ignore_user_abort(true);

$base_dir   = realpath(__DIR__ . '/..');
$models_dir = $base_dir . '/models';

echo "<pre style='background:#111;color:#eee;padding:20px;font-family:monospace'>\n";
echo "📁 Base: $base_dir\n";
echo "📁 Models: $models_dir\n\n";

// Создаём папку
if (!is_dir($models_dir)) {
    mkdir($models_dir, 0755, true);
    echo "📁 Папка models/ создана\n\n";
}

$files = [
    [
        'name' => 'EffNet-Discogs (~18МБ)',
        'url'  => 'https://essentia.upf.edu/models/feature-extractors/discogs-effnet/discogs-effnet-bs64-1.pb',
        'dest' => $models_dir . '/discogs-effnet-bs64-1.pb',
    ],
    [
        'name' => 'Genre Discogs400 (~1.6МБ)',
        'url'  => 'https://essentia.upf.edu/models/classification-heads/genre_discogs400/genre_discogs400-discogs-effnet-1.pb',
        'dest' => $models_dir . '/genre_discogs400-discogs-effnet-1.pb',
    ],
    [
        'name' => 'Metadata JSON (~15КБ)',
        'url'  => 'https://essentia.upf.edu/models/classification-heads/genre_discogs400/genre_discogs400-discogs-effnet-1.json',
        'dest' => $models_dir . '/genre_discogs400-discogs-effnet-1.json',
    ],
];

foreach ($files as $f) {
    echo "⬇️  {$f['name']}...\n";
    flush();

    if (file_exists($f['dest']) && filesize($f['dest']) > 1000) {
        $size = round(filesize($f['dest']) / 1048576, 1);
        echo "   ✅ Уже есть ({$size} МБ), пропускаю\n\n";
        continue;
    }

    $url  = escapeshellarg($f['url']);
    $dest = escapeshellarg($f['dest']);
    
    $output = shell_exec("curl -L -s -o $dest -w '%{http_code} %{size_download}' $url 2>&1");
    
    if (file_exists($f['dest']) && filesize($f['dest']) > 1000) {
        $size = round(filesize($f['dest']) / 1048576, 1);
        echo "   ✅ Скачано ({$size} МБ)\n\n";
    } else {
        echo "   ❌ Ошибка! curl ответ: $output\n";
        // Пробуем wget
        echo "   🔄 Пробую wget...\n";
        shell_exec("wget -q -O $dest $url 2>&1");
        if (file_exists($f['dest']) && filesize($f['dest']) > 1000) {
            $size = round(filesize($f['dest']) / 1048576, 1);
            echo "   ✅ Скачано через wget ({$size} МБ)\n\n";
        } else {
            echo "   ❌ wget тоже не помог\n\n";
        }
    }
    flush();
}

// Итог
echo "═══════════════════════════════════════\n";
echo "Файлы в models/:\n";
$dir_files = @scandir($models_dir);
if ($dir_files) {
    foreach ($dir_files as $fn) {
        if ($fn === '.' || $fn === '..') continue;
        $size = round(filesize($models_dir . '/' . $fn) / 1048576, 2);
        echo "  📄 $fn ({$size} МБ)\n";
    }
} else {
    echo "  ❌ Папка пуста или не читается\n";
}

echo "\n🎵 Готово! Теперь открой setup_genre.php → Тест\n";
echo "⚠️  Удали download_models.php!\n";
echo "</pre>";
