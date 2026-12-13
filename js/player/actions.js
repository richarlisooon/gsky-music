/* ============================================================================
   Section: disliked tracks
   ============================================================================ */

// ============================================================
//  DISLIKE / BLOCK TRACKS
//  Заблокированные треки не попадают в подборки и шаффл.
//  Хранится в БД (таблица track_dislikes).
//  Для незалогиненных — fallback на localStorage.
//  Снять блок можно только включив трек вручную и нажав кнопку.
// ============================================================

const DislikeManager = (() => {

    const LS_KEY = 'blocked_tracks_v1'; // fallback для незалогиненных

    // Set из track_audio заблокированных треков
    let _blocked = new Set();
    let _initialized = false;

    // ──────────────────────────────────────────────────────────
    //  Получить текущего пользователя из localStorage
    // ──────────────────────────────────────────────────────────
    function _getUser() {
        try {
            return getCurrentUser();
        } catch (e) {
            return null;
        }
    }

    // ──────────────────────────────────────────────────────────
    //  Загрузка дизлайков
    // ──────────────────────────────────────────────────────────
    async function _loadFromDB(userId) {
        try {
            const res = await fetch(`../api/get_dislikes.php?user_id=${userId}`);
            const data = await res.json();
            if (data.success) {
                _blocked = new Set(data.dislikes);
                // Синхронизируем localStorage как кеш
                localStorage.setItem(LS_KEY, JSON.stringify([..._blocked]));
            }
        } catch (e) {
            _loadFromLS();
        }
    }

    function _loadFromLS() {
        try {
            const raw = localStorage.getItem(LS_KEY);
            if (raw) _blocked = new Set(JSON.parse(raw));
        } catch (e) {
            _blocked = new Set();
        }
    }

    // ──────────────────────────────────────────────────────────
    //  Проверка заблокирован ли трек
    // ──────────────────────────────────────────────────────────
    function isBlocked(audioPath) {
        if (!audioPath) return false;
        if (_blocked.has(audioPath)) return true;
        // Сравниваем только имя файла (на случай разных базовых путей)
        const filename = audioPath.split('/').pop();
        for (const a of _blocked) {
            if (a.split('/').pop() === filename) return true;
        }
        return false;
    }

    // ──────────────────────────────────────────────────────────
    //  Переключить дизлайк текущего трека
    // ──────────────────────────────────────────────────────────
    async function toggleCurrentTrack() {
        if (typeof currentTrackData === 'undefined' || !currentTrackData?.audio) {
            return;
        }

        const audio = currentTrackData.audio;
        const title = currentTrackData.trackTitle || currentTrackData.title || 'трек';
        const user  = _getUser();

        const willBlock = !isBlocked(audio);

        if (user) {
            // Работаем с БД
            try {
                const res = await fetch('../api/toggle_dislike.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ user_id: user.id, track_audio: audio })
                });
                const data = await res.json();
                if (!data.success) throw new Error(data.error);

                // Обновляем локальный Set
                if (data.disliked) {
                    _blocked.add(audio);
                } else {
                    _blocked.delete(audio);
                }
                // Обновляем кеш
                localStorage.setItem(LS_KEY, JSON.stringify([..._blocked]));

                _updateButtons(data.disliked);
                _showNotification(data.disliked, title);

            } catch (e) {
                showPlayNotification('Ошибка', 'Не удалось сохранить', 'error');
            }
        } else {
            // Незалогинен — не разрешаем
            showPlayNotification('Войдите в аккаунт', 'Чтобы блокировать треки, нужно авторизоваться', 'error');
            navigateTo('login');
        }
    }

    function _showNotification(isNowBlocked, title) {
        if (isNowBlocked) {
            showPlayNotification('Заблокировано', `«${title}» не будет в подборках`, 'info');
        } else {
            showPlayNotification('Разблокировано', `«${title}» снова в подборках`, 'success');
        }
    }

    // ──────────────────────────────────────────────────────────
    //  Обновление вида кнопок
    // ──────────────────────────────────────────────────────────
    function _updateButtons(blocked) {
        ['dislikeButton', 'full-dislikeButton'].forEach(id => {
            const btn = document.getElementById(id);
            if (!btn) return;
            btn.classList.toggle('dislike-active', blocked);
            btn.title = blocked ? 'Разблокировать трек' : 'Не рекомендовать трек';
        });
    }

    /** Обновить кнопки под текущий трек (вызывается при смене трека) */
    function refreshButtons() {
        if (typeof currentTrackData === 'undefined' || !currentTrackData?.audio) {
            _updateButtons(false);
            return;
        }
        _updateButtons(isBlocked(currentTrackData.audio));
    }

    /** Фильтровать массив треков — убирать заблокированные */
    function filterTracks(tracks) {
        if (!tracks || _blocked.size === 0) return tracks;
        return tracks.filter(t => !isBlocked(t.audio));
    }

    // ──────────────────────────────────────────────────────────
    //  Инициализация
    // ──────────────────────────────────────────────────────────
    async function init() {
        if (_initialized) return;
        _initialized = true;

        const user = _getUser();
        if (user) {
            await _loadFromDB(user.id);
        } else {
            _loadFromLS();
        }
    }

    /**
     * Снять дизлайк по audio-пути (вызывается при удалении трека из заблокированного плейлиста)
     */
    async function removeByAudio(audioPath) {
        if (!audioPath || !isBlocked(audioPath)) return;
        const user = _getUser();
        if (user) {
            try {
                const res = await fetch('../api/toggle_dislike.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ user_id: user.id, track_audio: audioPath })
                });
                const data = await res.json();
                if (!data.success) throw new Error(data.error);
                // toggle_dislike снимет блок (трек уже заблокирован, значит переключится на разблок)
                _blocked.delete(audioPath);
                // Также удаляем по имени файла
                const fname = audioPath.split('/').pop();
                for (const a of [..._blocked]) {
                    if (a.split('/').pop() === fname) _blocked.delete(a);
                }
                localStorage.setItem(LS_KEY, JSON.stringify([..._blocked]));
                _updateButtons(false);
            } catch (e) {
            }
        } else {
            _blocked.delete(audioPath);
            localStorage.setItem(LS_KEY, JSON.stringify([..._blocked]));
            _updateButtons(false);
        }
    }

    return { init, isBlocked, toggleCurrentTrack, refreshButtons, filterTracks, removeByAudio };

})();

// ──────────────────────────────────────────────────────────
//  Инициализация и привязка кнопок
// ──────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    DislikeManager.init();

    ['dislikeButton', 'full-dislikeButton'].forEach(id => {
        const btn = document.getElementById(id);
        if (btn) btn.addEventListener('click', () => DislikeManager.toggleCurrentTrack());
    });
});

/* ============================================================================
   Section: track renaming
   ============================================================================ */

/**
 * rename-track.js — переименование трека из меню «…» на карточке трека.
 *
 * Переименовать может автор трека (ник совпадает с исполнителем трека) или администратор.
 * Кнопка в меню — лишь удобство: сервер (api/rename_track.php) заново проверяет права.
 *
 *   window.canRenameTrack(track)        — можно ли показывать пункт «Переименовать»
 *   window.openRenameTrackDialog(track) — открыть окно переименования
 *
 * После успешного сохранения название обновляется в памяти (альбомы, очередь, плеер),
 * а открытые страницы перерисовываются через EventBus ('track:renamed', см. event-bus.js).
 */
(function () {
    'use strict';

    const MAX_LEN = 150;
    let overlay = null;
    let current = null;      // { track, asAdmin }
    let submitting = false;

    function notify(title, text, type) {
        if (typeof showPlayNotification === 'function') showPlayNotification(title, text, type || 'success');
    }

    function me() {
        try { return typeof getCurrentUser === 'function' ? getCurrentUser() : null; } catch (_) { return null; }
    }

    const norm = s => String(s == null ? '' : s).trim().toLowerCase();

    function isAuthor(track, user) {
        if (!track || !user) return false;
        if (track.owner_id != null && String(track.owner_id) === String(user.id)) return true;
        return !!track.artist && norm(track.artist) === norm(user.username);
    }

    function adminNow() {
        return typeof isAdmin === 'function' && isAdmin();
    }

    /** Можно ли показать пользователю «Переименовать» для этого трека. */
    function canRenameTrack(track) {
        const user = me();
        if (!user || !track || !track.id) return false;
        return adminNow() || isAuthor(track, user);
    }

    // ── Окно ────────────────────────────────────────────────
    function buildOverlay() {
        const el = document.createElement('div');
        el.className = 'rt-overlay';
        el.id = 'rt-overlay';
        el.innerHTML =
            '<form class="rt-dialog" id="rt-form" autocomplete="off" role="dialog" aria-modal="true" aria-labelledby="rt-title">' +
                '<div class="rt-head">' +
                    '<span id="rt-title">ПЕРЕИМЕНОВАТЬ ТРЕК</span>' +
                    '<button type="button" class="rt-close" id="rt-close" aria-label="Закрыть">&times;</button>' +
                '</div>' +
                '<div class="rt-body">' +
                    '<label class="rt-label" for="rt-input">Новое название</label>' +
                    '<input class="rt-input" id="rt-input" type="text" maxlength="' + MAX_LEN + '" spellcheck="false">' +
                    '<div class="rt-meta">' +
                        '<span class="rt-hint" id="rt-hint"></span>' +
                        '<span class="rt-count" id="rt-count"></span>' +
                    '</div>' +
                    '<div class="rt-note" id="rt-note" style="display:none">Вы переименовываете чужой трек как администратор.</div>' +
                '</div>' +
                '<div class="rt-foot">' +
                    '<button type="button" class="rt-btn" id="rt-cancel">Отмена</button>' +
                    '<button type="submit" class="rt-btn rt-btn--primary" id="rt-submit" disabled>Сохранить</button>' +
                '</div>' +
            '</form>';
        document.body.appendChild(el);

        el.addEventListener('mousedown', e => { if (e.target === el) closeDialog(); });
        el.querySelector('#rt-close').addEventListener('click', closeDialog);
        el.querySelector('#rt-cancel').addEventListener('click', closeDialog);
        el.querySelector('#rt-input').addEventListener('input', syncState);
        el.querySelector('#rt-form').addEventListener('submit', onSubmit);
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape' && overlay && overlay.classList.contains('open')) closeDialog();
        });
        return el;
    }

    // То же, что делает сервер: без управляющих символов, пробелы схлопнуты
    function cleanTitle(s) {
        return String(s).replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim();
    }

    function syncState() {
        const input = document.getElementById('rt-input');
        const submit = document.getElementById('rt-submit');
        const hint = document.getElementById('rt-hint');
        const count = document.getElementById('rt-count');
        if (!input || !current) return;
        const v = cleanTitle(input.value);
        const same = v === cleanTitle(current.track.title || '');
        count.textContent = input.value.length + ' / ' + MAX_LEN;
        hint.classList.remove('error');
        hint.textContent = '';
        if (!v && input.value) hint.textContent = 'Название не может состоять из одних пробелов';
        submit.disabled = submitting || !v || same;
    }

    function openRenameTrackDialog(track) {
        if (!canRenameTrack(track)) {
            notify('Нет доступа', 'Переименовать трек может его автор или администратор', 'error');
            return;
        }
        if (!overlay) overlay = buildOverlay();
        const user = me();
        current = { track };
        submitting = false;

        const input = overlay.querySelector('#rt-input');
        input.disabled = false;
        input.value = track.title || '';
        overlay.querySelector('#rt-submit').textContent = 'Сохранить';
        overlay.querySelector('#rt-note').style.display = (adminNow() && !isAuthor(track, user)) ? '' : 'none';
        overlay.classList.add('open');
        syncState();
        setTimeout(() => { input.focus(); input.select(); }, 30);
    }

    function closeDialog() {
        if (overlay) overlay.classList.remove('open');
        current = null;
        submitting = false;
    }

    async function onSubmit(e) {
        e.preventDefault();
        if (submitting || !current) return;
        const user = me();
        if (!user) { notify('Ошибка', 'Войдите в аккаунт', 'error'); return; }

        const input = document.getElementById('rt-input');
        const submit = document.getElementById('rt-submit');
        const hint = document.getElementById('rt-hint');
        const title = cleanTitle(input.value);
        if (!title || title === cleanTitle(current.track.title || '')) return;

        submitting = true;
        submit.disabled = true;
        input.disabled = true;
        submit.textContent = 'Сохраняем…';
        hint.classList.remove('error');
        hint.textContent = '';

        const track = current.track;
        try {
            const res = await fetch('api/rename_track.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: user.id, track_id: track.id, title: title })
            });
            const data = await res.json();
            if (!data.success) throw new Error(data.error || 'Не удалось переименовать трек');

            closeDialog();
            applyRename(track, data);
            notify('Трек переименован', '«' + (data.title || title) + '»');
        } catch (err) {
            submitting = false;
            submit.textContent = 'Сохранить';
            input.disabled = false;
            syncState();
            hint.classList.add('error');
            hint.textContent = err.message || 'Ошибка при сохранении';
            input.focus();
        }
    }

    // ── Обновление данных в памяти и интерфейса ─────────────
    function patchTrackObjects(list, id, title) {
        if (!Array.isArray(list)) return;
        list.forEach(t => {
            if (!t || typeof t !== 'object') return;
            if (t.id != null && String(t.id) === id) t.title = title;
            if (t.trackId != null && String(t.trackId) === id) t.trackTitle = title;
        });
    }

    function applyRename(track, data) {
        const id = String(data.track_id);
        const title = data.title;

        track.title = title;

        // Глобальные списки (объявлены через let/const в других скриптах — доступны по имени)
        try {
            if (typeof albumsData === 'object' && albumsData) {
                Object.values(albumsData).forEach(a => {
                    if (!a) return;
                    patchTrackObjects(a.tracks, id, title);
                    if (data.album_renamed && data.album_id != null && String(a.id) === String(data.album_id)) a.title = data.album_title;
                });
            }
        } catch (_) {}
        try { if (typeof allTracksWithTags !== 'undefined') patchTrackObjects(allTracksWithTags, id, title); } catch (_) {}
        try { if (typeof currentTrackList !== 'undefined') patchTrackObjects(currentTrackList, id, title); } catch (_) {}
        try { if (typeof shuffleQueue !== 'undefined') patchTrackObjects(shuffleQueue, id, title); } catch (_) {}

        // Сейчас играет этот трек — обновляем плеер
        try {
            if (typeof currentTrackData !== 'undefined' && currentTrackData &&
                String(currentTrackData.trackId != null ? currentTrackData.trackId : currentTrackData.id) === id) {
                currentTrackData.trackTitle = title;
                if (data.album_renamed) currentTrackData.albumTitle = data.album_title;
                if (typeof nowPlayingTitle !== 'undefined' && nowPlayingTitle) {
                    nowPlayingTitle.dataset.rawTitle = title;
                    nowPlayingTitle.textContent = title;
                    if (typeof applyMarquee === 'function') applyMarquee(nowPlayingTitle);
                }
                if (typeof updateFullPlayer === 'function') updateFullPlayer();
                if (typeof updateMediaSessionMetadata === 'function') updateMediaSessionMetadata(currentTrackData);
                if (typeof window.refreshQueuePanel === 'function') window.refreshQueuePanel();
            }
        } catch (_) {}

        // Перерисовка открытых страниц
        if (typeof EventBus !== 'undefined' && EventBus.emit) {
            EventBus.emit('track:renamed', {
                trackId: data.track_id, title: title, oldTitle: data.old_title,
                albumId: data.album_id, albumRenamed: !!data.album_renamed
            });
        }
    }

    window.canRenameTrack = canRenameTrack;
    window.openRenameTrackDialog = openRenameTrackDialog;
})();

/* ============================================================================
   Section: track context menu and actions
   ============================================================================ */

/**
 * ============================================================
 *  TRACK MENU — универсальное меню "..." для карточек треков
 * ============================================================
 *  Добавляется на любой блок трека (альбом, рейтинг, поиск,
 *  плейлист, профиль пользователя и т.д.) через
 *  attachTrackMenuButton(container, track, meta).
 *
 *  meta:
 *    - play: () => void   — функция, которая запускает трек ТОЧНО
 *            так же, как обычный клик по блоку (уже существует
 *            почти на каждой странице). Используется как fallback,
 *            когда очереди ещё нет — тогда очередь строится "от
 *            этого трека" в том же контексте, что и обычный плей.
 *
 *  Все действия меню:
 *    - "Играть следующим"      → playNextInQueue
 *    - "Добавить в конец"      → playLastInQueue
 *    - "Похожие треки"         → playSimilarToTrack (player-smart.js)
 *    - "Добавить в плейлист"   → openAddToPlaylistPopup(track) (playlists.js)
 *    - "Поделиться"            → tmShareTrack
 *    - "Скачать трек"          → tmDownloadTrack
 *    - "Переименовать"         → openRenameTrackDialog (rename-track.js; автор трека или админ)
 * ============================================================
 */

(function () {

    // ── Стили (инжектим один раз) ───────────────────────────
    function ensureStyles() {
        if (document.getElementById('tm-styles')) return;
        const style = document.createElement('style');
        style.id = 'tm-styles';
        style.textContent = `
            .tm-kebab-btn {
                position: static;
                width: 28px;
                height: 28px;
                border-radius: 50%;
                border: none;
                background: transparent;
                color: var(--text-muted, #999);
                display: flex;
                align-items: center;
                justify-content: center;
                cursor: pointer;
                opacity: .65;
                transition: background .15s, opacity .15s, color .15s;
                z-index: 3;
                flex-shrink: 0;
                margin-left: 4px;
            }
            .tm-kebab-btn:hover, .tm-kebab-btn.tm-active {
                opacity: 1;
                background: rgba(255,255,255,.08);
                color: var(--accent-primary, #00eeff);
            }
            .tm-menu {
                position: fixed;
                min-width: 240px;
                background: var(--bg-secondary, #16161f);
                border: 1px solid rgba(255,255,255,.1);
                border-radius: 14px;
                box-shadow: 0 16px 48px rgba(0,0,0,.7), 0 0 0 1px rgba(255,255,255,.04);
                z-index: 100000;
                overflow: hidden;
                opacity: 0;
                transform: translateY(6px) scale(.97);
                transition: opacity .16s cubic-bezier(.34,1.2,.64,1), transform .16s cubic-bezier(.34,1.2,.64,1);
                padding: 6px;
            }
            .tm-menu.tm-open { opacity: 1; transform: translateY(0) scale(1); }
            .tm-menu-item {
                display: flex;
                align-items: center;
                gap: 10px;
                padding: 10px 12px;
                border-radius: 9px;
                font-size: 13.5px;
                font-weight: 600;
                color: var(--text-primary, #fff);
                cursor: pointer;
                white-space: nowrap;
                user-select: none;
            }
            .tm-menu-item:hover { background: rgba(255,255,255,.07); }
            .tm-menu-item svg { flex-shrink: 0; opacity: .8; }
            .tm-menu-sep { height: 1px; background: rgba(255,255,255,.08); margin: 5px 4px; }
            .tm-menu-title {
                padding: 8px 12px 6px;
                font-size: 10.5px;
                font-weight: 800;
                letter-spacing: .1em;
                text-transform: uppercase;
                color: var(--text-muted, #888);
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                max-width: 260px;
            }
            /* Карточки рейтинга/популярного/недели — кнопка поверх обложки */
            .rp-card .tm-kebab-btn {
                position: absolute;
                top: 6px;
                right: 6px;
                background: rgba(0,0,0,.45);
                backdrop-filter: blur(4px);
                opacity: 0;
                margin-left: 0;
            }
            .rp-card:hover .tm-kebab-btn { opacity: .85; }
            .rp-card .tm-kebab-btn:hover { opacity: 1 !important; }
        `;
        document.head.appendChild(style);
    }

    const KEBAB_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>`;

    const ICONS = {
        next:     `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/></svg>`,
        end:      `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="15" y2="6"/><line x1="3" y1="12" x2="15" y2="12"/><line x1="3" y1="18" x2="10" y2="18"/><polyline points="17 15 21 18 17 21"/></svg>`,
        similar:  `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`,
        playlist: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`,
        share:    `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>`,
        download: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
        rename:   `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`,
    };

    let openMenuEl = null;
    let openBtnEl = null;

    function closeTrackMenu() {
        if (!openMenuEl) return;
        const menu = openMenuEl;
        menu.classList.remove('tm-open');
        if (openBtnEl) openBtnEl.classList.remove('tm-active');
        setTimeout(() => menu.remove(), 160);
        openMenuEl = null;
        openBtnEl = null;
    }

    document.addEventListener('click', (e) => {
        if (!openMenuEl) return;
        if (e.target.closest('.tm-menu') || e.target.closest('.tm-kebab-btn')) return;
        closeTrackMenu();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeTrackMenu();
    });
    window.addEventListener('scroll', () => closeTrackMenu(), true);

    // ── Очередь: та же логика "активного списка", что и в queue-panel.js ──
    function getActiveQueueList() {
        if (typeof isShuffleActive !== 'undefined' && isShuffleActive &&
            typeof shuffleQueue !== 'undefined' && shuffleQueue.length) {
            return shuffleQueue;
        }
        if (typeof currentContext !== 'undefined' && currentContext === 'album' &&
            typeof currentAlbumId !== 'undefined' && currentAlbumId &&
            typeof albumsData !== 'undefined' && albumsData[currentAlbumId] &&
            Array.isArray(albumsData[currentAlbumId].tracks)) {
            return albumsData[currentAlbumId].tracks;
        }
        if (typeof currentTrackList !== 'undefined' && Array.isArray(currentTrackList)) {
            return currentTrackList;
        }
        return null;
    }

    function getQueueCurrentIndex(list) {
        if (!list || typeof currentTrackData === 'undefined' || !currentTrackData) return -1;
        if (typeof isShuffleActive !== 'undefined' && isShuffleActive &&
            typeof window.shuffleQueueIndex === 'number') {
            return window.shuffleQueueIndex;
        }
        if (typeof currentTrackIndex === 'number' && list[currentTrackIndex] &&
            (list[currentTrackIndex].id === currentTrackData.trackId ||
             list[currentTrackIndex].audio === currentTrackData.audio)) {
            return currentTrackIndex;
        }
        return list.findIndex(t => t.audio === currentTrackData.audio || t.id === currentTrackData.trackId);
    }

    function refreshQueueUI() {
        if (typeof window.refreshQueuePanel === 'function') window.refreshQueuePanel();
    }

    function startFallback(meta) {
        if (meta && typeof meta.play === 'function') meta.play();
        else showPlayNotification('Ошибка', 'Не удалось запустить трек', 'error');
    }

    function playNextInQueue(track, meta) {
        const hasActive = typeof currentTrackData !== 'undefined' && currentTrackData;
        if (!hasActive) { startFallback(meta); return; }

        const list = getActiveQueueList();
        const idx = list ? getQueueCurrentIndex(list) : -1;

        if (!list || !list.length || idx === -1) {
            // Очереди фактически нет — создаём её от этого трека в его контексте
            startFallback(meta);
            return;
        }

        list.splice(idx + 1, 0, track);
        refreshQueueUI();
        showPlayNotification('Играет следующим', track.title || 'Трек', 'success');
    }

    function playLastInQueue(track, meta) {
        const hasActive = typeof currentTrackData !== 'undefined' && currentTrackData;
        if (!hasActive) { startFallback(meta); return; }

        const list = getActiveQueueList();
        const idx = list ? getQueueCurrentIndex(list) : -1;

        if (!list || !list.length || idx === -1) {
            startFallback(meta);
            return;
        }

        list.push(track);
        refreshQueueUI();
        showPlayNotification('Добавлено в очередь', track.title || 'Трек', 'success');
    }

    // ── Похожие треки ────────────────────────────────────────
    function playSimilar(track) {
        if (typeof window.playSimilarToTrack === 'function') {
            window.playSimilarToTrack(track);
        } else {
            showPlayNotification('Ошибка', 'Похожие треки недоступны', 'error');
        }
    }

    // ── Добавить в плейлист ──────────────────────────────────
    function addToPlaylist(track) {
        if (typeof window.openAddToPlaylistPopup === 'function') {
            window.openAddToPlaylistPopup(track);
        } else {
            showPlayNotification('Ошибка', 'Плейлисты недоступны', 'error');
        }
    }

    // ── Поделиться (обобщённая версия shareCurrentTrack) ────
    async function tmShareTrack(track) {
        if (!track || !track.id) { showPlayNotification('Ошибка', 'Нет данных трека', 'error'); return; }

        let albumId = track.albumId || null;
        if (!albumId && typeof albumsData === 'object' && albumsData) {
            for (const [aId, album] of Object.entries(albumsData)) {
                if ((album.tracks || []).find(t => t.id == track.id)) { albumId = aId; break; }
            }
        }
        if (!albumId && typeof apiGetTrackAlbum === 'function') {
            try { albumId = await apiGetTrackAlbum(track.id); } catch (e) {}
        }

        const base = window.location.origin + window.location.pathname;
        const hash = albumId ? `#albums?id=${albumId}&track=${track.id}` : `#main?track=${track.id}`;
        const url = base + hash;

        try {
            await navigator.clipboard.writeText(url);
            showPlayNotification('Ссылка скопирована', track.title || 'трек', 'success');
        } catch (e) {
            const ta = document.createElement('textarea');
            ta.value = url;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand('copy'); } catch (err) {}
            document.body.removeChild(ta);
            showPlayNotification('Ссылка скопирована', track.title || 'трек', 'success');
        }
    }

    // ── Скачать (обобщённая версия downloadCurrentTrack) ────
    async function tmDownloadTrack(track) {
        if (!track || !track.audio) { showPlayNotification('Ошибка', 'Нет аудио для скачивания', 'error'); return; }
        try {
            const response = await fetch(track.audio);
            if (!response.ok) throw new Error('Fetch failed');
            const blob = await response.blob();

            const ext = track.audio.split('.').pop().split('?')[0] || 'mp3';
            const artist = track.artist || 'Unknown Artist';
            const title = track.title || 'track';
            const filename = `${artist} - ${title}.${ext}`.replace(/[<>:"/\\|?*]/g, '_');

            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            showPlayNotification('Скачивание', `${title} сохранён`, 'success');
        } catch (e) {
            showPlayNotification('Ошибка', 'Не удалось скачать трек', 'error');
        }
    }

    // ── Построение и позиционирование меню ──────────────────
    function buildMenuItem(icon, label, onClick) {
        const item = document.createElement('div');
        item.className = 'tm-menu-item';
        item.innerHTML = `${icon}<span>${label}</span>`;
        item.addEventListener('click', (e) => {
            e.stopPropagation();
            closeTrackMenu();
            onClick();
        });
        return item;
    }

    function openTrackMenu(event, track, meta) {
        event.stopPropagation();
        event.preventDefault();
        ensureStyles();

        const btn = event.currentTarget;
        if (openMenuEl && openBtnEl === btn) { closeTrackMenu(); return; }
        closeTrackMenu();

        const menu = document.createElement('div');
        menu.className = 'tm-menu';

        const titleEl = document.createElement('div');
        titleEl.className = 'tm-menu-title';
        titleEl.textContent = track.title || 'Трек';
        menu.appendChild(titleEl);

        menu.appendChild(buildMenuItem(ICONS.next, 'Играть следующим', () => playNextInQueue(track, meta)));
        menu.appendChild(buildMenuItem(ICONS.end, 'Добавить в конец очереди', () => playLastInQueue(track, meta)));

        const sep1 = document.createElement('div');
        sep1.className = 'tm-menu-sep';
        menu.appendChild(sep1);

        menu.appendChild(buildMenuItem(ICONS.similar, 'Похожие треки', () => playSimilar(track)));
        menu.appendChild(buildMenuItem(ICONS.playlist, 'Добавить в плейлист', () => addToPlaylist(track)));
        menu.appendChild(buildMenuItem(ICONS.share, 'Поделиться', () => tmShareTrack(track)));
        menu.appendChild(buildMenuItem(ICONS.download, 'Скачать трек', () => tmDownloadTrack(track)));

        // Переименовать — только автору трека и администратору (rename-track.js; права повторно проверяет сервер)
        if (typeof window.canRenameTrack === 'function' && window.canRenameTrack(track)) {
            const sep2 = document.createElement('div');
            sep2.className = 'tm-menu-sep';
            menu.appendChild(sep2);
            menu.appendChild(buildMenuItem(ICONS.rename, 'Переименовать', () => window.openRenameTrackDialog(track)));
        }

        document.body.appendChild(menu);

        // Позиционирование рядом с кнопкой, с учётом краёв экрана
        const rect = btn.getBoundingClientRect();
        const menuWidth = 240;
        requestAnimationFrame(() => {
            const menuHeight = menu.offsetHeight || 300;
            let left = rect.right - menuWidth;
            let top = rect.bottom + 6;
            if (left < 8) left = 8;
            if (left + menuWidth > window.innerWidth - 8) left = window.innerWidth - menuWidth - 8;
            if (top + menuHeight > window.innerHeight - 8) top = rect.top - menuHeight - 6;
            if (top < 8) top = 8;
            menu.style.left = left + 'px';
            menu.style.top = top + 'px';
            menu.classList.add('tm-open');
        });

        btn.classList.add('tm-active');
        openMenuEl = menu;
        openBtnEl = btn;
    }

    /**
     * Добавляет кнопку "..." на блок трека.
     * @param {HTMLElement} container - элемент, куда добавить кнопку (должен иметь position:relative или получит его автоматически)
     * @param {Object} track - объект трека (id, title, artist, audio, cover, tags...)
     * @param {Object} meta - { play: () => void } — функция запуска трека как при обычном клике
     */
    function attachTrackMenuButton(container, track, meta) {
        if (!container || !track) return null;
        ensureStyles();

        const cs = getComputedStyle(container);
        if (cs.position === 'static') container.style.position = 'relative';

        const btn = document.createElement('button');
        btn.className = 'tm-kebab-btn';
        btn.type = 'button';
        btn.title = 'Ещё';
        btn.innerHTML = KEBAB_SVG;
        btn.addEventListener('click', (e) => openTrackMenu(e, track, meta || {}));
        container.appendChild(btn);
        return btn;
    }

    window.attachTrackMenuButton = attachTrackMenuButton;
    window.openTrackMenu = openTrackMenu;
    window.closeTrackMenu = closeTrackMenu;
})();
