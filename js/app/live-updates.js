/* ============================================================================
   Section: live updates without page reload
   ============================================================================ */

// ============================================================
//  LIVE UPDATES — динамическое обновление данных без перезагрузки
//  Раз в INTERVAL мс спрашивает api/live_status.php (лёгкий «отпечаток»
//  состояния сайта) и, если что-то изменилось, перерисовывает только
//  то, что относится к изменению и видно сейчас на экране:
//    • новые треки / альбомы  → главная, альбомы, рейтинг, пользователи
//    • новые или изменённые оценки → топы, рейтинги альбомов, профиль
//    • прослушивания          → «популярное» на главной и в рейтинге
//    • новые видео            → страница видео
//    • монеты / бриллианты    → баланс везде (навбар, профиль, магазин)
//  Пока вкладка скрыта, опрос приостановлен; при возврате — сразу проверка.
// ============================================================
const LiveUpdates = (() => {
    const INTERVAL   = 30000;  // как часто спрашиваем сервер
    const MIN_GAP    = 8000;   // не чаще, чем раз в 8 с (например при возврате на вкладку)
    const FIRST_WAIT = 4000;   // первая проверка (она же «точка отсчёта»)

    let timer = null;
    let prev = null;
    let prevUserId = null;
    let busy = false;
    let lastRun = 0;

    const visible = (id) => (typeof _isPageVisible === 'function') ? _isPageVisible(id) : false;
    const call = (fn, ...args) => {
        if (typeof fn !== 'function') return;
        try { const r = fn(...args); if (r && r.catch) r.catch(() => {}); } catch (e) { console.error('[LiveUpdates]', e); }
    };

    function currentUserId() {
        try { const u = getCurrentUser(); return u ? u.id : 0; } catch (e) { return 0; }
    }

    async function fetchStatus() {
        const uid = currentUserId();
        const res = await fetch('../api/live_status.php' + (uid ? '?user_id=' + uid : ''), { cache: 'no-store' });
        if (!res.ok) return null;
        const data = await res.json();
        return data && data.success ? data : null;
    }

    // ── Что обновлять при каждом типе изменений ──────────────
    // Страницу «Оценка треков» намеренно не трогаем: пользователь может
    // прямо сейчас оценивать трек, и перерисовка сбила бы ему экран.
    function refreshCatalog() {
        if (typeof loadAlbumsData !== 'function') return;
        loadAlbumsData().then(() => {
            if (visible('albums-page'))       call(updateAlbumDisplays);
            if (visible('album-detail-page')) { const id = sessionStorage.getItem('lastAlbumId'); if (id) call(showAlbumDetail, id); }
            if (visible('main-page'))         { call(loadTop5Albums); call(loadTop5Songs); call(loadTop5Users); }
            if (visible('rating-page'))       { call(loadTopTracks); call(loadPopularTracks); }
            if (visible('users-page'))        call(loadUsers);
        }).catch(() => {});
        const user = (() => { try { return getCurrentUser(); } catch (e) { return null; } })();
        if (user && visible('profile-page')) { call(loadProfileReleases, user); call(loadProfileStats, user); }
    }

    function refreshRatings() {
        if (visible('rating-page'))       { call(loadTopTracks); call(loadPopularTracks); }
        if (visible('main-page'))         { call(loadTop5Songs); call(loadTop5Albums); }
        if (visible('albums-page'))       call(loadAlbumRatings);
        if (visible('album-detail-page')) { const id = sessionStorage.getItem('lastAlbumId'); if (id) call(showAlbumDetail, id); }
        if (visible('users-page'))        call(loadUsers);
        const user = (() => { try { return getCurrentUser(); } catch (e) { return null; } })();
        if (user && visible('profile-page')) call(loadProfileStats, user);
    }

    function refreshPlays() {
        if (visible('rating-page')) call(loadPopularTracks);
        if (visible('main-page'))   call(loadTop5Songs);
    }

    function refreshVideos() {
        if (visible('videos-page') && typeof loadVideos === 'function') call(loadVideos);
    }

    function refreshCoins() {
        if (typeof CoinsManager !== 'undefined') call(CoinsManager.refresh);
    }

    // ── Один тик ─────────────────────────────────────────────
    async function tick(force) {
        if (busy) return;
        if (document.hidden && !force) return;
        if (Date.now() - lastRun < MIN_GAP && !force) return;
        busy = true;
        lastRun = Date.now();
        try {
            const cur = await fetchStatus();
            if (!cur) return;
            const uid = currentUserId();

            // Первая проверка или смена аккаунта — просто запоминаем состояние
            if (!prev || uid !== prevUserId) { prev = cur; prevUserId = uid; return; }

            const changed = (k) => cur[k] !== undefined && prev[k] !== undefined && cur[k] !== prev[k];
            const catalog = changed('tracks') || changed('albums');
            const ratings = changed('ratings');
            const plays   = changed('plays');
            const videos  = changed('videos');
            const coins   = changed('coins') || changed('diamonds');
            prev = cur;

            if (catalog) refreshCatalog();
            if (ratings) refreshRatings();
            if (plays && !catalog) refreshPlays();
            if (videos)  refreshVideos();
            if (coins)   refreshCoins();
        } catch (e) {
            // нет сети / ошибка сервера — просто попробуем на следующем тике
        } finally {
            busy = false;
        }
    }

    function start() {
        if (timer) return;
        setTimeout(() => tick(true), FIRST_WAIT);
        timer = setInterval(() => tick(false), INTERVAL);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(false); });
    }

    return { start, tick: () => tick(true) };
})();

LiveUpdates.start();
