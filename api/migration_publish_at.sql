-- Отложенный выход релизов (publish_at, время в UTC).
-- Выполнять вручную не обязательно: колонки создаются автоматически
-- (ensure_publish_at_columns в config.php) при первом обращении к API.
-- NULL = релиз опубликован сразу; значение в будущем = релиз скрыт до этого момента.
ALTER TABLE albums ADD COLUMN publish_at DATETIME NULL DEFAULT NULL;
ALTER TABLE albums ADD INDEX idx_albums_publish_at (publish_at);
ALTER TABLE tracks ADD COLUMN publish_at DATETIME NULL DEFAULT NULL;
ALTER TABLE tracks ADD INDEX idx_tracks_publish_at (publish_at);
