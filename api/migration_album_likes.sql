-- Миграция: лайки релизов (альбомов)
-- Создаёт таблицу для хранения лайков пользователей на альбомы.
-- Выполнить один раз на базе данных.

CREATE TABLE IF NOT EXISTS album_likes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    album_id INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_user_album (user_id, album_id),
    KEY idx_album_likes_user (user_id),
    KEY idx_album_likes_album (album_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
