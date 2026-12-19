<?php
// Restricted to the recap. Called only AFTER successful first-party sign-in.
const GS26_COOKIE = '__Host-gsky-year26';
function gs26_db($db) {
    $db->query("CREATE TABLE IF NOT EXISTS gsky_recap_sessions (
      digest BINARY(32) NOT NULL PRIMARY KEY, user_id BIGINT UNSIGNED NOT NULL,
      expires_at DATETIME NOT NULL, KEY ttl(expires_at)
    ) ENGINE=InnoDB");
    $db->query("CREATE TABLE IF NOT EXISTS gsky_recap_2026 (
      user_id BIGINT UNSIGNED NOT NULL PRIMARY KEY, finished DATETIME NULL,
      playlist_id BIGINT UNSIGNED NULL
    ) ENGINE=InnoDB");
}
function gs26_key(){
    $k=$_COOKIE[GS26_COOKIE]??'';
    return is_string($k) && preg_match('/^[a-f0-9]{64}$/D',$k) ? hash('sha256',$k) : '';
}
function gs26_cookie($value,$ttl){
    setcookie(GS26_COOKIE,$value,['expires'=>time()+$ttl,'secure'=>true,'httponly'=>true,'samesite'=>'Lax','path'=>'/']);
}
function gs26_identify($db,int $uid){
    $old=gs26_key();
    if(!$uid)gs26_cookie('',-3600);
    if(!$uid&&!$old)return;
    gs26_db($db);
    if($old)$db->query("DELETE FROM gsky_recap_sessions WHERE digest=UNHEX('$old')");
    if(!$uid)return;
    $token=bin2hex(random_bytes(32));
    $digest=hash('sha256',$token);
    if($db->query("INSERT INTO gsky_recap_sessions VALUES(UNHEX('$digest'),$uid,NOW()+INTERVAL 60 DAY)"))
        gs26_cookie($token,60*86400);
    if(random_int(1,32)===1)$db->query('DELETE FROM gsky_recap_sessions WHERE expires_at<NOW() LIMIT 500');
}
