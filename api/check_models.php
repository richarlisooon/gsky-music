<?php
header('Content-Type: text/html; charset=utf-8');
$models_dir = realpath(__DIR__ . '/..') . '/models';
echo "<pre style='background:#111;color:#eee;padding:20px;font-family:monospace'>\n";

$files = glob($models_dir . '/*');
foreach ($files as $f) {
    $name = basename($f);
    $size = filesize($f);
    echo "📄 $name — $size байт\n";
    
    if (str_ends_with($name, '.json')) {
        echo "\nПервые 300 символов JSON:\n";
        echo htmlspecialchars(substr(file_get_contents($f), 0, 300));
        echo "\n\n";
        
        $data = json_decode(file_get_contents($f), true);
        if ($data) {
            echo "✅ JSON валидный, ключи: " . implode(', ', array_keys($data)) . "\n";
            if (isset($data['classes'])) {
                echo "✅ Классов: " . count($data['classes']) . "\n";
                echo "Первые 5: " . implode(', ', array_slice($data['classes'], 0, 5)) . "\n";
            } else {
                echo "❌ Ключ 'classes' не найден!\n";
            }
        } else {
            echo "❌ JSON невалидный: " . json_last_error_msg() . "\n";
        }
    }
}
echo "</pre>";
