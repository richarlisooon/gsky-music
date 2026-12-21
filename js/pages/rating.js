/* ============================================================================
   Section: charts and track rating form
   ============================================================================ */

// ══════════════════════════════════════
// CHARTS PAGE
// ══════════════════════════════════════

const TRACKS_PER_PAGE = 25;
const TITLE_MAX_LEN = 22;
const ARTIST_MAX_LEN = 16;
const FEAT_MAX_LEN = 18;

function truncTitle(str) {
    if (!str) return '';
    return str.length > TITLE_MAX_LEN ? str.slice(0, TITLE_MAX_LEN) + '…' : str;
}

function truncArtist(str) {
    if (!str) return '';
    return str.length > ARTIST_MAX_LEN ? str.slice(0, ARTIST_MAX_LEN) + '…' : str;
}

function truncFeat(str) {
    if (!str) return '';
    return str.length > FEAT_MAX_LEN ? str.slice(0, FEAT_MAX_LEN) + '…' : str;
}

// ══════════════════════════════════════
// HERO
// ══════════════════════════════════════
function buildHero(track) {
    const c = document.getElementById('rp-hero');
    MusicAwards.mark(c, 'track', track?.id);
    if (!c || !track) { if (c) c.innerHTML = ''; return; }
    const rc = typeof getRatingClass === 'function' ? getRatingClass(track.rating || 0) : '';
    const feat = track.feat_artists ? ` <span class="feat-label">feat. ${track.feat_artists}</span>` : '';
    c.innerHTML = `
        <div class="rp-hero-inner">
            <div class="rp-hero-bg" style="background-image:url('${track.cover||''}')"></div>
            <div class="rp-hero-overlay"></div>
            <div class="rp-hero-cover" style="background-image:url('${track.cover||''}')"></div>
            <div class="rp-hero-info">
                <div class="rp-hero-badge">${ICO.crown} #1 TOP RATED</div>
                <div class="rp-hero-track-title ${rc}">${track.title||''}</div>
                <div class="rp-hero-artist">${track.artist||''}${feat}</div>
                <div class="rp-hero-stat ${rc}">${(track.rating||0).toFixed(1)}<span class="rp-hero-stat-suffix">/100</span></div>
            </div>
        </div>`;
    c.onclick = () => playTrackFromRating(track);
}

// ══════════════════════════════════════
// CARD
// ══════════════════════════════════════
function createCard(track, index, opts = {}) {
    const { showRank, showRating, showPlays, showTrend, type } = opts;
    const rc = typeof getRatingClass === 'function' ? getRatingClass(track.rating || 0) : '';
    const feat = track.feat_artists ? ` <span class="feat-label">ft. ${truncFeat(track.feat_artists)}</span>` : '';
    const card = document.createElement('div');
    card.className = 'rp-card';
    MusicAwards.mark(card, 'track', track.id);

    let rankHtml = '';
    if (showRank) {
        const rankNum = track.current_position ?? (index + 1);
        const cls = rankNum === 1 ? 'gold' : rankNum === 2 ? 'silver' : rankNum === 3 ? 'bronze' : '';
        rankHtml = `<div class="rp-card-rank ${cls}">${rankNum}</div>`;
    }

    let badgeHtml = '';
    if (showRating) {
        badgeHtml = `<div class="rp-card-badge rp-card-badge--rating ${rc}">★ ${(track.rating||0).toFixed(1)}</div>`;
    } else if (showPlays) {
        badgeHtml = `<div class="rp-card-badge">${track.play_count||0} plays</div>`;
    }

    let trendHtml = '';
    if (showTrend) {
        const ch = track._climb != null ? track._climb : (track.previous_position != null && track.current_position != null ? track.previous_position - track.current_position : 0);
        if (ch > 0) trendHtml = `<div class="rp-card-trend up">▲${ch}</div>`;
        else if (ch < 0) trendHtml = `<div class="rp-card-trend down">▼${Math.abs(ch)}</div>`;
    }

    card.style.position = 'relative';
    card.innerHTML = `
        <div class="rp-card-cover-wrap">
            <div class="rp-card-cover" style="background-image:url('${track.cover||''}')">
                ${rankHtml}${trendHtml}
            </div>
            ${showRating ? `<div class="rp-card-rating-pill"><div class="rp-card-rating-pill-inner"><span class="rp-card-rating-pill-value ${rc}">★ ${(track.rating||0).toFixed(1)}</span></div></div>` : ''}
        </div>
        <div class="rp-card-title ${rc}" title="${(track.title||'').replace(/"/g,'&quot;')}">${truncTitle(track.title)}</div>
        <div class="rp-card-artist">${truncArtist(track.artist||'')}${feat}</div>`;

    const playFn = () => {
        if (type === 'popular') playTrackFromPopular(track);
        else if (type === 'weekly') playTrackFromWeekly(track);
        else if (type === 'rising') playTrackFromRising(track);
        else if (type === 'mostplayed') playTrackFromMostPlayed(track);
        else playTrackFromRating(track);
    };
    card.addEventListener('click', playFn);
    if (typeof attachTrackMenuButton === 'function') {
        attachTrackMenuButton(card, track, { play: playFn });
    }
    return card;
}

// ══════════════════════════════════════
// ROW
// ══════════════════════════════════════
function createRow(title, icon, tracks, opts = {}) {
    if (!tracks || tracks.length === 0) return null;
    const row = document.createElement('div');
    row.className = 'rp-row';
    row.innerHTML = `<div class="rp-row-header"><div class="rp-row-icon">${icon}</div><div class="rp-row-title gradient-text">${title}</div></div>`;
    const carousel = document.createElement('div');
    carousel.className = 'rp-carousel';
    tracks.forEach((t, i) => carousel.appendChild(createCard(t, i, opts)));
    row.appendChild(carousel);
    return row;
}

// ══════════════════════════════════════
// DRAG-TO-SCROLL (с разделением drag и click)
// ══════════════════════════════════════
function initDragScroll(el) {
    let down = false, sx, sl, moved;
    const THRESHOLD = 5;

    el.addEventListener('mousedown', e => {
        if (e.button !== 0) return;
        down = true; moved = false;
        sx = e.pageX; sl = el.scrollLeft;
        el.style.scrollBehavior = 'auto';
    });

    const stop = () => {
        if (down && moved) {
            el.classList.add('drag-end');
            setTimeout(() => el.classList.remove('drag-end'), 100);
        }
        down = false;
        el.classList.remove('dragging');
    };

    el.addEventListener('mouseleave', stop);
    el.addEventListener('mouseup', stop);
    el.addEventListener('mousemove', e => {
        if (!down) return;
        if (Math.abs(e.pageX - sx) > THRESHOLD) {
            moved = true;
            el.classList.add('dragging');
        }
        if (moved) { e.preventDefault(); el.scrollLeft = sl - (e.pageX - sx); }
    });

    el.addEventListener('click', e => {
        if (el.classList.contains('drag-end')) { e.stopPropagation(); e.preventDefault(); }
    }, true);
}

// ══════════════════════════════════════
// TOP RATING — подгрузка по 25
// ══════════════════════════════════════
let ratingPag = { offset: 0, loading: false, hasMore: true, totalLoaded: 0 };
let ratingPageLoaded = false;

// ══════════════════════════════════════
// API: Weekly top (новый эндпоинт)
// ══════════════════════════════════════
async function apiGetWeeklyTop(days = 7, limit = 50) {
    try {
        const response = await fetch(`../api/get_weekly_top.php?days=${days}&limit=${limit}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        if (!data.success) throw new Error(data.error || 'Failed');
        return data.data || [];
    } catch (e) {
        console.warn('Weekly top API not available, fallback:', e.message);
        return null; // fallback — не показываем секцию
    }
}

// ══════════════════════════════════════
// API: Most played за последние N дней (новый эндпоинт)
// ══════════════════════════════════════
async function apiGetMostPlayed(days = 14, limit = 20) {
    try {
        const response = await fetch(`../api/get_most_played.php?days=${days}&limit=${limit}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        if (!data.success) throw new Error(data.error || 'Failed');
        return data.data || [];
    } catch (e) {
        console.warn('Most played API not available, fallback:', e.message);
        return null; // fallback — не показываем секцию
    }
}

// ══════════════════════════════════════
// VERTICAL LIST ITEM
// ══════════════════════════════════════
function createListItem(track, index, opts = {}) {
    const { showRating, showPlays, showTrend, type } = opts;
    const rc = typeof getRatingClass === 'function' ? getRatingClass(track.rating || 0) : '';
    const feat = track.feat_artists ? ` <span class="feat-label">ft. ${truncFeat(track.feat_artists)}</span>` : '';
    const rankNum = track.current_position ?? (index + 1);
    const rankCls = rankNum === 1 ? 'gold' : rankNum === 2 ? 'silver' : rankNum === 3 ? 'bronze' : '';

    let valuHtml = '';
    if (showRating) valuHtml = `<span class="rp-li-value ${rc}">${(track.rating||0).toFixed(1)}</span>`;
    else if (showPlays) valuHtml = `<span class="rp-li-value">${track.play_count||0} plays</span>`;

    let trendHtml = '';
    if (showTrend) {
        const ch = track._climb != null ? track._climb : (track.previous_position != null && track.current_position != null ? track.previous_position - track.current_position : 0);
        if (ch > 0) trendHtml = `<span class="rp-li-trend up">▲${ch}</span>`;
        else if (ch < 0) trendHtml = `<span class="rp-li-trend down">▼${Math.abs(ch)}</span>`;
        else trendHtml = `<span class="rp-li-trend neutral">—</span>`;
    }

    const item = document.createElement('div');
    item.className = 'rp-li';
    MusicAwards.mark(item, 'track', track.id);
    item.innerHTML = `
        <div class="rp-li-rank ${rankCls}">${rankNum}</div>
        <div class="rp-li-cover" style="background-image:url('${track.cover||''}')"></div>
        <div class="rp-li-info">
            <div class="rp-li-title ${rc}" title="${(track.title||'').replace(/"/g,'&quot;')}">${truncTitle(track.title)}</div>
            <div class="rp-li-artist">${truncArtist(track.artist||'')}${feat}</div>
        </div>
        <div class="rp-li-meta">${trendHtml}${valuHtml}</div>`;

    const playFn = () => {
        if (type === 'popular') playTrackFromPopular(track);
        else if (type === 'weekly') playTrackFromWeekly(track);
        else if (type === 'rising') playTrackFromRising(track);
        else if (type === 'mostplayed') playTrackFromMostPlayed(track);
        else playTrackFromRating(track);
    };
    item.addEventListener('click', playFn);
    if (typeof attachTrackMenuButton === 'function') {
        attachTrackMenuButton(item, track, { play: playFn });
    }
    return item;
}

// ══════════════════════════════════════
// VERTICAL PAGINATION
// ══════════════════════════════════════
function setupVerticalPagination(list, opts) {
    const loadMore = async () => {
        if (ratingPag.loading || !ratingPag.hasMore) return;

        if (list.scrollHeight - list.scrollTop - list.clientHeight > 200) return;

        ratingPag.loading = true;
        const loader = list.querySelector('.rp-vlist-loader');
        if (loader) loader.style.display = 'flex';

        try {
            const result = await apiGetTopTracks(ratingPag.offset, TRACKS_PER_PAGE);
            const newTracks = result.data || result;
            const hasMore = result.has_more !== undefined ? result.has_more : false;

            topTracks = topTracks.concat(newTracks);
            const startIdx = ratingPag.totalLoaded;
            newTracks.forEach((t, i) => list.insertBefore(createListItem(t, startIdx + i, opts), loader));

            ratingPag.offset += newTracks.length;
            ratingPag.totalLoaded += newTracks.length;
            ratingPag.hasMore = hasMore;
            if (!hasMore && loader) loader.remove();
        } catch (e) { console.error('Ошибка догрузки:', e); }
        finally {
            ratingPag.loading = false;
            const l = list.querySelector('.rp-vlist-loader');
            if (l) l.style.display = 'none';
        }
    };

    list.addEventListener('scroll', loadMore, { passive: true });
}

// ══════════════════════════════════════
// ЗАГРУЗКА
// ══════════════════════════════════════
async function showRatingPage(force = false) {
    if (ratingPageLoaded && !force) return;
    ratingPageLoaded = false;
    document.getElementById('rating-page').style.display = 'block';
    const rows = document.getElementById('rp-rows');
    rows.innerHTML = '';
    ratingPag = { offset: 0, loading: false, hasMore: true, totalLoaded: 0 };

    try {
        // Сначала грузим топ и сразу рендерим hero — без ожидания остальных запросов
        const topResult = await apiGetTopTracks(0, TRACKS_PER_PAGE);
        const allTop = topResult.data || topResult || [];
        const hasMoreTop = topResult.has_more !== undefined ? topResult.has_more : false;

        topTracks = allTop;
        ratingPag.offset = allTop.length;
        ratingPag.hasMore = hasMoreTop;
        ratingPag.totalLoaded = allTop.length;

        // Параллельно догружаем popular, weekly и most played (2 недели)
        const [popResult, weeklyTracks, mostPlayedTracks] = await Promise.all([
            apiGetPopularTracks(0, 50),
            apiGetWeeklyTop(7, 20),
            apiGetMostPlayed(14, 20)
        ]);

        const allPopularRaw = popResult.data || popResult || [];

        // Сортируем по play_count DESC, id ASC — как в БД, но актуально прямо сейчас
        const allPopular = [...allPopularRaw]
            .sort((a, b) => b.play_count - a.play_count || a.id - b.id)
            .map((t, idx) => ({
                ...t,
                current_position: idx + 1,
                _db_position: t.current_position
            }));

        popularTracks = allPopular;

        // ═══ TOP RATING + POPULAR ═══
        if (window.innerWidth <= 768) {
            // — МОБИЛКА: переключение вкладками —
            const tabWrap = document.createElement('div');
            tabWrap.className = 'rp-tabs-wrap';
            tabWrap.innerHTML = `
                <div class="rp-tabs">
                    <button class="rp-tab active" data-tab="top">${ICO.star} ТОП РЕЙТИНГ</button>
                    <button class="rp-tab" data-tab="popular">${ICO.trendUp} ПОПУЛЯРНОЕ</button>
                </div>
                <div class="rp-tab-panel" data-panel="top"></div>
                <div class="rp-tab-panel" data-panel="popular" style="display:none"></div>
            `;

            const topPanel = tabWrap.querySelector('[data-panel="top"]');
            const popPanel = tabWrap.querySelector('[data-panel="popular"]');

            const topList = document.createElement('div');
            topList.className = 'rp-vlist';
            allTop.slice(1).forEach((t, i) => topList.appendChild(createListItem(t, i + 1, { showRating: true, type: 'rating' })));
            const vLoader = document.createElement('div');
            vLoader.className = 'rp-vlist-loader';
            vLoader.innerHTML = '<div class="tracks-loader-spinner"></div>';
            vLoader.style.display = 'none';
            topList.appendChild(vLoader);
            topPanel.appendChild(topList);
            if (hasMoreTop) setupVerticalPagination(topList, { showRating: true, type: 'rating' });

            const popList = document.createElement('div');
            popList.className = 'rp-vlist';
            allPopular.slice(0, 50).forEach((t, i) => popList.appendChild(createListItem(t, i, { showPlays: true, showTrend: true, type: 'popular' })));
            popPanel.appendChild(popList);

            tabWrap.querySelectorAll('.rp-tab').forEach(btn => {
                btn.addEventListener('click', () => {
                    tabWrap.querySelectorAll('.rp-tab').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    const tab = btn.dataset.tab;
                    tabWrap.querySelectorAll('.rp-tab-panel').forEach(p => {
                        p.style.display = p.dataset.panel === tab ? '' : 'none';
                    });
                });
            });

            rows.appendChild(tabWrap);
        } else {
            // — ДЕСКТОП: два столбца рядом —
            const duoWrap = document.createElement('div');
            duoWrap.className = 'rp-duo';

            const topCol = document.createElement('div');
            topCol.className = 'rp-duo-col';
            topCol.innerHTML = `<div class="rp-row-header"><div class="rp-row-icon">${ICO.star}</div><div class="rp-row-title gradient-text">ТОП РЕЙТИНГ</div></div>`;
            const topList = document.createElement('div');
            topList.className = 'rp-vlist';
            allTop.slice(1).forEach((t, i) => topList.appendChild(createListItem(t, i + 1, { showRating: true, type: 'rating' })));
            const vLoader = document.createElement('div');
            vLoader.className = 'rp-vlist-loader';
            vLoader.innerHTML = '<div class="tracks-loader-spinner"></div>';
            vLoader.style.display = 'none';
            topList.appendChild(vLoader);
            topCol.appendChild(topList);
            duoWrap.appendChild(topCol);
            if (hasMoreTop) setupVerticalPagination(topList, { showRating: true, type: 'rating' });

            const popCol = document.createElement('div');
            popCol.className = 'rp-duo-col';
            popCol.innerHTML = `<div class="rp-row-header"><div class="rp-row-icon">${ICO.trendUp}</div><div class="rp-row-title gradient-text">ПОПУЛЯРНОЕ</div></div>`;
            const popList = document.createElement('div');
            popList.className = 'rp-vlist';
            allPopular.slice(0, 50).forEach((t, i) => popList.appendChild(createListItem(t, i, { showPlays: true, showTrend: true, type: 'popular' })));
            popCol.appendChild(popList);
            duoWrap.appendChild(popCol);

            rows.appendChild(duoWrap);
        }

        // ═══ 3. BEST OF THE WEEK — треки из альбомов за последние 7 дней ═══
        if (weeklyTracks && weeklyTracks.length >= 1) {
            window.weeklyTracks = weeklyTracks;
            const weekRow = createRow('BEST OF THE WEEK', ICO.fire, weeklyTracks,
                { showRating: true, showRank: true, type: 'weekly' });
            if (weekRow) rows.appendChild(weekRow);
        }

        // ═══ 3.5. MOST PLAYED — самые прослушиваемые треки за последние 2 недели ═══
        if (mostPlayedTracks && mostPlayedTracks.length >= 1) {
            window.mostPlayedTracks = mostPlayedTracks;
            const mostPlayedRow = createRow('MOST PLAYED · 2 WEEKS', ICO.headphones || ICO.trendUp, mostPlayedTracks,
                { showPlays: true, showRank: true, type: 'mostplayed' });
            if (mostPlayedRow) rows.appendChild(mostPlayedRow);
        }

        // ═══ 4. RISING — сравниваем текущую позицию (по play_count) с позицией из БД
        const MIN_CLIMB = 3; // отсекаем шум вроде "поднялся на 1 позицию"
        const rising = allPopular
            .map((t) => {
                const currentRank = t.current_position;
                const prevPos = t.previous_position;
                if (!prevPos || prevPos <= currentRank) return null;
                return { ...t, _climb: prevPos - currentRank };
            })
            .filter(Boolean)
            .filter((t) => t._climb >= MIN_CLIMB)
            .sort((a, b) => b._climb - a._climb)
            .slice(0, 20);
        if (rising.length >= 1) {
            window.risingTracks = rising;
            const rRow = createRow('RISING', ICO.chart, rising,
                { showTrend: true, showPlays: true, type: 'rising' });
            if (rRow) rows.appendChild(rRow);
        }

        // Drag scroll
        document.querySelectorAll('.rp-carousel').forEach(initDragScroll);

        // ═══ HERO — строим сразу, высота уже зарезервирована в CSS ═══
        if (allTop.length > 0) buildHero(allTop[0]);
        ratingPageLoaded = true;

    } catch (error) {
        console.error('Ошибка загрузки чартов:', error);
        rows.innerHTML = `<div class="rp-row-empty">Ошибка загрузки: ${error.message}</div>`;
    }
}

// ══════════════════════════════════════
// СОВМЕСТИМОСТЬ
// ══════════════════════════════════════
function switchRatingTab() {}
function loadTopTracks() { showRatingPage(true); }
function loadPopularTracks() {}
// ══════════════════════════════════════
// RATE FORM
// ══════════════════════════════════════
async function initRatePage() {
    const searchInput = document.getElementById('song-search');
    const currentUser = JSON.parse(localStorage.getItem('currentUser'));
    if (!currentUser) { showPlayNotification('Требуется вход', 'Войдите, чтобы оценивать треки', 'warning'); navigateTo('login'); return; }
    let allTracks;
    try {
        allTracks = await apiGetAllTracksPaged();
    } catch (e) { allTracks = []; }
    const ratedTracks = await getRatedTracks(currentUser.id);
    allAvailableTracks = allTracks.filter(t => !ratedTracks.some(r => r.song_id == t.audio));
    currentDisplayedTracks = [...allAvailableTracks];
    if (allAvailableTracks.length === 0) { displayNoTracksMessage(); if (searchInput) searchInput.disabled = true; return; }
    displayTracksList(currentDisplayedTracks); updateSearchInfo(allAvailableTracks.length, '');
    if (searchInput) searchInput.addEventListener('input', function () {
        const term = this.value.toLowerCase().trim();
        currentDisplayedTracks = term ? allAvailableTracks.filter(t => t.title.toLowerCase().includes(term) || t.artist.toLowerCase().includes(term)) : [...allAvailableTracks];
        displayTracksList(currentDisplayedTracks); updateSearchInfo(currentDisplayedTracks.length, term);
    });
    const btn = document.getElementById('submit-rating');
    if (btn) { const nb = btn.cloneNode(true); btn.parentNode.replaceChild(nb, btn); nb.addEventListener('click', handleRatingSubmit); }
    initRatingSliders(); updateTotalRating();
}

async function handleRatingSubmit() {
    if (!window.selectedTrack) { if (typeof showPlayNotification === 'function') showPlayNotification('Выберите трек', '', 'warning'); return; }
    const rd = { total: updateTotalRating(), title: window.selectedTrack.title, artist: window.selectedTrack.artist, trackId: window.selectedTrack.id };
    try {
        await submitRating(window.selectedTrack.audio, rd);
        allAvailableTracks = allAvailableTracks.filter(t => t.id !== window.selectedTrack.id);
        currentDisplayedTracks = currentDisplayedTracks.filter(t => t.id !== window.selectedTrack.id);
        displayTracksList(currentDisplayedTracks); resetRatingForm();
        if (typeof showPlayNotification === 'function') showPlayNotification('Оценка сохранена!', window.selectedTrack?.title || '', 'success');
    } catch (e) { if (!e.handled && typeof showPlayNotification === 'function') showPlayNotification('Ошибка', '', 'error'); }
}

function resetRatingForm() {
    ['rate-form-container', 'song-info', 'rating-criteria'].forEach(id => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
    window.selectedTrack = null;
    document.querySelectorAll('.criteria-slider').forEach(s => { s.value = 5; if (s.nextElementSibling) s.nextElementSibling.textContent = s.value; });
    const si = document.getElementById('song-search');
    if (allAvailableTracks.length === 0 && si) { si.placeholder = 'Вы оценили все доступные треки'; si.disabled = true; }
    updateTotalRating();
}

function displayTracksList(tracks) {
    const tl = document.getElementById('tracks-list'); tl.innerHTML = ''; window.ratePageTrackList = tracks;
    if (!tracks.length) { displayNoTracksMessage(); return; }
    tracks.forEach(track => {
        const el = document.createElement('div'); el.className = 'track-item';
        MusicAwards.mark(el, 'track', track.id);
        el.innerHTML = `<div class="track-cover-small" style="background-image:url('${track.cover}')"></div><div class="track-info-small"><div class="track-title-small">${track.title}</div><div class="track-artist-small">${track.artist}</div></div><button class="rate-track-play-btn" title="Слушать"><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="5 3 19 12 5 21 5 3"/></svg></button>`;
        el.style.position = 'relative';
        el.querySelector('.rate-track-play-btn').addEventListener('click', e => { e.stopPropagation(); if (track.audio) playTrackFromRatePage(track); });
        el.addEventListener('click', () => selectTrackForRating(track));
        if (typeof attachTrackMenuButton === 'function') {
            attachTrackMenuButton(el, track, { play: () => playTrackFromRatePage(track) });
        }
        tl.appendChild(el);
    });
}

function displayNoTracksMessage() {
    document.getElementById('tracks-list').innerHTML = `<div class="no-tracks-message">${allAvailableTracks.length === 0 ? 'Вы оценили все доступные треки' : 'Треки не найдены'}</div>`;
}

function selectTrackForRating(track) {
    document.querySelectorAll('#tracks-list .track-item').forEach(el => el.classList.remove('track-item-active'));
    const rows = document.querySelectorAll('#tracks-list .track-item');
    const idx = (window.ratePageTrackList||[]).findIndex(t => t.id === track.id || t.audio === track.audio);
    if (idx !== -1 && rows[idx]) { rows[idx].classList.add('track-item-active'); rows[idx].scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
    document.getElementById('selected-song-cover').style.backgroundImage = `url('${track.cover}')`;
    MusicAwards.mark(document.querySelector('#song-info .rate-track-hero'), 'track', track.id);
    const st = document.getElementById('selected-song-title'); st.textContent = track.title;
    st.classList.remove('legendary-text','gold-text','silver-text','bronze-text');
    const cls = typeof getRatingClass === 'function' ? getRatingClass(track.rating||0) : ''; if (cls) st.classList.add(cls);
    document.getElementById('selected-song-artist').textContent = track.artist;
    ['song-info','rating-criteria','rate-form-container'].forEach(id => { const el = document.getElementById(id); if (el) el.style.display = 'block'; });
    const fc = document.getElementById('rate-form-container'); if (fc) fc.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.selectedTrack = track; initRatingSliders(); updateTotalRating();
    const pb = document.getElementById('rate-play-btn'); if (pb) pb.onclick = e => { e.stopPropagation(); if (track?.audio) playTrackFromRatePage(track); };
}

function updateTotalRating() {
    const sliders = document.querySelectorAll('.criteria-slider');
    const main = Array.from(sliders).filter(s => !s.classList.contains('multiplier-slider'));
    const mult = document.querySelector('.multiplier-slider'); if (!mult) return 0;
    let base = 0; const m = [1,0.9,0.7,0.7,0.8,0.9];
    main.forEach((s,i) => { if (i<m.length) base += parseFloat(s.value)*m[i]; });
    let imp = parseFloat(mult.value); if (mult.value==10) imp=2; else if (mult.value==1) imp=1; else imp=1+imp/10;
    const final = Math.min(base*imp,100), r = parseFloat(final.toFixed(1));
    const el = document.getElementById('total-rating'); if (el) el.textContent = r;
    const mel = document.getElementById('modal-total-rating'); if (mel) mel.textContent = r;
    const st = document.getElementById('selected-song-title');
    if (st) { st.classList.remove('legendary-text','gold-text','emerald-text','sapphire-text','ruby-text','silver-text','bronze-text');
        if (r>0) { if (r<60) st.classList.add('bronze-text'); else if (r<80) st.classList.add('silver-text'); else if (r<95) st.classList.add('gold-text'); else st.classList.add('legendary-text'); }
    } return r;
}
