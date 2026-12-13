-- Миграция: система монеток
-- Запустить один раз: mysql -u USER -p DATABASE < migration_coins.sql

-- Добавляем поле монет в таблицу users
ALTER TABLE users 
    ADD COLUMN IF NOT EXISTS coins INT DEFAULT 0,
    ADD COLUMN IF NOT EXISTS coins_earned_today INT DEFAULT 0,
    ADD COLUMN IF NOT EXISTS coins_date DATE DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS daily_bonus_date DATE DEFAULT NULL;

-- Таблица транзакций монет (для истории/аудита)
CREATE TABLE IF NOT EXISTS coin_transactions (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    user_id       INT NOT NULL,
    amount        INT NOT NULL,          -- положительное = начисление, отрицательное = трата
    reason        VARCHAR(100) NOT NULL, -- 'listen', 'daily_bonus', 'upload_track', 'upload_album', 'rate_track'
    ref_id        VARCHAR(255) DEFAULT NULL, -- id трека/альбома (для предотвращения дублей)
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_ct_user_id (user_id),
    INDEX idx_ct_reason_ref (user_id, reason, ref_id)
);
