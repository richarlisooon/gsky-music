/* ============================================================================
   Section: notifications, feat invitations and artist rendering
   ============================================================================ */

// ============================================================
//  FEAT SYSTEM
//  - Уведомления о фит-инвайтах (колокольчик)
//  - Выбор пользователей при загрузке трека
//  - Отображение фит-артистов везде
// ============================================================

// ── УВЕДОМЛЕНИЯ ─────────────────────────────────────────────

let _notifOpen = false;

// Синхронизируем подсветку кнопки-колокольчика с реальной видимостью панели,
// независимо от того, из какого места кода панель была закрыта.
(function initNotifBtnSync() {
    const panel = document.getElementById('notif-panel');
    const btn = document.getElementById('navbar-notif-btn');
    if (!panel || !btn) return;
    const sync = () => btn.classList.toggle('active', panel.style.display !== 'none' && panel.style.display !== '');
    new MutationObserver(sync).observe(panel, { attributes: true, attributeFilter: ['style'] });
})();

// Иконка колокольчика на мобилке: при открытой панели закрашена акцентом,
// при закрытой — акцент только если есть непрочитанные
function syncMobileNotifBtn() {
    const panel = document.getElementById('notif-panel');
    const icon = document.getElementById('mobile-notif-icon');
    if (!panel || !icon) return;
    const open = panel.style.display !== 'none' && panel.style.display !== '';
    const total = _notifCounts.feats + _notifCounts.messages + _notifCounts.achievements + _notifCounts.games + _notifCounts.suggestions + _notifCounts.prizes;
    const lit = open || total > 0;
    icon.style.color = lit ? 'var(--accent-primary)' : 'var(--text-secondary)';
    icon.style.filter = lit ? 'drop-shadow(0 0 8px var(--accent-glow))' : '';
}

(function initMobileNotifBtnSync() {
    const panel = document.getElementById('notif-panel');
    if (!panel) return;
    new MutationObserver(syncMobileNotifBtn).observe(panel, { attributes: true, attributeFilter: ['style'] });
})();

function toggleNotifPanel() {
    const panel = document.getElementById('notif-panel');
    _notifOpen = !_notifOpen;

    // На мобильном bottom-бар имеет overflow:hidden, из-за чего панель
    // обрезается, даже если она position:fixed. Телепортируем панель в <body>.
    if (window.innerWidth <= 768 && panel.parentElement !== document.body) {
        document.body.appendChild(panel);
    }

    panel.style.display = _notifOpen ? 'block' : 'none';
    if (_notifOpen) {
        // Если есть шахматные приглашения — открываем вкладку Игры
        if (_notifCounts.prizes > 0) {
            switchNotifTab('prizes');
        } else if (_notifCounts.games > 0 && _notifCounts.feats === 0 && _notifCounts.messages === 0 && _notifCounts.achievements === 0) {
            switchNotifTab('games');
        // Если есть непрочитанные ачивки — открываем вкладку ачивок
        } else if (_notifCounts.achievements > 0 && _notifCounts.feats === 0 && _notifCounts.messages === 0) {
            switchNotifTab('achievements');
        // Если есть непрочитанные сообщения — сразу открываем эту вкладку
        } else if (_notifCounts.messages > 0 && _notifCounts.feats === 0 && _notifCounts.achievements === 0) {
            switchNotifTab('messages');
        } else if (_notifCounts.suggestions > 0 && _notifCounts.feats === 0 && _notifCounts.messages === 0 && _notifCounts.achievements === 0 && _notifCounts.games === 0) {
            switchNotifTab('suggestions');
        } else {
            switchNotifTab(_activeNotifTab);
        }
    }
}

async function loadNotifications() {
    const user = getCurrentUser();
    if (!user) return;

    const list  = document.getElementById('notif-list');
    const badge = document.getElementById('notif-badge');
    if (!list) return;

    try {
        const res  = await fetch('../api/feat_invite.php?action=get_notifications', {
            method: 'POST',
            headers: {'Content-Type':'application/json'},
            body: JSON.stringify({user_id: user.id})
        });

        const data = await res.json();
        if (!data.success) return;

        const invites = data.invites || [];
        // Обновляем счётчик фитов
        _notifCounts.feats = invites.length;
        updateNotifBadges();

        if (invites.length === 0) {
            list.innerHTML = '<div class="notif-empty">Нет новых уведомлений</div>';
            return;
        }

        list.innerHTML = '';
        invites.forEach(inv => {
            const el = document.createElement('div');
            el.className = 'notif-item';
            MusicAwards.mark(el, 'track', inv.track_id);
            el.innerHTML = `
                <div class="notif-cover" style="background-image:url('${inv.track_cover || 'images/logo.png'}')"></div>
                <div class="notif-body">
                    <div class="notif-text">
                        <b>${inv.from_username}</b> приглашает тебя на фит
                    </div>
                    <div class="notif-track">${inv.track_title}</div>
                    <div class="notif-actions">
                        <button class="notif-btn notif-accept" onclick="respondInvite(${inv.id}, true, this)">✓ Принять</button>
                        <button class="notif-btn notif-decline" onclick="respondInvite(${inv.id}, false, this)">✕ Отказать</button>
                    </div>
                </div>
            `;
            list.appendChild(el);
        });

    } catch(e) {
    }
}

async function respondInvite(inviteId, accept, btnEl) {
    const user = getCurrentUser();
    if (!user) return;

    btnEl.closest('.notif-actions').innerHTML = '<span style="opacity:.5;font-size:12px">Сохраняется...</span>';

    try {
        const res  = await fetch('../api/feat_invite.php?action=respond', {
            method: 'POST',
            headers: {'Content-Type':'application/json'},
            body: JSON.stringify({invite_id: inviteId, user_id: user.id, accept})
        });
        const data = await res.json();
        if (data.success) {
            
            const item = btnEl;
            item.style.opacity = '0';
            item.style.transition = 'opacity 0.3s';
            setTimeout(() => { item.remove(); checkEmptyList(); }, 300);
            // Уменьшаем бейдж
            const badge = document.getElementById('notif-badge');
            if (badge) {
                const cnt = parseInt(badge.textContent) - 1;
                badge.textContent = cnt;
                badge.style.display = cnt > 0 ? 'flex' : 'none';
            }
            if (accept) {
                showPlayNotification?.('✅ Принято!', 'Ты добавлен как фит-артист', 'success');
            }
        }
    } catch(e) {
    }
}

function checkEmptyList() {
    const list = document.getElementById('notif-list');
    if (!list) return;
    // В режиме «Все» убираем опустевшие секции вместе с заголовками
    list.querySelectorAll('.notif-section').forEach(sec => {
        if (sec.children.length <= 1) sec.remove();
    });
    if (list.children.length === 0) {
        list.innerHTML = '<div class="notif-empty">Нет новых уведомлений</div>';
    }
}

// Закрываем панель при клике вне
document.addEventListener('click', e => {
    if (_notifOpen && !e.target.closest('.navbar-notif') && !e.target.closest('#mobile-notif-btn') && !e.target.closest('.notif-panel') && !e.target.closest('.notif-toast')) {
        _notifOpen = false;
        const panel = document.getElementById('notif-panel');
        if (panel) panel.style.display = 'none';
    }
});

// ── ИНИЦИАЛИЗАЦИЯ ПРИ ЛОГИНЕ ─────────────────────────────

// ── ЕДИНЫЙ СЧЁТЧИК УВЕДОМЛЕНИЙ ───────────────────────────────
let _notifCounts = { feats: 0, messages: 0, achievements: 0, games: 0, prizes: 0, suggestions: 0 };
let _activeNotifTab = 'all';
let _notifIntervalId = null;

const _notifTabNames = { all: 'Все', prizes: 'Награды премии', feats: 'Фиты', messages: 'Сообщения', achievements: 'Достижения', games: 'Игры', suggestions: 'Предложка' };

function _notifTabOrder() {
    const tabs = ['all', 'prizes', 'feats', 'messages', 'achievements', 'games'];
    if (typeof isAdmin === 'function' && isAdmin()) tabs.push('suggestions');
    return tabs;
}

function stepNotifTab(dir) {
    const tabs = _notifTabOrder();
    let i = tabs.indexOf(_activeNotifTab);
    if (i === -1) i = 0;
    switchNotifTab(tabs[(i + dir + tabs.length) % tabs.length]);
}

function updateNotifSelector() {
    const name = document.getElementById('notif-selector-name');
    if (!name) return;
    name.textContent = _notifTabNames[_activeNotifTab] || 'Все';
    const badge = document.getElementById('notif-selector-badge');
    if (badge) {
        const total = _notifCounts.feats + _notifCounts.messages + _notifCounts.achievements + _notifCounts.games + _notifCounts.suggestions + _notifCounts.prizes;
        const n = _activeNotifTab === 'all' ? total : (_notifCounts[_activeNotifTab] || 0);
        badge.textContent = n > 99 ? '99+' : n;
        badge.style.display = n > 0 ? 'inline-flex' : 'none';
    }
}

function updateNotifBadges() {
    const total = _notifCounts.feats + _notifCounts.messages + _notifCounts.achievements + _notifCounts.games + _notifCounts.suggestions + _notifCounts.prizes;
    const badge = document.getElementById('notif-badge');
    if (badge) {
        badge.textContent = total > 99 ? '99+' : total;
        badge.style.display = total > 0 ? 'flex' : 'none';
    }
    // Активируем анимацию колокольчика при наличии уведомлений
    const btn = document.getElementById('navbar-notif-btn');
    if (btn) btn.classList.toggle('has-notif', total > 0);
    // Мобильный бейдж и иконка
    const mobileBadge = document.getElementById('mobile-notif-badge');
    if (mobileBadge) {
        mobileBadge.textContent = total > 99 ? '99+' : total;
        mobileBadge.style.display = total > 0 ? 'flex' : 'none';
    }
    const mobileIcon = document.getElementById('mobile-notif-icon');
    if (mobileIcon) {
        if (total > 0) {
            mobileIcon.style.color = 'var(--accent-primary)';
            mobileIcon.style.filter = 'drop-shadow(0 0 8px var(--accent-glow))';
        } else {
            mobileIcon.style.color = 'var(--text-secondary)';
            mobileIcon.style.filter = '';
        }
    }
    // Открытая панель важнее счётчика — кнопка залита акцентом, иконка контрастная
    syncMobileNotifBtn();

    const featsBadge = document.getElementById('notif-tab-badge-feats');
    if (featsBadge) {
        featsBadge.textContent = _notifCounts.feats;
        featsBadge.style.display = _notifCounts.feats > 0 ? 'inline-flex' : 'none';
    }

    const msgsBadge = document.getElementById('notif-tab-badge-messages');
    if (msgsBadge) {
        msgsBadge.textContent = _notifCounts.messages > 99 ? '99+' : _notifCounts.messages;
        msgsBadge.style.display = _notifCounts.messages > 0 ? 'inline-flex' : 'none';
    }

    const achBadge = document.getElementById('notif-tab-badge-achievements');
    if (achBadge) {
        achBadge.textContent = _notifCounts.achievements > 99 ? '99+' : _notifCounts.achievements;
        achBadge.style.display = _notifCounts.achievements > 0 ? 'inline-flex' : 'none';
    }

    const gamesBadge = document.getElementById('notif-tab-badge-games');
    if (gamesBadge) {
        gamesBadge.textContent = _notifCounts.games > 99 ? '99+' : _notifCounts.games;
        gamesBadge.style.display = _notifCounts.games > 0 ? 'inline-flex' : 'none';
    }

    const suggBadge = document.getElementById('notif-tab-badge-suggestions');
    if (suggBadge) {
        suggBadge.textContent = _notifCounts.suggestions > 99 ? '99+' : _notifCounts.suggestions;
        suggBadge.style.display = _notifCounts.suggestions > 0 ? 'inline-flex' : 'none';
    }
    if (typeof window.updateSuggestionsBadge === 'function') window.updateSuggestionsBadge(_notifCounts.suggestions);
    updateNotifSelector();
}

// Вызывается модулем «Предложка», когда админ открыл его и всё прочитал
window.setSuggestionsUnread = function (n) {
    _notifCounts.suggestions = Math.max(0, n | 0);
    updateNotifBadges();
    if (_activeNotifTab === 'suggestions' && _notifOpen) loadSuggestionNotifications();
};

function switchNotifTab(tab) {
    _activeNotifTab = tab;
    updateNotifSelector();

    if (tab === 'all') {
        loadAllNotifications();
    } else if (tab === 'prizes') {
        AnnualPrizes.notifications();
    } else if (tab === 'suggestions') {
        loadSuggestionNotifications();
    } else if (tab === 'feats') {
        loadNotifications();
    } else if (tab === 'achievements') {
        loadAchievementNotifications();
    } else if (tab === 'games') {
        loadGameNotifications();
    } else {
        loadMessageNotifications();
    }
}

// Режим «Все»: loaders по очереди рендерят в #notif-list,
// после каждого готовый список переносится в свою секцию
async function loadAllNotifications() {
    const list = document.getElementById('notif-list');
    if (!list) return;
    list.innerHTML = '<div class="notif-empty" style="opacity:.4">Загрузка...</div>';

    const sections = [
        { title: 'Награды премии', load: AnnualPrizes.notifications },
        { title: 'Фиты', load: loadNotifications },
        { title: 'Сообщения', load: loadMessageNotifications },
        { title: 'Достижения', load: loadAchievementNotifications },
        { title: 'Игры', load: loadGameNotifications },
    ];
    if (typeof isAdmin === 'function' && isAdmin()) sections.push({ title: 'Предложка', load: loadSuggestionNotifications });

    const frag = document.createDocumentFragment();
    let any = false;
    for (const s of sections) {
        await s.load();
        // Пользователь успел переключить категорию — бросаем сборку
        if (_activeNotifTab !== 'all') return;
        const onlyEmpty = list.children.length === 1 && list.firstElementChild.classList.contains('notif-empty');
        if (list.children.length === 0 || onlyEmpty) continue;
        const sec = document.createElement('div');
        sec.className = 'notif-section';
        const h = document.createElement('div');
        h.className = 'notif-section-title';
        h.textContent = s.title;
        sec.appendChild(h);
        while (list.firstChild) sec.appendChild(list.firstChild);
        frag.appendChild(sec);
        any = true;
    }
    list.innerHTML = '';
    if (any) list.appendChild(frag);
    else list.innerHTML = '<div class="notif-empty">Нет уведомлений</div>';
}

async function loadMessageNotifications() {
    const list = document.getElementById('notif-list');
    if (!list) return;

    // Всегда загружаем свежие данные с сервера
    let conversations = null;
    list.innerHTML = '<div class="notif-empty" style="opacity:0.4;font-size:13px;padding:24px;text-align:center">Загрузка...</div>';
    try {
        if (typeof apiGetConversations === 'function') {
            conversations = await apiGetConversations();
            if (typeof chatState !== 'undefined') {
                chatState.conversations = conversations;
                chatState.unreadTotal = conversations.reduce((s, c) => s + parseInt(c.unread_count || 0), 0);
                _notifCounts.messages = chatState.unreadTotal;
                updateNotifBadges();
                if (typeof updateFloatingBadge === 'function') updateFloatingBadge();
            }
        }
    } catch(e) {
        list.innerHTML = '<div class="notif-empty">Не удалось загрузить</div>';
        return;
    }

    if (!conversations || conversations.length === 0) {
        list.innerHTML = '<div class="notif-empty">Нет диалогов</div>';
        return;
    }

    const withUnread = conversations.filter(c => parseInt(c.unread_count || 0) > 0);

    if (withUnread.length === 0) {
        list.innerHTML = '<div class="notif-empty">Нет непрочитанных сообщений</div>';
        return;
    }

    list.innerHTML = '';
    withUnread.forEach(conv => {
        const unread = parseInt(conv.unread_count || 0);
        const isGroup = conv.type === 'global' || conv.type === 'group';
        const name = conv.name || conv.other_username || 'Чат';
        const lastMsg = conv.last_message ? (conv.last_message.length > 40 ? conv.last_message.slice(0, 40) + '…' : conv.last_message) : '';
        const avatarContent = conv.avatar
            ? `<img src="${conv.avatar}" alt="">`
            : (isGroup ? '👥' : name.charAt(0).toUpperCase());

        const el = document.createElement('div');
        el.className = 'notif-item notif-item-msg';
        el.innerHTML = `
            <div class="notif-msg-avatar${isGroup ? ' group' : ''}">${avatarContent}</div>
            <div class="notif-body">
                <div class="notif-text"><b>${name}</b></div>
                ${lastMsg ? `<div class="notif-track">${lastMsg}</div>` : ''}
            </div>
            <div class="notif-unread-count">${unread > 99 ? '99+' : unread}</div>
        `;
        el.addEventListener('click', () => {
            // Закрываем панель уведомлений
            _notifOpen = false;
            const panel = document.getElementById('notif-panel');
            if (panel) panel.style.display = 'none';

            if (conv.id) {
                const chatPage = document.getElementById('chat-page');
                const alreadyOnChat = chatPage && chatPage.style.display !== 'none';

                if (alreadyOnChat) {
                    // Уже на странице чата — открываем диалог напрямую
                    if (typeof openConversation === 'function') openConversation(conv.id);
                } else {
                    // Ставим pending и переходим — initChatPage подхватит
                    if (typeof chatState !== 'undefined') chatState.pendingConversationId = conv.id;
                    if (typeof navigateTo === 'function') navigateTo('chat');
                }
            }
        });
        list.appendChild(el);
    });
}

// ── АЧИВКИ: загрузка уведомлений ──────────────────────────────
async function loadAchievementNotifications() {
    const user = getCurrentUser();
    if (!user) return;

    const list = document.getElementById('notif-list');
    if (!list) return;

    list.innerHTML = '<div class="notif-empty" style="opacity:0.4;font-size:13px;padding:24px;text-align:center">Загрузка...</div>';

    try {
        const res  = await fetch(`../api/achievement_notifications.php?action=get&user_id=${user.id}`);
        const data = await res.json();

        if (!data.success) {
            list.innerHTML = '<div class="notif-empty">Не удалось загрузить</div>';
            return;
        }

        const notifications = data.notifications || [];
        _notifCounts.achievements = notifications.length;
        updateNotifBadges();

        if (notifications.length === 0) {
            list.innerHTML = '<div class="notif-empty">Нет новых достижений</div>';
            return;
        }

        const rarityColors = {
            bronze:    'linear-gradient(135deg,#cd7f32,#a0522d)',
            silver:    'linear-gradient(135deg,#c0c0c0,#808080)',
            gold:      'linear-gradient(135deg,#ffd700,#b8860b)',
            legendary: 'linear-gradient(135deg,#9b59b6,#e74c3c)',
            secret:    'linear-gradient(135deg,#8b0a3c,#4c0ea3)',
        };

        const rarityLabels = {
            bronze:    'Бронза',
            silver:    'Серебро',
            gold:      'Золото',
            legendary: 'Легенда',
            secret:    'Секретное',
        };

        list.innerHTML = '';

        // Кнопка «Отметить все как прочитанные»
        if (notifications.length > 1) {
            const readAllBtn = document.createElement('button');
            readAllBtn.className = 'notif-read-all-btn';
            readAllBtn.textContent = 'Отметить все как прочитанные';
            readAllBtn.onclick = () => markAllAchievementsRead(user.id, notifications.map(n => n.id));
            list.appendChild(readAllBtn);
        }

        notifications.forEach(notif => {
            const el = document.createElement('div');
            el.className = 'notif-item notif-item-achievement';
            el.dataset.notifId = notif.id;

            const gradient = rarityColors[notif.rarity] || rarityColors.bronze;
            const rarityLabel = rarityLabels[notif.rarity] || notif.rarity;
            const earnedDate  = notif.earned_at
                ? new Date(String(notif.earned_at).replace(' ', 'T')).toLocaleString('ru-RU', {
                    day: 'numeric',
                    month: 'long',
                    hour: '2-digit',
                    minute: '2-digit'
                })
                : '';

            el.innerHTML = `
                <div class="notif-ach-icon" style="background:${String(notif.icon).includes('<svg') ? 'transparent' : gradient}">${metalAchievementIcon(notif.icon, notif.rarity)}</div>
                <div class="notif-body">
                    <div class="notif-text"><b>${notif.name}</b></div>
                    <div class="notif-track">
                        <span class="notif-ach-rarity notif-ach-rarity--${notif.rarity}">${rarityLabel}</span>
                        ${earnedDate ? `<span class="notif-ach-time">${earnedDate}</span>` : ''}
                    </div>
                </div>
                <button class="notif-ach-dismiss" title="Скрыть" onclick="dismissAchievementNotif(${notif.id}, this)">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
            `;
            el.addEventListener('click', (e) => {
                // Не реагируем на клик по кнопке закрытия
                if (e.target.closest('.notif-ach-dismiss')) return;

                _notifOpen = false;
                const panel = document.getElementById('notif-panel');
                if (panel) panel.style.display = 'none';

                // Уведомление убрано: пользователь перешёл к достижению
                if (typeof dismissAchievementNotif === 'function') dismissAchievementNotif(notif.id, el);

                // Ведём к конкретному достижению: вкладка «Достижения» + его страница + подсветка
                const key = notif.achievement_key;
                try { localStorage.setItem('pp-active-tab', 'pp-tab-achievements'); } catch (e) {}
                window._pendingAchievementKey = key;

                const profilePage = document.getElementById('profile-page');
                const alreadyOnProfile = profilePage && profilePage.style.display !== 'none';

                if (alreadyOnProfile) {
                    const tabBtn = document.querySelector('#pp-tabs .pp-tab[data-tab="pp-tab-achievements"]');
                    if (tabBtn) tabBtn.click();
                    if (document.querySelector('#pp-ach-pages .pp-ach-page-btn')) {
                        window._pendingAchievementKey = null;
                        if (typeof window.revealProfileAchievement === 'function') window.revealProfileAchievement(key);
                    }
                    // Если сетка ещё грузится — pending подхватит renderAchievementPages
                } else {
                    if (typeof navigateTo === 'function') navigateTo('profile');
                    // Достижения догружаются асинхронно — раскроем, когда сетка отрисуется
                    setTimeout(() => {
                        if (window._pendingAchievementKey && typeof window.revealProfileAchievement === 'function') {
                            const k = window._pendingAchievementKey;
                            window._pendingAchievementKey = null;
                            window.revealProfileAchievement(k);
                        }
                    }, 1000);
                }
            });
            list.appendChild(el);
        });

    } catch(e) {
        list.innerHTML = '<div class="notif-empty">Ошибка загрузки</div>';
    }
}

async function dismissAchievementNotif(notifId, btnEl) {
    const user = getCurrentUser();
    if (!user) return;

    const item = btnEl.closest('.notif-item-achievement');
    if (item) {
        item.style.opacity = '0';
        item.style.transition = 'opacity 0.25s';
        setTimeout(() => {
            item.remove();
            // Удаляем кнопку «отметить все» если осталась одна запись
            const list = document.getElementById('notif-list');
            const remaining = list ? list.querySelectorAll('.notif-item-achievement') : [];
            const readAllBtn = list ? list.querySelector('.notif-read-all-btn') : null;
            if (remaining.length <= 1 && readAllBtn) readAllBtn.remove();
            if (remaining.length === 0) {
                list.innerHTML = '<div class="notif-empty">Нет новых достижений</div>';
            }
        }, 250);
    }

    _notifCounts.achievements = Math.max(0, _notifCounts.achievements - 1);
    updateNotifBadges();

    try {
        await fetch('../api/achievement_notifications.php?action=mark_read', {
            method:  'POST',
            headers: {'Content-Type': 'application/json'},
            body:    JSON.stringify({user_id: user.id, ids: [notifId]}),
        });
    } catch(e) {}
}

async function markAllAchievementsRead(userId, ids) {
    const list = document.getElementById('notif-list');
    if (list) {
        list.querySelectorAll('.notif-item-achievement').forEach(el => {
            el.style.opacity = '0';
            el.style.transition = 'opacity 0.25s';
        });
        setTimeout(() => {
            list.innerHTML = '<div class="notif-empty">Нет новых достижений</div>';
        }, 270);
    }
    _notifCounts.achievements = 0;
    updateNotifBadges();

    try {
        await fetch('../api/achievement_notifications.php?action=mark_read', {
            method:  'POST',
            headers: {'Content-Type': 'application/json'},
            body:    JSON.stringify({user_id: userId, ids}),
        });
    } catch(e) {}
}


// ── ПРЕДЛОЖКА: уведомления для администраторов ───────────────
function _sgEsc(str) {
    return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function loadSuggestionNotifications() {
    const user = getCurrentUser();
    if (!user) return;
    const list = document.getElementById('notif-list');
    if (!list) return;

    list.innerHTML = '<div class="notif-empty" style="opacity:0.4;font-size:13px;padding:24px;text-align:center">Загрузка...</div>';
    try {
        const res  = await fetch(`../api/suggestions.php?action=notifications&requester_id=${user.id}`);
        const data = await res.json();
        if (!data.success) { list.innerHTML = '<div class="notif-empty">Не удалось загрузить</div>'; return; }

        const items = data.notifications || [];
        _notifCounts.suggestions = items.length;
        updateNotifBadges();

        list.innerHTML = '';

        // Кнопка входа в предложку — только в её собственном режиме,
        // в «Все» секция должна содержать лишь сами уведомления
        if (_activeNotifTab === 'suggestions') {
            const openBtn = document.createElement('button');
            openBtn.className = 'notif-sg-open';
            openBtn.textContent = 'Открыть предложку';
            openBtn.onclick = () => {
                _notifOpen = false;
                const panel = document.getElementById('notif-panel');
                if (panel) panel.style.display = 'none';
                if (typeof openSuggestionsPanel === 'function') openSuggestionsPanel();
            };
            list.appendChild(openBtn);
        }

        if (items.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'notif-empty';
            empty.textContent = 'Нет новых предложений';
            list.appendChild(empty);
            return;
        }

        if (items.length > 1) {
            const readAllBtn = document.createElement('button');
            readAllBtn.className = 'notif-read-all-btn';
            readAllBtn.textContent = 'Отметить все как прочитанные';
            readAllBtn.onclick = () => markAllSuggestionsRead();
            list.appendChild(readAllBtn);
        }

        items.forEach(n => {
            const el = document.createElement('div');
            el.className = 'notif-item notif-item-suggestion';
            el.dataset.notifId = n.id;
            const when = n.ts
                ? new Date(n.ts * 1000).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
                : '';
            const avatar = n.avatar
                ? `<img src="${_sgEsc(n.avatar)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`
                : `<span>${_sgEsc((n.username || '?').charAt(0).toUpperCase())}</span>`;
            el.innerHTML = `
                <div class="notif-msg-avatar">${avatar}</div>
                <div class="notif-body">
                    <div class="notif-text"><b>${_sgEsc(n.username)}</b></div>
                    <div class="notif-track">${_sgEsc(n.preview)}</div>
                    ${when ? `<div class="notif-sg-time">${_sgEsc(when)}</div>` : ''}
                </div>
                <button class="notif-ach-dismiss" title="Прочитано" aria-label="Отметить прочитанным">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>`;
            el.addEventListener('click', e => {
                if (e.target.closest('.notif-ach-dismiss')) {
                    dismissSuggestionNotif(n.id, el);
                    return;
                }
                openBtn.onclick();
            });
            list.appendChild(el);
        });
    } catch (e) {
        list.innerHTML = '<div class="notif-empty">Ошибка загрузки</div>';
    }
}

async function _markSuggestionsRead(ids) {
    const user = getCurrentUser();
    if (!user) return;
    try {
        await fetch('../api/suggestions.php?action=mark_read', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(ids ? { requester_id: user.id, ids } : { requester_id: user.id })
        });
    } catch (e) {}
}

function dismissSuggestionNotif(notifId, itemEl) {
    if (itemEl) {
        itemEl.style.transition = 'opacity 0.25s';
        itemEl.style.opacity = '0';
        setTimeout(() => {
            itemEl.remove();
            const list = document.getElementById('notif-list');
            const left = list ? list.querySelectorAll('.notif-item-suggestion').length : 0;
            if (list && left <= 1) list.querySelector('.notif-read-all-btn')?.remove();
            if (list && left === 0 && !list.querySelector('.notif-empty')) {
                const empty = document.createElement('div');
                empty.className = 'notif-empty';
                empty.textContent = 'Нет новых предложений';
                list.appendChild(empty);
            }
        }, 250);
    }
    _notifCounts.suggestions = Math.max(0, _notifCounts.suggestions - 1);
    updateNotifBadges();
    _markSuggestionsRead([notifId]);
}

function markAllSuggestionsRead() {
    const list = document.getElementById('notif-list');
    if (list) {
        list.querySelectorAll('.notif-item-suggestion, .notif-read-all-btn').forEach(el => el.remove());
        const empty = document.createElement('div');
        empty.className = 'notif-empty';
        empty.textContent = 'Нет новых предложений';
        list.appendChild(empty);
    }
    _notifCounts.suggestions = 0;
    updateNotifBadges();
    _markSuggestionsRead(null);
}

// ── ИГРЫ: загрузка шахматных приглашений ─────────────────────
async function loadGameNotifications() {
    const user = getCurrentUser();
    if (!user) return;
    const list = document.getElementById('notif-list');
    if (!list) return;

    list.innerHTML = '<div class="notif-empty" style="opacity:0.4;font-size:13px;padding:24px;text-align:center">Загрузка...</div>';
    try {
        const res  = await fetch(`../api/minigames.php?action=get_invites&user_id=${user.id}`);
        const data = await res.json();
        if (!data.success) { list.innerHTML = '<div class="notif-empty">Ошибка загрузки</div>'; return; }

        const invites = data.invites || [];
        _notifCounts.games = invites.length;
        updateNotifBadges();

        if (invites.length === 0) {
            list.innerHTML = '<div class="notif-empty">Нет новых вызовов</div>';
            return;
        }

        list.innerHTML = '';
        invites.forEach(inv => {
            const el = document.createElement('div');
            el.className = 'notif-item notif-item-game';
            const avatar = inv.avatar
                ? `<img src="${inv.avatar}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`
                : `<span style="font-size:18px;font-weight:700">${inv.username.charAt(0).toUpperCase()}</span>`;
            el.innerHTML = `
                <div class="notif-msg-avatar">${avatar}</div>
                <div class="notif-body">
                    <div class="notif-text"><b>${inv.username}</b> вызывает тебя на ${inv.game==='royale'?'GSKY Royale':'шахматы ♟️'}</div>
                    <div class="notif-track" style="opacity:.6;font-size:11px">Нажми принять, чтобы начать матч</div>
                    <div class="notif-actions" style="margin-top:8px;display:flex;gap:6px;">
                        <button class="notif-btn notif-accept" onclick="respondChessInvite(${inv.id}, true, this)">✓ Принять</button>
                        <button class="notif-btn notif-decline" onclick="respondChessInvite(${inv.id}, false, this)">✕ Отклонить</button>
                    </div>
                </div>
            `;
            list.appendChild(el);
        });
    } catch(e) {
        list.innerHTML = '<div class="notif-empty">Ошибка загрузки</div>';
    }
}

async function respondChessInvite(inviteId, accept, btnEl) {
    const user = getCurrentUser();
    if (!user) return;
    if (inviteId < 0) {
        const item = btnEl.closest('.notif-item-game');
        const actions = item.querySelectorAll('button');
        actions.forEach(b=>b.disabled=true);
        try {
            await ensurePageResources('minigames');
            await window.respondRoyale(-inviteId,accept);
            if (accept) {
                _notifOpen=false;
                document.getElementById('notif-panel').style.display='none';
            }
            await loadGameNotifications();
        } catch(e) {
            actions.forEach(b=>b.disabled=false);
            item.querySelector('.notif-track').textContent=e.message;
        }
        return;
    }
    const actionsEl = btnEl.closest('.notif-actions');
    if (actionsEl) actionsEl.innerHTML = '<span style="opacity:.5;font-size:12px">Сохраняется...</span>';
    try {
        const res  = await fetch('../api/minigames.php?action=respond', {
            method: 'POST', headers: {'Content-Type':'application/json'},
            body: JSON.stringify({user_id: user.id, invite_id: inviteId, accept})
        });
        const data = await res.json();
        if (data.success) {
            const item = btnEl.closest('.notif-item-game');
            if (item) { item.style.opacity='0'; item.style.transition='opacity .25s'; setTimeout(()=>item.remove(),260); }
            _notifCounts.games = Math.max(0, _notifCounts.games - 1);
            updateNotifBadges();
            if (accept && data.game_id) {
                // Закрываем панель
                _notifOpen = false;
                const panel = document.getElementById('notif-panel');
                if (panel) panel.style.display = 'none';

                const gameId = data.game_id;
                const minigamesPage = document.getElementById('minigames-page');
                const alreadyOnPage = minigamesPage && minigamesPage.style.display !== 'none';

                if (alreadyOnPage) {
                    // Уже на странице миниигр — открываем игру сразу
                    if (typeof mgJoinGame === 'function') mgJoinGame(gameId);
                } else {
                    // Переходим на страницу миниигр, initMinigamesPage подхватит game_id
                    window._pendingChessGameId = gameId;
                    if (typeof navigateTo === 'function') navigateTo('minigames');
                }
            }
        }
    } catch(e) { console.error('respondChessInvite error:', e); }
}

function clearNotifications() {
    AnnualPrizes.reset();
    // Останавливаем опрос сервера при выходе из аккаунта
    if (_notifIntervalId !== null) {
        clearInterval(_notifIntervalId);
        _notifIntervalId = null;
    }
    _notifCounts = { feats: 0, messages: 0, achievements: 0, games: 0, prizes: 0, suggestions: 0 };
    _activeNotifTab = 'all';
    _notifOpen = false;
    _firstCheck = true;
    _prevNotifData = { featIds: new Set(), achIds: new Set(), gameIds: new Set(), suggIds: new Set() };
    // Убираем висящие тосты
    document.querySelectorAll('.notif-toast').forEach(t => t.remove());
    if (typeof window.closeSuggestionsUI === 'function') window.closeSuggestionsUI();
    const panel = document.getElementById('notif-panel');
    if (panel) panel.style.display = 'none';
    const list = document.getElementById('notif-list');
    if (list) list.innerHTML = '<div class="notif-empty">Нет уведомлений</div>';
    const wrap = document.getElementById('navbar-notif-wrap');
    if (wrap) wrap.style.display = 'none';
    updateNotifBadges();
}

function initFeatNotifications() {
    const user = getCurrentUser();
    const wrap = document.getElementById('navbar-notif-wrap');
    if (!wrap) return;

    // Сбрасываем счётчики и список при каждом вызове (смена аккаунта)
    _notifCounts = { feats: 0, messages: 0, achievements: 0, games: 0, prizes: 0, suggestions: 0 };
    _firstCheck = true;
    _prevNotifData = { featIds: new Set(), achIds: new Set(), gameIds: new Set(), suggIds: new Set() };
    const list = document.getElementById('notif-list');
    if (list) list.innerHTML = '<div class="notif-empty">Нет уведомлений</div>';
    updateNotifBadges();

    if (user) {
        wrap.style.display = 'flex';

        // Загружаем непрочитанные сообщения при старте (не покрывается checkNotifCount)
        if (typeof apiGetConversations === 'function') {
            apiGetConversations().then(convs => {
                if (typeof chatState !== 'undefined') {
                    chatState.conversations = convs;
                    chatState.unreadTotal = convs.reduce((s, c) => s + parseInt(c.unread_count || 0), 0);
                }
                _notifCounts.messages = (typeof chatState !== 'undefined') ? chatState.unreadTotal : 0;
                updateNotifBadges();
            }).catch(() => {});
        }

        // Все остальные счётчики (feats, ачивки, игры) — разовая загрузка при старте.
        // Дальнейшие обновления приходят мгновенно через SSE (см. handleFeatSSENotifications),
        // отдельный polling больше не нужен.
        checkNotifCount(user.id);
        AnnualPrizes.refresh().catch(e=>console.warn(e));
    } else {
        wrap.style.display = 'none';
    }
}

// Предыдущие данные для сравнения (чтобы показывать toast только на новые)
let _prevNotifData = { featIds: new Set(), achIds: new Set(), gameIds: new Set(), suggIds: new Set() };
let _firstCheck = true;

async function checkNotifCount(userId) {
    // Разовая загрузка полного списка (feat-приглашения + ачивки + шахматные приглашения)
    // при старте страницы / смене аккаунта. Дальнейшие обновления — через SSE, см. ниже.
    const result = await fetch('../api/feat_invite.php?action=get_all_notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId })
    }).then(r => r.json()).catch(() => null);

    if (!result?.success) return;
    _applyNotifData(result, /*isFullSnapshot=*/true);
}

// Общая обработка данных об уведомлениях, независимо от источника:
// - полный снапшот при первой загрузке (isFullSnapshot=true, счётчики берутся из длины списков)
// - точечный пуш новых уведомлений по SSE (isFullSnapshot=false, счётчики уже посчитаны сервером)
function _applyNotifData(data, isFullSnapshot) {
    const feats = data.invites        || [];
    const achs  = data.notifications  || [];
    const games = data.game_invites   || [];
    const suggs = data.suggestions    || [];
    if (!isFullSnapshot && achs.some(a => a.achievement_key?.startsWith('award_best_'))) {
        AnnualPrizes.refresh().catch(e=>console.warn(e));
    }

    if (!_firstCheck) {
        feats.forEach(inv => {
            if (!_prevNotifData.featIds.has(inv.id)) _showNotifToast('feat', inv);
        });
        achs.forEach(notif => {
            if (!_prevNotifData.achIds.has(notif.id)) _showNotifToast('achievement', notif);
        });
        games.forEach(inv => {
            if (!_prevNotifData.gameIds.has(inv.id)) _showNotifToast('game', inv);
        });
        const newSuggs = suggs.filter(sg => !_prevNotifData.suggIds.has(sg.id));
        newSuggs.forEach(sg => _showNotifToast('suggestion', sg));
        if (newSuggs.length) window.dispatchEvent(new CustomEvent('suggestions:new'));
    }

    if (isFullSnapshot) {
        // Полный список — счётчики и известные ID берём прямо из него
        _notifCounts.feats = feats.length;
        _notifCounts.achievements = achs.length;
        _notifCounts.games = games.length;
        _notifCounts.suggestions = suggs.length;
        _prevNotifData.suggIds = new Set(suggs.map(sg => sg.id));
        _prevNotifData.featIds = new Set(feats.map(i => i.id));
        _prevNotifData.achIds  = new Set(achs.map(n => n.id));
        _prevNotifData.gameIds = new Set(games.map(g => g.id));
    } else {
        // Пуш от SSE содержит только НОВЫЕ элементы + актуальные счётчики отдельным полем
        if (data.counts) {
            _notifCounts.feats        = data.counts.feats;
            _notifCounts.achievements = data.counts.achievements;
            _notifCounts.games        = data.counts.games;
            if (typeof data.counts.suggestions === 'number') _notifCounts.suggestions = data.counts.suggestions;
        }
        suggs.forEach(sg => _prevNotifData.suggIds.add(sg.id));
        feats.forEach(f => _prevNotifData.featIds.add(f.id));
        achs.forEach(a => _prevNotifData.achIds.add(a.id));
        games.forEach(g => _prevNotifData.gameIds.add(g.id));
    }

    if (typeof chatState !== 'undefined') {
        _notifCounts.messages = chatState.unreadTotal || 0;
    }

    _firstCheck = false;
    updateNotifBadges();
}

// Вызывается из chat.js при получении event: notifications по SSE-каналу —
// приходит мгновенно (в течение нескольких секунд), без polling'a раз в 15 сек.
window.handleFeatSSENotifications = function(data) {
    _applyNotifData(data, /*isFullSnapshot=*/false);
};

function _openNotifPanelOnTab(tab) {
    // Если панель закрыта — открываем через toggleNotifPanel (она обрабатывает мобайл/позиционирование)
    if (!_notifOpen) {
        toggleNotifPanel();
    }
    switchNotifTab(tab);
}

function _ensureToastStyles() {
    if (document.getElementById('notif-toast-styles')) return;
    const style = document.createElement('style');
    style.id = 'notif-toast-styles';
    style.textContent = `
        .notif-toast {
            position: fixed;
            bottom: 24px;
            right: 24px;
            z-index: 99998;
            pointer-events: all !important;
            background: var(--bg-secondary, #13131f);
            border: 1.5px solid var(--accent-primary, #00eeff);
            border-left: 4px solid var(--accent-primary, #00eeff);
            border-radius: 14px;
            padding: 14px 16px;
            min-width: 260px;
            max-width: 320px;
            display: flex;
            align-items: center;
            gap: 12px;
            box-shadow: 0 4px 30px rgba(0,0,0,.4);
            opacity: 0;
            transform: translateX(40px);
            transition: opacity .35s ease, transform .35s cubic-bezier(.34,1.4,.64,1);
            cursor: pointer;
            color: #fff;
        }
        .notif-toast-avatar-placeholder {
            width: 38px; height: 38px; border-radius: 50%;
            background: var(--accent-primary, #00eeff);
            display: flex; align-items: center; justify-content: center;
            font-weight: 700; font-size: 16px; flex-shrink: 0;
            color: #fff;
        }
        .notif-toast-label {
            font-family:var(--font-primary);
            font-size: 11px; opacity: .5;
            text-transform: uppercase; letter-spacing: .8px; margin-bottom: 2px;
        }
        .notif-toast-title {
            font-family:var(--font-primary);
            font-size: 13px; font-weight: 700;
            white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
            color: #fff;
        }
        .notif-toast-sub {
            font-size: 12px; opacity: .6; margin-top: 2px;
            white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .notif-toast-close {
            color: rgba(255,255,255,.3); font-size: 18px;
            flex-shrink: 0; line-height: 1; background: none;
            border: none; cursor: pointer; padding: 0;
        }
        .notif-toast-ach-icon {
            width: 38px; height: 38px; border-radius: 50%;
            display: flex; align-items: center; justify-content: center;
            font-size: 22px; flex-shrink: 0;
        }
        .notif-toast-ach-icon svg, .notif-ach-icon svg {
            width: 100%; height: 100%; display: block;
        }
    `;
    document.head.appendChild(style);
}

function _showNotifToast(type, data) {
    if (type === 'achievement') {
        document.dispatchEvent(new CustomEvent('achievement:received', { detail: data }));
    }

    _ensureToastStyles();

    const toast = document.createElement('div');
    toast.className = 'notif-toast notif-toast-' + type;

    if (type === 'achievement') {
        const rarityColors = {
            bronze: '#cd7f32', silver: '#c0c0c0', gold: '#ffd700', legendary: '#9b59b6', secret: '#8b0a3c'
        };
        const color = rarityColors[data.rarity] || rarityColors.bronze;
        toast.style.borderColor = color;
        toast.style.borderLeftColor = color;
        toast.innerHTML = `
            <div class="notif-toast-ach-icon" style="background:${String(data.icon || '').includes('<svg') ? 'transparent' : `linear-gradient(135deg,${color}cc,${color}66)`}">${metalAchievementIcon(data.icon, data.rarity) || '🏆'}</div>
            <div style="flex:1;min-width:0">
                <div class="notif-toast-label">Новое достижение</div>
                <div class="notif-toast-title" style="color:${color}">${data.name}</div>
                <div class="notif-toast-sub">${data.desc || ''}</div>
            </div>
            <button class="notif-toast-close">×</button>
        `;
        _mountToast(toast, () => {
            if (typeof navigateTo === 'function') navigateTo('profile');
            setTimeout(() => document.getElementById('pp-achievements-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 600);
        });

    } else if (type === 'game') {
        const avatarHtml = data.avatar
            ? `<img src="${data.avatar}" style="width:38px;height:38px;border-radius:50%;object-fit:cover;flex-shrink:0">`
            : `<div class="notif-toast-avatar-placeholder">${(data.username || '?').charAt(0).toUpperCase()}</div>`;
        toast.innerHTML = `
            ${avatarHtml}
            <div style="flex:1;min-width:0">
                <div class="notif-toast-label">Вызов на ${data.game==='royale'?'GSKY Royale':'шахматы'}</div>
                <div class="notif-toast-title">${data.username || 'Игрок'}</div>
                <div class="notif-toast-sub">Нажми принять в уведомлениях</div>
            </div>
            <button class="notif-toast-close">×</button>
        `;
        _mountToast(toast, () => {
            _openNotifPanelOnTab('games');
        });

    } else if (type === 'suggestion') {
        const avatarHtml = data.avatar
            ? `<img src="${_sgEsc(data.avatar)}" alt="" style="width:38px;height:38px;border-radius:50%;object-fit:cover;flex-shrink:0">`
            : `<div class="notif-toast-avatar-placeholder">${_sgEsc((data.username || '?').charAt(0).toUpperCase())}</div>`;
        toast.innerHTML = `
            ${avatarHtml}
            <div style="flex:1;min-width:0">
                <div class="notif-toast-label">Новое предложение</div>
                <div class="notif-toast-title">${_sgEsc(data.username || 'Пользователь')}</div>
                <div class="notif-toast-sub">${_sgEsc(data.preview || '')}</div>
            </div>
            <button class="notif-toast-close">×</button>
        `;
        _mountToast(toast, () => {
            if (typeof openSuggestionsPanel === 'function') openSuggestionsPanel();
        });

    } else if (type === 'feat') {
        const avatarHtml = data.requester_avatar
            ? `<img src="${data.requester_avatar}" style="width:38px;height:38px;border-radius:50%;object-fit:cover;flex-shrink:0">`
            : `<div class="notif-toast-avatar-placeholder">${(data.requester_name || '?').charAt(0).toUpperCase()}</div>`;
        toast.innerHTML = `
            ${avatarHtml}
            <div style="flex:1;min-width:0">
                <div class="notif-toast-label">Фит-приглашение</div>
                <div class="notif-toast-title">${data.requester_name || 'Пользователь'}</div>
                <div class="notif-toast-sub">🎵 ${data.track_title || ''}</div>
            </div>
            <button class="notif-toast-close">×</button>
        `;
        _mountToast(toast, () => {
            _openNotifPanelOnTab('feats');
        });
    }
}

function _mountToast(toast, onClick) {
    // Сдвигаем предыдущие тосты вверх
    document.querySelectorAll('.notif-toast').forEach(t => {
        const bottom = parseInt(t.style.bottom) || 24;
        t.style.bottom = (bottom + 90) + 'px';
    });

    toast.style.pointerEvents = 'all';
    toast.style.cursor = 'pointer';
    document.body.appendChild(toast);
    requestAnimationFrame(() => requestAnimationFrame(() => {
        toast.style.opacity = '1';
        toast.style.transform = 'translateX(0)';
    }));

    function hide() {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(40px)';
        setTimeout(() => toast.remove(), 350);
    }

    toast.addEventListener('mousedown', (e) => {
        if (e.target.closest('.notif-toast-close')) {
            hide();
            return;
        }
        if (onClick) onClick();
    });

    const timer = setTimeout(hide, 5000);
    toast.addEventListener('mouseenter', () => clearTimeout(timer));
    toast.addEventListener('mouseleave', () => setTimeout(hide, 2000));
}

// ── FEAT-PICKER В ФОРМЕ ЗАГРУЗКИ ────────────────────────────

async function initFeatPicker(formEl) {
    const check = formEl.querySelector('.feat-enabled-check');
    const picker = formEl.querySelector('.feat-picker');
    if (!check || !picker) return;

    check.addEventListener('change', async () => {
        if (check.checked) {
            picker.style.display = 'block';
            await loadFeatUserList(picker, formEl);
        } else {
            picker.style.display = 'none';
            updateFeatChips(formEl);
        }
    });
}

async function loadFeatUserList(pickerEl, formEl) {
    const listEl = pickerEl.querySelector('.feat-users-list');
    if (!listEl || listEl.dataset.loaded) return;
    listEl.dataset.loaded = '1';

    const currentUser = getCurrentUser();

    // Skeleton loading
    listEl.innerHTML = Array(6).fill(0).map(() => `
        <div class="feat-card feat-card-skeleton">
            <div class="feat-card-avatar-wrap"><div class="feat-card-avatar skel-pulse"></div></div>
            <div class="feat-card-name skel-pulse" style="width:60%;height:10px;border-radius:6px;margin-top:6px;"></div>
        </div>
    `).join('');

    try {
        const res  = await fetch('../api/get_users.php');
        const data = await res.json();
        const users = (data.users || data.data || data || [])
            .filter(u => u.id != (formEl.dataset.ownerId || currentUser?.id));

        listEl.innerHTML = '';
        users.forEach((u, i) => {
            const label = document.createElement('label');
            label.className = 'feat-card';
            label.dataset.username = u.username.toLowerCase();
            label.style.animationDelay = (i * 0.04) + 's';
            const avatar = u.avatar || 'images/default-avatar.png';
            label.innerHTML = `
                <input type="checkbox" class="feat-user-check" value="${u.id}" data-username="${u.username}">
                <div class="feat-card-avatar-wrap">
                    <div class="feat-card-avatar" style="background-image:url('${avatar}')"></div>
                    <div class="feat-card-check">
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    </div>
                </div>
                <span class="feat-card-name">${u.username}</span>
            `;
            label.querySelector('input').addEventListener('change', () => {
                updateFeatChips(formEl || pickerEl.closest('.track-upload-form'));
            });
            listEl.appendChild(label);
        });

        if (users.length === 0) {
            listEl.innerHTML = '<div class="feat-no-results">No artists found</div>';
        }

        // Wire up search
        const searchInput = pickerEl.querySelector('.feat-search-input');
        if (searchInput) {
            searchInput.addEventListener('input', () => {
                const q = searchInput.value.toLowerCase().trim();
                let anyVisible = false;
                listEl.querySelectorAll('.feat-card').forEach(opt => {
                    const match = !q || opt.dataset.username.includes(q);
                    opt.classList.toggle('feat-hidden', !match);
                    if (match) anyVisible = true;
                });
                let noRes = listEl.querySelector('.feat-no-results');
                if (!anyVisible) {
                    if (!noRes) { noRes = document.createElement('div'); noRes.className = 'feat-no-results'; noRes.textContent = 'No artists found'; listEl.appendChild(noRes); }
                } else if (noRes) noRes.remove();
            });
        }
    } catch(e) {
        listEl.innerHTML = '<div class="feat-no-results">Failed to load</div>';
    }
}

function updateFeatChips(formEl) {
    if (!formEl) return;
    const chipsWrap = formEl.querySelector('.feat-selected-chips');
    if (!chipsWrap) return;
    const checked = [...formEl.querySelectorAll('.feat-user-check:checked')];
    chipsWrap.innerHTML = '';
    checked.forEach(inp => {
        const card = inp.closest('.feat-card');
        const avatar = card?.querySelector('.feat-card-avatar')?.style.backgroundImage || '';
        const chip = document.createElement('div');
        chip.className = 'feat-chip';
        chip.innerHTML = `
            <span class="feat-chip-avatar" style="background-image:${avatar}"></span>
            <span class="feat-chip-name">${inp.dataset.username}</span>
            <span class="feat-chip-remove" data-val="${inp.value}">
                <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </span>
        `;
        chip.querySelector('.feat-chip-remove').addEventListener('click', () => {
            const cb = formEl.querySelector(`.feat-user-check[value="${inp.value}"]`);
            if (cb) { cb.checked = false; updateFeatChips(formEl); }
        });
        chipsWrap.appendChild(chip);
    });
}

// Полностью сбрасывает блок соавторов формы: снимает галочки,
// прячет пикер и чистит выбранные чипы. Используется при очистке формы.
function resetFeatPicker(formEl) {
    if (!formEl) return;
    const check = formEl.querySelector('.feat-enabled-check');
    if (check) check.checked = false;
    const picker = formEl.querySelector('.feat-picker');
    if (picker) picker.style.display = 'none';
    formEl.querySelectorAll('.feat-user-check:checked').forEach(cb => { cb.checked = false; });
    const searchInput = formEl.querySelector('.feat-search-input');
    if (searchInput) searchInput.value = '';
    formEl.querySelectorAll('.feat-card.feat-hidden').forEach(c => c.classList.remove('feat-hidden'));
    updateFeatChips(formEl);
}

function getFeatUserIds(formEl) {
    const check = formEl.querySelector('.feat-enabled-check');
    if (!check?.checked) return [];
    return [...formEl.querySelectorAll('.feat-user-check:checked')].map(el => parseInt(el.value));
}

// Кеш фитов чтобы не запрашивать повторно
window.featCache = {};

// Промис текущей предзагрузки — чтобы не запускать параллельно
window._featPrefetchPromise = null;

/**
 * Заполняет featCache напрямую из массива треков у которых уже есть поле feat_artists.
 * Вызывай сразу после получения треков от API (get_all_tracks, get_popular_tracks и т.д.)
 * чтобы не делать отдельный запрос к feat_invite.php.
 *
 * seedFeatCache(tracks);
 */
function seedFeatCache(tracks) {
    if (!tracks || !tracks.length) return;
    tracks.forEach(t => {
        if (!t.id) return;
        // Кладём в кеш только если бэкенд реально прислал поле feat_artists
        // (даже пустой строкой). Если поля нет вовсе — значит для этого
        // контекста (например, профиль приглашённого, а не владельца трека)
        // бэкенд его не посчитал, и НАДО дать prefetchFeats сделать
        // отдельный запрос за реальными данными, а не считать что фитов нет.
        if (window.featCache[t.id] === undefined && t.feat_artists !== undefined && t.feat_artists !== null) {
            window.featCache[t.id] = t.feat_artists
                ? t.feat_artists.split(', ').filter(Boolean)
                : [];
        }
    });
}

/**
 * Предзагружает фиты для массива track_id одним запросом.
 * Треки у которых кеш уже есть — пропускаются.
 * Вызывай перед рендером списка треков.
 *
 * await prefetchFeats(tracks.map(t => t.id));
 */
async function prefetchFeats(trackIds) {
    if (!trackIds || trackIds.length === 0) return;

    // Фильтруем только те, которых ещё нет в кеше
    const missing = trackIds.filter(id => id && window.featCache[id] === undefined);
    if (missing.length === 0) return;

    // Помечаем как "в процессе" чтобы параллельные вызовы не дублировали запрос
    missing.forEach(id => { window.featCache[id] = window.featCache[id] ?? null; });

    try {
        // Определяем базовый путь (работает и из корня и из подпапок)
        const base = (typeof API_BASE !== 'undefined') ? API_BASE : (window.location.pathname.includes('/api/') ? '../' : '');
        const res  = await fetch(`${base}api/feat_invite.php?action=get_feats_bulk`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ track_ids: missing })
        });
        const data = await res.json();
        const map  = data.feats || {};

        // Записываем в кеш: для треков с фитами — массив имён, для остальных — []
        missing.forEach(id => {
            window.featCache[id] = map[id] || [];
        });
    } catch(e) {
        // При ошибке ставим пустой массив чтобы не повторять запрос
        missing.forEach(id => {
            if (window.featCache[id] === null) window.featCache[id] = [];
        });
    }
}

async function getFeatArtist(trackId, baseArtist) {
    if (!trackId) return baseArtist;

    // Если кеш есть и уже загружен — берём сразу
    if (window.featCache[trackId] !== undefined && window.featCache[trackId] !== null) {
        const feats = window.featCache[trackId];
        return feats.length > 0 ? `${baseArtist} feat. ${feats.join(', ')}` : baseArtist;
    }

    // Если кеш null — идёт prefetch, ждём немного и берём из кеша
    if (window.featCache[trackId] === null) {
        await new Promise(r => setTimeout(r, 300));
        const feats = window.featCache[trackId] || [];
        return feats.length > 0 ? `${baseArtist} feat. ${feats.join(', ')}` : baseArtist;
    }

    // Крайний случай — одиночный запрос (если prefetch не был вызван)
    try {
        const base = (typeof API_BASE !== 'undefined') ? API_BASE : '';
        const res  = await fetch(`${base}api/feat_invite.php?action=get_feats&track_id=${trackId}`);
        const data = await res.json();
        window.featCache[trackId] = data.feats || [];
        return window.featCache[trackId].length > 0
            ? `${baseArtist} feat. ${window.featCache[trackId].join(', ')}`
            : baseArtist;
    } catch(e) {
        return baseArtist;
    }
}

// ── Утилита для обогащения артиста фитами в любом DOM-элементе ──────────────
// Использование: enrichArtistEl(el, trackId, baseArtist)
// el — DOM-элемент где показывается артист (просто текст, без marquee)
function enrichArtistEl(el, trackId, baseArtist) {
    if (!el || !trackId) return;
    if (typeof getFeatArtist !== 'function') return;
    getFeatArtist(trackId, baseArtist).then(full => {
        if (full !== baseArtist && el.isConnected) {
            el.textContent = full;
        }
    });
}

// Глобальный счётчик — каждый вызов получает токен,
// и только последний токен имеет право писать в DOM
window._artistUpdateToken = 0;

function setArtistHTML(html) {
    if (!nowPlayingArtist) return;
    nowPlayingArtist.innerHTML = `<span class="artist-marquee">${html}</span>`;
    nowPlayingArtist.classList.remove('no-overflow');

    // Двойной rAF — первый ждёт paint, второй ждёт layout после paint
    // Это гарантирует что scrollWidth уже отражает реальный размер текста
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            const container = nowPlayingArtist;
            const inner = container.querySelector('.artist-marquee');
            if (!inner) return;

            // Сбрасываем дублирование и анимацию перед замером
            inner.innerHTML = html;
            inner.style.animationDuration = '';
            inner.style.animation = 'none';

            // Принудительный reflow чтобы получить актуальный scrollWidth
            void inner.offsetWidth;

            const containerW = container.clientWidth;
            const textW = inner.scrollWidth;

            if (textW <= containerW) {
                // Текст влезает — без анимации
                nowPlayingArtist.classList.add('no-overflow');
                inner.style.animation = '';
            } else {
                // Дублируем для бесшовного скролла
                nowPlayingArtist.classList.remove('no-overflow');
                inner.innerHTML = `${html}&nbsp;&nbsp;&nbsp;·&nbsp;&nbsp;&nbsp;${html}`;
                // Скорость 55px/s
                const px = inner.scrollWidth / 2;
                const duration = px / 55;
                inner.style.animation = '';
                inner.style.animationDuration = `${duration}s`;
            }
        });
    });
}

async function applyArtistWithFeat(trackId, baseArtist) {
    const token = ++window._artistUpdateToken;

    // Сразу показываем базового артиста
    setArtistHTML(`<span class="artist-link" onclick="loadUserProfileByUsername('${baseArtist}')">${baseArtist}</span>`);

    if (!trackId || typeof getFeatArtist !== 'function') return;

    const full = await getFeatArtist(trackId, baseArtist);

    // Если пока ждали — запустили новый трек, игнорируем
    if (token !== window._artistUpdateToken) return;

    if (full !== baseArtist && nowPlayingArtist) {
        const parts = full.split(' feat. ');
        const main  = parts[0];
        const feats = parts[1] ? parts[1].split(', ') : [];
        let html = `<span class="artist-link" onclick="loadUserProfileByUsername('${main}')">${main}</span>`;
        if (feats.length) {
            html += ' <span style="opacity:.6">feat.</span> ' + feats.map(f =>
                `<span class="artist-link" onclick="loadUserProfileByUsername('${f}')">${f}</span>`
            ).join(', ');
        }
        setArtistHTML(html);
    }
}

// ── ИНИЦИАЛИЗАЦИЯ ────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    initFeatNotifications();

    // Инициализируем picker для первой формы в upload modal
    const firstForm = document.querySelector('.track-upload-form');
    if (firstForm) initFeatPicker(firstForm);
});
