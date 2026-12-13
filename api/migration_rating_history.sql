-- Миграция: отслеживание изменения оценки трека
-- Добавляет в users_rating хранение предыдущей оценки и времени
-- последнего изменения, чтобы в блоках "последние оценки" можно было
-- показывать "старая оценка → новая оценка" вместо одной цифры.
-- Выполнить один раз на базе данных.

ALTER TABLE users_rating
    ADD COLUMN old_rating DECIMAL(5,2) NULL DEFAULT NULL AFTER rating,
    ADD COLUMN updated_at TIMESTAMP NULL DEFAULT NULL AFTER old_rating;
