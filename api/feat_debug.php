<?php
header('Content-Type: application/json');

require_once __DIR__ . '/config.php';
$db = db_connect();
if ($db->connect_error) die(json_encode(['error' => 'DB fail']));
$db->set_charset('utf8mb4');

$out = [];

// 1. Фиты для трека 684
$r = $db->query("SELECT * FROM track_feats WHERE track_id = 684");
$out['track_feats_684'] = $r ? $r->fetch_all(MYSQLI_ASSOC) : $db->error;

// 2. Данные трека 684
$r = $db->query("SELECT t.id, t.title, t.artist, t.album_id, a.title AS album_title, a.artist AS album_artist
                 FROM tracks t LEFT JOIN albums a ON a.id = t.album_id WHERE t.id = 684");
$out['track_684'] = $r ? $r->fetch_all(MYSQLI_ASSOC) : $db->error;

// 3. Данные пользователя 55
$r = $db->query("SELECT id, username FROM users WHERE id = 55");
$out['user_55'] = $r ? $r->fetch_all(MYSQLI_ASSOC) : $db->error;

// 4. Треки где user_id=55 в track_feats
$r = $db->query("SELECT tf.*, t.title AS track_title, t.album_id FROM track_feats tf 
                 LEFT JOIN tracks t ON t.id = tf.track_id WHERE tf.user_id = 55");
$out['user_55_feats'] = $r ? $r->fetch_all(MYSQLI_ASSOC) : $db->error;

// 5. Подзапрос feat_albums для user 55 (тот же SQL что в get_user_profile)
$featIds = [684]; // track_ids где user 55 на фите
$ids = implode(',', $featIds);
$username55 = $db->query("SELECT username FROM users WHERE id=55")->fetch_assoc()['username'];
$safe = $db->real_escape_string($username55);

$sql = "
    SELECT album_id, album_title, album_cover, album_artist, release_date, total_tracks, feat_tracks,
           ROUND(feat_tracks * 1.0 / total_tracks, 2) AS ratio
    FROM (
        SELECT
            a.id          AS album_id,
            a.title       AS album_title,
            a.cover       AS album_cover,
            a.artist      AS album_artist,
            a.release_date,
            COUNT(t.id)   AS total_tracks,
            SUM(CASE WHEN t.id IN ($ids) THEN 1 ELSE 0 END) AS feat_tracks
        FROM albums a
        INNER JOIN tracks t ON t.album_id = a.id
        WHERE a.artist != '$safe'
        GROUP BY a.id, a.title, a.cover, a.artist, a.release_date
    ) AS sub
    WHERE total_tracks > 0
    ORDER BY release_date DESC, album_id DESC
";
$r = $db->query($sql);
$out['feat_albums_query_all'] = $r ? $r->fetch_all(MYSQLI_ASSOC) : $db->error;

// 6. То же но с фильтром >= 0.8
$sql2 = $sql; // заменим WHERE
$r = $db->query("
    SELECT album_id, album_title, album_artist, total_tracks, feat_tracks,
           ROUND(feat_tracks * 1.0 / total_tracks, 2) AS ratio
    FROM (
        SELECT
            a.id AS album_id, a.title AS album_title, a.artist AS album_artist,
            COUNT(t.id) AS total_tracks,
            SUM(CASE WHEN t.id IN ($ids) THEN 1 ELSE 0 END) AS feat_tracks
        FROM albums a
        INNER JOIN tracks t ON t.album_id = a.id
        WHERE a.artist != '$safe'
        GROUP BY a.id, a.title, a.artist
    ) AS sub
    WHERE total_tracks > 0 AND feat_tracks * 1.0 / total_tracks >= 0.8
");
$out['feat_albums_filtered'] = $r ? $r->fetch_all(MYSQLI_ASSOC) : $db->error;

echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
$db->close();