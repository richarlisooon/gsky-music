<?php
require_once __DIR__ . '/config.php';
api_headers();
header('Access-Control-Allow-Methods: GET');
header('Cache-Control: private, no-store');

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    http_response_code(405);
    header('Allow: GET');
    echo json_encode(['success' => false, 'error' => 'Голосование завершено'], JSON_UNESCAPED_UNICODE);
    exit;
}

$public = ($_GET['view'] ?? '') === 'winners';
$userId = (int)($_GET['user_id'] ?? 0);
if (!$public && $userId <= 0) {
    http_response_code(403);
    echo json_encode(['success' => false, 'error' => 'Войдите в аккаунт'], JSON_UNESCAPED_UNICODE);
    exit;
}

require_once __DIR__ . '/premia_results.php';
try {
    $db = db_connect();
    $nominees = premia_results($db);
    $response = ['success' => true, 'year' => PREMIA_YEAR, 'closed' => true];
    if ($public) {
        foreach ($nominees as $category => $items) {
            $response['winners'][$category] = array_values(array_filter($items, fn($n) => $n['winner']));
        }
    } else {
        $response['nominees'] = $nominees;
        $mine = array_fill_keys(array_keys(PREMIA_NOMINEES), []);
        $year = PREMIA_YEAR;
        foreach (premia_rows($db, "SELECT category, nominee_id, votes FROM premia_votes
                WHERE user_id = $userId AND year = $year") as $row) {
            $mine[$row['category']][(int)$row['nominee_id']] = (int)$row['votes'];
        }
        $response['mine'] = $mine;
    }
    $db->close();
    echo json_encode($response, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
} catch (Throwable $e) {
    http_response_code(500);
    error_log('premia: ' . $e->getMessage());
    echo json_encode(['success' => false, 'error' => 'Не удалось загрузить итоги премии'], JSON_UNESCAPED_UNICODE);
}
