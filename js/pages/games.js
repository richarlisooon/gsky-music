/* ============================================================================
   Section: game records
   ============================================================================ */

// ══════════════════════════════════════════════════════════════
// РЕКОРДЫ САЙТА — боковой блок на странице «Игры» (#mg-records).
// Для каждой игры — топ пользователей по разным статистикам.
// Данные: api/get_game_records.php (одним запросом, все таблицы сразу).
// ══════════════════════════════════════════════════════════════
(function () {
    const GT_LEVELS = [
        { key: 'easy',   name: 'Лёгкий',  icon: '😊' },
        { key: 'medium', name: 'Средний', icon: '🤔' },
        { key: 'hard',   name: 'Сложный', icon: '💀' }
    ];
    const MS_LEVELS = [
        { key: 'easy',   name: 'Лёгкий',  icon: '🌱' },
        { key: 'medium', name: 'Средний', icon: '💣' },
        { key: 'hard',   name: 'Сложный', icon: '🔥' },
        { key: 'ultra',  name: 'Ультра',  icon: '☠️' }
    ];

    // kind — как показывать значение: wins | score | perfect | time | plays
    const GAMES = [
        { key: 'chess', icon: '♟️', name: 'Шахматы', stats: [
            { key: 'wins', label: 'Победы', kind: 'wins' }
        ]},
        { key: 'guess', icon: '🎵', name: 'Угадай трек', levels: GT_LEVELS, stats: [
            { key: 'best',    label: 'Лучший счёт', kind: 'score', levels: true },
            { key: 'perfect', label: 'На максимум', kind: 'perfect', levels: true }
        ]},
        { key: 'rate', icon: '🎯', name: 'Угадай оценку', stats: [
            { key: 'best',    label: 'Лучший счёт', kind: 'score' },
            { key: 'perfect', label: 'На максимум', kind: 'perfect' }
        ]},
        { key: 'mines', icon: '💣', name: 'Сапёр', levels: MS_LEVELS, stats: [
            { key: 'time', label: 'Время',   kind: 'time', levels: true },
            { key: 'wins', label: 'Победы',  kind: 'wins', levels: true }
        ]},
        { key: 'match3', icon: '🧩', name: 'Три в ряд', levels: GT_LEVELS, stats: [
            { key: 'best', label: 'Рекорд', kind: 'score', levels: true }
        ]},
        { key: 'blockblast', icon: '🟦', name: 'Block Blast', stats: [
            { key: 'best',  label: 'Рекорд', kind: 'score' },
            { key: 'plays', label: 'Партии', kind: 'plays' }
        ]}
    ];

    const REFRESH_MS = 20000; // не дёргаем сервер чаще, чем раз в 20 секунд
    const SHOW_DEFAULT = 5;

    const state = {
        data: null,
        loading: false,
        error: false,
        loadedAt: 0,
        game: 'chess',
        pick: {},        // game -> { stat: index, level: key }
        expanded: false
    };

    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const root = () => document.getElementById('mg-records');
    const gameOf = key => GAMES.find(g => g.key === key) || GAMES[0];

    function plural(n, one, few, many) {
        n = Math.abs(n) % 100;
        const n1 = n % 10;
        if (n > 10 && n < 20) return many;
        if (n1 > 1 && n1 < 5) return few;
        if (n1 === 1) return one;
        return many;
    }

    function fmtTime(sec) {
        sec = Math.max(0, Math.floor(+sec || 0));
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        const s = sec % 60;
        return h > 0
            ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
            : `${m}:${String(s).padStart(2, '0')}`;
    }

    const fmtNum = n => (+n || 0).toLocaleString('ru-RU');

    function currentPick() {
        const g = gameOf(state.game);
        let p = state.pick[g.key];
        if (!p) {
            p = state.pick[g.key] = { stat: 0, level: g.levels ? g.levels[0].key : null };
        }
        return p;
    }

    function boardKey() {
        const g = gameOf(state.game);
        const p = currentPick();
        const st = g.stats[p.stat] || g.stats[0];
        return `${g.key}.${st.key}${st.levels && p.level ? '.' + p.level : ''}`;
    }

    // Значение справа: крупное число + подпись
    function valueCell(kind, row) {
        const v = +row.value || 0;
        switch (kind) {
            case 'time':
                return { main: fmtTime(v), sub: 'лучшее время' };
            case 'wins':
                return { main: fmtNum(v), sub: plural(v, 'победа', 'победы', 'побед') };
            case 'perfect':
                return { main: '×' + fmtNum(v), sub: plural(v, 'раз', 'раза', 'раз') };
            case 'plays':
                return { main: fmtNum(v), sub: plural(v, 'партия', 'партии', 'партий') };
            default: // score
                return { main: fmtNum(v) + (row.approx ? '+' : ''), sub: 'очков' };
        }
    }

    function rowHtml(row, kind, meId) {
        const u = (state.data.users || {})[row.user_id];
        if (!u) return '';
        const nickCls = typeof window.nickColorClasses === 'function' ? window.nickColorClasses(u.nick) : '';
        const val = valueCell(kind, row);
        const avatar = encodeURI(u.avatar || 'images/default-avatar.png').replace(/['"()]/g, c => '%' + c.charCodeAt(0).toString(16));
        const isMe = meId && +row.user_id === +meId;
        const medal = row.rank <= 3 ? ` gr-item--p${row.rank}` : '';
        // у лучшего счёта показываем, сколько раз результат был максимальным
        const extra = kind === 'score' && row.perfect > 0
            ? `<span class="gr-extra" title="Прохождений на максимум">🏆 ×${fmtNum(row.perfect)}</span>` : '';
        return `
            <li class="gr-item${medal}${isMe ? ' gr-item--me' : ''}" data-uid="${+row.user_id}" tabindex="0" role="button" title="Открыть профиль">
                <span class="gr-rank">${+row.rank}</span>
                <span class="gr-avatar" style="background-image:url('${avatar}')"></span>
                <span class="gr-name-wrap">
                    <span class="gr-name${nickCls}">${esc(u.username)}</span>
                    ${isMe ? '<span class="gr-me">ты</span>' : ''}
                    ${extra}
                </span>
                <span class="gr-val"><b>${val.main}</b><small>${val.sub}</small></span>
            </li>`;
    }

    function listHtml() {
        if (state.loading && !state.data) {
            return '<div class="gr-skel"></div><div class="gr-skel"></div><div class="gr-skel"></div><div class="gr-skel"></div><div class="gr-skel"></div>';
        }
        if (state.error && !state.data) {
            return '<div class="gr-empty">Не удалось загрузить рекорды<button type="button" class="gr-retry" data-act="retry">Повторить</button></div>';
        }
        const g = gameOf(state.game);
        const p = currentPick();
        const st = g.stats[p.stat] || g.stats[0];
        const rows = ((state.data && state.data.boards) || {})[boardKey()] || [];
        if (!rows.length) {
            return '<div class="gr-empty">Пока никто не поставил рекорд.<br>Стань первым!</div>';
        }
        let meId = null;
        try { meId = typeof getCurrentUser === 'function' && getCurrentUser() ? getCurrentUser().id : null; } catch (e) {}
        const shown = state.expanded ? rows : rows.slice(0, SHOW_DEFAULT);
        const more = rows.length > SHOW_DEFAULT
            ? `<button type="button" class="gr-more" data-act="more">${state.expanded ? 'Свернуть' : 'Показать топ-' + rows.length}</button>` : '';
        return `<ol class="gr-list">${shown.map(r => rowHtml(r, st.kind, meId)).join('')}</ol>${more}`;
    }

    function render() {
        const box = root();
        if (!box) return;
        const g = gameOf(state.game);
        const p = currentPick();

        const tabs = GAMES.map(x => `
            <button type="button" class="gr-game${x.key === g.key ? ' is-active' : ''}" data-game="${x.key}" title="${esc(x.name)}" aria-label="${esc(x.name)}" aria-pressed="${x.key === g.key}">${x.icon}</button>`).join('');

        const stats = g.stats.length > 1 ? `
            <div class="gr-seg" role="tablist">
                ${g.stats.map((s, i) => `<button type="button" class="gr-seg-btn${i === p.stat ? ' is-active' : ''}" data-stat="${i}">${esc(s.label)}</button>`).join('')}
            </div>` : '';

        const st = g.stats[p.stat] || g.stats[0];
        const levels = g.levels && st.levels ? `
            <div class="gr-levels">
                ${g.levels.map(l => `<button type="button" class="gr-level${l.key === p.level ? ' is-active' : ''}" data-level="${l.key}"><span>${l.icon}</span>${esc(l.name)}</button>`).join('')}
            </div>` : '';

        const subtitle = g.stats.length === 1 ? st.label : '';
        box.innerHTML = `
            <div class="gr-head">
                <span class="gr-head-icon">🏆</span>
                <span class="gr-head-titles">
                    <span class="gr-title">РЕКОРДЫ САЙТА</span>
                    <span class="gr-sub">Лучшие игроки по играм</span>
                </span>
            </div>
            <div class="gr-games">${tabs}</div>
            <div class="gr-game-name">${g.icon} ${esc(g.name)}${subtitle ? `<em>${esc(subtitle)}</em>` : ''}</div>
            ${stats}${levels}
            <div class="gr-body">${listHtml()}</div>`;
    }

    async function load(force) {
        if (state.loading) return;
        if (!force && state.data && Date.now() - state.loadedAt < REFRESH_MS) return;
        state.loading = true;
        state.error = false;
        if (!state.data) render();
        try {
            const res = await fetch('../api/get_game_records.php');
            const json = await res.json();
            if (!json.success) throw new Error(json.error || 'failed');
            state.data = json.data;
            state.loadedAt = Date.now();
        } catch (e) {
            state.error = true;
        }
        state.loading = false;
        render();
    }

    function onClick(e) {
        const t = e.target.closest('[data-game],[data-stat],[data-level],[data-act],.gr-item');
        if (!t) return;
        if (t.dataset.game) {
            state.game = t.dataset.game;
            state.expanded = false;
        } else if (t.dataset.stat !== undefined) {
            currentPick().stat = +t.dataset.stat;
            state.expanded = false;
        } else if (t.dataset.level) {
            currentPick().level = t.dataset.level;
            state.expanded = false;
        } else if (t.dataset.act === 'more') {
            state.expanded = !state.expanded;
        } else if (t.dataset.act === 'retry') {
            load(true);
            return;
        } else if (t.classList.contains('gr-item')) {
            if (typeof window.openUserProfile === 'function') window.openUserProfile(+t.dataset.uid);
            return;
        }
        render();
    }

    function onKey(e) {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('gr-item')) {
            e.preventDefault();
            e.target.click();
        }
    }

    function init() {
        const box = root();
        if (!box || box._grInit) return;
        box._grInit = true;
        box.addEventListener('click', onClick);
        box.addEventListener('keydown', onKey);
        render();

        // Подгружаем/обновляем, когда блок становится видимым:
        // открыли страницу «Игры» или вернулись на главный экран из игры.
        if ('IntersectionObserver' in window) {
            new IntersectionObserver(entries => {
                if (entries.some(en => en.isIntersecting)) load(false);
            }, { threshold: 0.01 }).observe(box);
        } else {
            load(false);
        }
    }

    window.GameRecords = { load: () => load(true), init };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();

/* ============================================================================
   Section: chess multiplayer and Guess games
   ============================================================================ */

// ============================================================
//  MINIGAMES — Шахматы
//  Полноценный шахматный движок + мультиплеер через polling
// ============================================================

// ── Состояние ─────────────────────────────────────────────────
const MG = {
    currentGame:   null,   // данные матча с сервера
    gameId:        null,
    myColor:       null,   // 'white' | 'black'
    board:         null,   // ChessBoard instance
    selected:      null,   // {row,col} выбранная фигура
    validMoves:    [],
    pollTimer:     null,
    inviteId:      null,
    pendingOpponent: null,
    allUsers:      [],
    moveHistory:   [],     // ['e4','e5',...]
    waitingTimer:  null,
};

// ── Учёт сыгранных партий (для ачивок за количество игр) ──────
// Вызывается в конце каждой партии, независимо от результата (победа, поражение, ничья).
// game: 'chess' | 'guess_song' | 'rate_guess' | 'minesweeper' | 'match3'.
// Гостям ничего не отправляется. Сервер ограничивает частоту (api/minigames.php → record_play).
function mgRecordPlay(game) {
    try {
        const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
        if (!user || !user.id) return;
        fetch('../api/minigames.php?action=record_play', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'record_play', user_id: user.id, game: game })
        }).catch(() => {});
    } catch (_) { /* учёт партий не должен ломать игру */ }
}
window.mgRecordPlay = mgRecordPlay;

function mgNewRewardSession() {
    return 'mg_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 12);
}
async function mgAwardCoins(game, sessionId, details = {}) {
    const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
    if (!user || !user.id || !sessionId) return;
    try {
        const res = await fetch('../api/minigames.php?action=reward_minigame', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'reward_minigame', user_id: user.id, game, session_id: sessionId, ...details })
        });
        const data = await res.json();
        if (data.success && typeof data.coins === 'number' && window.CoinsManager) {
            CoinsManager.setBalances(data.coins);
        }
        if (data.success && data.reward > 0) {
            setTimeout(() => GameSound.play('coin'), 500);
            if (typeof showToast === 'function') showToast(`+${data.reward} монет за игру!`, 'coin');
        }
    } catch (e) { console.warn('[Minigames] Не удалось начислить награду:', e); }
}


// ── Инициализация страницы ────────────────────────────────────
function initMinigamesPage() {
    window.chessBotReset && window.chessBotReset();
    mgShowSection('game-select');
    mgLoadOpponents();

    // Если пришли сюда после принятия приглашения — сразу открываем игру
    if (window._pendingChessGameId) {
        const gameId = window._pendingChessGameId;
        window._pendingChessGameId = null;
        mgJoinGame(gameId);
        return;
    }

    // Проверяем, нет ли уже активной игры
    const user = getCurrentUser();
    if (!user) return;
    fetch(`../api/minigames.php?action=get_my_game&user_id=${user.id}`)
        .then(r => r.json())
        .then(data => {
            if (data.success && data.game) {
                mgJoinGame(data.game.id);
            }
        }).catch(() => {});
}

// ── Секции ────────────────────────────────────────────────────
function mgShowSection(name) {
    ['mg-game-select','mg-chess-opponent','mg-waiting','mg-chess-board-wrap','mg-game-over'].forEach(id => {
        const el = document.getElementById(id);
        if (el) { el.style.display = 'none'; el.style.paddingTop = ''; }
    });
    const target = document.getElementById(`mg-${name}`);
    if (target) target.style.display = name === 'chess-board-wrap' ? 'flex' : 'block';

    // Скрываем заголовок страницы когда игра активна, показываем на главном экране
    const header = document.querySelector('#minigames-page .page-header-new');
    const isHome = name === 'game-select';
    if (header) header.style.display = isHome ? '' : 'none';
    // Отступ сверху вместо заголовка
    if (target && !isHome) target.style.paddingTop = '16px';
}

// ── Выбор игры ────────────────────────────────────────────────
function mgSelectGame(game) {
    if (game === 'chess') {
        mgShowSection('chess-opponent');
        mgLoadOpponents();
    }
}

function mgBackToSelect() {
    mgStopPoll();
    window.chessBotReset && window.chessBotReset();
    MG.lastMove = null;
    MG.currentGame = null; MG.gameId = null; MG.myColor = null;
    MG.selected = null; MG.validMoves = []; MG.moveHistory = [];
    if (MG.board) { MG.board = null; }
    mgShowSection('game-select');
}

// ── Загрузка соперников ───────────────────────────────────────
async function mgLoadOpponents() {
    const user = getCurrentUser();
    if (!user) return;
    const container = document.getElementById('mg-opponents-list');
    if (!container) return;
    container.innerHTML = '<div class="mg-loading">Загрузка артистов...</div>';
    try {
        const data = await apiGetUsers();
        MG.allUsers = (data || []).filter(u => u.id !== user.id);
        mgRenderOpponents(MG.allUsers);
    } catch(e) {
        container.innerHTML = '<div class="mg-loading" style="color:var(--accent-primary)">Не удалось загрузить</div>';
    }
}

function mgRenderOpponents(users) {
    const container = document.getElementById('mg-opponents-list');
    if (!container) return;
    if (!users.length) { container.innerHTML = '<div class="mg-loading">Артистов не найдено</div>'; return; }
    container.innerHTML = '';
    users.forEach(u => {
        const el = document.createElement('div');
        el.className = 'mg-opponent-item';
        const av = u.avatar
            ? `<img src="${u.avatar}" alt="" class="mg-opp-avatar-img">`
            : `<div class="mg-opp-avatar-placeholder">${u.username.charAt(0).toUpperCase()}</div>`;
        el.innerHTML = `
            <div class="mg-opp-avatar">${av}</div>
            <div class="mg-opp-info">
                <div class="mg-opp-name">${u.username}</div>
                <div class="mg-opp-sub">${u.songs_count || 0} треков</div>
            </div>
            <button class="mg-challenge-btn" onclick="mgChallengeUser(${u.id},'${u.username}')">Вызвать ♟</button>
        `;
        container.appendChild(el);
    });
}

function mgFilterOpponents(query) {
    const q = query.toLowerCase();
    const filtered = q ? MG.allUsers.filter(u => u.username.toLowerCase().includes(q)) : MG.allUsers;
    mgRenderOpponents(filtered);
}

// ── Вызов соперника ───────────────────────────────────────────
async function mgChallengeUser(toId, toName) {
    const user = getCurrentUser();
    if (!user) { navigateTo('login'); return; }
    try {
        const res  = await fetch('../api/minigames.php?action=invite', {
            method: 'POST', headers: {'Content-Type':'application/json'},
            body: JSON.stringify({user_id: user.id, to_user: toId})
        });
        const data = await res.json();
        if (!data.success) { showPlayNotification?.('Ошибка', data.error || 'Не удалось отправить вызов', 'error'); return; }
        MG.inviteId = data.invite_id;
        MG.pendingOpponent = {id: toId, name: toName};
        document.getElementById('mg-waiting-name').textContent = toName;
        mgShowSection('waiting');
        // Поллим — ждём принятия
        MG.waitingTimer = setInterval(mgPollInviteAccepted, 3000);
    } catch(e) {
        showPlayNotification?.('Ошибка', 'Не удалось отправить вызов', 'error');
    }
}

async function mgPollInviteAccepted() {
    const user = getCurrentUser();
    if (!user || !MG.inviteId) return;
    try {
        // Ищем активную игру для этого пользователя
        const res  = await fetch(`../api/minigames.php?action=get_my_game&user_id=${user.id}`);
        const data = await res.json();
        if (data.success && data.game) {
            clearInterval(MG.waitingTimer);
            mgJoinGame(data.game.id);
        }
    } catch(e) {}
}

function mgCancelInvite() {
    clearInterval(MG.waitingTimer);
    MG.inviteId = null;
    mgShowSection('chess-opponent');
}

// ── Присоединиться к игре ─────────────────────────────────────
async function mgJoinGame(gameId) {
    const user = getCurrentUser();
    if (!user) return;
    clearInterval(MG.waitingTimer);
    window.chessBotReset && window.chessBotReset();   // выходим из режима «против бота»
    try {
        const res  = await fetch(`../api/minigames.php?action=get_game&game_id=${gameId}`);
        if (!res.ok) {
            showPlayNotification?.('Ошибка', `Сервер вернул ${res.status}`, 'error');
            return;
        }
        const data = await res.json();
        if (!data.success || !data.game) { showPlayNotification?.('Ошибка', 'Игра не найдена', 'error'); return; }
        const game = data.game;
        MG.gameId  = gameId;
        MG.rewardSession = `chess_${gameId}`;
        MG.currentGame = game;
        MG.myColor = (parseInt(game.white_id) === user.id) ? 'white' : 'black';
        MG.moveHistory = game.moves ? game.moves.split(',').filter(Boolean) : [];
        mgShowSection('chess-board-wrap');
        mgInitBoard(game);
        mgStartPoll();
    } catch(e) {
        showPlayNotification?.('Ошибка', 'Не удалось загрузить игру', 'error');
    }
}

// ── Инициализация доски ───────────────────────────────────────
function mgInitBoard(game) {
    // Заполняем имена и аватары
    document.getElementById('mg-name-white').textContent = game.white_name;
    document.getElementById('mg-name-black').textContent = game.black_name;
    mgSetAvatar('mg-avatar-white', game.white_avatar, game.white_name);
    mgSetAvatar('mg-avatar-black', game.black_avatar, game.black_name);

    // Создаём движок и рисуем доску
    GameSound.play('start');
    MG.board = new ChessEngine(game.fen);
    mgRenderBoard();
    mgUpdateStatus();
    mgRenderMoveHistory();
    mgUpdateTurnDots();
}

function mgSetAvatar(id, src, name) {
    const el = document.getElementById(id);
    if (!el) return;
    if (src) {
        el.innerHTML = `<img src="${src}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
    } else {
        el.textContent = name ? name.charAt(0).toUpperCase() : '?';
    }
}

// ── Рендер доски ──────────────────────────────────────────────
function mgRenderBoard() {
    const boardEl = document.getElementById('mg-board');
    if (!boardEl || !MG.board) return;
    boardEl.innerHTML = '';

    const flipped = MG.myColor === 'black';

    // Координаты
    const coordsLeft = document.getElementById('mg-coords-left');
    const coordsBottom = document.getElementById('mg-coords-bottom');
    if (coordsLeft) {
        coordsLeft.innerHTML = '';
        for (let r = 0; r < 8; r++) {
            const rank = flipped ? (r + 1) : (8 - r);
            const span = document.createElement('span');
            span.textContent = rank;
            coordsLeft.appendChild(span);
        }
    }
    if (coordsBottom) {
        coordsBottom.innerHTML = '';
        for (let c = 0; c < 8; c++) {
            const file = flipped ? (7 - c) : c;
            const span = document.createElement('span');
            span.textContent = String.fromCharCode(97 + file);
            coordsBottom.appendChild(span);
        }
    }

    const validSet = new Set(MG.validMoves.map(m => `${m.row},${m.col}`));
    const game = MG.currentGame;
    const isMyTurn = game && game.turn === MG.myColor;

    for (let visualRow = 0; visualRow < 8; visualRow++) {
        for (let visualCol = 0; visualCol < 8; visualCol++) {
            const row = flipped ? (7 - visualRow) : visualRow;
            const col = flipped ? (7 - visualCol) : visualCol;

            const cell = document.createElement('div');
            const light = (row + col) % 2 === 0;
            cell.className = `mg-cell ${light ? 'mg-cell--light' : 'mg-cell--dark'}`;
            cell.dataset.row = row;
            cell.dataset.col = col;

            // Подсветки
            if (MG.selected && MG.selected.row === row && MG.selected.col === col) {
                cell.classList.add('mg-cell--selected');
            }
            if (validSet.has(`${row},${col}`)) {
                cell.classList.add('mg-cell--valid');
                const piece = MG.board.getPiece(row, col);
                if (piece) cell.classList.add('mg-cell--capture');
            }

            // Последний ход
            if (MG.lastMove) {
                if ((MG.lastMove.fromRow===row && MG.lastMove.fromCol===col) ||
                    (MG.lastMove.toRow===row && MG.lastMove.toCol===col)) {
                    cell.classList.add('mg-cell--last-move');
                }
            }

            const piece = MG.board.getPiece(row, col);
            if (piece) {
                const span = document.createElement('span');
                span.className = 'mg-piece';
                span.textContent = PIECE_UNICODE[piece] || '';
                span.dataset.piece = piece;
                cell.appendChild(span);
            }

            if (isMyTurn && piece && pieceColor(piece) === MG.myColor) {
                cell.classList.add('mg-cell--clickable');
            }
            if (validSet.has(`${row},${col}`)) {
                cell.classList.add('mg-cell--clickable');
            }

            cell.addEventListener('click', () => mgCellClick(row, col));
            boardEl.appendChild(cell);
        }
    }
}

// ── Клик по клетке ────────────────────────────────────────────
// Звук хода: мат/шах, превращение пешки, рокировка, взятие или обычный ход
function mgMoveSound(result, captured, piece, fromCol, toCol, promo) {
    let name = 'move';
    const isCastle = !!piece && piece.toLowerCase() === 'k' && Math.abs(toCol - fromCol) === 2;
    if (result && (result.checkmate || result.check)) name = 'check';
    else if (promo) name = 'promote';
    else if (isCastle) name = 'castle';
    else if (captured) name = 'capture';
    GameSound.play(name);
}

function mgCellClick(row, col) {
    if (!MG.board || !MG.currentGame) return;
    const game = MG.currentGame;
    if (game.status !== 'active') return;
    if (game.turn !== MG.myColor) return;

    const piece = MG.board.getPiece(row, col);
    const validSet = new Set(MG.validMoves.map(m => `${m.row},${m.col}`));

    // Клик на допустимый ход
    if (MG.selected && validSet.has(`${row},${col}`)) {
        mgMakeMove(MG.selected.row, MG.selected.col, row, col);
        return;
    }

    // Выбор своей фигуры
    if (piece && pieceColor(piece) === MG.myColor) {
        MG.selected = {row, col};
        MG.validMoves = MG.board.getValidMoves(row, col);
        GameSound.play('select');
        mgRenderBoard();
        return;
    }

    // Снятие выделения
    MG.selected = null;
    MG.validMoves = [];
    mgRenderBoard();
}

// ── Совершить ход ─────────────────────────────────────────────
async function mgMakeMove(fromRow, fromCol, toRow, toCol) {
    const user = getCurrentUser();
    if (!user) return;

    const fromAlg = toAlgebraic(fromCol, fromRow);
    const toAlg   = toAlgebraic(toCol, toRow);
    const piece   = MG.board.getPiece(fromRow, fromCol);

    // Промоушен пешки
    let promo = '';
    const isPawn = piece && piece.toLowerCase() === 'p';
    const isPromoRow = (MG.myColor === 'white' && toRow === 0) || (MG.myColor === 'black' && toRow === 7);
    if (isPawn && isPromoRow) {
        promo = await mgPromotionDialog();
        if (!promo) { MG.selected=null; MG.validMoves=[]; mgRenderBoard(); return; }
    }

    // Для партии с ботом: ход пешкой или взятие обнуляют счётчик правила 50 ходов
    const botResetClock = isPawn || !!MG.board.getPiece(toRow, toCol);

    // Взятие: фигура на целевой клетке или пешка уходит по диагонали на пустую клетку (на проходе)
    const wasCapture = !!MG.board.getPiece(toRow, toCol) || (isPawn && fromCol !== toCol);

    // Применяем ход локально
    const result = MG.board.applyMove(fromRow, fromCol, toRow, toCol, promo);
    MG.lastMove = {fromRow, fromCol, toRow, toCol};
    mgMoveSound(result, wasCapture, piece, fromCol, toCol, promo);

    // Определяем нотацию хода
    const moveNotation = fromAlg + toAlg + promo;
    MG.moveHistory.push(moveNotation);

    // Определяем статус
    const newTurn = MG.myColor === 'white' ? 'black' : 'white';
    let newStatus = 'active';
    if (result.checkmate) newStatus = MG.myColor === 'white' ? 'white_wins' : 'black_wins';
    else if (result.stalemate) {
        newStatus = 'draw';
        if (MG.bot) MG.bot.drawReason = 'Пат — у бота нет ходов, но нет и шаха';
    }
    else if (MG.bot) {
        // Ничья по правилам: недостаточно материала, повторение, 50 ходов
        const reason = window.chessBotRegisterMove(newTurn, botResetClock);
        if (reason) { newStatus = 'draw'; MG.bot.drawReason = reason; }
    }

    MG.currentGame.turn = newTurn;
    MG.currentGame.status = newStatus;
    MG.selected = null;
    MG.validMoves = [];
    mgRenderBoard();
    mgUpdateStatus();
    mgRenderMoveHistory();
    mgUpdateTurnDots();

    // Если конец игры — показываем экран
    if (newStatus !== 'active') {
        setTimeout(() => mgShowGameOver(newStatus), 800);
    }

    // Партия с ботом локальная: на сервер ничего не отправляем, ход делает бот
    if (MG.bot) {
        if (newStatus === 'active') window.chessBotTakeTurn();
        return;
    }

    // Отправляем ход на сервер
    try {
        await fetch('../api/minigames.php?action=move', {
            method: 'POST', headers: {'Content-Type':'application/json'},
            body: JSON.stringify({
                user_id: user.id, game_id: MG.gameId,
                from: fromAlg, to: toAlg, promo,
                fen: MG.board.toFEN(newTurn),
                status: newStatus, turn: newTurn
            })
        });
    } catch(e) { console.error('move send error:', e); }
}

// ── Диалог промоушена ─────────────────────────────────────────
function mgPromotionDialog() {
    return new Promise(resolve => {
        const overlay = document.createElement('div');
        overlay.className = 'mg-promo-overlay';
        const pieces = MG.myColor === 'white'
            ? [['Q','♛'],['R','♜'],['B','♝'],['N','♞']]
            : [['q','♛'],['r','♜'],['b','♝'],['n','♞']];
        overlay.innerHTML = `
            <div class="mg-promo-dialog">
                <div class="mg-promo-title">Выбери фигуру</div>
                <div class="mg-promo-pieces">
                    ${pieces.map(([v,u]) => `<button class="mg-promo-btn" data-val="${v}">${u}</button>`).join('')}
                </div>
            </div>`;
        overlay.querySelectorAll('.mg-promo-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                overlay.remove();
                resolve(btn.dataset.val);
            });
        });
        document.body.appendChild(overlay);
    });
}

// ── Поллинг состояния от сервера ──────────────────────────────
function mgStartPoll() {
    mgStopPoll();
    MG.pollTimer = setInterval(mgPollGame, 2500);
}

function mgStopPoll() {
    if (MG.pollTimer) { clearInterval(MG.pollTimer); MG.pollTimer = null; }
}

async function mgPollGame() {
    if (!MG.gameId) return;
    try {
        const res  = await fetch(`../api/minigames.php?action=get_game&game_id=${MG.gameId}`);
        const data = await res.json();
        if (!data.success || !data.game) return;
        const game = data.game;

        // Обновляем только если пришло что-то новое (по ходу или статусу)
        const prevFen    = MG.currentGame?.fen || '';
        const prevStatus = MG.currentGame?.status || 'active';
        const prevDraw   = MG.currentGame?.draw_offer || 'none';

        MG.currentGame = game;

        // Если пришёл новый ход от соперника
        if (game.fen !== prevFen && game.turn === MG.myColor) {
            // Парсим новый FEN
            const oldBoard = MG.board;
            MG.board = new ChessEngine(game.fen);
            MG.moveHistory = game.moves ? game.moves.split(',').filter(Boolean) : [];
            // Вычисляем последний ход из истории
            if (game.moves) {
                const lastMoveStr = game.moves.split(',').filter(Boolean).slice(-1)[0];
                if (lastMoveStr && lastMoveStr.length >= 4) {
                    const fc = lastMoveStr.charCodeAt(0) - 97;
                    const fr = 8 - parseInt(lastMoveStr[1]);
                    const tc = lastMoveStr.charCodeAt(2) - 97;
                    const tr = 8 - parseInt(lastMoveStr[3]);
                    MG.lastMove = {fromRow:fr, fromCol:fc, toRow:tr, toCol:tc};
                    // Звук хода соперника (по старой доске определяем, было ли взятие)
                    const movedPiece = oldBoard && oldBoard.getPiece(fr, fc);
                    const wasCapture = !!oldBoard && (!!oldBoard.getPiece(tr, tc) ||
                        (!!movedPiece && movedPiece.toLowerCase() === 'p' && fc !== tc));
                    mgMoveSound({ check: MG.board.isInCheck(MG.myColor) }, wasCapture, movedPiece, fc, tc,
                        lastMoveStr.length > 4 ? lastMoveStr[4] : '');
                }
            }
            MG.selected = null; MG.validMoves = [];
            mgRenderBoard();
            mgUpdateStatus();
            mgRenderMoveHistory();
            mgUpdateTurnDots();
        }

        // Предложение ничьи от соперника
        const drawOfferSide = game.draw_offer;
        const opponentSide  = MG.myColor === 'white' ? 'black' : 'white';
        const drawBar = document.getElementById('mg-draw-offer-bar');
        if (drawBar) {
            drawBar.style.display = (drawOfferSide === opponentSide && prevDraw !== opponentSide) ? 'flex' : 'none';
        }

        // Конец игры
        if (game.status !== 'active' && prevStatus === 'active') {
            mgStopPoll();
            setTimeout(() => mgShowGameOver(game.status), 600);
        }
    } catch(e) {}
}

// ── Сдаться ───────────────────────────────────────────────────
async function mgResign() {
    if (!confirm('Ты точно хочешь сдаться?')) return;
    if (MG.bot) {
        // Локальная партия: останавливаем бота и завершаем игру
        MG.bot.token = -1;
        const st = MG.myColor === 'white' ? 'resigned_white' : 'resigned_black';
        MG.currentGame.status = st;
        mgShowGameOver(st);
        return;
    }
    const user = getCurrentUser();
    if (!user || !MG.gameId) return;
    mgStopPoll();
    try {
        const res  = await fetch('../api/minigames.php?action=resign', {
            method:'POST', headers:{'Content-Type':'application/json'},
            body: JSON.stringify({user_id: user.id, game_id: MG.gameId})
        });
        const data = await res.json();
        if (data.success) mgShowGameOver(data.status);
    } catch(e) {}
}

// ── Предложить ничью ──────────────────────────────────────────
async function mgOfferDraw() {
    const user = getCurrentUser();
    if (!user || !MG.gameId) return;
    try {
        await fetch('../api/minigames.php?action=draw_offer', {
            method:'POST', headers:{'Content-Type':'application/json'},
            body: JSON.stringify({user_id: user.id, game_id: MG.gameId})
        });
        showPlayNotification?.('Ничья предложена', 'Ожидаем ответа соперника', 'info');
        document.getElementById('mg-btn-draw').disabled = true;
        document.getElementById('mg-btn-draw').textContent = '🤝 Ничья предложена';
    } catch(e) {}
}

async function mgRespondDraw(accept) {
    const user = getCurrentUser();
    if (!user || !MG.gameId) return;
    const drawBar = document.getElementById('mg-draw-offer-bar');
    if (drawBar) drawBar.style.display = 'none';
    try {
        await fetch('../api/minigames.php?action=draw_respond', {
            method:'POST', headers:{'Content-Type':'application/json'},
            body: JSON.stringify({user_id: user.id, game_id: MG.gameId, accept})
        });
        if (accept) { mgStopPoll(); mgShowGameOver('draw'); }
    } catch(e) {}
}

// ── Экран конца игры ──────────────────────────────────────────
function mgShowGameOver(status) {
    mgStopPoll();
    const user = getCurrentUser();
    const game = MG.currentGame;
    if (!game || !user) return;
    mgRecordPlay('chess');
    if (!MG.rewardSession) MG.rewardSession = mgNewRewardSession();
    mgAwardCoins('chess', MG.rewardSession, { moves: MG.moveHistory.length });
    MG.rewardSession = null;

    const isWhite = MG.myColor === 'white';
    let icon  = '🏆';
    let title = '';
    let sub   = '';
    let isWin = false;

    if (status === 'draw') {
        icon = '🤝'; title = 'Ничья'; sub = 'Партия завершена вничью';
    } else if (status === 'white_wins') {
        if (isWhite) { icon='🏆'; title='Победа!'; sub='Ты поставил мат чёрным'; isWin=true; }
        else         { icon='💀'; title='Поражение'; sub='Белые поставили тебе мат'; }
    } else if (status === 'black_wins') {
        if (!isWhite) { icon='🏆'; title='Победа!'; sub='Ты поставил мат белым'; isWin=true; }
        else          { icon='💀'; title='Поражение'; sub='Чёрные поставили тебе мат'; }
    } else if (status === 'resigned_white') {
        if (!isWhite) { icon='🏆'; title='Победа!'; sub='Соперник сдался'; isWin=true; }
        else          { icon='🏳'; title='Сдался'; sub='Ты сдал партию'; }
    } else if (status === 'resigned_black') {
        if (isWhite)  { icon='🏆'; title='Победа!'; sub='Соперник сдался'; isWin=true; }
        else          { icon='🏳'; title='Сдался'; sub='Ты сдал партию'; }
    }

    if (MG.bot && status === 'draw' && MG.bot.drawReason) sub = MG.bot.drawReason;
    if (MG.bot) { sub = (isWin ? 'Ты обыграл бота · ' : '') + sub; }

    // Победы над лёгким ботом не засчитываются; над средним и сложным — идут в статистику и ачивки
    if (isWin && (!MG.bot || MG.bot.level !== 'easy')) {
        fetch('../api/minigames.php?action=record_win', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'record_win', user_id: user.id, game: 'chess' })
        }).catch(() => {});
    }

    GameSound.play(status === 'draw' ? 'draw' : (isWin ? 'win' : 'lose'));

    document.getElementById('mg-over-icon').textContent  = icon;
    document.getElementById('mg-over-title').textContent = title;
    document.getElementById('mg-over-sub').textContent   = sub;
    const rematchBtn = document.getElementById('mg-rematch-btn');
    if (rematchBtn) rematchBtn.style.display = MG.bot ? '' : 'none';
    mgShowSection('game-over');
}

// ── Статус и UI ───────────────────────────────────────────────
function mgUpdateStatus() {
    const statusEl = document.getElementById('mg-chess-status');
    if (!statusEl || !MG.currentGame) return;
    const game = MG.currentGame;
    if (game.status !== 'active') {
        statusEl.textContent = game.status === 'draw' ? 'Ничья' : 'Игра завершена';
        return;
    }
    const isMyTurn = game.turn === MG.myColor;
    const inCheck  = MG.board && MG.board.isInCheck(game.turn);
    if (inCheck) {
        statusEl.textContent = isMyTurn ? '⚠️ Тебе шах!' : '⚠️ Шах сопернику';
        statusEl.classList.add('mg-chess-status--check');
    } else {
        statusEl.textContent = isMyTurn ? 'Твой ход' : (MG.bot ? 'Бот думает…' : 'Ход соперника…');
        statusEl.classList.remove('mg-chess-status--check');
    }

    // Кнопки
    const drawBtn   = document.getElementById('mg-btn-draw');
    const resignBtn = document.getElementById('mg-btn-resign');
    if (drawBtn)   { drawBtn.disabled   = !isMyTurn; drawBtn.textContent = '🤝 Ничья'; drawBtn.style.display = MG.bot ? 'none' : ''; }
    if (resignBtn) { resignBtn.disabled = false; }
}

function mgUpdateTurnDots() {
    const game = MG.currentGame;
    if (!game) return;
    const dotW = document.getElementById('mg-dot-white');
    const dotB = document.getElementById('mg-dot-black');
    if (dotW) dotW.classList.toggle('mg-turn-dot--active', game.turn === 'white');
    if (dotB) dotB.classList.toggle('mg-turn-dot--active', game.turn === 'black');
}

function mgRenderMoveHistory() {
    const el = document.getElementById('mg-move-history');
    if (!el) return;
    if (!MG.moveHistory.length) { el.innerHTML = '<span style="opacity:.4">Ходов пока нет</span>'; return; }
    let html = '';
    for (let i = 0; i < MG.moveHistory.length; i += 2) {
        const num = Math.floor(i/2) + 1;
        const w   = MG.moveHistory[i]   || '';
        const b   = MG.moveHistory[i+1] || '';
        html += `<span class="mg-move-pair"><b>${num}.</b> ${w}${b ? ' '+b : ''}</span>`;
    }
    el.innerHTML = html;
    el.scrollTop = el.scrollHeight;
}

// ── Вызов из уведомлений (respondChessInvite → mgJoinGame) ───
// mgJoinGame уже определена выше

// ── Утилиты ───────────────────────────────────────────────────
function toAlgebraic(col, row) {
    return String.fromCharCode(97 + col) + (8 - row);
}

function pieceColor(piece) {
    return piece === piece.toUpperCase() ? 'white' : 'black';
}

const PIECE_UNICODE = {
    'K':'♔','Q':'♕','R':'♖','B':'♗','N':'♘','P':'♙',
    'k':'♚','q':'♛','r':'♜','b':'♝','n':'♞','p':'♟'
};

// ================================================================
//  CHESS ENGINE — полная реализация правил шахмат
// ================================================================
class ChessEngine {
    constructor(fen) {
        this.board     = Array.from({length:8}, () => Array(8).fill(null));
        this.turn      = 'white';
        this.castling  = {wK:true, wQ:true, bK:true, bQ:true};
        this.enPassant = null; // {row, col}
        this.halfMove  = 0;
        this.fullMove  = 1;
        this.parseFEN(fen);
    }

    parseFEN(fen) {
        const parts = fen.split(' ');
        const rows  = parts[0].split('/');
        for (let r = 0; r < 8; r++) {
            let c = 0;
            for (const ch of rows[r]) {
                if (/\d/.test(ch)) { c += parseInt(ch); }
                else { this.board[r][c] = ch; c++; }
            }
        }
        this.turn = (parts[1] === 'b') ? 'black' : 'white';
        const cast = parts[2] || '-';
        this.castling = {
            wK: cast.includes('K'), wQ: cast.includes('Q'),
            bK: cast.includes('k'), bQ: cast.includes('q')
        };
        if (parts[3] && parts[3] !== '-') {
            const fc = parts[3].charCodeAt(0) - 97;
            const fr = 8 - parseInt(parts[3][1]);
            this.enPassant = {row:fr, col:fc};
        } else { this.enPassant = null; }
        this.halfMove = parseInt(parts[4] || 0);
        this.fullMove = parseInt(parts[5] || 1);
    }

    toFEN(turnOverride) {
        let fen = '';
        for (let r = 0; r < 8; r++) {
            let empty = 0;
            for (let c = 0; c < 8; c++) {
                const p = this.board[r][c];
                if (p) { if (empty) { fen += empty; empty = 0; } fen += p; }
                else empty++;
            }
            if (empty) fen += empty;
            if (r < 7) fen += '/';
        }
        const t = turnOverride || this.turn;
        fen += ` ${t === 'white' ? 'w' : 'b'} `;
        let cast = '';
        if (this.castling.wK) cast += 'K';
        if (this.castling.wQ) cast += 'Q';
        if (this.castling.bK) cast += 'k';
        if (this.castling.bQ) cast += 'q';
        fen += (cast || '-') + ' ';
        fen += this.enPassant
            ? String.fromCharCode(97+this.enPassant.col)+(8-this.enPassant.row)
            : '-';
        fen += ` ${this.halfMove} ${this.fullMove}`;
        return fen;
    }

    getPiece(row, col) { return this.board[row]?.[col] || null; }

    // Все псевдо-легальные ходы для фигуры
    // attackOnly=true — режим проверки атаки клетки: без рокировки (иначе королей
    // рекурсивно проверяют друг на друга) и пешки «бьют» обе диагонали, а не ходят вперёд
    getPseudoMoves(row, col, attackOnly = false) {
        const piece = this.board[row][col];
        if (!piece) return [];
        const color = pieceColor(piece);
        const type  = piece.toLowerCase();
        const moves = [];

        const add = (r, c) => {
            if (r < 0 || r > 7 || c < 0 || c > 7) return false;
            const target = this.board[r][c];
            if (target && pieceColor(target) === color) return false;
            moves.push({row:r, col:c});
            return !target; // false = blocked (capture)
        };

        const slide = (dr, dc) => {
            for (let i=1; i<8; i++) { if (!add(row+dr*i, col+dc*i)) break; }
        };

        if (type === 'p' && attackOnly) {
            const dir = color === 'white' ? -1 : 1;
            for (const dc of [-1, 1]) {
                const tr = row + dir, tc = col + dc;
                if (tr >= 0 && tr <= 7 && tc >= 0 && tc <= 7) moves.push({row: tr, col: tc});
            }
        }
        else if (type === 'p') {
            const dir   = color === 'white' ? -1 : 1;
            const start = color === 'white' ? 6 : 1;
            // Ход вперёд
            if (!this.board[row+dir]?.[col]) {
                moves.push({row:row+dir, col});
                if (row === start && !this.board[row+2*dir]?.[col])
                    moves.push({row:row+2*dir, col});
            }
            // Взятие по диагонали
            for (const dc of [-1,1]) {
                const tr = row+dir, tc = col+dc;
                if (tr<0||tr>7||tc<0||tc>7) continue;
                const t = this.board[tr][tc];
                if (t && pieceColor(t) !== color) moves.push({row:tr, col:tc});
                if (this.enPassant && this.enPassant.row===tr && this.enPassant.col===tc)
                    moves.push({row:tr, col:tc});
            }
        }
        else if (type === 'n') {
            for (const [dr,dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]])
                add(row+dr, col+dc);
        }
        else if (type === 'b') { slide(-1,-1); slide(-1,1); slide(1,-1); slide(1,1); }
        else if (type === 'r') { slide(-1,0); slide(1,0); slide(0,-1); slide(0,1); }
        else if (type === 'q') {
            slide(-1,-1); slide(-1,1); slide(1,-1); slide(1,1);
            slide(-1,0); slide(1,0); slide(0,-1); slide(0,1);
        }
        else if (type === 'k') {
            for (const [dr,dc] of [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]])
                add(row+dr, col+dc);
            // Рокировка
            if (!attackOnly && color === 'white' && row === 7 && col === 4) {
                if (this.castling.wK && !this.board[7][5] && !this.board[7][6]
                    && !this.isSquareAttacked(7,4,'black') && !this.isSquareAttacked(7,5,'black') && !this.isSquareAttacked(7,6,'black'))
                    moves.push({row:7, col:6, castle:'wK'});
                if (this.castling.wQ && !this.board[7][3] && !this.board[7][2] && !this.board[7][1]
                    && !this.isSquareAttacked(7,4,'black') && !this.isSquareAttacked(7,3,'black') && !this.isSquareAttacked(7,2,'black'))
                    moves.push({row:7, col:2, castle:'wQ'});
            }
            if (!attackOnly && color === 'black' && row === 0 && col === 4) {
                if (this.castling.bK && !this.board[0][5] && !this.board[0][6]
                    && !this.isSquareAttacked(0,4,'white') && !this.isSquareAttacked(0,5,'white') && !this.isSquareAttacked(0,6,'white'))
                    moves.push({row:0, col:6, castle:'bK'});
                if (this.castling.bQ && !this.board[0][3] && !this.board[0][2] && !this.board[0][1]
                    && !this.isSquareAttacked(0,4,'white') && !this.isSquareAttacked(0,3,'white') && !this.isSquareAttacked(0,2,'white'))
                    moves.push({row:0, col:2, castle:'bQ'});
            }
        }
        return moves;
    }

    // Легальные ходы (не приводят к шаху королю)
    getValidMoves(row, col) {
        const piece = this.board[row][col];
        if (!piece) return [];
        const color = pieceColor(piece);
        return this.getPseudoMoves(row, col).filter(m => {
            const clone = this.clone();
            clone._applyMoveRaw(row, col, m.row, m.col, '', m.castle);
            return !clone.isInCheck(color);
        });
    }

    isSquareAttacked(row, col, byColor) {
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                const p = this.board[r][c];
                if (!p || pieceColor(p) !== byColor) continue;
                const ms = this.getPseudoMoves(r, c, true);
                if (ms.some(m => m.row===row && m.col===col)) return true;
            }
        }
        return false;
    }

    isInCheck(color) {
        // Находим короля
        const king = color === 'white' ? 'K' : 'k';
        for (let r=0;r<8;r++) for (let c=0;c<8;c++)
            if (this.board[r][c]===king) return this.isSquareAttacked(r,c,color==='white'?'black':'white');
        return false;
    }

    hasAnyLegalMove(color) {
        for (let r=0;r<8;r++) for (let c=0;c<8;c++) {
            const p = this.board[r][c];
            if (p && pieceColor(p)===color && this.getValidMoves(r,c).length>0) return true;
        }
        return false;
    }

    // Применить ход (для расчётов, без смены turn)
    _applyMoveRaw(fr, fc, tr, tc, promo, castle) {
        const piece = this.board[fr][fc];
        // En passant
        if (piece && piece.toLowerCase()==='p' && fc!==tc && !this.board[tr][tc]) {
            this.board[fr][tc] = null;
        }
        // Рокировка
        if (castle) {
            if (castle==='wK') { this.board[7][5]='R'; this.board[7][7]=null; }
            if (castle==='wQ') { this.board[7][3]='R'; this.board[7][0]=null; }
            if (castle==='bK') { this.board[0][5]='r'; this.board[0][7]=null; }
            if (castle==='bQ') { this.board[0][3]='r'; this.board[0][0]=null; }
        }
        this.board[tr][tc] = promo
            ? (pieceColor(piece)==='white' ? promo.toUpperCase() : promo.toLowerCase())
            : piece;
        this.board[fr][fc] = null;
    }

    applyMove(fr, fc, tr, tc, promo) {
        const piece = this.board[fr][fc];
        if (!piece) return {};

        // En passant
        if (piece.toLowerCase()==='p' && fc!==tc && !this.board[tr][tc]) {
            this.board[fr][tc] = null;
        }

        // Находим рокировку
        const castle = this.getPseudoMoves(fr,fc).find(m=>m.row===tr&&m.col===tc)?.castle||'';

        this._applyMoveRaw(fr, fc, tr, tc, promo, castle);

        // En passant state
        if (piece.toLowerCase()==='p' && Math.abs(tr-fr)===2) {
            this.enPassant = {row:(fr+tr)/2, col:fc};
        } else { this.enPassant = null; }

        // Рокировочные права
        if (piece==='K') { this.castling.wK=false; this.castling.wQ=false; }
        if (piece==='k') { this.castling.bK=false; this.castling.bQ=false; }
        if (fc===0 && fr===7) this.castling.wQ=false;
        if (fc===7 && fr===7) this.castling.wK=false;
        if (fc===0 && fr===0) this.castling.bQ=false;
        if (fc===7 && fr===0) this.castling.bK=false;

        const opponent = this.turn === 'white' ? 'black' : 'white';
        this.turn = opponent;
        if (opponent==='white') this.fullMove++;

        const checkmate  = this.isInCheck(opponent) && !this.hasAnyLegalMove(opponent);
        const stalemate  = !this.isInCheck(opponent) && !this.hasAnyLegalMove(opponent);
        const check      = this.isInCheck(opponent);
        return {checkmate, stalemate, check};
    }

    clone() {
        const c = new ChessEngine('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
        c.board    = this.board.map(r => [...r]);
        c.turn     = this.turn;
        c.castling = {...this.castling};
        c.enPassant = this.enPassant ? {...this.enPassant} : null;
        return c;
    }
}

// ═══════════════════════════════════════════════════════════
//  УГАДАЙ ТРЕК — GuessTrack
// ═══════════════════════════════════════════════════════════

const GT = {
    difficulty: null,    // 'easy' | 'medium' | 'hard'
    rewardSession: null,
    allTracks:  [],      // треки прошедшие фильтр (для игры)
    searchPool: [],      // ВСЕ треки для поиска в поле ввода
    searchPoolValid: [], // валидные треки (полный каталог), порядок = рейтинг DESC
    queue:      [],      // 20 треков для текущей игры
    qIdx:       0,       // текущий трек (0-19)
    score:      0,
    results:    [],      // [{track, correct, answer}]
    audio:      null,    // Audio instance
    playing:    false,
    answered:   false,
    attemptsLeft: 3,
    selectedSuggestion: null,
    selectedSuggestionLoad: null, // Promise дозагрузки полных данных (tags/album) выбранной подсказки
    guessHistory: [],             // ответы текущего вопроса: [{track, status}] — по ним фильтруется поиск
};

const GT_SNIPPET = { easy: 2.0, medium: 2.0, hard: 1.0 };
const GT_TOTAL   = 20;
const GT_POINTS  = 100; // за правильный ответ

// Патчим mgSelectGame для поддержки 'guess'
const _mgSelectGameOrig = mgSelectGame;
window.mgSelectGame = function(game) {
    if (game === 'guess') {
        mgShowSection_hideAll();
        gtShowScreen('gt-difficulty');
    } else {
        _mgSelectGameOrig(game);
    }
};

function mgShowSection_hideAll() {
    ['mg-game-select','mg-chess-opponent','mg-waiting','mg-chess-board-wrap','mg-game-over',
     'gt-difficulty','gt-game','gt-result'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });
    const header = document.querySelector('#minigames-page .page-header-new');
    if (header) header.style.display = 'none';
}

// Перехватываем mgShowSection чтобы скрывать GT-экраны тоже
const _mgShowSectionOrig = mgShowSection;
window.mgShowSection = function(name) {
    ['gt-difficulty','gt-game','gt-result'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });
    _mgShowSectionOrig(name);
};

function gtShowScreen(id) {
    ['mg-game-select','mg-chess-opponent','mg-waiting','mg-chess-board-wrap','mg-game-over',
     'gt-difficulty','gt-game','gt-result'].forEach(sid => {
        const el = document.getElementById(sid);
        if (el) { el.style.display = 'none'; el.style.paddingTop = ''; }
    });
    const el = document.getElementById(id);
    if (el) { el.style.display = 'block'; if (id !== 'mg-game-select') el.style.paddingTop = '16px'; }

    // Показываем заголовок только на главном экране
    const header = document.querySelector('#minigames-page .page-header-new');
    if (header) header.style.display = id === 'mg-game-select' ? '' : 'none';
}

function gtQuit() {
    gtStopAudio();
    gtShowScreen('gt-difficulty');
}

function gtReplay() {
    gtStartGame(GT.difficulty);
}

// ── Запуск игры ───────────────────────────────────────────
async function gtStartGame(difficulty) {
    GT.difficulty = difficulty;
    GT.rewardSession = mgNewRewardSession();
    GT.score      = 0;
    GT.qIdx       = 0;
    GT.results    = [];
    gtStopAudio();

    gtShowScreen('gt-game');
    const zone = document.getElementById('gt-answer-zone');
    zone.innerHTML = '<div style="text-align:center;color:var(--text-muted);padding:20px">Загрузка треков...</div>';

    try {
        // Шаг 1: грузим лёгкий список (id, title, artist) — один раз на сессию
        // get_tracks_light.php отдаёт треки уже отсортированными по t.rating DESC,
        // поэтому порядок в массиве соответствует рейтингу (индекс 0 = топ-1).
        if (!GT.searchPool.length) {
            zone.innerHTML = '<div style="text-align:center;color:var(--text-muted);padding:20px">Загрузка каталога...</div>';
            const res = await fetch('../api/get_tracks_light.php');
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            if (!data.success) throw new Error(data.error || 'Ошибка загрузки каталога');
            GT.searchPool = data.data; // id + title + artist для поиска (полный каталог — доступен во всех режимах)
            GT.searchPoolValid = GT.searchPool.filter(t => gtIsValidTrack(t)); // валидные, порядок по рейтингу сохранён
        }

        // Пул треков для самой игры зависит от сложности:
        // easy — топ-200 по рейтингу, medium — топ-400, hard — весь каталог
        const GT_POOL_LIMIT = { easy: 200, medium: 400, hard: null };
        const limit = GT_POOL_LIMIT[GT.difficulty];
        GT.allTracks = limit ? GT.searchPoolValid.slice(0, limit) : GT.searchPoolValid;

        if (GT.allTracks.length < 4) {
            zone.innerHTML = '<div style="color:#ff5555;text-align:center">Недостаточно треков на сайте</div>';
            return;
        }

        // Шаг 2: выбираем 20 случайных и грузим только их с аудио
        zone.innerHTML = '<div style="text-align:center;color:var(--text-muted);padding:20px">Загрузка треков...</div>';
        const sample = gtShuffle([...GT.allTracks]).slice(0, GT_TOTAL);
        const ids = sample.map(t => t.id).join(',');
        const res2 = await fetch(`../api/get_tracks_by_ids.php?ids=${ids}`);
        if (!res2.ok) throw new Error(`HTTP ${res2.status}`);
        const data2 = await res2.json();
        if (!data2.success) throw new Error(data2.error || 'Ошибка загрузки треков');
        GT.queue = data2.data.filter(t => t.audio);

        if (GT.queue.length < 4) {
            zone.innerHTML = '<div style="color:#ff5555;text-align:center">Недостаточно треков с аудио</div>';
            return;
        }

        gtRenderQuestion();
        gtPreloadNext(); // предзагружаем второй трек пока игрок слушает первый
        gtPrecalcGains(GT.queue); // считаем gain для всех треков в фоне
    } catch(e) {
        zone.innerHTML = `<div style="color:#ff5555;text-align:center">Ошибка загрузки: ${e.message}</div>`;
    }
}

// ── Рендер вопроса ────────────────────────────────────────
function gtRenderQuestion() {
    const track = GT.queue[GT.qIdx];
    GT.answered = false;
    GT.attemptsLeft = 3;
    GT.playing = false;
    GT.selectedSuggestion = null;
    GT.guessHistory = [];
    gtStopAudio();

    // Прогресс
    const pct = (GT.qIdx / GT_TOTAL) * 100;
    document.getElementById('gt-progress').style.width = pct + '%';
    document.getElementById('gt-counter').textContent  = `${GT.qIdx + 1} / ${GT_TOTAL}`;
    document.getElementById('gt-score').textContent    = `${GT.score} очков`;

    // Кнопка плеера
    const playBtn = document.getElementById('gt-play-btn');
    playBtn.textContent = '▶ СЛУШАТЬ';
    playBtn.disabled    = false;
    playBtn.className   = 'gt-play-btn';

    // Таймер-бар
    document.getElementById('gt-timer-bar').style.transition = 'none';
    document.getElementById('gt-timer-bar').style.width = '100%';
    document.getElementById('gt-hint-text').textContent = 'Нажми, чтобы услышать отрывок';

    // Фидбэк, подсказки и кнопка "далее"
    const fb = document.getElementById('gt-feedback');
    fb.style.display = 'none';
    document.getElementById('gt-next-btn').style.display = 'none';
    const oldHints = document.getElementById('gt-hint-blocks');
    if (oldHints) oldHints.remove();

    // Зона ответа
    const zone = document.getElementById('gt-answer-zone');
    if (GT.difficulty === 'easy') {
        gtRenderChoices(zone, track);
    } else {
        gtRenderInput(zone);
    }

    // Предзагружаем следующий трек пока игрок думает над текущим
    gtPreloadNext();
}

// ── Легкий: 4 варианта ────────────────────────────────────
function gtRenderChoices(zone, correct) {
    // Выбираем 3 случайных неправильных
    const others = gtShuffle(GT.allTracks.filter(t => t.id !== correct.id)).slice(0, 3);
    const options = gtShuffle([correct, ...others]);

    zone.innerHTML = '';
    const grid = document.createElement('div');
    grid.className = 'gt-choices-grid';

    options.forEach(opt => {
        const btn = document.createElement('button');
        btn.className = 'gt-choice-btn';
        MusicAwards.mark(btn, 'track', opt.id);
        btn.dataset.id = opt.id;
        btn.innerHTML = `<span>${opt.title || 'Без названия'}</span><span class="gt-choice-artist">${opt.artist || ''}</span>`;
        btn.addEventListener('click', () => gtAnswerChoice(opt, correct, grid));
        grid.appendChild(btn);
    });
    zone.appendChild(grid);
}

function gtAnswerChoice(chosen, correct, grid) {
    if (GT.answered) return;
    GT.answered = true;

    const isCorrect = chosen.id === correct.id;

    // Красим кнопки
    grid.querySelectorAll('.gt-choice-btn').forEach(btn => {
        btn.disabled = true;
        if (parseInt(btn.dataset.id) === correct.id) btn.classList.add('gt-choice-btn--correct');
        else if (parseInt(btn.dataset.id) === chosen.id && !isCorrect) btn.classList.add('gt-choice-btn--wrong');
    });

    GameSound.play(isCorrect ? 'correct' : 'wrong');
    gtShowFeedback(isCorrect, correct);
    if (isCorrect) GT.score += GT_POINTS;
    GT.results.push({ track: correct, correct: isCorrect, answer: chosen.title });
    document.getElementById('gt-score').textContent = `${GT.score} очков`;
    document.getElementById('gt-next-btn').style.display = 'block';
    setTimeout(() => { const btn = document.getElementById('gt-next-btn'); if(btn) btn.scrollIntoView({behavior:'smooth', block:'nearest'}); }, 150);
}

// ── Средний/Сложный: ввод ────────────────────────────────
function gtRenderInput(zone) {
    zone.innerHTML = '';

    // Попытки
    const attRow = document.createElement('div');
    attRow.className = 'gt-attempts-row';
    attRow.id = 'gt-attempts-row';
    for (let i = 0; i < 3; i++) {
        const dot = document.createElement('div');
        dot.className = 'gt-attempt-dot gt-attempt-dot--left';
        dot.id = `gt-dot-${i}`;
        attRow.appendChild(dot);
    }
    const attLabel = document.createElement('span');
    attLabel.style.cssText = 'font-size:12px;color:var(--text-muted)';
    attLabel.textContent = 'попытки';
    attRow.appendChild(attLabel);
    zone.appendChild(attRow);

    // Обёртка с поиском
    const wrap = document.createElement('div');
    wrap.className = 'gt-input-wrap';

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'gt-answer-input';
    input.placeholder = 'Введи название трека...';
    input.id = 'gt-answer-input';
    input.autocomplete = 'off';

    const sugg = document.createElement('div');
    sugg.className = 'gt-suggestions';
    sugg.id = 'gt-suggestions';
    sugg.style.display = 'none';

    wrap.appendChild(input);
    wrap.appendChild(sugg);
    zone.appendChild(wrap);

    // Пояснение, что поиск сужается подсказками (появляется после первого ответа)
    const searchNote = document.createElement('div');
    searchNote.className = 'gt-search-note';
    searchNote.id = 'gt-search-note';
    searchNote.style.display = 'none';
    zone.appendChild(searchNote);

    // Кнопка
    const btn = document.createElement('button');
    btn.className = 'gt-submit-btn';
    btn.id = 'gt-submit-btn';
    btn.textContent = 'ОТВЕТИТЬ';
    btn.addEventListener('click', gtSubmitAnswer);
    zone.appendChild(btn);

    // Поиск
    input.addEventListener('input', gtOnInputChange);
    input.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); gtSubmitAnswer(); }
    });
}

function gtOnInputChange() {
    const val = document.getElementById('gt-answer-input').value.trim().toLowerCase();
    const sugg = document.getElementById('gt-suggestions');
    GT.selectedSuggestion = null;

    if (val.length < 1) { sugg.style.display = 'none'; return; }

    const pool = GT.searchPool.length ? GT.searchPool : GT.allTracks;
    const textMatches = pool
        .filter(t => (t.title || '').toLowerCase().includes(val) || (t.artist || '').toLowerCase().includes(val));

    if (!textMatches.length) { sugg.style.display = 'none'; return; }

    // Показываем только треки, подходящие под уже полученные подсказки
    const matches = textMatches.filter(gtMatchesHints);

    sugg.innerHTML = '';
    if (!matches.length) {
        const empty = document.createElement('div');
        empty.className = 'gt-suggestion-empty';
        empty.textContent = 'Нет треков, подходящих под подсказки';
        sugg.appendChild(empty);
        sugg.style.display = 'block';
        return;
    }
    matches.forEach(t => {
        const item = document.createElement('div');
        item.className = 'gt-suggestion-item';
        MusicAwards.mark(item, 'track', t.id);
        item.innerHTML = `<span class="gt-suggestion-title">${t.title || 'Без названия'}</span><span class="gt-suggestion-artist">${t.artist || ''}</span>`;
        item.addEventListener('mousedown', async e => {
            e.preventDefault();
            document.getElementById('gt-answer-input').value = t.title || '';
            sugg.style.display = 'none';
            // Берём полные данные (tags, album_title) — сначала из очереди, иначе догружаем
            const fromQueue = GT.queue.find(q => q.id === t.id);
            GT.selectedSuggestionLoad = null;
            if (fromQueue) {
                GT.selectedSuggestion = fromQueue;
            } else if (t._fullLoaded) {
                GT.selectedSuggestion = t;
            } else {
                GT.selectedSuggestion = t; // временно, пока грузим
                // Сохраняем промис загрузки — gtSubmitAnswer дождётся его перед
                // показом подсказок, иначе при быстром сабмите альбом/жанры
                // остаются пустыми (light-данные их не содержат).
                GT.selectedSuggestionLoad = (async () => {
                    try {
                        const res = await fetch(`../api/get_tracks_by_ids.php?ids=${t.id}`);
                        const data = await res.json();
                        if (data.success && data.data[0]) {
                            Object.assign(t, data.data[0]);
                            t._fullLoaded = true;
                            GT.selectedSuggestion = t;
                        }
                    } catch {}
                })();
            }
        });
        sugg.appendChild(item);
    });
    sugg.style.display = 'block';
}

async function gtSubmitAnswer() {
    if (GT.answered) return;
    const correct = GT.queue[GT.qIdx];
    const input   = document.getElementById('gt-answer-input');
    if (!input) return;

    // Если полные данные (tags/album) выбранной подсказки ещё грузятся —
    // ждём, иначе подсказки по альбому/жанрам покажутся пустыми.
    if (GT.selectedSuggestionLoad) {
        const submitBtn = document.getElementById('gt-submit-btn');
        if (submitBtn) submitBtn.disabled = true;
        try { await GT.selectedSuggestionLoad; } catch {}
        GT.selectedSuggestionLoad = null;
        if (submitBtn) submitBtn.disabled = false;
        if (GT.answered) return; // на случай, если состояние успело измениться за время ожидания
    }

    const chosen = GT.selectedSuggestion || { title: input.value.trim(), id: -1 };
    if (!chosen.title) return;

    const isCorrect = chosen.id === correct.id ||
        chosen.title.trim().toLowerCase() === (correct.title || '').trim().toLowerCase();

    // Показываем блок подсказок после каждого ответа
    gtShowHintBlock(chosen, correct);

    if (isCorrect) {
        GT.answered = true;
        GameSound.play('correct');
        gtShowFeedback(true, correct);
        GT.score += GT_POINTS;
        GT.results.push({ track: correct, correct: true, answer: chosen.title });
        document.getElementById('gt-score').textContent = `${GT.score} очков`;
        document.getElementById('gt-next-btn').style.display = 'block';
        setTimeout(() => { const btn = document.getElementById('gt-next-btn'); if(btn) btn.scrollIntoView({behavior:'smooth', block:'nearest'}); }, 150);
        input.disabled = true;
        document.getElementById('gt-submit-btn').disabled = true;
        document.getElementById('gt-suggestions').style.display = 'none';
        return;
    }

    // Неверно — тратим попытку
    GameSound.play('wrong');
    GT.attemptsLeft--;
    const dotIdx = 3 - GT.attemptsLeft - 1;
    const dot = document.getElementById(`gt-dot-${dotIdx}`);
    if (dot) { dot.classList.remove('gt-attempt-dot--left'); dot.classList.add('gt-attempt-dot--used'); }

    if (GT.attemptsLeft <= 0) {
        GT.answered = true;
        gtShowFeedback(false, correct);
        GT.results.push({ track: correct, correct: false, answer: chosen.title });
        document.getElementById('gt-score').textContent = `${GT.score} очков`;
        document.getElementById('gt-next-btn').style.display = 'block';
        setTimeout(() => { const btn = document.getElementById('gt-next-btn'); if(btn) btn.scrollIntoView({behavior:'smooth', block:'nearest'}); }, 150);
        input.disabled = true;
        document.getElementById('gt-submit-btn').disabled = true;
        document.getElementById('gt-suggestions').style.display = 'none';
    } else {
        // Очищаем поле, ждём следующей попытки
        input.value = '';
        GT.selectedSuggestion = null;
        gtUpdateSearchNote();
        document.getElementById('gt-suggestions').style.display = 'none';
        setTimeout(() => {
            const hintWrap = document.getElementById('gt-hint-blocks');
            if (hintWrap) hintWrap.scrollIntoView({behavior:'smooth', block:'nearest'});
        }, 150);
    }
}

// ── Фидбэк ────────────────────────────────────────────────
function gtShowFeedback(isCorrect, track) {
    const fb = document.getElementById('gt-feedback');
    fb.style.display = 'block';
    if (isCorrect) {
        fb.className = 'gt-feedback gt-feedback--correct';
        fb.innerHTML = `✅ Правильно! +${GT_POINTS} очков<div class="gt-feedback-answer">${track.title} — ${track.artist || ''}</div>`;
    } else {
        fb.className = 'gt-feedback gt-feedback--wrong';
        fb.innerHTML = `❌ Неверно!<div class="gt-feedback-answer">Правильный ответ: ${track.title} — ${track.artist || ''}</div>`;
    }
}

// ── Блок подсказок (средний/сложный) ─────────────────────
function gtShowHintBlock(chosen, correct) {
    // Контейнер подсказок
    let wrap = document.getElementById('gt-hint-blocks');
    if (!wrap) {
        wrap = document.createElement('div');
        wrap.id = 'gt-hint-blocks';
        wrap.className = 'gt-hint-blocks';
        // Вставляем в конец answer-zone (после кнопки "Ответить")
        const zone = document.getElementById('gt-answer-zone');
        zone.appendChild(wrap);
    }

    // Угаданный трек.
    // Приоритет — сам объект chosen: к моменту клика по подсказке (gtOnInputChange)
    // он уже может содержать полные данные (tags, album_title, feat_artists),
    // подгруженные через get_tracks_by_ids.php — даже если трек вне топ-200/400
    // (GT.allTracks) и не входит в текущие 20 треков раунда (GT.queue).
    const chosenHasFullData = chosen && (chosen.tags !== undefined || chosen.album_title !== undefined || chosen._fullLoaded);
    const chosenTrack = chosenHasFullData
        ? chosen
        : (GT.queue.find(t => t.id === chosen.id)
            || GT.allTracks.find(t => t.id === chosen.id)
            || GT.searchPool.find(t => t.id === chosen.id));

    const chosenArtists = chosenTrack ? gtTrackArtists(chosenTrack) : [];
    const chosenTags    = chosenTrack ? gtSplitList(chosenTrack.tags) : [];

    // Статусы полей считает общая функция — по ней же фильтруется поиск
    const status = gtCompareTracks(chosenTrack, correct);

    // Запоминаем ответ и его подсказки: поиск покажет только треки,
    // для которых эти подсказки были бы точно такими же
    if (chosenTrack && chosenTrack.id > 0 && !GT.guessHistory.some(h => h.track.id === chosenTrack.id)) {
        GT.guessHistory.push({ track: chosenTrack, status });
    }

    const fields = [
        { label: '🎵 Название', chosenVal: chosen.title || '—', status: status.title },
        { label: '🎤 Артист',   chosenVal: chosenArtists.join(', ') || '—', status: status.artist },
        { label: '💿 Альбом',   chosenVal: (chosenTrack && chosenTrack.album_title) ? chosenTrack.album_title : '—', status: status.album },
        { label: '🏷 Жанры',    chosenVal: chosenTags.join(', ') || '—', status: status.genres },
    ];

    const row = document.createElement('div');
    row.className = 'gt-hint-row';
    MusicAwards.mark(row, 'track', chosenTrack?.id);
    fields.forEach(f => {
        const cell = document.createElement('div');
        cell.className = `gt-hint-cell gt-hint-cell--${f.status}`;
        cell.innerHTML = `<div class="gt-hint-label">${f.label}</div><div class="gt-hint-value">${f.chosenVal}</div>`;
        row.appendChild(cell);
    });
    wrap.appendChild(row);
}

// ── Сравнение треков по полям подсказок ───────────────────
// Единая логика: «какие подсказки увидит игрок, если он ответил guess,
// а загадан target». По ней строятся и сами подсказки, и фильтр поиска.
function gtSplitList(str) {
    return (str || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
}

function gtTrackArtists(t) {
    const list = [t.artist || ''];
    if (t.feat_artists) t.feat_artists.split(', ').forEach(a => { if (a) list.push(a); });
    return list;
}

function gtSameSet(a, b) {
    return JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
}

function gtCompareTracks(guess, target) {
    if (!guess) return { title: 'wrong', artist: 'wrong', album: 'wrong', genres: 'wrong' };

    const title = (guess.title || '').trim().toLowerCase() === (target.title || '').trim().toLowerCase()
        ? 'correct' : 'wrong';

    const tA = gtTrackArtists(target).map(a => a.toLowerCase());
    const gA = gtTrackArtists(guess).map(a => a.toLowerCase());
    const artist = gtSameSet(tA, gA) ? 'correct'
        : (gA.some(a => tA.includes(a)) || tA.some(a => gA.includes(a))) ? 'partial' : 'wrong';

    let album = 'wrong';
    if (guess.album_title && target.album_title
        && guess.album_title.toLowerCase() === target.album_title.toLowerCase()) album = 'correct';

    const tT = gtSplitList(target.tags);
    const gT = gtSplitList(guess.tags);
    let genres = 'wrong';
    if (tT.length && gT.length) {
        genres = gtSameSet(gT, tT) ? 'correct' : (gT.some(t => tT.includes(t)) ? 'partial' : 'wrong');
    }

    return { title, artist, album, genres };
}

// Подходит ли трек-кандидат под все подсказки текущего вопроса:
// для каждого прошлого ответа подсказки должны получиться ровно такими же,
// какие игрок уже увидел. Загаданный трек этому условию удовлетворяет всегда.
function gtMatchesHints(candidate) {
    for (const h of GT.guessHistory) {
        const s = gtCompareTracks(h.track, candidate);
        if (s.title !== h.status.title || s.artist !== h.status.artist) return false;
        // Если сервер ещё не отдаёт альбом/жанры в общем списке — эти поля не фильтруем
        if (candidate.album_title !== undefined && s.album  !== h.status.album)  return false;
        if (candidate.tags        !== undefined && s.genres !== h.status.genres) return false;
    }
    return true;
}

function gtUpdateSearchNote() {
    const note = document.getElementById('gt-search-note');
    if (!note) return;
    if (!GT.guessHistory.length) { note.style.display = 'none'; return; }
    const pool = GT.searchPool.length ? GT.searchPool : GT.allTracks;
    const left = pool.filter(gtMatchesHints).length;
    note.textContent = `🔎 В поиске только треки, подходящие под подсказки · осталось ${left}`;
    note.style.display = 'block';
}

// ── Фильтр треков для игры ────────────────────────────────
function gtIsValidTrack(t) {
    const title = (t.title || '').trim();
    if (!title) return false;
    if (!/\p{L}/u.test(title)) return false;
    return true;
}

// Ищет первый громкий участок в треке (пропускает тишину в начале).
// Возвращает время в секундах откуда начинать воспроизведение.
// Проверяет окна по WINDOW_SEC, считает тишиной если RMS < SILENCE_THRESHOLD.
function gtFindStartOffset(decoded, windowSec = 0.5, silenceThreshold = 0.005) {
    const sampleRate  = decoded.sampleRate;
    const channelData = decoded.getChannelData(0);
    const windowSize  = Math.floor(windowSec * sampleRate);
    const totalWindows = Math.floor(decoded.length / windowSize);

    for (let w = 0; w < totalWindows; w++) {
        const from = w * windowSize;
        const to   = from + windowSize;
        let sumSq  = 0;
        for (let i = from; i < to; i++) sumSq += channelData[i] * channelData[i];
        const rms = Math.sqrt(sumSq / windowSize);
        if (rms >= silenceThreshold) {
            return w * windowSec; // нашли первый громкий участок
        }
    }
    return 0; // весь трек тихий — начинаем с начала
}

// ── Web Audio контекст для нормализации (один на всю игру) ───────────────────
let GT_audioCtx = null;
function gtGetAudioCtx() {
    if (!GT_audioCtx || GT_audioCtx.state === 'closed') {
        GT_audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (GT_audioCtx.state === 'suspended') GT_audioCtx.resume();
    return GT_audioCtx;
}

// Считаем RMS по центральным 60% трека — пропускаем тихие fade-in/out
function gtCalcRMS(decoded) {
    const ch   = decoded.getChannelData(0);
    const len  = ch.length;
    const from = Math.floor(len * 0.2);
    const to   = Math.floor(len * 0.8);
    let sumSq  = 0;
    for (let i = from; i < to; i++) sumSq += ch[i] * ch[i];
    return Math.sqrt(sumSq / (to - from));
}

// Считаем gain для всех треков очереди параллельно, в фоне
// Максимум 3 одновременных fetch чтобы не перегружать сеть
async function gtPrecalcGains(queue) {
    const TARGET_RMS = 0.126;
    const CONCURRENCY = 3;

    const calcOne = async (track) => {
        if (track._gainValue != null) return; // уже посчитан
        try {
            const res     = await fetch(track.audio);
            const buf     = await res.arrayBuffer();
            const ctx     = gtGetAudioCtx();
            const decoded = await ctx.decodeAudioData(buf);
            const rms     = gtCalcRMS(decoded);
            const rawGain = rms > 0.0001 ? TARGET_RMS / rms : 1;
            track._gainValue   = Math.min(Math.max(rawGain, 0.5), 4.0);
            track._startOffset = gtFindStartOffset(decoded); // откуда начинать
        } catch {
            track._gainValue   = 1;
            track._startOffset = 0;
        }
    };

    // Запускаем по CONCURRENCY штук за раз
    for (let i = 0; i < queue.length; i += CONCURRENCY) {
        await Promise.all(queue.slice(i, i + CONCURRENCY).map(calcOne));
    }
}

// ── Воспроизведение отрывка ───────────────────────────────
async function gtPlaySnippet() {
    if (GT.audio && GT.audio.paused) GT.playing = false;
    if (GT.playing) return;
    const track = GT.queue[GT.qIdx];
    if (!track) { console.error('[GT] No track at index', GT.qIdx); return; }
    if (!track.audio) { console.error('[GT] Track has no audio field:', track); return; }

    const snippetLen = GT_SNIPPET[GT.difficulty];
    const playBtn    = document.getElementById('gt-play-btn');
    const timerBar   = document.getElementById('gt-timer-bar');
    const hintText   = document.getElementById('gt-hint-text');

    if (typeof audioPlayer !== 'undefined' && !audioPlayer.paused) audioPlayer.pause();

    GT.playing = true;
    playBtn.textContent  = '⏳ Загрузка...';
    playBtn.className    = 'gt-play-btn gt-play-btn--playing';
    playBtn.disabled     = true;
    hintText.textContent = 'Буферизация...';

    const loadTimeout = setTimeout(() => {
        if (!GT.playing) return;
        hintText.textContent = 'Не удалось загрузить аудио';
        playBtn.textContent  = '▶ ПОПРОБОВАТЬ СНОВА';
        playBtn.className    = 'gt-play-btn';
        playBtn.disabled     = false;
        GT.playing = false;
    }, 10000);

    // Вспомогательная функция запуска воспроизведения (используется и в основном пути и в фолбэке)
    const runPlayback = (audio) => {
        if (!GT.playing || GT.audio !== audio) return;
        playBtn.textContent  = '🎵 ИГРАЕТ...';
        hintText.textContent = `Отрывок: ${snippetLen} сек`;
        timerBar.style.transition = 'none';
        timerBar.style.width = '100%';
        requestAnimationFrame(() => requestAnimationFrame(() => {
            timerBar.style.transition = `width ${snippetLen}s linear`;
            timerBar.style.width = '0%';
        }));
        if (track._startOffset) audio.currentTime = track._startOffset;
        audio.play().catch(() => {});
        const stopTimer = setTimeout(() => {
            gtStopAudio();
            playBtn.textContent  = '▶ СНОВА';
            playBtn.className    = 'gt-play-btn';
            playBtn.disabled     = GT.answered;
            hintText.textContent = 'Можно послушать ещё раз';
        }, snippetLen * 1000);
        audio.addEventListener('ended', () => {
            clearTimeout(stopTimer);
            gtStopAudio();
            playBtn.textContent = '▶ СНОВА';
            playBtn.className   = 'gt-play-btn';
            playBtn.disabled    = GT.answered;
        }, { once: true });
    };

    try {
        // Считаем gain один раз на трек и кэшируем
        if (track._gainValue == null) {
            const res     = await fetch(track.audio);
            const buf     = await res.arrayBuffer();
            const ctx     = gtGetAudioCtx();
            const decoded = await ctx.decodeAudioData(buf);
            const rms     = gtCalcRMS(decoded);
            // Целевой RMS ≈ -18 dBFS (0.126); gain зажат между 0.5× и 4×
            const TARGET_RMS  = 0.126;
            const rawGain     = rms > 0.0001 ? TARGET_RMS / rms : 1;
            track._gainValue  = Math.min(Math.max(rawGain, 0.5), 4.0);
        }

        clearTimeout(loadTimeout);
        if (!GT.playing) return;

        const ctx       = gtGetAudioCtx();
        const audio     = track._preloadAudio || new Audio(track.audio);
        track._preloadAudio = null;
        audio.crossOrigin = 'anonymous';
        GT.audio = audio;

        const mediaNode = ctx.createMediaElementSource(audio);
        const gainNode  = ctx.createGain();
        gainNode.gain.value = track._gainValue;
        mediaNode.connect(gainNode);
        gainNode.connect(ctx.destination);

        if (audio.readyState >= 3) {
            runPlayback(audio);
        } else {
            audio.addEventListener('canplay', () => runPlayback(audio), { once: true });
            if (audio.readyState === 0) audio.load();
        }

    } catch (e) {
        clearTimeout(loadTimeout);
        console.warn('[GT] Normalization failed, fallback to plain Audio:', e);
        // Фолбэк — обычный Audio без нормализации
        const audio = new Audio(track.audio);
        audio.volume = 1;
        GT.audio = audio;
        if (audio.readyState >= 3) {
            runPlayback(audio);
        } else {
            audio.addEventListener('canplay', () => runPlayback(audio), { once: true });
            audio.load();
        }
    }
}

function gtStopAudio() {
    GT.playing = false;
    if (GT.audio) {
        GT.audio.pause();
        GT.audio.src = '';
        GT.audio = null;
    }
    // Сбрасываем AudioContext если завис (например после вкладки в фоне)
    if (GT_audioCtx && GT_audioCtx.state === 'suspended') {
        GT_audioCtx.resume().catch(() => {});
    }
}

// Предзагружаем аудио следующего трека в очереди
function gtPreloadNext() {
    const next = GT.queue[GT.qIdx + 1];
    if (next?.audio && !next._preloaded) {
        next._preloaded = true;
        const audio = new Audio();
        audio.preload = 'auto';
        audio.src = next.audio;
        next._preloadAudio = audio; // gtPlaySnippet подхватит готовый объект
    }
}

// ── Следующий трек / конец ────────────────────────────────
function gtNextTrack() {
    gtStopAudio();
    GT.qIdx++;
    if (GT.qIdx >= GT_TOTAL) {
        gtShowResults();
    } else {
        gtRenderQuestion();
    }
}

// ── Итоги ────────────────────────────────────────────────
function gtShowResults() {
    gtShowScreen('gt-result');

    const total   = GT.results.length;
    const correct = GT.results.filter(r => r.correct).length;
    const pct     = Math.round((correct / total) * 100);

    document.getElementById('gt-res-score').textContent = GT.score;
    GameSound.play(pct === 100 ? 'record' : pct >= 60 ? 'win' : 'lose');

    let emoji, title, sub;
    if (pct === 100) { emoji='🏆'; title='ИДЕАЛЬНО!'; sub='Ты знаешь все треки!'; }
    else if (pct >= 80) { emoji='🔥'; title='ОТЛИЧНО!'; sub=`${correct} из ${total} правильно — настоящий меломан`; }
    else if (pct >= 60) { emoji='👍'; title='НЕПЛОХО!'; sub=`${correct} из ${total} — есть куда расти`; }
    else if (pct >= 40) { emoji='😅'; title='СОЙДЁТ'; sub=`${correct} из ${total} — слушай больше!`; }
    else { emoji='💀'; title='ПРОВАЛ'; sub=`Только ${correct} из ${total} — учи треки!`; }

    document.getElementById('gt-res-emoji').textContent = emoji;
    document.getElementById('gt-res-title').textContent = title;
    document.getElementById('gt-res-sub').textContent   = sub;

    // Сыгранная партия — для ачивок за количество игр
    mgRecordPlay('guess_song');
    mgAwardCoins('guess_song', GT.rewardSession, { difficulty: GT.difficulty, score: GT.score });
    GT.rewardSession = null;

    // Записываем победу (100% правильных ответов)
    if (pct === 100) {
        const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
        if (user) {
            const gameKey = `guess_song_${GT.difficulty}`;
            fetch('../api/minigames.php?action=record_win', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'record_win', user_id: user.id, game: gameKey })
            }).catch(() => {});
        }
    }

    // Лучший результат по сложности — для вкладки «Игровая статистика» в профиле
    {
        const scoreUser = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
        if (scoreUser && GT.difficulty) {
            fetch('../api/minigames.php?action=record_gt_score', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'record_gt_score', user_id: scoreUser.id, difficulty: GT.difficulty, score: GT.score })
            }).catch(() => {});
        }
    }

    // Обновляем лейбл максимума
    const maxEl = document.querySelector('.gt-result-score-label');
    if (maxEl) maxEl.textContent = `очков из ${GT_TOTAL * GT_POINTS}`;

    // Список треков
    const list = document.getElementById('gt-res-list');
    list.innerHTML = '';
    GT.results.forEach((r, i) => {
        const item = document.createElement('div');
        item.className = `gt-result-item ${r.correct ? 'gt-result-item--correct' : 'gt-result-item--wrong'}`;
        MusicAwards.mark(item, 'track', r.track.id);
        item.innerHTML = `
            <div class="gt-result-icon">${r.correct ? '✅' : '❌'}</div>
            <div class="gt-result-info">
                <div class="gt-result-track">${i+1}. ${r.track.title || 'Без названия'}</div>
                <div class="gt-result-artist">${r.track.artist || ''}</div>
            </div>`;
        list.appendChild(item);
    });
}

// ── Утилиты ───────────────────────────────────────────────
function gtShuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}
// ============================================================
//  УГАДАЙ ОЦЕНКУ  (rg-*)
// ============================================================

// ── Константы ─────────────────────────────────────────────
const RG_TOTAL      = 10;
const RG_MAX_POINTS = 200;

// Формула очков: крутое квадратичное убывание
// diff=0 → 200, diff=2 → ~180, diff=5 → ~128, diff=10 → ~42, diff≥15 → 0
// Округляется до 5
function rgCalcPoints(diff) {
    const raw = RG_MAX_POINTS * Math.max(0, 1 - Math.pow(diff / 15, 2));
    return Math.round(raw / 5) * 5;
}

// ── Состояние ─────────────────────────────────────────────
const RG = {
    rewardSession: null,
    queue:      [],
    qIdx:       0,
    score:      0,
    results:    [],
    answered:   false,
    allRatings: [],
    allTracks:  [],
};

// ── Перехватываем mgSelectGame ─────────────────────────────
const _mgSelectGame_rg_orig = window.mgSelectGame;
window.mgSelectGame = function(game) {
    if (game === 'rateGuess') {
        rgStartGame();
    } else {
        _mgSelectGame_rg_orig(game);
    }
};

// Добавляем rg-экраны во все hide-all перехватчики
const _mgShowSectionAll_rg = window.mgShowSection_hideAll;
window.mgShowSection_hideAll = function() {
    _mgShowSectionAll_rg && _mgShowSectionAll_rg();
    ['rg-game', 'rg-result'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });
};

const _mgShowSection_rg = window.mgShowSection;
window.mgShowSection = function(name) {
    ['rg-game', 'rg-result'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });
    _mgShowSection_rg(name);
};

// ── Утилита показа экрана ──────────────────────────────────
function rgShowScreen(id) {
    ['mg-game-select','mg-chess-opponent','mg-waiting','mg-chess-board-wrap','mg-game-over',
     'gt-difficulty','gt-game','gt-result','rg-game','rg-result'].forEach(sid => {
        const el = document.getElementById(sid);
        if (el) { el.style.display = 'none'; el.style.paddingTop = ''; }
    });
    const el = document.getElementById(id);
    if (el) { el.style.display = 'block'; el.style.paddingTop = '16px'; }
    const header = document.querySelector('#minigames-page .page-header-new');
    if (header) header.style.display = 'none';
}

function rgQuit()   { rgStopAudio(); mgBackToSelect(); }
function rgReplay() { rgStartGame(); }

// ── Старт игры ─────────────────────────────────────────────
async function rgStartGame() {
    RG.rewardSession = mgNewRewardSession();
    RG.qIdx     = 0;
    RG.score    = 0;
    RG.results  = [];
    RG.answered = false;

    rgShowScreen('rg-game');
    rgUpdateHeader();

    // Показываем лоадер пока грузим
    document.getElementById('rg-track-title').textContent  = 'Загрузка...';
    document.getElementById('rg-track-artist').textContent = '';
    document.getElementById('rg-confirm-btn').disabled = true;

    try {
        if (!RG.allRatings.length) {
            const res  = await fetch('../api/get_all_tracks_ratings.php');
            const data = await res.json();
            if (data.success) RG.allRatings = data.tracks;
        }
        if (!RG.allTracks.length) {
            const res2  = await fetch('../api/get_tracks_light.php');
            const data2 = await res2.json();
            if (data2.success) RG.allTracks = data2.data;
        }
    } catch(e) {
        console.warn('[RG] Ошибка загрузки данных:', e);
    }

    // Объединяем треки с рейтингами
    const ratingMap = {};
    RG.allRatings.forEach(t => { ratingMap[t.id] = t.rating; });

    const pool = RG.allTracks
        .filter(t => ratingMap[t.id] != null && ratingMap[t.id] > 0)
        .map(t => ({ ...t, rating: ratingMap[t.id] }));

    if (!pool.length) {
        document.getElementById('rg-track-title').textContent  = 'Нет данных';
        document.getElementById('rg-track-artist').textContent = 'Треки с рейтингом не найдены';
        return;
    }

    // Набираем 10 треков, повторяя при нехватке
    const shuffled = rgShuffle([...pool]);
    while (shuffled.length < RG_TOTAL) shuffled.push(...rgShuffle([...pool]));
    RG.queue = shuffled.slice(0, RG_TOTAL);

    document.getElementById('rg-confirm-btn').disabled = false;
    rgRenderQuestion();
}

// ── Отрисовка вопроса ──────────────────────────────────────
function rgRenderQuestion() {
    RG.answered = false;
    const track = RG.queue[RG.qIdx];

    // Останавливаем предыдущий трек
    rgStopAudio();

    document.getElementById('rg-track-num').textContent    = `Трек ${RG.qIdx + 1} из ${RG_TOTAL}`;
    MusicAwards.mark(document.getElementById('rg-track-card'), 'track', track.id);

    const titleEl  = document.getElementById('rg-track-title');
    const artistEl = document.getElementById('rg-track-artist');
    titleEl.textContent  = track.title  || 'Без названия';
    artistEl.textContent = track.artist || 'Неизвестный артист';
    // Убираем старые цветовые классы
    titleEl.className = 'rg-track-title';
    artistEl.className = 'rg-track-artist';

    // Обложка
    const coverEl = document.getElementById('rg-track-cover');
    if (coverEl) {
        coverEl.style.backgroundImage = track.cover ? `url('${track.cover}')` : '';
        coverEl.className = 'rg-track-cover' + (track.cover ? '' : ' rg-track-cover--empty');
    }

    // Аудио
    const audio = document.getElementById('rg-audio');
    const playBtn = document.getElementById('rg-play-btn');
    if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        if (track.audio) {
            audio.src = track.audio;
            audio.load();
            if (playBtn) playBtn.style.display = 'flex';
        } else {
            if (playBtn) playBtn.style.display = 'none';
        }
    }
    rgSetPlayIcon(false);

    const slider = document.getElementById('rg-slider');
    slider.value    = 50;
    slider.disabled = false;
    rgOnSlider(50);

    document.getElementById('rg-confirm-btn').disabled      = false;
    document.getElementById('rg-confirm-btn').style.display = 'block';
    document.getElementById('rg-next-btn').style.display    = 'none';
    document.getElementById('rg-next-btn').textContent      =
        RG.qIdx + 1 >= RG_TOTAL ? 'Итоги →' : 'Следующий →';

    const fb = document.getElementById('rg-feedback');
    fb.style.display = 'none';
    fb.innerHTML     = '';
    fb.className     = '';

    rgUpdateHeader();
}

// ── Ползунок ───────────────────────────────────────────────
function rgTierColor(v) {
    const val = parseFloat(v);
    if (val >= 95) return '#a78bfa'; // легенда — фиолетовый
    if (val >= 80) return '#ffd700'; // золото
    if (val >= 60) return '#c0c0c0'; // серебро
    if (val >  0)  return '#cd7f32'; // бронза
    return '#cd7f32';
}

let _rgLastTick = null;
function rgOnSlider(val) {
    const v = parseFloat(val);
    // тихое «тиканье» ползунка при смене целого значения
    if (_rgLastTick !== Math.floor(v)) { _rgLastTick = Math.floor(v); GameSound.play('tick'); }
    const isLegendary = v >= 95;
    const color = rgTierColor(v);
    const badge = document.getElementById('rg-value-badge');
    badge.textContent = v.toFixed(1);

    if (isLegendary) {
        badge.classList.add('legendary-badge');
        badge.style.color      = '';
        badge.style.textShadow = '';
    } else {
        badge.classList.remove('legendary-badge');
        badge.style.color      = color;
        badge.style.textShadow = `0 0 20px ${color}88`;
    }

    const slider = document.getElementById('rg-slider');
    if (slider) {
        const sliderColor = isLegendary ? '#5effcf' : color;
        slider.style.background =
            `linear-gradient(to right, ${sliderColor} 0%, ${sliderColor} ${v}%, var(--bg-secondary) ${v}%, var(--bg-secondary) 100%)`;
    }

    // Tier hint
    const tierDot   = document.getElementById('rg-tier-dot');
    const tierLabel = document.getElementById('rg-tier-label');
    if (tierDot && tierLabel) {
        let tierText;
        if (v >= 95)      tierText = 'ЛЕГЕНДА';
        else if (v >= 80) tierText = 'Золото';
        else if (v >= 60) tierText = 'Серебро';
        else if (v > 0)   tierText = 'Бронза';
        else              tierText = '—';
        tierLabel.textContent = tierText;
        if (isLegendary) {
            tierLabel.classList.add('legendary');
            tierLabel.style.color    = '';
            tierDot.style.background = 'linear-gradient(90deg,#5effcf,#b9ff5e,#ff5e69)';
            tierDot.style.boxShadow  = '0 0 8px #5effcf';
        } else {
            tierLabel.classList.remove('legendary');
            tierLabel.style.color    = color;
            tierDot.style.background = color;
            tierDot.style.boxShadow  = `0 0 8px ${color}`;
        }
    }
}

// ── Подтверждение ──────────────────────────────────────────
function rgConfirm() {
    if (RG.answered) return;
    RG.answered = true;

    // Останавливаем воспроизведение
    rgStopAudio();

    const track = RG.queue[RG.qIdx];
    const guess = parseFloat(parseFloat(document.getElementById('rg-slider').value).toFixed(1));
    const real  = parseFloat((track.rating).toFixed(1));
    const diff  = parseFloat(Math.abs(guess - real).toFixed(1));
    const pts   = rgCalcPoints(diff);

    RG.score += pts;
    RG.results.push({ track, guess, real, diff, pts });
    GameSound.play(diff === 0 ? 'perfect' : pts >= 150 ? 'correct' : pts > 0 ? 'close' : 'wrong');

    document.getElementById('rg-slider').disabled           = true;
    document.getElementById('rg-confirm-btn').disabled      = true;
    document.getElementById('rg-confirm-btn').style.display = 'none';

    // Показываем реальный рейтинг с цветом тира
    const titleEl  = document.getElementById('rg-track-title');
    const artistEl = document.getElementById('rg-track-artist');
    if (titleEl) {
        titleEl.className = 'rg-track-title';
        const rc = typeof getRatingClass === 'function' ? getRatingClass(real) : '';
        if (rc) titleEl.classList.add(rc);
    }

    rgShowFeedback(guess, real, diff, pts);

    document.getElementById('rg-next-btn').style.display = 'block';
    rgUpdateHeader();
}

// ── Фидбэк ─────────────────────────────────────────────────
function rgShowFeedback(guess, real, diff, pts) {
    let cls, emoji, label;
    if (diff === 0)      { cls = 'rg-feedback--perfect'; emoji = '🎯'; label = 'ТОЧНОЕ ПОПАДАНИЕ!'; }
    else if (pts >= 150) { cls = 'rg-feedback--perfect'; emoji = '🔥'; label = 'ОЧЕНЬ БЛИЗКО!'; }
    else if (pts > 0)    { cls = 'rg-feedback--close';   emoji = '👍'; label = 'НЕПЛОХО!'; }
    else                 { cls = 'rg-feedback--far';     emoji = '😅'; label = 'МИМО'; }

    // Определяем класс реального рейтинга
    const rc = typeof getRatingClass === 'function' ? getRatingClass(real) : '';
    let tierLabel = '', tierColor = '';
    if (real >= 95)      { tierLabel = 'Легенда'; tierColor = '#a78bfa'; }
    else if (real >= 80) { tierLabel = 'Золото';  tierColor = '#ffd700'; }
    else if (real >= 60) { tierLabel = 'Серебро'; tierColor = '#c0c0c0'; }
    else if (real > 0)   { tierLabel = 'Бронза';  tierColor = '#cd7f32'; }

    const fb = document.getElementById('rg-feedback');
    fb.className = `rg-feedback ${cls}`;
    fb.innerHTML = `
        <div class="rg-fb-points">${emoji} +${pts} очков</div>
        <div style="font-size:17px;font-weight:800;margin-bottom:12px;color:var(--text-primary)">${label}</div>
        <div class="rg-compare-bar">
            <div class="rg-compare-bar-fill" style="width:${real}%"></div>
            <div class="rg-compare-marker rg-compare-marker--real"  style="left:${real}%"></div>
            <div class="rg-compare-marker rg-compare-marker--guess" style="left:${guess}%"></div>
        </div>
        <div class="rg-compare-legend">
            <span class="rg-leg-real">Реальный: <b class="${rc}">${real.toFixed(1)}</b>${tierLabel ? ` <span style="color:${tierColor};font-size:10px">(${tierLabel})</span>` : ''}</span>
            <span class="rg-leg-guess">Твоя оценка: <b>${guess.toFixed(1)}</b></span>
        </div>
        <div class="rg-fb-compare" style="margin-top:10px">
            Разница: <strong>${diff.toFixed(1)} ${rgDeclRating(Math.round(diff))}</strong>
        </div>
    `;
    fb.style.display = 'block';
}

// ── Следующий трек / конец ─────────────────────────────────
function rgNextTrack() {
    rgStopAudio();
    RG.qIdx++;
    if (RG.qIdx >= RG_TOTAL) {
        rgShowResults();
    } else {
        rgRenderQuestion();
    }
}

// ── Аудио-хелперы ──────────────────────────────────────────
function rgStopAudio() {
    const audio = document.getElementById('rg-audio');
    if (audio) { audio.pause(); audio.currentTime = 0; }
    rgSetPlayIcon(false);
}

function rgTogglePlay() {
    const audio = document.getElementById('rg-audio');
    if (!audio || !audio.src) return;
    if (audio.paused) {
        // Останавливаем основной плеер если играет
        if (typeof audioPlayer !== 'undefined' && !audioPlayer.paused) audioPlayer.pause();
        audio.play().then(() => rgSetPlayIcon(true)).catch(e => { console.warn('[RG] play error:', e); });
    } else {
        audio.pause();
        rgSetPlayIcon(false);
    }
}

function rgOnAudioEnded() {
    rgSetPlayIcon(false);
}

function rgSetPlayIcon(playing) {
    const playIcon  = document.getElementById('rg-play-icon');
    const pauseIcon = document.getElementById('rg-pause-icon');
    const btn       = document.getElementById('rg-play-btn');
    if (!playIcon || !pauseIcon) return;
    if (playing) {
        playIcon.style.display  = 'none';
        pauseIcon.style.display = 'block';
        if (btn) btn.classList.add('rg-play-btn--playing');
    } else {
        playIcon.style.display  = 'block';
        pauseIcon.style.display = 'none';
        if (btn) btn.classList.remove('rg-play-btn--playing');
    }
}

// ── Итоги ──────────────────────────────────────────────────
function rgShowResults() {
    rgShowScreen('rg-result');

    const maxScore = RG_TOTAL * RG_MAX_POINTS;
    const pct = Math.round(RG.score / maxScore * 100);

    let emoji, title, sub;
    if (pct >= 95)      { emoji = '🏆'; title = 'СЕНСАЦИЯ!';   sub = 'Ты читаешь мысли слушателей!'; }
    else if (pct >= 75) { emoji = '🔥'; title = 'ОТЛИЧНО!';    sub = 'Отличное чутьё на рейтинги!'; }
    else if (pct >= 55) { emoji = '👍'; title = 'НЕПЛОХО!';    sub = 'Хорошее чувство аудитории!'; }
    else if (pct >= 35) { emoji = '🤔'; title = 'СОЙДЁТ';      sub = 'Бывает — угадать непросто'; }
    else                { emoji = '💀'; title = 'ЭТО ПРОВАЛ';  sub = 'Публика тебя не понимает 😅'; }

    GameSound.play(pct >= 95 ? 'record' : pct >= 55 ? 'win' : 'lose');
    document.getElementById('rg-res-emoji').textContent = emoji;
    document.getElementById('rg-res-title').textContent = title;
    document.getElementById('rg-res-sub').textContent   = sub;
    document.getElementById('rg-res-score').textContent = RG.score;

    const list = document.getElementById('rg-res-list');
    list.innerHTML = '';
    RG.results.forEach((r, i) => {
        const item = document.createElement('div');
        let cls, icon;
        if (r.pts >= RG_MAX_POINTS)  { cls = 'rg-result-item--perfect'; icon = '🎯'; }
        else if (r.pts > 0)          { cls = 'rg-result-item--close';   icon = '👍'; }
        else                         { cls = 'rg-result-item--far';     icon = '❌'; }
        const rc = typeof getRatingClass === 'function' ? getRatingClass(r.real) : '';
        item.className = `rg-result-item ${cls}`;
        MusicAwards.mark(item, 'track', r.track.id);
        const coverStyle = r.track.cover ? `background-image:url('${r.track.cover}')` : '';
        item.innerHTML = `
            <div class="rg-ri-cover" style="${coverStyle}"></div>
            <div class="rg-ri-info">
                <div class="rg-ri-title ${rc}">${i + 1}. ${r.track.title || 'Без названия'}</div>
                <div class="rg-ri-artist">${r.track.artist || ''}</div>
                <div class="rg-ri-detail">Ты: <b>${r.guess.toFixed(1)}</b> · Реально: <b class="${rc}">${r.real.toFixed(1)}</b> · Разница: ${r.diff.toFixed(1)}</div>
            </div>
            <div class="rg-ri-pts">${icon} +${r.pts}</div>
        `;
        list.appendChild(item);
    });

    // Сыгранная партия — для ачивок за количество игр
    mgRecordPlay('rate_guess');
    mgAwardCoins('rate_guess', RG.rewardSession, { score: RG.score });
    RG.rewardSession = null;

    // Фиксируем победу при ≥ 90% очков
    const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
    if (user) {
        if (pct >= 90) {
            fetch('../api/minigames.php?action=record_win', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'record_win', user_id: user.id, game: 'rate_guess' })
            }).catch(() => {});
        }
        // Отдельно фиксируем итоговый счёт — нужно для ачивок за 1600+/1800+/1900+
        // очков из 2000 (см. api/minigames.php: record_rg_score), независимо от
        // порога "победы" выше.
        fetch('../api/minigames.php?action=record_rg_score', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'record_rg_score', user_id: user.id, score: RG.score })
        }).catch(() => {});
    }
}

// ── Хелперы ────────────────────────────────────────────────
function rgUpdateHeader() {
    const done     = RG.answered ? RG.qIdx + 1 : RG.qIdx;
    const progress = document.getElementById('rg-progress');
    const counter  = document.getElementById('rg-counter');
    const scoreBdg = document.getElementById('rg-score');
    if (progress) progress.style.width = `${(done / RG_TOTAL) * 100}%`;
    if (counter)  counter.textContent  = `${RG.qIdx + 1} / ${RG_TOTAL}`;
    if (scoreBdg) scoreBdg.textContent = `${RG.score} очков`;
}

function rgShuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

function rgDeclRating(n) {
    if (n === 1) return 'балл';
    if (n >= 2 && n <= 4) return 'балла';
    return 'баллов';
}

/* ============================================================================
   Section: Minesweeper
   ============================================================================ */

// ============================================================
//  САПЁР (ms-*)
//  4 режима: 7×7 / 15×15 / 30×30 / 50×50.
//  Награда за победу начисляется на сервере (api/minigames.php → minesweeper_win).
//  Подключается ПОСЛЕ minigames.js — расширяет его навигацию (mgSelectGame и т.д.).
// ============================================================
(function () {
    'use strict';

    // ── Конфигурация режимов ─────────────────────────────────
    // reward должен совпадать с ms_levels() в api/minigames.php
    const MS_LEVELS = {
        easy:   { name: 'Лёгкий',        rows: 7,  cols: 7,  mines: 8,   reward: 20  },
        medium: { name: 'Средний',       rows: 15, cols: 15, mines: 36,  reward: 50  },
        hard:   { name: 'Сложный',       rows: 30, cols: 30, mines: 144, reward: 100 },
        ultra:  { name: 'Ультрасложный', rows: 50, cols: 50, mines: 400, reward: 250 },
    };

    const MS_SCREENS = [
        'mg-game-select', 'mg-chess-opponent', 'mg-waiting', 'mg-chess-board-wrap', 'mg-game-over',
        'gt-difficulty', 'gt-game', 'gt-result', 'rg-game', 'rg-result',
        'ms-difficulty', 'ms-game',
    ];

    const LONG_PRESS_MS = 380;
    const ZOOM_MIN = 0.6, ZOOM_MAX = 2.2, ZOOM_STEP = 1.25;

    // ── Состояние ────────────────────────────────────────────
    const MS = {
        level: null, cfg: null,
        rows: 0, cols: 0, total: 0, mineCount: 0,
        mines: null,      // Uint8Array: 1 = мина
        adj: null,        // Uint8Array: число соседних мин
        st: null,         // Uint8Array: 0 закрыта, 1 открыта, 2 флажок
        cells: [],        // DOM-элементы
        opened: 0, flags: 0,
        started: false, over: false, won: false,
        startTs: 0, timerId: null,
        flagMode: false, zoom: 1,
        session: null,    // Promise → { success, game_id }
        suppressClick: false,
        token: 0,         // номер партии (защита от устаревших таймеров/ответов)
        ovData: null,     // что сейчас должен показывать оверлей
        ovVisible: false,
        pressTimer: null, pressX: 0, pressY: 0,
        bound: false,
        nbrs: null,       // кэш соседей клеток (для генератора)
        noGuess: true,    // удалось ли собрать поле, проходимое без угадываний
        mercy: true,      // «защита»: мина не взрывается, если безопасных ходов нет (выключаемо)
        mercyUsed: 0,     // сколько раз защита сработала в этой партии
    };

    const MERCY_KEY = 'ms_mercy';
    try { MS.mercy = localStorage.getItem(MERCY_KEY) !== '0'; } catch (_) {}

    const $ = (id) => document.getElementById(id);

    // ── Навигация ────────────────────────────────────────────
    function msShowScreen(id) {
        MS_SCREENS.forEach((sid) => {
            const el = $(sid);
            if (el) { el.style.display = 'none'; el.style.paddingTop = ''; }
        });
        const el = $(id);
        if (el) { el.style.display = 'block'; el.style.paddingTop = '16px'; }
        const header = document.querySelector('#minigames-page .page-header-new');
        if (header) header.style.display = 'none';
    }

    function msStopTimer() {
        if (MS.timerId) { clearInterval(MS.timerId); MS.timerId = null; }
    }

    // Расширяем навигацию minigames.js
    const _prevSelectGame = window.mgSelectGame;
    window.mgSelectGame = function (game) {
        if (game === 'minesweeper') {
            msStopTimer();
            msShowScreen('ms-difficulty');
        } else {
            _prevSelectGame(game);
        }
    };

    const _prevHideAll = window.mgShowSection_hideAll;
    window.mgShowSection_hideAll = function () {
        if (_prevHideAll) _prevHideAll();
        ['ms-difficulty', 'ms-game'].forEach((id) => { const el = $(id); if (el) el.style.display = 'none'; });
    };

    const _prevShowSection = window.mgShowSection;
    window.mgShowSection = function (name) {
        // уходим из сапёра (в меню / к шахматам) — останавливаем таймер и скрываем экраны
        msStopTimer();
        ['ms-difficulty', 'ms-game'].forEach((id) => { const el = $(id); if (el) el.style.display = 'none'; });
        _prevShowSection(name);
    };

    function msQuit() {
        msStopTimer();
        msShowScreen('ms-difficulty');
    }

    // ── Запуск игры ──────────────────────────────────────────
    function msStartGame(level) {
        const cfg = MS_LEVELS[level];
        if (!cfg) return;
        MS.level = level;
        MS.cfg = cfg;
        MS.rows = cfg.rows;
        MS.cols = cfg.cols;
        MS.total = cfg.rows * cfg.cols;
        MS.mineCount = cfg.mines;
        MS.nbrs = null;   // кэш соседей пересоздаём под размер поля
        MS.zoom = 1;

        msShowScreen('ms-game');
        msBindOnce();
        msResetBoard();
        msUpdateLevelLabel();
        msUpdateMercyBtn();
    }

    function msRestart() {
        if (!MS.level) return;
        msResetBoard();
    }

    function msResetBoard() {
        msStopTimer();
        MS.mines = new Uint8Array(MS.total);
        MS.adj = new Uint8Array(MS.total);
        MS.st = new Uint8Array(MS.total);
        MS.opened = 0;
        MS.flags = 0;
        MS.started = false;
        MS.over = false;
        MS.won = false;
        MS.session = null;
        MS.mercyUsed = 0;
        MS.suppressClick = false;
        MS.token++;
        MS.ovData = null;

        msHideOverlay();
        msSetFace('🙂');
        msUpdateCounters(0);
        msRenderGrid();
        msApplyCellSize();
        const sc = $('ms-board-scroll');
        if (sc) { sc.scrollTop = 0; sc.scrollLeft = 0; }
    }

    // ── Отрисовка сетки ──────────────────────────────────────
    function msRenderGrid() {
        const board = $('ms-board');
        board.classList.remove('ms-over');
        board.style.gridTemplateColumns = `repeat(${MS.cols}, var(--ms-cell))`;
        const frag = document.createDocumentFragment();
        MS.cells = new Array(MS.total);
        for (let i = 0; i < MS.total; i++) {
            const c = document.createElement('div');
            c.className = 'ms-cell';
            c.dataset.i = i;
            MS.cells[i] = c;
            frag.appendChild(c);
        }
        board.innerHTML = '';
        board.appendChild(frag);
    }

    function msApplyCellSize() {
        const sc = $('ms-board-scroll');
        const board = $('ms-board');
        if (!sc || !board || !MS.cols) return;
        const avail = Math.max(120, sc.clientWidth - 28);
        const fit = Math.floor(avail / MS.cols);
        const base = Math.max(14, Math.min(44, fit));
        const size = Math.max(10, Math.round(base * MS.zoom));
        board.style.setProperty('--ms-cell', size + 'px');
    }

    function msZoom(dir) {
        const next = dir > 0 ? MS.zoom * ZOOM_STEP : MS.zoom / ZOOM_STEP;
        MS.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, next));
        msApplyCellSize();
    }

    function msToggleFlagMode() {
        MS.flagMode = !MS.flagMode;
        const b = $('ms-flag-mode-btn');
        if (b) b.classList.toggle('active', MS.flagMode);
    }

    function msUpdateLevelLabel() {
        const el = $('ms-level-label');
        if (!el || !MS.cfg) return;
        el.innerHTML = `<b>${MS.cfg.name}</b> · ${MS.cfg.cols}×${MS.cfg.rows} · ${MS.cfg.mines} мин` +
            `<span class="ms-lv-reward">+${MS.cfg.reward} 🪙</span>`;
    }

    function msSetFace(f) { const el = $('ms-face'); if (el) el.textContent = f; }

    function msPad(n) {
        n = Math.max(-99, Math.min(999, n));
        return n < 0 ? '-' + String(-n).padStart(2, '0') : String(n).padStart(3, '0');
    }

    function msUpdateCounters(sec) {
        const m = $('ms-mines-left'), t = $('ms-timer');
        if (m) m.textContent = msPad(MS.mineCount - MS.flags);
        if (t) t.textContent = msPad(sec);
    }

    // ── События поля (делегирование) ─────────────────────────
    function msBindOnce() {
        if (MS.bound) return;
        MS.bound = true;
        const board = $('ms-board');

        board.addEventListener('click', (e) => {
            const cell = e.target.closest('.ms-cell');
            if (!cell) return;
            if (MS.suppressClick) { MS.suppressClick = false; return; }
            const i = +cell.dataset.i;
            if (MS.flagMode && MS.st[i] !== 1) msToggleFlag(i);
            else msPrimary(i);
        });

        board.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            const cell = e.target.closest('.ms-cell');
            if (!cell) return;
            // долгое нажатие на телефоне уже обработано таймером
            if (MS.suppressClick) return;
            msToggleFlag(+cell.dataset.i);
        });

        // средняя кнопка мыши — "chord"
        board.addEventListener('auxclick', (e) => {
            if (e.button !== 1) return;
            const cell = e.target.closest('.ms-cell');
            if (cell) { e.preventDefault(); msChord(+cell.dataset.i); }
        });
        board.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });

        // долгое нажатие на сенсорных экранах → флажок
        board.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse') return;
            const cell = e.target.closest('.ms-cell');
            if (!cell) return;
            msCancelPress();
            MS.pressX = e.clientX; MS.pressY = e.clientY;
            const i = +cell.dataset.i;
            MS.pressTimer = setTimeout(() => {
                MS.pressTimer = null;
                MS.suppressClick = true;
                msToggleFlag(i);
                if (navigator.vibrate) { try { navigator.vibrate(25); } catch (_) {} }
            }, LONG_PRESS_MS);
        });
        board.addEventListener('pointermove', (e) => {
            if (!MS.pressTimer) return;
            if (Math.abs(e.clientX - MS.pressX) > 10 || Math.abs(e.clientY - MS.pressY) > 10) msCancelPress();
        });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => board.addEventListener(ev, msCancelPress));

        let rt = null;
        window.addEventListener('resize', () => {
            clearTimeout(rt);
            rt = setTimeout(() => {
                const g = $('ms-game');
                if (g && g.style.display !== 'none') msApplyCellSize();
            }, 120);
        });
    }

    function msCancelPress() {
        if (MS.pressTimer) { clearTimeout(MS.pressTimer); MS.pressTimer = null; }
    }

    // ── Геометрия ────────────────────────────────────────────
    function msNeighbors(i) {
        const r = (i / MS.cols) | 0, c = i % MS.cols;
        const out = [];
        for (let dr = -1; dr <= 1; dr++) {
            const rr = r + dr;
            if (rr < 0 || rr >= MS.rows) continue;
            for (let dc = -1; dc <= 1; dc++) {
                if (!dr && !dc) continue;
                const cc = c + dc;
                if (cc < 0 || cc >= MS.cols) continue;
                out.push(rr * MS.cols + cc);
            }
        }
        return out;
    }

    // ── Расстановка мин (после первого клика) ────────────────
    //  Поле всегда генерируется «без угадываний»: после расстановки прогоняем решатель,
    //  который умеет только то, что умеет внимательный игрок:
    //    1) число = количеству закрытых соседей → все они мины;
    //    2) число = количеству уже найденных мин → остальные соседи безопасны;
    //    3) сравнение двух чисел (одно множество соседей лежит внутри другого — «1-2-1» и т.п.);
    //    4) счётчик мин в конце партии (все мины найдены / все закрытые клетки — мины).
    //  Если решатель застрял (то есть остался 50/50 или другой «слепой» участок),
    //  мины в этом месте переставляются в область, которой игрок ещё не видит, и поле
    //  проверяется заново — пока не получится поле, проходимое одной логикой.
    //  Первый клик и его соседи всегда безопасны.
    const GEN_BUDGET_MS = 1200;   // потолок времени на генерацию (на слабом телефоне важнее скорость)
    const GEN_ROUNDS = 120;       // сколько раз чиним одну расстановку, прежде чем взять новую

    function msBuildNbrs(rows, cols) {
        const out = new Array(rows * cols);
        for (let i = 0; i < out.length; i++) {
            const r = (i / cols) | 0, c = i % cols, l = [];
            for (let dr = -1; dr <= 1; dr++) {
                const rr = r + dr;
                if (rr < 0 || rr >= rows) continue;
                for (let dc = -1; dc <= 1; dc++) {
                    if (!dr && !dc) continue;
                    const cc = c + dc;
                    if (cc < 0 || cc >= cols) continue;
                    l.push(rr * cols + cc);
                }
            }
            out[i] = Uint16Array.from(l);
        }
        return out;
    }

    function msCalcAdj(mines, nbrs, adj) {
        for (let i = 0; i < mines.length; i++) {
            if (mines[i]) { adj[i] = 0; continue; }
            const nb = nbrs[i];
            let n = 0;
            for (let k = 0; k < nb.length; k++) n += mines[nb[k]];
            adj[i] = n;
        }
    }

    // Решатель: проходит партию только логикой. st: 0 неизвестно, 1 открыта, 3 найденная мина.
    function msSolve(nbrs, rows, cols, mines, adj, startIdx, mineCount) {
        const total = mines.length, target = total - mineCount;
        const st = new Uint8Array(total);
        let opened = 0, found = 0;
        const stack = [];

        function open(i) {
            stack.push(i);
            while (stack.length) {
                const j = stack.pop();
                if (st[j] !== 0) continue;
                st[j] = 1; opened++;
                if (adj[j] === 0) {
                    const nb = nbrs[j];
                    for (let k = 0; k < nb.length; k++) if (st[nb[k]] === 0) stack.push(nb[k]);
                }
            }
        }
        function mark(i) { if (st[i] === 0) { st[i] = 3; found++; } }

        function simplePass() {
            let progress = false;
            for (let i = 0; i < total; i++) {
                if (st[i] !== 1 || adj[i] === 0) continue;
                const nb = nbrs[i];
                let u = 0, m = 0;
                for (let k = 0; k < nb.length; k++) { const s = st[nb[k]]; if (s === 0) u++; else if (s === 3) m++; }
                if (!u) continue;
                const rem = adj[i] - m;
                if (rem === 0) {
                    for (let k = 0; k < nb.length; k++) if (st[nb[k]] === 0) open(nb[k]);
                    progress = true;
                } else if (rem === u) {
                    for (let k = 0; k < nb.length; k++) if (st[nb[k]] === 0) mark(nb[k]);
                    progress = true;
                }
            }
            return progress;
        }

        // Ограничения (по числам на границе): { cells: закрытые соседи, rem: сколько в них мин }
        function collectConstraints() {
            const cons = [], idxOf = new Int32Array(total).fill(-1);
            for (let i = 0; i < total; i++) {
                if (st[i] !== 1 || adj[i] === 0) continue;
                const nb = nbrs[i], cells = [];
                let m = 0;
                for (let k = 0; k < nb.length; k++) {
                    const s = st[nb[k]];
                    if (s === 0) cells.push(nb[k]); else if (s === 3) m++;
                }
                const rem = adj[i] - m;
                if (cells.length && rem > 0 && rem < cells.length) {
                    idxOf[i] = cons.length;
                    cons.push({ i: i, cells: cells, rem: rem });
                }
            }
            return { cons: cons, idxOf: idxOf };
        }

        function subsetPass() {
            const cc = collectConstraints(), cons = cc.cons, idxOf = cc.idxOf;
            let progress = false;
            for (let x = 0; x < cons.length; x++) {
                const a = cons[x];
                const ar = (a.i / cols) | 0, ac = a.i % cols;
                for (let dr = -2; dr <= 2; dr++) {
                    const rr = ar + dr;
                    if (rr < 0 || rr >= rows) continue;
                    for (let dc = -2; dc <= 2; dc++) {
                        const c2 = ac + dc;
                        if ((!dr && !dc) || c2 < 0 || c2 >= cols) continue;
                        const bi = idxOf[rr * cols + c2];
                        if (bi < 0) continue;
                        const b = cons[bi];
                        if (b.cells.length <= a.cells.length) continue;
                        let sub = true;
                        for (let k = 0; k < a.cells.length; k++) {
                            if (b.cells.indexOf(a.cells[k]) < 0) { sub = false; break; }
                        }
                        if (!sub) continue;
                        const diffRem = b.rem - a.rem, diffLen = b.cells.length - a.cells.length;
                        if (diffRem !== 0 && diffRem !== diffLen) continue;
                        for (let k = 0; k < b.cells.length; k++) {
                            const cell = b.cells[k];
                            if (a.cells.indexOf(cell) >= 0) continue;
                            if (diffRem === 0) open(cell); else mark(cell);
                        }
                        progress = true;
                    }
                }
            }
            return progress;
        }

        // Счётчик мин: пригождается в самом конце партии
        function countPass() {
            let unknown = 0;
            for (let i = 0; i < total; i++) if (st[i] === 0) unknown++;
            if (!unknown) return false;
            const left = mineCount - found;
            if (left === 0) { for (let i = 0; i < total; i++) if (st[i] === 0) open(i); return true; }
            if (left === unknown) { for (let i = 0; i < total; i++) if (st[i] === 0) mark(i); return true; }
            return false;
        }

        open(startIdx);
        for (;;) {
            while (simplePass()) { /* до неподвижной точки */ }
            if (opened === target) break;
            if (subsetPass()) continue;
            if (countPass()) continue;
            break;
        }
        return { solved: opened === target, opened: opened, st: st };
    }

    // Клетки «слепых» участков: закрытые клетки на границе, про которые логика ничего не говорит,
    // сгруппированные в связные участки (объединяем клетки, входящие в одно число)
    function msStuckGroups(nbrs, mines, adj, st) {
        const total = mines.length;
        const parent = new Int32Array(total).fill(-1);
        const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
        for (let i = 0; i < total; i++) {
            if (st[i] !== 1 || adj[i] === 0) continue;
            const nb = nbrs[i];
            let m = 0, first = -1;
            const cells = [];
            for (let k = 0; k < nb.length; k++) {
                const s = st[nb[k]];
                if (s === 0) cells.push(nb[k]); else if (s === 3) m++;
            }
            if (!cells.length || adj[i] - m <= 0) continue;
            for (let k = 0; k < cells.length; k++) {
                const c = cells[k];
                if (parent[c] < 0) parent[c] = c;
                if (first < 0) first = c; else parent[find(c)] = find(first);
            }
        }
        const groups = new Map();
        for (let i = 0; i < total; i++) {
            if (parent[i] < 0) continue;
            const root = find(i);
            if (!groups.has(root)) groups.set(root, []);
            groups.get(root).push(i);
        }
        return Array.from(groups.values());
    }

    // Переставляем по одной мине из каждого слепого участка в область, которую игрок ещё не видит
    function msPerturb(groups, mines, st, safe, rnd) {
        const total = mines.length;
        const front = new Uint8Array(total);
        groups.forEach((g) => g.forEach((i) => { front[i] = 1; }));
        let deep = [], any = [];
        for (let i = 0; i < total; i++) {
            if (st[i] !== 0 || mines[i] || safe[i]) continue;
            any.push(i);
            if (!front[i]) deep.push(i);
        }
        groups.forEach((g) => {
            const ms = g.filter((i) => mines[i]);
            if (!ms.length) return;
            const pool = deep.length ? deep : any;
            if (!pool.length) return;
            const from = ms[(rnd() * ms.length) | 0];
            const pi = (rnd() * pool.length) | 0;
            const to = pool[pi];
            pool[pi] = pool[pool.length - 1]; pool.pop();
            mines[from] = 0; mines[to] = 1;
            any.push(from);
        });
    }

    // Главная функция: возвращает { mines, adj, solved }
    function msGenerateBoard(rows, cols, mineCount, safeIdx, rnd, budgetMs, nbrs) {
        rnd = rnd || Math.random;
        nbrs = nbrs || msBuildNbrs(rows, cols);
        const total = rows * cols;
        const t0 = Date.now();

        // безопасная зона первого клика (если поле слишком тесное — только сам клик)
        const safe = new Uint8Array(total);
        safe[safeIdx] = 1;
        for (let k = 0; k < nbrs[safeIdx].length; k++) safe[nbrs[safeIdx][k]] = 1;
        let free = 0;
        for (let i = 0; i < total; i++) if (!safe[i]) free++;
        if (free < mineCount) { safe.fill(0); safe[safeIdx] = 1; }

        let best = null;
        do {
            // случайная расстановка
            const pool = [];
            for (let i = 0; i < total; i++) if (!safe[i]) pool.push(i);
            for (let k = pool.length - 1; k > 0; k--) {
                const j = (rnd() * (k + 1)) | 0;
                const t = pool[k]; pool[k] = pool[j]; pool[j] = t;
            }
            const mines = new Uint8Array(total);
            for (let k = 0; k < mineCount; k++) mines[pool[k]] = 1;
            const adj = new Uint8Array(total);

            for (let round = 0; round < GEN_ROUNDS; round++) {
                msCalcAdj(mines, nbrs, adj);
                const res = msSolve(nbrs, rows, cols, mines, adj, safeIdx, mineCount);
                if (res.solved) return { mines: mines, adj: adj, solved: true };
                if (!best || res.opened > best.opened) {
                    best = { mines: mines.slice(), adj: adj.slice(), opened: res.opened, solved: false };
                }
                if (Date.now() - t0 > budgetMs) break;
                msPerturb(msStuckGroups(nbrs, mines, adj, res.st), mines, res.st, safe, rnd);
            }
        } while (Date.now() - t0 <= budgetMs);

        // не успели — отдаём лучшую из найденных расстановок (редкий случай)
        return best;
    }

    function msPlaceMines(safeIdx) {
        if (!MS.nbrs) MS.nbrs = msBuildNbrs(MS.rows, MS.cols);
        if (MS.mercy) {
            // как в обычном сапёре: случайное поле (первый клик и соседи безопасны),
            // а от вынужденных угадываний защищает автофлажок (msMercy)
            msPlaceRandom(safeIdx);
            return;
        }
        const res = msGenerateBoard(MS.rows, MS.cols, MS.mineCount, safeIdx, Math.random, GEN_BUDGET_MS, MS.nbrs);
        MS.mines = res.mines;
        MS.adj = res.adj;
        MS.noGuess = res.solved;
    }


    // ── «Мина не взрывается, если нет безопасных ходов» ──────
    function msPlaceRandom(safeIdx) {
        const total = MS.total, nbrs = MS.nbrs;
        const safe = new Uint8Array(total);
        safe[safeIdx] = 1;
        for (let k = 0; k < nbrs[safeIdx].length; k++) safe[nbrs[safeIdx][k]] = 1;
        let free = 0;
        for (let i = 0; i < total; i++) if (!safe[i]) free++;
        if (free < MS.mineCount) { safe.fill(0); safe[safeIdx] = 1; }
        const pool = [];
        for (let i = 0; i < total; i++) if (!safe[i]) pool.push(i);
        for (let k = pool.length - 1; k > 0; k--) {
            const j = (Math.random() * (k + 1)) | 0;
            const t = pool[k]; pool[k] = pool[j]; pool[j] = t;
        }
        const mines = new Uint8Array(total);
        for (let k = 0; k < MS.mineCount; k++) mines[pool[k]] = 1;
        const adj = new Uint8Array(total);
        msCalcAdj(mines, nbrs, adj);
        MS.mines = mines; MS.adj = adj; MS.noGuess = false;
    }

    // Есть ли сейчас хоть один ход, безопасность которого следует из видимых цифр?
    // Флажки игрока не учитываем (они могут быть ошибочными) — клетка с флажком = просто закрытая.
    function msHasSafeMove() {
        const total = MS.total, nbrs = MS.nbrs, st = MS.st, adj = MS.adj;
        const deduced = new Uint8Array(total);   // клетки, про которые доказано, что там мина
        let dm = 0, closed = 0;
        for (let i = 0; i < total; i++) if (st[i] !== 1) closed++;

        for (let guard = 0; guard < 200; guard++) {
            let changed = false;
            const cons = [];
            for (let i = 0; i < total; i++) {
                if (st[i] !== 1 || !adj[i]) continue;
                const nb = nbrs[i], cells = [];
                let m = 0;
                for (let k = 0; k < nb.length; k++) {
                    const j = nb[k];
                    if (st[j] === 1) continue;
                    if (deduced[j]) m++; else cells.push(j);
                }
                if (!cells.length) continue;
                const rem = adj[i] - m;
                if (rem === 0) return true;                     // есть гарантированно безопасная клетка
                if (rem === cells.length) {
                    for (let k = 0; k < cells.length; k++) { deduced[cells[k]] = 1; dm++; }
                    changed = true;
                } else if (rem > 0) cons.push({ cells: cells, rem: rem });
            }
            if (changed) continue;

            // сравнение двух чисел: одно множество внутри другого
            for (let x = 0; x < cons.length && !changed; x++) {
                const a = cons[x];
                for (let y = 0; y < cons.length; y++) {
                    if (x === y) continue;
                    const b = cons[y];
                    if (b.cells.length <= a.cells.length) continue;
                    let sub = true;
                    for (let k = 0; k < a.cells.length; k++) if (b.cells.indexOf(a.cells[k]) < 0) { sub = false; break; }
                    if (!sub) continue;
                    const dr = b.rem - a.rem, dl = b.cells.length - a.cells.length;
                    if (dr === 0) return true;
                    if (dr === dl) {
                        for (let k = 0; k < b.cells.length; k++) {
                            const c = b.cells[k];
                            if (a.cells.indexOf(c) < 0 && !deduced[c]) { deduced[c] = 1; dm++; changed = true; }
                        }
                    }
                }
            }
            if (!changed) break;
        }
        // счётчик мин: все мины найдены, а закрытые клетки ещё остались
        return MS.mineCount - dm === 0 && closed - dm > 0;
    }

    // true — на клетке была мина, но безопасных ходов не было: ставим флажок вместо взрыва
    function msMercy(i) {
        if (!MS.mercy || !MS.mines[i]) return false;
        if (!MS.nbrs) MS.nbrs = msBuildNbrs(MS.rows, MS.cols);
        if (msHasSafeMove()) return false;          // безопасный ход был — это ошибка игрока
        MS.st[i] = 2; MS.flags++;
        msPaintCell(i);
        MS.mercyUsed++;
        msUpdateCounters(Math.floor((Date.now() - MS.startTs) / 1000));
        msSetFace('😅');
        GameSound.play('shield');
        setTimeout(() => { if (!MS.over) msSetFace('🙂'); }, 900);
        if (typeof showToast === 'function') {
            try { showToast('Безопасных ходов не было — на мине поставлен флажок 🛡️', 'info'); } catch (_) {}
        }
        return true;
    }

    function msToggleMercy() {
        MS.mercy = !MS.mercy;
        try { localStorage.setItem(MERCY_KEY, MS.mercy ? '1' : '0'); } catch (_) {}
        msUpdateMercyBtn();
    }

    function msUpdateMercyBtn() {
        const b = $('ms-mercy-btn');
        if (!b) return;
        b.classList.toggle('active', MS.mercy);
        b.textContent = MS.mercy ? '🛡️ Защита: вкл' : '🛡️ Защита: выкл';
    }

    // ── Действия игрока ──────────────────────────────────────
    function msPrimary(i) {
        if (MS.over) return;
        if (MS.st[i] === 1) { msChord(i); return; }
        if (MS.st[i] === 2) return;

        if (!MS.started) msBeginGame(i);

        if (MS.mines[i]) {
            if (!msMercy(i)) msLose(i);
            return;
        }
        const opened0 = MS.opened;
        msOpenFrom(i);
        const gained = MS.opened - opened0;
        GameSound.play(gained > 6 ? 'flood' : 'reveal', { count: gained });
        msCheckWin();
    }

    function msBeginGame(firstIdx) {
        MS.started = true;
        msPlaceMines(firstIdx);
        MS.startTs = Date.now();
        msUpdateCounters(0);
        MS.timerId = setInterval(() => {
            msUpdateCounters(Math.floor((Date.now() - MS.startTs) / 1000));
        }, 250);

        // Регистрируем партию на сервере (нужна для начисления награды)
        const user = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
        if (user && user.id) {
            MS.session = fetch('../api/minigames.php?action=minesweeper_start', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'minesweeper_start', user_id: user.id, difficulty: MS.level }),
            }).then((r) => r.json()).catch(() => null);
        } else {
            MS.session = Promise.resolve(null);
        }
    }

    function msToggleFlag(i) {
        if (MS.over || MS.st[i] === 1) return;
        if (MS.st[i] === 0) { MS.st[i] = 2; MS.flags++; GameSound.play('flag'); }
        else { MS.st[i] = 0; MS.flags--; GameSound.play('unflag'); }
        msPaintCell(i);
        msUpdateCounters(MS.started ? Math.floor((Date.now() - MS.startTs) / 1000) : 0);
    }

    // Открыть соседей числа, если вокруг уже стоит нужное количество флажков
    function msChord(i) {
        if (MS.over || MS.st[i] !== 1 || !MS.adj[i]) return;
        const nb = msNeighbors(i);
        let f = 0;
        for (let k = 0; k < nb.length; k++) if (MS.st[nb[k]] === 2) f++;
        if (f !== MS.adj[i]) return;

        const opened0 = MS.opened;
        for (let k = 0; k < nb.length; k++) {
            const j = nb[k];
            if (MS.st[j] !== 0) continue;
            if (MS.mines[j]) {
                if (msMercy(j)) continue;
                msLose(j); return;
            }
            msOpenFrom(j);
        }
        const gained = MS.opened - opened0;
        if (gained > 0) GameSound.play(gained > 6 ? 'flood' : 'reveal', { count: gained });
        msCheckWin();
    }

    // Итеративная заливка пустых областей
    function msOpenFrom(start) {
        const stack = [start];
        while (stack.length) {
            const i = stack.pop();
            if (MS.st[i] !== 0) continue;
            MS.st[i] = 1;
            MS.opened++;
            msPaintCell(i);
            if (MS.adj[i] === 0) {
                const nb = msNeighbors(i);
                for (let k = 0; k < nb.length; k++) if (MS.st[nb[k]] === 0) stack.push(nb[k]);
            }
        }
    }

    function msPaintCell(i) {
        const c = MS.cells[i];
        const s = MS.st[i];
        if (s === 1) {
            c.className = 'ms-cell open';
            const n = MS.adj[i];
            if (n) { c.textContent = n; c.dataset.n = n; }
            else { c.textContent = ''; delete c.dataset.n; }
        } else if (s === 2) {
            c.className = 'ms-cell flag';
            c.textContent = '🚩';
        } else {
            c.className = 'ms-cell';
            c.textContent = '';
            delete c.dataset.n;
        }
    }

    // ── Конец игры ───────────────────────────────────────────
    function msFinish() {
        MS.over = true;
        if (typeof window.mgRecordPlay === 'function') window.mgRecordPlay('minesweeper'); // сыгранная партия — для ачивок
        msStopTimer();
        $('ms-board').classList.add('ms-over');
        return Math.max(1, Math.floor((Date.now() - MS.startTs) / 1000));
    }

    function msLose(hitIdx) {
        const sec = msFinish();
        msUpdateCounters(sec);
        msSetFace('😵');
        GameSound.play('boom');

        for (let i = 0; i < MS.total; i++) {
            const c = MS.cells[i];
            if (MS.mines[i] && MS.st[i] !== 2) {
                c.className = 'ms-cell mine' + (i === hitIdx ? ' boom' : '');
                c.textContent = '💣';
            } else if (!MS.mines[i] && MS.st[i] === 2) {
                c.className = 'ms-cell wrong';
                c.textContent = '❌';
            }
        }

        msQueueOverlay({
            emoji: '💥',
            title: 'Бум!',
            sub: `Ты подорвался на мине. Время: ${sec} с.`,
            reward: null,
        }, 700);
    }

    function msCheckWin() {
        if (MS.over || MS.opened !== MS.total - MS.mineCount) return;

        const sec = msFinish();
        MS.won = true;
        // автоматически расставляем флажки на оставшихся минах
        for (let i = 0; i < MS.total; i++) {
            if (MS.mines[i] && MS.st[i] !== 2) { MS.st[i] = 2; MS.flags++; msPaintCell(i); }
        }
        msUpdateCounters(sec);
        msSetFace('😎');
        setTimeout(() => GameSound.play('win'), 180);

        msClaimReward(sec);
    }

    async function msClaimReward(sec) {
        const token = MS.token;
        const user = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
        const sub = `Поле ${MS.cfg.cols}×${MS.cfg.rows} разминировано за ${sec} с.`;
        const win = (reward) => ({ emoji: '🏆', title: 'Победа!', sub, reward });

        if (!user || !user.id) {
            msQueueOverlay(win({ text: 'Войди в аккаунт, чтобы получать монетки за победы', note: true }), 500);
            return;
        }

        msQueueOverlay(win({ text: 'Начисляем монетки…', note: true }), 500);

        let res = null;
        try {
            const sess = await MS.session;
            if (sess && sess.success && sess.game_id) {
                const r = await fetch('../api/minigames.php?action=minesweeper_win', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'minesweeper_win', user_id: user.id, game_id: sess.game_id }),
                });
                res = await r.json();
            }
        } catch (_) { res = null; }

        let reward;
        if (res && res.success) {
            reward = { text: `+${res.reward} 🪙` };
            if (window.CoinsManager && typeof CoinsManager.refresh === 'function') {
                CoinsManager.refresh();
            }
            setTimeout(() => GameSound.play('coin'), 500);
            if (typeof showToast === 'function') {
                try { showToast(`Сапёр: +${res.reward} монеток!`, 'coin'); } catch (_) {}
            }
        } else if (res && res.error === 'too_fast') {
            reward = { text: 'Слишком быстро — награда не засчитана', note: true };
        } else {
            reward = { text: 'Не удалось начислить монетки', note: true };
        }

        // если партию уже перезапустили — оверлей не трогаем (монеты уже начислены сервером)
        if (token === MS.token) {
            MS.ovData = win(reward);
            if (MS.ovVisible) msRenderOverlay();
        }
    }

    // ── Оверлей ──────────────────────────────────────────────
    // Данные кладём в MS.ovData; показываем через delay мс, если партию не перезапустили.
    function msQueueOverlay(data, delay) {
        const token = MS.token;
        MS.ovData = data;
        setTimeout(() => {
            if (token !== MS.token || !MS.over) return;
            msRenderOverlay();
        }, delay);
    }

    function msRenderOverlay() {
        const d = MS.ovData;
        const ov = $('ms-overlay');
        if (!d || !ov) return;
        $('ms-ov-emoji').textContent = d.emoji;
        $('ms-ov-title').textContent = d.title;
        $('ms-ov-sub').textContent = d.sub;
        const rw = $('ms-ov-reward');
        if (d.reward) {
            rw.style.display = '';
            rw.textContent = d.reward.text;
            rw.classList.toggle('ms-overlay-reward--note', !!d.reward.note);
        } else {
            rw.style.display = 'none';
        }
        ov.style.display = 'flex';
        MS.ovVisible = true;
    }

    function msHideOverlay() {
        const ov = $('ms-overlay');
        if (ov) ov.style.display = 'none';
        MS.ovVisible = false;
    }

    // ── Экспорт в глобальную область (для onclick в HTML) ────
    window.msStartGame = msStartGame;
    window.msRestart = msRestart;
    window.msQuit = msQuit;
    window.msZoom = msZoom;
    window.msToggleFlagMode = msToggleFlagMode;
    window.msToggleMercy = msToggleMercy;
    window.msHideOverlay = msHideOverlay;
    window.MSCore = { buildNbrs: msBuildNbrs, calcAdj: msCalcAdj, solve: msSolve, generate: msGenerateBoard }; // для тестов
})();

/* ============================================================================
   Section: chess bots
   ============================================================================ */

// ============================================================
//  ШАХМАТЫ — БОТЫ
//  1) __chessBotCore  — самодостаточный движок (поиск хода). Запускается
//                       в Web Worker, чтобы страница не зависала; если воркер
//                       недоступен — считает в основном потоке.
//  2) ChessBots       — управление партией против бота (поверх MG из minigames.js)
//  3) UI              — экран выбора режима и экран выбора бота
//  Партии с ботами целиком локальные: на сервер ничего не отправляется,
//  победы над ботами НЕ идут в статистику/ачивки «шахматных побед».
// ============================================================

// ─────────────────────────────────────────────────────────────
//  1. ДВИЖОК
//  Доска: Int8Array(64), индекс = row*8 + col, row 0 = 8-я горизонталь
//  (как в UI). Белые > 0, чёрные < 0: P=1 N=2 B=3 R=4 Q=5 K=6.
//  Ход кодируется числом: from | to<<6 | promo<<12 | flag<<15
// ─────────────────────────────────────────────────────────────
function __chessBotCore() {
    const VAL = [0, 100, 320, 330, 500, 900, 0];
    const MATE = 100000;
    const INF = 1000000;
    const F_EP = 1, F_CK = 2, F_CQ = 3, F_DBL = 4;

    const PST = [
        null,
        // пешка
        [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5,
         0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
        // конь
        [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30,
         -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
        // слон
        [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10,
         -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
        // ладья
        [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5,
         -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
        // ферзь
        [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5,
         0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
    ];
    const KING_MG = [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30,
        -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10,
        20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20];
    const KING_EG = [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30,
        -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30,
        -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50];

    // ── Таблицы ходов ────────────────────────────────────────
    const KNIGHT = [], KING = [], RAYS = [];
    const DIRS = [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]]; // 0-3 ладейные, 4-7 слоновые
    for (let sq = 0; sq < 64; sq++) {
        const r = sq >> 3, c = sq & 7;
        KNIGHT[sq] = []; KING[sq] = []; RAYS[sq] = [];
        for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
            const rr = r + dr, cc = c + dc;
            if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) KNIGHT[sq].push(rr * 8 + cc);
        }
        for (const [dr, dc] of DIRS) {
            const rr = r + dr, cc = c + dc;
            if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) KING[sq].push(rr * 8 + cc);
            const ray = [];
            for (let i = 1; i < 8; i++) {
                const r2 = r + dr * i, c2 = c + dc * i;
                if (r2 < 0 || r2 > 7 || c2 < 0 || c2 > 7) break;
                ray.push(r2 * 8 + c2);
            }
            RAYS[sq].push(ray);
        }
    }

    // ── Позиция ──────────────────────────────────────────────
    function parseFen(fen) {
        const parts = fen.trim().split(/\s+/);
        const b = new Int8Array(64);
        const map = { p:1, n:2, b:3, r:4, q:5, k:6 };
        const rows = parts[0].split('/');
        let wk = -1, bk = -1;
        for (let r = 0; r < 8; r++) {
            let c = 0;
            for (const ch of rows[r]) {
                if (ch >= '1' && ch <= '8') { c += +ch; continue; }
                const t = map[ch.toLowerCase()];
                const v = ch === ch.toUpperCase() ? t : -t;
                b[r * 8 + c] = v;
                if (v === 6) wk = r * 8 + c;
                if (v === -6) bk = r * 8 + c;
                c++;
            }
        }
        const cs = parts[2] || '-';
        let cast = 0;
        if (cs.includes('K')) cast |= 1;
        if (cs.includes('Q')) cast |= 2;
        if (cs.includes('k')) cast |= 4;
        if (cs.includes('q')) cast |= 8;
        let ep = -1;
        if (parts[3] && parts[3] !== '-') ep = (8 - parseInt(parts[3][1])) * 8 + (parts[3].charCodeAt(0) - 97);
        return { b, side: parts[1] === 'b' ? -1 : 1, cast, ep, half: parseInt(parts[4] || 0) || 0, wk, bk };
    }

    // Ключ позиции (4 первых поля FEN) — совпадает с ключом в контроллере
    function keyOf(pos) {
        const letters = ['', 'p', 'n', 'b', 'r', 'q', 'k'];
        let s = '';
        for (let r = 0; r < 8; r++) {
            let e = 0;
            for (let c = 0; c < 8; c++) {
                const p = pos.b[r * 8 + c];
                if (!p) { e++; continue; }
                if (e) { s += e; e = 0; }
                const l = letters[Math.abs(p)];
                s += p > 0 ? l.toUpperCase() : l;
            }
            if (e) s += e;
            if (r < 7) s += '/';
        }
        s += pos.side === 1 ? ' w ' : ' b ';
        let cs = '';
        if (pos.cast & 1) cs += 'K';
        if (pos.cast & 2) cs += 'Q';
        if (pos.cast & 4) cs += 'k';
        if (pos.cast & 8) cs += 'q';
        s += (cs || '-') + ' ';
        s += pos.ep >= 0 ? String.fromCharCode(97 + (pos.ep & 7)) + (8 - (pos.ep >> 3)) : '-';
        return s;
    }

    function isAttacked(b, sq, by) {
        const r = sq >> 3, c = sq & 7;
        // пешки: белая пешка стоит на строку ниже (r+1), чёрная — выше (r-1)
        const pr = by === 1 ? r + 1 : r - 1;
        if (pr >= 0 && pr < 8) {
            if (c > 0 && b[pr * 8 + c - 1] === by) return true;
            if (c < 7 && b[pr * 8 + c + 1] === by) return true;
        }
        const kn = KNIGHT[sq];
        for (let i = 0; i < kn.length; i++) if (b[kn[i]] === by * 2) return true;
        const kg = KING[sq];
        for (let i = 0; i < kg.length; i++) if (b[kg[i]] === by * 6) return true;
        for (let d = 0; d < 8; d++) {
            const ray = RAYS[sq][d];
            const straight = d < 4;
            for (let i = 0; i < ray.length; i++) {
                const p = b[ray[i]];
                if (!p) continue;
                if (p * by > 0) {
                    const a = Math.abs(p);
                    if (a === 5 || (straight ? a === 4 : a === 3)) return true;
                }
                break;
            }
        }
        return false;
    }

    function inCheck(pos, side) {
        return isAttacked(pos.b, side === 1 ? pos.wk : pos.bk, -side);
    }

    // ── Генерация ходов (псевдолегальных) ────────────────────
    function genMoves(pos, capturesOnly) {
        const b = pos.b, side = pos.side, moves = [];
        const add = (from, to, promo, flag) => moves.push(from | (to << 6) | ((promo || 0) << 12) | ((flag || 0) << 15));
        for (let sq = 0; sq < 64; sq++) {
            const p = b[sq];
            if (!p || p * side < 0) continue;
            const t = Math.abs(p), r = sq >> 3, c = sq & 7;
            if (t === 1) {
                const dir = side === 1 ? -1 : 1;
                const startRow = side === 1 ? 6 : 1;
                const promoRow = side === 1 ? 0 : 7;
                const nr = r + dir;
                if (nr < 0 || nr > 7) continue;
                if (!b[nr * 8 + c]) {
                    if (nr === promoRow) { for (const pr of [5, 4, 3, 2]) add(sq, nr * 8 + c, pr, 0); }
                    else if (!capturesOnly) {
                        add(sq, nr * 8 + c, 0, 0);
                        if (r === startRow && !b[(r + 2 * dir) * 8 + c]) add(sq, (r + 2 * dir) * 8 + c, 0, F_DBL);
                    }
                }
                for (const dc of [-1, 1]) {
                    const cc = c + dc;
                    if (cc < 0 || cc > 7) continue;
                    const to = nr * 8 + cc;
                    const tp = b[to];
                    if (tp && tp * side < 0) {
                        if (nr === promoRow) { for (const pr of [5, 4, 3, 2]) add(sq, to, pr, 0); }
                        else add(sq, to, 0, 0);
                    } else if (!tp && to === pos.ep) {
                        add(sq, to, 0, F_EP);
                    }
                }
            } else if (t === 2 || t === 6) {
                const list = t === 2 ? KNIGHT[sq] : KING[sq];
                for (let i = 0; i < list.length; i++) {
                    const to = list[i], tp = b[to];
                    if (tp * side > 0) continue;
                    if (capturesOnly && !tp) continue;
                    add(sq, to, 0, 0);
                }
                if (t === 6 && !capturesOnly) {
                    if (side === 1 && sq === 60) {
                        if ((pos.cast & 1) && !b[61] && !b[62] && b[63] === 4 &&
                            !isAttacked(b, 60, -1) && !isAttacked(b, 61, -1) && !isAttacked(b, 62, -1)) add(60, 62, 0, F_CK);
                        if ((pos.cast & 2) && !b[59] && !b[58] && !b[57] && b[56] === 4 &&
                            !isAttacked(b, 60, -1) && !isAttacked(b, 59, -1) && !isAttacked(b, 58, -1)) add(60, 58, 0, F_CQ);
                    } else if (side === -1 && sq === 4) {
                        if ((pos.cast & 4) && !b[5] && !b[6] && b[7] === -4 &&
                            !isAttacked(b, 4, 1) && !isAttacked(b, 5, 1) && !isAttacked(b, 6, 1)) add(4, 6, 0, F_CK);
                        if ((pos.cast & 8) && !b[3] && !b[2] && !b[1] && b[0] === -4 &&
                            !isAttacked(b, 4, 1) && !isAttacked(b, 3, 1) && !isAttacked(b, 2, 1)) add(4, 2, 0, F_CQ);
                    }
                }
            } else {
                const d0 = t === 3 ? 4 : 0, d1 = t === 4 ? 4 : 8;
                for (let d = d0; d < d1; d++) {
                    const ray = RAYS[sq][d];
                    for (let i = 0; i < ray.length; i++) {
                        const to = ray[i], tp = b[to];
                        if (!tp) { if (!capturesOnly) add(sq, to, 0, 0); continue; }
                        if (tp * side < 0) add(sq, to, 0, 0);
                        break;
                    }
                }
            }
        }
        return moves;
    }

    function makeMove(pos, m) {
        const from = m & 63, to = (m >> 6) & 63, promo = (m >> 12) & 7, flag = (m >> 15) & 7;
        const side = pos.side;
        const b = pos.b.slice();
        const piece = b[from], captured = b[to];
        b[from] = 0;
        b[to] = promo ? side * promo : piece;
        if (flag === F_EP) b[side === 1 ? to + 8 : to - 8] = 0;
        if (flag === F_CK) { if (side === 1) { b[63] = 0; b[61] = 4; } else { b[7] = 0; b[5] = -4; } }
        if (flag === F_CQ) { if (side === 1) { b[56] = 0; b[59] = 4; } else { b[0] = 0; b[3] = -4; } }
        let cast = pos.cast;
        if (piece === 6) cast &= ~3;
        if (piece === -6) cast &= ~12;
        if (from === 63 || to === 63) cast &= ~1;
        if (from === 56 || to === 56) cast &= ~2;
        if (from === 7 || to === 7) cast &= ~4;
        if (from === 0 || to === 0) cast &= ~8;
        return {
            b, side: -side, cast,
            ep: flag === F_DBL ? (from + to) >> 1 : -1,
            half: (Math.abs(piece) === 1 || captured || flag === F_EP) ? 0 : pos.half + 1,
            wk: piece === 6 ? to : pos.wk,
            bk: piece === -6 ? to : pos.bk,
        };
    }

    // ── Оценка (с точки зрения стороны, которая ходит) ───────
    function evaluate(pos) {
        const b = pos.b;
        let score = 0, npmW = 0, npmB = 0, bishopsW = 0, bishopsB = 0, matW = 0, matB = 0;
        for (let sq = 0; sq < 64; sq++) {
            const p = b[sq];
            if (!p) continue;
            const a = p > 0 ? p : -p;
            if (a === 6) continue;
            if (p > 0) {
                score += VAL[a] + PST[a][sq];
                matW += VAL[a];
                if (a > 1) npmW += VAL[a];
                if (a === 3) bishopsW++;
            } else {
                score -= VAL[a] + PST[a][sq ^ 56];
                matB += VAL[a];
                if (a > 1) npmB += VAL[a];
                if (a === 3) bishopsB++;
            }
        }
        if (bishopsW >= 2) score += 30;
        if (bishopsB >= 2) score -= 30;
        const endgame = (npmW + npmB) <= 1300; // мало тяжёлых фигур — эндшпиль
        const wk = pos.wk, bk = pos.bk;
        score += endgame ? KING_EG[wk] - KING_EG[bk ^ 56] : KING_MG[wk] - KING_MG[bk ^ 56];

        // Добивание: у проигрывающей стороны остались только король и пешки
        const diff = matW - matB;
        if (endgame && Math.abs(diff) >= 300) {
            const winnerW = diff > 0;
            const loserNpm = winnerW ? npmB : npmW;
            if (loserNpm === 0) {
                const lk = winnerW ? bk : wk, wkSq = winnerW ? wk : bk;
                const lr = lk >> 3, lc = lk & 7;
                const centerDist = Math.abs(lr - 3.5) + Math.abs(lc - 3.5);
                const kingDist = Math.abs((lk >> 3) - (wkSq >> 3)) + Math.abs((lk & 7) - (wkSq & 7));
                const bonus = centerDist * 12 + (14 - kingDist) * 5;
                score += winnerW ? bonus : -bonus;
            }
        }
        return pos.side === 1 ? score : -score;
    }

    // ── Поиск ────────────────────────────────────────────────
    let nodes = 0, stopped = false, deadline = 0;

    function orderScore(pos, m) {
        const from = m & 63, to = (m >> 6) & 63, promo = (m >> 12) & 7, flag = (m >> 15) & 7;
        const victim = flag === F_EP ? 1 : Math.abs(pos.b[to]);
        const attacker = Math.abs(pos.b[from]);
        let s = 0;
        if (victim) s += 10 * VAL[victim] - VAL[attacker] + 10000;
        if (promo) s += VAL[promo] + 9000;
        return s;
    }
    function sortMoves(pos, moves) {
        const sc = new Map();
        for (const m of moves) sc.set(m, orderScore(pos, m));
        moves.sort((a, b) => sc.get(b) - sc.get(a));
    }

    function qsearch(pos, alpha, beta, qd) {
        nodes++;
        if ((nodes & 2047) === 0 && Date.now() > deadline) stopped = true;
        if (stopped) return 0;
        const stand = evaluate(pos);
        if (stand >= beta) return stand;
        if (stand > alpha) alpha = stand;
        if (qd <= 0) return alpha;
        const moves = genMoves(pos, true);
        sortMoves(pos, moves);
        for (const m of moves) {
            const np = makeMove(pos, m);
            if (inCheck(np, pos.side)) continue;
            const score = -qsearch(np, -beta, -alpha, qd - 1);
            if (stopped) return 0;
            if (score >= beta) return score;
            if (score > alpha) alpha = score;
        }
        return alpha;
    }

    function search(pos, depth, alpha, beta, ply) {
        nodes++;
        if ((nodes & 2047) === 0 && Date.now() > deadline) stopped = true;
        if (stopped) return 0;
        if (pos.half >= 100) return 0;
        const chk = inCheck(pos, pos.side);
        if (chk) depth++;                       // расширение при шахе
        if (depth <= 0) return qsearch(pos, alpha, beta, 6);
        const moves = genMoves(pos, false);
        sortMoves(pos, moves);
        let legal = 0, best = -INF;
        for (const m of moves) {
            const np = makeMove(pos, m);
            if (inCheck(np, pos.side)) continue;
            legal++;
            const score = -search(np, depth - 1, -beta, -alpha, ply + 1);
            if (stopped) return 0;
            if (score > best) best = score;
            if (score > alpha) alpha = score;
            if (alpha >= beta) break;
        }
        if (!legal) return chk ? -MATE + ply : 0;
        return best;
    }

    function legalRoot(pos) {
        const res = [];
        for (const m of genMoves(pos, false)) {
            const np = makeMove(pos, m);
            if (!inCheck(np, pos.side)) res.push({ m, np });
        }
        return res;
    }

    function decode(m) {
        const from = m & 63, to = (m >> 6) & 63, promo = (m >> 12) & 7;
        return { fr: from >> 3, fc: from & 7, tr: to >> 3, tc: to & 7, promo: promo ? 'nbrq'[promo - 2] : '' };
    }
    function shuffle(a) {
        for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
        return a;
    }
    function isMate(pos) {
        if (!inCheck(pos, pos.side)) return false;
        return legalRoot(pos).length === 0;
    }

    // ── Уровни ───────────────────────────────────────────────
    // Лёгкий: смотрит на 1 ход вперёд, часто ошибается, иногда ходит случайно.
    function chooseEasy(pos, root) {
        // Мат в 1 ход замечает почти всегда
        for (const r of root) if (isMate(r.np) && Math.random() < 0.7) return r.m;
        if (Math.random() < 0.28) return root[Math.floor(Math.random() * root.length)].m;
        let best = null, bestScore = -INF;
        for (const r of root) {
            const s = -evaluate(r.np) + (Math.random() * 2 - 1) * 160;
            if (s > bestScore) { bestScore = s; best = r.m; }
        }
        return best;
    }

    // Средний: перебор на 2 хода + добор взятий; иногда выбирает не лучший ход.
    function chooseMedium(pos, root) {
        deadline = Date.now() + 1500; stopped = false; nodes = 0;
        const scored = [];
        for (const r of shuffle(root.slice())) {
            let s;
            if (isMate(r.np)) s = MATE;
            else s = -search(r.np, 1, -INF, INF, 1);
            if (stopped) s = -evaluate(r.np);
            scored.push({ m: r.m, s });
        }
        scored.sort((a, b) => b.s - a.s);
        if (scored[0].s >= MATE - 10) return scored[0].m;
        // 12% — один из трёх лучших; иначе — случайный из почти равных лучшему
        if (Math.random() < 0.12) return scored[Math.floor(Math.random() * Math.min(3, scored.length))].m;
        const near = scored.filter(x => x.s >= scored[0].s - 20);
        return near[Math.floor(Math.random() * near.length)].m;
    }

    // Сложный: итеративное углубление до 6 полуходов (~2.3 с), избегает повторов, когда выигрывает.
    function chooseHard(pos, root, positions) {
        const timeMs = 2300;
        deadline = Date.now() + timeMs; stopped = false; nodes = 0;
        shuffle(root);
        // сначала взятия/превращения
        root.sort((a, b) => orderScore(pos, b.m) - orderScore(pos, a.m));
        let bestMove = root[0].m;
        let rootScores = new Map();
        for (const r of root) { if (isMate(r.np)) return r.m; }
        for (let depth = 1; depth <= 6; depth++) {
            let alpha = -INF, curBest = null, curBestScore = -INF;
            const scores = new Map();
            for (const r of root) {
                let s = -search(r.np, depth - 1, -INF, -alpha, 1);
                if (stopped) break;
                // избегаем повторения позиций, если мы лучше
                if (positions) {
                    const seen = positions[keyOf(r.np)] || 0;
                    if (seen > 0 && s > 40) s -= 60 * seen;
                }
                scores.set(r.m, s);
                if (s > curBestScore) { curBestScore = s; curBest = r.m; }
                if (s > alpha) alpha = s;
            }
            if (stopped) break;
            bestMove = curBest;
            rootScores = scores;
            // следующую итерацию начинаем с лучшего хода
            root.sort((a, b) => (scores.get(b.m) ?? -INF) - (scores.get(a.m) ?? -INF));
            if (curBestScore >= MATE - 100) break;
        }
        return bestMove;
    }

    function choose(fen, level, positions) {
        const pos = parseFen(fen);
        const root = legalRoot(pos);
        if (!root.length) return null;
        if (root.length === 1) return decode(root[0].m);
        let m;
        if (level === 'easy') m = chooseEasy(pos, root);
        else if (level === 'medium') m = chooseMedium(pos, root);
        else m = chooseHard(pos, root, positions);
        return decode(m);
    }

    // В воркере — слушаем сообщения; в основном потоке — отдаём API
    if (typeof importScripts === 'function') {
        self.onmessage = (e) => {
            const { id, fen, level, positions } = e.data;
            let move = null;
            try { move = choose(fen, level, positions); } catch (err) { move = null; }
            self.postMessage({ id, move });
        };
        return null;
    }
    return { choose };
}

// ─────────────────────────────────────────────────────────────
//  2. КОНТРОЛЛЕР ПАРТИИ ПРОТИВ БОТА
// ─────────────────────────────────────────────────────────────
const ChessBots = (function () {
    const LEVELS = {
        easy:   { name: 'Лёгкий',  icon: '😊', minDelay: 450 },
        medium: { name: 'Средний', icon: '🤔', minDelay: 500 },
        hard:   { name: 'Сложный', icon: '😈', minDelay: 300 },
    };
    const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

    let worker = null, workerFailed = false, direct = null, reqId = 0;
    const pending = new Map();
    let colorChoice = 'white';

    function getWorker() {
        if (worker || workerFailed) return worker;
        try {
            const src = '(' + __chessBotCore.toString() + ')();';
            const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
            worker = new Worker(url);
            worker.onmessage = (e) => {
                const cb = pending.get(e.data.id);
                if (cb) { pending.delete(e.data.id); cb.resolve(e.data.move); }
            };
            worker.onerror = () => {
                // воркер не заработал — переходим на расчёт в основном потоке
                workerFailed = true; worker = null;
                pending.forEach(cb => cb.fallback());
                pending.clear();
            };
        } catch (e) { workerFailed = true; worker = null; }
        return worker;
    }

    function thinkDirect(fen, level, positions) {
        return new Promise(resolve => setTimeout(() => {
            try {
                if (!direct) direct = __chessBotCore();
                resolve(direct.choose(fen, level, positions));
            } catch (e) { resolve(null); }
        }, 30));
    }

    function think(fen, level, positions) {
        const w = getWorker();
        if (!w) return thinkDirect(fen, level, positions);
        return new Promise(resolve => {
            const id = ++reqId;
            pending.set(id, {
                resolve,
                fallback: () => thinkDirect(fen, level, positions).then(resolve),
            });
            w.postMessage({ id, fen, level, positions });
        });
    }

    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const keyOfFen = (fen) => fen.split(' ').slice(0, 4).join(' ');

    // ── Сброс состояния бота (выход из партии, переход к PvP) ─
    function reset() {
        if (MG.bot) MG.bot.token = -1;
        MG.bot = null;
    }

    // ── Старт партии ─────────────────────────────────────────
    function start(level, color) {
        const user = getCurrentUser();
        if (!user) { navigateTo('login'); return; }
        if (!LEVELS[level]) return;
        reset();
        mgStopPoll();
        if (color === 'random') color = Math.random() < 0.5 ? 'white' : 'black';

        const bot = {
            level,
            humanColor: color,
            color: color === 'white' ? 'black' : 'white',
            token: Date.now(),
            thinking: false,
            half: 0,
            positions: {},
            drawReason: null,
        };
        bot.positions[keyOfFen(START_FEN)] = 1;
        MG.bot = bot;

        const botName = `Бот · ${LEVELS[level].name}`;
        const humanName = user.username || user.name || 'Ты';
        const humanAvatar = user.avatar || '';
        MG.gameId = null;
        MG.myColor = color;
        MG.moveHistory = [];
        MG.lastMove = null;
        MG.selected = null;
        MG.validMoves = [];
        MG.currentGame = {
            id: null,
            white_id: color === 'white' ? user.id : 0,
            black_id: color === 'black' ? user.id : 0,
            white_name: color === 'white' ? humanName : botName,
            black_name: color === 'black' ? humanName : botName,
            white_avatar: color === 'white' ? humanAvatar : '',
            black_avatar: color === 'black' ? humanAvatar : '',
            fen: START_FEN, moves: '', status: 'active', turn: 'white', draw_offer: 'none',
        };

        mgShowSection('chess-board-wrap');
        mgInitBoard(MG.currentGame);
        // Аватар бота — робот
        const botAvatarEl = document.getElementById(color === 'white' ? 'mg-avatar-black' : 'mg-avatar-white');
        if (botAvatarEl) { botAvatarEl.textContent = '🤖'; botAvatarEl.style.fontSize = '20px'; }
        const humanAvatarEl = document.getElementById(color === 'white' ? 'mg-avatar-white' : 'mg-avatar-black');
        if (humanAvatarEl) humanAvatarEl.style.fontSize = '';

        if (bot.color === 'white') takeTurn();
    }

    function rematch() {
        const bot = MG.bot;
        if (!bot) return;
        start(bot.level, bot.humanColor);
    }

    // ── Ничьи по правилам (не только пат) ────────────────────
    function insufficientMaterial(engine) {
        const minors = [];
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
            const p = engine.board[r][c];
            if (!p) continue;
            const t = p.toLowerCase();
            if (t === 'k') continue;
            if (t === 'n' || t === 'b') minors.push({ t, sq: (r + c) % 2 });
            else return false; // пешка/ладья/ферзь
        }
        if (minors.length <= 1) return true;
        if (minors.length === 2 && minors.every(m => m.t === 'b') && minors[0].sq === minors[1].sq) return true;
        return false;
    }

    // Регистрируем сыгранный ход (после него на доске уже новая позиция).
    // Возвращает причину ничьей или null.
    function registerMove(nextTurn, resetClock) {
        const bot = MG.bot;
        if (!bot) return null;
        bot.half = resetClock ? 0 : bot.half + 1;
        const key = keyOfFen(MG.board.toFEN(nextTurn));
        bot.positions[key] = (bot.positions[key] || 0) + 1;
        if (insufficientMaterial(MG.board)) return 'Недостаточно материала для мата';
        if (bot.positions[key] >= 3) return 'Троекратное повторение позиции';
        if (bot.half >= 100) return 'Правило 50 ходов';
        return null;
    }

    // ── Ход бота ─────────────────────────────────────────────
    async function takeTurn() {
        const bot = MG.bot;
        if (!bot || bot.thinking) return;
        const game = MG.currentGame;
        if (!game || game.status !== 'active' || game.turn !== bot.color) return;
        const token = bot.token;
        bot.thinking = true;
        const t0 = performance.now();
        const fen = MG.board.toFEN(game.turn);
        let move = null;
        try { move = await think(fen, bot.level, bot.positions); } catch (e) { move = null; }
        const wait = LEVELS[bot.level].minDelay - (performance.now() - t0);
        if (wait > 0) await sleep(wait);
        bot.thinking = false;
        if (MG.bot !== bot || bot.token !== token || MG.currentGame.status !== 'active') return;

        if (!move) move = fallbackMove(bot.color);
        if (!move) return;
        applyBotMove(move);
    }

    // Запасной вариант, если движок бота вернул пусто: любой легальный ход
    function fallbackMove(color) {
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
            const p = MG.board.getPiece(r, c);
            if (!p || pieceColor(p) !== color) continue;
            const mv = MG.board.getValidMoves(r, c);
            if (mv.length) return { fr: r, fc: c, tr: mv[0].row, tc: mv[0].col, promo: (p.toLowerCase() === 'p' && (mv[0].row === 0 || mv[0].row === 7)) ? 'q' : '' };
        }
        return null;
    }

    function applyBotMove(m) {
        const bot = MG.bot, color = bot.color;
        const piece = MG.board.getPiece(m.fr, m.fc);
        if (!piece) return;
        const captured = MG.board.getPiece(m.tr, m.tc);
        const isPawn = piece.toLowerCase() === 'p';
        const promo = m.promo ? (color === 'white' ? m.promo.toUpperCase() : m.promo.toLowerCase()) : '';

        const result = MG.board.applyMove(m.fr, m.fc, m.tr, m.tc, promo);
        MG.lastMove = { fromRow: m.fr, fromCol: m.fc, toRow: m.tr, toCol: m.tc };
        mgMoveSound(result, !!captured || (isPawn && m.fc !== m.tc), piece, m.fc, m.tc, promo);
        MG.moveHistory.push(toAlgebraic(m.fc, m.fr) + toAlgebraic(m.tc, m.tr) + promo);

        const newTurn = color === 'white' ? 'black' : 'white';
        let newStatus = 'active';
        if (result.checkmate) newStatus = color === 'white' ? 'white_wins' : 'black_wins';
        else if (result.stalemate) { newStatus = 'draw'; bot.drawReason = 'Пат — у тебя нет ходов, но нет и шаха'; }
        else {
            const reason = registerMove(newTurn, isPawn || !!captured);
            if (reason) { newStatus = 'draw'; bot.drawReason = reason; }
        }

        MG.currentGame.turn = newTurn;
        MG.currentGame.status = newStatus;
        MG.selected = null;
        MG.validMoves = [];
        mgRenderBoard();
        mgUpdateStatus();
        mgRenderMoveHistory();
        mgUpdateTurnDots();

        if (newStatus !== 'active') setTimeout(() => mgShowGameOver(newStatus), 800);
    }

    // ── UI: выбор режима / бота ──────────────────────────────
    function setColor(c) {
        colorChoice = c;
        document.querySelectorAll('.mg-color-pill').forEach(el => {
            el.classList.toggle('mg-color-pill--active', el.dataset.color === c);
        });
    }

    return {
        LEVELS, start, rematch, reset, registerMove, setColor, takeTurn,
        getColor: () => colorChoice,
    };
})();

// ── Глобальные обработчики для разметки ───────────────────────
function mgChessModePvp() {
    ChessBots.reset();
    mgShowSection('chess-opponent');
    mgLoadOpponents();
}
function mgChessModeBot() {
    ChessBots.reset();
    ChessBots.setColor(ChessBots.getColor());
    mgShowSection('chess-bot');
}
function mgChessBotPickColor(c) { ChessBots.setColor(c); }
function mgChessBotStart(level) { ChessBots.start(level, ChessBots.getColor()); }
function mgChessBotRematch() { ChessBots.rematch(); }
window.chessBotReset = ChessBots.reset;
window.chessBotRegisterMove = ChessBots.registerMove;
window.chessBotTakeTurn = ChessBots.takeTurn;

// Клик по карточке «Шахматы» теперь ведёт на выбор режима
(function () {
    const prevSelect = window.mgSelectGame;
    window.mgSelectGame = function (game) {
        if (game === 'chess') { mgShowSection('chess-mode'); return; }
        prevSelect(game);
    };

    // Скрываем наши экраны при переходе на любые другие
    const MODE_SCREENS = ['mg-chess-mode', 'mg-chess-bot'];
    const hide = () => MODE_SCREENS.forEach(id => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });

    const prevShow = window.mgShowSection;
    window.mgShowSection = function (name) {
        hide();
        prevShow(name);
    };
    const prevHideAll = window.mgShowSection_hideAll;
    window.mgShowSection_hideAll = function () {
        if (prevHideAll) prevHideAll();
        hide();
    };
})();

/* ============================================================================
   Section: Match 3
   ============================================================================ */

// ============================================================
//  ТРИ В РЯД (m3-*)
//  Играется на время: каждое объединение даёт секунды (зависят от сложности).
//  Бустеры (появляются при объединении; «линия» и «бомба» срабатывают, когда попадают в
//  объединение своего цвета — обмен сам по себе их не взрывает):
//    4 в ряд      → «линия»  — убирает всю строку / весь столбец;
//    Г / Т / плюс → «бомба»  — убирает область 3×3 вокруг себя;
//    5 в ряд      → «радуга» — при обмене с любой клеткой убирает все клетки её цвета
//                              (радугу можно менять с любой клеткой, объединение не нужно).
//  Цепная реакция: если бустер ЛЮБОГО вида разрушается чужим эффектом (взрыв бомбы, луч линии,
//  радуга), он не пропадает, а срабатывает. Радуга, разрушенная таким образом, убирает самый
//  многочисленный на поле цвет.
//  Динамика: таймер с каждой секундой игры бежит быстрее («темп» растёт), а прибавка за
//  объединение зависит от сложности — поэтому партии не растягиваются бесконечно.
//  Нет ни одной возможной комбинации — игра окончена.
//  Рекорд по сложности пишется в api/minigames.php → record_m3_score
//  Прогресс для ачивок (объединения, бустеры, радуга, комбо) — record_m3_progress (см. PROG ниже).
//  и показывается во вкладке «Игровая статистика» профиля.
//  Подключается ПОСЛЕ minigames.js / minesweeper.js / chess-bots.js —
//  расширяет их навигацию (mgSelectGame, mgShowSection).
// ============================================================
(function () {
    'use strict';

    // ── Конфигурация ─────────────────────────────────────────
    //  time   — стартовое время, с
    //  bonus  — секунд за каждое объединение
    //  accel  — через сколько секунд игры таймер бежит вдвое быстрее (меньше = жёстче);
    //           темп = 1 + прошло_секунд / accel, не больше TEMPO_MAX
    const M3_LEVELS = {
        easy:   { name: 'Лёгкий',  size: 6, time: 60, colors: 5, bonus: 1.0, accel: 70 },
        medium: { name: 'Средний', size: 7, time: 50, colors: 6, bonus: 0.8, accel: 50 },
        hard:   { name: 'Сложный', size: 8, time: 40, colors: 7, bonus: 0.6, accel: 40 },
    };
    const TEMPO_MAX = 5;

    // Бустер, разрушенный взрывом / линией / радугой, срабатывает сам (цепная реакция).
    const CHAIN_REACTIONS = true;

    const N = 'n', H = 'h', V = 'v', X = 'x', B = 'b'; // обычная / линия-строка / линия-столбец / бомба 3×3 / радуга

    // ── Очки ─────────────────────────────────────────────────
    //  Объединение (за каждую линию): 3 → 30, 4 → 80, 5 → 150, 6+ → 150 + 50 за каждую лишнюю клетку.
    //  Бустер «линия»: 15 за каждую убранную им клетку; «бомба 3×3»: 20; «радуга»: 20 (две радуги вместе — 30).
    //  Комбо: каждый следующий каскад в рамках одного хода умножает очки шага:
    //         ×1 → ×1.5 → ×2 → ×2.5 … максимум ×5.
    const SCORE = { line: 15, area: 20, bomb: 20, bombBomb: 30, comboStep: 0.5, comboMax: 5 };

    function runPoints(len) {
        if (len <= 3) return 30;
        if (len === 4) return 80;
        if (len === 5) return 150;
        return 150 + (len - 5) * 50;
    }
    function comboMult(step) {
        return Math.min(SCORE.comboMax, 1 + SCORE.comboStep * (step - 1));
    }
    // Темп таймера: во сколько раз быстрее бежит время после elapsed секунд игры
    function tempoAt(elapsed, accel) {
        return Math.min(TEMPO_MAX, 1 + Math.max(0, elapsed) / accel);
    }

    // ════════════════════════════════════════════════════════
    //  ЯДРО (чистая логика, без DOM)
    // ════════════════════════════════════════════════════════
    let _uid = 0;
    function mk(color, type) { return { id: ++_uid, color: color, type: type || N, el: null }; }

    function isBooster(t) { return !!t && (t.type === H || t.type === V || t.type === X); }
    // Любой бустер, который может сработать от разрушения: линия, бомба и радуга
    function isChainable(t) { return !!t && (t.type === H || t.type === V || t.type === X || t.type === B); }
    function same(t, col) { return !!t && t.type !== B && t.color === col; }

    function emptyGrid(n) {
        const g = new Array(n);
        for (let r = 0; r < n; r++) g[r] = new Array(n).fill(null);
        return g;
    }

    // Все линии из 3+ одинаковых клеток (радуга цвета не имеет и в линиях не участвует;
    // бустеры «линия» и «бомба» участвуют как клетки своего цвета)
    function findRuns(g, n) {
        const runs = [];
        for (let r = 0; r < n; r++) {
            let c = 0;
            while (c < n) {
                const t = g[r][c];
                if (!t || t.type === B) { c++; continue; }
                let e = c + 1;
                while (e < n && same(g[r][e], t.color)) e++;
                if (e - c >= 3) {
                    const cells = [];
                    for (let k = c; k < e; k++) cells.push([r, k]);
                    runs.push({ dir: 'h', len: e - c, color: t.color, cells: cells });
                }
                c = e;
            }
        }
        for (let c = 0; c < n; c++) {
            let r = 0;
            while (r < n) {
                const t = g[r][c];
                if (!t || t.type === B) { r++; continue; }
                let e = r + 1;
                while (e < n && same(g[e][c], t.color)) e++;
                if (e - r >= 3) {
                    const cells = [];
                    for (let k = r; k < e; k++) cells.push([k, c]);
                    runs.push({ dir: 'v', len: e - r, color: t.color, cells: cells });
                }
                r = e;
            }
        }
        return runs;
    }

    // Есть ли линия 3+ через клетку (быстрая проверка для поиска ходов)
    function matchAt(g, n, r, c) {
        const t = g[r][c];
        if (!t || t.type === B) return false;
        const col = t.color;
        let h = 1;
        for (let k = c - 1; k >= 0 && same(g[r][k], col); k--) h++;
        for (let k = c + 1; k < n && same(g[r][k], col); k++) h++;
        if (h >= 3) return true;
        let v = 1;
        for (let k = r - 1; k >= 0 && same(g[k][c], col); k--) v++;
        for (let k = r + 1; k < n && same(g[k][c], col); k++) v++;
        return v >= 3;
    }

    // Ход допустим, если задействована радуга или обмен даёт линию.
    // Бустеры «линия» и «бомба» от обмена не взрываются — им нужно объединение своего цвета.
    function isValidSwap(g, n, a, b) {
        const ta = g[a.r][a.c], tb = g[b.r][b.c];
        if (!ta || !tb) return false;
        if (ta.type === B || tb.type === B) return true;
        g[a.r][a.c] = tb; g[b.r][b.c] = ta;
        const ok = matchAt(g, n, a.r, a.c) || matchAt(g, n, b.r, b.c);
        g[a.r][a.c] = ta; g[b.r][b.c] = tb;
        return ok;
    }

    function hasMoves(g, n) {
        for (let r = 0; r < n; r++) {
            for (let c = 0; c < n; c++) {
                if (c + 1 < n && isValidSwap(g, n, { r: r, c: c }, { r: r, c: c + 1 })) return true;
                if (r + 1 < n && isValidSwap(g, n, { r: r, c: c }, { r: r + 1, c: c })) return true;
            }
        }
        return false;
    }

    // Начальное поле: без готовых линий и с хотя бы одним возможным ходом
    function genGrid(n, colors, rnd) {
        rnd = rnd || Math.random;
        for (let attempt = 0; attempt < 500; attempt++) {
            const g = emptyGrid(n);
            for (let r = 0; r < n; r++) {
                for (let c = 0; c < n; c++) {
                    let col, guard = 0;
                    do {
                        col = Math.floor(rnd() * colors);
                        guard++;
                    } while (guard < 30 && (
                        (c >= 2 && same(g[r][c - 1], col) && same(g[r][c - 2], col)) ||
                        (r >= 2 && same(g[r - 1][c], col) && same(g[r - 2][c], col))
                    ));
                    g[r][c] = mk(col, N);
                }
            }
            if (findRuns(g, n).length === 0 && hasMoves(g, n)) return g;
        }
        return null;
    }

    // Особый обмен: работает только радуга. ta теперь стоит в клетке posA, tb — в posB.
    function detectSpecial(ta, tb, posA, posB) {
        if (ta.type === B && tb.type === B) return { kind: 'all' };
        if (ta.type === B || tb.type === B) {
            const bombIsA = ta.type === B;
            const other = bombIsA ? tb : ta;
            return { kind: 'color', color: other.color, bombCell: bombIsA ? posA : posB };
        }
        return null;
    }

    // Клетки, которые убирает сработавший бустер
    function effectCells(n, r, c, type) {
        const out = [];
        if (type === H) { for (let cc = 0; cc < n; cc++) out.push(r * n + cc); }
        else if (type === V) { for (let rr = 0; rr < n; rr++) out.push(rr * n + c); }
        else if (type === X) {
            for (let dr = -1; dr <= 1; dr++) {
                for (let dc = -1; dc <= 1; dc++) {
                    const rr = r + dr, cc = c + dc;
                    if (rr >= 0 && cc >= 0 && rr < n && cc < n) out.push(rr * n + cc);
                }
            }
        }
        return out;
    }

    // Самый многочисленный цвет среди клеток, которые ещё остаются на поле (для радуги, разрушенной цепочкой)
    function dominantColor(g, n, clear, protect) {
        const cnt = {};
        let best = -1, bestN = 0;
        for (let r = 0; r < n; r++) {
            for (let c = 0; c < n; c++) {
                const t = g[r][c], k = r * n + c;
                if (!t || t.type === B || clear.has(k) || protect.has(k)) continue;
                cnt[t.color] = (cnt[t.color] || 0) + 1;
                if (cnt[t.color] > bestN) { bestN = cnt[t.color]; best = t.color; }
            }
        }
        return best;
    }

    // Срабатывание бустеров из seeds (ключи клеток). protect — клетки, которые нельзя трогать.
    // Бустеры, задетые эффектом другого бустера, встают в очередь и срабатывают тоже (цепная реакция).
    function expandBoosters(g, n, clear, seeds, protect, onAdd) {
        const queue = seeds.slice(), done = new Set(), activated = [];
        const add = function (kk, type) {
            if (protect.has(kk) || clear.has(kk)) return;
            clear.add(kk);
            onAdd(kk, type);
            if (CHAIN_REACTIONS && isChainable(g[(kk / n) | 0][kk % n])) queue.push(kk);
        };
        while (queue.length) {
            const k = queue.pop();
            if (done.has(k)) continue;
            done.add(k);
            const r = (k / n) | 0, c = k % n, t = g[r][c];
            if (!isChainable(t)) continue;
            if (t.type === B) {
                // радуга, разрушенная чужим эффектом: убирает самый частый цвет
                const col = dominantColor(g, n, clear, protect);
                const cells = [];
                if (col >= 0) {
                    for (let rr = 0; rr < n; rr++) {
                        for (let cc = 0; cc < n; cc++) {
                            const tt = g[rr][cc], kk = rr * n + cc;
                            if (tt && tt.type !== B && tt.color === col && !clear.has(kk) && !protect.has(kk)) cells.push(kk);
                        }
                    }
                }
                activated.push({ type: B, r: r, c: c, color: col, cells: cells });
                cells.forEach(function (kk) { add(kk, B); });
                continue;
            }
            activated.push({ type: t.type, r: r, c: c });
            effectCells(n, r, c, t.type).forEach(function (kk) { add(kk, t.type); });
        }
        return activated;
    }

    // Один шаг розыгрыша: что убрать, что создать, сколько очков и секунд.
    function computeStep(g, n, runs, special, swapCells, step) {
        const tileAt = function (k) { return g[(k / n) | 0][k % n]; };
        const runKeys = function (run) { return run.cells.map(function (p) { return p[0] * n + p[1]; }); };

        const matchSet = new Set();
        runs.forEach(function (run) { runKeys(run).forEach(function (k) { matchSet.add(k); }); });

        // ── Новые бустеры ──
        const spawns = [], spawnKeys = new Set(), used = new Set();
        const swapKeys = (swapCells || []).map(function (p) { return p.r * n + p.c; });

        function pick(keys) {
            const free = keys.filter(function (k) { return tileAt(k).type === N && !spawnKeys.has(k); });
            if (!free.length) return null;
            for (let i = 0; i < swapKeys.length; i++) if (free.indexOf(swapKeys[i]) !== -1) return swapKeys[i];
            const mid = keys[Math.floor(keys.length / 2)];
            return free.indexOf(mid) !== -1 ? mid : free[0];
        }
        function addSpawn(k, type, color) {
            spawnKeys.add(k);
            spawns.push({ r: (k / n) | 0, c: k % n, type: type, color: color });
        }

        // 5+ в ряд → радуга
        runs.forEach(function (run, i) {
            if (run.len < 5) return;
            const k = pick(runKeys(run));
            if (k === null) return;
            addSpawn(k, B, -1); used.add(i);
        });
        // Г / Т / плюс (горизонтальная и вертикальная линии пересекаются) → бомба 3×3 в месте пересечения
        runs.forEach(function (hr, i) {
            if (hr.dir !== 'h' || used.has(i)) return;
            const hk = new Set(runKeys(hr));
            runs.forEach(function (vr, j) {
                if (vr.dir !== 'v' || used.has(j) || used.has(i) || vr.color !== hr.color) return;
                const shared = runKeys(vr).filter(function (k) { return hk.has(k); });
                if (!shared.length) return;
                const k = shared[0];
                if (tileAt(k).type !== N || spawnKeys.has(k)) return;
                addSpawn(k, X, hr.color); used.add(i); used.add(j);
            });
        });
        // 4 в ряд → линия
        runs.forEach(function (run, i) {
            if (run.len !== 4 || used.has(i)) return;
            const k = pick(runKeys(run));
            if (k === null) return;
            addSpawn(k, run.dir === 'h' ? H : V, run.color); used.add(i);
        });

        const clear = new Set();
        matchSet.forEach(function (k) { if (!spawnKeys.has(k)) clear.add(k); });

        // ── Очки за объединения ──
        let pts = 0;
        runs.forEach(function (run) { pts += runPoints(run.len); });

        // ── Радуга ──
        const colorSet = new Set();
        let bombPer = SCORE.bomb, zapColor = null;
        if (special) {
            if (special.kind === 'all') {
                for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) colorSet.add(r * n + c);
                bombPer = SCORE.bombBomb;
            } else if (special.kind === 'color') {
                zapColor = special.color;
                for (let r = 0; r < n; r++) {
                    for (let c = 0; c < n; c++) {
                        const t = g[r][c];
                        if (t && t.type !== B && t.color === special.color) colorSet.add(r * n + c);
                    }
                }
                colorSet.add(special.bombCell.r * n + special.bombCell.c);
            }
        }
        let bombCount = 0;
        colorSet.forEach(function (k) {
            if (spawnKeys.has(k)) { return; }
            if (!matchSet.has(k) && tileAt(k).type !== B) bombCount++;
            clear.add(k);
        });
        pts += bombCount * bombPer;

        // ── Бустеры «линия» и «бомба»: срабатывают только если попали в объединение своего цвета ──
        const seeds = [];
        matchSet.forEach(function (k) { if (isBooster(tileAt(k))) seeds.push(k); });
        if (CHAIN_REACTIONS) colorSet.forEach(function (k) { if (isBooster(tileAt(k))) seeds.push(k); });
        const activated = expandBoosters(g, n, clear, seeds, spawnKeys, function (kk, type) {
            pts += type === X ? SCORE.area : (type === B ? SCORE.bomb : SCORE.line);
        });

        const mult = comboMult(step);
        return {
            clear: clear, spawns: spawns, activated: activated,
            matches: runs.length, mult: mult,
            points: Math.round(pts * mult), rawPoints: pts, zapColor: zapColor,
            colorSet: colorSet,
        };
    }

    // Гравитация: возвращает новые клетки (создаются выше поля)
    function applyGravity(g, n, colors, rnd) {
        rnd = rnd || Math.random;
        const fresh = [];
        for (let c = 0; c < n; c++) {
            let w = n - 1;
            for (let r = n - 1; r >= 0; r--) {
                if (g[r][c]) {
                    if (r !== w) { g[w][c] = g[r][c]; g[r][c] = null; }
                    w--;
                }
            }
            let k = 0;
            for (let r = w; r >= 0; r--) {
                const t = mk(Math.floor(rnd() * colors), N);
                g[r][c] = t;
                fresh.push({ tile: t, startRow: -(++k), col: c });
            }
        }
        return fresh;
    }

    // Для тестов
    window.M3Core = {
        LEVELS: M3_LEVELS, SCORE: SCORE, runPoints: runPoints, comboMult: comboMult,
        mk: mk, emptyGrid: emptyGrid, findRuns: findRuns, matchAt: matchAt,
        isValidSwap: isValidSwap, hasMoves: hasMoves, genGrid: genGrid,
        detectSpecial: detectSpecial, tempoAt: tempoAt,
        computeStep: computeStep, applyGravity: applyGravity,
    };

    // ════════════════════════════════════════════════════════
    //  ПРОГРЕСС ДЛЯ АЧИВОК
    //  Накапливаем приращения и шлём пачками, а не после каждого хода:
    //    • сразу — когда произошло что-то новое для ачивок (первый бустер каждого вида
    //      за сессию, обмен радуги, комбо ×3 на среднем/сложном, накопилось 20+ объединений);
    //    • при выходе из партии, конце игры и закрытии вкладки (fetch keepalive).
    //  Серверная часть: api/minigames.php → record_m3_progress.
    // ════════════════════════════════════════════════════════
    const PROG = { matches: 0, rainbow: 0, line: false, bomb: false, rainbowMade: false, combo: 0, level: null };
    // что уже успешно отправлено в этой сессии (флаги достаточно слать один раз)
    const PROG_SENT = { line: false, bomb: false, rainbowMade: false, combo3: false };

    function progHasNews() {
        return PROG.rainbow > 0 || PROG.matches >= 20 ||
            (PROG.line && !PROG_SENT.line) || (PROG.bomb && !PROG_SENT.bomb) ||
            (PROG.rainbowMade && !PROG_SENT.rainbowMade) ||
            (PROG.combo >= 3 && !PROG_SENT.combo3 && PROG.level !== 'easy');
    }

    function progFlush() {
        const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
        const snap = {
            matches: PROG.matches, rainbow: PROG.rainbow,
            line: PROG.line && !PROG_SENT.line,
            bomb: PROG.bomb && !PROG_SENT.bomb,
            rainbowMade: PROG.rainbowMade && !PROG_SENT.rainbowMade,
            combo: PROG.combo, level: PROG.level,
        };
        const combo3 = snap.combo >= 3 && snap.level && snap.level !== 'easy' && !PROG_SENT.combo3;
        const empty = !snap.matches && !snap.rainbow && !snap.line && !snap.bomb && !snap.rainbowMade && !combo3;
        if (empty) return;
        // гостям прогресс не копим
        PROG.matches = 0; PROG.rainbow = 0; PROG.combo = 0;
        if (!user || !user.id) return;

        // флаги помечаем отправленными сразу — чтобы параллельные отправки не дублировали
        if (snap.line) PROG_SENT.line = true;
        if (snap.bomb) PROG_SENT.bomb = true;
        if (snap.rainbowMade) PROG_SENT.rainbowMade = true;
        if (combo3) PROG_SENT.combo3 = true;

        const restore = function () {
            PROG.matches += snap.matches; PROG.rainbow += snap.rainbow;
            if (snap.line) PROG_SENT.line = false;
            if (snap.bomb) PROG_SENT.bomb = false;
            if (snap.rainbowMade) PROG_SENT.rainbowMade = false;
            if (combo3) { PROG_SENT.combo3 = false; PROG.combo = Math.max(PROG.combo, snap.combo); }
        };
        try {
            fetch('../api/minigames.php?action=record_m3_progress', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                keepalive: true,
                body: JSON.stringify({
                    action: 'record_m3_progress', user_id: user.id, difficulty: snap.level,
                    matches: snap.matches, rainbow_uses: snap.rainbow,
                    made_line: snap.line, made_bomb: snap.bomb, made_rainbow: snap.rainbowMade,
                    max_combo: snap.combo,
                })
            }).then(function (r) { return r.json(); }).then(function (j) {
                if (!j || !j.success) restore();
            }).catch(restore);
        } catch (e) { restore(); }
    }

    function progFlushIfNews() { if (progHasNews()) progFlush(); }
    window.M3Core.prog = { PROG: PROG, SENT: PROG_SENT, flush: progFlush, hasNews: progHasNews }; // для тестов

    // Закрытие / сворачивание вкладки — не теряем накопленное
    window.addEventListener('pagehide', progFlush);
    document.addEventListener('visibilitychange', function () { if (document.hidden) progFlush(); });

    // ════════════════════════════════════════════════════════
    //  ИНТЕРФЕЙС
    // ════════════════════════════════════════════════════════
    const SWAP_MS = 140, POP_MS = 190, FALL_MS = 220, BEAM_MS = 260;

    const SHAPES = [
        '<circle cx="12" cy="12" r="6.5"/>',
        '<polygon points="12,3.5 20.5,12 12,20.5 3.5,12"/>',
        '<polygon points="12,4.5 20.5,19 3.5,19"/>',
        '<polygon points="12,2.8 14.8,8.8 21.4,9.6 16.5,14.1 17.9,20.6 12,17.3 6.1,20.6 7.5,14.1 2.6,9.6 9.2,8.8"/>',
        '<rect x="5.5" y="5.5" width="13" height="13" rx="2.2"/>',
        '<polygon points="12,3 19.8,7.5 19.8,16.5 12,21 4.2,16.5 4.2,7.5"/>',
        '<path d="M12 20.5s-7.6-4.9-7.6-10.5a4.3 4.3 0 0 1 7.6-2.7 4.3 4.3 0 0 1 7.6 2.7c0 5.6-7.6 10.5-7.6 10.5z"/>',
    ];
    const ICON_H = '<path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>';
    const ICON_V = '<path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>';
    const ICON_X = '<circle cx="11" cy="13.5" r="6.5" fill="#fff"/><path d="M15.5 9l3-3.2" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><path d="M19.5 2.5v2.6M17.4 3.8h4.2M21.6 6.4l-1.8 1.2M16.3 4.2l-.6-1.8" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>';
    const ICON_B = '<polygon points="12,2 14,9.5 21.5,12 14,14.5 12,22 10,14.5 2.5,12 10,9.5" fill="#fff"/>';

    const M3_SCREENS = [
        'mg-game-select', 'mg-chess-opponent', 'mg-waiting', 'mg-chess-board-wrap', 'mg-game-over',
        'mg-chess-mode', 'mg-chess-bot',
        'gt-difficulty', 'gt-game', 'gt-result', 'rg-game', 'rg-result',
        'ms-difficulty', 'ms-game',
        'm3-difficulty', 'm3-game',
    ];

    const M3 = {
        level: null, cfg: null, n: 0, colors: 0, rewardSession: null,
        grid: null, cell: 48,
        score: 0, timeLeft: 0, elapsed: 0, lastTick: 0, timerId: null,
        started: false, timeUp: false, over: true, busy: false,
        token: 0,
        matches: 0, maxCombo: 1,
        selected: null, drag: null,
        bests: { easy: null, medium: null, hard: null },
        bound: false, overlayData: null,
    };

    const $ = function (id) { return document.getElementById(id); };
    const sleep = function (ms) { return new Promise(function (res) { setTimeout(res, ms); }); };
    const alive = function (token) { return M3.token === token && !M3.over; };

    // ── Навигация ────────────────────────────────────────────
    function m3HideScreens() {
        ['m3-difficulty', 'm3-game'].forEach(function (id) {
            const el = $(id); if (el) el.style.display = 'none';
        });
    }

    function m3ShowScreen(id) {
        M3_SCREENS.forEach(function (sid) {
            const el = $(sid);
            if (el) { el.style.display = 'none'; el.style.paddingTop = ''; }
        });
        const el = $(id);
        if (el) { el.style.display = 'block'; el.style.paddingTop = '16px'; }
        const header = document.querySelector('#minigames-page .page-header-new');
        if (header) header.style.display = 'none';
    }

    // Остановить партию без записи результата (выход, смена экрана)
    function m3Stop() {
        progFlush(); // прогресс для ачивок не теряем, даже если партию не доиграли
        if (M3.timerId) { clearInterval(M3.timerId); M3.timerId = null; }
        M3.token++;
        M3.over = true;
        M3.busy = false;
        M3.drag = null;
    }

    const _prevSelectGame = window.mgSelectGame;
    window.mgSelectGame = function (game) {
        if (game === 'match3') {
            m3Stop();
            m3ShowScreen('m3-difficulty');
            m3LoadBests();
        } else if (_prevSelectGame) {
            _prevSelectGame(game);
        }
    };

    const _prevHideAll = window.mgShowSection_hideAll;
    window.mgShowSection_hideAll = function () {
        if (_prevHideAll) _prevHideAll();
        m3HideScreens();
    };

    const _prevShowSection = window.mgShowSection;
    window.mgShowSection = function (name) {
        // уходим из игры (в меню / к шахматам) — останавливаем таймер и прячем экраны
        m3Stop();
        m3HideScreens();
        if (_prevShowSection) _prevShowSection(name);
    };

    function m3Quit() {
        m3Stop();
        m3ShowScreen('m3-difficulty');
        m3LoadBests();
    }

    // ── Рекорды ──────────────────────────────────────────────
    function m3CurrentUser() {
        return typeof getCurrentUser === 'function' ? getCurrentUser() : null;
    }

    function m3RenderBests() {
        Object.keys(M3_LEVELS).forEach(function (k) {
            const el = $('m3-rec-' + k);
            if (!el) return;
            const v = M3.bests[k];
            el.textContent = (v === null || v === undefined) ? 'Рекорд: —' : 'Рекорд: ' + Number(v).toLocaleString('ru-RU');
            el.classList.toggle('m3-diff-record--has', v !== null && v !== undefined);
        });
        const rec = $('m3-record');
        if (rec && M3.level) {
            const v = M3.bests[M3.level];
            rec.textContent = (v === null || v === undefined) ? '—' : Number(v).toLocaleString('ru-RU');
        }
    }

    async function m3LoadBests() {
        const user = m3CurrentUser();
        m3RenderBests();
        if (!user || !user.id) return;
        try {
            const res = await fetch('../api/get_game_stats.php?user_id=' + encodeURIComponent(user.id));
            const json = await res.json();
            if (!json.success || !json.data || !json.data.match3) return;
            const lv = json.data.match3.levels || {};
            Object.keys(M3_LEVELS).forEach(function (k) {
                const v = lv[k] && lv[k].best_score;
                M3.bests[k] = (v === null || v === undefined) ? null : Number(v);
            });
            m3RenderBests();
        } catch (e) { /* рекорды не критичны для игры */ }
    }

    // ── Запуск партии ────────────────────────────────────────
    function m3StartGame(level) {
        const cfg = M3_LEVELS[level];
        if (!cfg) return;
        m3Stop();
        M3.level = level;
        M3.rewardSession = (typeof mgNewRewardSession === 'function') ? mgNewRewardSession() : ('m3_' + Date.now() + '_' + Math.random());
        M3.cfg = cfg;
        M3.n = cfg.size;
        M3.colors = cfg.colors;

        m3ShowScreen('m3-game');
        m3BindOnce();
        m3ResetBoard();
        m3RenderBests();
        m3LoadBests();
    }

    function m3Restart() {
        if (!M3.level) return;
        m3StartGame(M3.level);
    }

    function m3ResetBoard() {
        M3.token++;
        const grid = genGrid(M3.n, M3.colors);
        M3.grid = grid;
        M3.score = 0;
        M3.timeLeft = M3.cfg.time;
        M3.elapsed = 0;
        M3.started = false;
        M3.timeUp = false;
        M3.over = false;
        M3.busy = false;
        M3.matches = 0;
        M3.maxCombo = 1;
        M3.selected = null;
        M3.drag = null;
        M3.overlayData = null;
        PROG.level = M3.level;

        m3HideOverlay();
        m3Layout();
        m3RenderAll();
        m3UpdateScore(false);
        m3UpdateTime();
        m3UpdateTempo();
        const lbl = $('m3-level-label');
        if (lbl) {
            lbl.innerHTML = '<b>' + M3.cfg.name + '</b> · ' + M3.n + '×' + M3.n + ' · ' + M3.cfg.time + ' с · ' + M3.colors + ' цветов';
        }
        const hint = $('m3-start-hint');
        if (hint) hint.style.display = 'block';
    }

    // ── Размеры ──────────────────────────────────────────────
    function m3Layout() {
        const board = $('m3-board'), wrap = $('m3-board-wrap');
        if (!board || !wrap || !M3.n) return;
        const availW = Math.max(200, Math.min(560, wrap.clientWidth - 8));
        const availH = Math.max(240, window.innerHeight - 320);
        const cell = Math.max(34, Math.min(72, Math.floor(Math.min(availW, Math.max(availH, 300)) / M3.n)));
        M3.cell = cell;
        board.style.setProperty('--m3-cell', cell + 'px');
        board.style.width = (cell * M3.n) + 'px';
        board.style.height = (cell * M3.n) + 'px';
    }

    // ── Отрисовка ────────────────────────────────────────────
    function m3TileHTML(t) {
        let icon;
        if (t.type === B) icon = ICON_B;
        else if (t.type === H) icon = ICON_H;
        else if (t.type === V) icon = ICON_V;
        else if (t.type === X) icon = ICON_X;
        else icon = '<g fill="#fff" fill-opacity=".92">' + SHAPES[t.color] + '</g>';
        return '<div class="m3-gem"><svg viewBox="0 0 24 24" aria-hidden="true">' + icon + '</svg></div>';
    }

    function m3StyleTile(t) {
        if (!t.el) return;
        t.el.className = 'm3-tile ' + (t.type === B ? 'm3-cb' : 'm3-c' + t.color) + ' m3-t' + t.type;
        t.el.innerHTML = m3TileHTML(t);
    }

    function m3Place(t, r, c) {
        t.el.style.setProperty('--r', r);
        t.el.style.setProperty('--c', c);
    }

    function m3CreateEl(t, r, c) {
        const el = document.createElement('div');
        t.el = el;
        m3StyleTile(t);
        m3Place(t, r, c);
        $('m3-board').appendChild(el);
        return el;
    }

    function m3RenderAll() {
        const board = $('m3-board');
        board.innerHTML = '';
        for (let r = 0; r < M3.n; r++) {
            for (let c = 0; c < M3.n; c++) m3CreateEl(M3.grid[r][c], r, c);
        }
    }

    function m3Sync() {
        for (let r = 0; r < M3.n; r++) {
            for (let c = 0; c < M3.n; c++) {
                const t = M3.grid[r][c];
                if (t && t.el) m3Place(t, r, c);
            }
        }
    }

    // ── Таймер и счёт ────────────────────────────────────────
    function m3Fmt(sec) {
        sec = Math.max(0, Math.ceil(sec));
        return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
    }

    function m3UpdateTime() {
        const t = $('m3-time'), bar = $('m3-time-bar'), box = $('m3-time-box');
        if (t) t.textContent = m3Fmt(M3.timeLeft);
        if (bar && M3.cfg) bar.style.width = Math.max(0, Math.min(100, (M3.timeLeft / M3.cfg.time) * 100)) + '%';
        if (box) box.classList.toggle('m3-low', M3.started && M3.timeLeft <= 10 && M3.timeLeft > 0);
    }

    function m3UpdateScore(bump) {
        const el = $('m3-score');
        if (!el) return;
        el.textContent = M3.score.toLocaleString('ru-RU');
        if (bump) {
            el.classList.remove('m3-bump');
            void el.offsetWidth;
            el.classList.add('m3-bump');
        }
    }

    function m3StartTimer() {
        if (M3.started) return;
        M3.started = true;
        M3.lastTick = performance.now();
        const hint = $('m3-start-hint');
        if (hint) hint.style.display = 'none';
        M3.timerId = setInterval(m3Tick, 100);
    }

    function m3Tempo() {
        return M3.cfg ? tempoAt(M3.elapsed, M3.cfg.accel) : 1;
    }

    function m3UpdateTempo() {
        const el = $('m3-tempo');
        if (!el) return;
        const t = m3Tempo();
        el.textContent = '⚡ ×' + t.toFixed(1).replace('.', ',');
        el.style.setProperty('--m3-heat', Math.min(1, (t - 1) / 2.5));
        el.classList.toggle('m3-tempo--hot', t >= 2.5);
    }

    function m3Tick() {
        const screen = $('m3-game');
        // пользователь ушёл со страницы игр — партию не засчитываем
        if (!screen || screen.offsetParent === null) { m3Stop(); return; }
        if (M3.over) return;
        const now = performance.now();
        const dt = (now - M3.lastTick) / 1000;
        M3.lastTick = now;
        // чем дольше игра, тем быстрее бежит время
        M3.timeLeft -= dt * m3Tempo();
        M3.elapsed += dt;
        m3UpdateTempo();
        if (M3.timeLeft <= 0) {
            M3.timeLeft = 0;
            M3.timeUp = true;
            clearInterval(M3.timerId); M3.timerId = null;
            m3UpdateTime();
            if (!M3.busy) m3Finish('time');
            return;
        }
        // Последние 5 секунд — тиканье раз в секунду
        if (M3.timeLeft <= 5) {
            const ws = Math.ceil(M3.timeLeft);
            if (ws !== M3._warnSec) { M3._warnSec = ws; GameSound.play('warn'); }
        } else {
            M3._warnSec = null;
        }
        m3UpdateTime();
    }

    function m3AddTime(sec) {
        if (M3.timeUp || sec <= 0) return;
        M3.timeLeft += sec;
        m3UpdateTime();
        const box = $('m3-time-box');
        if (box) {
            box.classList.remove('m3-plus'); void box.offsetWidth; box.classList.add('m3-plus');
        }
        m3Float('+' + String(+sec.toFixed(2)).replace('.', ',') + ' с', null, null, 'm3-float--time');
    }

    // ── Всплывающие надписи ──────────────────────────────────
    function m3Float(text, x, y, cls) {
        const board = $('m3-board');
        if (!board) return;
        if (cls === 'm3-float--combo') {
            board.querySelectorAll('.m3-float--combo').forEach(function (e) { e.remove(); });
        }
        const el = document.createElement('div');
        el.className = 'm3-float ' + (cls || '');
        el.textContent = text;
        if (x === null || x === undefined) {
            el.style.left = '50%'; el.style.top = '8px';
        } else {
            el.style.left = x + 'px'; el.style.top = y + 'px';
        }
        board.appendChild(el);
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 1000);
    }

    function m3Beam(kind, idx) {
        const board = $('m3-board');
        if (!board) return;
        const el = document.createElement('div');
        el.className = 'm3-beam m3-beam--' + kind;
        if (kind === 'row') el.style.top = (idx * M3.cell) + 'px';
        else el.style.left = (idx * M3.cell) + 'px';
        board.appendChild(el);
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, BEAM_MS + 80);
    }

    function m3Blast(r, c) {
        const board = $('m3-board');
        if (!board) return;
        const el = document.createElement('div');
        el.className = 'm3-blast';
        el.style.left = ((c - 1) * M3.cell) + 'px';
        el.style.top = ((r - 1) * M3.cell) + 'px';
        board.appendChild(el);
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, BEAM_MS + 120);
    }

    // ── Ввод: тап и свайп ────────────────────────────────────
    function m3BindOnce() {
        if (M3.bound) return;
        const b = $('m3-board');
        if (!b) return;
        M3.bound = true;
        b.addEventListener('pointerdown', m3OnDown);
        b.addEventListener('pointermove', m3OnMove);
        b.addEventListener('pointerup', m3OnUp);
        b.addEventListener('pointercancel', function () { M3.drag = null; });
        b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        window.addEventListener('resize', function () {
            const s = $('m3-game');
            if (s && s.offsetParent !== null && M3.n) m3Layout();
        });
    }

    function m3CellFromEvent(e) {
        const rect = $('m3-board').getBoundingClientRect();
        const c = Math.floor((e.clientX - rect.left) / M3.cell);
        const r = Math.floor((e.clientY - rect.top) / M3.cell);
        if (r < 0 || c < 0 || r >= M3.n || c >= M3.n) return null;
        return { r: r, c: c };
    }

    function m3OnDown(e) {
        if (M3.over || M3.busy || (e.button !== undefined && e.button > 0)) return;
        const pos = m3CellFromEvent(e);
        if (!pos) return;
        M3.drag = { start: pos, x: e.clientX, y: e.clientY, done: false };
        try { e.target.setPointerCapture && $('m3-board').setPointerCapture(e.pointerId); } catch (err) {}
    }

    function m3OnMove(e) {
        const d = M3.drag;
        if (!d || d.done || M3.over || M3.busy) return;
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < M3.cell * 0.4) return;
        d.done = true;
        let tr = d.start.r, tc = d.start.c;
        if (Math.abs(dx) > Math.abs(dy)) tc += dx > 0 ? 1 : -1;
        else tr += dy > 0 ? 1 : -1;
        m3Deselect();
        if (tr >= 0 && tc >= 0 && tr < M3.n && tc < M3.n) m3AttemptSwap(d.start, { r: tr, c: tc });
    }

    function m3OnUp() {
        const d = M3.drag;
        M3.drag = null;
        if (!d || d.done || M3.over || M3.busy) return;
        m3Tap(d.start);
    }

    function m3Deselect() {
        if (M3.selected) {
            const t = M3.grid[M3.selected.r][M3.selected.c];
            if (t && t.el) t.el.classList.remove('m3-sel');
        }
        M3.selected = null;
    }

    function m3Tap(pos) {
        const s = M3.selected;
        if (!s) {
            M3.selected = pos;
            M3.grid[pos.r][pos.c].el.classList.add('m3-sel');
            GameSound.play('select');
            return;
        }
        if (s.r === pos.r && s.c === pos.c) { m3Deselect(); return; }
        if (Math.abs(s.r - pos.r) + Math.abs(s.c - pos.c) === 1) {
            m3Deselect();
            m3AttemptSwap(s, pos);
            return;
        }
        m3Deselect();
        M3.selected = pos;
        M3.grid[pos.r][pos.c].el.classList.add('m3-sel');
        GameSound.play('select');
    }

    // ── Ход ──────────────────────────────────────────────────
    async function m3AttemptSwap(a, b) {
        if (M3.busy || M3.over) return;
        const token = M3.token;
        const g = M3.grid;
        M3.busy = true;
        m3Deselect();
        m3StartTimer();

        const ta = g[a.r][a.c], tb = g[b.r][b.c];
        g[a.r][a.c] = tb; g[b.r][b.c] = ta;
        m3Sync();
        GameSound.play('swap');
        await sleep(SWAP_MS);
        if (!alive(token)) return;

        // ta теперь в клетке b, tb — в клетке a
        const special = detectSpecial(ta, tb, b, a);
        const runs = findRuns(g, M3.n);

        if (!special && !runs.length) {
            GameSound.play('invalid');
            g[a.r][a.c] = ta; g[b.r][b.c] = tb;
            m3Sync();
            await sleep(SWAP_MS);
            if (!alive(token)) return;
            M3.busy = false;
            if (M3.timeUp) m3Finish('time');
            return;
        }

        await m3Resolve(special, [b, a], token);
        if (!alive(token)) return;

        progFlushIfNews();
        M3.busy = false;
        if (M3.timeUp) { m3Finish('time'); return; }
        if (!hasMoves(g, M3.n)) m3Finish('stuck');
    }

    async function m3Resolve(special, swapCells, token) {
        const g = M3.grid, n = M3.n;
        let step = 0;
        let pendingSpecial = special;
        // «Радужный дождь»: обмен радуги с клеткой (или с другой радугой) — одно использование
        if (special) PROG.rainbow++;

        for (;;) {
            const runs = findRuns(g, n);
            if (!pendingSpecial && !runs.length) break;
            step++;

            const res = computeStep(g, n, runs, pendingSpecial, step === 1 ? swapCells : null, step);
            pendingSpecial = null;

            // Очки, секунды, комбо
            M3.score += res.points;
            M3.matches += runs.length;
            if (res.mult > M3.maxCombo) M3.maxCombo = res.mult;
            // Прогресс для ачивок: объединения, созданные бустеры, комбо
            PROG.matches += runs.length;
            if (res.mult > PROG.combo) PROG.combo = res.mult;
            res.spawns.forEach(function (sp) {
                if (sp.type === H || sp.type === V) PROG.line = true;
                else if (sp.type === X) PROG.bomb = true;
                else if (sp.type === B) PROG.rainbowMade = true;
            });
            m3UpdateScore(true);
            m3AddTime(res.matches * M3.cfg.bonus);
            GameSound.play('match', { step: step, big: (res.clear.size != null ? res.clear.size : res.clear.length) > 5 });

            // Центр убранных клеток — для всплывающих очков
            let sx = 0, sy = 0, cnt = 0;
            res.clear.forEach(function (k) {
                sx += (k % n) + 0.5; sy += ((k / n) | 0) + 0.5; cnt++;
            });
            if (cnt) {
                m3Float('+' + res.points.toLocaleString('ru-RU'), (sx / cnt) * M3.cell, (sy / cnt) * M3.cell, '');
            }
            if (step >= 2) {
                m3Float('КОМБО ×' + String(res.mult).replace('.', ','), null, null, 'm3-float--combo');
            }

            // Лучи «линий», взрывы «бомб 3×3» и подсветка цвета для «радуги»
            res.activated.forEach(function (a) {
                GameSound.play(a.type === X ? 'bomb' : a.type === B ? 'rainbow' : 'line');
                if (a.type === X) m3Blast(a.r, a.c);
                else if (a.type === B) {
                    // радуга, сработавшая по цепочке: подсвечиваем её саму и убираемые ею клетки
                    const self = g[a.r][a.c];
                    if (self && self.el) self.el.classList.add('m3-zap');
                    a.cells.forEach(function (k) {
                        const t = g[(k / n) | 0][k % n];
                        if (t && t.el) t.el.classList.add('m3-zap');
                    });
                }
                else m3Beam(a.type === H ? 'row' : 'col', a.type === H ? a.r : a.c);
            });
            if (res.colorSet.size) {
                GameSound.play('rainbow');
                res.colorSet.forEach(function (k) {
                    const t = g[(k / n) | 0][k % n];
                    if (t && t.el) t.el.classList.add('m3-zap');
                });
            }
            if (res.activated.length || res.colorSet.size) {
                await sleep(BEAM_MS);
                if (!alive(token)) return;
            }

            // Создаём бустеры на месте объединения
            if (res.spawns.length) GameSound.play('spawn');
            res.spawns.forEach(function (s) {
                const t = g[s.r][s.c];
                t.type = s.type;
                t.color = s.color;
                m3StyleTile(t);
                t.el.classList.add('m3-spawn');
            });

            // Убираем клетки
            res.clear.forEach(function (k) {
                const r = (k / n) | 0, c = k % n, t = g[r][c];
                if (t && t.el) t.el.classList.add('m3-pop');
            });
            await sleep(POP_MS);
            if (!alive(token)) return;
            res.clear.forEach(function (k) {
                const r = (k / n) | 0, c = k % n, t = g[r][c];
                if (t && t.el && t.el.parentNode) t.el.parentNode.removeChild(t.el);
                g[r][c] = null;
            });

            // Падение и новые клетки сверху
            const fresh = applyGravity(g, n, M3.colors);
            fresh.forEach(function (f) { m3CreateEl(f.tile, f.startRow, f.col); });
            void $('m3-board').offsetWidth; // фиксируем стартовые позиции
            m3Sync();
            g.forEach(function (row) { row.forEach(function (t) { if (t && t.el) t.el.classList.remove('m3-spawn'); }); });
            await sleep(FALL_MS);
            if (!alive(token)) return;
        }
    }

    // ── Конец игры ───────────────────────────────────────────
    function m3Finish(reason) {
        if (M3.over) return;
        M3.over = true;
        M3.busy = false;
        if (M3.timerId) { clearInterval(M3.timerId); M3.timerId = null; }
        m3UpdateTime();

        progFlush();
        if (typeof window.mgRecordPlay === 'function') window.mgRecordPlay('match3'); // сыгранная партия — для ачивок
        if (typeof window.mgAwardCoins === 'function') window.mgAwardCoins('match3', M3.rewardSession, { difficulty: M3.level, score: M3.score });
        M3.rewardSession = null;

        const level = M3.level;
        const prevBest = M3.bests[level];
        const isRecord = M3.score > 0 && (prevBest === null || prevBest === undefined || M3.score > prevBest);
        const user = m3CurrentUser();

        if (user && user.id && M3.score > 0) {
            fetch('../api/minigames.php?action=record_m3_score', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'record_m3_score', user_id: user.id, difficulty: level, score: M3.score })
            }).catch(function () {});
        }
        if (isRecord) {
            M3.bests[level] = M3.score;
            m3RenderBests();
        }
        GameSound.play(isRecord ? 'record' : 'gameover');

        M3.overlayData = {
            reason: reason, score: M3.score, record: isRecord, guest: !(user && user.id),
            matches: M3.matches, combo: M3.maxCombo, duration: M3.elapsed,
        };
        m3ShowOverlay();
    }

    function m3ShowOverlay() {
        const d = M3.overlayData;
        const ov = $('m3-overlay');
        if (!d || !ov) return;
        $('m3-ov-emoji').textContent = d.reason === 'time' ? '⏰' : '🧩';
        $('m3-ov-title').textContent = d.reason === 'time' ? 'Время вышло!' : 'Больше нет комбинаций';
        $('m3-ov-score').textContent = d.score.toLocaleString('ru-RU');
        $('m3-ov-sub').textContent = 'Время игры: ' + m3Fmt(d.duration) + ' · Объединений: ' + d.matches + ' · Макс. комбо: ×' + String(d.combo).replace('.', ',');
        const rec = $('m3-ov-record');
        if (d.record) {
            rec.textContent = '🏆 Новый рекорд!';
            rec.className = 'm3-ov-record m3-ov-record--new';
        } else if (d.guest) {
            rec.textContent = 'Войди в аккаунт, чтобы сохранять рекорды';
            rec.className = 'm3-ov-record';
        } else {
            const best = M3.bests[M3.level];
            rec.textContent = best ? 'Твой рекорд: ' + Number(best).toLocaleString('ru-RU') : '';
            rec.className = 'm3-ov-record';
        }
        ov.style.display = 'flex';
    }

    function m3HideOverlay() {
        const ov = $('m3-overlay');
        if (ov) ov.style.display = 'none';
    }

    // Для тестов: загрузить заданное поле (цифры — цвета; h v x b — бустеры цвета 0 / радуга)
    window.M3Core.state = M3;
    window.M3Core.debugLoad = function (rows) {
        const g = emptyGrid(rows.length);
        rows.forEach(function (line, r) {
            line.split('').forEach(function (ch, c) {
                if (ch === 'b') g[r][c] = mk(-1, B);
                else if (ch === 'h') g[r][c] = mk(0, H);
                else if (ch === 'v') g[r][c] = mk(0, V);
                else if (ch === 'x') g[r][c] = mk(0, X);
                else g[r][c] = mk(+ch, N);
            });
        });
        M3.grid = g;
        m3RenderAll();
    };

    window.m3StartGame = m3StartGame;
    window.m3Restart = m3Restart;
    window.m3Quit = m3Quit;
    window.m3HideOverlay = m3HideOverlay;
    window.m3ShowOverlay = m3ShowOverlay;
})();

/* ============================================================================
   Section: Block Blast
   ============================================================================ */

/* ============================================================
   BLOCK BLAST — одиночная блочная головоломка 7×7
   Версия 3: повышенная сложность — меньшее поле, без мелких фигур,
   раздача без поблажек (набор всё равно всегда решаем).
   ============================================================ */
(() => {
    'use strict';

    /* ─────────────── ЯДРО (чистая логика, без DOM) ─────────────── */
    const SIZE = 7;
    const FULL = (1 << SIZE) - 1;
    const GOAL = 5000; // порог ачивки «Архитектор легенд»
    const COLORS = ['#4cc3ff', '#9b7bff', '#ff6fa8', '#4ade9c', '#ffc94d', '#ff8f5a', '#3dd6d0'];

    // Очки за очистку N линий одним ходом (до комбо-множителя)
    const LINE_POINTS = [0, 50, 140, 280, 460, 680, 950, 1250, 1600, 2000, 2500, 3000, 3600, 4200, 4800];
    const PERFECT_BONUS = 500;   // поле полностью пусто
    const COMBO_WINDOW = 2;      // сколько ходов можно «не чистить», не теряя комбо
    const COMBO_STEP = 0.5;      // +50% за каждое звено комбо
    const COMBO_CAP = 3;         // максимум звеньев, влияющих на множитель (×3)

    function parseShape(pic) {
        const lines = pic.split('\n');
        const cells = [];
        lines.forEach((ln, r) => [...ln].forEach((ch, c) => { if (ch === '#') cells.push([r, c]); }));
        const h = lines.length;
        const w = Math.max(...lines.map(l => l.length));
        const rows = Array(h).fill(0);
        cells.forEach(([r, c]) => { rows[r] |= (1 << c); });
        return { cells, h, w, rows, size: cells.length };
    }

    // [картинка, вес]. Убраны 1×1, 1×2 и 2×1 — остальные фигуры на месте.
    const SHAPE_DEFS = [
        ['###', 1.6], ['#\n#\n#', 1.6],
        ['##\n#.', 1.6], ['##\n.#', 1.6], ['#.\n##', 1.6], ['.#\n##', 1.6],
        ['##\n##', 1.6],
        ['####', 1.3], ['#\n#\n#\n#', 1.3],
        ['#.\n#.\n##', 1.5], ['.#\n.#\n##', 1.5], ['##\n#.\n#.', 1.5], ['##\n.#\n.#', 1.5],
        ['###\n#..', 1.2], ['..#\n###', 1.2], ['#..\n###', 1.2], ['###\n..#', 1.2],
        ['###\n.#.', 1.6], ['.#\n##\n.#', 1.6], ['.#.\n###', 1.6], ['#.\n##\n#.', 1.6],
        ['.##\n##.', 1.8], ['#.\n##\n.#', 1.8], ['##.\n.##', 1.8], ['.#\n##\n#.', 1.8],
        ['##\n##\n##', 1.2], ['###\n###', 1.2],
        ['#####', 0.8], ['#\n#\n#\n#\n#', 0.8],
        ['#..\n#..\n###', 1.0], ['..#\n..#\n###', 1.0], ['###\n#..\n#..', 1.0], ['###\n..#\n..#', 1.0],
        ['###\n###\n###', 0.5]
    ];
    const SHAPES = SHAPE_DEFS.map(([pic, weight]) => Object.assign(parseShape(pic), { weight }));

    const popcount = n => { let c = 0; while (n) { c += n & 1; n >>= 1; } return c; };
    const boardFill = rows => rows.reduce((s, r) => s + popcount(r), 0);

    function canPlace(rows, shape, r, c) {
        if (r < 0 || c < 0 || r + shape.h > SIZE || c + shape.w > SIZE) return false;
        for (let i = 0; i < shape.h; i++) {
            if (rows[r + i] & (shape.rows[i] << c)) return false;
        }
        return true;
    }

    // Ставит фигуру и сразу применяет очистку линий (на масках строк)
    function applyPlacement(rows, shape, r, c) {
        const out = rows.slice();
        for (let i = 0; i < shape.h; i++) out[r + i] |= shape.rows[i] << c;
        const fullRows = [];
        const fullCols = [];
        let colAnd = FULL;
        for (let i = 0; i < SIZE; i++) {
            if (out[i] === FULL) fullRows.push(i);
            colAnd &= out[i];
        }
        for (let c2 = 0; c2 < SIZE; c2++) if (colAnd & (1 << c2)) fullCols.push(c2);
        if (fullRows.length || fullCols.length) {
            const colMask = fullCols.reduce((m, c2) => m | (1 << c2), 0);
            for (let i = 0; i < SIZE; i++) {
                out[i] = fullRows.includes(i) ? 0 : (out[i] & ~colMask & FULL);
            }
        }
        return { rows: out, fullRows, fullCols };
    }

    function fitsAnywhere(rows, shape) {
        for (let r = 0; r <= SIZE - shape.h; r++)
            for (let c = 0; c <= SIZE - shape.w; c++)
                if (canPlace(rows, shape, r, c)) return true;
        return false;
    }

    function canClearSomething(rows, shape) {
        for (let r = 0; r <= SIZE - shape.h; r++)
            for (let c = 0; c <= SIZE - shape.w; c++) {
                if (!canPlace(rows, shape, r, c)) continue;
                const res = applyPlacement(rows, shape, r, c);
                if (res.fullRows.length || res.fullCols.length) return true;
            }
        return false;
    }

    // Можно ли расставить ВСЕ фигуры набора по очереди (в любом порядке)?
    function setIsSolvable(rows, shapes, budget = 40000) {
        const used = shapes.map(() => false);
        function dfs(state, left) {
            if (left === 0) return true;
            for (let i = 0; i < shapes.length; i++) {
                if (used[i]) continue;
                used[i] = true;
                const s = shapes[i];
                for (let r = 0; r <= SIZE - s.h; r++) {
                    for (let c = 0; c <= SIZE - s.w; c++) {
                        if (--budget < 0) { used[i] = false; return true; } // бюджет вышел — не придираемся
                        if (!canPlace(state, s, r, c)) continue;
                        if (dfs(applyPlacement(state, s, r, c).rows, left - 1)) { used[i] = false; return true; }
                    }
                }
                used[i] = false;
            }
            return false;
        }
        return dfs(rows, shapes.length);
    }

    function pickShape(fill, rng) {
        // Чем плотнее поле, тем сильнее вес смещается в сторону мелких фигур
        const pressure = Math.max(0, fill - 0.25) * 4.5;
        let total = 0;
        const ws = SHAPES.map(s => {
            const w = s.weight / Math.pow(s.size, pressure);
            total += w;
            return w;
        });
        let x = rng() * total;
        for (let i = 0; i < SHAPES.length; i++) {
            x -= ws[i];
            if (x <= 0) return SHAPES[i];
        }
        return SHAPES[0];
    }

    // Набор из трёх фигур: гарантированно решаемый (чтобы не было мгновенного
    // проигрыша), на заполненном поле чаще подкидываем фигуры, способные закрыть линию.
    function generateSet(rows, rng = Math.random) {
        const fill = boardFill(rows) / (SIZE * SIZE);
        const wantClear = fill > 0.25 && rng() < 0.9;
        let fallback = null;
        for (let t = 0; t < 40; t++) {
            const set = [pickShape(fill, rng), pickShape(fill, rng), pickShape(fill, rng)];
            if (set[0] === set[1] && set[1] === set[2]) continue;
            if (!setIsSolvable(rows, set)) continue;
            if (!fallback) fallback = set;
            if (wantClear && !set.some(s => canClearSomething(rows, s))) continue;
            return set;
        }
        if (fallback) return fallback;
        const minSize = Math.min(...SHAPES.map(s => s.size));
        const tiny = SHAPES.filter(s => s.size === minSize);
        return [0, 1, 2].map(() => tiny[Math.floor(rng() * tiny.length)]);
    }

    function comboMultiplier(combo) {
        return 1 + Math.min(Math.max(combo, 1) - 1, COMBO_CAP) * COMBO_STEP;
    }

    function moveScore(cells, lines, combo, perfect) {
        const bonus = Math.round((LINE_POINTS[Math.min(lines, LINE_POINTS.length - 1)] || 0) * comboMultiplier(combo));
        return { placed: cells, bonus, perfect: perfect ? PERFECT_BONUS : 0, total: cells + bonus + (perfect ? PERFECT_BONUS : 0) };
    }

    const core = { SIZE, SHAPES, canPlace, applyPlacement, fitsAnywhere, generateSet, moveScore, setIsSolvable, boardFill, canClearSomething, COMBO_WINDOW, GOAL };
    if (typeof window !== 'undefined' && window.__BB_TEST__) window.__BB_TEST__.core = core;
    if (typeof document === 'undefined' || !document.getElementById) return;

    /* ─────────────────────── СОСТОЯНИЕ И DOM ─────────────────────── */
    const BB = {
        board: [],          // 8×8, цвет или null
        pieces: [],         // 3 слота: {shape, color} | null
        score: 0,
        shownScore: 0,
        best: 0,
        over: false,
        rewardSession: null,
        placements: 0,
        combo: 0,
        comboWindow: 0,
        drag: null,
        cells: [],
        timers: new Set(),
        scoreRaf: 0,
        goalReached: false,
        goalPrior: false,    // ачивка «Архитектор легенд» уже получена в прошлых партиях
        goalPending: false   // статус ачивки ещё загружается
    };

    // Кэш статуса ачивки на время жизни страницы: { uid, earned }
    let goalCache = null;
    let goalLoadToken = 0;

    const $ = id => document.getElementById(id);
    const rand = n => Math.floor(Math.random() * n);
    const prefersCalm = () => document.documentElement.classList.contains('perf-mode') ||
        (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const later = (fn, ms) => { const t = setTimeout(() => { BB.timers.delete(t); fn(); }, ms); BB.timers.add(t); return t; };
    const clearTimers = () => { BB.timers.forEach(clearTimeout); BB.timers.clear(); };
    const fmt = n => Number(n).toLocaleString('ru-RU');

    const boardMasks = () => BB.board.map(line => line.reduce((m, v, c) => (v ? m | (1 << c) : m), 0));

    function newSession() {
        return 'bb_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 12);
    }

    function createPieces() {
        return generateSet(boardMasks()).map(shape => ({ shape, color: COLORS[rand(COLORS.length)] }));
    }

    function start() {
        cancelDrag();
        clearTimers();
        cancelAnimationFrame(BB.scoreRaf);
        BB.board = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
        BB.score = 0;
        BB.shownScore = 0;
        BB.placements = 0;
        BB.combo = 0;
        BB.comboWindow = 0;
        BB.over = false;
        BB.goalReached = false;
        BB.rewardSession = newSession();
        BB.best = Number(localStorage.getItem('blockBlastBest') || 0);
        BB.pieces = createPieces();
        $('bb-overlay').style.display = 'none';
        $('bb-best').textContent = fmt(BB.best);
        $('bb-score').textContent = '0';
        $('bb-combo').className = 'bb-combo';
        $('bb-fx').innerHTML = '';
        setStatus('Перетащи фигуру на поле');
        initBoard(true);
        paintBoard();
        renderPieces(true);
        loadGoalStatus();
        updateGoal();
    }

    // Узнаём, получена ли уже ачивка за 5 000 очков (рекорд хранится на сервере).
    // Если да — плашка с прогресс-баром в игре не показывается.
    function loadGoalStatus() {
        const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
        const token = ++goalLoadToken;
        if (!user || !user.id) { BB.goalPrior = false; BB.goalPending = false; return; }
        if (goalCache && goalCache.uid === user.id) {
            BB.goalPrior = goalCache.earned;
            BB.goalPending = false;
            return;
        }
        BB.goalPrior = false;
        BB.goalPending = true; // пока грузим — плашку не показываем, чтобы она не мигала
        fetch('../api/get_game_stats.php?user_id=' + encodeURIComponent(user.id))
            .then(r => r.json())
            .then(json => {
                if (token !== goalLoadToken) return;
                const best = json && json.success && json.data && json.data.blockblast
                    ? Number(json.data.blockblast.best_score) || 0 : 0;
                goalCache = { uid: user.id, earned: best >= GOAL };
                // Ачивку, полученную прямо в текущей партии, не прячем до конца партии
                BB.goalPrior = goalCache.earned && !BB.goalReached;
            })
            .catch(() => {})
            .then(() => {
                if (token !== goalLoadToken) return;
                BB.goalPending = false;
                updateGoal();
            });
    }

    function setStatus(text) { const el = $('bb-status'); if (el) el.textContent = text; }

    /* ─────────────────────────── ПОЛЕ ─────────────────────────── */
    function initBoard(force) {
        const board = $('bb-board');
        if (!force && BB.cells.length === SIZE * SIZE) return;
        board.innerHTML = '';
        BB.cells = [];
        for (let r = 0; r < SIZE; r++) {
            for (let c = 0; c < SIZE; c++) {
                const el = document.createElement('div');
                el.className = 'bb-cell' + (((r >> 2) + (c >> 2)) % 2 ? ' is-alt' : '');
                el.dataset.row = String(r);
                el.dataset.col = String(c);
                board.appendChild(el);
                BB.cells.push(el);
            }
        }
    }

    const cellAt = (r, c) => BB.cells[r * SIZE + c];

    function paintBoard() {
        for (let r = 0; r < SIZE; r++) {
            for (let c = 0; c < SIZE; c++) {
                const el = cellAt(r, c);
                const color = BB.board[r][c];
                if (color) {
                    el.classList.add('is-filled');
                    el.classList.remove('is-burst');
                    el.style.setProperty('--k', color);
                } else {
                    el.classList.remove('is-filled');
                }
            }
        }
    }

    /* ─────────────────────────── ФИГУРЫ ─────────────────────────── */
    function renderPieces(animate) {
        const tray = $('bb-pieces');
        const masks = boardMasks();
        tray.innerHTML = '';
        BB.pieces.forEach((piece, index) => {
            const slot = document.createElement('div');
            slot.className = 'bb-piece' + (!piece ? ' is-used' : '');
            slot.dataset.pieceIndex = String(index);
            if (piece) {
                const { shape } = piece;
                if (animate) { slot.classList.add('is-new'); slot.style.animationDelay = `${index * 70}ms`; }
                if (!fitsAnywhere(masks, shape)) slot.classList.add('is-stuck');
                if (BB.drag && BB.drag.index === index) slot.classList.add('is-dragging');
                const mini = document.createElement('span');
                mini.className = 'bb-mini-grid';
                mini.style.setProperty('--cols', String(shape.w));
                mini.style.setProperty('--rows', String(shape.h));
                mini.style.gridTemplateColumns = `repeat(${shape.w}, var(--mc))`;
                mini.style.gridTemplateRows = `repeat(${shape.h}, var(--mc))`;
                shape.cells.forEach(([r, c]) => {
                    const block = document.createElement('i');
                    block.style.gridRow = String(r + 1);
                    block.style.gridColumn = String(c + 1);
                    block.style.setProperty('--k', piece.color);
                    mini.appendChild(block);
                });
                slot.appendChild(mini);
                slot.addEventListener('pointerdown', event => beginDrag(event, index));
            }
            tray.appendChild(slot);
        });
    }

    /* ─────────────────────── ПЕРЕТАСКИВАНИЕ ─────────────────────── */
    function geometry() {
        const a = BB.cells[0].getBoundingClientRect();
        const b = BB.cells[1].getBoundingClientRect();
        const d = BB.cells[SIZE].getBoundingClientRect();
        return { x0: a.left, y0: a.top, sx: b.left - a.left, sy: d.top - a.top, cw: a.width };
    }

    function beginDrag(event, index) {
        if (BB.over || BB.drag || !BB.pieces[index]) return;
        if (event.button !== undefined && event.button > 0) return;
        event.preventDefault();
        const piece = BB.pieces[index];
        const g = geometry();
        const gap = g.sx - g.cw;
        const ghost = document.createElement('div');
        ghost.className = 'bb-drag-ghost';
        ghost.style.gridTemplateColumns = `repeat(${piece.shape.w}, ${g.cw}px)`;
        ghost.style.gridTemplateRows = `repeat(${piece.shape.h}, ${g.cw}px)`;
        ghost.style.gap = `${gap}px`;
        piece.shape.cells.forEach(([r, c]) => {
            const block = document.createElement('i');
            block.style.gridRow = String(r + 1);
            block.style.gridColumn = String(c + 1);
            block.style.setProperty('--k', piece.color);
            ghost.appendChild(block);
        });
        document.body.appendChild(ghost);
        // На сенсорных экранах поднимаем фигуру над пальцем, чтобы её было видно
        const lift = event.pointerType === 'mouse' ? 0 : piece.shape.h * g.sx / 2 + g.sx * 1.1;
        BB.drag = { index, ghost, lift, target: null, preview: [], pointerId: event.pointerId };
        const slot = $('bb-pieces').children[index];
        if (slot) slot.classList.add('is-dragging');
        GameSound.play('pick');
        window.addEventListener('pointermove', onPointerMove, { passive: false });
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('pointercancel', cancelDrag);
        moveDrag(event.clientX, event.clientY);
    }

    function onPointerMove(event) {
        if (!BB.drag) return;
        event.preventDefault();
        moveDrag(event.clientX, event.clientY);
    }

    function moveDrag(x, y) {
        const drag = BB.drag;
        if (!drag) return;
        const piece = BB.pieces[drag.index];
        const shape = piece.shape;
        const cx = x, cy = y - drag.lift;
        drag.ghost.style.left = `${cx}px`;
        drag.ghost.style.top = `${cy}px`;

        const g = geometry();
        const gap = g.sx - g.cw;
        const tlx = cx - (shape.w * g.sx - gap) / 2;
        const tly = cy - (shape.h * g.sy - gap) / 2;
        const fc = (tlx - g.x0) / g.sx;
        const fr = (tly - g.y0) / g.sy;
        const br = Math.round(fr), bc = Math.round(fc);
        const masks = boardMasks();

        // «Притягивание»: берём ближайшее допустимое место в радиусе одной клетки
        let best = null, bestDist = Infinity;
        for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
                const r = br + dr, c = bc + dc;
                if (!canPlace(masks, shape, r, c)) continue;
                const dist = Math.hypot(r - fr, c - fc);
                if (dist < bestDist) { bestDist = dist; best = { r, c }; }
            }
        }
        if (best && bestDist <= 1.05) {
            showPreview(shape, piece.color, best.r, best.c, true, masks);
            drag.target = best;
        } else {
            drag.target = null;
            const overlaps = br > -shape.h && bc > -shape.w && br < SIZE && bc < SIZE;
            if (overlaps) showPreview(shape, piece.color, br, bc, false, masks);
            else clearPreview();
        }
    }

    function clearPreview() {
        if (!BB.drag) return;
        BB.drag.preview.forEach(el => el.classList.remove('is-preview', 'is-invalid', 'is-willclear'));
        BB.drag.preview = [];
    }

    function showPreview(shape, color, row, col, valid, masks) {
        clearPreview();
        const list = BB.drag.preview;
        const mark = (el, cls) => { if (el && !list.includes(el)) list.push(el); el.classList.add(cls); };
        shape.cells.forEach(([dr, dc]) => {
            const r = row + dr, c = col + dc;
            if (r < 0 || c < 0 || r >= SIZE || c >= SIZE) return;
            const el = cellAt(r, c);
            if (valid) el.style.setProperty('--pk', color);
            mark(el, valid ? 'is-preview' : 'is-invalid');
        });
        if (valid) {
            // Подсвечиваем линии, которые закроются после установки
            const res = applyPlacement(masks, shape, row, col);
            const glow = el => { el.style.setProperty('--pk', color); mark(el, 'is-willclear'); };
            res.fullRows.forEach(r => { for (let c = 0; c < SIZE; c++) glow(cellAt(r, c)); });
            res.fullCols.forEach(c => { for (let r = 0; r < SIZE; r++) glow(cellAt(r, c)); });
        }
    }

    function removeGhost() {
        if (!BB.drag) return;
        clearPreview();
        BB.drag.ghost.remove();
        const slot = $('bb-pieces').children[BB.drag.index];
        if (slot) slot.classList.remove('is-dragging');
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', cancelDrag);
    }

    function cancelDrag() {
        if (!BB.drag) return;
        removeGhost();
        BB.drag = null;
    }

    function onPointerUp() {
        const drag = BB.drag;
        if (!drag) return;
        const { index, target } = drag;
        removeGhost();
        BB.drag = null;
        if (target) {
            placePiece(index, target.r, target.c);
        } else {
            const slot = $('bb-pieces').children[index];
            if (slot) { slot.classList.remove('is-shake'); void slot.offsetWidth; slot.classList.add('is-shake'); }
            GameSound.play('invalid');
            setStatus('Сюда фигура не помещается — попробуй другое место');
        }
    }

    /* ───────────────────────── РАЗМЕЩЕНИЕ ───────────────────────── */
    function placePiece(index, row, col) {
        if (BB.over || !BB.pieces[index]) return;
        const piece = BB.pieces[index];
        const { shape, color } = piece;
        if (!canPlace(boardMasks(), shape, row, col)) return;

        // Ставим
        shape.cells.forEach(([dr, dc]) => { BB.board[row + dr][col + dc] = color; });
        BB.placements++;
        BB.pieces[index] = null;

        // Линии
        const fullRows = [];
        const fullCols = [];
        for (let r = 0; r < SIZE; r++) if (BB.board[r].every(Boolean)) fullRows.push(r);
        for (let c = 0; c < SIZE; c++) if (BB.board.every(line => !!line[c])) fullCols.push(c);
        const lines = fullRows.length + fullCols.length;

        const burst = new Map(); // "r:c" -> цвет
        fullRows.forEach(r => { for (let c = 0; c < SIZE; c++) burst.set(`${r}:${c}`, BB.board[r][c]); });
        fullCols.forEach(c => { for (let r = 0; r < SIZE; r++) burst.set(`${r}:${c}`, BB.board[r][c]); });
        burst.forEach((_, key) => { const [r, c] = key.split(':').map(Number); BB.board[r][c] = null; });

        // Комбо
        if (lines > 0) {
            BB.combo = BB.comboWindow > 0 ? BB.combo + 1 : 1;
            BB.comboWindow = COMBO_WINDOW;
        } else if (BB.comboWindow > 0) {
            BB.comboWindow--;
            if (BB.comboWindow === 0) BB.combo = 0;
        }

        const perfect = lines > 0 && BB.board.every(line => line.every(v => !v));
        const result = moveScore(shape.size, lines, Math.max(BB.combo, 1), perfect);
        BB.score += result.total;

        // Новая тройка
        let refilled = false;
        if (BB.pieces.every(p => !p)) { BB.pieces = createPieces(); refilled = true; }

        // Рисуем
        paintBoard();
        popPlaced(shape, row, col);
        GameSound.play('place');
        if (lines > 0) {
            const combo = BB.combo;
            later(() => GameSound.play(perfect ? 'wipe' : 'clear', { lines, combo }), 70);
        }
        if (lines > 0) playClear(burst, row, col, shape, lines, result, perfect);
        else floatScore(`+${result.total}`, row + shape.h / 2, col + shape.w / 2, 'is-small');
        renderPieces(refilled);
        animateScore();
        updateGoal();
        recordProgress(lines);

        if (lines > 0) {
            const word = lines >= 4 ? 'Невероятно!' : lines === 3 ? 'Великолепно!' : lines === 2 ? 'Отлично!' : 'Линия!';
            setStatus(`${word} Очищено линий: ${lines}${BB.combo > 1 ? ` · комбо ×${comboMultiplier(BB.combo)}` : ''}`);
        } else {
            setStatus(BB.combo > 1 ? `Комбо ×${comboMultiplier(BB.combo)} — закрой линию, чтобы продлить` : 'Выбери следующую фигуру');
        }

        if (!BB.pieces.some(p => p && fitsAnywhere(boardMasks(), p.shape))) {
            later(finish, lines > 0 ? 650 : 350);
        }
    }

    /* ───────────────────────── ЭФФЕКТЫ ───────────────────────── */
    function popPlaced(shape, row, col) {
        shape.cells.forEach(([dr, dc]) => {
            const el = cellAt(row + dr, col + dc);
            if (!el) return;
            el.classList.remove('is-pop');
            void el.offsetWidth;
            el.classList.add('is-pop');
        });
    }

    function cellCenter(r, c) {
        const wrap = $('bb-board-wrap').getBoundingClientRect();
        const rect = cellAt(Math.max(0, Math.min(SIZE - 1, Math.floor(r))), Math.max(0, Math.min(SIZE - 1, Math.floor(c)))).getBoundingClientRect();
        return { x: rect.left - wrap.left + rect.width / 2, y: rect.top - wrap.top + rect.height / 2, size: rect.width };
    }

    function floatScore(text, r, c, cls = '') {
        const fx = $('bb-fx');
        const pos = cellCenter(r - 0.5, c - 0.5);
        const el = document.createElement('div');
        el.className = `bb-float ${cls}`;
        el.textContent = text;
        el.style.left = `${pos.x}px`;
        el.style.top = `${pos.y}px`;
        fx.appendChild(el);
        later(() => el.remove(), 1100);
    }

    function playClear(burst, row, col, shape, lines, result, perfect) {
        const cr = row + shape.h / 2, cc = col + shape.w / 2;
        const calm = prefersCalm();

        // Волна распада от места установки
        burst.forEach((color, key) => {
            const [r, c] = key.split(':').map(Number);
            const el = cellAt(r, c);
            const dist = Math.hypot(r - cr + 0.5, c - cc + 0.5);
            el.style.setProperty('--k', color);
            el.style.setProperty('--d', `${Math.round(dist * 45)}ms`);
            el.classList.remove('is-burst', 'is-pop');
            void el.offsetWidth;
            el.classList.add('is-burst');
            later(() => el.classList.remove('is-burst'), 700 + dist * 45);
        });

        // Частицы
        if (!calm && typeof Element.prototype.animate === 'function') {
            const fx = $('bb-fx');
            const keys = [...burst.keys()];
            const perCell = keys.length > 24 ? 1 : 2;
            keys.forEach(key => {
                const [r, c] = key.split(':').map(Number);
                const p = cellCenter(r, c);
                for (let i = 0; i < perCell; i++) {
                    const s = document.createElement('i');
                    const size = Math.max(4, p.size * (0.16 + Math.random() * 0.16));
                    s.className = 'bb-particle';
                    s.style.cssText = `left:${p.x}px;top:${p.y}px;width:${size}px;height:${size}px;background:${burst.get(key)}`;
                    fx.appendChild(s);
                    const ang = Math.random() * Math.PI * 2;
                    const dist = p.size * (0.8 + Math.random() * 1.6);
                    const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist - p.size * 0.5;
                    const anim = s.animate([
                        { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
                        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + p.size}px)) scale(.2) rotate(${Math.random() * 360}deg)`, opacity: 0 }
                    ], { duration: 520 + Math.random() * 380, easing: 'cubic-bezier(.2,.7,.3,1)', delay: Math.random() * 120, fill: 'both' });
                    anim.onfinish = () => s.remove();
                }
            });
        }

        // Тряска и баннер
        const wrap = $('bb-board-wrap');
        if (lines >= 2 && !calm) {
            wrap.classList.remove('is-shake', 'is-shake-big');
            void wrap.offsetWidth;
            wrap.classList.add(lines >= 3 ? 'is-shake-big' : 'is-shake');
        }
        floatScore(`+${result.total}`, cr, cc, lines >= 3 ? 'is-big' : '');
        showBanner(lines, result, perfect);
    }

    function showBanner(lines, result, perfect) {
        const el = $('bb-combo');
        const title = perfect ? 'ИДЕАЛЬНО!' : lines >= 5 ? 'ЛЕГЕНДА!' : lines === 4 ? 'Невероятно!' : lines === 3 ? 'Великолепно!' : lines === 2 ? 'Отлично!' : '';
        const parts = [];
        if (BB.combo > 1) parts.push(`Комбо ×${comboMultiplier(BB.combo)}`);
        if (perfect) parts.push(`+${PERFECT_BONUS} за чистое поле`);
        if (!title && !parts.length) return;
        el.innerHTML = `<b>${title || 'Комбо!'}</b>${parts.length ? `<span>${parts.join(' · ')}</span>` : ''}`;
        el.className = 'bb-combo';
        void el.offsetWidth;
        el.className = `bb-combo is-show${perfect || lines >= 4 ? ' is-epic' : lines >= 3 ? ' is-great' : ''}`;
    }

    function animateScore() {
        cancelAnimationFrame(BB.scoreRaf);
        const from = BB.shownScore, to = BB.score;
        const el = $('bb-score');
        el.classList.remove('is-bump'); void el.offsetWidth; el.classList.add('is-bump');
        if (prefersCalm() || to - from < 3) { BB.shownScore = to; el.textContent = fmt(to); return; }
        const t0 = performance.now(), dur = Math.min(700, 250 + (to - from) * 1.2);
        const tick = now => {
            const k = Math.min(1, (now - t0) / dur);
            const eased = 1 - Math.pow(1 - k, 3);
            BB.shownScore = Math.round(from + (to - from) * eased);
            el.textContent = fmt(BB.shownScore);
            if (k < 1) BB.scoreRaf = requestAnimationFrame(tick);
        };
        BB.scoreRaf = requestAnimationFrame(tick);
    }

    function updateGoal() {
        const goal = $('bb-goal');
        // Ачивка уже получена (или статус ещё грузится) — плашку с прогресс-баром скрываем
        if (goal) goal.style.display = (BB.goalPrior || BB.goalPending) ? 'none' : '';
        if (BB.goalPrior) return;
        const pct = Math.min(100, BB.score / GOAL * 100);
        const fill = $('bb-goal-fill');
        if (fill) fill.style.width = `${pct}%`;
        const val = $('bb-goal-val');
        if (val) val.textContent = BB.score >= GOAL ? 'Цель достигнута!' : `${fmt(Math.min(BB.score, GOAL))} / ${fmt(GOAL)}`;
        if (goal) goal.classList.toggle('is-done', BB.score >= GOAL);
        if (BB.score >= GOAL && !BB.goalReached) {
            BB.goalReached = true;
            if (goalCache) goalCache.earned = true; // со следующей партии плашка не нужна
            setStatus('🏆 5 000 очков! Награда «Архитектор легенд» открыта');
            const el = $('bb-combo');
            el.innerHTML = '<b>🏆 5 000!</b><span>Архитектор легенд</span>';
            el.className = 'bb-combo';
            void el.offsetWidth;
            el.className = 'bb-combo is-show is-epic';
        }
    }

    /* ───────────────────────── СЕРВЕР ───────────────────────── */
    function recordProgress(linesCleared = 0) {
        const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
        if (!user || !user.id) return;
        fetch('../api/minigames.php?action=record_blockblast_progress', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'record_blockblast_progress', user_id: user.id, placements: BB.placements, lines_cleared: Math.min(8, linesCleared), score: BB.score })
        }).then(r => r.json()).then(data => {
            if (data.success) {
                // record_blockblast_progress сам проверяет достижения на сервере.
                // Синхронизируем инвентарь по факту завершения этой проверки,
                // даже если уведомление/список new_achievements не пришёл.
                if (typeof window.syncShopAfterAchievement === 'function') window.syncShopAfterAchievement();
            }
            if (data.new_achievements && data.new_achievements.length && typeof showAchievementToast === 'function') {
                data.new_achievements.forEach(a => showAchievementToast(a));
            }
        }).catch(() => {});
    }

    async function award() {
        const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
        if (!user || !user.id || !BB.rewardSession || BB.score <= 0) return 0;
        try {
            const response = await fetch('../api/minigames.php?action=reward_minigame', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'reward_minigame', user_id: user.id, game: 'blockblast', session_id: BB.rewardSession, score: BB.score })
            });
            const data = await response.json();
            if (data.success && typeof data.coins === 'number' && window.CoinsManager) CoinsManager.setBalances(data.coins);
            if (data.success && data.reward > 0) {
                setTimeout(() => GameSound.play('coin'), 500);
                if (typeof showToast === 'function') showToast(`+${data.reward} монет за игру!`, 'coin');
            }
            return data.success ? (data.reward || 0) : 0;
        } catch (error) { console.warn('[Block Blast] Не удалось начислить награду:', error); return 0; }
    }

    async function finish() {
        if (BB.over) return;
        BB.over = true;
        cancelDrag();
        const isRecord = BB.score > BB.best;
        GameSound.play(isRecord ? 'record' : 'gameover');
        if (isRecord) {
            BB.best = BB.score;
            localStorage.setItem('blockBlastBest', String(BB.best));
            $('bb-best').textContent = fmt(BB.best);
        }
        if (typeof window.mgRecordPlay === 'function') window.mgRecordPlay('blockblast');
        const reward = await award();
        BB.shownScore = BB.score;
        $('bb-score').textContent = fmt(BB.score);
        $('bb-over-score').textContent = fmt(BB.score);
        $('bb-over-best').textContent = isRecord ? '🏆 Новый рекорд!' : `Рекорд: ${fmt(BB.best)}`;
        $('bb-over-reward').textContent = reward ? `+${reward} 🪙` : (BB.score > 0 ? 'Монеты начисляются за очки' : '');
        const goal = $('bb-over-goal');
        if (goal) goal.textContent = (BB.score >= GOAL || BB.goalPrior) ? '✨ Награда «Архитектор легенд» получена' : `До «Архитектора легенд»: ${fmt(GOAL - BB.score)} очков`;
        $('bb-overlay').style.display = 'flex';
    }

    // Полностью останавливает партию и прячет экран Block Blast
    function hideGame() {
        BB.over = true;
        BB.rewardSession = null;
        cancelDrag();
        clearTimers();
        cancelAnimationFrame(BB.scoreRaf);
        document.querySelectorAll('.bb-drag-ghost').forEach(el => el.remove());
        const overlay = $('bb-overlay');
        if (overlay) overlay.style.display = 'none';
        const screen = $('bb-screen');
        if (screen) screen.style.display = 'none';
    }

    function quit() {
        hideGame();
        if (typeof mgBackToSelect === 'function') mgBackToSelect();
    }

    /* ─────────────── ПОДКЛЮЧЕНИЕ К СТРАНИЦЕ МИНИ-ИГР ─────────────── */
    function showScreen(id) {
        const ids = ['mg-game-select', 'mg-chess-opponent', 'mg-waiting', 'mg-chess-board-wrap', 'mg-game-over',
            'gt-difficulty', 'gt-game', 'gt-result', 'rg-game', 'rg-result', 'ms-difficulty', 'ms-game', 'm3-difficulty', 'm3-game',
            'bb-difficulty', 'bb-screen'];
        ids.forEach(sid => { const el = $(sid); if (el) { el.style.display = 'none'; el.style.paddingTop = ''; } });
        const el = $(id);
        if (el) { el.style.display = 'block'; if (id !== 'mg-game-select') el.style.paddingTop = '16px'; }
        const header = document.querySelector('#minigames-page .page-header-new');
        if (header) header.style.display = id === 'mg-game-select' ? '' : 'none';
    }

    const originalSelect = window.mgSelectGame;
    window.mgSelectGame = function (game) {
        if (game === 'blockblast') { showScreen('bb-screen'); start(); return; }
        if (typeof originalSelect === 'function') originalSelect(game);
    };
    const originalBack = window.mgBackToSelect;
    window.mgBackToSelect = function () {
        hideGame();
        if ($('bb-difficulty')) $('bb-difficulty').style.display = 'none';
        if (typeof originalBack === 'function') originalBack();
    };

    // Как и другие игры: любой переход по секциям мини-игр (в т.ч. при повторном
    // заходе на страницу через initMinigamesPage) останавливает партию и прячет экран.
    const prevHideAll = window.mgShowSection_hideAll;
    window.mgShowSection_hideAll = function () {
        if (prevHideAll) prevHideAll();
        hideGame();
    };
    const prevShowSection = window.mgShowSection;
    window.mgShowSection = function (name) {
        hideGame();
        if (typeof prevShowSection === 'function') prevShowSection(name);
    };

    window.bbStart = function () { showScreen('bb-screen'); start(); };
    window.bbRestart = function () { start(); };
    window.bbQuit = quit;
    window.bbHideOverlay = function () { $('bb-overlay').style.display = 'none'; };
})();
