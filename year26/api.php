<?php
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, private');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors','0');
function gs26_send($v,$code=200){
    http_response_code($code);
    echo json_encode($v,JSON_INVALID_UTF8_SUBSTITUTE|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);
    exit;
}
if(($_SERVER['HTTP_X_GSKY_RECAP']??'')!=='2026'||($_SERVER['HTTP_SEC_FETCH_SITE']??'same-origin')!=='same-origin')
    gs26_send(['error'=>'origin'],403);
require_once __DIR__.'/access.php';
require_once __DIR__.'/report.php';
$key=gs26_key();if(!$key)gs26_send(['login'=>true],401);
try{
    require_once __DIR__.'/../api/config.php';
    $db=db_connect();
    $u=gs26_list($db,"SELECT u.id,u.username,x.finished,x.playlist_id FROM gsky_recap_sessions s JOIN users u ON u.id=s.user_id
         LEFT JOIN gsky_recap_2026 x ON x.user_id=u.id WHERE s.digest=UNHEX('$key') AND s.expires_at>NOW() LIMIT 1")[0]??null;
    if(!$u || (int)$u['id']!==(int)($_SERVER['HTTP_X_GSKY_ACCOUNT']??0))gs26_send(['login'=>true],401);
    $uid=(int)$u['id'];
    $op=$_GET['op']??'report';
    $status=['done'=>(bool)$u['finished'],'saved'=>(bool)$u['playlist_id']];
    if($op==='status')gs26_send($status);
    if($op==='report')gs26_send(gs26_report($db,$u)+$status);
    if($_SERVER['REQUEST_METHOD']!=='POST')gs26_send(['error'=>'method'],405);
    mysqli_report(MYSQLI_REPORT_ERROR|MYSQLI_REPORT_STRICT);
    if($op==='finish'){
        $db->query("INSERT INTO gsky_recap_2026(user_id,finished) VALUES ($uid,NOW()) ON DUPLICATE KEY UPDATE finished=COALESCE(finished,NOW())");
        gs26_send(['done'=>true]);
    }
    if($op==='playlist'){
        $db->begin_transaction();
        $db->query("INSERT INTO gsky_recap_2026(user_id) VALUES($uid) ON DUPLICATE KEY UPDATE user_id=user_id");
        $current=gs26_list($db,"SELECT playlist_id FROM gsky_recap_2026 WHERE user_id=$uid FOR UPDATE")[0];
        $list=(int)$current['playlist_id'];
        if(!$list||!gs26_list($db,"SELECT id FROM playlists WHERE id=$list AND user_id=$uid")){
            [, $visible]=gs26_catalog($db);
            $songs=gs26_list($db,"SELECT t.id,COUNT(*) n FROM track_play_log p JOIN tracks t ON t.id=p.track_id
                LEFT JOIN albums a ON a.id=t.album_id WHERE p.listener_id=$uid AND ".gs26_period()." AND $visible
                GROUP BY t.id ORDER BY n DESC,MIN(p.played_at),MIN(p.id) LIMIT 50");
            if(!$songs)throw new RuntimeException('empty');
            $first=(int)$songs[0]['id'];
            $db->query("INSERT INTO playlists(user_id,name,cover)
                SELECT $uid,'Мой 2026',COALESCE(NULLIF(NULLIF(t.cover,''),'images/logo.png'),NULLIF(a.cover,''),'images/logo.png')
                FROM tracks t LEFT JOIN albums a ON a.id=t.album_id WHERE t.id=$first");
            $list=(int)$db->insert_id;
            foreach($songs as $i=>$song){
                $id=(int)$song['id'];
                $db->query("INSERT INTO playlist_tracks(playlist_id,track_id,added_at) VALUES($list,$id,NOW()-INTERVAL $i SECOND)");
            }
            $db->query("UPDATE gsky_recap_2026 SET playlist_id=$list WHERE user_id=$uid");
        }
        $db->commit();gs26_send(['saved'=>true]);
    }
    gs26_send(['error'=>'operation'],400);
}catch(Throwable $e){
    if(isset($db)&&$db instanceof mysqli)try{$db->rollback();}catch(Throwable $ignored){}
    error_log('G-SKY recap 2026 '.get_class($e).' at '.basename($e->getFile()).':'.$e->getLine());
    gs26_send(['error'=>'unavailable'],503);
}
