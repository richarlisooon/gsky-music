/* ============================================================================
   Section: page and player animations
   ============================================================================ */
function initScrollAnimations() {
    const observerOptions = {
        threshold: 0.1,
        rootMargin: '0px 0px -50px 0px'
    };

    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('card-pop-animate');
                observer.unobserve(entry.target);
            }
        });
    }, observerOptions);

    // Наблюдаем за карточками
    document.querySelectorAll('.user-card, .video-card, .reward-card, .chart-card').forEach(card => {
        observer.observe(card);
    });
}

// Добавляем анимацию для переключения вкладок
function animateTabSwitch(tabElement, contentElement) {
    contentElement.classList.add('tab-transition');
    setTimeout(() => {
        contentElement.classList.remove('tab-transition');
    }, 300);
}

// Модифицируем функцию switchRatingTab для добавления анимации
const originalSwitchRatingTab = window.switchRatingTab;
window.switchRatingTab = function(tab) {
    if (typeof originalSwitchRatingTab === 'function') {
        originalSwitchRatingTab(tab);
    }

    const activePane = document.getElementById(tab === 'rating' ? 'rating-pane' : 'popular-pane');
    if (activePane) {
        animateTabSwitch(null, activePane);
    }
};

function animatePageContent(page) {
    if (!page) return;

    // Анимируем заголовок страницы всегда, включая мобилку
    const pageTitle = page.querySelector('.page-title-h2, .page-title, .rating-title, .home-header-title');
    if (pageTitle) {
        pageTitle.classList.add('page-title-animate');
        setTimeout(() => {
            pageTitle.classList.remove('page-title-animate');
        }, 800);
    }

    // На мобиле — только заголовок, без волнового появления каждого элемента
    if (window.innerWidth <= 768) return;

    // Главная страница уже имеет page-transition на контейнере —
    // волновая анимация дочерних элементов конфликтует с ней (дёргание)
    if (page.id === 'main-page') return;

    // Находим все основные элементы для анимации
    const contentItems = page.querySelectorAll(
        '.smart-player-section, .charts-grid, ' +
        ' .user-card, ' +
        '.chart-card, .video-card'
    );

    // Анимируем остальные элементы с задержкой ПОСЛЕ заголовка
    contentItems.forEach((item, index) => {
        setTimeout(() => {
            item.classList.add('page-content-item');
            setTimeout(() => {
                item.classList.remove('page-content-item');
            }, 600);
        }, 200 + (index * 50));
    });
}


// Добавляем CSS анимации для уведомлений
const notificationStyles = document.createElement('style');
notificationStyles.textContent = `
    @keyframes slideIn {
        from {
            transform: translateX(100%);
            opacity: 0;
        }
        to {
            transform: translateX(0);
            opacity: 1;
        }
    }
    
    @keyframes slideOut {
        from {
            transform: translateX(0);
            opacity: 1;
        }
        to {
            transform: translateX(100%);
            opacity: 0;
        }
    }
`;
document.head.appendChild(notificationStyles);

function animateEqualizer(play) {
    const equalizer = document.querySelector('.equalizer');
    const miniNowPlaying = document.getElementById('mini-now-playing');

    if (!equalizer || !miniNowPlaying) return;

    if (play) {
        equalizer.style.opacity = '1';
        if (currentTrackData) {
            miniNowPlaying.textContent = `${currentTrackData.trackTitle} - ${currentTrackData.artist}`;
        }
    } else {
        equalizer.style.opacity = '0.5';
        miniNowPlaying.textContent = 'Выберите трек';
    }
}
function animateTrackChange() {
    const footer = document.querySelector('footer');
    const nowPlayingCover = document.getElementById('now-playing-cover');
    const nowPlayingTitle = document.getElementById('now-playing-title');
    const nowPlayingArtist = document.getElementById('now-playing-artist');
    const nowPlayingDuration = document.getElementById('now-playing-duration');
    const playButton = document.getElementById('playButton');
    const favoriteButton = document.getElementById('favoriteButton');
    const progressFill = document.getElementById('progressFill');

    // Анимация для обложки — не запускаем здесь, она запускается
    // после загрузки новой обложки в updatePlayerUI/updateFullPlayer



    // Анимация для длительности
    if (nowPlayingDuration) {
        nowPlayingDuration.classList.remove('duration-pulse');
        void nowPlayingDuration.offsetWidth;
        nowPlayingDuration.classList.add('duration-pulse');

        setTimeout(() => {
            nowPlayingDuration.classList.remove('duration-pulse');
        }, 500);
    }

    // Анимация для кнопки воспроизведения
    if (playButton) {
        playButton.classList.remove('button-pop');
        void playButton.offsetWidth;
        playButton.classList.add('button-pop');

        setTimeout(() => {
            playButton.classList.remove('button-pop');
        }, 300);
    }

    // Анимация для прогресс-бара
    if (progressFill) {
        progressFill.classList.remove('progress-glow');
        void progressFill.offsetWidth;
        progressFill.classList.add('progress-glow');

        setTimeout(() => {
            progressFill.classList.remove('progress-glow');
        }, 2000);
    }

    // track-switch анимация на мобиле убрана — мешает карусели
}

// Функция для анимации при добавлении в избранное
function animateFavorite() {
    const favoriteBtn = document.getElementById('favoriteButton');
    if (!favoriteBtn) return;

    favoriteBtn.classList.remove('heart-beat');
    void favoriteBtn.offsetWidth;
    favoriteBtn.classList.add('heart-beat');

    setTimeout(() => {
        favoriteBtn.classList.remove('heart-beat');
    }, 500);

    // Разлетающиеся сердечки — только на десктопе (на мобиле греют и тормозят)
    if (window.innerWidth > 768) createHeartEffect(favoriteBtn);
}

// Эффект разлетающихся сердечек
function createHeartEffect(element) {
    const rect = element.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    for (let i = 0; i < 5; i++) {
        const heart = document.createElement('div');
        heart.innerHTML = ICO.heartFill;
        heart.style.cssText = `
            position: fixed;
            left: ${centerX}px;
            top: ${centerY}px;
            font-size: 16px;
            pointer-events: none;
            z-index: 9999;
            animation: heartFloat ${0.8 + Math.random() * 0.5}s ease-out forwards;
            opacity: 1;
        `;

        // Случайное направление
        const angle = (i / 5) * Math.PI * 2 + Math.random() * 0.5;
        const distance = 50 + Math.random() * 50;
        const vx = Math.cos(angle) * distance;
        const vy = Math.sin(angle) * distance - 30; // Подъем вверх

        heart.style.transform = `translate(${vx}px, ${vy}px)`;

        document.body.appendChild(heart);

        setTimeout(() => {
            if (heart.parentNode) {
                document.body.removeChild(heart);
            }
        }, 1300);
    }
}

// Функция для анимации при переключении режима повтора
function animateRepeatMode(mode) {
    const repeatBtn = document.getElementById('repeatButton');
    if (!repeatBtn) return;

    repeatBtn.classList.remove('repeat-spin');
    void repeatBtn.offsetWidth;
    repeatBtn.classList.add('repeat-spin');

    setTimeout(() => {
        repeatBtn.classList.remove('repeat-spin');
    }, 500);

    // Тултип — только на десктопе
    if (window.innerWidth > 768) {
    const tooltip = document.createElement('div');
    tooltip.style.cssText = `
        position: fixed;
        bottom: 130px;
        left: 50%;
        transform: translateX(-50%);
        background: rgba(0, 0, 0, 0.9);
        color: ${mode === 'all' ? '#00eeff' : mode === 'one' ? '#ff6b6b' : 'white'};
        padding: 8px 16px;
        border-radius: 20px;
        font-size: 12px;
        border: 1px solid ${mode === 'all' ? '#00eeff' : mode === 'one' ? '#ff6b6b' : 'rgba(255,255,255,0.3)'};
        z-index: 9999;
        animation: tooltipFade 1.5s ease-out forwards;
    `;

    let modeText = '';
    switch(mode) {
        case 'all': modeText = 'Повтор всех'; break;
        case 'one': modeText = 'Повтор одного'; break;
        case 'off': modeText = 'Повтор выключен'; break;
    }
    tooltip.textContent = modeText;

    document.body.appendChild(tooltip);

    setTimeout(() => {
        if (tooltip.parentNode) {
            document.body.removeChild(tooltip);
        }
    }, 1500);
    } // end desktop-only tooltip
}

// Функция для анимации при изменении громкости
function animateVolumeChange(value) {
    const volumeFill = document.getElementById('volumeFill');
    if (!volumeFill) return;

    volumeFill.classList.remove('volume-wave');
    void volumeFill.offsetWidth;
    volumeFill.classList.add('volume-wave');

    setTimeout(() => {
        volumeFill.classList.remove('volume-wave');
    }, 500);

    // Тултип — только на десктопе
    if (window.innerWidth > 768) {
    const tooltip = document.createElement('div');
    tooltip.style.cssText = `
        position: fixed;
        bottom: 130px;
        right: 20px;
        background: rgba(0, 0, 0, 0.9);
        color: #00eeff;
        padding: 4px 8px;
        border-radius: 10px;
        font-size: 11px;
        border: 1px solid #00eeff;
        z-index: 9999;
        animation: tooltipFade 1s ease-out forwards;
    `;
    tooltip.textContent = `Громкость: ${Math.round(value * 100)}%`;

    document.body.appendChild(tooltip);

    setTimeout(() => {
        if (tooltip.parentNode) {
            document.body.removeChild(tooltip);
        }
    }, 1000);
    } // end desktop-only tooltip
}

// Функция для анимации при паузе/воспроизведении
function animatePlayPause(isPlaying) {
    const playButton = document.getElementById('playButton');
    const equalizer = document.querySelector('.equalizer');

    if (playButton) {
        playButton.classList.remove('button-pop');
        void playButton.offsetWidth;
        playButton.classList.add('button-pop');

        setTimeout(() => {
            playButton.classList.remove('button-pop');
        }, 300);
    }

    // Анимация для эквалайзера — только когда активна волна
    if (equalizer) {
        const isSmartActive = window.SmartPlayer && window.SmartPlayer.isActive;
        if (isPlaying && isSmartActive) {
            equalizer.classList.add('active');
        } else {
            equalizer.classList.remove('active');
        }
    }

    // Тултип — только на десктопе
    if (window.innerWidth > 768) {
    const tooltip = document.createElement('div');
    tooltip.style.cssText = `
        position: fixed;
        bottom: 130px;
        left: 50%;
        transform: translateX(-50%);
        background: rgba(0, 0, 0, 0.9);
        color: #00eeff;
        padding: 8px 16px;
        border-radius: 20px;
        font-size: 12px;
        border: 1px solid #00eeff;
        z-index: 9999;
        animation: tooltipFade 1.5s ease-out forwards;
    `;
    tooltip.textContent = isPlaying ? 'Воспроизведение' : 'Пауза';

    document.body.appendChild(tooltip);

    setTimeout(() => {
        if (tooltip.parentNode) {
            document.body.removeChild(tooltip);
        }
    }, 1500);
    } // end desktop-only tooltip
}
// Добавляем CSS для анимаций в документ
const animationStyles = document.createElement('style');
animationStyles.textContent = `
    @keyframes heartFloat {
        0% {
            opacity: 1;
            transform: translate(0, 0) scale(1);
        }
        100% {
            opacity: 0;
            transform: translate(${Math.random() * 100 - 50}px, -100px) scale(0.5);
        }
    }
    
    @keyframes tooltipFade {
        0% {
            opacity: 0;
            transform: translateX(-50%) translateY(20px);
        }
        20% {
            opacity: 1;
            transform: translateX(-50%) translateY(0);
        }
        80% {
            opacity: 1;
            transform: translateX(-50%) translateY(0);
        }
        100% {
            opacity: 0;
            transform: translateX(-50%) translateY(-20px);
        }
    }
`;
document.head.appendChild(animationStyles);

function animateUserProfile() {

    // Анимация аватара
    const avatar = document.getElementById('profile-user-avatar');
    if (avatar) {
        avatar.classList.add('avatar-animate');
        setTimeout(() => avatar.classList.remove('avatar-animate'), 1000);
    }

    // Анимация имени пользователя
    const username = document.getElementById('profile-user-username');
    if (username) {
        username.classList.add('username-animate');
        setTimeout(() => username.classList.remove('username-animate'), 1500);
    }

    // Анимация статистики
    document.querySelectorAll('.stat-item').forEach((item, index) => {
        item.classList.add('stat-item-animate');
    });

    // Анимация секций
    const sections = document.querySelectorAll('.user-tracks-section, .user-ratings-section');
    sections.forEach(section => {
        section.classList.add('section-fade-animate');
        setTimeout(() => section.classList.remove('section-fade-animate'), 600);
    });
}

// Функция для анимации треков в альбоме
function animateAlbumTracks() {
    document.querySelectorAll('#album-tracks .track').forEach((track, index) => {
        track.classList.add('track-slide-animate');
        track.classList.add('track-hover-animate');

        setTimeout(() => {
            track.classList.remove('track-slide-animate');
        }, 800 + (index * 50));
    });
}

// Функция для подсветки текущего трека в альбоме
function highlightCurrentTrackInAlbum(albumId, trackIndex) {
    // Сначала убираем подсветку со всех треков
    document.querySelectorAll('#album-tracks .track').forEach(track => {
        track.classList.remove('track-playing');
    });

    // Подсвечиваем текущий трек — CSS сам скрывает номер и показывает
    // эквалайзер (.track-eq) через класс .track-playing, как в плейлистах
    const tracks = document.querySelectorAll('#album-tracks .track');
    if (tracks[trackIndex]) {
        tracks[trackIndex].classList.add('track-playing');
    }
}
// ========== ПРОСТОЙ ПРЕЛОАДЕР ==========

// Показать прелоадер
function showPreloader() {
    const preloader = document.getElementById('page-preloader');
    if (preloader) {
        clearTimeout(preloader._displayTimer);
        preloader.style.display = '';
        preloader.classList.remove('hidden');
    }
}

// Скрыть прелоадер
function hidePreloader() {
    const preloader = document.getElementById('page-preloader');
    if (preloader) {
        clearTimeout(preloader._displayTimer);
        preloader._displayTimer = setTimeout(() => {
            preloader.classList.add('hidden');
            // После затухания display:none останавливает спиннер и градиент,
            // которые иначе продолжали работать внутри невидимого блока.
            preloader._displayTimer = setTimeout(() => {
                if (preloader.classList.contains('hidden')) preloader.style.display = 'none';
            }, 500);
        }, 500);
    }
}

/* ============================================================================
   Section: pause offscreen infinite animations
   ============================================================================ */

/**
 * Ставит на паузу бесконечные CSS-анимации у элементов, которые сейчас
 * не видны на экране (за пределами окна, на скрытой странице), и возобновляет
 * их, когда элемент снова появляется. Сами анимации не меняются.
 *
 * Правила паузы — в css/performance/performance.css (класс .anim-paused).
 */
(function () {
    if (!('IntersectionObserver' in window)) return;

    // Элементы, у которых (или у чьих ::before/::after, потомков) есть infinite-анимации
    var SELECTOR = [
        '.gradient-text',
        '[class*="avatar-frame-"]',
        '[class*="artist-bg-"]',
        '[class*="profile-deco-"]',
        '[class*="legendary"]',
        '.ruby-text', '.gold-text', '.silver-text', '.bronze-text',
        '.pp-ach-card', '.ra-card', '.rw-card', '.shop-item-card',
        '.hero-section', '.hero-cover', '.equalizer',
        '#main-page .home-header-wave', '#page-preloader'
    ].join(',');

    var io = new IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
            entries[i].target.classList.toggle('anim-paused', !entries[i].isIntersecting);
        }
        // После снятия паузы фаза «легендарных» анимаций сдвигается —
        // выравниваем их по общим часам страницы (js/legendary-sync.js)
        if (window.syncLegendaryAnimations) window.syncLegendaryAnimations();
    }, { rootMargin: '120px' });

    var seen = new WeakSet();
    function watch(el) {
        if (seen.has(el)) return;
        seen.add(el);
        io.observe(el);
    }
    function scan(root) {
        if (root.nodeType !== 1) return;
        if (root.matches && root.matches(SELECTOR)) watch(root);
        var found = root.querySelectorAll ? root.querySelectorAll(SELECTOR) : [];
        for (var i = 0; i < found.length; i++) watch(found[i]);
    }

    // Карточки и страницы дорисовываются динамически — подхватываем новые узлы
    var queue = [], scheduled = false;
    function flush() {
        scheduled = false;
        var nodes = queue; queue = [];
        for (var i = 0; i < nodes.length; i++) scan(nodes[i]);
    }
    new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
            var added = muts[i].addedNodes;
            for (var j = 0; j < added.length; j++) queue.push(added[j]);
        }
        if (!scheduled && queue.length) {
            scheduled = true;
            (window.requestIdleCallback || function (f) { return setTimeout(f, 200); })(flush);
        }
    }).observe(document.documentElement, { childList: true, subtree: true });

    function start() { scan(document.body); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();


/* === OPTIMIZED LEGENDARY GLOW: 8 FPS, VISIBLE ELEMENTS ONLY === */
(function () {
    var SELECTOR = '.legendary-text, .legendary-solid-cycle, ' +
        '.album-rating.legendary .rating-value, .album-rating.legendary .rating-icon, ' +
        '.track-rating-badge.trb-legendary .trb-value, .track-raters-pop .trp-legendary';
    var DURATION = 6500;
    var FRAME_MS = 125;
    var visibleItems = new Set();
    var phaseOffsets = new WeakMap();
    var lastFrame = 0;
    var refreshTimer = 0;
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    var observer;
    var RATING_VALUE_SELECTOR = '.item-rating, .rp-li-value, .rp-card-rating-pill-value, ' +
        '.rp-card-badge--rating, .rp-hero-stat';
    var RATING_PHASE_OFFSET = 2600;

    function refresh() {
        refreshTimer = 0;
        var items = document.querySelectorAll(SELECTOR);
        visibleItems.clear();
        if (!observer) {
            visibleItems = new Set(items);
            return;
        }
        observer.disconnect();
        for (var i = 0; i < items.length; i++) {
            phaseOffsets.set(items[i], items[i].matches(RATING_VALUE_SELECTOR) ? RATING_PHASE_OFFSET : 0);
            observer.observe(items[i]);
        }
    }

    function scheduleRefresh() {
        if (refreshTimer) return;
        refreshTimer = setTimeout(refresh, 150);
    }

    function frame(now) {
        requestAnimationFrame(frame);
        if (document.hidden || now - lastFrame < FRAME_MS) return;
        lastFrame = now;
        if (reduced.matches || document.documentElement.classList.contains('perf-mode')) return;

        visibleItems.forEach(function (el) {
            if (!el.isConnected) {
                visibleItems.delete(el);
                return;
            }
            var phase = ((now + (phaseOffsets.get(el) || 0)) % DURATION) / DURATION;
            el.style.backgroundPosition = (-200 * phase).toFixed(1) + '% 50%';
        });
    }

    function start() {
        if ('IntersectionObserver' in window) {
            observer = new IntersectionObserver(function (entries) {
                for (var i = 0; i < entries.length; i++) {
                    if (entries[i].isIntersecting) visibleItems.add(entries[i].target);
                    else visibleItems.delete(entries[i].target);
                }
            }, { rootMargin: '80px' });
        } else {
            // Старые браузеры: без IO обновляем найденные элементы напрямую.
            observer = null;
            visibleItems = new Set(document.querySelectorAll(SELECTOR));
        }
        refresh();
        new MutationObserver(scheduleRefresh).observe(document.body, { childList: true, subtree: true });
        requestAnimationFrame(frame);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
})();
