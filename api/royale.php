<?php
require_once __DIR__ . '/config.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
session_start(['read_and_close'=>true]);
mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);

function check_royale($ok, string $reason): void {
    if (!$ok) throw new DomainException($reason);
}
function royale_now(): int { return (int)floor(microtime(true)*1000); }

try {
    $uid = (int)($_SESSION['user_id'] ?? 0);
    $input = json_decode(file_get_contents('php://input'), true);
    check_royale($uid && $uid === (int)($input['user_id'] ?? 0), 'Войдите в аккаунт заново');
    check_royale(strpos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') === 0, 'Неверный формат');
    $action = $input['action'] ?? '';
    $id = (int)($input['id'] ?? 0);
    $db = db_connect();
    if ($action === 'invite') {
        $to = (int)($input['to'] ?? 0);
        check_royale($to>0 && $to!==$uid, 'Выберите другого игрока');
        $db->query("CREATE TABLE IF NOT EXISTS royale_matches (
            id INT AUTO_INCREMENT PRIMARY KEY, from_user INT NOT NULL, to_user INT NOT NULL,
            status VARCHAR(16) NOT NULL DEFAULT 'pending', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            start_ms BIGINT NOT NULL DEFAULT 0, moves TEXT NOT NULL, loser INT DEFAULT NULL,
            KEY incoming(to_user,status,created_at), KEY outgoing(from_user,status,created_at)
        ) ENGINE=InnoDB");
    }
    $db->begin_transaction();
    if ($action === 'invite') {
        check_royale($db->query("SELECT id FROM users WHERE id=$to")->num_rows, 'Игрок не найден');
        $db->query("SELECT id FROM users WHERE id=$uid FOR UPDATE");
        $db->query("UPDATE royale_matches SET status='cancelled' WHERE from_user=$uid AND status='pending'");
        $db->query("INSERT INTO royale_matches(from_user,to_user,moves) VALUES($uid,$to,'[]')");
        $id = $db->insert_id;
    }
    $lock = ' FOR UPDATE';
    $row = $db->query("SELECT *, UNIX_TIMESTAMP(created_at) AS created FROM royale_matches
        WHERE id=$id AND (from_user=$uid OR to_user=$uid)$lock")->fetch_assoc();
    check_royale($row, 'Матч не найден');
    $side = (int)($uid === (int)$row['to_user']);
    $status = $row['status'];
    $start = (int)$row['start_ms'];
    $loser = $row['loser'];
    $moves = json_decode($row['moves'],true);
    if ($status==='pending' && time()-(int)$row['created']>=120) $status='expired';
    if ($action==='accept' || $action==='decline') {
        check_royale($side && $status==='pending','Приглашение уже недоступно');
        $status = $action==='accept' ? 'playing' : 'declined';
        if ($status==='playing') $start=royale_now()+3000;
    }
    $tick = $start ? (int)floor((royale_now()-$start)/25) : 0;
    if ($action==='leave') {
        if (!$side && $status==='pending') $status='cancelled';
        if ($status==='playing' && $tick<7200) {
            $status='left';
            $loser=$uid;
            $db->query("UPDATE royale_matches SET loser=$uid WHERE id=$id");
        }
    }
    if ($status!==$row['status']) {
        $db->query("UPDATE royale_matches SET status='$status', start_ms=$start WHERE id=$id");
    }
    if ($action==='move' && $status==='playing' && $tick>=0 && $tick<7200) {
        $type=$input['type'] ?? -1;
        $x=(int)($input['x'] ?? 0);
        $y=(int)($input['y'] ?? 0);
        check_royale(is_int($type) && $type>=0 && $type<=3 && $x>=24 && $x<=376 && $y>=283 && $y<=478,'Неверный ход');
        // Оба клиента воспроизводят команды по порядку, включая проверку энергии и столкновений.
        $recent=0;
        foreach ($moves as $m) if ($m[1]===$side && $m[0]>$tick-40) $recent++;
        if ($recent<4 && count($moves)<1000) {
            $moves[]=[$tick,$side,$type,$x,$side ? 500-$y : $y];
            $json=json_encode($moves);
            $q=$db->prepare("UPDATE royale_matches SET moves=? WHERE id=?");
            $q->bind_param('si',$json,$id);
            $q->execute();
        }
    }
    $db->commit();
    echo json_encode(['success'=>true,'id'=>$id,'status'=>$status,'side'=>$side,'tick'=>$tick,
        'moves'=>array_slice($moves,max(0,(int)($input['since'] ?? 0))),
        'lost'=>$loser!==null && (int)$loser===$uid]);
} catch (Throwable $e) {
    if (isset($db) && $db instanceof mysqli) $db->rollback();
    echo json_encode(['success'=>false,'error'=>$e instanceof DomainException ? $e->getMessage() : 'Ошибка сервера игры']);
}
