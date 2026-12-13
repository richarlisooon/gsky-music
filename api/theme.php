<?php
/**
 * theme.php — тема оформления привязана к аккаунту, а не к браузеру.
 *
 * Действия (action):
 *   get  — вернуть текущую тему аккаунта (equipped_theme, equipped_accent_color)
 *   set  — сохранить тему аккаунта (с проверкой владения на сервере)
 */

require_once __DIR__ . '/config.php';
api_headers();

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

$db = db_connect();
ensure_theme_columns($db);
ensure_shop_columns($db);

$input  = json_decode(file_get_contents('php://input'), true);
$action = $input['action'] ?? ($_GET['action'] ?? '');
$userId = (int)($input['user_id'] ?? ($_GET['user_id'] ?? 0));

if (!$userId) {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'user_id required']);
    exit;
}

// Те же списки, что и в shop.php — темы, доступные всем бесплатно
$FREE_THEMES = ['cyberpunk', 'retrowave', 'minimal', 'emerald', 'ruby'];

// Темы, выдаваемые автоматически за достижения (см. shop.php $ACH_THEMES) —
// они не хранятся в shop_owned_themes, поэтому владение проверяем отдельно,
// иначе сервер отклоняет сохранение такой темы как "not_owned" и она
// слетает при следующей перезагрузке страницы.
$ACH_THEMES = [
    'masterpiece' => 'legendary_track', // Создатель шедевра (элитная)
    'newyear'     => 'secret_new_year_album', // Новогодняя ночь (секретная)
];

function theme_user_has_achievement(mysqli $db, int $userId, string $achievementKey): bool {
    $stmt = $db->prepare("SELECT 1 FROM user_achievements WHERE user_id = ? AND achievement_key = ? LIMIT 1");
    $stmt->bind_param('is', $userId, $achievementKey);
    $stmt->execute();
    $found = (bool)$stmt->get_result()->fetch_assoc();
    $stmt->close();
    return $found;
}

function theme_get_row(mysqli $db, int $userId): ?array {
    $stmt = $db->prepare("SELECT equipped_theme, equipped_accent_color, equipped_secondary_color, shop_owned_themes, shop_custom_unlocked FROM users WHERE id = ? LIMIT 1");
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    return $row ?: null;
}

if ($action === 'get') {
    $row = theme_get_row($db, $userId);
    if (!$row) {
        echo json_encode(['success' => false, 'error' => 'User not found']);
        $db->close(); exit;
    }
    echo json_encode([
        'success'       => true,
        'theme'         => $row['equipped_theme'] ?: 'cyberpunk',
        'accent_color'  => $row['equipped_accent_color'],
        'secondary_color' => $row['equipped_secondary_color'],
    ]);
    $db->close(); exit;
}

if ($action === 'set') {
    $theme       = $input['theme'] ?? null;
    $accentColor = $input['accent_color'] ?? null;
    $secondaryColor = $input['secondary_color'] ?? null;
    if ($secondaryColor !== null && !preg_match('/^#[0-9a-fA-F]{6}$/', (string)$secondaryColor)) {
        $secondaryColor = null; // некорректный доп. цвет не сохраняем — на клиенте он сгенерируется
    }

    if (!$theme) {
        echo json_encode(['success' => false, 'error' => 'theme required']);
        $db->close(); exit;
    }

    $row = theme_get_row($db, $userId);
    if (!$row) {
        echo json_encode(['success' => false, 'error' => 'User not found']);
        $db->close(); exit;
    }

    if ($theme === 'custom') {
        // "Свой цвет" — проверяем, что разблокирован в магазине
        if (!(bool)$row['shop_custom_unlocked']) {
            echo json_encode(['success' => false, 'error' => 'not_owned']);
            $db->close(); exit;
        }
        if (!$accentColor || !preg_match('/^#[0-9a-fA-F]{6}$/', $accentColor)) {
            echo json_encode(['success' => false, 'error' => 'invalid_color']);
            $db->close(); exit;
        }
    } else {
        // Обычная тема — бесплатная, купленная, или выданная за достижение
        $owned = json_decode($row['shop_owned_themes'] ?: '[]', true);
        $owned = is_array($owned) ? $owned : [];
        $ownedByAchievement = isset($ACH_THEMES[$theme]) && theme_user_has_achievement($db, $userId, $ACH_THEMES[$theme]);
        if (!in_array($theme, $FREE_THEMES, true) && !in_array($theme, $owned, true) && !$ownedByAchievement) {
            echo json_encode(['success' => false, 'error' => 'not_owned']);
            $db->close(); exit;
        }
        if ($theme === 'album') {
            if (!$accentColor || !preg_match('/^#[0-9a-fA-F]{6}$/', (string)$accentColor)) {
                $accentColor = $row['equipped_accent_color'];
            }
            $secondaryColor = $secondaryColor ?: $row['equipped_secondary_color'];
        } else {
            $accentColor = null;
            $secondaryColor = null;
        }
    }

    $stmt = $db->prepare("UPDATE users SET equipped_theme = ?, equipped_accent_color = ?, equipped_secondary_color = ? WHERE id = ?");
    $stmt->bind_param('sssi', $theme, $accentColor, $secondaryColor, $userId);
    $stmt->execute();
    $stmt->close();

    echo json_encode(['success' => true, 'theme' => $theme, 'accent_color' => $accentColor, 'secondary_color' => $secondaryColor]);
    $db->close(); exit;
}

http_response_code(400);
echo json_encode(['success' => false, 'error' => 'Unknown action']);
