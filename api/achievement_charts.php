<?php
function calcMultiplier(int $n): float {
    // Динамический коэффициент: старт 0.4, +0.01 за каждый трек, максимум 1
    return min(1.0, 0.4 + 0.01 * $n);
}

// Общие правила для профиля и ленты. Временные награды в БД не записываем.
function achievement_charts(mysqli $db): array {
    $rankSql = "
        SELECT u.id, u.username,
            COUNT(DISTINCT all_tracks.track_id) AS songs_count,
            IFNULL(AVG(track_avgs.avg_rating), 0) AS avg_rating
        FROM users u
        LEFT JOIN (
            SELECT u2.id AS user_id, t.id AS track_id
            FROM users u2 JOIN tracks t ON t.artist = u2.username
            UNION
            SELECT tf.user_id, tf.track_id
            FROM track_feats tf
            JOIN tracks t ON t.id = tf.track_id
            JOIN users u3 ON u3.id = tf.user_id
            WHERE t.artist != u3.username
        ) AS all_tracks ON all_tracks.user_id = u.id
        LEFT JOIN (
            SELECT t2.id AS track_id, AVG(ur.rating) AS avg_rating
            FROM tracks t2 JOIN users_rating ur ON t2.audio = ur.song_id
            GROUP BY t2.id
        ) AS track_avgs ON track_avgs.track_id = all_tracks.track_id
        WHERE u.username IS NOT NULL AND u.username != ''
        GROUP BY u.id
        HAVING songs_count > 0
    ";
    $rankRes = $db->query($rankSql);
    $allUsers = [];
    while ($rankRes && $row = $rankRes->fetch_assoc()) {
        $allUsers[] = [
            'id'           => (int)$row['id'],
            'final_rating' => (float)$row['avg_rating'] * calcMultiplier((int)$row['songs_count']),
        ];
    }
    usort($allUsers, fn($a,$b) => $b['final_rating'] <=> $a['final_rating']);
    $artists = [];
    $awards = [];
    foreach ($allUsers as $i => $artist) {
        $id = $artist['id'];
        $artists[$id] = [$i + 1, $artist['final_rating']];
        if ($i === 0) $awards[$id]['ever_top1'] = true;
        if ($i < 5) $awards[$id]['top5_artist_ever'] = true;
    }

    // ── Топ-5 альбомов на главной (averageRating desc, только альбомы с 4+ треками) ──
    $albumTop5Res = $db->query("
        SELECT a.id AS album_id, a.artist AS album_artist,
               (a.release_date IS NULL OR a.release_date <= DATE_SUB(CURDATE(), INTERVAL 7 DAY)) AS is_aged,
               IFNULL(AVG(track_avgs.avg_rating), 0) AS averageRating,
               COUNT(DISTINCT t.id) AS trackCount
        FROM albums a
        LEFT JOIN tracks t ON a.id = t.album_id
        LEFT JOIN (
            SELECT t2.id AS track_id, AVG(ur.rating) AS avg_rating
            FROM tracks t2 JOIN users_rating ur ON t2.audio = ur.song_id
            GROUP BY t2.id
        ) AS track_avgs ON track_avgs.track_id = t.id
        GROUP BY a.id
        HAVING trackCount > 3
        ORDER BY averageRating DESC
        LIMIT 5
    ");
    $owners = [];
    while ($albumTop5Res && $row = $albumTop5Res->fetch_assoc()) {
        if ($row['is_aged']) $owners[(string)$row['album_artist']]['top5_album_ever'] = true;
    }

    // ── Топ-5 треков на главной (rating desc) ─────────────────────
    $trackTop5Res = $db->query("
        SELECT t.id, t.artist,
               (al.release_date IS NULL OR al.release_date <= DATE_SUB(CURDATE(), INTERVAL 7 DAY)) AS is_aged
        FROM tracks t
        LEFT JOIN albums al ON al.id = t.album_id
        WHERE t.rating > 0
        ORDER BY t.rating DESC, t.id ASC
        LIMIT 5
    ");
    $tracks = [];
    while ($trackTop5Res && $row = $trackTop5Res->fetch_assoc()) {
        if (!$row['is_aged']) continue;
        $owners[(string)$row['artist']]['top5_track_ever'] = true;
        $tracks[] = (int)$row['id'];
    }
    if ($owners) {
        $users = $db->query("SELECT id, username FROM users WHERE username <> ''");
        while ($user = $users->fetch_assoc()) {
            foreach ($owners as $name => $keys) {
                if (strcasecmp((string)$name, $user['username']) === 0) {
                    $id = (int)$user['id'];
                    $awards[$id] = ($awards[$id] ?? []) + $keys;
                }
            }
        }
    }
    if ($tracks) {
        $ids = implode(',', $tracks);
        $feats = $db->query("SELECT user_id FROM track_feats WHERE track_id IN ($ids)
            UNION SELECT from_user_id FROM feat_invites WHERE status='accepted' AND track_id IN ($ids)");
        while ($row = $feats->fetch_assoc()) $awards[(int)$row['user_id']]['top5_track_ever'] = true;
    }
    return [$artists, $awards];
}

// Один пересчёт на всех зрителей, включая переход через границу в 7 дней.
function refresh_chart_achievements(mysqli $db, bool $force = false): void {
    $file = sys_get_temp_dir() . '/gsky_charts_' . md5(__DIR__);
    $lock = @fopen($file, 'c+');
    try {
        if ($lock && !flock($lock, LOCK_EX | LOCK_NB)) return;
        if (!$force && $lock && (int)fgets($lock) > time() - 15) return;
        [, $awards] = achievement_charts($db);
        $ins = $db->prepare('INSERT IGNORE INTO user_achievements (user_id, achievement_key)
            SELECT ?, ? FROM users WHERE id=? AND NOT EXISTS
            (SELECT 1 FROM user_achievements WHERE user_id=? AND achievement_key=?)');
        foreach ($awards as $id => $keys) {
            foreach (array_keys($keys) as $key) {
                $ins->bind_param('isiis', $id, $key, $id, $id, $key);
                $ins->execute();
            }
        }
        $ins->close();
        if ($lock) {
            rewind($lock);
            fwrite($lock, (string)time());
        }
    } catch (Throwable $e) {
        error_log('Chart achievements: ' . $e->getMessage());
    } finally {
        if ($lock) fclose($lock);
    }
}
