// Используем общий список пользователей, не запрашивая профиль каждого исполнителя.
window.NickColors = (() => {
    const slots = [
        '.sg-user','#sg-confirm-name','#smart-track-artist','.nick-listener .rs-bar-label',
        '#mini-now-playing','.gt-feedback-answer','.release-tracks-info p','.release-tracks-caption',
        '#navbar-profile-name','#header-username','#npp-name','#profile-username','#profile-user-username',
        '.artist-link','.adp-artist-name','.hero-artist','.item-artist','.track-artist','.track-artist-small',
        '#now-playing-artist','#full-player-artist','#sidebar-track-artist','#wave-track-artist',
        '#selected-song-artist','#modal-song-artist','#rg-track-artist','.qp-item-artist','.pl-track-artist',
        '.rp-card-artist','.rp-hero-artist','.rp-li-artist','.feat-label','.track-feat-label','.up-track-feat',
        '.up-rating-artist','.rr-track-artist','.rr-username','.ra-username','.pp-fav-name','.rs-recent-user',
        '.pp-album-tracks','.up-album-tracks','.search-track-main-artist',
        '.sp-author-name','#pl-detail-author-el b','.feat-card-name','.feat-chip-name','.trp-name',
        '.chat-conv-name','.chat-msg-sender','.chat-header-name[onclick]','.chat-reply-block-name',
        '#chat-reply-preview-name','.roles-panel__name','.notif-text b','.notif-toast-title',
        '.mg-opp-name','#mg-waiting-name','#mg-name-black','#mg-name-white','.gt-choice-artist',
        '.gt-result-artist','.gt-suggestion-artist','.rg-ri-artist','.premia-artist',
        '.person .premia-winner h4','.person .premia-name','.rw-card--artist .rw-card-title',
        '.rw-card:not(.rw-card--artist) .rw-card-winner','.nick-credit','.shop-profile-deco-name'
    ].join(',');
    let colors = new Map();
    const key = name => name.trim().toLowerCase();
    const divider = /(\s*(?:\bfeat\.|\bft\.|,|·| & )\s*)/i;

    function paint(node) {
        const name = key(node.data);
        if (!name || !node.parentElement || node.parentElement.closest('.nick-inline, input, textarea, [contenteditable=true]')) return;
        const parts = colors.has(name) ? [node.data] : node.data.split(divider);
        let changed = false;
        const fragments = parts.map((text, i) => {
            const color = i % 2 ? null : colors.get(key(text));
            if (!color) return text;
            const span = node.ownerDocument.createElement('span');
            span.className = 'nick-inline' + nickColorClasses(color);
            span.textContent = text.trim();
            changed = true;
            return [text.match(/^\s*/)[0], span, text.match(/\s*$/)[0]];
        });
        if (changed) node.replaceWith(...fragments.flat());
    }

    function decorate(el) {
        if (el.closest('.nick-inline')) return;
        // В смешанных подписях выделяем только исполнителя, даже если название совпадает с ником.
        const first = el.matches('.release-tracks-info p,.release-tracks-caption');
        if (first || el.matches('#mini-now-playing,.gt-feedback-answer')) {
            if (el.childElementCount) return;
            const text = el.textContent;
            const pos = first ? text.indexOf(' · ') : text.lastIndexOf(el.id === 'mini-now-playing' ? ' - ' : ' — ');
            if (pos < 0) return;
            const credit = el.ownerDocument.createElement('span');
            credit.className = 'nick-credit';
            credit.textContent = first ? text.slice(0, pos) : text.slice(pos + 3);
            if (first) el.replaceChildren(credit, text.slice(pos));
            else el.replaceChildren(text.slice(0, pos + 3), credit);
            decorate(credit);
            return;
        }
        if (el.dataset.nickHighlight) {
            applyNickColorClass(el, null);
            delete el.dataset.nickHighlight;
        }
        if (el.querySelector('.hl,.matched-text,.search-highlight,mark') && colors.has(key(el.textContent))) {
            el.dataset.nickHighlight = '1';
            applyNickColorClass(el, colors.get(key(el.textContent)));
            return;
        }
        const walk = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const nodes = [];
        while (walk.nextNode()) nodes.push(walk.currentNode);
        nodes.forEach(paint);
    }

    function refresh(root = document) {
        root.querySelectorAll('.nick-inline,[data-nick-highlight]').forEach(el =>
            applyNickColorClass(el, colors.get(key(el.textContent))));
        if (colors.size) root.querySelectorAll(slots).forEach(decorate);
    }
    function sync(users) {
        const next = new Map();
        for (const u of users) {
            if (u.username && nickColorClasses(u.equipped_nick_color)) next.set(key(u.username), u.equipped_nick_color);
        }
        if (colors.size === next.size && [...next].every(([k,v]) => colors.get(k) === v)) return;
        colors = next;
        refresh();
        document.dispatchEvent(new Event('nick-colors-changed'));
    }
    function setMine(id) {
        const name = getCurrentUser()?.username;
        if (!name || colors.get(key(name)) === (id || undefined)) return;
        if (id) colors.set(key(name), id);
        else colors.delete(key(name));
        refresh();
        document.dispatchEvent(new Event('nick-colors-changed'));
    }

    // Включая новые карточки, сообщения и фиты, пришедшие после основной отрисовки.
    new MutationObserver(records => {
        if (!colors.size) return;
        const targets = new Set();
        for (const record of records) {
            const parent = record.target.nodeType === 3 ? record.target.parentElement : record.target;
            if (!parent?.isConnected || parent.classList.contains('nick-inline')) continue;
            const slot = parent.closest(slots);
            if (slot) targets.add(slot);
            for (const el of record.addedNodes) {
                if (el.nodeType !== 1 || !el.isConnected || el.classList.contains('nick-inline')) continue;
                if (el.matches(slots)) targets.add(el);
                if (el.childElementCount) el.querySelectorAll(slots).forEach(n => targets.add(n));
            }
        }
        targets.forEach(decorate);
    }).observe(document.body, {subtree:true, childList:true, characterData:true});
    return { sync, setMine, decorate };
})();
