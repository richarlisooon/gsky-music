-- Миграция: магазин монеток (темы, рамки аватара, фоны карточки артиста)
-- Запустить один раз: mysql -u USER -p DATABASE < migration_shop.sql

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS shop_owned_themes     TEXT DEFAULT NULL,   -- JSON-массив ключей купленных тем
    ADD COLUMN IF NOT EXISTS shop_custom_unlocked   TINYINT(1) NOT NULL DEFAULT 0, -- куплен ли "свой цвет"
    ADD COLUMN IF NOT EXISTS shop_owned_frames      TEXT DEFAULT NULL,   -- JSON-массив ключей купленных рамок
    ADD COLUMN IF NOT EXISTS equipped_frame         VARCHAR(40) DEFAULT NULL, -- активная рамка аватара
    ADD COLUMN IF NOT EXISTS shop_owned_artist_bg   TEXT DEFAULT NULL,   -- JSON-массив ключей купленных фонов карточки
    ADD COLUMN IF NOT EXISTS equipped_artist_bg     VARCHAR(40) DEFAULT NULL; -- активный фон карточки артиста

-- Таблица покупок (для истории — не обязательна для работы, но полезна для аудита)
CREATE TABLE IF NOT EXISTS shop_purchases (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    user_id       INT NOT NULL,
    item_type     VARCHAR(20) NOT NULL,   -- 'theme' | 'custom_color' | 'frame' | 'artist_bg'
    item_id       VARCHAR(40) NOT NULL,
    price         INT NOT NULL,
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_sp_user (user_id)
);

-- «Сохранение стрика»: 1 — куплено и ещё не потрачено (одновременно максимум одно).
-- Колонка также создаётся автоматически (ensure_shop_columns в config.php).
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS shop_streak_saver TINYINT(1) NOT NULL DEFAULT 0;


-- «Цвет никнейма»: купленные (JSON-массив ключей) и активный.
-- Колонки также создаются автоматически (ensure_shop_columns в config.php).
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS shop_owned_nick_colors TEXT DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS equipped_nick_color    VARCHAR(40) DEFAULT NULL;
