/* ============================================================================
   Section: rating sliders and criteria tooltips
   ============================================================================ */

// ========== СИСТЕМА ОЦЕНКИ ТРЕКОВ ==========

const criteriaDescriptions = {
    'text_rhythm': {
        title: 'Текст/Ритм',
        description: 'Один из важнейших критериев. Оценивает качество текста песни (содержание, смысл, грамматика) или ритмическую составляющую в инструментальных треках.'
    },
    'sound': {
        title: 'Звучание',
        description: 'Оценка "качевости" и приятности звучания. Насколько гладко и гармонично звучит произведение, как хорошо подобраны и смешаны звуки.'
    },
    'uniqueness': {
        title: 'Уникальность',
        description: 'Оценка того, насколько уникален и оригинален этот трек. Насколько он отличается от похожих произведений в плане идеи, звучания или подхода.'
    },
    'quality': {
        title: 'Качество звука/голоса',
        description: 'Техническое качество записи. Насколько чистый звук, четкий голос (если есть), отсутствие артефактов. Оценивается в зависимости от жанра.'
    },
    'fullness': {
        title: 'Наполненность/разнообразие',
        description: 'Оценка того, насколько интересно слушать трек. Учитывает развитие композиции, дропы, переходы, смену темпа и насыщенность звука.'
    },
    'atmosphere': {
        title: 'Атмосферность',
        description: 'Насколько глубоко вы погрузились в атмосферу трека. Способность музыки создавать определенное настроение и эмоциональное состояние.'
    },
    'impression': {
        title: 'Общее впечатление',
        description: 'Ключевой параметр - Ваше общее впечатление от трека (от 1 до 10). Оценивайте трек в целом, не обращая внимание на предыдущие критерии.'
    }
};

function showCriteriaTooltip(element, criteriaKey) {
    const existing = document.querySelector('.criteria-tooltip');
    if (existing) existing.remove();

    const info = criteriaDescriptions[criteriaKey];
    if (!info) return;

    const t = document.createElement('div');
    t.className = 'criteria-tooltip';
    t.innerHTML = '<div class="criteria-tooltip-header">' + info.title + '</div><div class="criteria-tooltip-body">' + info.description + '</div>';
    t.style.position = 'fixed';
    t.style.top = '-9999px';
    t.style.left = '-9999px';
    document.body.appendChild(t);

    const rect = element.getBoundingClientRect();
    const tw = t.offsetWidth;
    const th = t.offsetHeight;

    let top = rect.bottom + 12;
    let left = rect.left - Math.floor(tw / 2) + Math.floor(rect.width / 2);

    if (left + tw > window.innerWidth - 10) left = window.innerWidth - tw - 10;
    if (left < 10) left = 10;
    if (top + th > window.innerHeight - 10) top = rect.top - th - 12;

    t.style.top = top + 'px';
    t.style.left = left + 'px';
}

function hideCriteriaTooltip() {
    const t = document.querySelector('.criteria-tooltip');
    if (t) t.remove();
}


let _tooltipListenersAdded = false;
let _currentTooltipBtn = null;

function initRatingSliders() {
    // Только .criteria-slider (страница рейтинга), НЕ .modal-slider —
    // модальные слайдеры инициализируются в initRateTrackModal (modals.js),
    // чтобы избежать конфликта: cloneNode здесь убивал бы их обработчики.
    document.querySelectorAll('.criteria-slider:not(.modal-slider)').forEach(function(slider) {
        const fresh = slider.cloneNode(true);
        slider.parentNode.replaceChild(fresh, slider);
        const valueDisplay = fresh.nextElementSibling;
        fresh.addEventListener('input', function() {
            valueDisplay.textContent = this.value;
            updateTotalRating();
        });
        valueDisplay.textContent = fresh.value;
    });

    if (!_tooltipListenersAdded) {
        _tooltipListenersAdded = true;

        // mousemove — показываем тултип пока курсор над кнопкой, скрываем как только ушёл
        document.addEventListener('mousemove', function(e) {
            const btn = e.target.closest('.rc-info-btn[data-info]');
            if (btn) {
                if (_currentTooltipBtn !== btn) {
                    _currentTooltipBtn = btn;
                    showCriteriaTooltip(btn, btn.getAttribute('data-info'));
                }
            } else {
                if (_currentTooltipBtn) {
                    _currentTooltipBtn = null;
                    hideCriteriaTooltip();
                }
            }
        });

        // Клик для мобильных
        document.addEventListener('click', function(e) {
            const btn = e.target.closest('.rc-info-btn[data-info]');
            if (btn) {
                const existing = document.querySelector('.criteria-tooltip');
                if (existing) {
                    hideCriteriaTooltip();
                } else {
                    showCriteriaTooltip(btn, btn.getAttribute('data-info'));
                }
                e.stopPropagation();
            } else if (!e.target.closest('.criteria-tooltip')) {
                hideCriteriaTooltip();
            }
        });
    }

    updateTotalRating();
}

function addTooltipStyles() {
    if (document.querySelector('style[data-tooltip]')) return;
    const style = document.createElement('style');
    style.setAttribute('data-tooltip', 'true');
    style.textContent = '.criteria-tooltip{position:fixed;background:linear-gradient(135deg,var(--accent-primary) 0%,var(--accent-secondary) 100%);color:#fff;padding:15px;border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.5);max-width:300px;z-index:99999;font-family:var(--font-primary);border:1px solid rgba(255,255,255,.2);pointer-events:none}.criteria-tooltip-header{font-weight:700;font-size:14px;margin-bottom:8px}.criteria-tooltip-body{font-size:12px;line-height:1.5;opacity:.9}';
    document.head.appendChild(style);
}

document.addEventListener('DOMContentLoaded', function() {
    addTooltipStyles();
    initRatingSliders();
});

window.initRatingSliders = initRatingSliders;
window.showCriteriaTooltip = showCriteriaTooltip;
window.hideCriteriaTooltip = hideCriteriaTooltip;

/* ============================================================================
   Section: track raters popover
   ============================================================================ */

// track-raters-popover.js
// Небольшое окно со списком пользователей, оценивших трек, и их оценками.
// Появляется при наведении на рейтинг трека на странице релиза (на тач-устройствах — по тапу).
(function () {
    'use strict';

    const SHOW_DELAY = 180;   // мс до показа при наведении
    const HIDE_DELAY = 220;   // мс до скрытия после ухода курсора
    const CACHE_TTL  = 60000; // мс

    const cache    = new Map(); // trackId -> { ts, data }
    const inflight = new Map(); // trackId -> Promise
    let pop = null;
    let showTimer = null, hideTimer = null;
    let currentBadge = null, currentTrackId = null, renderToken = 0;

    function esc(s) {
        return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function tierClass(rating) {
        if (typeof _albumRatingClass === 'function') return _albumRatingClass(rating).replace('trb-', 'trp-');
        const r = Math.round(parseFloat(rating) * 10) / 10;
        if (r <= 0) return '';
        if (r < 60) return 'trp-bronze';
        if (r < 80) return 'trp-silver';
        if (r < 95) return 'trp-gold';
        return 'trp-legendary';
    }

    async function loadRaters(trackId) {
        const hit = cache.get(trackId);
        if (hit && Date.now() - hit.ts < CACHE_TTL) return hit.data;
        if (inflight.has(trackId)) return inflight.get(trackId);

        const p = fetch('../api/get_track_raters.php?track_id=' + encodeURIComponent(trackId))
            .then(r => r.json())
            .then(d => {
                if (!d || !d.success) throw new Error((d && d.error) || 'load failed');
                cache.set(trackId, { ts: Date.now(), data: d });
                return d;
            })
            .finally(() => inflight.delete(trackId));
        inflight.set(trackId, p);
        return p;
    }

    function ensurePopover() {
        if (pop) return pop;
        pop = document.createElement('div');
        pop.className = 'track-raters-pop';
        pop.setAttribute('role', 'tooltip');
        pop.style.display = 'none';
        pop.addEventListener('mouseenter', () => clearTimeout(hideTimer));
        pop.addEventListener('mouseleave', scheduleHide);
        document.body.appendChild(pop);
        return pop;
    }

    function position() {
        if (!pop || !currentBadge || pop.style.display === 'none') return;
        const r = currentBadge.getBoundingClientRect();
        const pw = pop.offsetWidth, ph = pop.offsetHeight;
        const vw = window.innerWidth, vh = window.innerHeight;
        const gap = 8;

        let left = r.right - pw;                       // выравниваем по правому краю бейджа
        left = Math.max(8, Math.min(left, vw - pw - 8));

        let top = r.bottom + gap;
        let above = false;
        if (top + ph > vh - 8 && r.top - gap - ph >= 8) { top = r.top - gap - ph; above = true; }
        top = Math.max(8, Math.min(top, vh - ph - 8));

        pop.style.left = left + 'px';
        pop.style.top  = top + 'px';
        pop.classList.toggle('above', above);
    }

    function renderBody(data) {
        const me = (() => { try { return getCurrentUser(); } catch (e) { return null; } })();
        const raters = data.raters || [];

        if (!raters.length) {
            return '<div class="trp-head"><span>Оценки трека</span></div><div class="trp-empty">Пока никто не оценил этот трек</div>';
        }

        const rows = raters.map(u => {
            const cls = tierClass(u.rating);
            const isMe = me && String(me.id) === String(u.user_id);
            return `<div class="trp-row${isMe ? ' trp-me' : ''}" data-user-id="${u.user_id}">
                <span class="trp-avatar" style="background-image:url('${esc(u.avatar).replace(/'/g, '%27')}')"></span>
                <span class="trp-name">${esc(u.username)}${isMe ? '<span class="trp-you">вы</span>' : ''}</span>
                <span class="trp-rating ${cls}">${Number(u.rating).toFixed(1)}</span>
            </div>`;
        }).join('');

        return `<div class="trp-head"><span>Оценки трека</span><span class="trp-count">${data.count}</span></div>
                <div class="trp-list">${rows}</div>`;
    }

    async function show(badge, track) {
        clearTimeout(hideTimer);
        clearTimeout(showTimer);
        const trackId = track && track.id;
        if (!trackId) return;

        const el = ensurePopover();
        currentBadge = badge;
        currentTrackId = trackId;
        const token = ++renderToken;

        const cached = cache.get(trackId);
        if (cached && Date.now() - cached.ts < CACHE_TTL) {
            el.innerHTML = renderBody(cached.data);
        } else {
            el.innerHTML = '<div class="trp-head"><span>Оценки трека</span></div><div class="trp-empty">Загрузка…</div>';
        }
        el.style.display = 'block';
        position();
        requestAnimationFrame(() => el.classList.add('open'));

        if (!cached || Date.now() - cached.ts >= CACHE_TTL) {
            try {
                const data = await loadRaters(trackId);
                if (token !== renderToken || el.style.display === 'none') return; // уже закрыли / открыли другой
                el.innerHTML = renderBody(data);
                position();
            } catch (e) {
                if (token !== renderToken) return;
                el.innerHTML = '<div class="trp-head"><span>Оценки трека</span></div><div class="trp-empty">Не удалось загрузить оценки</div>';
                position();
            }
        }
    }

    function hide() {
        clearTimeout(showTimer);
        clearTimeout(hideTimer);
        renderToken++;
        if (!pop) return;
        pop.classList.remove('open');
        pop.style.display = 'none';
        currentBadge = null;
        currentTrackId = null;
    }

    function scheduleHide() {
        clearTimeout(showTimer);
        clearTimeout(hideTimer);
        hideTimer = setTimeout(hide, HIDE_DELAY);
    }

    // Клик по пользователю в списке → его профиль
    document.addEventListener('click', (e) => {
        const row = e.target.closest && e.target.closest('.track-raters-pop .trp-row');
        if (row) {
            const id = row.dataset.userId;
            hide();
            if (id && typeof openUserProfile === 'function') openUserProfile(parseInt(id, 10));
            return;
        }
        // Тап/клик вне окна и вне бейджа — закрываем (для тач-устройств)
        if (pop && pop.style.display !== 'none' &&
            !e.target.closest('.track-raters-pop') && !e.target.closest('[data-track-rating-badge]')) {
            hide();
        }
    });

    // Прокрутка страницы/модалки — окно привязано к бейджу, проще закрыть
    window.addEventListener('scroll', (e) => {
        if (pop && pop.style.display !== 'none' && !(pop.contains(e.target))) hide();
    }, true);
    window.addEventListener('resize', hide);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });

    // После новой оценки список устарел
    if (typeof EventBus !== 'undefined' && EventBus.on && EventBus.EVENTS && EventBus.EVENTS.RATING_SUBMITTED) {
        EventBus.on(EventBus.EVENTS.RATING_SUBMITTED, (d) => {
            cache.clear(); // оценки изменились — список устарел
            if (currentTrackId != null && pop && pop.style.display !== 'none') {
                const b = currentBadge, t = { id: currentTrackId };
                show(b, t);
            }
        });
    }

    // Публичная функция: навесить поведение на бейдж рейтинга трека
    window.attachTrackRatersPopover = function (badge, track) {
        if (!badge || !track || badge.dataset.ratersBound === '1') return;
        badge.dataset.ratersBound = '1';

        const canHover = window.matchMedia && window.matchMedia('(hover: hover)').matches;

        if (canHover) {
            badge.addEventListener('mouseenter', () => {
                clearTimeout(hideTimer);
                clearTimeout(showTimer);
                showTimer = setTimeout(() => show(badge, track), SHOW_DELAY);
            });
            badge.addEventListener('mouseleave', scheduleHide);
        }

        // Клик/тап: показать окно и не запускать воспроизведение строки трека
        badge.addEventListener('click', (e) => {
            e.stopPropagation();
            if (currentBadge === badge && pop && pop.style.display !== 'none' && !canHover) { hide(); return; }
            show(badge, track);
        });
    };
})();
