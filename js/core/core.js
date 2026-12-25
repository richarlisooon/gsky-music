/* ============================================================================
   Section: event bus and reactive page updates
   ============================================================================ */

/**
 * ============================================================
 *  G-SKY MUSIC — EventBus (реактивное обновление страниц)
 * ============================================================
 *
 *  Подключите этот файл ПЕРВЫМ из всех JS-скриптов в index.html:
 *
 *    <script src="js/event-bus.js"></script>
 *
 *  КАК РАБОТАЕТ:
 *  Любой модуль публикует событие через EventBus.emit(event, data).
 *  Все подписчики получают его и обновляют только свои данные.
 *
 *  СОБЫТИЯ (константы в EventBus.EVENTS):
 *   • RATING_SUBMITTED   — пользователь выставил оценку треку
 *   • TRACK_UPLOADED     — загружен новый трек / альбом
 *   • VIDEO_UPLOADED     — загружено новое видео
 *   • TRACK_PLAYED       — трек прослушан (инкремент play_count)
 *   • FAVORITE_CHANGED   — трек добавлен / убран из избранного
 *   • PROFILE_UPDATED    — профиль пользователя изменён
 *   • TRACK_RENAMED      — трек переименован (автором или администратором)
 * ============================================================
 */

const EventBus = (() => {

    const _listeners = {};

    /* ── Константы событий ────────────────────────────────── */
    const EVENTS = Object.freeze({
        RATING_SUBMITTED : 'rating:submitted',
        TRACK_UPLOADED   : 'track:uploaded',
        VIDEO_UPLOADED   : 'video:uploaded',
        TRACK_PLAYED     : 'track:played',
        FAVORITE_CHANGED : 'favorite:changed',
        PROFILE_UPDATED  : 'profile:updated',
        TRACK_RENAMED    : 'track:renamed',
    });

    /* ── Подписка ─────────────────────────────────────────── */
    function on(event, handler) {
        if (!_listeners[event]) _listeners[event] = [];
        _listeners[event].push(handler);
    }

    /* ── Отписка ──────────────────────────────────────────── */
    function off(event, handler) {
        if (!_listeners[event]) return;
        _listeners[event] = _listeners[event].filter(h => h !== handler);
    }

    /* ── Публикация ───────────────────────────────────────── */
    function emit(event, data = {}) {
        (_listeners[event] || []).forEach(handler => {
            try { handler(data); }
            catch (err) { console.error(`[EventBus] handler error for "${event}":`, err); }
        });
    }

    return { on, off, emit, EVENTS };
})();


/* ==============================================================
   ПОДПИСКИ — что обновляется после каждого события
   (запускаются только если функция существует и страница видима)
   ============================================================== */

function _isPageVisible(pageId) {
    const el = document.getElementById(pageId);
    return el && el.style.display !== 'none' &&
           window.getComputedStyle(el).display !== 'none';
}

function _safeCall(fn, ...args) {
    if (typeof fn === 'function') {
        try { fn(...args); } catch (e) { console.error('[EventBus] safe call error:', e); }
    }
}

/* ── После выставления оценки ────────────────────────────────
   Обновляем: рейтинг-страницу, главную (топ треки),
   страницу альбомов, детали альбома, страницу оценки треков,
   страницу пользователей, детали пользователя, профиль      */
EventBus.on(EventBus.EVENTS.RATING_SUBMITTED, (data) => {
    // Рейтинг-страница (топ по оценке + популярные)
    if (_isPageVisible('rating-page')) {
        _safeCall(loadTopTracks);
        _safeCall(loadPopularTracks);
    }

    // Главная — блок топ-5 треков и альбомов
    if (_isPageVisible('main-page')) {
        _safeCall(loadTop5Songs);
        _safeCall(loadTop5Albums);
    }

    // Страница альбомов — рейтинги на карточках
    if (_isPageVisible('albums-page')) {
        _safeCall(loadAlbumRatings);
    }

    // Детали альбома — обновляем рейтинги треков внутри открытого альбома
    if (_isPageVisible('album-detail-page')) {
        const openAlbumId = sessionStorage.getItem('lastAlbumId');
        if (openAlbumId) _safeCall(showAlbumDetail, openAlbumId);
    }

    // Страница оценки треков — убираем только что оценённый трек из списка
    if (_isPageVisible('rate-page')) {
        _safeCall(initRatePage);
    }

    // Страница пользователей — обновляем статистику
    if (_isPageVisible('users-page')) {
        _safeCall(loadUsers);
    }

    // Детали пользователя (модалка) — если открыта, перезагружаем
    if (_isPageVisible('user-profile-page') && typeof currentOpenProfileUserId !== 'undefined' && currentOpenProfileUserId) {
        _safeCall(loadUserProfileModal, currentOpenProfileUserId);
    }

    // Плеер — обновляем кэш рейтингов и перекрашиваем текущий трек
    const ratedId = data.trackId || (data.track && (data.track.trackId || data.track.id));
    if (ratedId) {
        // Не используем data.rating напрямую — это личная оценка, которую только что
        // поставил пользователь, а не актуальный (агрегированный) рейтинг трека.
        // Подтягиваем настоящий текущий рейтинг с сервера.
        (async () => {
            let newRating;
            try {
                newRating = await apiGetTrackRating(ratedId);
            } catch (e) {
                return;
            }
            newRating = parseFloat(newRating);
            if (!newRating || !window.trackRatingsCache) return;

            // Пишем по обоим ключам (id и trackId могут не совпадать в разных частях кода)
            window.trackRatingsCache[ratedId] = newRating;
            if (data.track) {
                if (data.track.id)      window.trackRatingsCache[data.track.id]      = newRating;
                if (data.track.trackId) window.trackRatingsCache[data.track.trackId] = newRating;
            }

            if (typeof currentTrackData !== 'undefined' && currentTrackData) {
                const playingId = currentTrackData.trackId || currentTrackData.id;
                if (playingId && String(playingId) === String(ratedId)) {
                    // Принудительно вызываем цветовое обновление:
                    // передаём track с уже известным (актуальным) рейтингом чтобы не ждать повторный запрос
                    const patchedTrack = { ...currentTrackData, _forcedRating: newRating };
                    _safeCall(updateNowPlayingTitleColor, patchedTrack);
                }
            }
        })();
    }

    // Профиль — статистика оценённых треков
    const user = (() => { try { return getCurrentUser(); } catch { return null; } })();
    if (user && _isPageVisible('profile-page')) {
        _safeCall(loadProfileStats, user);
    }
});


/* ── После загрузки трека / альбома ─────────────────────────
   Обновляем: главную, альбомы, детали альбома, рейтинг,
   страницу оценки треков, пользователей, детали пользователя,
   профиль                                                    */
EventBus.on(EventBus.EVENTS.TRACK_UPLOADED, (data) => {
    // Перезагружаем полный список альбомов, затем обновляем зависимые страницы
    if (typeof loadAlbumsData === 'function') {
        loadAlbumsData().then(() => {
            if (_isPageVisible('albums-page'))       _safeCall(updateAlbumDisplays);
            if (_isPageVisible('album-detail-page')) {
                const openAlbumId = sessionStorage.getItem('lastAlbumId');
                if (openAlbumId) _safeCall(showAlbumDetail, openAlbumId);
            }
            if (_isPageVisible('main-page'))         { _safeCall(loadTop5Albums); _safeCall(loadTop5Songs); }
            if (_isPageVisible('rating-page'))       { _safeCall(loadTopTracks); _safeCall(loadPopularTracks); }
            if (_isPageVisible('rate-page'))         { _safeCall(initRatePage); }
            if (_isPageVisible('users-page'))        { _safeCall(loadUsers); }
        });
    }

    // Профиль — раздел «Мои релизы»
    const user = (() => { try { return getCurrentUser(); } catch { return null; } })();
    if (user && _isPageVisible('profile-page')) {
        _safeCall(loadProfileReleases, user);
        if (typeof loadProfileScheduled === 'function') _safeCall(loadProfileScheduled, user);
        _safeCall(loadProfileStats, user);
    }

    // Детали пользователя (модалка) — если открыт профиль того, кто загрузил
    if (_isPageVisible('user-profile-page') && typeof currentOpenProfileUserId !== 'undefined' && currentOpenProfileUserId) {
        const uploaderId = data && data.userId;
        if (!uploaderId || uploaderId == currentOpenProfileUserId) {
            _safeCall(loadUserProfileModal, currentOpenProfileUserId);
        }
    }
});


/* ── После загрузки видео ────────────────────────────────────
   Обновляем страницу видео, если она открыта              */
EventBus.on(EventBus.EVENTS.VIDEO_UPLOADED, () => {
    if (_isPageVisible('videos-page')) {
        _safeCall(loadVideos);
    }
});


/* ── После прослушивания трека ───────────────────────────────
   Обновляем «Популярные» на rating-странице и главной     */
EventBus.on(EventBus.EVENTS.TRACK_PLAYED, () => {
    if (_isPageVisible('rating-page'))  _safeCall(loadPopularTracks);
    if (_isPageVisible('main-page'))    _safeCall(loadTop5Songs);
});


/* ── После изменения избранного ─────────────────────────────
   Обновляем избранные треки в профиле                     */
EventBus.on(EventBus.EVENTS.FAVORITE_CHANGED, () => {
    if (_isPageVisible('profile-page')) {
        _safeCall(loadFavoriteTracks);
    }
});


/* ── После обновления профиля ───────────────────────────────
   Обновляем список пользователей и топ-5 юзеров           */
EventBus.on(EventBus.EVENTS.PROFILE_UPDATED, () => {
    if (_isPageVisible('users-page'))  _safeCall(loadUsers);
    if (_isPageVisible('main-page'))   _safeCall(loadTop5Users);
});


/* ── После переименования трека ─────────────────────────────
   Данные в памяти уже обновил rename-track.js. Здесь перезагружаем
   список альбомов и перерисовываем всё, что сейчас открыто.   */
EventBus.on(EventBus.EVENTS.TRACK_RENAMED, () => {
    const redrawVisible = () => {
        if (_isPageVisible('albums-page'))       _safeCall(updateAlbumDisplays);
        if (_isPageVisible('album-detail-page')) {
            const openAlbumId = sessionStorage.getItem('lastAlbumId');
            if (openAlbumId) _safeCall(showAlbumDetail, openAlbumId);
        }
        if (_isPageVisible('main-page'))         { _safeCall(loadTop5Albums); _safeCall(loadTop5Songs); }
        if (_isPageVisible('rating-page'))       { _safeCall(loadTopTracks); _safeCall(loadPopularTracks); }
        if (_isPageVisible('rate-page'))         { _safeCall(initRatePage); }
        if (_isPageVisible('users-page'))        { _safeCall(loadUsers); }

        const user = (() => { try { return getCurrentUser(); } catch { return null; } })();
        if (user && _isPageVisible('profile-page')) {
            _safeCall(loadProfileReleases, user);
            _safeCall(loadFavoriteTracks);
        }
        if (_isPageVisible('user-profile-page') && typeof currentOpenProfileUserId !== 'undefined' && currentOpenProfileUserId) {
            _safeCall(loadUserProfileModal, currentOpenProfileUserId);
        }
    };

    if (typeof loadAlbumsData === 'function') {
        loadAlbumsData().then(redrawVisible).catch(redrawVisible);
    } else {
        redrawVisible();
    }
});

/* ============================================================================
   Section: shared SVG icon set
   ============================================================================ */

// ========================================
// SVG Icons — замена эмодзи по всему проекту
// Использование: ICO.fire, ICO.star и т.д.
// Каждая иконка — inline SVG строка
// ========================================

const ICO = (() => {
    const s = (d, w = 16, h = 16) =>
        `<svg class="ico" width="${w}" height="${h}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

    const sf = (d, w = 16, h = 16) =>
        `<svg class="ico" width="${w}" height="${h}" viewBox="0 0 24 24" fill="currentColor" stroke="none">${d}</svg>`;

    return {
        // --- Основные ---
        fire:       s('<path d="M12 12c2-2.96 0-7-1-8 0 3.038-1.773 4.741-3 6-1.226 1.26-2 3.24-2 5a6 6 0 1 0 12 0c0-1.532-1.056-3.94-2-5-1.786 3-2.791 3-4 2z"/>'),
        star:       s('<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>'),
        sparkle:    s('<path d="M12 2L9.5 9.5 2 12l7.5 2.5L12 22l2.5-7.5L22 12l-7.5-2.5L12 2z"/>'),
        heart:      s('<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z"/>'),
        heartFill:  sf('<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z"/>'),

        // --- Музыка / Плеер ---
        music:      s('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'),
        headphones: s('<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>'),
        play:       sf('<path d="M8 5v14l11-7z"/>'),
        pause:      s('<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>'),
        stop:       s('<rect x="3" y="3" width="18" height="18" rx="2"/>'),
        skipFwd:    s('<polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/>'),
        skipBack:   s('<polygon points="19 20 9 12 19 4 19 20"/><line x1="5" y1="19" x2="5" y2="5"/>'),
        shuffle:    s('<polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/>'),
        repeat:     s('<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>'),
        volume:     s('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/>'),
        volumeOff:  s('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>'),
        vinyl:      s('<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/>'),

        // --- Навигация / UI ---
        chart:      s('<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>'),
        barChart:   s('<line x1="12" y1="20" x2="12" y2="10"/><line x1="18" y1="20" x2="18" y2="4"/><line x1="6" y1="20" x2="6" y2="16"/>'),
        trendUp:    s('<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>'),
        crown:      s('<path d="M2 20h20M4 20l2-14 4 6 2-8 2 8 4-6 2 14"/>'),
        trophy:     s('<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>'),
        medal:      s('<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89L17 22l-5-3-5 3 1.523-9.11"/>'),
        gold:       s('<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89L17 22l-5-3-5 3 1.523-9.11"/><path d="M12 2v2M12 12v2"/>'),

        // --- Действия ---
        check:      s('<polyline points="20 6 9 17 4 12"/>'),
        x:          s('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'),
        refresh:    s('<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>'),
        lock:       s('<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'),
        thumbDown:  s('<path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3zm7-13h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17"/>'),
        chat:       s('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
        send:       sf('<path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/>'),
        trash:      s('<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/>'),

        // --- Пользователи ---
        user:       s('<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>'),
        users:      s('<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'),

        // --- Настройки ---
        palette:    s('<circle cx="13.5" cy="6.5" r="2"/><circle cx="17.5" cy="10.5" r="2"/><circle cx="8.5" cy="7.5" r="2"/><circle cx="6.5" cy="12" r="2"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>'),
        settings:   s('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/>'),
        sliders:    s('<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>'),

        // --- Специальные ---
        robot:      s('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 9h.01M15 9h.01M9 15h6M12 2v2"/>'),
        globe:      s('<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/>'),
        moon:       s('<path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/>'),
        zap:        s('<path d="M13 2L3 14h9l-1 10 10-12h-9l1-10z"/>'),
        mic:        s('<path d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z"/><path d="M19 10v2a7 7 0 01-14 0v-2M12 19v4M8 23h8"/>'),
        clock:      s('<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>'),
        sort:       s('<path d="M3 6h18M6 12h12M9 18h6"/>'),
        upDown:     s('<path d="M7 15l5 5 5-5M7 9l5-5 5 5"/>'),
        bell:       s('<path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 01-3.46 0"/>'),
        eye:        s('<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>'),
        link:       s('<path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"/>'),
        info:       s('<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>'),
    };
})();

/* ============================================================================
   Section: shared formatting, user and rating helpers
   ============================================================================ */

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}
if ('connection' in navigator) {
    const connection = navigator.connection;
    if (connection.saveData || connection.effectiveType.includes('2g')) {
        document.documentElement.style.setProperty('--animation-speed', '0.1s');
    }
}
function highlightSearchText(text, searchTerm) {
    if (!searchTerm || !text) return text;

    const regex = new RegExp(`(${searchTerm})`, 'gi');
    return text.replace(regex, '<span class="matched-text">$1</span>');
}
function formatDuration(seconds) {
    if (typeof seconds !== 'number' || isNaN(seconds)) {
        return '0:00';
    }

    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;

    const formattedSeconds = remainingSeconds < 10
        ? `0${remainingSeconds}`
        : remainingSeconds;

    return `${minutes}:${formattedSeconds}`;
}
function formatTime(seconds) {
    if (isNaN(seconds) || seconds === undefined) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function findAlbumByTrack(trackAudio) {
    if (!trackAudio) return null;

    // Берем только имя файла и переводим в нижний регистр для точности
    const getFileName = (path) => path.split('/').pop().toLowerCase();
    const targetFile = getFileName(trackAudio);

    for (const [albumId, album] of Object.entries(albumsData)) {
        const trackIndex = album.tracks.findIndex(t => {
            if (!t.audio) return false;
            return getFileName(t.audio) === targetFile;
        });

        if (trackIndex !== -1) {
            return {
                albumId: albumId,
                trackIndex: trackIndex,
                album: album
            };
        }
    }
    return null;
}

// Функция для показа уведомлений
// type: 'success' | 'error' | 'warning' | 'info' (по умолчанию 'info')
function showPlayNotification(title, message, type = 'info') {
    const colorMap = {
        success: 'var(--accent-primary, #00eeff)',
        error:   'var(--accent-primary, #00eeff)',
        warning: 'var(--accent-primary, #00eeff)',
        info:    'var(--accent-primary, #00eeff)'
    };
    const iconMap = {
        success: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>`,
        error:   `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
        warning: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
        info:    `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`
    };

    const color = colorMap[type] || colorMap.info;
    const icon  = iconMap[type]  || iconMap.info;

    // Сдвигаем существующие уведомления вниз и перезапускаем их таймеры
    document.querySelectorAll('.play-notification').forEach(n => {
        const top = parseInt(n.style.top) || 20;
        n.style.top = (top + 80) + 'px';
        // Перезапускаем таймер существующего уведомления если он был сброшен
        if (n._restartTimer) n._restartTimer();
    });

    const notification = document.createElement('div');
    notification.className = 'play-notification';
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: var(--bg-primary, #0a0a14);
        color: var(--text-primary, #fff);
        padding: 14px 18px;
        border-radius: 14px;
        border: 1.5px solid ${color};
        border-left: 4px solid ${color};
        z-index: 99999;
        min-width: 240px;
        max-width: 320px;
        box-shadow: 0 4px 30px ${color}33, 0 0 0 0 ${color}00;
        display: flex;
        align-items: flex-start;
        gap: 12px;
        opacity: 0;
        transform: translateX(40px);
        transition: opacity 0.35s ease, transform 0.35s cubic-bezier(0.34, 1.4, 0.64, 1);
        cursor: pointer;
    `;

    notification.innerHTML = `
        <div style="color:${color}; flex-shrink:0; margin-top:1px;">${icon}</div>
        <div style="flex:1; min-width:0;">
            <div style="font-family:var(--font-primary); font-size:14px; font-weight:bold; color:${color}; margin-bottom:3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${title}</div>
            <div style="font-size:13px; opacity:0.75; line-height:1.4;">${message}</div>
        </div>
        <div style="color:var(--text-secondary,#888); font-size:18px; line-height:1; cursor:pointer; flex-shrink:0; margin-top:-1px;" onclick="this.parentElement.remove()">×</div>
    `;

    // Прогресс-бар внизу
    const progressBar = document.createElement('div');
    progressBar.style.cssText = `
        position: absolute;
        bottom: 0; left: 0;
        height: 3px;
        width: 100%;
        background: ${color};
        border-radius: 0 0 14px 14px;
        transform-origin: left;
        transition: transform 3s linear;
    `;
    notification.style.position = 'fixed';
    notification.style.overflow = 'hidden';
    notification.appendChild(progressBar);

    // Клик по уведомлению — закрыть
    notification.addEventListener('click', () => hide());

    document.body.appendChild(notification);

    // Появление
    requestAnimationFrame(() => requestAnimationFrame(() => {
        notification.style.opacity = '1';
        notification.style.transform = 'translateX(0)';
        progressBar.style.transform = 'scaleX(0)';
    }));

    function hide() {
        notification.style.opacity = '0';
        notification.style.transform = 'translateX(40px)';
        setTimeout(() => notification.remove(), 350);
    }

    let timer = setTimeout(hide, 3000);
    notification._restartTimer = () => { clearTimeout(timer); timer = setTimeout(hide, 3000); };
    notification.addEventListener('mouseenter', () => clearTimeout(timer));
    notification.addEventListener('mouseleave', () => { timer = setTimeout(hide, 3000); });

    return notification;
}

// Алиас для совместимости — везде используйте showPlayNotification
window.showNotification = function(message, type = "info") {
    return showPlayNotification(message, "", type);
};
// Вспомогательная функция для обновления цвета элемента
function updateElementColor(element, colorClass, rating) {
    if (!element) return;

    // Берём исходный текст трека, а не element.textContent — внутри marquee
    // (.marquee-inner) текст мог быть задублирован ради непрерывной прокрутки,
    // и textContent в этом случае вернёт "НазваниеНазвание".
    const rawTitle = element.dataset.rawTitle !== undefined ? element.dataset.rawTitle : element.textContent;

    // Был ли элемент уже обёрнут в marquee — запоминаем ДО перезаписи innerHTML,
    // чтобы после покраски снова корректно пересобрать бегущую строку.
    const wasMarquee = element.classList.contains('marquee-wrap') || element.dataset.marqueeSource !== undefined;

    applyRatingColorClass(element, rawTitle, colorClass);

    if (wasMarquee && typeof applyMarquee === 'function') {
        applyMarquee(element);
    }

    // Обновляем title (подсказку) с рейтингом
    element.title = rating > 0 ? `Рейтинг: ${rating.toFixed(1)}` : 'Рейтинг не доступен';
}
// Сезонная вкладка. Архив победителей и выдача наград работают независимо.
const PREMIA_TAB_ENABLED = false;
function canSeePremia() {
    return PREMIA_TAB_ENABLED && !!getCurrentUser()?.id;
}

function updatePremiaAccess() {
    const allowed = canSeePremia();
    const link = document.getElementById('premia-link');
    if (link) link.style.display = allowed ? '' : 'none';

    // Вышли из аккаунта или сменили его, находясь на странице премии
    const page = document.getElementById('premia-page');
    if (!allowed && page && page.style.display !== 'none') {
        page.innerHTML = '';
        if (typeof navigateTo === 'function') navigateTo('main');
    }
}

function setCurrentUser(userData) {
    const previousUser = currentUser || null;
    const prevId = previousUser?.id ?? null;
    const nextId = userData?.id ?? null;
    const accountChanged = String(prevId ?? '') !== String(nextId ?? '');

    // При смене аккаунта сначала даём модулям сбросить кэш предыдущего.
    // Это важно для CoinsManager, ShopManager и других модулей,
    // которые хранят состояние в памяти между SPA-переходами.
    if (accountChanged && prevId !== null) {
        document.dispatchEvent(new CustomEvent('userLoggedOut', {
            detail: { user: previousUser, nextUser: userData || null, reason: 'account-switch' }
        }));
    }

    // 1. Обновляем глобальную переменную
    currentUser = userData;

    // 2. Сохраняем в локальное хранилище
    if (userData) {
        localStorage.setItem('currentUser', JSON.stringify(userData));
    } else {
        localStorage.removeItem('currentUser');
        localStorage.removeItem('token');
    }

    // 2.5. Обновляем поля artist в формах загрузки (фикс: после смены аккаунта показывался старый исполнитель)
    if (userData) {
        document.querySelectorAll('.track-artist').forEach(el => {
            el.value = userData.username;
        });
    }

    // 2.6. При смене пользователя очищаем сохранённые данные формы загрузки
    if (prevId !== userData?.id) {
        sessionStorage.removeItem('uploadFormData');
    }

    // 3. Если сменился пользователь — сбрасываем состояние чата
    if (prevId !== userData?.id && typeof chatState !== 'undefined') {
        chatState.conversations = [];
        chatState.currentConversation = null;
        chatState.messages = [];
        chatState.lastMessageId = 0;
        chatState.unreadTotal = 0;
        chatState.replyTo = null;
        chatState.globalChatId = null;
        if (chatState.eventSource) {
            chatState.eventSource.close();
            chatState.eventSource = null;
        }
        // Очищаем DOM чата
        const msgContainer = document.getElementById('chat-messages-container');
        if (msgContainer) msgContainer.innerHTML = '';
        const convList = document.getElementById('chat-conversations-list');
        if (convList) convList.innerHTML = '';
    }

    // 4. Сразу обновляем шапку
    if (typeof updateHeader === 'function') {
        updateHeader();
    }
    updatePremiaAccess();
    // 5. Обновляем уведомления о фит-инвайтах
    if (typeof initFeatNotifications === 'function') {
        initFeatNotifications();
    }
    // 6. Обновляем видимость кнопки смарт-плеера
    if (typeof SmartPlayer !== 'undefined' && typeof SmartPlayer.updateInfoBtnVisibility === 'function') {
        SmartPlayer.updateInfoBtnVisibility();
    }

    // Событие отправляется именно здесь, а не только из формы логина:
    // setCurrentUser вызывается также при регистрации и восстановлении сессии.
    // Подписчики сами загружают данные уже нового пользователя с сервера.
    if (accountChanged && nextId !== null) {
        document.dispatchEvent(new CustomEvent('userLoggedIn', {
            detail: { user: userData, previousUser }
        }));
    }

    if (typeof window.refreshMobileUI === 'function') {
        window.refreshMobileUI();
    }
}

// Вспомогательные функции для ожидания загрузки данных
function waitForTracks(type, maxAttempts = 20) {
    return new Promise((resolve) => {
        let attempts = 0;

        const check = () => {
            attempts++;

            if (type === 'rating' && topTracks && topTracks.length > 0) {
                resolve();
                return;
            }

            if (type === 'popular' && popularTracks && popularTracks.length > 0) {
                resolve();
                return;
            }

            if (attempts >= maxAttempts) {
                resolve();
                return;
            }

            setTimeout(check, 200);
        };

        check();
    });
}

function waitForFavorites(maxAttempts = 20) {
    return new Promise((resolve) => {
        let attempts = 0;

        const check = () => {
            attempts++;

            if (favorites && favorites.length > 0) {
                resolve();
                return;
            }

            // Если пользователь не авторизован, просто выходим
            const user = getCurrentUser();
            if (!user) {
                resolve();
                return;
            }

            if (attempts >= maxAttempts) {
                resolve();
                return;
            }

            setTimeout(check, 200);
        };

        check();
    });
}
// Функция для получения цвета рейтинга

// Оборачивает только текстовые символы в цветной span, эмодзи оставляет как есть.
// ВАЖНО: раньше legendary-text оборачивал весь title целиком, включая эмодзи —
// это тот же background-clip:text, что и у остальных тиров, поэтому эмодзи
// превращались в закрашенные кружки. Теперь legendary идёт по общей ветке.
function colorizeTitle(title, ratingClass) {
    if (!ratingClass || !title) return title;

    // Разбиваем строку на эмодзи и текст
    const emojiRegex = /\p{Emoji_Presentation}|\p{Extended_Pictographic}/gu;
    let result = '';
    let lastIndex = 0;
    let match;

    while ((match = emojiRegex.exec(title)) !== null) {
        // Текст до эмодзи — вешаем класс (подхватит градиент из profile.css)
        if (match.index > lastIndex) {
            result += `<span class="${ratingClass}">${title.slice(lastIndex, match.index)}</span>`;
        }
        // Эмодзи — без класса, сохраняют свой цвет
        result += match[0];
        lastIndex = emojiRegex.lastIndex;
    }
    // Остаток текста после последнего эмодзи
    if (lastIndex < title.length) {
        result += `<span class="${ratingClass}">${title.slice(lastIndex)}</span>`;
    }

    return result || title;
}

// Применяет класс цвета рейтинга к элементу с названием трека, сохраняя
// эмодзи некрашеными (см. colorizeTitle). rawTitle обязателен — брать
// element.textContent небезопасно для marquee-элементов, где текст может
// быть задублирован ради непрерывной прокрутки.
function applyRatingColorClass(element, rawTitle, colorClass) {
    if (!element) return;
    element.classList.remove('legendary-text', 'gold-text', 'silver-text', 'bronze-text');
    if (colorClass) {
        element.innerHTML = colorizeTitle(rawTitle, colorClass);
    } else {
        element.textContent = rawTitle;
    }
}

function getRatingClass(rating) {
    if (!rating || rating === 0) return '';
    // Округляем так же, как рейтинг отображается (toFixed(1)) — иначе цвет
    // может не совпадать с видимым числом на границе тиров (напр. 94.96 → "95.0").
    const r = Math.round(rating * 10) / 10;
    if (r >= 95) return 'legendary-text';
    if (r >= 80) return 'gold-text';
    if (r >= 60) return 'silver-text';
    return 'bronze-text';
}


// ── Утилита для текущего пользователя ──────────────────────────────────────
// Заменяет 49 повторений getCurrentUser()
// по всему коду. Кэширует результат на время одного вызова.
function getCurrentUser() {
    try {
        const raw = localStorage.getItem('currentUser');
        return raw ? JSON.parse(raw) : null;
    } catch (e) {
        return null;
    }
}


// Сжимает изображение (canvas): уменьшает сторону до maxDim и подбирает
// качество JPEG так, чтобы уложиться в maxBytes. Нужно в первую очередь
// для фото с камеры телефона — они часто весят 3-10 МБ и не проходят
// лимит на аватар, тогда как на десктопе обычно грузят уже небольшие файлы.
function compressImageFile(file, maxBytes = 2 * 1024 * 1024, maxDim = 1600) {
    return new Promise((resolve, reject) => {
        if (!file || !file.type || !file.type.startsWith('image/')) {
            resolve(file);
            return;
        }
        // Если файл и так небольшой — не трогаем
        if (file.size <= maxBytes) {
            resolve(file);
            return;
        }
        const img = new Image();
        const objectUrl = URL.createObjectURL(file);
        img.onload = () => {
            URL.revokeObjectURL(objectUrl);
            let { width, height } = img;
            if (width > height && width > maxDim) {
                height = Math.round(height * (maxDim / width));
                width = maxDim;
            } else if (height >= width && height > maxDim) {
                width = Math.round(width * (maxDim / height));
                height = maxDim;
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);

            let quality = 0.9;
            const tryEncode = () => {
                canvas.toBlob(blob => {
                    if (!blob) { resolve(file); return; }
                    if (blob.size <= maxBytes || quality <= 0.4) {
                        const compressedFile = new File(
                            [blob],
                            (file.name || 'avatar').replace(/\.\w+$/, '') + '.jpg',
                            { type: 'image/jpeg' }
                        );
                        resolve(compressedFile);
                    } else {
                        quality -= 0.1;
                        tryEncode();
                    }
                }, 'image/jpeg', quality);
            };
            tryEncode();
        };
        img.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            reject(new Error('Не удалось прочитать изображение'));
        };
        img.src = objectUrl;
    });
}
// ========== СИНХРОНИЗАЦИЯ АНИМАЦИЙ "leg"/"rubyn" (legendary/ruby glow) ==========
// Проблема: CSS-анимация (animation: leg 5s ... infinite) стартует свой цикл
// в момент, когда класс реально применяется к элементу. Если класс добавляется
// не в первом рендере, а позже (асинхронная подгрузка рейтинга, ленивый рендер,
// пересоздание DOM-узла и т.д.) — элемент навсегда остаётся "не в фазе" с
// остальными такими же элементами на странице, и анимация выглядит "отстающей".
// Решение: при появлении класса выставляем отрицательный animation-delay,
// равный времени с начала общего цикла по единым "мировым часам" (Date.now()),
// чтобы все элементы всегда были синхронизированы независимо от момента
// применения класса.
(function () {
    const SYNCED_CLASSES = {
        'ruby-text': 5,      // сек — совпадает с длительностью анимации rubyn
    };

    function syncEl(el, durationSec) {
        if (el.dataset.glowSynced === String(durationSec)) return;
        const offset = (Date.now() / 1000) % durationSec;
        // Некоторые CSS-правила задают "animation: ... !important" целым шорт-хэндом,
        // который заодно сбрасывает animation-delay на 0s. Обычный инлайн-стиль
        // (el.style.animationDelay = ...) проигрывает такому !important-правилу,
        // поэтому выставляем delay тоже с приоритетом !important.
        el.style.setProperty('animation-delay', `-${offset.toFixed(3)}s`, 'important');
        el.dataset.glowSynced = String(durationSec);
    }

    function syncAll(root) {
        Object.keys(SYNCED_CLASSES).forEach(cls => {
            const dur = SYNCED_CLASSES[cls];
            (root.querySelectorAll ? root.querySelectorAll('.' + cls) : []).forEach(el => syncEl(el, dur));
            if (root.classList && root.classList.contains(cls)) syncEl(root, dur);
        });
    }

    // Первичная синхронизация всего, что уже есть на странице
    document.addEventListener('DOMContentLoaded', () => syncAll(document));

    // Следим за появлением класса на новых/переиспользуемых узлах
    const observer = new MutationObserver(mutations => {
        for (const m of mutations) {
            if (m.type === 'attributes' && m.attributeName === 'class' && m.target.nodeType === 1) {
                Object.keys(SYNCED_CLASSES).forEach(cls => {
                    if (m.target.classList.contains(cls)) {
                        syncEl(m.target, SYNCED_CLASSES[cls]);
                    } else {
                        delete m.target.dataset.glowSynced;
                    }
                });
            } else if (m.type === 'childList') {
                m.addedNodes.forEach(node => {
                    if (node.nodeType === 1) syncAll(node);
                });
            }
        }
    });

    observer.observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['class'],
    });
})();
// ─── Слот-машина для секретного фона карточки "Джекпот" (artist-bg-lucky_spark) ───
// Строит разметку из 3 вращающихся барабанов вместо обычного кружка аватара.
// На каждом барабане чередуются декоративные символы (вишенка, семёрка, звезда,
// колокольчик, лимон) и аватар пользователя; барабаны останавливаются не
// одновременно (как в настоящем автомате), но всегда синхронизируются в конце
// цикла ровно на аватаре — поэтому джекпот из трёх аватаров выпадает гарантированно.
function buildLuckySlotHTML(avatarUrl, size, boxSize, showText, frameClass) {
    const safeUrl = (avatarUrl || 'images/default-avatar.png').replace(/'/g, "%27");
    const symbols = ['🍒', '7️⃣', '⭐', '🔔', '🍋'];
    // рамка из магазина (equipped_frame) вешается прямо на символ-аватар в барабане —
    // так же, как она обычно вешается на обычный круглый аватар вне слотов
    const frameCls = frameClass ? ` ${frameClass.trim()}` : '';
    function reelSymbols() {
        // аватар всегда первым в наборе (индекс 0 и, соответственно, индекс 6
        // во второй копии) — именно на нём барабан и фиксируется
        const order = [`<span class="lucky-sym lucky-sym--avatar"><span class="lucky-sym--avatar-img${frameCls}" style="background-image:url('${safeUrl}')"></span></span>`];
        symbols.forEach(s => order.push(`<span class="lucky-sym">${s}</span>`));
        return order.join('');
    }
    let reels = '';
    for (let i = 0; i < 3; i++) {
        const set = reelSymbols();
        reels += `<div class="lucky-reel"><div class="lucky-reel-strip">${set}${set}</div></div>`;
    }
    // Оборачиваем барабаны в .lucky-slots-wrap — именно он задаёт отступы сверху/снизу
    // и держит ту же "коробку" по высоте, что и обычный аватар (--slot-box), иначе
    // барабаны лепятся к самому верху карточки и выглядят обрезанными гирляндой.
    const boxStyle = boxSize ? ` style="--slot-box:${boxSize}px"` : '';
    const text = showText ? `<div class="lucky-jackpot-text">JACKPOT</div>` : '';
    return `<div class="lucky-slots-wrap"${boxStyle}>${text}${_buildLuckySlotsInner(reels, size)}</div>`;
}
function _buildLuckySlotsInner(reels, size) {
    return `<div class="lucky-slots" style="--slot-size:${size}px">${reels}</div>`;
}

// Делает id внутри inline-SVG уникальными для каждой вставки.
// Без этого одинаковые иконки на разных страницах (например, свой профиль скрыт,
// а открыт чужой) делят id градиентов, и url(#id) указывает на градиент
// в скрытом контейнере — иконка рисуется частично.
let _svgUidCounter = 0;
function uniquifySvgIds(html) {
    if (typeof html !== 'string' || html.indexOf('id=') === -1) return html;
    const ids = new Set();
    html.replace(/\sid=(["'])([^"']+)\1/g, (m, q, id) => { ids.add(id); return m; });
    if (!ids.size) return html;
    const suffix = '-u' + (++_svgUidCounter);
    ids.forEach(id => {
        const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        html = html
            .replace(new RegExp('(\\sid=["\'])' + esc + '(["\'])', 'g'), (m, a, b) => a + id + suffix + b)
            .replace(new RegExp('url\\((["\']?)#' + esc + '\\1\\)', 'g'), (m, q) => 'url(' + q + '#' + id + suffix + q + ')')
            .replace(new RegExp('((?:xlink:)?href=["\'])#' + esc + '(["\'])', 'g'), (m, a, b) => a + '#' + id + suffix + b);
    });
    return html;
}

/* ============================================================================
   Section: global state and DOM references
   ============================================================================ */

const audioPlayer = document.getElementById('audioPlayer');
const volumeSlider = document.getElementById('volumeSlider');
const playButton = document.getElementById('playButton');
const progressBar = document.getElementById("progressBar");
let currentTrackIndex = -1;
let currentAlbumId = null;
let currentTrackData = null;
const nowPlayingTitle = document.getElementById('now-playing-title');
const nowPlayingArtist = document.getElementById('now-playing-artist');
const nowPlayingCover = document.getElementById('now-playing-cover');
let trackPlayReported = false;
let favorites = [];
let popularTracks = [];
let currentPopularTrackIndex = -1;
let repeatMode = 'off'; // 'off', 'all', 'one'

let currentUser = getCurrentUser()
let isSmartModeActive = false;
let selectedTags = ['медленная', 'быстрая', 'тихая', 'громкая', 'с вокалом', 'инструментальная'];
let allTracksWithTags = []; // Все треки из базы данных с тегами
let taggedQueue = []; // Очередь с подходящими тегами
let otherQueue = []; // Очередь с остальными треками
let isTaggedPlaylistActive = false; // Флаг активного плейлиста с тегами
let searchResults = [];
let currentSearchTerm = '';
// Инициализация состояния из localStorage при загрузке
const customizationState = {
    theme: localStorage.getItem('theme') || 'cyberpunk',
    accentColor: localStorage.getItem('accentColor') || '#00ff9d',
    secondaryMode: localStorage.getItem('secondaryMode') || 'complementary'
};
let shuffleHistory = []; // История проигранных треков в режиме шаффла
let shuffleHistoryIndex = -1; // Текущая позиция в истории
let touchStartX = 0;
let touchStartTime = 0;
let isSwiping = false;
const MIN_SWIPE_DISTANCE = 40; // Минимальное расстояние для свайпа
const MAX_SWIPE_TIME = 400; // Максимальное время для свайпа
let swipeElements = [];
let isTransitioning = false;
let isLoadingTrack = false;
let pageHistory = [];
let albumsData = {};
let allAlbumsData = {};
let filteredAlbums = [];
let videosData = [];
let allAvailableTracks = [];
let currentDisplayedTracks = [];
let isManualSelection = false;
let isShuffleActive = false;
let shufflePlayedAudios = new Set(); // треки уже сыгранные в текущем шаффл-цикле
let shuffleQueue = []; // Предгенерированная очередь шаффла (10+ треков)
let shuffleQueueIndex = -1; // Текущая позиция в очереди
let preShuffleTrackList = null; // Список треков до включения шаффла (для восстановления)
let currentTrackList = [];
let currentContext = null;
let topTracks = [];
let selectedAvatarFile = null; // Буфер для файла
let originalAlbumsOrder = [];
let masterAlbumsOrder = []; // Неизменяемый порядок альбомов

const repeatButton = document.getElementById('repeatButton');
const progressFill = document.getElementById('progressFill');
const shuffleButton = document.getElementById('shuffleButton');
const nextButton = document.getElementById('nextButton');
const prevButton = document.getElementById('prevButton');
const favoriteButton = document.getElementById("favoriteButton");

/* ============================================================================
   Section: reusable list pagination
   ============================================================================ */

/**
 * ============================================================
 *  ITEM PAGER — общий пагинатор для витрин предметов
 *  (темы, рамки, фоны карточек, оформления профиля)
 *  в магазине (shop.js) и в настройках (settings-page.js).
 * ============================================================
 *  Раньше все предметы каждой категории рисовались одним
 *  длинным списком на всю страницу — из-за этого плавающая
 *  панель предпросмотра при пролистывании вниз к нижним
 *  предметам оставалась далеко от них. Теперь список режется
 *  на страницы по ITEM_PAGER_SIZE предметов с кнопками
 *  «назад/вперёд», так что предпросмотр всегда рядом.
 * ============================================================
 */

const ITEM_PAGER_SIZE = 15;
const _itemPagerState = {}; // key -> текущая страница (0-based)

function getPagerPage(key) {
    return _itemPagerState[key] || 0;
}

function setPagerPage(key, page) {
    _itemPagerState[key] = Math.max(0, page);
}

function resetPagerPage(key) {
    _itemPagerState[key] = 0;
}

// Возвращает срез текущей страницы + метаданные пагинации.
// Сама подправляет текущую страницу, если она вышла за пределы
// (например, после фильтрации/изменения количества предметов).
function pagerSlice(key, items, pageSize = ITEM_PAGER_SIZE) {
    const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
    let page = getPagerPage(key);
    if (page > totalPages - 1) page = totalPages - 1;
    if (page < 0) page = 0;
    setPagerPage(key, page);
    const start = page * pageSize;
    return {
        pageItems: items.slice(start, start + pageSize),
        page,
        totalPages,
        pageSize,
    };
}

// HTML кнопок «назад / стр. X из Y / вперёд». Пустая строка, если
// страница всего одна — тогда пагинация просто не нужна.
function pagerControlsHtml(key, page, totalPages) {
    if (totalPages <= 1) return '';
    return `
        <div class="item-pager" data-pager-key="${key}">
            <button class="item-pager-btn" data-pager-dir="prev" ${page === 0 ? 'disabled' : ''} title="Предыдущая страница">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <span class="item-pager-info">Стр. ${page + 1} из ${totalPages}</span>
            <button class="item-pager-btn" data-pager-dir="next" ${page === totalPages - 1 ? 'disabled' : ''} title="Следующая страница">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
        </div>`;
}

// Навешивает обработчики на все .item-pager внутри rootEl.
// onPageChange(key) вызывается после смены страницы — секция сама
// решает, как себя перерисовать (re-render всей вкладки/грида).
function bindPagerControls(rootEl, onPageChange) {
    if (!rootEl) return;
    rootEl.querySelectorAll('.item-pager').forEach(pager => {
        const key = pager.dataset.pagerKey;
        pager.querySelectorAll('[data-pager-dir]').forEach(btn => {
            btn.addEventListener('click', () => {
                const cur = getPagerPage(key);
                setPagerPage(key, btn.dataset.pagerDir === 'prev' ? cur - 1 : cur + 1);
                onPageChange(key);
            });
        });
    });
}

window.ITEM_PAGER_SIZE = ITEM_PAGER_SIZE;
window.getPagerPage = getPagerPage;
window.setPagerPage = setPagerPage;
window.resetPagerPage = resetPagerPage;
window.pagerSlice = pagerSlice;
window.pagerControlsHtml = pagerControlsHtml;
window.bindPagerControls = bindPagerControls;
