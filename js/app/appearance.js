/* ============================================================================
   Section: themes and profile customization
   ============================================================================ */

// Инициализация кастомизации
function initCustomization() {

    // Применяем сохраненную тему
    if (customizationState.theme === 'custom') {
        applyCustomColor(customizationState.accentColor);
    } else {
        applyTheme(customizationState.theme);
    }

    // Создаем кнопку и панель, если их нет
    createCustomizationElements();

    // Настраиваем обработчики
    setupCustomizationHandlers();

    // Включаем плавную интерполяцию цветовых переменных темы только после
    // первой отрисовки, чтобы при старте страницы не было лишнего мигания.
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            document.documentElement.classList.add('theme-transitions-ready');
        });
    });
}

// Создание элементов кастомизации
// Кнопка и панель больше не нужны — всё перенесено на страницу настроек (/settings)
function createCustomizationElements() {
    // Скрываем старую плавающую кнопку если вдруг появилась
    const oldBtn = document.getElementById('customization-toggle');
    if (oldBtn) oldBtn.style.display = 'none';
    const oldPanel = document.getElementById('customization-panel');
    if (oldPanel) oldPanel.style.display = 'none';
    return; // больше не создаём старый UI
    // Создаем кнопку если её нет
    if (!document.getElementById('customization-toggle')) {
        const toggleBtn = document.createElement('button');
        toggleBtn.className = 'customization-toggle';
        toggleBtn.id = 'customization-toggle';
        toggleBtn.setAttribute('aria-label', 'Настройки темы');

        // SVG для шестеренки
        const svgNS = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(svgNS, 'svg');
        svg.setAttribute('width', '24');
        svg.setAttribute('height', '24');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'currentColor');

        const path = document.createElementNS(svgNS, 'path');
        path.setAttribute('d', 'M19.43 12.98c.04-.32.07-.64.07-.98s-.03-.66-.07-.98l2.11-1.65c.19-.15.24-.42.12-.64l-2-3.46c-.12-.22-.39-.3-.61-.22l-2.49 1c-.52-.4-1.08-.73-1.69-.98l-.38-2.65C14.46 2.18 14.25 2 14 2h-4c-.25 0-.46.18-.49.42l-.38 2.65c-.61.25-1.17.59-1.69.98l-2.49-1c-.23-.09-.49 0-.61.22l-2 3.46c-.13.22-.07.49.12.64l2.11 1.65c-.04.32-.07.65-.07.98s.03.66.07.98l-2.11 1.65c-.19.15-.24.42-.12.64l2 3.46c.12.22.39.3.61.22l2.49-1c.52.4 1.08.73 1.69.98l.38 2.65c.03.24.24.42.49.42h4c.25 0 .46-.18.49-.42l.38-2.65c.61-.25 1.17-.59 1.69-.98l2.49 1c.23.09.49 0 .61-.22l2-3.46c.12-.22.07-.49-.12-.64l-2.11-1.65zM12 15.5c-1.93 0-3.5-1.57-3.5-3.5s1.57-3.5 3.5-3.5 3.5 1.57 3.5 3.5-1.57 3.5-3.5 3.5z');

        svg.appendChild(path);
        toggleBtn.appendChild(svg);
        document.body.appendChild(toggleBtn);
    }

    // Создаем панель если её нет
    if (!document.getElementById('customization-panel')) {
        const panel = document.createElement('div');
        panel.className = 'customization-panel';
        panel.id = 'customization-panel';
        panel.style.display = 'none';

        // Заголовок
        const header = document.createElement('div');
        header.className = 'customization-header';

        const title = document.createElement('h3');
        title.className = 'gradient-text';
        title.textContent = 'НАСТРОЙКА ТЕМЫ';

        const closeBtn = document.createElement('button');
        closeBtn.className = 'close-customization-btn';
        closeBtn.innerHTML = '&times;';

        header.appendChild(title);
        header.appendChild(closeBtn);
        panel.appendChild(header);

        // Готовые темы
        const presets = document.createElement('div');
        presets.className = 'theme-presets';

        const presetsTitle = document.createElement('h4');
        presetsTitle.textContent = 'Готовые темы';
        presets.appendChild(presetsTitle);

        const themeGrid = document.createElement('div');
        themeGrid.className = 'theme-grid';

        const themes = [
            { name: 'cyberpunk', label: 'КИБЕРПАНК', gradient: 'linear-gradient(135deg, #00ff9d, #7a04eb)' },
            { name: 'retrowave', label: 'РЕТРО-ВЕЙВ', gradient: 'linear-gradient(135deg, #ff00ff, #00ffff)' },
            { name: 'minimal', label: 'МИНИМАЛИЗМ', gradient: 'linear-gradient(135deg, #e0e0e0, #808080)' },
            { name: 'emerald', label: 'ИЗУМРУД', gradient: 'linear-gradient(135deg, #00ffaa, #0066ff)' },
            { name: 'ruby', label: 'РУБИН', gradient: 'linear-gradient(135deg, #ff3366, #ffcc00)' },
            { name: 'sapphire', label: 'САПФИР', gradient: 'linear-gradient(135deg, #4169e1, #ff1493)' },
            { name: 'gold', label: 'ЗОЛОТО', gradient: 'linear-gradient(135deg, #ffd700, #ff4500)' },
            { name: 'neon', label: 'НЕОН', gradient: 'linear-gradient(135deg, #ff00ff, #ffff00)' },
            { name: 'cosmic', label: 'КОСМОС', gradient: 'linear-gradient(135deg, #8a2be2, #00ced1)' },
            { name: 'plasma', label: 'ПЛАЗМА', gradient: 'linear-gradient(135deg, #ff6b4a, #ffaa00)' }
        ];

        themes.forEach(theme => {
            const btn = document.createElement('button');
            btn.className = 'theme-btn';
            btn.dataset.theme = theme.name;
            btn.style.background = theme.gradient;
            btn.textContent = theme.label;

            if (theme.name === customizationState.theme) {
                btn.classList.add('active');
            }

            themeGrid.appendChild(btn);
        });

        presets.appendChild(themeGrid);
        panel.appendChild(presets);

        // Color picker
        const colorSection = document.createElement('div');
        colorSection.className = 'color-picker-section';

        const colorTitle = document.createElement('h4');
        colorTitle.textContent = 'Свой цвет';
        colorSection.appendChild(colorTitle);

        const colorContainer = document.createElement('div');
        colorContainer.className = 'color-picker-container';

        const colorInput = document.createElement('input');
        colorInput.type = 'color';
        colorInput.id = 'accent-color-picker';
        colorInput.value = customizationState.accentColor;

        // Превью второго цвета
        const secPreview = document.createElement('div');
        secPreview.id = 'secondary-color-preview';
        secPreview.title = 'Второй цвет (генерируется автоматически)';
        secPreview.style.cssText = 'width:50px;height:50px;border-radius:10px;border:2px solid var(--accent-primary);flex-shrink:0;transition:background 0.3s;background:' + generateSecondaryColor(customizationState.accentColor);

        const applyBtn = document.createElement('button');
        applyBtn.id = 'apply-custom-color';
        applyBtn.className = 'apply-color-btn';
        applyBtn.textContent = 'Применить';

        colorContainer.appendChild(colorInput);
        colorContainer.appendChild(secPreview);
        colorContainer.appendChild(applyBtn);
        colorSection.appendChild(colorContainer);
        panel.appendChild(colorSection);

        document.body.appendChild(panel);
    }
}

// Настройка обработчиков
function toggleCustomizationPanel() {
    const panel = document.getElementById('customization-panel');
    if (!panel) return;
    panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
}

function setupCustomizationHandlers() {
    const toggleBtn = document.getElementById('customization-toggle');

    // Снимаем старый обработчик если был, вешаем свежий
    if (toggleBtn) {
        const newBtn = toggleBtn.cloneNode(true);
        toggleBtn.parentNode.replaceChild(newBtn, toggleBtn);
        newBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleCustomizationPanel();
        });
    }

    // Кнопка закрытия панели
    document.addEventListener('click', (e) => {
        if (e.target.classList.contains('close-customization-btn')) {
            const panel = document.getElementById('customization-panel');
            if (panel) panel.style.display = 'none';
        }
    });

    // Закрытие при клике вне панели
    document.addEventListener('click', (e) => {
        const panel = document.getElementById('customization-panel');
        const btn = document.getElementById('customization-toggle');
        if (panel && panel.style.display === 'block') {
            if (!panel.contains(e.target) && (!btn || (!btn.contains(e.target) && e.target !== btn))) {
                panel.style.display = 'none';
            }
        }
    });

    // Выбор готовой темы
    document.querySelectorAll('.theme-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const theme = btn.dataset.theme;
            customizationState.theme = theme;

            document.querySelectorAll('.theme-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            applyTheme(theme);

            localStorage.setItem('theme', theme);
            // Убираем кастомный цвет из localStorage при выборе стандартной темы
            localStorage.removeItem('accentColor');

            // Показываем уведомление
            saveAccountTheme(theme, null);
            showPlayNotification('Тема изменена', `Активирована тема: ${btn.textContent}`);
        });
    });

    // Применение своего цвета
    const applyColorBtn = document.getElementById('apply-custom-color');
    const colorInput = document.getElementById('accent-color-picker');

    // Превью второго цвета при изменении пикера
    if (colorInput) {
        colorInput.addEventListener('input', () => {
            const sec = generateSecondaryColor(colorInput.value);
            const preview = document.getElementById('secondary-color-preview');
            if (preview) preview.style.background = sec;
        });
    }

    if (applyColorBtn) {
        applyColorBtn.addEventListener('click', () => {
            const color = document.getElementById('accent-color-picker').value;
            customizationState.accentColor = color;
            customizationState.theme = 'custom';

            applyCustomColor(color);

            localStorage.setItem('accentColor', color);
            localStorage.setItem('theme', 'custom');

            document.querySelectorAll('.theme-btn').forEach(b => b.classList.remove('active'));

            const sec = generateSecondaryColor(color);
            if (typeof saveAccountTheme === 'function') saveAccountTheme('custom', color, localStorage.getItem('secondaryColor') || sec);
            showPlayNotification('Свой цвет', `Основной + доп. цвет применены`);
        });
    }
}

// Сброс кастомных CSS-переменных (нужно при переключении со своего цвета на стандартную тему)
function resetCustomProperties() {
    const root = document.documentElement;
    const customProps = [
        '--accent-primary',
        '--accent-secondary',
        '--accent-glow',
        '--accent-glow-strong',
        '--gradient-start',
        '--gradient-end',
        '--border-color',
        '--shadow-color',
        '--progress-color',
        '--btn-text-color',
        '--text-on-primary',
        '--text-on-secondary',
        '--bg-secondary',
        '--bg-primary',
        '--text-on-bg-secondary',
        // Alpha-варианты тоже нужно сбрасывать — иначе они застревают
        // как inline styles и перебивают правила стандартной темы
        '--accent-05',
        '--accent-10',
        '--accent-15',
        '--accent-20',
        '--accent-25',
        '--accent-30',
        '--accent-40',
        '--accent-50',
        '--accent-60',
        '--accent-70',
        '--accent-80',
        '--logo-filter',
        // Переменные полноценной темы по обложке — тоже сбрасывать,
        // иначе после закрытия альбома фон/тексты останутся от обложки
        '--accent-tertiary',
        '--bg-card',
        '--bg-overlay',
        '--text-primary',
        '--text-secondary',
        '--text-muted',
        '--favorite-color',
    ];
    customProps.forEach(prop => root.style.removeProperty(prop));
}

// Применение темы
function applyTheme(theme) {
    const root = document.documentElement;

    // Защита от применения платной темы, которая не куплена на этом аккаунте.
    // Если ShopManager уже загрузил состояние покупок и тема не в списке
    // бесплатных/купленных — откатываемся на дефолтную бесплатную тему.
    // (UI в настройках и так блокирует клик по неоплаченной теме, но это
    // легко обойти через localStorage/консоль, поэтому проверяем и здесь —
    // в самой точке применения темы, а не только в обработчике клика.)
    if (typeof ShopManager !== 'undefined' && ShopManager.isLoaded() && !ShopManager.isThemeOwned(theme)) {
        theme = 'cyberpunk';
        customizationState.theme = theme;
        localStorage.setItem('theme', theme);
    }

    // Сбрасываем inline кастомные переменные, чтобы стандартная тема через data-theme работала корректно
    resetCustomProperties();

    root.setAttribute('data-theme', theme);
    if (theme === 'album') applyAlbumPalette();

    updateGradientText();
    // Тема аккаунта может догрузиться с сервера уже после открытия альбома —
    // не даём ей стереть палитру обложки, пока альбом/плеер открыт
    if (coverThemeActive) refreshCoverTheme();
}

// Ревалидация уже применённой темы после загрузки данных о покупках с сервера.
// Нужна на случай, если тема была применена ДО того, как ShopManager успел
// загрузиться (например, при первой отрисовке страницы из localStorage) —
// чтобы неоплаченная тема не осталась висеть до следующего клика по кнопке.
function revalidateThemeOwnership() {
    if (typeof ShopManager === 'undefined' || !ShopManager.isLoaded()) return;
    if (customizationState.theme === 'custom') {
        if (!ShopManager.isCustomUnlocked()) applyCustomColor(customizationState.accentColor); // сама решит откатить
        return;
    }
    if (!ShopManager.isThemeOwned(customizationState.theme)) {
        applyTheme(customizationState.theme); // applyTheme сам откатит на бесплатную тему
    }
}

// ========== ТЕМА ПРИВЯЗАНА К АККАУНТУ (сервер), а не к браузеру ==========

/**
 * Сохраняет выбранную тему за текущим аккаунтом на сервере.
 * Вызывается сразу после локального применения темы (см. settings-page.js).
 */
async function saveAccountTheme(themeName, accentColor, secondaryColor) {
    // Доп. цвет нужен только для "своего цвета"; если не передан — берём текущий
    if (themeName === 'custom' && !secondaryColor) {
        secondaryColor = customizationState.secondaryColor || localStorage.getItem('secondaryColor') || null;
    }
    if (themeName === 'album') {
        accentColor = document.documentElement.style.getPropertyValue('--accent-primary');
        secondaryColor = document.documentElement.style.getPropertyValue('--accent-secondary');
    } else if (themeName !== 'custom') secondaryColor = null;
    const user = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
    if (!user?.id) return;
    try {
        const response = await fetch('../api/theme.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'set',
                user_id: user.id,
                theme: themeName,
                accent_color: accentColor,
                secondary_color: secondaryColor,
            }),
        });
        const result = await response.json();
        if (!result.success) throw new Error(result.error || 'theme_save_failed');
    } catch (e) {
        console.warn('Не удалось сохранить тему аккаунта', e);
        // Сеть недоступна — тема останется применённой локально до следующей попытки
    }
}

/**
 * Подтягивает тему, сохранённую за аккаунтом на сервере, и применяет её.
 * Вызывается после успешного логина/восстановления сессии (см. auth.js),
 * чтобы на новом устройстве/после выхода-входа сразу была тема аккаунта,
 * а не тема, оставшаяся в localStorage от предыдущего пользователя браузера.
 */
async function loadAccountTheme() {
    const user = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
    if (!user?.id) return;
    try {
        const res = await fetch(`../api/theme.php?action=get&user_id=${user.id}`);
        const data = await res.json();
        if (!data?.success || String(getCurrentUser()?.id) !== String(user.id)) return;

        const theme = data.theme || 'cyberpunk';
        if (theme === 'album') {
            const colors = [data.accent_color, data.secondary_color];
            if (colors.every(c => /^#[0-9a-f]{6}$/i.test(c || ''))) {
                localStorage.setItem('albumThemePalette', JSON.stringify(colors));
            }
        }
        customizationState.theme = theme;
        localStorage.setItem('theme', theme);

        if (theme === 'custom' && data.accent_color) {
            customizationState.accentColor = data.accent_color;
            localStorage.setItem('accentColor', data.accent_color);
            // Доп. цвет аккаунта кладём в localStorage ДО applyCustomColor — она читает его оттуда.
            // Если на сервере его нет — убираем чужое значение, пусть сгенерируется из основного.
            if (data.secondary_color) {
                customizationState.secondaryColor = data.secondary_color;
                localStorage.setItem('secondaryColor', data.secondary_color);
            } else {
                customizationState.secondaryColor = null;
                localStorage.removeItem('secondaryColor');
            }
            applyCustomColor(data.accent_color);
            const secPickerEl = document.getElementById('secondary-color-picker');
            if (secPickerEl && data.secondary_color) secPickerEl.value = data.secondary_color;
        } else {
            localStorage.removeItem('accentColor');
            applyTheme(theme);
        }
    } catch (e) {
        // Не удалось получить тему с сервера — остаётся то, что применено локально
    }
}

// Конвертация hex → HSL и обратно для генерации второго цвета
function hexToHsl(hex) {
    hex = hex.replace('#', '');
    let r = parseInt(hex.substring(0, 2), 16) / 255;
    let g = parseInt(hex.substring(2, 4), 16) / 255;
    let b = parseInt(hex.substring(4, 6), 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h, s, l = (max + min) / 2;
    if (max === min) {
        h = s = 0;
    } else {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
            case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
            case g: h = ((b - r) / d + 2) / 6; break;
            case b: h = ((r - g) / d + 4) / 6; break;
        }
    }
    return [h * 360, s * 100, l * 100];
}

function hslToHex(h, s, l) {
    h /= 360; s /= 100; l /= 100;
    let r, g, b;
    if (s === 0) {
        r = g = b = l;
    } else {
        const hue2rgb = (p, q, t) => {
            if (t < 0) t += 1;
            if (t > 1) t -= 1;
            if (t < 1/6) return p + (q - p) * 6 * t;
            if (t < 1/2) return q;
            if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
            return p;
        };
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        r = hue2rgb(p, q, h + 1/3);
        g = hue2rgb(p, q, h);
        b = hue2rgb(p, q, h - 1/3);
    }
    return '#' + [r, g, b].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}

// Генерирует второй цвет: поворот оттенка на 150°, насыщенность и яркость подстраиваются
function generateSecondaryColor(hex, mode) {
    let [h, s, l] = hexToHsl(hex);
    mode = mode || customizationState.secondaryMode || 'complementary';

    switch (mode) {
        case 'complementary':
            // Классическая противоположность на цветовом круге
            h = (h + 180) % 360;
            break;
        case 'triadic':
            // 120° — яркие насыщенные сочетания
            h = (h + 120) % 360;
            break;
        case 'analogous':
            // Соседний оттенок — мягко и гармонично
            h = (h + 45) % 360;
            s = Math.min(100, s + 10);
            break;
        case 'monochrome':
            // Тот же оттенок, другая яркость
            l = l > 50 ? Math.max(15, l - 35) : Math.min(85, l + 35);
            s = Math.max(20, s - 10);
            break;
        default:
            h = (h + 180) % 360;
    }

    return hslToHex(h, s, l);
}

// Применение кастомного цвета
function applyCustomColor(color) {
    const root = document.documentElement;

    // Как и с темами: если "свой цвет" не куплен на этом аккаунте — не даём
    // применить его в обход клика по кнопке (localStorage/консоль обходят UI).
    if (typeof ShopManager !== 'undefined' && ShopManager.isLoaded() && !ShopManager.isCustomUnlocked()) {
        applyTheme('cyberpunk');
        return;
    }

    // Слишком тёмный (вплоть до чёрного) основной цвет выглядит плохо — не видно
    // свечения/акцента, кнопки теряются на фоне. Не блокируем выбор, а просто
    // поднимаем светлоту до минимума, оттенок и насыщенность не трогаем.
    const [colorH, colorS, colorLraw] = hexToHsl(color);
    const MIN_PRIMARY_L = 15;
    if (colorLraw < MIN_PRIMARY_L) {
        color = hslToHex(colorH, colorS, MIN_PRIMARY_L);
        if (typeof showNotification === 'function') {
            showNotification('Цвет был слишком тёмным — светлоту немного подняли', 'info');
        }
    }

    const secondary = generateSecondaryColor(color);

    root.style.setProperty('--accent-primary', color);
    // Если есть сохранённый вторичный цвет — используем его, иначе генерируем
    const savedSec = localStorage.getItem('secondaryColor');
    const finalSecondary = savedSec || secondary;
    root.style.setProperty('--accent-secondary', finalSecondary);
    root.style.setProperty('--accent-glow', hexToRgba(color, 0.5));
    root.style.setProperty('--accent-glow-strong', hexToRgba(color, 0.8));
    root.style.setProperty('--gradient-start', color);
    root.style.setProperty('--gradient-end', finalSecondary);
    root.style.setProperty('--border-color', hexToRgba(color, 0.3));

    // Тень отдельно от акцента: не берём тот же цвет 1-в-1, иначе на тёмном фоне
    // тёмный акцент даёт невидимую тень, а светлый — сливается с самим акцентом.
    // Тёмный базовый цвет → тень светлее; светлый базовый цвет → тень темнее.
    const [shH, shS, shL] = hexToHsl(color);
    const shadowL = shL > 50 ? Math.max(10, shL - 30) : Math.min(90, shL + 30);
    const shadowColor = hslToHex(shH, shS, shadowL);
    root.style.setProperty('--shadow-color', hexToRgba(shadowColor, 0.4));

    root.style.setProperty('--progress-color', color);

    // Alpha-варианты — используются для hover, фонов, рамок по всему проекту.
    // 05/10/15 задаются ниже, после расчёта --bg-primary: это непрозрачные
    // поверхности (акцент, смешанный с фоном темы) — полупрозрачный акцент
    // на тёмном фоне сливался с ним (поля поиска и т.п.)
    root.style.setProperty('--accent-20',  hexToRgba(color, 0.20));
    root.style.setProperty('--accent-25',  hexToRgba(color, 0.25));
    root.style.setProperty('--accent-30',  hexToRgba(color, 0.30));
    root.style.setProperty('--accent-40',  hexToRgba(color, 0.40));
    root.style.setProperty('--accent-50',  hexToRgba(color, 0.50));
    root.style.setProperty('--accent-60',  hexToRgba(color, 0.60));
    root.style.setProperty('--accent-70',  hexToRgba(color, 0.70));
    root.style.setProperty('--accent-80',  hexToRgba(color, 0.80));

    // Вычисляем, насколько цвет близок к белому — если близко, текст на кнопках
    // чёрный, если цвет далёк от белого (тёмный или насыщенный) — белый
    const hex = color.replace('#', '');
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    const MAX_DIST_TO_WHITE = Math.sqrt(3 * 255 * 255);
    function closenessToWhite(rr, gg, bb) {
        const dist = Math.sqrt((255 - rr) ** 2 + (255 - gg) ** 2 + (255 - bb) ** 2);
        return 1 - dist / MAX_DIST_TO_WHITE; // 1 = белый, 0 = чёрный
    }
    const whiteness = closenessToWhite(r, g, b);
    root.style.setProperty('--btn-text-color', whiteness > 0.95 ? '#000000' : '#ffffff');

    // Отдельно считаем контрастный текст для фона основного и доп. цвета —
    // это важно для градиентов, где primary и secondary могут быть контрастными
    // по-разному (например оба светлые: белый+белый должен давать чёрный текст в обоих местах)
    function whitenessOf(hexColor) {
        const h = hexColor.replace('#', '');
        const rr = parseInt(h.substring(0, 2), 16);
        const gg = parseInt(h.substring(2, 4), 16);
        const bb = parseInt(h.substring(4, 6), 16);
        return closenessToWhite(rr, gg, bb);
    }
    root.style.setProperty('--text-on-primary', whiteness > 0.95 ? '#000000' : '#ffffff');
    root.style.setProperty('--text-on-secondary', whitenessOf(finalSecondary) > 0.95 ? '#000000' : '#ffffff');

    // --bg-primary = тот же приём, что уже вручную сделан для пресетных тем
    // в variables.css (см. cyberpunk #0a0a14, retrowave #1a0033 и т.д.) —
    // тёмный фон, тонированный под оттенок акцента.
    const [primaryH, primarySRaw, primaryL] = hexToHsl(color);
    const bgPrimarySat = Math.min(primarySRaw, 55);
    const bgPrimaryL = Math.min(Math.max(primaryL - 25, 4), 10);
    const customBg = hslToHex(primaryH, bgPrimarySat, bgPrimaryL);
    root.style.setProperty('--bg-primary', customBg);

    // Непрозрачные поверхности: акцент 5/10/15%, смешанный с фоном темы —
    // как --accent-05/10/15 пресетных тем в variables.css
    const mixWithBg = (alpha) => {
        const bh = customBg.replace('#', '');
        const ch = color.replace('#', '');
        const mix = (i) => Math.round(parseInt(ch.substring(i, i + 2), 16) * alpha + parseInt(bh.substring(i, i + 2), 16) * (1 - alpha));
        return '#' + [0, 2, 4].map(i => mix(i).toString(16).padStart(2, '0')).join('');
    };
    root.style.setProperty('--accent-05', mixWithBg(0.05));
    root.style.setProperty('--accent-10', mixWithBg(0.10));
    root.style.setProperty('--accent-15', mixWithBg(0.15));

    // --bg-secondary: фиксированное значение из :root (variables.css), больше не
    // пересчитывается под акцентный цвет.
    root.style.removeProperty('--bg-secondary');
    root.style.setProperty('--text-on-bg-secondary', '#ffffff');



    // Вычисляем --logo-filter для перекраски логотипа под выбранный акцентный цвет
    // Техника: grayscale → sepia (даёт базовый hue ~30°) → hue-rotate до целевого оттенка
    const rN = r / 255, gN = g / 255, bN = b / 255;
    const max = Math.max(rN, gN, bN), min = Math.min(rN, gN, bN);
    let hue = 0;
    if (max !== min) {
        const d = max - min;
        if (max === rN)      hue = ((gN - bN) / d + (gN < bN ? 6 : 0)) * 60;
        else if (max === gN) hue = ((bN - rN) / d + 2) * 60;
        else                 hue = ((rN - gN) / d + 4) * 60;
    }
    const sat = max === 0 ? 0 : (max - min) / max;
    const logoRotate = Math.round((hue - 30 + 360) % 360);
    const logoSaturate = sat < 0.1
        ? 0  // почти серый — просто обесцвечиваем
        : Math.round(Math.min(sat * 300, 300));
    const logoBrightness = sat < 0.1
        ? (whiteness > 0.5 ? 1.5 : 0.8)
        : 1.25;
    const logoFilter = sat < 0.1
        ? `grayscale(80%) brightness(${logoBrightness})`
        : `grayscale(100%) sepia(100%) hue-rotate(${logoRotate}deg) saturate(${logoSaturate}%) brightness(${logoBrightness})`;
    root.style.setProperty('--logo-filter', logoFilter);

    updateGradientText();
    if (coverThemeActive) refreshCoverTheme();
}

// Обновление градиентного текста. Цвета уже меняются через CSS-переменные:
// перезапуск бесконечной анимации и принудительный reflow каждого элемента
// здесь не нужны и создавали постоянную работу на всех страницах.
function updateGradientText() {
    document.querySelectorAll('.gradient-text').forEach(el => {
        el.style.animation = 'none';
        el.style.backgroundSize = '100% 100%';
        el.style.backgroundPosition = '50% 50%';
    });
}

// Экспортируем в глобальную область для отладки
window.customization = {
    setTheme: (theme) => {
        applyTheme(theme);
        localStorage.setItem('theme', theme);
        localStorage.removeItem('accentColor');
    },
    setColor: (color) => {
        applyCustomColor(color);
        localStorage.setItem('accentColor', color);
        localStorage.setItem('theme', 'custom');
    },
    toggleVinyl: () => {
        const vinylToggle = document.getElementById('vinyl-mode-toggle');
        if (vinylToggle) {
            vinylToggle.checked = !vinylToggle.checked;
            vinylToggle.dispatchEvent(new Event('change'));
        }
    }
};
// ── Выбор режима вторичного цвета ──
document.addEventListener('DOMContentLoaded', () => {
    // Восстанавливаем активную кнопку
    const savedMode = localStorage.getItem('secondaryMode') || 'complementary';
    document.querySelectorAll('.secondary-mode-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.mode === savedMode);
    });

    document.querySelectorAll('.secondary-mode-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const mode = btn.dataset.mode;
            customizationState.secondaryMode = mode;
            localStorage.setItem('secondaryMode', mode);

            document.querySelectorAll('.secondary-mode-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            // Переприменяем цвет с новым режимом
            if (customizationState.theme === 'custom' && customizationState.accentColor) {
                applyCustomColor(customizationState.accentColor);
            }
        });
    });
});

// ── Пикер вторичного цвета ──
let secPicker = null;

document.addEventListener('DOMContentLoaded', () => {
    secPicker = document.getElementById('secondary-color-picker');
    const secApply = document.getElementById('apply-secondary-color');

    // Восстанавливаем сохранённый цвет
    const savedSec = localStorage.getItem('secondaryColor');
    if (savedSec && secPicker) secPicker.value = savedSec;

    // Кнопка применить
    if (secApply) {
        secApply.addEventListener('click', () => {
            applySecondaryColor(secPicker.value);
        });
    }

    // Пресеты — вычисляют цвет и заполняют пикер
    document.querySelectorAll('.secondary-mode-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const mode = btn.dataset.mode;
            customizationState.secondaryMode = mode;
            localStorage.setItem('secondaryMode', mode);

            document.querySelectorAll('.secondary-mode-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            // Вычисляем цвет по режиму и заполняем пикер
            const primary = customizationState.accentColor || '#00ff9d';
            const computed = generateSecondaryColor(primary, mode);
            if (secPicker) secPicker.value = computed;

            applySecondaryColor(computed);
        });
    });
});

// Проверяет, не сольются ли два цвета визуально (похожий оттенок + похожая светлота)
function colorsTooSimilar(hexA, hexB) {
    const [h1, s1, l1] = hexToHsl(hexA);
    const [h2, s2, l2] = hexToHsl(hexB);
    const lDiff = Math.abs(l1 - l2);
    if (s1 < 10 && s2 < 10) {
        // оба почти серые/чёрно-белые — оттенок не показателен, сравниваем по светлоте
        return lDiff < 15;
    }
    let hDiff = Math.abs(h1 - h2);
    if (hDiff > 180) hDiff = 360 - hDiff;
    return hDiff < 20 && lDiff < 15;
}

function applySecondaryColor(color) {
    const root = document.documentElement;

    // Доп. цвет слишком похож на основной — вместо того чтобы гадать, как его
    // покрасивее развести (легко получить неожиданный оттенок), просто не даём
    // применить и объясняем почему — так проще и предсказуемее.
    const primary = customizationState.accentColor;
    if (primary && colorsTooSimilar(primary, color)) {
        if (typeof showNotification === 'function') {
            showNotification('Доп. цвет слишком похож на основной — они сольются, выберите другой', 'error');
        }
        if (secPicker) secPicker.value = customizationState.secondaryColor || primary;
        return;
    }

    customizationState.secondaryColor = color;
    localStorage.setItem('secondaryColor', color);

    root.style.setProperty('--accent-secondary', color);
    root.style.setProperty('--gradient-end', color);

    if (secPicker) secPicker.value = color;
    syncIconGradient();

    // Тема "свой цвет" привязана к аккаунту — сохраняем и доп. цвет
    if (customizationState.theme === 'custom' && customizationState.accentColor &&
        typeof saveAccountTheme === 'function') {
        saveAccountTheme('custom', customizationState.accentColor, color);
    }
}
// ══════════════════════════════════════════════════
//  Живое превью "как будет выглядеть сайт" под тему
//  Используется в Магазине (вкладка «Темы») и в Настройках.
//  Блок наследует переменные текущей реальной темы, пока на
//  нём не выставлен свой [data-theme] — при наведении на
//  вариант временно ставим data-theme на блок, при уходе
//  курсора просто снимаем атрибут (без ручного трекинга
//  "текущей" темы — блок сам вернётся к реальной).
// ══════════════════════════════════════════════════
function buildThemeSitePreview(containerId) {
    const el = document.createElement('div');
    el.className = 'theme-site-preview';
    el.id = containerId;
    el.innerHTML = `
        <div class="tsp-window">
            <div class="tsp-navbar">
                <span class="tsp-logo">BOMBIX</span>
                <span class="tsp-nav-links"><span></span><span></span><span></span></span>
            </div>
            <div class="tsp-hero">
                <div class="tsp-hero-title"></div>
                <div class="tsp-hero-btn">Слушать</div>
            </div>
            <div class="tsp-cards">
                <div class="tsp-card"><div class="tsp-card-cover"></div><div class="tsp-card-line"></div></div>
                <div class="tsp-card"><div class="tsp-card-cover"></div><div class="tsp-card-line"></div></div>
                <div class="tsp-card"><div class="tsp-card-cover"></div><div class="tsp-card-line"></div></div>
            </div>
        </div>
    `;
    return el;
}

// themeName === undefined → вернуть реальную текущую тему (снять атрибут,
// блок унаследует переменные :root, включая «свой цвет», если он применён)
function setThemeSitePreview(containerId, themeName) {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (themeName) {
        el.setAttribute('data-theme', themeName);
    } else {
        el.removeAttribute('data-theme');
    }
}

/* ============================================================================
   Section: background tint
   ============================================================================ */

/**
 * Перекраска фона (CSS-пятна #bg-glow + гифка #bg-animation) под текущую тему.
 *
 * Фон нарисован «по каналам»: красный канал — слой основного цвета,
 * зелёный — вторичного, синий — третьего, чёрный — фон. SVG-фильтры
 * #bg-tint-base / #bg-tint-wave (см. index.html) превращают каналы в цвета темы:
 *   основной  = --accent-primary
 *   вторичный = --accent-secondary
 *   третий    = вторичный, сдвинутый по оттенку (см. thirdColor)
 *   фон       = --bg-primary
 * Работает и для пресетных тем, и для произвольного цвета из палитры.
 */
(function () {
    var bg = document.getElementById('bg-animation');
    var matrixBase = document.getElementById('bg-tint-base-matrix');  // пятна (+ цвет фона)
    var matrixWave = document.getElementById('bg-tint-wave-matrix');  // волны (без фона)
    if (!bg || !matrixBase || !matrixWave) return;

    // Яркость слоёв относительно цвета темы (1 = полный цвет)
    var GAIN_GLOW = 0.6;   // мягкие пятна
    var GAIN_WAVE = 0.9;   // волны (тонкие линии — ярче, чтобы читались чётко)

    var root = document.documentElement;

    // Любое CSS-значение цвета -> [r, g, b] в 0..1 (через getComputedStyle)
    function resolve(cssVar, fallback) {
        bg.style.color = '';
        bg.style.color = 'var(' + cssVar + ', ' + fallback + ')';
        var c = getComputedStyle(bg).color;
        bg.style.color = '';
        var n = c.match(/[\d.]+/g);
        if (!n || n.length < 3) return null;
        return [n[0] / 255, n[1] / 255, n[2] / 255];
    }

    function rgbToHsl(c) {
        var r = c[0], g = c[1], b = c[2];
        var max = Math.max(r, g, b), min = Math.min(r, g, b);
        var h = 0, s = 0, l = (max + min) / 2;
        if (max !== min) {
            var d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            if (max === r) h = ((g - b) / d + (g < b ? 6 : 0));
            else if (max === g) h = (b - r) / d + 2;
            else h = (r - g) / d + 4;
            h *= 60;
        }
        return [h, s, l];
    }

    function hslToRgb(h, s, l) {
        h = ((h % 360) + 360) % 360;
        function f(n) {
            var k = (n + h / 30) % 12;
            return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
        }
        return [f(0), f(8), f(4)];
    }

    // Третий цвет: оттенок вторичного, сдвинутый на 30°.
    // Если основной и вторичный далеки по оттенку (>90°) — уходим дальше от
    // основного (cyberpunk: фиолетовый -> маджента), иначе — к основному
    // (получается плавный переход между ними).
    function thirdColor(primary, secondary) {
        var hp = rgbToHsl(primary), hs = rgbToHsl(secondary);
        var arc = ((hs[0] - hp[0] + 540) % 360) - 180; // знаковая дуга -180..180
        var away = Math.abs(arc) > 90;
        var dir = (arc >= 0 ? 1 : -1) * (away ? 1 : -1);
        return hslToRgb(hs[0] + dir * 30, hs[1], hs[2]);
    }

    function fmt(v) { return (Math.round(v * 1000) / 1000).toString(); }

    function update() {
        var P = resolve('--accent-primary', '#00ff9d');
        var S = resolve('--accent-secondary', '#7a04eb');
        var B = resolve('--bg-primary', '#0a0a14');
        if (!P || !S || !B) return;
        var T = thirdColor(P, S);

        function m(withBg) {
            var GAIN = withBg ? GAIN_GLOW : GAIN_WAVE;
            // строки = выходные R, G, B, A; столбцы = входные R(осн.), G(втор.), B(трет.), A, смещение
            return [
                P[0] * GAIN, S[0] * GAIN, T[0] * GAIN, 0, withBg ? B[0] : 0,
                P[1] * GAIN, S[1] * GAIN, T[1] * GAIN, 0, withBg ? B[1] : 0,
                P[2] * GAIN, S[2] * GAIN, T[2] * GAIN, 0, withBg ? B[2] : 0,
                0,           0,           0,           1, 0
            ].map(fmt).join(' ');
        }
        matrixBase.setAttribute('values', m(true));
        matrixWave.setAttribute('values', m(false));
    }

    // Тема может меняться через data-theme / inline-style на <html>
    // (customizations.js выставляет много переменных подряд) — обновляем раз за кадр.
    var scheduled = false;
    function schedule() {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(function () { scheduled = false; update(); });
    }
    new MutationObserver(schedule).observe(root, {
        attributes: true,
        attributeFilter: ['data-theme', 'style', 'class']
    });

    update();
    document.addEventListener('DOMContentLoaded', update);
    window.addEventListener('load', update);
})();

/* Видеофон не должен декодироваться в скрытой вкладке или в лёгких режимах.
   Никаких таймеров и покадровых JS-циклов: только события состояния. */
(function () {
    var video = document.getElementById('bg-video');
    if (!video) return;

    var root = document.documentElement;
    var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    function syncBackgroundVideo() {
        var shouldPause = document.hidden || root.classList.contains('perf-mode') || reducedMotion.matches;
        if (shouldPause) {
            if (!video.paused) video.pause();
            return;
        }
        if (video.paused) {
            var promise = video.play();
            if (promise && promise.catch) promise.catch(function () { /* autoplay может быть запрещён: остаётся poster */ });
        }
    }

    document.addEventListener('visibilitychange', syncBackgroundVideo);
    new MutationObserver(syncBackgroundVideo).observe(root, { attributes: true, attributeFilter: ['class'] });
    if (reducedMotion.addEventListener) reducedMotion.addEventListener('change', syncBackgroundVideo);
    video.addEventListener('loadeddata', syncBackgroundVideo);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', syncBackgroundVideo);
    else syncBackgroundVideo();
})();

/* ============================================================================
   Section: legendary effect synchronization
   ============================================================================ */

/**
 * Синхронизация «легендарного» переливания.
 *
 * Проблема: у CSS-анимации точка отсчёта — момент, когда элемент появился
 * (список дорисовался, страница стала видимой, анимация снялась с паузы).
 * Поэтому у разных элементов цвет/свечение переливаются в разных фазах.
 *
 * Решение: всем легендарным анимациям принудительно ставим startTime = 0 на
 * общей шкале времени страницы (document.timeline). Тогда фаза любой из них
 * = (время страницы mod длительность), и все элементы всегда играют в такт.
 * Сами анимации в CSS не менялись.
 *
 * Когда выравниваем:
 *  - при каждом старте такой анимации (событие animationstart: новый элемент,
 *    смена класса, hover, перезапуск);
 *  - после снятия паузы вне экрана (js/perf-fixes.js вызывает
 *    window.syncLegendaryAnimations()).
 */
(function () {
    if (!document.getAnimations || !window.CSSAnimation) return;

    var NAMES = {
        'legendary-shimmer': 1,
        'legendary-container-aurora': 1,
        'leg': 1,
        'legendary-filter-glow': 1,
        'legendary-text-color': 1,
        'legendary-album-glow': 1,
        'legendary-border-glow': 1,
        'pp-ach-leg-border': 1
    };

    var scheduled = false;

    function syncAll() {
        scheduled = false;
        var list = document.getAnimations(); // заодно пересчитывает стили
        for (var i = 0; i < list.length; i++) {
            var a = list[i];
            if (a instanceof CSSAnimation && NAMES[a.animationName] && a.startTime !== 0) {
                try { a.startTime = 0; } catch (e) { /* нечего делать */ }
            }
        }
    }

    function schedule() {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(syncAll);
    }

    // animationstart всплывает: ловим старт любой легендарной анимации
    document.addEventListener('animationstart', function (e) {
        if (NAMES[e.animationName]) schedule();
    }, true);

    window.syncLegendaryAnimations = schedule;

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', schedule);
    else schedule();
    window.addEventListener('load', schedule);
})();

/* ============================================================================
   Section: decorative canvas easter egg
   ============================================================================ */

// Минималистичный член на Canvas, блять
function drawCock(canvas, size = 80) {
    canvas.height = size;
    canvas.width = size;
    const ctx = canvas.getContext('2d');
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    
    // Масштаб
    const s = size / 40;
    
    // Цвета
    const skin = '#f4a4b8';
    const border = '#d4728a';
    ctx.lineWidth = 1.5 * s;
    ctx.strokeStyle = border;
    
    // === ЯЙЦА (два круга) ===
    ctx.beginPath();
    ctx.arc(centerX - 8 * s, centerY + 6 * s, 6 * s, 0, Math.PI * 2);
    ctx.fillStyle = skin;
    ctx.fill();
    ctx.stroke();
    
    ctx.beginPath();
    ctx.arc(centerX + 8 * s, centerY + 6 * s, 6 * s, 0, Math.PI * 2);
    ctx.fillStyle = skin;
    ctx.fill();
    ctx.stroke();
    
    // === СТВОЛ (прямоугольник с закруглёнными углами) ===
    ctx.beginPath();
    ctx.roundRect(centerX - 5 * s, centerY - 10 * s, 10 * s, 16 * s, 3 * s);
    ctx.fillStyle = skin;
    ctx.fill();
    ctx.stroke();
    
    // === ГОЛОВКА (полукруг сверху) ===
    ctx.beginPath();
    ctx.arc(centerX, centerY - 10 * s, 6 * s, Math.PI, 0);
    ctx.fillStyle = skin;
    ctx.fill();
    ctx.stroke();
}

(function () {
    const FRAME_CLASS = 'avatar-frame-eggplant_quill';
    const ICON_CLASS = 'eggplant-canvas-icon';

    function sizeFor(el) {
        return el.classList.contains('adp-cover-wrap') ? 45 : 25;
    }

    function ensureIcon(el) {
        if (!el.classList.contains(FRAME_CLASS)) return;
        let icon = el.querySelector(':scope > canvas.' + ICON_CLASS);
        const size = sizeFor(el);
        if (!icon) {
            icon = document.createElement('canvas');
            icon.className = ICON_CLASS;
            el.appendChild(icon);
        }
        drawCock(icon, size);
    }

    function removeIcon(el) {
        const icon = el.querySelector(':scope > canvas.' + ICON_CLASS);
        if (icon) icon.remove();
    }

    function scan(root) {
        (root.matches && root.matches('.' + FRAME_CLASS) ? [root] : [])
            .concat(Array.from(root.querySelectorAll ? root.querySelectorAll('.' + FRAME_CLASS) : []))
            .forEach(ensureIcon);
    }

    const observer = new MutationObserver((mutations) => {
        for (const m of mutations) {
            if (m.type === 'attributes' && m.attributeName === 'class') {
                const el = m.target;
                if (el.classList && el.classList.contains(FRAME_CLASS)) {
                    ensureIcon(el);
                } else {
                    removeIcon(el);
                }
            } else if (m.type === 'childList') {
                m.addedNodes.forEach((node) => {
                    if (node.nodeType === 1) scan(node);
                });
            }
        }
    });

    function init() {
        scan(document.body);
        observer.observe(document.body, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: ['class']
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();

function applyAlbumPalette(colors) {
    if (document.documentElement.dataset.theme !== 'album') return;
    if (!colors) {
        try { colors = JSON.parse(localStorage.getItem('albumThemePalette')); } catch (_) {}
    }
    if (!Array.isArray(colors) || colors.length !== 2 ||
        !colors.every(c => /^#[0-9a-f]{6}$/i.test(c))) colors = ['#e6a462', '#687dd4'];
    applyCoverPaletteVars(colors);
}

// Ставит палитру из двух цветов обложки как полноценную тему (весь набор
// переменных, как в variables.css), не трогая data-theme
function hexToRgba(hex, alpha) {
    hex = hex.replace('#', '');
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function coverMixHex(a, b, t) {
    const pa = a.replace('#', ''), pb = b.replace('#', '');
    return '#' + [0, 2, 4].map(i => {
        const va = parseInt(pa.substring(i, i + 2), 16);
        const vb = parseInt(pb.substring(i, i + 2), 16);
        return Math.round(va * t + vb * (1 - t)).toString(16).padStart(2, '0');
    }).join('');
}

function coverLuminance(hex) {
    const rgb = hex.slice(1).match(/../g).map(c => parseInt(c, 16) / 255)
        .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
    return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
}

// Почти чёрные цвета не читаются на чёрном фоне плеера/сайта — осветляем,
// сохраняя оттенок (усиление яркости в линейном свете, а не смесь с белым,
// которая уводит цвет в серый); почти белые оставляем
function normalizeCoverColor(hex) {
    const lum = coverLuminance(hex);
    if (lum >= 0.18) return hex;
    // У чистого чёрного/серого оттенка нет — просто осветляем к серому
    if (lum < 0.001) return coverMixHex('#ffffff', hex, 0.55);
    const lin = hex.slice(1).match(/../g).map(c => parseInt(c, 16) / 255)
        .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
    const f = 0.25 / lum;
    return '#' + lin.map(c => {
        const v = Math.min(1, c * f);
        const s = v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055;
        return Math.round(s * 255).toString(16).padStart(2, '0');
    }).join('');
}

function applyCoverPaletteVars(colors) {
    const root = document.documentElement;
    const primary = normalizeCoverColor(colors[0]);
    const secondary = normalizeCoverColor(colors[1]);
    const bg = coverMixHex(primary, '#000000', 0.10);
    root.style.setProperty('--accent-primary', primary);
    root.style.setProperty('--accent-secondary', secondary);
    root.style.setProperty('--accent-tertiary', coverMixHex(primary, secondary, 0.5));
    root.style.setProperty('--gradient-start', primary);
    root.style.setProperty('--gradient-end', secondary);
    root.style.setProperty('--bg-primary', bg);
    root.style.setProperty('--bg-secondary', coverMixHex(primary, '#000000', 0.05));
    root.style.setProperty('--bg-card', hexToRgba(coverMixHex(primary, '#000000', 0.16), 0.8));
    root.style.setProperty('--bg-overlay', hexToRgba(coverMixHex(primary, '#000000', 0.08), 0.95));
    root.style.setProperty('--text-primary', '#ffffff');
    root.style.setProperty('--text-secondary', 'rgba(255, 255, 255, 0.8)');
    root.style.setProperty('--text-muted', 'rgba(255, 255, 255, 0.5)');
    root.style.setProperty('--progress-color', primary);
    root.style.setProperty('--favorite-color', '#ff3860');
    root.style.setProperty('--border-color', hexToRgba(primary, .3));
    root.style.setProperty('--accent-glow', hexToRgba(primary, .5));
    root.style.setProperty('--accent-glow-strong', hexToRgba(primary, .9));
    root.style.setProperty('--shadow-color', hexToRgba(secondary, .4));
    root.style.setProperty('--logo-filter', 'none');
    for (const alpha of [20, 25, 30, 40, 50, 60, 70, 80]) {
        root.style.setProperty('--accent-' + String(alpha).padStart(2, '0'), hexToRgba(primary, alpha / 100));
    }
    // 05/10/15 — непрозрачные поверхности под фон темы (см. applyCustomColor)
    for (const alpha of [5, 10, 15]) {
        root.style.setProperty('--accent-' + String(alpha).padStart(2, '0'), coverMixHex(primary, bg, alpha / 100));
    }
    [primary, secondary].forEach((color, index) => {
        const text = coverLuminance(color) > .179 ? '#000000' : '#ffffff';
        root.style.setProperty(index ? '--text-on-secondary' : '--text-on-primary', text);
        if (!index) root.style.setProperty('--btn-text-color', text);
    });
    updateGradientText();
}

// Два самых частых цвета обложки (квантование в 8×8×8 корзин)
async function extractCoverColors(cover) {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.src = cover;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 96;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0, 96, 96);
    const pixels = context.getImageData(0, 0, 96, 96).data;
    const bins = new Map();
    for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] < 128) continue;
        const key = (pixels[i] >> 5) * 64 + (pixels[i + 1] >> 5) * 8 + (pixels[i + 2] >> 5);
        const bin = bins.get(key) || [0, 0, 0, 0];
        bin[0]++;
        for (let c = 0; c < 3; c++) bin[c + 1] += pixels[i + c];
        bins.set(key, bin);
    }
    const dominant = [...bins.values()].sort((a, b) => b[0] - a[0]).slice(0, 2);
    if (!dominant.length) throw new Error('На обложке не найдено цветов');
    const colors = dominant.map(bin => '#' + bin.slice(1)
        .map(sum => Math.round(sum / bin[0]).toString(16).padStart(2, '0')).join(''));
    if (colors.length === 1) colors.push(colors[0]);
    return colors;
}

let albumThemeRequest = 0;
async function updateAlbumTheme(cover) {
    const request = ++albumThemeRequest;
    if (document.documentElement.dataset.theme !== 'album' || !cover) return;
    try {
        const colors = await extractCoverColors(cover);
        if (request !== albumThemeRequest || document.documentElement.dataset.theme !== 'album') return;
        applyAlbumPalette(colors);
        try { localStorage.setItem('albumThemePalette', JSON.stringify(colors)); } catch (_) {}
        await saveAccountTheme('album', colors[0], colors[1]);
    } catch (error) {
        // При недоступной обложке сохраняем предыдущую палитру.
        console.warn('Не удалось прочитать цвета обложки', error);
    }
}

// ===== ВРЕМЕННАЯ ТЕМА ПО ОБЛОЖКЕ (детали альбома + фулл-плеер) =====
// Пока открыт альбом или плеер — primary/secondary берутся с обложки,
// при закрытии возвращается тема сайта. Настройка: localStorage.coverTheme.
const coverThemeCovers = { album: null, player: null, profile: null };
let coverThemeActive = false;
let coverThemeRequest = 0;

function isCoverThemeEnabled() {
    return localStorage.getItem('coverTheme') !== 'false';
}

function setCoverThemeSource(source, cover) {
    cover = cover || null;
    const prev = coverThemeCovers[source];
    if (prev === cover) return;
    if (Array.isArray(prev) && Array.isArray(cover) && prev.length === cover.length && prev.every((v, i) => v === cover[i])) {
        return;
    }
    coverThemeCovers[source] = cover;
    refreshCoverTheme();
}

function refreshCoverTheme() {
    const request = ++coverThemeRequest;
    // Приоритет: плеер > альбом > профиль. Профиль работает без тоггла, всегда.
    const fromProfile = !coverThemeCovers.player && !coverThemeCovers.album && !!coverThemeCovers.profile;
    const value = coverThemeCovers.player || coverThemeCovers.album || coverThemeCovers.profile;
    if (!value || (!fromProfile && !isCoverThemeEnabled())) {
        // Небольшая задержка (~120мс), чтобы обратный перелив к теме сайта
        // был виден уже после начала закрытия фулл-плеера/модалки, а не прятался за ней.
        setTimeout(() => {
            if (request !== coverThemeRequest) return;
            restoreSiteThemeAfterCover();
        }, 120);
        return;
    }
    // Профиль отдаёт готовую пару цветов, альбом/плеер — URL обложки
    const colorsReady = Array.isArray(value) ? Promise.resolve(value) : extractCoverColors(value);
    colorsReady.then(colors => {
        if (request !== coverThemeRequest) return;
        applyCoverPaletteVars(colors);
        coverThemeActive = true;
    }).catch(err => {
        // Обложка недоступна — оставляем текущую тему
        console.warn('Тема по обложке: не удалось прочитать цвета', err);
    });
}

// Палитры встроенных оформлений профиля, чтобы не вызывать синхронный
// getComputedStyle(el) на каждом открытии профиля.
const PROFILE_DECO_PALETTES = {
    'profile-deco-noir':     ['#f2f2f2', '#9a9a9a'],
    'profile-deco-aurum':    ['#d4af37', '#f5e1a4'],
    'profile-deco-bloom':    ['#ff8fc7', '#c9a6ff'],
    'profile-deco-abyss':    ['#21e6c1', '#0072ff'],
    'profile-deco-ember':    ['#ff4d1c', '#ffb700'],
    'profile-deco-gas_haze': ['#ff3b3b', '#ffb199'],
};

// Тема по оформлению профиля: два основных цвета выставленного фона (profile-deco).
// Работает всегда, без настройки; только если фон реально выставлен.
function updateProfileCoverTheme() {
    if (typeof setCoverThemeSource !== 'function') return;
    // Что-то открыто поверх профиля (альбом/плейлист) — тема профиля не действует
    const overlayOpen = document.querySelector('#album-detail-page.adp-open, #playlist-detail-page.pl-detail-open');
    const modal = document.getElementById('user-profile-page');
    const modalActive = !overlayOpen && modal && typeof currentOpenProfileUserId !== 'undefined' && currentOpenProfileUserId;
    const ownPage = document.getElementById('profile-page');
    const ownActive = !overlayOpen && ownPage && typeof getCurrentPageId === 'function' && getCurrentPageId() === 'profile-page';
    const el = modalActive ? modal.querySelector('.adp-modal-inner') : (ownActive ? ownPage : null);
    if (!el) { setCoverThemeSource('profile', null); return; }
    const deco = Array.from(el.classList).find(c => c.startsWith('profile-deco-'));
    if (!deco) { setCoverThemeSource('profile', null); return; }
    if (PROFILE_DECO_PALETTES[deco]) {
        setCoverThemeSource('profile', PROFILE_DECO_PALETTES[deco]);
        return;
    }
    const cs = getComputedStyle(el);
    const primary = cs.getPropertyValue('--accent-primary').trim();
    const secondary = cs.getPropertyValue('--accent-secondary').trim();
    if (/^#[0-9a-f]{6}$/i.test(primary) && /^#[0-9a-f]{6}$/i.test(secondary)) {
        setCoverThemeSource('profile', [primary, secondary]);
    } else {
        setCoverThemeSource('profile', null);
    }
}

function restoreSiteThemeAfterCover() {
    if (!coverThemeActive) return;
    coverThemeActive = false;
    if (customizationState.theme === 'custom') {
        resetCustomProperties();
        applyCustomColor(customizationState.accentColor);
    } else {
        applyTheme(customizationState.theme);
    }
}
