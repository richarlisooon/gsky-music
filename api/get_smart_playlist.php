<?php
session_start();
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST');
header('Access-Control-Allow-Headers: Content-Type');

require_once '../config.php';

// Включаем отображение ошибок для отладки
function logError($message) {
    error_log("[SmartPlaylist] " . $message);
}

try {
    // Получаем входные данные
    $input = file_get_contents('php://input');
    $data = json_decode($input, true);
    
    if (json_last_error() !== JSON_ERROR_NONE) {
        throw new Exception('Invalid JSON input');
    }

    // Подключение к БД
    $db = new mysqli(DB_HOST, DB_USER, DB_PASS, DB_NAME);
    
    if ($db->connect_error) {
        throw new Exception('DB connection failed: ' . $db->connect_error);
    }
    
    $db->set_charset("utf8mb4");

    // Параметры
    $limit = isset($data['limit']) ? intval($data['limit']) : 20;
    $user_id = isset($data['user_id']) ? intval($data['user_id']) : 0;
    $exclude_ids = isset($data['exclude_ids']) && is_array($data['exclude_ids']) ? $data['exclude_ids'] : [];
    $tag_weights = isset($data['tag_weights']) && is_array($data['tag_weights']) ? $data['tag_weights'] : [];
    $time_of_day = $data['time_of_day'] ?? 'day';

    // Базовый запрос
    $query = "SELECT DISTINCT 
              t.id, 
              t.title, 
              t.artist, 
              t.audio, 
              t.tags,
              t.cover as track_cover,
              a.cover as album_cover";

    // Добавляем вычисление веса на основе тегов
    if (!empty($tag_weights)) {
        $weightCase = "CASE";
        foreach ($tag_weights as $tag => $weight) {
            $escapedTag = $db->real_escape_string($tag);
            $weightCase .= " WHEN t.tags LIKE '%$escapedTag%' THEN " . floatval($weight);
        }
        $weightCase .= " ELSE 0 END as relevance_score";
        $query .= ", " . $weightCase;
    } else {
        $query .= ", 0 as relevance_score";
    }

    $query .= " FROM tracks t 
                LEFT JOIN albums a ON t.album_id = a.id";

    $where = ["t.audio IS NOT NULL AND t.audio != ''"];
    // Запланированные релизы скрыты до момента выхода (колонки может ещё не быть — тогда скрывать нечего)
    $pubCol = $db->query("SHOW COLUMNS FROM tracks LIKE 'publish_at'");
    if ($pubCol && $pubCol->num_rows > 0) {
        $where[] = "(t.publish_at IS NULL OR t.publish_at <= UTC_TIMESTAMP())";
    }
    $params = [];
    $types = "";

    // Фильтр по тегам (если есть веса)
    if (!empty($tag_weights)) {
        $tagConditions = [];
        foreach (array_keys($tag_weights) as $tag) {
            $tagConditions[] = "t.tags LIKE ?";
            $params[] = "%$tag%";
            $types .= "s";
        }
        if (!empty($tagConditions)) {
            $where[] = "(" . implode(" OR ", $tagConditions) . ")";
        }
    }

    // Исключаем недавно прослушанные
    if (!empty($exclude_ids)) {
        $placeholders = implode(',', array_fill(0, count($exclude_ids), '?'));
        $where[] = "t.id NOT IN ($placeholders)";
        foreach ($exclude_ids as $id) {
            $params[] = intval($id);
            $types .= "i";
        }
    }

    // Время суток (можно расширить)
    if ($time_of_day === 'morning') {
        // Утром больше энергичной музыки
        $where[] = "(t.tags LIKE '%энергичная%' OR 1=1)";
    } elseif ($time_of_day === 'evening') {
        // Вечером больше спокойной
        $where[] = "(t.tags LIKE '%спокойная%' OR 1=1)";
    }

    // Формируем WHERE
    if (!empty($where)) {
        $query .= " WHERE " . implode(" AND ", $where);
    }

    // Группировка
    $query .= " GROUP BY t.id";

    // Сортировка: сначала по релевантности, потом случайно
    if (!empty($tag_weights)) {
        $query .= " ORDER BY relevance_score DESC, RAND()";
    } else {
        $query .= " ORDER BY RAND()";
    }
    
    $query .= " LIMIT ?";
    $params[] = $limit;
    $types .= "i";

    logError("Query: " . $query);

    $stmt = $db->prepare($query);
    if (!$stmt) {
        throw new Exception('Prepare failed: ' . $db->error);
    }

    if (!empty($params)) {
        $stmt->bind_param($types, ...$params);
    }
    
    if (!$stmt->execute()) {
        throw new Exception('Execute failed: ' . $stmt->error);
    }
    
    $result = $stmt->get_result();
    
    $tracks = [];
    while ($row = $result->fetch_assoc()) {
        $tagsArray = [];
        if (!empty($row['tags'])) {
            $tagsArray = array_map('trim', explode(',', $row['tags']));
        }
        
        $tracks[] = [
            'id' => intval($row['id']),
            'title' => $row['title'] ?: 'Без названия',
            'artist' => $row['artist'] ?: 'Неизвестный исполнитель',
            'audio' => $row['audio'],
            'cover' => !empty($row['track_cover']) ? $row['track_cover'] : (!empty($row['album_cover']) ? $row['album_cover'] : 'images/default-cover.png'),
            'tags' => $tagsArray,
            'rating' => 0,
            'relevance' => floatval($row['relevance_score'] ?? 0)
        ];
    }

    echo json_encode([
        'success' => true,
        'tracks' => $tracks,
        'count' => count($tracks),
        'debug' => [
            'user_id' => $user_id,
            'limit' => $limit,
            'time_of_day' => $time_of_day,
            'tag_weights_count' => count($tag_weights)
        ]
    ]);

} catch (Exception $e) {
    logError("Error: " . $e->getMessage());
    
    echo json_encode([
        'success' => false,
        'error' => $e->getMessage(),
        'tracks' => []
    ]);
} finally {
    if (isset($stmt)) {
        $stmt->close();
    }
    if (isset($db) && $db) {
        $db->close();
    }
}
?>