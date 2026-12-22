<?php
session_start();
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST');
header('Access-Control-Allow-Headers: Content-Type');

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/achievement_checker.php';
$db = db_connect();

function getMP3DurationSeconds($filePath) {
    if (!file_exists($filePath)) {
        return 0;
    }

    // Пробуем getID3 если доступна
    $getid3Path = __DIR__ . '/getid3/getid3.php';
    if (file_exists($getid3Path)) {
        require_once($getid3Path);
        $getID3 = new getID3;
        $fileInfo = $getID3->analyze($filePath);
        if (isset($fileInfo['playtime_seconds'])) {
            return (int)round($fileInfo['playtime_seconds']);
        }
    }

    // Fallback: читаем длительность из MP3/WAV заголовков напрямую
    $ext = strtolower(pathinfo($filePath, PATHINFO_EXTENSION));
    
    if ($ext === 'wav') {
        // WAV: читаем из заголовка
        $fp = fopen($filePath, 'rb');
        if ($fp) {
            fseek($fp, 24);
            $sampleRate = unpack('V', fread($fp, 4))[1];
            fseek($fp, 28);
            $byteRate = unpack('V', fread($fp, 4))[1];
            fclose($fp);
            if ($byteRate > 0) {
                return (int)round(filesize($filePath) / $byteRate);
            }
        }
        return 0;
    }

    // MP3/FLAC: приближение по битрейту из ID3 тега
    // Читаем первые несколько фреймов MP3 для определения битрейта
    $fp = fopen($filePath, 'rb');
    if (!$fp) return 0;
    
    $fileSize = filesize($filePath);
    $data = fread($fp, 10240); // читаем 10KB
    fclose($fp);
    
    // Ищем синхрослово MP3 фрейма (0xFF 0xE0 или 0xFF 0xF0)
    $bitrates = [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320,0];
    $sampleRates = [44100,48000,32000,0];
    
    for ($i = 0; $i < strlen($data) - 4; $i++) {
        $b0 = ord($data[$i]);
        $b1 = ord($data[$i+1]);
        $b2 = ord($data[$i+2]);
        
        if ($b0 === 0xFF && ($b1 & 0xE0) === 0xE0) {
            $bitrateIdx = ($b2 >> 4) & 0x0F;
            $sampleRateIdx = ($b2 >> 2) & 0x03;
            $bitrate = $bitrates[$bitrateIdx] ?? 0;
            $sampleRate = $sampleRates[$sampleRateIdx] ?? 44100;
            if ($bitrate > 0 && $sampleRate > 0) {
                // Вычитаем примерный размер ID3 тега
                $id3Size = 0;
                if (substr($data, 0, 3) === 'ID3') {
                    $sz = ord($data[6])<<21 | ord($data[7])<<14 | ord($data[8])<<7 | ord($data[9]);
                    $id3Size = $sz + 10;
                }
                $audioSize = $fileSize - $id3Size;
                return (int)round($audioSize * 8 / ($bitrate * 1000));
            }
        }
    }
    
    return 0;
}
if ($db->connect_error) {
    die(json_encode([
        'success' => false,
        'error' => 'Database connection failed: ' . $db->connect_error
    ]));
}
$db->set_charset('utf8mb4');

// Получаем данные из POST-запроса
$input = json_decode(file_get_contents('php://input'), true);

if (!$input) {
    echo json_encode([
        'success' => false,
        'error' => 'Invalid JSON data'
    ]);
    exit;
}


// Права на загрузку треков теперь регулируются системой монеток (coins.php)

// Валидация данных
if (!isset($input['tracks']) || !is_array($input['tracks']) || count($input['tracks']) === 0) {
    echo json_encode([
        'success' => false,
        'error' => 'At least one track is required'
    ]);
    exit;
}

// Проверяем обязательные поля для каждого трека
foreach ($input['tracks'] as $track) {
    if (mb_strlen(trim($track['title'] ?? '')) === 0 || empty($track['artist']) || empty($track['audio'])) {
        echo json_encode([
            'success' => false,
            'error' => 'Title, artist and audio are required for each track'
        ]);
        exit;
    }
}

try {
    // Синглы, которые нужно присоединить к альбому (album_id вышедших релизов).
    $mergeIds = [];
    if (!empty($input['merge_album_ids']) && is_array($input['merge_album_ids'])) {
        foreach ($input['merge_album_ids'] as $mid) {
            $mid = (int)$mid;
            if ($mid > 0) $mergeIds[$mid] = $mid;
        }
    }
    // CREATE TABLE делает неявный commit, поэтому — до begin_transaction
    if ($mergeIds) ensure_album_likes_table($db);
    ensure_track_number_column($db);
    ensure_publish_at_columns($db);

    // Отложенный выход (publish_at — ISO, UTC). null = опубликовать сразу.
    $publishAt    = parse_publish_at($input['publish_at'] ?? null);
    $publishAtSql = $publishAt ? $publishAt->format('Y-m-d H:i:s') : null;
    if ($publishAt && $mergeIds) {
        throw new Exception('Нельзя добавлять вышедшие синглы в запланированный релиз');
    }

    // Номера синглов в альбоме: album_id => позиция
    $mergePositions = [];
    if (!empty($input['merge_positions']) && is_array($input['merge_positions'])) {
        foreach ($input['merge_positions'] as $k => $v) {
            if ((int)$k > 0 && (int)$v > 0) $mergePositions[(int)$k] = (int)$v;
        }
    }

    // Начинаем транзакцию
    $db->begin_transaction();

    // Получаем новый album_id
    $result = $db->query("SELECT COALESCE(MAX(album_id), 0) + 1 AS new_album_id FROM tracks");
    if (!$result) {
        throw new Exception('Failed to get max album_id: ' . $db->error);
    }
    
    $row = $result->fetch_assoc();
    $newAlbumId = $row['new_album_id'];
    if (!empty($input['album_id'])) {
        $reqAlbumId = (int)$input['album_id'];
        $chk = $db->prepare('SELECT id FROM albums WHERE id = ? LIMIT 1');
        $chk->bind_param('i', $reqAlbumId);
        $chk->execute();
        if ($chk->get_result()->fetch_assoc()) $newAlbumId = $reqAlbumId;
        $chk->close();
    }

    // Этот обработчик наполняет только новый релиз. Для существующих — edit_release.php.
    $target = $db->query("SELECT id FROM albums WHERE id = $newAlbumId FOR UPDATE");
    if (!$target->num_rows || $db->query("SELECT id FROM tracks WHERE album_id = $newAlbumId LIMIT 1 FOR UPDATE")->num_rows) {
        throw new Exception('Для изменения существующего релиза откройте его редактор');
    }

    // Получаем новый id для трека = MAX(id) + 1
    $idResult = $db->query("SELECT COALESCE(MAX(id), 0) + 1 AS new_id FROM tracks");
    if (!$idResult) throw new Exception('Failed to get max track id: ' . $db->error);
    $nextTrackId = (int)$idResult->fetch_assoc()['new_id'];
    
    // Подготавливаем запрос для вставки треков
    $stmt = $db->prepare("
        INSERT INTO tracks 
        (id, title, artist, audio, cover, album_id, tags, duration, track_number, publish_at) 
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ");
    
    if (!$stmt) {
        throw new Exception('Prepare failed: ' . $db->error);
    }

    $insertedTracks = [];
    
    // Вставляем каждый трек
    foreach ($input['tracks'] as $track) {
        $title = $track['title'];
        $artist = $track['artist'];
        $audio = $track['audio'];
        $cover = $track['cover'] ?? null;
        $audioPath = $_SERVER['DOCUMENT_ROOT'] . '/' . ltrim($track['audio'], '/');
        $duration = getMP3DurationSeconds($audioPath);
        $tags = $track['tags'];
        
        $trackNumber = (isset($track['track_number']) && (int)$track['track_number'] > 0) ? (int)$track['track_number'] : null;
        $stmt->bind_param('issssisiis', $nextTrackId, $title, $artist, $audio, $cover, $newAlbumId, $tags, $duration, $trackNumber, $publishAtSql);
        $nextTrackId++;

        if (!$stmt->execute()) {
            throw new Exception('Execute failed: ' . $stmt->error);
        }
        
        $newTrackId = $stmt->insert_id;
        $insertedTracks[] = [
            'track_id' => $newTrackId,
            'title' => $title,
            'artist' => $artist
        ];
        
        if (!empty($track['feat_user_ids']) && !empty($input['from_user_id'])) {
            $fromId = (int)$input['from_user_id'];
            $insInv = $db->prepare('INSERT IGNORE INTO feat_invites (track_id, from_user_id, to_user_id) VALUES (?,?,?)');
            foreach ($track['feat_user_ids'] as $toId) {
                $toId = (int)$toId;
                $insInv->bind_param('iii', $newTrackId, $fromId, $toId);
                $insInv->execute();
            }
            $insInv->close();
        }
    }

    // ── Присоединяем уже вышедшие синглы к новому альбому ──────────
    // Трек сингла переезжает в альбом (его id, прослушивания, оценки и плейлисты
    // сохраняются), а отдельный релиз-сингл (строка в albums) удаляется.
    $mergedAlbumIds = [];
    unset($mergeIds[(int)$newAlbumId]);
    if ($mergeIds) {
        $fromId = (int)($input['from_user_id'] ?? 0);
        if (!$fromId) throw new Exception('from_user_id is required to add singles');

        $uStmt = $db->prepare('SELECT username FROM users WHERE id = ? LIMIT 1');
        $uStmt->bind_param('i', $fromId);
        $uStmt->execute();
        $uRow = $uStmt->get_result()->fetch_assoc();
        $uStmt->close();
        if (!$uRow) throw new Exception('User not found');
        $uploaderName = mb_strtolower(trim($uRow['username']));

        // Обложка альбома: её должны получить перенесённые синглы
        // (иначе у трека остаётся обложка бывшего сингла)
        $albumCover = null;
        $cvStmt = $db->prepare('SELECT cover FROM albums WHERE id = ? LIMIT 1');
        $cvStmt->bind_param('i', $newAlbumId);
        $cvStmt->execute();
        $cvRow = $cvStmt->get_result()->fetch_assoc();
        $cvStmt->close();
        if ($cvRow && trim((string)$cvRow['cover']) !== '') {
            $albumCover = $cvRow['cover'];
        } else {
            // у альбома нет своей обложки — берём обложку загружаемых треков
            foreach ($input['tracks'] as $tr) {
                if (!empty($tr['cover'])) { $albumCover = $tr['cover']; break; }
            }
        }

        foreach ($mergeIds as $oldAlbumId) {
            // Релиз существует и принадлежит загружающему
            $aStmt = $db->prepare('SELECT artist FROM albums WHERE id = ? LIMIT 1 FOR UPDATE');
            $aStmt->bind_param('i', $oldAlbumId);
            $aStmt->execute();
            $aRow = $aStmt->get_result()->fetch_assoc();
            $aStmt->close();
            if (!$aRow) throw new Exception("Single #$oldAlbumId not found");
            if (mb_strtolower(trim($aRow['artist'])) !== $uploaderName) {
                throw new Exception('You can only add your own singles to an album');
            }

            // Это действительно сингл (ровно 1 трек)
            $cStmt = $db->prepare('SELECT COUNT(*) AS c FROM tracks WHERE album_id = ?');
            $cStmt->bind_param('i', $oldAlbumId);
            $cStmt->execute();
            $cnt = (int)$cStmt->get_result()->fetch_assoc()['c'];
            $cStmt->close();
            if ($cnt !== 1) throw new Exception("Release #$oldAlbumId is not a single");

            // Переносим трек в новый альбом
            $singlePos = $mergePositions[$oldAlbumId] ?? null;
            if ($albumCover !== null) {
                // переносим трек и сразу меняем его обложку на обложку альбома
                $mv = $db->prepare('UPDATE tracks SET album_id = ?, track_number = ?, cover = ? WHERE album_id = ?');
                $mv->bind_param('iisi', $newAlbumId, $singlePos, $albumCover, $oldAlbumId);
            } else {
                $mv = $db->prepare('UPDATE tracks SET album_id = ?, track_number = ? WHERE album_id = ?');
                $mv->bind_param('iii', $newAlbumId, $singlePos, $oldAlbumId);
            }
            if (!$mv->execute()) throw new Exception('Failed to move single: ' . $mv->error);
            $mv->close();

            // Удаляем отдельный релиз сингла и его лайки
            $dl = $db->prepare('DELETE FROM album_likes WHERE album_id = ?');
            $dl->bind_param('i', $oldAlbumId);
            $dl->execute();
            $dl->close();

            $da = $db->prepare('DELETE FROM albums WHERE id = ?');
            $da->bind_param('i', $oldAlbumId);
            if (!$da->execute()) throw new Exception('Failed to delete single release: ' . $da->error);
            $da->close();

            $mergedAlbumIds[] = $oldAlbumId;
        }

        // Актуализируем счётчик треков альбома
        $tc = $db->prepare('UPDATE albums SET track_count = (SELECT COUNT(*) FROM tracks WHERE album_id = ?) WHERE id = ?');
        $tc->bind_param('ii', $newAlbumId, $newAlbumId);
        $tc->execute();
        $tc->close();
    }

    // Если все успешно, коммитим транзакцию
    $db->commit();

    // Проверяем ачивки загрузившего (upload_*) сразу, не дожидаясь захода на профиль.
    // Уникальные артисты треков этой партии — на случай если аплоад делается за них.
    $checkedUserIds = [];
    $achTracks = $publishAt ? [] : $insertedTracks; // запланированный релиз ещё не вышел
    foreach ($achTracks as $it) {
        $artistName = $db->real_escape_string($it['artist']);
        $uRes = $db->query("SELECT id FROM users WHERE username = '$artistName' LIMIT 1");
        if ($uRes && $uRow = $uRes->fetch_assoc()) {
            $uid = (int)$uRow['id'];
            if (!isset($checkedUserIds[$uid])) {
                $checkedUserIds[$uid] = true;
                check_user_achievements($db, $uid);
            }
        }
    }
    // Если это фит — у пригласившего меняется feat_count
    if (!empty($input['from_user_id']) && !$publishAt) {
        check_user_achievements($db, (int)$input['from_user_id']);
    }

    echo json_encode([
        'success' => true,
        'message' => count($insertedTracks) . ' tracks added successfully as album',
        'tracks' => $insertedTracks,
        'album_id' => $newAlbumId,
        'merged_album_ids' => $mergedAlbumIds,
        'publish_at' => $publishAt ? $publishAt->format('Y-m-d\\TH:i:s\\Z') : null
    ]);

} catch (Exception $e) {
    // Откатываем транзакцию в случае ошибки
    $db->rollback();
    
    echo json_encode([
        'success' => false,
        'error' => $e->getMessage()
    ]);
} finally {
    if (isset($stmt)) {
        $stmt->close();
    }
    if (isset($result)) {
        $result->free();
    }
    $db->close();
}
?>