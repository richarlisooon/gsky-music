<?php
// scheduled_common.php — общие функции для управления запланированными релизами
// (get_scheduled.php, update_scheduled.php, delete_scheduled.php).
require_once __DIR__ . '/config.php';

/**
 * Находит запланированный (ещё не вышедший) релиз и проверяет, что он принадлежит пользователю.
 * Бросает Exception с понятным текстом, если что-то не так.
 */
function sr_load_owned_scheduled(mysqli $db, int $userId, int $albumId): array {
    if ($userId <= 0 || $albumId <= 0) throw new Exception('user_id and album_id are required');

    $stmt = $db->prepare('SELECT username FROM users WHERE id = ? LIMIT 1');
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $user = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$user) throw new Exception('User not found');

    $stmt = $db->prepare('SELECT id, title, artist, cover, release_date, created_at, publish_at FROM albums WHERE id = ? LIMIT 1');
    $stmt->bind_param('i', $albumId);
    $stmt->execute();
    $album = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$album) throw new Exception('Релиз не найден');

    if (mb_strtolower(trim($album['artist'])) !== mb_strtolower(trim($user['username']))) {
        throw new Exception('Можно управлять только своими релизами');
    }
    if ($album['publish_at'] === null || strtotime($album['publish_at'] . ' UTC') <= time()) {
        throw new Exception('Релиз уже опубликован');
    }
    return $album;
}

/** Треки релиза: id => строка (в порядке номеров). */
function sr_album_tracks(mysqli $db, int $albumId): array {
    $stmt = $db->prepare('SELECT id, title, audio, cover, track_number FROM tracks WHERE album_id = ? ORDER BY (track_number IS NULL), track_number, id');
    $stmt->bind_param('i', $albumId);
    $stmt->execute();
    $res = $stmt->get_result();
    $out = [];
    while ($row = $res->fetch_assoc()) $out[(int)$row['id']] = $row;
    $stmt->close();
    return $out;
}

/** Карточка запланированного релиза для фронтенда. */
function sr_album_payload(mysqli $db, array $album): array {
    $tracks = [];
    foreach (sr_album_tracks($db, (int)$album['id']) as $t) {
        $tracks[] = [
            'id'           => (int)$t['id'],
            'title'        => $t['title'],
            'audio'        => $t['audio'],
            'cover'        => $t['cover'],
            'track_number' => $t['track_number'] !== null ? (int)$t['track_number'] : null,
        ];
    }
    return [
        'id'          => (int)$album['id'],
        'title'       => $album['title'],
        'release_theme' => $album['release_theme'] ?? null,
        'artist'      => $album['artist'],
        'cover'       => $album['cover'],
        'track_count' => count($tracks),
        // DATETIME хранится в UTC — отдаём с суффиксом Z, чтобы браузер показал локальное время
        'publish_at'  => gmdate('Y-m-d\TH:i:s\Z', strtotime($album['publish_at'] . ' UTC')),
        'tracks'      => $tracks,
    ];
}

/**
 * Проверяет путь к файлу, пришедший от клиента (после upload_file.php).
 * Разрешены только папки загрузок, файл должен реально существовать.
 */
function sr_valid_media_path($path, string $kind): string {
    $path = (string)$path;
    $re = $kind === 'audio'
        ? '#^music/mp3/[A-Za-z0-9_.\-]+\.(mp3|wav|flac|m4a|ogg|aac|opus|wma|mp4)$#i'
        : '#^images/arts/[A-Za-z0-9_.\-]+\.(jpe?g|png|webp|gif|avif|bmp)$#i';
    if (!preg_match($re, $path) || strpos($path, '..') !== false) {
        throw new Exception($kind === 'audio' ? 'Неверный путь к аудиофайлу' : 'Неверный путь к обложке');
    }
    if (!is_file(__DIR__ . '/../' . $path)) {
        throw new Exception('Файл не найден на сервере — загрузите его ещё раз');
    }
    return $path;
}

/** Удаляет файл загрузок, если на него больше никто не ссылается (треки/альбомы). */
function sr_delete_media_if_unused(mysqli $db, $path): void {
    $path = (string)$path;
    if ($path === '') return;
    $isAudio = preg_match('#^music/mp3/[A-Za-z0-9_.\-]+$#', $path);
    $isImage = preg_match('#^images/arts/[A-Za-z0-9_.\-]+$#', $path);
    if (!$isAudio && !$isImage) return; // логотип, внешние ссылки и т.п. не трогаем

    try {
        $stmt = $db->prepare('SELECT (SELECT COUNT(*) FROM tracks WHERE audio = ? OR cover = ?) + (SELECT COUNT(*) FROM albums WHERE cover = ?) AS c');
        $stmt->bind_param('sss', $path, $path, $path);
        $stmt->execute();
        $c = (int)$stmt->get_result()->fetch_assoc()['c'];
        $stmt->close();
        if ($c === 0) {
            $full = __DIR__ . '/../' . $path;
            if (is_file($full)) @unlink($full);
        }
    } catch (Throwable $e) { /* уборка файлов не должна ломать основной ответ */ }
}

/** Выполняет запрос, не роняя транзакцию, если таблицы/колонки нет. */
function sr_try_exec(mysqli $db, string $sql, string $types, ...$params): void {
    try {
        $stmt = $db->prepare($sql);
        if (!$stmt) return;
        $stmt->bind_param($types, ...$params);
        $stmt->execute();
        $stmt->close();
    } catch (Throwable $e) { /* таблицы может не быть */ }
}

/** Удаляет трек и всё, что на него ссылается (приглашения на фит, плейлисты и т.п.). */
function sr_delete_track(mysqli $db, int $trackId): void {
    sr_try_exec($db, 'DELETE FROM feat_invites WHERE track_id = ?', 'i', $trackId);
    sr_try_exec($db, 'DELETE FROM track_feats WHERE track_id = ?', 'i', $trackId);
    sr_try_exec($db, 'DELETE FROM playlist_tracks WHERE track_id = ?', 'i', $trackId);
    sr_try_exec($db, 'DELETE FROM favorites WHERE track_id = ?', 'i', $trackId);
    $stmt = $db->prepare('DELETE FROM tracks WHERE id = ?');
    $stmt->bind_param('i', $trackId);
    if (!$stmt->execute()) throw new Exception('Не удалось удалить трек: ' . $stmt->error);
    $stmt->close();
}

/** Длительность аудио в секундах (getID3, иначе по заголовкам MP3/WAV). */
function sr_audio_duration(string $filePath): int {
    if (!is_file($filePath)) return 0;

    $getid3Path = __DIR__ . '/getid3/getid3.php';
    if (file_exists($getid3Path)) {
        try {
            require_once $getid3Path;
            $getID3 = new getID3;
            $info = $getID3->analyze($filePath);
            if (isset($info['playtime_seconds'])) return (int)round($info['playtime_seconds']);
        } catch (Throwable $e) {}
    }

    $ext = strtolower(pathinfo($filePath, PATHINFO_EXTENSION));
    if ($ext === 'wav') {
        $fp = fopen($filePath, 'rb');
        if ($fp) {
            fseek($fp, 28);
            $byteRate = unpack('V', fread($fp, 4))[1];
            fclose($fp);
            if ($byteRate > 0) return (int)round(filesize($filePath) / $byteRate);
        }
        return 0;
    }

    $fp = fopen($filePath, 'rb');
    if (!$fp) return 0;
    $fileSize = filesize($filePath);
    $data = fread($fp, 10240);
    fclose($fp);

    $bitrates    = [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320,0];
    $sampleRates = [44100,48000,32000,0];
    for ($i = 0; $i < strlen($data) - 4; $i++) {
        if (ord($data[$i]) === 0xFF && (ord($data[$i+1]) & 0xE0) === 0xE0) {
            $b2 = ord($data[$i+2]);
            $bitrate    = $bitrates[($b2 >> 4) & 0x0F] ?? 0;
            $sampleRate = $sampleRates[($b2 >> 2) & 0x03] ?? 44100;
            if ($bitrate > 0 && $sampleRate > 0) {
                $id3Size = 0;
                if (substr($data, 0, 3) === 'ID3') {
                    $id3Size = (ord($data[6]) << 21 | ord($data[7]) << 14 | ord($data[8]) << 7 | ord($data[9])) + 10;
                }
                return (int)round(($fileSize - $id3Size) * 8 / ($bitrate * 1000));
            }
        }
    }
    return 0;
}
