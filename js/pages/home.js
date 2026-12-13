/* Home header: greeting and decorative equalizer. */
// Шапка главной: волна из столбиков + приветствие по имени
(function () {
    var wave = document.getElementById('home-header-wave');
    if (wave && !wave.children.length) {
        var frag = document.createDocumentFragment();
        for (var i = 0; i < 64; i++) {
            var bar = document.createElement('span');
            // плавная «огибающая» + небольшой разброс, чтобы выглядело как реальная дорожка
            var env = Math.sin((i / 63) * Math.PI);
            var h = 14 + env * 70 * (0.55 + 0.45 * Math.abs(Math.sin(i * 1.7)));
            bar.style.setProperty('--h', h.toFixed(0) + '%');
            bar.style.setProperty('--d', ((i * 0.11) % 1.6).toFixed(2) + 's');
            frag.appendChild(bar);
        }
        wave.appendChild(frag);
    }

    function greetingByTime() {
        var h = new Date().getHours();
        if (h >= 5 && h < 12) return 'Доброе утро';
        if (h >= 12 && h < 18) return 'Добрый день';
        if (h >= 18 && h < 23) return 'Добрый вечер';
        return 'Доброй ночи';
    }

    function updateGreeting() {
        var title = document.getElementById('home-header-title');
        var sub = document.getElementById('home-header-sub');
        if (!title) return;
        var name = '';
        try {
            var raw = localStorage.getItem('currentUser');
            var user = raw ? JSON.parse(raw) : null;
            name = user && user.username ? String(user.username) : '';
        } catch (e) {}
        var hello = greetingByTime();
        title.textContent = name ? hello + ', ' + name : hello;
        if (sub) sub.textContent = name ? 'Что послушаем сегодня?' : 'Войди, чтобы оценивать треки и играть';
    }
    updateGreeting();
    document.addEventListener('DOMContentLoaded', updateGreeting);

    // Вход, выход и смена аккаунта пишут/удаляют currentUser в localStorage —
    // ловим это сразу, чтобы шапка менялась без перезагрузки страницы.
    if (!window.__homeGreetingHooked) {
        window.__homeGreetingHooked = true;
        var proto = Storage.prototype;
        var origSet = proto.setItem, origRemove = proto.removeItem, origClear = proto.clear;
        var later = function () { setTimeout(function () { if (window.updateHomeGreeting) window.updateHomeGreeting(); }, 0); };
        proto.setItem = function (k) { var r = origSet.apply(this, arguments); if (k === 'currentUser') later(); return r; };
        proto.removeItem = function (k) { var r = origRemove.apply(this, arguments); if (k === 'currentUser') later(); return r; };
        proto.clear = function () { var r = origClear.apply(this, arguments); later(); return r; };
        // вход/выход в другой вкладке
        window.addEventListener('storage', function (e) { if (!e.key || e.key === 'currentUser') later(); });
    }
    window.updateHomeGreeting = updateGreeting;
})();

/* ============================================================================
   Section: home page charts and activity
   ============================================================================ */

function updateSmartPlayerCard() {
    const titleEl = document.getElementById('smart-track-title');
    const artistEl = document.getElementById('smart-track-artist');
    const coverEl = document.getElementById('smart-track-cover');
    const equalizerEl = document.getElementById('smart-equalizer');

    // Карточка умной волны
    const waveTitleEl = document.getElementById('wave-track-title');
    const waveArtistEl = document.getElementById('wave-track-artist');
    const waveCoverEl = document.getElementById('wave-track-cover');
    const waveEqualizerEl = document.getElementById('wave-equalizer');

    const isPlaying = typeof audioPlayer !== 'undefined' && !audioPlayer.paused;
    const isSmartActive = (window.SmartPlayer && window.SmartPlayer.isActive) || !!window.isSmartModeActive;

    // Сбрасываем обложку и текст карточки волны, если смарт выключен —
    // возвращаем ровно то состояние, которое было в разметке до
    // первого включения волны (плейсхолдер, а не пустую строку).
    if (!isSmartActive) {
        if (waveCoverEl) waveCoverEl.style.backgroundImage = '';
        if (waveTitleEl) waveTitleEl.textContent = 'Нажмите «Включить волну»';
        if (waveArtistEl) waveArtistEl.textContent = 'адаптируется под ваши вкусы';
    }

    if (typeof currentTrackData !== 'undefined' && currentTrackData && currentTrackData.trackTitle) {
        // Обновляем карточку активного режима
        if (isSmartActive) {
            if (waveTitleEl) waveTitleEl.textContent = currentTrackData.trackTitle;
            if (waveArtistEl) waveArtistEl.textContent = currentTrackData.artist || '';
            if (waveCoverEl && currentTrackData.cover) {
                waveCoverEl.style.backgroundImage = `url('${currentTrackData.cover}')`;
                waveCoverEl.style.display = '';
            }
        } else {
            if (titleEl) titleEl.textContent = currentTrackData.trackTitle;
            if (artistEl) artistEl.textContent = currentTrackData.artist || '';
            if (coverEl && currentTrackData.cover) coverEl.style.backgroundImage = `url('${currentTrackData.cover}')`;
        }
    }

    // Анимация эквалайзеров — работают только когда активна волна И играет трек
    const wavePlaying = isPlaying && isSmartActive;
    [equalizerEl, waveEqualizerEl].forEach(eq => {
        if (!eq) return;
        eq.querySelectorAll('span').forEach(s => {
            s.style.animationPlayState = wavePlaying ? 'running' : 'paused';
        });
    });

    // Обновляем вид кнопки волны
    _updateWaveButtonState();
}

function _updateWaveButtonState() {
    const btn = document.getElementById('main-smart-wave-btn');
    const label = document.getElementById('main-smart-wave-label');
    if (!btn || !label) return;

    const isActive = (window.SmartPlayer && window.SmartPlayer.isActive) || window.isSmartModeActive;
    const svg = btn.querySelector('svg');
    if (isActive) {
        label.textContent = ' ОСТАНОВИТЬ ВОЛНУ ';
        btn.classList.add('active-wave');
        btn.style.background = 'var(--accent-primary)';
        btn.style.borderColor = 'var(--accent-primary)';
        label.style.color = 'var(--text-on-primary)';
        if (svg) {
            svg.style.stroke = 'var(--text-on-primary)';
            svg.querySelectorAll('path').forEach(p => p.style.stroke = 'var(--text-on-primary)');
        }
    } else {
        label.textContent = ' ВКЛЮЧИТЬ ВОЛНУ ';
        btn.classList.remove('active-wave');
        btn.style.background = 'transparent';
        btn.style.borderColor = 'var(--accent-primary)';
        label.style.color = '';
        if (svg) {
            svg.style.stroke = 'white';
            svg.querySelectorAll('path').forEach(p => p.style.stroke = '');
        }
    }
}

function toggleSmartWaveFromMain() {
    if (window.SmartPlayer) {
        window.SmartPlayer.toggle();
        // Обновляем UI через небольшую задержку (toggle асинхронный при activate)
        setTimeout(_updateWaveButtonState, 300);
        setTimeout(_updateWaveButtonState, 1500);
    }
}

function updateLastRelease() {

    if (!albumsData || Object.keys(albumsData).length === 0) {
        return;
    }

    // Получаем все ID альбомов
    const albumIds = Object.keys(albumsData);

    // Находим максимальный ID (последний добавленный)
    let maxId = 0;
    let latestAlbumId = null;

    albumIds.forEach(id => {
        const numId = parseInt(id);
        if (numId > maxId) {
            maxId = numId;
            latestAlbumId = id;
        }
    });

    if (!latestAlbumId) {
        // Если не нашли по числовому сравнению, берем первый из списка
        latestAlbumId = albumIds[0];
    }

    const latestAlbum = albumsData[latestAlbumId];

    // Обновляем hero секцию
    const heroTitle = document.querySelector('.hero-title');
    const heroArtist = document.querySelector('.hero-artist');
    const heroDate = document.querySelector('.hero-date');
    const heroTracks = document.querySelector('.hero-tracks');
    const heroCover = document.querySelector('.hero-cover-image');
    const heroPlayBtn = document.querySelector('.hero-play-btn');
    const heroInfoBtn = document.querySelector('.hero-info-btn');

    if (heroTitle) heroTitle.textContent = latestAlbum.title || 'VENOM';
    if (heroArtist) heroArtist.textContent = latestAlbum.artist || 'pinkpotato';

    // Форматируем дату если нужно
    let releaseDate = latestAlbum.release_date || '06.05.25';
    if (releaseDate && releaseDate.includes('-')) {
        // Если дата в формате YYYY-MM-DD, преобразуем в ДД.ММ.ГГ
        const dateParts = releaseDate.split('-');
        if (dateParts.length === 3) {
            releaseDate = dateParts[2] + '.' + dateParts[1] + '.' + dateParts[0].slice(-2);
        }
    }
    if (heroDate) heroDate.textContent = releaseDate;

    const trackCount = latestAlbum.tracks ? latestAlbum.tracks.length : '8';
    if (heroTracks) heroTracks.textContent = `${trackCount} треков`;

    if (heroCover) {
        if (latestAlbum.cover) {
            heroCover.style.backgroundImage = `url('${latestAlbum.cover}')`;
        } else {
            heroCover.style.backgroundImage = "url('images/arts/venom.png')";
        }
    }

    // Обновляем обработчики кнопок
    if (heroPlayBtn) {
        heroPlayBtn.onclick = (e) => {
            e.preventDefault();
            playLatestRelease(latestAlbumId);
        };
    }

    if (heroInfoBtn) {
        heroInfoBtn.onclick = (e) => {
            e.preventDefault();
            showAlbumDetail(latestAlbumId);
        };
    }

}
function updateMiniPlayer() {
    const miniNowPlaying = document.getElementById('mini-now-playing');
    if (!miniNowPlaying) return;

    if (currentTrackData && !audioPlayer.paused) {
        miniNowPlaying.textContent = `${currentTrackData.trackTitle} - ${currentTrackData.artist}`;
        animateEqualizer(true);
    } else {
        miniNowPlaying.textContent = 'Выберите трек';
        animateEqualizer(false);
    }
}
async function loadTop5Songs() {

    const container = document.getElementById('top5-songs-container');
    if (!container) return;

    container.innerHTML = '<div class="loading">Загрузка...</div>';

    try {
        const topResult = await apiGetTopTracks(0, 5);
        const tracks = Array.isArray(topResult) ? topResult : (topResult.data || []);

        if (!tracks || tracks.length === 0) {
            container.innerHTML = '<div class="no-data">Нет треков с рейтингом</div>';
            return;
        }

        const tracksWithCovers = tracks.map(track => {
            const albumInfo = findAlbumByTrack(track.audio);
            return {
                ...track,
                cover: track.cover || (albumInfo ? albumInfo.album.cover : 'images/logo.png')
            };
        });

        displayTop5Songs(tracksWithCovers);

        // Наполняем глобальный topTracks чтобы плеер знал контекст при next/prev
        if (typeof topTracks !== 'undefined' && topTracks.length === 0) {
            topTracks = tracksWithCovers;
        }

    } catch (error) {
        container.innerHTML = '<div class="error-message">Ошибка загрузки</div>';
    }
}

async function loadTop5Albums() {
    const container = document.getElementById('top5-albums-container');
    if (!container) return;

    // Если albumsData ещё не загружена — подписываемся и повторим после загрузки
    const albumsReady = typeof albumsData !== 'undefined' && albumsData && Object.keys(albumsData).length > 0;
    if (!albumsReady) {
        container.innerHTML = '<div class="loading">Загрузка...</div>';
        if (typeof EventBus !== 'undefined') {
            EventBus.once('albums:loaded', () => loadTop5Albums());
        }
        return;
    }

    container.innerHTML = '<div class="loading">Загрузка...</div>';

    try {
        const [albumRatings, ratedTracks] = await Promise.all([
            apiGetAlbumRatings(),
            (typeof loadAlbumDetailRanks === 'function')
                ? loadAlbumDetailRanks()
                : Promise.resolve([])
        ]);

        if (!albumRatings || albumRatings.length === 0) {
            container.innerHTML = '<div class="no-data">Нет альбомов с рейтингом</div>';
            return;
        }

        // Та же сортировка (полная точность, без округления), что и на странице релизов
        const albumsSorted = [...albumRatings].sort((a, b) =>
            (parseFloat(b.averageRating) || 0) - (parseFloat(a.averageRating) || 0)
        );

        // Оставляем только настоящие альбомы (4+ трека) — синглы и EP сюда не входят
        const albums = albumsSorted.filter(album => {
            const fullAlbum = albumsData && albumsData[album.id];
            const trackCount = fullAlbum && fullAlbum.tracks ? fullAlbum.tracks.length : 0;
            return trackCount >= 4;
        });

        const ratedTrackIds = new Set();
        ratedTracks.forEach(t => {
            if (t && t.id != null) ratedTrackIds.add(String(t.id));
        });

        let filtered = albums;
        if (ratedTrackIds.size > 0 && typeof albumsData !== 'undefined' && albumsData) {
            filtered = albums.filter(album => {
                const fullAlbum = albumsData[album.id];
                if (!fullAlbum || !fullAlbum.tracks || !fullAlbum.tracks.length) return false;
                const total = fullAlbum.tracks.length;
                const rated = fullAlbum.tracks.filter(t =>
                    t.id != null && ratedTrackIds.has(String(t.id))
                ).length;
                return (rated / total) >= 0.5;
            });
        }

        if (filtered.length === 0) {
            container.innerHTML = '<div class="no-data">Пока недостаточно оценок</div>';
            return;
        }

        const top5 = filtered.slice(0, 5);

        const albumsWithCovers = top5.map(album => {
            const fullAlbumData = albumsData && albumsData[album.id];
            return {
                ...album,
                cover: fullAlbumData ? fullAlbumData.cover : 'images/logo.png'
            };
        });

        displayTop5Albums(albumsWithCovers);

    } catch (error) {
        console.error('[TOP5] ошибка:', error);
        container.innerHTML = '<div class="error-message">Ошибка загрузки</div>';
    }
}

async function loadTop5Users() {

    const container = document.getElementById('top5-users-container');
    if (!container) return;

    container.innerHTML = '<div class="loading">Загрузка...</div>';

    try {
        const users = await apiGetUsers();

        const usersWithActivity = users.filter(user =>
            (user.songs_count && user.songs_count > 0) || (user.avg_rating && user.avg_rating > 0)
        );

        if (usersWithActivity.length === 0) {
            container.innerHTML = '<div class="no-data">Нет активных пользователей</div>';
            return;
        }

        displayTop5Users(usersWithActivity);

    } catch (error) {
        container.innerHTML = '<div class="error-message">Ошибка загрузки</div>';
    }
}
function displayTop5Songs(tracks) {
    const container = document.getElementById('top5-songs-container');
    if (!container) return;

    // ПОЛНОСТЬЮ очищаем контейнер
    container.innerHTML = '';

    if (!tracks || tracks.length === 0) {
        container.innerHTML = '<div class="no-data">Нет данных</div>';
        return;
    }

    tracks.slice(0, 5).forEach((track, index) => {
        const rating = track.rating || 0;
        const ratingClass = getRatingClass(rating);

        // Определяем класс для позиции
        let positionClass = '';
        if (index === 0) positionClass = 'position-1';
        else if (index === 1) positionClass = 'position-2';
        else if (index === 2) positionClass = 'position-3';

        const trackElement = document.createElement('div');
        trackElement.className = `chart-item ${positionClass}`;
        trackElement.setAttribute('data-track-id', track.id);
        trackElement.innerHTML = `
            <div class="item-number ${ratingClass}">${index + 1}</div>
            <div class="item-cover" style="background-image: url('${track.cover || 'images/logo.png'}')"></div>
            <div class="item-info">
                <div class="item-title ${ratingClass}">${track.title || 'Без названия'}</div>
                <div class="item-artist">${track.artist || 'Неизвестный исполнитель'}</div>
            </div>
            <div class="item-rating ${ratingClass}">${rating.toFixed(1)}</div>
        `;

        trackElement.addEventListener('click', () => playTrackFromRating(track));
        trackElement.style.position = 'relative';
        if (typeof attachTrackMenuButton === 'function') {
            attachTrackMenuButton(trackElement, track, { play: () => playTrackFromRating(track) });
        }
        container.appendChild(trackElement);
    });
}
function displayTop5Albums(albums) {
    const container = document.getElementById('top5-albums-container');
    if (!container) return;

    container.innerHTML = '';

    if (!albums || albums.length === 0) {
        container.innerHTML = '<div class="no-data">Нет данных</div>';
        return;
    }

    albums.forEach((album, index) => {
        const rating = album.averageRating || 0;
        const ratingClass = getRatingClass(rating);

        // Определяем класс для позиции (1-е, 2-е, 3-е место)
        let positionClass = '';
        if (index === 0) positionClass = 'position-1';
        else if (index === 1) positionClass = 'position-2';
        else if (index === 2) positionClass = 'position-3';

        const albumElement = document.createElement('div');
        albumElement.className = `chart-item ${positionClass}`;
        albumElement.setAttribute('data-album-id', album.id); // Добавляем data-атрибут

        albumElement.innerHTML = `
            <div class="item-number ${ratingClass}">${index + 1}</div>
            <div class="item-cover" style="background-image: url('${album.cover || 'images/logo.png'}')"></div>
            <div class="item-info">
                <div class="item-title ${ratingClass}">${album.title || 'Без названия'}</div>
                <div class="item-artist">${album.artist || 'Неизвестный исполнитель'}</div>
            </div>
            <div class="item-rating ${ratingClass}">${rating.toFixed(1)}</div>
        `;

        // Добавляем обработчик клика для открытия альбома
        albumElement.addEventListener('click', function(e) {
            e.preventDefault();
            e.stopPropagation();

            const albumId = this.getAttribute('data-album-id');

            if (albumId) {
                // Убеждаемся, что альбом существует в albumsData
                if (albumsData && albumsData[albumId]) {
                    showAlbumDetail(albumId);
                } else {
                    // Пробуем загрузить альбом по ID
                    loadAlbumById(albumId);
                }
            }
        });

        container.appendChild(albumElement);
    });
}
function displayTop5Users(users) {
    const container = document.getElementById('top5-users-container');
    if (!container) return;

    // ПОЛНОСТЬЮ очищаем контейнер
    container.innerHTML = '';

    if (!users || users.length === 0) {
        container.innerHTML = '<div class="no-data">Нет данных</div>';
        return;
    }

    // Функция расчета коэффициента в зависимости от количества треков
    function calculateUserMultiplier(trackCount) {
        // Динамический коэффициент: старт 0.4, +0.01 за каждый трек, максимум 1
        const multiplier = 0.4 + 0.01 * trackCount;
        return Math.min(1, multiplier);
    }

    // Функция расчета финального рейтинга
    function calculateFinalRating(user) {
        const trackCount = user.songs_count || 0;
        const avgRating = user.avg_rating || 0;
        const multiplier = calculateUserMultiplier(trackCount);
        return avgRating * multiplier;
    }

    // Сортируем пользователей по финальному рейтингу (с учетом коэффициента)
    const sortedUsers = [...users].sort((a, b) => {
        const ratingA = calculateFinalRating(a);
        const ratingB = calculateFinalRating(b);
        return ratingB - ratingA; // по убыванию
    });

    // Берем только первых 5
    const top5 = sortedUsers.slice(0, 5);

    top5.forEach((user, index) => {
        const trackCount = user.songs_count || 0;
        const avgRating = user.avg_rating || 0;
        const multiplier = calculateUserMultiplier(trackCount);
        const finalRating = avgRating * multiplier;

        const ratingClass = getRatingClass(finalRating);

        // Определяем класс для позиции
        let positionClass = '';
        if (index === 0) positionClass = 'position-1';
        else if (index === 1) positionClass = 'position-2';
        else if (index === 2) positionClass = 'position-3';

        // Добавляем информацию о коэффициенте в tooltip
        const multiplierPercent = Math.round(multiplier * 100);
        const tooltipText = `${user.username}: ${avgRating.toFixed(1)} × ${multiplierPercent}% = ${finalRating.toFixed(1)}`;

        // Кастомные рамка аватара и фон карточки (как на странице пользователей)
        const frameClass = user.equipped_frame ? ` avatar-frame-${user.equipped_frame}` : '';
        const bgClass = (user.equipped_artist_bg ? ` artist-bg-${user.equipped_artist_bg}` : '');

        const userElement = document.createElement('div');
        userElement.className = `chart-item ${positionClass}${bgClass}`;
        userElement.setAttribute('data-user-id', user.id);
        userElement.setAttribute('title', tooltipText); // всплывающая подсказка

        const isLuckySpark = user.equipped_artist_bg === 'lucky_spark';
        userElement.innerHTML = `
            ${user.equipped_artist_bg === 'blockblast_legend' && window.buildBlockBlastRainMarkup ? window.buildBlockBlastRainMarkup() : ''}
            <div class="item-number ${ratingClass}">${index + 1}</div>
            ${isLuckySpark
                ? (typeof buildLuckySlotHTML === 'function' ? buildLuckySlotHTML(user.avatar, 24, 45, false, frameClass) : `<div class="item-avatar-wrapper${frameClass}"><div class="item-avatar" style="background-image: url('${user.avatar || 'images/default-avatar.png'}')"></div></div>`)
                : `<div class="item-avatar-wrapper${frameClass}">
                <div class="item-avatar" style="background-image: url('${user.avatar || 'images/default-avatar.png'}')"></div>
            </div>`}
            <div class="item-info">
                <div class="item-title ${ratingClass}${typeof nickColorClasses === 'function' ? nickColorClasses(user.equipped_nick_color) : ''}">${user.username}</div>
            </div>
            <div class="item-rating ${ratingClass}">${finalRating.toFixed(1)}</div>
        `;

        userElement.addEventListener('click', () => openUserProfile(user.id));
        container.appendChild(userElement);
    });

}
// ─── ПОСЛЕДНИЕ ОЦЕНКИ (все пользователи) ─────────────────────
async function loadRecentRatings() {
    const container = document.getElementById('recent-ratings-container');
    if (!container) return;

    try {
        const ratings = await apiGetRecentRatings(20);
        displayRecentRatings(ratings);
    } catch (error) {
        container.innerHTML = '<div class="no-data">Не удалось загрузить последние оценки</div>';
    }
}

function displayRecentRatings(ratings) {
    const container = document.getElementById('recent-ratings-container');
    if (!container) return;

    container.innerHTML = '';

    if (!ratings || ratings.length === 0) {
        container.innerHTML = '<div class="no-data">Пока никто ничего не оценил</div>';
        return;
    }

    // Очередь плеера для этого блока: треки в порядке списка, без повторов
    // (один трек могли оценить несколько человек).
    const queue = [];
    const seenTrackIds = new Set();
    ratings.forEach(item => {
        const t = item.track;
        if (!t || !t.audio || seenTrackIds.has(String(t.id))) return;
        seenTrackIds.add(String(t.id));
        queue.push({
            id: t.id,
            audio: t.audio,
            title: t.title,
            artist: t.artist,
            cover: t.cover,
            duration: t.duration,
            rating: item.rating
        });
    });

    ratings.forEach(item => {
        const ratingClass = getRatingClass(item.rating);

        const row = document.createElement('div');
        row.className = 'rr-row';

        row.innerHTML = `
            <div class="rr-user" data-user-id="${item.user.id}">
                <div class="rr-avatar" style="background-image: url('${item.user.avatar}')"></div>
                <div class="rr-username">${item.user.username}</div>
            </div>
            <div class="rr-track">
                <div class="rr-cover" style="background-image: url('${item.track.cover}')"></div>
                <div class="rr-track-info">
                    <div class="rr-track-title">${item.track.title || 'Без названия'}</div>
                    <div class="rr-track-artist">${item.track.artist || 'Неизвестный исполнитель'}</div>
                </div>
            </div>
            <div class="rr-rating ${ratingClass}">${
                (item.old_rating !== null && item.old_rating !== undefined)
                    ? `<span class="rr-rating-old">${item.old_rating.toFixed(1)}</span><span class="rr-rating-arrow">&#8594;</span><span class="rr-rating-new">${item.rating.toFixed(1)}</span>`
                    : item.rating.toFixed(1)
            }</div>
        `;

        row.querySelector('.rr-user').addEventListener('click', (e) => {
            e.stopPropagation();
            openUserProfile(item.user.id);
        });

        row.querySelector('.rr-track').addEventListener('click', () => {
            // Играем в контексте «последних оценок»: дальше пойдут следующие
            // треки из этого списка, а не топ рейтинга
            const idx = queue.findIndex(t => String(t.id) === String(item.track.id));
            if (idx !== -1 && typeof window.playTrackFromRecentRatings === 'function') {
                window.recentRatingsTrackList = queue.slice();
                window.playTrackFromRecentRatings(queue[idx], idx);
                return;
            }
            playTrackFromRating({
                id: item.track.id,
                audio: item.track.audio,
                title: item.track.title,
                artist: item.track.artist,
                cover: item.track.cover,
                duration: item.track.duration,
                rating: item.rating
            });
        });

        container.appendChild(row);
    });
}

// ─── ПОСЛЕДНИЕ ДОСТИЖЕНИЯ (все пользователи) ─────────────────
async function loadRecentAchievements() {
    const container = document.getElementById('recent-achievements-container');
    if (!container) return;

    try {
        const achievements = await apiGetRecentAchievements(10);
        displayRecentAchievements(achievements);
    } catch (error) {
        container.innerHTML = '<div class="no-data">Не удалось загрузить последние достижения</div>';
    }
}

function displayRecentAchievements(achievements) {
    const container = document.getElementById('recent-achievements-container');
    if (!container) return;

    container.innerHTML = '';

    if (!achievements || achievements.length === 0) {
        container.innerHTML = '<div class="no-data">Пока никто не получил достижений</div>';
        return;
    }

    achievements.forEach(ach => {
        const card = document.createElement('div');
        card.className = `ra-card ${ach.rarity}`;

        let dateStr = '';
        if (ach.earned_at) {
            const d = new Date(ach.earned_at);
            dateStr = d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', year: 'numeric' });
        }

        card.innerHTML = `
            <div class="ra-user" data-user-id="${ach.user.id}">
                <div class="ra-avatar" style="background-image: url('${ach.user.avatar}')"></div>
                <div class="ra-username">${ach.user.username}</div>
            </div>
            <div class="ra-main">
                <div class="ra-icon">${ach.icon}</div>
                <div class="ra-body">
                    <div class="ra-rarity">${ { bronze:'Bronze', silver:'Silver', gold:'Gold', legendary:'Legendary', secret:'Secret' }[ach.rarity] || '' }</div>
                    <div class="ra-name">${ach.name}</div>
                    <div class="ra-desc">${ach.desc}</div>
                    ${dateStr ? `<div class="ra-date">${dateStr}</div>` : ''}
                </div>
            </div>
        `;

        card.querySelector('.ra-user').addEventListener('click', (e) => {
            e.stopPropagation();
            openUserProfile(ach.user.id);
        });

        container.appendChild(card);
    });
}

/* ============================================================
   Игры на главной странице
   ============================================================ */

// Помечаем карточки игр замком, если пользователь не авторизован
function updateMainGamesSection() {
    const loggedIn = typeof getCurrentUser === 'function' && !!getCurrentUser();
    document.querySelectorAll('#home-games-section .home-game-card').forEach(card => {
        card.classList.toggle('is-locked', !loggedIn);
    });
}

// Переход на страницу игр. Игры доступны только авторизованным.
function openGamesFromMain() {
    if (typeof getCurrentUser === 'function' && !getCurrentUser()) {
        navigateTo('login');
        return;
    }
    navigateTo('minigames');
    if (typeof setActiveNav === 'function') setActiveNav('minigames');
}

// initMinigamesPage() сбрасывает экран на выбор игры, поэтому открываем
// выбранную на главной игру после него. При отложенной загрузке games.js
// обёртка устанавливается повторно сразу после загрузки модуля.
function setupMinigamesMainPageHook() {
    if (window._mgInitWrappedForMain || typeof window.initMinigamesPage !== 'function') return;
    window._mgInitWrappedForMain = true;
    const originalInit = window.initMinigamesPage;
    window.initMinigamesPage = function () {
        const result = originalInit.apply(this, arguments);
        const pending = window._pendingMainGame;
        window._pendingMainGame = null;
        if (pending && typeof window.mgSelectGame === 'function') {
            const select = document.getElementById('mg-game-select');
            // Если пришли в активную партию (mgJoinGame) — её не перебиваем
            if (select && select.style.display !== 'none') window.mgSelectGame(pending);
        }
        return result;
    };
}

// Переход сразу в выбранную игру (chess, guess, rateGuess, minesweeper, match3, blockblast)
function openGameFromMain(game) {
    if (typeof getCurrentUser === 'function' && !getCurrentUser()) {
        navigateTo('login');
        return;
    }

    window._pendingMainGame = game;
    setupMinigamesMainPageHook();
    navigateTo('minigames');
    if (typeof setActiveNav === 'function') setActiveNav('minigames');
}

document.addEventListener('DOMContentLoaded', updateMainGamesSection);


/* ============================================================
   Окно «О сайте»
   ============================================================ */
function openSiteInfo() {
    if (document.getElementById('site-info-overlay')) return;

    const items = [
        ['РЕЛИЗЫ', 'Релизы артистов сайта. слушай, ищи нужные, сортируй по дате, рейтингу и прослушиваниям.'],
        ['РЕЙТИНГ', 'Пользователи оценивают треки, а из оценок складываются топы треков, альбомов и артистов.'],
        ['УМНАЯ ВОЛНА', 'Плеер, который подстраивается под твой вкус: учитывает лайки, дизлайки и то, что ты пропускаешь.'],
        ['ПЛЕЙЛИСТЫ', 'Собирай свои подборки и делись ими с другими пользователями.'],
        ['ИГРЫ', 'Шахматы, Сапёр, «Угадай трек» и т.д.. Есть рекорды сайта и дуэли с другими артистами.'],
        ['МОНЕТКИ И МАГАЗИН', 'Монетки дают за ежедневный бонус и победы в играх. В магазине их тратят на рамки аватара, фоны карточек и темы оформления.'],
        ['НАГРАДЫ И ДОСТИЖЕНИЯ', 'Достижения за активность: от обычных до секретных и легендарных, а также ежегодные награды лучшим исполнителям и трекам'],
        ['ЧАТ', 'Общайся с другими артистами.'],
        ['СТРАНИЦА С АРТИСТАМИ', 'Находи любимых артистов и смотри их статистику.'],
        ['ПРОФИЛЬ', 'Следи за своей статистикой, выпускай свои треки']
    ];

    const overlay = document.createElement('div');
    overlay.id = 'site-info-overlay';
    overlay.className = 'site-info-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'site-info-title');
    overlay.innerHTML = `
        <div class="site-info-modal">
            <button type="button" class="site-info-close" aria-label="Закрыть">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
            <h2 class="site-info-title gradient-text" id="site-info-title">GAYSKY MUSIC</h2>
            <p class="site-info-lead">
                Музыкальная платформа сообщества: здесь выходят релизы артистов,
                а слушатели оценивают треки, собирают плейлисты и соревнуются в мини-играх.
            </p>
            <div class="site-info-grid">
                ${items.map(([t, d]) => `<div class="site-info-item"><b>${t}</b><span>${d}</span></div>`).join('')}
            </div>
            <p class="site-info-foot">
                Есть идея, как сделать сайт лучше? Нажми на лампочку в верхнем меню
                (после входа) и отправь предложение.
            </p>
        </div>`;

    const close = () => {
        document.removeEventListener('keydown', onKey);
        overlay.classList.remove('open');
        setTimeout(() => overlay.remove(), 200);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };

    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    overlay.querySelector('.site-info-close').addEventListener('click', close);
    document.addEventListener('keydown', onKey);

    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('open'));
}
