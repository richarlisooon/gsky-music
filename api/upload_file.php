<?php
header('Content-Type: application/json');

// Проверка наличия файла в запросе
if (!isset($_FILES['file']) || !isset($_POST['path'])) {
    echo json_encode(['success' => false, 'error' => 'No file or path provided']);
    exit;
}

$file = $_FILES['file'];
$targetPath = '../' . $_POST['path'];
$directory = dirname($targetPath);

// Создаем папки, если их нет
if (!is_dir($directory)) {
    mkdir($directory, 0777, true);
}

// Путь к ffmpeg
$ffmpeg = __DIR__ . '/../ffmpeg_bin/ffmpeg';

// Проверяем — аудиофайл ли это и не MP3 ли
$ext = strtolower(pathinfo($targetPath, PATHINFO_EXTENSION));
$audioExts = ['ogg', 'wav', 'm4a', 'flac', 'aac', 'wma', 'opus', 'mp4'];
$needsConvert = in_array($ext, $audioExts) && file_exists($ffmpeg);

if ($needsConvert) {
    // Меняем расширение на mp3
    $mp3Path = preg_replace('/\.' . preg_quote($ext, '/') . '$/i', '.mp3', $targetPath);

    // Сначала сохраняем оригинал во временный файл
    $tmpPath = $targetPath . '.tmp';
    if (!move_uploaded_file($file['tmp_name'], $tmpPath)) {
        echo json_encode(['success' => false, 'error' => 'Failed to move uploaded file']);
        exit;
    }

    // Конвертируем в MP3
    $escaped_in  = escapeshellarg($tmpPath);
    $escaped_out = escapeshellarg($mp3Path);
    $result = shell_exec("$ffmpeg -i $escaped_in -codec:a libmp3lame -qscale:a 2 $escaped_out 2>&1");

    // Удаляем временный файл
    unlink($tmpPath);

    if (!file_exists($mp3Path)) {
        echo json_encode(['success' => false, 'error' => 'ffmpeg conversion failed: ' . $result]);
        exit;
    }

    // Возвращаем путь уже с .mp3
    $returnPath = preg_replace('/\.' . preg_quote($ext, '/') . '$/i', '.mp3', $_POST['path']);
    echo json_encode([
        'success'    => true,
        'path'       => $returnPath,
        'converted'  => true,
        'original_ext' => $ext
    ]);

} else {
    // Обычная загрузка (уже MP3 или не аудио)
    if (move_uploaded_file($file['tmp_name'], $targetPath)) {
        echo json_encode([
            'success' => true,
            'path'    => $_POST['path']
        ]);
    } else {
        echo json_encode([
            'success' => false,
            'error'   => 'Failed to move uploaded file'
        ]);
    }
}
?>