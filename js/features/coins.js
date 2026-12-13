/* ============================================================================
   Section: coin balances, rewards and spending
   ============================================================================ */

/**
 * coins.js — система монеток GAYSKY MUSIC
 *
 * Начисление:
 *   +5 монет за прослушивание трека (30 сек), макс 100 в день
 *   Ежедневный бонус — «Колесо удачи»: 50/75/100/150 монет, редко бриллиант, ещё реже предмет оформления
 *
 * Траты (только для роли 'user'):
 *   -200 монет за публикацию трека
 *   -200*N монет за публикацию альбома (N треков)
 *   -150 монет за оценку трека
 */

// ══════════════════════════════════════════════════
//  СОСТОЯНИЕ
// ══════════════════════════════════════════════════
const DIAMOND_SVG = '<svg class="diamond-svg-icon" width="15" height="15" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M5 8L9 8L12 21L5 8Z" fill="#4fa6ff"/><path d="M19 8L15 8L12 21L19 8Z" fill="#1f8fe0"/><path d="M9 8L15 8L12 21L9 8Z" fill="#7fdcff"/><path d="M5 8L12 3L9 8L5 8Z" fill="#eafcff"/><path d="M19 8L12 3L15 8L19 8Z" fill="#c8f0ff"/><path d="M9 8L12 3L15 8L9 8Z" fill="#ffffff"/><path d="M5 8L12 3L19 8L12 21L5 8Z" fill="none" stroke="#0d5a9c" stroke-width="0.8" stroke-linejoin="round"/><path d="M5 8H19M9 8L12 21M15 8L12 21" stroke="#0d5a9c" stroke-width="0.4" opacity="0.55"/></svg>';

const CoinsManager = (() => {
    let _coins = 0;
    let _diamonds = 0;
    let _earnedToday = 0;
    let _earnedTotalToday = 0;
    let _dailyBonusClaimed = false;
    let _initialized = false;
    // Что сейчас показано/разослано подписчикам (null — ещё ни разу не отправляли)
    const _shown = { coins: null, diamonds: null };

    const COSTS = {
        upload_track:  200,
        upload_album:  200, // × track_count
        rate_track:    150,
    };
    const DAILY_LISTEN_MAX = 100;
    const LISTEN_REWARD    = 5;

    // ── helpers ──────────────────────────────────
    function _userId() {
        const u = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
        return u?.id ?? null;
    }

    function _role() {
        const u = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
        return u?.role ?? 'user';
    }

    function _isFreeRole() {
        const r = _role();
        return r === 'admin' || r === 'unlimited';
    }

    async function _api(action, extra = {}) {
        const uid = _userId();
        if (!uid) return null;
        try {
            const res = await fetch('../api/coins.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action, user_id: uid, ...extra }),
            });
            return await res.json();
        } catch { return null; }
    }

    // ── UI helpers ────────────────────────────────
    function _updateAllDisplays(coins) {
        _coins = coins;
        // Навбар
        const nb = document.getElementById('navbar-coins-count');
        if (nb) nb.textContent = coins;
        // Профиль
        const pb = document.getElementById('profile-coins-count');
        if (pb) pb.textContent = coins;
        // Дропдаун профиля
        const npp = document.getElementById('npp-coins-count');
        if (npp) { npp.textContent = coins; const w = document.getElementById('npp-coins-wrap'); if (w) w.style.display = 'flex'; }
        _notifyChange();
    }

    // Короткая «пульсация» счётчика при изменении значения
    function _bump(ids) {
        ids.forEach(id => {
            const n = document.getElementById(id);
            if (!n) return;
            n.classList.remove('coin-bump');
            void n.offsetWidth; // перезапуск анимации
            n.classList.add('coin-bump');
        });
    }

    /**
     * Единая точка оповещения об изменении баланса.
     * Любое место, где баланс поменялся (начисление, трата, покупка, refresh),
     * проходит через _updateAllDisplays/_updateDiamondDisplays → сюда.
     * Подписаться: document.addEventListener('coins:changed', e => e.detail.coins)
     */
    function _notifyChange() {
        const prevC = _shown.coins, prevD = _shown.diamonds;
        const cChanged = prevC !== _coins, dChanged = prevD !== _diamonds;
        if (!cChanged && !dChanged) return;
        _shown.coins = _coins;
        _shown.diamonds = _diamonds;

        if (cChanged && prevC !== null) _bump(['navbar-coins-count', 'profile-coins-count', 'npp-coins-count']);
        if (dChanged && prevD !== null) _bump(['profile-diamonds-count', 'npp-diamonds-count']);

        document.dispatchEvent(new CustomEvent('coins:changed', {
            detail: { coins: _coins, diamonds: _diamonds, prevCoins: prevC, prevDiamonds: prevD },
        }));
    }

    function _updateDiamondDisplays(diamonds) {
        _diamonds = diamonds;
        const pb = document.getElementById('profile-diamonds-count');
        if (pb) pb.textContent = diamonds;
        const npp = document.getElementById('npp-diamonds-count');
        if (npp) { npp.textContent = diamonds; const w = document.getElementById('npp-diamonds-wrap'); if (w) w.style.display = 'flex'; }
        _notifyChange();
    }

    function _showToast(msg, type = 'coin') {
        if (typeof showToast === 'function') {
            showToast(msg, type);
            return;
        }
        // Фоллбэк если showToast не определён
        const t = document.createElement('div');
        t.className = 'coin-toast';
        t.textContent = msg;
        Object.assign(t.style, {
            position: 'fixed', bottom: '90px', left: '50%',
            transform: 'translateX(-50%) translateY(20px)',
            background: 'linear-gradient(135deg, #f5a623, #f7c948)',
            color: '#1a1a2e', padding: '8px 18px', borderRadius: '20px',
            fontWeight: '700', fontSize: '13px', zIndex: '9999',
            opacity: '0', transition: 'all 0.3s ease', pointerEvents: 'none',
        });
        document.body.appendChild(t);
        requestAnimationFrame(() => {
            t.style.opacity = '1';
            t.style.transform = 'translateX(-50%) translateY(0)';
        });
        setTimeout(() => {
            t.style.opacity = '0';
            setTimeout(() => t.remove(), 300);
        }, 2500);
    }

    // ── PUBLIC API ────────────────────────────────

    /** Загружает баланс с сервера и обновляет UI */
    async function refresh() {
        const uid = _userId();
        if (!uid) {
            reset();
            return;
        }
        const data = await _api('balance');
        // Запрос мог завершиться уже после переключения на другой аккаунт.
        // Не позволяем ответу предыдущего пользователя перезаписать новые балансы.
        if (String(_userId() ?? '') !== String(uid) || !data?.success) return;
        _coins = data.coins;
        _diamonds = data.diamonds ?? 0;
        _earnedToday = data.earned_today ?? 0;
        _earnedTotalToday = data.earned_total_today ?? 0;
        _dailyBonusClaimed = data.daily_bonus_claimed ?? false;
        _initialized = true;
        _updateAllDisplays(_coins);
        _updateDiamondDisplays(_diamonds);
        _updateDailyBonusBtn();
        _updateEarnedTotalDisplay();
        _updateEarnedTodayDisplay();
    }

    /** Инициализация при логине */
    async function init() {
        await refresh();
        // Ежедневный бонус — автоматически предлагаем через UI, не автоначисляем
    }

    /** Принудительно выставить баланс (например, после покупки в магазине) и обновить все счётчики */
    function setBalances(coins, diamonds) {
        if (typeof diamonds === 'number') _diamonds = diamonds; // заранее, чтобы подписчик получил оба значения сразу
        if (typeof coins === 'number') _updateAllDisplays(coins);
        if (typeof diamonds === 'number') _updateDiamondDisplays(diamonds);
    }

    /** Текущий баланс (cached) */
    function getBalance() { return _coins; }
    function getDiamonds() { return _diamonds; }
    function getEarnedToday() { return _earnedToday; }
    function getEarnedTotalToday() { return _earnedTotalToday; }
    function isDailyBonusClaimed() { return _dailyBonusClaimed; }

    /**
     * Начислить монеты за прослушивание.
     * Вызывается из player-core.js когда трек прослушан 30 сек.
     */
    async function earnListen(trackId) {
        const uid = _userId();
        if (!uid) return;
        // Запрос отправляем даже после достижения дневного лимита слушателя:
        // сервер не начислит ему +5 монет, но всё равно должен наградить
        // владельца трека и участников фита за прослушивание.
        const data = await _api('earn_listen', { track_id: trackId });
        if (!data) return;
        if (typeof data.earned_total_today === 'number') {
            _earnedTotalToday = data.earned_total_today;
            _updateEarnedTotalDisplay();
        }
        if (!data.success) return;
        if (data.error === 'already_earned' || data.error === 'daily_limit') return;

        _coins = data.coins;
        _earnedToday = data.earned_today ?? (_earnedToday + LISTEN_REWARD);
        _updateAllDisplays(_coins);
        _updateEarnedTodayDisplay();

        // Тихий тост — не мешаем прослушиванию
        _showToast(`+${data.earned} 🪙`);
    }

    // ══════════════════════════════════════════════════
    //  КОЛЕСО УДАЧИ (ежедневный бонус)
    //  Приз выбирает СЕРВЕР (api/daily_wheel.php); здесь только рисуем колесо и
    //  крутим его до сектора, который соответствует уже выпавшему призу.
    // ══════════════════════════════════════════════════
    // 12 секторов по 30°, стрелка сверху. Порядок — только для вида: реальные шансы
    // (монеты 90% · бриллиант 7% · предмет 3%) определяет сервер.
    const WHEEL_SEGMENTS = [
        { t: 'coins', v: 50 },  { t: 'coins', v: 75 },  { t: 'coins', v: 50 },  { t: 'coins', v: 100 },
        { t: 'item' },          { t: 'coins', v: 75 },  { t: 'coins', v: 50 },  { t: 'coins', v: 150 },
        { t: 'diamond' },       { t: 'coins', v: 75 },  { t: 'coins', v: 50 },  { t: 'coins', v: 100 },
    ];
    const WHEEL_SEG_COLORS = { 50: '#5b21b6', 75: '#7e22ce', 100: '#be185d', 150: '#d97706', diamond: '#0e7490', item: '#a16207' };
    const WHEEL_SPIN_MS = 5400;
    let _wheelBusy = false;      // идёт запрос/вращение — закрыть нельзя
    let _wheelEl = null;
    let _wheelCloseKey = null;

    // Звуки — общий движок GameSound (js/game-sounds.js): громкость и mute те же, что в мини-играх.
    // Если файл не загрузился, в index.html стоит заглушка — колесо работает без звука.
    function _snd(name, opts) {
        try { if (window.GameSound) window.GameSound.play(name, opts); } catch { /* звук не должен ломать колесо */ }
    }
    function _sndAvailable() { return !!window.GameSound && 'muted' in window.GameSound; }

    /**
     * Щелчки стрелки: каждый раз, когда сектор проходит мимо неё, играем «клак» и дёргаем стрелку.
     * Угол читаем из реального computed-transform колеса во время CSS-transition,
     * поэтому звук точно совпадает с тем, что видно на экране (и замедляется вместе с колесом).
     */
    function _wheelTrackTicks(wheel, totalMs, isDone) {
        const pointer = _wheelEl && _wheelEl.querySelector('.dw-pointer');
        const step = 360 / WHEEL_SEGMENTS.length;
        const t0 = performance.now();
        let prev = null, total = 0, lastSeg = 0;
        const loop = () => {
            if (isDone() || !wheel.isConnected) return;
            let ang = 0;
            try {
                const m = new DOMMatrixReadOnly(getComputedStyle(wheel).transform);
                ang = Math.atan2(m.b, m.a) * 180 / Math.PI;
            } catch { /* без угла просто нет щелчков */ }
            if (prev !== null) {
                let d = ang - prev;
                if (d > 180) d -= 360;
                if (d < -180) d += 360;
                total += d;
            }
            prev = ang;
            const seg = Math.floor(total / step);
            if (seg !== lastSeg) {
                lastSeg = seg;
                _snd('wheel_tick', { p: Math.min(1, (performance.now() - t0) / totalMs) });
                if (pointer) {
                    pointer.classList.remove('dw-pointer--flick');
                    void pointer.offsetWidth; // перезапуск анимации
                    pointer.classList.add('dw-pointer--flick');
                }
            }
            requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
    }

    function _wheelPt(angleDeg, r) {
        const a = angleDeg * Math.PI / 180;
        return [150 + r * Math.sin(a), 150 - r * Math.cos(a)];
    }

    function _wheelSvg() {
        const diamondInner = DIAMOND_SVG.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
        const step = 360 / WHEEL_SEGMENTS.length;
        let segs = '';
        WHEEL_SEGMENTS.forEach((seg, i) => {
            const a0 = i * step, a1 = (i + 1) * step, mid = a0 + step / 2;
            const [x0, y0] = _wheelPt(a0, 134), [x1, y1] = _wheelPt(a1, 134);
            const fill = WHEEL_SEG_COLORS[seg.t === 'coins' ? seg.v : seg.t];
            let content;
            if (seg.t === 'coins') {
                content = `<text x="150" y="58" class="dw-seg-num">${seg.v}</text>
                           <circle cx="150" cy="82" r="9" fill="#f0a500" stroke="#c47d00" stroke-width="1.5"/>
                           <circle cx="150" cy="82" r="5.5" fill="none" stroke="#c47d00" stroke-width="0.8" opacity="0.6"/>
                           <text x="150" y="85.2" text-anchor="middle" font-size="8" font-weight="700" font-family="Georgia,serif" fill="#c47d00">G</text>`;
            } else if (seg.t === 'diamond') {
                content = `<g transform="translate(131 38) scale(1.6)">${diamondInner}</g>`;
            } else {
                content = `<text x="150" y="68" class="dw-seg-gift">🎁</text>`;
            }
            segs += `<g><path d="M150,150 L${x0.toFixed(2)},${y0.toFixed(2)} A134,134 0 0 1 ${x1.toFixed(2)},${y1.toFixed(2)} Z" fill="${fill}" stroke="rgba(255,255,255,0.35)" stroke-width="1.2"/>
                     <g transform="rotate(${mid} 150 150)">${content}</g></g>`;
        });
        let bulbs = '';
        for (let i = 0; i < 24; i++) {
            const [bx, by] = _wheelPt(i * 15, 141.5);
            bulbs += `<circle class="dw-bulb ${i % 2 ? 'dw-bulb--b' : ''}" cx="${bx.toFixed(2)}" cy="${by.toFixed(2)}" r="2.7"/>`;
        }
        return `<svg viewBox="0 0 300 300" xmlns="http://www.w3.org/2000/svg" class="dw-wheel-svg" aria-hidden="true">
            <circle cx="150" cy="150" r="148" fill="#2a1055" stroke="#ffd23f" stroke-width="3"/>
            ${bulbs}
            ${segs}
            <circle cx="150" cy="150" r="24" fill="#1b0a3a" stroke="#ffd23f" stroke-width="3"/>
            <text x="150" y="159" text-anchor="middle" font-size="26" fill="#ffd23f">★</text>
        </svg>`;
    }

    /** Название и превью выпавшего предмета (каталоги — js/shop.js и js/settings-page.js). */
    function _wheelItemInfo(item) {
        const find = (arr, id) => (Array.isArray(arr) ? arr : []).find(x => x.id === id);
        // Каталоги — глобальные const из shop.js / settings-page.js (грузятся позже coins.js, но к моменту выигрыша уже есть)
        const cat = {
            frames:  typeof SHOP_FRAMES !== 'undefined' ? SHOP_FRAMES : [],
            achFrames: typeof SHOP_ACH_FRAMES !== 'undefined' ? SHOP_ACH_FRAMES : [],
            bg:      typeof SHOP_ARTIST_BG !== 'undefined' ? SHOP_ARTIST_BG : [],
            achBg:   typeof SHOP_ACH_BG !== 'undefined' ? SHOP_ACH_BG : [],
            nick:    typeof SHOP_NICK_COLORS !== 'undefined' ? SHOP_NICK_COLORS : [],
            profile: typeof SHOP_PROFILE_THEMES !== 'undefined' ? SHOP_PROFILE_THEMES : [],
            themes:  typeof THEMES !== 'undefined' ? THEMES : [],
        };
        const typeLabels = { frame: 'Рамка аватара', artist_bg: 'Оформление карточки артиста', nick_color: 'Цвет ника', profile_theme: 'Оформление профиля', theme: 'Тема сайта' };
        let meta = null, preview = '';
        const uname = (typeof getCurrentUser === 'function' && getCurrentUser()?.username) || 'Никнейм';
        const esc = (t) => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

        if (item.type === 'frame') {
            meta = find(cat.frames, item.id) || find(cat.achFrames, item.id);
            preview = `<div class="shop-frame-avatar avatar-frame-${esc(item.id)}"></div>`;
        } else if (item.type === 'artist_bg') {
            meta = find(cat.bg, item.id) || find(cat.achBg, item.id);
            const st = meta?.gradient ? ` style="background:${meta.gradient}"` : '';
            preview = `<div class="shop-item-preview artist-bg-${esc(item.id)}"${st}></div>`;
        } else if (item.type === 'nick_color') {
            meta = find(cat.nick, item.id);
            preview = `<span class="dw-prize-nick nick-colored nick-color-${esc(item.id)}">${esc(uname)}</span>`;
        } else if (item.type === 'profile_theme') {
            meta = find(cat.profile, item.id);
            preview = `<div class="dw-prize-emoji">🖼️</div>`;
        } else if (item.type === 'theme') {
            const t = cat.themes.find(x => x.name === item.id) || null;
            meta = t ? { label: t.label } : null;
            preview = `<div class="shop-item-preview" style="background:${t?.gradient || 'linear-gradient(135deg,#444,#888)'}"></div>`;
        }
        return {
            label: meta?.label || item.id,
            typeLabel: typeLabels[item.type] || 'Предмет',
            preview,
        };
    }

    const _EQUIP = { frame: 'equipFrame', artist_bg: 'equipArtistBg', nick_color: 'equipNickColor', profile_theme: 'equipProfileTheme' };

    function _wheelBurst(host, count) {
        const colors = ['#ffd23f', '#ff3d81', '#22d3ee', '#8b5cf6', '#ffffff'];
        for (let i = 0; i < count; i++) {
            const p = document.createElement('span');
            p.className = 'dw-confetti';
            p.style.setProperty('--dx', (Math.random() * 360 - 180).toFixed(0) + 'px');
            p.style.setProperty('--dy', (Math.random() * -260 - 40).toFixed(0) + 'px');
            p.style.setProperty('--rot', (Math.random() * 720 - 360).toFixed(0) + 'deg');
            p.style.background = colors[i % colors.length];
            p.style.animationDelay = (Math.random() * 0.15).toFixed(2) + 's';
            host.appendChild(p);
            setTimeout(() => p.remove(), 1800);
        }
    }

    /** Показывает итог под колесом. */
    function _wheelShowResult(prize) {
        const box = _wheelEl?.querySelector('.dw-result');
        if (!box) return;
        const coinIcon = '<svg class="coin-svg-icon" width="22" height="22" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#f0a500" stroke="#c47d00" stroke-width="1.5"/><text x="12" y="16" text-anchor="middle" font-size="9" font-weight="700" font-family="Georgia,serif" fill="#c47d00">G</text></svg>';
        let html = '', burst = 14;

        if (prize.type === 'coins') {
            html = `<div class="dw-result-title">+${prize.amount} ${coinIcon}</div>
                    <div class="dw-result-sub">${prize.fallback ? 'У тебя уже есть все предметы — держи монеты вместо подарка!' : 'Монеты уже на твоём счёте'}</div>`;
        } else if (prize.type === 'diamond') {
            html = `<div class="dw-result-title dw-result-title--gem">+1 ${DIAMOND_SVG.replace('width="15" height="15"', 'width="26" height="26"')}</div>
                    <div class="dw-result-sub">Бриллиант! Его можно потратить на премиальные предметы в магазине</div>`;
            burst = 40;
        } else if (prize.type === 'item' && prize.item) {
            const info = _wheelItemInfo(prize.item);
            const canEquip = !!_EQUIP[prize.item.type];
            html = `<div class="dw-result-title dw-result-title--item">Новый предмет!</div>
                    <div class="dw-prize-card">
                        <div class="dw-prize-preview dw-prize-preview--${prize.item.type}">${info.preview}</div>
                        <div class="dw-prize-name">${info.label}</div>
                        <div class="dw-prize-type">${info.typeLabel}${prize.item.wheel_only ? ' · <b>только из колеса</b>' : ''}</div>
                    </div>
                    ${canEquip ? `<button type="button" class="dw-btn dw-btn--ghost" data-dw-equip>Надеть сейчас</button>` : ''}`;
            burst = 60;
        }
        box.innerHTML = html;
        box.classList.add('dw-result--show');

        const equipBtn = box.querySelector('[data-dw-equip]');
        if (equipBtn) {
            equipBtn.addEventListener('click', async () => {
                const fn = _EQUIP[prize.item.type];
                equipBtn.disabled = true;
                try {
                    if (typeof ShopManager !== 'undefined' && typeof ShopManager[fn] === 'function') {
                        const res = await ShopManager[fn](prize.item.id);
                        if (res?.success) {
                            equipBtn.textContent = '✓ Надето';
                            return;
                        }
                    }
                } catch { /* ниже вернём кнопку */ }
                equipBtn.disabled = false;
            });
        }

        _snd(prize.type === 'item' ? 'wheel_item' : prize.type === 'diamond' ? 'wheel_gem' : 'wheel_coins', { amount: prize.amount });
        _wheelBurst(_wheelEl.querySelector('.dw-stage'), burst);
        try { navigator.vibrate && navigator.vibrate(prize.type === 'coins' ? 30 : [60, 40, 90]); } catch { /* не критично */ }
    }

    function _wheelClose() {
        if (_wheelBusy || !_wheelEl) return;
        document.removeEventListener('keydown', _wheelCloseKey);
        _snd('back');
        const el = _wheelEl;
        _wheelEl = null;
        el.classList.remove('dw-overlay--open');
        setTimeout(() => el.remove(), 220);
    }

    /** Применяет результат к балансам и счётчикам (после остановки колеса). */
    function _wheelApplyBalances(data) {
        _coins = data.coins;
        _diamonds = data.diamonds ?? _diamonds;
        if (typeof data.earned_total_today === 'number') _earnedTotalToday = data.earned_total_today;
        _updateAllDisplays(_coins);
        _updateDiamondDisplays(_diamonds);
        _updateEarnedTotalDisplay();
        _updateDailyBonusBtn();
        if (data.prize?.type === 'item' && typeof ShopManager !== 'undefined' && typeof ShopManager.init === 'function') {
            ShopManager.init(); // подтянуть инвентарь, чтобы новый предмет сразу появился в магазине/настройках
        }
        document.dispatchEvent(new CustomEvent('coins:daily-wheel', { detail: { prize: data.prize } }));
    }

    async function _wheelSpin() {
        if (_wheelBusy || !_wheelEl) return;
        const spinBtn = _wheelEl.querySelector('[data-dw-spin]');
        _wheelBusy = true;
        _snd('wheel_start');
        spinBtn.disabled = true;
        spinBtn.textContent = 'Крутим…';
        _wheelEl.querySelector('.dw-close').disabled = true;

        const data = await _api('daily_bonus');

        if (!data?.success || !data.prize) {
            _wheelBusy = false;
            _wheelEl.querySelector('.dw-close').disabled = false;
            if (data?.error === 'already_claimed') {
                _dailyBonusClaimed = true;
                _updateDailyBonusBtn();
                _showToast('Колесо уже крутили сегодня');
                _wheelClose();
            } else {
                spinBtn.disabled = false;
                spinBtn.textContent = 'Крутить!';
                _showToast('Не удалось покрутить колесо — попробуйте ещё раз');
            }
            return;
        }

        // Приз уже начислен на сервере → повторно крутить нельзя даже при закрытии страницы
        _dailyBonusClaimed = true;
        const prize = data.prize;

        // Сектор, соответствующий призу, и угол остановки (случайный разброс внутри сектора)
        const step = 360 / WHEEL_SEGMENTS.length;
        const idxs = WHEEL_SEGMENTS.map((sg, i) => ({ sg, i })).filter(({ sg }) =>
            prize.type === 'coins' ? (sg.t === 'coins' && sg.v === prize.amount) : sg.t === prize.type
        ).map(x => x.i);
        const target = idxs.length ? idxs[Math.floor(Math.random() * idxs.length)] : 0;
        const center = target * step + step / 2;
        const jitter = (Math.random() - 0.5) * (step * 0.6);
        const finalRot = 360 * 6 + ((360 - (center + jitter)) % 360);

        const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const dur = reduce ? 1200 : WHEEL_SPIN_MS;
        const wheel = _wheelEl.querySelector('.dw-wheel');
        wheel.style.transition = `transform ${dur}ms cubic-bezier(0.12, 0.62, 0.1, 1)`;
        // reflow, чтобы transition точно сработал
        void wheel.offsetWidth;
        wheel.style.transform = `rotate(${finalRot}deg)`;
        _wheelEl.classList.add('dw-overlay--spinning');

        let finished = false;
        _wheelTrackTicks(wheel, dur, () => finished);
        const finish = () => {
            if (finished) return;
            finished = true;
            _wheelBusy = false;
            if (_wheelEl) {
                _wheelEl.classList.remove('dw-overlay--spinning');
                _wheelEl.classList.add('dw-overlay--done');
                _wheelEl.querySelector('.dw-close').disabled = false;
                spinBtn.textContent = 'Закрыть';
                spinBtn.disabled = false;
                spinBtn.removeAttribute('data-dw-spin');
                spinBtn.setAttribute('data-dw-done', '');
                _wheelShowResult(prize);
            }
            _wheelApplyBalances(data);
        };
        wheel.addEventListener('transitionend', finish, { once: true });
        setTimeout(finish, dur + 400); // страховка, если transitionend не придёт (вкладка в фоне)
    }

    /** Открывает окно с колесом. */
    function _wheelOpen() {
        if (_wheelEl) return;
        _wheelEl = document.createElement('div');
        _wheelEl.className = 'dw-overlay';
        _wheelEl.setAttribute('role', 'dialog');
        _wheelEl.setAttribute('aria-modal', 'true');
        _wheelEl.setAttribute('aria-label', 'Колесо удачи — ежедневный бонус');
        _wheelEl.innerHTML = `
            <div class="dw-modal">
                <button type="button" class="dw-close" aria-label="Закрыть">✕</button>
                ${_sndAvailable() ? '<button type="button" class="dw-sound" aria-label="Звук колеса"></button>' : ''}
                <div class="dw-title">Колесо удачи</div>
                <div class="dw-subtitle">Ежедневный бонус — одна попытка в день</div>
                <div class="dw-stage">
                    <div class="dw-pointer" aria-hidden="true"></div>
                    <div class="dw-wheel">${_wheelSvg()}</div>
                </div>
                <div class="dw-result" aria-live="polite"></div>
                <button type="button" class="dw-btn dw-btn--main" data-dw-spin>Крутить!</button>
                <div class="dw-odds">
                    <span><i class="dw-dot dw-dot--coin"></i>Монеты 50 · 75 · 100 · 150 — 90%</span>
                    <span><i class="dw-dot dw-dot--gem"></i>Бриллиант — 7%</span>
                    <span><i class="dw-dot dw-dot--item"></i>Предмет оформления — 3%</span>
                </div>
            </div>`;
        document.body.appendChild(_wheelEl);
        requestAnimationFrame(() => _wheelEl && _wheelEl.classList.add('dw-overlay--open'));
        _snd('wheel_open');

        // Кнопка 🔊/🔇 — общая настройка звука сайта (та же, что в мини-играх)
        const soundBtn = _wheelEl.querySelector('.dw-sound');
        const syncSoundBtn = () => {
            if (!soundBtn) return;
            const muted = !!window.GameSound.muted;
            soundBtn.textContent = muted ? '🔇' : '🔊';
            soundBtn.title = muted ? 'Включить звук' : 'Выключить звук';
        };
        syncSoundBtn();

        _wheelEl.addEventListener('click', (e) => {
            if (e.target === _wheelEl) _wheelClose();
            if (e.target.closest('.dw-close')) _wheelClose();
            if (e.target.closest('.dw-sound')) {
                window.GameSound.setMuted(!window.GameSound.muted);
                syncSoundBtn();
            }
            const main = e.target.closest('.dw-btn--main');
            if (main) {
                if (main.hasAttribute('data-dw-done')) _wheelClose();
                else _wheelSpin();
            }
        });
        _wheelCloseKey = (e) => { if (e.key === 'Escape') _wheelClose(); };
        document.addEventListener('keydown', _wheelCloseKey);
    }

    /** Забрать ежедневный бонус — открывает колесо удачи */
    async function claimDailyBonus() {
        if (_dailyBonusClaimed) {
            _showToast('Бонус уже получен сегодня');
            return false;
        }
        if (!_userId()) return false;
        _wheelOpen();
        return true;
    }

    /**
     * Проверить и списать монеты перед действием.
     * @param {string} reason — 'upload_track' | 'upload_album' | 'rate_track'
     * @param {object} opts   — { ref_id, track_count }
     * @returns {boolean} true если операция разрешена
     */
    async function checkAndSpend(reason, opts = {}) {
        if (_isFreeRole()) return true; // привилегированные роли — без ограничений

        const trackCount = opts.track_count ?? 1;
        const cost = reason === 'upload_album'
            ? COSTS.upload_album * trackCount
            : COSTS[reason] ?? 0;

        if (_coins < cost) {
            _showNotEnoughCoins(cost, reason);
            return false;
        }

        const data = await _api('spend', {
            reason,
            ref_id: opts.ref_id ?? '',
            track_count: trackCount,
        });

        if (!data?.success) {
            if (data?.error === 'not_enough_coins') {
                _showNotEnoughCoins(data.cost ?? cost, reason);
            }
            return false;
        }

        _coins = data.coins;
        _updateAllDisplays(_coins);
        if (!data.free) {
            _showToast(`-${data.spent} 🪙`);
        }
        return true;
    }

    function _showNotEnoughCoins(cost, reason) {
        const label = { upload_track: 'загрузки трека', upload_album: 'загрузки альбома', rate_track: 'оценки трека' }[reason] ?? 'действия';
        _showToast(`Недостаточно монет для ${label}. Нужно ${cost} 🪙, у вас ${_coins}`);
    }

    function _updateEarnedTodayDisplay() {
        const el = document.getElementById('profile-coins-earned-today');
        if (el) el.textContent = _earnedToday;
    }

    function _updateEarnedTotalDisplay() {
        const el = document.getElementById('profile-coins-earned-total');
        if (el) el.textContent = _earnedTotalToday;
    }

    function _updateDailyBonusBtn() {
        const btn = document.getElementById('coins-daily-bonus-btn');
        if (!btn) return;
        if (_dailyBonusClaimed) {
            btn.disabled = true;
            btn.textContent = '✓ Бонус получен';
            btn.classList.add('claimed');
        } else {
            btn.disabled = false;
            btn.innerHTML = `🎡 Ежедневный бонус`;
            btn.classList.remove('claimed');
        }
    }

    /** Возвращает стоимость действия (для отображения) */
    function getCost(reason, trackCount = 1) {
        if (_isFreeRole()) return 0;
        if (reason === 'upload_album') return COSTS.upload_album * trackCount;
        return COSTS[reason] ?? 0;
    }

    /** Отрисовывает виджет монет в профиле */
    function renderProfileWidget() {
        let container = document.getElementById('profile-coins-widget');
        // В SPA шаблон профиля иногда клонируется/пересоздаётся отдельно.
        // Если контейнер ещё не попал в DOM, восстанавливаем его в шапке.
        if (!container) {
            const heroContent = document.querySelector('#profile-page .pp-hero-content');
            if (!heroContent) return;
            container = document.createElement('div');
            container.id = 'profile-coins-widget';
            container.className = 'profile-coins-widget';
            heroContent.appendChild(container);
        }
        container.hidden = false;
        container.style.display = '';
        const isFree = _isFreeRole();

        container.innerHTML = `
            <div class="coins-widget">
                <div class="coins-widget-balance">
                    <span class="coins-icon"><svg class="coin-svg-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="10" fill="#f0a500"/><circle cx="12" cy="12" r="10" stroke="#c47d00" stroke-width="1.5"/><circle cx="12" cy="12" r="6.5" stroke="#c47d00" stroke-width="0.8" opacity="0.5"/><ellipse cx="10.5" cy="9.5" rx="3.5" ry="1.5" fill="rgba(255,255,255,0.25)" transform="rotate(-20 10.5 9.5)"/><text x="12" y="16" text-anchor="middle" font-size="9" font-weight="700" font-family="Georgia,serif" fill="#c47d00">G</text><circle cx="12" cy="2.5" r="0.9" fill="#c47d00"/><circle cx="18.7" cy="5.5" r="0.9" fill="#c47d00"/><circle cx="21.5" cy="12" r="0.9" fill="#c47d00"/><circle cx="18.7" cy="18.5" r="0.9" fill="#c47d00"/><circle cx="12" cy="21.5" r="0.9" fill="#c47d00"/><circle cx="5.3" cy="18.5" r="0.9" fill="#c47d00"/><circle cx="2.5" cy="12" r="0.9" fill="#c47d00"/><circle cx="5.3" cy="5.5" r="0.9" fill="#c47d00"/></svg></span>
                    <span class="coins-amount" id="profile-coins-count">${_coins}</span>
                    <span class="coins-label">монет</span>
                </div>
                <div class="coins-widget-balance coins-widget-balance--diamonds">
                    <span class="coins-icon">${DIAMOND_SVG}</span>
                    <span class="coins-amount" id="profile-diamonds-count">${_diamonds}</span>
                    <span class="coins-label">бриллиантов</span>
                </div>
                <div class="coins-widget-today">
                    <span class="cwt-label">Сегодня</span>
                    <span class="cwt-val"><b id="profile-coins-earned-today">${_earnedToday}</b> / ${DAILY_LISTEN_MAX}</span>
                </div>
                <div class="coins-widget-today coins-widget-total-today">
                    <span class="cwt-label">Всего за день</span>
                    <span class="cwt-val"><b id="profile-coins-earned-total">${_earnedTotalToday}</b></span>
                </div>
                <button id="coins-daily-bonus-btn" class="coins-bonus-btn" onclick="CoinsManager.claimDailyBonus()">
                    🎡 Ежедневный бонус
                </button>
                ${!isFree ? `
                <div class="coins-widget-costs">
                    <div class="coins-cost-item"><span>Загрузить трек</span><span class="coins-cost-val">200 <svg class="coin-svg-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="10" fill="#f0a500"/><circle cx="12" cy="12" r="10" stroke="#c47d00" stroke-width="1.5"/><circle cx="12" cy="12" r="6.5" stroke="#c47d00" stroke-width="0.8" opacity="0.5"/><ellipse cx="10.5" cy="9.5" rx="3.5" ry="1.5" fill="rgba(255,255,255,0.25)" transform="rotate(-20 10.5 9.5)"/><text x="12" y="16" text-anchor="middle" font-size="9" font-weight="700" font-family="Georgia,serif" fill="#c47d00">G</text><circle cx="12" cy="2.5" r="0.9" fill="#c47d00"/><circle cx="18.7" cy="5.5" r="0.9" fill="#c47d00"/><circle cx="21.5" cy="12" r="0.9" fill="#c47d00"/><circle cx="18.7" cy="18.5" r="0.9" fill="#c47d00"/><circle cx="12" cy="21.5" r="0.9" fill="#c47d00"/><circle cx="5.3" cy="18.5" r="0.9" fill="#c47d00"/><circle cx="2.5" cy="12" r="0.9" fill="#c47d00"/><circle cx="5.3" cy="5.5" r="0.9" fill="#c47d00"/></svg></span></div>
                    <div class="coins-cost-item"><span>Загрузить альбом</span><span class="coins-cost-val">200 × треков <svg class="coin-svg-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="10" fill="#f0a500"/><circle cx="12" cy="12" r="10" stroke="#c47d00" stroke-width="1.5"/><circle cx="12" cy="12" r="6.5" stroke="#c47d00" stroke-width="0.8" opacity="0.5"/><ellipse cx="10.5" cy="9.5" rx="3.5" ry="1.5" fill="rgba(255,255,255,0.25)" transform="rotate(-20 10.5 9.5)"/><text x="12" y="16" text-anchor="middle" font-size="9" font-weight="700" font-family="Georgia,serif" fill="#c47d00">G</text><circle cx="12" cy="2.5" r="0.9" fill="#c47d00"/><circle cx="18.7" cy="5.5" r="0.9" fill="#c47d00"/><circle cx="21.5" cy="12" r="0.9" fill="#c47d00"/><circle cx="18.7" cy="18.5" r="0.9" fill="#c47d00"/><circle cx="12" cy="21.5" r="0.9" fill="#c47d00"/><circle cx="5.3" cy="18.5" r="0.9" fill="#c47d00"/><circle cx="2.5" cy="12" r="0.9" fill="#c47d00"/><circle cx="5.3" cy="5.5" r="0.9" fill="#c47d00"/></svg></span></div>
                    <div class="coins-cost-item"><span>Оценить трек</span><span class="coins-cost-val">150 <svg class="coin-svg-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="10" fill="#f0a500"/><circle cx="12" cy="12" r="10" stroke="#c47d00" stroke-width="1.5"/><circle cx="12" cy="12" r="6.5" stroke="#c47d00" stroke-width="0.8" opacity="0.5"/><ellipse cx="10.5" cy="9.5" rx="3.5" ry="1.5" fill="rgba(255,255,255,0.25)" transform="rotate(-20 10.5 9.5)"/><text x="12" y="16" text-anchor="middle" font-size="9" font-weight="700" font-family="Georgia,serif" fill="#c47d00">G</text><circle cx="12" cy="2.5" r="0.9" fill="#c47d00"/><circle cx="18.7" cy="5.5" r="0.9" fill="#c47d00"/><circle cx="21.5" cy="12" r="0.9" fill="#c47d00"/><circle cx="18.7" cy="18.5" r="0.9" fill="#c47d00"/><circle cx="12" cy="21.5" r="0.9" fill="#c47d00"/><circle cx="5.3" cy="18.5" r="0.9" fill="#c47d00"/><circle cx="2.5" cy="12" r="0.9" fill="#c47d00"/><circle cx="5.3" cy="5.5" r="0.9" fill="#c47d00"/></svg></span></div>
                </div>` : `<div class="coins-widget-free">✨ Привилегированная роль — монеты копятся, траты бесплатны</div>`}
            </div>
        `;
        _updateDailyBonusBtn();
    }

    /** Сброс при выходе из аккаунта */
    function reset() {
        _coins = 0; _diamonds = 0; _earnedToday = 0; _earnedTotalToday = 0;
        _dailyBonusClaimed = false; _initialized = false;
        _shown.coins = null; _shown.diamonds = null;
    }

    return {
        init,
        refresh,
        reset,
        setBalances,
        getBalance,
        getDiamonds,
        getEarnedToday,
        getEarnedTotalToday,
        isDailyBonusClaimed,
        earnListen,
        claimDailyBonus,
        checkAndSpend,
        getCost,
        renderProfileWidget,
    };
})();

// ══════════════════════════════════════════════════
//  Интеграция с EventBus: трек прослушан 30 сек → монетки
// ══════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
    if (typeof EventBus !== 'undefined') {
        EventBus.on(EventBus.EVENTS.TRACK_PLAYED, ({ trackId }) => {
            CoinsManager.earnListen(trackId);
        });
    }
});

// Инициализация при логине / смене пользователя
document.addEventListener('userLoggedIn', () => CoinsManager.init());
document.addEventListener('userLoggedOut', () => {
    CoinsManager.reset();
    const nb = document.getElementById('navbar-coins-count');
    if (nb) nb.textContent = '0';
    const pb = document.getElementById('profile-coins-count');
    if (pb) pb.textContent = '0';
    const nppC = document.getElementById('npp-coins-count');
    if (nppC) nppC.textContent = '0';
    const wrap = document.getElementById('navbar-coins-wrap');
    if (wrap) wrap.style.display = 'none';
    const nppD = document.getElementById('npp-diamonds-count');
    if (nppD) nppD.textContent = '0';
    const wrapD = document.getElementById('npp-diamonds-wrap');
    if (wrapD) wrapD.style.display = 'none';
});

/* ============================================================================
   Section: integration patches for profile, uploads and ratings
   ============================================================================ */

/**
 * coins-patch.js
 * Подключается ПОСЛЕДНИМ скриптом на странице.
 * Не требует изменений в main.js — перехватывает updateHeader через патч.
 */

(function() {
    // ── 1. Патч updateHeader — добавляем показ монеток ───────────────
    function patchUpdateHeader() {
        const orig = window.updateHeader;
        if (typeof orig !== 'function') return false;

        window.updateHeader = function() {
            orig.apply(this, arguments);

            const user = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
            const wrap = document.getElementById('navbar-coins-wrap');
            if (!wrap) return;

            if (user) {
                wrap.style.display = 'flex';
                if (typeof CoinsManager !== 'undefined') {
                    CoinsManager.init();
                }
                if (typeof ShopManager !== 'undefined' && !ShopManager.isLoaded()) {
                    ShopManager.init();
                }
            } else {
                wrap.style.display = 'none';
                const nb = document.getElementById('navbar-coins-count');
                if (nb) nb.textContent = '0';
            }
        };
        return true;
    }

    // ── 2. Патч initProfilePage — добавляем виджет монеток ───────────
    function patchInitProfilePage() {
        const orig = window.initProfilePage;
        if (typeof orig !== 'function') return false;

        window.initProfilePage = async function() {
            await orig.apply(this, arguments);
            if (typeof CoinsManager !== 'undefined') {
                await CoinsManager.refresh();
                CoinsManager.renderProfileWidget();
            }
            if (typeof ShopManager !== 'undefined') {
                if (!ShopManager.isLoaded()) await ShopManager.init();
                ShopManager.applyEquippedVisuals();
            }
        };
        return true;
    }

    // ── 3. Патч _saveTracksToDb — проверка монет перед загрузкой ─────
    function patchSaveTracksToDb() {
        const orig = window._saveTracksToDb;
        if (typeof orig !== 'function') return false;

        window._saveTracksToDb = async function(pending, uploadBtn, statusEl) {
            if (typeof CoinsManager !== 'undefined') {
                const trackCount = (pending.tracksRaw || []).length || 1;
                const reason = trackCount > 1 ? 'upload_album' : 'upload_track';
                const allowed = await CoinsManager.checkAndSpend(reason, { track_count: trackCount });
                if (!allowed) {
                    if (uploadBtn) uploadBtn.disabled = false;
                    if (statusEl) statusEl.textContent = '';
                    return;
                }
            }
            return orig.apply(this, arguments);
        };
        return true;
    }

    // ── 4. Патч handleRatingSubmit — проверка монет перед оценкой ────
    function patchHandleRatingSubmit() {
        const orig = window.handleRatingSubmit;
        if (typeof orig !== 'function') return false;

        window.handleRatingSubmit = async function() {
            if (typeof CoinsManager !== 'undefined' && window.selectedTrack) {
                const allowed = await CoinsManager.checkAndSpend('rate_track', {
                    ref_id: String(window.selectedTrack.id || window.selectedTrack.audio || '')
                });
                if (!allowed) return;
            }
            return orig.apply(this, arguments);
        };
        return true;
    }

    // ── 5. EventBus: монетки за прослушивание ────────────────────────
    function hookEventBus() {
        if (typeof EventBus === 'undefined') return false;
        EventBus.on(EventBus.EVENTS.TRACK_PLAYED, function(data) {
            if (typeof CoinsManager !== 'undefined' && data && data.trackId) {
                CoinsManager.earnListen(data.trackId);
            }
        });
        return true;
    }

    // ── 6. Применяем всё после загрузки DOM ─────────────────────────
    function applyPatches() {
        patchUpdateHeader();
        patchInitProfilePage();
        patchSaveTracksToDb();
        patchHandleRatingSubmit();
        hookEventBus();

        // Если пользователь уже залогинен при загрузке страницы
        const user = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
        if (user && typeof CoinsManager !== 'undefined') {
            CoinsManager.init().then(() => {
                const wrap = document.getElementById('navbar-coins-wrap');
                if (wrap) wrap.style.display = 'flex';
            });
        }
        if (user && typeof ShopManager !== 'undefined') {
            ShopManager.init();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', applyPatches);
    } else {
        // DOM уже готов — патчим сразу, но даём время main.js отработать
        setTimeout(applyPatches, 0);
    }
})();
