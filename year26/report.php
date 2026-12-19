<?php
function gs26_list($db,$sql) {
    $r=$db->query($sql);
    if(!$r)throw new RuntimeException('query');
    return $r->fetch_all(MYSQLI_ASSOC);
}
function gs26_period($year=2026) {
    $end=$year+1;
    return "p.played_at>='$year-01-01 00:00:00' AND p.played_at<'$end-01-01 00:00:00' AND p.played_at<=NOW()";
}
function gs26_catalog($db) {
    // Match the catalogue's publication rules. Older installations lack some timestamp columns.
    $fields=array_column(gs26_list($db,'SHOW COLUMNS FROM tracks'),'Field');
    $date=[];
    foreach(['publish_at','uploaded_at','created_at','upload_date','release_date'] as $f)
        if(in_array($f,$fields,true))$date[]="NULLIF(YEAR(t.$f),0)";
    $date[]='NULLIF(YEAR(a.release_date),0)';
    $date[]= 'NULL';
    $date='COALESCE('.implode(',',$date).')';
    $published=sql_published('t').' AND (a.id IS NULL OR ('.sql_published('a').'))';
    return [$date,$published];
}
function gs26_report($db,$u){
    $uid=(int)$u['id'];$q=fn($s)=>gs26_list($db,$s);
    $thisYear=gs26_period();$lastYear=gs26_period(2025);
    [$year,$visible]=gs26_catalog($db);
    $join=" FROM tracks t LEFT JOIN albums a ON a.id=t.album_id ";
    $pl=" FROM track_play_log p JOIN tracks t ON t.id=p.track_id LEFT JOIN albums a ON a.id=t.album_id ";
    // albums and users use different collations in the live catalogue.
    $name="(SELECT CONVERT(username USING utf8mb4) COLLATE utf8mb4_unicode_ci FROM users WHERE id=$uid)";
    $own="CONVERT(t.artist USING utf8mb4) COLLATE utf8mb4_unicode_ci=$name";
    $rated="COALESCE(r.updated_at,r.created_at)>='2026-01-01' AND COALESCE(r.updated_at,r.created_at)<'2027-01-01' AND COALESCE(r.updated_at,r.created_at)<=NOW()";
    $trackRows=$q("SELECT t.id,t.title,COALESCE(NULLIF(t.artist,''),a.artist,'G-SKY') artist,
       t.audio,COALESCE(NULLIF(t.cover,''),a.cover) cover,t.duration,t.album_id,a.title album,a.cover albumCover,
       IF(t.scores>0,t.rating,NULL) rating,$year AS yr,($own) AS mine
       $join WHERE $visible AND (($own AND $year=2026)
        OR t.id IN (SELECT p.track_id FROM track_play_log p WHERE p.listener_id=$uid AND $thisYear)
        OR t.audio IN (SELECT r.song_id FROM users_rating r WHERE r.user_id=$uid AND $rated))");
    $tracks=[];
    foreach($trackRows as $t){
        $t['id']=(int)$t['id'];$t['year']=$t['yr']===null?null:(int)$t['yr'];
        $t['duration']=max(0,(float)$t['duration']);$t['rating']=$t['rating']===null?null:round((float)$t['rating'],1);
        if($t['mine'])$t['artist']=$u['username'];
        unset($t['yr'],$t['mine']);$tracks[$t['id']]=$t;
    }
    $mine=$q("SELECT p.track_id id,p.played_at stamp FROM track_play_log p
        WHERE p.listener_id=$uid AND $thisYear ORDER BY p.played_at,p.id");
    $plays=[];$favs=[];
    foreach($mine as $e){
        $id=(int)$e['id'];if(!isset($tracks[$id]))continue;
        $plays[]=[$id,$e['stamp']];$a=$tracks[$id]['artist'];$favs[$a]=($favs[$a]??0)+1;
    }
    $ratings=$q("SELECT t.id,r.rating score,COALESCE(r.updated_at,r.created_at) stamp
        FROM users_rating r JOIN tracks t ON t.audio=r.song_id WHERE r.user_id=$uid AND $rated");
    $before=array_column($q("SELECT DISTINCT t.artist FROM track_play_log p JOIN tracks t ON t.id=p.track_id
        WHERE p.listener_id=$uid AND p.played_at<'2026-01-01'"),'artist');
    $old=$q("SELECT MIN(played_at) firstAt FROM track_play_log WHERE listener_id IS NOT NULL")[0]['firstAt'];
    $rank=null;
    if($favs){
        arsort($favs);$favorite=array_key_first($favs);$count=(int)$favs[$favorite];
        // Resolve by a catalogue ID, never by interpolating an artist name.
        foreach($tracks as $t)if((string)$t['artist']===(string)$favorite){$fid=(int)$t['id'];break;}
        $rank=$q("SELECT COUNT(*) listeners,1+COALESCE(SUM(amount>$count),0) position26 FROM (
            SELECT p.listener_id,COUNT(*) amount $pl WHERE $thisYear AND $visible
            AND p.listener_id IS NOT NULL AND t.artist=(SELECT artist FROM tracks WHERE id=$fid)
            GROUP BY p.listener_id) z")[0];
    }
    $albums=$q("SELECT a.id FROM albums a WHERE CONVERT(a.artist USING utf8mb4) COLLATE utf8mb4_unicode_ci=$name
        AND YEAR(a.release_date)=2026 AND ".sql_published('a'));
    $creator=null;
    $ownRows=array_filter($tracks,fn($t)=>$t['year']===2026&&$t['artist']===$u['username']);
    if($ownRows||$albums){
        $public="(p.listener_id IS NULL OR p.listener_id<>$uid)";
        $tot=$q("SELECT COUNT(*) n,COALESCE(SUM(t.duration),0) secs $pl WHERE $thisYear AND $visible AND $own AND $public")[0];
        $prev=$q("SELECT COUNT(*) n $pl WHERE $lastYear AND $visible AND $own AND $public")[0]['n'];
        $topFan=$q("SELECT u.username name,COUNT(*) n $pl JOIN users u ON u.id=p.listener_id
            WHERE $thisYear AND $visible AND $own AND p.listener_id<>$uid
            GROUP BY u.id,u.username ORDER BY n DESC,u.id LIMIT 1")[0]??null;
        $hits=$q("SELECT t.id,COUNT(*) n $pl WHERE $thisYear AND $visible AND $own AND $year=2026
            GROUP BY t.id ORDER BY n DESC,t.id LIMIT 1")[0]??null;
        $place=$q("SELECT t.artist,COUNT(*) n $pl WHERE $thisYear AND $visible GROUP BY t.artist ORDER BY n DESC");
        $pos=null;$last=-1;$j=0;foreach($place as $i=>$a){
            if($a['n']!==$last){$j=$i+1;$last=$a['n'];}
            if($a['artist']===$u['username']){$pos=$j;break;}
        }
        $creator=['place'=>$pos,'plays'=>(int)$tot['n'],'minutes'=>(int)round($tot['secs']/60),'approx'=>true,
          'prev'=>(int)$prev,'growth'=>$prev&&$old&&$old<'2026-01-01'?(int)round(100*($tot['n']/$prev-1)):null,
          'fan'=>$topFan?['name'=>$topFan['name'],'count'=>(int)$topFan['n']]:null,
          'hit'=>$hits?['id'=>(int)$hits['id'],'count'=>(int)$hits['n']]:null];
    }
    return ['name'=>$u['username'],'plays'=>$plays,'tracks'=>array_values($tracks),'ratings'=>$ratings,
        'prior'=>$before,'albumCount'=>count($albums),'rank'=>$rank,'creator'=>$creator,'since'=>$old];
}
