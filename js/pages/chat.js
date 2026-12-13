/* ============================================================================
   Section: chat page, conversations, messages and notifications
   ============================================================================ */

// =============================================
//  GAYSKY MUSIC — CHAT SYSTEM
//  chat.js
// =============================================

let chatState = {
    conversations: [],
    currentConversation: null,
    messages: [],
    eventSource: null,
    lastMessageId: 0,
    isLoadingMessages: false,
    isLoadingConversations: false,
    globalChatId: null,
    unreadTotal: 0,
    replyTo: null  // { id, sender_name, text }
};

function updateChatLayoutHeight() {
    if (typeof window.updateChatLayout === 'function') {
        window.updateChatLayout();
    }
}

async function initChatPage() {
    if (!currentUser) {
        navigateTo('login');
        return;
    }
    
    // Инициализируем высоту чата
    updateChatLayoutHeight();

    // Сбрасываем фокус с поля ввода когда клавиатура скрывается (мобильные)
    if (window.visualViewport) {
        let lastViewportHeight = window.visualViewport.height;
        window.visualViewport.addEventListener('resize', () => {
            const currentHeight = window.visualViewport.height;
            if (currentHeight > lastViewportHeight) {
                // Высота вьюпорта увеличилась — клавиатура скрылась
                const active = document.activeElement;
                if (active && (active.id === 'chat-message-input' || active.id === 'chat-mini-input')) {
                    active.blur();
                    // Пересчитываем высоту чата после сброса фокуса
                    if (typeof window.updateChatLayout === 'function') {
                        setTimeout(window.updateChatLayout, 100);
                    }
                }
            }
            lastViewportHeight = currentHeight;
        });
    }
    
    // Отслеживаем изменения класса у футера
    const footer = document.querySelector('footer');
    if (footer) {
        const observer = new MutationObserver(updateChatLayoutHeight);
        observer.observe(footer, { attributes: true, attributeFilter: ['class'] });
    }

    // Подключаем пользователя к общему чату при первом входе
    await joinGlobalChat();
    await loadConversations();
    // SSE уже запущен глобально из main.js — переподключаем только если нет активного
    if (!chatState.eventSource || chatState.eventSource.readyState === EventSource.CLOSED) {
        connectSSE();
    }
    requestChatNotificationPermission();

    // Если есть pendingConversationId — открываем конкретный диалог
    if (chatState.pendingConversationId) {
        const convId = chatState.pendingConversationId;
        chatState.pendingConversationId = null;
        await openConversation(convId);
    } else if (chatState.pendingPartnerId) {
        await openPrivateChat(chatState.pendingPartnerId);
        chatState.pendingPartnerId = null;
    }
}

// =============================================
//  API ФУНКЦИИ
// =============================================

async function apiGetConversations() {
    const response = await fetch(`../api/get_conversations.php?user_id=${currentUser.id}`);
    const data = await response.json();
    if (!data.success) throw new Error(data.error || 'Failed to load conversations');
    return data.data;
}

async function apiGetMessages(conversationId, beforeId = 0) {
    let url = `../api/get_messages.php?conversation_id=${conversationId}&user_id=${currentUser.id}`;
    if (beforeId > 0) url += `&before_id=${beforeId}`;
    const response = await fetch(url);
    const data = await response.json();
    if (!data.success) throw new Error(data.error || 'Failed to load messages');
    return data.data;
}

async function apiSendMessage(conversationId, text, replyToId = null) {
    const body = {
        conversation_id: conversationId,
        sender_id: currentUser.id,
        text: text
    };
    if (replyToId) body.reply_to_id = replyToId;
    const response = await fetch('../api/send_message.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    const data = await response.json();
    if (!data.success) throw new Error(data.error || 'Failed to send message');
    return data.message;
}

async function apiStartConversation(partnerId) {
    const response = await fetch('../api/start_conversation.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            user_id: currentUser.id,
            partner_id: partnerId
        })
    });
    const data = await response.json();
    if (!data.success) throw new Error(data.error || 'Failed to start conversation');
    return data.conversation_id;
}

async function joinGlobalChat() {
    try {
        const response = await fetch('../api/join_global_chat.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id: currentUser.id })
        });
        const data = await response.json();
        if (data.success) {
            chatState.globalChatId = data.conversation_id;
        }
    } catch (e) {
    }
}

// =============================================
//  SSE — REAL-TIME ПОДКЛЮЧЕНИЕ
// =============================================

// ── SSE: экономим серверные процессы и запросы ─────────────────
// • переподключение с нарастающей паузой (3 → 6 → 12 … 60 с) вместо «раз в 3 с вечно»;
// • если вкладка скрыта дольше SSE_HIDDEN_GRACE_MS — поток закрывается (на сервере он
//   занимает отдельный PHP-процесс), при возврате подключаемся снова и подтягиваем
//   уведомления, пришедшие за время паузы (сервер при подключении их не досылает).
const SSE_HIDDEN_GRACE_MS = 60000;
let _sseRetry = 0;
let _sseTimer = null;
let _sseHiddenTimer = null;
let _ssePaused = false;

function connectSSE() {
    clearTimeout(_sseTimer);
    if (chatState.eventSource) {
        chatState.eventSource.close();
        chatState.eventSource = null;
    }

    if (!currentUser || _ssePaused) return;

    const url = `../api/chat_stream.php?user_id=${currentUser.id}&last_id=${chatState.lastMessageId}`;
    const es = new EventSource(url);
    const openedAt = Date.now();
    chatState.eventSource = es;

    es.onmessage = (event) => {
        try {
            const data = JSON.parse(event.data);
            if (data.messages && data.messages.length > 0) {
                handleNewMessages(data.messages);
            }
        } catch (e) {
        }
    };

    // Уведомления (фит-приглашения, ачивки, шахматные приглашения) —
    // приходят по этому же SSE-каналу, обрабатывает feat.js
    es.addEventListener('notifications', (event) => {
        try {
            const data = JSON.parse(event.data);
            if (typeof window.handleFeatSSENotifications === 'function') {
                window.handleFeatSSENotifications(data);
            }
        } catch (e) {
        }
    });

    // Плановое переподключение по просьбе сервера (поток живёт ~55 с) — это не ошибка
    es.addEventListener('reconnect', () => {
        es.close();
        if (chatState.eventSource === es) chatState.eventSource = null;
        _sseRetry = 0;
        _sseTimer = setTimeout(connectSSE, 500);
    });

    es.onerror = () => {
        es.close();
        if (chatState.eventSource === es) chatState.eventSource = null;
        // Если соединение успело прожить дольше 10 с — считаем, что сервер в порядке
        if (Date.now() - openedAt > 10000) _sseRetry = 0;
        const delay = Math.min(3000 * Math.pow(2, _sseRetry), 60000);
        _sseRetry++;
        _sseTimer = setTimeout(connectSSE, delay);
    };
}

function disconnectSSE() {
    clearTimeout(_sseTimer);
    if (chatState.eventSource) {
        chatState.eventSource.close();
        chatState.eventSource = null;
    }
}

document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        clearTimeout(_sseHiddenTimer);
        _sseHiddenTimer = setTimeout(() => {
            if (document.hidden) {
                _ssePaused = true;
                disconnectSSE();
            }
        }, SSE_HIDDEN_GRACE_MS);
    } else {
        clearTimeout(_sseHiddenTimer);
        if (_ssePaused) {
            _ssePaused = false;
            _sseRetry = 0;
            if (currentUser) {
                connectSSE();
                // Пока поток был закрыт, уведомления могли прийти — берём свежий снапшот
                if (typeof checkNotifCount === 'function') checkNotifCount(currentUser.id);
            }
        }
    }
});

// =============================================
//  ОБРАБОТКА НОВЫХ СООБЩЕНИЙ (SSE)
// =============================================

function handleNewMessages(messages) {
    messages.forEach(msg => {
        const msgId = parseInt(msg.id);
        if (msgId > chatState.lastMessageId) {
            chatState.lastMessageId = msgId;
        }

        // Если сообщение в текущем открытом диалоге — добавляем в чат
        const _isChatOpen = typeof getCurrentPageId === 'function' &&
            getCurrentPageId() === 'chat-page';
        if (_isChatOpen &&
            chatState.currentConversation &&
            parseInt(msg.conversation_id) === chatState.currentConversation.id) {
            
            // Проверяем, нет ли уже такого сообщения
            const exists = chatState.messages.some(m => parseInt(m.id) === msgId);
            if (!exists) {
                chatState.messages.push(msg);
                appendMessageToDOM(msg);
                scrollChatToBottom();
                markConversationRead(chatState.currentConversation.id);
            }
        }

        // Обновляем sidebar — последнее сообщение и непрочитанные
        updateConversationPreview(msg);

        // Уведомление + badge для входящих сообщений
        if (parseInt(msg.sender_id) !== currentUser.id) {
            const isChatPageOpen = typeof getCurrentPageId === 'function' &&
                getCurrentPageId() === 'chat-page';
            const isCurrentConv = isChatPageOpen &&
                chatState.currentConversation &&
                parseInt(msg.conversation_id) === chatState.currentConversation.id;

            if (!isCurrentConv) {
                chatState.unreadTotal++;
                updateFloatingBadge();

                // Показываем уведомление
                const senderName = msg.sender_name || 'Новое сообщение';
                const rawText = msg.text || '';
                const previewText = rawText.startsWith('[img:')
                    ? '🖼 Изображение'
                    : rawText.startsWith('[file:')
                    ? '📎 Файл'
                    : (rawText.length > 60 ? rawText.slice(0, 60) + '…' : rawText);

                if (typeof showChatNotification === 'function') {
                    showChatNotification(senderName, previewText, msg.sender_avatar, () => {
                        const convId = parseInt(msg.conversation_id);
                        const chatPage = document.getElementById('chat-page');
                        const alreadyOnChat = chatPage && chatPage.style.display !== 'none';
                        if (alreadyOnChat) {
                            openConversation(convId);
                        } else {
                            if (typeof chatState !== 'undefined') chatState.pendingConversationId = convId;
                            if (typeof navigateTo === 'function') navigateTo('chat');
                        }
                    });
                } else if (typeof showPlayNotification === 'function') {
                    showPlayNotification(senderName, previewText, 'info');
                }
            }
        }

    });
}

// =============================================
//  ЗАГРУЗКА ДИАЛОГОВ
// =============================================

async function loadConversations() {
    if (chatState.isLoadingConversations) return;
    chatState.isLoadingConversations = true;

    try {
        chatState.conversations = await apiGetConversations();
        renderConversationsList();
        
        // Подсчёт непрочитанных
        chatState.unreadTotal = chatState.conversations.reduce(
            (sum, c) => sum + parseInt(c.unread_count || 0), 0
        );
        updateFloatingBadge();
    } catch (e) {
    } finally {
        chatState.isLoadingConversations = false;
    }
}

// =============================================
//  РЕНДЕР СПИСКА ДИАЛОГОВ
// =============================================

function renderConversationsList() {
    const container = document.getElementById('chat-conversations-list');
    if (!container) return;

    if (chatState.conversations.length === 0) {
        container.innerHTML = `
            <div class="chat-empty-state">
                <div class="chat-empty-icon">
                    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--accent-primary)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                    </svg>
                </div>
                <div class="chat-empty-text">Пока нет диалогов</div>
                <div class="chat-empty-hint">Напишите кому-нибудь из раздела Users</div>
            </div>
        `;
        return;
    }

    container.innerHTML = chatState.conversations.map(conv => {
        const isGroup = conv.type === 'group';
        const name = isGroup ? (conv.name || 'Общий чат') : (conv.partner?.username || 'Пользователь');
        const avatar = isGroup ? null : conv.partner?.avatar;
        const rawLastMsg = conv.last_message || '';
        const lastMsg = rawLastMsg
            ? (rawLastMsg.startsWith('[img:') ? '🖼 Изображение' : rawLastMsg.startsWith('[file:') ? '📎 Файл' : truncate(rawLastMsg, 40))
            : 'Нет сообщений';
        const lastSender = conv.last_sender_name && !isGroup ? '' : '';
        const prefix = conv.last_sender_id == currentUser.id ? 'Вы: ' : (isGroup && conv.last_sender_name ? conv.last_sender_name + ': ' : '');
        const unread = parseInt(conv.unread_count || 0);
        const isActive = chatState.currentConversation && chatState.currentConversation.id === parseInt(conv.id);
        const time = conv.last_message_at ? formatChatTime(conv.last_message_at) : '';

        return `
            <div class="chat-conv-item ${isActive ? 'active' : ''}" 
                 data-conv-id="${conv.id}" 
                 onclick="openConversation(${conv.id})">
                <div class="chat-conv-avatar ${isGroup ? 'group' : ''}">
                    ${isGroup
                        ? `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`
                        : `<img src="${avatar || 'images/default-avatar.png'}" alt="${name}">`
                    }
                </div>
                <div class="chat-conv-info">
                    <div class="chat-conv-header">
                        <span class="chat-conv-name">${escapeHtml(name)}</span>
                        <span class="chat-conv-time">${time}</span>
                    </div>
                    <div class="chat-conv-preview">
                        ${prefix ? `<span class="chat-conv-prefix">${escapeHtml(prefix)}</span>` : ''}
                        ${escapeHtml(lastMsg)}
                    </div>
                </div>
                ${unread > 0 ? `<div class="chat-conv-badge">${unread > 99 ? '99+' : unread}</div>` : ''}
            </div>
        `;
    }).join('');
}

// =============================================
//  ОТКРЫТИЕ ДИАЛОГА
// =============================================

async function openConversation(convId) {
    const conv = chatState.conversations.find(c => parseInt(c.id) === parseInt(convId));
    if (!conv) return;

    chatState.currentConversation = {
        id: parseInt(conv.id),
        type: conv.type,
        name: conv.type === 'group' ? (conv.name || 'Общий чат') : (conv.partner?.username || 'Пользователь'),
        partner: conv.partner || null
    };

    // Показываем панель сообщений (на мобилке — переключаем вид)
    const chatPage = document.getElementById('chat-page');
    if (chatPage) chatPage.classList.add('chat-conv-open');

    renderChatHeader();
    await loadMessages();
    renderConversationsList(); // Обновляем active
    markConversationRead(convId);
    attachChatScrollListener();
}

async function openPrivateChat(partnerId) {
    try {
        const convId = await apiStartConversation(partnerId);
        await loadConversations();
        await openConversation(convId);
    } catch (e) {
    }
}

// Вызывается из профиля пользователя
function startChatWithUser(userId) {
    chatState.pendingPartnerId = userId;
    navigateTo('chat');
}

// =============================================
//  ЗАГРУЗКА И РЕНДЕР СООБЩЕНИЙ
// =============================================

function attachChatScrollListener() {
    const container = document.getElementById('chat-messages-container');
    if (!container) return;
    // Удаляем предыдущий listener если был
    container.removeEventListener('scroll', container._chatScrollHandler);
    container._chatScrollHandler = async function () {
        if (container.scrollTop < 60 && !chatState.isLoadingMessages) {
            await loadMessages(true);
        }
    };
    container.addEventListener('scroll', container._chatScrollHandler);
}

async function loadMessages(loadMore = false) {
    if (chatState.isLoadingMessages || !chatState.currentConversation) return;
    chatState.isLoadingMessages = true;

    const container = document.getElementById('chat-messages-container');
    if (!container) return;

    if (!loadMore) {
        container.innerHTML = '<div class="chat-loading"><div class="chat-spinner"></div></div>';
        chatState.messages = [];
    }

    try {
        const beforeId = loadMore && chatState.messages.length > 0 ? chatState.messages[0].id : 0;
        const messages = await apiGetMessages(chatState.currentConversation.id, beforeId);

        if (loadMore) {
            chatState.messages = [...messages, ...chatState.messages];
        } else {
            chatState.messages = messages;
        }

        // Обновляем lastMessageId
        if (chatState.messages.length > 0) {
            const maxId = Math.max(...chatState.messages.map(m => parseInt(m.id)));
            if (maxId > chatState.lastMessageId) {
                chatState.lastMessageId = maxId;
            }
        }

        renderMessages(loadMore);

        if (!loadMore) {
            scrollChatToBottom(false);
        }
    } catch (e) {
        container.innerHTML = '<div class="chat-error">Ошибка загрузки сообщений</div>';
    } finally {
        chatState.isLoadingMessages = false;
    }
}

function renderMessages(preserveScroll = false) {
    const container = document.getElementById('chat-messages-container');
    if (!container) return;

    const scrollTop = container.scrollTop;
    const scrollHeight = container.scrollHeight;

    if (chatState.messages.length === 0) {
        container.innerHTML = `
            <div class="chat-empty-state">
                <div class="chat-empty-icon">${ICO.chat}</div>
                <div class="chat-empty-text">Начните общение!</div>
            </div>
        `;
        return;
    }

    let html = '';
    let lastDate = '';
    let lastSenderId = null;

    chatState.messages.forEach((msg, i) => {
        const msgDate = formatChatDate(msg.created_at);
        if (msgDate !== lastDate) {
            html += `<div class="chat-date-divider"><span>${msgDate}</span></div>`;
            lastDate = msgDate;
            lastSenderId = null;
        }

        const isOwn = parseInt(msg.sender_id) === currentUser.id;
        const isGroup = chatState.currentConversation.type === 'group';

        // grouped = следующее сообщение от того же отправителя (тогда аватар скрывается CSS)
        // у последнего в серии grouped нет — аватар виден
        const nextMsg = chatState.messages[i + 1];
        const nextDate = nextMsg ? formatChatDate(nextMsg.created_at) : null;
        const isGrouped = nextMsg
            && parseInt(nextMsg.sender_id) === parseInt(msg.sender_id)
            && nextDate === msgDate;

        // isFirstInGroup — предыдущее от другого отправителя (нужно для имени отправителя)
        const isFirstInGroup = parseInt(msg.sender_id) !== lastSenderId;

        const replyBlock = msg.reply_to_id ? `
            <div class="chat-reply-block" onclick="scrollToMessage(${msg.reply_to_id})">
                <div class="chat-reply-block-bar"></div>
                <div class="chat-reply-block-content">
                    <div class="chat-reply-block-name">${escapeHtml(msg.reply_sender_name || '?')}</div>
                    <div class="chat-reply-block-text">${escapeHtml(truncate(msg.reply_text || '', 60))}</div>
                </div>
            </div>
        ` : '';

        html += `
            <div class="chat-message-wrap ${isOwn ? 'own' : 'other'}">
                <div class="chat-message ${isOwn ? 'own' : 'other'} ${isGrouped ? 'grouped' : ''}" data-msg-id="${msg.id}">
                    ${!isOwn ? `
                        <div class="chat-msg-avatar">
                            <img src="${msg.sender_avatar || 'images/default-avatar.png'}" alt="">
                        </div>
                    ` : ''}
                    <div class="chat-msg-bubble">
                        ${!isOwn && isFirstInGroup && isGroup ? `<div class="chat-msg-sender" onclick="openUserProfile(${msg.sender_id})">${escapeHtml(msg.sender_name || 'Пользователь')}</div>` : ''}
                        ${replyBlock}
                        <div class="chat-msg-text">${formatMessageText(msg.text)}</div>
                        <div class="chat-msg-footer"><span class="chat-msg-time">${formatChatTimeShort(msg.created_at)}</span></div>
                    </div>
                </div>
                <div class="chat-msg-actions">
                    <button class="chat-reply-btn" onclick="setReply(${msg.id})" title="Ответить">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/></svg>
                    </button>
                    ${isOwn ? `
                    <button class="chat-delete-btn" onclick="deleteMessage(${msg.id})" title="Удалить">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>
                    </button>
                    ` : ''}
                </div>
            </div>
        `;

        lastSenderId = parseInt(msg.sender_id);
    });

    container.innerHTML = html;

    if (preserveScroll) {
        const newScrollHeight = container.scrollHeight;
        container.scrollTop = scrollTop + (newScrollHeight - scrollHeight);
    }
}

function appendMessageToDOM(msg) {
    const container = document.getElementById('chat-messages-container');
    if (!container) return;

    // Убираем empty state если есть
    const emptyState = container.querySelector('.chat-empty-state');
    if (emptyState) emptyState.remove();

    const isOwn = parseInt(msg.sender_id) === currentUser.id;
    const isGroup = chatState.currentConversation?.type === 'group';
    const prevMsg = chatState.messages[chatState.messages.length - 2];
    const sameAsPrev = prevMsg && parseInt(prevMsg.sender_id) === parseInt(msg.sender_id);

    // Разделитель даты если нужно
    const msgDate = formatChatDate(msg.created_at);
    const allDateDividers = container.querySelectorAll('.chat-date-divider');
    const lastDateDiv = allDateDividers.length > 0 ? allDateDividers[allDateDividers.length - 1].querySelector('span') : null;
    if (!lastDateDiv || lastDateDiv.textContent !== msgDate) {
        const divider = document.createElement('div');
        divider.className = 'chat-date-divider';
        divider.innerHTML = `<span>${msgDate}</span>`;
        container.appendChild(divider);
    }

    // Предыдущее сообщение от того же отправителя становится grouped (аватар скрывается CSS)
    if (!isOwn && sameAsPrev) {
        const prevMsgEl = container.querySelector('.chat-message:last-child');
        if (prevMsgEl) prevMsgEl.classList.add('grouped');
    }

    const replyBlock = msg.reply_to_id ? `
        <div class="chat-reply-block" onclick="scrollToMessage(${msg.reply_to_id})">
            <div class="chat-reply-block-bar"></div>
            <div class="chat-reply-block-content">
                <div class="chat-reply-block-name">${escapeHtml(msg.reply_sender_name || '?')}</div>
                <div class="chat-reply-block-text">${escapeHtml(truncate(msg.reply_text || '', 60))}</div>
            </div>
        </div>
    ` : '';

    // Новое сообщение всегда последнее в серии — grouped не ставим
    const isFirstInGroup = !sameAsPrev;
    const wrap = document.createElement('div');
    wrap.className = `chat-message-wrap ${isOwn ? 'own' : 'other'}`;

    const div = document.createElement('div');
    div.className = `chat-message ${isOwn ? 'own' : 'other'} chat-msg-appear`;
    div.dataset.msgId = msg.id;
    div.innerHTML = `
        ${!isOwn ? `
            <div class="chat-msg-avatar">
                <img src="${msg.sender_avatar || 'images/default-avatar.png'}" alt="">
            </div>
        ` : ''}
        <div class="chat-msg-bubble">
            ${!isOwn && isFirstInGroup && isGroup ? `<div class="chat-msg-sender" onclick="openUserProfile(${msg.sender_id})">${escapeHtml(msg.sender_name || 'Пользователь')}</div>` : ''}
            ${replyBlock}
            <div class="chat-msg-text">${formatMessageText(msg.text)}</div>
            <div class="chat-msg-footer"><span class="chat-msg-time">${formatChatTimeShort(msg.created_at)}</span></div>
        </div>
    `;

    const replyBtn = document.createElement('button');
    replyBtn.className = 'chat-reply-btn';
    replyBtn.title = 'Ответить';
    replyBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/></svg>`;
    replyBtn.onclick = () => setReply(msg.id);

    const actions = document.createElement('div');
    actions.className = 'chat-msg-actions';
    actions.appendChild(replyBtn);

    if (isOwn) {
        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'chat-delete-btn';
        deleteBtn.title = 'Удалить';
        deleteBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>`;
        deleteBtn.onclick = () => deleteMessage(msg.id);
        actions.appendChild(deleteBtn);
    }

    wrap.appendChild(div);
    wrap.appendChild(actions);
    container.appendChild(wrap);
}

// =============================================
//  ОТВЕТ НА СООБЩЕНИЕ (REPLY)
// =============================================

function setReply(msgId) {
    const msg = chatState.messages.find(m => parseInt(m.id) === parseInt(msgId));
    if (!msg) return;

    chatState.replyTo = {
        id: parseInt(msg.id),
        sender_name: msg.sender_name || 'Вы',
        text: msg.text
    };

    const preview = document.getElementById('chat-reply-preview');
    const previewName = document.getElementById('chat-reply-preview-name');
    const previewText = document.getElementById('chat-reply-preview-text');

    if (preview) preview.style.display = 'flex';
    if (previewName) previewName.textContent = chatState.replyTo.sender_name;
    if (previewText) previewText.textContent = truncate(chatState.replyTo.text, 80);

    document.getElementById('chat-message-input')?.focus();
}

function cancelReply() {
    chatState.replyTo = null;
    const preview = document.getElementById('chat-reply-preview');
    if (preview) preview.style.display = 'none';
}

// =============================================
//  УДАЛЕНИЕ СООБЩЕНИЯ
// =============================================

async function deleteMessage(msgId) {
    const ok = await showConfirmDialog({
        title: 'Удалить сообщение?',
        confirmText: 'Удалить'
    });
    if (!ok) return;

    try {
        const res = await fetch('../api/delete_message.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message_id: msgId, user_id: currentUser.id })
        });
        const data = await res.json();
        if (!data.success) throw new Error(data.error);

        // Удаляем из состояния
        chatState.messages = chatState.messages.filter(m => parseInt(m.id) !== parseInt(msgId));

        // Удаляем из DOM с анимацией
        const wrap = document.querySelector(`.chat-message[data-msg-id="${msgId}"]`)?.closest('.chat-message-wrap');
        if (wrap) {
            wrap.style.transition = 'opacity 0.2s, transform 0.2s';
            wrap.style.opacity = '0';
            wrap.style.transform = 'scale(0.95)';
            setTimeout(() => wrap.remove(), 200);
        }

        // Обновляем превью в сайдбаре
        const convId = chatState.currentConversation?.id;
        if (convId) {
            const convItem = document.querySelector(`.chat-conv-item[data-conv-id="${convId}"]`);
            if (convItem) {
                const preview = convItem.querySelector('.chat-conv-preview');
                const timeEl = convItem.querySelector('.chat-conv-time');
                if (preview) {
                    const lastMsg = chatState.messages[chatState.messages.length - 1];
                    if (lastMsg) {
                        const isOwn = parseInt(lastMsg.sender_id) === currentUser.id;
                        const prefix = isOwn ? 'Вы: ' : '';
                        const rawText = lastMsg.text || '';
                        const displayText = rawText.startsWith('[img:') ? '🖼 Изображение' : rawText.startsWith('[file:') ? '📎 Файл' : truncate(rawText, 40);
                        preview.textContent = prefix + displayText;
                        if (timeEl) timeEl.textContent = formatChatTime(lastMsg.created_at);
                    } else {
                        preview.textContent = 'Нет сообщений';
                        if (timeEl) timeEl.textContent = '';
                    }
                }
            }
            // Синхронизируем conversations state
            const conv = chatState.conversations.find(c => parseInt(c.id) === parseInt(convId));
            if (conv) {
                const lastMsg = chatState.messages[chatState.messages.length - 1];
                conv.last_message = lastMsg?.text || '';
                conv.last_message_at = lastMsg?.created_at || null;
                conv.last_sender_id = lastMsg?.sender_id || null;
            }
        }
    } catch (e) {
        showPlayNotification('Ошибка', 'Не удалось удалить сообщение', 'error');
    }
}



let chatPendingImage = null; // { file: File, previewUrl: string }

async function sendChatMessage() {
    const input = document.getElementById('chat-message-input');
    if (!input) return;

    const text = input.value.trim();
    const hasImage = !!chatPendingImage;
    const hasFile = !!chatPendingFile;

    if (!text && !hasImage && !hasFile) return;
    if (!chatState.currentConversation) return;

    const currentUser = getCurrentUser();
    if (!currentUser) return;

    input.value = '';
    input.style.height = '40px';
    input.style.overflowY = 'hidden';
    input.focus();

    const replyToId = chatState.replyTo ? chatState.replyTo.id : null;
    const replySnapshot = chatState.replyTo ? { ...chatState.replyTo } : null;
    cancelReply();

    // Отправляем картинку если есть
    if (hasImage) {
        const imageFile = chatPendingImage.file;
        clearChatImagePreview();

        const formData = new FormData();
        formData.append('image', imageFile);
        formData.append('user_id', currentUser.id);
        formData.append('conversation_id', chatState.currentConversation.id);

        try {
            const response = await fetch('../api/chat_upload_image.php', {
                method: 'POST',
                body: formData
            });
            const data = await response.json();
            if (!data.success) throw new Error(data.error);
            if (data.message) {
                const exists = chatState.messages.some(m => parseInt(m.id) === parseInt(data.message.id));
                if (!exists) {
                    chatState.messages.push(data.message);
                    appendMessageToDOM(data.message);
                    scrollChatToBottom();
                }
            }
        } catch (e) {
            showPlayNotification('Ошибка', e.message || 'Не удалось загрузить картинку', 'error');
        }
    }

    // Отправляем файл если есть
    if (hasFile) {
        const pendingFile = chatPendingFile;
        clearChatFilePreview();

        const formData = new FormData();
        formData.append('file', pendingFile.file);
        formData.append('user_id', currentUser.id);
        formData.append('conversation_id', chatState.currentConversation.id);

        try {
            const response = await fetch('../api/chat_upload_file.php', {
                method: 'POST',
                body: formData
            });
            const data = await response.json();
            if (!data.success) throw new Error(data.error);
            if (data.message) {
                const exists = chatState.messages.some(m => parseInt(m.id) === parseInt(data.message.id));
                if (!exists) {
                    chatState.messages.push(data.message);
                    appendMessageToDOM(data.message);
                    scrollChatToBottom();
                }
            }
        } catch (e) {
            showPlayNotification('Ошибка', e.message || 'Не удалось загрузить файл', 'error');
        }
    }

    // Отправляем текст если есть
    if (text) {
        try {
            const msg = await apiSendMessage(chatState.currentConversation.id, text, replyToId);
            if (replySnapshot && !msg.reply_to_id) {
                msg.reply_to_id = replySnapshot.id;
                msg.reply_sender_name = replySnapshot.sender_name;
                msg.reply_text = replySnapshot.text;
            }
            const exists = chatState.messages.some(m => parseInt(m.id) === parseInt(msg.id));
            if (!exists) {
                chatState.messages.push(msg);
                appendMessageToDOM(msg);
                scrollChatToBottom();
            }
            if (parseInt(msg.id) > chatState.lastMessageId) {
                chatState.lastMessageId = parseInt(msg.id);
            }
        } catch (e) {
            showPlayNotification('Ошибка', 'Не удалось отправить сообщение', 'error');
        }
    }
}

function handleChatKeydown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendChatMessage();
    }
}

function autoResizeInput(el) {
    const maxHeight = 120;
    const minHeight = 40;

    el.style.height = minHeight + 'px';
    const needed = el.scrollHeight;

    if (needed <= maxHeight) {
        el.style.height = Math.max(needed, minHeight) + 'px';
        el.style.overflowY = 'hidden';
    } else {
        el.style.height = maxHeight + 'px';
        el.style.overflowY = 'auto';
    }
}

// =============================================
//  РЕНДЕР ЗАГОЛОВКА ЧАТА
// =============================================

function renderChatHeader() {
    const header = document.getElementById('chat-messages-header');
    if (!header || !chatState.currentConversation) return;

    const conv = chatState.currentConversation;
    const isGroup = conv.type === 'group';

    header.innerHTML = `
        <button class="chat-back-btn" onclick="closeChatConversation()">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
        </button>
        <div class="chat-header-avatar ${isGroup ? 'group' : ''}" ${!isGroup && conv.partner ? `onclick="openUserProfile(${conv.partner.id})" style="cursor:pointer"` : ''}>
            ${isGroup
                ? `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`
                : `<img src="${conv.partner?.avatar || 'images/default-avatar.png'}" alt="">`
            }
        </div>
        <div class="chat-header-info">
            <div class="chat-header-name" ${!isGroup && conv.partner ? `onclick="openUserProfile(${conv.partner.id})"` : ''}>${escapeHtml(conv.name)}</div>
            ${isGroup ? '<div class="chat-header-status">общий чат</div>' : ''}
        </div>
    `;
}

function closeChatConversation() {
    const chatPage = document.getElementById('chat-page');
    if (chatPage) chatPage.classList.remove('chat-conv-open');
    chatState.currentConversation = null;
}

// =============================================
//  ПЛАВАЮЩАЯ КНОПКА ЧАТА + MINI-CHAT
// =============================================

function createFloatingChatButton() {
    // Плавающая кнопка мини-чата над плеером убрана по просьбе — чат доступен
    // только через полноценную страницу (ссылка "Чат" в навбаре/меню).
    return;
}

function updateFloatingBadge() {
    const badge = document.getElementById('chat-floating-badge');
    if (badge) {
        if (chatState.unreadTotal > 0) {
            badge.textContent = chatState.unreadTotal > 99 ? '99+' : chatState.unreadTotal;
            badge.style.display = 'flex';
        } else {
            badge.style.display = 'none';
        }
    }

    // Синхронизируем с панелью уведомлений в навбаре
    if (typeof _notifCounts !== 'undefined') {
        _notifCounts.messages = chatState.unreadTotal;
        if (typeof updateNotifBadges === 'function') updateNotifBadges();
    }
}

// =============================================
//  ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// =============================================

function updateConversationPreview(msg) {
    const item = document.querySelector(`.chat-conv-item[data-conv-id="${msg.conversation_id}"]`);
    if (item) {
        const preview = item.querySelector('.chat-conv-preview');
        if (preview) {
            const prefix = parseInt(msg.sender_id) === currentUser.id ? 'Вы: ' : '';
            const rawText = msg.text || '';
            const displayText = rawText.startsWith('[img:') ? '🖼 Изображение' : rawText.startsWith('[file:') ? '📎 Файл' : truncate(rawText, 40);
            preview.textContent = prefix + displayText;
        }
    }

    // Обновляем unread_count в chatState для входящих сообщений
    if (parseInt(msg.sender_id) !== currentUser.id && typeof chatState !== 'undefined' && chatState.conversations) {
        const conv = chatState.conversations.find(c => parseInt(c.id) === parseInt(msg.conversation_id));
        if (conv) {
            const isChatPageOpen = typeof getCurrentPageId === 'function' && getCurrentPageId() === 'chat-page';
            const isCurrentConv = isChatPageOpen && chatState.currentConversation &&
                parseInt(msg.conversation_id) === chatState.currentConversation.id;
            if (!isCurrentConv) {
                conv.unread_count = (parseInt(conv.unread_count) || 0) + 1;
            }
        }
        // Обновляем last_message для отображения в панели уведомлений
        if (conv) {
            conv.last_message = msg.text || '';
        }
    }
}

async function markConversationRead(convId) {
    // Обновляем last_read_at через загрузку сообщений (уже есть в get_messages.php)
    const conv = chatState.conversations.find(c => parseInt(c.id) === parseInt(convId));
    if (conv) {
        const prevUnread = parseInt(conv.unread_count || 0);
        conv.unread_count = 0;
        chatState.unreadTotal = Math.max(0, chatState.unreadTotal - prevUnread);
        updateFloatingBadge();
        renderConversationsList();
    }
}

function scrollToMessage(msgId) {
    const el = document.querySelector(`.chat-message[data-msg-id="${msgId}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('chat-msg-highlight');
    setTimeout(() => el.classList.remove('chat-msg-highlight'), 1500);
}

function scrollChatToBottom(smooth = true) {
    const container = document.getElementById('chat-messages-container');
    if (container) {
        container.scrollTo({
            top: container.scrollHeight,
            behavior: smooth ? 'smooth' : 'auto'
        });
    }
}

function formatChatTime(dateStr) {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = now - date;
    
    if (diff < 60000) return 'сейчас';
    if (diff < 3600000) return Math.floor(diff / 60000) + ' мин';
    
    if (date.toDateString() === now.toDateString()) {
        return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    }

    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (date.toDateString() === yesterday.toDateString()) return 'вчера';

    return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

function formatChatTimeShort(dateStr) {
    const date = new Date(dateStr);
    return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function formatChatDate(dateStr) {
    const date = new Date(dateStr);
    const now = new Date();

    if (date.toDateString() === now.toDateString()) return 'Сегодня';

    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (date.toDateString() === yesterday.toDateString()) return 'Вчера';

    return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}

function formatMessageText(text) {
    let escaped = escapeHtml(text);

    // Файлы [file:url|name|size]
    escaped = escaped.replace(
        /\[file:(.*?)\|(.*?)\|(.*?)\]/g,
        function(match, url, name, size) {
            const sizeStr = formatFileSize(parseInt(size) || 0);
            const ext = (name.split('.').pop() || '').toUpperCase();
            const icon = getFileIcon(name);
            return `<a class="chat-msg-file" href="${url}" target="_blank" download="${name}">
                <div class="chat-msg-file-icon">${icon}</div>
                <div class="chat-msg-file-info">
                    <div class="chat-msg-file-name">${name}</div>
                    <div class="chat-msg-file-size">${ext} · ${sizeStr}</div>
                </div>
                <div class="chat-msg-file-download"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></div>
            </a>`;
        }
    );

    // Изображения [img:url]
    escaped = escaped.replace(
        /\[img:(.*?)\]/g,
        '<img class="chat-msg-image" src="$1" alt="image" onclick="openChatImage(this.src)" loading="lazy">'
    );

    // Ссылки
    escaped = escaped.replace(
        /(https?:\/\/[^\s<]+)/g,
        '<a href="$1" target="_blank" rel="noopener" class="chat-link">$1</a>'
    );
    // Перенос строк
    escaped = escaped.replace(/\n/g, '<br>');
    return escaped;
}

function openChatImage(src) {
    const overlay = document.createElement('div');
    overlay.className = 'chat-image-overlay';
    overlay.innerHTML = `<img src="${src}" alt=""><button class="chat-image-overlay-close">&times;</button>`;
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay || e.target.classList.contains('chat-image-overlay-close')) {
            overlay.remove();
        }
    });
    document.body.appendChild(overlay);
}

// =============================================
//  EMOJI PICKER
// =============================================

const EMOJI_CATEGORIES = {
    'Часто': ['😀','😂','🤣','😊','😍','🥰','😘','😎','🤔','😢','😭','😡','🥺','😴','🤗','🤮','🥳','😈','👻','💀'],
    'Жесты': ['👍','👎','👏','🙏','🤝','✌️','🤞','🤟','🤘','👋','🖐️','✋','👊','💪','🫶','❤️','🧡','💛','💚','💙'],
    'Предметы': ['🔥','⭐','✨','💫','🎵','🎶','🎧','🎤','🎸','🥁','🎹','💿','📱','💻','📸','🎬','🏆','🥇','🎯','💎'],
    'Природа': ['☀️','🌙','⚡','❄️','🌈','🌸','🍀','🌍','💧','🌊','🐱','🐶','🦊','🐻','🦁','🐼','🐨','🐯','🦋','🐝'],
    'Еда': ['🍕','🍔','🍟','🌮','🍣','🍩','🍪','🎂','☕','🍵','🥤','🍺','🍷','🥂','🍾','🧁','🍰','🍫','🍬','🍭'],
};

let emojiPickerOpen = false;
let emojiPickerBuilt = false;

function toggleEmojiPicker() {
    const picker = document.getElementById('chat-emoji-picker');
    if (!picker) return;

    emojiPickerOpen = !emojiPickerOpen;
    picker.style.display = emojiPickerOpen ? 'block' : 'none';
    document.getElementById('chat-emoji-btn')?.classList.toggle('active', emojiPickerOpen);

    if (!emojiPickerBuilt) {
        buildEmojiPicker(picker);
        emojiPickerBuilt = true;
    }
}

function buildEmojiPicker(picker) {
    let html = '<div class="emoji-picker-tabs" id="emoji-tabs">';
    const cats = Object.keys(EMOJI_CATEGORIES);
    cats.forEach((cat, i) => {
        html += `<button class="emoji-tab${i === 0 ? ' active' : ''}" onclick="switchEmojiTab('${cat}', this)">${EMOJI_CATEGORIES[cat][0]}</button>`;
    });
    html += '</div>';
    html += '<div class="emoji-picker-grid" id="emoji-grid"></div>';
    picker.innerHTML = html;
    switchEmojiTab(cats[0], picker.querySelector('.emoji-tab'));
}

function switchEmojiTab(cat, btn) {
    document.querySelectorAll('.emoji-tab').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');

    const grid = document.getElementById('emoji-grid');
    if (!grid) return;

    grid.innerHTML = (EMOJI_CATEGORIES[cat] || []).map(e =>
        `<button class="emoji-item" onclick="insertEmoji('${e}')">${e}</button>`
    ).join('');
}

function insertEmoji(emoji) {
    const input = document.getElementById('chat-message-input');
    if (!input) return;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    input.value = input.value.substring(0, start) + emoji + input.value.substring(end);
    input.selectionStart = input.selectionEnd = start + emoji.length;
    input.focus();
}

// Закрытие emoji picker при клике вне
document.addEventListener('click', function(e) {
    if (emojiPickerOpen) {
        const picker = document.getElementById('chat-emoji-picker');
        const btn = document.getElementById('chat-emoji-btn');
        if (picker && btn && !picker.contains(e.target) && !btn.contains(e.target)) {
            emojiPickerOpen = false;
            picker.style.display = 'none';
            btn.classList.remove('active');
        }
    }
});

// =============================================
//  IMAGE UPLOAD
// =============================================

function handleChatImageUpload(fileInput) {
    const file = fileInput.files[0];
    if (!file) return;
    fileInput.value = '';
    processChatImageFile(file);
}

// Общая обработка картинки для отправки в чат (кнопка «картинка» и вставка из буфера обмена)
function processChatImageFile(file) {
    if (!file) return;

    // Заменяем ранее выбранную картинку, не оставляя висящих blob-URL
    if (chatPendingImage?.previewUrl) URL.revokeObjectURL(chatPendingImage.previewUrl);
    chatPendingImage = null;

    if (!['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(file.type)) {
        showPlayNotification('Ошибка', 'Только JPEG, PNG, GIF, WebP', 'error');
        return;
    }

    // GIF не сжимаем (потеряется анимация), просто проверяем размер
    if (file.type === 'image/gif') {
        if (file.size > 2 * 1024 * 1024) {
            showPlayNotification('Ошибка', 'GIF максимум 2 МБ', 'error');
            return;
        }
        const previewUrl = URL.createObjectURL(file);
        chatPendingImage = { file, previewUrl };
        showChatImagePreview(previewUrl);
        return;
    }

    // Сжимаем до ~1 МБ через canvas
    compressChatImage(file, 1200, 0.8).then(compressed => {
        const previewUrl = URL.createObjectURL(compressed);
        chatPendingImage = { file: compressed, previewUrl };
        showChatImagePreview(previewUrl);
    }).catch(() => {
        // Фолбэк — отправляем как есть если сжатие не удалось
        if (file.size > 2 * 1024 * 1024) {
            showPlayNotification('Ошибка', 'Не удалось сжать, максимум 2 МБ', 'error');
            return;
        }
        const previewUrl = URL.createObjectURL(file);
        chatPendingImage = { file, previewUrl };
        showChatImagePreview(previewUrl);
    });
}

// Вставка картинки из буфера обмена (Ctrl+V / «Вставить»): скриншоты, скопированные изображения.
// Если в буфере есть текст (например, копия ячейки из таблицы) — вставляется текст как обычно.
document.addEventListener('paste', (e) => {
    const input = document.getElementById('chat-message-input');
    if (!input || input.offsetParent === null) return; // окно чата не открыто
    if (typeof chatState === 'undefined' || !chatState.currentConversation) return;

    const t = e.target;
    const isChatInput = t === input;
    const isOtherEditable = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    if (!isChatInput && isOtherEditable) return; // пользователь вставляет в другое поле

    const cd = e.clipboardData;
    if (!cd) return;
    if (cd.getData('text/plain')) return; // есть текст — обычная вставка

    let imageFile = null;
    for (const item of cd.items || []) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
            imageFile = item.getAsFile();
            if (imageFile) break;
        }
    }
    if (!imageFile) return;

    e.preventDefault();
    // Скриншоты приходят с именем «image.png» — даём осмысленное имя
    const ext = (imageFile.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
    const named = new File([imageFile], `paste_${Date.now()}.${ext}`, { type: imageFile.type });
    processChatImageFile(named);
    if (!isChatInput) input.focus();
});

function compressChatImage(file, maxDim, quality) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            let w = img.width, h = img.height;
            if (w > maxDim || h > maxDim) {
                if (w > h) { h = Math.round(h * maxDim / w); w = maxDim; }
                else { w = Math.round(w * maxDim / h); h = maxDim; }
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            canvas.getContext('2d').drawImage(img, 0, 0, w, h);
            canvas.toBlob(blob => {
                if (blob) resolve(new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }));
                else reject();
            }, 'image/jpeg', quality);
        };
        img.onerror = reject;
        img.src = URL.createObjectURL(file);
    });
}

function showChatImagePreview(url) {
    let preview = document.getElementById('chat-image-preview');
    if (!preview) {
        const compose = document.querySelector('.chat-compose');
        if (!compose) return;
        preview = document.createElement('div');
        preview.id = 'chat-image-preview';
        preview.className = 'chat-image-preview';
        compose.parentNode.insertBefore(preview, compose);
    }
    preview.innerHTML = `
        <div class="chat-image-preview-inner">
            <img src="${url}" alt="preview">
            <button class="chat-image-preview-remove" onclick="clearChatImagePreview()">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
        </div>
    `;
    preview.style.display = 'flex';
}

function clearChatImagePreview() {
    if (chatPendingImage?.previewUrl) {
        URL.revokeObjectURL(chatPendingImage.previewUrl);
    }
    chatPendingImage = null;
    const preview = document.getElementById('chat-image-preview');
    if (preview) {
        preview.style.display = 'none';
        preview.innerHTML = '';
    }
}

// =============================================
//  FILE UPLOAD (любые файлы)
// =============================================

let chatPendingFile = null; // { file: File, name: string }

function handleChatFileUpload(fileInput) {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;

    if (file.size > 50 * 1024 * 1024) {
        showPlayNotification('Ошибка', 'Максимальный размер файла — 50 МБ', 'error');
        return;
    }

    chatPendingFile = { file, name: file.name };
    showChatFilePreview(file.name, file.size);
}

function showChatFilePreview(name, size) {
    let preview = document.getElementById('chat-file-preview');
    if (!preview) {
        const compose = document.querySelector('.chat-compose');
        if (!compose) return;
        preview = document.createElement('div');
        preview.id = 'chat-file-preview';
        preview.className = 'chat-image-preview';
        compose.parentNode.insertBefore(preview, compose);
    }
    const sizeStr = formatFileSize(size);
    const ext = name.split('.').pop().toUpperCase();
    preview.innerHTML = `
        <div class="chat-file-preview-inner">
            <div class="chat-file-preview-icon">${getFileIcon(name)}</div>
            <div class="chat-file-preview-info">
                <div class="chat-file-preview-name">${escapeHtml(name.length > 30 ? name.slice(0, 27) + '...' : name)}</div>
                <div class="chat-file-preview-size">${ext} · ${sizeStr}</div>
            </div>
            <button class="chat-image-preview-remove" onclick="clearChatFilePreview()">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
        </div>
    `;
    preview.style.display = 'flex';
}

function clearChatFilePreview() {
    chatPendingFile = null;
    const preview = document.getElementById('chat-file-preview');
    if (preview) {
        preview.style.display = 'none';
        preview.innerHTML = '';
    }
}

function formatFileSize(bytes) {
    if (bytes < 1024) return bytes + ' Б';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' КБ';
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' МБ';
    return (bytes / (1024 * 1024 * 1024)).toFixed(1) + ' ГБ';
}

function getFileIcon(filename) {
    const ext = (filename.split('.').pop() || '').toLowerCase();
    const icons = {
        pdf: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#ff4444" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>',
        doc: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#4488ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',
        zip: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#ffaa00" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8v13H3V3h13"/><path d="M16 3v5h5"/><rect x="9" y="13" width="6" height="5" rx="1"/></svg>',
        mp3: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#00ff9d" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
        mp4: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#aa66ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>',
    };
    const aliases = { docx: 'doc', xlsx: 'doc', pptx: 'doc', rar: 'zip', '7z': 'zip', tar: 'zip', gz: 'zip', wav: 'mp3', flac: 'mp3', ogg: 'mp3', aac: 'mp3', mov: 'mp4', avi: 'mp4', mkv: 'mp4', webm: 'mp4' };
    const key = aliases[ext] || ext;
    return icons[key] || '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>';
}

function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function truncate(str, maxLen) {
    if (!str) return '';
    return str.length > maxLen ? str.substring(0, maxLen) + '...' : str;
}
// =============================================
//  ПОИСК ПО ДИАЛОГАМ
// =============================================
function filterConversations(query) {
    const items = document.querySelectorAll('#chat-conversations-list .chat-conv-item');
    const q = query.trim().toLowerCase();
    items.forEach(item => {
        const name = item.querySelector('.chat-conv-name')?.textContent.toLowerCase() || '';
        const preview = item.querySelector('.chat-conv-preview')?.textContent.toLowerCase() || '';
        item.style.display = (!q || name.includes(q) || preview.includes(q)) ? '' : 'none';
    });
}

// =============================================
//  СЧЁТЧИК СИМВОЛОВ
// =============================================
const CHAT_MAX_LENGTH = 2000;

function updateCharCounter(textarea) {
    const counter = document.getElementById('chat-char-counter');
    if (!counter) return;
    const len = textarea.value.length;
    if (len < CHAT_MAX_LENGTH * 0.8) {
        counter.textContent = '';
        counter.className = 'chat-char-counter';
        return;
    }
    const left = CHAT_MAX_LENGTH - len;
    counter.textContent = left >= 0 ? left : `+${Math.abs(left)}`;
    counter.className = 'chat-char-counter' + (left < 0 ? ' over' : left < 200 ? ' warn' : '');
}

// =============================================
//  CHAT NOTIFICATION
// =============================================
const _chatNotifQueue = [];
let _chatNotifActive = false;

function showChatNotification(senderName, text, avatarUrl, onClick) {
    _chatNotifQueue.push({ senderName, text, avatarUrl, onClick });
    if (!_chatNotifActive) _processNextChatNotif();
}

function _processNextChatNotif() {
    if (_chatNotifQueue.length === 0) { _chatNotifActive = false; return; }
    _chatNotifActive = true;
    const { senderName, text, avatarUrl, onClick } = _chatNotifQueue.shift();

    // Сдвигаем существующие уведомления вниз
    document.querySelectorAll('.play-notification').forEach(n => {
        const top = parseInt(n.style.top) || 20;
        n.style.top = (top + 80) + 'px';
        if (n._restartTimer) n._restartTimer();
    });

    const avatarContent = `<img src="${avatarUrl || 'images/default-avatar.png'}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;

    const el = document.createElement('div');
    el.className = 'play-notification';
    el.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: var(--bg-primary, #0a0a14);
        color: var(--text-primary, #fff);
        padding: 14px 18px;
        border-radius: 14px;
        border: 1.5px solid var(--accent-primary, #00eeff);
        border-left: 4px solid var(--accent-primary, #00eeff);
        z-index: 99999;
        min-width: 240px;
        max-width: 320px;
        box-shadow: 0 4px 30px rgba(0,0,0,0.4);
        display: flex;
        align-items: center;
        gap: 12px;
        overflow: hidden;
        cursor: pointer;
        opacity: 0;
        transform: translateX(40px);
        transition: opacity 0.35s ease, transform 0.35s cubic-bezier(0.34, 1.4, 0.64, 1);
    `;

    el.innerHTML = `
        <div style="width:36px;height:36px;min-width:36px;border-radius:50%;background:var(--accent-primary,#00eeff)22;display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;">${avatarContent}</div>
        <div style="flex:1;min-width:0;">
            <div style="font-family:var(--font-chat);font-size:13px;font-weight:700;color:var(--accent-primary,#00eeff);margin-bottom:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${senderName}</div>
            <div style="font-size:12px;opacity:0.75;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.4;">${text}</div>
        </div>
        <div style="color:var(--text-secondary,#888);font-size:18px;line-height:1;cursor:pointer;flex-shrink:0;" onclick="event.stopPropagation();this.parentElement.remove();_chatNotifActive=false;_processNextChatNotif();">×</div>
    `;

    // Прогресс-бар
    const progressBar = document.createElement('div');
    progressBar.style.cssText = `
        position:absolute; bottom:0; left:0;
        height:3px; width:100%;
        background:var(--accent-primary,#00eeff);
        border-radius:0 0 14px 14px;
        transform-origin:left;
        transition:transform 5s linear;
    `;
    el.appendChild(progressBar);

    el.addEventListener('mousedown', (e) => {
        if (e.target.closest('[onclick]')) return;
        if (typeof onClick === 'function') onClick();
    });

    // Нативное уведомление браузера
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
            const n = new Notification(senderName, { body: text, icon: avatarUrl || undefined, tag: 'chat-msg' });
            n.onclick = () => { window.focus(); if (typeof onClick === 'function') onClick(); n.close(); };
        } catch(e) {}
    }

    document.body.appendChild(el);
    requestAnimationFrame(() => requestAnimationFrame(() => {
        el.style.opacity = '1';
        el.style.transform = 'translateX(0)';
        progressBar.style.transform = 'scaleX(0)';
    }));

    function hide() {
        el.style.opacity = '0';
        el.style.transform = 'translateX(40px)';
        setTimeout(() => {
            el.remove();
            _chatNotifActive = false;
            _processNextChatNotif();
        }, 350);
    }

    let timer = setTimeout(hide, 5000);
    el._restartTimer = () => { clearTimeout(timer); timer = setTimeout(hide, 5000); };
    el.addEventListener('mouseenter', () => clearTimeout(timer));
    el.addEventListener('mouseleave', () => { timer = setTimeout(hide, 5000); });
}

// Запрашиваем разрешение на уведомления при первом входе в чат
function requestChatNotificationPermission() {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        Notification.requestPermission();
    }
}
