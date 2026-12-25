// Тема принадлежит релизу. Карточки из поиска, рейтингов и профилей получают её по ID.
const ReleaseThemes = (() => {
    const catalog = [
        { id: 'lagoon', label: 'Лагуна', price: 2000 },
        { id: 'dusk', label: 'Сумерки', price: 2250 },
        { id: 'peach', label: 'Закат', price: 2500 },
        { id: 'prism', label: 'Призма', price: 2750 },
        { id: 'aurora', label: 'Сияние', price: 3000 }
    ];
    const annual = {id:'annual_release', label:'Огранка'};
    const valid = id => id===annual.id || catalog.some(theme => theme.id === id);
    const lookup = id => albumsData?.[id]?.release_theme;
    function paint(el, theme) {
        if (valid(theme)) el.dataset.releaseLook = theme;
        else delete el.dataset.releaseLook;
    }
    function mark(el, id) {
        if (!el) return;
        el.dataset.themedAlbum = id;
        paint(el, lookup(id));
    }
    function attrs(id) {
        const theme = lookup(id);
        return 'data-themed-album="' + Number(id) + '"' +
            (valid(theme) ? ' data-release-look="' + theme + '"' : '');
    }
    function sync() {
        document.querySelectorAll('[data-themed-album]').forEach(el => paint(el, lookup(el.dataset.themedAlbum)));
    }

    const lock = '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>';
    function picker(owned, current) {
        const field = document.createElement('fieldset');
        field.className = 'release-look-picker';
        field.innerHTML = '<legend>Тема релиза</legend><div class="release-look-grid"></div>';
        const grid = field.querySelector('.release-look-grid');
        const options = [annual, { id:'', label:'Без темы' }, ...catalog];
        field.dataset.selected = owned.includes(current) ? current : '';
        for (const theme of options) {
            const locked = !!theme.id && !owned.includes(theme.id);
            const option = document.createElement('button');
            option.type = 'button';
            option.className = 'release-look-choice';
            option.disabled = locked;
            option.setAttribute('aria-pressed', String(theme.id === field.dataset.selected));
            if(theme===annual){
                const hint='Разблокируется за победу на ежегодной премии G-SKY MUSIC';
                option.classList.add('rarity-legendary');
                option.setAttribute('aria-label','Огранка, легендарная тема. '+(locked?hint:'Доступна'));
                option.innerHTML='<span>Огранка</span><b class="settings-item-rarity settings-item-rarity--legendary">Легендарная</b>'+
                    (locked?'<small>'+lock+hint+'</small>':'<small class="release-look-tick">✓</small>');
            } else {
                option.setAttribute('aria-label', theme.label + (locked ? ', закрыто, ' + theme.price + ' монет' : ''));
                option.innerHTML = '<span>' + theme.label + '</span>' +
                    (locked ? '<small>' + lock + theme.price + _coinSvg + '</small>' : '<small class="release-look-tick">✓</small>');
            }
            paint(option, theme.id);
            option.onclick = () => {
                if (window.__uploadInFlight) return;
                grid.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
                option.setAttribute('aria-pressed', 'true');
                field.dataset.selected = theme.id;
            };
            grid.append(option);
        }
        if (catalog.some(t => !owned.includes(t.id))) {
            field.insertAdjacentHTML('beforeend', '<p>Остальные закрытые темы доступны в магазине в разделе «Темы релизов».</p>');
        }
        return field;
    }

    function uploadPicker(selected = '') {
        const album = document.getElementById('addAlbum');
        if (!album || album.closest('.release-edit')) return;
        const old = document.getElementById('upload-release-look');
        const field = picker(ShopManager.getState().owned_release_themes || [], selected);
        field.id = 'upload-release-look';
        if (old) old.replaceWith(field);
        else album.before(field);
        if (!ShopManager.isLoaded() && getCurrentUser()) {
            ShopManager.init().then(() => {
                if (field.isConnected && ShopManager.isLoaded()) uploadPicker(selected);
            });
        }
    }
    const selected = () => document.getElementById('upload-release-look')?.dataset.selected || '';

    // После истечения PHP-сессии не теряем выбранные файлы и не списываем монеты до входа.
    async function confirmLogin(reason = 'выбора темы') {
        const user = getCurrentUser();
        if (!user) return false;
        const dialog = document.createElement('dialog');
        dialog.className = 'release-look-auth';
        dialog.innerHTML = '<form><label>Подтвердите вход для <span></span><input type="password" placeholder="Пароль" autocomplete="current-password" required></label><p role="alert"></p><button type="button">Отмена</button><button type="submit">Войти</button></form>';
        dialog.querySelector('label span').textContent = reason;
        document.body.append(dialog);
        return new Promise(resolve => {
            dialog.onclose = () => { dialog.remove(); resolve(dialog.returnValue === 'ok'); };
            dialog.querySelector('button').onclick = () => dialog.close();
            dialog.querySelector('form').onsubmit = async e => {
                e.preventDefault();
                const btn = dialog.querySelector('[type=submit]');
                btn.disabled = true;
                try {
                    const data = await apiLogin(user.username, dialog.querySelector('input').value);
                    if (data.success && data.user.id == user.id) dialog.close('ok');
                    else dialog.querySelector('p').textContent = 'Проверьте пароль';
                } catch { dialog.querySelector('p').textContent = 'Не удалось войти'; }
                finally { btn.disabled = false; }
            };
            dialog.showModal();
        });
    }

    return { catalog, mark, paint, attrs, sync, picker, uploadPicker, selected, confirmLogin };
})();
