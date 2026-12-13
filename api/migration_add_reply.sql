-- Добавляем поле reply_to_id в таблицу messages
ALTER TABLE messages
    ADD COLUMN reply_to_id INT NULL DEFAULT NULL AFTER text,
    ADD INDEX idx_reply (reply_to_id),
    ADD FOREIGN KEY fk_reply (reply_to_id) REFERENCES messages(id) ON DELETE SET NULL;
