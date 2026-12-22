/* ============================================================================
   Section: personal playlists and track collections
   ============================================================================ */

// ============================================================
//  PLAYLISTS SYSTEM  v2
// ============================================================

// ── API ──────────────────────────────────────────────────────
const PlaylistsAPI = {
    _post: async (action, body) => {
        const r = await fetch('../api/playlists.php?action=' + action, {
            method: 'POST', headers: {'Content-Type':'application/json'},
            body: JSON.stringify(body)
        });
        return r.json();
    },
    getUserPlaylists: (userId)              => PlaylistsAPI._post('get_user_playlists', {user_id: userId}),
    getTracks:        (playlistId)          => PlaylistsAPI._post('get_tracks',         {playlist_id: playlistId}),
    create:           (userId, name, cover) => PlaylistsAPI._post('create',             {user_id: userId, name, cover}),
    rename:           (userId, id, name)    => PlaylistsAPI._post('rename',             {user_id: userId, playlist_id: id, name}),
    setCover:         (userId, id, cover)   => PlaylistsAPI._post('set_cover',          {user_id: userId, playlist_id: id, cover}),
    delete:           (userId, id)          => PlaylistsAPI._post('delete',             {user_id: userId, playlist_id: id}),
    addTrack:         (userId, ids, tid)    => PlaylistsAPI._post('add_track',          {user_id: userId, playlist_ids: ids, track_id: tid}),
    removeTrack:      (userId, pid, tid)    => PlaylistsAPI._post('remove_track',       {user_id: userId, playlist_id: pid, track_id: tid}),
    getTrackPlaylists:(userId, tid)         => PlaylistsAPI._post('get_track_playlists',{user_id: userId, track_id: tid}),
    // Шаринг плейлистов
    share:            (userId, id, shared)  => PlaylistsAPI._post('share',              {user_id: userId, playlist_id: id, shared: !!shared}),
    getShared:        (userId, limit)       => PlaylistsAPI._post('get_shared_playlists',{user_id: userId, limit: limit || 12}),
    toggleLike:       (userId, id)          => PlaylistsAPI._post('toggle_like',        {user_id: userId, playlist_id: id}),
    getLiked:         (userId)              => PlaylistsAPI._post('get_liked_playlists',{user_id: userId}),
};

// ── ХРАНИЛИЩЕ ────────────────────────────────────────────────
let _playlists = [];            // кеш для текущего юзера
let _detailPlaylistId = null;
let _detailTracks = [];
let _detailReadOnly = false;    // true — открыт чужой (опубликованный) плейлист: без редактирования
let _createCoverBase64 = null;  // base64 выбранной обложки при создании

// ── ЗАГРУЗКА И ОТОБРАЖЕНИЕ ПЛЕЙЛИСТОВ ────────────────────────
async function loadProfilePlaylists(currentUser) {
    const grid = document.getElementById('pp-playlists-grid');
    if (!grid) return;

    try {
        const res = await PlaylistsAPI.getUserPlaylists(currentUser.id);
        _playlists = res.playlists || [];
        renderPlaylistsGrid(_playlists, currentUser);
    } catch(e) {
    }
}

function renderPlaylistsGrid(playlists, currentUser) {
    const grid = document.getElementById('pp-playlists-grid');
    if (!grid) return;
    grid.innerHTML = '';

    // Заблокированный плейлист всегда в конце (перед кнопкой "+")
    const sorted = [
        ...playlists.filter(p => !p.is_dislike),
        ...playlists.filter(p => p.is_dislike),
    ];

    sorted.forEach(pl => {
        const card = document.createElement('div');
        card.className = 'pp-playlist-card';

        const hascover = !!pl.cover;
        const coverStyle = hascover
            ? `background-image:url('${pl.cover}')`
            : '';
        const coverClass = hascover ? 'pp-playlist-cover' : 'pp-playlist-cover pp-playlist-cover-default';

        const isLocked = pl.is_favorite || pl.is_dislike;
        const shareTitle = pl.is_shared ? 'Убрать из общего доступа' : 'Поделиться со всеми на сайте';
        const shareBtnHtml = !isLocked ? `
                <button class="pp-pl-action-btn pp-pl-share-btn${pl.is_shared ? ' sp-on' : ''}" title="${shareTitle}"
                    onclick="event.stopPropagation();toggleSharePlaylist(${pl.id})">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
                </button>` : '';
        const editBtns = !isLocked ? `
            <div class="pp-playlist-edit-btns">
                <button class="pp-pl-action-btn" title="Переименовать"
                    onclick="event.stopPropagation();openRenamePlaylist(${pl.id},'${pl.name.replace(/'/g,"\\'")}')">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                </button>
                <button class="pp-pl-action-btn" title="Удалить"
                    onclick="event.stopPropagation();confirmDeletePlaylist(${pl.id},'${pl.name.replace(/'/g,"\\'")}')">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
                </button>
            </div>` : '';

        const iconSvg = pl.is_favorite
            ? `<svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`
            : pl.is_dislike
            ? `<svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M15 3H6c-.83 0-1.54.5-1.84 1.22l-3.02 7.05c-.09.23-.14.47-.14.73v2c0 1.1.9 2 2 2h6.31l-.95 4.57-.03.32c0 .41.17.79.44 1.06L9.83 23l6.59-6.59c.36-.36.58-.86.58-1.41V5c0-1.1-.9-2-2-2zm4 0v12h4V3h-4z"/></svg>`
            : `<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`;

        const count = pl.track_count;
        let countStr = `${count} ${count===1?'трек':count>=2&&count<=4?'трека':'треков'}`;
        if (pl.is_shared) countStr += ` · ♥ ${pl.like_count || 0}`;

        const playBtn = pl.is_dislike ? '' : `
                    <button class="pp-playlist-play-btn" title="Слушать"
                        onclick="event.stopPropagation();playPlaylistAll(${pl.id})">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                    </button>`;

        card.innerHTML = `
            <div class="${coverClass}" style="${coverStyle}">
                ${!hascover ? `<div class="pp-playlist-icon-wrap">${iconSvg}</div>` : ''}
                ${pl.is_shared ? `<div class="sp-shared-badge" title="Плейлист опубликован — его видят все на сайте">🌐 Опубликован</div>` : ''}
                ${shareBtnHtml}
                <div class="pp-playlist-hover-overlay">
                    ${playBtn}
                    ${editBtns}
                </div>
            </div>
            <div class="pp-playlist-name">${pl.name}</div>
            <div class="pp-playlist-count">${countStr}</div>
        `;
        card.addEventListener('click', () => openPlaylistDetail(pl.id));
        grid.appendChild(card);
    });

    // Кнопка создать
    const addCard = document.createElement('div');
    addCard.className = 'pp-playlist-card pp-playlist-add';
    addCard.innerHTML = `
        <div class="pp-playlist-cover" style="background:none">
            <div class="pp-playlist-icon-wrap pp-playlist-add-icon">+</div>
            <div class="pp-playlist-hover-overlay" style="display:none"></div>
        </div>
        <div class="pp-playlist-name" style="opacity:.4">Новый плейлист</div>
        <div class="pp-playlist-count">&nbsp;</div>
    `;
    addCard.addEventListener('click', () => openCreatePlaylistModal(currentUser.id));
    grid.appendChild(addCard);
}

// ── СОЗДАНИЕ ПЛЕЙЛИСТА ────────────────────────────────────────
let _createForUserId = null;

function openCreatePlaylistModal(userId) {
    _createForUserId = userId;
    _createCoverBase64 = null;

    const modal = document.getElementById('playlist-create-modal');
    if (!modal) return;
    const inp = document.getElementById('pl-create-name-input');
    if (inp) inp.value = '';
    const preview = document.getElementById('pl-cover-preview-img');
    if (preview) {
        preview.style.backgroundImage = '';
        preview.innerHTML = `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`;
    }

    modal.style.display = 'flex';
    requestAnimationFrame(() => modal.classList.add('pl-cmodal-open'));
    if (inp) setTimeout(() => inp.focus(), 200);
}

function closeCreatePlaylistModal() {
    const modal = document.getElementById('playlist-create-modal');
    if (!modal) return;
    modal.classList.remove('pl-cmodal-open');
    setTimeout(() => { modal.style.display = 'none'; }, 280);
}

function handleCreateCoverSelect(input) {
    const file = input.files[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
        showPlayNotification('Файл слишком большой', 'Максимум 3 МБ', 'warning');
        return;
    }
    const reader = new FileReader();
    reader.onload = ev => {
        _createCoverBase64 = ev.target.result;
        const preview = document.getElementById('pl-cover-preview-img');
        if (preview) {
            preview.style.backgroundImage = `url('${_createCoverBase64}')`;
            preview.style.backgroundPosition = '50% 50%';
            preview.setAttribute('data-pos-x', 50);
            preview.setAttribute('data-pos-y', 50);
            preview.innerHTML = '';
            preview.classList.add('has-image');
            if (typeof initPreviewDrag === 'function') initPreviewDrag(preview, null);
        }
    };
    reader.readAsDataURL(file);
}

async function submitCreatePlaylist() {
    const inp = document.getElementById('pl-create-name-input');
    const name = inp?.value.trim();
    if (!name) { inp?.focus(); return; }
    if (!_createForUserId) return;

    let coverUrl = null;
    if (_createCoverBase64) {
        // Загружаем обложку на сервер
        try {
            const blob = await fetch(_createCoverBase64).then(r => r.blob());
            const ext  = blob.type.split('/')[1] || 'jpg';
            const fname = `playlist_${Date.now()}.${ext}`;
            const fd = new FormData();
            fd.append('file', blob, fname);
            fd.append('path', `images/arts/${fname}`);
            const up = await fetch('../api/upload_file.php', {method:'POST', body: fd});
            const upRes = await up.json();
            if (upRes.success) coverUrl = upRes.path;
        } catch(e) { console.warn('Cover upload failed:', e); }
    }

    const res = await PlaylistsAPI.create(_createForUserId, name, coverUrl);
    if (res.success) {
        closeCreatePlaylistModal();
        const user = getCurrentUser();
        if (user) loadProfilePlaylists(user);
        showPlayNotification('Плейлист создан', name, 'success');
    }
}

// ── ПЕРЕИМЕНОВАНИЕ ────────────────────────────────────────────
let _renamePlaylistId = null;

function openRenamePlaylist(id, currentName) {
    _renamePlaylistId = id;
    const modal = document.getElementById('playlist-rename-modal');
    const inp   = document.getElementById('pl-rename-input');
    if (!modal || !inp) { 
        // fallback на prompt если модалки нет
        const n = prompt('Новое название:', currentName);
        if (n && n.trim() && n.trim() !== currentName) {
            const user = getCurrentUser();
            PlaylistsAPI.rename(user.id, id, n.trim()).then(() => loadProfilePlaylists(user));
        }
        return;
    }
    inp.value = currentName;
    modal.classList.add('pl-rmodal-open');
    setTimeout(() => inp.focus(), 50);
}

function closeRenameModal() {
    document.getElementById('playlist-rename-modal')?.classList.remove('pl-rmodal-open');
}

async function submitRenamePlaylist() {
    const inp  = document.getElementById('pl-rename-input');
    const name = inp?.value.trim();
    if (!name || !_renamePlaylistId) return;
    const user = getCurrentUser();
    if (!user) return;
    await PlaylistsAPI.rename(user.id, _renamePlaylistId, name);
    closeRenameModal();
    loadProfilePlaylists(user);
    // Обновляем заголовок если открыт детальный вид этого плейлиста
    if (_detailPlaylistId === _renamePlaylistId) {
        const el = document.getElementById('pl-detail-name-el');
        if (el) el.textContent = name;
    }
}

// ── УДАЛЕНИЕ ──────────────────────────────────────────────────
async function confirmDeletePlaylist(id, name) {
    const ok = await showConfirmDialog({
        title: 'Удалить плейлист?',
        message: `«${name}» будет удалён без возможности восстановления.`,
        confirmText: 'Удалить'
    });
    if (!ok) return;
    const user = getCurrentUser();
    if (!user) return;
    await PlaylistsAPI.delete(user.id, id);
    loadProfilePlaylists(user);
    if (_detailPlaylistId === id) closePlaylistDetail();
}

// ── ДЕТАЛЬНЫЙ ВИД ПЛЕЙЛИСТА ──────────────────────────────────
// sharedPl — объект чужого опубликованного плейлиста (из блока на главной / «Понравившиеся»).
// Тогда страница открывается в режиме «только чтение»: без смены обложки и удаления треков.
async function openPlaylistDetail(playlistId, sharedPl) {
    _detailPlaylistId = playlistId;
    _detailReadOnly = !!sharedPl;
    const page = document.getElementById('playlist-detail-page');
    if (!page) return;

    // Находим плейлист в кеше
    const pl = sharedPl || _playlists.find(p => p.id === playlistId) || {name:'Плейлист', cover:null, is_favorite:false};

    // Hero
    const nameEl  = document.getElementById('pl-detail-name-el');
    const coverEl = document.getElementById('pl-detail-cover-el');
    const bgEl    = document.getElementById('pl-detail-bg-el');
    const labelEl = document.getElementById('pl-detail-label-el');
    const editBtn = document.getElementById('pl-detail-cover-edit-btn');

    if (nameEl)  nameEl.textContent  = pl.name;
    if (labelEl) labelEl.textContent = pl.is_favorite ? '❤ ЛЮБИМЫЕ' : pl.is_dislike ? '🚫 ЗАБЛОКИРОВАННЫЕ' : '🎵 ПЛЕЙЛИСТ';
    if (coverEl) {
        coverEl.style.backgroundImage = pl.cover ? `url('${pl.cover}')` : '';
        if (!pl.cover) {
            coverEl.innerHTML = `<div style="color:var(--accent-primary);opacity:.6">
                <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
                    <path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>
                </svg></div>`;
        } else {
            coverEl.innerHTML = '';
        }
    }
    if (bgEl) bgEl.style.backgroundImage = pl.cover ? `url('${pl.cover}')` : '';
    if (editBtn) editBtn.style.display = (pl.is_favorite || pl.is_dislike || _detailReadOnly) ? 'none' : 'flex';

    // Кнопки «Поделиться» / «Нравится», автор и метка «Выбор авторов сайта»
    if (typeof updateDetailSharingUI === 'function') updateDetailSharingUI(pl);

    // Кнопка "СЛУШАТЬ" скрыта для плейлиста заблокированных
    const playBtn = document.querySelector('.pl-detail-play-btn');
    if (playBtn) playBtn.style.display = pl.is_dislike ? 'none' : '';

    // Список треков — заглушка
    renderDetailTracks([]);
    const list = document.getElementById('pl-detail-tracks-list');
    if (list) list.innerHTML = `<div class="pl-detail-empty"><div class="pl-detail-empty-icon">🎵</div>Загрузка...</div>`;

    // Открываем страницу
    const scrollY = window.scrollY;
    sessionStorage.setItem('playlistDetailScrollY', scrollY);
    document.body.style.position = 'fixed';
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = '100%';
    page.style.removeProperty('opacity');
    page.style.display = 'block';
    // Поднимаем страницу выше навбара (z-index 1000), как у деталей альбома
    page.style.zIndex = (typeof nextAdpZIndex === 'function') ? nextAdpZIndex() : '2001';
    setTimeout(() => {
        page.classList.add('pl-detail-open');
        if (typeof updateBottomMenuVisibility === 'function') updateBottomMenuVisibility();
        if (typeof updateProfileCoverTheme === 'function') updateProfileCoverTheme();
    }, 16);

    // Грузим треки
    try {
        const res = await PlaylistsAPI.getTracks(playlistId);
        _detailTracks = res.tracks || [];
        renderDetailTracks(_detailTracks);

        const countEl = document.getElementById('pl-detail-count-el');
        if (countEl) {
            const c = _detailTracks.length;
            countEl.textContent = `${c} ${c===1?'трек':c>=2&&c<=4?'трека':'треков'}`;
        }
    } catch(e) { console.error('openPlaylistDetail:', e); }
}

function renderDetailTracks(tracks) {
    const list = document.getElementById('pl-detail-tracks-list');
    if (!list) return;
    list.innerHTML = '';

    if (!tracks.length) {
        list.innerHTML = `<div class="pl-detail-empty">
            <div class="pl-detail-empty-icon">🎵</div>
            ${_detailReadOnly ? 'Плейлист пуст' : 'Плейлист пуст — добавь треки кнопкой <strong>+</strong> в плеере'}
        </div>`;
        return;
    }

    tracks.forEach((track, i) => {
        const row = document.createElement('div');
        row.className = 'pl-track-row';
        row.dataset.trackId = track.id;
        MusicAwards.mark(row, 'track', track.id);
        row.innerHTML = `
            <div class="pl-track-num-wrap">
                <span class="pl-track-num">${i+1}</span>
                <svg class="pl-track-eq" viewBox="0 0 16 16" fill="var(--accent-primary)">
                    <rect x="1" y="6" width="2" height="8" rx="1"><animate attributeName="height" values="8;4;8" dur=".9s" repeatCount="indefinite"/><animate attributeName="y" values="6;8;6" dur=".9s" repeatCount="indefinite"/></rect>
                    <rect x="5" y="4" width="2" height="10" rx="1"><animate attributeName="height" values="10;5;10" dur=".7s" repeatCount="indefinite"/><animate attributeName="y" values="4;7;4" dur=".7s" repeatCount="indefinite"/></rect>
                    <rect x="9" y="7" width="2" height="7" rx="1"><animate attributeName="height" values="7;3;7" dur="1.1s" repeatCount="indefinite"/><animate attributeName="y" values="7;9;7" dur="1.1s" repeatCount="indefinite"/></rect>
                    <rect x="13" y="5" width="2" height="9" rx="1"><animate attributeName="height" values="9;4;9" dur=".8s" repeatCount="indefinite"/><animate attributeName="y" values="5;8;5" dur=".8s" repeatCount="indefinite"/></rect>
                </svg>
            </div>
            <div class="pl-track-main">
                <div class="pl-track-cover" style="background-image:url('${track.cover||'images/logo.png'}')"></div>
                <div class="pl-track-info">
                    <div class="pl-track-title">${track.title}</div>
                    <div class="pl-track-artist">${track.artist}</div>
                </div>
            </div>
            <div class="pl-track-dur">${formatDuration(track.duration)}</div>
            ${_detailReadOnly ? '<span></span>' : `<button class="pl-track-remove" title="Убрать" onclick="event.stopPropagation();removeFromDetail(${_detailPlaylistId},${track.id},this)">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>`}
        `;
        if (typeof enrichArtistEl === 'function') {
            enrichArtistEl(row.querySelector('.pl-track-artist'), track.id, track.artist);
        }
        row.addEventListener('click', e => {
            if (e.target.closest('.pl-track-remove')) return;
            // Индекс считаем динамически по текущей позиции строки в списке,
            // а не берём "замороженный" i из замыкания — иначе после удаления
            // трека (без полного ре-рендера) индексы всех строк ниже сдвигаются
            // и клик воспроизводит не тот трек.
            const idx = Array.prototype.indexOf.call(list.children, row);
            playPlaylistFromIndex(idx);
        });
        row.style.position = 'relative';
        if (typeof attachTrackMenuButton === 'function') {
            attachTrackMenuButton(row, track, {
                play: () => playPlaylistFromIndex(Array.prototype.indexOf.call(list.children, row))
            });
        }
        list.appendChild(row);
    });
}

function closePlaylistDetail() {
    const page = document.getElementById('playlist-detail-page');
    if (!page) return;
    page.classList.remove('pl-detail-open');
    if (typeof updateBottomMenuVisibility === 'function') updateBottomMenuVisibility();
    if (typeof updateProfileCoverTheme === 'function') updateProfileCoverTheme();
    const savedY = parseInt(sessionStorage.getItem('playlistDetailScrollY') || '0', 10);
    setTimeout(() => {
        page.style.display = 'none';
        page.style.zIndex = '';  // сброс z-index
        document.body.style.position = '';
        document.body.style.top = '';
        document.body.style.width = '';
        window.scrollTo({top: savedY, behavior: 'instant'});
    }, 320);
    _detailPlaylistId = null;
}

async function removeFromDetail(playlistId, trackId, btn) {
    const user = getCurrentUser();
    if (!user) return;

    // Определяем, является ли плейлист "заблокированными"
    const pl = _playlists.find(p => p.id === playlistId);
    const isDislikePl = pl?.is_dislike;

    await PlaylistsAPI.removeTrack(user.id, playlistId, trackId);

    // Если удаляем из плейлиста заблокированных — снимаем дизлайк
    if (isDislikePl) {
        const track = _detailTracks.find(t => t.id === trackId);
        if (track?.audio && typeof DislikeManager !== 'undefined') {
            await DislikeManager.removeByAudio(track.audio);
        }
    }

    const row = btn.closest('.pl-track-row');
    if (row) {
        row.style.opacity = '0';
        row.style.transform = 'translateX(10px)';
        row.style.transition = 'opacity .2s, transform .2s';
        setTimeout(() => {
            row.remove();
            _detailTracks = _detailTracks.filter(t => t.id !== trackId);
            // На всякий случай пересчитываем номера позиций (1, 2, 3…),
            // раз состав списка изменился без полного ре-рендера
            document.querySelectorAll('#pl-detail-tracks-list .pl-track-row .pl-track-num')
                .forEach((el, idx) => { el.textContent = idx + 1; });
            const countEl = document.getElementById('pl-detail-count-el');
            if (countEl) {
                const c = _detailTracks.length;
                countEl.textContent = `${c} ${c===1?'трек':c>=2&&c<=4?'трека':'треков'}`;
            }
            if (!_detailTracks.length) renderDetailTracks([]);
        }, 220);
    }
    loadProfilePlaylists(user);
}

// Обложка плейлиста в детальном виде
function triggerDetailCoverEdit() {
    const inp = document.getElementById('pl-detail-cover-input');
    if (inp) inp.click();
}

async function handleDetailCoverSelect(input) {
    const file = input.files[0];
    if (!file || !_detailPlaylistId) return;
    if (file.size > 3 * 1024 * 1024) {
        showPlayNotification('Файл слишком большой', 'Максимум 3 МБ', 'warning');
        return;
    }
    const user = getCurrentUser();
    if (!user) return;

    try {
        const ext   = file.name.split('.').pop() || 'jpg';
        const fname = `playlist_${Date.now()}.${ext}`;
        const fd = new FormData();
        fd.append('file', file, fname);
        fd.append('path', `images/arts/${fname}`);
        const up = await fetch('../api/upload_file.php', {method:'POST', body: fd});
        const upRes = await up.json();
        if (!upRes.success) throw new Error(upRes.error);

        await PlaylistsAPI.setCover(user.id, _detailPlaylistId, upRes.path);

        // Обновляем UI
        const coverEl = document.getElementById('pl-detail-cover-el');
        const bgEl    = document.getElementById('pl-detail-bg-el');
        if (coverEl) {
            coverEl.style.backgroundImage = `url('${upRes.path}')`;
            coverEl.style.backgroundPosition = '50% 50%';
            coverEl.setAttribute('data-pos-x', 50);
            coverEl.setAttribute('data-pos-y', 50);
            coverEl.innerHTML = '';
            coverEl.classList.add('has-image');
            if (typeof initPreviewDrag === 'function') initPreviewDrag(coverEl, null);
        }
        if (bgEl)    bgEl.style.backgroundImage = `url('${upRes.path}')`;

        loadProfilePlaylists(user);
        showPlayNotification('Обложка обновлена', '', 'success');
    } catch(e) {
        showPlayNotification('Ошибка загрузки', e.message, 'error');
    }
}

// Подсвечивает текущий трек в открытой странице деталей плейлиста —
// вызывается централизованно из playTrackWithContext при КАЖДОЙ смене
// трека в контексте 'user-playlist' (клик, skip, авто-переход по 'ended'),
// а не только при ручном клике по треку.
function highlightCurrentTrackInPlaylist(trackId) {
    document.querySelectorAll('#pl-detail-tracks-list .pl-track-row').forEach(r => {
        r.classList.toggle('pl-track-playing', String(r.dataset.trackId) === String(trackId));
    });
}

// ── ВОСПРОИЗВЕДЕНИЕ ───────────────────────────────────────────
async function playPlaylistAll(playlistId) {
    const pl = _playlists.find(p => p.id === playlistId);
    if (!pl) return;
    let tracks = _detailPlaylistId === playlistId ? _detailTracks : null;
    if (!tracks) {
        const res = await PlaylistsAPI.getTracks(playlistId);
        tracks = res.tracks || [];
    }
    if (!tracks.length) { showPlayNotification('Плейлист пуст', '', 'warning'); return; }
    playPlaylistFromIndex(0, tracks);
}

function playPlaylistFromIndex(idx, tracks) {
    const list = tracks || _detailTracks;
    if (!list.length) return;

    // Плейлисты играют в отдельном контексте 'user-playlist' (не 'tagged-playlist',
    // который зарезервирован за "умной волной") — поэтому playTrackWithContext
    // сам корректно деактивирует волну при запуске плейлиста, без хаков здесь.
    currentTrackList = list.map(t => ({
        id: t.id, title: t.title, audio: t.audio,
        artist: t.artist, cover: t.cover, duration: t.duration,
        album_id: t.album_id,
    }));

    // Трек, который реально выбрал пользователь — фиксируем ДО initShuffleQueue,
    // потому что initShuffleQueue переопределяет currentTrackList = shuffleQueue.
    // Если брать currentTrackList[idx] ПОСЛЕ этого вызова, idx будет указывать
    // не на исходный плейлист, а на перемешанную очередь — и играть будет
    // случайный трек вместо того, на который кликнули.
    const clickedTrack = currentTrackList[idx];

    // Если шафл активен — переинициализируем очередь с новым плейлистом,
    // иначе старый shuffleQueue будет брать треки из предыдущего контекста
    if (typeof isShuffleActive !== 'undefined' && isShuffleActive &&
        typeof initShuffleQueue === 'function') {
        initShuffleQueue(clickedTrack);
    }

    if (typeof playTrackFromUserPlaylist === 'function') {
        playTrackFromUserPlaylist(clickedTrack, idx);
    }
    // Подсветка теперь выставляется централизованно внутри playTrackWithContext
    // (см. highlightCurrentTrackInPlaylist) — так она обновляется и при
    // ручном клике, и при skip/автопереходе на следующий трек.
}

// ── ПОПАП "ДОБАВИТЬ В ПЛЕЙЛИСТ" ──────────────────────────────
// _atpTrackOverride позволяет открыть попап для ПРОИЗВОЛЬНОГО трека
// (например, из меню "..." на карточке трека), а не только для того,
// что сейчас играет. Сбрасывается при закрытии попапа — тогда кнопка
// в плеере снова работает с currentTrackData, как раньше.
let _atpTrackOverride = null;

async function openAddToPlaylistPopup(track = null) {
    const user = getCurrentUser();
    if (!user) { showPlayNotification('Войдите в аккаунт', '', 'warning'); navigateTo('login'); return; }

    _atpTrackOverride = track || null;
    const targetId = _atpTrackOverride ? _atpTrackOverride.id : currentTrackData?.trackId;
    if (!targetId) { showPlayNotification('Нет активного трека', '', 'warning'); return; }

    const popup = document.getElementById('add-to-playlist-popup');
    if (!popup) return;
    popup.style.display = 'block';
    requestAnimationFrame(() => popup.classList.add('atp-open'));

    const list = document.getElementById('atp-list');
    list.innerHTML = `<div style="padding:16px;text-align:center;opacity:.4;font-size:13px">Загрузка...</div>`;

    // Получаем плейлисты + какие содержат трек — одним запросом
    const [plRes, trackPlRes] = await Promise.all([
        PlaylistsAPI.getUserPlaylists(user.id),
        PlaylistsAPI.getTrackPlaylists(user.id, targetId),
    ]);

    // Обновляем кеш
    _playlists = plRes.playlists || [];

    // Карта "какие плейлисты содержат этот трек"
    const trackPlMap = {};
    (trackPlRes.playlists || []).forEach(p => { trackPlMap[p.id] = p.has_track; });

    list.innerHTML = '';

    _playlists.forEach(pl => {
        // Заблокированный плейлист нельзя выбирать для добавления треков
        if (pl.is_dislike) return;

        const hasTrack = !!trackPlMap[pl.id];
        const item = document.createElement('div');
        item.className = 'atp-item' + (hasTrack ? ' atp-checked' : '');
        item.dataset.plId = pl.id;
        item.dataset.checked = hasTrack ? '1' : '0';

        const coverStyle = pl.cover
            ? `background-image:url('${pl.cover}');background-size:cover;background-color:transparent;`
            : '';
        const iconContent = pl.cover ? '' : (pl.is_favorite ? '❤️' : pl.is_dislike ? '🚫' : '🎵');

        item.innerHTML = `
            <div class="atp-checkbox-wrap">
                <svg class="atp-checkmark" viewBox="0 0 12 12">
                    <polyline points="2 6 5 9 10 3"/>
                </svg>
            </div>
            <div class="atp-pl-icon" style="${coverStyle}">${iconContent}</div>
            <span class="atp-pl-name">${pl.name}</span>
            <span class="atp-pl-count">${pl.track_count}</span>
        `;
        item.addEventListener('click', () => {
            const checked = item.dataset.checked === '1';
            item.dataset.checked = checked ? '0' : '1';
            item.classList.toggle('atp-checked', !checked);
        });
        list.appendChild(item);
    });
}

function closeAddToPlaylistPopup() {
    const popup = document.getElementById('add-to-playlist-popup');
    if (!popup) return;
    popup.classList.remove('atp-open');
    setTimeout(() => { popup.style.display = 'none'; }, 230);
    _atpTrackOverride = null;
}

async function saveAddToPlaylist() {
    const user = getCurrentUser();
    const targetId = _atpTrackOverride ? _atpTrackOverride.id : currentTrackData?.trackId;
    if (!user || !targetId) return;

    const items = document.querySelectorAll('.atp-item');
    const toAdd = [], toRemove = [];

    items.forEach(item => {
        const id = parseInt(item.dataset.plId);
        const checked = item.dataset.checked === '1';
        // Смотрим было ли изначально
        const wasChecked = item.classList.contains('atp-checked') !== (checked); // инвертировали?
        // Проще: просто берём текущее состояние и пересохраняем всё нужное
        if (checked) toAdd.push(id);
    });

    if (toAdd.length) {
        await PlaylistsAPI.addTrack(user.id, toAdd, targetId);
    }

    closeAddToPlaylistPopup();
    showPlayNotification('Сохранено', `Добавлено в ${toAdd.length} плейлист${toAdd.length===1?'':'ов'}`, 'success');

    // Обновляем кеш
    const res = await PlaylistsAPI.getUserPlaylists(user.id);
    _playlists = res.playlists || [];
    const grid = document.getElementById('pp-playlists-grid');
    if (grid) renderPlaylistsGrid(_playlists, user);
}

// Закрываем попап при клике вне
document.addEventListener('click', e => {
    const popup = document.getElementById('add-to-playlist-popup');
    if (popup?.classList.contains('atp-open') &&
        !e.target.closest('#add-to-playlist-popup') &&
        !e.target.closest('#addToPlaylistButton')) {
        closeAddToPlaylistPopup();
    }
});

// Enter в полях
document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
        closeCreatePlaylistModal();
        closeRenameModal();
        closeAddToPlaylistPopup();
    }
    if (e.key === 'Enter') {
        const createModal = document.getElementById('playlist-create-modal');
        if (createModal?.classList.contains('pl-cmodal-open')) submitCreatePlaylist();
        const renameModal = document.getElementById('playlist-rename-modal');
        if (renameModal?.classList.contains('pl-rmodal-open')) submitRenamePlaylist();
    }
});

/* ============================================================================
   Section: shared playlists and likes
   ============================================================================ */

// ============================================================
//  SHARED PLAYLISTS — публикация плейлистов, лайки, блоки на
//  главной («Плейлисты от пользователей») и в профиле
//  («Понравившиеся плейлисты»), метка «Выбор авторов сайта».
//
//  Зависит от playlists.js (PlaylistsAPI, openPlaylistDetail,
//  playPlaylistFromIndex, _playlists, _detailReadOnly) и utils.js.
// ============================================================

// Канонические объекты опубликованных плейлистов по id — чтобы лайк,
// поставленный в одном месте, одинаково отражался во всех блоках.
const _spCache = {};

// ── ВСПОМОГАТЕЛЬНОЕ ──────────────────────────────────────────
function _spEsc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

// Безопасно выставляет фон-картинку (без подстановки строки в HTML)
function _spSetBg(el, url) {
    if (!el || !url) return;
    el.style.backgroundImage = 'url("' + String(url).replace(/["'()\\\n\r]/g, '') + '")';
}

function _spTracksWord(n) {
    return `${n} ${n === 1 ? 'трек' : n >= 2 && n <= 4 ? 'трека' : 'треков'}`;
}

const _SP_HEART = (filled) =>
    `<svg width="14" height="14" viewBox="0 0 24 24" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z"/></svg>`;

function _spNeedLogin() {
    if (typeof showPlayNotification === 'function') showPlayNotification('Войдите в аккаунт', '', 'warning');
    if (typeof navigateTo === 'function') navigateTo('login');
}

// ── КАРТОЧКА ОПУБЛИКОВАННОГО ПЛЕЙЛИСТА ───────────────────────
function buildSharedPlaylistCard(pl) {
    _spCache[pl.id] = pl;
    const me = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
    const isOwn = !!(me && me.id === pl.user_id);

    const card = document.createElement('div');
    card.className = 'pp-playlist-card sp-card' + (pl.is_staff_pick ? ' sp-card--staff' : '');
    card.dataset.plId = pl.id;

    const hasCover = !!pl.cover;
    const likeInner = `${_SP_HEART(pl.liked_by_me)}<span class="sp-like-count">${pl.like_count}</span>`;
    const likeEl = isOwn
        // Свой плейлист лайкнуть нельзя — показываем просто счётчик
        ? `<span class="sp-like-btn sp-like-static" data-pl-id="${pl.id}" title="Лайки вашего плейлиста">${likeInner}</span>`
        : `<button class="sp-like-btn${pl.liked_by_me ? ' sp-liked' : ''}" data-pl-id="${pl.id}" title="Нравится">${likeInner}</button>`;

    card.innerHTML = `
        <div class="pp-playlist-cover${hasCover ? '' : ' pp-playlist-cover-default'}">
            ${hasCover ? '' : `<div class="pp-playlist-icon-wrap"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg></div>`}
            ${pl.is_staff_pick ? `<div class="sp-staff-badge" title="Выбор авторов сайта">★ Выбор авторов сайта</div>` : ''}
            <div class="pp-playlist-hover-overlay">
                <button class="pp-playlist-play-btn sp-play-btn" title="Слушать">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                </button>
            </div>
        </div>
        <div class="pp-playlist-name" title="${_spEsc(pl.name)}">${_spEsc(pl.name)}</div>
        <div class="sp-card-author" title="Автор: ${_spEsc(pl.author.username)}">
            <span class="sp-author-avatar"></span>
            <span class="sp-author-name">${_spEsc(pl.author.username)}</span>
        </div>
        <div class="sp-card-footer">
            <span class="pp-playlist-count">${_spTracksWord(pl.track_count)}</span>
            ${likeEl}
        </div>
    `;

    _spSetBg(card.querySelector('.pp-playlist-cover'), pl.cover);
    _spSetBg(card.querySelector('.sp-author-avatar'), pl.author.avatar);

    card.addEventListener('click', () => openSharedPlaylist(_spCache[pl.id] || pl));
    card.querySelector('.sp-play-btn').addEventListener('click', e => {
        e.stopPropagation();
        playSharedPlaylist(pl.id);
    });
    card.querySelector('.sp-card-author').addEventListener('click', e => {
        e.stopPropagation();
        if (typeof openUserProfile === 'function') openUserProfile(pl.author.id);
    });
    const likeBtn = card.querySelector('button.sp-like-btn');
    if (likeBtn) likeBtn.addEventListener('click', e => toggleSharedPlaylistLike(pl.id, e));

    return card;
}

// ── ГЛАВНАЯ: «ПЛЕЙЛИСТЫ ОТ ПОЛЬЗОВАТЕЛЕЙ» ────────────────────
async function loadSharedPlaylists() {
    const container = document.getElementById('shared-playlists-container');
    if (!container) return;

    try {
        const me = getCurrentUser();
        const res = await PlaylistsAPI.getShared(me ? me.id : 0, 12);
        if (!res.success) throw new Error(res.error || 'error');
        const list = res.playlists || [];

        container.innerHTML = '';
        if (!list.length) {
            container.innerHTML = `<div class="no-data sp-empty">Пока никто не поделился плейлистом.<br>
                Открой свой плейлист в профиле и нажми «Поделиться со всеми на сайте» — он появится здесь.</div>`;
            return;
        }
        list.forEach(pl => container.appendChild(buildSharedPlaylistCard(pl)));
    } catch (e) {
        container.innerHTML = '<div class="no-data sp-empty">Не удалось загрузить плейлисты пользователей</div>';
    }
}

// ── ПРОФИЛЬ → ПОНРАВИВШИЕСЯ → ПЛЕЙЛИСТЫ ──────────────────────
async function loadProfileLikedPlaylists(currentUser) {
    const grid  = document.getElementById('pp-liked-playlists-grid');
    const empty = document.getElementById('pp-no-liked-playlists');
    if (!grid || !currentUser) return;

    let list = [];
    try {
        const res = await PlaylistsAPI.getLiked(currentUser.id);
        list = res.playlists || [];
    } catch (e) { list = []; }

    grid.querySelectorAll('.sp-card').forEach(el => el.remove());
    if (!list.length) {
        if (empty) empty.style.display = 'block';
        return;
    }
    if (empty) empty.style.display = 'none';
    list.forEach(pl => grid.appendChild(buildSharedPlaylistCard(pl)));
}

// ── ОТКРЫТИЕ / ВОСПРОИЗВЕДЕНИЕ ───────────────────────────────
function openSharedPlaylist(pl) {
    // Передаём объект плейлиста: у чужого плейлиста его нет в кеше _playlists
    openPlaylistDetail(pl.id, pl);
}

async function playSharedPlaylist(playlistId) {
    try {
        const res = await PlaylistsAPI.getTracks(playlistId);
        const tracks = res.tracks || [];
        if (!tracks.length) {
            showPlayNotification('Плейлист пуст', '', 'warning');
            return;
        }
        playPlaylistFromIndex(0, tracks);
    } catch (e) {
        showPlayNotification('Не удалось загрузить плейлист', '', 'error');
    }
}

// ── ЛАЙК ─────────────────────────────────────────────────────
function _spRefreshLikeButtons(id) {
    const pl = _spCache[id];
    if (!pl) return;
    document.querySelectorAll(`.sp-like-btn[data-pl-id="${id}"]`).forEach(b => {
        b.classList.toggle('sp-liked', !!pl.liked_by_me);
        const cnt = b.querySelector('.sp-like-count');
        if (cnt) cnt.textContent = pl.like_count;
        const svg = b.querySelector('svg');
        if (svg) svg.setAttribute('fill', pl.liked_by_me ? 'currentColor' : 'none');
    });
}

async function toggleSharedPlaylistLike(playlistId, ev) {
    if (ev) { ev.stopPropagation(); ev.preventDefault(); }
    const me = getCurrentUser();
    if (!me) { _spNeedLogin(); return; }

    const pl = _spCache[playlistId];
    if (!pl) return;
    if (pl.user_id === me.id) return; // свой плейлист лайкнуть нельзя

    // Оптимистичное обновление
    const prevLiked = !!pl.liked_by_me, prevCount = pl.like_count;
    pl.liked_by_me = !prevLiked;
    pl.like_count  = Math.max(0, prevCount + (pl.liked_by_me ? 1 : -1));
    _spRefreshLikeButtons(playlistId);

    try {
        const res = await PlaylistsAPI.toggleLike(me.id, playlistId);
        if (!res.success) throw new Error(res.error || 'error');
        pl.liked_by_me = !!res.liked;
        pl.like_count  = res.like_count;
        _spRefreshLikeButtons(playlistId);
        // Обновляем вкладку «Понравившиеся» в профиле, если она есть на странице
        if (document.getElementById('pp-liked-playlists-grid')) loadProfileLikedPlaylists(me);
    } catch (e) {
        pl.liked_by_me = prevLiked;
        pl.like_count  = prevCount;
        _spRefreshLikeButtons(playlistId);
        showPlayNotification('Не удалось поставить лайк', e.message || '', 'error');
    }
}

// ── ПУБЛИКАЦИЯ СВОЕГО ПЛЕЙЛИСТА ──────────────────────────────
async function toggleSharePlaylist(playlistId) {
    const user = getCurrentUser();
    if (!user) { _spNeedLogin(); return; }
    const pl = _playlists.find(p => p.id === playlistId);
    if (!pl) return;

    const makeShared = !pl.is_shared;

    if (!makeShared) {
        const ok = await showConfirmDialog({
            title: 'Убрать из общего доступа?',
            message: `«${pl.name}» пропадёт из блока «Плейлисты от пользователей» и из понравившихся у других. Лайки сохранятся, если опубликуете плейлист снова.`,
            confirmText: 'Убрать'
        });
        if (!ok) return;
    }

    try {
        const res = await PlaylistsAPI.share(user.id, playlistId, makeShared);
        if (!res.success) throw new Error(res.error || 'error');
        pl.is_shared = !!res.is_shared;

        if (pl.is_shared) {
            showPlayNotification('Плейлист опубликован', 'Теперь его видят все на главной странице', 'success');
        } else {
            showPlayNotification('Плейлист убран из общего доступа', '', 'success');
        }
        loadProfilePlaylists(user);
        updateDetailSharingUI(pl);
        loadSharedPlaylists();
    } catch (e) {
        showPlayNotification('Не получилось', e.message || '', 'error');
    }
}

// ── ДЕТАЛЬНАЯ СТРАНИЦА: кнопки, автор, метка ─────────────────
// Вызывается из openPlaylistDetail (playlists.js) и после смены состояния.
function updateDetailSharingUI(pl) {
    if (!pl) return;
    const me        = getCurrentUser();
    const shareBtn  = document.getElementById('pl-detail-share-btn');
    const likeBtn   = document.getElementById('pl-detail-like-btn');
    const authorEl  = document.getElementById('pl-detail-author-el');
    const labelEl   = document.getElementById('pl-detail-label-el');
    const readOnly  = (typeof _detailReadOnly !== 'undefined') && _detailReadOnly;
    const isSystem  = !!(pl.is_favorite || pl.is_dislike);
    const isOwnView = !!(me && pl.user_id && me.id === pl.user_id);

    // Кнопка «Поделиться со всеми на сайте» — только в своих обычных плейлистах
    if (shareBtn) {
        const show = !readOnly && !isSystem && !!me;
        shareBtn.style.display = show ? '' : 'none';
        if (show) {
            shareBtn.classList.toggle('sp-on', !!pl.is_shared);
            shareBtn.querySelector('span').textContent =
                pl.is_shared ? 'ОПУБЛИКОВАН · УБРАТЬ' : 'ПОДЕЛИТЬСЯ СО ВСЕМИ НА САЙТЕ';
            shareBtn.onclick = () => toggleSharePlaylist(pl.id);
        }
    }

    // Лайк — только на чужих опубликованных плейлистах
    if (likeBtn) {
        const show = readOnly && !isOwnView && !!pl.author;
        likeBtn.style.display = show ? '' : 'none';
        if (show) {
            likeBtn.dataset.plId = pl.id;
            likeBtn.classList.toggle('sp-liked', !!pl.liked_by_me);
            likeBtn.innerHTML = `${_SP_HEART(pl.liked_by_me)}<span class="sp-like-label">НРАВИТСЯ</span><span class="sp-like-count">${pl.like_count}</span>`;
            likeBtn.onclick = e => toggleSharedPlaylistLike(pl.id, e);
        }
    }

    // Автор (для опубликованных плейлистов)
    if (authorEl) {
        if (readOnly && pl.author) {
            authorEl.style.display = '';
            authorEl.innerHTML = `<span class="sp-author-avatar"></span><span>Плейлист от <b>${_spEsc(pl.author.username)}</b></span>`;
            _spSetBg(authorEl.querySelector('.sp-author-avatar'), pl.author.avatar);
            authorEl.onclick = () => {
                if (typeof closePlaylistDetail === 'function') closePlaylistDetail();
                setTimeout(() => { if (typeof openUserProfile === 'function') openUserProfile(pl.author.id); }, 340);
            };
        } else {
            authorEl.style.display = 'none';
            authorEl.onclick = null;
        }
    }

    // Метка «Выбор авторов сайта» / «Плейлист пользователя»
    if (labelEl) {
        const ownAdminShared = !readOnly && pl.is_shared && typeof isAdmin === 'function' && isAdmin();
        if (readOnly) {
            labelEl.textContent = pl.is_staff_pick ? '★ ВЫБОР АВТОРОВ САЙТА' : '🌐 ПЛЕЙЛИСТ ПОЛЬЗОВАТЕЛЯ';
        } else if (ownAdminShared) {
            labelEl.textContent = '★ ВЫБОР АВТОРОВ САЙТА';
        }
        labelEl.classList.toggle('sp-label-staff', !!(readOnly ? pl.is_staff_pick : ownAdminShared));
    }
}
