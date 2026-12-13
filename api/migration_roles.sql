-- Миграция: добавление ролей пользователей
-- Запустить один раз: mysql -u USER -p DATABASE < migration_roles.sql

-- Добавляем колонку role в таблицу users
ALTER TABLE users ADD COLUMN IF NOT EXISTS role ENUM('admin', 'unlimited', 'user') NOT NULL DEFAULT 'user';

-- Индекс для быстрой фильтрации по роли
ALTER TABLE users ADD INDEX IF NOT EXISTS idx_users_role (role);

-- Установи себе роль администратора вручную (замени YOUR_USERNAME на свой ник):
-- UPDATE users SET role = 'admin' WHERE username = 'YOUR_USERNAME';
