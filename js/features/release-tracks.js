// Редактор опубликованных релизов. Обычная форма загрузки и её черновик остаются отдельно.
window.ReleaseTracks = (() => {
    const byId = id => document.getElementById(id);
    const template = byId('upload-modal').cloneNode(true);
    const dialog = document.createElement('dialog');
    dialog.className = 'release-tracks-dialog';
    dialog.setAttribute('aria-labelledby', 'release-tracks-title');
    document.body.append(dialog);
    // Редактор привязан к открытому релизу, включая возврат кнопкой браузера.
    let editingId = null;
    let cropping = false;
    let closeUpload = null;
    function leaveRelease() {
        editingId = null;
        if (cropping) byId('crop-cancel-btn')?.click();
        if (dialog.open) dialog.close();
        closeUpload?.();
    }
    const detail = byId('album-detail-page');
    new MutationObserver(() => {
        if (!detail.classList.contains('adp-open') || detail.style.display === 'none') leaveRelease();
    }).observe(detail, { attributes: true, attributeFilter: ['class', 'style'] });

    let activeAlbum = null;
    let busy = false;
    dialog.oncancel = event => { if (busy) event.preventDefault(); };

    function node(tag, cls, text) {
        const el = document.createElement(tag);
        el.className = cls;
        if (text != null) el.textContent = text;
        return el;
    }

    function button(text, cls, click) {
        const btn = node('button', cls, text);
        btn.type = 'button';
        btn.onclick = click;
        return btn;
    }

    function bind(album) {
        if (editingId != null && editingId != album.id) leaveRelease();
        const user = getCurrentUser();
        let btn = byId('release-tracks-open');
        if (!btn) {
            btn = button('Редактировать релиз', 'release-tracks-open', null);
            btn.id = 'release-tracks-open';
            byId('album-tracks').parentElement.prepend(btn);
        }
        btn.hidden = !user || (user.role !== 'admin' && user.username !== album.artist);
        btn.onclick = () => { if (!btn.hidden && !busy) open(album, user); };
    }

    function updateAccess() {
        const id = sessionStorage.getItem('lastAlbumId');
        if (id && albumsData[id] && byId('release-tracks-open')) bind(albumsData[id]);
    }
    document.addEventListener('userLoggedOut', updateAccess);
    document.addEventListener('userLoggedIn', updateAccess);

    function panel(album, title) {
        const header = node('div', 'release-tracks-header');
        const art = node('img', 'release-tracks-art');
        art.onerror = () => { art.hidden = true; };
        art.src = album.cover;
        art.alt = '';
        const info = node('div', 'release-tracks-info');
        const heading = node('h2', '', title);
        heading.id = 'release-tracks-title';
        info.append(heading, node('p', '', album.artist + ' · ' + album.title));
        const close = button('×', 'release-tracks-close', () => { if (!busy) dialog.close(); });
        close.ariaLabel = 'Закрыть';
        header.append(art, info, close);
        const body = node('div', 'release-tracks-body');
        const error = node('div', 'release-tracks-warning');
        error.role = 'alert';
        dialog.replaceChildren(header, body, error);
        if (!dialog.open) dialog.showModal();
        return { body, error };
    }

    async function request(album, user, action, changes = {}, cover = null) {
        const payload = JSON.stringify({
            user_id: Number(user.id), album_id: Number(album.id), action,
            title: album.title, artist: album.artist,
            snapshot: album.tracks.map(t => [Number(t.id), t.audio, t.title]), ...changes
        });
        const headers = cover ? { 'X-Release-Edit': '1' } : { 'Content-Type': 'application/json' };
        const body = cover ? new FormData() : payload;
        if (cover) {
            body.append('payload', payload);
            body.append('cover', cover);
        }
        const res = await fetch('api/edit_release.php', { method: 'POST', headers, body });
        if (res.status === 413) throw new Error('Обложка слишком большая для сервера');
        const data = await res.json();
        if (!data.success) throw Object.assign(new Error(data.error), { status: res.status });
        return data;
    }

    async function open(album, user) {
        editingId = album.id;
        const { body, error } = panel(album, 'Редактировать релиз');
        body.textContent = 'Проверяем состав релиза…';
        try {
            const data = await request(album, user, 'check');
            if (!body.isConnected || !dialog.open) return;
            const choice = (icon, name, onClick) => {
                const b = button(name, 'release-tracks-choice', onClick);
                b.prepend(node('span', '', icon));
                b.append(node('span', '', '›'));
                return b;
            };
            const order = choice('⇅', 'Изменение порядка треков', () => upload(album, user, data.owner_id, 'order'));
            order.disabled = album.tracks.length < 2;
            if (order.disabled) order.title = 'В релизе только один трек';
            body.replaceChildren(
                choice('✎', 'Название и обложка', () => changeDetails(album, user, data)),
                choice('−', 'Удаление треков', () => selectTracks(album, user)),
                choice('+', 'Добавление треков', () => upload(album, user, data.owner_id, 'add')),
                order,
                choice('◐', 'Тема релиза', () => changeTheme(album, user, data))
            );
        } catch (e) {
            body.textContent = '';
            if (e.status !== 401) { error.textContent = e.message; return; }
            const input = node('input', 'release-tracks-input');
            input.type = 'password';
            input.autocomplete = 'current-password';
            input.placeholder = 'Пароль';
            const login = button('Подтвердить вход', 'release-tracks-primary', async () => {
                login.disabled = true;
                try {
                    const result = await apiLogin(user.username, input.value);
                    if (!result.success || result.user.id != user.id) throw new Error('Проверьте пароль');
                    input.value = '';
                    if (dialog.open && body.isConnected) open(album, user);
                } catch (err) { error.textContent = err.message; }
                finally { login.disabled = false; }
            });
            input.onkeydown = e => { if (e.key === 'Enter') login.click(); };
            body.append(node('p', '', 'Для редактирования подтвердите вход в аккаунт ' + user.username), input, login);
            input.focus();
        }
    }

    function changeDetails(album, user, data) {
        const { body, error } = panel(album, 'Название и обложка');
        const label = node('label', '', 'Название релиза');
        const title = node('input', 'release-tracks-input');
        title.id = label.htmlFor = 'release-edit-title';
        title.maxLength = 255;
        title.value = album.title;
        const preview = node('img', 'release-cover-preview');
        preview.alt = 'Обложка релиза';
        preview.src = data.cover || album.cover;
        const file = node('input', '');
        file.type = 'file';
        file.accept = 'image/jpeg,image/png,image/webp,image/gif';
        file.style.display = 'none';
        let cover = null;
        const pick = button('Выбрать обложку', '', () => file.click());
        const undo = button('Вернуть исходную', '', () => {
            cover = null;
            preview.src = data.cover || album.cover;
            update();
        });
        const save = button('Сохранить изменения', 'release-tracks-primary', async () => {
            if (busy || save.disabled) return;
            error.textContent = '';
            busy = title.disabled = pick.disabled = undo.disabled = save.disabled = true;
            save.textContent = 'Сохраняем…';
            try {
                const result = await request(album, user, 'details', {
                    new_title: title.value.trim(), previous_cover: data.cover, change_cover: !!cover
                }, cover);
                dialog.close();
                await refresh({ ...album, title: title.value.trim() }, user, result);
            } catch (e) { error.textContent = e.message; }
            finally {
                busy = title.disabled = pick.disabled = undo.disabled = false;
                save.textContent = 'Сохранить изменения';
                update();
            }
        });
        function update() {
            const name = title.value.trim();
            undo.style.display = cover ? '' : 'none';
            save.disabled = !name || /[<>]/.test(name) || (!cover && name === album.title);
        }
        title.oninput = update;
        file.onchange = async () => {
            const image = file.files[0];
            file.value = '';
            if (!image) return;
            error.textContent = '';
            if (!file.accept.split(',').includes(image.type) || image.size > 10485760) {
                error.textContent = 'Выберите JPG, PNG, WebP или GIF до 10 МБ';
                return;
            }
            // The shared cropper is outside the native dialog's modal layer.
            dialog.close();
            cropping = true;
            try {
                const cropped = await openCropModal(image);
                const reader = new FileReader();
                preview.src = await new Promise((resolve, reject) => {
                    reader.onload = () => resolve(reader.result);
                    reader.onerror = () => reject(reader.error);
                    reader.readAsDataURL(cropped);
                });
                cover = cropped;
                update();
            } catch (e) {
                if (e.message !== 'crop_cancelled') error.textContent = 'Не удалось открыть изображение';
            } finally {
                cropping = false;
                if (editingId == album.id && body.isConnected) dialog.showModal();
            }
        };
        body.append(label, title, preview, file, pick, undo, save);
        update();
        title.focus();
    }

    function changeTheme(album, user, data) {
        const { body, error } = panel(album, 'Тема релиза');
        const picker = ReleaseThemes.picker(data.owned_release_themes, data.release_theme);
        picker.querySelector('legend').hidden = true;
        if (data.owner_id != user.id) body.append(node('p', '', 'Доступны темы, купленные автором релиза.'));
        const save = button('Сохранить тему', 'release-tracks-primary', async () => {
            if (busy) return;
            busy = save.disabled = picker.disabled = true;
            try {
                const result = await request(album, user, 'theme', {
                    previous_theme: data.release_theme || '', release_theme: picker.dataset.selected
                });
                dialog.close();
                albumsData[album.id].release_theme = result.release_theme;
                ReleaseThemes.sync();
                showPlayNotification('Тема сохранена', album.title);
            } catch (e) { error.textContent = e.message; }
            finally { busy = save.disabled = picker.disabled = false; }
        });
        body.append(picker, save);
    }

    function selectTracks(album, user) {
        const { body } = panel(album, 'Удаление треков');
        const list = node('div', 'release-tracks-list');
        const warning = node('p', 'release-tracks-warning');
        const selected = new Set();
        const ok = button('ОК', 'release-tracks-primary', () => {
            const tracks = album.tracks.filter(t => selected.has(t.id));
            confirmTrack(album, user, tracks, {}, 0);
        });
        ok.disabled = true;
        album.tracks.forEach((track, i) => {
            const label = node('label', 'release-tracks-row');
            const check = node('input', '');
            check.type = 'checkbox';
            check.onchange = () => {
                if (check.checked) selected.add(track.id);
                else selected.delete(track.id);
                ok.disabled = !selected.size;
                warning.textContent = selected.size === album.tracks.length ? 'Выбраны все треки. Вместе с ними будет удалён весь релиз.' : '';
            };
            label.append(check, node('span', '', (i + 1) + '. ' + track.title));
            list.append(label);
        });
        body.append(node('p', '', 'Отметьте треки для удаления с сайта.'), list, warning, ok);
    }

    function confirmTrack(album, user, tracks, confirm, index) {
        const track = tracks[index];
        const last = index === tracks.length - 1;
        const all = tracks.length === album.tracks.length;
        const { body, error } = panel(album, 'Удаление · ' + (index + 1) + ' из ' + tracks.length);
        const input = node('input', 'release-tracks-input');
        input.placeholder = 'Название трека';
        input.autocomplete = 'off';
        input.spellcheck = false;
        const submit = button('Подтвердить', 'release-tracks-primary release-tracks-danger', async () => {
            if (busy || input.value.trim() !== track.title.trim()) return;
            confirm[track.id] = input.value;
            if (!last) return confirmTrack(album, user, tracks, confirm, index + 1);
            busy = true;
            submit.disabled = input.disabled = true;
            try {
                const result = await request(album, user, 'delete', { confirm, delete_album: all });
                dialog.close();
                refresh(album, user, result);
            } catch (e) { error.textContent = e.message; }
            finally { busy = false; submit.disabled = input.disabled = false; }
        });
        submit.disabled = true;
        input.oninput = () => { submit.disabled = input.value.trim() !== track.title.trim(); };
        input.onkeydown = e => { if (e.key === 'Enter') submit.click(); };
        body.append(node('p', '', 'Введите точное название трека'), node('strong', 'release-tracks-name', track.title), input,
            node('p', 'release-tracks-warning', (last ? 'После подтверждения ' : 'После последнего подтверждения ') +
                (all ? 'релиз и все его треки будут удалены навсегда.' : 'выбранные треки будут удалены навсегда.')), submit);
        input.focus();
    }

    // Временно подставляем чистую копию разметки загрузчика, сохраняя исходные поля и обработчики.
    function upload(album, user, ownerId, mode) {
        dialog.close();
        const original = byId('upload-modal');
        const modal = template.cloneNode(true);
        const oldOrder = _umOrderKeys;
        const isAdd = mode === 'add';
        activeAlbum = album;
        _umOrderKeys = [];
        modal.classList.add('release-edit');
        modal.style.zIndex = nextAdpZIndex();
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', album.title);
        original.replaceWith(modal);
        modal.querySelector('h2').textContent = isAdd ? 'Добавление треков' : 'Изменение порядка треков';
        modal.querySelector('.um-tabs').replaceWith(node('div', 'release-tracks-caption', album.artist + ' · ' + album.title));
        modal.querySelectorAll('.um-section-row, #um-publish-section, #um-scheduled-section, .track-upload-form, #addAlbum > :not(.um-singles-section):not(.um-order-section)').forEach(el => el.remove());
        byId('addAlbum').style.display = '';
        const host = byId('additional-tracks');
        const add = byId('add-another-track');
        const save = byId('upload-tracks-btn');
        const status = byId('upload-status');
        const close = byId('closeModal');
        const singles = new Map(Object.values(albumsData).map(a => [String(a.id), a.tracks[0]]));
        status.role = 'status';
        save.textContent = isAdd ? 'Добавить в релиз' : 'Сохранить порядок';
        let serial = 0;
        function addForm() {
            const form = createTrackUploadForm(++serial);
            form.dataset.ownerId = ownerId;
            form.querySelector('.track-artist').value = album.artist;
            host.append(form);
            renderUploadOrderPicker();
            return form;
        }
        if (isAdd) {
            modal.addEventListener('change', e => {
                if (e.target.matches('.track-audio, .track-cover, .feat-enabled-check')) renderUploadOrderPicker();
            });
            renderUploadSinglesPicker();
            add.style.display = '';
            add.onclick = () => addForm().scrollIntoView({ block: 'center' });
            addForm();
            if (!['admin','unlimited'].includes(user.role)) {
                add.after(node('p', 'release-tracks-price', 'Загрузка — 200 монет за новый трек. Перенос синглов бесплатно.'));
            }
        } else {
            byId('um-singles-section').remove();
            add.remove();
        }
        renderUploadOrderPicker();
        modal.style.display = 'flex';
        lockScroll();
        function exit() {
            if (busy || !modal.isConnected) return;
            observer.disconnect();
            closeUpload = null;
            umDisposeAllPreviews();
            activeAlbum = null;
            _umOrderKeys = oldOrder;
            modal.replaceWith(original);
            unlockScroll();
            if (editingId != null) byId('release-tracks-open')?.focus({preventScroll:true});
        }
        const observer = new MutationObserver(() => { if (modal.style.display === 'none') exit(); });
        observer.observe(modal, { attributes:true, attributeFilter:['style'] });
        close.tabIndex = 0;
        close.role = 'button';
        close.ariaLabel = 'Закрыть';
        closeUpload = exit;
        close.onclick = exit;
        close.focus();
        modal.onkeydown = e => {
            if (e.key === 'Escape' || (e.target === close && e.key === 'Enter')) exit();
        };
        save.onclick = async () => {
            if (busy) return;
            busy = true;
            save.disabled = true;
            modal.querySelector('.modal-content').inert = true;
            try {
                status.textContent = 'Сохраняем изменения…';
                const order = await collectOrder(singles, status);
                if (isAdd && order.length === album.tracks.length) throw new Error('Выберите сингл или загрузите трек');
                const result = await request(album, user, mode, { order });
                busy = false;
                exit();
                refresh(album, user, result);
            } catch (e) {
                status.textContent = e.message;
                status.scrollIntoView({ block:'nearest' });
            } finally {
                busy = false;
                modal.querySelector('.modal-content').inert = false;
                save.disabled = false;
                if (editingId == null || modal.style.display === 'none') exit();
            }
        };
    }

    async function collectOrder(singles, status) {
        const order = [];
        for (const form of document.querySelectorAll('.release-edit .track-upload-form')) {
            const title = form.querySelector('.track-title').value.trim();
            const file = form.querySelector('.track-audio').files[0];
            if (title && !file || file && !title) throw new Error('Укажите название и аудиофайл для каждого нового трека');
        }
        renderUploadOrderPicker();
        for (const key of [..._umOrderKeys]) {
            const [type, id] = key.split(':');
            if (type === 't') order.push({ kind:'existing', id:Number(id) });
            if (type === 's') {
                const track = singles.get(id);
                order.push({ kind:'single', album_id:Number(id), id:Number(track.id), audio:track.audio });
            }
            if (type !== 'n') continue;
            const form = byId(id);
            const title = form.querySelector('.track-title').value.trim();
            const file = form.querySelector('.track-audio').files[0];
            const input = form.querySelector('.track-cover');
            const cover = input._croppedFile || input.files[0];
            const feat = getFeatUserIds(form);
            if (!title && !file && !cover && !feat.length) continue;
            if (!title || !file) throw new Error('Укажите название и аудиофайл для каждого нового трека');
            status.textContent = 'Загружаем «' + title + '»…';
            await TagsEditor.whenIdle(form);
            const audio = await TagsEditor.ensureUploaded(form);
            let path = null;
            if (cover) {
                const ext = cover.name.split('.').pop();
                path = 'images/arts/t_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.' + ext;
                await uploadFile(cover, path);
            }
            order.push({kind:'new', title, audio, cover:path, tags:TagsEditor.getTagsString(form), feat_user_ids:feat});
        }
        return order;
    }

    async function refresh(album, user, result) {
        try {
            if (typeof CoinsManager !== 'undefined') CoinsManager.setBalances(result.coins);
            if (!await loadAlbumsData(true)) throw new Error();
            const updated = albumsData[album.id];
            if (currentTrackData) {
                const idx = updated?.tracks.findIndex(t => t.id == currentTrackData.trackId) ?? -1;
                if (idx >= 0) {
                    Object.assign(currentTrackData, {albumId:album.id, albumTitle:album.title, trackIndex:idx, cover:updated.tracks[idx].cover});
                    if (result.details_updated) updatePlayerUI(currentTrackData);
                    if (currentContext === 'album') {
                        currentAlbumId = album.id;
                        currentTrackIndex = idx;
                        currentTrackList = updated.tracks;
                    }
                } else if (currentTrackData.albumId == album.id) {
                    audioPlayer.pause();
                    currentTrackData = null;
                    currentAlbumId = null;
                    document.querySelector('footer')?.classList.remove('visible');
                }
            }
            if (sessionStorage.getItem('lastAlbumId') == album.id && byId('album-detail-page').classList.contains('adp-open')) {
                if (result.deleted) {
                    sessionStorage.removeItem('lastAlbumId');
                    closeAlbumDetail();
                } else await showAlbumDetail(album.id);
            }
            if (_isPageVisible('profile-page')) {
                loadProfileReleases(user);
                loadProfileStats(user);
                loadProfileLikedAlbums(user);
            }
            if (_isPageVisible('main-page')) {
                loadTop5Songs();
                loadTop5Albums();
            }
            if (byId('user-profile-page')?.classList.contains('adp-open') && currentOpenProfileUserId) refreshOpenUserProfile(currentOpenProfileUserId);
            showPlayNotification(result.deleted ? 'Релиз удалён' : 'Изменения сохранены', album.title);
        } catch (e) {
            console.error(e);
            showPlayNotification('Изменения сохранены', 'Обновите страницу для загрузки релизов');
        }
    }
    return { bind, get activeAlbum() { return activeAlbum; } };
})();
