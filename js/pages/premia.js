// Итоги премии 2026
(() => {
    const categories = {
        cover: 'Обложка года', freshman: 'Фрешмен года', artist: 'Артист года',
        album: 'Альбом года', track: 'Трек года'
    };
    let active = 'cover';
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
    const plural = new Intl.PluralRules('ru');
    const forms = { one: 'балл', few: 'балла', many: 'баллов' };
    const points = n => `${n.toLocaleString('ru')}&nbsp;${forms[plural.select(n)]}`;

    function artist(n) {
        return n.artist ? `<p class="premia-artist">${esc(n.artist)}${n.feats ? ' feat. ' + esc(n.feats) : ''}</p>` : '';
    }

    function picture(n, featured = false) {
        return `<img class="premia-img" src="${esc(n.image || 'images/default-avatar.png')}" alt=""
            width="240" height="240" ${featured ? 'fetchpriority="high"' : 'loading="lazy"'}>`;
    }

    function winner(n) {
        return `<article class="premia-winner${MusicAwards.className(active, n.id)}" ${active === 'album' || active === 'cover' ? ReleaseThemes.attrs(n.id) : ''}>
            <div class="premia-record">${picture(n, true)}</div>
            <div class="premia-credit">
                <h3><svg width="32" height="32" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
                    <path d="M3 8l7 6 6-10 6 10 7-6-4 15H7zM7 25h18v3H7z"/></svg>Победитель</h3>
                <h4>${esc(n.title)}</h4>
                ${artist(n)}
                <strong>${points(n.points)}</strong>
            </div>
        </article>`;
    }

    function card(n, given) {
        return `<article class="premia-card${MusicAwards.className(active, n.id)}${given ? ' voted' : ''}" ${active === 'album' || active === 'cover' ? ReleaseThemes.attrs(n.id) : ''}>
            ${picture(n)}
            <h4 class="premia-name">${esc(n.title)}</h4>
            ${artist(n)}
            <p class="premia-rating">Рейтинг: ${n.rating == null ? 'нет оценок' :
                `<span class="rp-li-value ${getRatingClass(n.rating)}">★ ${n.rating.toFixed(1)}</span>`}</p>
            <strong class="premia-score">${points(n.points)}</strong>
            ${given ? `<p class="premia-given">Ваши голоса: ${given}</p>` : ''}
        </article>`;
    }

    window.openPremiaPage = async function () {
        const root = document.getElementById('premia-page');
        const user = getCurrentUser();
        if (!root || !user) return;
        root.innerHTML = `<div class="premia-wrap">
            <div class="page-header-new"><h2 class="page-title-h2"><span class="gradient-text">ПРЕМИЯ 2026</span></h2></div>
            <p class="premia-info">Голосование завершено</p>
            <div class="premia-tabs" role="group" aria-label="Номинации">
                ${Object.entries(categories).map(([id, title]) =>
                    `<button type="button" class="premia-tab" data-category="${id}" aria-pressed="${active === id}">${title}</button>`).join('')}
            </div>
            <section class="premia-panel" aria-live="polite"><p>Загружаем итоги…</p></section>
        </div>`;
        const panel = root.querySelector('.premia-panel');
        const buttons = root.querySelectorAll('.premia-tab');
        let data;
        function render() {
            buttons.forEach(b => b.setAttribute('aria-pressed', b.dataset.category === active));
            if (!data) return;
            const items = data.nominees[active];
            const mine = data.mine[active];
            const given = items.filter(n => mine[n.id]).map(n => `${esc(n.title)}: ${mine[n.id]}`);
            panel.classList.toggle('person', active === 'artist' || active === 'freshman');
            panel.setAttribute('aria-label', categories[active]);
            panel.innerHTML = `${items.filter(n => n.winner).map(winner).join('') ||
                '<p>В этой номинации нет победителя.</p>'}
                <h3 class="premia-title">${categories[active]}</h3>
                <p class="premia-mine">${given.length ? 'Вы отдали голоса — ' + given.join(', ') : 'В этой номинации вы не голосовали.'}</p>
                <div class="premia-grid">${items.map(n => card(n, mine[n.id])).join('')}</div>`;
        }
        buttons.forEach(b => b.addEventListener('click', () => {
            active = b.dataset.category;
            render();
        }));
        try {
            const res = await fetch(`api/premia.php?user_id=${encodeURIComponent(user.id)}`, { cache: 'no-store' });
            const json = await res.json();
            if (!json.success || !json.closed) throw new Error();
            if (!panel.isConnected || getCurrentUser()?.id !== user.id) return;
            data = json;
            render();
        } catch {
            panel.innerHTML = '<p role="alert">Не удалось загрузить итоги. Попробуйте открыть премию ещё раз.</p>';
        }
    };
})();
