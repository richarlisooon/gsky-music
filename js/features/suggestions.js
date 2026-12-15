/* ============================================================================
   Section: site suggestions and admin review
   ============================================================================ */

/* ============================================================
   ПРЕДЛОЖКА
   - openSuggestionForm()     — форма «Предложения по сайту» (любой вошедший пользователь)
   - openSuggestionsPanel()   — модуль со всеми предложениями (только администратор):
                                автор, дата/время, удаление с подтверждением
   Уведомления администраторам приходят через общую систему
   уведомлений (feat.js + chat_stream.php), см. вкладку «Предложка».
   ============================================================ */
(() => {
    'use strict';

    const API = 'api/suggestions.php';
    const MAX_LEN = 2000;
    const PAGE_SIZE = 30;

    /* ─────────────── утилиты ─────────────── */
    const $ = id => document.getElementById(id);
    const currentUser = () => (typeof getCurrentUser === 'function' ? getCurrentUser() : null);
    const userIsAdmin = () => typeof isAdmin === 'function' && isAdmin();
    const notify = (title, text, type = 'info') => {
        if (typeof showPlayNotification === 'function') showPlayNotification(title, text, type);
    };
    const formatDate = ts => new Date(ts * 1000).toLocaleString('ru-RU', {
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });

    // Создание элемента без innerHTML: весь пользовательский текст идёт через textContent
    function h(tag, attrs = {}, ...children) {
        const el = document.createElement(tag);
        Object.entries(attrs).forEach(([k, v]) => {
            if (v === false || v == null) return;
            if (k === 'class') el.className = v;
            else if (k === 'text') el.textContent = v;
            else el.setAttribute(k, v === true ? '' : v);
        });
        children.flat().forEach(c => { if (c != null) el.append(c); });
        return el;
    }

    const ICON = {
        bulb: (size = 22, sw = 1.8) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.2 17.2v-.6c0-.8-.4-1.4-1-2A6 6 0 1 1 15.8 14.6c-.6.6-1 1.2-1 2v.6z"/><path d="M9.6 20h4.8"/><path d="M10.6 22.2h2.8"/><path d="M12 8.2v3.4"/><path d="M10.3 9.9h3.4"/></svg>`,
        close: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
        trash: (s = 17) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`,
        refresh: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>`,
        check: `<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`
    };

    async function api(action, { method = 'GET', body, query = {} } = {}) {
        const qs = new URLSearchParams({ action, ...query });
        const res = await fetch(`${API}?${qs}`, {
            method,
            headers: body ? { 'Content-Type': 'application/json' } : undefined,
            body: body ? JSON.stringify(body) : undefined
        });
        let data = null;
        try { data = await res.json(); } catch (e) { /* ответ не JSON */ }
        if (!data) throw new Error('Сервер вернул некорректный ответ');
        if (!data.success) throw new Error(data.error || 'Что-то пошло не так');
        return data;
    }
    const errText = e => (e instanceof TypeError
        ? 'Нет соединения с сервером. Проверь интернет и попробуй ещё раз'
        : (e && e.message) || 'Что-то пошло не так');

    function setHeaderBtnActive(on) {
        const btn = $('profile-suggest-btn');
        if (btn) btn.classList.toggle('active', on);
    }

    /* ═══════════════ ФОРМА «ПРЕДЛОЖЕНИЯ ПО САЙТУ» ═══════════════ */
    let draft = '';       // черновик живёт, пока открыта страница
    let sending = false;
    let doneTimer = 0;

    function openSuggestionForm() {
        const user = currentUser();
        if (!user || !user.id) {
            notify('Нужен вход', 'Войди в аккаунт, чтобы отправить предложение', 'warning');
            if (typeof navigateTo === 'function') navigateTo('login');
            return;
        }
        if ($('sg-form-overlay')) return;

        const overlay = h('div', { class: 'sg-overlay', id: 'sg-form-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sg-form-title' });
        const card = h('div', { class: 'sg-card sg-form' });
        card.innerHTML = `
            <button type="button" class="sg-close" id="sg-form-close" aria-label="Закрыть">${ICON.close}</button>
            <div class="sg-head">
                <span class="sg-head-ico">${ICON.bulb(24)}</span>
                <div>
                    <h2 id="sg-form-title">Предложения по сайту</h2>
                    <p>Чего не хватает, что раздражает, что хочется добавить? Пиши всё, что придёт в голову — сообщение прочитают администраторы сайта.</p>
                </div>
            </div>
            <textarea class="sg-textarea" id="sg-text" maxlength="${MAX_LEN}" rows="6" aria-label="Текст предложения" placeholder="Опиши свою идею, пожелание или замечание…"></textarea>
            <div class="sg-foot-row">
                <span class="sg-msg" id="sg-msg" role="alert"></span>
                <span class="sg-count" id="sg-count">0 / ${MAX_LEN}</span>
            </div>
            <div class="sg-actions">
                <button type="button" class="sg-btn sg-btn-ghost" id="sg-cancel">Отмена</button>
                <button type="button" class="sg-btn sg-btn-primary" id="sg-send" disabled>Отправить</button>
            </div>`;
        overlay.append(card);
        document.body.append(overlay);
        setHeaderBtnActive(true);

        const ta = $('sg-text'), count = $('sg-count'), msg = $('sg-msg'), send = $('sg-send');
        ta.value = draft;

        const sync = () => {
            const len = ta.value.length;
            count.textContent = `${len} / ${MAX_LEN}`;
            count.classList.toggle('is-near', len >= MAX_LEN * 0.9 && len < MAX_LEN);
            count.classList.toggle('is-limit', len >= MAX_LEN);
            send.disabled = sending || ta.value.trim() === '';
            draft = ta.value;
        };
        sync();

        ta.addEventListener('input', () => { msg.textContent = ''; sync(); });
        ta.addEventListener('keydown', e => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); }
        });
        $('sg-form-close').addEventListener('click', closeSuggestionForm);
        $('sg-cancel').addEventListener('click', closeSuggestionForm);
        send.addEventListener('click', submit);
        overlay.addEventListener('mousedown', e => { if (e.target === overlay) closeSuggestionForm(); });

        setTimeout(() => ta.focus(), 30);

        async function submit() {
            const text = ta.value.trim();
            if (!text || sending) return;
            sending = true;
            ta.disabled = true;
            send.disabled = true;
            send.textContent = 'Отправка…';
            msg.textContent = '';
            try {
                await api('submit', { method: 'POST', body: { user_id: user.id, text } });
                draft = '';
                showDone(card);
            } catch (e) {
                msg.textContent = errText(e);
                ta.disabled = false;
                send.textContent = 'Отправить';
                sending = false;
                sync();
                ta.focus();
                return;
            }
            sending = false;
        }
    }

    function showDone(card) {
        card.className = 'sg-card sg-done';
        card.innerHTML = `
            <div class="sg-done-ico">${ICON.check}</div>
            <h2>Спасибо!</h2>
            <p>Предложение отправлено администраторам.</p>`;
        clearTimeout(doneTimer);
        doneTimer = setTimeout(closeSuggestionForm, 1900);
    }

    function closeSuggestionForm() {
        clearTimeout(doneTimer);
        const ov = $('sg-form-overlay');
        if (ov) ov.remove();
        setHeaderBtnActive(false);
    }

    /* ═══════════════ МОДУЛЬ «ПРЕДЛОЖКА» (админ) ═══════════════ */
    const S = { items: [], total: 0, hasMore: false, loading: false, error: '' };

    function openSuggestionsPanel() {
        if (!userIsAdmin()) {
            notify('Нет доступа', 'Предложка доступна только администраторам', 'warning');
            return;
        }
        if ($('sg-panel-overlay')) return;

        const overlay = h('div', { class: 'sg-overlay', id: 'sg-panel-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sg-panel-title' });
        const panel = h('div', { class: 'sg-card sg-panel' });
        panel.innerHTML = `
            <div class="sg-panel-head">
                <span class="sg-head-ico">${ICON.bulb(22)}</span>
                <div class="sg-panel-title">
                    <h2 id="sg-panel-title">Предложка</h2>
                    <span id="sg-panel-sub">Загрузка…</span>
                </div>
                <button type="button" class="sg-close sg-refresh" id="sg-refresh" title="Обновить" aria-label="Обновить">${ICON.refresh}</button>
                <button type="button" class="sg-close" id="sg-panel-close" title="Закрыть" aria-label="Закрыть">${ICON.close}</button>
            </div>
            <div class="sg-list" id="sg-list"></div>`;
        overlay.append(panel);
        document.body.append(overlay);

        $('sg-panel-close').addEventListener('click', closeSuggestionsPanel);
        $('sg-refresh').addEventListener('click', () => load({ reset: true }));
        overlay.addEventListener('mousedown', e => { if (e.target === overlay) closeSuggestionsPanel(); });

        S.items = []; S.total = 0; S.hasMore = false; S.error = '';
        load({ reset: true });
    }

    function closeSuggestionsPanel() {
        const confirmEl = $('sg-confirm');
        if (confirmEl) confirmEl.remove();
        const ov = $('sg-panel-overlay');
        if (ov) ov.remove();
    }

    async function load({ reset = true, silent = false } = {}) {
        const user = currentUser();
        if (!user || S.loading || !$('sg-panel-overlay')) return;
        S.loading = true;
        const refreshBtn = $('sg-refresh');
        if (refreshBtn) refreshBtn.classList.add('is-spin');
        if (!silent) renderList();   // «Загрузка…» / состояние кнопки «Показать ещё»
        try {
            const query = { requester_id: user.id, limit: PAGE_SIZE };
            if (!reset && S.items.length) query.before_id = S.items[S.items.length - 1].id;
            const data = await api('list', { query });
            const fresh = data.suggestions || [];
            S.items = reset ? fresh : S.items.concat(fresh);
            S.hasMore = !!data.has_more;
            S.total = data.total || S.items.length;
            S.error = '';
            if (reset && data.unread > 0) markAllRead();
        } catch (e) {
            S.error = errText(e);
            if (silent) S.error = '';
        } finally {
            S.loading = false;
            const btn = $('sg-refresh');
            if (btn) btn.classList.remove('is-spin');
        }
        renderList();
    }

    async function markAllRead() {
        const user = currentUser();
        if (!user) return;
        try {
            await api('mark_read', { method: 'POST', body: { requester_id: user.id } });
            if (typeof window.setSuggestionsUnread === 'function') window.setSuggestionsUnread(0);
        } catch (e) { /* не критично */ }
    }

    function renderList() {
        const list = $('sg-list');
        if (!list) return;
        const sub = $('sg-panel-sub');
        if (sub) sub.textContent = S.loading && !S.items.length ? 'Загрузка…' : (S.total ? `Всего сообщений: ${S.total}` : 'Сообщений пока нет');

        list.textContent = '';

        if (S.error && !S.items.length) {
            const retry = h('button', { type: 'button', class: 'sg-btn sg-btn-ghost', text: 'Повторить' });
            retry.addEventListener('click', () => load({ reset: true }));
            list.append(h('div', { class: 'sg-state' }, h('div', { text: S.error }), h('div', { style: 'margin-top:12px' }, retry)));
            return;
        }
        if (S.loading && !S.items.length) {
            list.append(h('div', { class: 'sg-state', text: 'Загрузка…' }));
            return;
        }
        if (!S.items.length) {
            list.append(h('div', { class: 'sg-empty' }, h('b', { text: 'Тут пока тихо' }), 'Как только кто-нибудь отправит предложение, оно появится здесь.'));
            return;
        }

        S.items.forEach(item => list.append(buildCard(item)));

        if (S.hasMore) {
            const more = h('button', { type: 'button', class: 'sg-btn sg-btn-ghost sg-more', text: S.loading ? 'Загрузка…' : 'Показать ещё' });
            more.disabled = S.loading;
            more.addEventListener('click', () => load({ reset: false }));
            list.append(more);
        }
    }

    function buildCard(item) {
        const u = item.user || {};
        const hasUser = !!u.id && u.username && u.username !== 'Удалённый пользователь';

        const avatar = h('img', { class: 'sg-avatar', src: u.avatar || 'images/default-avatar.png', alt: '', loading: 'lazy' });
        avatar.addEventListener('error', () => { avatar.src = 'images/default-avatar.png'; }, { once: true });

        const nameBtn = h('button', { type: 'button', class: 'sg-user' + (hasUser ? '' : ' is-static'), text: u.username || 'Удалённый пользователь' });
        if (hasUser) {
            nameBtn.title = 'Открыть профиль';
            nameBtn.addEventListener('click', () => {
                if (typeof openUserProfile === 'function') { closeSuggestionsPanel(); openUserProfile(u.id); }
            });
        }

        const top = h('div', { class: 'sg-item-top' },
            nameBtn,
            h('span', { class: 'sg-time', text: formatDate(item.ts), title: 'Время отправки' }),
            item.is_new ? h('span', { class: 'sg-new-tag', text: 'NEW' }) : null
        );

        const del = h('button', { type: 'button', class: 'sg-del', title: 'Удалить', 'aria-label': 'Удалить предложение' });
        del.innerHTML = ICON.trash();
        del.addEventListener('click', () => askDelete(item));

        return h('article', { class: 'sg-item' + (item.is_new ? ' is-new' : ''), 'data-id': item.id },
            avatar,
            h('div', { class: 'sg-item-main' }, top, h('div', { class: 'sg-text', text: item.text })),
            del
        );
    }

    /* ── подтверждение удаления ── */
    function askDelete(item) {
        if ($('sg-confirm')) return;
        const overlay = h('div', { class: 'sg-overlay sg-overlay-top', id: 'sg-confirm', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'sg-confirm-title' });
        const card = h('div', { class: 'sg-card sg-confirm' });
        card.innerHTML = `
            <div class="sg-confirm-ico">${ICON.trash(24)}</div>
            <h3 id="sg-confirm-title">Удалить предложение?</h3>
            <p>Сообщение от <b id="sg-confirm-name"></b> будет удалено без возможности восстановления.</p>
            <blockquote class="sg-quote" id="sg-confirm-quote"></blockquote>
            <div class="sg-foot-row"><span class="sg-msg" id="sg-confirm-msg" role="alert"></span></div>
            <div class="sg-actions">
                <button type="button" class="sg-btn sg-btn-ghost" id="sg-confirm-cancel">Отмена</button>
                <button type="button" class="sg-btn sg-btn-danger" id="sg-confirm-ok">Удалить</button>
            </div>`;
        overlay.append(card);
        document.body.append(overlay);

        $('sg-confirm-name').textContent = (item.user && item.user.username) || 'удалённого пользователя';
        const quote = String(item.text);
        $('sg-confirm-quote').textContent = quote.length > 200 ? quote.slice(0, 200) + '…' : quote;

        const ok = $('sg-confirm-ok'), cancel = $('sg-confirm-cancel'), msg = $('sg-confirm-msg');
        cancel.focus();   // по умолчанию — безопасное действие
        cancel.addEventListener('click', closeConfirm);
        overlay.addEventListener('mousedown', e => { if (e.target === overlay) closeConfirm(); });

        ok.addEventListener('click', async () => {
            const user = currentUser();
            if (!user) return;
            ok.disabled = cancel.disabled = true;
            ok.textContent = 'Удаление…';
            msg.textContent = '';
            try {
                await api('delete', { method: 'POST', body: { requester_id: user.id, id: item.id } });
            } catch (e) {
                msg.textContent = errText(e);
                ok.disabled = cancel.disabled = false;
                ok.textContent = 'Удалить';
                return;
            }
            closeConfirm();
            removeItem(item.id);
        });
    }

    function closeConfirm() {
        const el = $('sg-confirm');
        if (el) el.remove();
    }

    function removeItem(id) {
        const el = document.querySelector(`#sg-list .sg-item[data-id="${id}"]`);
        S.items = S.items.filter(x => x.id !== id);
        S.total = Math.max(0, S.total - 1);
        const finish = () => {
            // если страница опустела, но на сервере ещё есть записи — подгружаем
            if (!S.items.length && S.hasMore) load({ reset: true });
            else renderList();
        };
        if (el) { el.classList.add('is-removing'); setTimeout(finish, 240); }
        else finish();
    }

    /* ═══════════════ ПРОЧЕЕ ═══════════════ */

    // Бейдж непрочитанных на пункте «ПРЕДЛОЖКА» в меню профиля
    window.updateSuggestionsBadge = function (n) {
        const b = $('sg-menu-badge');
        if (!b) return;
        b.textContent = n > 99 ? '99+' : n;
        b.style.display = n > 0 ? 'inline-flex' : 'none';
    };

    // Пришло новое предложение, а модуль открыт — обновляем список
    window.addEventListener('suggestions:new', () => {
        if ($('sg-panel-overlay')) load({ reset: true, silent: true });
    });

    // Esc закрывает верхний слой: подтверждение → модуль → форма
    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        if ($('sg-confirm')) closeConfirm();
        else if ($('sg-panel-overlay')) closeSuggestionsPanel();
        else if ($('sg-form-overlay')) closeSuggestionForm();
        else return;
        e.preventDefault();
        e.stopPropagation();
    }, true);

    // При выходе из аккаунта закрываем всё и чистим черновик
    window.closeSuggestionsUI = function () {
        draft = '';
        closeConfirm();
        closeSuggestionsPanel();
        closeSuggestionForm();
    };

    window.openSuggestionForm = openSuggestionForm;
    window.openSuggestionsPanel = openSuggestionsPanel;
    window.closeSuggestionsPanel = closeSuggestionsPanel;
})();
