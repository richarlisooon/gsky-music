/* ============================================================================
   Section: mobile player and keyboard behavior
   ============================================================================ */


function applyFavoriteState(btn, isFavorite) {
    const svg = btn.querySelector('svg');
    if (!svg) return;

    if (isFavorite) {
        btn.classList.add('active');
        svg.style.fill = 'var(--accent-primary)';
        svg.style.stroke = 'var(--accent-primary)';
        svg.style.filter = 'drop-shadow(0 0 10px var(--accent-glow))';
        btn.style.animation = 'pulse 2s infinite';
    } else {
        btn.classList.remove('active');
        svg.removeAttribute('fill');
        svg.style.fill = '';
        svg.style.stroke = '';
        svg.setAttribute('stroke', 'currentColor');
        svg.style.filter = '';
        btn.style.animation = '';
    }
}

document.getElementById('full-rate')?.addEventListener('click', () => {
    document.getElementById('rateTrackButton')?.click();
});


// full-progress-bar удалён — используется кастомный fp-seek-track (см. mobile-full-player.js)

function initMobileProgressFill() {
    if (window.innerWidth > 768) return;
    const container = document.querySelector('.progress-container');
    const row = document.querySelector('.player-main-row');
    if (!container || !row) return;
    if (container.parentElement === row) return;
    row.insertBefore(container, row.firstChild);
    container.style.cssText = '';
}


function initSwipeControls() {
    // Touch-свайп карусели управляется mobile-events.js.
    // Здесь только инициализируем боковые карточки.
    if (typeof window.updatePlayerSideCards === 'function') {
        window.updatePlayerSideCards();
    }
}






// ── Мобильная клавиатура: подстройка чата ───────────────────────────────────
(function () {
    if (window.innerWidth > 768) return;
    if (!window.visualViewport) return;

    var HEADER_H     = 60; // высота шапки чата (#chat-messages-header)

    // Элементы которые нужно скрывать когда открыта клавиатура

    // Возвращает высоту плеера (footer) если он виден, иначе 0
    function getPlayerHeight() {
        var footer = document.querySelector('footer');
        if (!footer) return 0;
        if (!footer.classList.contains('visible')) return 0;
        // Проверяем реальное положение — transform: translateY(100%) скрывает footer за экраном
        var rect = footer.getBoundingClientRect();
        if (rect.top >= window.innerHeight) return 0;
        return footer.offsetHeight || 0;
    }

    function updateChatLayout() {
        if (window.innerWidth > 768) return;

        var playerH = getPlayerHeight();
        var bar = document.getElementById('bottom-bar-root');
        var barVisible = bar && bar.style.display !== 'none' && bar.offsetHeight > 0;
        var barH = barVisible ? bar.offsetHeight : 0;

        // Выставляем CSS-переменные на #chat-page — CSS делает остальное
        var chatPage = document.getElementById('chat-page');
        if (chatPage) {
            chatPage.style.setProperty('--player-h', playerH + 'px');
            // Если бар скрыт — переопределяем формулу полностью через инлайн на layout/panel
            var overrideH = barH === 0
                ? playerH > 0
                    ? 'calc(100dvh - ' + HEADER_H + 'px - ' + playerH + 'px)'
                    : 'calc(100dvh - ' + HEADER_H + 'px)'
                : null;
            var layout = document.querySelector('.chat-layout');
            var panel  = document.querySelector('.chat-messages-panel');
            if (layout) layout.style.height = overrideH || '';
            if (panel && document.querySelector('#chat-page.chat-conv-open')) {
                panel.style.height = overrideH || '';
            } else if (panel) {
                // Сбрасываем инлайн если диалог не открыт
                panel.style.height = overrideH || '';
            }
        }
    }

    // Определяем контейнер и поле ввода по активному элементу
    function getContext(activeEl) {
        if (!activeEl) return null;

        // Чат
        if (activeEl.id === 'chat-message-input' || activeEl.id === 'chat-mini-input') {
            return {
                panel:   document.querySelector('.chat-messages-panel'),
                compose: activeEl.closest('.chat-compose') || activeEl.closest('.chat-mini-compose'),
                scrollEl: document.getElementById('chat-messages-container'),
            };
        }

        // Угадай трек (средний/сложный режим — ручной ввод)
        if (activeEl.id === 'gt-answer-input' || activeEl.closest?.('.gt-input-wrap')) {
            return {
                panel: null,
                compose: activeEl.closest('.gt-input-wrap'),
                scrollEl: null,
            };
        }

        return null;
    }

    let _fitFn = null;

    function attachFit(ctx) {
        if (_fitFn) {
            window.visualViewport.removeEventListener('resize', _fitFn);
            _fitFn = null;
        }

        _fitFn = function fit() {
            var vv    = window.visualViewport;
            var vvh   = vv.height;      // высота видимой области над клавиатурой

            if (ctx && ctx.panel) {
                // Растягиваем chat-messages-panel на всю видимую высоту.
                // panel уже position:absolute внутри fixed #chat-page (top:0, left:0).
                // Просто меняем её высоту так, чтобы compose внизу не перекрывался клавиатурой.
                ctx.panel.style.height = vvh + 'px';
                ctx.panel.style.transition = 'none';
            }

            if (ctx && ctx.scrollEl) {
                // Прокручиваем вниз чтобы последние сообщения были видны
                ctx.scrollEl.scrollTop = ctx.scrollEl.scrollHeight;
            }
        };

        _fitFn();
        window.visualViewport.addEventListener('resize', _fitFn);
    }


    // ── Восстановление после закрытия клавиатуры (любым способом) ──────────────
    // Запоминаем «нормальную» высоту viewport — когда клавиатура закрыта
    var _vpHeightWhenClosed = window.visualViewport.height;

    function onKeyboardClose() {
        if (!window._mobileKeyboardOpen) return;

        // Снимаем флаг
        window._mobileKeyboardOpen = false;

        // Убираем listener растяжки панели
        if (_fitFn) {
            window.visualViewport.removeEventListener('resize', _fitFn);
            _fitFn = null;
        }

        // Сбрасываем инлайн-высоту чат-панели
        var panel = document.querySelector('.chat-messages-panel');
        if (panel) { panel.style.height = ''; panel.style.transition = ''; }

        // Снимаем инлайн-display:none с бара и футера
        var bar    = document.getElementById('bottom-bar-root');
        var footer = document.querySelector('footer');
        if (bar)    bar.style.display    = window._barDisplayBeforeKeyboard    ?? '';
        if (footer) footer.style.display = window._footerDisplayBeforeKeyboard ?? '';

        // Восстанавливаем нормальную видимость
        if (typeof updateBottomMenuVisibility === 'function') {
            updateBottomMenuVisibility();
        }

        setTimeout(updateChatLayout, 50);
    }

    // Детектируем закрытие клавиатуры через visualViewport — работает для кнопки «Назад»
    window.visualViewport.addEventListener('resize', function () {
        var vvh = window.visualViewport.height;

        if (!window._mobileKeyboardOpen) {
            // Обновляем «нормальную» высоту пока клавиатура закрыта
            _vpHeightWhenClosed = vvh;
            return;
        }

        // Если viewport вырос до нормальной высоты — клавиатура закрылась
        // Порог 150px — достаточно чтобы не ложно срабатывать на мелкие изменения
        if (vvh >= _vpHeightWhenClosed - 150) {
            onKeyboardClose();
        }
    });

    function onFocus(e) {
        if (window.innerWidth > 768) return;

        // Запоминаем высоту ДО открытия клавиатуры — только если клавиатура ещё закрыта
        if (!window._mobileKeyboardOpen) {
            _vpHeightWhenClosed = window.visualViewport.height;
        }

        // Не скрываем бар сразу — ждём реального уменьшения viewport (клавиатура действительно открылась).
        // Порог 100px: мелкие изменения (адресная строка браузера) игнорируем.
        var _focusedEl = e.target;
        var _heightAtFocus = window.visualViewport.height;
        setTimeout(function() {
            var newH = window.visualViewport.height;
            if (_heightAtFocus - newH < 100) return; // клавиатура не открылась

            // Устанавливаем флаг — клавиатура реально открыта
            window._mobileKeyboardOpen = true;

            // Запоминаем состояние бара и футера ДО скрытия
            var bar    = document.getElementById('bottom-bar-root');
            var footer = document.querySelector('footer');
            window._barDisplayBeforeKeyboard    = bar    ? bar.style.display    : null;
            window._footerDisplayBeforeKeyboard = footer ? footer.style.display : null;

            // Скрываем бар и плеер напрямую
            if (bar)    bar.style.display    = 'none';
            if (footer) footer.style.display = 'none';

            // Блокируем pointer-events на сообщениях на время изменения layout,
            // чтобы сдвиг DOM не засчитал случайный click на сообщение
            var messagesContainer = document.getElementById('chat-messages-container');
            if (messagesContainer) {
                messagesContainer.style.pointerEvents = 'none';
                setTimeout(function() { messagesContainer.style.pointerEvents = ''; }, 400);
            }

            const ctx = getContext(_focusedEl);
            attachFit(ctx);
        }, 300);
    }

    function onBlur(e) {
        if (window.innerWidth > 768) return;

        // Небольшая задержка — чтобы не сбросить при переключении между полями
        setTimeout(() => {
            const active = document.activeElement;
            if (active && active.matches('textarea, input[type=text], input[type=search], input[type=email], input[type=password], input[type=number], input:not([type])')) return;

            // blur сработал нормально (не через кнопку назад) — закрываем через общий обработчик
            onKeyboardClose();
        }, 150);
    }

    function bind(el) {
        if (!el || el._kbBound) return;
        el.addEventListener('focus', onFocus);
        el.addEventListener('blur', onBlur);
        el._kbBound = true;
    }

    function bindAll() {
        // Привязываем ко всем полям ввода на странице (текущим и будущим)
        document.querySelectorAll('input[type=text], input[type=search], input[type=email], input[type=password], input[type=number], input:not([type]), textarea').forEach(bind);
    }

    bindAll();
    new MutationObserver(bindAll).observe(document.body, { childList: true, subtree: true });

    // Выставляем флаг как можно раньше — в touchstart, до того как resize от открытия
    // клавиатуры успеет вызвать updateBottomMenuVisibility со старым значением флага.
    document.addEventListener('touchstart', function(e) {
        if (window.innerWidth > 768) return;
        if (window._mobileKeyboardOpen) return;
        var target = e.target;
        if (!target) return;
        var isInput = target.matches('textarea, input[type=text], input[type=search], input[type=email], input[type=password], input[type=number], input:not([type])');
        if (isInput) {
            window._mobileKeyboardOpen = true;
        }
    }, { passive: true });

    // Пересчитываем высоту чата при изменении видимости плеера.
    // Footer может появиться позже — пробуем прикрепить observer сразу и при любом
    // изменении корня DOM, пока не прикрепим.
    function attachFooterObserver() {
        var footerEl = document.querySelector('footer');
        if (footerEl && !footerEl._chatLayoutObserverAttached) {
            footerEl._chatLayoutObserverAttached = true;
            new MutationObserver(function() {
                if (!window._mobileKeyboardOpen) updateChatLayout();
            }).observe(footerEl, { attributes: true, attributeFilter: ['class', 'style'] });
        }
    }
    attachFooterObserver();
    var _bodyObs = new MutationObserver(function() {
        attachFooterObserver();
        if (document.querySelector('footer')?._chatLayoutObserverAttached) _bodyObs.disconnect();
    });
    _bodyObs.observe(document.body, { childList: true, subtree: false });

    // Первичный расчёт
    updateChatLayout();
    window.updateChatLayout = updateChatLayout;
})();

/* ============================================================================
   Section: sliding bottom navigation menu
   ============================================================================ */

// =============================================
// MOBILE SLIDING BAR MENU (2 страницы, слайд)
// =============================================

function createBottomMobileMenu() {
    // Чистим старое
    ['mobile-bottom-menu', 'mobile-bottom-sheet', 'burger-menu', 'mobile-menu'].forEach(cls => {
        document.querySelectorAll('.' + cls).forEach(el => el.remove());
    });
    ['bottom-bar-root', 'bottom-sheet-overlay', 'bottom-sheet-fab'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.remove();
    });

    // ── Все пункты (auth определяет видимость, page1=true → первая страница) ─
    const allMenuPages = [
        { icon: 'fa-home',         label: 'Главная',     page: 'main',      auth: 'public',       pg: 1 },
        { icon: 'fa-compact-disc', label: 'Альбомы',     page: 'albums',   auth: 'public',       pg: 1 },
        { icon: 'fa-crown',        label: 'Рейтинг',     page: 'rating',   auth: 'public',       pg: 1 },
        { icon: 'fa-comments',     label: 'Чат',         page: 'chat',      auth: 'authorized',   pg: 1 },
        { icon: 'fa-user',         label: 'Профиль',     page: 'profile',   auth: 'authorized',   pg: 1 },
        { icon: 'fa-sign-in-alt',  label: 'Войти',       page: 'login',     auth: 'unauthorized', pg: 1 },
        { icon: 'fa-user-plus',    label: 'Регистрация', page: 'register',  auth: 'unauthorized', pg: 1 },
        { icon: 'fa-chess',        label: 'Игры',        page: 'minigames', auth: 'authorized',   pg: 2 },
        { icon: 'fa-clapperboard', label: 'Видео',       page: 'videos',   auth: 'public',       pg: 2 },
        { icon: 'fa-users',        label: 'Юзеры',       page: 'users',    auth: 'public',       pg: 2 },
        { icon: 'fa-trophy',       label: 'Награды',     page: 'rewards',  auth: 'public',       pg: 2 },
        { icon: 'fa-award',        label: 'Премия 2026', page: 'premia',   auth: 'premia',       pg: 2 },
        { icon: 'fa-store',        label: 'Магазин',     page: 'shop',     auth: 'authorized',   pg: 2 },
        { icon: 'fa-cog',          label: 'Настройки',   page: 'settings', auth: 'public',       pg: 2 },
    ];

    // ── Корень бара ───────────────────────────────────────────────────────────
    const bar = document.createElement('div');
    bar.id = 'bottom-bar-root';
    bar.className = 'mobile-bottom-menu';
    bar.style.cssText = [
        'display:none',
        'position:fixed',
        'bottom:0',
        'left:0',
        'width:100%',
        'height:58px',
        'background:rgba(0,0,0,1)',
        'backdrop-filter:blur(14px)',
        '-webkit-backdrop-filter:blur(14px)',
        'border-top:none',
        'z-index:999',
        'box-shadow:0 -4px 20px rgba(0,0,0,.6)',
        'box-sizing:border-box',
        'overflow:hidden',   // важно — clip слайда
    ].join(';');

    // ── Viewport (clip-область) ───────────────────────────────────────────────
    const viewport = document.createElement('div');
    viewport.style.cssText = [
        'position:relative',
        'width:100%',
        'height:100%',
        'overflow:hidden',
    ].join(';');

    // ── Трек (движется целиком) ───────────────────────────────────────────────
    const track = document.createElement('div');
    track.style.cssText = [
        'display:flex',
        'width:200%',       // 2 страницы
        'height:100%',
        'transition:transform .32s cubic-bezier(.4,0,.2,1)',
        'will-change:transform',
    ].join(';');

    // ── Общий стиль страницы ──────────────────────────────────────────────────
    function makePage() {
        const pg = document.createElement('div');
        pg.style.cssText = [
            'display:flex',
            'align-items:center',
            'justify-content:space-around',
            'width:50%',   // половина трека = полный экран
            'height:100%',
            'flex-shrink:0',
            'padding:0 4px',
            'box-sizing:border-box',
        ].join(';');
        return pg;
    }

    const page1 = makePage();
    const page2 = makePage();

    // ── Фабрика пункта ────────────────────────────────────────────────────────
    function createItem({ icon, label, page, auth }) {
        const item = document.createElement('div');
        item.className = 'bottom-menu-item';
        item.setAttribute('data-auth', auth);
        item.setAttribute('data-page', page);
        item.style.cssText = [
            'display:flex',
            'flex-direction:column',
            'align-items:center',
            'justify-content:center',
            'gap:3px',
            'flex:1',
            'height:100%',
            'cursor:pointer',
            'padding:4px 2px',
            'border-radius:10px',
            'transition:background .2s',
            '-webkit-tap-highlight-color:transparent',
            'position:relative',
        ].join(';');

        const iconEl = document.createElement('i');
        iconEl.className = 'fas ' + icon;
        iconEl.style.cssText = 'font-size:19px;color:var(--text-secondary);transition:color .22s,filter .22s;';

        const labelEl = document.createElement('span');
        labelEl.textContent = label;
        labelEl.style.cssText = 'font-size:7px;color:var(--text-secondary);letter-spacing:.3px;transition:color .22s;white-space:nowrap;font-family:var(--font-primary);';

        if (auth === 'premia' && !canSeePremia()) item.style.display = 'none';

        item.appendChild(iconEl);
        item.appendChild(labelEl);

        item.addEventListener('click', () => {
            setActive(page);
            navigateTo(page);
            closeAllModals();
        });

        return item;
    }

    // ── Кнопка «···» (страница 1, последняя позиция) ─────────────────────────
    function makeNavBtn(iconClass, label, onClick) {
        const btn = document.createElement('div');
        btn.style.cssText = [
            'display:flex',
            'flex-direction:column',
            'align-items:center',
            'justify-content:center',
            'gap:3px',
            'flex:1',
            'height:100%',
            'cursor:pointer',
            'padding:4px 2px',
            'border-radius:10px',
            'transition:background .2s',
            '-webkit-tap-highlight-color:transparent',
        ].join(';');
        btn.innerHTML = `<i class="fas ${iconClass}" style="font-size:19px;color:var(--text-secondary);transition:color .22s;"></i><span style="font-size:7px;color:var(--text-secondary);letter-spacing:.3px;white-space:nowrap;font-family:var(--font-primary);">${label}</span>`;
        btn.addEventListener('click', onClick);
        return btn;
    }

    // ── Страница 1: пункты pg=1 + колокольчик + кнопка «···» ────────────────
    allMenuPages.filter(p => p.pg === 1).forEach(p => page1.appendChild(createItem(p)));

    // Кнопка уведомлений
    const notifBtn = document.createElement('div');
    notifBtn.id = 'mobile-notif-btn';
    notifBtn.setAttribute('data-auth', 'authorized');
    notifBtn.style.cssText = [
        'display:none',
        'flex-direction:column',
        'align-items:center',
        'justify-content:center',
        'gap:3px',
        'flex:1',
        'height:100%',
        'cursor:pointer',
        'padding:4px 2px',
        'border-radius:10px',
        'transition:background .2s',
        '-webkit-tap-highlight-color:transparent',
        'position:relative',
    ].join(';');
    notifBtn.innerHTML = `
        <div style="position:relative;display:flex;align-items:center;justify-content:center;">
            <i class="fas fa-bell" id="mobile-notif-icon" style="font-size:19px;color:var(--text-secondary);transition:color .22s,filter .22s;"></i>
            <span id="mobile-notif-badge" style="display:none;position:absolute;top:-6px;right:-8px;min-width:16px;height:16px;background:var(--favorite-color);color:#fff;font-size:9px;font-weight:700;border-radius:8px;padding:0 3px;box-sizing:border-box;align-items:center;justify-content:center;line-height:16px;text-align:center;">0</span>
        </div>
        <span style="font-size:7px;color:var(--text-secondary);letter-spacing:.3px;transition:color .22s;white-space:nowrap;font-family:var(--font-primary);">Уведомл.</span>
    `;
    notifBtn.addEventListener('click', () => {
        if (typeof toggleNotifPanel === 'function') toggleNotifPanel();
    });
    page1.appendChild(notifBtn);

    const moreBtn = makeNavBtn('fa-ellipsis-h', 'Ещё', () => goToPage(2));
    page1.appendChild(moreBtn);

    // ── Страница 2: стрелка ← + 3 пункта pg=2 ────────────────────────────────
    const backBtn = makeNavBtn('fa-arrow-left', 'Назад', () => goToPage(1));
    page2.appendChild(backBtn);

    // Берём первые 3 видимых pg=2 (остальные тоже в DOM но скрыты по auth)
    allMenuPages.filter(p => p.pg === 2).forEach(p => page2.appendChild(createItem(p)));


    // Кнопка «Идеи» — форма «Предложения по сайту» (только для авторизованных)
    const ideaBtn = makeNavBtn('fa-lightbulb', 'Идеи', () => {
        if (typeof openSuggestionForm === 'function') openSuggestionForm();
    });
    ideaBtn.classList.add('bottom-menu-item');
    ideaBtn.setAttribute('data-auth', 'authorized');
    ideaBtn.setAttribute('data-page', '__suggest__');
    page2.appendChild(ideaBtn);
    // Кнопка выхода (только для авторизованных)
    const logoutBtn = makeNavBtn('fa-sign-out-alt', 'Выйти', () => {
        if (typeof logoutUser === 'function') logoutUser();
        else if (typeof logout === 'function') logout();
    });
    logoutBtn.classList.add('bottom-menu-item');
    logoutBtn.setAttribute('data-auth', 'authorized');
    logoutBtn.setAttribute('data-page', '__logout__');
    page2.appendChild(logoutBtn);

    track.appendChild(page1);
    track.appendChild(page2);
    viewport.appendChild(track);
    bar.appendChild(viewport);
    document.body.appendChild(bar);

    // ── Точки-индикаторы страниц ──────────────────────────────────────────────
    const dots = document.createElement('div');
    dots.style.cssText = [
        'position:absolute',
        'bottom:4px',
        'left:50%',
        'transform:translateX(-50%)',
        'display:flex',
        'gap:4px',
        'z-index:1000',
    ].join(';');
    function makeDot(active) {
        const d = document.createElement('div');
        d.style.cssText = [
            'width:' + (active ? '16px' : '5px'),
            'height:5px',
            'border-radius:3px',
            'background:' + (active ? 'var(--accent-primary)' : 'var(--accent-30)'),
            'transition:width .3s,background .3s',
        ].join(';');
        return d;
    }
    const dot1 = makeDot(true);
    const dot2 = makeDot(false);
    dots.appendChild(dot1);
    dots.appendChild(dot2);
    bar.appendChild(dots);

    // ── Переключение страниц ──────────────────────────────────────────────────
    function goToPage(n) {
        track.style.transform = n === 1 ? 'translateX(0)' : 'translateX(-50%)';
        // Обновляем dots
        dot1.style.width  = n === 1 ? '16px' : '5px';
        dot1.style.background = n === 1 ? 'var(--accent-primary)' : 'var(--accent-30)';
        dot2.style.width  = n === 2 ? '16px' : '5px';
        dot2.style.background = n === 2 ? 'var(--accent-primary)' : 'var(--accent-30)';
        // Подсвечиваем кнопку «···» когда на стр.2
        const moreIcon = moreBtn.querySelector('i');
        if (moreIcon) moreIcon.style.color = n === 2 ? 'var(--accent-primary)' : 'var(--text-secondary)';
    }

    // Свайп по бару
    let swipeX = 0;
    bar.addEventListener('touchstart', e => { swipeX = e.touches[0].clientX; }, { passive: true });
    bar.addEventListener('touchend', e => {
        const dx = e.changedTouches[0].clientX - swipeX;
        if (Math.abs(dx) > 40) goToPage(dx < 0 ? 2 : 1);
    });

    // ── Активный пункт ────────────────────────────────────────────────────────
    function setActive(activePage) {
        document.querySelectorAll('.bottom-menu-item').forEach(item => {
            const isActive = item.getAttribute('data-page') === activePage;
            const ic = item.querySelector('i');
            const lb = item.querySelector('span');
            if (isActive) {
                item.classList.add('active');
                if (ic) { ic.style.color = 'var(--accent-primary)'; ic.style.filter = 'drop-shadow(0 0 8px var(--accent-glow))'; }
                if (lb) lb.style.color = 'var(--accent-primary)';
            } else {
                item.classList.remove('active');
                if (ic) { ic.style.color = 'var(--text-secondary)'; ic.style.filter = ''; }
                if (lb) lb.style.color = 'var(--text-secondary)';
            }
        });
    }
    window.setBottomMenuActive = setActive;

    // ── Заглушки для совместимости (шторки больше нет) ───────────────────────
    window.closeBottomSheet = function() {};
    window.bottomMenuInstance = { bar };

    updateBottomMenuVisibility();
    updateAuthMenuItems();

    window.addEventListener('resize', updateBottomMenuVisibility);
    window.addEventListener('storage', e => {
        if (e.key === 'currentUser') updateAuthMenuItems();
    });

    // Следим за тем как footer получает/теряет класс .visible — пересчитываем
    // позицию меню+футера. Без этого: при первом запуске трека footer становится
    // .visible но bottom остаётся прежним (53px или 0) и не обновляется.
    const footerEl = document.querySelector('footer');
    if (footerEl) {
        const obs = new MutationObserver(() => updateBottomMenuVisibility());
        obs.observe(footerEl, { attributes: true, attributeFilter: ['class'] });
    }
}

// ── Видимость по авторизации ──────────────────────────────────────────────────
function updateAuthMenuItems() {
    const currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
    document.querySelectorAll('.bottom-menu-item').forEach(item => {
        const auth = item.getAttribute('data-auth');
        if (auth === 'public')            item.style.display = 'flex';
        else if (auth === 'authorized')   item.style.display = currentUser ? 'flex' : 'none';
        else if (auth === 'unauthorized') item.style.display = !currentUser ? 'flex' : 'none';
        else if (auth === 'premia')       item.style.display = canSeePremia() ? 'flex' : 'none';
    });
    // Показываем кнопку уведомлений только авторизованным
    const mobileNotifBtn = document.getElementById('mobile-notif-btn');
    if (mobileNotifBtn) {
        mobileNotifBtn.style.display = currentUser ? 'flex' : 'none';
    }
    if (typeof updateSmartButtonState === 'function') updateSmartButtonState();
    setTimeout(updateBottomMenuVisibility, 50);
}

// ── Показываем / скрываем бар ─────────────────────────────────────────────────
function updateBottomMenuVisibility() {
    const bar = document.getElementById('bottom-bar-root');
    const footer = document.querySelector('footer');
    const fullPlayer = document.getElementById('full-player');
    if (!bar) return;

    // Если клавиатура открыта — не показываем бар и плеер
    if (window._mobileKeyboardOpen) {
        bar.style.display = 'none';
        if (footer) footer.style.display = 'none';
        return;
    }

    const isMobile = window.innerWidth <= 768;
    const anyModalOpen =
        document.getElementById('upload-modal')?.style.display === 'flex' ||
        document.getElementById('video-upload-modal')?.style.display === 'flex' ||
        document.getElementById('rate-track-modal')?.style.display === 'flex' ||
        document.getElementById('search-results-overlay')?.style.display === 'flex';
    const isAdpModalOpen = !!document.querySelector('.adp-modal.adp-open') ||
        !!document.querySelector('#playlist-detail-page.pl-detail-open');
    const isFullPlayerActive = fullPlayer?.classList.contains('active');

    if (isMobile && !anyModalOpen && !isAdpModalOpen && !isFullPlayerActive) {
        bar.style.display = 'block';
        if (footer) {
            // Сбрасываем инлайн-display чтобы не перебивать CSS-класс .visible
            footer.style.display = '';
            // Поднимаем footer над меню только если он реально виден.
            // Иначе оставляем bottom:0, чтобы скрытый footer не создавал
            // призрачную чёрную полосу над меню.
            if (footer.classList.contains('visible')) {
                footer.style.bottom = (bar.offsetHeight) + 'px';
            } else {
                footer.style.bottom = '0';
            }
            footer.style.zIndex = '';
        }
    } else {
        bar.style.display = 'none';
        if (footer) {
            footer.style.bottom = '0';
            // Если adp-modal открыта — поднимаем плеер поверх неё (модалки получают zIndex 2001+)
            if (isAdpModalOpen && footer.classList.contains('visible')) {
                footer.style.display = 'flex';
                footer.style.zIndex = '3000';
            } else {
                footer.style.display = '';
                footer.style.zIndex = '';
            }
        }
        document.querySelectorAll('.main-page,.rating-page,#albums-page,#users-page,#videos-page,#rate-page,#profile-page,#album-detail-page,#rewards-page,#login-page,#register-page,#chat-page')
            .forEach(p => { if (p) p.style.marginBottom = ''; });
    }

    // Пересчитываем высоту чата если он открыт
    if (typeof window.updateChatLayout === 'function') {
        window.updateChatLayout();
    }
}

// ── Закрытие модальных окон ───────────────────────────────────────────────────
function closeAllModals() {
    ['upload-modal','video-upload-modal','rate-track-modal','search-results-overlay','tag-settings-panel','full-player','chat-mini-window']
        .forEach(id => {
            const modal = document.getElementById(id);
            if (!modal) return;
            if (id === 'full-player') modal.classList.remove('active');
            else if (id === 'chat-mini-window') modal.classList.remove('open');
            else modal.style.display = 'none';
        });
}
