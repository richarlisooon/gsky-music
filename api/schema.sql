-- phpMyAdmin SQL Dump
-- version 5.2.3-1.el9
-- https://www.phpmyadmin.net/
--
-- Хост: localhost
-- Время создания: Дек 13 2026 г., 20:18
-- Версия сервера: 8.0.46
-- Версия PHP: 8.0.30

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- База данных: `smorodzf_234`
--

-- --------------------------------------------------------

--
-- Структура таблицы `achievement_notifications`
--

CREATE TABLE `achievement_notifications` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `achievement_key` varchar(100) NOT NULL,
  `is_read` tinyint(1) DEFAULT '0',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `albums`
--

CREATE TABLE `albums` (
  `id` int NOT NULL,
  `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `artist` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `cover` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `release_date` date NOT NULL,
  `track_count` int NOT NULL,
  `created_at` date NOT NULL,
  `publish_at` datetime DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `album_likes`
--

CREATE TABLE `album_likes` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `album_id` int NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `analyze_queue`
--

CREATE TABLE `analyze_queue` (
  `id` int NOT NULL,
  `track_id` int NOT NULL,
  `track_title` varchar(255) DEFAULT NULL,
  `track_audio` varchar(512) DEFAULT NULL,
  `status` enum('pending','running','done','error','skip') DEFAULT 'pending',
  `message` text,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `chess_games`
--

CREATE TABLE `chess_games` (
  `id` int NOT NULL,
  `invite_id` int NOT NULL,
  `white_id` int NOT NULL,
  `black_id` int NOT NULL,
  `fen` text NOT NULL,
  `moves` text,
  `status` enum('active','white_wins','black_wins','draw','resigned_white','resigned_black') DEFAULT 'active',
  `draw_offer` enum('none','white','black') DEFAULT 'none',
  `turn` enum('white','black') DEFAULT 'white',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `chess_invites`
--

CREATE TABLE `chess_invites` (
  `id` int NOT NULL,
  `from_user` int NOT NULL,
  `to_user` int NOT NULL,
  `status` enum('pending','accepted','declined','cancelled') DEFAULT 'pending',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `coin_transactions`
--

CREATE TABLE `coin_transactions` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `amount` int NOT NULL,
  `reason` varchar(100) NOT NULL,
  `ref_id` varchar(255) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `conversations`
--

CREATE TABLE `conversations` (
  `id` int NOT NULL,
  `type` enum('private','group') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'private',
  `name` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `conversation_members`
--

CREATE TABLE `conversation_members` (
  `id` int NOT NULL,
  `conversation_id` int NOT NULL,
  `user_id` int NOT NULL,
  `joined_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `last_read_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `daily_wheel_spins`
--

CREATE TABLE `daily_wheel_spins` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `prize_type` varchar(20) NOT NULL,
  `prize_value` varchar(60) NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `diamond_grants`
--

CREATE TABLE `diamond_grants` (
  `track_id` int NOT NULL,
  `user_id` int NOT NULL,
  `granted_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `diamond_transactions`
--

CREATE TABLE `diamond_transactions` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `amount` int NOT NULL,
  `reason` varchar(100) NOT NULL,
  `ref_id` varchar(255) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `favorites`
--

CREATE TABLE `favorites` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `track_id` int NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;

-- --------------------------------------------------------

--
-- Структура таблицы `feat_invites`
--

CREATE TABLE `feat_invites` (
  `id` int NOT NULL,
  `track_id` int NOT NULL,
  `from_user_id` int NOT NULL,
  `to_user_id` int NOT NULL,
  `status` enum('pending','accepted','declined') DEFAULT 'pending',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `messages`
--

CREATE TABLE `messages` (
  `id` int NOT NULL,
  `conversation_id` int NOT NULL,
  `sender_id` int NOT NULL,
  `text` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `reply_to_id` int DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `playlists`
--

CREATE TABLE `playlists` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `name` varchar(255) NOT NULL,
  `cover` varchar(512) DEFAULT NULL,
  `is_favorite` tinyint(1) DEFAULT '0',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `is_dislike` tinyint(1) DEFAULT '0',
  `is_shared` tinyint(1) NOT NULL DEFAULT '0',
  `shared_at` datetime DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `playlist_likes`
--

CREATE TABLE `playlist_likes` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `playlist_id` int NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `playlist_tracks`
--

CREATE TABLE `playlist_tracks` (
  `id` int NOT NULL,
  `playlist_id` int NOT NULL,
  `track_id` int NOT NULL,
  `added_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `premia_votes`
--

CREATE TABLE `premia_votes` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `year` smallint NOT NULL,
  `category` varchar(20) NOT NULL,
  `nominee_id` int NOT NULL,
  `votes` int UNSIGNED NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `shop_purchases`
--

CREATE TABLE `shop_purchases` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `item_type` varchar(20) NOT NULL,
  `item_id` varchar(40) NOT NULL,
  `price` int NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `smart_preferences`
--

CREATE TABLE `smart_preferences` (
  `id` int UNSIGNED NOT NULL,
  `user_id` int UNSIGNED NOT NULL,
  `prefs_json` mediumtext NOT NULL,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `suggestions`
--

CREATE TABLE `suggestions` (
  `id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `message` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `suggestion_notifications`
--

CREATE TABLE `suggestion_notifications` (
  `id` int UNSIGNED NOT NULL,
  `admin_id` int NOT NULL,
  `suggestion_id` int UNSIGNED NOT NULL,
  `is_read` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `tracks`
--


-- --------------------------------------------------------

--
-- Структура таблицы `track_tags`
-- (на хостинге создавалась вручную; используется в get_profile_stats)
--

CREATE TABLE `track_tags` (
  `track_id` int NOT NULL,
  `tag` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  KEY `idx_tt_track` (`track_id`),
  KEY `idx_tt_tag` (`tag`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------
CREATE TABLE `tracks` (
  `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `artist` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci DEFAULT NULL,
  `rating` float NOT NULL DEFAULT '0',
  `audio` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `cover` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `scores` int NOT NULL DEFAULT '0',
  `id` int UNSIGNED NOT NULL,
  `album_id` int NOT NULL,
  `play_count` int NOT NULL DEFAULT '0',
  `duration` int NOT NULL,
  `current_position` int DEFAULT NULL,
  `previous_position` int DEFAULT NULL,
  `position_update_date` date DEFAULT NULL,
  `lyrics` mediumtext COLLATE utf8mb4_unicode_ci,
  `tags` text COLLATE utf8mb4_unicode_ci,
  `gain` float DEFAULT NULL,
  `bpm` float DEFAULT NULL,
  `track_number` int DEFAULT NULL,
  `publish_at` datetime DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `track_dislikes`
--

CREATE TABLE `track_dislikes` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `track_audio` varchar(500) NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `track_feats`
--

CREATE TABLE `track_feats` (
  `id` int NOT NULL,
  `track_id` int NOT NULL,
  `user_id` int NOT NULL,
  `username` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `track_features`
--

CREATE TABLE `track_features` (
  `track_id` int NOT NULL,
  `tags` text,
  `energy_level` int DEFAULT '5',
  `mood` varchar(50) DEFAULT NULL,
  `tempo` int DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `track_labels`
--

CREATE TABLE `track_labels` (
  `id` int UNSIGNED NOT NULL,
  `track_id` int UNSIGNED NOT NULL,
  `labels` text,
  `labeled_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `track_play_log`
--

CREATE TABLE `track_play_log` (
  `id` int NOT NULL,
  `track_id` int NOT NULL,
  `listener_id` int DEFAULT NULL,
  `played_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `users`
--

CREATE TABLE `users` (
  `id` int UNSIGNED NOT NULL,
  `username` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci DEFAULT NULL,
  `password` text NOT NULL,
  `avatar` varchar(255) CHARACTER SET utf8mb3 COLLATE utf8mb3_general_ci DEFAULT NULL,
  `created_at` date NOT NULL,
  `is_entered` tinyint(1) DEFAULT NULL,
  `role` enum('admin','unlimited','user') NOT NULL DEFAULT 'user',
  `coins` int DEFAULT '0',
  `coins_earned_today` int DEFAULT '0',
  `coins_date` date DEFAULT NULL,
  `daily_bonus_date` date DEFAULT NULL,
  `shop_owned_themes` text,
  `shop_custom_unlocked` tinyint(1) NOT NULL DEFAULT '0',
  `shop_owned_frames` text,
  `equipped_frame` varchar(40) DEFAULT NULL,
  `shop_owned_artist_bg` text,
  `equipped_artist_bg` varchar(40) DEFAULT NULL,
  `equipped_theme` varchar(30) DEFAULT NULL,
  `equipped_accent_color` varchar(7) DEFAULT NULL,
  `shop_owned_profile_themes` text,
  `equipped_profile_theme` varchar(40) DEFAULT NULL,
  `diamonds` int NOT NULL DEFAULT '0',
  `equipped_secondary_color` varchar(7) DEFAULT NULL,
  `shop_streak_saver` tinyint(1) NOT NULL DEFAULT '0',
  `shop_owned_nick_colors` text,
  `equipped_nick_color` varchar(40) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;

-- --------------------------------------------------------

--
-- Структура таблицы `users_rating`
--

CREATE TABLE `users_rating` (
  `id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `username` varchar(255) NOT NULL,
  `song_id` varchar(255) NOT NULL,
  `rating` float NOT NULL,
  `old_rating` decimal(5,2) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;

-- --------------------------------------------------------

--
-- Структура таблицы `user_achievements`
--

CREATE TABLE `user_achievements` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `achievement_key` varchar(100) NOT NULL,
  `earned_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `user_listen_stats`
--

CREATE TABLE `user_listen_stats` (
  `user_id` int NOT NULL,
  `total_seconds` bigint DEFAULT '0',
  `tracks_listened` int DEFAULT '0',
  `last_active` date DEFAULT NULL,
  `streak_days` int DEFAULT '0',
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `user_minigame_stats`
--

CREATE TABLE `user_minigame_stats` (
  `user_id` int NOT NULL,
  `game` varchar(50) NOT NULL,
  `wins` int DEFAULT '0',
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `user_preferences`
--

CREATE TABLE `user_preferences` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `track_id` int NOT NULL,
  `action` varchar(20) NOT NULL,
  `weight` float DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `user_track_prefs`
--

CREATE TABLE `user_track_prefs` (
  `user_id` int NOT NULL,
  `audio` varchar(500) NOT NULL,
  `skips` int NOT NULL DEFAULT '0',
  `listens_total` int NOT NULL DEFAULT '0',
  `listens_weighted` float NOT NULL DEFAULT '0',
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Структура таблицы `videos`
--

CREATE TABLE `videos` (
  `id` int NOT NULL,
  `title` varchar(255) NOT NULL,
  `description` text,
  `thumbnail` varchar(500) NOT NULL,
  `video_url` varchar(500) NOT NULL,
  `author` varchar(100) NOT NULL,
  `views` int DEFAULT '0',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;

--
-- Индексы сохранённых таблиц
--

--
-- Индексы таблицы `achievement_notifications`
--
ALTER TABLE `achievement_notifications`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `unique_notif` (`user_id`,`achievement_key`);

--
-- Индексы таблицы `albums`
--
ALTER TABLE `albums`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_albums_publish_at` (`publish_at`);

--
-- Индексы таблицы `album_likes`
--
ALTER TABLE `album_likes`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_user_album` (`user_id`,`album_id`),
  ADD KEY `idx_album_likes_user` (`user_id`),
  ADD KEY `idx_album_likes_album` (`album_id`);

--
-- Индексы таблицы `analyze_queue`
--
ALTER TABLE `analyze_queue`
  ADD PRIMARY KEY (`id`),
  ADD KEY `status` (`status`),
  ADD KEY `track_id` (`track_id`);

--
-- Индексы таблицы `chess_games`
--
ALTER TABLE `chess_games`
  ADD PRIMARY KEY (`id`);

--
-- Индексы таблицы `chess_invites`
--
ALTER TABLE `chess_invites`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_ci_to_status` (`to_user`,`status`);

--
-- Индексы таблицы `coin_transactions`
--
ALTER TABLE `coin_transactions`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_ct_user_id` (`user_id`),
  ADD KEY `idx_ct_reason_ref` (`user_id`,`reason`,`ref_id`);

--
-- Индексы таблицы `conversations`
--
ALTER TABLE `conversations`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_type` (`type`),
  ADD KEY `idx_updated` (`updated_at`);

--
-- Индексы таблицы `conversation_members`
--
ALTER TABLE `conversation_members`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uk_conv_user` (`conversation_id`,`user_id`),
  ADD KEY `idx_user` (`user_id`);

--
-- Индексы таблицы `daily_wheel_spins`
--
ALTER TABLE `daily_wheel_spins`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_dws_user` (`user_id`);

--
-- Индексы таблицы `diamond_grants`
--
ALTER TABLE `diamond_grants`
  ADD PRIMARY KEY (`track_id`,`user_id`),
  ADD KEY `idx_dg_user` (`user_id`);

--
-- Индексы таблицы `diamond_transactions`
--
ALTER TABLE `diamond_transactions`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_dt_user` (`user_id`);

--
-- Индексы таблицы `favorites`
--
ALTER TABLE `favorites`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `unique_favorite` (`user_id`,`track_id`),
  ADD KEY `idx_user_id` (`user_id`);

--
-- Индексы таблицы `feat_invites`
--
ALTER TABLE `feat_invites`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `unique_invite` (`track_id`,`to_user_id`),
  ADD KEY `idx_fi_to_status` (`to_user_id`,`status`);

--
-- Индексы таблицы `messages`
--
ALTER TABLE `messages`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_conversation` (`conversation_id`,`created_at`),
  ADD KEY `idx_sender` (`sender_id`),
  ADD KEY `idx_reply` (`reply_to_id`),
  ADD KEY `idx_msg_conv_id` (`conversation_id`,`id`);

--
-- Индексы таблицы `playlists`
--
ALTER TABLE `playlists`
  ADD PRIMARY KEY (`id`),
  ADD KEY `user_id` (`user_id`);

--
-- Индексы таблицы `playlist_likes`
--
ALTER TABLE `playlist_likes`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_user_playlist` (`user_id`,`playlist_id`),
  ADD KEY `idx_plikes_playlist` (`playlist_id`);

--
-- Индексы таблицы `playlist_tracks`
--
ALTER TABLE `playlist_tracks`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `unique_pt` (`playlist_id`,`track_id`),
  ADD KEY `playlist_id` (`playlist_id`);

--
-- Индексы таблицы `premia_votes`
--
ALTER TABLE `premia_votes`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_vote` (`user_id`,`year`,`category`,`nominee_id`);

--
-- Индексы таблицы `shop_purchases`
--
ALTER TABLE `shop_purchases`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_sp_user` (`user_id`);

--
-- Индексы таблицы `smart_preferences`
--
ALTER TABLE `smart_preferences`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_user` (`user_id`),
  ADD UNIQUE KEY `idx_unique_user_id` (`user_id`);

--
-- Индексы таблицы `suggestions`
--
ALTER TABLE `suggestions`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_sugg_created` (`created_at`),
  ADD KEY `idx_sugg_user` (`user_id`,`created_at`);

--
-- Индексы таблицы `suggestion_notifications`
--
ALTER TABLE `suggestion_notifications`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_admin_sugg` (`admin_id`,`suggestion_id`),
  ADD KEY `idx_admin_unread` (`admin_id`,`is_read`);

--
-- Индексы таблицы `tracks`
--
ALTER TABLE `tracks`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_artist` (`artist`),
  ADD KEY `idx_rating` (`rating`),
  ADD KEY `idx_play_count` (`play_count`),
  ADD KEY `idx_tracks_publish_at` (`publish_at`);

--
-- Индексы таблицы `track_dislikes`
--
ALTER TABLE `track_dislikes`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `unique_dislike` (`user_id`,`track_audio`(255)),
  ADD KEY `idx_user_id` (`user_id`);

--
-- Индексы таблицы `track_feats`
--
ALTER TABLE `track_feats`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `unique_feat` (`track_id`,`user_id`),
  ADD KEY `idx_track_id` (`track_id`),
  ADD KEY `idx_user_id` (`user_id`);

--
-- Индексы таблицы `track_features`
--
ALTER TABLE `track_features`
  ADD PRIMARY KEY (`track_id`);

--
-- Индексы таблицы `track_labels`
--
ALTER TABLE `track_labels`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `track_id` (`track_id`),
  ADD KEY `track_id_2` (`track_id`);

--
-- Индексы таблицы `track_play_log`
--
ALTER TABLE `track_play_log`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_tpl_track` (`track_id`),
  ADD KEY `idx_tpl_listener` (`listener_id`),
  ADD KEY `idx_tpl_played_at` (`played_at`);

--
-- Индексы таблицы `users`
--
ALTER TABLE `users`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_users_role` (`role`);

--
-- Индексы таблицы `users_rating`
--
ALTER TABLE `users_rating`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_user_id` (`user_id`),
  ADD KEY `idx_song_id` (`song_id`);

--
-- Индексы таблицы `user_achievements`
--
ALTER TABLE `user_achievements`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `unique_ach` (`user_id`,`achievement_key`),
  ADD KEY `idx_user_id` (`user_id`),
  ADD KEY `idx_ua_earned` (`earned_at`,`id`);

--
-- Индексы таблицы `user_listen_stats`
--
ALTER TABLE `user_listen_stats`
  ADD PRIMARY KEY (`user_id`),
  ADD KEY `idx_user_id` (`user_id`);

--
-- Индексы таблицы `user_minigame_stats`
--
ALTER TABLE `user_minigame_stats`
  ADD PRIMARY KEY (`user_id`,`game`),
  ADD KEY `idx_umgs_user` (`user_id`);

--
-- Индексы таблицы `user_preferences`
--
ALTER TABLE `user_preferences`
  ADD PRIMARY KEY (`id`),
  ADD KEY `user_id` (`user_id`),
  ADD KEY `track_id` (`track_id`);

--
-- Индексы таблицы `user_track_prefs`
--
ALTER TABLE `user_track_prefs`
  ADD PRIMARY KEY (`user_id`,`audio`(255));

--
-- Индексы таблицы `videos`
--
ALTER TABLE `videos`
  ADD PRIMARY KEY (`id`);

--
-- AUTO_INCREMENT для сохранённых таблиц
--

--
-- AUTO_INCREMENT для таблицы `achievement_notifications`
--
ALTER TABLE `achievement_notifications`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `albums`
--
ALTER TABLE `albums`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `album_likes`
--
ALTER TABLE `album_likes`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `analyze_queue`
--
ALTER TABLE `analyze_queue`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `chess_games`
--
ALTER TABLE `chess_games`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `chess_invites`
--
ALTER TABLE `chess_invites`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `coin_transactions`
--
ALTER TABLE `coin_transactions`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `conversations`
--
ALTER TABLE `conversations`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `conversation_members`
--
ALTER TABLE `conversation_members`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `daily_wheel_spins`
--
ALTER TABLE `daily_wheel_spins`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `diamond_transactions`
--
ALTER TABLE `diamond_transactions`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `favorites`
--
ALTER TABLE `favorites`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `feat_invites`
--
ALTER TABLE `feat_invites`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `messages`
--
ALTER TABLE `messages`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `playlists`
--
ALTER TABLE `playlists`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `playlist_likes`
--
ALTER TABLE `playlist_likes`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `playlist_tracks`
--
ALTER TABLE `playlist_tracks`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `premia_votes`
--
ALTER TABLE `premia_votes`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `shop_purchases`
--
ALTER TABLE `shop_purchases`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `smart_preferences`
--
ALTER TABLE `smart_preferences`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `suggestions`
--
ALTER TABLE `suggestions`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `suggestion_notifications`
--
ALTER TABLE `suggestion_notifications`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `tracks`
--
ALTER TABLE `tracks`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `track_dislikes`
--
ALTER TABLE `track_dislikes`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `track_feats`
--
ALTER TABLE `track_feats`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `track_labels`
--
ALTER TABLE `track_labels`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `track_play_log`
--
ALTER TABLE `track_play_log`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `users`
--
ALTER TABLE `users`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `users_rating`
--
ALTER TABLE `users_rating`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `user_achievements`
--
ALTER TABLE `user_achievements`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `user_preferences`
--
ALTER TABLE `user_preferences`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT для таблицы `videos`
--
ALTER TABLE `videos`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- Ограничения внешнего ключа сохраненных таблиц
--

--
-- Ограничения внешнего ключа таблицы `conversation_members`
--
ALTER TABLE `conversation_members`
  ADD CONSTRAINT `conversation_members_ibfk_1` FOREIGN KEY (`conversation_id`) REFERENCES `conversations` (`id`) ON DELETE CASCADE;

--
-- Ограничения внешнего ключа таблицы `messages`
--
ALTER TABLE `messages`
  ADD CONSTRAINT `messages_ibfk_1` FOREIGN KEY (`conversation_id`) REFERENCES `conversations` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `messages_ibfk_2` FOREIGN KEY (`reply_to_id`) REFERENCES `messages` (`id`) ON DELETE SET NULL;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
