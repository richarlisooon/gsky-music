-- Индексы для оптимизации производительности запросов
-- Запустить один раз: mysql -u USER -p DATABASE < create_indexes.sql

-- tracks: основные сортировки и фильтры
ALTER TABLE tracks ADD INDEX IF NOT EXISTS idx_tracks_rating (rating DESC);
ALTER TABLE tracks ADD INDEX IF NOT EXISTS idx_tracks_play_count (play_count DESC);
ALTER TABLE tracks ADD INDEX IF NOT EXISTS idx_tracks_artist (artist);
ALTER TABLE tracks ADD INDEX IF NOT EXISTS idx_tracks_album_id (album_id);

-- users_rating: поиск оценок по пользователю и треку
ALTER TABLE users_rating ADD INDEX IF NOT EXISTS idx_ur_user_id (user_id);
ALTER TABLE users_rating ADD INDEX IF NOT EXISTS idx_ur_song_id (song_id);
ALTER TABLE users_rating ADD INDEX IF NOT EXISTS idx_ur_user_song (user_id, song_id);

-- favorites: по пользователю
ALTER TABLE favorites ADD INDEX IF NOT EXISTS idx_fav_user_id (user_id);
ALTER TABLE favorites ADD INDEX IF NOT EXISTS idx_fav_user_track (user_id, track_id);

-- track_feats: по треку
ALTER TABLE track_feats ADD INDEX IF NOT EXISTS idx_tf_track_id (track_id);
ALTER TABLE track_feats ADD INDEX IF NOT EXISTS idx_tf_user_id (user_id);

-- albums: по артисту
ALTER TABLE albums ADD INDEX IF NOT EXISTS idx_albums_artist (artist);

-- user_listen_stats: по пользователю
ALTER TABLE user_listen_stats ADD INDEX IF NOT EXISTS idx_uls_user_id (user_id);

-- achievement_notifications: по пользователю и статусу
ALTER TABLE achievement_notifications ADD INDEX IF NOT EXISTS idx_an_user_read (user_id, is_read);

-- playlists: по пользователю
ALTER TABLE playlists ADD INDEX IF NOT EXISTS idx_pl_user_id (user_id);

-- playlist_tracks: по плейлисту
ALTER TABLE playlist_tracks ADD INDEX IF NOT EXISTS idx_pt_playlist_id (playlist_id);

-- Таблицы которые создавались динамически - создать один раз при деплое
CREATE TABLE IF NOT EXISTS track_dislikes (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    user_id    INT NOT NULL,
    track_audio VARCHAR(500) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY unique_dislike (user_id, track_audio(255))
);
ALTER TABLE track_dislikes ADD INDEX IF NOT EXISTS idx_td_user_id (user_id);

CREATE TABLE IF NOT EXISTS smart_preferences (
    user_id       INT PRIMARY KEY,
    prefer_tags   TEXT,
    avoid_tags    TEXT,
    min_rating    FLOAT DEFAULT 0,
    updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_listen_stats (
    user_id         INT PRIMARY KEY,
    total_seconds   BIGINT DEFAULT 0,
    tracks_listened INT DEFAULT 0,
    last_active     DATE DEFAULT NULL,
    streak_days     INT DEFAULT 0,
    updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS achievement_notifications (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    user_id    INT NOT NULL,
    type       VARCHAR(100),
    message    TEXT,
    is_read    TINYINT DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE achievement_notifications ADD INDEX IF NOT EXISTS idx_an_user_read2 (user_id, is_read);

CREATE TABLE IF NOT EXISTS chess_games (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    invite_id   INT NOT NULL,
    white_id    INT NOT NULL,
    black_id    INT NOT NULL,
    fen         TEXT,
    status      VARCHAR(50) DEFAULT 'active',
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE chess_games ADD INDEX IF NOT EXISTS idx_cg_invite (invite_id);
