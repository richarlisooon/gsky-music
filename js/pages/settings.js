/* ============================================================================
   Section: appearance and cosmetic settings
   ============================================================================ */

// ========== СТРАНИЦА НАСТРОЕК ==========

const THEMES = [
    { name: 'album', label: 'Альбомная тема', gradient: 'linear-gradient(135deg, #e6a462, #687dd4)' },
    { name: 'cyberpunk',  label: 'Киберпанк',  gradient: 'linear-gradient(135deg, #00ff9d, #7a04eb)' },
    { name: 'retrowave',  label: 'Ретро-Вейв', gradient: 'linear-gradient(135deg, #ff00ff, #00ffff)' },
    { name: 'minimal',    label: 'Минимализм', gradient: 'linear-gradient(135deg, #e0e0e0, #808080)' },
    { name: 'emerald',    label: 'Изумруд',    gradient: 'linear-gradient(135deg, #00ffaa, #0066ff)' },
    { name: 'ruby',       label: 'Рубин',      gradient: 'linear-gradient(135deg, #ff3366, #ffcc00)' },
    { name: 'sapphire',   label: 'Сапфир',     gradient: 'linear-gradient(135deg, #4169e1, #ff1493)', textColor: '#fff' },
    { name: 'gold',       label: 'Золото',     gradient: 'linear-gradient(135deg, #ffd700, #ff4500)' },
    { name: 'neon',       label: 'Неон',       gradient: 'linear-gradient(135deg, #ff00ff, #ffff00)' },
    { name: 'cosmic',     label: 'Космос',     gradient: 'linear-gradient(135deg, #8a2be2, #00ced1)', textColor: '#fff' },
    { name: 'plasma',     label: 'Плазма',     gradient: 'linear-gradient(135deg, #ff6b4a, #ffaa00)' },
    { name: 'sunset',     label: 'Закат',      gradient: 'linear-gradient(135deg, #ff6a00, #ee0979)' },
    { name: 'ocean',      label: 'Океан',      gradient: 'linear-gradient(135deg, #00c6ff, #0072ff)' },
    { name: 'forest',     label: 'Лес',        gradient: 'linear-gradient(135deg, #38ef7d, #11998e)' },
    { name: 'vampire',    label: 'Вампир',     gradient: 'linear-gradient(135deg, #d90429, #1a1a1a)', textColor: '#fff' },
    { name: 'arctic',     label: 'Арктика',    gradient: 'linear-gradient(135deg, #83a4d4, #b6fbff)' },
    { name: 'toxic',      label: 'Токсик',     gradient: 'linear-gradient(135deg, #ccff00, #1a936f)' },
    { name: 'royal',      label: 'Роял',       gradient: 'linear-gradient(135deg, #6a11cb, #2575fc)', textColor: '#fff' },
    { name: 'candy',      label: 'Карамель',   gradient: 'linear-gradient(135deg, #ff6fa5, #fecfef)' },
];

async function initSettingsPage() {
    const page = document.getElementById('settings-page');
    if (!page || page.dataset.initialized) return;
    page.dataset.initialized = '1';

    if (typeof ShopManager !== 'undefined' && !ShopManager.isLoaded()) {
        await ShopManager.init();
    }

    _renderSettingsPage(page);
}

function _renderSettingsPage(page) {
    const normEnabled = typeof NORM !== 'undefined' ? NORM.enabled : (localStorage.getItem('normalization_enabled') !== 'false');

    page.innerHTML = `
        <div class="settings-page-title">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--accent-primary)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="3"/>
                <path d="M19.43 12.98c.04-.32.07-.64.07-.98s-.03-.66-.07-.98l2.11-1.65c.19-.15.24-.42.12-.64l-2-3.46c-.12-.22-.39-.3-.61-.22l-2.49 1c-.52-.4-1.08-.73-1.69-.98l-.38-2.65C14.46 2.18 14.25 2 14 2h-4c-.25 0-.46.18-.49.42l-.38 2.65c-.61.25-1.17.59-1.69.98l-2.49-1c-.23-.09-.49 0-.61.22l-2 3.46c-.12.22-.07.49.12.64l2.11 1.65c-.04.32-.07.65-.07.98s.03.66.07.98l-2.11 1.65c-.19.15-.24.42-.12.64l2 3.46c.12.22.39.3.61.22l2.49-1c.52.4 1.08.73 1.69.98l.38 2.65c.03.24.24.42.49.42h4c.25 0 .46-.18.49-.42l.38-2.65c.61-.25 1.17-.59 1.69-.98l2.49 1c.23.09.49 0 .61-.22l2-3.46c.12-.22.07-.49-.12-.64l-2.11-1.65z"/>
            </svg>
            <span class="gradient-text">НАСТРОЙКИ</span>
        </div>

        <!-- Звук -->
        <div class="settings-section">
            <div class="settings-section-title">${ICO.volume} Звук</div>

            <div class="settings-row">
                <div class="settings-row-info">
                    <div class="settings-row-label">Нормализация громкости</div>
                    <div class="settings-row-desc">Выравнивает громкость между треками. Gain рассчитывается один раз и сохраняется в базе данных.</div>
                    <div class="norm-status-badge ${normEnabled ? 'active' : ''}" id="norm-status-badge">
                        <div class="norm-status-dot"></div>
                        <span id="norm-status-text">${normEnabled ? 'Активна' : 'Отключена'}</span>
                    </div>
                </div>
                <label class="settings-toggle">
                    <input type="checkbox" id="settings-norm-toggle" ${normEnabled ? 'checked' : ''}>
                    <span class="settings-toggle-slider"></span>
                </label>
            </div>
        </div>

        <!-- Темы -->
        <div class="settings-section">
            <div class="settings-section-title">${ICO.palette} Тема оформления</div>
            <div class="settings-preview-row" id="settings-theme-preview-row"></div>
            <div class="settings-themes-grid" id="settings-themes-grid"></div>
            <div id="settings-themes-pager"></div>

            <div class="settings-color-row">
                <span class="settings-color-label">Свой цвет ${(typeof ShopManager !== 'undefined' && !ShopManager.isCustomUnlocked()) ? `<span class="settings-locked-badge">🔒 3125 ${_coinSvg}</span>` : ''}</span>
                <div class="settings-color-pickers">
                    <div class="settings-color-picker-wrap">
                        <input type="color" id="settings-accent-picker" value="${customizationState.accentColor || '#00ff9d'}">
                        <span>основной</span>
                    </div>
                    <div class="settings-color-picker-wrap">
                        <input type="color" id="settings-secondary-picker" value="${localStorage.getItem('secondaryColor') || '#7a04eb'}">
                        <span>доп.</span>
                    </div>
                </div>
                <button class="settings-apply-color-btn" id="settings-apply-color">Применить</button>
            </div>
        </div>

        <!-- Рамки аватара -->
        <div class="settings-section">
            <div class="settings-section-title">${ICO.palette} Рамка аватара</div>
            <div class="settings-preview-row" id="settings-frames-preview"></div>
            <div class="settings-items-grid" id="settings-frames-grid"></div>
            <div id="settings-frames-pager"></div>
        </div>

        <!-- Оформление карточки -->
        <div class="settings-section">
            <div class="settings-section-title">${ICO.palette} Оформление карточки</div>
            <div class="settings-preview-row" id="settings-cards-preview"></div>
            <div class="settings-items-grid settings-items-grid--wide" id="settings-cards-grid"></div>
            <div id="settings-cards-pager"></div>
        </div>

        <!-- Цвет ника -->
        <div class="settings-section">
            <div class="settings-section-title">${ICO.palette} Цвет ника</div>
            <div class="settings-preview-row" id="settings-nick-preview"></div>
            <div class="settings-items-grid settings-items-grid--wide" id="settings-nick-grid"></div>
            <div id="settings-nick-pager"></div>
        </div>

        <!-- Оформление профиля -->
        <div class="settings-section">
            <div class="settings-section-title">${ICO.palette} Оформление профиля</div>
            <div class="settings-preview-row" id="settings-profile-preview"></div>
            <div class="settings-items-grid settings-items-grid--wide" id="settings-profile-theme-grid"></div>
            <div id="settings-profile-pager"></div>
        </div>

        <!-- Интерфейс -->
        <div class="settings-section">
            <div class="settings-section-title">${ICO.settings} Интерфейс</div>
            <div class="settings-row">
                <div class="settings-row-info">
                    <div class="settings-row-label">Режим производительности</div>
                    <div class="settings-row-desc">Отключает вообще все анимации и переходы на всех страницах сайта, blur-эффекты, фоновую анимацию частиц и волновой прогресс-бар (заменяется на обычный). Полезно на слабых устройствах или если сайт подтормаживает.</div>
                </div>
                <label class="settings-toggle">
                    <input type="checkbox" id="settings-perf-toggle" ${localStorage.getItem('perfMode') === 'true' ? 'checked' : ''}>
                    <span class="settings-toggle-slider"></span>
                </label>
            </div>
            <div class="settings-row">
                <div class="settings-row-info">
                    <div class="settings-row-label">Виниловый режим</div>
                    <div class="settings-row-desc">Вращающаяся пластинка вместо обложки в полноэкранном плеере.</div>
                </div>
                <label class="settings-toggle">
                    <input type="checkbox" id="settings-vinyl-toggle" ${localStorage.getItem('vinylMode') === 'true' ? 'checked' : ''}>
                    <span class="settings-toggle-slider"></span>
                </label>
            </div>
            <div class="settings-row">
                <div class="settings-row-info">
                    <div class="settings-row-label">Тема по обложке</div>
                    <div class="settings-row-desc">В деталях альбома и полноэкранном плеере основной и доп. цвет берутся с обложки (два самых частых цвета). При закрытии возвращается тема сайта.</div>
                </div>
                <label class="settings-toggle">
                    <input type="checkbox" id="settings-cover-theme-toggle" ${localStorage.getItem('coverTheme') !== 'false' ? 'checked' : ''}>
                    <span class="settings-toggle-slider"></span>
                </label>
            </div>
        </div>

        <!-- Умная волна -->
        <div class="settings-section">
            <div class="settings-section-title">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:middle;margin-right:6px"><path d="M2 12h2M6.34 6.34l1.42 1.42M12 2v2M17.66 6.34l-1.42 1.42M22 12h-2M17.66 17.66l-1.42-1.42M12 22v-2M6.34 17.66l1.42-1.42"/><circle cx="12" cy="12" r="4"/></svg>
                Умная волна
            </div>
            <div class="settings-row">
                <div class="settings-row-info">
                    <div class="settings-row-label">Не повторять сегодня</div>
                    <div class="settings-row-desc">Треки, уже сыгравшие сегодня в умной волне, не будут добавляться в плейлист повторно. Список сбрасывается в полночь.</div>
                </div>
                <label class="settings-toggle">
                    <input type="checkbox" id="settings-smart-norepeat-toggle" ${localStorage.getItem('smartNoRepeatToday') !== 'false' ? 'checked' : ''}>
                    <span class="settings-toggle-slider"></span>
                </label>
            </div>
        </div>
    `;

    _renderThemeSitePreview();
    _renderThemeGrid();
    _renderFramesGrid();
    _renderCardsGrid();
    _renderNickGrid();
    _renderProfileThemeGrid();
    _bindSettingsEvents();
}

// ── Оформление профиля (по аналогии с рамками/оформлением карточки:
//    без кнопок покупки — купленное применяется кликом, некупленное
//    ведёт в магазин) ──
function _renderProfileThemeGrid() {
    const grid = document.getElementById('settings-profile-theme-grid');
    if (!grid || typeof SHOP_PROFILE_THEMES === 'undefined') return;
    const shopReady = typeof ShopManager !== 'undefined';
    const equipped = shopReady ? ShopManager.getState().equipped_profile_theme : null;
    grid.innerHTML = '';
    _renderProfilePreviewBlock();

    const noneBtn = document.createElement('button');
    noneBtn.className = 'settings-item-btn settings-item-btn--none' + (!equipped ? ' active' : '');
    noneBtn.innerHTML = `<span class="settings-item-preview-rect" style="background:transparent;border:2px dashed var(--border-color)"></span><span class="settings-item-label">По умолчанию</span>`;
    noneBtn.addEventListener('click', () => _equipProfileTheme(null));
    noneBtn.addEventListener('mouseenter', () => _previewProfileTheme(null));
    noneBtn.addEventListener('mouseleave', () => _previewProfileTheme(undefined));
    grid.appendChild(noneBtn);

    const achProfile = (typeof SHOP_ACH_PROFILE !== 'undefined') ? SHOP_ACH_PROFILE : [];
    const allProfileThemes = [...SHOP_PROFILE_THEMES.map(p => ({...p, kind:'shop'})), ...achProfile.map(p => ({...p, kind:'ach'}))];
    const { pageItems, page, totalPages } = (typeof pagerSlice === 'function')
        ? pagerSlice('settings-profile', allProfileThemes)
        : { pageItems: allProfileThemes, page: 0, totalPages: 1 };

    pageItems.forEach(p => {
        const owned = shopReady ? ShopManager.isProfileThemeOwned(p.id) : false;
        const active = equipped === p.id;
        const btn = document.createElement('button');
        btn.className = 'settings-item-btn' + (active ? ' active' : '') + (owned ? '' : ' locked') + (p.rarity ? ` rarity-${p.rarity}` : '');
        btn.innerHTML = `
            <span class="settings-item-preview-rect shop-profile-deco-preview profile-deco-${p.id}">
                <span class="shop-profile-deco-avatar"></span>
            </span>
            <span class="settings-item-label">${p.label}${!owned ? ' <span class="settings-lock-ico">🔒</span>' : ''}</span>
            ${p.rarity ? `<span class="settings-item-rarity settings-item-rarity--${p.rarity}">${_settingsRarityLabel(p.rarity)}</span>` : ''}
            ${!owned ? `<span class="settings-item-req">${p.kind === 'ach' ? _achReqText(p) : `${p.price} ${_coinSvg}`}</span>` : ''}
        `;
        btn.addEventListener('click', () => {
            if (!owned) {
                if (typeof showPlayNotification === 'function') {
                    showPlayNotification('Заблокировано', p.kind === 'ach' ? _achLockedNotify(p) : 'Купите это оформление в разделе «Магазин»', 'warning');
                }
                if (p.kind === 'shop' && typeof navigateTo === 'function') navigateTo('shop');
                return;
            }
            _equipProfileTheme(p.id);
        });
        btn.addEventListener('mouseenter', () => _previewProfileTheme(p.id));
        btn.addEventListener('mouseleave', () => _previewProfileTheme(undefined));
        grid.appendChild(btn);
    });

    if (typeof pagerControlsHtml === 'function') {
        const pagerSlot = document.getElementById('settings-profile-pager');
        if (pagerSlot) {
            pagerSlot.innerHTML = pagerControlsHtml('settings-profile', page, totalPages);
            if (typeof bindPagerControls === 'function') {
                bindPagerControls(pagerSlot, () => _renderProfileThemeGrid());
            }
        }
    }
}

// ── Живое превью оформления профиля (свотч, как в магазине) ──
function _renderProfilePreviewBlock() {
    const wrap = document.getElementById('settings-profile-preview');
    if (!wrap || typeof SHOP_PROFILE_THEMES === 'undefined') return;
    const equipped = (typeof ShopManager !== 'undefined') ? ShopManager.getState().equipped_profile_theme : null;
    wrap.innerHTML = `
        <div class="shop-profile-deco-preview shop-profile-deco-preview--big${equipped ? ' profile-deco-' + equipped : ''}" id="settings-profile-preview-swatch">
            <div class="shop-profile-deco-avatar"></div>
            <div class="shop-profile-deco-name">${(typeof getCurrentUser === 'function' && getCurrentUser()?.username) || 'Вы'}</div>
        </div>`;
    const hint = document.createElement('div');
    hint.className = 'settings-preview-hint';
    hint.textContent = 'Наведите курсор на оформление ниже — здесь появится предпросмотр (без сохранения)';
    wrap.appendChild(hint);
    _ensureSettingsPreviewToggle();
}

// id === undefined → вернуть реально надетое оформление (уход курсора)
function _previewProfileTheme(id) {
    const swatch = document.getElementById('settings-profile-preview-swatch');
    if (!swatch) return;
    _setActiveSettingsPreview('settings-profile-preview');
    const equipped = (typeof ShopManager !== 'undefined') ? ShopManager.getState().equipped_profile_theme : null;
    SHOP_PROFILE_THEMES.forEach(p => swatch.classList.remove('profile-deco-' + p.id));
    if (typeof SHOP_ACH_PROFILE !== 'undefined') SHOP_ACH_PROFILE.forEach(p => swatch.classList.remove('profile-deco-' + p.id));
    const useId = (id !== undefined) ? id : equipped;
    if (useId) swatch.classList.add('profile-deco-' + useId);
}

async function _equipProfileTheme(id) {
    if (typeof ShopManager === 'undefined') return;
    const res = await ShopManager.equipProfileTheme(id);
    if (res && res.success) {
        if (typeof showPlayNotification === 'function') showPlayNotification('Оформление профиля', id ? 'Применено' : 'Сброшено');
        _renderProfileThemeGrid();
    }
}

// ── Живое превью "как будет выглядеть сайт" (наведение на тему) ──
function _renderThemeSitePreview() {
    const wrap = document.getElementById('settings-theme-preview-row');
    if (!wrap || typeof buildThemeSitePreview !== 'function') return;
    wrap.innerHTML = '';
    wrap.appendChild(buildThemeSitePreview('settings-theme-preview'));
    const hint = document.createElement('div');
    hint.className = 'settings-preview-hint';
    hint.textContent = 'Наведите курсор на тему ниже — здесь появится предпросмотр сайта (без сохранения)';
    wrap.appendChild(hint);
}

function _renderThemeGrid() {
    const grid = document.getElementById('settings-themes-grid');
    if (!grid) return;

    const currentTheme = customizationState.theme;
    grid.innerHTML = '';

    const shopReady = typeof ShopManager !== 'undefined';

    // Достижение-темы (SHOP_ACH_THEMES) считаются вместе с обычными при
    // разбиении на страницы, чтобы не заводить отдельный пейджер под них.
    const achThemes = (typeof SHOP_ACH_THEMES !== 'undefined') ? SHOP_ACH_THEMES : [];
    const allThemeEntries = [...THEMES.map(t => ({ ...t, _kind: 'base' })), ...achThemes.map(t => ({ ...t, _kind: 'ach' }))];
    const { pageItems, page, totalPages } = (typeof pagerSlice === 'function')
        ? pagerSlice('settings-themes', allThemeEntries)
        : { pageItems: allThemeEntries, page: 0, totalPages: 1 };

    pageItems.filter(t => t._kind === 'base').forEach(t => {
        const owned = shopReady ? ShopManager.isThemeOwned(t.name) : true;
        const btn = document.createElement('button');
        btn.className = 'settings-theme-btn' + (t.name === currentTheme ? ' active' : '') + (owned ? '' : ' locked');
        btn.dataset.theme = t.name;
        btn.style.background = t.gradient;
        if (t.textColor) btn.style.color = t.textColor;
        btn.innerHTML = owned
            ? `<span class="theme-check">${ICO.check}</span>${t.label}`
            : `<span class="theme-lock">🔒</span>${t.label}<span class="theme-price">${t.name === 'album' ? 1750 : SHOP_THEME_PRICE} ${_coinSvg}</span>`;
        btn.addEventListener('click', () => {
            if (!owned) {
                if (typeof showPlayNotification === 'function') {
                    showPlayNotification('Тема заблокирована', 'Купите эту тему в разделе «Магазин»', 'warning');
                }
                if (typeof navigateTo === 'function') navigateTo('shop');
                return;
            }
            _selectTheme(t.name, btn);
        });
        btn.addEventListener('mouseenter', () => setThemeSitePreview('settings-theme-preview', t.name));
        btn.addEventListener('mouseleave', () => setThemeSitePreview('settings-theme-preview', undefined));
        grid.appendChild(btn);
    });

    // Темы за достижения (SHOP_ACH_THEMES определён в shop.js)
    pageItems.filter(t => t._kind === 'ach').forEach(t => {
        const owned = shopReady ? ShopManager.isThemeOwned(t.name) : false;
        const btn = document.createElement('button');
        btn.className = 'settings-theme-btn' + (t.name === currentTheme ? ' active' : '') + (owned ? '' : ' locked') + ` rarity-${t.rarity}`;
        btn.dataset.theme = t.name;
        btn.style.background = t.gradient;
        btn.innerHTML = owned
            ? `<span class="theme-check">${ICO.check}</span>${t.label}`
            : `<span class="theme-lock">🔒</span>${t.label}<span class="theme-price">${_achReqText(t)}</span>`;
        btn.addEventListener('click', () => {
            if (!owned) {
                if (typeof showPlayNotification === 'function') {
                    showPlayNotification('Тема заблокирована', _achLockedNotify(t), 'warning');
                }
                return;
            }
            _selectTheme(t.name, btn);
        });
        btn.addEventListener('mouseenter', () => setThemeSitePreview('settings-theme-preview', t.name));
        btn.addEventListener('mouseleave', () => setThemeSitePreview('settings-theme-preview', undefined));
        grid.appendChild(btn);
    });

    if (typeof pagerControlsHtml === 'function') {
        const pagerSlot = document.getElementById('settings-themes-pager');
        if (pagerSlot) {
            pagerSlot.innerHTML = pagerControlsHtml('settings-themes', page, totalPages);
            if (typeof bindPagerControls === 'function') {
                bindPagerControls(pagerSlot, () => _renderThemeGrid());
            }
        }
    }
}

// ── Живое превью карточки пользователя (для наведения на рамки/оформления) ──
// Собираем карточку через ту же _buildUserCard(), что рендерит реальные
// карточки на странице «Артисты» — превью выглядит идентично боевой карточке.
// clone убирает click-обработчик, повешенный внутри _buildUserCard — это
// именно превью, клик по нему никуда не должен вести.
function _mkPreviewUserObj() {
    const u = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
    const state = (typeof ShopManager !== 'undefined') ? ShopManager.getState() : {};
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

function _buildSettingsPreviewCard() {
    if (typeof _buildUserCard !== 'function') return null;
    const card = _buildUserCard(_mkPreviewUserObj()).cloneNode(true);
    card.classList.add('settings-preview-card');
    return card;
}

function _renderPreviewBlock(containerId) {
    const wrap = document.getElementById(containerId);
    if (!wrap) return;
    wrap.innerHTML = '';
    const card = _buildSettingsPreviewCard();
    if (!card) return;
    wrap.appendChild(card);
    const hint = document.createElement('div');
    hint.className = 'settings-preview-hint';
    hint.textContent = 'Наведите курсор на вариант ниже — здесь появится предпросмотр (без сохранения)';
    wrap.appendChild(hint);
    _ensureSettingsPreviewToggle();
}

// ── Плавающая кнопка-триггер превью (общая для секций «Рамка» и «Оформление карточки») ──
function _ensureSettingsPreviewToggle() {
    if (document.getElementById('settings-preview-toggle-btn')) return;
    const btn = document.createElement('button');
    btn.id = 'settings-preview-toggle-btn';
    btn.className = 'settings-preview-toggle';
    btn.title = 'Предпросмотр примерки';
    btn.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
    btn.addEventListener('click', () => {
        const open = btn.classList.toggle('open');
        if (open) {
            // Показываем только активную (последнюю наведённую) секцию, остальные держим скрытыми
            const active = _settingsPreviewActive || 'settings-frames-preview';
            document.getElementById(active)?.classList.add('open');
        } else {
            _SETTINGS_PREVIEW_IDS.forEach(id => document.getElementById(id)?.classList.remove('open'));
        }
    });
    document.body.appendChild(btn);
}

// Показывает только одну из превью-панелей за раз — ту, чьи варианты сейчас наводят
const _SETTINGS_PREVIEW_IDS = ['settings-frames-preview', 'settings-cards-preview', 'settings-nick-preview', 'settings-profile-preview'];
let _settingsPreviewActive = null;
function _setActiveSettingsPreview(id) {
    _settingsPreviewActive = id;
    const btn = document.getElementById('settings-preview-toggle-btn');
    if (!btn || !btn.classList.contains('open')) return; // панель закрыта — не открываем самовольно
    _SETTINGS_PREVIEW_IDS.forEach(pid => document.getElementById(pid)?.classList.toggle('open', pid === id));
}

// Временно подменяет рамку в превью-карточке секции «Рамка аватара».
// id === undefined → восстановить реально надетую рамку (уход курсора).
function _previewFrame(id) {
    const wrap = document.querySelector('#settings-frames-preview .user-cover-wrapper');
    if (!wrap) return;
    _setActiveSettingsPreview('settings-frames-preview');
    const equipped = (typeof ShopManager !== 'undefined') ? ShopManager.getState().equipped_frame : null;
    [...SHOP_FRAMES, ...SHOP_ACH_FRAMES].forEach(f => wrap.classList.remove('avatar-frame-' + f.id));
    const useId = (id !== undefined) ? id : equipped;
    if (useId) wrap.classList.add('avatar-frame-' + useId);
}

// Временно подменяет оформление в превью-карточке секции «Оформление карточки».
function _previewCardBg(id) {
    const card = document.querySelector('#settings-cards-preview .settings-preview-card');
    if (!card) return;
    _setActiveSettingsPreview('settings-cards-preview');
    const equipped = (typeof ShopManager !== 'undefined') ? ShopManager.getState().equipped_artist_bg : null;
    [...SHOP_ARTIST_BG, ...SHOP_ACH_BG].forEach(b => card.classList.remove('artist-bg-' + b.id));
    const useId = (id !== undefined) ? id : equipped;
    if (useId) card.classList.add('artist-bg-' + useId);
}

// ── Рамки аватара ──
function _renderFramesGrid() {
    const grid = document.getElementById('settings-frames-grid');
    if (!grid) return;
    const shopReady = typeof ShopManager !== 'undefined';
    const equipped = shopReady ? ShopManager.getState().equipped_frame : null;
    grid.innerHTML = '';
    _renderPreviewBlock('settings-frames-preview');

    // Кнопка "Без рамки"
    const noneBtn = document.createElement('button');
    noneBtn.className = 'settings-item-btn settings-item-btn--none' + (!equipped ? ' active' : '');
    noneBtn.innerHTML = `<span class="settings-item-preview-circle" style="background:transparent;border:2px dashed var(--border-color)"></span><span class="settings-item-label">Без рамки</span>`;
    noneBtn.addEventListener('click', () => _equipFrame(null));
    noneBtn.addEventListener('mouseenter', () => _previewFrame(null));
    noneBtn.addEventListener('mouseleave', () => _previewFrame(undefined));
    grid.appendChild(noneBtn);

    const allFrames = [...SHOP_FRAMES.map(f => ({...f, kind:'shop'})), ...SHOP_ACH_FRAMES.map(f => ({...f, kind:'ach'}))];
    const { pageItems, page, totalPages } = (typeof pagerSlice === 'function')
        ? pagerSlice('settings-frames', allFrames)
        : { pageItems: allFrames, page: 0, totalPages: 1 };

    pageItems.forEach(f => {
        const owned = shopReady ? ShopManager.isFrameOwned(f.id) : false;
        const active = equipped === f.id;
        const btn = document.createElement('button');
        btn.className = 'settings-item-btn' + (active ? ' active' : '') + (owned ? '' : ' locked') + (f.rarity ? ` rarity-${f.rarity}` : '');
        btn.innerHTML = `
            <span class="settings-item-preview-circle shop-frame-avatar avatar-frame-${f.id}"></span>
            <span class="settings-item-label">${f.label}${!owned ? ' <span class="settings-lock-ico">🔒</span>' : ''}</span>
            ${f.rarity ? `<span class="settings-item-rarity settings-item-rarity--${f.rarity}">${_settingsRarityLabel(f.rarity)}</span>` : ''}
            ${!owned ? `<span class="settings-item-req">${f.kind === 'ach' ? _achReqText(f) : `${f.price} ${_coinSvg}`}</span>` : ''}
        `;
        btn.addEventListener('click', () => {
            if (!owned) {
                if (typeof showPlayNotification === 'function') {
                    showPlayNotification('Заблокировано', f.kind === 'ach' ? _achLockedNotify(f) : 'Купите эту рамку в разделе «Магазин»', 'warning');
                }
                if (f.kind === 'shop' && typeof navigateTo === 'function') navigateTo('shop');
                return;
            }
            _equipFrame(f.id);
        });
        // Превью по наведению работает для всех — и купленных, и ещё нет,
        // чтобы можно было посмотреть, как рамка будет выглядеть, перед покупкой.
        btn.addEventListener('mouseenter', () => _previewFrame(f.id));
        btn.addEventListener('mouseleave', () => _previewFrame(undefined));
        grid.appendChild(btn);
    });

    if (typeof pagerControlsHtml === 'function') {
        const pagerSlot = document.getElementById('settings-frames-pager');
        if (pagerSlot) {
            pagerSlot.innerHTML = pagerControlsHtml('settings-frames', page, totalPages);
            if (typeof bindPagerControls === 'function') {
                bindPagerControls(pagerSlot, () => _renderFramesGrid());
            }
        }
    }
}

async function _equipFrame(id) {
    if (typeof ShopManager === 'undefined') return;
    const res = await ShopManager.equipFrame(id);
    if (res && res.success) {
        if (typeof showPlayNotification === 'function') showPlayNotification('Рамка', id ? 'Надета' : 'Снята');
        _renderFramesGrid();
        _renderPreviewBlock('settings-cards-preview'); // синхронизируем вторую превью-карточку — она тоже показывает рамку
        _renderPreviewBlock('settings-nick-preview');
    }
}

// ── Оформление карточки ──
function _renderCardsGrid() {
    const grid = document.getElementById('settings-cards-grid');
    if (!grid) return;
    const shopReady = typeof ShopManager !== 'undefined';
    const equipped = shopReady ? ShopManager.getState().equipped_artist_bg : null;
    grid.innerHTML = '';
    _renderPreviewBlock('settings-cards-preview');

    const noneBtn = document.createElement('button');
    noneBtn.className = 'settings-item-btn settings-item-btn--none' + (!equipped ? ' active' : '');
    noneBtn.innerHTML = `<span class="settings-item-preview-rect" style="background:transparent;border:2px dashed var(--border-color)"></span><span class="settings-item-label">По умолчанию</span>`;
    noneBtn.addEventListener('click', () => _equipCard(null));
    noneBtn.addEventListener('mouseenter', () => _previewCardBg(null));
    noneBtn.addEventListener('mouseleave', () => _previewCardBg(undefined));
    grid.appendChild(noneBtn);

    const allCards = [...SHOP_ARTIST_BG.map(b => ({...b, kind:'shop'})), ...SHOP_ACH_BG.map(b => ({...b, kind:'ach'}))];
    const { pageItems, page, totalPages } = (typeof pagerSlice === 'function')
        ? pagerSlice('settings-cards', allCards)
        : { pageItems: allCards, page: 0, totalPages: 1 };

    pageItems.forEach(b => {
        const owned = shopReady ? ShopManager.isArtistBgOwned(b.id) : false;
        const active = equipped === b.id;
        const btn = document.createElement('button');
        btn.className = 'settings-item-btn' + (active ? ' active' : '') + (owned ? '' : ' locked') + (b.rarity ? ` rarity-${b.rarity}` : '');
        const previewStyle = b.gradient ? `style="background:${b.gradient}"` : '';
        btn.innerHTML = `
            <span class="settings-item-preview-rect shop-item-preview artist-bg-${b.id}" ${previewStyle}>${b.id === 'blockblast_legend' && window.buildBlockBlastRainMarkup ? window.buildBlockBlastRainMarkup() : ''}</span>
            <span class="settings-item-label">${b.label}${!owned ? ' <span class="settings-lock-ico">🔒</span>' : ''}</span>
            ${b.rarity ? `<span class="settings-item-rarity settings-item-rarity--${b.rarity}">${_settingsRarityLabel(b.rarity)}</span>` : ''}
            ${!owned ? `<span class="settings-item-req">${b.kind === 'ach' ? _achReqText(b) : _priceHtml(b.price)}</span>` : ''}
        `;
        btn.addEventListener('click', () => {
            if (!owned) {
                if (typeof showPlayNotification === 'function') {
                    showPlayNotification('Заблокировано', b.kind === 'ach' ? _achLockedNotify(b) : 'Купите это оформление в разделе «Магазин»', 'warning');
                }
                if (b.kind === 'shop' && typeof navigateTo === 'function') navigateTo('shop');
                return;
            }
            _equipCard(b.id);
        });
        btn.addEventListener('mouseenter', () => _previewCardBg(b.id));
        btn.addEventListener('mouseleave', () => _previewCardBg(undefined));
        grid.appendChild(btn);
    });

    if (typeof pagerControlsHtml === 'function') {
        const pagerSlot = document.getElementById('settings-cards-pager');
        if (pagerSlot) {
            pagerSlot.innerHTML = pagerControlsHtml('settings-cards', page, totalPages);
            if (typeof bindPagerControls === 'function') {
                bindPagerControls(pagerSlot, () => _renderCardsGrid());
            }
        }
    }
}

async function _equipCard(id) {
    if (typeof ShopManager === 'undefined') return;
    const res = await ShopManager.equipArtistBg(id);
    if (res && res.success) {
        if (typeof showPlayNotification === 'function') showPlayNotification('Оформление карточки', id ? 'Применено' : 'Сброшено');
        _renderCardsGrid();
        _renderPreviewBlock('settings-frames-preview'); // синхронизируем вторую превью-карточку — она тоже показывает оформление
        _renderPreviewBlock('settings-nick-preview');
    }
}

// ── Цвет ника ──
function _previewNick(id) {
    const el = document.querySelector('#settings-nick-preview .settings-preview-card .user-username');
    if (!el) return;
    _setActiveSettingsPreview('settings-nick-preview');
    const equipped = (typeof ShopManager !== 'undefined') ? ShopManager.getState().equipped_nick_color : null;
    applyNickColorClass(el, (id !== undefined) ? id : equipped);
}

function _renderNickGrid() {
    const grid = document.getElementById('settings-nick-grid');
    if (!grid) return;
    const shopReady = typeof ShopManager !== 'undefined';
    const equipped = shopReady ? ShopManager.getState().equipped_nick_color : null;
    grid.innerHTML = '';
    _renderPreviewBlock('settings-nick-preview');

    const me = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
    const sampleName = String(me?.username || 'Ник').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

    const noneBtn = document.createElement('button');
    noneBtn.className = 'settings-item-btn settings-item-btn--none' + (!equipped ? ' active' : '');
    noneBtn.innerHTML = `<span class="settings-nick-sample" style="color:var(--text-primary)">${sampleName}</span><span class="settings-item-label">По умолчанию</span>`;
    noneBtn.addEventListener('click', () => _equipNick(null));
    noneBtn.addEventListener('mouseenter', () => _previewNick(null));
    noneBtn.addEventListener('mouseleave', () => _previewNick(undefined));
    grid.appendChild(noneBtn);

    const { pageItems, page, totalPages } = (typeof pagerSlice === 'function')
        ? pagerSlice('settings-nick', SHOP_NICK_COLORS)
        : { pageItems: SHOP_NICK_COLORS, page: 0, totalPages: 1 };

    pageItems.forEach(n => {
        const owned = shopReady ? ShopManager.isNickColorOwned(n.id) : false;
        const active = equipped === n.id;
        const btn = document.createElement('button');
        btn.className = 'settings-item-btn' + (active ? ' active' : '') + (owned ? '' : ' locked') + (n.rarity ? ` rarity-${n.rarity}` : '');
        btn.innerHTML = `
            <span class="settings-nick-sample nick-colored nick-color-${n.id}">${sampleName}</span>
            <span class="settings-item-label">${n.label}${!owned ? ' <span class="settings-lock-ico">🔒</span>' : ''}</span>
            ${n.rarity ? `<span class="settings-item-rarity settings-item-rarity--${n.rarity}">${_settingsRarityLabel(n.rarity)}</span>` : ''}
            ${!owned ? `<span class="settings-item-req">${_priceHtml(n.price)}</span>` : ''}
        `;
        btn.addEventListener('click', () => {
            if (!owned) {
                if (typeof showPlayNotification === 'function') showPlayNotification('Заблокировано', 'Купите этот цвет ника в разделе «Магазин»', 'warning');
                if (typeof navigateTo === 'function') navigateTo('shop');
                return;
            }
            _equipNick(n.id);
        });
        btn.addEventListener('mouseenter', () => _previewNick(n.id));
        btn.addEventListener('mouseleave', () => _previewNick(undefined));
        grid.appendChild(btn);
    });

    // Цвета ника за достижения (не продаются, не листаются пейджером)
    const achNicks = (typeof SHOP_ACH_NICK !== 'undefined') ? SHOP_ACH_NICK : [];
    achNicks.forEach(n => {
        const owned = shopReady ? ShopManager.isNickColorOwned(n.id) : false;
        const active = equipped === n.id;
        const btn = document.createElement('button');
        btn.className = 'settings-item-btn' + (active ? ' active' : '') + (owned ? '' : ' locked') + (n.rarity ? ` rarity-${n.rarity}` : '');
        btn.innerHTML = `
            <span class="settings-nick-sample nick-colored nick-color-${n.id}">${sampleName}</span>
            <span class="settings-item-label">${n.label}${!owned ? ' <span class="settings-lock-ico">🔒</span>' : ''}</span>
            ${n.rarity ? `<span class="settings-item-rarity settings-item-rarity--${n.rarity}">${_settingsRarityLabel(n.rarity)}</span>` : ''}
            ${!owned ? `<span class="settings-item-req">${_achReqText(n)}</span>` : ''}
        `;
        btn.addEventListener('click', () => {
            if (!owned) {
                if (typeof showPlayNotification === 'function') showPlayNotification('Заблокировано', _achLockedNotify(n), 'warning');
                return;
            }
            _equipNick(n.id);
        });
        btn.addEventListener('mouseenter', () => _previewNick(n.id));
        btn.addEventListener('mouseleave', () => _previewNick(undefined));
        grid.appendChild(btn);
    });

    if (typeof pagerControlsHtml === 'function') {
        const pagerSlot = document.getElementById('settings-nick-pager');
        if (pagerSlot) {
            pagerSlot.innerHTML = pagerControlsHtml('settings-nick', page, totalPages);
            if (typeof bindPagerControls === 'function') {
                bindPagerControls(pagerSlot, () => _renderNickGrid());
            }
        }
    }
}

async function _equipNick(id) {
    if (typeof ShopManager === 'undefined') return;
    const res = await ShopManager.equipNickColor(id);
    if (res && res.success) {
        if (typeof showPlayNotification === 'function') showPlayNotification('Цвет ника', id ? 'Надет' : 'Сброшен');
        _renderNickGrid();
        _renderPreviewBlock('settings-frames-preview');
        _renderPreviewBlock('settings-cards-preview');
    }
}

function _settingsRarityLabel(rarity) {
    if (rarity === 'secret') return 'Секретная';
    if (rarity === 'unique') return 'Уникальная';
    if (rarity === 'elite') return 'Элитная';
    if (rarity === 'legendary') return 'Легендарная';
    return 'Обычная';
}

// Текст требования для предмета за ачивку: для секретных ачивок название
// достижения не раскрываем — только то, что оно секретное.
function _achReqText(item) {
    if (item.annual) return 'Разблокируется за победу на ежегодной премии G-SKY MUSIC';
    if (item.wheel) return 'Только в колесе удачи';
    return item.rarity === 'secret' ? 'За секретное достижение' : `За ачивку «${item.achName}»`;
}

function _achLockedNotify(item) {
    if (item.annual) return 'Разблокируется за победу на ежегодной премии G-SKY MUSIC';
    if (item.wheel) return 'Этот предмет выпадает только в колесе удачи — крутите его каждый день в профиле';
    return item.rarity === 'secret' ? 'Это секретное достижение — выполните его, чтобы узнать, какое' : `Получите ачивку «${item.achName}»`;
}

function _selectTheme(themeName, clickedBtn) {
    // Убираем active у всех
    document.querySelectorAll('.settings-theme-btn').forEach(b => b.classList.remove('active'));
    clickedBtn.classList.add('active');

    // Применяем через уже существующие функции
    if (typeof applyTheme === 'function') applyTheme(themeName);
    customizationState.theme = themeName;
    localStorage.setItem('theme', themeName);
    localStorage.removeItem('accentColor');

    // Сохраняем тему за аккаунтом на сервере, чтобы при заходе с другого
    // устройства/после выхода-входа применялась именно эта тема
    if (typeof saveAccountTheme === 'function') saveAccountTheme(themeName, null);

    // Убираем active с кнопки в старой панели (если она ещё есть)
    document.querySelectorAll('.theme-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.theme === themeName);
    });

    if (typeof showPlayNotification === 'function') {
        const theme = THEMES.find(t => t.name === themeName) || ((typeof SHOP_ACH_THEMES !== 'undefined') ? SHOP_ACH_THEMES.find(t => t.name === themeName) : null);
        showPlayNotification('Тема', theme ? theme.label : themeName);
    }
}

function _bindSettingsEvents() {
    // Нормализация toggle
    const normToggle = document.getElementById('settings-norm-toggle');
    if (normToggle) {
        normToggle.addEventListener('change', () => {
            const enabled = normToggle.checked;
            localStorage.setItem('normalization_enabled', enabled);

            if (typeof NORM !== 'undefined') {
                NORM.enabled = enabled;
                // Если выключили — сбрасываем gain к 1
                if (!enabled && typeof _gain !== 'undefined' && _gain && typeof _ctx !== 'undefined' && _ctx) {
                    _gain.gain.setValueAtTime(1.0, _ctx.currentTime);
                }
            }

            const badge = document.getElementById('norm-status-badge');
            const text = document.getElementById('norm-status-text');
            if (badge) badge.classList.toggle('active', enabled);
            if (text) text.textContent = enabled ? 'Активна' : 'Отключена';

            if (typeof showPlayNotification === 'function') {
                showPlayNotification(
                    enabled ? 'Нормализация' : 'Нормализация',
                    enabled ? 'Включена' : 'Отключена'
                );
            }
        });
    }

    // Кастомный цвет
    const applyColorBtn = document.getElementById('settings-apply-color');
    if (applyColorBtn) {
        applyColorBtn.addEventListener('click', () => {
            if (typeof ShopManager !== 'undefined' && !ShopManager.isCustomUnlocked()) {
                if (typeof showPlayNotification === 'function') {
                    showPlayNotification('Свой цвет заблокирован', 'Разблокируйте его в разделе «Магазин» за 3125 монет', 'warning');
                }
                if (typeof navigateTo === 'function') navigateTo('shop');
                return;
            }
            const primary   = document.getElementById('settings-accent-picker').value;
            const secondary = document.getElementById('settings-secondary-picker').value;

            customizationState.accentColor = primary;
            customizationState.secondaryColor = secondary;
            customizationState.theme = 'custom';
            localStorage.setItem('accentColor', primary);
            localStorage.setItem('secondaryColor', secondary);
            localStorage.setItem('theme', 'custom');

            if (typeof applyCustomColor === 'function') applyCustomColor(primary);

            // Сохраняем "свой цвет" за аккаунтом на сервере
            if (typeof saveAccountTheme === 'function') saveAccountTheme('custom', primary, secondary);

            // Применяем доп. цвет отдельно поверх
            document.documentElement.style.setProperty('--accent-secondary', secondary);
            document.documentElement.style.setProperty('--gradient-end', secondary);

            // Убираем active у тем
            document.querySelectorAll('.settings-theme-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.theme-btn').forEach(b => b.classList.remove('active'));

            if (typeof showPlayNotification === 'function') {
                showPlayNotification('Свой цвет', 'Применён');
            }
        });
    }

    // Режим производительности — убирает тяжёлые анимации/blur
    const perfToggle = document.getElementById('settings-perf-toggle');
    if (perfToggle) {
        perfToggle.addEventListener('change', () => {
            const enabled = perfToggle.checked;
            localStorage.setItem('perfMode', enabled);
            document.documentElement.classList.toggle('perf-mode', enabled);
            // Переключаем волновой прогресс-бар на обычный (и обратно) на лету
            if (typeof window.setWaveProgressPerfMode === 'function') {
                window.setWaveProgressPerfMode(enabled);
            }
            if (typeof showPlayNotification === 'function') {
                showPlayNotification('Режим производительности', enabled ? 'Включён' : 'Отключён');
            }
        });
    }

    // Виниловый режим
    const vinylToggle = document.getElementById('settings-vinyl-toggle');
    if (vinylToggle) {
        vinylToggle.addEventListener('change', () => {
            const enabled = vinylToggle.checked;
            localStorage.setItem('vinylMode', enabled);
            // Синхронизируем со старым тоглом если есть
            const oldToggle = document.getElementById('vinyl-mode-toggle');
            if (oldToggle) {
                oldToggle.checked = enabled;
                oldToggle.dispatchEvent(new Event('change'));
            }
            if (typeof showPlayNotification === 'function') {
                showPlayNotification('Виниловый режим', enabled ? 'Включён' : 'Отключён');
            }
        });
    }

    // Тема по обложке (детали альбома + фулл-плеер)
    const coverThemeToggle = document.getElementById('settings-cover-theme-toggle');
    if (coverThemeToggle) {
        coverThemeToggle.addEventListener('change', () => {
            const enabled = coverThemeToggle.checked;
            localStorage.setItem('coverTheme', enabled ? 'true' : 'false');
            if (typeof refreshCoverTheme === 'function') refreshCoverTheme();
            if (typeof showPlayNotification === 'function') {
                showPlayNotification('Тема по обложке', enabled ? 'Включена' : 'Отключена');
            }
        });
    }

    // Умная волна — не повторять сегодня
    const noRepeatToggle = document.getElementById('settings-smart-norepeat-toggle');
    if (noRepeatToggle) {
        noRepeatToggle.addEventListener('change', () => {
            const enabled = noRepeatToggle.checked;
            localStorage.setItem('smartNoRepeatToday', enabled ? 'true' : 'false');
            if (typeof showPlayNotification === 'function') {
                showPlayNotification('Умная волна', enabled ? 'Не повторять сегодня: вкл.' : 'Не повторять сегодня: выкл.');
            }
        });
    }
}

// Вызывается при навигации на страницу
window.openSettingsPage = async function() {
    await initSettingsPage();
    // Обновляем сетку тем на случай покупок в магазине с прошлого визита
    if (typeof ShopManager !== 'undefined' && !ShopManager.isLoaded()) {
        await ShopManager.init();
    }
    _renderThemeGrid();
    _renderFramesGrid();
    _renderCardsGrid();
    _renderNickGrid();
    _renderProfileThemeGrid();
    const badge = document.getElementById('norm-status-badge');
    const text  = document.getElementById('norm-status-text');
    const toggle = document.getElementById('settings-norm-toggle');
    if (typeof NORM !== 'undefined' && badge && text && toggle) {
        badge.classList.toggle('active', NORM.enabled);
        text.textContent = NORM.enabled ? 'Активна' : 'Отключена';
        toggle.checked = NORM.enabled;
    }
};
