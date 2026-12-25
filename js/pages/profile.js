/* ============================================================================
   Section: own profile, statistics and achievements
   ============================================================================ */

// ============================================================
//  PROFILE PAGE
// ============================================================

function displayFavoriteTracks(favorites) {
    const container = document.getElementById('favorite-tracks-container');
    if (!container) return;
    container.innerHTML = '';

    if (!favorites || favorites.length === 0) {
        container.innerHTML = '<div class="pp-empty">Нет избранных треков</div>';
        return;
    }

    favorites.forEach((track, index) => {
        const el = document.createElement('div');
        el.className = 'track';
        MusicAwards.mark(el, 'track', track.id);
        const ratingClass = getRatingClass(track.rating);
        el.innerHTML = `
            <div class="track-number other">${index + 1}</div>
            <div class="track-cover" style="background-image:url('${track.cover || 'images/logo.png'}')"></div>
            <div class="track-info">
                <div class="track-title ${ratingClass}">${track.title}</div>
                <div class="track-artist">${track.artist}</div>
            </div>
            <div class="track-duration">${formatDuration(track.duration)}</div>
            <button class="favorite-btn active" data-track-id="${track.id}">${ICO.heartFill}</button>
        `;
        if (typeof enrichArtistEl === 'function') {
            enrichArtistEl(el.querySelector('.track-artist'), track.id, track.artist);
        }
        el.addEventListener('click', () => {
            currentContext = 'favorites';
            currentTrackList = favorites;
            playTrackFromFavorites(track);
        });
        if (typeof attachTrackMenuButton === 'function') {
            attachTrackMenuButton(el, track, {
                play: () => {
                    currentContext = 'favorites';
                    currentTrackList = favorites;
                    playTrackFromFavorites(track);
                }
            });
        }
        container.appendChild(el);
    });
}

async function initProfilePage() {
    const currentUser = getCurrentUser();
    if (!currentUser) { console.error('User not found'); return; }

    // Виджет валюты — часть шапки профиля, а не побочный эффект патча
    // CoinsManager. Рисуем его при каждом открытии профиля, не дожидаясь
    // загрузки статистики или других запросов.
    if (typeof CoinsManager !== 'undefined') {
        CoinsManager.renderProfileWidget();
    }

    // Имя
    const usernameEl = document.getElementById('profile-username');
    if (usernameEl) usernameEl.textContent = currentUser.username;


    // Роль пользователя — бейдж под именем
    const roleBadgeEl = document.getElementById('profile-role-badge');
    if (roleBadgeEl && typeof ROLE_LABELS !== 'undefined') {
        const role = currentUser.role ?? 'user';
        roleBadgeEl.textContent = (ROLE_ICONS[role] ?? '') + ' ' + (ROLE_LABELS[role] ?? role);
        roleBadgeEl.dataset.role = role;
        roleBadgeEl.style.display = '';
    }

    // Аватар + hero-фон
    const avatarEl = document.getElementById('user-avatar');
    const heroBg   = document.getElementById('pp-hero-bg');
    const avatarUrl = currentUser.avatar || 'images/default-avatar.png';
    if (avatarEl)  avatarEl.style.backgroundImage  = `url('${avatarUrl}')`;
    if (heroBg)    heroBg.style.backgroundImage    = `url('${avatarUrl}')`;

    // Рамка аватара / оформление профиля (магазин монеток).
    // skipCoverTheme: true — тему сайта переключит transitionToPage в момент показа
    // страницы, чтобы тема не менялась заранее на пустом экране.
    if (typeof ShopManager !== 'undefined' && ShopManager.isLoaded()) {
        ShopManager.applyEquippedVisuals({ skipCoverTheme: true });
    }

    // Заполняем имя артиста в формах загрузки
    document.querySelectorAll('.track-artist').forEach(el => { el.value = currentUser.username; });

    // Кнопки — клонируем перед навешиванием, чтобы не дублировать обработчики
    function rebindBtn(id, handler) {
        const el = document.getElementById(id);
        if (!el) return;
        const clone = el.cloneNode(true);
        el.parentNode.replaceChild(clone, el);
        clone.addEventListener('click', handler);
    }

    rebindBtn('save-profile-btn', handleSaveProfile);
    rebindBtn('logout-btn', () => {
        if (typeof logout === 'function') logout();
    });
    rebindBtn('open-video-upload-modal', openVideoUploadModal);

    // Превью при выборе аватара
    const avatarInputEl = document.getElementById('avatar-input');
    if (avatarInputEl) {
        const newInput = avatarInputEl.cloneNode(true);
        avatarInputEl.parentNode.replaceChild(newInput, avatarInputEl);
        newInput.addEventListener('change', async function(e) {
            const file = e.target.files[0];
            if (!file) return;
            let finalFile = file;
            try {
                if (typeof compressImageFile === 'function') {
                    finalFile = await compressImageFile(file, 2 * 1024 * 1024, 1600);
                }
            } catch (err) {
                console.error('Avatar compress error:', err);
                finalFile = file;
            }
            selectedAvatarFile = finalFile;
            const reader = new FileReader();
            reader.onload = ev => {
                const url = ev.target.result;
                const avEl = document.getElementById('user-avatar');
                const bgEl = document.getElementById('pp-hero-bg');
                if (avEl) {
                    avEl.style.backgroundImage = `url('${url}')`;
                    avEl.style.backgroundPosition = '50% 50%';
                    avEl.setAttribute('data-pos-x', 50);
                    avEl.setAttribute('data-pos-y', 50);
                    avEl.classList.add('has-image');
                    if (typeof initPreviewDrag === 'function') initPreviewDrag(avEl, newInput);
                }
                if (bgEl) bgEl.style.backgroundImage = `url('${url}')`;
            };
            reader.readAsDataURL(file);
        });
    }

    // Табы профиля
    initProfileTabs();

    // Не блокируем показ страницы ожиданием всех 10+ API-запросов:
    // шапка, аватар и вкладки уже готовы, а данные подгрузятся в фоне
    // (как на остальных страницах приложения).
    Promise.allSettled([
        loadProfileStats(currentUser),
        loadProfileReleases(currentUser),
        typeof loadProfileScheduled === 'function' ? loadProfileScheduled(currentUser) : Promise.resolve(),
        loadProfileLikedAlbums(currentUser),
        typeof loadProfilePlaylists === 'function' ? loadProfilePlaylists(currentUser) : Promise.resolve(),
        typeof loadProfileLikedPlaylists === 'function' ? loadProfileLikedPlaylists(currentUser).catch(() => {}) : Promise.resolve(),
        loadProfileAchievements(currentUser),
        loadProfileFeatAlbums(currentUser),
        typeof CoinsManager !== 'undefined'
            ? CoinsManager.refresh().then(() => CoinsManager.renderProfileWidget())
            : Promise.resolve()
    ]);
}

// ─── ТАБЫ ПРОФИЛЯ ───────────────────────────────────────────
function initProfileTabs() {
    const tabsBar = document.getElementById('pp-tabs');
    if (!tabsBar || tabsBar.dataset.bound) return;
    tabsBar.dataset.bound = '1';

    const STORAGE_KEY = 'pp-active-tab';
    const buttons = Array.from(tabsBar.querySelectorAll('.pp-tab'));
    const panels = Array.from(document.querySelectorAll('.pp-tab-panel'));

    // Мобильный селектор разделов со стрелками (как в уведомлениях).
    // На десктопе скрыт (CSS), на мобилке заменяет собой ряд вкладок.
    const selector = document.createElement('div');
    selector.className = 'pp-selector';
    selector.innerHTML =
        '<button type="button" class="pp-selector-arrow" data-dir="-1" aria-label="Предыдущий раздел"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg></button>' +
        '<div class="pp-selector-label"></div>' +
        '<button type="button" class="pp-selector-arrow" data-dir="1" aria-label="Следующий раздел"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg></button>';
    tabsBar.parentNode.insertBefore(selector, tabsBar.nextSibling);
    const selectorLabel = selector.querySelector('.pp-selector-label');

    function syncSelector() {
        const active = buttons.find(b => b.classList.contains('active'));
        if (active) selectorLabel.innerHTML = active.innerHTML;
    }

    selector.querySelectorAll('.pp-selector-arrow').forEach(a => {
        a.addEventListener('click', () => {
            const vis = buttons.filter(b => b.style.display !== 'none');
            if (!vis.length) return;
            let i = vis.findIndex(b => b.classList.contains('active'));
            if (i === -1) i = 0;
            // Клик по кнопке переиспользует её обработчик (activate + догрузка данных)
            vis[(i + Number(a.dataset.dir) + vis.length) % vis.length].click();
        });
    });

    function activate(tabId, save = true) {
        const btn = buttons.find(b => b.dataset.tab === tabId);
        // Не переключаемся на скрытую (недоступную) вкладку
        if (!btn || btn.style.display === 'none') return;

        // Видно ли название текущего блока (заголовок раздела) на текущем скролле.
        const bodyEl = tabsBar.closest('.pp-body');
        const navbar = document.querySelector('header.navbar');
        const offset = (navbar && getComputedStyle(navbar).display !== 'none') ? navbar.offsetHeight : 0;
        const curPanel = panels.find(p => p.classList.contains('active'));
        const heading = curPanel && curPanel.querySelector('.pp-section-header');
        const titleHidden = (heading || bodyEl).getBoundingClientRect().bottom <= offset;

        // На время смены фиксируем высоту тела: иначе страница схлопывается
        // и браузер сам резко обрезает скролл до нового низа («телепорт вверх»).
        const prevMin = bodyEl ? bodyEl.style.minHeight : '';
        if (save && bodyEl) bodyEl.style.minHeight = bodyEl.offsetHeight + 'px';

        buttons.forEach(b => b.classList.toggle('active', b.dataset.tab === tabId));
        panels.forEach(p => {
            const isActive = p.id === tabId;
            p.classList.toggle('active', isActive);
            p.style.display = isActive ? '' : 'none';
        });
        if (save) localStorage.setItem(STORAGE_KEY, tabId);
        syncSelector();

        if (save && bodyEl) {
            if (titleHidden) {
                // Название блока уехало за экран — плавно мотаем к верху блока.
                // Фиксацию высоты снимаем после прокрутки: мы уже наверху,
                // поэтому схлопывание страницы скролл не дёрнет.
                const release = () => { bodyEl.style.minHeight = prevMin; };
                requestAnimationFrame(() => {
                    const y = bodyEl.getBoundingClientRect().top + window.scrollY - offset - 10;
                    let done = false;
                    const finish = () => { if (!done) { done = true; release(); } };
                    window.addEventListener('scrollend', finish, { once: true });
                    setTimeout(finish, 900);
                    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
                });
            } else {
                // Название блока видно — скролл не трогаем.
                bodyEl.style.minHeight = prevMin;
            }
        }
    }

    buttons.forEach(btn => {
        btn.addEventListener('click', () => {
            activate(btn.dataset.tab);
            if (btn.dataset.tab === 'pp-tab-release-stats' && typeof initReleaseStatsTab === 'function') {
                initReleaseStatsTab();
            }
            if (btn.dataset.tab === 'pp-tab-game-stats') loadOwnGameStats();
        });
    });

    const saved = localStorage.getItem(STORAGE_KEY);
    activate(saved && buttons.some(b => b.dataset.tab === saved) ? saved : 'pp-tab-stats', false);
    if (saved === 'pp-tab-release-stats' && typeof initReleaseStatsTab === 'function') {
        initReleaseStatsTab();
    }
    if (saved === 'pp-tab-game-stats') loadOwnGameStats();
}

// Игровая статистика в своём профиле
function loadOwnGameStats() {
    let me = null;
    try { me = getCurrentUser(); } catch (e) {}
    if (me && me.id && window.GameStats) window.GameStats.load(me.id, 'pp-game-stats');
}

// ─── СТАТИСТИКА ────────────────────────────────────────────
async function loadProfileStats(currentUser) {
    const grid = document.getElementById('pp-stats-grid');
    if (!grid) return;

    // Блок «Любимые исполнители» живёт на той же вкладке — обновляем вместе со статистикой
    loadFavoriteArtists(currentUser);

    try {
        const res  = await fetch(`../api/get_profile_stats.php?user_id=${currentUser.id}`);
        const data = await res.json();
        if (!data.success) throw new Error(data.error);

        const hours   = Math.floor(data.total_seconds / 3600);
        const minutes = Math.floor((data.total_seconds % 3600) / 60);
        const timeStr = hours > 0
            ? `${hours}ч ${minutes}м`
            : `${minutes}м`;

        const stats = [
            { icon: ICO.headphones, value: fmtNum(data.tracks_listened), label: 'ТРЕКОВ ПРОСЛУШАНО',  sub: 'за всё время' },
            { icon: ICO.clock, value: timeStr,                      label: 'ВРЕМЯ ПРОСЛУШИВАНИЯ', sub: 'всего', big: true },
            { icon: ICO.star, value: fmtNum(data.ratings_count),   label: 'ОЦЕНЕНО ТРЕКОВ',      sub: `ср. ${data.avg_rating ? data.avg_rating.toFixed(1) : '—'}` },
            { icon: ICO.heart, value: fmtNum(data.favorites_count), label: 'ИЗБРАННОЕ',           sub: 'сохранено' },
            { icon: ICO.fire, value: data.streak_days,             label: 'ДНЕЙ ПОДРЯД',         sub: data.streak_days === 1 ? 'так держать!' : 'дней подряд', streakSaver: !!data.streak_saver },
            { icon: ICO.vinyl, value: fmtNum(data.own_albums),      label: 'МОИ РЕЛИЗЫ',          sub: `${fmtNum(data.own_tracks)} треков · ${fmtNum(data.total_own_plays)} прослушиваний` },
            ...(data.top_tag ? [{ icon: ICO.music, value: '#'+data.top_tag, label: 'ТОП ЖАНР', sub: 'слушаю чаще всего', big: true }] : []),
            ...(data.dislike_count > 0 ? [{ icon: ICO.x, value: fmtNum(data.dislike_count), label: 'ЗАБЛОКИРОВАНО', sub: 'треков скрыто' }] : []),
        ];

        grid.innerHTML = '';
        stats.forEach(s => {
            const card = document.createElement('div');
            card.className = 'pp-stat-card';
            card.innerHTML = `
                <div class="pp-stat-icon">${s.icon}</div>
                <div class="pp-stat-value${s.big?' big':''}">${s.value}</div>
                <div class="pp-stat-label">${s.label}</div>
                ${s.streakSaver ? '<div class="pp-stat-saver" title="Если пропустите день, стрик сохранится, а этот предмет потратится">🛡️ Сохранение стрика активно</div>' : ''}
            `;
            if (s.streakSaver) card.classList.add('pp-stat-card--saver');
            grid.appendChild(card);
        });

    } catch(e) {
        grid.innerHTML = '<div class="pp-empty">Не удалось загрузить статистику</div>';
    }
}

// ─── ЛЮБИМЫЕ ИСПОЛНИТЕЛИ (топ-5 за 30 дней по числу прослушанных треков) ───
function ppEsc(str) {
    return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function ppTracksWord(n) {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return 'трек';
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'трека';
    return 'треков';
}

async function loadFavoriteArtists(currentUser) {
    const list = document.getElementById('pp-fav-list');
    if (!list || !currentUser) return;

    try {
        const res  = await fetch(`../api/get_favorite_artists.php?user_id=${currentUser.id}`);
        const data = await res.json();
        if (!data.success) throw new Error(data.error);

        if (!data.artists.length) {
            list.innerHTML = '<div class="pp-empty">Пока нет прослушиваний за последние 30 дней</div>';
            return;
        }

        list.innerHTML = '';
        data.artists.forEach((a, i) => {
            const row = document.createElement('div');
            row.className = 'pp-fav-item' + (a.user_id ? ' clickable' : '');
            row.innerHTML = `
                <div class="pp-fav-rank">${i + 1}</div>
                <div class="pp-fav-avatar" style="background-image:url('${ppEsc(a.avatar)}')"></div>
                <div class="pp-fav-name">${ppEsc(a.artist)}</div>
                <div class="pp-fav-count"><b>${a.plays}</b> ${ppTracksWord(a.plays)}</div>
            `;
            if (a.user_id && typeof openUserProfile === 'function') {
                row.addEventListener('click', () => openUserProfile(a.user_id));
            }
            list.appendChild(row);
        });
    } catch (e) {
        list.innerHTML = '<div class="pp-empty">Не удалось загрузить любимых исполнителей</div>';
    }
}

function ppFormatReleaseDate(dateString) {
    if (!dateString) return '';
    if (dateString.match(/^\d{4}-\d{2}-\d{2}$/)) {
        return dateString;
    }
    try {
        const [year, month, day] = dateString.split('-');
        return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    } catch (e) {
        return dateString;
    }
}

function fmtNum(n) {
    n = parseInt(n) || 0;
    if (n >= 1000000) return (n/1000000).toFixed(1)+'M';
    if (n >= 1000)    return (n/1000).toFixed(1)+'K';
    return n.toString();
}

// ─── МОИ РЕЛИЗЫ ────────────────────────────────────────────
async function loadProfileReleases(currentUser) {
    const grid     = document.getElementById('pp-albums-grid');
    const noAlbums = document.getElementById('pp-no-albums');
    if (!grid) return;

    const uname = currentUser.username.toLowerCase();

    // Скрываем отдельную feat-секцию (больше не нужна)
    const featSection = document.getElementById('pp-feat-albums-section');
    if (featSection) featSection.style.display = 'none';

    // ── 1. Свои альбомы ────────────────────────────────────
    const filterOwn = (src) =>
        Object.values(src)
            .filter(a => a.artist && a.artist.toLowerCase() === uname);

    let ownAlbums = [];
    if (typeof albumsData !== 'undefined' && Object.keys(albumsData).length > 0) {
        ownAlbums = filterOwn(albumsData);
    }
    if (ownAlbums.length === 0) {
        try {
            const rawData = await fetchAlbumsFromAPI();
            ownAlbums = filterOwn(formatAlbumsData(rawData));
        } catch(e) {}
    }
    // Помечаем что это свои
    ownAlbums = ownAlbums.map(a => ({ ...a, _isFeat: false }));

    // ── 2. Фит-альбомы ─────────────────────────────────────
    let featAlbums = [];
    try {
        const res  = await fetch('../api/feat_invite.php?action=get_feat_albums', {
            method: 'POST',
            headers: {'Content-Type':'application/json'},
            body: JSON.stringify({user_id: currentUser.id})
        });
        const data = await res.json();
        if (data.success && Array.isArray(data.albums)) {
            // Убираем альбомы которые уже есть в своих (на случай пересечения)
            featAlbums = data.albums
                .filter(fa => !ownAlbums.some(oa => oa.id === fa.id))
                .map(a => ({ ...a, _isFeat: true }));
        }
    } catch(e) {}

    // ── 3. Объединяем и сортируем по id DESC (id растёт вместе с датой) ───
    const all = [...ownAlbums, ...featAlbums]
        .sort((a, b) => parseInt(b.id) - parseInt(a.id));

    grid.querySelectorAll('.pp-album-card').forEach(el => el.remove());

    if (all.length === 0) {
        if (noAlbums) noAlbums.style.display = 'block';
        return;
    }
    if (noAlbums) noAlbums.style.display = 'none';

    // ── 4. Рейтинги только для своих альбомов ─────────────
    let ratingsMap = {};
    try {
        const rd = await apiGetAlbumRatings();
        rd.forEach(a => { ratingsMap[a.id] = parseFloat(a.averageRating) || 0; });
    } catch(e) {}

    // ── 5. Рендерим ────────────────────────────────────────
    all.forEach(album => {
        const albumId = album.id;
        const card = document.createElement('div');
        card.className = 'pp-album-card';
        MusicAwards.mark(card, 'album', albumId);
        ReleaseThemes.mark(card, albumId);

        const dateText = ppFormatReleaseDate(album.release_date);

        if (album._isFeat) {
            card.innerHTML = `
                <div class="pp-album-cover" style="background-image:url('${album.cover || ''}')"></div>
                <div class="pp-album-info">
                    <div class="pp-album-title">${album.title}</div>
                    <div class="pp-album-meta">
                        <div class="pp-album-tracks" style="opacity:.6">feat. · ${album.artist}</div>
                    </div>
                    ${dateText ? `<div class="pp-album-date">${dateText}</div>` : ''}
                </div>
            `;
        } else {
            const trackCount  = album.tracks ? album.tracks.length : 0;
            const trackWord   = trackCount === 1 ? 'трек' : trackCount >= 2 && trackCount <= 4 ? 'трека' : 'треков';
            const rating      = ratingsMap[albumId] ?? 0;
            const ratingClass = rating > 0 ? getRatingClass(rating) : '';
            const ratingText  = rating > 0 ? rating.toFixed(1) : '—';
            const isLegendary = ratingClass === 'legendary-text';
            const glowClass   = isLegendary ? ' legendary-glow' : '';
            card.innerHTML = `
                <div class="pp-album-cover" style="background-image:url('${album.cover || ''}')"></div>
                <div class="pp-album-info">
                    <div class="pp-album-title">${album.title}</div>
                    <div class="pp-album-meta${glowClass}">
                        <div class="pp-album-tracks">${trackCount} ${trackWord}</div>
                        <div class="pp-album-rating ${ratingClass}${glowClass}">${ratingText}</div>
                    </div>
                    ${dateText ? `<div class="pp-album-date">${dateText}</div>` : ''}
                </div>
            `;
        }

        card.addEventListener('click', () => showAlbumDetail(albumId));
        grid.appendChild(card);
    });
}

// ─── ПОНРАВИВШИЕСЯ РЕЛИЗЫ ──────────────────────────────────
async function loadProfileLikedAlbums(currentUser) {
    const grid    = document.getElementById('pp-liked-albums-grid');
    const noAlbums = document.getElementById('pp-no-liked-albums');
    if (!grid) return;

    let likedAlbums = [];
    try {
        likedAlbums = await apiGetLikedAlbums(currentUser.id);
    } catch (e) {
        likedAlbums = [];
    }

    grid.querySelectorAll('.pp-album-card').forEach(el => el.remove());

    if (!likedAlbums || likedAlbums.length === 0) {
        if (noAlbums) noAlbums.style.display = 'block';
        return;
    }
    if (noAlbums) noAlbums.style.display = 'none';

    // Рейтинги для отображения (используем общий кеш, если доступен)
    let ratingsMap = {};
    try {
        const rd = await apiGetAlbumRatings();
        rd.forEach(a => { ratingsMap[a.id] = parseFloat(a.averageRating) || 0; });
    } catch (e) {}

    likedAlbums.forEach(album => {
        const albumId     = album.id;
        const trackCount  = album.trackCount || 0;
        const trackWord   = trackCount === 1 ? 'трек' : trackCount >= 2 && trackCount <= 4 ? 'трека' : 'треков';
        const rating      = ratingsMap[albumId] ?? 0;
        const ratingClass = rating > 0 ? getRatingClass(rating) : '';
        const ratingText  = rating > 0 ? rating.toFixed(1) : '—';
        const isLegendary = ratingClass === 'legendary-text';
        const glowClass   = isLegendary ? ' legendary-glow' : '';
        const dateText    = ppFormatReleaseDate(album.release_date);

        const card = document.createElement('div');
        card.className = 'pp-album-card';
        MusicAwards.mark(card, 'album', albumId);
        ReleaseThemes.mark(card, albumId);
        card.innerHTML = `
            <div class="pp-album-cover" style="background-image:url('${album.cover || ''}')"></div>
            <div class="pp-album-info">
                <div class="pp-album-title">${album.title}</div>
                <div class="pp-album-meta${glowClass}">
                    <div class="pp-album-tracks">${trackCount} ${trackWord}</div>
                    <div class="pp-album-rating ${ratingClass}${glowClass}">${ratingText}</div>
                </div>
                ${dateText ? `<div class="pp-album-date">${dateText}</div>` : ''}
            </div>
        `;

        card.addEventListener('click', () => showAlbumDetail(albumId));
        grid.appendChild(card);
    });
}

// ─── СОХРАНЕНИЕ ПРОФИЛЯ ────────────────────────────────────

// ─── СМЕНА ИМЕНИ ───────────────────────────────────────────
function startEditUsername() {
    const display = document.getElementById('profile-username');
    const input   = document.getElementById('pp-username-input');
    const editBtn = document.getElementById('pp-username-edit-btn');
    if (!display || !input) return;

    input.value = display.textContent.trim();
    display.closest('.pp-username-wrap').style.display = 'none';
    input.style.display = 'block';
    input.focus();
    input.select();

    // Меняем кнопку Save чтобы она тоже сохраняла имя
    const saveBtn = document.getElementById('save-profile-btn');
    if (saveBtn) saveBtn.setAttribute('data-saving-username', '1');
}

function cancelEditUsername() {
    const display = document.getElementById('profile-username');
    const input   = document.getElementById('pp-username-input');
    if (!display || !input) return;

    display.closest('.pp-username-wrap').style.display = '';
    input.style.display = 'none';

    const saveBtn = document.getElementById('save-profile-btn');
    if (saveBtn) saveBtn.removeAttribute('data-saving-username');
}

function handleUsernameKey(e) {
    if (e.key === 'Enter')  saveUsername();
    if (e.key === 'Escape') cancelEditUsername();
}

async function saveUsername() {
    const input = document.getElementById('pp-username-input');
    if (!input) return;

    const newName = input.value.trim();
    if (!newName) { cancelEditUsername(); return; }

    const currentUser = getCurrentUser();
    if (newName === currentUser.username) { cancelEditUsername(); return; }

    try {
        const data = await updateProfile(newName, null);
        if (data.success) {
            const updated = { ...currentUser, username: newName };
            setCurrentUser(updated);

            const display = document.getElementById('profile-username');
            if (display) display.textContent = newName;

            cancelEditUsername();
            EventBus.emit(EventBus.EVENTS.PROFILE_UPDATED, { user: updated });
        } else {
            showPlayNotification('Ошибка', data.message || 'Не удалось сохранить', 'error');
        }
    } catch(e) {
        showPlayNotification('Ошибка', e.message, 'error');
    }
}

async function handleSaveProfile() {
    // Если открыт редактор имени — сохраняем имя
    const saveBtn = document.getElementById('save-profile-btn');
    if (saveBtn && saveBtn.getAttribute('data-saving-username')) {
        await saveUsername();
        return;
    }
    if (!selectedAvatarFile) { return; }
    if (selectedAvatarFile.size > 2 * 1024 * 1024) { showPlayNotification('Файл слишком большой', 'Максимум 2 МБ', 'warning'); return; }
    try {
        const currentUser = getCurrentUser();
        const data = await apiUploadAvatar(selectedAvatarFile, currentUser.id);
        if (data.success) {
            const updated = { ...currentUser, avatar: data.avatarUrl };
            setCurrentUser(updated);
            selectedAvatarFile = null;
            // Обновляем hero-фон
            const heroBg = document.getElementById('pp-hero-bg');
            if (heroBg) heroBg.style.backgroundImage = `url('${data.avatarUrl}')`;
            showPlayNotification('Профиль сохранён', 'Аватар обновлён', 'success');
            EventBus.emit(EventBus.EVENTS.PROFILE_UPDATED, { user: updated });
        }
    } catch(e) {
        showPlayNotification('Ошибка', e.message, 'error');
    }
}

// ─── ОБНОВЛЕНИЕ СТАТИСТИКИ ПРОСЛУШИВАНИЯ ──────────────────
// Вызывается из player-core.js когда засчитывается прослушивание
async function trackListenedForStats(durationSeconds, addTrack = true) {
    const user = getCurrentUser();
    if (!user) return;
    const secs = Math.round(durationSeconds || 0);
    if (secs <= 0 && !addTrack) return;
    try {
        await fetch('../api/update_listen_stats.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                user_id:   user.id,
                seconds:   secs,
                add_track: addTrack ? 1 : 0
            })
        });
    } catch(e) {
    }
}

// Выход выполняется через logoutUser() в меню профиля; элемента #logout-btn в разметке нет.
// ─── ДОСТИЖЕНИЯ ────────────────────────────────────────────
// Ранги — от самых редких к самым простым. Блоки рендерятся именно в этом
// порядке, НО: если в блоке нет ни одной полученной ачивки, он опускается
// ниже всех блоков, где хотя бы одна ачивка открыта (см. groupAchievementsByRarity).
const RARITY_ORDER  = ['secret', 'legendary', 'gold', 'silver', 'bronze'];
const RARITY_LABELS = {
    secret:    'СЕКРЕТНЫЕ',
    legendary: 'ЛЕГЕНДАРНЫЕ',
    gold:      'ЗОЛОТО',
    silver:    'СЕРЕБРО',
    bronze:    'БРОНЗА',
};
function sortByRarity(list) {
    return [...list].sort((a, b) => RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity));
}
// Группирует список ачивок (может содержать и полученные, и заблокированные)
// в блоки по рангу. Внутри блока полученные идут раньше заблокированных.
// Сами блоки сортируются так: сначала те, где есть хотя бы одна полученная
// ачивка (в порядке secret→legendary→gold→silver→bronze), затем — пустые
// по открытиям блоки, в том же порядке рангов.
function groupAchievementsByRarity(achievements) {
    const byRarity = {};
    RARITY_ORDER.forEach(r => byRarity[r] = []);
    achievements.forEach(a => {
        const key = RARITY_ORDER.includes(a.rarity) ? a.rarity : 'bronze';
        byRarity[key].push(a);
    });

    const blocks = RARITY_ORDER
        .map(r => ({ rarity: r, items: byRarity[r] }))
        .filter(b => b.items.length > 0);

    blocks.forEach(b => {
        b.items = [...b.items].sort((x, y) => (y.earned ? 1 : 0) - (x.earned ? 1 : 0));
    });

    blocks.sort((a, b) => {
        const aHas = a.items.some(x => x.earned);
        const bHas = b.items.some(x => x.earned);
        if (aHas !== bHas) return aHas ? -1 : 1;
        return RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity);
    });

    return blocks;
}

function renderAchievementPages(gridId, pagesId, regular, awards = [], showLocked = false, secretTotal = null) {
    const grid = document.getElementById(gridId);
    const pages = document.getElementById(pagesId);
    if (!grid || !pages) return;
    const categories = [];
    if (awards.length) categories.push({ key: 'awards', label: 'НАГРАДЫ', items: awards });
    RARITY_ORDER.forEach(rarity => {
        const items = regular.filter(a => (RARITY_ORDER.includes(a.rarity) ? a.rarity : 'bronze') === rarity)
            .filter(a => showLocked || a.earned)
            .sort((a,b) => (b.earned ? 1 : 0) - (a.earned ? 1 : 0));
        if (items.length) categories.push({ key: rarity, label: RARITY_LABELS[rarity], items });
    });
    pages.innerHTML = '';
    grid.innerHTML = '';
    if (!categories.length) {
        grid.innerHTML = '<div class="pp-empty">Пока нет достижений — продолжай слушать!</div>';
        return;
    }
    const nav = document.createElement('div');
    nav.className = 'pp-ach-page-nav';
    categories.forEach((category, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'pp-ach-page-btn' + (index === 0 ? ' active' : '') + ' rarity-' + category.key;
        button.textContent = category.label;
        button.dataset.achKeys = category.items.map(a => a.key).join('|');
        button.addEventListener('click', () => {
            nav.querySelectorAll('.pp-ach-page-btn').forEach(b => b.classList.toggle('active', b === button));
            renderPage(category);
        });
        nav.appendChild(button);
    });
    pages.appendChild(nav);
    function renderPage(category) {
        grid.innerHTML = '';
        const count = category.items.filter(a => a.earned).length;
        const total = category.key === 'secret' && secretTotal !== null ? secretTotal : category.items.length;
        const heading = document.createElement('div');
        heading.className = 'pp-ach-page-heading';
        heading.textContent = `${category.label} · ${count}/${total}`;
        grid.appendChild(heading);
        category.items.forEach(a => grid.appendChild(buildAchCard(a, category.key === 'awards')));
    }
    renderPage(categories[0]);

    // Если из уведомления запрошено конкретное достижение — раскрываем его
    if (gridId === 'pp-ach-grid' && window._pendingAchievementKey) {
        const k = window._pendingAchievementKey;
        window._pendingAchievementKey = null;
        requestAnimationFrame(() => revealProfileAchievement(k));
    }
}

async function loadProfileAchievements(currentUser) {
    const grid = document.getElementById('pp-ach-grid');
    if (!grid) return;

    grid.innerHTML = '<div class="pp-stat-skeleton" style="height:80px;border-radius:16px;grid-column:1/-1"></div>';

    try {
        const res  = await fetch(`../api/get_achievements.php?user_id=${currentUser.id}`);
        const data = await res.json();
        if (!data.success) throw new Error(data.error);

        const earned  = data.achievements.filter(a => a.earned);
        const regular = data.achievements.filter(a => !a.is_award);
        const awards  = sortByRarity(earned.filter(a => a.is_award));
        renderAchievementPages('pp-ach-grid', 'pp-ach-pages', regular, awards, true, data.secret_total);

    } catch(e) {
        grid.innerHTML = '<div class="pp-empty">Не удалось загрузить достижения</div>';
    }
}

function getAchievementIcon(ach) {
    return metalAchievementIcon(ach.icon, ach.rarity);
}

function buildAchCard(ach, forceAward) {
    const isAward  = forceAward || ach.is_award;
    const isLocked = !ach.earned;

    const card = document.createElement('div');
    card.className = [
        'pp-ach-card',
        ach.rarity,
        isLocked  ? 'locked'   : '',
        isAward   ? 'is-award' : '',
        ach.hidden ? 'secret-hidden' : '',
    ].filter(Boolean).join(' ');

    const rarityLabel = { bronze:'Bronze', silver:'Silver', gold:'Gold', legendary:'Legendary', secret:'Secret' }[ach.rarity] || '';

    let dateStr = '';
    if (ach.earned_at) {
        const d = new Date(ach.earned_at);
        dateStr = `<div class="pp-ach-date">${d.toLocaleDateString('ru-RU', {day:'2-digit',month:'short',year:'numeric'})}</div>`;
    }

    if (isAward) {
        card.innerHTML = `
            <div class="pp-ach-icon">${uniquifySvgIds(getAchievementIcon(ach))}</div>
            <div class="pp-ach-body">
                <div class="pp-ach-rarity">${rarityLabel}</div>
                <div class="pp-ach-name">${ach.name}</div>
                <div class="pp-ach-desc">${ach.desc}</div>
                ${dateStr}
            </div>
        `;
    } else {
        card.innerHTML = `
            <div class="pp-ach-icon">${uniquifySvgIds(getAchievementIcon(ach))}</div>
            <div class="pp-ach-rarity">${rarityLabel}</div>
            <div class="pp-ach-name">${ach.name}</div>
            <div class="pp-ach-desc">${ach.desc}</div>
            ${dateStr}
        `;
    }

    // Тултип при наведении для заблокированных
    if (isLocked) card.title = `Заблокировано: ${ach.desc}`;

    // Кнопка «Забрать монеты» — только владельцу и только пока награда не забрана
    // (сервер сам решает: ach.claimable приходит true лишь для своего профиля)
    if (ach.claimable && ach.reward > 0 && !isLocked) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pp-ach-claim-btn';
        btn.innerHTML = `Забрать монеты <span class="pp-ach-claim-amount">+${ach.reward} 🪙</span>`;
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            claimAchievementReward(ach, btn);
        });
        (card.querySelector('.pp-ach-body') || card).appendChild(btn);
    }

    card.dataset.key = ach.key;
    return card;
}

// Раскрыть конкретное достижение в сетке профиля: переключить на его страницу
// (редкость) и подсветить карточку. Вызывается при переходе из уведомления.
function revealProfileAchievement(key) {
    if (!key) return;
    const pages = document.getElementById('pp-ach-pages');
    const grid = document.getElementById('pp-ach-grid');
    if (!pages || !grid) return;
    const btns = Array.from(pages.querySelectorAll('.pp-ach-page-btn'));
    const target = btns.find(b => b.dataset.achKeys && b.dataset.achKeys.split('|').includes(key));
    if (target) target.click();
    requestAnimationFrame(() => {
        const card = grid.querySelector('.pp-ach-card[data-key="' + (window.CSS && CSS.escape ? CSS.escape(key) : key) + '"]');
        if (!card) return;
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        card.classList.add('pp-ach-highlight');
        setTimeout(() => card.classList.remove('pp-ach-highlight'), 2200);
    });
}
window.revealProfileAchievement = revealProfileAchievement;

// Забрать монеты за достижение (начисляется один раз, после успеха кнопка исчезает)
async function claimAchievementReward(ach, btn) {
    const user = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
    if (!user || !user.id || btn.disabled) return;
    btn.disabled = true;
    btn.classList.add('is-loading');

    let data = null;
    try {
        const res = await fetch('../api/coins.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'claim_achievement', user_id: user.id, achievement_key: ach.key }),
        });
        data = await res.json();
    } catch (_) { data = null; }

    if (data && (data.success || data.error === 'already_claimed')) {
        btn.remove();
        ach.claimable = false;
        ach.claimed = true;
        if (window.CoinsManager && typeof CoinsManager.refresh === 'function') CoinsManager.refresh();
        if (data.success && typeof showPlayNotification === 'function') {
            try { showPlayNotification(`+${data.reward} монет`, ach.name, 'success'); } catch (_) {}
        }
    } else {
        btn.disabled = false;
        btn.classList.remove('is-loading');
        if (typeof showPlayNotification === 'function') {
            try { showPlayNotification('Не удалось забрать монеты', 'Попробуй ещё раз', 'error'); } catch (_) {}
        }
    }
}
// ─── FEAT-АЛЬБОМЫ В СВОЁМ ПРОФИЛЕ ─────────────────────────
// Фиты теперь загружаются и сортируются вместе со своими в loadProfileReleases
async function loadProfileFeatAlbums(_currentUser) { /* no-op */ }
async function shareOwnProfile() {
    const currentUser = getCurrentUser();
    if (!currentUser) return;

    const base = window.location.origin + window.location.pathname;
    const url = base + `#users?id=${currentUser.id}`;

    const btn = document.getElementById('pp-share-btn');
    const origHTML = btn ? btn.innerHTML : null;

    try {
        await navigator.clipboard.writeText(url);
    } catch {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.style.cssText = 'position:fixed;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
    }

    if (typeof showPlayNotification === 'function')
        showPlayNotification('Ссылка скопирована', currentUser.username, 'success');

    if (btn) {
        btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> СКОПИРОВАНО`;
        setTimeout(() => { btn.innerHTML = origHTML; }, 1500);
    }
}
window.shareOwnProfile = shareOwnProfile;

// ─── СТАТИСТИКА РЕЛИЗОВ ────────────────────────────────────
const _rsPeriods = { hours: 'all', likes: 'all', top_albums: 'all', top_tracks: 'all', top_listeners: '2w' };

function initReleaseStatsTab() {
    // getCurrentUser() каждый раз заново — раньше currentUser захватывался
    // в замыкании один-единственный раз при первой инициализации, и если
    // DOM вкладки пересоздавался (переход между профилями/повторный рендер
    // страницы в SPA), обработчики продолжали слать запросы со старыми
    // данными или вовсе переставали навешиваться на новые кнопки.
    const currentUser = getCurrentUser();
    if (!currentUser) return;

    document.querySelectorAll('#pp-tab-release-stats .rs-period-toggle').forEach(toggle => {
        const group = toggle.dataset.group;

        // Каждый переключатель навешивает обработчики один раз НА СЕБЯ
        // (а не глобально на весь таб), поэтому если этот конкретный набор
        // кнопок — новый DOM-узел (например, после пересоздания вкладки),
        // он всё равно получит рабочие слушатели.
        if (toggle.dataset.rsBound !== '1') {
            toggle.dataset.rsBound = '1';
            toggle.querySelectorAll('.rs-period-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    if (btn.classList.contains('active')) return;
                    toggle.querySelectorAll('.rs-period-btn').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    _rsPeriods[group] = btn.dataset.period;

                    const user = getCurrentUser();
                    if (!user) return;
                    if (group === 'hours') loadRsSummary(user, 'hours');
                    else if (group === 'likes') loadRsSummary(user, 'likes');
                    else loadRsChart(user, group);
                });
            });
        }

        // Свежий DOM-узел переключателя всегда рендерится с активной кнопкой
        // "за всё время" — синхронизируем внутреннее состояние периода с тем,
        // что реально показано на кнопках, иначе первая загрузка может уйти
        // с "чужим" периодом, оставшимся от предыдущего рендера вкладки.
        const activeBtn = toggle.querySelector('.rs-period-btn.active') || toggle.querySelector('.rs-period-btn');
        if (activeBtn) _rsPeriods[group] = activeBtn.dataset.period;
    });

    loadRsSummary(currentUser, 'hours');
    loadRsSummary(currentUser, 'likes');
    loadRsRecentRatings(currentUser);
    loadRsChart(currentUser, 'top_albums');
    loadRsChart(currentUser, 'top_tracks');
    loadRsChart(currentUser, 'top_listeners');
}

async function loadRsSummary(currentUser, which) {
    // hours и likes используют один и тот же action=summary, но со своим периодом переключателя
    const period = which === 'hours' ? _rsPeriods.hours : _rsPeriods.likes;
    try {
        const res = await fetch(`../api/get_release_stats.php?action=summary&user_id=${currentUser.id}&period=${period}`);
        const data = await res.json();
        if (!data.success) throw new Error(data.error);

        if (which === 'hours') {
            const hoursEl = document.getElementById('rs-hours-value');
            if (hoursEl) {
                const totalSec = data.total_seconds || 0;
                const h = Math.floor(totalSec / 3600);
                const m = Math.floor((totalSec % 3600) / 60);
                hoursEl.textContent = h > 0 ? `${h}ч ${m}м` : `${m}м`;
            }
        } else {
            const likesEl = document.getElementById('rs-likes-value');
            const dislikesEl = document.getElementById('rs-dislikes-value');
            if (likesEl) likesEl.textContent = fmtNum(data.likes_count);
            if (dislikesEl) dislikesEl.textContent = fmtNum(data.dislikes_count);
        }
    } catch (e) {
        if (which === 'hours') {
            const hoursEl = document.getElementById('rs-hours-value');
            if (hoursEl) hoursEl.textContent = '—';
        } else {
            const likesEl = document.getElementById('rs-likes-value');
            const dislikesEl = document.getElementById('rs-dislikes-value');
            if (likesEl) likesEl.textContent = '—';
            if (dislikesEl) dislikesEl.textContent = '—';
        }
    }
}

async function loadRsRecentRatings(currentUser) {
    const container = document.getElementById('rs-recent-ratings');
    if (!container) return;
    try {
        const res = await fetch(`../api/get_release_stats.php?action=summary&user_id=${currentUser.id}&period=all`);
        const data = await res.json();
        if (!data.success) throw new Error(data.error);

        const ratings = data.recent_ratings || [];
        if (ratings.length === 0) {
            container.innerHTML = '<div class="pp-empty">Пока нет оценок на ваши треки</div>';
            return;
        }

        container.innerHTML = '';
        ratings.forEach(r => {
            const item = document.createElement('div');
            item.className = 'rs-recent-item';
            MusicAwards.mark(item, 'track', r.track.id);
            const ratingClass = (typeof getRatingClass === 'function') ? getRatingClass(r.rating) : '';
            item.innerHTML = `
                <div class="rs-recent-cover" style="background-image:url('${r.track.cover}')"></div>
                <div class="rs-recent-info">
                    <div class="rs-recent-track">${r.track.title}</div>
                    <div class="rs-recent-user">${r.user.username}</div>
                </div>
                <div class="rs-recent-rating ${ratingClass}">${
                    (r.old_rating !== null && r.old_rating !== undefined)
                        ? `<span class="rs-recent-rating-old">${r.old_rating.toFixed(1)}</span><span class="rs-recent-rating-arrow">&#8594;</span><span class="rs-recent-rating-new">${r.rating.toFixed(1)}</span>`
                        : r.rating.toFixed(1)
                }</div>
                <div class="rs-recent-date">${rsTimeAgo(r.rated_at)}</div>
            `;
            container.appendChild(item);
        });
    } catch (e) {
        container.innerHTML = '<div class="pp-empty">Не удалось загрузить оценки</div>';
    }
}

async function loadRsChart(currentUser, action) {
    const container = document.getElementById(`rs-bars-${action}`);
    if (!container) return;
    const period = _rsPeriods[action];
    try {
        const res = await fetch(`../api/get_release_stats.php?action=${action}&user_id=${currentUser.id}&period=${period}&limit=10`);
        const data = await res.json();
        if (!data.success) throw new Error(data.error);

        const items = data.items || [];
        if (items.length === 0) {
            container.innerHTML = action === 'top_listeners'
                ? '<div class="pp-empty">Данные появятся по мере новых прослушиваний ваших треков</div>'
                : '<div class="pp-empty">Пока нет данных</div>';
            return;
        }

        const maxVal = Math.max(...items.map(i => i.value), 1);
        const isUsers = action === 'top_listeners';

        container.innerHTML = '';
        items.forEach((item, idx) => {
            const row = document.createElement('div');
            row.className = isUsers ? 'rs-bar-row nick-listener' : 'rs-bar-row';
            if (action === 'top_albums') ReleaseThemes.mark(row, item.id);
            if (!isUsers) MusicAwards.mark(row, action === 'top_albums' ? 'album' : 'track', item.id);
            const pct = Math.max(4, Math.round((item.value / maxVal) * 100));
            row.innerHTML = `
                <div class="rs-bar-rank">${idx + 1}</div>
                <div class="rs-bar-cover" style="background-image:url('${item.cover}');${isUsers ? 'border-radius:50%;' : ''}"></div>
                <div class="rs-bar-track">
                    <div class="rs-bar-label">${item.label}</div>
                    <div class="rs-bar-track-bg"><div class="rs-bar-fill" style="width:${pct}%"></div></div>
                </div>
                <div class="rs-bar-value">${fmtNum(item.value)}</div>
            `;
            container.appendChild(row);
        });
    } catch (e) {
        container.innerHTML = '<div class="pp-empty">Не удалось загрузить данные</div>';
    }
}

function rsTimeAgo(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr.replace(' ', 'T'));
    const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
    if (diffSec < 60) return 'только что';
    if (diffSec < 3600) return Math.floor(diffSec / 60) + ' мин назад';
    if (diffSec < 86400) return Math.floor(diffSec / 3600) + ' ч назад';
    if (diffSec < 86400 * 30) return Math.floor(diffSec / 86400) + ' дн назад';
    return d.toLocaleDateString('ru-RU');
}
window.initReleaseStatsTab = initReleaseStatsTab;
