/* ============================================================================
   Section: game statistics for user profiles
   ============================================================================ */

// ══════════════════════════════════════════════════════════════
// ИГРОВАЯ СТАТИСТИКА — вкладка в своём профиле (#pp-game-stats)
// и в профиле другого пользователя/артиста (#up-game-stats).
// Данные: api/get_game_stats.php
// ══════════════════════════════════════════════════════════════
(function () {
    const GT_LEVELS = [
        { key: 'easy',   name: 'Лёгкий',  icon: '😊', color: '#4ade80' },
        { key: 'medium', name: 'Средний', icon: '🤔', color: '#fbbf24' },
        { key: 'hard',   name: 'Сложный', icon: '💀', color: '#f87171' }
    ];
    const M3_LEVELS = [
        { key: 'easy',   name: 'Лёгкий',  size: '6×6', icon: '😊', color: '#4ade80' },
        { key: 'medium', name: 'Средний', size: '7×7', icon: '🤔', color: '#fbbf24' },
        { key: 'hard',   name: 'Сложный', size: '8×8', icon: '💀', color: '#f87171' }
    ];
    const MS_LEVELS = [
        { key: 'easy',   name: 'Лёгкий',        size: '7×7',   icon: '🌱', color: '#4ade80' },
        { key: 'medium', name: 'Средний',       size: '15×15', icon: '💣', color: '#fbbf24' },
        { key: 'hard',   name: 'Сложный',       size: '30×30', icon: '🔥', color: '#f87171' },
        { key: 'ultra',  name: 'Ультрасложный', size: '50×50', icon: '☠️', color: '#c084fc' }
    ];

    const num = v => (Number.isFinite(+v) ? +v : 0);

    function fmtTime(sec) {
        sec = Math.max(0, Math.floor(num(sec)));
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        const s = sec % 60;
        return h > 0
            ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
            : `${m}:${String(s).padStart(2, '0')}`;
    }

    // Строка со счётом: либо «×N на максимум», либо лучший результат с прогресс-баром
    function scoreRow({ icon, name, color, perfect, best, max, approx }) {
        let main, sub, pct, cls = '';
        if (perfect > 0) {
            main = `<span class="gs-trophy">🏆</span>×${perfect}`;
            sub  = `Пройдено на максимум · ${max} из ${max}`;
            pct  = 100; cls = ' gs-row--perfect';
        } else if (best !== null && best !== undefined) {
            main = `${best}${approx ? '+' : ''}`;
            sub  = `Лучший результат · из ${max}`;
            pct  = Math.min(100, (best / max) * 100);
        } else {
            main = '—';
            sub  = 'Пока нет результата';
            pct  = 0; cls = ' gs-row--empty';
        }
        return `
            <div class="gs-row${cls}" style="--gs-c:${color}">
                <div class="gs-row-top">
                    <span class="gs-pill"><span>${icon}</span>${name}</span>
                    <span class="gs-row-main">${main}</span>
                </div>
                <div class="gs-bar"><i style="width:${pct.toFixed(1)}%"></i></div>
                <div class="gs-row-sub">${sub}</div>
            </div>`;
    }

    function card(cls, icon, title, subtitle, body, delay) {
        return `
            <div class="gs-card ${cls}" style="animation-delay:${delay}ms">
                <div class="gs-card-head">
                    <span class="gs-card-icon">${icon}</span>
                    <span class="gs-card-titles">
                        <span class="gs-card-title">${title}</span>
                        <span class="gs-card-sub">${subtitle}</span>
                    </span>
                </div>
                ${body}
            </div>`;
    }

    function render(d) {
        // ── Шахматы ──
        const chessWins = num(d.chess && d.chess.wins);
        const chess = card('gs-card--chess', '♞', 'ШАХМАТЫ', 'Победы над соперниками', `
            <div class="gs-big">
                <span class="gs-big-num">${chessWins}</span>
                <span class="gs-big-label">${plural(chessWins, 'победа', 'победы', 'побед')}</span>
            </div>`, 0);

        // ── Угадай трек ──
        const gt = d.guess_track || { levels: {}, max_score: 2000 };
        const gtRows = GT_LEVELS.map(l => {
            const v = (gt.levels && gt.levels[l.key]) || {};
            return scoreRow({
                icon: l.icon, name: l.name, color: l.color,
                perfect: num(v.perfect_runs),
                best: v.best_score === null || v.best_score === undefined ? null : num(v.best_score),
                max: num(gt.max_score) || 2000
            });
        }).join('');
        const guessTrack = card('gs-card--gt', '🎵', 'УГАДАЙ ТРЕК', 'Прохождения на максимум по сложностям',
            `<div class="gs-rows">${gtRows}</div>`, 70);

        // ── Угадай оценку ──
        const rg = d.rate_guess || {};
        const rgRow = scoreRow({
            icon: '⭐', name: 'Лучший результат', color: 'var(--accent-primary)',
            perfect: num(rg.perfect_runs),
            best: rg.best_score === null || rg.best_score === undefined ? null : num(rg.best_score),
            max: num(rg.max_score) || 2000,
            approx: !!rg.best_approx
        });
        const rateGuess = card('gs-card--rg', '🎯', 'УГАДАЙ ОЦЕНКУ', 'Максимум — 2000 очков',
            `<div class="gs-rows">${rgRow}</div>`, 140);

        // ── Сапёр ──
        const msLv = (d.minesweeper && d.minesweeper.levels) || {};
        const msRows = MS_LEVELS.map(l => {
            const v = msLv[l.key] || {};
            const wins = num(v.wins);
            const hasTime = v.best_time !== null && v.best_time !== undefined;
            return `
                <div class="gs-ms-row${wins ? '' : ' gs-ms-row--empty'}" style="--gs-c:${l.color}">
                    <span class="gs-pill"><span>${l.icon}</span>${l.name}<em>${l.size}</em></span>
                    <span class="gs-ms-stat">
                        <b>${wins}</b>
                        <small>${plural(wins, 'прохождение', 'прохождения', 'прохождений')}</small>
                    </span>
                    <span class="gs-ms-stat gs-ms-stat--time">
                        <b>${hasTime ? fmtTime(v.best_time) : '—'}</b>
                        <small>лучшее время</small>
                    </span>
                </div>`;
        }).join('');
        const mines = card('gs-card--ms gs-card--wide', '💣', 'САПЁР', 'Прохождения и лучшее время по сложностям',
            `<div class="gs-ms-rows">${msRows}</div>`, 210);

        // ── Три в ряд ──
        const m3Lv = (d.match3 && d.match3.levels) || {};
        const m3Rows = M3_LEVELS.map(l => {
            const v = m3Lv[l.key] || {};
            const has = v.best_score !== null && v.best_score !== undefined;
            return `
                <div class="gs-m3-row${has ? '' : ' gs-m3-row--empty'}" style="--gs-c:${l.color}">
                    <span class="gs-pill"><span>${l.icon}</span>${l.name}<em>${l.size}</em></span>
                    <b>${has ? num(v.best_score).toLocaleString('ru-RU') : '—'}</b>
                    <small>${has ? 'рекорд · очков' : 'пока нет результата'}</small>
                </div>`;
        }).join('');
        const match3 = card('gs-card--m3 gs-card--wide', '🧩', 'ТРИ В РЯД', 'Рекорды по сложностям',
            `<div class="gs-m3-rows">${m3Rows}</div>`, 280);

        // ── Block Blast ──
        const bb = d.blockblast || {};
        const bbBest = bb.best_score === null || bb.best_score === undefined ? null : num(bb.best_score);
        const bbGames = num(bb.games_played);
        const blockBlast = card('gs-card--blockblast gs-card--wide', '🧱', 'BLOCK BLAST', 'Лучший результат и сыгранные партии', `
            <div class="gs-bb-stats">
                <div><span class="gs-bb-icon">🏆</span><b>${bbBest === null ? '—' : bbBest.toLocaleString('ru-RU')}</b><small>рекорд · очков</small></div>
                <div><span class="gs-bb-icon">🎮</span><b>${bbGames.toLocaleString('ru-RU')}</b><small>сыграно партий</small></div>
            </div>`, 350);

        return `<div class="gs-grid">${chess}${guessTrack}${rateGuess}${mines}${match3}${blockBlast}</div>`;
    }

    function plural(n, one, few, many) {
        n = Math.abs(n) % 100;
        const n1 = n % 10;
        if (n > 10 && n < 20) return many;
        if (n1 > 1 && n1 < 5) return few;
        if (n1 === 1) return one;
        return many;
    }

    const SKELETON = '<div class="gs-grid">' +
        '<div class="pp-stat-skeleton gs-skel"></div><div class="pp-stat-skeleton gs-skel"></div>' +
        '<div class="pp-stat-skeleton gs-skel"></div><div class="pp-stat-skeleton gs-skel gs-card--wide"></div>' +
        '<div class="pp-stat-skeleton gs-skel gs-card--wide"></div></div>';

    async function load(userId, containerId) {
        const box = document.getElementById(containerId);
        if (!box || !userId) return;

        // Токен защищает от гонки: пользователь успел открыть другой профиль
        const token = String(userId) + ':' + Date.now();
        box._gsToken = token;
        if (!box.firstElementChild || box.dataset.gsUser !== String(userId)) {
            box.innerHTML = SKELETON;
        }
        box.dataset.gsUser = String(userId);

        try {
            const res = await fetch(`../api/get_game_stats.php?user_id=${encodeURIComponent(userId)}`);
            const json = await res.json();
            if (box._gsToken !== token) return;
            if (!json.success) throw new Error(json.error || 'failed');
            box.innerHTML = render(json.data);
        } catch (e) {
            if (box._gsToken !== token) return;
            box.innerHTML = '<div class="up-empty">Не удалось загрузить игровую статистику</div>';
        }
    }

    function reset(containerId) {
        const box = document.getElementById(containerId);
        if (!box) return;
        box._gsToken = null;
        delete box.dataset.gsUser;
        box.innerHTML = '';
    }

    window.GameStats = { load, reset };
})();
