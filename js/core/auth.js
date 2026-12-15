/* ============================================================================
   Section: login, registration and session management
   ============================================================================ */

function initLoginPage() {
    const btn = document.getElementById('login-btn');
    if (btn) {
        const newBtn = btn.cloneNode(true);
        btn.parentNode.replaceChild(newBtn, btn);
        newBtn.addEventListener('click', login);
    }

    ['username', 'password'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        const newEl = el.cloneNode(true);
        el.parentNode.replaceChild(newEl, el);
        newEl.addEventListener('keydown', e => { if (e.key === 'Enter') login(); });
    });
}

function initRegisterPage() {
    const btn = document.getElementById('register-btn');
    if (btn) {
        const newBtn = btn.cloneNode(true);
        btn.parentNode.replaceChild(newBtn, btn);
        newBtn.addEventListener('click', register);
    }

    ['new-username', 'new-password', 'confirm-password'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        const newEl = el.cloneNode(true);
        el.parentNode.replaceChild(newEl, el);
        newEl.addEventListener('keydown', e => { if (e.key === 'Enter') register(); });
    });
}

// ===== ИСПРАВЛЕННАЯ: Функция регистрации =====
async function register() {
    // 1. Собираем данные из DOM
    const username = document.getElementById('new-username').value.trim();
    const password = document.getElementById('new-password').value;
    const confirmPassword = document.getElementById('confirm-password').value;

    // 2. Валидация (проверки на стороне клиента)
    if (!username || !password || !confirmPassword) {
        showPlayNotification('Заполните все поля', 'Все поля обязательны', 'warning');
        return;
    }

    if (password !== confirmPassword) {
        showPlayNotification('Пароли не совпадают', 'Введите одинаковые пароли', 'warning');
        return;
    }

    if (password.length < 6) {
        showPlayNotification('Слишком короткий пароль', 'Минимум 6 символов', 'warning');
        return;
    }

    if (username.length < 3) {
        showPlayNotification('Слишком короткое имя', 'Минимум 3 символа', 'warning');
        return;
    }

    // 3. Показываем индикатор загрузки
    const registerBtn = document.getElementById('register-btn');
    const originalText = registerBtn?.textContent;
    if (registerBtn) {
        registerBtn.disabled = true;
        registerBtn.textContent = 'РЕГИСТРАЦИЯ...';
    }

    try {
        // 4. Вызываем API функцию (передаём только username и password, без confirmPassword)
        const data = await apiRegister(username, password);
        

        // 5. Обработка результата
        if (data.success && data.user) {
            
            // ✅ ИСПРАВЛЕНИЕ: Используем setCurrentUser() как в login()
            setCurrentUser(data.user);
            localStorage.setItem('currentUser', JSON.stringify(data.user));

            // Новый аккаунт — тема по умолчанию, но на всякий случай синхронизируем
            if (typeof loadAccountTheme === 'function') loadAccountTheme();

            // Показываем успешное сообщение
            showPlayNotification('Регистрация успешна', `Добро пожаловать, ${data.user.username}!`);

            // Обновляем UI
            if (typeof updateHeader === 'function') updateHeader();
            if (typeof closeAllModals === 'function') closeAllModals();
            if (typeof applyRoleUI === 'function') applyRoleUI();

            // Перенаправляем в профиль
            if (typeof navigateTo === 'function') navigateTo('profile');
            
        } else {
            const errorMessage = data.error || 'Ошибка регистрации';
            showPlayNotification('Ошибка регистрации', errorMessage, 'error');
        }
    } catch (error) {
        
        // Понятное сообщение об ошибке
        if (error.message && error.message.includes('Failed to fetch')) {
            showPlayNotification('Ошибка сети', 'Проверьте подключение к интернету', 'error');
        } else {
            showPlayNotification('Ошибка сервера', error.message || String(error), 'error');
        }
    } finally {
        // 6. Восстанавливаем кнопку
        if (registerBtn) {
            registerBtn.disabled = false;
            registerBtn.textContent = originalText || 'РЕГИСТРАЦИЯ';
        }
    }
}

// Функция для обработки входа
async function login() {

    // 1. Получаем данные из формы
    const username = document.getElementById('username').value.trim();
    const password = document.getElementById('password').value;

    // 2. Валидация
    if (!username || !password) {
        showPlayNotification('Заполните поля', 'Введите имя пользователя и пароль', 'warning');
        return;
    }

    if (username.length < 3) {
        showPlayNotification('Слишком короткое имя', 'Минимум 3 символа', 'warning');
        return;
    }

    if (password.length < 6) {
        showPlayNotification('Слишком короткий пароль', 'Минимум 6 символов', 'warning');
        return;
    }

    // 3. Показываем индикатор загрузки (опционально)
    const loginBtn = document.getElementById('login-btn');
    const originalText = loginBtn?.textContent;
    if (loginBtn) {
        loginBtn.disabled = true;
        loginBtn.textContent = 'LOGGING IN...';
    }

    try {
        // 4. Вызываем API
        const data = await apiLogin(username, password);

        // 5. Обрабатываем ответ
        if (data.success && data.user) {
            // Сохраняем пользователя
            setCurrentUser(data.user);
            localStorage.setItem('currentUser', JSON.stringify(data.user));

            // Подтягиваем тему, сохранённую за этим аккаунтом на сервере
            if (typeof loadAccountTheme === 'function') loadAccountTheme();

            // Показываем успешное сообщение
            showPlayNotification('Успешный вход', `Добро пожаловать, ${data.user.username}!`);
            if (typeof applyRoleUI === 'function') applyRoleUI();

            // После входа — на главную
            navigateTo('main');
        } else {
            // Показываем ошибку от сервера
            showPlayNotification('Ошибка входа', data.error || 'Проверьте имя и пароль', 'error');
        }

    } catch (error) {

        // Понятное сообщение об ошибке
        if (error.message.includes('Failed to fetch')) {
            showPlayNotification('Ошибка сети', 'Проверьте подключение к интернету', 'error');
        } else {
            showPlayNotification('Ошибка входа', error.message, 'error');
        }

    } finally {
        // 6. Восстанавливаем кнопку
        if (loginBtn) {
            loginBtn.disabled = false;
            loginBtn.textContent = originalText || 'ВОЙТИ';
        }
    }
}

// Безопасная обёртка для setCurrentUser — защита от случая, когда utils.js ещё не загрузился
function _safeSetCurrentUser(userData) {
    if (typeof setCurrentUser === 'function') {
        setCurrentUser(userData);
    } else {
        // Fallback: напрямую обновляем глобальную переменную
        window.currentUser = userData;
        if (userData) {
            localStorage.setItem('currentUser', JSON.stringify(userData));
        } else {
            localStorage.removeItem('currentUser');
        }
    }
}

async function checkAuth() {

    try {
        // 1. Проверяем наличие сохраненного пользователя
        const storedUser = localStorage.getItem('currentUser');

        if (!storedUser) {
            _safeSetCurrentUser(null);
            return false;
        }

        // 2. Парсим сохраненного пользователя
        let user;
        try {
            user = JSON.parse(storedUser);
        } catch (e) {
            localStorage.removeItem('currentUser');
            _safeSetCurrentUser(null);
            return false;
        }


        // 3. Проверяем наличие ID
        if (!user.id) {
            localStorage.removeItem('currentUser');
            _safeSetCurrentUser(null);
            return false;
        }

        // 4. Пытаемся проверить на сервере
        try {
            const data = await apiCheckAuth(user.id);

            if (data.success) {
                // Обновляем данные пользователя с сервера
                _safeSetCurrentUser(data.user);
                if (typeof applyRoleUI === 'function') applyRoleUI();
                if (typeof loadAccountTheme === 'function') loadAccountTheme();
                return true;
            } else {
                localStorage.removeItem('currentUser');
                _safeSetCurrentUser(null);
                return false;
            }

        } catch (error) {

            // 5. При ошибке сети используем fallback
            _safeSetCurrentUser(user);
            return true;
        }

    } catch (error) {
        _safeSetCurrentUser(null);
        return false;
    }
}

async function logout() {

    // Останавливаем плеер только если играет смарт или треки из профиля
    try {
        const stopContexts = ['favorites', 'smart'];
        const shouldStop = stopContexts.includes(window.currentContext);

        // Полностью деактивируем волну если была активна
        if (typeof smartPlayer !== 'undefined' && smartPlayer.isActive) {
            smartPlayer.deactivate();
        }

        if (shouldStop) {
            const audio = document.getElementById('audioPlayer') || document.querySelector('audio');
            if (audio) { audio.pause(); audio.src = ''; }
            const footer = document.querySelector('footer');
            if (footer) footer.classList.remove('visible');
        }
        if (typeof updateSmartPlayerCard === 'function') updateSmartPlayerCard();
    } catch (e) {
    }

    // Очищаем историю
    clearHistory();

    // Все пользовательские ключи localStorage
    const userKeys = [
        'currentUser',
        'playerState',
        'smartplayer_prefs_v2',
        'smartModeWasActive',
        'blocked_tracks_v1',
        'selectedTags',
        'shuffleActive',
        'shuffleHistory',
        'token',
        'ratingTrackSnapshot',
        'theme',
        'accentColor',
        'secondaryColor',
        // Состояние и предпочтения смарт-плеера — привязаны к аккаунту,
        // при выходе должны сбрасываться, а не переходить к следующему
        // залогинившемуся на этом устройстве пользователю
        'smartPlayedToday',
        'smartNoRepeatToday',
        'smartLastIndex',
        'smartLastPlaylist',
        'smartLastPlaylistDate',
        'trackdebug_skips',
        'trackdebug_skips_ts',
        'trackdebug_listens',
        'trackdebug_listens_ts',
        'playerStopped',
    ];

    function clearUserData() {
        userKeys.forEach(key => localStorage.removeItem(key));
        sessionStorage.removeItem('pageHistory');
        // Сбрасываем через setCurrentUser чтобы обновилась глобальная переменная
        if (typeof setCurrentUser === 'function') {
            setCurrentUser(null);
        } else {
            currentUser = null;
        }
        // Сбрасываем тему на дефолтную — тема привязана к аккаунту, а не к браузеру,
        // так что после выхода на этом устройстве должна остаться нейтральная тема,
        // а не тема вышедшего пользователя.
        customizationState.theme = 'cyberpunk';
        customizationState.accentColor = '#00ff9d';
        customizationState.secondaryColor = null;
        if (typeof applyTheme === 'function') applyTheme('cyberpunk');
        // Принудительно скрываем страницы требующие авторизации
        ['rate-page', 'chat-page'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
        // Очищаем уведомления
        if (typeof clearNotifications === 'function') clearNotifications();
        // Сбрасываем состояние магазина — иначе _state/_loaded внутри
        // ShopManager переживают logout (модуль в памяти не перезагружается),
        // и следующий залогинившийся аккаунт видит купленные предметы
        // предыдущего пользователя как свои доступные.
        if (typeof ShopManager !== 'undefined') ShopManager.reset();
        updateHeader();
        navigateTo('main');
    }

    try {
        await fetch('../api/logout.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
    } catch (error) {
    } finally {
        clearUserData();
    }
}

/* ============================================================================
   Section: roles and access control
   ============================================================================ */

/**
 * roles.js — утилиты для работы с ролями пользователей
 *
 * Роли:
 *   admin     — администратор, все возможности + управление ролями
 *   unlimited — все возможности обычного функционала
 *   user      — только слушать/плейлисты, без загрузки и оценок
 */

const ROLES = {
    ADMIN:     'admin',
    UNLIMITED: 'unlimited',
    USER:      'user',
};

const ROLE_LABELS = {
    admin:     'Администратор',
    unlimited: 'Без ограничений',
    user:      'Обычный пользователь',
};

const ROLE_ICONS = {
    admin:     '👑',
    unlimited: '⭐',
    user:      '🎵',
};

/** Возвращает роль текущего пользователя (или 'user' по умолчанию) */
function getCurrentRole() {
    const user = getCurrentUser();
    return user?.role ?? ROLES.USER;
}

/** Может ли пользователь загружать треки (теперь все залогиненные — монеты решают) */
function canUploadTracks() {
    return getCurrentUser() !== null;
}

/** Может ли пользователь оценивать треки (теперь все залогиненные — монеты решают) */
function canRateTracks() {
    return getCurrentUser() !== null;
}

/** Является ли пользователь администратором */
function isAdmin() {
    return getCurrentRole() === ROLES.ADMIN;
}

/**
 * Показывает/скрывает элементы по роли.
 * Вызывается при загрузке страницы и при смене пользователя.
 */
function applyRoleUI() {
    const upload = canUploadTracks();
    const rate   = canRateTracks();
    const admin  = isAdmin();

    // Кнопки/блоки загрузки треков (inline display у навбар-иконки задаёт shell.js)
    document.querySelectorAll('[data-role-upload]').forEach(el => {
        el.style.setProperty('display', upload ? '' : 'none', 'important');
    });

    // Кнопки/блоки оценки (data-role-rate атрибуты)
    document.querySelectorAll('[data-role-rate]').forEach(el => {
        el.style.display = rate ? '' : 'none';
    });

    // Раздел «Оценка» в навигации убран — список неоценённых треков теперь
    // доступен через фильтр «Не оценено» на странице Релизов (albums-page.js)

    // Звёздочка в мини-плеере и полном плеере
    const rateBtn     = document.getElementById('rateTrackButton');
    const fullRateBtn = document.getElementById('full-rate');
    if (rateBtn)     rateBtn.style.display     = rate ? '' : 'none';
    if (fullRateBtn) fullRateBtn.style.display = rate ? '' : 'none';

    // Блоки только для администратора
    document.querySelectorAll('[data-role-admin]').forEach(el => {
        el.style.display = admin ? '' : 'none';
    });
}

/**
 * Показывает тост «нет прав» при попытке запрещённого действия.
 * Использовать вместо тихого игнора.
 */
function showNoPermissionToast(action = 'выполнить это действие') {
    const role = getCurrentRole();
    const label = ROLE_LABELS[role] ?? role;
    if (typeof showPlayNotification === 'function') {
        showPlayNotification('Нет доступа', `Роль «${label}» не позволяет ${action}`);
    } else {
        alert(`Роль «${label}» не позволяет ${action}`);
    }
}

// ─── Панель управления ролями (только для admin) ──────────────────────────

async function openRolesPanel() {
    if (!isAdmin()) return;

    const currentUser = getCurrentUser();
    let users = [];

    try {
        const res = await fetch(`api/admin_roles.php?requester_id=${currentUser.id}`);
        const data = await res.json();
        if (!data.success) throw new Error(data.error);
        users = data.users;
    } catch (e) {
        showPlayNotification('Ошибка', 'Не удалось загрузить список пользователей');
        return;
    }

    // Удаляем старую панель если есть
    document.getElementById('roles-panel-overlay')?.remove();

    const overlay = document.createElement('div');
    overlay.id = 'roles-panel-overlay';
    overlay.innerHTML = `
        <div class="roles-panel">
            <div class="roles-panel__header">
                <span>👑 Управление ролями</span>
                <button class="roles-panel__close" onclick="document.getElementById('roles-panel-overlay').remove()">✕</button>
            </div>
            <div class="roles-panel__list">
                ${users.map(u => `
                    <div class="roles-panel__row" data-uid="${u.id}">
                        <img src="${u.avatar}" class="roles-panel__avatar" onerror="this.src='images/default-avatar.png'">
                        <span class="roles-panel__name">${u.username}</span>
                        <select class="roles-panel__select${u.id === currentUser.id ? ' roles-panel__select--self' : ''}"
                                data-uid="${u.id}"
                                ${u.id === currentUser.id ? 'disabled title="Нельзя изменить собственную роль"' : ''}>
                            <option value="admin"     ${u.role === 'admin'     ? 'selected' : ''}>👑 Администратор</option>
                            <option value="unlimited" ${u.role === 'unlimited' ? 'selected' : ''}>⭐ Без ограничений</option>
                            <option value="user"      ${u.role === 'user'      ? 'selected' : ''}>🎵 Обычный пользователь</option>
                        </select>
                        <span class="roles-panel__status" id="role-status-${u.id}"></span>
                    </div>
                `).join('')}
            </div>
        </div>
    `;

    // Стили панели
    if (!document.getElementById('roles-panel-styles')) {
        const style = document.createElement('style');
        style.id = 'roles-panel-styles';
        style.textContent = `
            #roles-panel-overlay {
                position: fixed; inset: 0; background: rgba(0,0,0,.6);
                display: flex; align-items: center; justify-content: center;
                z-index: 9999;
            }
            .roles-panel {
                background: var(--bg-secondary, #1a1a2e);
                border: 1px solid var(--border-color, #333);
                border-radius: 12px; padding: 20px;
                min-width: 420px; max-width: 90vw; max-height: 80vh;
                display: flex; flex-direction: column; gap: 12px;
            }
            .roles-panel__header {
                display: flex; justify-content: space-between; align-items: center;
                font-size: 16px; font-weight: 600; color: var(--text-primary, #fff);
            }
            .roles-panel__close {
                background: none; border: none; color: var(--text-secondary, #aaa);
                font-size: 18px; cursor: pointer; padding: 2px 6px; border-radius: 4px;
            }
            .roles-panel__close:hover { background: var(--bg-hover, #333); }
            .roles-panel__list { overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
            .roles-panel__row {
                display: flex; align-items: center; gap: 10px;
                padding: 8px; border-radius: 8px;
                background: var(--bg-primary, #111);
            }
            .roles-panel__avatar { width: 32px; height: 32px; border-radius: 50%; object-fit: cover; }
            .roles-panel__name { flex: 1; color: var(--text-primary, #fff); font-size: 14px; }
            .roles-panel__select {
                background: var(--bg-secondary, #1a1a2e);
                color: var(--text-primary, #fff);
                border: 1px solid var(--border-color, #444);
                border-radius: 6px; padding: 4px 8px; font-size: 13px; cursor: pointer;
            }
            .roles-panel__select--self { opacity: .5; }
            .roles-panel__status { font-size: 12px; min-width: 20px; }
        `;
        document.head.appendChild(style);
    }

    document.body.appendChild(overlay);

    // Закрытие по клику вне панели
    overlay.addEventListener('click', e => {
        if (e.target === overlay) overlay.remove();
    });

    // Изменение роли
    overlay.querySelectorAll('.roles-panel__select:not([disabled])').forEach(sel => {
        sel.addEventListener('change', async () => {
            const uid = parseInt(sel.dataset.uid);
            const newRole = sel.value;
            const statusEl = document.getElementById(`role-status-${uid}`);
            statusEl.textContent = '⏳';

            try {
                const res = await fetch('api/admin_roles.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        requester_id: currentUser.id,
                        user_id: uid,
                        role: newRole,
                    }),
                });
                const data = await res.json();
                statusEl.textContent = data.success ? '✓' : '✗';
                setTimeout(() => { statusEl.textContent = ''; }, 2000);
            } catch {
                statusEl.textContent = '✗';
            }
        });
    });
}
