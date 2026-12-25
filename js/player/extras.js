/* ============================================================================
   Section: document Picture-in-Picture player
   ============================================================================ */

/**
 * ============================================================
 *  G-SKY MUSIC — Document Picture-in-Picture (авто-режим)
 * ============================================================
 *
 *  ПОВЕДЕНИЕ:
 *   Когда пользователь уходит со вкладки (visibilitychange → hidden)
 *   и включена настройка "Мини-плеер в отдельном окне" — автоматически
 *   открывается PiP-окно. Когда возвращается — окно закрывается.
 *
 *   Если браузер не поддерживает Document PiP API (Яндекс, Safari, Firefox)
 *   — при первой попытке показываем уведомление "не поддерживается".
 *
 *  v2 — ПОЧЕМУ ОКНО БОЛЬШЕ НЕ «ЗАВИСАЕТ»:
 *   1. Источник данных — сами переменные плеера (currentTrackData, audioPlayer),
 *      а не DOM скрытой вкладки. В фоновой вкладке не работают rAF и анимации,
 *      а setCoverImage/updatePlayerUI завязаны на них — DOM «отставал».
 *      (Раньше window.currentTrackData вообще был undefined: переменная объявлена
 *      через let в config.js и не попадает в window.)
 *   2. Всё состояние окна живёт в объекте-сессии. Раньше pagehide СТАРОГО окна
 *      (закрытого при возврате на вкладку) прилетал уже после открытия НОВОГО
 *      и обнулял глобальный pipWindow, снимал все слушатели и наблюдатели —
 *      окно оставалось на экране, но никем не обновлялось.
 *   3. Ползунок перемотки: после клика input оставался в фокусе, и код
 *      перестал двигать его значение. Теперь используется флаг перетаскивания.
 *   4. Периодическое обновление (heartbeat) в самом PiP-окне + watchdog
 *      в основном окне, который чистит сессию, если окно закрыли.
 *   5. Защита от двойного открытия (visibilitychange + Media Session handler
 *      срабатывают почти одновременно).
 *
 *  НАСТРОЙКИ:
 *   Тумблер вставляется в секцию "Интерфейс" на странице настроек.
 *   Значение сохраняется в localStorage['pip_enabled'].
 *
 *  ПОДКЛЮЧЕНИЕ:
 *     <script src="js/player-pip.js"></script>
 *  (после player-core.js, player-ui.js, player-controls.js,
 *   event-bus.js, settings-page.js)
 * ============================================================
 */

(function () {
    'use strict';

    const API_AVAILABLE = 'documentPictureInPicture' in window;
    const IS_YANDEX = /YaBrowser/i.test(navigator.userAgent);
    const IS_FIREFOX = /Firefox/i.test(navigator.userAgent);
    const STORAGE_KEY = 'pip_enabled';

    const PIP_WIDTH = 440;
    const PIP_HEIGHT = 152;
    const HEARTBEAT_MS = 400;

    let pipWindow = null;   // алиас session.win — используется кодом ниже по файлу
    let session = null;     // активная сессия PiP-окна
    let opening = null;     // Promise текущего открытия (защита от двойного вызова)
    let noSupportShown = false;

    // ============================================================
    // НАСТРОЙКА (localStorage)
    // ============================================================

    function isEnabled() {
        // По умолчанию ВЫКЛЮЧЕНО — пользователь включает явно
        return localStorage.getItem(STORAGE_KEY) === 'true';
    }

    function setEnabled(value) {
        localStorage.setItem(STORAGE_KEY, value ? 'true' : 'false');
    }

    // ============================================================
    // РАЗМЕТКА МИНИ-ПЛЕЕРА
    // ============================================================

    function buildMiniPlayerHTML() {
        return `
<div class="pip-root" id="pip-root">
    <div class="pip-bg" id="pip-bg"></div>
    <div class="pip-shade"></div>

    <div class="pip-brand">
        <span class="pip-eq"><i></i><i></i><i></i><i></i></span>
        <span>G-SKY MUSIC</span>
    </div>

    <div class="pip-cover" id="pip-cover"></div>

    <div class="pip-info">
        <div class="pip-text" id="pip-text">
            <div class="pip-title pip-marquee" id="pip-title-wrap"><span id="pip-title">Выберите трек</span></div>
            <div class="pip-artist pip-marquee" id="pip-artist-wrap"><span id="pip-artist">—</span></div>
        </div>

        <div class="pip-progress-row">
            <span class="pip-time" id="pip-current">0:00</span>
            <div class="pip-seek" id="pip-seek">
                <div class="pip-seek-bg"></div>
                <div class="pip-seek-fill" id="pip-progress-fill"></div>
                <div class="pip-seek-thumb" id="pip-thumb"></div>
                <input type="range" id="pip-progress" class="pip-seek-input" min="0" max="1000" step="1" value="0" aria-label="Перемотка">
            </div>
            <span class="pip-time pip-time-right" id="pip-duration">0:00</span>
        </div>

        <div class="pip-controls">
            <button class="pip-btn pip-btn-small" id="pip-prev" title="Предыдущий" aria-label="Предыдущий">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z"/></svg>
            </button>
            <button class="pip-btn pip-btn-play" id="pip-play" title="Играть / Пауза" aria-label="Играть / Пауза">
                <svg class="pip-icon-play" width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><path d="M8 6.82v10.36c0 .79.87 1.27 1.54.84l8.14-5.18c.62-.39.62-1.29 0-1.69L9.54 5.98C8.87 5.55 8 6.03 8 6.82z"/></svg>
                <svg class="pip-icon-pause" width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><path d="M8 7c0-.55.45-1 1-1s1 .45 1 1v10c0 .55-.45 1-1 1s-1-.45-1-1V7zm7-1c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1s1-.45 1-1V7c0-.55-.45-1-1-1z"/></svg>
            </button>
            <button class="pip-btn pip-btn-small" id="pip-next" title="Следующий" aria-label="Следующий">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/></svg>
            </button>
            <span class="pip-spacer"></span>
            <button class="pip-btn pip-btn-small pip-btn-fav" id="pip-fav" title="В избранное" aria-label="В избранное" aria-pressed="false">
                <svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M12 20.5s-7.6-4.7-9.5-9.6C1.1 7.3 3.2 3.8 6.8 3.8c2 0 3.5 1 5.2 3 1.7-2 3.2-3 5.2-3 3.6 0 5.7 3.5 4.3 7.1-1.9 4.9-9.5 9.6-9.5 9.6z"/></svg>
            </button>
        </div>
    </div>
</div>`;
    }

    function buildMiniPlayerCSS(accentColor) {
        return `
:root{
 --pip-accent:${accentColor || '#00ff9d'};
 --pip-text:#fff;
 --pip-muted:rgba(255,255,255,.62);
 --font-primary:'Widock',system-ui,'Segoe UI',Roboto,sans-serif;
}
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
html,body{
 width:100%;height:100%;overflow:hidden;background:#07090d;color:var(--pip-text);
 font-family:var(--font-primary);
 user-select:none;-webkit-user-select:none;
}
button{font:inherit;color:inherit}

.pip-root{
 position:relative;width:100%;height:100%;overflow:hidden;isolation:isolate;
 display:flex;align-items:center;gap:14px;padding:14px 16px;
}

/* ── фон: размытая обложка + затемнение + акцентный блик ── */
.pip-bg{
 position:absolute;inset:-40px;z-index:-3;
 background:#10141b center/cover no-repeat;
 filter:blur(34px) saturate(1.6);transform:scale(1.2);opacity:.8;
}
.pip-bg.fade-in{animation:pip-bg-in .8s ease}
.pip-shade{
 position:absolute;inset:0;z-index:-2;
 background:
  radial-gradient(120% 100% at 100% 0%,color-mix(in srgb,var(--pip-accent) 26%,transparent),transparent 62%),
  linear-gradient(135deg,rgba(6,8,12,.50),rgba(6,8,12,.80));
}
@keyframes pip-bg-in{from{opacity:0}}

/* ── бренд + эквалайзер ── */
.pip-brand{
 position:absolute;top:9px;right:13px;display:flex;align-items:center;gap:7px;
 font-size:9px;letter-spacing:.2em;color:rgba(255,255,255,.4);pointer-events:none;
}
.pip-eq{display:flex;align-items:flex-end;gap:2px;height:10px}
.pip-eq i{
 display:block;width:2px;height:3px;border-radius:2px;background:var(--pip-accent);
 animation:pip-eq .9s ease-in-out infinite;animation-play-state:paused;
}
.pip-eq i:nth-child(2){animation-delay:-.35s}
.pip-eq i:nth-child(3){animation-delay:-.7s}
.pip-eq i:nth-child(4){animation-delay:-.15s}
.is-playing .pip-eq i{animation-play-state:running}
@keyframes pip-eq{0%,100%{height:3px}50%{height:10px}}

/* ── обложка ── */
.pip-cover{
 height:min(116px,100%);aspect-ratio:1/1;flex-shrink:0;border-radius:16px;
 background:#1a1f29 center/cover no-repeat;
 border:1px solid rgba(255,255,255,.10);
 box-shadow:0 10px 30px rgba(0,0,0,.5);
 transform:scale(.95);
 transition:transform .45s cubic-bezier(.2,.8,.2,1),box-shadow .45s ease;
}
.is-playing .pip-cover{
 transform:scale(1);
 box-shadow:0 12px 36px rgba(0,0,0,.55),0 0 30px color-mix(in srgb,var(--pip-accent) 32%,transparent);
}
.pip-cover.fade-in{animation:pip-cover-in .55s cubic-bezier(.2,.8,.2,1)}
@keyframes pip-cover-in{from{opacity:0;filter:blur(6px)}}

/* ── текст ── */
.pip-info{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:7px}
.pip-text{display:flex;flex-direction:column;gap:3px;min-width:0}
.swap .pip-text{animation:pip-text-in .5s cubic-bezier(.2,.8,.2,1)}
@keyframes pip-text-in{from{opacity:0;transform:translateY(8px)}}
.pip-title{font-size:17px;font-weight:700;line-height:1.25}
.pip-artist{font-size:12.5px;color:var(--pip-muted);line-height:1.25}
.pip-marquee{overflow:hidden;white-space:nowrap}
.pip-marquee>span{display:inline-block;will-change:transform}
.pip-marquee.scrolling>span{animation:pip-scroll var(--dur,8s) ease-in-out infinite alternate}
@keyframes pip-scroll{0%,14%{transform:translateX(0)}86%,100%{transform:translateX(var(--shift,0))}}

/* ── прогресс ── */
.pip-progress-row{display:flex;align-items:center;gap:9px}
.pip-time{font-size:10.5px;color:var(--pip-muted);min-width:30px;font-variant-numeric:tabular-nums}
.pip-time-right{text-align:right}
.pip-seek{position:relative;flex:1;height:16px;display:flex;align-items:center;cursor:pointer}
.pip-seek-bg,.pip-seek-fill{position:absolute;left:0;height:4px;border-radius:999px;transition:height .15s ease}
.pip-seek-bg{right:0;background:rgba(255,255,255,.16)}
.pip-seek-fill{
 width:0;background:linear-gradient(90deg,var(--pip-accent),#fff);
 box-shadow:0 0 10px color-mix(in srgb,var(--pip-accent) 70%,transparent);
}
.pip-seek-thumb{
 position:absolute;left:0;top:50%;width:11px;height:11px;border-radius:50%;background:#fff;
 transform:translate(-50%,-50%) scale(0);transition:transform .15s ease;
 box-shadow:0 0 8px rgba(0,0,0,.5);pointer-events:none;
}
.pip-seek:hover .pip-seek-bg,.pip-seek:hover .pip-seek-fill,
.pip-seek.dragging .pip-seek-bg,.pip-seek.dragging .pip-seek-fill{height:6px}
.pip-seek:hover .pip-seek-thumb,.pip-seek.dragging .pip-seek-thumb{transform:translate(-50%,-50%) scale(1)}
.pip-seek-input{position:absolute;left:0;right:0;top:-4px;bottom:-4px;width:100%;height:calc(100% + 8px);opacity:0;cursor:pointer;margin:0}

/* ── кнопки ── */
.pip-controls{display:flex;align-items:center;gap:8px}
.pip-spacer{flex:1}
.pip-btn{
 display:grid;place-items:center;border:0;cursor:pointer;
 background:rgba(255,255,255,.09);
 transition:transform .15s ease,background .15s ease,color .15s ease;
}
.pip-btn:hover{background:rgba(255,255,255,.17);transform:translateY(-1px)}
.pip-btn:active{transform:scale(.92)}
.pip-btn:focus-visible,.pip-seek-input:focus-visible+*{outline:2px solid var(--pip-accent);outline-offset:2px}
.pip-btn-small{width:36px;height:36px;border-radius:12px}
.pip-btn-play{
 position:relative;width:50px;height:50px;border-radius:50%;
 background:var(--pip-accent);color:#05100b;
 box-shadow:0 6px 22px color-mix(in srgb,var(--pip-accent) 50%,transparent);
}
.pip-btn-play:hover{background:var(--pip-accent);filter:brightness(1.1)}
.pip-btn-play::after{
 content:'';position:absolute;inset:0;border-radius:50%;
 border:2px solid var(--pip-accent);opacity:0;pointer-events:none;
}
.is-playing .pip-btn-play::after{animation:pip-ring 2.2s ease-out infinite}
@keyframes pip-ring{0%{transform:scale(1);opacity:.55}100%{transform:scale(1.55);opacity:0}}
.pip-icon-pause{display:none}
.is-playing .pip-icon-play{display:none}
.is-playing .pip-icon-pause{display:block}
.pip-btn-fav svg{fill:none;transition:fill .2s ease}
.pip-btn-fav.active{color:var(--pip-accent)}
.pip-btn-fav.active svg{fill:currentColor;filter:drop-shadow(0 0 6px var(--pip-accent))}
.pip-btn-fav.pop svg{animation:pip-pop .42s ease}
@keyframes pip-pop{40%{transform:scale(1.4)}}

/* ── адаптивность: окно можно растягивать ── */
@media (max-height:125px){.pip-brand{display:none}.pip-info{gap:4px}}
@media (max-width:360px){.pip-cover{display:none}}
@media (max-aspect-ratio:1/1){
 .pip-root{flex-direction:column;justify-content:center;gap:14px;padding:20px 18px;text-align:center}
 .pip-cover{height:auto;width:min(58%,220px)}
 .pip-info{flex:0 0 auto;width:100%}
 .pip-controls{justify-content:center}
 .pip-spacer{display:none}
}
`;
    }

    // ============================================================
    // УТИЛИТЫ
    // ============================================================

    function fmtTime(sec) {
        if (!isFinite(sec) || sec < 0) return '0:00';
        const m = Math.floor(sec / 60);
        const s = Math.floor(sec % 60);
        return `${m}:${s.toString().padStart(2, '0')}`;
    }

    function getAccentColor() {
        try {
            const cs = getComputedStyle(document.documentElement);
            const val = (cs.getPropertyValue('--accent-primary') ||
                         cs.getPropertyValue('--accent') ||
                         localStorage.getItem('accentColor') || '').trim();
            if (val && (!window.CSS || CSS.supports('color', val))) return val;
        } catch (e) {}
        return '#00ff9d';
    }

    function notify(title, message, type) {
        if (typeof showPlayNotification === 'function') {
            showPlayNotification(title, message, type || 'warning');
        } else {
            alert(title + '\n' + message);
        }
    }

    function absUrl(u) {
        try { return new URL(u, document.baseURI).href; } catch (e) { return u; }
    }

    // PiP-окно — отдельный документ: @font-face основной страницы туда НЕ попадает.
    // Копируем правило шрифта Widock, превращая относительные url() в абсолютные
    // (относительно файла стилей, в котором правило объявлено).
    function getFontFaceCSS() {
        const out = [];
        try {
            for (const sheet of document.styleSheets) {
                let rules;
                try { rules = sheet.cssRules; } catch (e) { continue; } // чужой origin
                for (const r of rules) {
                    if (r.type !== CSSRule.FONT_FACE_RULE) continue;
                    const fam = (r.style.getPropertyValue('font-family') || '').replace(/["']/g, '').trim();
                    if (fam !== 'Widock') continue;
                    const base = sheet.href || document.baseURI;
                    const src = r.style.getPropertyValue('src')
                        .replace(/url\((["']?)([^"')]+)\1\)/g, (m, q, u) => {
                            try { return `url("${new URL(u, base).href}")`; } catch (e) { return m; }
                        });
                    out.push(`@font-face{font-family:'Widock';src:${src};font-weight:${r.style.getPropertyValue('font-weight') || 'normal'};font-display:swap}`);
                }
            }
        } catch (e) {}
        if (!out.length) {
            out.push(`@font-face{font-family:'Widock';src:url("${absUrl('fonts/Widock-TRIAL-Bold.ttf')}") format('truetype');font-display:swap}`);
        }
        return out.join('\n');
    }

    // ============================================================
    // ЧТЕНИЕ СОСТОЯНИЯ ПЛЕЕРА
    // ============================================================
    // currentTrackData объявлен через `let` (config.js) → это глобальная
    // лексическая переменная, в window её НЕТ. Читаем по имени.

    function mainTrack() {
        return (typeof currentTrackData !== 'undefined' && currentTrackData) ? currentTrackData : null;
    }

    function readSnapshot() {
        const t = mainTrack();
        const titleEl = document.getElementById('now-playing-title');
        const artistEl = document.getElementById('now-playing-artist');

        const title = (t && (t.trackTitle || t.title)) ||
                      (titleEl && titleEl.textContent.trim()) || 'Без названия';

        // В DOM артист может содержать "feat." — берём его, только если он
        // относится к текущему треку (а не остался от предыдущего).
        let artist = (t && t.artist) || '';
        const domArtist = artistEl ? artistEl.textContent.replace(/\s+/g, ' ').trim() : '';
        if (domArtist && (!artist || domArtist.startsWith(artist))) artist = domArtist;
        if (!artist) artist = '—';

        let cover = (t && t.cover) || '';
        if (!cover) {
            const bg = (document.getElementById('now-playing-cover') || {}).style?.backgroundImage || '';
            const m = bg.match(/url\(["']?([^"')]+)["']?\)/);
            if (m) cover = m[1];
        }

        const dur = audioPlayer.duration;
        return {
            key: (t && t.trackId != null) ? 'id:' + t.trackId : 'src:' + (audioPlayer.currentSrc || audioPlayer.src || ''),
            trackId: t && t.trackId != null ? t.trackId : null,
            title,
            artist,
            cover: cover ? absUrl(cover) : '',
            playing: !audioPlayer.paused && !audioPlayer.ended,
            cur: audioPlayer.currentTime || 0,
            dur: isFinite(dur) && dur > 0 ? dur : 0
        };
    }

    // ============================================================
    // ОТРИСОВКА (всё через сессию — никаких глобальных ссылок на окно)
    // ============================================================

    function retrigger(el, cls, ms) {
        if (!el) return;
        el.classList.remove(cls);
        void el.offsetWidth; // перезапуск CSS-анимации
        el.classList.add(cls);
        if (ms) setTimeout(() => { try { el.classList.remove(cls); } catch (e) {} }, ms);
    }

    // Бегущая строка, только если текст не влезает.
    function measureMarquee(wrap) {
        if (!wrap) return;
        wrap.classList.remove('scrolling');
        const span = wrap.firstElementChild;
        if (!span) return;
        const over = span.scrollWidth - wrap.clientWidth;
        if (over > 2) {
            wrap.style.setProperty('--shift', (-over) + 'px');
            wrap.style.setProperty('--dur', (Math.max(over / 26, 1.5) * 2 + 3).toFixed(1) + 's');
            wrap.classList.add('scrolling');
        }
    }

    function setMarqueeText(s, wrapEl, spanEl, text) {
        spanEl.textContent = text;
        wrapEl.classList.remove('scrolling');
        // измеряем после перерисовки, иначе scrollWidth ещё старый
        s.win.requestAnimationFrame(() => { if (s.alive()) measureMarquee(wrapEl); });
    }

    // Локальный набор избранного: ответ «лайкнут ли трек» берём из памяти МГНОВЕННО,
    // а сервер используем только для фоновой сверки. Раньше на каждой смене трека
    // ждали ответ check_favorite.php — отсюда и задержка около секунды.
    const favState = { ids: new Set(), loaded: false, loading: null };

    function seedFavFromGlobal() {
        // глобальный `let favorites` (config.js) — доступен по имени, но не через window
        try {
            if (typeof favorites !== 'undefined' && Array.isArray(favorites)) {
                favorites.forEach(f => {
                    const id = f && (f.id != null ? f.id : f.trackId);
                    if (id != null) favState.ids.add(String(id));
                });
            }
        } catch (e) {}
    }

    function loadFavSet() {
        if (favState.loaded) return Promise.resolve();
        if (favState.loading) return favState.loading;
        let user = null;
        try { user = typeof getCurrentUser === 'function' ? getCurrentUser() : null; } catch (e) {}
        if (!user) return Promise.resolve();
        favState.loading = fetch(`../api/get_favorites.php?user_id=${user.id}`)
            .then(r => r.json())
            .then(data => {
                if (data && data.success && Array.isArray(data.favoriteIds)) {
                    favState.ids = new Set(data.favoriteIds.map(String));
                    favState.loaded = true;
                }
            })
            .catch(() => {})
            .then(() => { favState.loading = null; });
        return favState.loading;
    }

    function markFav(trackId, on) {
        if (trackId == null) return;
        const id = String(trackId);
        if (on) favState.ids.add(id); else favState.ids.delete(id);
    }

    function setFav(s, on) {
        s.els.fav.classList.toggle('active', !!on);
        s.els.fav.setAttribute('aria-pressed', on ? 'true' : 'false');
    }

    function copyFavFromMain(s) {
        const mainFav = document.getElementById('favoriteButton');
        if (mainFav) setFav(s, mainFav.classList.contains('active'));
    }

    // Статус лайка берём с сервера для КОНКРЕТНОГО трека: кнопка #favoriteButton
    // на сайте обновляется с задержкой и в момент смены трека ещё хранит состояние
    // предыдущего. Токен защищает от «запоздавшего» ответа по уже сменившемуся треку.
    function syncFavorite(s, trackId) {
        if (!s.alive()) return;
        if (!trackId) {
            copyFavFromMain(s);
            return;
        }
        // 1. Мгновенно — из локального набора (без сети).
        setFav(s, favState.ids.has(String(trackId)));

        // 2. Фоновая сверка с сервером; обновляет набор и кнопку, только если ответ расходится.
        if (typeof checkFavoriteStatus !== 'function') return;
        const token = ++s.favToken;
        checkFavoriteStatus(trackId).then(data => {
            if (!s.alive() || token !== s.favToken) return;
            if (data) {
                markFav(trackId, !!data.isFavorite);
                setFav(s, !!data.isFavorite);
            } else if (!favState.loaded) {
                copyFavFromMain(s); // не залогинен / ошибка и набор не загружен — как на сайте
            }
        }).catch(() => {});
    }

    function setCover(s, url) {
        const token = ++s.coverToken;
        const apply = (u) => {
            if (!s.alive() || token !== s.coverToken) return;
            const css = u ? `url("${u.replace(/"/g, '%22')}")` : 'none';
            s.els.cover.style.backgroundImage = css;
            s.els.bg.style.backgroundImage = css;
            retrigger(s.els.cover, 'fade-in', 700);
            retrigger(s.els.bg, 'fade-in', 900);
        };
        if (!url) { apply(''); return; }
        // Сначала грузим в основном окне (браузер положит в кеш) — и только потом меняем,
        // чтобы не показывать пустую обложку между треками.
        const img = new Image();
        img.onload = () => apply(url);
        img.onerror = () => apply('');
        img.src = url;
    }

    function renderProgress(s) {
        if (!s.alive()) return;
        const cur = audioPlayer.currentTime || 0;
        const d = audioPlayer.duration;
        const dur = isFinite(d) && d > 0 ? d : 0;
        const L = s.last;

        const curTxt = fmtTime(s.dragging ? (parseFloat(s.els.input.value) / 1000) * dur : cur);
        const durTxt = fmtTime(dur);
        if (curTxt !== L.curTxt) { s.els.cur.textContent = curTxt; L.curTxt = curTxt; }
        if (durTxt !== L.durTxt) { s.els.dur.textContent = durTxt; L.durTxt = durTxt; }

        if (s.dragging) return; // пока тянут ползунок — не перебиваем

        const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
        if (Math.abs(pct - L.pct) > 0.03 || L.pct < 0) {
            L.pct = pct;
            const p = pct.toFixed(2) + '%';
            s.els.fill.style.width = p;
            s.els.thumb.style.left = p;
            s.els.input.value = String(Math.round(pct * 10));
        }
    }

    function render(s, force) {
        if (!s.alive()) return;
        const snap = readSnapshot();
        const L = s.last;

        if (snap.key !== L.key) {
            const first = L.key === null;
            L.key = snap.key;
            if (!first) retrigger(s.els.root, 'swap', 650);
            L.pct = -1;
            syncFavorite(s, snap.trackId);
            MusicAwards.mark(s.els.cover, 'track', snap.trackId);
        }
        if (force || snap.title !== L.title) {
            L.title = snap.title;
            setMarqueeText(s, s.els.titleWrap, s.els.title, snap.title);
        }
        if (force || snap.artist !== L.artist) {
            L.artist = snap.artist;
            setMarqueeText(s, s.els.artistWrap, s.els.artist, snap.artist);
            window.NickColors?.decorate(s.els.artist);
        }
        if (force || snap.cover !== L.cover) {
            L.cover = snap.cover;
            setCover(s, snap.cover);
        }
        if (force || snap.playing !== L.playing) {
            L.playing = snap.playing;
            s.els.root.classList.toggle('is-playing', snap.playing);
        }
        renderProgress(s);
    }

    // ============================================================
    // СЕССИЯ PiP-ОКНА
    // ============================================================

    function disposeSession(s) {
        if (!s || s.disposed) return;
        s.disposed = true;
        s.cleanups.forEach(fn => { try { fn(); } catch (e) {} });
        s.cleanups.length = 0;
        // Глобальные ссылки сбрасываем ТОЛЬКО если они ещё указывают на эту сессию.
        // Иначе pagehide старого окна затирал бы уже открытое новое.
        if (session === s) {
            session = null;
            pipWindow = null;
        }
        updateFirefoxPipButton();
    }

    function createSession(win) {
        const doc = win.document;
        const $ = (id) => doc.getElementById(id);
        const s = {
            win,
            doc,
            disposed: false,
            cleanups: [],
            dragging: false,
            favToken: 0,
            coverToken: 0,
            last: { key: null, title: null, artist: null, cover: null, playing: null, curTxt: null, durTxt: null, pct: -1 },
            els: {
                root: $('pip-root'),
                bg: $('pip-bg'),
                cover: $('pip-cover'),
                titleWrap: $('pip-title-wrap'),
                title: $('pip-title'),
                artistWrap: $('pip-artist-wrap'),
                artist: $('pip-artist'),
                cur: $('pip-current'),
                dur: $('pip-duration'),
                fill: $('pip-progress-fill'),
                thumb: $('pip-thumb'),
                input: $('pip-progress'),
                seek: $('pip-seek'),
                play: $('pip-play'),
                prev: $('pip-prev'),
                next: $('pip-next'),
                fav: $('pip-fav')
            },
            alive() { return !this.disposed && !this.win.closed; }
        };
        return s;
    }

    function attachHandlers(s) {
        const { els, win, doc } = s;
        const on = (target, ev, fn, opts) => {
            target.addEventListener(ev, fn, opts);
            s.cleanups.push(() => { try { target.removeEventListener(ev, fn, opts); } catch (e) {} });
        };

        // ── кнопки ──
        on(els.play, 'click', () => {
            if (typeof handlePlayClick === 'function') handlePlayClick();
            else if (audioPlayer.paused) audioPlayer.play().catch(() => {});
            else audioPlayer.pause();
            // не ждём событий — мгновенная реакция интерфейса
            setTimeout(() => render(s), 30);
        });
        on(els.next, 'click', () => {
            if (typeof handleNextClick === 'function') handleNextClick();
            setTimeout(() => render(s), 120);
        });
        on(els.prev, 'click', () => {
            if (typeof handlePrevClick === 'function') handlePrevClick();
            setTimeout(() => render(s), 120);
        });
        on(els.fav, 'click', () => {
            // оптимистичное переключение + анимация, потом сверяемся с сервером
            setFav(s, !els.fav.classList.contains('active'));
            retrigger(els.fav, 'pop', 450);
            let p;
            try { if (typeof handleFavoriteClick === 'function') p = handleFavoriteClick(); } catch (e) {}
            Promise.resolve(p).catch(() => {}).then(() => {
                const t = mainTrack();
                syncFavorite(s, t ? t.trackId : null);
            });
        });

        // ── перемотка ──
        // ВАЖНО: порядок событий у ползунка — input → pointerup → change.
        // Раньше pointerup сбрасывал ползунок на текущую позицию трека ДО того, как
        // change успевал прочитать значение — перемотка «откатывалась» сама.
        // Теперь позиция применяется сразу в input (как scrub), а change — только добивка.
        const seekToInput = () => {
            const d = audioPlayer.duration;
            const v = parseFloat(els.input.value);
            if (isFinite(d) && d > 0 && !isNaN(v)) {
                audioPlayer.currentTime = Math.min(d - 0.05, (v / 1000) * d);
            }
        };
        const stopDrag = () => {
            if (!s.dragging) return;
            s.dragging = false;
            els.seek.classList.remove('dragging');
            s.last.pct = -1;
            renderProgress(s);
        };
        on(els.input, 'pointerdown', () => { s.dragging = true; els.seek.classList.add('dragging'); });
        on(els.input, 'input', () => {
            s.dragging = true; // на случай управления с клавиатуры
            const pct = parseFloat(els.input.value) / 10;
            els.fill.style.width = pct + '%';
            els.thumb.style.left = pct + '%';
            seekToInput();
            renderProgress(s);
        });
        on(els.input, 'change', () => {
            seekToInput();
            stopDrag();
            // Убираем фокус: иначе пробел/стрелки продолжат крутить ползунок.
            try { els.input.blur(); } catch (e) {}
        });
        on(doc, 'pointerup', stopDrag);
        on(doc, 'pointercancel', stopDrag);
        on(els.input, 'blur', stopDrag);

        // ── клавиатура: пробел — пауза, ←/→ — ±5 сек ──
        on(doc, 'keydown', (e) => {
            const tag = e.target && e.target.tagName;
            if (tag === 'BUTTON' || tag === 'INPUT') return;
            if (e.code === 'Space') {
                e.preventDefault();
                els.play.click();
            } else if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
                e.preventDefault();
                const d = audioPlayer.duration || 0;
                const delta = e.code === 'ArrowRight' ? 5 : -5;
                audioPlayer.currentTime = Math.max(0, Math.min(d || Infinity, audioPlayer.currentTime + delta));
                renderProgress(s);
            }
        });

        // ── ресайз окна: перемерить бегущие строки ──
        on(win, 'resize', () => {
            if (!s.alive()) return;
            measureMarquee(els.titleWrap);
            measureMarquee(els.artistWrap);
        });
    }

    function attachSources(s) {
        const on = (target, ev, fn) => {
            target.addEventListener(ev, fn);
            s.cleanups.push(() => { try { target.removeEventListener(ev, fn); } catch (e) {} });
        };

        // 1. События audio
        const full = () => render(s);
        ['play', 'pause', 'playing', 'ended', 'emptied', 'loadstart',
         'loadedmetadata', 'durationchange', 'seeked'].forEach(ev => on(audioPlayer, ev, full));
        on(audioPlayer, 'timeupdate', () => renderProgress(s));

        // 2. Шина событий сайта
        if (typeof EventBus !== 'undefined' && EventBus.on && EventBus.EVENTS) {
            const onTrack = () => render(s);
            const onFav = (payload) => {
                if (payload && payload.trackId != null && typeof payload.isFavorite === 'boolean') {
                    markFav(payload.trackId, payload.isFavorite);
                }
                const t = mainTrack();
                if (!t) return;
                // тут сервер уже сказал правду — просто отражаем набор, без лишнего запроса
                if (payload && payload.trackId != null && String(payload.trackId) === String(t.trackId)) {
                    setFav(s, favState.ids.has(String(t.trackId)));
                } else {
                    syncFavorite(s, t.trackId);
                }
            };
            EventBus.on(EventBus.EVENTS.TRACK_PLAYED, onTrack);
            EventBus.on(EventBus.EVENTS.FAVORITE_CHANGED, onFav);
            s.cleanups.push(() => {
                if (EventBus.off) {
                    EventBus.off(EventBus.EVENTS.TRACK_PLAYED, onTrack);
                    EventBus.off(EventBus.EVENTS.FAVORITE_CHANGED, onFav);
                }
            });
        }

        // 3. Наблюдатель за DOM основного плеера — мгновенная реакция на смену трека
        //    (дополнение, а не единственный источник, как раньше).
        const watched = ['now-playing-title', 'now-playing-artist', 'now-playing-cover']
            .map(id => document.getElementById(id)).filter(Boolean);
        const favBtn = document.getElementById('favoriteButton');
        if (watched.length || favBtn) {
            const mo = new MutationObserver((records) => {
                if (!s.alive()) return;
                render(s);
                if (favBtn && records.some(r => r.target === favBtn)) {
                    const t = mainTrack();
                    if (t) setFav(s, favBtn.classList.contains('active') &&
                        String(favBtn.getAttribute('data-track-id') || t.trackId) === String(t.trackId));
                }
            });
            watched.forEach(el => mo.observe(el, {
                characterData: true, childList: true, subtree: true,
                attributes: true, attributeFilter: ['style']
            }));
            if (favBtn) mo.observe(favBtn, { attributes: true, attributeFilter: ['class'] });
            s.cleanups.push(() => mo.disconnect());
        }

        // 4. Плавный прогресс — rAF самого PiP-окна (оно видимое, в отличие от основной вкладки)
        let rafId = 0;
        const tick = () => {
            if (!s.alive()) return;
            renderProgress(s);
            rafId = s.win.requestAnimationFrame(tick);
        };
        rafId = s.win.requestAnimationFrame(tick);
        s.cleanups.push(() => { try { s.win.cancelAnimationFrame(rafId); } catch (e) {} });

        // 5. Heartbeat — что бы ни пропустили события выше, окно догонит само.
        const hb = s.win.setInterval(() => render(s), HEARTBEAT_MS);
        s.cleanups.push(() => { try { s.win.clearInterval(hb); } catch (e) {} });

        // 6. Watchdog в основном окне: если окно закрыли «молча» — чистим сессию.
        const wd = setInterval(() => {
            if (s.disposed) return;
            if (s.win.closed) disposeSession(s);
        }, 1000);
        s.cleanups.push(() => clearInterval(wd));
    }

    // ============================================================
    // ОТКРЫТИЕ / ЗАКРЫТИЕ PiP
    // ============================================================

    function openPip(opts) {
        if (session && !session.win.closed) {
            try { session.win.focus(); } catch (e) {}
            return Promise.resolve(true);
        }
        if (session) disposeSession(session);   // окно было закрыто без pagehide
        if (opening) return opening;
        opening = doOpenPip(opts || {}).finally(() => { opening = null; });
        return opening;
    }

    async function doOpenPip(opts) {
        let win = opts.popupWindow || null;

        if (win) {
            // Окно уже создано синхронно непосредственно в click-обработчике.
        } else if (API_AVAILABLE) {
            try {
                win = await documentPictureInPicture.requestWindow({
                    width: PIP_WIDTH,
                    height: PIP_HEIGHT,
                    disallowReturnToOpener: true  // прячем встроенную "Back to tab" — юзер сам переключит вкладку
                });
            } catch (err) {
                // NotAllowedError — Chrome требует user gesture, и это НЕ значит что браузер
                // не поддерживает фичу. SecurityError, NotSupportedError — настоящие проблемы.
                if (err && (err.name === 'NotSupportedError' || err.name === 'SecurityError')) {
                    showNoSupportMessage();
                }
                return false;
            }
        } else if (IS_FIREFOX) {
            // Firefox: обычное отдельное окно с тем же интерфейсом.
            // window.open выполняется по прямому клику пользователя.
            win = window.open('', 'gsky-mini-player',
                `popup=yes,width=${PIP_WIDTH},height=${PIP_HEIGHT},resizable=yes`);
            if (!win) {
                showPopupBlockedMessage();
                return false;
            }
        } else {
            showNoSupportMessage();
            return false;
        }

        // Пока ждали разрешения, пользователь мог уже вернуться на вкладку — тогда окно не нужно.
        if (opts.auto && !document.hidden) {
            try { win.close(); } catch (e) {}
            return false;
        }

        let doc;
        try {
            doc = win.document;
            if (!doc.head) doc.appendChild(doc.createElement('head'));
            if (!doc.body) doc.appendChild(doc.createElement('body'));
        } catch (err) {
            console.error('[PiP] Не удалось подготовить отдельное окно:', err);
            try { win.close(); } catch (e) {}
            notify('Ошибка мини-плеера', 'Браузер не позволил заполнить отдельное окно.', 'warning');
            setEnabled(false);
            updateSettingsToggle();
            return false;
        }

        const fontStyle = doc.createElement('style');
        fontStyle.textContent = getFontFaceCSS();
        doc.head.appendChild(fontStyle);

        const style = doc.createElement('style');
        style.textContent = buildMiniPlayerCSS(getAccentColor());
        const nickStyle = document.getElementById('nick-colors-style');
        if (nickStyle) doc.head.appendChild(nickStyle.cloneNode());
        const frames = document.getElementById('music-award-style');
        if (frames) doc.head.appendChild(frames.cloneNode());
        doc.documentElement.style.setProperty('--tier-legendary',
            getComputedStyle(document.documentElement).getPropertyValue('--tier-legendary'));
        doc.head.appendChild(style);

        const titleTag = doc.createElement('title');
        titleTag.textContent = 'G-SKY MUSIC — Мини-плеер';
        doc.head.appendChild(titleTag);

        doc.body.innerHTML = buildMiniPlayerHTML();

        const s = createSession(win);
        session = s;
        pipWindow = win;
        const repaintNick = () => {
            if (session?.alive()) {
                session.els.artist.textContent = session.last.artist;
                window.NickColors?.decorate(session.els.artist);
            }
        };
        document.addEventListener('nick-colors-changed', repaintNick);
        session.cleanups.push(() => document.removeEventListener('nick-colors-changed', repaintNick));

        seedFavFromGlobal();
        attachHandlers(s);
        attachSources(s);
        render(s, true);
        // Полный список избранного одним запросом — дальше лайк на каждом треке мгновенный.
        loadFavSet().then(() => {
            if (!s.alive()) return;
            const t = mainTrack();
            if (t && t.trackId != null) setFav(s, favState.ids.has(String(t.trackId)));
        });

        // pagehide привязан к КОНКРЕТНОЙ сессии: старое окно чистит только себя.
        win.addEventListener('pagehide', () => disposeSession(s));

        return true;
    }

    function openPopupFromGesture() {
        if ((session && !session.win.closed) || opening) return openPip({ fallback: true });

        // Ничего асинхронного до window.open: это важно для блокировщика Firefox.
        const win = window.open('about:blank', 'gsky-mini-player',
            `popup=yes,width=${PIP_WIDTH},height=${PIP_HEIGHT},resizable=yes`);
        if (!win) {
            showPopupBlockedMessage();
            return Promise.resolve(false);
        }
        return openPip({ fallback: true, popupWindow: win });
    }

    function closePip() {
        const s = session;
        if (!s) return;
        // Сначала снимаем сессию (чтобы быстрый «вернулся → ушёл» открыл новое окно),
        // потом закрываем окно.
        disposeSession(s);
        try { s.win.close(); } catch (e) {}
        updateFirefoxPipButton();
    }

    function showNoSupportMessage() {
        if (noSupportShown) return;
        noSupportShown = true;
        notify(
            'Мини-плеер недоступен',
            'Ваш браузер не поддерживает отдельное окно плеера. Работает в Chrome, Edge и Opera.',
            'warning'
        );
        // Принудительно выключаем настройку чтобы не пытаться снова
        setEnabled(false);
        updateSettingsToggle();
    }

    function showPopupBlockedMessage() {
        notify(
            'Браузер заблокировал окно',
            'Разрешите всплывающие окна для gskymusic.ru в настройках браузера и включите мини-плеер ещё раз.',
            'warning'
        );
        setEnabled(false);
        updateSettingsToggle();
    }

    // ============================================================
    // YANDEX VIDEO TRICK (встроенная фича "видео в отдельном окне")
    // ============================================================
    // Идея: Яндекс.Браузер имеет собственную фичу — при наличии видео
    // на странице и переключении вкладки он сам выносит видео в нативное
    // окно поверх всех приложений. Используем это — создаём <video> с
    // mp3-источником и обложкой как poster. Яндекс подхватывает как видео.

    let ytVideo = null;
    let ytLastSrc = null;

    let ytPollId = null;
    let ytAC = null; // AbortController — чтобы снимать все слушатели этого трюка одним махом

    function initYandexVideoTrick() {
        // Если трюк уже был включён раньше — сначала полностью его выключаем,
        // иначе каждый повторный вызов копит новые интервалы и слушатели навсегда.
        disableYandexVideoTrick();
        ytAC = new AbortController();
        const { signal } = ytAC;
        if (ytVideo) return;

        const v = document.createElement('video');
        v.id = 'pip-yandex-video';
        v.controls = false;
        v.playsInline = true;
        v.preload = 'metadata';
        // Видимый, но маленький и в углу. Яндекс не подхватывает совсем скрытые видео.
        v.style.cssText = [
            'position: fixed',
            'right: 16px',
            'bottom: 140px',
            'width: 160px',
            'height: 90px',
            'z-index: 9998',
            'border-radius: 8px',
            'background: #000',
            'box-shadow: 0 4px 20px rgba(0,0,0,0.5)',
            'pointer-events: auto',
            'cursor: pointer',
            'border: 2px solid var(--accent-color, #00ff9d)',
            'transition: opacity 0.3s ease'
        ].join(';');
        // Атрибут object-fit для poster
        const poster = document.createElement('style');
        poster.textContent = '#pip-yandex-video { object-fit: cover; }';
        document.head.appendChild(poster);

        document.body.appendChild(v);
        ytVideo = v;

        // Синхронизация источника при смене трека
        syncYandexVideoSrc();
        if (typeof EventBus !== 'undefined' && EventBus.on) {
            const onTrackPlayed = () => setTimeout(syncYandexVideoSrc, 50);
            EventBus.on(EventBus.EVENTS.TRACK_PLAYED, onTrackPlayed);
            signal.addEventListener('abort', () => EventBus.off(EventBus.EVENTS.TRACK_PLAYED, onTrackPlayed));
        }
        // И на случай прямого изменения audioPlayer.src
        ytPollId = setInterval(() => {
            if (ytVideo && audioPlayer.src !== ytLastSrc) syncYandexVideoSrc();
        }, 1000);

        // Синхронизация play/pause: если основной audio играет — видео тоже
        audioPlayer.addEventListener('play', () => {
            if (!ytVideo) return;
            // Основной аудио мьютим, звук идёт только из video
            audioPlayer.muted = true;
            // Пробуем попасть в ту же позицию
            try { ytVideo.currentTime = audioPlayer.currentTime; } catch (e) {}
            ytVideo.play().catch(err => {
                // Если video не может играть — откатываемся на обычный аудио
                audioPlayer.muted = false;
            });
        }, { signal });
        audioPlayer.addEventListener('pause', () => {
            if (ytVideo && !ytVideo.paused) ytVideo.pause();
        }, { signal });
        audioPlayer.addEventListener('seeked', () => {
            if (ytVideo) {
                try { ytVideo.currentTime = audioPlayer.currentTime; } catch (e) {}
            }
        }, { signal });
        audioPlayer.addEventListener('volumechange', () => {
            if (ytVideo) ytVideo.volume = audioPlayer.volume;
        }, { signal });

        // Если из video кончился трек (сам по себе или Яндекс дёрнул next) —
        // пробрасываем как ended на основной audioPlayer, чтобы сработала ваша логика
        // автоплея следующего трека.
        ytVideo.addEventListener('ended', () => {
            if (typeof handleNextClick === 'function') handleNextClick();
        }, { signal });

        // Клик по превью убирает/скрывает его (на всякий случай)
        ytVideo.addEventListener('dblclick', () => {
            ytVideo.style.opacity = ytVideo.style.opacity === '0.1' ? '1' : '0.1';
        }, { signal });

    }

    function syncYandexVideoSrc() {
        if (!ytVideo) return;
        const src = audioPlayer && audioPlayer.src;
        if (!src || src === ytLastSrc) return;
        ytLastSrc = src;


        // Обновляем poster на текущую обложку
        const coverEl = document.getElementById('now-playing-cover');
        if (coverEl) {
            const bg = coverEl.style.backgroundImage || '';
            const m = bg.match(/url\(["']?([^"')]+)["']?\)/);
            if (m) ytVideo.poster = m[1];
        }

        // Подгружаем тот же mp3 — HTML5 video умеет его играть
        ytVideo.src = src;
        ytVideo.load();
        // Если основной уже играет, тут же запускаем видео
        if (!audioPlayer.paused) {
            try { ytVideo.currentTime = audioPlayer.currentTime; } catch (e) {}
            ytVideo.play().catch(err => {
            });
        }
    }

    function disableYandexVideoTrick() {
        if (ytPollId) { clearInterval(ytPollId); ytPollId = null; }
        if (ytAC) { ytAC.abort(); ytAC = null; }
        if (!ytVideo) return;
        try { ytVideo.pause(); } catch (e) {}
        ytVideo.remove();
        ytVideo = null;
        ytLastSrc = null;
        audioPlayer.muted = false;
    }

    // ============================================================
    // АВТО: ОТКРЫТИЕ ПРИ УХОДЕ СО ВКЛАДКИ
    // ============================================================

    function onVisibilityChange() {
        if (IS_FIREFOX) return; // Нативным PiP управляет только кнопка и системное окно.
        if (!isEnabled()) return;

        // Если ничего не играет — не открываем окно
        const hasTrack = audioPlayer && audioPlayer.src;
        if (!hasTrack) return;

        // В Яндексе за нас работает сам браузер (video trick).
        if (!API_AVAILABLE && IS_YANDEX) return;

        if (document.hidden) {
            // Ушли со вкладки — открываем мини-плеер
            if (!pipWindow && API_AVAILABLE) {
                openPip({ auto: true });
            }
        } else {
            // Вернулись на вкладку — закрываем мини-плеер.
            // closePip() сразу снимает сессию, поэтому быстрое «вернулся → ушёл»
            // откроет новое окно, а pagehide старого его уже не заденет.
            closePip();
        }
    }

    // ============================================================
    // НАТИВНЫЙ VIDEO PiP ДЛЯ FIREFOX
    // ============================================================
    // Firefox закрепляет поверх всех окон только нативное video-PiP.
    // Создаём видеопоток из canvas с обложкой и добавляем в него звук трека.

    let firefoxNativePip = null;

    function drawFirefoxPipFrame(s) {
        if (!s || s.cleaning) return;
        const ctx = s.canvas.getContext('2d');
        const w = s.canvas.width;
        const h = s.canvas.height;
        const snap = readSnapshot();
        const accent = getAccentColor();

        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = '#080b10';
        ctx.fillRect(0, 0, w, h);

        if (s.coverImage && s.coverImage.complete && s.coverImage.naturalWidth) {
            const img = s.coverImage;
            const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
            const dw = img.naturalWidth * scale;
            const dh = img.naturalHeight * scale;
            ctx.save();
            ctx.filter = 'blur(38px) brightness(0.38) saturate(1.25)';
            ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
            ctx.restore();
        }

        const shade = ctx.createLinearGradient(0, 0, w, h);
        shade.addColorStop(0, 'rgba(5,8,12,.28)');
        shade.addColorStop(1, 'rgba(5,8,12,.88)');
        ctx.fillStyle = shade;
        ctx.fillRect(0, 0, w, h);

        const coverSize = 300;
        const coverX = 70;
        const coverY = 120;
        if (s.coverImage && s.coverImage.complete && s.coverImage.naturalWidth) {
            const img = s.coverImage;
            const scale = Math.max(coverSize / img.naturalWidth, coverSize / img.naturalHeight);
            const dw = img.naturalWidth * scale;
            const dh = img.naturalHeight * scale;
            ctx.save();
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(coverX, coverY, coverSize, coverSize, 24);
            else ctx.rect(coverX, coverY, coverSize, coverSize);
            ctx.clip();
            ctx.drawImage(img, coverX + (coverSize - dw) / 2, coverY + (coverSize - dh) / 2, dw, dh);
            ctx.restore();
        } else {
            ctx.fillStyle = '#161d27';
            ctx.fillRect(coverX, coverY, coverSize, coverSize);
        }

        ctx.fillStyle = accent;
        ctx.font = '600 22px sans-serif';
        ctx.fillText('G-SKY MUSIC', 420, 150);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 42px sans-serif';
        const title = snap.title.length > 34 ? snap.title.slice(0, 33) + '…' : snap.title;
        ctx.fillText(title, 420, 220, 470);
        ctx.fillStyle = 'rgba(255,255,255,.68)';
        ctx.font = '28px sans-serif';
        const artist = snap.artist.length > 38 ? snap.artist.slice(0, 37) + '…' : snap.artist;
        ctx.fillText(artist, 420, 270, 470);

        const progressX = 420;
        const progressY = 350;
        const progressW = 450;
        ctx.fillStyle = 'rgba(255,255,255,.18)';
        ctx.fillRect(progressX, progressY, progressW, 6);
        ctx.fillStyle = accent;
        const pct = snap.dur > 0 ? Math.min(1, Math.max(0, snap.cur / snap.dur)) : 0;
        ctx.fillRect(progressX, progressY, progressW * pct, 6);
        ctx.fillStyle = 'rgba(255,255,255,.65)';
        ctx.font = '20px sans-serif';
        ctx.fillText(formatTime(snap.cur), progressX, 395);
        ctx.textAlign = 'right';
        ctx.fillText(formatTime(snap.dur), progressX + progressW, 395);
        ctx.textAlign = 'left';
    }

    function syncFirefoxPipTrack(s) {
        if (!s || s.cleaning) return;
        const snap = readSnapshot();
        if (snap.key !== s.trackKey) {
            s.trackKey = snap.key;
            s.coverImage = new Image();
            s.coverImage.crossOrigin = 'anonymous';
            s.coverImage.onload = () => drawFirefoxPipFrame(s);
            s.coverImage.src = snap.cover || absUrl('images/logo.png');
            const src = audioPlayer.currentSrc || audioPlayer.src;
            if (src && s.audio.src !== src) {
                s.audio.src = src;
                s.audio.load();
                s.audio.addEventListener('loadedmetadata', () => {
                    if (s.cleaning) return;
                    try { s.audio.currentTime = audioPlayer.currentTime || 0; } catch (e) {}
                    if (!audioPlayer.paused) s.audio.play().catch(() => {});
                }, { once: true });
            }
        }
        drawFirefoxPipFrame(s);
    }

    function stopFirefoxNativePip(exitPip) {
        const s = firefoxNativePip;
        if (!s || s.cleaning) return;
        s.cleaning = true;

        try {
            const t = s.audio.currentTime;
            if (isFinite(t) && t >= 0 && Math.abs((audioPlayer.currentTime || 0) - t) > 0.35) {
                audioPlayer.currentTime = t;
            }
        } catch (e) {}
        audioPlayer.muted = s.mainWasMuted;

        try { s.abort.abort(); } catch (e) {}
        clearInterval(s.drawTimer);
        clearInterval(s.syncTimer);
        try { s.video.pause(); } catch (e) {}
        try { s.audio.pause(); } catch (e) {}
        try { s.stream.getTracks().forEach(track => track.stop()); } catch (e) {}
        try { s.video.remove(); } catch (e) {}
        firefoxNativePip = null;
        updateFirefoxPipButton();

        if (exitPip && document.pictureInPictureElement) {
            document.exitPictureInPicture().catch(() => {});
        }
        try { s.audioContext.close(); } catch (e) {}
    }

    async function openFirefoxNativePip() {
        if (firefoxNativePip || document.pictureInPictureElement) {
            stopFirefoxNativePip(true);
            return false;
        }
        if (!audioPlayer || !audioPlayer.src) {
            notify('Сначала выберите трек', 'Запустите музыку, затем откройте мини-плеер.', 'info');
            return false;
        }

        const probe = document.createElement('video');
        if (!probe.requestPictureInPicture || !HTMLCanvasElement.prototype.captureStream) {
            notify('PiP недоступен', 'Эта версия Firefox не поддерживает видеопоток в отдельном окне.', 'warning');
            return false;
        }

        const canvas = document.createElement('canvas');
        canvas.width = 960;
        canvas.height = 540;
        const video = document.createElement('video');
        video.id = 'firefox-native-pip-video';
        video.controls = true;
        video.playsInline = true;
        video.style.cssText = 'position:fixed;right:0;bottom:0;width:320px;height:180px;opacity:.01;pointer-events:none;z-index:-1';

        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) {
            notify('PiP недоступен', 'Браузер не поддерживает передачу звука в видеопоток.', 'warning');
            return false;
        }

        const audioContext = new AudioCtx();
        const audio = new Audio();
        audio.crossOrigin = 'anonymous';
        audio.preload = 'auto';
        audio.volume = audioPlayer.volume;
        const source = audioContext.createMediaElementSource(audio);
        const destination = audioContext.createMediaStreamDestination();
        source.connect(destination);

        const stream = canvas.captureStream(30);
        destination.stream.getAudioTracks().forEach(track => stream.addTrack(track));
        video.srcObject = stream;
        document.body.appendChild(video);

        const s = {
            canvas, video, audio, audioContext, stream,
            abort: new AbortController(),
            cleaning: false,
            mainWasMuted: audioPlayer.muted,
            coverImage: null,
            trackKey: null,
            drawTimer: null,
            syncTimer: null
        };
        firefoxNativePip = s;
        const signal = s.abort.signal;

        audioPlayer.addEventListener('play', () => {
            if (s.cleaning) return;
            s.audio.play().catch(() => {});
            video.play().catch(() => {});
        }, { signal });
        audioPlayer.addEventListener('pause', () => {
            if (s.cleaning) return;
            s.audio.pause();
            video.pause();
        }, { signal });
        audioPlayer.addEventListener('seeked', () => {
            if (!s.cleaning) {
                try { s.audio.currentTime = audioPlayer.currentTime || 0; } catch (e) {}
            }
        }, { signal });
        audioPlayer.addEventListener('volumechange', () => {
            if (!s.cleaning) s.audio.volume = audioPlayer.volume;
        }, { signal });
        video.addEventListener('pause', () => {
            if (!s.cleaning && document.pictureInPictureElement === video && !audioPlayer.paused) audioPlayer.pause();
        }, { signal });
        video.addEventListener('play', () => {
            if (!s.cleaning && audioPlayer.paused && audioPlayer.src) audioPlayer.play().catch(() => {});
        }, { signal });
        video.addEventListener('leavepictureinpicture', () => stopFirefoxNativePip(false), { signal });

        syncFirefoxPipTrack(s);
        s.drawTimer = setInterval(() => drawFirefoxPipFrame(s), 500);
        s.syncTimer = setInterval(() => syncFirefoxPipTrack(s), 1000);
        audioPlayer.muted = true;

        try {
            await audioContext.resume();
            if (!audioPlayer.paused) await s.audio.play();
            const playPromise = video.play();
            const pipPromise = video.requestPictureInPicture();
            await Promise.all([playPromise, pipPromise]);
            updateFirefoxPipButton();
            return true;
        } catch (err) {
            console.error('[Firefox PiP]', err);
            stopFirefoxNativePip(false);
            notify('Не удалось открыть PiP', 'Firefox отклонил запуск системного окна. Попробуйте нажать кнопку ещё раз.', 'warning');
            return false;
        }
    }

    // ============================================================
    // КНОПКА FIREFOX В ОСНОВНОМ ПЛЕЕРЕ
    // ============================================================

    function updateFirefoxPipButton() {
        const button = document.getElementById('firefox-pip-button');
        if (!button) return;
        const active = !!(firefoxNativePip || document.pictureInPictureElement);
        button.classList.toggle('active', active);
        button.style.color = active ? 'var(--accent-primary)' : '';
        button.title = active ? 'Закрыть мини-плеер' : 'Открыть мини-плеер поверх всех окон';
        button.setAttribute('aria-label', button.title);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    function injectFirefoxPlayerButton() {
        if (!IS_FIREFOX) return;
        if (document.getElementById('firefox-pip-button')) return;
        const controls = document.querySelector('.control-buttons-row');
        if (!controls) return;

        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'control-btn-main';
        button.style.flexShrink = '0';
        button.id = 'firefox-pip-button';
        button.innerHTML = `
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="2"></rect>
                <rect x="11" y="10" width="8" height="7" rx="1" fill="currentColor" stroke="none"></rect>
            </svg>`;
        button.addEventListener('click', () => {
            if (firefoxNativePip || document.pictureInPictureElement) {
                stopFirefoxNativePip(true);
                return;
            }
            openFirefoxNativePip();
        });

        controls.appendChild(button);
        updateFirefoxPipButton();
    }

    function watchFirefoxPlayerButton() {
        if (!IS_FIREFOX) return;
        const oldSetting = document.getElementById('pip-settings-row');
        if (oldSetting) oldSetting.remove();
        injectFirefoxPlayerButton();
        const footer = document.querySelector('footer');
        if (!footer) return;
        const observer = new MutationObserver(() => {
            if (!document.getElementById('firefox-pip-button')) injectFirefoxPlayerButton();
        });
        observer.observe(footer, { childList: true, subtree: true });
    }

    // ============================================================
    // ТУМБЛЕР В НАСТРОЙКАХ (скрыт только в Firefox)
    // ============================================================

    function injectSettingsToggle() {
        const page = document.getElementById('settings-page');
        if (!page) return;
        if (page.querySelector('#pip-settings-row')) return;

        // Ищем секцию "Интерфейс" по тексту заголовка
        const sections = page.querySelectorAll('.settings-section');
        let targetSection = null;
        for (const sec of sections) {
            const title = sec.querySelector('.settings-section-title');
            if (title && /Интерфейс/i.test(title.textContent)) {
                targetSection = sec;
                break;
            }
        }
        if (!targetSection) {
            // Полезно для отладки: видим что секция ещё не отрендерилась
            // console.debug('[PiP] секция "Интерфейс" не найдена, попробую позже');
            return;
        }

        const row = document.createElement('div');
        row.className = 'settings-row';
        row.id = 'pip-settings-row';

        const descSupport = API_AVAILABLE
            ? 'При переключении на другую вкладку музыка продолжит играть в маленьком окне поверх всех приложений. Чтобы отключить — снимите этот переключатель.'
            : (IS_YANDEX
                ? '<b style="color: var(--accent-primary, #00ff9d);">Экспериментальный режим для Яндекс.Браузера.</b> Используется встроенная фича «Видео в отдельном окне». Убедитесь, что она включена в настройках Яндекса.'
                : (IS_FIREFOX
                    ? '<b style="color: var(--accent-primary, #00ff9d);">Режим для Firefox.</b> Нажмите кнопку ниже, чтобы открыть мини-плеер. Firefox может не закреплять его поверх других окон.'
                    : '<b style="color: var(--accent-primary, #ff9d00);">Ваш браузер не поддерживает эту функцию.</b> Работает в Chrome, Edge, Opera и Firefox.'));

        const openButton = (!API_AVAILABLE && IS_FIREFOX) ? `
            <button type="button" id="pip-open-window" style="margin-top:12px;padding:10px 16px;border:1px solid var(--accent-40);border-radius:10px;background:var(--accent-15);color:var(--text-primary);font:inherit;cursor:pointer;">
                Открыть мини-плеер
            </button>` : '';

        row.innerHTML = `
            <div class="settings-row-info">
                <div class="settings-row-label">Мини-плеер в отдельном окне</div>
                <div class="settings-row-desc">${descSupport}</div>
                ${openButton}
            </div>
            <label class="settings-toggle">
                <input type="checkbox" id="pip-settings-toggle" ${isEnabled() ? 'checked' : ''}>
                <span class="settings-toggle-slider"></span>
            </label>
        `;

        // Вставляем в конец секции "Интерфейс"
        targetSection.appendChild(row);

        const toggle = row.querySelector('#pip-settings-toggle');
        toggle.addEventListener('change', () => {
            if (toggle.checked) {
                if (API_AVAILABLE) {
                    // Chrome-like: нормальный путь
                    setEnabled(true);
                    notify('Готово', 'Мини-плеер будет открываться при переключении вкладки.', 'success');
                } else if (IS_YANDEX) {
                    // Яндекс: включаем video-трюк
                    setEnabled(true);
                    initYandexVideoTrick();
                    notify(
                        'Готово (режим Яндекса)',
                        'Внизу справа появилось видео-превью. При переключении вкладки Яндекс.Браузер сам вынесет его в отдельное окно. Если этого не происходит — проверьте в настройках Яндекса, что включена опция "Видео в отдельном окне".',
                        'info'
                    );
                } else if (IS_FIREFOX) {
                    setEnabled(true);
                    notify('Настройка включена', 'Теперь нажмите «Открыть мини-плеер».', 'info');
                } else {
                    showNoSupportMessage();
                    toggle.checked = false;
                }
            } else {
                setEnabled(false);
                closePip();
                if (IS_YANDEX) disableYandexVideoTrick();
                notify('Выключено', 'Мини-плеер отключён.', 'info');
            }
        });

        const openButtonElement = row.querySelector('#pip-open-window');
        if (openButtonElement) {
            openButtonElement.addEventListener('click', () => {
                setEnabled(true);
                updateSettingsToggle();
                openPopupFromGesture().then((opened) => {
                    if (opened) notify('Готово', 'Мини-плеер открыт в отдельном окне.', 'success');
                });
            });
        }
    }

    function updateSettingsToggle() {
        const toggle = document.getElementById('pip-settings-toggle');
        if (toggle) toggle.checked = isEnabled();
    }

    function watchSettingsPage() {
        // Сразу пробуем
        injectSettingsToggle();

        const page = document.getElementById('settings-page');
        if (!page) return;

        // 1. MutationObserver — ловит большинство случаев перерисовки
        const observer = new MutationObserver(() => {
            if (!page.querySelector('#pip-settings-row')) {
                const titles = page.querySelectorAll('.settings-section-title');
                for (const t of titles) {
                    if (/Интерфейс/i.test(t.textContent)) {
                        injectSettingsToggle();
                        break;
                    }
                }
            }
        });
        observer.observe(page, { childList: true, subtree: true });

        // 2. Клик по любой кнопке навигации в настройки — пробуем вставить
        //    через несколько таймингов (страница рендерится после клика).
        document.addEventListener('click', (e) => {
            const target = e.target.closest('[onclick*="settings"], [data-page="settings"], #navbar-settings-btn');
            if (!target) return;
            // Несколько попыток с возрастающей задержкой — ловим момент готовности
            [50, 200, 500, 1000].forEach(delay => {
                setTimeout(() => injectSettingsToggle(), delay);
            });
        }, true);

        // 3. Периодическая проверка первые 10 секунд жизни страницы — на случай
        //    если ни observer, ни клик не сработали (например страница открыта по URL)
        let attempts = 0;
        const poll = setInterval(() => {
            attempts++;
            if (page.querySelector('#pip-settings-row') || attempts > 20) {
                clearInterval(poll);
                return;
            }
            injectSettingsToggle();
        }, 500);
    }

    // ============================================================
    // INIT
    // ============================================================

    function init() {
        document.addEventListener('visibilitychange', onVisibilityChange);
        if (IS_FIREFOX) {
            // В Firefox — только кнопка в центральном ряду плеера.
            watchFirefoxPlayerButton();
        } else {
            // В остальных браузерах автоматическая настройка остаётся доступной.
            watchSettingsPage();
        }

        // Регистрируем Media Session handler "enterpictureinpicture" —
        // это официальный способ Chrome открывать PiP-окно без user gesture
        // когда пользователь переключается на другую вкладку. Срабатывает
        // только если на странице играет аудио/видео.
        registerMediaSessionPipHandler();

        if (API_AVAILABLE) {
        } else if (IS_YANDEX) {
            if (isEnabled()) {
                initYandexVideoTrick();
            }
        } else if (!IS_FIREFOX && isEnabled()) {
            setEnabled(false);
        }
        // В Firefox окно открывается только отдельной кнопкой в настройках.
    }

    // Регистрация handler для авто-открытия PiP средствами браузера.
    // Браузер сам решает когда вызвать этот callback — обычно при уходе
    // на другую вкладку при активном медиа-воспроизведении. У такого
    // вызова есть transient activation, поэтому requestWindow не падает.
    function registerMediaSessionPipHandler() {
        if (!API_AVAILABLE) return;
        if (!('mediaSession' in navigator)) return;
        try {
            navigator.mediaSession.setActionHandler('enterpictureinpicture', () => {
                if (!isEnabled()) return;
                if (pipWindow) return;
                // без auto: этот вызов может прийти чуть раньше, чем document.hidden станет true
                openPip();
            });
        } catch (e) {
            // Старые версии Chrome могут не поддерживать enterpictureinpicture action
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        setTimeout(init, 0);
    }

    window.PlayerPiP = {
        open: openPip,
        close: closePip,
        isOpen: () => !!pipWindow,
        isEnabled,
        setEnabled: (v) => { setEnabled(v); updateSettingsToggle(); },
        supported: API_AVAILABLE,
        isYandex: IS_YANDEX,
        // Для отладки в Яндексе
        yandex: {
            enable: initYandexVideoTrick,
            disable: disableYandexVideoTrick,
            getVideo: () => ytVideo
        }
    };
})();

/* ============================================================================
   Section: smart playback and tagged playlists
   ============================================================================ */

// ============================================================
//  PLAYER-SMART.JS
//  Смарт-плеер: система весов + генерация плейлиста + кнопка.
//  Движок весов перенесён сюда из player-track-debug.js.
// ============================================================

// ──────────────────────────────────────────────────────────────
//  СИСТЕМА ВЕСОВ
// ──────────────────────────────────────────────────────────────

const WEIGHT = {
    DISLIKE:      0,
    NEUTRAL:      1.0,
    LIKE_MUL:     1.5,
    RATING: [
        { max: 30,  mul: 0.25 },
        { max: 50,  mul: 0.7  },
        { max: 70,  mul: 1.2  },
        { max: 85,  mul: 1.6  },
        { max: 100, mul: 2.0  },
    ],
    SKIP: [
        { count: 1, mul: 0.8  },
        { count: 2, mul: 0.6  },
        { count: 3, mul: 0.4  },
    ],
    LISTEN: [
        { pct: 0.30, mul: 1.0  },
        { pct: 0.50, mul: 1.1  },
        { pct: 0.80, mul: 1.25 },
        { pct: 0.95, mul: 1.4  },
        { pct: 1.00, mul: 1.6  },
    ],
    LISTEN_MAX_MUL: 2.0,

    // ── Временны́е зоны ────────────────────────────────────────────
    // Каждый тег может иметь буст/штраф в зависимости от времени суток.
    // Теги перечислены в нижнем регистре. Мультипликатор применяется
    // к итоговому весу трека, если хотя бы один его тег совпадает.
    // Зоны: night 0–5, morning 6–11, day 12–17, evening 18–23.
    TIME_ZONES: {
        night:   { hours: [0,1,2,3,4,5],      label: 'Ночь'   },
        morning: { hours: [6,7,8,9,10,11],     label: 'Утро'   },
        day:     { hours: [12,13,14,15,16,17], label: 'День'   },
        evening: { hours: [18,19,20,21,22,23], label: 'Вечер'  },
    },
    // tag → { night, morning, day, evening }  (мультипликаторы)
    TAG_TIME_BOOST: {
        'ambient':      { night: 1.4, morning: 0.8, day: 0.9,  evening: 1.3 },
        'sleep':        { night: 1.6, morning: 0.7, day: 0.6,  evening: 1.2 },
        'lo-fi':        { night: 1.3, morning: 1.1, day: 1.0,  evening: 1.2 },
        'chill':        { night: 1.2, morning: 1.1, day: 1.0,  evening: 1.2 },
        'focus':        { night: 1.1, morning: 1.3, day: 1.4,  evening: 1.0 },
        'work':         { night: 0.8, morning: 1.3, day: 1.5,  evening: 1.0 },
        'study':        { night: 1.0, morning: 1.2, day: 1.4,  evening: 1.1 },
        'energetic':    { night: 0.7, morning: 1.4, day: 1.3,  evening: 1.1 },
        'workout':      { night: 0.6, morning: 1.5, day: 1.4,  evening: 1.2 },
        'upbeat':       { night: 0.8, morning: 1.3, day: 1.3,  evening: 1.1 },
        'party':        { night: 1.5, morning: 0.6, day: 0.8,  evening: 1.6 },
        'dance':        { night: 1.4, morning: 0.7, day: 0.9,  evening: 1.5 },
        'sad':          { night: 1.3, morning: 0.8, day: 0.9,  evening: 1.2 },
        'melancholy':   { night: 1.3, morning: 0.8, day: 0.9,  evening: 1.2 },
        'romantic':     { night: 1.3, morning: 0.9, day: 0.9,  evening: 1.4 },
        'jazz':         { night: 1.2, morning: 1.0, day: 1.1,  evening: 1.2 },
        'classical':    { night: 1.1, morning: 1.2, day: 1.1,  evening: 1.1 },
        'acoustic':     { night: 1.1, morning: 1.2, day: 1.0,  evening: 1.2 },
        'noise':        { night: 0.6, morning: 0.8, day: 1.1,  evening: 0.9 },
        'hard':         { night: 0.7, morning: 1.0, day: 1.2,  evening: 1.0 },
        'metal':        { night: 0.7, morning: 0.9, day: 1.2,  evening: 1.1 },
        'rock':         { night: 0.9, morning: 1.0, day: 1.2,  evening: 1.2 },
        'pop':          { night: 0.9, morning: 1.1, day: 1.2,  evening: 1.1 },
        'rap':          { night: 1.0, morning: 1.0, day: 1.2,  evening: 1.1 },
        'hip-hop':      { night: 1.0, morning: 1.0, day: 1.2,  evening: 1.1 },
        'electronic':   { night: 1.2, morning: 0.9, day: 1.1,  evening: 1.3 },
        'meditation':   { night: 1.4, morning: 1.3, day: 0.8,  evening: 1.1 },
        'piano':        { night: 1.2, morning: 1.1, day: 1.0,  evening: 1.2 },
        'instrumental': { night: 1.1, morning: 1.1, day: 1.1,  evening: 1.1 },
        'morning':      { night: 0.5, morning: 1.8, day: 1.0,  evening: 0.7 },
        'night':        { night: 1.7, morning: 0.5, day: 0.7,  evening: 1.3 },
        'evening':      { night: 1.2, morning: 0.7, day: 0.9,  evening: 1.6 },
    },

    // ── Decay сигналов ────────────────────────────────────────────
    // Скипы и прослушивания теряют силу со временем.
    // DECAY_HALF_LIFE_DAYS: через сколько дней сигнал теряет половину силы.
    SKIP_DECAY_HALF_LIFE_DAYS:   14,   // через 2 недели скип весит вдвое меньше
    LISTEN_DECAY_HALF_LIFE_DAYS: 60,   // через 2 месяца прослушивание весит вдвое меньше
};

const _signals = {
    ratings:   {},
    favorites: new Set(),
    skips:     {},
    listens:   {},
    loaded:    false,
    loading:   false,
};

// ──────────────────────────────────────────────────────────────
//  ВРЕМЕННЫ́Е ВЕСА (время суток)
// ──────────────────────────────────────────────────────────────

function _getCurrentTimeZone() {
    const h = new Date().getHours();
    for (const [zone, cfg] of Object.entries(WEIGHT.TIME_ZONES)) {
        if (cfg.hours.includes(h)) return zone;
    }
    return 'day';
}

// Возвращает мультипликатор времени суток для трека на основе его тегов.
// Берём максимальный буст среди всех тегов трека (оптимистичная стратегия).
function _timeBoost(track) {
    const zone = _getCurrentTimeZone();
    const tags  = Array.isArray(track?.tags) ? track.tags : [];
    if (!tags.length) return 1.0;

    let best = 1.0;
    for (const tag of tags) {
        const entry = WEIGHT.TAG_TIME_BOOST[tag.toLowerCase()];
        if (entry && entry[zone] !== undefined) {
            if (entry[zone] > best) best = entry[zone];
        }
    }
    return best;
}

// Метка текущей временной зоны для логов
window._smartCurrentTimeZone = _getCurrentTimeZone;

// ──────────────────────────────────────────────────────────────
//  DECAY СИГНАЛОВ (затухание со временем)
// ──────────────────────────────────────────────────────────────

// Временны́е метки сигналов хранятся отдельно в localStorage
const _SKIP_TS_KEY   = 'trackdebug_skips_ts';
const _LISTEN_TS_KEY = 'trackdebug_listens_ts';

// { audioPath: timestamp_ms }
const _signalTs = {
    skips:   {},
    listens: {},
};

function _loadSignalTs() {
    try {
        const rs = localStorage.getItem(_SKIP_TS_KEY);
        if (rs) Object.assign(_signalTs.skips, JSON.parse(rs));
    } catch (e) {}
    try {
        const rl = localStorage.getItem(_LISTEN_TS_KEY);
        if (rl) Object.assign(_signalTs.listens, JSON.parse(rl));
    } catch (e) {}
}

function _saveSkipTs(audio) {
    _signalTs.skips[audio] = Date.now();
    try { localStorage.setItem(_SKIP_TS_KEY, JSON.stringify(_signalTs.skips)); } catch (e) {}
}

function _saveListenTs(audio) {
    _signalTs.listens[audio] = Date.now();
    try { localStorage.setItem(_LISTEN_TS_KEY, JSON.stringify(_signalTs.listens)); } catch (e) {}
}

// Коэффициент затухания: возвращает [0..1], где 1 = свежий сигнал
function _decayFactor(timestampMs, halfLifeDays) {
    if (!timestampMs) return 1.0; // нет метки — не штрафуем
    const ageDays = (Date.now() - timestampMs) / (1000 * 60 * 60 * 24);
    return Math.pow(0.5, ageDays / halfLifeDays);
}

function _skipDecay(audio) {
    return _decayFactor(_signalTs.skips[audio], WEIGHT.SKIP_DECAY_HALF_LIFE_DAYS);
}

function _listenDecay(audio) {
    return _decayFactor(_signalTs.listens[audio], WEIGHT.LISTEN_DECAY_HALF_LIFE_DAYS);
}

function _normAudioPath(p) {
    return (p || '').replace(/^(\.\.\/)+/, '');
}

function _getPool() {
    return (window.allTracksWithTags?.length > 0 ? window.allTracksWithTags : null)
        || (typeof allTracksWithTags !== 'undefined' && allTracksWithTags?.length > 0 ? allTracksWithTags : null)
        || [];
}

function _getDurSec(audioPath) {
    const track = _getPool().find(t => _normAudioPath(t.audio ?? '') === audioPath);
    if (!track || track.duration == null) return null;
    if (typeof track.duration === 'number') return track.duration;
    const parts = String(track.duration).split(':').map(Number);
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return null;
}

function _dm() {
    return (typeof DislikeManager !== 'undefined' && DislikeManager?.isBlocked) ? DislikeManager : null;
}

async function _loadSignals() {
    if (_signals.loading) return;
    _signals.loading = true;

    let user = null;
    try { user = getCurrentUser(); } catch (e) {}

    if (!user?.id) {
        _signals.loaded = true;
        _signals.loading = false;
        return;
    }

    await Promise.allSettled([
        fetch(`../api/get_rated_tracks.php?user_id=${user.id}`)
            .then(r => r.json())
            .then(data => {
                if (data.success && Array.isArray(data.ratedTracks)) {
                    data.ratedTracks.forEach(r => {
                        const key = _normAudioPath(r.song_id);
                        const raw = parseFloat(r.rating) || 0;
                        _signals.ratings[key] = raw <= 10 ? raw * 10 : raw;
                    });
                }
            }),

        fetch(`../api/get_favorites.php?user_id=${user.id}`)
            .then(r => r.json())
            .then(data => {
                if (data.success && Array.isArray(data.favoriteIds)) {
                    data.favoriteIds.forEach(id => _signals.favorites.add(parseInt(id, 10)));
                }
            })
            .catch(() => null),

        fetch(`../api/get_track_prefs.php?user_id=${user.id}`)
            .then(r => r.json())
            .then(data => {
                if (!data.success || !Array.isArray(data.prefs)) return;
                data.prefs.forEach(p => {
                    const key = _normAudioPath(p.audio);
                    if (!key) return;
                    const localSkips   = _signals.skips[key]  || 0;
                    const localListens = _signals.listens[key] || { total: 0, weighted: 0 };
                    _signals.skips[key] = Math.max(localSkips, p.skips);
                    const dbTotal = p.listens_total || 0;
                    const dbWeighted = p.listens_weighted || 0;
                    if (dbTotal > localListens.total) {
                        _signals.listens[key] = { total: dbTotal, weighted: dbWeighted };
                    }
                });
                _saveSkipsToStorage();
                _saveListensToStorage();
            })
            .catch(() => null),
    ]);

    _signals.loaded = true;
    _signals.loading = false;
}

function _patchFavoriteEvents() {
    if (typeof EventBus === 'undefined') return;
    try {
        EventBus.on(EventBus.EVENTS.FAVORITE_CHANGED, ({ trackId, isFavorite }) => {
            const id = parseInt(trackId, 10);
            if (isNaN(id)) return;
            if (isFavorite) _signals.favorites.add(id);
            else            _signals.favorites.delete(id);
        });
    } catch (e) {}
}

function _patchDislikeEvents() {
    const tryPatch = () => {
        const dm = (typeof DislikeManager !== 'undefined' && DislikeManager?.toggleCurrentTrack) ? DislikeManager : null;
        if (!dm) return false;
        if (dm.__smartDislikeHooked) return true;
        dm.__smartDislikeHooked = true;

        const _origToggle = dm.toggleCurrentTrack.bind(dm);
        dm.toggleCurrentTrack = async function() {
            const trackBefore = (typeof currentTrackData !== 'undefined' && currentTrackData) ? currentTrackData : null;
            const audioBefore = trackBefore ? _normAudioPath(trackBefore.audio ?? trackBefore.src ?? '') : null;
            await _origToggle();
            // При снятии дизлайка — сбрасываем историю
            if (audioBefore && !dm.isBlocked(audioBefore)) {
                delete _signals.skips[audioBefore];
                delete _signals.listens[audioBefore];
                _saveSkipsToStorage();
                _saveListensToStorage();
                _saveSignalsToDB(audioBefore, 'clear').catch(() => {});
            }
        };
        return true;
    };
    if (!tryPatch()) {
        const iv = setInterval(() => { if (tryPatch()) clearInterval(iv); }, 300);
    }
}

function _patchRatingEvents() {
    if (typeof EventBus === 'undefined') return;
    try {
        EventBus.on(EventBus.EVENTS.RATING_SUBMITTED, ({ track, rating, songId }) => {
            const audio = _normAudioPath(songId || track?.audio || track?.src || '');
            if (!audio) return;
            const r = parseFloat(rating) || 0;
            _signals.ratings[audio] = r <= 10 ? r * 10 : r;
            _saveSignalsToDB(audio, 'save').catch(() => {});
        });
    } catch (e) {}
}

// ──────────────────────────────────────────────────────────────
//  СОХРАНЕНИЕ СИГНАЛОВ
// ──────────────────────────────────────────────────────────────

const _SKIP_LS_KEY   = 'trackdebug_skips';
const _LISTEN_LS_KEY = 'trackdebug_listens';

function _loadSkipsFromStorage() {
    try {
        const raw = localStorage.getItem(_SKIP_LS_KEY);
        if (raw) Object.assign(_signals.skips, JSON.parse(raw));
    } catch (e) {}
}

function _saveSkipsToStorage() {
    try { localStorage.setItem(_SKIP_LS_KEY, JSON.stringify(_signals.skips)); } catch (e) {}
}

function _loadListensFromStorage() {
    try {
        const raw = localStorage.getItem(_LISTEN_LS_KEY);
        if (raw) Object.assign(_signals.listens, JSON.parse(raw));
    } catch (e) {}
}

function _saveListensToStorage() {
    try { localStorage.setItem(_LISTEN_LS_KEY, JSON.stringify(_signals.listens)); } catch (e) {}
}

async function _saveSignalsToDB(audioPath, action = 'save') {
    let user = null;
    try { user = getCurrentUser(); } catch (e) {}
    if (!user?.id) return;

    const payload = { user_id: user.id, audio: audioPath, action };
    if (action === 'save') {
        const ld = _signals.listens[audioPath] || null;
        payload.skips            = _signals.skips[audioPath] || 0;
        payload.listens_total    = ld?.total    ?? 0;
        payload.listens_weighted = ld?.weighted ?? 0;
    }

    try {
        await fetch('../api/save_track_prefs.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
    } catch (e) {}
}

async function _saveAllSignalsToDB() {
    let user = null;
    try { user = getCurrentUser(); } catch (e) {}
    if (!user?.id) return;

    const allKeys = new Set([...Object.keys(_signals.skips), ...Object.keys(_signals.listens)]);
    const prefs = [];
    allKeys.forEach(audio => {
        const ld = _signals.listens[audio] || null;
        prefs.push({
            audio,
            skips:            _signals.skips[audio] || 0,
            listens_total:    ld?.total    ?? 0,
            listens_weighted: ld?.weighted ?? 0,
        });
    });

    if (!prefs.length) return;
    try {
        await fetch('../api/save_track_prefs.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id: user.id, action: 'save_all', prefs }),
        });
    } catch (e) {}
}

// ──────────────────────────────────────────────────────────────
//  ТРЕКЕР ПРОСЛУШИВАНИЙ И СКИПОВ
// ──────────────────────────────────────────────────────────────

let _smartActive = false;

const _listenState = {
    audioPath:    null,
    listenedSec:  0,
    segmentStart: null,
    paused:       true,
};

function _skipThreshold(durSec) {
    if (!durSec || durSec <= 0) return 10;
    return Math.min(15, Math.max(5, durSec * 0.2));
}

function _listenSegmentStart() {
    if (!_listenState.paused) return;
    _listenState.segmentStart = Date.now();
    _listenState.paused = false;
}

function _listenSegmentEnd() {
    if (_listenState.paused || _listenState.segmentStart == null) return;
    _listenState.listenedSec += (Date.now() - _listenState.segmentStart) / 1000;
    _listenState.segmentStart = null;
    _listenState.paused = true;
}

function _onTrackChange(newAudioPath) {
    _listenSegmentEnd();

    const prev = _listenState.audioPath;
    if (prev && prev !== newAudioPath && _smartActive) {
        const dur       = _getDurSec(prev);
        const threshold = _skipThreshold(dur);
        const listened  = _listenState.listenedSec;
        const pct       = dur > 0 ? Math.min(1, listened / dur) : null;

        if (listened < threshold) {
            _signals.skips[prev] = (_signals.skips[prev] || 0) + 1;
            _saveSkipsToStorage();
            _saveSkipTs(prev);
            console.log(`%c[SmartPlayer] ⏭️ Скип: ${prev} (${listened.toFixed(1)} сек) → скипов: ${_signals.skips[prev]}`, 'color:#ff9900;font-weight:bold');
        } else if (pct !== null && pct >= 0.30) {
            const tier = WEIGHT.LISTEN.reduce((best, t) => pct >= t.pct ? t : best, null);
            const mul  = tier ? tier.mul : 1.0;
            if (mul > 1.0) {
                if (!_signals.listens[prev]) _signals.listens[prev] = { total: 0, weighted: 0 };
                _signals.listens[prev].total    += 1;
                _signals.listens[prev].weighted += mul;
                _saveListensToStorage();
                _saveListenTs(prev);
                console.log(`%c[SmartPlayer] 🎧 Прослушан: ${prev} (${Math.round(pct*100)}%, ×${mul})`, 'color:#44ffaa;font-weight:bold');
            }
        }
    }

    _listenState.audioPath    = newAudioPath;
    _listenState.listenedSec  = 0;
    _listenState.segmentStart = null;
    _listenState.paused       = true;

    // Помечаем новый трек как сыгранный сегодня
    if (newAudioPath && window.isSmartModeActive) _markPlayedToday(newAudioPath);

    // Сохраняем позицию и точный порядок плейлиста для восстановления после перезагрузки
    if (window.isSmartModeActive && typeof currentTrackIndex !== 'undefined') {
        localStorage.setItem('smartLastIndex', currentTrackIndex);
        try {
            const ids = (window.currentTrackList || currentTrackList || []).map(t => t.id);
            if (ids.length) {
                localStorage.setItem('smartLastPlaylist', JSON.stringify(ids));
                localStorage.setItem('smartLastPlaylistDate', _todayStr());
            }
        } catch (e) {}
    }
}

function _installAudioListeners() {
    const tryAttach = () => {
        const el = document.getElementById('audioPlayer');
        if (!el) return false;

        el.addEventListener('play', () => {
            if (!_smartActive) return;
            const path = _normAudioPath(el.src?.replace(location.origin, '').replace(/^\//, '') || '');
            if (path && path !== _listenState.audioPath) _onTrackChange(path);
            _listenSegmentStart();
            // Автодополнение плейлиста
            _smartMaybeRefill();
        });

        el.addEventListener('pause', () => {
            if (!_smartActive) return;
            _listenSegmentEnd();
        });

        el.addEventListener('ended', () => {
            if (!_smartActive) return;
            _listenSegmentEnd();
            _listenState.audioPath = null;
        });

        return true;
    };
    if (!tryAttach()) {
        const iv = setInterval(() => { if (tryAttach()) clearInterval(iv); }, 300);
    }
}

// ──────────────────────────────────────────────────────────────
//  РАСЧЁТ ВЕСОВ
// ──────────────────────────────────────────────────────────────

function trackWeight(track) {
    if (!track) return WEIGHT.NEUTRAL;
    const audio = _normAudioPath(track.audio ?? track.src ?? '');
    const id    = parseInt(track.id ?? track.trackId ?? 0, 10);

    const dm = _dm();
    if (dm && dm.isBlocked(audio)) return WEIGHT.DISLIKE;

    let w = WEIGHT.NEUTRAL;

    if (id && _signals.favorites.has(id)) w *= WEIGHT.LIKE_MUL;

    const ratingRaw = _signals.ratings[audio];
    if (ratingRaw !== undefined) {
        const r    = Math.min(100, Math.max(0, ratingRaw));
        const tier = WEIGHT.RATING.find(t => r <= t.max) ?? WEIGHT.RATING.at(-1);
        w *= tier.mul;
    }

    const skipCount = _signals.skips[audio] || 0;
    if (skipCount > 0) {
        const tier  = WEIGHT.SKIP.find(t => skipCount <= t.count) ?? WEIGHT.SKIP.at(-1);
        const decay = _skipDecay(audio);   // чем старше скип, тем слабее штраф
        // Интерполируем штраф: при decay=1 полный штраф, при decay=0 нет штрафа
        const penaltyFull = tier.mul;            // например 0.4
        const penaltyDecayed = 1.0 - (1.0 - penaltyFull) * decay;
        w *= penaltyDecayed;
    }

    const ld = _signals.listens[audio];
    if (ld && ld.total > 0) {
        const avgMul      = Math.min(WEIGHT.LISTEN_MAX_MUL, ld.weighted / ld.total);
        const decay       = _listenDecay(audio);  // старые прослушивания теряют вес
        const boostedMul  = 1.0 + (avgMul - 1.0) * decay;
        w *= Math.max(1.0, boostedMul);
    }

    // Временно́й буст по тегам (утро/день/вечер/ночь)
    w *= _timeBoost(track);

    return w;
}

function tagWeights(track) {
    const tags = Array.isArray(track?.tags) ? track.tags : [];
    if (!tags.length) return [];

    const tagMap = {};
    _getPool().forEach(t => {
        const tw = trackWeight(t);
        if (tw === WEIGHT.DISLIKE) return;
        (Array.isArray(t.tags) ? t.tags : []).forEach(tag => {
            if (!tagMap[tag]) tagMap[tag] = [];
            tagMap[tag].push(tw);
        });
    });

    return tags.map(tag => {
        const ws = tagMap[tag];
        if (!ws?.length) return { tag, weight: WEIGHT.NEUTRAL, source: 'no_data' };
        const avg = ws.reduce((a, b) => a + b, 0) / ws.length;
        return { tag, weight: parseFloat(avg.toFixed(4)), source: `${ws.length} треков` };
    });
}

// ──────────────────────────────────────────────────────────────
//  «НЕ ПОВТОРЯТЬ СЕГОДНЯ» — трекинг сыгранных треков
// ──────────────────────────────────────────────────────────────

const _TODAY_PLAYED_KEY = 'smartPlayedToday';

function _todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function _loadTodayPlayed() {
    try {
        const raw = JSON.parse(localStorage.getItem(_TODAY_PLAYED_KEY) || 'null');
        if (raw && raw.date === _todayStr()) return new Set(raw.paths);
    } catch (e) {}
    return new Set();
}

function _saveTodayPlayed(set) {
    try {
        localStorage.setItem(_TODAY_PLAYED_KEY, JSON.stringify({ date: _todayStr(), paths: [...set] }));
    } catch (e) {}
}

// Помечаем трек как сыгранный сегодня (вызывается при смене трека)
function _markPlayedToday(audioPath) {
    if (!audioPath) return;
    if (localStorage.getItem('smartNoRepeatToday') === 'false') return;
    const set = _loadTodayPlayed();
    set.add(audioPath);
    _saveTodayPlayed(set);
}

// Фильтрует пул — убирает треки, уже сыгравшие сегодня (если настройка включена)
// allowFallback: если после фильтрации не осталось ни одного трека —
//   true  → вернуть полный пул (лучше повторить, чем молчать; используется при
//           генерации плейлиста "с нуля", чтобы волна не остановилась)
//   false → вернуть пустой массив (используется при автодополнении/refill —
//           там лучше просто не добавлять новые треки в этот заход, чем
//           тихо разрешать повторы)
function _filterTodayPlayed(pool, allowFallback = true) {
    if (localStorage.getItem('smartNoRepeatToday') === 'false') return pool;
    const played = _loadTodayPlayed();
    if (!played.size) return pool;
    const filtered = pool.filter(t => !played.has(_normAudioPath(t.audio ?? '')));
    if (filtered.length > 0) return filtered;
    return allowFallback ? pool : [];
}



// Строим карту средних весов тегов по всему пулу
function _buildTagScoreMap(pool) {
    const tagMap = {};
    pool.forEach(t => {
        const tw = trackWeight(t);
        if (tw === WEIGHT.DISLIKE) return;
        (Array.isArray(t.tags) ? t.tags : []).forEach(tag => {
            if (!tagMap[tag]) tagMap[tag] = { sum: 0, count: 0 };
            tagMap[tag].sum   += tw;
            tagMap[tag].count += 1;
        });
    });
    const result = {};
    Object.entries(tagMap).forEach(([tag, { sum, count }]) => {
        result[tag] = sum / count;
    });
    return result;
}

// Буст трека на основе весов его тегов
function _tagBoost(track, tagScoreMap) {
    const tags = Array.isArray(track.tags) ? track.tags : [];
    if (!tags.length) return 1.0;
    const scores = tags.map(tag => tagScoreMap[tag] ?? WEIGHT.NEUTRAL);
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    return 1.0 + Math.min(0.4, (avg - WEIGHT.NEUTRAL) * 0.4);
}

// Свежесть: треки которые давно не слушал получают небольшой буст.
// Не опускается ниже 1.0 — не должна конфликтовать с listen-бустом в trackWeight.
function _freshnessBoost(audioPath) {
    const ld = _signals.listens[audioPath];
    if (!ld || !ld.total) return 1.2;            // ни разу не слушал — небольшой буст
    return Math.max(1.0, 1.2 - ld.total * 0.04); // плавно угасает к 1.0 на ~5 прослушиваниях
}

function _weightedPick(bucket, tagScoreMap, recentArtists) {
    const ARTIST_WINDOW_PENALTY = 0.15;
    const adjusted = bucket.map(x => {
        const artist  = x.track.artist || '';
        const penalty = (artist && recentArtists.includes(artist)) ? ARTIST_WINDOW_PENALTY : 1.0;
        return { ...x, adjScore: x.score * penalty };
    });
    const total = adjusted.reduce((s, x) => s + x.adjScore, 0);
    let r = Math.random() * total;
    for (let j = 0; j < adjusted.length; j++) {
        r -= adjusted[j].adjScore;
        if (r <= 0) return j;
    }
    return adjusted.length - 1;
}

function _scorePool(pool) {
    const tagScoreMap = _buildTagScoreMap(pool);
    return pool.map(track => {
        const tw = trackWeight(track);
        if (tw === WEIGHT.DISLIKE || tw === 0) return null;
        const audio    = _normAudioPath(track.audio ?? '');
        // _tagBoost не применяем здесь: теги уже учтены в trackWeight через _timeBoost.
        // tagScoreMap используем только для разнообразия в будущем (передаём в _weightedPick).
        const freshMul = _freshnessBoost(audio);
        const randMul  = 0.7 + Math.random() * 0.6;
        return { track, score: tw * freshMul * randMul, tagScoreMap };
    }).filter(Boolean);
}

function _pickN(scored, n) {
    const result        = [];
    const bucket        = [...scored];
    const recentArtists = [];
    const ARTIST_WINDOW = 3;
    const take          = Math.min(n, bucket.length);

    for (let i = 0; i < take; i++) {
        const j = _weightedPick(bucket, null, recentArtists);
        const artist = bucket[j].track.artist || '';
        result.push(bucket[j].track);
        recentArtists.push(artist);
        if (recentArtists.length > ARTIST_WINDOW) recentArtists.shift();
        bucket.splice(j, 1);
    }
    return result;
}

function _generateSmartPlaylist(count = 50) {
    const pool = _filterTodayPlayed(_getPool());
    if (!pool.length) return [];
    const scored = _scorePool(pool);
    if (!scored.length) return pool.slice(0, count);
    return _pickN(scored, count);
}

// Автодополнение: когда остаётся мало треков — тихо добавляем ещё
const SMART_REFILL_THRESHOLD = 5;
const SMART_REFILL_COUNT     = 30;

function _smartMaybeRefill() {
    if (!window.isSmartModeActive || !isTaggedPlaylistActive) return;
    const remaining = currentTrackList.length - currentTrackIndex - 1;
    if (remaining > SMART_REFILL_THRESHOLD) return;

    // Генерируем полностью новый плейлист и добавляем его в хвост,
    // исключая треки, уже стоящие в очереди (чтобы не было дублей подряд).
    const alreadyQueued = new Set(currentTrackList.slice(currentTrackIndex + 1).map(t => t.audio));
    const pool = _filterTodayPlayed(_getPool(), false).filter(t => !alreadyQueued.has(t.audio));
    if (!pool.length) return; // сегодня больше нечего добавить без повторов — подождём до следующего раза

    const scored = _scorePool(pool);
    if (!scored.length) return;

    const extra = _pickN(scored, SMART_REFILL_COUNT);
    currentTrackList.push(...extra);
    window.currentTrackList = currentTrackList;
    console.log(`[SmartPlayer] 🔄 Новый плейлист: добавлено ${extra.length} треков (осталось было ${remaining})`);
}

// ──────────────────────────────────────────────────────────────
//  ПОХОЖИЕ ТРЕКИ (seed-based)
// ──────────────────────────────────────────────────────────────

// Находит N треков, наиболее похожих на заданный, по тегам + весам.
// Используется и для смарт-плеера от "зерна", и для кнопки "Похожие".
function findSimilarTracks(seedTrack, count = 30) {
    const pool  = _filterTodayPlayed(_getPool());
    const seedAudio = _normAudioPath(seedTrack.audio ?? seedTrack.src ?? '');
    const seedTags  = Array.isArray(seedTrack.tags) ? seedTrack.tags.map(t => t.toLowerCase()) : [];

    const dm = _dm();
    const candidates = pool.filter(t => {
        const a = _normAudioPath(t.audio ?? '');
        if (a === seedAudio) return false;                     // сам трек
        if (dm && dm.isBlocked(a)) return false;               // задизлайканные
        return true;
    });

    const scored = candidates.map(t => {
        const tw    = trackWeight(t);
        if (tw === WEIGHT.DISLIKE || tw === 0) return null;

        const tTags = Array.isArray(t.tags) ? t.tags.map(x => x.toLowerCase()) : [];
        const common = tTags.filter(tag => seedTags.includes(tag)).length;
        const union  = new Set([...seedTags, ...tTags]).size;
        const jaccard = union > 0 ? common / union : 0;       // [0..1]

        // Итоговый скор: схожесть тегов (70%) + персональный вес (30%)
        const score = jaccard * 0.7 + Math.min(1, tw / 3) * 0.3 + Math.random() * 0.05;
        return { track: t, score, jaccard };
    }).filter(Boolean);

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, count).map(x => x.track);
}

// Запускает обычный плейлист "от трека": зерно + похожие, без смарт-режима
async function _playSimilarFromSeed(seedTrack) {
    const user = (() => { try { return getCurrentUser(); } catch { return null; } })()
    if (!user) {
        showPlayNotification('Войди в аккаунт', 'Режим "похожие" доступен только авторизованным', 'warning');
        return;
    }

    // Глушим смарт, чтобы он не перехватил автопереход в конце трека
    if (window.isSmartModeActive && window.smartPlayer) {
        window.smartPlayer.softDeactivate();
    }

    if (!window.allTracksWithTags?.length) {
        const loaded = await loadAllTracksWithTags();
        if (!loaded || !window.allTracksWithTags?.length) {
            showPlayNotification('Похожие треки', 'Нет треков для воспроизведения', 'warning');
            return;
        }
    }

    // Ищем полный объект трека с тегами
    const fullSeed = window.allTracksWithTags.find(t =>
        _normAudioPath(t.audio ?? '') === _normAudioPath(seedTrack.audio ?? seedTrack.src ?? '')
    ) || seedTrack;

    const similar = findSimilarTracks(fullSeed, 49);
    const playlist = [fullSeed, ...similar];

    if (!playlist.length) {
        showPlayNotification('Нет треков', 'Не удалось найти похожие треки', 'warning');
        return;
    }

    isTaggedPlaylistActive = true;
    currentContext   = 'tagged-playlist';
    currentTrackList = playlist;
    currentTrackIndex = 0;

    playTrackFromTaggedPlaylist(playlist[0], 0);
    showPlayNotification('Похожие треки', `${fullSeed.title || 'трек'} → ${similar.length} похожих`, 'success');
}

window.playSimilarToCurrentTrack = async function() {
    const track = (typeof currentTrackData !== 'undefined' && currentTrackData) ? currentTrackData : null;
    if (!track) {
        showPlayNotification('Нет трека', 'Сначала запусти любой трек', 'warning');
        return;
    }
    if (typeof closePlayerMoreMenu === 'function') closePlayerMoreMenu();
    if (typeof closeFooterMoreMenu === 'function') closeFooterMoreMenu();
    await _playSimilarFromSeed(track);
};

window.playSimilarToTrack = async function(track) {
    if (!track) return;
    await _playSimilarFromSeed(track);
};



let _initDone = false;

function _smartInit() {
    if (_initDone) return;
    _initDone = true;
    _loadSkipsFromStorage();
    _loadListensFromStorage();
    _loadSignalTs();
    _installAudioListeners();
    _patchFavoriteEvents();
    _patchDislikeEvents();
    _patchRatingEvents();
}

// Восстанавливаем смарт-режим после перезагрузки страницы
function _smartTryRestore() {
    if (localStorage.getItem('smartModeWasActive') !== '1') return;
    // Ждём пока основные данные загрузятся
    const tryRestore = async () => {
        const user = (() => { try { return getCurrentUser(); } catch { return null; } })();
        if (!user) return;

        if (!window.allTracksWithTags || !window.allTracksWithTags.length) {
            await loadAllTracksWithTags();
        }
        if (!window.allTracksWithTags?.length) return;

        // Восстанавливаем состояние без воспроизведения (просто флаги и кнопка)
        window.isSmartModeActive = true;
        isSmartModeActive = true;
        _smartActive = true;
        _smartInit();
        _loadSignals().catch(() => {});
        _smartUpdateButtonState(true);

        // Восстанавливаем плейлист
        const savedIndex = parseInt(localStorage.getItem('smartLastIndex') || '0', 10);

        // Пробуем восстановить точный сохранённый порядок по ID
        let playlist = null;
        try {
            const savedIds  = JSON.parse(localStorage.getItem('smartLastPlaylist') || 'null');
            const savedDate = localStorage.getItem('smartLastPlaylistDate');

            // Восстанавливаем только если плейлист сохранён сегодня
            if (Array.isArray(savedIds) && savedIds.length && savedDate === _todayStr()) {
                const trackMap = {};
                window.allTracksWithTags.forEach(t => { trackMap[t.id] = t; });
                const restored = savedIds.map(id => trackMap[id]).filter(Boolean);
                if (restored.length > 0) playlist = restored;
            }
        } catch (e) {}

        // Если не удалось — генерируем новый
        if (!playlist) playlist = _generateSmartPlaylist();
        if (!playlist.length) return;

        isTaggedPlaylistActive = true;
        currentContext    = 'tagged-playlist';
        currentTrackList  = playlist;
        currentTrackIndex = Math.min(savedIndex, playlist.length - 1);

        console.log('[SmartPlayer] ♻️ Режим восстановлен после перезагрузки');

        // Обновляем карусель — теперь currentTrackList готов
        if (window.innerWidth <= 768 && typeof window.updatePlayerSideCards === 'function') {
            window.updatePlayerSideCards();
        }
    };
    // Запускаем сразу — данные либо уже есть, либо loadAllTracksWithTags() загрузит их
    tryRestore();
}

// ──────────────────────────────────────────────────────────────
//  КНОПКА И АКТИВАЦИЯ
// ──────────────────────────────────────────────────────────────

function _smartUpdateButtonState(active) {
    const btn  = document.getElementById('main-smart-wave-btn');
    const bBtn = document.getElementById('bottom-smart-btn');
    const bIco = document.getElementById('bottom-smart-icon');

    if (btn) {
        btn.style.opacity    = active ? '1'   : '0.6';
        btn.style.transform  = active ? 'scale(1.1)' : 'scale(1)';
        btn.style.boxShadow  = active ? '0 0 12px var(--accent-glow, rgba(0,238,255,0.4))' : 'none';
        btn.style.background = active ? 'var(--accent-10, rgba(0,238,255,0.1))' : 'transparent';
        const svg = btn.querySelector('svg');
        if (svg) svg.style.stroke = active ? 'var(--text-on-primary)' : 'currentColor';
    }
    if (bBtn) {
        bBtn.style.background = active ? 'var(--accent-20, rgba(0,255,157,0.2))' : 'transparent';
        bBtn.style.boxShadow  = active ? '0 0 12px var(--accent-glow)' : 'none';
    }
    if (bIco) {
        bIco.style.filter = active
            ? 'drop-shadow(0 0 8px var(--accent-primary))'
            : 'drop-shadow(0 0 5px var(--accent-glow))';
    }

    // Синхронизируем карточку текущего трека на главной сразу же,
    // не дожидаясь следующей смены трека
    if (typeof updateSmartPlayerCard === 'function') {
        updateSmartPlayerCard();
    }
}

async function _smartActivate() {
    const user = (() => { try { return getCurrentUser(); } catch { return null; } })();
    if (!user) {
        showPlayNotification('Войди в аккаунт', 'Умная волна доступна только авторизованным пользователям', 'warning');
        return;
    }

    window.isSmartModeActive = true;
    isSmartModeActive = true;
    localStorage.setItem('smartModeWasActive', '1');
    _smartUpdateButtonState(true);

    _smartInit();
    await _loadSignals();

    if (!window.allTracksWithTags || window.allTracksWithTags.length === 0) {
        const loaded = await loadAllTracksWithTags();
        if (!loaded || !window.allTracksWithTags?.length) {
            showPlayNotification('Смарт-плеер', 'Нет треков для воспроизведения', 'warning');
            _smartDeactivate();
            return;
        }
    }

    _smartActive = true;

    const playlist = _generateSmartPlaylist();
    if (!playlist.length) {
        showPlayNotification('Нет треков', 'Нет доступных треков', 'warning');
        _smartDeactivate();
        return;
    }

    isTaggedPlaylistActive = true;
    currentContext    = 'tagged-playlist';
    currentTrackList  = playlist;
    currentTrackIndex = 0;

    playTrackFromTaggedPlaylist(playlist[0], 0);
    showPlayNotification('Волна запущена', `Плейлист: ${playlist.length} треков`, 'success');
}

function _smartDeactivate(stopAudio = true) {
    if (!window.isSmartModeActive) return;

    window.isSmartModeActive = false;
    isSmartModeActive = false;
    isTaggedPlaylistActive = false;
    _smartActive = false;
    _listenState.audioPath    = null;
    _listenState.listenedSec  = 0;
    _listenState.segmentStart = null;
    _listenState.paused       = true;
    localStorage.removeItem('smartModeWasActive');
    localStorage.removeItem('smartLastPlaylist');
    localStorage.removeItem('smartLastPlaylistDate');
    _smartUpdateButtonState(false);
    _saveAllSignalsToDB().catch(() => {});

    if (stopAudio) {
        localStorage.setItem('playerStopped', '1');
        try {
            const audio = document.getElementById('audioPlayer') || document.querySelector('audio');
            if (audio) { audio.pause(); audio.src = ''; }
            const footer = document.querySelector('footer');
            if (footer) footer.classList.remove('visible');
        } catch (e) {}
        if (typeof currentContext !== 'undefined') currentContext = null;
        window.currentContext = null;
        showPlayNotification('Волна остановлена', 'Обычный режим', 'info');
    }
}

// Удаление трека из очереди волны = то же, что скип: штраф к коэффициенту трека.
function _smartRegisterQueueRemoval(track) {
    if (!window.isSmartModeActive || !track) return false;
    const audio = _normAudioPath(track.audio ?? track.src ?? '');
    if (!audio) return false;

    _signals.skips[audio] = (_signals.skips[audio] || 0) + 1;
    _saveSkipsToStorage();
    _saveSkipTs(audio);
    _saveSignalsToDB(audio, 'save').catch(() => {});
    console.log(`%c[SmartPlayer] 🗑️ Удалён из очереди (скип): ${audio} → скипов: ${_signals.skips[audio]}`, 'color:#ff9900;font-weight:bold');
    return true;
}

function _smartToggle() {
    if (window.isSmartModeActive) _smartDeactivate(true);
    else _smartActivate();
}

// ──────────────────────────────────────────────────────────────
//  ПУБЛИЧНЫЙ API
// ──────────────────────────────────────────────────────────────

window.smartPlayer = {
    get isActive()    { return !!window.isSmartModeActive; },
    get isSmartMode() { return !!window.isSmartModeActive; },
    activate:          _smartActivate,
    deactivate:        _smartDeactivate,
    toggle:            _smartToggle,
    softDeactivate:    () => _smartDeactivate(false),
    registerQueueRemoval: _smartRegisterQueueRemoval,
    updateButtonState: () => _smartUpdateButtonState(!!window.isSmartModeActive),
    saveAllSignals:    _saveAllSignalsToDB,
    findSimilar:       findSimilarTracks,

    // ── Автопереход при естественном завершении трека ──────────
    next() {
        if (!window.isSmartModeActive) return;
        const list  = window.currentTrackList || currentTrackList;
        const idx   = (typeof currentTrackIndex !== 'undefined') ? currentTrackIndex : -1;
        const next  = list[idx + 1];
        if (next) {
            _smartMaybeRefill();
            if (typeof window.mobileAutoAdvance === 'function' && window.mobileAutoAdvance()) return;
            playTrackFromTaggedPlaylist(next, idx + 1);
        } else {
            // Плейлист кончился — дополняем и продолжаем
            _smartMaybeRefill();
            const updated = window.currentTrackList || currentTrackList;
            const nextAfterRefill = updated[idx + 1];
            if (nextAfterRefill) {
                playTrackFromTaggedPlaylist(nextAfterRefill, idx + 1);
            } else {
                _smartDeactivate(false);
                showPlayNotification('Волна завершена', 'Все треки проиграны', 'info');
            }
        }
    },

    weights: {
        track:       trackWeight,
        tags:        tagWeights,
        loadSignals: _loadSignals,
        signals:     _signals,
        timeZone:    _getCurrentTimeZone,
        timeBoost:   _timeBoost,
    },
};

// ──────────────────────────────────────────────────────────────
//  ТОЧКА ВХОДА — вызывается из main.js
// ──────────────────────────────────────────────────────────────

let _smartBtnInit = false;

function addSmartModeToggle() {
    if (_smartBtnInit) return;

    const card = document.getElementById('wave-player-card');
    if (!card) {
        console.warn('[SmartPlayer] #wave-player-card не найден');
        return;
    }

    _smartBtnInit = true;
    card.addEventListener('click', (e) => {
        e.stopPropagation();
        _smartToggle();
    });
    card.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.stopPropagation();
        _smartToggle();
    });

    console.log('[SmartPlayer] ✅ Блок волны инициализирован');
    _smartTryRestore();
}

// ──────────────────────────────────────────────────────────────
//  УТИЛИТЫ ТЕГИРОВАННОГО ПЛЕЙЛИСТА (для startRandomPlaylist и др.)
// ──────────────────────────────────────────────────────────────

function generateTaggedPlaylist() {
    if (!allTracksWithTags.length) return [];
    taggedQueue = [];
    otherQueue  = [];

    const allowed = _dm()
        ? allTracksWithTags.filter(t => !_dm().isBlocked(t.audio))
        : allTracksWithTags;

    if (!selectedTags.length) {
        taggedQueue = [...allowed];
        return shuffleArrayUnique(taggedQueue);
    }

    allowed.forEach(track => {
        const tt = track.tags || [];
        if (selectedTags.every(tag => tt.includes(tag))) taggedQueue.push(track);
        else if (selectedTags.some(tag => tt.includes(tag))) otherQueue.push(track);
    });

    taggedQueue = shuffleArrayUnique(taggedQueue);
    otherQueue  = shuffleArrayUnique(otherQueue);
    return [...taggedQueue, ...otherQueue];
}

function shuffleArrayUnique(array) {
    const s = [...array];
    for (let i = s.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [s[i], s[j]] = [s[j], s[i]];
    }
    return s;
}

let _loadAllTracksWithTagsPromise = null;
async function loadAllTracksWithTags() {
    if (window.allTracksWithTags?.length) return true;
    if (_loadAllTracksWithTagsPromise) return _loadAllTracksWithTagsPromise;
    _loadAllTracksWithTagsPromise = (async () => {
    try {
        const tracks = await apiGetAllTracksPaged();
        allTracksWithTags = tracks.map(track => ({
            ...track,
            tags: typeof track.tags === 'string'
                ? track.tags.trim().split(',').map(t => t.trim()).filter(Boolean)
                : Array.isArray(track.tags) ? track.tags : [],
            duration: track.duration || 0,
        }));
        window.allTracksWithTags = allTracksWithTags;
        return true;
    } catch {
        allTracksWithTags = [];
        return false;
    } finally {
        _loadAllTracksWithTagsPromise = null;
    }
    })();
    return _loadAllTracksWithTagsPromise;
}

async function startRandomPlaylist() {
    if (window.isSmartModeActive) window.smartPlayer.softDeactivate();

    if (!allTracksWithTags.length) {
        const loaded = await loadAllTracksWithTags();
        if (!loaded || !allTracksWithTags.length) {
            showPlayNotification('Ошибка загрузки', 'Не удалось загрузить треки', 'error');
            return;
        }
    }

    const playlist = generateTaggedPlaylist();
    if (!playlist.length) {
        showPlayNotification('Нет треков', 'Нет доступных треков', 'warning');
        return;
    }

    isTaggedPlaylistActive = true;
    currentContext    = 'tagged-playlist';
    currentTrackList  = playlist;
    currentTrackIndex = 0;

    playTrackFromTaggedPlaylist(playlist[0], 0);

    const msg = selectedTags.length === 0
        ? `Все треки (${playlist.length})`
        : `Со всеми тегами: ${taggedQueue.length} | Остальные: ${otherQueue.length}`;
    showPlayNotification('Плейлист запущен', msg);
}

function loadSelectedTagsFromStorage() {
    const savedTags = localStorage.getItem('selectedTags');
    if (savedTags) {
        selectedTags = JSON.parse(savedTags);
        document.querySelectorAll('#tag-settings-panel .tag-item input[type="checkbox"]').forEach(cb => {
            cb.checked = selectedTags.includes(cb.value);
        });
    }
}

/* ============================================================================
   Section: smart wave and shuffle coordination
   ============================================================================ */

// ============================================================
//  Волна ⇄ Шаффл
//  Пока включена умная волна, перемешивание треков недоступно:
//   • активный шаффл выключается (очередь шаффла сбрасывается);
//   • кнопки шаффла (#shuffleButton и #full-shuffle) блокируются;
//   • клики по ним не доходят до обработчиков плеера.
//  Состояние волны меняется из многих мест (player-smart, storage, albums-page,
//  player-core), поэтому модуль не вешается на каждое из них, а следит за ним сам.
// ============================================================
(function () {
    const SHUFFLE_SEL = '#shuffleButton, #full-shuffle';
    const LOCK_TITLE  = 'Недоступно при включённой волне';

    function isWaveOn() {
        return !!(window.isSmartModeActive || (window.smartPlayer && window.smartPlayer.isActive));
    }

    // Выключает шаффл, НЕ трогая currentTrackList (в нём сейчас плейлист волны).
    function forceShuffleOff() {
        if (!window.isShuffleActive) return;
        window.isShuffleActive = false;
        try { shuffleQueue = []; shuffleQueueIndex = -1; } catch (_) {}
        try { preShuffleTrackList = null; } catch (_) {}
        window.preShuffleTrackList = null;
        window.nextShuffleTrack = null;
        try { localStorage.setItem('shuffleActive', 'false'); } catch (_) {}
        if (typeof savePlayerState === 'function') {
            try { savePlayerState(); } catch (_) {}
        }
        if (typeof window.updatePlayerSideCards === 'function') {
            try { window.updatePlayerSideCards(); } catch (_) {}
        }
    }

    function applyLockState(wave) {
        document.querySelectorAll(SHUFFLE_SEL).forEach((btn) => {
            btn.classList.toggle('shuffle-locked', wave);
            btn.setAttribute('aria-disabled', wave ? 'true' : 'false');
            if (wave) {
                btn.classList.remove('active');
                if (btn.dataset.origTitle === undefined) btn.dataset.origTitle = btn.title || '';
                btn.title = LOCK_TITLE;
            } else if (btn.dataset.origTitle !== undefined) {
                btn.title = btn.dataset.origTitle;
                delete btn.dataset.origTitle;
            }
        });
    }

    let lastWave = null;
    function sync() {
        const wave = isWaveOn();
        if (wave) forceShuffleOff();
        // DOM трогаем только при смене состояния (и всегда, если волна включена —
        // другие скрипты могут вернуть кнопке класс active)
        if (wave || wave !== lastWave) applyLockState(wave);
        lastWave = wave;
    }
    window.syncShuffleWithWave = sync;

    // Блокируем клики по кнопкам шаффла (capture — раньше обработчиков самих кнопок)
    let lastNotify = 0;
    document.addEventListener('click', (e) => {
        const btn = e.target.closest && e.target.closest(SHUFFLE_SEL);
        if (!btn || !isWaveOn()) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        const now = Date.now();
        if (now - lastNotify > 1500 && typeof showPlayNotification === 'function') {
            lastNotify = now;
            try { showPlayNotification('Шаффл недоступен', 'Выключите волну, чтобы перемешивать треки', 'info'); } catch (_) {}
        }
    }, true);

    function start() {
        sync();
        setInterval(sync, 250);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();

/* ============================================================================
   Section: queue panel
   ============================================================================ */

/**
 * ============================================================
 *  ОЧЕРЕДЬ ПРОИГРЫВАНИЯ — визуальная панель
 * ============================================================
 *  Показывает реальный currentTrackList (или shuffleQueue / список
 *  альбома — смотря какой контекст сейчас активен) в виде карточек:
 *   - треки выше текущего — уже сыграли (серые, без взаимодействия)
 *   - трек по центру — играет сейчас (без взаимодействия)
 *   - треки ниже — предстоящие: можно перетаскивать (менять порядок)
 *     и удалять из очереди
 *
 *  Панель не хранит собственную копию очереди — все операции
 *  (перемещение/удаление) выполняются прямо над тем массивом,
 *  который использует плеер (currentTrackList / shuffleQueue /
 *  albumsData[id].tracks), поэтому playNextTrack() сразу видит
 *  изменения.
 * ============================================================
 */

(function () {

    let panelEl = null;
    let bodyEl = null;
    let subEl = null;
    let hasAutoShown = false;
    let manuallyClosed = false; // пользователь нажал "закрыть" — не показывать автоматически

    /* ── Позиция панели (drag) ───────────────────────────────
       Храним { left, top } в px. Если не задано — используются
       дефолтные top/right/bottom из CSS.
    */
    function loadSavedPosition() {
        try {
            const raw = localStorage.getItem('queuePanelPos');
            return raw ? JSON.parse(raw) : null;
        } catch (e) { return null; }
    }

    function savePosition(left, top) {
        try {
            localStorage.setItem('queuePanelPos', JSON.stringify({ left, top }));
        } catch (e) {}
    }

    function applyPosition(pos) {
        if (!pos) return;
        panelEl.style.left = pos.left + 'px';
        panelEl.style.top = pos.top + 'px';
        panelEl.style.right = 'auto';
        panelEl.style.bottom = 'auto';
        // top+bottom в CSS раньше задавали высоту панели (и тем самым включали
        // скролл списка внутри). Без bottom высота ничем не ограничена — панель
        // растягивается под весь список. Возвращаем ограничение через max-height.
        const margin = 16;
        panelEl.style.maxHeight = Math.max(200, window.innerHeight - pos.top - margin) + 'px';
    }

    function clampToViewport(left, top) {
        const w = panelEl.offsetWidth || 320;
        const h = panelEl.offsetHeight || 200;
        const maxLeft = Math.max(4, window.innerWidth - w - 4);
        const maxTop = Math.max(4, window.innerHeight - h - 4);
        return {
            left: Math.min(Math.max(4, left), maxLeft),
            top: Math.min(Math.max(4, top), maxTop),
        };
    }

    /* ── Определяем, какой массив сейчас "источник истины" ──── */
    function getActiveQueueList() {
        if (typeof isShuffleActive !== 'undefined' && isShuffleActive &&
            typeof shuffleQueue !== 'undefined' && shuffleQueue.length) {
            return shuffleQueue;
        }
        if (typeof currentContext !== 'undefined' && currentContext === 'album' &&
            typeof currentAlbumId !== 'undefined' && currentAlbumId &&
            typeof albumsData !== 'undefined' && albumsData[currentAlbumId] &&
            Array.isArray(albumsData[currentAlbumId].tracks)) {
            return albumsData[currentAlbumId].tracks;
        }
        if (typeof currentTrackList !== 'undefined' && Array.isArray(currentTrackList)) {
            return currentTrackList;
        }
        return [];
    }

    function getCurrentIndex(list) {
        if (!currentTrackData) return -1;
        if (typeof isShuffleActive !== 'undefined' && isShuffleActive &&
            typeof window.shuffleQueueIndex === 'number') {
            return window.shuffleQueueIndex;
        }
        return list.findIndex(t => t && currentTrackData &&
            (t.audio === currentTrackData.audio ||
             (t.id != null && currentTrackData.trackId != null && t.id === currentTrackData.trackId)));
    }

    /* ── Разметка панели (создаётся один раз) ───────────────── */
    function ensurePanel() {
        if (panelEl) return panelEl;

        panelEl = document.createElement('div');
        panelEl.id = 'queuePanel';
        panelEl.className = 'qp-hidden';
        panelEl.innerHTML = `
            <div class="qp-header" id="qpHeaderToggle" title="Свернуть / развернуть">
                <div class="qp-header-icon">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="14" y2="12"/><line x1="4" y1="18" x2="10" y2="18"/>
                    </svg>
                </div>
                <div class="qp-header-text">
                    <div class="qp-header-title">Очередь</div>
                    <div class="qp-header-sub" id="qpHeaderSub"></div>
                </div>
                <button class="qp-toggle-btn" id="qpCollapseBtn" title="Свернуть / развернуть">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="18 15 12 9 6 15"/>
                    </svg>
                </button>
                <button class="qp-toggle-btn qp-close-btn" id="qpCloseBtn" title="Закрыть">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                    </svg>
                </button>
            </div>
            <div class="qp-body" id="qpBody"></div>
        `;
        document.body.appendChild(panelEl);
        bodyEl = panelEl.querySelector('#qpBody');
        subEl = panelEl.querySelector('#qpHeaderSub');

        /* ── Скролл внутри qp-body не должен "протекать" на страницу ── */
        bodyEl.addEventListener('wheel', (e) => {
            const atTop = bodyEl.scrollTop <= 0;
            const atBottom = bodyEl.scrollTop + bodyEl.clientHeight >= bodyEl.scrollHeight - 1;
            if ((atTop && e.deltaY < 0) || (atBottom && e.deltaY > 0)) {
                e.preventDefault();
            }
            e.stopPropagation();
        }, { passive: false });

        let touchStartY = 0;
        bodyEl.addEventListener('touchstart', (e) => {
            touchStartY = e.touches[0].clientY;
        }, { passive: true });
        bodyEl.addEventListener('touchmove', (e) => {
            const currentY = e.touches[0].clientY;
            const goingUp = currentY > touchStartY; // палец идёт вниз = контент листается вверх
            const atTop = bodyEl.scrollTop <= 0;
            const atBottom = bodyEl.scrollTop + bodyEl.clientHeight >= bodyEl.scrollHeight - 1;
            if ((atTop && goingUp) || (atBottom && !goingUp)) {
                e.preventDefault();
            }
            e.stopPropagation();
        }, { passive: false });

        const headerEl = panelEl.querySelector('#qpHeaderToggle');
        const collapseBtn = panelEl.querySelector('#qpCollapseBtn');
        const closeBtn = panelEl.querySelector('#qpCloseBtn');

        /* ── Клик по шапке = свернуть/развернуть (но не после перетаскивания) ── */
        let dragMoved = false;
        headerEl.addEventListener('click', (e) => {
            if (e.target.closest('#qpCollapseBtn') || e.target.closest('#qpCloseBtn')) return;
            if (dragMoved) { dragMoved = false; return; }
            toggleCollapse();
        });
        collapseBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleCollapse();
        });
        closeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            manuallyClosed = true;
            panelEl.classList.add('qp-hidden');
        });

        /* ── Перетаскивание за шапку ──────────────────────── */
        let dragging = false, offsetX = 0, offsetY = 0;
        headerEl.addEventListener('pointerdown', (e) => {
            if (e.target.closest('#qpCollapseBtn') || e.target.closest('#qpCloseBtn')) return;
            dragging = true;
            dragMoved = false;
            const rect = panelEl.getBoundingClientRect();
            offsetX = e.clientX - rect.left;
            offsetY = e.clientY - rect.top;
            panelEl.classList.add('qp-dragging-panel');
            headerEl.setPointerCapture(e.pointerId);
        });
        headerEl.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            dragMoved = true;
            const pos = clampToViewport(e.clientX - offsetX, e.clientY - offsetY);
            applyPosition(pos);
        });
        function endDrag(e) {
            if (!dragging) return;
            dragging = false;
            panelEl.classList.remove('qp-dragging-panel');
            if (dragMoved) {
                const rect = panelEl.getBoundingClientRect();
                savePosition(rect.left, rect.top);
            }
        }
        headerEl.addEventListener('pointerup', endDrag);
        headerEl.addEventListener('pointercancel', endDrag);

        if (localStorage.getItem('queuePanelCollapsed') === '1') {
            panelEl.classList.add('qp-collapsed');
        }

        const savedPos = loadSavedPosition();
        if (savedPos) applyPosition(clampToViewport(savedPos.left, savedPos.top));

        window.addEventListener('resize', () => {
            const rect = panelEl.getBoundingClientRect();
            if (panelEl.style.left) applyPosition(clampToViewport(rect.left, rect.top));
        });

        return panelEl;
    }

    function toggleCollapse() {
        panelEl.classList.toggle('qp-collapsed');
        localStorage.setItem('queuePanelCollapsed', panelEl.classList.contains('qp-collapsed') ? '1' : '0');
    }

    function trackIconHtml(track) {
        const cover = track.cover || 'images/logo.png';
        return `style="background-image:url('${cover.replace(/'/g, "\\'")}')"`;
    }

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    /* ── Рендер списка ────────────────────────────────────── */
    function render() {
        if (!panelEl) return;
        const list = getActiveQueueList();
        const idx = getCurrentIndex(list);

        if (!currentTrackData || !list || list.length === 0 || idx === -1) {
            panelEl.classList.add('qp-hidden');
            return;
        }

        // Панель открывается ТОЛЬКО по нажатию кнопки "Очередь" (openQueuePanel).
        // Автоматически при смене трека она больше не показывается — если уже
        // открыта (и не свёрнута), просто обновляем список, состояние
        // видимости (qp-hidden) не трогаем.

        const upcomingCount = list.length - idx - 1;
        subEl.textContent = upcomingCount > 0
            ? `${upcomingCount} трек${pluralSuffix(upcomingCount)} далее`
            : 'Это последний трек';

        let html = '';

        // Уже сыгранные (серые, без взаимодействия)
        const playedStart = Math.max(0, idx - 20); // не рендерим бесконечную историю
        for (let i = playedStart; i < idx; i++) {
            html += renderItem(list[i], 'played');
        }

        // Текущий
        html += renderItem(list[idx], 'current');

        // Предстоящие
        if (upcomingCount > 0) {
            html += `<div class="qp-section-label">Далее в очереди</div>`;
            for (let i = idx + 1; i < list.length; i++) {
                html += renderItem(list[i], 'upcoming', i - idx - 1);
            }
        }

        bodyEl.innerHTML = html;

        attachUpcomingHandlers(list, idx);

        // центрируем текущий трек в поле зрения
        const curEl = bodyEl.querySelector('.qp-item--current');
        if (curEl) curEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }

    function pluralSuffix(n) {
        const n10 = n % 10, n100 = n % 100;
        if (n10 === 1 && n100 !== 11) return '';
        if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return 'а';
        return 'ов';
    }

    function renderItem(track, kind, upcomingIdx) {
        if (!track) return '';
        const title = escapeHtml(track.title || track.trackTitle || 'Без названия');
        const artist = escapeHtml(track.artist || '');
        const coverStyle = trackIconHtml(track);
        const frame = MusicAwards.className('track', track.trackId ?? track.id);

        if (kind === 'current') {
            return `
                <div class="qp-item qp-item--current${frame}">
                    <div class="qp-now-eq"><span></span><span></span><span></span></div>
                    <div class="qp-item-cover" ${coverStyle}></div>
                    <div class="qp-item-info">
                        <div class="qp-item-title">${title}</div>
                        <div class="qp-item-artist">${artist}</div>
                    </div>
                </div>`;
        }

        if (kind === 'played') {
            return `
                <div class="qp-item qp-item--played${frame}">
                    <div class="qp-item-cover" ${coverStyle}></div>
                    <div class="qp-item-info">
                        <div class="qp-item-title">${title}</div>
                        <div class="qp-item-artist">${artist}</div>
                    </div>
                </div>`;
        }

        // upcoming
        return `
            <div class="qp-item qp-item--upcoming${frame}" data-qidx="${upcomingIdx}">
                <div class="qp-drag-handle" title="Перетащить">
                    <svg viewBox="0 0 24 24" fill="currentColor">
                        <circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/>
                        <circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/>
                        <circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/>
                    </svg>
                </div>
                <div class="qp-item-cover" ${coverStyle}></div>
                <div class="qp-item-info">
                    <div class="qp-item-title">${title}</div>
                    <div class="qp-item-artist">${artist}</div>
                </div>
                <button class="qp-item-remove" title="Убрать из очереди">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                    </svg>
                </button>
            </div>`;
    }

    /* ── Удаление / перетаскивание предстоящих треков ───────── */
    function attachUpcomingHandlers(list, currentIdx) {
        const items = Array.from(bodyEl.querySelectorAll('.qp-item--upcoming'));

        items.forEach((el) => {
            const removeBtn = el.querySelector('.qp-item-remove');
            removeBtn.addEventListener('click', () => {
                const relIdx = parseInt(el.dataset.qidx, 10);
                const absIdx = currentIdx + 1 + relIdx;
                const [removed] = list.splice(absIdx, 1);
                // Волна: удаление трека из очереди считается скипом — минусуем его коэффициент
                if (removed && window.smartPlayer && window.smartPlayer.isActive &&
                    typeof window.smartPlayer.registerQueueRemoval === 'function') {
                    window.smartPlayer.registerQueueRemoval(removed);
                }
                render();
            });

            const handle = el.querySelector('.qp-drag-handle');
            handle.addEventListener('pointerdown', (e) => startDrag(e, el, list, currentIdx));
        });
    }

    function startDrag(e, itemEl, list, currentIdx) {
        e.preventDefault();
        const container = bodyEl;
        const allItems = () => Array.from(container.querySelectorAll('.qp-item--upcoming'));

        itemEl.classList.add('qp-dragging');
        itemEl.setPointerCapture(e.pointerId);

        const startY = e.clientY;
        const startRect = itemEl.getBoundingClientRect();
        itemEl.style.position = 'relative';
        itemEl.style.zIndex = 5;

        function onMove(ev) {
            const dy = ev.clientY - startY;
            itemEl.style.transform = `translateY(${dy}px)`;

            const siblings = allItems().filter(el => el !== itemEl);
            const draggedMid = startRect.top + dy + startRect.height / 2;

            for (const sib of siblings) {
                const r = sib.getBoundingClientRect();
                const sibMid = r.top + r.height / 2;
                const draggedIdx = parseInt(itemEl.dataset.qidx, 10);
                const sibIdx = parseInt(sib.dataset.qidx, 10);

                if (draggedIdx < sibIdx && draggedMid > sibMid) {
                    container.insertBefore(itemEl, sib.nextSibling);
                    swapInList(list, currentIdx, draggedIdx, sibIdx);
                    reindexDom(container);
                    itemEl.style.transform = 'translateY(0px)';
                    startRect.top = itemEl.getBoundingClientRect().top;
                    return;
                }
                if (draggedIdx > sibIdx && draggedMid < sibMid) {
                    container.insertBefore(itemEl, sib);
                    swapInList(list, currentIdx, draggedIdx, sibIdx);
                    reindexDom(container);
                    itemEl.style.transform = 'translateY(0px)';
                    startRect.top = itemEl.getBoundingClientRect().top;
                    return;
                }
            }
        }

        function onUp(ev) {
            itemEl.releasePointerCapture(ev.pointerId);
            itemEl.classList.remove('qp-dragging');
            itemEl.style.transform = '';
            itemEl.style.position = '';
            itemEl.style.zIndex = '';
            container.removeEventListener('pointermove', onMove);
            container.removeEventListener('pointerup', onUp);
            container.removeEventListener('pointercancel', onUp);
        }

        container.addEventListener('pointermove', onMove);
        container.addEventListener('pointerup', onUp);
        container.addEventListener('pointercancel', onUp);
    }

    // Переставляет элемент очереди с позиции fromRel на toRel (относительно текущего трека)
    function swapInList(list, currentIdx, fromRel, toRel) {
        const from = currentIdx + 1 + fromRel;
        const to = currentIdx + 1 + toRel;
        const [moved] = list.splice(from, 1);
        list.splice(to, 0, moved);
    }

    // После DOM-перестановки обновляем data-qidx у всех upcoming-элементов по факту их позиции
    function reindexDom(container) {
        Array.from(container.querySelectorAll('.qp-item--upcoming')).forEach((el, i) => {
            el.dataset.qidx = i;
        });
    }

    /* ── Публичный API ────────────────────────────────────── */
    function refreshQueuePanel() {
        ensurePanel();
        render();
    }

    function openQueuePanel() {
        ensurePanel();
        manuallyClosed = false;
        panelEl.classList.remove('qp-collapsed', 'qp-hidden');
        localStorage.setItem('queuePanelCollapsed', '0');
        render();
    }

    window.refreshQueuePanel = refreshQueuePanel;
    window.openQueuePanel = openQueuePanel;

})();
