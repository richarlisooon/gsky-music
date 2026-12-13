<?php
// config.example.php — шаблон конфигурации.
// Скопируйте в config.php и подставьте реальные данные БД.
// Реальный config.php НЕ коммитится в git (см. .gitignore).
define('DB_HOST', 'localhost');
define('DB_USER', 'your_db_user');
define('DB_PASS', 'your_db_password');
define('DB_NAME', 'your_db_name');

/**
 * Создаёт и возвращает подключение к БД.
 * Использование: $db = db_connect();
 */
function db_connect(): mysqli {
    $db = new mysqli(DB_HOST, DB_USER, DB_PASS, DB_NAME);
    $db->set_charset('utf8mb4');
    return $db;
}

/**
 * Стандартные CORS/JSON заголовки для API-ответов.
 */
function api_headers(): void {
    header('Content-Type: application/json; charset=utf-8');
    header('Access-Control-Allow-Origin: *');
    header('Access-Control-Allow-Methods: GET, POST');
    header('Access-Control-Allow-Headers: Content-Type');
}
