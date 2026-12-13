-- Миграция: добавляем UNIQUE на user_id чтобы ON DUPLICATE KEY UPDATE работал
-- Запустить один раз: mysql -u user -p dbname < migration_smart_preferences.sql

-- Удаляем дубликаты если есть (оставляем самую свежую запись на пользователя)
DELETE sp1 FROM smart_preferences sp1
INNER JOIN smart_preferences sp2
    ON sp1.user_id = sp2.user_id AND sp1.id > sp2.id;

-- Добавляем UNIQUE индекс
ALTER TABLE smart_preferences
    ADD UNIQUE INDEX IF NOT EXISTS idx_unique_user_id (user_id);
