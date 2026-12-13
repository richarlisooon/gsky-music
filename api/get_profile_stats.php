<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/streak.php';
api_headers();

$db = db_connect();

// ВАЖНО: Таблица user_listen_stats создаётся один раз при деплое.
// Раскомментируй и выполни один раз если нужно создать таблицу:
// // CREATE TABLE выполняется один раз при деплое (см. create_indexes.sql)

$userId = isset($_GET['user_id']) ? (int)$_GET['user_id'] : 0;
if (!$userId) die(json_encode(['success'=>false,'error'=>'user_id required']));

try {
    // Прослушивания и время
    $stmt = $db->prepare('SELECT total_seconds, tracks_listened, streak_days, last_active FROM user_listen_stats WHERE user_id=?');
    $stmt->bind_param('i',$userId); $stmt->execute();
    $stmt->bind_result($totalSec,$tracksListened,$streakDays,$lastActive); $stmt->fetch(); $stmt->close();
    $totalSec=(int)($totalSec??0); $tracksListened=(int)($tracksListened??0); $streakDays=(int)($streakDays??0);

    // Актуализируем стрик: если пропущен один день и есть «Сохранение стрика» —
    // оно тратится и стрик сохраняется, иначе при пропуске стрик сбрасывается.
    $resolved   = streak_resolve($db, $userId);
    $streakDays = $resolved['streak'];
    $streakSaverUsed = $resolved['saver_used'];

    // Есть ли у пользователя активное (ещё не потраченное) сохранение стрика
    ensure_shop_columns($db);
    $streakSaver = false;
    $stmt = $db->prepare('SELECT shop_streak_saver FROM users WHERE id=?');
    $stmt->bind_param('i',$userId); $stmt->execute();
    $stmt->bind_result($saverFlag); $stmt->fetch(); $stmt->close();
    $streakSaver = ((int)($saverFlag ?? 0) === 1);

    // Оценки (сколько оценил сам пользователь)
    $stmt = $db->prepare('SELECT COUNT(*) FROM users_rating WHERE user_id=?');
    $stmt->bind_param('i',$userId); $stmt->execute();
    $stmt->bind_result($ratCnt); $stmt->fetch(); $stmt->close();

    // Избранное
    $stmt = $db->prepare('SELECT COUNT(*) FROM favorites WHERE user_id=?');
    $stmt->bind_param('i',$userId); $stmt->execute();
    $stmt->bind_result($favCnt); $stmt->fetch(); $stmt->close();

    // Имя пользователя
    $stmt = $db->prepare('SELECT username FROM users WHERE id=?');
    $stmt->bind_param('i',$userId); $stmt->execute();
    $stmt->bind_result($username); $stmt->fetch(); $stmt->close();

    $ownTracks=0; $ownAlbums=0; $ownPlays=0; $topTag=null; $avgRat=0;
    if ($username) {
        $stmt=$db->prepare('SELECT COUNT(*) FROM tracks WHERE artist=?');
        $stmt->bind_param('s',$username); $stmt->execute();
        $stmt->bind_result($ownTracks); $stmt->fetch(); $stmt->close();

        $stmt=$db->prepare('SELECT COUNT(*) FROM albums WHERE artist=?');
        $stmt->bind_param('s',$username); $stmt->execute();
        $stmt->bind_result($ownAlbums); $stmt->fetch(); $stmt->close();

        $stmt=$db->prepare('SELECT COALESCE(SUM(play_count),0) FROM tracks WHERE artist=?');
        $stmt->bind_param('s',$username); $stmt->execute();
        $stmt->bind_result($ownPlays); $stmt->fetch(); $stmt->close();

        // Средний рейтинг треков пользователя — как в карточке топ пользователей
        // Среднее средних рейтингов каждого трека (через users_rating)
        $stmt=$db->prepare("
            SELECT IFNULL(AVG(track_avgs.avg_rating), 0)
            FROM tracks t
            JOIN (
                SELECT t2.id AS track_id, AVG(ur.rating) AS avg_rating
                FROM tracks t2
                JOIN users_rating ur ON t2.audio = ur.song_id
                GROUP BY t2.id
            ) AS track_avgs ON track_avgs.track_id = t.id
            WHERE t.artist = ?
        ");
        $stmt->bind_param('s',$username); $stmt->execute();
        $stmt->bind_result($avgRat); $stmt->fetch(); $stmt->close();

        // Топ тег по высоко оцененным трекам
        $r=$db->prepare("SELECT tt.tag,COUNT(*) AS c FROM users_rating ur
            JOIN tracks t ON t.audio=ur.song_id
            JOIN track_tags tt ON tt.track_id=t.id
            WHERE ur.user_id=? AND ur.rating>=7 GROUP BY tt.tag ORDER BY c DESC LIMIT 1");
        if ($r) {
            $r->bind_param('i',$userId); $r->execute();
            $r->bind_result($topTag,$tc); $r->fetch(); $r->close();
        }
    }

    // Дизлайки
    $dislikeCnt=0;
    $chk=$db->query("SHOW TABLES LIKE 'track_dislikes'");
    if ($chk&&$chk->num_rows>0) {
        $stmt=$db->prepare('SELECT COUNT(*) FROM track_dislikes WHERE user_id=?');
        $stmt->bind_param('i',$userId); $stmt->execute();
        $stmt->bind_result($dislikeCnt); $stmt->fetch(); $stmt->close();
    }

    echo json_encode([
        'success'=>true,
        'total_seconds'=>$totalSec,
        'tracks_listened'=>$tracksListened,
        'streak_days'=>$streakDays,
        'streak_saver'=>$streakSaver,
        'streak_saver_used'=>$streakSaverUsed,
        'ratings_count'=>(int)($ratCnt??0),
        'avg_rating'=>$avgRat?round((float)$avgRat,1):0,
        'favorites_count'=>(int)($favCnt??0),
        'own_tracks'=>(int)$ownTracks,
        'own_albums'=>(int)$ownAlbums,
        'total_own_plays'=>(int)$ownPlays,
        'top_tag'=>$topTag,
        'dislike_count'=>(int)$dislikeCnt,
    ]);
} catch(Exception $e) {
    http_response_code(500);
    echo json_encode(['success'=>false,'error'=>$e->getMessage()]);
}
$db->close();