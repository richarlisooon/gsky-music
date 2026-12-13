// Страница «Премия 2026»
(function () {
    const CATEGORIES = [
        ['cover', 'Обложка года'], ['freshman', 'Фрешмен года'], ['artist', 'Артист года'],
        ['album', 'Альбом года'], ['track', 'Трек года']
    ];
    let active = 'cover';
    let data = null;
    let busy = false;
    let error = '';

    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

    function card(n) {
        const person = active === 'artist' || active === 'freshman';
        const given = data.mine[active][n.id] || 0;
        const artists = person ? '' : `<p class="premia-artist">${esc(n.artist)}${n.feats ? ` feat. ${esc(n.feats)}` : ''}</p>`;
        return `
            <article class="premia-card${given ? ' voted' : ''}${person ? ' person' : ''}">
                <img class="premia-img" src="${esc(n.image)}" alt="" loading="lazy">
                <h4 class="premia-name">${esc(n.title)}</h4>
                ${artists}
                <p class="premia-rating">Рейтинг: ${n.rating ? `<span class="rp-li-value ${getRatingClass(n.rating)}">★ ${n.rating.toFixed(1)}</span>` : 'нет оценок'}</p>
                <p class="premia-given">${given ? `Ваши голоса: ${given}` : ''}</p>
                <button type="button" class="premia-vote" data-id="${n.id}"
                    ${busy || !data.left[active] ? 'disabled' : ''}>Отдать голос</button>
            </article>`;
    }

    async function vote(nomineeId) {
        if (busy) return;
        const category = active;
        const state = data;
        busy = true;
        error = '';
        render();
        try {
            const res = await fetch('api/premia.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: getCurrentUser().id, category, nominee_id: nomineeId })
            });
            const json = await res.json();
            if (!json.success) throw new Error(json.error);
            Object.assign(state, json);
        } catch (e) {
            error = 'Не удалось подтвердить голос. Обновите страницу и проверьте остаток.';
        }
        busy = false;
        if (state === data) render();
    }

    const page = () => document.getElementById('premia-page');

    function render() {
        const title = CATEGORIES.find(c => c[0] === active)[1];
        page().querySelectorAll('.premia-tab').forEach(b => {
            const on = b.dataset.category === active;
            b.classList.toggle('active', on);
            b.setAttribute('aria-selected', on);
        });
        const panel = page().querySelector('.premia-panel');
        if (!data) return;
        panel.innerHTML = `
            <h3 class="premia-title">${title}</h3>
            <div class="premia-left"><b>${data.left[active]}</b><span>непотраченных голосов из ${data.total}</span></div>
            <p class="premia-error" role="alert">${esc(error)}</p>
            <p class="premia-mine">${data.nominees[active].filter(n => data.mine[active][n.id])
                .map(n => `${esc(n.title)}: ${data.mine[active][n.id]}`).join(', ')
                .replace(/^(.+)$/, 'Вы отдали голоса — $1') || 'В этой номинации вы ещё не голосовали.'}</p>
            <div class="premia-grid">${data.nominees[active].map(card).join('') ||
                '<p class="premia-empty">В базе не найдено ни одного номинанта этой категории.</p>'}</div>`;
        panel.querySelectorAll('.premia-vote').forEach(b =>
            b.addEventListener('click', () => vote(Number(b.dataset.id))));
        page().querySelector('.premia-info').textContent =
            `Разных треков за 2026 год: ${data.tracks}. Следующий голос — на ${data.next_at} треках ` +
            `(осталось ${data.next_at - data.tracks}).`;
    }

    window.openPremiaPage = async function () {
        const root = page();
        const user = getCurrentUser();
        if (!root || !user) return;

        root.innerHTML = `
            <div class="premia-wrap">
                <div class="page-header-new"><h2 class="page-title-h2"><span class="gradient-text">ПРЕМИЯ 2026</span></h2></div>
                <div class="premia-tabs" role="tablist">
                    ${CATEGORIES.map(([id, name]) =>
                        `<button type="button" role="tab" class="premia-tab" data-category="${id}">${name}</button>`).join('')}
                </div>
                <div class="premia-panel" role="tabpanel"><p class="premia-empty">Считаем голоса…</p></div>
                <p class="premia-info"></p>
            </div>`;
        root.querySelectorAll('.premia-tab').forEach(b =>
            b.addEventListener('click', () => { active = b.dataset.category; error = ''; render(); }));

        data = null;
        error = '';
        render();
        try {
            const res = await fetch(`api/premia.php?user_id=${encodeURIComponent(user.id)}`, { cache: 'no-store' });
            const text = await res.text();
            let json;
            try { json = JSON.parse(text); }
            catch (_) { throw new Error(`HTTP ${res.status}, ответ не JSON: ${text.slice(0, 300)}`); }
            if (!json.success) throw new Error(`${json.error} ${json.detail || ''}`);
            if (!json.nominees) throw new Error('на сервере старая версия api/premia.php');
            data = json;
            render();
        } catch (e) {
            root.querySelector('.premia-panel').innerHTML =
                `<p class="premia-error">Не удалось загрузить номинантов: ${esc(e.message)}</p>`;
        }
    };
})();
