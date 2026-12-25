/* ============================================================================
   Section: users catalog and public profiles
   ============================================================================ */

// Оформление «Архитектор легенд»: мини-поле Block Blast на фоне карточки.
// Фигуры падают в пустые клетки нижнего ряда, ряд замыкается, по нему проходит
// волна вспышки и он «взрывается» искрами — совсем как очистка линии в игре.
// Вся анимация — на CSS (см. css/cosmetics/cosmetics.css, блок BLOCK BLAST). Фаза цикла у каждой
// карточки случайная, поэтому карточки не мигают синхронно.
// Имя функции сохранено: её вызывают users.js, main-page.js и shop.js.
window.buildBlockBlastRainMarkup = window.buildBlockBlastRainMarkup || function () {
    const K = ['b', 'v', 'p', 'g', 'y', 'o', 'c'];
    const HEX = ['#4cc3ff', '#9b7bff', '#ff6fa8', '#4ade9c', '#ffc94d', '#ff8f5a', '#3dd6d0'];
    const CELLS = 48;
    // клетки-«пробелы», в которые падают фигуры (a/b/c — разные моменты посадки)
    const DROPS = { 2: 'a', 5: 'b', 8: 'c', 12: 'a', 16: 'b', 20: 'c', 25: 'a', 30: 'b', 35: 'c', 40: 'a', 44: 'b' };
    // второй ряд — остатки прошлых фигур: как и в игре, остаются на месте
    const STILL = [0, 1, 4, 5, 6, 10, 11, 12, 17, 18, 23, 24, 25, 29, 33, 34, 38, 39, 42, 43, 46, 47];

    let bottom = '', upper = '';
    for (let i = 0; i < CELLS; i++) {
        const d = DROPS[i];
        bottom += `<b class="bbx-c bbx-k-${K[(i * 2 + (i >> 2)) % K.length]}${d ? ` bbx-drop bbx-drop-${d}` : ''}" style="--i:${i}"></b>`;
        upper += STILL.includes(i)
            ? `<b class="bbx-c bbx-still bbx-k-${K[(i * 5 + 1) % K.length]}" style="--i:${i}"></b>`
            : '<b class="bbx-gap"></b>';
    }

    let sparks = '';
    for (let n = 0; n < 14; n++) {
        const x = 5 + n * 6.6 + Math.random() * 3;
        const dx = Math.round(Math.random() * 36 - 18);
        sparks += `<s class="bbx-spark" style="--x:${x.toFixed(1)}%;--sx:${(x / 100).toFixed(2)};--dx:${dx}px;--sc:${HEX[n % HEX.length]}"></s>`;
    }

    const tee = [[0, 0], [0, 1], [0, 2], [1, 1]]
        .map(([r, c]) => `<b class="bbx-c bbx-k-v" style="grid-row:${r + 1};grid-column:${c + 1}"></b>`).join('');
    const phase = (-Math.random() * 8).toFixed(2);

    return `<div class="bbx" aria-hidden="true" style="--ph:${phase}s">` +
        '<i class="bbx-aurora"></i><i class="bbx-grid"></i>' +
        `<div class="bbx-row bbx-row--upper">${upper}</div>` +
        `<div class="bbx-row bbx-row--clear">${bottom}</div>` +
        `<div class="bbx-piece">${tee}</div>` +
        `<div class="bbx-sparks">${sparks}</div>` +
        '<i class="bbx-sweep"></i><i class="bbx-rim"></i></div>';
};

// Карточки предпросмотра (настройки, магазин, бегущая лента) не пересоздаются, а лишь
// меняют CSS-класс скина. Этот наблюдатель сам вставляет/убирает слой анимации,
// когда у карточки появляется или исчезает класс artist-bg-blockblast_legend.
(function () {
    const CLS = 'artist-bg-blockblast_legend';
    function sync(el) {
        if (!window.buildBlockBlastRainMarkup) return;
        const host = el.querySelector(':scope > .user-card-inner') || el;
        const has = el.classList.contains(CLS);
        const layer = host.querySelector(':scope > .bbx');
        if (has && !layer) host.insertAdjacentHTML('afterbegin', window.buildBlockBlastRainMarkup());
        else if (!has) el.querySelectorAll(':scope > .bbx, :scope > .user-card-inner > .bbx').forEach(n => n.remove());
    }
    new MutationObserver(muts => {
        for (const m of muts) {
            const t = m.target;
            if (t.nodeType !== 1) continue;
            if ((m.oldValue || '').includes('blockblast_legend') || t.classList.contains(CLS)) sync(t);
        }
    }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
})();

/* ── Глобальная переменная: ID пользователя, открытого в модалке ── */
let currentOpenProfileUserId = null;
let currentOpenProfileUsername = null; // имя владельца открытого профиля — чтобы не дублировать его в фитах
let tracksSortMode = 'rating';
let tracksSortDropdownOpen = false;
let cachedUserTopTracks = [];

const tracksSortLabels = {
    rating: 'Рейтинг',
    plays:  'Прослушивания'
};
const tracksSortIcons = {
    rating: '<svg class="ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>',
    plays:  '<svg class="ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>'
};

function upFormatReleaseDate(dateString) {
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

function openUserProfile(userId) {
    navigateTo('users', { id: userId });
}

async function openArtistProfile(artistName) {
    const users = await getUsersData();
    const foundUser = users.find(u => u.username.toLowerCase() === artistName.toLowerCase());
    if (foundUser) {
        loadUserProfileModal(foundUser.id);
    } else {
        showPlayNotification("Профиль не найден", `Артист "${artistName}" не найден`, "warning");
    }
}

let allUsersCache = [];
let usersSortMode = 'rating';
let usersSortReversed = false;
let usersSortDropdownOpen = false;

const usersSortLabels = {
    rating: 'Рейтинг',
    tracks: 'Треки',
    plays: 'Прослушивания'
};
const usersSortIcons = {
    rating: '<svg class="ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>',
    tracks: '<svg class="ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
    plays: '<svg class="ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18v3h18v-3M12 3v13m0 0l-4-4m4 4l4-4"/></svg>'
};

function toggleUsersSortDropdown() {
    usersSortDropdownOpen = !usersSortDropdownOpen;
    const dd = document.getElementById('users-sort-dropdown');
    const btn = document.getElementById('users-sort-toggle-btn');
    if (dd) dd.classList.toggle('open', usersSortDropdownOpen);
    if (btn) btn.classList.toggle('open', usersSortDropdownOpen);
}

document.addEventListener('click', function(e) {
    const wrap = document.getElementById('users-sort-dropdown-wrap');
    if (wrap && !wrap.contains(e.target) && usersSortDropdownOpen) {
        usersSortDropdownOpen = false;
        document.getElementById('users-sort-dropdown')?.classList.remove('open');
        document.getElementById('users-sort-toggle-btn')?.classList.remove('open');
    }
});

document.addEventListener('DOMContentLoaded', function() {
    const btn = document.getElementById('users-sort-toggle-btn');
    if (btn) btn.addEventListener('click', function(e) {
        e.stopPropagation();
        toggleUsersSortDropdown();
    });
});

function setUsersSortDropdown(mode, clickedBtn) {
    usersSortMode = mode;
    const checkSvg = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="var(--bg-primary, #0a0a14)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>';
    document.querySelectorAll('#users-sort-dropdown .releases-sort-item[data-sort]').forEach(item => {
        const active = item.dataset.sort === mode;
        item.classList.toggle('active', active);
        const check = item.querySelector('.releases-sort-check');
        if (check) check.innerHTML = active ? checkSvg : '';
    });
    const label = document.getElementById('users-sort-label');
    if (label) label.innerHTML = (usersSortIcons[mode] || '') + ' ' + (usersSortLabels[mode] || mode);
    filterUsers();
}

function toggleUsersSortReverse() {
    usersSortReversed = !usersSortReversed;
    const toggle = document.getElementById('users-sort-reverse-toggle');
    if (toggle) toggle.classList.toggle('active', usersSortReversed);
    filterUsers();
}

function calcUserRating(u) {
    // Динамический коэффициент: старт 0.4, +0.01 за каждый трек, максимум 1
    const c = u.songs_count || 0;
    const mult = Math.min(1, 0.4 + 0.01 * c);
    return u.avg_rating * mult;
}

function getSortedUsers(users) {
    const sorted = [...users];
    if (usersSortMode === 'rating') {
        sorted.sort((a, b) => calcUserRating(b) - calcUserRating(a));
    } else if (usersSortMode === 'tracks') {
        sorted.sort((a, b) => b.songs_count - a.songs_count);
    } else if (usersSortMode === 'plays') {
        sorted.sort((a, b) => (b.total_plays || 0) - (a.total_plays || 0));
    }
    if (usersSortReversed) sorted.reverse();
    return sorted;
}

/* Топ-5 артистов всегда считается по рейтингу и не зависит
   от выбранной сортировки/поиска — это фиксированная витрина сверху. */
function getTop5Users() {
    return [...allUsersCache]
        .sort((a, b) => calcUserRating(b) - calcUserRating(a))
        .slice(0, 5);
}

/* Место каждого артиста в общем топе по рейтингу (не зависит от
   текущей сортировки/поиска на странице) — id пользователя -> место. */
function getUsersRankMap() {
    const map = new Map();
    [...allUsersCache]
        .sort((a, b) => calcUserRating(b) - calcUserRating(a))
        .forEach((u, i) => map.set(u.id, i + 1));
    return map;
}

function _ruPlural(n, one, few, many) {
    const abs = Math.abs(n) % 100;
    const mod = abs % 10;
    if (abs > 10 && abs < 20) return many;
    if (mod === 1) return one;
    if (mod >= 2 && mod <= 4) return few;
    return many;
}

async function loadUsers() {
    const container = document.getElementById('users-container');
    try {
        container.innerHTML = '<div class="loading">Загрузка артистов...</div>';
        const users = await apiGetUsers();
        allUsersCache = users;
        renderTop5Users();
        filterUsers();
    } catch (error) {
        container.innerHTML = '<div class="error-message">Не удалось загрузить список артистов</div>';
    }
}

/* Всегда показывает топ-5 артистов по рейтингу — не зависит от поиска и сортировки */
function renderTop5Users() {
    const container = document.getElementById('users-top5-container');
    if (!container) return;
    container.innerHTML = '';

    const top5 = getTop5Users();
    if (!top5.length) {
        container.innerHTML = '<div class="users-top5-empty">Нет артистов</div>';
        return;
    }

    top5.forEach((user, index) => {
        const rankNum = index + 1;
        const card = _buildUserCard(user, rankNum);
        card.classList.add('users-top5-card', `users-top5-card--${rankNum}`);
        container.appendChild(card);
    });
}

function filterUsers() {
    const input = document.getElementById('users-search');
    const info = document.getElementById('users-search-info');
    const top5Sec = document.getElementById('users-top5-section');
    const allDivider = document.getElementById('users-all-divider');
    const term = input ? input.value.toLowerCase().trim() : '';

    if (!term) {
        if (top5Sec) top5Sec.style.display = '';
        let list = allUsersCache;
        if (usersSortMode === 'rating') {
            const top5Ids = new Set(getTop5Users().map(u => u.id));
            list = allUsersCache.filter(u => !top5Ids.has(u.id));
        }
        const fullList = getSortedUsers(list);

        displayUsers(fullList, getUsersRankMap());
        if (allDivider) allDivider.style.display = fullList.length ? '' : 'none';
        if (info) info.textContent = '';
        return;
    }

    // При поиске скрываем подиум топ-5, чтобы сразу видеть результаты
    if (top5Sec) top5Sec.style.display = 'none';
    if (allDivider) allDivider.style.display = 'none';
    const filtered = allUsersCache.filter(u => u.username.toLowerCase().includes(term));
    displayUsers(getSortedUsers(filtered), getUsersRankMap());

    if (info) {
        if (filtered.length > 0) {
            info.textContent = `Найдено: ${filtered.length} ${_ruPlural(filtered.length, 'артист', 'артиста', 'артистов')}`;
        } else {
            info.textContent = `По запросу «${term}» никого не найдено`;
        }
    }
}

/* ── Открыть профиль как модалку поверх текущей страницы ── */
async function loadUserProfileModal(userId) {
    clearUserProfileUI();

    // Сохраняем скролл и фиксируем фон (как showAlbumDetail)
    const scrollY = window.scrollY;
    sessionStorage.setItem('userProfileScrollY', scrollY);
    document.body.style.position = 'fixed';
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = '100%';

    // Запоминаем страницу возврата
    const currentPage = typeof getCurrentPageId === 'function' ? getCurrentPageId() : null;
    if (currentPage && currentPage !== 'user-profile-page') {
        sessionStorage.setItem('userProfileReturnPage', currentPage);
    }

    // Обновляем URL
    if (typeof updateUrlWithParams === 'function') {
        updateUrlWithParams('users', { id: userId });
    }

    const modal = document.getElementById('user-profile-page');
    if (!modal) return;
    // Всегда поднимаем наверх при открытии — та же логика, что и в
    // showAlbumDetail (см. её комментарий): "уже открыт" не значит "уже
    // сверху", модалка могла быть перекрыта альбомом.
    modal.style.zIndex = (typeof nextAdpZIndex === 'function') ? nextAdpZIndex() : String(Date.now());
    modal.style.display = 'block';
    currentOpenProfileUserId = userId;
    setTimeout(() => {
        modal.classList.add('adp-open');
        if (typeof updateBottomMenuVisibility === 'function') updateBottomMenuVisibility();
    }, 10);

    // Кнопка назад
    const backBtn = document.getElementById('up-back-btn');
    if (backBtn) backBtn.onclick = () => closeUserProfile();

    // Табы профиля пользователя
    initUserProfileTabs();
    resetUserProfileTabs();
    if (window.GameStats) window.GameStats.reset('up-game-stats'); // не показываем статистику прошлого профиля

    await refreshOpenUserProfile(userId);
}

// Обновление карточек под открытым релизом без повторного перехода в профиль.
async function refreshOpenUserProfile(userId) {
    try {
        const userData = await apiGetUserProfile(userId);

        // На случай если бэкенд не кладёт feat-альбомы в ответ профиля — подгружаем отдельно
        try {
            const featRes = await fetch('../api/feat_invite.php?action=get_feat_albums', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: userId })
            });
            const featData = await featRes.json();
            if (featData.success && Array.isArray(featData.albums)) {
                const existingIds = new Set((userData.feat_albums || []).map(a => String(a.id)));
                const extraFeats = featData.albums.filter(a => !existingIds.has(String(a.id)));
                userData.feat_albums = [...(userData.feat_albums || []), ...extraFeats];
            }
        } catch (e) {}

        if (currentOpenProfileUserId != userId) return;
        displayUserProfile(userData);
        // Загружаем ачивки параллельно
        loadUserAchievements(userId);
    } catch (error) {
        showPlayNotification('Ошибка', 'Не удалось загрузить профиль: ' + error.message, 'error');
    }
}

// ─── ТАБЫ ПРОФИЛЯ ПОЛЬЗОВАТЕЛЯ ──────────────────────────────
function initUserProfileTabs() {
    const tabsBar = document.getElementById('up-tabs');
    if (!tabsBar || tabsBar.dataset.bound) return;
    tabsBar.dataset.bound = '1';

    const buttons = Array.from(tabsBar.querySelectorAll('.up-tab'));
    const panels = Array.from(document.querySelectorAll('#user-profile-page .up-tab-panel'));

    function activate(tabId) {
        const btn = buttons.find(b => b.dataset.tab === tabId);
        if (!btn || btn.style.display === 'none') return;

        buttons.forEach(b => b.classList.toggle('active', b.dataset.tab === tabId));
        panels.forEach(p => {
            const isActive = p.id === tabId;
            p.classList.toggle('active', isActive);
            p.style.display = isActive ? '' : 'none';
        });
    }

    buttons.forEach(btn => {
        btn.addEventListener('click', () => {
            activate(btn.dataset.tab);
            if (btn.dataset.tab === 'up-tab-game-stats' && window.GameStats) {
                window.GameStats.load(currentOpenProfileUserId, 'up-game-stats');
            }
        });
    });

    tabsBar._activateTab = activate;
}

function resetUserProfileTabs() {
    const tabsBar = document.getElementById('up-tabs');
    if (tabsBar && typeof tabsBar._activateTab === 'function') {
        tabsBar._activateTab('up-tab-tracks');
    }
}

async function loadUserAchievements(userId) {
    const grid = document.getElementById('up-ach-grid');
    if (!grid) return;

    grid.innerHTML = '<div class="pp-stat-skeleton" style="height:70px;border-radius:16px;grid-column:1/-1"></div>';

    try {
        let viewerId = 0;
        try { viewerId = getCurrentUser()?.id || 0; } catch (e) {}
        const res  = await fetch(`../api/get_achievements.php?user_id=${userId}&viewer_id=${viewerId}`);
        const data = await res.json();
        if (!data.success) throw new Error(data.error);

        const earned = data.achievements.filter(a => a.earned);
        const awards = sortByRarity(earned.filter(a => a.is_award));
        const achs = earned.filter(a => !a.is_award);
        renderAchievementPages('up-ach-grid', 'up-ach-pages', achs, awards, false, data.secret_total);

    } catch(e) {
        grid.innerHTML = '<div class="up-empty">Could not load achievements</div>';
    }
}

/* ── Закрыть модалку профиля (как closeAlbumDetail) ── */
function closeUserProfile() {
    currentOpenProfileUserId = null;
    const modal = document.getElementById('user-profile-page');
    if (!modal) return;
    modal.classList.remove('adp-open');
    modal.style.zIndex = '';  // сброс z-index
    if (typeof updateProfileCoverTheme === 'function') updateProfileCoverTheme();
    if (typeof updateBottomMenuVisibility === 'function') updateBottomMenuVisibility();
    const savedY = parseInt(sessionStorage.getItem('userProfileScrollY') || '0', 10);
    document.body.style.position = '';
    document.body.style.top = '';
    document.body.style.width = '';
    window.scrollTo({ top: savedY, behavior: 'instant' });

    setTimeout(() => {
        modal.style.display = 'none';
    }, 350);

    // Восстанавливаем URL
    const returnPage = sessionStorage.getItem('userProfileReturnPage');
    sessionStorage.removeItem('userProfileReturnPage');

    const pageToUrl = {
        'main-page':    'main',
        'albums-page':  'albums',
        'rating-page':  'rating',
        'rewards-page': 'rewards',
        'rate-page':    'rate',
        'profile-page': 'profile',
        'users-page':   'users',
        'videos-page':  'videos',
    };

    const urlPage = returnPage
        ? (pageToUrl[returnPage] || returnPage.replace('-page', ''))
        : 'users';

    if (typeof updateUrl === 'function') {
        updateUrl(urlPage);
    } else if (history.pushState) {
        history.pushState(null, null, `#${urlPage}`);
    }
}

function displayUserProfile(userData) {
    // --- Имя ---
    const usernameEl = document.getElementById('profile-user-username');
    if (usernameEl) usernameEl.textContent = userData.username;
    currentOpenProfileUsername = userData.username;

    // --- Кнопка «Написать» (только для чужих профилей) ---
    const chatBtn = document.getElementById('up-chat-btn');
    if (chatBtn) {
        if (currentUser && parseInt(userData.id) !== currentUser.id) {
            chatBtn.style.display = 'inline-flex';
            chatBtn.dataset.userId = userData.id;
        } else {
            chatBtn.style.display = 'none';
        }
    }

    // --- Аватар + размытый фон ---
    const avatarEl = document.getElementById('profile-user-avatar');
    const heroBg   = document.getElementById('up-hero-bg');

    const avatarUrl = userData.avatar || 'images/default-avatar.png';
    if (avatarEl) avatarEl.style.backgroundImage = `url('${avatarUrl}')`;
    if (heroBg)   heroBg.style.backgroundImage   = `url('${avatarUrl}')`;

    // --- Рамка аватара (из магазина монеток) ---
    if (typeof applyShopVisualsToProfileModal === 'function') {
        applyShopVisualsToProfileModal(userData);
    }


    // --- Статистика в adp-stats строке ---
    const avgRating = userData.avg_rating ? parseFloat(userData.avg_rating) : 0;
    const tracksCount  = userData.tracks_count  || 0;
    const ratingsCount = userData.ratings_count || 0;
    const totalPlays   = formatPlaysCount(userData.total_plays || 0);

    const tracksStat  = document.getElementById('user-tracks-stat');
    const playsStat   = document.getElementById('user-plays-stat');
    const avgStat     = document.getElementById('user-avg-rating-stat');
    const ratedStat   = document.getElementById('user-rated-stat');

    if (tracksStat)  tracksStat.textContent  = `${tracksCount} TRACKS`;
    if (playsStat)   playsStat.textContent   = `${totalPlays} PLAYS`;
    if (avgStat) {
        avgStat.innerHTML = `<svg class="ico" width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg> ${avgRating.toFixed(1)}/100`;
        avgStat.className = 'adp-stat adp-rating-stat ' + (avgRating ? getRatingClass(avgRating) : '');
    }
    if (ratedStat)   ratedStat.textContent   = `${ratingsCount} RATED`;

    // --- Скрытые поля для clearUserProfileUI ---
    const hiddenTracks  = document.getElementById('user-tracks-count');
    const hiddenPlays   = document.getElementById('user-total-plays');
    const hiddenAvg     = document.getElementById('user-avg-rating');
    const hiddenRatings = document.getElementById('user-ratings-count');
    if (hiddenTracks)  hiddenTracks.textContent  = tracksCount;
    if (hiddenPlays)   hiddenPlays.textContent   = totalPlays;
    if (hiddenAvg)     hiddenAvg.textContent     = avgRating.toFixed(1);
    if (hiddenRatings) hiddenRatings.textContent = ratingsCount;

    // --- Топ треков ---
    cachedUserTopTracks = userData.top_tracks || [];
    tracksSortMode = 'rating';
    renderUserTopTracks();

    // --- Релизы (свои + feat-альбомы в одном гриде) ---
    const albumsGrid  = document.getElementById('up-albums-grid');
    const noAlbumsMsg = document.getElementById('no-albums-message');
    albumsGrid.querySelectorAll('.up-album-card').forEach(el => el.remove());

    const allAlbums = [...(userData.albums || [])];
    const featAlbums = userData.feat_albums || [];

    // Feat-альбомы добавляем в общий список, помечаем флагом
    featAlbums.forEach(a => allAlbums.push({ ...a, is_feat: true }));

    // Сортируем всё вместе по id DESC (id растёт вместе с датой выхода)
    allAlbums.sort((a, b) => parseInt(b.id) - parseInt(a.id));

    if (allAlbums.length > 0) {
        if (noAlbumsMsg) noAlbumsMsg.style.display = 'none';
        allAlbums.forEach(album => {
            const card = document.createElement('div');
            card.className = 'up-album-card';
            MusicAwards.mark(card, 'album', album.id);
            ReleaseThemes.mark(card, album.id);
            const ratingClass = album.avg_rating > 0 ? getRatingClass(album.avg_rating) : '';
            const ratingText  = album.avg_rating > 0 ? album.avg_rating.toFixed(1) : '—';
            const isLegendary = ratingClass === 'legendary-text';
            const glowClass   = isLegendary ? ' legendary-glow' : '';
            // Для feat-альбомов показываем имя владельца вместо рейтинга
            const dateText = upFormatReleaseDate(album.release_date);
            const metaHtml = album.is_feat
                ? `<div class="up-album-tracks" style="opacity:.6">feat. · ${album.artist}</div>`
                : `<div class="up-album-tracks">${album.track_count} track${album.track_count !== 1 ? 's' : ''}</div>
                   <div class="up-album-rating ${ratingClass}${glowClass}">${ratingText}</div>`;
            card.innerHTML = `
                <div class="up-album-cover" style="background-image:url('${album.cover || ''}')"></div>
                <div class="up-album-info">
                    <div class="up-album-title">${album.title}</div>
                    <div class="up-album-meta${glowClass}">${metaHtml}</div>
                    ${dateText ? `<div class="up-album-date">${dateText}</div>` : ''}
                </div>
            `;
            card.addEventListener('click', () => showAlbumDetail(album.id));
            albumsGrid.appendChild(card);
        });
    } else {
        if (noAlbumsMsg) noAlbumsMsg.style.display = 'block';
    }

    // Скрываем отдельную feat-секцию (больше не нужна)
    const featAlbumsSection = document.getElementById('up-tab-feat');
    if (featAlbumsSection) featAlbumsSection.style.display = 'none';

    // --- Оценки ---
    const ratingsList  = document.getElementById('user-ratings-list');
    const noRatingsMsg = document.getElementById('no-ratings-message');
    ratingsList.querySelectorAll('.up-rating-row').forEach(el => el.remove());

    if (userData.ratings && userData.ratings.length > 0) {
        if (noRatingsMsg) noRatingsMsg.style.display = 'none';

        // id в истории относится к оценке. Для плеера, фитов и рамки нужен ID трека.
        const ratedTracks = userData.ratings.map(r => ({ ...r, id: r.track_id }));
        const displayedRatings = ratedTracks.slice(0, 10);
        displayedRatings.forEach(rating => {
            const row = document.createElement('div');
            row.className = 'up-rating-row';
            MusicAwards.mark(row, 'track', rating.id);
            row.innerHTML = `
                <div class="up-rating-cover" style="background-image:url('${rating.cover || ''}')"></div>
                <div class="up-rating-info">
                    <div class="up-rating-title">${rating.title || 'Unknown track'}</div>
                    <div class="up-rating-artist">${rating.artist || ''}</div>
                </div>
                <div class="up-rating-val ${getRatingClass(rating.rating)}">${
                    (rating.old_rating !== null && rating.old_rating !== undefined)
                        ? `<span class="up-rating-val-old">${parseFloat(rating.old_rating).toFixed(1)}</span><span class="up-rating-val-arrow">&#8594;</span><span class="up-rating-val-new">${parseFloat(rating.rating).toFixed(1)}</span>`
                        : parseFloat(rating.rating).toFixed(1)
                }</div>
            `;
            if (typeof enrichArtistEl === 'function') {
                enrichArtistEl(row.querySelector('.up-rating-artist'), rating.id, rating.artist);
            }
            row.addEventListener('click', () => {
                window.userProfileTrackList = ratedTracks;
                playTrackFromUserProfile(rating);
            });
            ratingsList.appendChild(row);
        });
    } else {
        if (noRatingsMsg) noRatingsMsg.style.display = 'block';
    }

    setTimeout(() => animateUserProfile(), 50);
}

/* Форматирование прослушиваний: 1200 → "1.2K" */
function formatPlaysCount(n) {
    n = parseInt(n) || 0;
    if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
    if (n >= 1000)    return (n / 1000).toFixed(1) + 'K';
    return n.toString();
}

// Lazy loader для users
let _usersProgressiveTimer = null;
const USERS_BATCH_SIZE = 20;
const USERS_INITIAL_COUNT = 10; // сколько карточек показывать сразу, до нажатия "Показать все"

function _buildUserCard(user, rank) {
    function calculateFinalRating(user) {
        // Динамический коэффициент: старт 0.4, +0.01 за каждый трек, максимум 1
        const c = user.songs_count || 0;
        const mult = Math.min(1, 0.4 + 0.01 * c);
        return user.avg_rating * mult;
    }
    function formatRegistrationDate(dateStr) {
        if (!dateStr) return '';
        try {
            const date = new Date(dateStr);
            const day = String(date.getDate()).padStart(2, '0');
            const month = String(date.getMonth() + 1).padStart(2, '0');
            const year = date.getFullYear();
            return `${day}.${month}.${year}`;
        } catch (e) { return ''; }
    }
    const finalRating = calculateFinalRating(user);
    const isMe = currentUser && currentUser.id == user.id;
    const ratingClass = typeof getRatingClass === 'function' ? getRatingClass(finalRating) : '';
    const regDate = formatRegistrationDate(user.created_at);
    const userCard = document.createElement('div');
    const frameClass = user.equipped_frame ? ` avatar-frame-${user.equipped_frame}` : '';
    const bgClass = (user.equipped_artist_bg ? ` artist-bg-${user.equipped_artist_bg}` : '');
    const isLuckySpark = user.equipped_artist_bg === 'lucky_spark';
    const safeAv = String(user.avatar || 'images/default-avatar.png').replace(/'/g, "%27");
    const absAv = /^(https?:|data:|\/)/i.test(safeAv) ? safeAv : '/' + safeAv;
    userCard.className = 'user-card' + (isMe ? ' user-card--me' : '') + bgClass;
    userCard.style.setProperty('--artist-av', `url('${absAv}')`);
    userCard.innerHTML = `
        <div class="user-card-ambient" aria-hidden="true"></div>
        <div class="user-card-inner">
            ${user.equipped_artist_bg === 'blockblast_legend' ? window.buildBlockBlastRainMarkup() : ''}
            ${isLuckySpark
                ? (typeof buildLuckySlotHTML === 'function' ? buildLuckySlotHTML(user.avatar, 46, 90, true, frameClass) : `<div class="user-cover-wrapper${frameClass}"><div class="user-avatar" style="background-image:url('${safeAv}')"></div></div>`)
                : `<div class="user-cover-wrapper${frameClass}">
                <div class="user-avatar" style="background-image:url('${safeAv}')"></div>
            </div>`}
            <div class="user-info">
                <div class="user-username gradient-text${typeof nickColorClasses === 'function' ? nickColorClasses(user.equipped_nick_color) : ''}">${user.username}</div>
                <div class="user-meta">
                    <span class="user-songs-count">${user.songs_count} ${_ruPlural(user.songs_count || 0, 'трек', 'трека', 'треков')}</span>
                    <span class="meta-separator">•</span>
                    <span class="user-rating-value ${ratingClass}">${finalRating.toFixed(1)}</span>
                </div>
                ${regDate ? `<div class="user-reg-date">с ${regDate}</div>` : ''}
            </div>
            ${isMe ? '<div class="user-card-me-badge">YOU</div>' : ''}
        </div>
    `;
    if (rank) {
        const badge = document.createElement('div');
        const rankModifier = rank <= 3 ? ` users-top5-badge--${rank}` : '';
        badge.className = `users-top5-badge${rankModifier}`;
        badge.innerHTML = rank === 1
            ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-label="1 место"><path d="M3 18h18v2H3v-2zm0-2L1 6l6 4 5-6 5 6 6-4-2 10H3z"/></svg>'
            : `<span>${rank}</span>`;
        userCard.querySelector('.user-card-inner')?.appendChild(badge);
    }

    userCard.addEventListener('pointermove', (e) => {
        if (document.documentElement.classList.contains('perf-mode') || e.pointerType === 'touch') return;
        const r = userCard.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width;
        const py = (e.clientY - r.top) / r.height;
        userCard.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
        userCard.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
        userCard.style.setProperty('--rx', `${((0.5 - py) * 9).toFixed(2)}deg`);
        userCard.style.setProperty('--ry', `${((px - 0.5) * 9).toFixed(2)}deg`);
    });
    userCard.addEventListener('pointerleave', () => {
        userCard.style.removeProperty('--rx');
        userCard.style.removeProperty('--ry');
    });

    userCard.addEventListener('click', () => openUserProfile(user.id));
    return userCard;
}

function displayUsers(users, rankMap) {
    const container = document.getElementById('users-container');
    container.innerHTML = '';

    // Отменяем предыдущую постепенную подгрузку, если она была запущена
    if (_usersProgressiveTimer) {
        clearTimeout(_usersProgressiveTimer);
        _usersProgressiveTimer = null;
    }

    if (!users.length) return;

    let rendered = 0;

    function renderBatch(count) {
        const batch = users.slice(rendered, rendered + count);
        batch.forEach(user => container.appendChild(_buildUserCard(user, rankMap ? rankMap.get(user.id) : null)));
        rendered += batch.length;
    }

    function attachShowAllButton() {
        const old = container.querySelector('.users-load-more-btn');
        if (old) old.remove();

        const showAllBtn = document.createElement('button');
        showAllBtn.className = 'users-load-more-btn';
        showAllBtn.innerHTML = `
            <svg class="users-load-more-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>
            <span class="users-load-more-text">Показать все <span class="users-load-more-count">${users.length - rendered}</span></span>
        `;
        showAllBtn.addEventListener('click', () => {
            showAllBtn.disabled = true;
            showAllBtn.classList.add('users-load-more-btn--loading');
            showAllBtn.innerHTML = `<span class="users-load-more-spinner"></span><span class="users-load-more-text">Загрузка...</span>`;
            // Постепенно подгружаем оставшиеся батчи с небольшой задержкой,
            // чтобы список наполнялся плавно, а не всей массой сразу
            function step() {
                renderBatch(USERS_BATCH_SIZE);
                if (rendered < users.length) {
                    _usersProgressiveTimer = setTimeout(step, 220);
                } else {
                    _usersProgressiveTimer = null;
                    showAllBtn.remove();
                }
            }
            step();
        });
        container.appendChild(showAllBtn);
    }

    // Изначально показываем только первые 10 карточек
    renderBatch(USERS_INITIAL_COUNT);
    if (rendered < users.length) {
        attachShowAllButton();
    }
}

function renderUserTopTracks() {
    const topContainer = document.getElementById('up-top-tracks');
    const noTracksMsg  = document.getElementById('no-tracks-message');
    if (!topContainer) return;
    topContainer.querySelectorAll('.up-track-row').forEach(el => el.remove());

    if (!cachedUserTopTracks || cachedUserTopTracks.length === 0) {
        if (noTracksMsg) noTracksMsg.style.display = 'block';
        return;
    }
    if (noTracksMsg) noTracksMsg.style.display = 'none';

    const sorted = [...cachedUserTopTracks].sort((a, b) => {
        if (tracksSortMode === 'plays') return (b.play_count || 0) - (a.play_count || 0);
        return (b.rating || 0) - (a.rating || 0);
    });

    const displayed = sorted.slice(0, 10);

    // Подгружаем фиты (если ещё не в кеше) и рендерим заново, когда они придут
    if (typeof seedFeatCache === 'function') seedFeatCache(displayed);
    if (typeof prefetchFeats === 'function') {
        const idsToLoad = displayed.map(t => t.id).filter(id => id && window.featCache && window.featCache[id] === undefined);
        if (idsToLoad.length) {
            prefetchFeats(idsToLoad).then(() => renderUserTopTracks());
        }
    }

    displayed.forEach((track, index) => {
        const posClass   = index === 0 ? 'gold' : index === 1 ? 'silver' : index === 2 ? 'bronze' : '';
        const plays      = track.play_count ? `${formatPlaysCount(track.play_count)} plays` : '';
        const ratingClass = getRatingClass(track.rating);
        const feats = (window.featCache && window.featCache[track.id]) || [];
        // Список фитов в кеше — это ВСЕ соавторы трека, кроме базового артиста,
        // и он общий (не зависит от того, чей профиль открыт). Поэтому нужно
        // собрать полный список "базовый артист + фиты" и убрать из него
        // именно того, чей профиль сейчас смотрим — тогда останутся
        // "остальные" исполнители независимо от того, кто из них base-artist.
        const allContributors = [track.artist, ...feats].filter(Boolean);
        const otherContributors = currentOpenProfileUsername
            ? allContributors.filter(name => name.toLowerCase() !== currentOpenProfileUsername.toLowerCase())
            : allContributors;
        const featLabel = otherContributors.length
            ? `<div class="up-track-feat" title="feat. ${otherContributors.join(', ')}">feat. ${otherContributors.join(', ')}</div>`
            : '';

        const row = document.createElement('div');
        row.className = 'up-track-row';
        MusicAwards.mark(row, 'track', track.id);
        row.innerHTML = `
            <div class="up-track-pos ${posClass}">${index + 1}</div>
            <div class="up-track-cover" style="background-image:url('${track.cover || ''}')"></div>
            <div class="up-track-info">
                <div class="up-track-title" title="${track.title}">${track.title}</div>
                ${featLabel}
                <div class="up-track-album">${track.album_title || ''}</div>
            </div>
            ${plays ? `<div class="up-track-plays">${plays}</div>` : ''}
            <div class="up-track-rating ${ratingClass}">${track.rating.toFixed(1)}</div>
        `;
        row.addEventListener('click', () => {
            window.userProfileTrackList = cachedUserTopTracks;
            playTrackFromUserProfile(track);
        });
        if (typeof attachTrackMenuButton === 'function') {
            attachTrackMenuButton(row, track, {
                play: () => {
                    window.userProfileTrackList = cachedUserTopTracks;
                    playTrackFromUserProfile(track);
                }
            });
        }
        topContainer.appendChild(row);
    });
}

function toggleTracksSortDropdown() {
    const btn      = document.getElementById('tracks-sort-toggle-btn');
    const dropdown = document.getElementById('tracks-sort-dropdown');
    if (!btn || !dropdown) return;
    tracksSortDropdownOpen = !tracksSortDropdownOpen;
    btn.classList.toggle('open', tracksSortDropdownOpen);
    dropdown.classList.toggle('open', tracksSortDropdownOpen);
}

function setTracksSortDropdown(mode, el) {
    tracksSortMode = mode;
    tracksSortDropdownOpen = false;

    const btn      = document.getElementById('tracks-sort-toggle-btn');
    const dropdown = document.getElementById('tracks-sort-dropdown');
    const label    = document.getElementById('tracks-sort-label');
    if (btn)      btn.classList.remove('open');
    if (dropdown) dropdown.classList.remove('open');
    if (label)    label.innerHTML = `${tracksSortIcons[mode]} ${tracksSortLabels[mode]}`;

    dropdown.querySelectorAll('.releases-sort-item').forEach(item => {
        const isActive = item.dataset.sort === mode;
        item.classList.toggle('active', isActive);
        const check = item.querySelector('.releases-sort-check');
        if (check) check.innerHTML = isActive
            ? '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="var(--bg-primary, #0a0a14)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>'
            : '';
    });

    renderUserTopTracks();
}

// Закрывать дропдаун при клике вне него
document.addEventListener('click', (e) => {
    const wrap = document.getElementById('tracks-sort-dropdown-wrap');
    if (tracksSortDropdownOpen && wrap && !wrap.contains(e.target)) {
        tracksSortDropdownOpen = false;
        const btn      = document.getElementById('tracks-sort-toggle-btn');
        const dropdown = document.getElementById('tracks-sort-dropdown');
        if (btn)      btn.classList.remove('open');
        if (dropdown) dropdown.classList.remove('open');
    }
});

function clearUserProfileUI() {

    const avatarEl = document.getElementById('profile-user-avatar');
    if (avatarEl) avatarEl.style.backgroundImage = 'none';

    const heroBg = document.getElementById('up-hero-bg');
    if (heroBg) heroBg.style.backgroundImage = 'none';


    const usernameEl = document.getElementById('profile-user-username');
    if (usernameEl) usernameEl.textContent = '';
    currentOpenProfileUsername = null;

    // Очищаем adp-stats строку
    ['user-tracks-stat','user-plays-stat','user-avg-rating-stat','user-rated-stat'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.textContent = '';
    });

    // Очищаем скрытые поля
    const hiddenIds = ['user-tracks-count','user-total-plays','user-avg-rating','user-ratings-count'];
    hiddenIds.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.textContent = '0';
    });

    const topTracks = document.getElementById('up-top-tracks');
    if (topTracks) topTracks.querySelectorAll('.up-track-row').forEach(el => el.remove());

    const albumsGrid = document.getElementById('up-albums-grid');
    if (albumsGrid) albumsGrid.querySelectorAll('.up-album-card').forEach(el => el.remove());

    // Скрываем feat-секцию и очищаем грид
    const featGrid = document.getElementById('up-feat-albums-grid');
    if (featGrid) featGrid.querySelectorAll('.up-album-card').forEach(el => el.remove());
    const featSection = document.getElementById('up-tab-feat');
    if (featSection) featSection.style.display = 'none';

    const ratingsList = document.getElementById('user-ratings-list');
    if (ratingsList) ratingsList.querySelectorAll('.up-rating-row').forEach(el => el.remove());

    const ids = ['no-tracks-message','no-ratings-message','no-albums-message'];
    ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });

    // Очищаем ачивки
    const achGrid = document.getElementById('up-ach-grid');
    if (achGrid) achGrid.innerHTML = '';
}

// Открыть чат с пользователем из его профиля
function startChatWithProfileUser() {
    const chatBtn = document.getElementById('up-chat-btn');
    if (!chatBtn || !chatBtn.dataset.userId) return;
    const userId = parseInt(chatBtn.dataset.userId);
    if (!userId || !currentUser) return;

    closeUserProfile();
    if (typeof startChatWithUser === 'function') {
        startChatWithUser(userId);
    }
}
async function shareUserProfile() {
    const userId = currentOpenProfileUserId;
    if (!userId) {
        if (typeof showPlayNotification === 'function')
            showPlayNotification('Ошибка', 'Профиль не открыт', 'error');
        return;
    }

    const base = window.location.origin + window.location.pathname;
    const url = base + `#users?id=${userId}`;

    const btn = document.getElementById('up-share-btn');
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

    const usernameEl = document.getElementById('profile-user-username');
    const username = usernameEl ? usernameEl.textContent : 'Пользователь';
    if (typeof showPlayNotification === 'function')
        showPlayNotification('Ссылка скопирована', username, 'success');

    if (btn) {
        btn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
        setTimeout(() => { btn.innerHTML = origHTML; }, 1500);
    }
}
window.shareUserProfile = shareUserProfile;
