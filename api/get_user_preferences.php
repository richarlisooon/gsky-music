<?php
header('Content-Type: application/json');
require_once '../config.php';

$user_id = isset($_GET['user_id']) ? (int)$_GET['user_id'] : 0;

if (!$user_id) {
    echo json_encode(['success' => false, 'error' => 'User ID required']);
    exit;
}

$db = new mysqli(DB_HOST, DB_USER, DB_PASS, DB_NAME);

if ($db->connect_error) {
    echo json_encode(['success' => false, 'error' => 'DB connection failed']);
    exit;
}

// Собираем предпочтения пользователя
$preferences = [
    'likedTags' => [],
    'likedArtists' => [],
    'likedTracks' => [],
    'playHistory' => [],
    'timeSlots' => [
        'morning' => 0,
        'afternoon' => 0,
        'evening' => 0,
        'night' => 0
    ]
];

// Получаем все действия пользователя
$query = "SELECT p.*, t.artist, t.tags FROM user_preferences p 
          LEFT JOIN tracks t ON p.track_id = t.id 
          WHERE p.user_id = ? ORDER BY p.created_at DESC LIMIT 100";
$stmt = $db->prepare($query);
$stmt->bind_param('i', $user_id);
$stmt->execute();
$result = $stmt->get_result();

while ($row = $result->fetch_assoc()) {
    // Сохраняем в историю
    if ($row['action'] == 'play') {
        $preferences['playHistory'][] = $row['track_id'];
    }
    
    // Анализируем теги из лайков
    if ($row['action'] == 'like' && $row['tags']) {
        $tags = explode(',', $row['tags']);
        foreach ($tags as $tag) {
            $tag = trim($tag);
            if ($tag) {
                $preferences['likedTags'][$tag] = ($preferences['likedTags'][$tag] ?? 0) + 1;
            }
        }
    }
    
    // Анализируем исполнителей
    if ($row['action'] == 'like' && $row['artist']) {
        $preferences['likedArtists'][$row['artist']] = ($preferences['likedArtists'][$row['artist']] ?? 0) + 1;
    }
    
    // Анализируем время
    $hour = (int)date('H', strtotime($row['created_at']));
    if ($hour >= 6 && $hour < 12) $preferences['timeSlots']['morning']++;
    elseif ($hour >= 12 && $hour < 18) $preferences['timeSlots']['afternoon']++;
    elseif ($hour >= 18 && $hour < 24) $preferences['timeSlots']['evening']++;
    else $preferences['timeSlots']['night']++;
}

echo json_encode([
    'success' => true,
    'preferences' => $preferences
]);

$db->close();
?>