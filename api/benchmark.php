<?php
header('Content-Type: application/json');

// Тест 1: сколько времени занимает подключение к БД
require_once __DIR__ . '/config.php';
$t = microtime(true);
$db = db_connect();
$db_ms = round((microtime(true) - $t) * 1000, 1);

// Тест 2: простой запрос
$t = microtime(true);
$db->query("SELECT 1");
$query_ms = round((microtime(true) - $t) * 1000, 1);

// Тест 3: сколько процессов Apache сейчас активно (через server-status если включён)
$apache_status = @file_get_contents('http://localhost/server-status?auto');
$busy = null;
$idle = null;
if ($apache_status) {
    if (preg_match('/BusyWorkers:\s*(\d+)/', $apache_status, $m)) $busy = (int)$m[1];
    if (preg_match('/IdleWorkers:\s*(\d+)/', $apache_status, $m)) $idle = (int)$m[1];
}

// Тест 4: сколько PHP процессов висит прямо сейчас
$ps_output = shell_exec("ps aux | grep -c '[p]hp'") ?: 'n/a';
$php_procs = trim($ps_output);

// Тест 5: сколько открытых соединений к Apache
$netstat = shell_exec("ss -tn | grep ':80\|:443' | wc -l") ?: 'n/a';
$connections = trim($netstat);

// Тест 6: сколько chat_stream процессов висит
$chat_procs = trim(shell_exec("ps aux | grep -c '[c]hat_stream'") ?: '0');

// Тест 7: средняя нагрузка системы
$load = sys_getloadavg();

echo json_encode([
    'db_connect_ms'     => $db_ms,
    'simple_query_ms'   => $query_ms,
    'apache_busy'       => $busy ?? 'server-status disabled',
    'apache_idle'       => $idle ?? 'server-status disabled',
    'php_processes'     => $php_procs,
    'chat_stream_procs' => $chat_procs,
    'open_connections'  => $connections,
    'load_avg'          => [
        '1min'  => $load[0],
        '5min'  => $load[1],
        '15min' => $load[2]
    ],
    'memory_mb' => round(memory_get_usage(true) / 1024 / 1024, 1),
    'time'      => date('H:i:s')
], JSON_PRETTY_PRINT);

$db->close();
?>