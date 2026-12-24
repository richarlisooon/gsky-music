<?php
require_once __DIR__ . '/premia_results.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);

// Уникальны и победа, и выбранный предмет. NULL сохраняет право на будущую награду.
const PRIZE_COLUMNS = [
    'annual_frame'=>'shop_owned_frames', 'annual_bg'=>'shop_owned_artist_bg',
    'annual_nick'=>'shop_owned_nick_colors', 'annual_release'=>null,
    'annual_profile'=>'shop_owned_profile_themes'
];

function prize_init(mysqli $db): void {
    $db->query("CREATE TABLE IF NOT EXISTS annual_prizes (
        user_id INT NOT NULL, award_key VARCHAR(100) NOT NULL,
        item_id VARCHAR(40) DEFAULT NULL, claimed_at DATETIME DEFAULT NULL,
        PRIMARY KEY(user_id,award_key), UNIQUE KEY one_item(user_id,item_id),
        KEY archive_key(award_key)
    ) ENGINE=InnoDB");

    // В раннем архиве некоторые номинации не имели достижения.
    // Снимок нужен один раз, чтобы изменение состава релиза не меняло список победителей.
    if ($db->query("SELECT 1 FROM annual_prizes WHERE award_key='archive_v1' LIMIT 1")->num_rows) return;
    $db->begin_transaction();
    try {
        $db->query("INSERT IGNORE INTO annual_prizes(user_id,award_key) VALUES (0,'archive_v1')");
        if ($db->affected_rows) {
            $add=$db->prepare('INSERT IGNORE INTO annual_prizes(user_id,award_key) VALUES (?,?)');
            foreach ([[2024,'track',2],[2025,'track',207],[2025,'album',49],[2025,'cover',1],[2025,'artist',0]] as [$year,$kind,$id]) {
                $key="award_best_{$kind}_{$year}";
                $saved=$db->query("SELECT user_id FROM user_achievements WHERE achievement_key='$key'");
                if ($saved->num_rows) continue;
                $ids=[];
                if ($kind==='artist') {
                    // Два лауреата в архиве 2025 года.
                    $ids=array_column($db->query('SELECT id FROM users WHERE id IN (2,14)')->fetch_all(MYSQLI_ASSOC),'id');
                } else {
                    foreach (premia_nominees($db,$kind,[$id]) as $item) {
                        $ids=premia_recipients($db,$item);
                    }
                }
                foreach ($ids as $winner) {
                    $add->bind_param('is',$winner,$key);
                    $add->execute();
                }
            }
        }
        $db->commit();
    } catch (Throwable $e) {
        $db->rollback();
        throw $e;
    }
}

function prize_state(mysqli $db, int $uid, array $account): array {
    $owned=[]; $pending=[];
    foreach (PRIZE_COLUMNS as $item=>$column) {
        if ($column && in_array($item,json_decode($account[$column] ?? '[]',true) ?: [],true)) $owned[]=$item;
    }
    if ($db->query("SELECT 1 FROM shop_purchases WHERE user_id=$uid AND item_type='release_theme' AND item_id='annual_release' LIMIT 1")->num_rows) {
        $owned[]='annual_release';
    }
    $rows=$db->query("SELECT award_key,item_id FROM annual_prizes WHERE user_id=$uid ORDER BY RIGHT(award_key,4) DESC,award_key");
    while ($row=$rows->fetch_assoc()) {
        if ($row['item_id']!==null) {
            $owned[]=$row['item_id'];
            continue;
        }
        if (preg_match('/^award_best_([a-z]+)_(20[0-9]{2})$/D',$row['award_key'],$m) && isset(PREMIA_AWARDS[$m[1]])) {
            $pending[]=['key'=>$row['award_key'],'name'=>PREMIA_AWARDS[$m[1]][1],'year'=>(int)$m[2]];
        }
    }
    return ['pending'=>$pending,'owned'=>array_values(array_unique($owned))];
}

try {
    $input=json_decode(file_get_contents('php://input'),true);
    $uid=(int)($input['user_id'] ?? 0);
    $claim=($input['action'] ?? '')==='claim';
    if (!$uid || $uid<0) throw new DomainException('Войдите в аккаунт');
    if ($claim) {
        session_start(['read_and_close'=>true]);
        if ((int)($_SESSION['user_id'] ?? 0)!==$uid) throw new DomainException('login_required');
        if (strpos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json')!==0) throw new DomainException('Неверный формат');
    }
    $db=db_connect();
    ensure_shop_columns($db);
    premia_ensure_awards($db);
    prize_init($db);
    $db->begin_transaction();
    $columns=implode(',',array_filter(PRIZE_COLUMNS));
    $account=$db->query("SELECT $columns FROM users WHERE id=$uid FOR UPDATE")->fetch_assoc();
    if (!$account) throw new DomainException('Аккаунт не найден');
    $db->query("INSERT IGNORE INTO annual_prizes(user_id,award_key)
        SELECT user_id,achievement_key FROM user_achievements WHERE user_id=$uid
        AND achievement_key REGEXP '^award_best_[a-z]+_20[0-9]{2}$'");
    $state=prize_state($db,$uid,$account);
    if ($claim) {
        $key=$input['key'] ?? '';
        $item=$input['item'] ?? '';
        if (!in_array($key,array_column($state['pending'],'key'),true)) throw new DomainException('Эта победа недоступна для выбора');
        if (!is_string($item) || !array_key_exists($item,PRIZE_COLUMNS)) throw new DomainException('Неизвестный предмет');
        if (in_array($item,$state['owned'],true)) throw new DomainException('Этот предмет уже получен');
        $q=$db->prepare('UPDATE annual_prizes SET item_id=?,claimed_at=UTC_TIMESTAMP() WHERE user_id=? AND award_key=? AND item_id IS NULL');
        $q->bind_param('sis',$item,$uid,$key);
        $q->execute();
        if ($q->affected_rows!==1) throw new DomainException('Награда уже выбрана');
        $column=PRIZE_COLUMNS[$item];
        if ($column) {
            $items=json_decode($account[$column] ?: '[]',true,512,JSON_THROW_ON_ERROR);
            $items[]=$item;
            $value=json_encode($items,JSON_THROW_ON_ERROR);
            $q=$db->prepare("UPDATE users SET $column=? WHERE id=?");
            $q->bind_param('si',$value,$uid);
            $q->execute();
        } else {
            $db->query("INSERT INTO shop_purchases(user_id,item_type,item_id,price) VALUES ($uid,'release_theme','annual_release',0)");
        }
        $state=prize_state($db,$uid,$account);
    }
    $db->commit();
    echo json_encode(['success'=>true]+$state);
} catch (Throwable $e) {
    if (isset($db) && $db instanceof mysqli) $db->rollback();
    if (!($e instanceof DomainException)) error_log('annual prizes: '.$e->getMessage());
    echo json_encode(['success'=>false,'error'=>$e instanceof DomainException?$e->getMessage():'Не удалось загрузить награды']);
}
