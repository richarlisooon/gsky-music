/* ============================================================================
   Section: routing, history and page navigation
   ============================================================================ */

// ── Общий z-index счётчик для модалок альбома и профиля пользователя ────────
// Обе модалки (album-detail-page, user-profile-page) при КАЖДОМ открытии
// (в т.ч. повторном, если модалка была открыта, но перекрыта другой —
// например альбом -> профиль -> снова тот же альбом) получают z-index через
// этот монотонно растущий счётчик. Последняя открытая модалка гарантированно
// оказывается сверху, независимо от того, что было открыто раньше.
let adpStackCounter = 2000;
function nextAdpZIndex() {
    return String(++adpStackCounter);
}

// ── Запуск трека по URL-параметру track=<id> ─────────────────────────────────
// Ищет трек в albumsData, открывает альбом если нужно, запускает воспроизведение.
// context: 'album' | 'user-profile' | 'rating' — откуда открыли
async function playTrackFromUrl(trackId, context) {
    if (!trackId) return;
    trackId = parseInt(trackId);

    // Для контекста rating — ищем в topTracks, которые уже загружены на странице
    if (context === 'rating') {
        const ratingTrack = (window.topTracks || []).find(t => parseInt(t.id) === trackId)
            || (window.popularTracks || []).find(t => parseInt(t.id) === trackId);
        if (ratingTrack && typeof playTrackWithContext === 'function') {
            await playTrackWithContext(ratingTrack, 'rating');
        }
        return;
    }

    if (!albumsData) return;

    // Ищем трек во всех альбомах
    let foundTrack = null;
    let foundAlbumId = null;
    for (const [albumId, album] of Object.entries(albumsData)) {
        const t = (album.tracks || []).find(t => parseInt(t.id) === trackId);
        if (t) { foundTrack = t; foundAlbumId = albumId; break; }
    }
    if (!foundTrack) return;

    // Для контекста album — устанавливаем currentAlbumId
    if (context === 'album') {
        if (typeof currentAlbumId !== 'undefined') window.currentAlbumId = foundAlbumId;
    }

    if (typeof playTrackWithContext === 'function') {
        await playTrackWithContext(foundTrack, context || 'album');
    }
}

// Функция для получения видимой страницы
function getVisiblePage() {
    const pages = [
        'main-page', 'albums-page', 'album-detail-page', 'rating-page',
        'rewards-page', 'rate-page', 'login-page', 'register-page',
        'profile-page', 'users-page', 'user-profile-page', 'videos-page', 'chat-page', 'settings-page',
        'minigames-page', 'shop-page', 'premia-page'
    ];

    for (const pageId of pages) {
        const page = document.getElementById(pageId);
        if (page && page.style.display !== 'none' &&
            page.style.visibility !== 'hidden' &&
            window.getComputedStyle(page).display !== 'none') {
            return page;
        }
    }

    const oldMain = document.querySelector('.main');
    if (oldMain && oldMain.style.display !== 'none' &&
        oldMain.style.visibility !== 'hidden' &&
        window.getComputedStyle(oldMain).display !== 'none') {
        return oldMain;
    }

    return null;
}

function _syncActiveMenuItems(pageId) {
    // Профиль — подсвечиваем кнопку профиля в обоих меню
    const effectivePage = (pageId === 'profile') ? 'profile' : pageId;
    sessionStorage.setItem('activeNavPage', effectivePage);
    if (typeof setActiveNav === 'function') setActiveNav(effectivePage);
    if (typeof setBottomMenuActive === 'function') setBottomMenuActive(effectivePage);
}

// Разметка и скрипты тяжёлых страниц загружаются только перед первым открытием.
// Promise кэшируется: повторный или одновременный переход не дублирует DOM/запросы.
const _lazyPageResourceCache = Object.create(null);
const _lazyScriptCache = Object.create(null);
const _lazyPageResources = {
    minigames: {
        templateId: 'minigames-page',
        scripts: ['js/pages/games.js?v=award-rim-1', 'js/pages/royale.js?v=4'],
        afterLoad() {
            if (window._pendingMainGame && typeof setupMinigamesMainPageHook === 'function') {
                setupMinigamesMainPageHook();
            }
        }
    },
    profile: { templateId: 'profile-page' },
    rate: { templateId: 'rate-page' },
    rewards: { templateId: 'rewards-page' },
    chat: { templateId: 'chat-page' },
    settings: { scripts: ['js/pages/settings.js?v=merge-1'] },
    shop: { scripts: ['js/pages/settings.js?v=merge-1', 'js/pages/shop-page.js?v=shop-redesign-2'] },
    premia: { scripts: ['js/pages/premia.js?v=release-looks-1'] }
};

function _loadPageScript(src, pageId) {
    if (_lazyScriptCache[src]) return _lazyScriptCache[src];
    const promise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.async = false;
        script.dataset.pageResource = pageId;
        script.onload = () => resolve();
        script.onerror = () => {
            script.remove();
            reject(new Error(`Не удалось загрузить ${src}`));
        };
        document.body.appendChild(script);
    }).catch(error => {
        delete _lazyScriptCache[src];
        throw error;
    });
    _lazyScriptCache[src] = promise;
    return promise;
}

function ensurePageResources(pageId) {
    const config = _lazyPageResources[pageId];
    if (!config) return Promise.resolve();
    if (_lazyPageResourceCache[pageId]) return _lazyPageResourceCache[pageId];

    const promise = (async () => {
        if (config.templateId && !document.getElementById(config.templateId)) {
            const template = document.querySelector(`[data-page-template="${config.templateId}"]`);
            if (!template) throw new Error(`Не найден шаблон ${config.templateId}`);
            template.parentNode.insertBefore(template.content.cloneNode(true), template);
        }
        for (const src of config.scripts || []) {
            await _loadPageScript(src, pageId);
        }
        if (typeof config.afterLoad === 'function') config.afterLoad();
    })().catch(error => {
        delete _lazyPageResourceCache[pageId];
        throw error;
    });

    _lazyPageResourceCache[pageId] = promise;
    return promise;
}

function readPageHash() {
    const hash = window.location.hash.substring(1);
    if (!PREMIA_TAB_ENABLED && hash.split('?')[0] === 'premia') {
        history.replaceState(history.state, '', '#main');
        return 'main';
    }
    return hash;
}

async function transitionToPage(pageId, params = null) {
    if (isTransitioning) return;

    // Чужой пользователь не должен открыть «Премию» прямой ссылкой #premia
    if (pageId === 'premia' && !canSeePremia()) pageId = 'main';

    // Если уже на этой странице — ничего не делаем
    const currentPage = getVisiblePage();
    const resolvedTargetId = (pageId === 'main' || pageId === 'main-page') ? 'main-page' : pageId + '-page';
    if (currentPage && currentPage.id === resolvedTargetId && !params) {
        return;
    }
        

    isTransitioning = true;
    window._isTransitioning = true;

    const isMainPage = pageId === 'main' || pageId === 'main-page';
    const isAlbumDetail = pageId === 'albums' && params && params.id;
    const isUserProfile = pageId === 'users' && params && params.id;

    // Если открываем модалку (альбом или профиль) — не скрываем текущую страницу
    if (!isAlbumDetail && !isUserProfile && currentPage && currentPage.id !== resolvedTargetId) {
        // Сохраняем позицию скролла текущей страницы перед уходом
        const currentPageId = currentPage.id;
        const savedScroll = window.scrollY;
        if (currentPageId) {
            sessionStorage.setItem('scrollY_' + currentPageId, String(savedScroll));
        }

        // Фиксируем body чтобы браузер не прыгал в начало при position:absolute
        // (та же техника что и у модалок альбома/профиля)
        // На мобильных НЕ фиксируем body — это делает его containing block для
        // position:fixed элементов (нижнее меню, футер) и они пропадают на 250мс.
        // На мобильных скролл при переходе всегда сбрасывается в 0, прыжка нет.
        const isMobileTransition = window.innerWidth <= 768;
        if (!isMobileTransition) {
            document.body.style.top = `-${savedScroll}px`;
            document.body.style.position = 'fixed';
            document.body.style.width = '100%';
            document.body.style.overflow = 'hidden';
        }

        currentPage.classList.add('page-transition-out');
        await sleep(220);

        // Снимаем фиксацию body — скролл вернётся к 0 (новая страница)
        if (!isMobileTransition) {
            document.body.style.position = '';
            document.body.style.top = '';
            document.body.style.width = '';
            document.body.style.overflow = '';
        }
        window.scrollTo(0, 0);

        // visibility+absolute вместо display:none — браузер не сбрасывает скролл страницы
        currentPage.style.visibility = 'hidden';
        currentPage.style.position = 'absolute';
        currentPage.style.pointerEvents = 'none';
        currentPage.classList.remove('page-transition-out');
    }

    // Профиль пользователя — модалка поверх, обрабатываем как album-detail
    if (isUserProfile) {
        setTimeout(() => {
            if (typeof loadUserProfileModal === 'function') {
                loadUserProfileModal(params.id);
            }
        }, 50);
        if (typeof updateProfileCoverTheme === 'function') updateProfileCoverTheme();
        isTransitioning = false; window._isTransitioning = false;
        return;
    }

    // Детали альбома — модалка поверх, обрабатываем отдельно
    if (isAlbumDetail) {
        const albumsPage = document.getElementById('albums-page');
        if (albumsPage && albumsPage.style.display === 'none') {
            albumsPage.style.display = 'block';
        }

        if (albumsData && albumsData[params.id]) {
            showAlbumDetail(params.id);
        } else {
            // Ждём события готовности данных вместо polling
            const onLoaded = () => {
                if (albumsData && albumsData[params.id]) {
                    showAlbumDetail(params.id);
                }
            };
            if (typeof EventBus !== 'undefined') {
                EventBus.on('albums:loaded', onLoaded);
                // Страховочный таймаут 5с
                setTimeout(() => EventBus.off('albums:loaded', onLoaded), 5000);
            }
        }

        if (typeof updateProfileCoverTheme === 'function') updateProfileCoverTheme();
        isTransitioning = false; window._isTransitioning = false;
        return;
    }

    try {
        await ensurePageResources(pageId);
    } catch (error) {
        console.error(`[Navigation] ${pageId}:`, error);
        if (currentPage) {
            currentPage.style.visibility = '';
            currentPage.style.position = '';
            currentPage.style.pointerEvents = '';
        }
        isTransitioning = false;
        window._isTransitioning = false;
        return;
    }

    let targetPageId;
    let targetPage;

    if (pageId === 'main' || pageId === 'main-page') {
        targetPageId = 'main-page';
        targetPage = document.getElementById('main-page');
        if (!targetPage) targetPage = document.querySelector('.main');
    } else {
        targetPageId = pageId + '-page';
        targetPage = document.getElementById(targetPageId);
    }

    if (targetPage) {
        document.querySelectorAll('[id$="-page"]').forEach(p => {
            if (p !== targetPage) p.style.display = 'none';
        });

        // Грузим данные пока страница невидима — появится уже готовой
        targetPage.style.display = 'block';
        targetPage.style.visibility = 'hidden';
        document.body.classList.toggle('chat-active', targetPageId === 'chat-page');
    }

    await loadPageData(pageId, params);

    // Данные загружены — показываем страницу, скрываем старую окончательно
    if (targetPage) {
        // Теперь скролл уже 0 (новая страница показана), можно финально скрыть старую
        if (currentPage && currentPage !== targetPage) {
            currentPage.style.visibility = '';
            currentPage.style.position = '';
            currentPage.style.pointerEvents = '';
            currentPage.style.display = 'none';
            // Сбрасываем флаг чтобы при следующем входе данные обновились
            if (currentPage.id === 'rating-page' && typeof ratingPageLoaded !== 'undefined') {
                ratingPageLoaded = false;
            }
        }
        targetPage.classList.add('page-transition');
        animatePageContent(targetPage);

        // Снимаем visibility ПОСЛЕ добавления класса анимации,
        // чтобы браузер не рендерил страницу без анимации ни на один кадр.
        // Тему профиля переключаем в этом же кадре, чтобы она не менялась заранее на пустом экране.
        requestAnimationFrame(() => {
            targetPage.style.visibility = '';
            if (typeof updateProfileCoverTheme === 'function') updateProfileCoverTheme();
        });

        const transitionDuration = targetPage.id === 'profile-page' ? 820
            : (targetPage.id === 'main-page' ? 650 : 700);
        setTimeout(() => targetPage.classList.remove('page-transition'), transitionDuration);
    }

    if (params) {
        updateUrlWithParams(pageId, params);
    } else {
        updateUrl(pageId);
    }

    // Обновляем активный пункт в верхнем и нижнем меню
    _syncActiveMenuItems(pageId);

    isTransitioning = false; window._isTransitioning = false;

    if (window._pendingScrollRestore != null && pageId === 'albums') {
        const y = window._pendingScrollRestore;
        window._pendingScrollRestore = null;
        if (y > 0) window.scrollTo({ top: y, behavior: 'instant' });
    } else if (window._restoreScrollFor) {
        const targetId = window._restoreScrollFor;
        window._restoreScrollFor = null;
        const savedY = parseInt(sessionStorage.getItem('scrollY_' + targetId) || '0', 10);
        if (savedY > 0) window.scrollTo({ top: savedY, behavior: 'instant' });
    }
    // Если targetPage не было (например, fallback) — всё равно обновим тему профиля
    if (!targetPage && typeof updateProfileCoverTheme === 'function') updateProfileCoverTheme();
}


function updateUrl(page, params) {
    let hash = '#' + page;
    if (params) {
        hash += '?' + new URLSearchParams(params).toString();
    }

    if (window.location.hash !== hash) {
        if (history.pushState) {
            history.pushState(null, null, hash);
        } else {
            window.location.hash = hash;
        }
    }
}

// Функция обновления URL с параметрами
function updateUrlWithParams(page, params) {
    let hash = '#' + page;
    if (params) {
        hash += '?' + new URLSearchParams(params).toString();
    }

    if (window.location.hash !== hash) {
        if (history.pushState) {
            history.pushState(null, null, hash);
        } else {
            window.location.hash = hash;
        }
    }
}
window.addEventListener('popstate', function(event) {
    const hash = readPageHash();

    // Если модалка деталей альбома открыта и URL уже НЕ указывает на альбом с id —
    // просто закрываем модалку, страница под ней уже на месте
    const albumModal = document.getElementById('album-detail-page');
    if (albumModal && albumModal.classList.contains('adp-open')) {
        const [pg, qs] = (hash || '').split('?');
        const pr = qs ? Object.fromEntries(new URLSearchParams(qs)) : null;
        const isStillAlbumDetail = pg === 'albums' && pr && pr.id;
        if (!isStillAlbumDetail) {
            // Закрываем модалку без повторного updateUrl (URL уже откатился popstate'ом)
            albumModal.classList.remove('adp-open');
            albumModal.style.zIndex = '';
            if (typeof setCoverThemeSource === 'function') setCoverThemeSource('album', null);
            const savedY = parseInt(sessionStorage.getItem('albumDetailScrollY') || '0', 10);
            document.body.style.position = '';
            document.body.style.top = '';
            document.body.style.width = '';
            window.scrollTo({ top: savedY, behavior: 'instant' });
            setTimeout(() => { albumModal.style.display = 'none'; }, 350);
            sessionStorage.removeItem('albumDetailOverUserProfile');
            sessionStorage.removeItem('albumDetailReturnPage');
            return;
        }
    }

    // Если модалка профиля пользователя открыта и URL уже НЕ указывает на users?id —
    // просто закрываем модалку
    const userModal = document.getElementById('user-profile-page');
    if (userModal && userModal.classList.contains('adp-open')) {
        const [pg, qs] = (hash || '').split('?');
        const pr = qs ? Object.fromEntries(new URLSearchParams(qs)) : null;
        const isStillUserProfile = pg === 'users' && pr && pr.id;
        if (!isStillUserProfile) {
            currentOpenProfileUserId = null;
            userModal.classList.remove('adp-open');
            userModal.style.zIndex = '';
            if (typeof updateProfileCoverTheme === 'function') updateProfileCoverTheme();
            const savedY = parseInt(sessionStorage.getItem('userProfileScrollY') || '0', 10);
            document.body.style.position = '';
            document.body.style.top = '';
            document.body.style.width = '';
            window.scrollTo({ top: savedY, behavior: 'instant' });
            setTimeout(() => { userModal.style.display = 'none'; }, 350);
            sessionStorage.removeItem('userProfileReturnPage');
            return;
        }
    }

    if (hash) {
        const [page, queryString] = hash.split('?');
        const params = queryString ? Object.fromEntries(new URLSearchParams(queryString)) : null;
        
        if (page === 'users' && params && params.id) {
            // Убеждаемся что users-page видна под модалкой
            const usersPage = document.getElementById('users-page');
            if (usersPage && usersPage.style.display === 'none') {
                usersPage.style.display = 'block';
                if (typeof loadUsers === 'function') loadUsers();
            }
            if (typeof loadUserProfileModal === 'function') {
                loadUserProfileModal(params.id);
            }
            if (params.track) {
                playTrackFromUrl(params.track, 'user-profile');
            }
        } else {
            transitionToPage(page, params);
            if (page === 'albums' && params && params.id && params.track) {
                // Ждём пока альбом откроется, потом запускаем трек
                setTimeout(() => playTrackFromUrl(params.track, 'album'), 600);
            } else if (params && params.track && typeof playTrackFromUrl === 'function') {
                // Для всех остальных страниц (rating, main и т.д.)
                const trackContext = page === 'rating' ? 'rating' : 'album';
                setTimeout(() => playTrackFromUrl(params.track, trackContext), 700);
            }
        }
    } else {
        // Пустой хэш возникает когда браузер обрабатывает href="#" на nav-ссылках.
        // Если уже на какой-то странице — не делаем ничего.
        if (!getVisiblePage()) {
            transitionToPage('main');
        }
    }
});

function getCurrentPageId() {
    const pages = [
        'albums-page', 'album-detail-page', 'rating-page', 'rewards-page',
        'rate-page', 'login-page', 'register-page', 'profile-page',
        'users-page', 'user-profile-page', 'videos-page', 'chat-page',
        'minigames-page', 'shop-page', 'premia-page', 'main-page'
    ];

    for (let pageId of pages) {
        const page = document.getElementById(pageId);
        if (page && page.style.display !== 'none' &&
            window.getComputedStyle(page).display !== 'none') {
            return pageId;
        }
    }

    // Проверяем старую главную страницу
    const oldMain = document.querySelector('.main');
    if (oldMain && oldMain.style.display !== 'none' &&
        window.getComputedStyle(oldMain).display !== 'none') {
        return 'main-page';
    }

    return null;
}
function navigateTo(page, params = null) {

    // Убираем плавающую кнопку превью магазина при уходе со страницы магазина
    if (page !== 'shop') document.getElementById('shop-preview-toggle-btn')?.remove();
    // То же для плавающей кнопки превью на странице настроек
    if (page !== 'settings') document.getElementById('settings-preview-toggle-btn')?.remove();

    const isAlbumDetail = page === 'albums' && params && params.id;
    const isUserProfile = page === 'users' && params && params.id;
    const currentPage = getCurrentPageId();
    const resolvedTargetId = (page === 'main' || page === 'main-page') ? 'main-page' : page + '-page';

    // Уже на этой странице — только синхронизируем URL и меню, не делаем переход
    if (!isAlbumDetail && !isUserProfile && currentPage && currentPage === resolvedTargetId && !params) {
        updateUrl(page);
        _syncActiveMenuItems(page);
        return;
    }

    if (!isAlbumDetail && currentPage &&
        currentPage !== page + '-page' &&
        currentPage !== 'main-page' &&
        currentPage !== 'login-page' &&
        currentPage !== 'register-page') {
        if (currentPage === 'user-profile-page' && page === 'users' && params && params.id) {
            // не добавляем
        } else {
            addToHistory(currentPage);
        }
    }

    // Не закрываем модалки если открываем детали альбома или профиль пользователя
    if (!isAlbumDetail && !isUserProfile && typeof closeAllModals === 'function') {
        closeAllModals();
    }

    transitionToPage(page, params);
}

async function loadPageData(pageId, params) {
    switch(pageId) {
        case 'main':
            if (typeof updateMainGamesSection === 'function') updateMainGamesSection();
            await Promise.allSettled([
                loadTop5Songs(),
                loadTop5Albums(),
                loadTop5Users(),
                (typeof loadRecentRatings === 'function' ? loadRecentRatings() : Promise.resolve()),
                (typeof loadRecentAchievements === 'function' ? loadRecentAchievements() : Promise.resolve()),
                (typeof loadSharedPlaylists === 'function' ? loadSharedPlaylists() : Promise.resolve())
            ]);
            // Hero обновляем после того как чарты уже расширили страницу
            if (typeof updateLastRelease === 'function') setTimeout(() => updateLastRelease(), 150);
            break;
        case 'albums':
            // Перезагружаем альбомы при каждом переходе на страницу
            if (typeof loadAlbumsData === 'function') {
                await loadAlbumsData();
            }
            break;
        case 'rating':
            if (typeof showRatingPage === 'function') await showRatingPage();
            if (params && params.track && typeof playTrackFromUrl === 'function') {
                // showRatingPage уже загрузил треки — запускаем сразу
                playTrackFromUrl(params.track, 'rating');
            }
            break;
        case 'rewards':
            // Если есть функция загрузки наград — вызываем
            if (typeof loadRewards === 'function') loadRewards();
            else if (typeof initRewardsPage === 'function') initRewardsPage();
            break;
        case 'profile':
            if (!currentUser) {
                navigateTo('login');
                return;
            }
            // Полная перезагрузка данных профиля при каждом посещении
            if (typeof initProfilePage === 'function') await initProfilePage();
            break;
        case 'rate':
            if (!currentUser) {
                navigateTo('login');
                return;
            }
            if (typeof initRatePage === 'function') initRatePage();
            break;
        case 'users':
            if (!(params && params.id)) {
                if (typeof loadUsers === 'function') loadUsers();
            }
            break;
        case 'videos':
            if (typeof loadVideos === 'function') loadVideos();
            break;
        case 'chat':
            if (!currentUser) {
                navigateTo('login');
                return;
            }
            if (typeof initChatPage === 'function') await initChatPage();
            break;
        case 'login':
            if (typeof initLoginPage === 'function') initLoginPage();
            break;
        case 'register':
            if (typeof initRegisterPage === 'function') initRegisterPage();
            break;
        case 'settings':
            if (typeof window.openSettingsPage === 'function') window.openSettingsPage();
            break;
        case 'minigames':
            if (!currentUser) { navigateTo('login'); return; }
            if (typeof initMinigamesPage === 'function') initMinigamesPage();
            break;
        case 'premia':
            if (typeof window.openPremiaPage === 'function') await window.openPremiaPage();
            break;
        case 'shop':
            if (!currentUser) { navigateTo('login'); return; }
            if (typeof window.openShopPage === 'function') window.openShopPage();
            break;
    }
}

/* ============================================================================
   Section: header, profile menu and global UI listeners
   ============================================================================ */

function updateHeader() {
    const userProfile = document.getElementById('user-profile');
    const loginLink = document.getElementById('login-link');
    const rateLink = document.getElementById('rate-link');
    const profileLink = document.getElementById('profile-link');
    const registerLink = document.getElementById('register-link');
    const headerUsername = document.getElementById('header-username');


    if (currentUser) {
        if (userProfile) userProfile.style.display = 'flex';
        if (loginLink) loginLink.style.display = 'none';
        if (profileLink) profileLink.style.display = 'none'; // скрыт — используем новый дропдаун
        if (registerLink) registerLink.style.display = 'none';
        if (headerUsername) headerUsername.textContent = currentUser.username;
        // Показываем новый profile dropdown
        const profileWrap = document.getElementById('navbar-profile-wrap');
        if (profileWrap) profileWrap.style.display = '';
        const profileNameEl = document.getElementById('navbar-profile-name');
        if (profileNameEl) profileNameEl.textContent = currentUser.username || 'PROFILE';
        const nppName = document.getElementById('npp-name');
        if (nppName) nppName.textContent = currentUser.username || 'Username';
        const nppAvatar = document.getElementById('npp-avatar');
        if (nppAvatar) {
            const avatarUrl = currentUser.avatar || 'images/default-avatar.png';
            nppAvatar.innerHTML = `<img src="${avatarUrl}" alt="">`;
        }
        const navAvatar = document.getElementById('navbar-profile-avatar');
        if (navAvatar) {
            if (currentUser.avatar) {
                navAvatar.innerHTML = `<img src="${currentUser.avatar}" alt="">`;
            } else {
                navAvatar.textContent = (currentUser.username || 'U').charAt(0).toUpperCase();
            }
        }
        // Скрываем старые монетки и кнопку настроек (они теперь в дропдауне)
        const coinsWrap = document.getElementById('navbar-coins-wrap');
        if (coinsWrap) coinsWrap.style.display = 'none';
        const settingsBtn = document.getElementById('navbar-settings-btn');
        if (settingsBtn) settingsBtn.style.display = 'none';
        // Показываем кнопку чата и ссылку в навбаре
        const chatBtn = document.getElementById('chat-floating-btn');
        if (!chatBtn && typeof createFloatingChatButton === 'function') createFloatingChatButton();
        else if (chatBtn) chatBtn.style.display = 'flex';
        const chatNavLink = document.getElementById('nav-chat-link');
        if (chatNavLink) chatNavLink.style.display = 'flex';
        const uploadNavBtn = document.getElementById('open-upload-modal');
        if (uploadNavBtn) uploadNavBtn.style.setProperty('display', 'flex', 'important');
        const mgNavLink = document.getElementById('nav-minigames-link');
        if (mgNavLink) mgNavLink.style.display = 'flex';
    } else {
        if (userProfile) userProfile.style.display = 'none';
        if (loginLink) loginLink.style.display = 'block';
        if (rateLink) rateLink.style.display = 'none';
        if (profileLink) profileLink.style.display = 'none';
        if (registerLink) registerLink.style.display = 'block';
        if (headerUsername) headerUsername.textContent = '';
        // Скрываем новый profile dropdown
        const profileWrap = document.getElementById('navbar-profile-wrap');
        if (profileWrap) profileWrap.style.display = 'none';
        // Скрываем кнопку чата, ссылку в навбаре и закрываем мини-чат
        const chatBtn = document.getElementById('chat-floating-btn');
        if (chatBtn) chatBtn.style.display = 'none';
        const chatNavLink = document.getElementById('nav-chat-link');
        if (chatNavLink) chatNavLink.style.display = 'none';
        const uploadNavBtn = document.getElementById('open-upload-modal');
        if (uploadNavBtn) uploadNavBtn.style.setProperty('display', 'none', 'important');
        const mgNavLink = document.getElementById('nav-minigames-link');
        if (mgNavLink) mgNavLink.style.display = 'none';
        const miniChat = document.getElementById('chat-mini-window');
        if (miniChat) miniChat.remove();
    }

    // Обновляем мобильное меню и видимость элементов
    if (typeof updateAuthMenuItems === 'function') {
        updateAuthMenuItems();
    }
    if (typeof updateBottomMenuVisibility === 'function') {
        updateBottomMenuVisibility();
    }
}

// ========== ЕДИНЫЙ ОБРАБОТЧИК DOMContentLoaded ==========
document.addEventListener('DOMContentLoaded', async function() {

    // Применяем тему сразу, до рендера, чтобы не было "мигания"
    if (typeof initCustomization === 'function') {
        initCustomization();
    }

    // Показываем прелоадер
    showPreloader();

    // Загружаем сохраненную историю
    loadHistory();

    // 1. Базовая инициализация
    initPlayerControls();
    initRateTrackModal();
    updateVolumeFill();
    updateHeader();

    // 2. Восстановление состояния
    loadSelectedTagsFromStorage();

    // 3. Получаем целевую страницу из hash (единственное место чтения хэша)
    const hash = readPageHash();
    let targetPage = 'main';
    let targetParams = null;

    if (hash) {
        const [page, queryString] = hash.split('?');
        targetPage = page;
        targetParams = queryString ? Object.fromEntries(new URLSearchParams(queryString)) : null;
    }

    // 4. Проверка авторизации
    await checkAuth();

    // 5. Загрузка данных
    const albumsLoaded = await loadAlbumsData();

    if (albumsLoaded && typeof saveMasterOrder === 'function') {
        saveMasterOrder();
    } else if (albumsLoaded) {
        if (typeof masterAlbumsOrder !== 'undefined' && Object.keys(allAlbumsData).length > 0) {
            masterAlbumsOrder = Object.keys(allAlbumsData);
        }
    }

    if (albumsLoaded) {
        await Promise.allSettled([
            loadTop5Albums(),
            loadTop5Songs(),
            loadTop5Users(),
            (typeof loadRecentRatings === 'function' ? loadRecentRatings() : Promise.resolve()),
            (typeof loadRecentAchievements === 'function' ? loadRecentAchievements() : Promise.resolve()),
            (typeof loadSharedPlaylists === 'function' ? loadSharedPlaylists() : Promise.resolve())
        ]);

        await restorePlayerState();

        // Предзагрузка нормализации из БД для всех треков одним запросом
        if (typeof window.prefetchNormalizationBatch === 'function') {
            const allTracks = Object.values(albumsData || {})
                .flatMap(album => album.tracks || []);
            window.prefetchNormalizationBatch(allTracks).catch(() => {});
        }
    }

    // 6. Показываем целевую страницу
    if (targetPage === 'users' && targetParams && targetParams.id) {
        // Показываем users-page под модалкой и грузим список
        const usersPage = document.getElementById('users-page');
        if (usersPage) usersPage.style.display = 'block';
        if (typeof loadUsers === 'function') loadUsers();
        if (typeof addToHistory === 'function') addToHistory('users-page');
        // Открываем профиль как модалку поверх
        if (typeof loadUserProfileModal === 'function') {
            loadUserProfileModal(targetParams.id);
        }
        // Если в URL есть track= — запускаем его
        if (targetParams.track && typeof playTrackFromUrl === 'function') {
            setTimeout(() => playTrackFromUrl(targetParams.track, 'user-profile'), 800);
        }
    } else if (targetPage !== 'main') {
        await transitionToPage(targetPage, targetParams);

        if (typeof addToHistory === 'function') {
            addToHistory(targetPage + '-page');
        }

        if (targetPage === 'albums' && targetParams && targetParams.id) {
            if (albumsData && albumsData[targetParams.id]) {
                showAlbumDetail(targetParams.id);
            } else {
                const albumId = targetParams.id;
                const onLoaded = () => {
                    if (albumsData && albumsData[albumId]) showAlbumDetail(albumId);
                };
                if (typeof EventBus !== 'undefined') {
                    EventBus.on('albums:loaded', onLoaded);
                    setTimeout(() => EventBus.off('albums:loaded', onLoaded), 5000);
                }
            }
            // Если в URL есть track= — запускаем его после открытия альбома
            if (targetParams && targetParams.track && typeof playTrackFromUrl === 'function') {
                setTimeout(() => playTrackFromUrl(targetParams.track, 'album'), 900);
            }
        } else if (targetParams && targetParams.track && typeof playTrackFromUrl === 'function') {
            // Для всех остальных страниц (rating, rate, profile и т.д.) — запускаем трек
            const trackContext = targetPage === 'rating' ? 'rating' : 'album';
            setTimeout(() => playTrackFromUrl(targetParams.track, trackContext), 900);
        }
    } else {
        await transitionToPage('main', targetParams);
        // Если на главной странице есть track= в URL — запускаем его
        if (targetParams && targetParams.track && typeof playTrackFromUrl === 'function') {
            setTimeout(() => playTrackFromUrl(targetParams.track, 'album'), 900);
        }
    }

    // 7. Скрываем прелоадер после загрузки
    hidePreloader();

    // 8. Анимации и UI-полировка
    setTimeout(() => {
        initScrollAnimations();

        const visiblePage = getVisiblePage();
        if (visiblePage) {
            animatePageContent(visiblePage);
        }

        document.querySelectorAll('button:not(.volume-control button):not(.navbar-actions-cell button):not(.navbar-profile-btn):not(#gsky26button)').forEach(btn => {
            btn.classList.add('color-transition', 'hover-lift');
        });

        const smartPlayerCard = document.querySelector('.smart-player-card');
        if (smartPlayerCard) {
            smartPlayerCard.classList.add('smart-player-glow');
            // Анимация запустится через setPlayingAnimations() при событии play
            smartPlayerCard.style.animationPlayState = 'paused';
        }

        const equalizer = document.querySelector('.equalizer');
        if (equalizer) {
            equalizer.classList.add('equalizer-animate');
            equalizer.style.animationPlayState = 'paused';
        }
    }, 100);

    // 9. Media Session
    initMediaSession();

    // 10. Floating chat button
    if (typeof createFloatingChatButton === 'function') {
        createFloatingChatButton();
    }

    // Глобальный SSE для уведомлений чата — запускаем независимо от страницы
    if (currentUser && typeof connectSSE === 'function') {
        connectSSE();
    }

    // 11. Предзагрузка данных
    setTimeout(() => {
        preloadTrackRatings();
    }, 2000);
    // Если смарт-режим был активен — грузим треки сразу, не через 2с
    if (localStorage.getItem('smartModeWasActive') === '1') {
        loadAllTracksWithTags();
    } else {
        setTimeout(() => { loadAllTracksWithTags(); }, 2000);
    }

    // 11. Свайп-контроль
    setTimeout(initSwipeControls, 500);
    setTimeout(initMobileProgressFill, 600);

    // 12. Умный плеер
    setTimeout(() => {
        addSmartModeToggle();
    }, 2000);

    // 13. Обработка модальных окон для скрытия нижнего меню
    setupModalListeners();
    _updateWaveButtonState()

    // Восстанавливаем активный пункт меню после полной инициализации
    // ВАЖНО: таймаут должен быть > 500мс (createBottomMobileMenu setTimeout),
    // иначе setBottomMenuActive вызывается до того как меню создано.
    setTimeout(() => {
        const saved = sessionStorage.getItem('activeNavPage');
        if (saved) {
            if (typeof setActiveNav === 'function') setActiveNav(saved);
            if (typeof setBottomMenuActive === 'function') setBottomMenuActive(saved);
        }
    }, 600);
    // 14. Кнопки форм
    const addTrackBtn = document.getElementById('add-another-track');
    if (addTrackBtn) {
        addTrackBtn.addEventListener('click', addAnotherTrack);
    }

    const uploadBtn = document.getElementById('upload-tracks-btn');
    if (uploadBtn) {
        uploadBtn.addEventListener('click', uploadTracks);
    }

    const uploadVideoBtn = document.getElementById('upload-video-btn');
    if (uploadVideoBtn) {
        uploadVideoBtn.addEventListener('click', uploadVideo);
    }

    const resetBtn = document.getElementById('reset-form-btn');
    if (resetBtn) {
        resetBtn.addEventListener('click', resetUploadForm);
    }

    // 15. Viewport для мобильных
    const viewport = document.querySelector("meta[name=viewport]");
    if (viewport) {
        viewport.setAttribute("content", viewport.content + ", height=" + window.innerHeight);
    }

    // 16. Нижнее мобильное меню
    setTimeout(() => {
        if (typeof createBottomMobileMenu === 'function') {
            createBottomMobileMenu();
        } else {
            createBurgerMenu();
            updateBurgerMenuVisibility(false);
        }
    }, 500);

    // 17. Обработка аватара
    const avatarInput = document.getElementById('avatar-input');
    const userAvatarDisplay = document.getElementById('user-avatar');

    if (avatarInput) {
        avatarInput.addEventListener('change', function(e) {
            const file = e.target.files[0];
            if (file) {
                selectedAvatarFile = file;

                const reader = new FileReader();
                reader.onload = function(event) {
                    if (userAvatarDisplay) {
                        userAvatarDisplay.style.backgroundImage = `url('${event.target.result}')`;
                        userAvatarDisplay.style.backgroundSize = 'cover';
                        userAvatarDisplay.style.backgroundPosition = 'center';
                    }
                };
                reader.readAsDataURL(file);

            }
        });
    }
    
    // 18. Восстановление состояния шаффла
    const savedShuffle = localStorage.getItem('shuffleActive');
    if (savedShuffle !== null) {
        isShuffleActive = savedShuffle === 'true';

        document.querySelectorAll('#shuffleButton, #full-shuffle').forEach(b => {
            b.classList.toggle('active', isShuffleActive);
        });

    }
});

// ========== НАСТРОЙКА СЛУШАТЕЛЕЙ ДЛЯ МОДАЛЬНЫХ ОКОН ==========
function setupModalListeners() {
    const modalTriggers = [
        'open-upload-modal',
        'open-video-upload-modal',
        'rateTrackButton',
        'full-rate',
        'searchButton'
    ];

    modalTriggers.forEach(id => {
        const element = document.getElementById(id);
        if (element) {
            element.addEventListener('click', () => {
                setTimeout(() => {
                    if (typeof updateBottomMenuVisibility === 'function') {
                        updateBottomMenuVisibility();
                    }
                }, 10);
            });
        }
    });

    // При закрытии модальных окон - показываем меню
    document.addEventListener('click', (e) => {
        if (e.target.classList.contains('close-modal') ||
            e.target.classList.contains('close-video-modal') ||
            e.target.classList.contains('close-search-results') ||
            e.target.classList.contains('full-player-close') ||
            e.target.closest('.full-player-overlay')) {

            setTimeout(() => {
                if (typeof updateBottomMenuVisibility === 'function') {
                    updateBottomMenuVisibility();
                }
            }, 300);
        }
    });

    // Слушаем изменения в localStorage (для выхода/входа)
    window.addEventListener('storage', (e) => {
        if (e.key === 'currentUser') {
            if (typeof updateAuthMenuItems === 'function') {
                updateAuthMenuItems();
            }
            if (typeof updateBottomMenuVisibility === 'function') {
                updateBottomMenuVisibility();
            }
        }
    });
}

// ========== ДОПОЛНИТЕЛЬНАЯ ФУНКЦИЯ ДЛЯ ОБНОВЛЕНИЯ ВСЕГО UI ==========
window.refreshMobileUI = function() {
    if (typeof updateAuthMenuItems === 'function') {
        updateAuthMenuItems();
    }
    if (typeof updateBottomMenuVisibility === 'function') {
        updateBottomMenuVisibility();
    }
};

/* ============================================================================
   Section: navbar search and secret rewards
   ============================================================================ */

// =============================================
//  G-SKY MUSIC — NAVBAR SEARCH
//  navbar.js
// =============================================

// =============================================
//  NAVBAR SEARCH — полная реализация
// =============================================
let _navSearchTimer = null;
let _navFocusIndex = -1;
let _navItems = [];
let _navLastTracks = []; // все найденные треки последней выдачи (для контекста плеера 'nav-search')

function toggleNavSearch() {
    const box = document.getElementById('navbar-search-box');
    const btn = document.getElementById('navbar-search-btn');
    const isOpen = box.classList.contains('open');
    if (isOpen) {
        closeNavSearch();
    } else {
        box.classList.add('open');
        if (btn) btn.classList.add('active');
        setTimeout(() => {
            const inp = document.querySelector('.navbar-search-input');
            if (inp) inp.focus();
        }, 200);
    }
}

function closeNavSearch() {
    const box = document.getElementById('navbar-search-box');
    const btn = document.getElementById('navbar-search-btn');
    const inp = document.querySelector('.navbar-search-input');
    const dd = document.getElementById('navbar-search-dropdown');
    box.classList.remove('open');
    if (btn) btn.classList.remove('active');
    if (inp) inp.value = '';
    if (dd) { dd.innerHTML = ''; dd.classList.remove('has-results'); }
    _navFocusIndex = -1;
    _navItems = [];
}

function onNavSearchInput(val) {
    clearTimeout(_navSearchTimer);
    const dd = document.getElementById('navbar-search-dropdown');
    const kbd = document.getElementById('navbar-search-kbd');
    _navFocusIndex = -1;

    if (!val.trim()) {
        dd.innerHTML = '';
        dd.classList.remove('has-results');
        if (kbd) kbd.textContent = 'ESC';
        return;
    }

    // Показываем спиннер
    dd.classList.add('has-results');
    dd.innerHTML = '<div class="nsd-loading"><div class="nsd-spinner"></div>Ищем...</div>';
    if (kbd) kbd.textContent = '↑↓ Enter';

    _navSearchTimer = setTimeout(() => {
        renderNavDropdown(val.trim().toLowerCase());
    }, 200);
}

function highlightNav(text, term) {
    if (!term) return text;
    const re = new RegExp('(' + term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
    return text.replace(re, '<span class="hl">$1</span>');
}

function _nsdEsc(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const _NSD_PLAY_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
const _NSD_SEARCH_SVG = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>';

function _nsdEmpty(title, sub) {
    return `<div class="nsd-empty">
        <div class="nsd-empty-icon">${_NSD_SEARCH_SVG}</div>
        <div class="nsd-empty-title">${title}</div>
        <div class="nsd-empty-sub">${sub}</div>
    </div>`;
}

function renderNavDropdown(term) {
    const dd = document.getElementById('navbar-search-dropdown');
    if (!dd) return;

    // Пасхалка: если в поиск ввели слово "Секрет" — показываем спецпанель
    // вместо обычной выдачи.
    if (term.trim().toLowerCase() === 'секрет') {
        renderNavSecretPanel(dd);
        return;
    }

    // Используем существующую функцию performSearch если доступна
    if (typeof performSearch !== 'function' || typeof allAlbumsData === 'undefined') {
        dd.innerHTML = _nsdEmpty('Данные ещё загружаются', 'Попробуйте ещё раз через секунду');
        return;
    }

    const results = performSearch(term);
    _navLastTracks = results.tracks;
    const tracks = results.tracks.slice(0, 5);
    const albums = results.albums.slice(0, 3);

    if (tracks.length === 0 && albums.length === 0) {
        dd.innerHTML = _nsdEmpty('Ничего не найдено', `По запросу «${_nsdEsc(term)}» ничего нет.<br>Попробуйте другое название или артиста`);
        dd.classList.add('has-results');
        _navItems = [];
        return;
    }

    let html = '';
    _navItems = [];

    // Альбомы
    if (albums.length > 0) {
        html += `<div class="nsd-section-label">АЛЬБОМЫ<span class="nsd-section-count">${results.albums.length}</span></div>`;
        albums.forEach(album => {
            const idx = _navItems.length;
            _navItems.push({ type: 'album', albumId: album.id });
            html += `<div class="nsd-item${MusicAwards.className('album', album.id)}" ${ReleaseThemes.attrs(album.id)} data-idx="${idx}" style="--i:${idx}" onclick="navSearchPlayAlbum('${album.id}')">
                <div class="nsd-cover album-type" style="background-image:url('${album.cover}')">
                    <div class="nsd-cover-play">${_NSD_PLAY_SVG}</div>
                </div>
                <div class="nsd-info">
                    <div class="nsd-title">${highlightNav(album.title, term)}</div>
                    <div class="nsd-sub nick-credit">${highlightNav(album.artist, term)}</div>
                </div>
                <span class="nsd-enter">↵</span>
            </div>`;
        });
    }

    // Треки
    if (tracks.length > 0) {
        html += `<div class="nsd-section-label">ТРЕКИ<span class="nsd-section-count">${results.tracks.length}</span></div>`;
        tracks.forEach(track => {
            const idx = _navItems.length;
            _navItems.push({ type: 'track', albumId: track.albumId, trackIndex: track.trackIndex });
            html += `<div class="nsd-item${MusicAwards.className('track', track.id)}" data-idx="${idx}" style="--i:${idx}" onclick="navSearchPlayTrack('${track.albumId}', ${track.trackIndex})">
                <div class="nsd-cover" style="background-image:url('${track.cover}')">
                    <div class="nsd-cover-play">${_NSD_PLAY_SVG}</div>
                </div>
                <div class="nsd-info">
                    <div class="nsd-title">${highlightNav(track.title, term)}</div>
                    <div class="nsd-sub"><span class="nick-credit">${highlightNav(track.artist, term)}</span> · ${track.albumTitle}</div>
                </div>
                <span class="nsd-enter">↵</span>
            </div>`;
        });
    }

    // Показать все
    const total = results.tracks.length + results.albums.length;
    if (total > tracks.length + albums.length) {
        html += `<div class="nsd-show-all" onclick="navSearchShowAll()">
            <span>Показать все ${total} результатов</span>
            <span class="nsd-show-all-arrow">→</span>
        </div>`;
    }

    dd.innerHTML = html;
    dd.classList.add('has-results');
}

// ── Секретная панель по слову "Секрет" в поиске шапки ─────────
function renderNavSecretPanel(dd) {
    _navItems = [];
    dd.innerHTML = `
        <div class="nsd-secret-panel">
            <div class="nsd-secret-icon">🔍</div>
            <div class="nsd-secret-title">Кажется, здесь что-то спрятано...</div>
            <div class="nsd-secret-sub">Похоже, ты нашёл секретный поиск</div>
            <button class="nsd-secret-btn" id="nsd-secret-btn" onclick="navClaimSecret()">Получить секрет</button>
        </div>
    `;
    dd.classList.add('has-results');
}

function navClaimSecret() {
    const btn = document.getElementById('nsd-secret-btn');
    const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
    if (!user) {
        if (btn) { btn.textContent = 'Сначала войди в аккаунт'; btn.disabled = true; }
        return;
    }
    if (btn) { btn.disabled = true; btn.textContent = 'Секунду...'; }
    fetch('../api/award_secret_achievement.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user.id, key: 'secret_search_secret' })
    })
    .then(r => r.json())
    .then(data => {
        if (data?.success && data.awarded && typeof window.syncShopAfterAchievement === 'function') {
            window.syncShopAfterAchievement();
        }
        if (btn) {
            btn.textContent = (data && data.awarded === false)
                ? 'Уже получено ✓'
                : '✓ Получено: «Секретный Поиск»';
            btn.classList.add('claimed');
        }
    })
    .catch(() => {
        if (btn) { btn.disabled = false; btn.textContent = 'Получить секрет'; }
    });
}

function navSearchPlayTrack(albumId, trackIndex) {
    // Играем в отдельном контексте плеера 'nav-search': очередь — все найденные
    // треки (порядок как в выдаче), next/prev/шаффл ходят по ним, а не по альбому.
    const list = _navLastTracks || [];
    const idx = list.findIndex(t => String(t.albumId) === String(albumId) && t.trackIndex === trackIndex);
    if (idx !== -1 && typeof window.playTrackFromNavSearch === 'function') {
        window.navSearchTrackList = list.slice();
        window.playTrackFromNavSearch(list[idx], idx);
    } else if (typeof playTrack === 'function') {
        playTrack(albumId, trackIndex);
    }
    // Окно поиска не закрываем — можно сразу запускать следующий трек.
    // После клика мышкой возвращаем фокус в поле, чтобы стрелки/Enter работали дальше.
    const inp = document.querySelector('.navbar-search-input');
    if (inp) inp.focus({ preventScroll: true });
}

function navSearchPlayAlbum(albumId) {
    if (typeof showAlbumDetail === 'function') showAlbumDetail(parseInt(albumId));
    closeNavSearch();
}

function navSearchShowAll() {
    const inp = document.querySelector('.navbar-search-input');
    const term = inp ? inp.value.trim() : '';
    if (term && typeof performSearch === 'function') {
        const results = performSearch(term.toLowerCase());
        // searchResults — глобальная переменная из config.js, ожидается объект {tracks, albums}
        searchResults = results;
        currentSearchTerm = term.toLowerCase();
        if (typeof showSearchResults === 'function') showSearchResults();
    }
    closeNavSearch();
}

function handleNavSearch(e) {
    const dd = document.getElementById('navbar-search-dropdown');
    const items = dd ? dd.querySelectorAll('.nsd-item') : [];

    if (e.key === 'ArrowDown') {
        e.preventDefault();
        _navFocusIndex = Math.min(_navFocusIndex + 1, items.length - 1);
        updateNavFocus(items);
    } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        _navFocusIndex = Math.max(_navFocusIndex - 1, 0);
        updateNavFocus(items);
    } else if (e.key === 'Enter') {
        e.preventDefault();
        if (_navFocusIndex >= 0 && _navItems[_navFocusIndex]) {
            const item = _navItems[_navFocusIndex];
            if (item.type === 'track') navSearchPlayTrack(item.albumId, item.trackIndex);
            else if (item.type === 'album') navSearchPlayAlbum(item.albumId);
        } else {
            navSearchShowAll();
        }
    } else if (e.key === 'Escape') {
        closeNavSearch();
    }
}

function updateNavFocus(items) {
    items.forEach((el, i) => {
        el.classList.toggle('focused', i === _navFocusIndex);
        if (i === _navFocusIndex) el.scrollIntoView({ block: 'nearest' });
    });
}

function setActiveNav(el) {
    document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
    document.querySelectorAll('.nav-chat-btn').forEach(l => l.classList.remove('active'));
    // То же самое для пунктов профильного дропдауна (Мой профиль/Магазин/Настройки)
    document.querySelectorAll('.npp-item').forEach(l => l.classList.remove('active'));
    const profileBtn = document.getElementById('navbar-profile-btn');
    if (profileBtn) profileBtn.classList.remove('on-page');

    if (!el) return;
    // Принимает и DOM-элемент, и строку (имя страницы)
    if (typeof el === 'string') {
        const link = document.querySelector(`.nav-link[data-page="${el}"], .nav-chat-btn[data-page="${el}"]`);
        if (link) {
            link.classList.add('active');
            return;
        }
        // Страница живёт в профильном дропдауне (profile/shop/settings)
        const nppItem = document.querySelector(`.npp-item[data-page="${el}"]`);
        if (nppItem) {
            nppItem.classList.add('active');
            if (profileBtn) profileBtn.classList.add('on-page');
        }
        return;
    }
    el.classList.add('active');
}

// Закрытие по клику вне панели убрано намеренно: поиск остаётся открытым,
// пока его не закроют вручную (Esc, крестик, повторный клик по иконке)
// или не выберут альбом / «Показать все».

// Горячая клавиша Ctrl+K / Cmd+K
document.addEventListener('keydown', function(e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        toggleNavSearch();
    }
});
// =============================================
//  PROFILE DROPDOWN
// =============================================

function toggleProfileDropdown() {
    const panel = document.getElementById('navbar-profile-panel');
    const btn = document.getElementById('navbar-profile-btn');
    if (!panel || !btn) return;
    const isOpen = panel.classList.contains('open');
    closeProfileDropdown();
    if (!isOpen) {
        panel.classList.add('open');
        btn.classList.add('open');
        syncProfilePanel();
    }
}

function closeProfileDropdown() {
    const panel = document.getElementById('navbar-profile-panel');
    const btn = document.getElementById('navbar-profile-btn');
    if (panel) panel.classList.remove('open');
    if (btn) btn.classList.remove('open');
}

function syncProfilePanel() {
    // Синхронизируем имя пользователя
    const profileNameEl = document.getElementById('npp-name');
    const navbarNameEl = document.getElementById('navbar-profile-name');
    const sourceNameEl = document.querySelector('.pp-username') || document.querySelector('[data-username]');
    
    if (sourceNameEl) {
        const name = sourceNameEl.textContent.trim() || sourceNameEl.getAttribute('data-username');
        if (name) {
            if (profileNameEl) profileNameEl.textContent = name;
            if (navbarNameEl) navbarNameEl.textContent = name;
            const avatarEl = document.getElementById('npp-avatar');
            if (avatarEl && !avatarEl.querySelector('img')) {
                const avatarUrl = (typeof currentUser !== 'undefined' && currentUser && currentUser.avatar) || 'images/default-avatar.png';
                avatarEl.innerHTML = `<img src="${avatarUrl}" alt="">`;
            }
            const navAvatarEl = document.getElementById('navbar-profile-avatar');
            if (navAvatarEl && !navAvatarEl.querySelector('img')) {
                if (typeof currentUser !== 'undefined' && currentUser && currentUser.avatar) {
                    navAvatarEl.innerHTML = `<img src="${currentUser.avatar}" alt="">`;
                } else {
                    navAvatarEl.textContent = name.charAt(0).toUpperCase();
                }
            }
        }
    }

    // Синхронизируем монетки
    const coinsCountSrc = document.getElementById('navbar-coins-count');
    if (coinsCountSrc) {
        const nppCoins = document.getElementById('npp-coins-count');
        const nppCoinsWrap = document.getElementById('npp-coins-wrap');
        if (nppCoins) nppCoins.textContent = coinsCountSrc.textContent;
        if (nppCoinsWrap) nppCoinsWrap.style.display = 'flex';
    }
}

// Закрытие profile dropdown при клике вне
document.addEventListener('click', function(e) {
    const wrap = document.getElementById('navbar-profile-wrap');
    if (wrap && !wrap.contains(e.target)) {
        closeProfileDropdown();
    }
});

// =============================================
//  ПОКАЗЫВАЕМ PROFILE WRAP вместо старых кнопок
// =============================================
// Патчим показ/скрытие при логине — перехватываем изменения display на profile-link
(function patchProfileVisibility() {
    const profileLink = document.getElementById('profile-link');
    if (!profileLink) return;

    const observer = new MutationObserver(function(mutations) {
        mutations.forEach(function(m) {
            if (m.attributeName === 'style') {
                const wrap = document.getElementById('navbar-profile-wrap');
                const coinsWrap = document.getElementById('navbar-coins-wrap');
                const notifWrap = document.getElementById('navbar-notif-wrap');
                if (!wrap) return;
                const isVisible = profileLink.style.display !== 'none';
                wrap.style.display = isVisible ? '' : 'none';
                // Скрываем старые монетки и настройки — они теперь в дропдауне
                if (coinsWrap) coinsWrap.style.display = 'none';
                const settingsBtn = document.getElementById('navbar-settings-btn');
                if (settingsBtn) settingsBtn.style.display = 'none';
                // Синхронизируем имя
                if (isVisible) setTimeout(syncProfilePanel, 300);
            }
        });
    });
    observer.observe(profileLink, { attributes: true });
})();

// =============================================
//  LOGOUT — алиас для кнопки в дропдауне
// =============================================
function logoutUser() {
    closeProfileDropdown();
    if (typeof logout === 'function') logout();
}
