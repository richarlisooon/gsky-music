/* ============================================================================
   Section: shop page UI (loaded on first visit)
   ============================================================================ */

let _shopActiveTab = 'home';
let _shopOwnedOnly = false;

const _inspectEyeSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';

function _shopInspectBtnHtml(kind, id) {
    return `<button type="button" class="shop-inspect-btn" data-inspect-kind="${kind}" data-inspect-id="${_shopEscape(id)}" title="Осмотреть предмет">${_inspectEyeSvg}</button>`;
}

function _shopExclusiveReqText(item) {
    if (item.annual) return '🏆 Награда ежегодной премии GSKY';
    if (item.wheel) return '🎡 Только в колесе удачи';
    if (item.rarity === 'secret') return '🔒 Секретное достижение';
    return `🔒 За ачивку «${item.achName || item.label}»`;
}

function _shopFilterBarHtml(allCount, ownedCount) {
    return `
        <div class="shop-filter-bar">
            <div class="shop-filter-pills" role="tablist" aria-label="Фильтр каталога">
                <button type="button" class="shop-filter-pill${!_shopOwnedOnly ? ' active' : ''}" data-shop-owned="0">Все <span>${allCount}</span></button>
                <button type="button" class="shop-filter-pill${_shopOwnedOnly ? ' active' : ''}" data-shop-owned="1">Мои <span>${ownedCount}</span></button>
            </div>
        </div>`;
}

// Вкладки левого меню (порядок = порядок в списке)
const SHOP_TABS = [
    { id: 'home',    label: 'Главная' },
    { id: 'themes',  label: 'Темы' },
    { id: 'frames',  label: 'Рамки аватара' },
    { id: 'bg',      label: 'Оформление карточки' },
    { id: 'releases', label: 'Темы релизов' },
    { id: 'nick',    label: 'Цвет ника' },
    { id: 'profile', label: 'Оформление профиля' },
    { id: 'items',   label: 'Предметы' },
];

// Кэш главной страницы: случайные подборки, популярное и список артистов.
// Сбрасывается при каждом открытии магазина (initShopPage) — иначе после
// покупки карточки на главной перемешивались бы заново.
let _shopHomePicks = null;
let _shopPopularCache = null;
let _shopArtistsCache = null;


async function initShopPage() {
    const page = document.getElementById('shop-page');
    if (!page) return;

    // Подборки пересобираем при каждом открытии; вкладка — из чипов главной, если задана
    _shopActiveTab = window._shopPendingTab || 'home';
    window._shopPendingTab = null;
    _shopHomePicks = null;
    _shopPopularCache = null;
    _shopArtistsCache = null;
    _stopShopMarquee();

    if (!ShopManager.isLoaded()) {
        await ShopManager.init();
    }

    _renderShopPage(page);
}

function _shopCoinsBadge() {
    const coins = ShopManager.getState().coins;
    const diamonds = ShopManager.getState().diamonds || 0;
    return `<div class="shop-balance">${_coinSvg}<span>${coins}</span></div><div class="shop-balance shop-balance--diamonds">${_diamondSvg}<span>${diamonds}</span></div>`;
}

function _renderShopPage(page) {

    page.innerHTML = `
        <div class="shop-page-title">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--accent-primary)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 3h2l2.6 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/>
                <circle cx="9" cy="21" r="1.5"/><circle cx="18" cy="21" r="1.5"/>
            </svg>
            <span class="gradient-text">МАГАЗИН</span>
            ${_shopCoinsBadge()}
        </div>

        <div class="shop-layout">
            <nav class="shop-sidebar" id="shop-sidebar">
                ${SHOP_TABS.map(t => `<button class="shop-side-btn" data-tab="${t.id}">${t.label}</button>`).join('')}
            </nav>
            <div class="shop-main">
                <div class="shop-tab-content" id="shop-tab-content"></div>
            </div>
        </div>
    `;

    page.querySelectorAll('.shop-side-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tab === _shopActiveTab);
        btn.addEventListener('click', () => _shopSetTab(btn.dataset.tab));
    });

    _renderShopTab();
}

function _shopSetTab(tab) {
    _shopActiveTab = tab;
    _shopOwnedOnly = false;
    document.querySelectorAll('#shop-sidebar .shop-side-btn')
        .forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    _renderShopTab(true);
    window.scrollTo?.({ top: 0 });
}

function _refreshShopBalance() {
    const _set = (node, value) => {
        if (!node) return;
        const next = String(value);
        if (node.textContent === next) return;
        node.textContent = next;
        node.classList.remove('coin-bump');
        void node.offsetWidth;
        node.classList.add('coin-bump');
    };
    _set(document.querySelector('.shop-page-title .shop-balance span'), ShopManager.getState().coins);
    _set(document.querySelector('.shop-page-title .shop-balance--diamonds span'), ShopManager.getState().diamonds || 0);
}

// Динамический баланс: любое изменение монет/бриллиантов (CoinsManager шлёт 'coins:changed')
// сразу попадает в кэш магазина, в счётчик на странице магазина и в состояние кнопок.
document.addEventListener('coins:changed', (e) => {
    const { coins, diamonds, prevCoins } = e.detail || {};
    const wasAffordable = typeof prevCoins === 'number' && ShopManager.getState().coins >= SHOP_STREAK_SAVER.price;
    ShopManager.setBalances(coins, diamonds);
    _refreshShopBalance();

    // Карточка «сохранение стрика» зависит от баланса — перерисовываем вкладку, только если
    // доступность покупки изменилась и магазин сейчас открыт на этой вкладке
    const page = document.getElementById('shop-page');
    if (page && page.offsetParent !== null && _shopActiveTab === 'items' && !ShopManager.hasStreakSaver()) {
        const nowAffordable = coins >= SHOP_STREAK_SAVER.price;
        if (nowAffordable !== wasAffordable) _renderShopTab();
    }
});

function _renderShopTab(animate = false) {

    const content = document.getElementById('shop-tab-content');
    if (!content) return;

    if (animate) {
        content.classList.remove('shop-tab-enter');
        void content.offsetWidth;
        content.classList.add('shop-tab-enter');
    }

    // Бегущая строка живёт только на главной; плавающая кнопка превью — только на вкладках с превью
    if (_shopActiveTab !== 'home') _stopShopMarquee();
    const _noPreviewTab = (_shopActiveTab === 'home' || _shopActiveTab === 'releases' || _shopActiveTab === 'items');
    if (_noPreviewTab) _closeShopPreviewToggle();
    const _toggleBtn = document.getElementById('shop-preview-toggle-btn');
    if (_toggleBtn) _toggleBtn.style.display = _noPreviewTab ? 'none' : '';

       // Перед рендерингом или внутри обработчиков получаем текущий баланс пользователя
    const currentBalance = (typeof CoinsManager !== 'undefined') ? CoinsManager.getBalance() : 0;
    const currentDiamonds = (typeof CoinsManager !== 'undefined') ? CoinsManager.getDiamonds() : 0;

    // Пример для кнопок покупки рамок (SHOP_FRAMES):
    content.querySelectorAll('[data-buy-frame]').forEach(btn => {
        const id = btn.dataset.buyFrame;
        const itemMeta = SHOP_FRAMES.find(f => f.id === id);
        
        if (itemMeta) {
            // Проверка: не хватает либо монет, либо бриллиантов — блокируем кнопку
            const price = itemMeta.price;
            if (currentBalance < price.coins || currentDiamonds < (price.diamonds || 0)) {
                btn.disabled = true;
                btn.classList.add('disabled-low-balance');
                btn.innerHTML = `Недостаточно ${currentBalance < price.coins ? 'монет' : 'бриллиантов'}`;
            }
        }
    });

    // Аналогично для покупки фонов карточек (SHOP_ARTIST_BG):
    content.querySelectorAll('[data-buy-bg]').forEach(btn => {
        const id = btn.dataset.buyBg;
        const itemMeta = SHOP_ARTIST_BG.find(b => b.id === id);
        
        if (itemMeta) {
            const bp = _bgPrice(itemMeta);
            if (currentBalance < bp.coins || currentDiamonds < bp.diamonds) {
                btn.disabled = true;
                btn.classList.add('disabled-low-balance');
                btn.innerText = `Недостаточно ${currentBalance < bp.coins ? 'монет' : 'бриллиантов'}`;
            }
        }
    });

    if (_shopActiveTab === 'home') { content.innerHTML = _renderHomeTab(); _initHomeDynamic(); }
    else if (_shopActiveTab === 'themes') { content.innerHTML = _renderThemesTab(); _injectThemeSitePreview(); }
    else if (_shopActiveTab === 'frames') { content.innerHTML = _renderFramesTab(); _injectShopPreview('frames'); }
    else if (_shopActiveTab === 'releases') {
        const ownedIds = ShopManager.getState().owned_release_themes || [];
        const allRel = ReleaseThemes.catalog;
        const ownedRel = allRel.filter(t => ownedIds.includes(t.id));
        const list = _shopOwnedOnly ? ownedRel : allRel;
        content.innerHTML = _shopFilterBarHtml(allRel.length, ownedRel.length)
            + '<div class="shop-hint">Купите тему один раз и используйте для любых своих релизов. Выбрать её можно при загрузке или в меню «Редактировать релиз».</div>'
            + (list.length
                ? '<div class="shop-grid release-look-shop">' + list.map(t => _releaseLookCard(t)).join('') + '</div>'
                : '<div class="shop-home-empty">У вас пока нет купленных тем релизов</div>');
    }
    else if (_shopActiveTab === 'bg') { content.innerHTML = _renderArtistBgTab(); _injectShopPreview('bg'); }
    else if (_shopActiveTab === 'nick') { content.innerHTML = _renderNickColorsTab(); _injectShopPreview('nick'); }
    else if (_shopActiveTab === 'items') { content.innerHTML = _renderItemsTab(); }
    else { content.innerHTML = _renderProfileThemesTab(); _injectShopPreview('profile'); }

    if (typeof bindPagerControls === 'function') {
        bindPagerControls(content, () => _renderShopTab());
    }

    _bindShopTabEvents(content);
}

// ── Живое превью своей карточки в магазине (рядом с рамками/оформлениями) ──
// Использует _buildUserCard() из users.js — тот же код, что рисует боевые
// карточки на странице «Артисты», поэтому превью выглядит идентично.
function _shopMkPreviewUser() {
    const u = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
    const state = ShopManager.getState();
    return {
        id: u?.id,
        username: u?.username || 'Вы',
        avatar: u?.avatar || '',
        songs_count: u?.songs_count || 0,
        avg_rating: u?.avg_rating || 0,
        created_at: u?.created_at || null,
        equipped_frame: state.equipped_frame || null,
        equipped_artist_bg: state.equipped_artist_bg || null,
        equipped_nick_color: state.equipped_nick_color || null,
    };
}

// ── Плавающая кнопка-триггер превью (общая для всех вкладок магазина) ──
function _ensureShopPreviewToggle() {
    if (document.getElementById('shop-preview-toggle-btn')) return;
    const btn = document.createElement('button');
    btn.id = 'shop-preview-toggle-btn';
    btn.className = 'shop-preview-toggle';
    btn.title = 'Предпросмотр примерки';
    btn.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
    btn.addEventListener('click', () => {
        const row = document.querySelector('.shop-preview-row');
        if (!row) return;
        const open = row.classList.toggle('open');
        btn.classList.toggle('open', open);
    });
    document.body.appendChild(btn);
}

// Переносит текущее состояние (открыта/закрыта) кнопки-триггера на свежесозданный блок превью —
// нужно при переключении вкладок магазина, так как разметка вкладки перерисовывается целиком
function _syncShopPreviewOpenState() {
    const btn = document.getElementById('shop-preview-toggle-btn');
    const row = document.querySelector('.shop-preview-row');
    if (!btn || !row) return;
    row.classList.toggle('open', btn.classList.contains('open'));
}

function _closeShopPreviewToggle() {
    const row = document.querySelector('.shop-preview-row');
    const btn = document.getElementById('shop-preview-toggle-btn');
    if (row) row.classList.remove('open');
    if (btn) btn.classList.remove('open');
}

function _injectShopPreview(kind) {
    const wrapId = kind === 'frames' ? 'shop-frames-preview' : kind === 'bg' ? 'shop-bg-preview' : kind === 'nick' ? 'shop-nick-preview' : 'shop-profile-preview';
    const wrap = document.getElementById(wrapId);
    if (!wrap) return;

    if (kind === 'profile') {
        // Оформление профиля не рисуется на карточке артиста — показываем
        // уменьшенный макет страницы профиля (тот же свотч, что и на самих
        // карточках товара, только крупнее) и подставляем текущее надетое
        // оформление по умолчанию.
        const equipped = ShopManager.getState().equipped_profile_theme;
        wrap.innerHTML = `
            <div class="shop-profile-deco-preview shop-profile-deco-preview--big${equipped ? ' profile-deco-' + equipped : ''}" id="shop-profile-preview-swatch">
                <div class="shop-profile-deco-avatar"></div>
                <div class="shop-profile-deco-name">${(typeof getCurrentUser === 'function' && getCurrentUser()?.username) || 'Вы'}</div>
            </div>`;
    } else {
        if (typeof _buildUserCard !== 'function') return;
        const card = _buildUserCard(_shopMkPreviewUser()).cloneNode(true);
        card.classList.add('shop-preview-card');
        wrap.innerHTML = '';
        wrap.appendChild(card);
    }

    const hint = document.createElement('div');
    hint.className = 'shop-preview-hint';
    hint.textContent = kind === 'profile'
        ? 'Наведите на оформление — примерка отобразится здесь, без сохранения'
        : 'Наведите на товар — примерка отобразится здесь, без сохранения';
    wrap.appendChild(hint);
    _ensureShopPreviewToggle();
    _syncShopPreviewOpenState();
}

// ── Живое превью "как будет выглядеть сайт" (наведение на тему, вкладка «Темы») ──
function _injectThemeSitePreview() {
    const wrap = document.getElementById('shop-theme-preview-row');
    if (!wrap || typeof buildThemeSitePreview !== 'function') return;
    wrap.innerHTML = '';
    wrap.appendChild(buildThemeSitePreview('shop-theme-preview'));
    const hint = document.createElement('div');
    hint.className = 'shop-preview-hint';
    hint.textContent = 'Наведите на тему — здесь появится предпросмотр сайта, без применения';
    wrap.appendChild(hint);
    _ensureShopPreviewToggle();
    _syncShopPreviewOpenState();
}

// id === undefined → вернуть реально надетую рамку (курсор ушёл с товара)
function _shopPreviewFrame(id) {
    const wrap = document.querySelector('#shop-frames-preview .user-cover-wrapper');
    if (!wrap) return;
    const equipped = ShopManager.getState().equipped_frame;
    [...SHOP_FRAMES, ...SHOP_ACH_FRAMES].forEach(f => wrap.classList.remove('avatar-frame-' + f.id));
    const useId = (id !== undefined) ? id : equipped;
    if (useId) wrap.classList.add('avatar-frame-' + useId);
}

function _shopPreviewBg(id) {
    const card = document.querySelector('#shop-bg-preview .shop-preview-card');
    if (!card) return;
    const equipped = ShopManager.getState().equipped_artist_bg;
    [...SHOP_ARTIST_BG, ...SHOP_ACH_BG].forEach(b => card.classList.remove('artist-bg-' + b.id));
    const useId = (id !== undefined) ? id : equipped;
    if (useId) card.classList.add('artist-bg-' + useId);
}

// id === undefined → вернуть реально надетый цвет ника (курсор ушёл с товара)
function _shopPreviewNick(id) {
    const el = document.querySelector('#shop-nick-preview .shop-preview-card .user-username');
    if (!el) return;
    const equipped = ShopManager.getState().equipped_nick_color;
    applyNickColorClass(el, (id !== undefined) ? id : equipped);
}

// id === undefined → вернуть реально надетое оформление (курсор ушёл с товара)
function _shopPreviewProfileTheme(id) {
    const swatch = document.getElementById('shop-profile-preview-swatch');
    if (!swatch) return;
    const equipped = ShopManager.getState().equipped_profile_theme;
    [...SHOP_PROFILE_THEMES, ...(typeof SHOP_ACH_PROFILE !== 'undefined' ? SHOP_ACH_PROFILE : [])]
        .forEach(p => swatch.classList.remove('profile-deco-' + p.id));
    const useId = (id !== undefined) ? id : equipped;
    if (useId) swatch.classList.add('profile-deco-' + useId);
}

// ══════════════════════════════════════════════════
//  КАРТОЧКИ ТОВАРОВ (общие для вкладок и главной страницы магазина)
//  opts.badge — произвольная плашка (например «🔥 12 покупок»)
// ══════════════════════════════════════════════════
function _themeCardHtml(name, opts = {}) {
    const currentTheme = customizationState.theme;
    const achMeta = (typeof SHOP_ACH_THEMES !== 'undefined') ? SHOP_ACH_THEMES.find(t => t.name === name) : null;
    const meta = (typeof THEMES !== 'undefined') ? THEMES.find(t => t.name === name) : null;
    const src = achMeta || meta;
    const label = src ? src.label : name;
    const gradient = src ? src.gradient : 'linear-gradient(135deg, #444, #888)';
    const owned = ShopManager.isThemeOwned(name);
    const free = ShopManager.isThemeFree(name);
    const active = currentTheme === name;

    let actionHtml;
    if (achMeta && !owned) {
        actionHtml = `<div class="shop-item-tag">${_shopExclusiveReqText(achMeta)}</div>`;
    } else if (free) {
        actionHtml = `<div class="shop-item-tag shop-item-tag--free">Бесплатно</div>`;
    } else if (owned) {
        actionHtml = `<div class="shop-item-tag shop-item-tag--owned">${active ? 'Активна' : 'Открыто'}</div>`;
    } else {
        actionHtml = `<button class="shop-buy-btn" data-buy-theme="${name}">${name === 'album' ? 1750 : SHOP_THEME_PRICE} ${_coinSvg}</button>`;
    }

    return `
        <div class="shop-item-card ${active ? 'active' : ''}" data-theme="${name}">
            ${_shopInspectBtnHtml('theme', name)}
            ${opts.badge || ''}
            ${achMeta ? `<span class="shop-rarity-badge shop-rarity-badge--${achMeta.rarity || 'elite'}">${_rarityLabel(achMeta.rarity)}</span>` : ''}
            <div class="shop-item-preview" style="background:${gradient}"></div>
            <div class="shop-item-name">${label}</div>
            ${actionHtml}
            ${(free || owned) && !active ? `<button class="shop-equip-btn" data-equip-theme="${name}">Применить</button>` : ''}
        </div>`;
}

function _frameCardHtml(f, equipped, opts = {}) {
    const owned = ShopManager.isFrameOwned(f.id);
    const active = equipped === f.id;
    const isExclusive = f.price === undefined || f.price === null;
    const action = owned
        ? `<button class="shop-equip-btn" data-equip-frame="${f.id}" ${active ? 'disabled' : ''}>${active ? 'Надета' : 'Надеть'}</button>`
        : isExclusive
            ? `<div class="shop-item-tag">${_shopExclusiveReqText(f)}</div>`
            : `<button class="shop-buy-btn ${f.gem ? 'shop-buy-btn--gem' : ''}" data-buy-frame="${f.id}">${_priceHtml(f.price)}</button>`;
    return `
        <div class="shop-item-card shop-rarity-${f.rarity || 'common'} ${active ? 'active' : ''} ${f.gem ? 'shop-item-card--gem' : ''} ${f.diamondTier ? 'shop-item-card--diamond-tier' : ''}" data-frame-id="${f.id}">
            ${_shopInspectBtnHtml('frame', f.id)}
            ${opts.badge || ''}
            <span class="shop-rarity-badge shop-rarity-badge--${f.rarity || 'common'}">${_rarityLabel(f.rarity)}</span>
            <div class="shop-frame-preview">
                <div class="shop-frame-avatar avatar-frame-${f.id}"></div>
            </div>
            <div class="shop-item-name">${f.label}</div>
            <div class="shop-item-desc">${f.desc}</div>
            ${action}
        </div>`;
}

function _releaseLookCard(theme, opts = {}) {
    const owned = ShopManager.getState().owned_release_themes?.includes(theme.id);
    const action = owned ? '<span class="shop-item-tag shop-item-tag--owned">✓ Куплено</span>'
        : '<button type="button" class="shop-buy-btn" data-buy-release="' + theme.id + '">' + _priceHtml(theme.price) + '</button>';
    return '<div class="shop-item-card release-look-product">' + _shopInspectBtnHtml('release', theme.id) + (opts.badge || '') +
        '<div class="shop-item-preview" data-release-look="' + theme.id + '"></div>' +
        '<div class="shop-item-name">' + theme.label + '</div>' + action + '</div>';
}

function _bgCardHtml(b, equipped, opts = {}) {
    const owned = ShopManager.isArtistBgOwned(b.id);
    const active = equipped === b.id;
    const isAchievementOnly = b.price === undefined || b.price === null;
    const previewStyle = (b.gradient && b.id !== 'lucky_spark')
        ? ` style="background:${b.gradient}"`
        : (isAchievementOnly ? '' : ' style="background:linear-gradient(135deg,#090817,#171039,#071b32)"');
    let previewInner = '';
    if (b.id === 'blockblast_legend' && window.buildBlockBlastRainMarkup) {
        previewInner = window.buildBlockBlastRainMarkup();
    } else if (b.id === 'lucky_spark' && typeof buildLuckySlotHTML === 'function') {
        const me = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
        previewInner = buildLuckySlotHTML(me?.avatar || 'images/default-avatar.png', 32, 48, false);
    }
    const rarityText = isAchievementOnly && !owned ? (b.wheel ? 'Колесо удачи' : b.annual ? 'Премия' : _rarityLabel(b.rarity)) : _rarityLabel(b.rarity);
    let action;
    if (owned) {
        action = `<button class="shop-equip-btn" data-equip-bg="${b.id}" ${active ? 'disabled' : ''}>${active ? 'Применён' : 'Применить'}</button>`;
    } else if (isAchievementOnly) {
        action = `<div class="shop-item-tag">${_shopExclusiveReqText(b)}</div>`;
    } else {
        action = `<button class="shop-buy-btn ${b.gem ? 'shop-buy-btn--gem' : ''}" data-buy-bg="${b.id}">${_priceHtml(b.price)}</button>`;
    }
    return `
        <div class="shop-item-card ${active ? 'active' : ''}" data-bg-id="${b.id}">
            ${_shopInspectBtnHtml('bg', b.id)}
            ${opts.badge || ''}
            <span class="shop-rarity-badge shop-rarity-badge--${b.rarity || 'common'}">${rarityText}</span>
            <div class="shop-item-preview artist-bg-${b.id}"${previewStyle}>${previewInner}</div>
            <div class="shop-item-name">${b.label}</div>
            ${isAchievementOnly && b.desc ? `<div class="shop-item-desc">${b.desc}</div>` : ''}
            ${action}
        </div>`;
}

function _nickCardHtml(n, equipped, sampleName, opts = {}) {
    const owned = ShopManager.isNickColorOwned(n.id);
    const active = equipped === n.id;
    return `
        <div class="shop-item-card shop-rarity-${n.rarity || 'common'} ${active ? 'active' : ''} ${n.gem ? 'shop-item-card--gem' : ''} ${n.diamondTier ? 'shop-item-card--diamond-tier' : ''}" data-nick-id="${n.id}">
            ${_shopInspectBtnHtml('nick', n.id)}
            ${opts.badge || ''}
            <span class="shop-rarity-badge shop-rarity-badge--${n.rarity || 'common'}">${_rarityLabel(n.rarity)}</span>
            <div class="shop-nick-sample-wrap">
                <span class="shop-nick-sample nick-colored nick-color-${n.id}">${sampleName}</span>
            </div>
            <div class="shop-item-name">${n.label}</div>
            <div class="shop-item-desc">${n.desc}</div>
            ${owned
                ? `<button class="shop-equip-btn" data-equip-nick="${n.id}" ${active ? 'disabled' : ''}>${active ? 'Надет' : 'Надеть'}</button>`
                : `<button class="shop-buy-btn ${n.gem ? 'shop-buy-btn--gem' : ''}" data-buy-nick="${n.id}">${_priceHtml(n.price)}</button>`
            }
        </div>`;
}

// Цвет ника, выданный за достижение/премию: не продаётся — либо «Надеть», либо подпись с условием
function _achNickCardHtml(n, equipped, sampleName) {
    const owned = ShopManager.isNickColorOwned(n.id);
    const active = equipped === n.id;
    return `
        <div class="shop-item-card shop-rarity-${n.rarity || 'unique'} ${active ? 'active' : ''}" data-nick-id="${n.id}">
            ${_shopInspectBtnHtml('nick', n.id)}
            <span class="shop-rarity-badge shop-rarity-badge--${n.rarity || 'unique'}">${_rarityLabel(n.rarity)}</span>
            <div class="shop-nick-sample-wrap">
                <span class="shop-nick-sample nick-colored nick-color-${n.id}">${sampleName}</span>
            </div>
            <div class="shop-item-name">${n.label}</div>
            <div class="shop-item-desc">${n.desc}</div>
            ${owned
                ? `<button class="shop-equip-btn" data-equip-nick="${n.id}" ${active ? 'disabled' : ''}>${active ? 'Надет' : 'Надеть'}</button>`
                : `<div class="shop-item-tag">${_shopExclusiveReqText(n)}</div>`
            }
        </div>`;
}

function _profileCardHtml(p, equipped, opts = {}) {
    const owned = ShopManager.isProfileThemeOwned(p.id);
    const active = equipped === p.id;
    const isExclusive = p.price === undefined || p.price === null;
    const action = owned
        ? `<button class="shop-equip-btn" data-equip-profile-theme="${p.id}" ${active ? 'disabled' : ''}>${active ? 'Применено' : 'Применить'}</button>`
        : isExclusive
            ? `<div class="shop-item-tag">${_shopExclusiveReqText(p)}</div>`
            : `<button class="shop-buy-btn" data-buy-profile-theme="${p.id}">${p.price} ${_coinSvg}</button>`;
    return `
        <div class="shop-item-card ${active ? 'active' : ''}" data-profile-theme-id="${p.id}">
            ${_shopInspectBtnHtml('profile', p.id)}
            ${opts.badge || ''}
            ${p.rarity ? `<span class="shop-rarity-badge shop-rarity-badge--${p.rarity}">${_rarityLabel(p.rarity)}</span>` : ''}
            <div class="shop-profile-deco-preview profile-deco-${p.id}">
                <div class="shop-profile-deco-avatar"></div>
            </div>
            <div class="shop-item-name">${p.label}</div>
            <div class="shop-item-desc">${p.desc}</div>
            ${action}
        </div>`;
}

function _streakCardHtml() {
    const item = SHOP_STREAK_SAVER;
    const owned = ShopManager.hasStreakSaver();
    const coins = ShopManager.getState().coins;
    const lowBalance = !owned && coins < item.price;
    const action = owned
        ? `<button class="shop-equip-btn" disabled>Уже куплено</button>`
        : `<button class="shop-buy-btn ${lowBalance ? 'disabled-low-balance' : ''}" data-buy-streak-saver ${lowBalance ? 'disabled' : ''}>${lowBalance ? `Недостаточно монет (${item.price})` : _priceHtml(item.price)}</button>`;
    return `
        <div class="shop-item-card ${owned ? 'active' : ''}" data-item-id="${item.id}">
            <span class="shop-rarity-badge shop-rarity-badge--common">Расходуемый</span>
            <div class="shop-streak-saver-icon" aria-hidden="true">🔥<span class="shop-streak-saver-shield">🛡️</span></div>
            <div class="shop-item-name">${item.label}</div>
            <div class="shop-item-desc">${item.desc}</div>
            ${action}
        </div>`;
}

// ══════════════════════════════════════════════════
//  ГЛАВНАЯ СТРАНИЦА МАГАЗИНА
//   • hero-заголовок
//   • бегущая строка из карточек случайных артистов, на которых каждую секунду
//     меняются рамка / фон карточки / цвет ника
//   • «Популярное» — самые покупаемые предметы (shop.php?action=popular)
//   • по горизонтальному списку случайных предметов из каждой категории
// ══════════════════════════════════════════════════
const SHOP_HOME_PICK_COUNT = 6;

function _shopShuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}
function _shopRandom(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function _rollHomePicks() {
    const n = SHOP_HOME_PICK_COUNT;
    const themes = [...SHOP_FREE_THEMES, ...SHOP_PAID_THEMES];
    _shopHomePicks = {
        themes:  _shopShuffle(themes).slice(0, n),
        frames:  _shopShuffle(SHOP_FRAMES).slice(0, n),
        bg:      _shopShuffle(SHOP_ARTIST_BG).slice(0, n),
        nick:    _shopShuffle(SHOP_NICK_COLORS).slice(0, n),
        profile: _shopShuffle(SHOP_PROFILE_THEMES).slice(0, n),
    };
}

function _homeBlockHtml(title, tab, cardsHtml, id) {
    return `
        <section class="shop-home-block"${id ? ` id="${id}"` : ''}>
            <div class="shop-home-block-head">
                <h3 class="shop-home-block-title">${title}</h3>
                ${tab ? `<button class="shop-home-more" data-goto-tab="${tab}">Все →</button>` : ''}
            </div>
            <div class="shop-grid shop-hlist">${cardsHtml}</div>
        </section>`;
}

function _renderHomeTab() {
    if (!_shopHomePicks) _rollHomePicks();
    const st = ShopManager.getState();
    const me = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
    const sampleName = _shopEscape(me?.username || 'Никнейм');
    const pk = _shopHomePicks;

    const hero = `
        <section class="shop-hero">
            <h2 class="shop-hero-title"><span class="gradient-text">Твой ник. Твоя рамка. Твои правила.</span></h2>
            <p class="shop-hero-sub">Собери образ, который узнает вся сцена: рамки, фоны, цвета ников и темы сайта — всё в одном месте.</p>
        </section>
        <div class="shop-marquee" id="shop-home-marquee" aria-label="Примеры оформления на карточках артистов">
            <div class="shop-marquee-track" id="shop-home-marquee-track"></div>
        </div>`;

    const popular = `
        <section class="shop-home-block" id="shop-home-popular">
            <div class="shop-home-block-head"><h3 class="shop-home-block-title">🔥 Популярное</h3></div>
            <div class="shop-grid shop-hlist" id="shop-home-popular-list">
                <div class="shop-home-empty">Загрузка…</div>
            </div>
        </section>`;

    return hero + popular
        + _homeBlockHtml('Рамки аватара', 'frames', pk.frames.map(f => _frameCardHtml(f, st.equipped_frame)).join(''))
        + _homeBlockHtml('Темы', 'themes', pk.themes.map(name => _themeCardHtml(name)).join(''))
        + _homeBlockHtml('Оформление карточки', 'bg', pk.bg.map(b => _bgCardHtml(b, st.equipped_artist_bg)).join(''))
        + _homeBlockHtml('Темы релизов', 'releases', ReleaseThemes.catalog.map(t => _releaseLookCard(t)).join(''))
        + _homeBlockHtml('Цвет ника', 'nick', pk.nick.map(n => _nickCardHtml(n, st.equipped_nick_color, sampleName)).join(''))
        + _homeBlockHtml('Оформление профиля', 'profile', pk.profile.map(p => _profileCardHtml(p, st.equipped_profile_theme)).join(''))
        + _homeBlockHtml('Предметы', 'items', _streakCardHtml());
}

// Карточка одного популярного предмета (тип + ключ → готовый HTML) или '' если ключ неизвестен
function _popularCardHtml(entry) {
    const st = ShopManager.getState();
    const me = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
    const badge = `<span class="shop-popular-count" title="Сколько раз купили">🔥 ${entry.count}</span>`;
    const opts = { badge };
    switch (entry.item_type) {
        case 'theme':         return SHOP_PAID_THEMES.includes(entry.item_id) ? _themeCardHtml(entry.item_id, opts) : '';
        case 'frame':         { const m = SHOP_FRAMES.find(x => x.id === entry.item_id); return m ? _frameCardHtml(m, st.equipped_frame, opts) : ''; }
        case 'release_theme': { const m = ReleaseThemes.catalog.find(x => x.id === entry.item_id); return m ? _releaseLookCard(m, opts) : ''; }
        case 'artist_bg':     { const m = SHOP_ARTIST_BG.find(x => x.id === entry.item_id); return m ? _bgCardHtml(m, st.equipped_artist_bg, opts) : ''; }
        case 'nick_color':    { const m = SHOP_NICK_COLORS.find(x => x.id === entry.item_id); return m ? _nickCardHtml(m, st.equipped_nick_color, _shopEscape(me?.username || 'Никнейм'), opts) : ''; }
        case 'profile_theme': { const m = SHOP_PROFILE_THEMES.find(x => x.id === entry.item_id); return m ? _profileCardHtml(m, st.equipped_profile_theme, opts) : ''; }
        default: return '';
    }
}

// Подгрузка динамических частей главной: популярное + бегущая строка
async function _initHomeDynamic() {
    _renderPopularInto();            // из кэша, если он уже есть
    _initShopMarquee();

    if (_shopPopularCache === null) {
        try { _shopPopularCache = await ShopManager.getPopular(10); }
        catch { _shopPopularCache = []; }
        if (_shopActiveTab === 'home') {
            _renderPopularInto();
            if (typeof _bindShopTabEvents === 'function') {
                const content = document.getElementById('shop-tab-content');
                const list = document.getElementById('shop-home-popular-list');
                if (content && list) _bindShopTabEvents(list);
            }
        }
    }
}

function _renderPopularInto() {
    const list = document.getElementById('shop-home-popular-list');
    if (!list || _shopPopularCache === null) return;
    const html = _shopPopularCache.map(_popularCardHtml).join('');
    list.innerHTML = html || `<div class="shop-home-empty">Пока никто ничего не купил — станьте первым!</div>`;
}

// ── Бегущая строка ──
let _shopMarqueeTimer = null;
const SHOP_MARQUEE_CARDS = 10;

function _stopShopMarquee() {
    if (_shopMarqueeTimer) { clearInterval(_shopMarqueeTimer); _shopMarqueeTimer = null; }
}

function _marqueeRollLook(state) {
    state.frame = _shopRandom(SHOP_FRAMES).id;
    state.bg    = _shopRandom(SHOP_ARTIST_BG).id;
    state.nick  = _shopRandom(SHOP_NICK_COLORS).id;
}

function _marqueeApplyLook(card, state) {
    [...SHOP_ARTIST_BG, ...SHOP_ACH_BG].forEach(b => card.classList.remove('artist-bg-' + b.id));
    card.classList.add('artist-bg-' + state.bg);

    const cover = card.querySelector('.user-cover-wrapper');
    if (cover) {
        SHOP_FRAMES.forEach(f => cover.classList.remove('avatar-frame-' + f.id));
        cover.classList.add('avatar-frame-' + state.frame);
    }
    applyNickColorClass(card.querySelector('.user-username'), state.nick);
}

async function _initShopMarquee() {
    const track = document.getElementById('shop-home-marquee-track');
    if (!track || typeof _buildUserCard !== 'function') return;
    _stopShopMarquee();

    if (_shopArtistsCache === null) {
        try { _shopArtistsCache = await apiGetUsers(); }
        catch { _shopArtistsCache = []; }
    }
    // пока грузились артисты, пользователь мог уйти с главной / перерисовать её
    const trackNow = document.getElementById('shop-home-marquee-track');
    if (!trackNow || _shopActiveTab !== 'home') return;

    let artists = _shopShuffle((_shopArtistsCache || []).filter(u => u && u.username));
    if (!artists.length) artists = [{ username: 'Артист', avatar: 'images/default-avatar.png', songs_count: 0, avg_rating: 0 }];
    const states = [];
    for (let i = 0; i < SHOP_MARQUEE_CARDS; i++) {
        const u = artists[i % artists.length];
        const state = { user: u, frame: null, bg: null, nick: null };
        _marqueeRollLook(state);
        states.push(state);
    }

    function buildSet() {
        const frag = document.createDocumentFragment();
        states.forEach((st, i) => {
            const wrap = document.createElement('div');
            wrap.className = 'shop-marquee-item';
            wrap.dataset.idx = i;
            // id: -1 — чтобы карточка не считалась «своей» (бейдж YOU); clone убирает клик по карточке
            const card = _buildUserCard({
                id: -1,
                username: st.user.username,
                avatar: st.user.avatar || 'images/default-avatar.png',
                songs_count: st.user.songs_count || 0,
                avg_rating: st.user.avg_rating || 0,
                created_at: st.user.created_at || null,
                equipped_frame: st.frame,
                equipped_artist_bg: st.bg,
                equipped_nick_color: st.nick,
            }).cloneNode(true);
            card.classList.add('shop-marquee-card');
            wrap.appendChild(card);
            frag.appendChild(wrap);
        });
        return frag;
    }

    trackNow.innerHTML = '';
    trackNow.appendChild(buildSet());
    trackNow.appendChild(buildSet());   // второй комплект — для бесшовной прокрутки (-50%)

    // Каждую секунду все карточки получают новый набор предметов оформления
    _shopMarqueeTimer = setInterval(() => {
        const t = document.getElementById('shop-home-marquee-track');
        if (!t || _shopActiveTab !== 'home' || document.hidden) {
            if (!t || _shopActiveTab !== 'home') _stopShopMarquee();
            return;
        }
        states.forEach(_marqueeRollLook);
        t.querySelectorAll('.shop-marquee-item').forEach(el => {
            const st = states[+el.dataset.idx];
            const card = el.firstElementChild;
            if (st && card) _marqueeApplyLook(card, st);
        });
    }, 1000);
}

// ── ТЕМЫ ──
function _renderThemesTab() {
    const currentTheme = customizationState.theme;
    const baseThemes = [...SHOP_FREE_THEMES, ...SHOP_PAID_THEMES];
    const achThemes = (typeof SHOP_ACH_THEMES !== 'undefined') ? SHOP_ACH_THEMES.map(t => t.name) : [];
    const allNames = [...baseThemes, ...achThemes];
    const ownedNames = allNames.filter(name => ShopManager.isThemeOwned(name));

    const visibleBase = _shopOwnedOnly ? baseThemes.filter(n => ShopManager.isThemeOwned(n)) : baseThemes;
    const visibleAch = _shopOwnedOnly ? achThemes.filter(n => ShopManager.isThemeOwned(n)) : achThemes;

    const { pageItems, page, totalPages } = (typeof pagerSlice === 'function')
        ? pagerSlice('shop-themes', visibleBase)
        : { pageItems: visibleBase, page: 0, totalPages: 1 };

    const cards = pageItems.map(name => _themeCardHtml(name)).join('');
    const achHtml = visibleAch.length
        ? `<div class="shop-exclusive-head">Эксклюзивы · За достижения</div>
           <div class="shop-grid">${visibleAch.map(name => _themeCardHtml(name)).join('')}</div>`
        : '';

    const customUnlocked = ShopManager.isCustomUnlocked();
    const customActive = currentTheme === 'custom';

    return `
        ${_shopFilterBarHtml(allNames.length, ownedNames.length)}
        <div class="shop-preview-row" id="shop-theme-preview-row"></div>
        ${cards ? `<div class="shop-grid">${cards}</div>` : '<div class="shop-home-empty">Нет открытых тем</div>'}
        ${typeof pagerControlsHtml === 'function' ? pagerControlsHtml('shop-themes', page, totalPages) : ''}
        ${achHtml}

        <div class="shop-section-divider"></div>

        <div class="shop-custom-color-block">
            <div class="shop-item-preview shop-item-preview--custom"></div>
            <div class="shop-custom-color-info">
                <div class="shop-item-name">Свой цвет</div>
                <div class="shop-item-desc">Выберите любой акцентный цвет для всего сайта</div>
            </div>
            ${customUnlocked
                ? `<div class="shop-custom-color-controls">
                       <input type="color" id="shop-custom-color-picker" value="${customizationState.accentColor || '#00ff9d'}" title="Основной цвет">
                       <input type="color" id="shop-custom-secondary-picker" value="${localStorage.getItem('secondaryColor') || '#7a04eb'}" title="Доп. цвет">
                       <button class="shop-equip-btn" id="shop-apply-custom-color">${customActive ? 'Обновить' : 'Применить'}</button>
                   </div>`
                : `<button class="shop-buy-btn" data-buy-custom-color="1">${SHOP_CUSTOM_COLOR_PRICE} ${_coinSvg}</button>`
            }
        </div>
    `;
}

// ── РАМКИ ──
function _renderFramesTab() {
    const equipped = ShopManager.getState().equipped_frame;
    const achFrames = (typeof SHOP_ACH_FRAMES !== 'undefined') ? SHOP_ACH_FRAMES : [];
    const allCount = SHOP_FRAMES.length + achFrames.length;
    const ownedCount = [...SHOP_FRAMES, ...achFrames].filter(f => ShopManager.isFrameOwned(f.id)).length;

    const visibleShop = _shopOwnedOnly ? SHOP_FRAMES.filter(f => ShopManager.isFrameOwned(f.id)) : SHOP_FRAMES;
    const visibleAch = _shopOwnedOnly ? achFrames.filter(f => ShopManager.isFrameOwned(f.id)) : achFrames;

    const { pageItems, page, totalPages } = (typeof pagerSlice === 'function')
        ? pagerSlice('shop-frames', visibleShop)
        : { pageItems: visibleShop, page: 0, totalPages: 1 };

    const cards = pageItems.map(f => _frameCardHtml(f, equipped)).join('');
    const achHtml = visibleAch.length
        ? `<div class="shop-exclusive-head">Эксклюзивы · Достижения, премия и колесо</div>
           <div class="shop-grid">${visibleAch.map(f => _frameCardHtml(f, equipped)).join('')}</div>`
        : '';

    const unequipBtn = equipped
        ? `<button class="shop-unequip-btn" id="shop-unequip-frame">Снять рамку</button>`
        : '';

    return `${_shopFilterBarHtml(allCount, ownedCount)}
        <div class="shop-preview-row" id="shop-frames-preview"></div>
        ${cards ? `<div class="shop-grid">${cards}</div>` : (!achHtml ? '<div class="shop-home-empty">У вас пока нет рамок аватара</div>' : '')}
        ${typeof pagerControlsHtml === 'function' ? pagerControlsHtml('shop-frames', page, totalPages) : ''}
        ${achHtml}
        ${unequipBtn}`;
}

function _rarityLabel(rarity) {
    if (rarity === 'legendary') return 'Легендарная';
    if (rarity === 'secret') return 'Секретная';
    if (rarity === 'unique') return 'Уникальная';
    if (rarity === 'elite') return 'Элитная';
    return 'Обычная';
}

// ── ФОН КАРТОЧКИ ──
function _renderArtistBgTab() {
    const equipped = ShopManager.getState().equipped_artist_bg;
    const achBg = (typeof SHOP_ACH_BG !== 'undefined') ? SHOP_ACH_BG : [];
    const allCount = SHOP_ARTIST_BG.length + achBg.length;
    const ownedCount = [...SHOP_ARTIST_BG, ...achBg].filter(b => ShopManager.isArtistBgOwned(b.id)).length;

    const visibleShop = _shopOwnedOnly ? SHOP_ARTIST_BG.filter(b => ShopManager.isArtistBgOwned(b.id)) : SHOP_ARTIST_BG;
    const visibleAch = _shopOwnedOnly ? achBg.filter(b => ShopManager.isArtistBgOwned(b.id)) : achBg;

    const { pageItems, page, totalPages } = (typeof pagerSlice === 'function')
        ? pagerSlice('shop-bg', visibleShop)
        : { pageItems: visibleShop, page: 0, totalPages: 1 };

    const cards = pageItems.map(b => _bgCardHtml(b, equipped)).join('');
    const achHtml = visibleAch.length
        ? `<div class="shop-exclusive-head">Эксклюзивы · Достижения, премия и колесо</div>
           <div class="shop-grid">${visibleAch.map(b => _bgCardHtml(b, equipped)).join('')}</div>`
        : '';

    const unequipBtn = equipped
        ? `<button class="shop-unequip-btn" id="shop-unequip-bg">Сбросить фон</button>`
        : '';

    return `${_shopFilterBarHtml(allCount, ownedCount)}
        <div class="shop-preview-row" id="shop-bg-preview"></div>
        ${cards ? `<div class="shop-grid">${cards}</div>` : (!achHtml ? '<div class="shop-home-empty">У вас пока нет оформлений карточек</div>' : '')}
        ${typeof pagerControlsHtml === 'function' ? pagerControlsHtml('shop-bg', page, totalPages) : ''}
        ${achHtml}
        ${unequipBtn}<div class="shop-hint">Оформление отображается на вашей карточке во вкладке «Артисты»</div>`;
}

// ── ЦВЕТ НИКА ──
function _shopEscape(str) {
    return String(str).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function _renderNickColorsTab() {
    const equipped = ShopManager.getState().equipped_nick_color;
    const achNicks = (typeof SHOP_ACH_NICK !== 'undefined') ? SHOP_ACH_NICK : [];
    const allCount = SHOP_NICK_COLORS.length + achNicks.length;
    const ownedCount = [...SHOP_NICK_COLORS, ...achNicks].filter(n => ShopManager.isNickColorOwned(n.id)).length;

    const visibleShop = _shopOwnedOnly ? SHOP_NICK_COLORS.filter(n => ShopManager.isNickColorOwned(n.id)) : SHOP_NICK_COLORS;
    const visibleAch = _shopOwnedOnly ? achNicks.filter(n => ShopManager.isNickColorOwned(n.id)) : achNicks;

    const { pageItems, page, totalPages } = (typeof pagerSlice === 'function')
        ? pagerSlice('shop-nick', visibleShop)
        : { pageItems: visibleShop, page: 0, totalPages: 1 };
    const me = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
    const sampleName = _shopEscape(me?.username || 'Никнейм');

    const cards = pageItems.map(n => _nickCardHtml(n, equipped, sampleName)).join('');
    const achHtml = visibleAch.length
        ? `<div class="shop-exclusive-head">Эксклюзивы · За достижения и премию</div>
           <div class="shop-grid">${visibleAch.map(n => _achNickCardHtml(n, equipped, sampleName)).join('')}</div>`
        : '';

    const unequipBtn = equipped
        ? `<button class="shop-unequip-btn" id="shop-unequip-nick">Сбросить цвет ника</button>`
        : '';

    return `${_shopFilterBarHtml(allCount, ownedCount)}
        <div class="shop-preview-row" id="shop-nick-preview"></div>
        ${cards ? `<div class="shop-grid">${cards}</div>` : (!achHtml ? '<div class="shop-home-empty">У вас пока нет цветов ника</div>' : '')}
        ${typeof pagerControlsHtml === 'function' ? pagerControlsHtml('shop-nick', page, totalPages) : ''}
        ${achHtml}
        ${unequipBtn}<div class="shop-hint">Цвет ника отображается на вашей карточке во вкладке «Артисты» и в топ-5 артистов на главной</div>`;
}

// ── ОФОРМЛЕНИЕ ПРОФИЛЯ ──
function _renderProfileThemesTab() {
    const equipped = ShopManager.getState().equipped_profile_theme;
    const achProfile = (typeof SHOP_ACH_PROFILE !== 'undefined') ? SHOP_ACH_PROFILE : [];
    const allCount = SHOP_PROFILE_THEMES.length + achProfile.length;
    const ownedCount = [...SHOP_PROFILE_THEMES, ...achProfile].filter(p => ShopManager.isProfileThemeOwned(p.id)).length;

    const visibleShop = _shopOwnedOnly ? SHOP_PROFILE_THEMES.filter(p => ShopManager.isProfileThemeOwned(p.id)) : SHOP_PROFILE_THEMES;
    const visibleAch = _shopOwnedOnly ? achProfile.filter(p => ShopManager.isProfileThemeOwned(p.id)) : achProfile;

    const { pageItems, page, totalPages } = (typeof pagerSlice === 'function')
        ? pagerSlice('shop-profile', visibleShop)
        : { pageItems: visibleShop, page: 0, totalPages: 1 };

    const cards = pageItems.map(p => _profileCardHtml(p, equipped)).join('');
    const achHtml = visibleAch.length
        ? `<div class="shop-exclusive-head">Эксклюзивы · Достижения и премия</div>
           <div class="shop-grid">${visibleAch.map(p => _profileCardHtml(p, equipped)).join('')}</div>`
        : '';

    const unequipBtn = equipped
        ? `<button class="shop-unequip-btn" id="shop-unequip-profile-theme">Сбросить оформление</button>`
        : '';

    return `${_shopFilterBarHtml(allCount, ownedCount)}
        <div class="shop-preview-row" id="shop-profile-preview"></div>
        ${cards ? `<div class="shop-grid">${cards}</div>` : (!achHtml ? '<div class="shop-home-empty">У вас пока нет оформлений профиля</div>' : '')}
        ${typeof pagerControlsHtml === 'function' ? pagerControlsHtml('shop-profile', page, totalPages) : ''}
        ${achHtml}
        ${unequipBtn}<div class="shop-hint">Оформление полностью переопределяет вид страницы вашего профиля и профиля, который видят другие (включая шрифты), — независимо от выбранной темы сайта</div>`;
}

// ── ПРЕДМЕТЫ (расходуемые) ──
function _renderItemsTab() {
    const owned = ShopManager.hasStreakSaver();

    return `<div class="shop-grid">${_streakCardHtml()}
        </div>
        <div class="shop-hint">${owned
            ? 'Сохранение стрика активно — оно сработает автоматически, если вы пропустите день. Потом можно будет купить новое.'
            : 'Спасает стрик, если пропущен ровно один день. Если пропустить два дня подряд, стрик всё равно сгорит.'}</div>`;
}

function _bindShopTabEvents(content) {
    // Фильтр «Все / Мои»
    content.querySelectorAll('[data-shop-owned]').forEach(btn => {
        btn.addEventListener('click', () => {
            const next = btn.dataset.shopOwned === '1';
            if (_shopOwnedOnly === next) return;
            _shopOwnedOnly = next;
            _renderShopTab(true);
        });
    });

    // Кнопка осмотра предмета + клик по превью карточки
    content.querySelectorAll('[data-inspect-kind]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            _openShopInspectModal(btn.dataset.inspectKind, btn.dataset.inspectId);
        });
    });
    content.querySelectorAll('.shop-item-card').forEach(card => {
        const inspectBtn = card.querySelector('[data-inspect-kind]');
        if (!inspectBtn) return;
        const preview = card.querySelector('.shop-item-preview, .shop-frame-preview, .shop-profile-deco-preview, .shop-nick-sample-wrap');
        if (preview) {
            preview.style.cursor = 'pointer';
            preview.addEventListener('click', (e) => {
                e.stopPropagation();
                _openShopInspectModal(inspectBtn.dataset.inspectKind, inspectBtn.dataset.inspectId);
            });
        }
    });

    // Кнопки «Все →» на главной магазина
    content.querySelectorAll('[data-goto-tab]').forEach(btn => {
        btn.addEventListener('click', () => _shopSetTab(btn.dataset.gotoTab));
    });

    // Наведение на карточку рамки — примерка в превью (не сохраняется)
    content.querySelectorAll('[data-frame-id]').forEach(card => {
        const id = card.dataset.frameId;
        card.addEventListener('mouseenter', () => _shopPreviewFrame(id));
        card.addEventListener('mouseleave', () => _shopPreviewFrame(undefined));
    });
    const unequipFramePreviewBtn = content.querySelector('#shop-unequip-frame');
    if (unequipFramePreviewBtn) {
        unequipFramePreviewBtn.addEventListener('mouseenter', () => _shopPreviewFrame(null));
        unequipFramePreviewBtn.addEventListener('mouseleave', () => _shopPreviewFrame(undefined));
    }

    // Наведение на карточку оформления — примерка в превью (не сохраняется)
    content.querySelectorAll('[data-bg-id]').forEach(card => {
        const id = card.dataset.bgId;
        card.addEventListener('mouseenter', () => _shopPreviewBg(id));
        card.addEventListener('mouseleave', () => _shopPreviewBg(undefined));
    });
    const unequipBgPreviewBtn = content.querySelector('#shop-unequip-bg');
    if (unequipBgPreviewBtn) {
        unequipBgPreviewBtn.addEventListener('mouseenter', () => _shopPreviewBg(null));
        unequipBgPreviewBtn.addEventListener('mouseleave', () => _shopPreviewBg(undefined));
    }

    // Наведение на карточку оформления профиля — примерка в превью (не сохраняется)
    content.querySelectorAll('[data-profile-theme-id]').forEach(card => {
        const id = card.dataset.profileThemeId;
        card.addEventListener('mouseenter', () => _shopPreviewProfileTheme(id));
        card.addEventListener('mouseleave', () => _shopPreviewProfileTheme(undefined));
    });
    const unequipProfilePreviewBtn = content.querySelector('#shop-unequip-profile-theme');
    if (unequipProfilePreviewBtn) {
        unequipProfilePreviewBtn.addEventListener('mouseenter', () => _shopPreviewProfileTheme(null));
        unequipProfilePreviewBtn.addEventListener('mouseleave', () => _shopPreviewProfileTheme(undefined));
    }

    // Наведение на карточку темы — превью в блоке сайта сверху
    content.querySelectorAll('.shop-item-card[data-theme]').forEach(card => {
        const name = card.dataset.theme;
        card.addEventListener('mouseenter', () => setThemeSitePreview('shop-theme-preview', name));
        card.addEventListener('mouseleave', () => setThemeSitePreview('shop-theme-preview', undefined));
    });

    // Покупка темы
    content.querySelectorAll('[data-buy-theme]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const name = btn.dataset.buyTheme;
            btn.disabled = true;
            const res = await ShopManager.buyTheme(name);
            btn.disabled = false;
            if (res.success) {
                _shopNotify('Покупка', `Тема куплена: -${name === 'album' ? 1750 : SHOP_THEME_PRICE} 🪙`);
                _refreshShopBalance();
                _renderShopTab();
            } else {
                if (!res.silent) _shopNotify('Магазин', res.error === 'not_enough_coins' ? 'Недостаточно монет' : 'Не удалось купить', 'warning');
            }
        });
    });

    // Применить тему (бесплатную/купленную)
    content.querySelectorAll('[data-equip-theme]').forEach(btn => {
        btn.addEventListener('click', () => {
            const name = btn.dataset.equipTheme;
            if (typeof applyTheme === 'function') applyTheme(name);
            customizationState.theme = name;
            localStorage.setItem('theme', name);
            localStorage.removeItem('accentColor');
            // Сохраняем тему за аккаунтом на сервере — иначе при следующей
            // перезагрузке страницы loadAccountTheme() перетрёт этот выбор
            // старым значением из БД (см. customizations.js/loadAccountTheme).
            if (typeof saveAccountTheme === 'function') saveAccountTheme(name, null);
            _shopNotify('Тема', 'Применена');
            _renderShopTab();
            if (typeof _renderThemeGrid === 'function') _renderThemeGrid();
        });
    });

    // Покупка "свой цвет"
    const buyCustomBtn = content.querySelector('[data-buy-custom-color]');
    if (buyCustomBtn) {
        buyCustomBtn.addEventListener('click', async () => {
            buyCustomBtn.disabled = true;
            const res = await ShopManager.buyCustomColor();
            buyCustomBtn.disabled = false;
            if (res.success) {
                _shopNotify('Покупка', `Свой цвет разблокирован: -${SHOP_CUSTOM_COLOR_PRICE} 🪙`);
                _refreshShopBalance();
                _renderShopTab();
            } else {
                if (!res.silent) _shopNotify('Магазин', res.error === 'not_enough_coins' ? 'Недостаточно монет' : 'Не удалось купить', 'warning');
            }
        });
    }

    // Применить свой цвет
    const applyCustomBtn = content.querySelector('#shop-apply-custom-color');
    if (applyCustomBtn) {
        applyCustomBtn.addEventListener('click', () => {
            const color = document.getElementById('shop-custom-color-picker').value;
            const secondary = document.getElementById('shop-custom-secondary-picker').value;
            customizationState.accentColor = color;
            customizationState.secondaryColor = secondary;
            customizationState.theme = 'custom';
            if (typeof applyCustomColor === 'function') applyCustomColor(color);
            document.documentElement.style.setProperty('--accent-secondary', secondary);
            document.documentElement.style.setProperty('--gradient-end', secondary);
            localStorage.setItem('accentColor', color);
            localStorage.setItem('secondaryColor', secondary);
            localStorage.setItem('theme', 'custom');
            // Сохраняем "свой цвет" за аккаунтом на сервере — иначе при
            // следующей перезагрузке loadAccountTheme() перетрёт его.
            if (typeof saveAccountTheme === 'function') saveAccountTheme('custom', color, secondary);
            _shopNotify('Свой цвет', 'Применён');
            _renderShopTab();
        });
    }

    // Покупка рамки
    content.querySelectorAll('[data-buy-frame]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = btn.dataset.buyFrame;
            const meta = SHOP_FRAMES.find(f => f.id === id);
            btn.disabled = true;
            const res = await ShopManager.buyFrame(id);
            btn.disabled = false;
            if (res.success) {
                const dText = meta.price.diamonds > 0 ? ` и -${meta.price.diamonds} 💎` : '';
                _shopNotify('Покупка', `Рамка «${meta.label}» куплена: -${meta.price.coins} 🪙${dText}`);
                _refreshShopBalance();
                _renderShopTab();
            } else {
                if (!res.silent) _shopNotify('Магазин', res.error === 'not_enough_coins' ? 'Недостаточно монет или бриллиантов' : 'Не удалось купить', 'warning');
            }
        });
    });

    // Надеть рамку
    content.querySelectorAll('[data-equip-frame]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = btn.dataset.equipFrame;
            const res = await ShopManager.equipFrame(id);
            if (res.success) {
                _shopNotify('Рамка', 'Надета');
                _renderShopTab();
            }
        });
    });
    const unequipFrameBtn = content.querySelector('#shop-unequip-frame');
    if (unequipFrameBtn) {
        unequipFrameBtn.addEventListener('click', async () => {
            const res = await ShopManager.equipFrame(null);
            if (res.success) { _shopNotify('Рамка', 'Снята'); _renderShopTab(); }
        });
    }

    content.querySelectorAll('[data-buy-release]').forEach(btn => {
        btn.onclick = async () => {
            const theme = ReleaseThemes.catalog.find(t => t.id === btn.dataset.buyRelease);
            btn.disabled = true;
            const result = await ShopManager.releaseThemeAction('buy', theme.id);
            btn.disabled = false;
            if (result.success) {
                _shopNotify('Тема куплена', '«' + theme.label + '» доступна для всех ваших релизов');
                _refreshShopBalance();
                _renderShopTab();
            } else if (!result.silent) {
                _shopNotify('Магазин', result.error === 'not_enough_coins' ? 'Недостаточно монет' : 'Не удалось купить тему', 'warning');
            }
        };
    });

    // Покупка фона карточки
    content.querySelectorAll('[data-buy-bg]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = btn.dataset.buyBg;
            const meta = SHOP_ARTIST_BG.find(b => b.id === id);
            btn.disabled = true;
            const res = await ShopManager.buyArtistBg(id);
            btn.disabled = false;
            if (res.success) {
                const bp = _bgPrice(meta);
                _shopNotify('Покупка', `Фон «${meta.label}» куплен: -${bp.coins} 🪙${bp.diamonds > 0 ? ` и -${bp.diamonds} 💎` : ''}`);
                _refreshShopBalance();
                _renderShopTab();
            } else {
                if (!res.silent) _shopNotify('Магазин', res.error === 'not_enough_coins' ? 'Недостаточно монет или бриллиантов' : 'Не удалось купить', 'warning');
            }
        });
    });

    // Применить фон карточки
    content.querySelectorAll('[data-equip-bg]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = btn.dataset.equipBg;
            const res = await ShopManager.equipArtistBg(id);
            if (res.success) { _shopNotify('Фон карточки', 'Применён'); _renderShopTab(); }
        });
    });
    const unequipBgBtn = content.querySelector('#shop-unequip-bg');
    if (unequipBgBtn) {
        unequipBgBtn.addEventListener('click', async () => {
            const res = await ShopManager.equipArtistBg(null);
            if (res.success) { _shopNotify('Фон карточки', 'Сброшен'); _renderShopTab(); }
        });
    }

    // Наведение на карточку цвета ника — примерка в превью (не сохраняется)
    content.querySelectorAll('[data-nick-id]').forEach(card => {
        const id = card.dataset.nickId;
        card.addEventListener('mouseenter', () => _shopPreviewNick(id));
        card.addEventListener('mouseleave', () => _shopPreviewNick(undefined));
    });
    const unequipNickPreviewBtn = content.querySelector('#shop-unequip-nick');
    if (unequipNickPreviewBtn) {
        unequipNickPreviewBtn.addEventListener('mouseenter', () => _shopPreviewNick(null));
        unequipNickPreviewBtn.addEventListener('mouseleave', () => _shopPreviewNick(undefined));
    }

    // Покупка цвета ника
    content.querySelectorAll('[data-buy-nick]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = btn.dataset.buyNick;
            const meta = SHOP_NICK_COLORS.find(n => n.id === id);
            btn.disabled = true;
            const res = await ShopManager.buyNickColor(id);
            btn.disabled = false;
            if (res.success) {
                const dText = meta.price.diamonds > 0 ? ` и -${meta.price.diamonds} 💎` : '';
                _shopNotify('Покупка', `Цвет ника «${meta.label}» куплен: -${meta.price.coins} 🪙${dText}`);
                _refreshShopBalance();
                _renderShopTab();
            } else {
                if (!res.silent) _shopNotify('Магазин', res.error === 'not_enough_coins' ? 'Недостаточно монет или бриллиантов' : 'Не удалось купить', 'warning');
            }
        });
    });

    // Надеть / снять цвет ника
    content.querySelectorAll('[data-equip-nick]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const res = await ShopManager.equipNickColor(btn.dataset.equipNick);
            if (res.success) { _shopNotify('Цвет ника', 'Надет'); _renderShopTab(); }
        });
    });
    const unequipNickBtn = content.querySelector('#shop-unequip-nick');
    if (unequipNickBtn) {
        unequipNickBtn.addEventListener('click', async () => {
            const res = await ShopManager.equipNickColor(null);
            if (res.success) { _shopNotify('Цвет ника', 'Сброшен'); _renderShopTab(); }
        });
    }

    // Покупка оформления профиля
    content.querySelectorAll('[data-buy-profile-theme]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = btn.dataset.buyProfileTheme;
            const meta = SHOP_PROFILE_THEMES.find(p => p.id === id);
            btn.disabled = true;
            const res = await ShopManager.buyProfileTheme(id);
            btn.disabled = false;
            if (res.success) {
                _shopNotify('Покупка', `Оформление «${meta.label}» куплено: -${meta.price} 🪙`);
                _refreshShopBalance();
                _renderShopTab();
            } else {
                if (!res.silent) _shopNotify('Магазин', res.error === 'not_enough_coins' ? 'Недостаточно монет' : 'Не удалось купить', 'warning');
            }
        });
    });

    // Покупка «Сохранения стрика»
    const buyStreakSaverBtn = content.querySelector('[data-buy-streak-saver]');
    if (buyStreakSaverBtn) {
        buyStreakSaverBtn.addEventListener('click', async () => {
            buyStreakSaverBtn.disabled = true;
            const res = await ShopManager.buyStreakSaver();
            buyStreakSaverBtn.disabled = false;
            if (res.success) {
                _shopNotify('Покупка', `Сохранение стрика куплено: -${SHOP_STREAK_SAVER.price} 🪙`);
                _refreshShopBalance();
                _renderShopTab();
            } else if (!res.silent) {
                const msg = res.error === 'not_enough_coins' ? 'Недостаточно монет'
                          : res.error === 'already_owned'    ? 'У вас уже есть сохранение стрика'
                          : 'Не удалось купить';
                _shopNotify('Магазин', msg, 'warning');
                if (res.error === 'already_owned') {
                    // Состояние на клиенте устарело — подтягиваем актуальное
                    ShopManager.init().then(() => _renderShopTab());
                }
            }
        });
    }

    // Применить оформление профиля
    content.querySelectorAll('[data-equip-profile-theme]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = btn.dataset.equipProfileTheme;
            const res = await ShopManager.equipProfileTheme(id);
            if (res.success) { _shopNotify('Оформление профиля', 'Применено'); _renderShopTab(); }
        });
    });
    const unequipProfileThemeBtn = content.querySelector('#shop-unequip-profile-theme');
    if (unequipProfileThemeBtn) {
        unequipProfileThemeBtn.addEventListener('click', async () => {
            const res = await ShopManager.equipProfileTheme(null);
            if (res.success) { _shopNotify('Оформление профиля', 'Сброшено'); _renderShopTab(); }
        });
    }
}

// ══════════════════════════════════════════════════
//  МОДАЛКА ОСМОТРА ПРЕДМЕТА
// ══════════════════════════════════════════════════
function _closeShopInspectModal() {
    const bd = document.getElementById('shop-inspect-backdrop');
    if (!bd) return;
    bd.classList.remove('open');
    setTimeout(() => bd.remove(), 280);
}

function _openShopInspectModal(kind, id) {
    const existing = document.getElementById('shop-inspect-backdrop');
    if (existing) existing.remove();

    const st = ShopManager.getState();
    const me = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
    const userAvatar = me?.avatar || 'images/default-avatar.png';
    const userName = me?.username || 'Вы';

    let kindLabel = '', title = '', desc = '', rarity = null, owned = false, active = false;
    let actionHtml = '', exclusiveText = '';
    const stageInner = document.createElement('div');
    stageInner.className = 'shop-inspect-stage-inner';

    if (kind === 'frame') {
        const item = [...SHOP_FRAMES, ...(typeof SHOP_ACH_FRAMES !== 'undefined' ? SHOP_ACH_FRAMES : [])].find(x => x.id === id);
        if (!item) return;
        kindLabel = 'Рамка аватара';
        title = item.label;
        desc = item.desc || '';
        rarity = item.rarity || 'common';
        owned = ShopManager.isFrameOwned(id);
        active = st.equipped_frame === id;
        if (typeof _buildUserCard === 'function') {
            const u = { ..._shopMkPreviewUser(), equipped_frame: id };
            const card = _buildUserCard(u).cloneNode(true);
            card.classList.add('shop-preview-card');
            stageInner.appendChild(card);
        }
        if (owned) {
            actionHtml = active
                ? `<button type="button" class="shop-unequip-btn" id="inspect-unequip">Снять рамку</button>`
                : `<button type="button" class="shop-equip-btn" id="inspect-equip">Надеть рамку</button>`;
        } else if (item.price != null) {
            actionHtml = `<button type="button" class="shop-buy-btn ${item.gem ? 'shop-buy-btn--gem' : ''}" id="inspect-buy">Купить · ${_priceHtml(item.price)}</button>`;
        } else {
            exclusiveText = _shopExclusiveReqText(item);
        }
    } else if (kind === 'bg') {
        const item = [...SHOP_ARTIST_BG, ...(typeof SHOP_ACH_BG !== 'undefined' ? SHOP_ACH_BG : [])].find(x => x.id === id);
        if (!item) return;
        kindLabel = 'Оформление карточки';
        title = item.label;
        desc = item.desc || 'Отображается на вашей карточке на странице «Артисты».';
        rarity = item.rarity || 'common';
        owned = ShopManager.isArtistBgOwned(id);
        active = st.equipped_artist_bg === id;
        if (typeof _buildUserCard === 'function') {
            const u = { ..._shopMkPreviewUser(), equipped_artist_bg: id };
            const card = _buildUserCard(u).cloneNode(true);
            card.classList.add('shop-preview-card');
            stageInner.appendChild(card);
        }
        if (owned) {
            actionHtml = active
                ? `<button type="button" class="shop-unequip-btn" id="inspect-unequip">Сбросить фон</button>`
                : `<button type="button" class="shop-equip-btn" id="inspect-equip">Применить фон</button>`;
        } else if (item.price != null) {
            actionHtml = `<button type="button" class="shop-buy-btn ${item.gem ? 'shop-buy-btn--gem' : ''}" id="inspect-buy">Купить · ${_priceHtml(item.price)}</button>`;
        } else {
            exclusiveText = _shopExclusiveReqText(item);
        }
    } else if (kind === 'nick') {
        const item = [...SHOP_NICK_COLORS, ...(typeof SHOP_ACH_NICK !== 'undefined' ? SHOP_ACH_NICK : [])].find(x => x.id === id);
        if (!item) return;
        kindLabel = 'Цвет никнейма';
        title = item.label;
        desc = item.desc || '';
        rarity = item.rarity || 'common';
        owned = ShopManager.isNickColorOwned(id);
        active = st.equipped_nick_color === id;
        if (typeof _buildUserCard === 'function') {
            const u = { ..._shopMkPreviewUser(), equipped_nick_color: id };
            const card = _buildUserCard(u).cloneNode(true);
            card.classList.add('shop-preview-card');
            stageInner.appendChild(card);
        }
        if (owned) {
            actionHtml = active
                ? `<button type="button" class="shop-unequip-btn" id="inspect-unequip">Сбросить цвет</button>`
                : `<button type="button" class="shop-equip-btn" id="inspect-equip">Надеть цвет</button>`;
        } else if (item.price != null) {
            actionHtml = `<button type="button" class="shop-buy-btn ${item.gem ? 'shop-buy-btn--gem' : ''}" id="inspect-buy">Купить · ${_priceHtml(item.price)}</button>`;
        } else {
            exclusiveText = _shopExclusiveReqText(item);
        }
    } else if (kind === 'profile') {
        const item = [...SHOP_PROFILE_THEMES, ...(typeof SHOP_ACH_PROFILE !== 'undefined' ? SHOP_ACH_PROFILE : [])].find(x => x.id === id);
        if (!item) return;
        kindLabel = 'Оформление профиля';
        title = item.label;
        desc = item.desc || '';
        rarity = item.rarity || null;
        owned = ShopManager.isProfileThemeOwned(id);
        active = st.equipped_profile_theme === id;
        stageInner.innerHTML = `
            <div class="shop-profile-deco-preview shop-profile-deco-preview--inspect profile-deco-${id}">
                <div class="shop-profile-deco-avatar" style="background-image:url('${_shopEscape(userAvatar)}')"></div>
                <div class="shop-profile-deco-name">${_shopEscape(userName)}</div>
            </div>`;
        if (owned) {
            actionHtml = active
                ? `<button type="button" class="shop-unequip-btn" id="inspect-unequip">Сбросить оформление</button>`
                : `<button type="button" class="shop-equip-btn" id="inspect-equip">Применить</button>`;
        } else if (item.price != null) {
            actionHtml = `<button type="button" class="shop-buy-btn" id="inspect-buy">Купить · ${item.price} ${_coinSvg}</button>`;
        } else {
            exclusiveText = _shopExclusiveReqText(item);
        }
    } else if (kind === 'theme') {
        const achMeta = (typeof SHOP_ACH_THEMES !== 'undefined') ? SHOP_ACH_THEMES.find(t => t.name === id) : null;
        const baseMeta = (typeof THEMES !== 'undefined') ? THEMES.find(t => t.name === id) : null;
        const item = achMeta || baseMeta;
        if (!item) return;
        kindLabel = 'Тема сайта';
        title = item.label;
        desc = item.desc || 'Меняет акцентные цвета, градиенты и атмосферу всего сайта.';
        rarity = item.rarity || null;
        owned = ShopManager.isThemeOwned(id);
        active = customizationState.theme === id;
        if (typeof buildThemeSitePreview === 'function') {
            const pv = buildThemeSitePreview('shop-inspect-theme-pv');
            stageInner.appendChild(pv);
            setTimeout(() => setThemeSitePreview('shop-inspect-theme-pv', id), 0);
        }
        if (owned) {
            actionHtml = active
                ? `<span class="shop-item-tag shop-item-tag--owned">✓ Активна сейчас</span>`
                : `<button type="button" class="shop-equip-btn" id="inspect-equip">Применить тему</button>`;
        } else if (achMeta) {
            exclusiveText = _shopExclusiveReqText(achMeta);
        } else {
            const p = id === 'album' ? 1750 : SHOP_THEME_PRICE;
            actionHtml = `<button type="button" class="shop-buy-btn" id="inspect-buy">Купить · ${p} ${_coinSvg}</button>`;
        }
    } else if (kind === 'release') {
        const item = ReleaseThemes.catalog.find(t => t.id === id);
        if (!item) return;
        kindLabel = 'Тема релиза';
        title = item.label;
        desc = 'Оформляет страницу и карточки ваших альбомов. Покупается один раз навсегда.';
        owned = (st.owned_release_themes || []).includes(id);
        stageInner.innerHTML = `<div class="shop-release-inspect-box" data-release-look="${id}"></div>`;
        actionHtml = owned
            ? `<span class="shop-item-tag shop-item-tag--owned">✓ Куплено</span>`
            : `<button type="button" class="shop-buy-btn" id="inspect-buy">Купить · ${_priceHtml(item.price)}</button>`;
    } else {
        return;
    }

    const bd = document.createElement('div');
    bd.id = 'shop-inspect-backdrop';
    bd.className = 'shop-inspect-backdrop';
    bd.innerHTML = `
        <div class="shop-inspect-modal" role="dialog" aria-modal="true" aria-label="${_shopEscape(title)}">
            <button type="button" class="shop-inspect-close" aria-label="Закрыть">×</button>
            <div class="shop-inspect-stage"></div>
            <div class="shop-inspect-info">
                <span class="shop-inspect-kind">${kindLabel}</span>
                <h3 class="shop-inspect-title">${_shopEscape(title)}</h3>
                ${rarity ? `<div class="shop-inspect-meta"><span class="shop-rarity-badge shop-rarity-badge--${rarity}">${_rarityLabel(rarity)}</span></div>` : ''}
                ${desc ? `<p class="shop-inspect-desc">${_shopEscape(desc)}</p>` : ''}
                ${exclusiveText ? `<div class="shop-item-tag">${exclusiveText}</div>` : ''}
                <div class="shop-inspect-actions">${actionHtml}</div>
            </div>
        </div>`;

    const stage = bd.querySelector('.shop-inspect-stage');
    stage.appendChild(stageInner);

    // Мягкий 3D-наклон сцены осмотра за курсором
    if (window.matchMedia('(hover: hover)').matches) {
        stage.addEventListener('pointermove', (e) => {
            if (document.documentElement.classList.contains('perf-mode')) return;
            const r = stage.getBoundingClientRect();
            const x = (e.clientX - r.left) / r.width;
            const y = (e.clientY - r.top) / r.height;
            stageInner.style.setProperty('--rx', `${((0.5 - y) * 10).toFixed(2)}deg`);
            stageInner.style.setProperty('--ry', `${((x - 0.5) * 10).toFixed(2)}deg`);
        });
        stage.addEventListener('pointerleave', () => {
            stageInner.style.setProperty('--rx', '0deg');
            stageInner.style.setProperty('--ry', '0deg');
        });
    }

    bd.addEventListener('click', (e) => { if (e.target === bd) _closeShopInspectModal(); });
    bd.querySelector('.shop-inspect-close').addEventListener('click', _closeShopInspectModal);
    const onKey = (e) => {
        if (e.key === 'Escape') {
            _closeShopInspectModal();
            document.removeEventListener('keydown', onKey);
        }
    };
    document.addEventListener('keydown', onKey);

    // Действия из модалки осмотра
    const buyBtn = bd.querySelector('#inspect-buy');
    if (buyBtn) {
        buyBtn.addEventListener('click', async () => {
            buyBtn.disabled = true;
            let res = { success: false };
            if (kind === 'frame') res = await ShopManager.buyFrame(id);
            else if (kind === 'bg') res = await ShopManager.buyArtistBg(id);
            else if (kind === 'nick') res = await ShopManager.buyNickColor(id);
            else if (kind === 'profile') res = await ShopManager.buyProfileTheme(id);
            else if (kind === 'theme') res = await ShopManager.buyTheme(id);
            else if (kind === 'release') res = await ShopManager.releaseThemeAction('buy', id);
            buyBtn.disabled = false;
            if (res && res.success) {
                _shopNotify('Покупка', `«${title}» теперь в вашей коллекции`);
                _refreshShopBalance();
                _renderShopTab();
                _openShopInspectModal(kind, id);
            } else if (!res?.silent) {
                _shopNotify('Магазин', res?.error === 'not_enough_coins' ? 'Недостаточно монет или бриллиантов' : 'Не удалось купить', 'warning');
            }
        });
    }

    const equipBtn = bd.querySelector('#inspect-equip');
    if (equipBtn) {
        equipBtn.addEventListener('click', async () => {
            if (kind === 'theme') {
                if (typeof applyTheme === 'function') applyTheme(id);
                customizationState.theme = id;
                localStorage.setItem('theme', id);
                localStorage.removeItem('accentColor');
                if (typeof saveAccountTheme === 'function') saveAccountTheme(id, null);
                _shopNotify('Тема', 'Применена');
                _renderShopTab();
                _openShopInspectModal(kind, id);
                return;
            }
            let res = { success: false };
            if (kind === 'frame') res = await ShopManager.equipFrame(id);
            else if (kind === 'bg') res = await ShopManager.equipArtistBg(id);
            else if (kind === 'nick') res = await ShopManager.equipNickColor(id);
            else if (kind === 'profile') res = await ShopManager.equipProfileTheme(id);
            if (res && res.success) {
                _shopNotify(kindLabel, 'Применено');
                _renderShopTab();
                _openShopInspectModal(kind, id);
            }
        });
    }

    const unequipBtn = bd.querySelector('#inspect-unequip');
    if (unequipBtn) {
        unequipBtn.addEventListener('click', async () => {
            let res = { success: false };
            if (kind === 'frame') res = await ShopManager.equipFrame(null);
            else if (kind === 'bg') res = await ShopManager.equipArtistBg(null);
            else if (kind === 'nick') res = await ShopManager.equipNickColor(null);
            else if (kind === 'profile') res = await ShopManager.equipProfileTheme(null);
            if (res && res.success) {
                _shopNotify(kindLabel, 'Сброшено');
                _renderShopTab();
                _openShopInspectModal(kind, id);
            }
        });
    }

    document.body.appendChild(bd);
    requestAnimationFrame(() => bd.classList.add('open'));
}

window.openShopPage = function() {
    initShopPage();
};
