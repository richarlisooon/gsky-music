# Карта сайта G-SKY MUSIC

G-SKY MUSIC — музыкальный сайт с каталогом релизов, плеером, оценками, профилями артистов, чатом и играми. Все пути ниже указаны от папки `gskymusic`.

## Как устроен сайт

- `index.html` содержит шапку, меню, разметку экранов, плеера и диалогов. Например, разделу `albums` соответствует блок `#albums-page`.
- `js/app/shell.js` запускает приложение и переключает экраны. Начинай с `navigateTo()` и `loadPageData()`, если нужно понять, что происходит при переходе. «Игры», «Настройки», «Магазин» и «Премия» подгружают часть скриптов при открытии.
- `js/pages/` содержит логику экранов, `js/features/` — функции, которые используются на нескольких экранах, `js/player/` — плеер. В `js/core/data.js` находятся общие запросы к API и сохранение состояния плеера. Остальные запросы можно искать в модулях соответствующих функций.
- `api/` содержит PHP-обработчики. `api/config.php` отвечает за подключение к MySQL и общие функции сервера. SQL-миграции и схемы лежат в той же папке.
- `css/pages/` содержит стили отдельных экранов, `css/frames/` — шапки, плеера и диалогов, `css/mainfiles/` — базовые правила, переменные и анимации.

## Вкладки и экраны

| Раздел | Что в нём есть | Где искать |
| --- | --- | --- |
| Главная (`main`, логотип в шапке) | Умная волна, последний релиз, топы треков, альбомов и артистов, свежие оценки и достижения, общие плейлисты, переходы к играм | `js/pages/home.js`, `js/features/playlists.js`, `css/pages/home.css` |
| Релизы (`albums`) | Каталог, сортировка, фильтры по типу и тегам, фильтр неоценённых релизов, карточка релиза с треками, лайк релиза и воспроизведение | `js/pages/albums.js` (`loadAlbumsData()`, `showAlbumDetail()`), `css/pages/albums.css`, `api/get_albums.php`, `api/toggle_album_like.php` |
| Рейтинг (`rating`) | Чарты треков, топ недели и популярное по прослушиваниям | `js/pages/rating.js` (`showRatingPage()`), `css/pages/rating.css`, `api/get_top_tracks.php`, `api/get_weekly_top.php`, `api/get_most_played.php` |
| Оценка (`rate`) | Выбор трека и выставление оценки. Права на оценивание проверяются отдельно | `js/pages/rating.js` (`initRatePage()`), `js/features/rating-modal.js`, `js/core/auth.js`, `api/rate_song.php` |
| Артисты (`users`) | Список артистов, публичные профили и приглашения к совместным релизам | `js/pages/users.js`, `css/pages/users.css`, `api/get_users.php`, `api/get_user_profile.php`, `api/feat_invite.php` |
| Награды (`rewards`) | Лауреаты 2026 года из `api/premia.php?view=winners` и архив за 2024–2025 годы | `index.html`, `js/pages/rewards.js`, `css/pages/rewards.css` |
| Премия 2026 (`premia`) | Итоги по пяти номинациям, общие баллы и личные голоса. Голосование закрыто | `js/pages/premia.js`, `css/pages/premia.css`, `api/premia.php`, `api/premia_results.php`. Видимость ссылки задаёт `canSeePremia()` в `js/core/core.js` |
| Игры (`minigames`) | «Угадай трек», угадывание оценки, шахматы с игроком или ботом, сапёр, «Три в ряд» и Block Blast. Есть рекорды, статистика и награды за игру | `js/pages/games.js`, `js/features/game-stats.js`, `css/pages/games.css`, `api/minigames.php`, `api/get_game_records.php` |
| Видео (`videos`) | Разметка вкладки и форма загрузки видео. `shell.js` вызывает `loadVideos()` при наличии функции. Её определения в текущих JS-файлах не найдено | `index.html` (`#videos-page`), `css/pages/videos.css`, `js/features/release-editor.js` (`uploadVideo()`), `api/get_videos.php`, `api/upload_video.php` |
| Чат (`chat`, кнопка в шапке) | Общий чат и личные переписки, ответы, удаление сообщений, изображения и файлы | `js/pages/chat.js`, `css/pages/chat.css`, `api/chat_stream.php`, `api/get_messages.php`, `api/send_message.php`, `api/chat_upload_image.php`, `api/chat_upload_file.php` |
| Профиль (`profile`, меню аккаунта) | Свои релизы, статистика, достижения, избранное и плейлисты | `js/pages/profile.js`, `js/features/playlists.js`, `css/pages/profile.css`, `api/get_profile_stats.php`, `api/get_achievements.php` |
| Магазин (`shop`, меню аккаунта) | Покупка оформления за монеты | `js/pages/shop-page.js`, `js/pages/shop.js`, `css/pages/shop.css`, `api/shop.php`, `api/shop_catalog.php` |
| Настройки (`settings`, меню аккаунта) | Темы сайта и профиля, рамки, фоны карточек, оформление ника и предпросмотр | `js/pages/settings.js`, `js/app/appearance.js`, `css/pages/settings.css`, `css/cosmetics/cosmetics.css`, `api/theme.php` |
| Вход и регистрация (`login`, `register`) | Вход, регистрация, проверка сессии, выход и доступ к действиям по ролям | `index.html`, `js/core/auth.js`, `js/core/data.js`, `api/login.php`, `api/register.php`, `api/check_auth.php`, `api/admin_roles.php` |

## Функции, которые встречаются в нескольких разделах

| Функция | Где искать |
| --- | --- |
| Воспроизведение, очередь, перемешивание, повтор, громкость и перемотка | `js/player/core.js`, `js/player/actions.js`, `css/frames/player.css`. За полноэкранный вид и визуализацию отвечает `js/player/visuals.js`, за восстановление позиции и очереди — `js/core/data.js` |
| Умная волна | Кнопка главной — `toggleSmartWaveFromMain()` в `js/pages/home.js`. Подбор следующего трека и учёт реакций на музыку — `js/player/extras.js`. Настройки треков — `api/get_track_prefs.php` и `api/save_track_prefs.php` |
| Лайки и избранное | Действия с треком — `js/player/actions.js`, действия с релизом — `js/pages/albums.js`. Обработчики — `api/toggle_favorite.php`, `api/toggle_dislike.php` и `api/toggle_album_like.php` |
| Плейлисты | Создание, обложки, список треков, воспроизведение, публикация и лайки общих подборок — `js/features/playlists.js`, `css/pages/playlists.css`, `api/playlists.php`. Свои подборки открываются из профиля, общие показываются на главной |
| Загрузка и редактирование релизов | Формы в `index.html`, логика в `js/features/release-editor.js`. Добавление релизов и треков — `api/add_album.php`, `api/add_tracks.php`, загрузка файлов — `api/upload_file.php`. Отложенная публикация — `api/get_scheduled.php`, `api/update_scheduled.php`, `api/publish_scheduled.php` |
| Монеты, ежедневное колесо и награды | `js/features/coins.js`, `api/coins.php`, `api/daily_wheel.php`, `api/achievement_rewards.php` |
| Поиск в шапке | `js/app/search.js`, разметка в `index.html`, стили в `css/frames/navbar.css` |
| Уведомления и обновление открытых экранов | Панель уведомлений — `js/app/notifications.js`, общие события — `js/core/core.js`, обновления данных — `js/app/live-updates.js` |
| Предложения по сайту | Кнопка в шапке и форма в `index.html`, логика в `js/features/suggestions.js`, обработчик в `api/suggestions.php` |
| Мобильное меню | Разметка в `index.html`, переключение в `js/mobile/navigation.js`, оформление в `css/frames/navbar.css` |

## Как подводятся итоги премии 2026 года

При первом открытии премии, наград, ленты достижений или достижений профиля `api/premia_results.php` суммирует голоса из `premia_votes` за сезон 2026. Сайт автоматически создаёт таблицу `premia_results` и сохраняет в ней итоговые карточки. В той же транзакции победители получают награды в `user_achievements`. Исходные голоса остаются на месте. Личные голоса загружаются отдельно. Изменения состава релиза после подведения итогов не меняют награды.

При равенстве максимальных баллов побеждают все лидеры. При нуле голосов победителя нет. За трек награждаются автор и все участники фита. За альбом и обложку награждаются автор и соисполнители релиза. Для релизов короче четырёх треков учитываются все фиты, для остальных нужно участие минимум в 80% треков.

Описания достижений находятся в `api/premia_awards.php`, иконки в `api/achievement_icons.php`. Для обновления действующего сайта не нужно импортировать `schema.sql`.

## Легендарная обводка победителей

В `js/core/music-awards.js` хранятся ID победителей закрытых сезонов 2024–2026. Список сверяется с архивом «Награды» и ответом `api/premia.php?view=winners`. При добавлении нового сезона внеси в него ID победителей, включая всех разделивших первое место. В `tracks` входят победители «Трека года», в `albums` — победители «Альбома года» и «Обложки года». ID из разных таблиц могут совпадать.

При отрисовке карточки используй `MusicAwards.mark(element, 'track', track.id)` или `MusicAwards.mark(element, 'album', album.id)`. Для строк HTML есть `MusicAwards.className(type, id)`. Правила в `css/mainfiles/music-awards.css` используют общий градиент `--tier-legendary`. Рейтинг и принадлежность трека к награждённому альбому на рамку не влияют.
