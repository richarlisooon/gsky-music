/* Fallback until the shared sound engine is initialized. */
window.GameSound = window.GameSound || { play: function () {}, toggle: function () {}, setMuted: function () {}, setVolume: function () {} };

/* ============================================================================
   Section: shared game sound effects
   ============================================================================ */

// ══════════════════════════════════════════════════════════════
// ЗВУКИ МИНИ-ИГР — синтезируются в браузере (Web Audio API), аудиофайлы не нужны.
// Использование из игр: GameSound.play('имя', { ...опции });
// Настройки (звук вкл/выкл и громкость) хранятся в localStorage и
// переключаются кнопкой 🔊 в углу страницы «Игры» (#mg-sound-ctl).
// Если этот файл не загрузился, в index.html стоит заглушка-пустышка,
// поэтому игры продолжают работать без звука.
// ══════════════════════════════════════════════════════════════
(function () {
    const KEY = 'mgSoundSettings';
    const settings = { muted: false, volume: 0.7 };
    try {
        const s = JSON.parse(localStorage.getItem(KEY) || 'null');
        if (s && typeof s === 'object') {
            if (typeof s.muted === 'boolean') settings.muted = s.muted;
            if (typeof s.volume === 'number') settings.volume = Math.min(1, Math.max(0, s.volume));
        }
    } catch (e) {}
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) {} };

    let ctx = null, master = null, noiseBuf = null;

    function ensure() {
        if (ctx) {
            if (ctx.state === 'suspended') ctx.resume().catch(() => {});
            return ctx;
        }
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try {
            ctx = new AC();
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.15;
            master = ctx.createGain();
            master.gain.value = settings.volume;
            master.connect(comp); comp.connect(ctx.destination);
            // секунда белого шума для ударных/взрывов
            noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
            const d = noiseBuf.getChannelData(0);
            for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        } catch (e) { ctx = null; return null; }
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        return ctx;
    }

    // ── Примитивы ────────────────────────────────────────────
    // Тон с огибающей. f → f2 — плавное изменение частоты.
    function tone(t0, o) {
        const f = o.f, f2 = o.f2 || f, dur = o.dur || 0.12, vol = o.vol == null ? 0.3 : o.vol;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = o.type || 'sine';
        const st = t0 + (o.delay || 0);
        osc.frequency.setValueAtTime(f, st);
        if (f2 !== f) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), st + dur);
        const atk = o.attack == null ? 0.004 : o.attack;
        g.gain.setValueAtTime(0.0001, st);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), st + atk);
        g.gain.exponentialRampToValueAtTime(0.0001, st + dur);
        let node = osc;
        if (o.lp) {
            const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = o.lp;
            osc.connect(lp); node = lp;
        }
        node.connect(g); g.connect(master);
        osc.start(st); osc.stop(st + dur + 0.05);
    }

    // Шум через фильтр. ff → ff2 — движение частоты фильтра.
    function noise(t0, o) {
        const dur = o.dur || 0.1, vol = o.vol == null ? 0.25 : o.vol;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf; src.loop = true;
        const flt = ctx.createBiquadFilter();
        flt.type = o.ftype || 'bandpass';
        const st = t0 + (o.delay || 0);
        flt.frequency.setValueAtTime(o.ff || 1000, st);
        if (o.ff2) flt.frequency.exponentialRampToValueAtTime(Math.max(20, o.ff2), st + dur);
        flt.Q.value = o.q == null ? 1 : o.q;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, st);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), st + (o.attack || 0.005));
        g.gain.exponentialRampToValueAtTime(0.0001, st + dur);
        src.connect(flt); flt.connect(g); g.connect(master);
        src.start(st, Math.random() * 0.5); src.stop(st + dur + 0.05);
    }

    // Ноты (Гц)
    const N = {
        C4: 261.63, D4: 293.66, E4: 329.63, G4: 392.0, A4: 440.0,
        C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880.0,
        C6: 1046.5, D6: 1174.66, E6: 1318.51, G6: 1567.98, A6: 1760.0, C7: 2093.0
    };
    const PENTA = [N.C5, N.D5, N.E5, N.G5, N.A5, N.C6, N.D6, N.E6, N.G6, N.A6, N.C7]; // для комбо

    // Арпеджио: массив частот с шагом
    function arp(t, freqs, step, o) {
        o = o || {};
        freqs.forEach((f, i) => tone(t, {
            f, dur: o.dur || 0.22, vol: o.vol == null ? 0.22 : o.vol, type: o.type || 'triangle',
            delay: i * step, lp: o.lp
        }));
    }

    // ── Библиотека звуков ────────────────────────────────────
    const S = {
        // — интерфейс —
        click:  t => tone(t, { f: 1100, f2: 900, dur: 0.05, vol: 0.3, type: 'triangle' }),
        select: t => tone(t, { f: 620, f2: 880, dur: 0.07, vol: 0.18, type: 'triangle' }),
        back:   t => tone(t, { f: 700, f2: 450, dur: 0.09, vol: 0.16, type: 'triangle' }),
        tick:   t => tone(t, { f: 1800, f2: 1500, dur: 0.02, vol: 0.07, type: 'square', lp: 4000 }),
        warn:   t => { tone(t, { f: 980, dur: 0.07, vol: 0.2, type: 'square', lp: 3000 }); },
        start:  t => arp(t, [N.G4, N.C5, N.E5], 0.08, { dur: 0.16, vol: 0.2 }),
        coin:   t => { tone(t, { f: 988, dur: 0.07, vol: 0.14, type: 'square', lp: 3500 }); tone(t, { f: 1319, dur: 0.22, vol: 0.14, type: 'square', lp: 3500, delay: 0.07 }); },

        // — ответы (угадайки) —
        correct: t => {
            tone(t, { f: N.E6, dur: 0.18, vol: 0.2 });
            tone(t, { f: N.A6, dur: 0.34, vol: 0.2, delay: 0.09 });
            tone(t, { f: N.A6 * 2, dur: 0.2, vol: 0.05, delay: 0.09 });
        },
        wrong: t => {
            tone(t, { f: 190, f2: 120, dur: 0.28, vol: 0.28, type: 'sawtooth', lp: 900 });
            tone(t, { f: 142, f2: 90, dur: 0.28, vol: 0.2, type: 'square', lp: 700 });
        },
        close: t => { tone(t, { f: N.E5, dur: 0.16, vol: 0.2 }); tone(t, { f: N.G5, dur: 0.22, vol: 0.2, delay: 0.1 }); },
        perfect: t => {
            arp(t, [N.C6, N.E6, N.G6, N.C7], 0.07, { dur: 0.3, vol: 0.2 });
            tone(t, { f: N.C7, dur: 0.6, vol: 0.1, delay: 0.28 });
        },

        // — конец партии —
        win: t => {
            arp(t, [N.C5, N.E5, N.G5, N.C6], 0.11, { dur: 0.28, vol: 0.24 });
            tone(t, { f: N.E6, dur: 0.7, vol: 0.18, delay: 0.46 });
            tone(t, { f: N.G6, dur: 0.7, vol: 0.14, delay: 0.46 });
        },
        record: t => {
            arp(t, [N.C5, N.E5, N.G5, N.C6, N.E6, N.G6], 0.085, { dur: 0.3, vol: 0.22 });
            tone(t, { f: N.C7, dur: 0.9, vol: 0.16, delay: 0.55 });
            for (let i = 0; i < 6; i++) tone(t, { f: 2600 + Math.random() * 2200, dur: 0.07, vol: 0.05, delay: 0.55 + i * 0.07 });
        },
        lose: t => {
            tone(t, { f: N.G4, dur: 0.3, vol: 0.24, type: 'triangle', lp: 1800 });
            tone(t, { f: 311.13, dur: 0.3, vol: 0.24, type: 'triangle', lp: 1800, delay: 0.24 });
            tone(t, { f: N.C4, dur: 0.7, vol: 0.26, type: 'triangle', lp: 1500, delay: 0.48 });
        },
        draw: t => { tone(t, { f: N.E5, dur: 0.22, vol: 0.2, type: 'triangle' }); tone(t, { f: N.E5 * 0.75, dur: 0.4, vol: 0.2, type: 'triangle', delay: 0.2 }); },
        gameover: t => {
            tone(t, { f: 440, f2: 110, dur: 0.7, vol: 0.24, type: 'triangle', lp: 1600 });
            tone(t, { f: 90, f2: 45, dur: 0.5, vol: 0.3, delay: 0.55 });
        },

        // — шахматы —
        move: t => {
            tone(t, { f: 210, f2: 110, dur: 0.07, vol: 0.35 });
            noise(t, { dur: 0.04, vol: 0.18, ff: 1800, q: 1.2 });
        },
        capture: t => {
            tone(t, { f: 180, f2: 70, dur: 0.12, vol: 0.4 });
            noise(t, { dur: 0.09, vol: 0.3, ff: 1400, q: 0.8 });
            tone(t, { f: 260, f2: 120, dur: 0.07, vol: 0.2, delay: 0.05 });
        },
        castle: t => { S.move(t); S.move(t + 0.11); },
        check: t => {
            S.move(t);
            tone(t, { f: 880, dur: 0.09, vol: 0.18, type: 'square', lp: 3000, delay: 0.09 });
            tone(t, { f: 1175, dur: 0.14, vol: 0.18, type: 'square', lp: 3000, delay: 0.18 });
        },
        promote: t => { S.move(t); arp(t + 0.08, [N.C5, N.E5, N.G5, N.C6], 0.06, { dur: 0.2, vol: 0.2 }); },

        // — сапёр —
        reveal: t => {
            tone(t, { f: 520 + Math.random() * 60, f2: 400, dur: 0.045, vol: 0.12, type: 'triangle' });
            noise(t, { dur: 0.025, vol: 0.05, ff: 3000, q: 0.8 });
        },
        flood: (t, o) => {
            const n = Math.min(10, 4 + Math.round(Math.sqrt(o && o.count || 8)));
            for (let i = 0; i < n; i++) tone(t, { f: 420 + i * 55, f2: 360 + i * 50, dur: 0.05, vol: 0.1, type: 'triangle', delay: i * 0.028 });
            noise(t, { dur: 0.22, vol: 0.06, ff: 1500, ff2: 4500, q: 0.7 });
        },
        flag:   t => { tone(t, { f: 520, dur: 0.06, vol: 0.18, type: 'triangle' }); tone(t, { f: 780, dur: 0.1, vol: 0.18, type: 'triangle', delay: 0.05 }); },
        unflag: t => { tone(t, { f: 700, dur: 0.06, vol: 0.14, type: 'triangle' }); tone(t, { f: 440, dur: 0.1, vol: 0.14, type: 'triangle', delay: 0.05 }); },
        shield: t => { tone(t, { f: N.E5, dur: 0.12, vol: 0.2 }); tone(t, { f: N.A5, dur: 0.3, vol: 0.2, delay: 0.08 }); },
        boom: t => {
            noise(t, { dur: 0.9, vol: 0.55, ftype: 'lowpass', ff: 2200, ff2: 60, q: 0.7, attack: 0.004 });
            tone(t, { f: 130, f2: 35, dur: 0.7, vol: 0.55 });
            noise(t, { dur: 0.12, vol: 0.3, ff: 5000, q: 0.6 });
        },

        // — три в ряд —
        swap: t => {
            noise(t, { dur: 0.09, vol: 0.1, ff: 500, ff2: 1600, q: 1.5 });
            tone(t, { f: 380, f2: 560, dur: 0.08, vol: 0.12, type: 'triangle' });
        },
        invalid: t => {
            tone(t, { f: 150, dur: 0.07, vol: 0.2, type: 'square', lp: 700 });
            tone(t, { f: 120, dur: 0.09, vol: 0.2, type: 'square', lp: 700, delay: 0.08 });
        },
        match: (t, o) => {
            const step = Math.max(1, (o && o.step) || 1);
            const f = PENTA[Math.min(PENTA.length - 1, step - 1 + ((o && o.big) ? 2 : 0))];
            tone(t, { f, dur: 0.16, vol: 0.2 });
            tone(t, { f: f * 2, dur: 0.1, vol: 0.06 });
            tone(t, { f: f * 1.5, dur: 0.18, vol: 0.12, delay: 0.05, type: 'triangle' });
            noise(t, { dur: 0.05, vol: 0.06, ff: 4000, q: 1 });
        },
        line: t => {
            tone(t, { f: 260, f2: 2000, dur: 0.22, vol: 0.18, type: 'sawtooth', lp: 3200 });
            noise(t, { dur: 0.22, vol: 0.12, ff: 800, ff2: 5000, q: 1.2 });
        },
        bomb: t => {
            noise(t, { dur: 0.4, vol: 0.4, ftype: 'lowpass', ff: 1800, ff2: 120, q: 0.7 });
            tone(t, { f: 160, f2: 50, dur: 0.35, vol: 0.4 });
        },
        rainbow: t => {
            const f = [N.C5, N.D5, N.E5, N.G5, N.A5, N.C6, N.D6, N.E6, N.G6, N.A6];
            f.forEach((x, i) => tone(t, { f: x, dur: 0.14, vol: 0.14, type: 'triangle', delay: i * 0.035 }));
        },
        spawn: t => { tone(t, { f: N.G5, f2: N.C6, dur: 0.12, vol: 0.16, type: 'triangle' }); tone(t, { f: N.E6, dur: 0.22, vol: 0.14, delay: 0.1 }); },

        // — block blast —
        pick: t => tone(t, { f: 560, f2: 760, dur: 0.05, vol: 0.14, type: 'triangle' }),
        place: t => {
            tone(t, { f: 240, f2: 120, dur: 0.08, vol: 0.34 });
            noise(t, { dur: 0.03, vol: 0.12, ff: 2200, q: 1 });
        },
        clear: (t, o) => {
            const lines = Math.max(1, (o && o.lines) || 1);
            const combo = Math.max(1, (o && o.combo) || 1);
            const base = Math.min(4, combo - 1);
            const n = Math.min(6, lines + 2);
            for (let i = 0; i < n; i++) {
                tone(t, { f: PENTA[Math.min(PENTA.length - 1, base + i)], dur: 0.2, vol: 0.2, type: 'triangle', delay: 0.04 + i * 0.055 });
            }
            noise(t, { dur: 0.3, vol: 0.14, ff: 700, ff2: 6000, q: 0.9 });
            if (lines >= 3) tone(t, { f: 110, f2: 55, dur: 0.3, vol: 0.3 });
        },
        wipe: t => {
            arp(t, [N.C5, N.E5, N.G5, N.C6, N.E6, N.G6, N.C7], 0.06, { dur: 0.3, vol: 0.2 });
            noise(t, { dur: 0.5, vol: 0.14, ff: 500, ff2: 7000, q: 0.8 });
        },

        // — колесо удачи (ежедневный бонус, js/coins.js) —
        wheel_open: t => {
            tone(t, { f: 520, f2: 780, dur: 0.1, vol: 0.16, type: 'triangle' });
            tone(t, { f: N.E6, dur: 0.25, vol: 0.1, delay: 0.08 });
        },
        // Раскрутка: свист шума вверх + растущий тон
        wheel_start: t => {
            noise(t, { dur: 0.6, vol: 0.2, ff: 300, ff2: 3200, q: 1.1, attack: 0.05 });
            tone(t, { f: 180, f2: 620, dur: 0.5, vol: 0.14, type: 'sawtooth', lp: 1800 });
        },
        // Щелчок стрелки о штырёк. p (0..1) — прогресс вращения: к концу щелчки ниже и громче
        wheel_tick: (t, o) => {
            const p = Math.min(1, Math.max(0, (o && o.p) || 0));
            tone(t, { f: 1700 - 700 * p + Math.random() * 120, f2: 900 - 300 * p, dur: 0.035, vol: 0.09 + 0.12 * p, type: 'triangle', lp: 5000 });
            noise(t, { dur: 0.018, vol: 0.05 + 0.06 * p, ff: 3000, q: 1.2 });
        },
        // Монеты: глухой «стоп» и россыпь звонких монет — чем больше сумма, тем длиннее
        wheel_coins: (t, o) => {
            const n = Math.min(7, 2 + Math.round(((o && o.amount) || 50) / 25));
            tone(t, { f: 150, f2: 70, dur: 0.12, vol: 0.3 });
            for (let i = 0; i < n; i++) {
                const f = i % 2 ? 1319 : 988;
                tone(t, { f, dur: 0.07, vol: 0.13, type: 'square', lp: 3500, delay: 0.08 + i * 0.07 });
                tone(t, { f: f * 2, dur: 0.12, vol: 0.05, delay: 0.08 + i * 0.07 });
            }
            tone(t, { f: N.C6, dur: 0.4, vol: 0.12, delay: 0.08 + n * 0.07 });
        },
        // Бриллиант: хрустальное арпеджио вверх и мерцание
        wheel_gem: t => {
            tone(t, { f: 150, f2: 70, dur: 0.12, vol: 0.3 });
            arp(t + 0.1, [N.E6, N.G6, N.C7, 2637, 3136], 0.08, { dur: 0.35, vol: 0.16 });
            tone(t, { f: N.C7, dur: 0.9, vol: 0.1, delay: 0.5 });
            for (let i = 0; i < 8; i++) tone(t, { f: 3000 + Math.random() * 2500, dur: 0.07, vol: 0.05, delay: 0.5 + i * 0.06 });
        },
        // Предмет: фанфара с аккордом и россыпью искр
        wheel_item: t => {
            tone(t, { f: 150, f2: 70, dur: 0.12, vol: 0.3 });
            arp(t + 0.1, [N.C5, N.E5, N.G5, N.C6, N.E6, N.G6], 0.09, { dur: 0.3, vol: 0.2 });
            [N.C5, N.E5, N.G5, N.C6].forEach(f => tone(t, { f, dur: 1.0, vol: 0.1, type: 'triangle', delay: 0.7 }));
            tone(t, { f: N.C7, dur: 1.1, vol: 0.1, delay: 0.7 });
            noise(t, { dur: 0.6, vol: 0.1, ff: 800, ff2: 7000, q: 0.8, delay: 0.1 });
            for (let i = 0; i < 10; i++) tone(t, { f: 2600 + Math.random() * 2600, dur: 0.07, vol: 0.05, delay: 0.7 + i * 0.07 });
        }
    };

    // Не даём одному и тому же звуку наслаиваться чаще, чем раз в ~25 мс
    const lastAt = {};

    function play(name, opts) {
        if (settings.muted || settings.volume <= 0) return;
        const fn = S[name];
        if (!fn) return;
        const now = performance.now();
        if (lastAt[name] && now - lastAt[name] < 25) return;
        lastAt[name] = now;
        try {
            if (!ensure()) return;
            fn(ctx.currentTime + 0.005, opts || {});
        } catch (e) { /* звук не должен ломать игру */ }
    }

    function setVolume(v) {
        settings.volume = Math.min(1, Math.max(0, +v || 0));
        if (master) master.gain.value = settings.volume;
        if (settings.volume > 0 && settings.muted) settings.muted = false;
        save(); refreshUi();
    }
    function setMuted(m) { settings.muted = !!m; save(); refreshUi(); if (!m) play('click'); }
    function toggle() { setMuted(!settings.muted); }

    // ── Кнопка 🔊 на странице «Игры» ─────────────────────────
    function icon(muted, vol) {
        if (muted || vol <= 0) {
            return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>';
        }
        return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>' +
            (vol > 0.45 ? '<path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>' : '') + '</svg>';
    }

    function refreshUi() {
        const btn = document.getElementById('mg-sound-btn');
        const rng = document.getElementById('mg-sound-vol');
        const box = document.getElementById('mg-sound-ctl');
        if (btn) {
            btn.innerHTML = icon(settings.muted, settings.volume);
            btn.setAttribute('aria-pressed', String(settings.muted));
            btn.title = settings.muted ? 'Включить звук' : 'Выключить звук';
        }
        if (rng) rng.value = String(Math.round(settings.volume * 100));
        if (box) box.classList.toggle('is-muted', settings.muted);
    }

    function buildUi() {
        const page = document.getElementById('minigames-page');
        if (!page || document.getElementById('mg-sound-ctl')) return;
        const box = document.createElement('div');
        box.id = 'mg-sound-ctl';
        box.className = 'mg-sound-ctl';
        box.innerHTML =
            '<input type="range" id="mg-sound-vol" min="0" max="100" step="5" aria-label="Громкость игр">' +
            '<button type="button" id="mg-sound-btn" class="mg-sound-btn"></button>';
        page.appendChild(box);
        box.querySelector('#mg-sound-btn').addEventListener('click', toggle);
        const rng = box.querySelector('#mg-sound-vol');
        rng.addEventListener('input', () => setVolume(rng.value / 100));
        rng.addEventListener('change', () => play('correct'));
        refreshUi();
    }

    // Браузер разрешает звук только после действия пользователя — «будим» контекст по первому клику
    ['pointerdown', 'keydown', 'touchstart'].forEach(ev =>
        window.addEventListener(ev, () => { if (!settings.muted) ensure(); }, { once: true, passive: true }));

    // Звуки меню: кнопки «назад», карточки игр и сложностей, кнопки итоговых экранов
    document.addEventListener('click', e => {
        const t = e.target;
        if (!t || !t.closest || !t.closest('#minigames-page')) return;
        if (t.closest('.mg-back-btn, .mg-back-home-btn')) play('back');
        else if (t.closest('.mg-game-card, .gt-diff-card, .gt-result-btn, .mg-play-again-btn, .mg-color-pill, .ms-tool-btn')) play('click');
    });

    window.GameSound = { play, toggle, setMuted, setVolume, get muted() { return settings.muted; }, get volume() { return settings.volume; } };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', buildUi);
    else buildUi();
})();
