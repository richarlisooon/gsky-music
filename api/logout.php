<?php
session_start();
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST');
header('Access-Control-Allow-Headers: Content-Type');

// Подключение к базе данных MySQL (используем ваши данные)
require_once __DIR__ . '/config.php';
api_headers();

$db = db_connect();
// Проверка соединения
if ($db->connect_error) {
    die(json_encode([
        'success' => false,
        'error' => 'Database connection failed: ' . $db->connect_error
    ]));
}

$response = ['success' => false];

// Проверяем метод запроса
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    // Проверяем, авторизован ли пользователь
    if (isset($_SESSION['user_id'])) {
        $user_id = $db->real_escape_string($_SESSION['user_id']);
        
        // 1. Обновляем поле is_entered в базе данных
        $update_query = "UPDATE users SET is_entered = 0 WHERE id = ?";
        $stmt = $db->prepare($update_query);
        $stmt->bind_param('i', $user_id);
        $update_result = $stmt->execute();
        $stmt->close();
        
        if ($update_result) {
            // 2. Очищаем сессию
            session_unset();
            session_destroy();
            
            // 3. Устанавливаем успешный ответ
            $response = [
                'success' => true,
                'message' => 'Logout successful'
            ];
        } else {
            $response['error'] = 'Failed to update user status';
        }
    } else {
        $response['error'] = 'No active session found';
    }
} else {
    $response['error'] = 'Invalid request method';
}

$db->close();
echo json_encode($response);
?>