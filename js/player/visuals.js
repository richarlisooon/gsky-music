/* ============================================================================
   Section: mobile full-screen player
   ============================================================================ */

// ===== КЭШ СТАТУСА ЛАЙКОВ =====
// Единый источник «лайкнут ли трек» для фулл-плеера, мини-плеера (карусель) и
// скрытой кнопки #favoriteButton. Позволяет рисовать лайк мгновенно при смене
// трека (без «снялся → поставился») и защищает от гонок запросов.
window.FavCache = (function () {
    const map = new Map();      // "userId:trackId" -> boolean
    const ver = new Map();      // "userId:trackId" -> счётчик изменений
    const pending = new Map();  // "userId:trackId" -> Promise (дедупликация запросов)

    function uid() {
        try { return (typeof getCurrentUser === 'function' && getCurrentUser()?.id) || 0; }
        catch (e) { return 0; }
    }
    function key(id) { return uid() + ':' + id; }
    function valid(id) { return id !== undefined && id !== null && id !== ''; }

    // Мгновенно: true / false, либо undefined если статус ещё неизвестен
    function peek(id) {
        if (!valid(id)) return undefined;
        const k = key(id);
        return map.has(k) ? map.get(k) : undefined;
    }

    // Запоминаем статус; бумпаем версию, чтобы устаревшие ответы сервера его не затёрли
    function set(id, value) {
        if (!valid(id)) return;
        const k = key(id);
        map.set(k, !!value);
        ver.set(k, (ver.get(k) || 0) + 1);
    }

    // Запрос статуса с сервера. Если за время запроса статус изменили (лайк/дизлайк) — ответ игнорируется.
    function fetchStatus(id) {
        if (!valid(id)) return Promise.resolve(undefined);
        const k = key(id);
        if (pending.has(k)) return pending.get(k);
        const v0 = ver.get(k) || 0;
        const p = Promise.resolve(typeof checkFavoriteStatus === 'function' ? checkFavoriteStatus(id) : null)
            .then(data => {
                if (data && data.isFavorite !== undefined && (ver.get(k) || 0) === v0) {
                    map.set(k, !!data.isFavorite);
                }
                return map.has(k) ? map.get(k) : undefined;
            })
            .catch(() => (map.has(k) ? map.get(k) : undefined))
            .finally(() => pending.delete(k));
        pending.set(k, p);
        return p;
    }

    // Любое изменение избранного в приложении попадает в кэш
    if (typeof EventBus !== 'undefined' && EventBus.EVENTS) {
        EventBus.on(EventBus.EVENTS.FAVORITE_CHANGED, p => {
            if (p && p.trackId !== undefined) set(p.trackId, p.isFavorite);
        });
    }

    return { peek, set, fetch: fetchStatus };
})();

// ===== ОТКРЫТИЕ FULL PLAYER =====
function openFullPlayer() {
    const fullPlayer = document.getElementById('full-player');
    if (!fullPlayer) return;

    fullPlayer.classList.add('active');

    // Сбрасываем инлайн opacity оверлея чтобы CSS-переход сработал
    const overlayEl2 = document.getElementById('full-player-overlay');
    if (overlayEl2) overlayEl2.style.opacity = '';

    // Блокируем скролл фона
    document.body.classList.add('full-player-open');

    // Скрываем бар и футер
    const bar = document.getElementById('bottom-bar-root');
    const footer = document.querySelector('footer');
    if (bar) bar.style.display = 'none';
    if (footer) footer.style.display = 'none';

    updateFullPlayer();
    syncFullPlayButton();
    if (typeof window.fpSyncVolume === 'function') window.fpSyncVolume();

    // Анимируем обложку
    const cover = document.getElementById('full-player-cover');
    if (cover && !audioPlayer.paused) cover.classList.add('playing');
}

// ===== ЗАКРЫТИЕ FULL PLAYER =====
function closeFullPlayer() {
    const fullPlayer = document.getElementById('full-player');
    if (!fullPlayer) return;

    fullPlayer.style.transition = '';
    fullPlayer.style.transform = '';
    fullPlayer.classList.remove('active');
    if (typeof setCoverThemeSource === 'function') setCoverThemeSource('player', null);

    // Разблокируем скролл
    document.body.classList.remove('full-player-open');

    // Возвращаем бар и футер
    const bar = document.getElementById('bottom-bar-root');
    const footer = document.querySelector('footer');
    if (bar && window.innerWidth <= 768) bar.style.display = 'block';
    if (footer && window.innerWidth <= 768) footer.style.display = 'block';

    if (typeof updateBottomMenuVisibility === 'function') updateBottomMenuVisibility();
}

function updateFullPlayerProgress() {
    if (!audioPlayer.duration || isNaN(audioPlayer.duration)) return;
    if (fpSeeking) return; // не обновляем пока пользователь тащит

    const percent = (audioPlayer.currentTime / audioPlayer.duration) * 100;
    fpSetProgress(percent);

    const fullCurrentTime = document.getElementById('full-current-time');
    const fullTotalTime   = document.getElementById('full-total-time');
    if (fullCurrentTime) fullCurrentTime.textContent = formatTime(audioPlayer.currentTime);
    if (fullTotalTime)   fullTotalTime.textContent   = formatTime(audioPlayer.duration);
}

// ── Кастомный seek-бар ────────────────────────────────────────────────────────
let fpSeeking = false;

function fpSetProgress(percent) {
    const fill  = document.getElementById('fp-seek-fill');
    const thumb = document.getElementById('fp-seek-thumb');
    if (!fill || !thumb) return;
    const p = Math.max(0, Math.min(100, percent));
    fill.style.width = p + '%';
    thumb.style.left = p + '%';
}

function fpPosFromEvent(e, track) {
    const rect = track.getBoundingClientRect();
    const cx = e.touches ? e.touches[0].clientX : e.clientX;
    return Math.max(0, Math.min(1, (cx - rect.left) / rect.width));
}

function fpSeekTo(pos) {
    if (!audioPlayer.duration || isNaN(audioPlayer.duration)) return;
    audioPlayer.currentTime = pos * audioPlayer.duration;
    const el = document.getElementById('full-current-time');
    if (el) el.textContent = formatTime(audioPlayer.currentTime);
}

function initFpSeekBar() {
    const track = document.getElementById('fp-seek-track');
    if (!track) return;

    const thumb = document.getElementById('fp-seek-thumb');
    const fill = document.getElementById('fp-seek-fill');

    function showThumb() { if (thumb) thumb.style.opacity = '1'; }
    function hideThumb() { if (thumb) thumb.style.opacity = '0'; }

    function onStart(e) {
        fpSeeking = true;
        showThumb();
        if (fill) fill.style.height = '6px';
        const pos = fpPosFromEvent(e, track);
        fpSetProgress(pos * 100);
        fpSeekTo(pos);
    }
    function onMove(e) {
        if (!fpSeeking) return;
        e.preventDefault();
        const pos = fpPosFromEvent(e, track);
        fpSetProgress(pos * 100);
        fpSeekTo(pos);
    }
    function onEnd() {
        if (!fpSeeking) return;
        fpSeeking = false;
        hideThumb();
        if (fill) fill.style.height = '4px';
    }

    track.addEventListener('touchstart', onStart, { passive: true });
    track.addEventListener('touchmove',  onMove,  { passive: false });
    track.addEventListener('touchend',   onEnd,   { passive: true });
    track.addEventListener('mousedown',  onStart);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup',   onEnd);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initFpSeekBar);
} else {
    initFpSeekBar();
}

function syncFullPlayButton() {
    const isPaused = audioPlayer.paused;
    const fullPlayButton = document.getElementById('full-playButton');
    const cover = document.getElementById('full-player-cover');

    if (!fullPlayButton) return;

    const playIcon = fullPlayButton.querySelector('.play-icon');
    const pauseIcon = fullPlayButton.querySelector('.pause-icon');

    if (playIcon && pauseIcon) {
        playIcon.style.display = isPaused ? 'block' : 'none';
        pauseIcon.style.display = isPaused ? 'none' : 'block';
    } else {
        fullPlayButton.innerHTML = isPaused ? ICO.play : ICO.pause;
    }

    // Анимируем обложку
    if (cover) {
        cover.classList.toggle('playing', !isPaused);
    }
}

function updateFullRepeatButton() {
    const fullRepeatBtn = document.getElementById('full-repeat');
    if (!fullRepeatBtn) return;

    fullRepeatBtn.classList.remove('active', 'one');

    const svg = fullRepeatBtn.querySelector('svg');
    if (!svg) return;

    const paths = svg.querySelectorAll('path');
    const circle = svg.querySelector('circle');

    svg.removeAttribute('fill');
    paths.forEach(path => {
        path.setAttribute('stroke', 'currentColor');
        path.setAttribute('fill', 'none');
    });
    if (circle) {
        circle.setAttribute('fill', 'currentColor');
    }

    switch (repeatMode) {
        case 'all':
            fullRepeatBtn.classList.add('active');
            fullRepeatBtn.title = 'Повтор всех (включен)';
            paths.forEach(path => path.setAttribute('stroke', '#00eeff'));
            if (circle) circle.setAttribute('fill', '#00eeff');
            break;
        case 'one':
            fullRepeatBtn.classList.add('active', 'one');
            fullRepeatBtn.title = 'Повтор одного (включен)';
            paths.forEach(path => path.setAttribute('stroke', '#ff6b6b'));
            if (circle) circle.setAttribute('fill', '#ff6b6b');
            break;
        case 'off':
            fullRepeatBtn.title = 'Повтор выключен';
            break;
    }
}

function updateFullShuffleButton() {
    const btn = document.getElementById('full-shuffle');
    if (btn) {
        btn.classList.toggle('active', isShuffleActive);
    }
}

function updateFullPlayer() {
    if (!currentTrackData) return;
    
    const cover = currentTrackData.cover || 'images/logo.png';
    const title = currentTrackData.trackTitle || 'Неизвестно';
    const artist = currentTrackData.artist || 'Неизвестно';

    // Тема по обложке живёт только пока плеер открыт
    if (typeof setCoverThemeSource === 'function') {
        const fpOpen = document.getElementById('full-player')?.classList.contains('active');
        setCoverThemeSource('player', fpOpen ? cover : null);
    }

    const coverEl = document.getElementById('full-player-cover');
    const titleEl = document.getElementById('full-player-title');
    const artistEl = document.getElementById('full-player-artist');

    const overlayEl = document.getElementById('full-player-overlay');
    if (coverEl || overlayEl) {
        setCoverImage(coverEl, cover, { extraEl: overlayEl });
        MusicAwards.mark(coverEl, 'track', currentTrackData.trackId ?? currentTrackData.id);
    }
    if (titleEl) {
        titleEl.dataset.rawTitle = title;
        titleEl.textContent = title;
        if (typeof applyMarquee === 'function') applyMarquee(titleEl);
    }
    if (artistEl) {
        artistEl.textContent = artist;
        const _trackId = currentTrackData.trackId || currentTrackData.id;
        if (_trackId && typeof getFeatArtist === 'function') {
            getFeatArtist(_trackId, artist).then(full => {
                if (full !== artist && artistEl) {
                    const parts = full.split(' feat. ');
                    const main  = parts[0];
                    const feats = parts[1] ? parts[1].split(', ') : [];
                    let html = `<span class="artist-link" onclick="loadUserProfileByUsername('${main}')">${main}</span>`;
                    if (feats.length) html += ' <span style="opacity:.6">feat.</span> ' + feats.map(f => `<span class="artist-link" onclick="loadUserProfileByUsername('${f}')">${f}</span>`).join(', ');
                    artistEl.innerHTML = html;
                }
            });
        }
    }

    updateFullPlayerProgress();
    syncFullPlayButton();
    updateFullRepeatButton();
    updateFullShuffleButton();

    if (currentTrackData.trackId) {
        updateFullFavoriteButton(currentTrackData.trackId);
    }
}

// ===== ОБРАБОТЧИКИ =====
document.querySelector('.full-player-close')?.addEventListener('click', closeFullPlayer);

document.getElementById('full-playButton')?.addEventListener('click', function(e) {
    e.preventDefault();
    e.stopPropagation();

    if (audioPlayer.paused) {
        audioPlayer.play()
            .then(() => {
                updatePlayButton(true);
                syncFullPlayButton();
                updateFullPlayer();
            })
            .catch(() => {});
    } else {
        audioPlayer.pause();
        updatePlayButton(false);
        syncFullPlayButton();
        updateFullPlayer();
    }
});

document.getElementById('full-prev')?.addEventListener('click', () => playPreviousTrack());
document.getElementById('full-next')?.addEventListener('click', () => {
    if (isShuffleActive) {
        playRandomTrack();
    } else {
        playNextTrack();
    }
});

document.getElementById('full-repeat')?.addEventListener('click', function(e) {
    e.preventDefault();
    e.stopPropagation();
    toggleRepeatMode();
});

// ── Лайк в фулл-плеере ────────────────────────────────────────────────────────
// Работает сам по себе, а не через клик по скрытому #favoriteButton: тот мог иметь
// устаревший data-track-id / состояние, а проверка статуса с сервера, запущенная
// сразу после клика, прилетала раньше ответа на toggle и откатывала сердце назад.
let fpFavBusy = false;

function fpCurrentTrackId() {
    const cur = (typeof currentTrackData !== 'undefined') ? currentTrackData : null;
    return (cur && (cur.trackId || cur.id)) ||
        document.getElementById('favoriteButton')?.getAttribute('data-track-id') || null;
}

document.getElementById('full-favorite')?.addEventListener('click', async function (e) {
    e.preventDefault();
    e.stopPropagation();
    if (fpFavBusy) return;

    const btn = this;
    const trackId = fpCurrentTrackId();
    if (!trackId) return;

    const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
    if (!user) {
        if (typeof showPlayNotification === 'function') showPlayNotification('Требуется вход', 'Войдите, чтобы добавлять в избранное', 'warning');
        closeFullPlayer();
        if (typeof navigateTo === 'function') navigateTo('login');
        return;
    }

    const wasFav = btn.classList.contains('active');
    const sameTrack = () => String(fpCurrentTrackId()) === String(trackId);

    fpFavBusy = true;
    applyFavoriteState(btn, !wasFav);      // оптимистично
    FavCache.set(trackId, !wasFav);        // инвалидирует «старые» ответы сервера

    try {
        const response = await fetch('../api/toggle_favorite.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                track_id: trackId,
                action: wasFav ? 'remove' : 'add',
                user_id: user.id
            })
        });
        const data = await response.json();
        if (!data.success) throw new Error(data.error || 'Не удалось обновить избранное');

        const isFav = !!data.isFavorite;
        FavCache.set(trackId, isFav);
        if (sameTrack()) applyFavoriteState(btn, isFav);

        // скрытая основная кнопка
        const mainBtn = document.getElementById('favoriteButton');
        if (mainBtn && String(mainBtn.getAttribute('data-track-id')) === String(trackId)) {
            if (typeof ICO !== 'undefined') mainBtn.innerHTML = isFav ? ICO.heartFill : ICO.heart;
            mainBtn.classList.toggle('active', isFav);
        }

        // мини-плеер, профиль, smart-плеер и т.д.
        if (typeof EventBus !== 'undefined') {
            EventBus.emit(EventBus.EVENTS.FAVORITE_CHANGED, { trackId, isFavorite: isFav });
        }

        if (typeof showPlayNotification === 'function') {
            if (isFav) showPlayNotification('Добавлено в избранное', 'Трек сохранён в вашем плейлисте', 'success');
            else       showPlayNotification('Удалено из избранного', 'Трек убран из вашего плейлиста', 'info');
        }
    } catch (err) {
        FavCache.set(trackId, wasFav);
        if (sameTrack()) applyFavoriteState(btn, wasFav);
        if (typeof showPlayNotification === 'function') {
            showPlayNotification('Ошибка', (err && err.message) || 'Не удалось подключиться к серверу', 'error');
        }
    } finally {
        fpFavBusy = false;
    }
});

// Лайк поставили/сняли где-то ещё (мини-плеер, профиль...) — обновляем сердце здесь
if (typeof EventBus !== 'undefined' && EventBus.EVENTS) {
    EventBus.on(EventBus.EVENTS.FAVORITE_CHANGED, p => {
        if (!p || p.trackId === undefined) return;
        const btn = document.getElementById('full-favorite');
        if (!btn || String(p.trackId) !== String(fpCurrentTrackId())) return;
        applyFavoriteState(btn, !!p.isFavorite);
    });
}

async function updateFullFavoriteButton(trackId) {
    const btn = document.getElementById('full-favorite');
    if (!btn || !trackId) return;

    const id = String(trackId);
    const trackChanged = btn.dataset.trackId !== id;
    btn.dataset.trackId = id;

    // 1) Мгновенно рисуем то, что уже знаем — без промежуточного «снятого» лайка
    const cached = FavCache.peek(id);
    if (cached !== undefined) applyFavoriteState(btn, cached);
    else if (trackChanged)    applyFavoriteState(btn, false);   // новый трек, статус пока неизвестен

    if (!trackChanged && cached !== undefined) return;           // уже актуально

    // 2) Сверяем с сервером; перерисовываем только если реально отличается
    const fresh = await FavCache.fetch(id);
    if (fresh === undefined) return;                             // ошибка сети — оставляем как есть
    if (btn.dataset.trackId !== id) return;                      // трек уже сменился
    if (btn.classList.contains('active') !== fresh) applyFavoriteState(btn, fresh);
}

// Экспортируем функции глобально

// ── Закрытие фулл плеера свайпом вниз ──
// Тащим весь плеер вместе с фоном-обложкой; фон не гаснет по прозрачности,
// поэтому при отпускании на полпути ничего не «пропадает».
(function() {
    const fullPlayer = document.getElementById('full-player');
    if (!fullPlayer) return;
    const dragEl = fullPlayer;

    let startY = 0;
    let startX = 0;
    let isDragging = false;
    let currentY = 0;

    fullPlayer.addEventListener('touchstart', function(e) {
        // Не реагируем на тач на интерактивных элементах
        if (e.target.closest('button, input, .progress-container')) return;
        startY = e.touches[0].clientY;
        startX = e.touches[0].clientX;
        isDragging = false;
        currentY = 0;
        dragEl.style.transition = 'none';
    }, { passive: true });

    fullPlayer.addEventListener('touchmove', function(e) {
        if (e.target.closest('button, input, .progress-container')) return;
        const dy = e.touches[0].clientY - startY;
        const dx = e.touches[0].clientX - startX;

        // Только вертикальный свайп вниз
        if (!isDragging && Math.abs(dy) > 10) {
            if (dy > 0 && Math.abs(dy) > Math.abs(dx)) {
                isDragging = true;
            } else {
                return; // горизонтальный или вверх — игнорируем
            }
        }
        if (!isDragging) return;

        currentY = Math.max(0, dy); // только вниз
        dragEl.style.transform = `translateY(${currentY}px)`;
    }, { passive: true });

    function endDrag() {
        if (!isDragging) return;
        isDragging = false;

        if (currentY > 120) {
            dragEl.style.transition = '';
            dragEl.style.transform = '';
            closeFullPlayer();
        } else {
            // Возвращаем на место
            dragEl.style.transition = 'transform 0.3s ease';
            dragEl.style.transform = 'translateY(0)';
            setTimeout(() => { dragEl.style.transition = ''; }, 300);
        }
        currentY = 0;
    }
    fullPlayer.addEventListener('touchend', endDrag);
    fullPlayer.addEventListener('touchcancel', endDrag);
})();


// ── Громкость в фулл-плеере ───────────────────────────────────────────────────
// Строится из JS и вставляется перед нижним рядом кнопок. Источник правды —
// audioPlayer.volume / скрытый #volumeSlider (его же использует сохранение
// состояния), поэтому все изменения идут через него.
// На iOS Safari громкость <audio> программно менять нельзя (системное ограничение),
// поэтому там блок скрыт — пользователь регулирует громкость кнопками телефона.
(function () {
    const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    const SVG = (inner) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
    const SPEAKER = '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor"/>';
    const ICON = {
        muted: SVG(SPEAKER + '<line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/>'),
        low:   SVG(SPEAKER + '<path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>'),
        high:  SVG(SPEAKER + '<path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>')
    };

    let box, range, bubble, muteBtn, maxBtn;
    let lastLevel = 0.5;      // громкость до отключения звука
    let hideTimer = 0;

    function currentVolume() {
        return (typeof audioPlayer !== 'undefined' && audioPlayer) ? audioPlayer.volume : 1;
    }

    function render(v) {
        if (!box) return;
        const pct = Math.round(v * 100);
        box.style.setProperty('--p', String(pct));
        if (document.activeElement !== range || Number(range.value) !== v) range.value = String(v);
        bubble.textContent = pct + '%';
        range.setAttribute('aria-valuetext', pct + '%');
        box.classList.toggle('is-muted', v === 0);
        box.classList.toggle('is-max', v >= 0.995);
        // Левая иконка всегда «без звука» (динамика с крестиком); состояние видно по красному цвету при v === 0
        if (muteBtn.innerHTML === '') muteBtn.innerHTML = ICON.muted;
        const muteTitle = v === 0 ? 'Включить звук' : 'Выключить звук';
        if (muteBtn.title !== muteTitle) {
            muteBtn.title = muteTitle;
            muteBtn.setAttribute('aria-label', muteTitle);
        }
        if (v > 0.02) lastLevel = v;
    }

    function setVolume(v, persist) {
        v = Math.max(0, Math.min(1, v));
        const src = document.getElementById('volumeSlider');
        if (src) {
            src.value = String(v);
            // обычный путь: handleVolumeInput → audioPlayer.volume, заливка, анимации
            src.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (typeof audioPlayer !== 'undefined' && audioPlayer && audioPlayer.volume !== v) audioPlayer.volume = v;
        render(v);
        if (persist && typeof savePlayerState === 'function') { try { savePlayerState(); } catch (e) { /* не критично */ } }
    }

    function build() {
        const extra = document.querySelector('#full-player .full-player-extra');
        if (!extra || document.getElementById('fp-volume')) return;

        box = document.createElement('div');
        box.id = 'fp-volume';
        box.className = 'fp-volume';
        box.innerHTML =
            '<button type="button" class="fp-vol-btn" id="fp-vol-mute"></button>' +
            '<div class="fp-vol-wrap">' +
                '<div class="fp-vol-bubble" aria-hidden="true">0%</div>' +
                '<input type="range" class="fp-vol-range" id="fp-vol-range" min="0" max="1" step="0.01" aria-label="Громкость">' +
            '</div>' +
            '<button type="button" class="fp-vol-btn" id="fp-vol-max" title="Максимальная громкость" aria-label="Максимальная громкость">' + ICON.high + '</button>';
        extra.parentNode.insertBefore(box, extra);

        range   = box.querySelector('#fp-vol-range');
        bubble  = box.querySelector('.fp-vol-bubble');
        muteBtn = box.querySelector('#fp-vol-mute');
        maxBtn  = box.querySelector('#fp-vol-max');

        if (IS_IOS) { box.hidden = true; return; }

        range.addEventListener('input', () => setVolume(parseFloat(range.value), false));
        range.addEventListener('change', () => setVolume(parseFloat(range.value), true));

        const startDrag = () => { clearTimeout(hideTimer); box.classList.add('is-dragging'); };
        const endDrag = () => { clearTimeout(hideTimer); hideTimer = setTimeout(() => box.classList.remove('is-dragging'), 450); };
        range.addEventListener('pointerdown', startDrag);
        range.addEventListener('touchstart', startDrag, { passive: true });
        window.addEventListener('pointerup', endDrag);
        window.addEventListener('touchend', endDrag, { passive: true });
        window.addEventListener('touchcancel', endDrag, { passive: true });

        muteBtn.addEventListener('click', () => {
            setVolume(currentVolume() === 0 ? (lastLevel || 0.5) : 0, true);
        });
        maxBtn.addEventListener('click', () => setVolume(1, true));

        if (typeof audioPlayer !== 'undefined' && audioPlayer) {
            audioPlayer.addEventListener('volumechange', () => render(currentVolume()));
        }
        render(currentVolume());
    }

    window.fpSyncVolume = function () { if (box) render(currentVolume()); };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
    else build();
})();

window.openFullPlayer = openFullPlayer;
window.closeFullPlayer = closeFullPlayer;
// Синхронизируем кнопку play/pause по событиям аудиоплеера.
// Нужно для случаев когда трек переключается асинхронно (скип, автоперекл.)
// и audioPlayer.paused ещё true в момент вызова syncFullPlayButton().
if (typeof audioPlayer !== 'undefined' && audioPlayer) {
    audioPlayer.addEventListener('play',  () => syncFullPlayButton());
    audioPlayer.addEventListener('pause', () => syncFullPlayButton());
}

/* ============================================================================
   Section: scrolling track titles
   ============================================================================ */

// ══════════════════════════════════════════════════
// БЕГУЩАЯ СТРОКА ДЛЯ ИМЕНИ АРТИСТА В ПЛЕЕРЕ
// ══════════════════════════════════════════════════

(function () {
    const SPEED_PX_PER_SEC = 45; // пикселей в секунду
    const PAUSE_BEFORE_MS  = 1500; // пауза перед стартом (через animation-delay)
    const MIN_OVERFLOW_PX  = 5;   // минимальное переполнение чтобы запустить

    // WeakMap<el, token> — у каждого вызова applyMarquee свой токен поколения.
    // Если пока мы ждём rAF, для того же el прилетел новый вызов — наш токен
    // устаревает, и мы просто ничего не делаем (не трогаем DOM). Это и чинит
    // "гонку": explicit-вызов из player-ui.js/storage.js + отложенный вызов
    // из MutationObserver на тот же textContent-апдейт раньше могли наложиться
    // друг на друга и задублировать текст ещё раз поверх уже задублированного —
    // после нескольких таких наложений --marquee-shift считался по огромной
    // "мусорной" ширине, и во время прокрутки видно большое пустое место.
    const generation = new WeakMap();

    /**
     * Превращает элемент в marquee-контейнер и запускает прокрутку
     * если текст не влезает. При смене текста — вызывать снова.
     *
     * @param {HTMLElement} el  — сам элемент (#now-playing-artist / #full-player-artist)
     */
    function applyMarquee(el) {
        if (!el) return;

        const myGen = (generation.get(el) || 0) + 1;
        generation.set(el, myGen);

        // Помечаем "занято" ДО первой же мутации DOM ниже — иначе обсёрвер
        // может среагировать на саму размотку старого marquee-inner раньше,
        // чем мы успеем выставить флаг.
        el.dataset.marqueeBusy = '1';

        // Снимаем старое состояние. Источник текста берём НЕ из .marquee-inner
        // (там могла остаться уже задублированная копия), а из data-атрибута,
        // куда мы сохраняем оригинальный HTML при первом оборачивании.
        el.classList.remove('marquee-wrap');
        el.style.textOverflow = '';

        const oldInner = el.querySelector('.marquee-inner');
        if (oldInner) {
            const original = el.dataset.marqueeSource;
            el.innerHTML = (original !== undefined) ? original : oldInner.innerHTML;
        }
        delete el.dataset.marqueeSource;

        // Два rAF: первый даёт браузеру применить стили, второй — замер
        requestAnimationFrame(() => requestAnimationFrame(() => {
            if (generation.get(el) !== myGen) return; // нас обогнал более новый вызов

            const containerW = el.offsetWidth;
            // Временно снимаем overflow:hidden чтобы scrollWidth был честным
            const prevOverflow = el.style.overflow;
            el.style.overflow = 'visible';
            const contentW = el.scrollWidth;
            el.style.overflow = prevOverflow;
            const overflow   = contentW - containerW;

            if (overflow <= MIN_OVERFLOW_PX) {
                // Текст влезает — просто ellipsis, ничего не делаем
                el.style.textOverflow = 'ellipsis';
                el.removeAttribute('data-marquee-busy');
                return;
            }

            // Сохраняем оригинальный (недублированный) HTML — понадобится при
            // следующей размотке, чтобы не подхватить уже задублированный текст.
            const html = el.innerHTML;
            el.dataset.marqueeSource = html;

            // Оборачиваем содержимое в .marquee-mask > .marquee-inner.
            // .marquee-mask — отдельный слой, на нём висит mask-image (fade по краям).
            // Сам el (например #now-playing-title) маску больше не несёт — на нём
            // висит filter:drop-shadow (легендарное свечение и т.п.), и если бы
            // маска была на том же элементе, что и filter, она обрезала бы
            // свечение сверху/снизу (маска клипует весь рендер элемента, включая
            // то, что filter пытается нарисовать за пределами бокса). Раздельные
            // слои позволяют свечению вылезать свободно, а fade по краям — работать
            // как раньше, без изменения размеров/отступов.
            el.innerHTML = `<span class="marquee-mask"><span class="marquee-inner">${html}</span></span>`;
            el.classList.add('marquee-wrap');

            const inner = el.querySelector('.marquee-inner');

            // Дублируем текст чтобы прокрутка была непрерывной
            inner.innerHTML = inner.innerHTML + '<span style="padding-right:40px"></span>' + inner.innerHTML;

            // Считаем реальную длину одного «прогона» после дублирования
            requestAnimationFrame(() => {
                if (generation.get(el) !== myGen) return; // нас обогнал более новый вызов

                const totalW   = inner.scrollWidth;
                const halfW    = totalW / 2;
                const duration = (halfW / SPEED_PX_PER_SEC).toFixed(2);

                inner.style.setProperty('--marquee-duration', `${duration}s`);
                inner.style.setProperty('--marquee-shift', `-${halfW}px`);
                inner.style.animationDelay = `${PAUSE_BEFORE_MS}ms`;
                inner.classList.add('is-scrolling');
                el.removeAttribute('data-marquee-busy');
            });
        }));
    }

    /**
     * Обновляет текст артиста и применяет marquee.
     * Вызывать вместо прямого .textContent = ... или .innerHTML = ...
     *
     * @param {string} elementId   — 'now-playing-artist' | 'full-player-artist'
     * @param {string} html        — готовый HTML (может содержать <span class="artist-link">)
     */
    function setArtistMarquee(elementId, html) {
        const el = document.getElementById(elementId);
        if (!el) return;
        el.innerHTML = html;
        applyMarquee(el);
    }

    // Экспортируем в window
    window.applyMarquee    = applyMarquee;
    window.setArtistMarquee = setArtistMarquee;

    // ── Патчим места где артист обновляется ────────────────────────────────

    // Ждём DOMContentLoaded чтобы все модули загрузились
    document.addEventListener('DOMContentLoaded', () => {

        // 1. Мини-плеер: #now-playing-title — marquee для названия трека
        const miniTitleEl = document.getElementById('now-playing-title');
        if (miniTitleEl) {
            const obsMiniTitle = new MutationObserver(() => {
                if (miniTitleEl.dataset.marqueeBusy === '1') return;
                if (miniTitleEl.querySelector('.marquee-inner')) return;
                applyMarquee(miniTitleEl);
            });
            obsMiniTitle.observe(miniTitleEl, { childList: true, subtree: true, characterData: true });
        }

        // 2. Мини-плеер: #now-playing-artist — marquee для имени артиста (десктопный футер)
        const miniArtistEl = document.getElementById('now-playing-artist');
        if (miniArtistEl) {
            const obsMiniArtist = new MutationObserver(() => {
                if (miniArtistEl.dataset.marqueeBusy === '1') return;
                if (miniArtistEl.querySelector('.marquee-inner')) return;
                applyMarquee(miniArtistEl);
            });
            obsMiniArtist.observe(miniArtistEl, { childList: true, subtree: true, characterData: true });
        }

        // 3. Фулл-плеер: #full-player-title — marquee для названия трека
        const fullTitleEl = document.getElementById('full-player-title');
        if (fullTitleEl) {
            const obsFullTitle = new MutationObserver(() => {
                if (fullTitleEl.dataset.marqueeBusy === '1') return;
                if (fullTitleEl.querySelector('.marquee-inner')) return;
                applyMarquee(fullTitleEl);
            });
            obsFullTitle.observe(fullTitleEl, { childList: true, subtree: true, characterData: true });
        }

        // 4. Фулл-плеер: #full-player-artist обновляется в mobile-full-player.js
        const fullArtistEl = document.getElementById('full-player-artist');
        if (fullArtistEl) {
            const obsFullArtist = new MutationObserver(() => {
                if (fullArtistEl.dataset.marqueeBusy === '1') return;
                if (fullArtistEl.querySelector('.marquee-inner')) return;
                applyMarquee(fullArtistEl);
            });
            obsFullArtist.observe(fullArtistEl, { childList: true, subtree: true, characterData: true });
        }
    });
})();

/* ============================================================================
   Section: waveform progress
   ============================================================================ */

// ===== LIQUID WAVEFORM PROGRESS BAR =====
// Цвета темы читаем не чаще раза в полсекунды: getComputedStyle в каждом кадре
// (раньше — 4 раза за кадр) заставляет браузер пересчитывать стили.
const _waveColors = { t: 0, a: '#00eeff', s: '#7a04eb' };
function _readWaveColors() {
    const now = performance.now();
    if (now - _waveColors.t > 120) {
        const cs = getComputedStyle(document.documentElement);
        _waveColors.a = cs.getPropertyValue('--accent-primary').trim() || '#00eeff';
        _waveColors.s = cs.getPropertyValue('--accent-secondary').trim() || '#7a04eb';
        _waveColors.t = now;
    }
    return _waveColors;
}

function _waveColorWithAlpha(color, opacity) {
    if (opacity >= 1) return color;
    const rgbMatch = color.match(/^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)/i);
    if (rgbMatch) {
        return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${opacity})`;
    }
    const hex = color.replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(hex)) {
        const r = parseInt(hex[0] + hex[0], 16);
        const g = parseInt(hex[1] + hex[1], 16);
        const b = parseInt(hex[2] + hex[2], 16);
        return `rgba(${r}, ${g}, ${b}, ${opacity})`;
    }
    if (/^[0-9a-f]{6}$/i.test(hex)) {
        const r = parseInt(hex.slice(0, 2), 16);
        const g = parseInt(hex.slice(2, 4), 16);
        const b = parseInt(hex.slice(4, 6), 16);
        return `rgba(${r}, ${g}, ${b}, ${opacity})`;
    }
    return color;
}

function getAccentColor(opacity = 1) {
    return _waveColorWithAlpha(_readWaveColors().a, opacity);
}

function getSecondaryColor(opacity = 1) {
    return _waveColorWithAlpha(_readWaveColors().s, opacity);
}

(function () {
    let canvas, ctx, animFrame;
    let isDragging = false;
    let hoverProgress = -1;
    let phase = 0;
    let phase2 = 0;

    // Переменные для распрямления
    let targetAmplitude = 0;
    let currentAmplitude = 0;

    function isPerfMode() {
        return document.documentElement.classList.contains('perf-mode');
    }

    // ── Обычный (не-волновой) прогресс-бар для режима производительности ──
    function showPlainBar() {
        if (canvas) canvas.style.display = 'none';

        ['progress-wave', 'progressFill'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = '';
        });
        const container = document.querySelector('.progress-container');
        const bg = container && container.querySelector('.progress-bg');
        if (bg) bg.style.display = '';
    }

    function updatePlainBar() {
        // Ничего вручную считать не нужно: обычный #progressFill уже обновляется
        // в player-core.js через transform: scaleX() на каждом timeupdate —
        // это не зависит от волны и работает "из коробки", без доп. нагрузки.
        // Функция оставлена как форс-апдейт для момента переключения режима/seek.
        const player = document.getElementById('audioPlayer');
        const fill = document.getElementById('progressFill');
        if (!player || isNaN(player.duration) || player.duration <= 0) return;
        const progress = player.currentTime / player.duration;
        if (fill) fill.style.transform = `scaleX(${progress})`;
        ensureMobileBg();
        const mobileBg = document.getElementById('mobile-progress-bg');
        if (mobileBg) mobileBg.style.transform = `scaleX(${progress})`;
    }

    // Заливка центральной карточки мини-плеера: живёт внутри активной карточки,
    // под текстом и кнопками, и свайпается вместе с каруселью.
    function ensureMobileBg() {
        if (window.innerWidth > 768) return;
        const card = document.querySelector('.player-side-card--active');
        if (!card) return;
        let mobileBg = document.getElementById('mobile-progress-bg');
        if (!mobileBg) {
            mobileBg = document.createElement('div');
            mobileBg.id = 'mobile-progress-bg';
            mobileBg.className = 'mobile-progress-bg';
        }
        // Карточки пересобираются при смене трека — перекладываем заливку в новую
        if (mobileBg.parentElement !== card) card.appendChild(mobileBg);
    }

    function buildDOM() {
        ensureMobileBg();
        if (isPerfMode()) {
            showPlainBar();
            return;
        }

        const container = document.querySelector('.progress-container');
        if (!container) return;

        ['progress-wave', 'progressFill'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
        const bg = container.querySelector('.progress-bg');
        if (bg) bg.style.display = 'none';

        canvas = document.createElement('canvas');
        canvas.id = 'wave-canvas';
        canvas.style.cssText = `
            position: absolute;
            bottom: 0; left: 0;
            width: 100%;
            height: 200%;
            z-index: 3;
            overflow: visible;
        `;
        container.style.overflow = 'visible';
        container.insertBefore(canvas, container.firstChild);
        ctx = canvas.getContext('2d');
        resize();

    }

    function resize() {
        if (!canvas) return;
        const dpr = window.devicePixelRatio || 1;
        const parent = canvas.parentElement;
        canvas.width  = parent.offsetWidth * dpr;
        canvas.height = parent.offsetHeight * 4 * dpr;
        ctx.scale(dpr, dpr);
    }

    function draw(dt = 16.67) {
        if (!ctx || !canvas) return;

        const dpr = window.devicePixelRatio || 1;
        const W = canvas.width  / dpr;
        const H = canvas.height / dpr;

        const trackH = H / 4;
        const trackY = H - trackH;
        const midY   = trackY + trackH / 2;
        const maxBump = trackY - 2;

        ctx.clearRect(0, 0, W, H);

        const player = getPlayer();
        let progress = 0;
        if (player && !isNaN(player.duration) && player.duration > 0) {
            progress = player.currentTime / player.duration;
        }

        // Заливка активной карточки (карточка пересобирается при смене трека)
        ensureMobileBg();
        const mobileBg = document.getElementById('mobile-progress-bg');
        if (mobileBg) {
            mobileBg.style.transform = `scaleX(${progress})`;
        }

        const isPlaying = player && !player.paused && !player.ended;
        
        // Логика распрямления
        // Движение считаем по времени, а не по числу кадров — на 30fps волна
        // идёт с той же скоростью, что и на 60fps.
        const k = Math.min(dt, 50) / 16.67;
        targetAmplitude = isPlaying ? 1 : 0;
        currentAmplitude += (targetAmplitude - currentAmplitude) * (1 - Math.pow(0.9, k));

        if (isPlaying) phase  -= 0.08 * k;
        if (isPlaying) phase2 -= 0.16 * k;
        
        const fillW = progress * W;

        function localPhaseScale(x) {
            const rel = x / fillW;
            // Плавно уменьшаем амплитуду когда заполненная часть маленькая
            const widthFactor = Math.min(1, fillW / (W * 0.08));
            return Math.pow(Math.sin(rel * Math.PI), 1.5) * currentAmplitude * widthFactor;
        }

        function buildPoints(phaseVal, basePhaseOffset) {
            // Шаг 0.1px давал ~16 000 точек и столько же сегментов кривой на кадр.
            // 1.5px (или W/600 на широких экранах) на глаз неотличим, а точек в ~15 раз меньше.
            const step = Math.max(1.5, W / 600);
            const pts = [];
            let accumPhase = 0;
            for (let i = 0; i <= fillW; i += step) {
                const x = i;
                const scale = localPhaseScale(x);
                accumPhase += (Math.PI * 8 / W) * step * (x < fillW ? 1 : 0); 
                const bh = (Math.sin(accumPhase + phaseVal + basePhaseOffset) + 1) / 2 * scale;
                
                // Добавляем условие для разных волн
                let heightMultiplier = 1;
                // Если это задняя волна (phase2) - делаем её ниже
                if (phaseVal === phase2) {
                    heightMultiplier = 0.6; // 60% от высоты передней
                }
                
                pts.push({ x, y: midY - bh * maxBump * heightMultiplier });
            }
            return pts;
        }

        function buildWavePath(phaseVal, basePhaseOffset) {
            const pts = buildPoints(phaseVal, basePhaseOffset);
            if (!pts.length) return;
            ctx.moveTo(0, midY + trackH / 2);
            ctx.lineTo(0, pts[0].y);

            for (let i = 0; i < pts.length - 1; i++) {
                const mx = (pts[i].x + pts[i + 1].x) / 2;
                const my = (pts[i].y + pts[i + 1].y) / 2;
                ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
            }

            const last = pts[pts.length - 1];
            ctx.lineTo(last.x, last.y);
            ctx.lineTo(fillW, midY);
            ctx.lineTo(fillW, midY + trackH / 2);
            ctx.closePath();
        }

        // Цвета через темы
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(0, midY, W, trackH / 2, trackH / 2);
        ctx.fillStyle = getAccentColor(0.15);
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(0, midY, fillW, trackH / 2, trackH / 4);
        ctx.fillStyle = getAccentColor();
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(0, midY - maxBump, W, maxBump + trackH / 2, trackH / 2);
        ctx.clip();

        if (fillW > 0) {
            // Задняя волна — быстрая, вторичный цвет полупрозрачный
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(0, 0, fillW, H, trackH / 2);
            ctx.clip();
            ctx.beginPath();
            buildWavePath(phase2, 0.3);
            ctx.fillStyle = getSecondaryColor(0.45);
            ctx.fill();
            ctx.restore();

            // Передняя волна — медленная, основной цвет
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(0, 0, fillW, H, trackH / 2);
            ctx.clip();
            ctx.beginPath();
            buildWavePath(phase, -0.6);
            ctx.fillStyle = getAccentColor(0.85);
            ctx.fill();
            ctx.restore();
        }
        ctx.restore();
    }

    let _player = null;
    function getPlayer() {
        return _player || (_player = document.getElementById('audioPlayer'));
    }

    // Рисуем полоску и главную волну в одни и те же кадры браузера.
    const progressSlot = ts => Math.floor(ts * 30 / 1000);
    let lastFrameT = 0;

    function loop(ts) {
        if (isPerfMode()) {
            // В режиме производительности не гоняем requestAnimationFrame —
            // обновление обычной полоски идёт через событие timeupdate (см. init()),
            // это на порядок дешевле, чем перерисовка 60 раз в секунду.
            updatePlainBar();
            animFrame = null;
            return;
        }
        if (typeof ts !== 'number') ts = performance.now();
        if (lastFrameT && progressSlot(ts) === progressSlot(lastFrameT)) {
            animFrame = requestAnimationFrame(loop);
            return;
        }
        const dt = lastFrameT ? ts - lastFrameT : 16.67;
        lastFrameT = ts;
        draw(dt);
        // Продолжаем анимацию только если:
        // - аудио играет, ИЛИ
        // - амплитуда ещё не полностью исчезла (идёт анимация угасания)
        const player = getPlayer();
        const stillAnimating = (player && !player.paused) || currentAmplitude > 0.01;
        if (stillAnimating) {
            animFrame = requestAnimationFrame(loop);
        } else {
            animFrame = null;
            lastFrameT = 0;
        }
    }

    function setupInteractivity() {
        const container = document.querySelector('.progress-container');
        const player = document.getElementById('audioPlayer');
        if (!container || !player) return;

        function posFrom(e) {
            const rect = container.getBoundingClientRect();
            const cx = e.touches ? e.touches[0].clientX : e.clientX;
            return Math.max(0, Math.min(1, (cx - rect.left) / rect.width));
        }

        function seek(pos) {
            if (!isNaN(player.duration) && player.duration > 0) {
                player.currentTime = pos * player.duration;
                // Если анимационный цикл остановлен (трек на паузе),
                // перерисовываем прогресс-бар вручную, иначе он не обновится
                // до следующего play.
                if (isPerfMode()) {
                    updatePlainBar();
                } else if (!animFrame) {
                    draw();
                }
            }
        }

        // На мобилке мини-плеер не мотаем — только фул-плеер
        const isMobile = () => window.innerWidth <= 768;

        container.addEventListener('mousedown', (e) => { if (isMobile()) return; isDragging = true; seek(posFrom(e)); });
        window.addEventListener('mousemove', (e) => { if (isDragging) seek(posFrom(e)); });
        window.addEventListener('mouseup', () => { isDragging = false; });

        container.addEventListener('touchstart', (e) => { if (isMobile()) return; isDragging = true; seek(posFrom(e)); }, {passive:true});
        container.addEventListener('touchmove', (e) => { if (isMobile()) return; if (isDragging) seek(posFrom(e)); }, {passive:true});
        container.addEventListener('touchend', () => { isDragging = false; });
    }

    function init() {
        buildDOM();
        setupInteractivity();
        window.addEventListener('resize', resize);
        loop();

        // Перезапускаем анимацию когда аудио возобновляется (после паузы)
        const audioEl = document.getElementById('audioPlayer');
        if (audioEl) {
            audioEl.addEventListener('play', () => {
                if (isPerfMode()) { updatePlainBar(); return; }
                if (!animFrame) loop();
            });
            audioEl.addEventListener('seeked', () => {
                if (isPerfMode()) { updatePlainBar(); return; }
                if (!animFrame) draw();
            });
        }
    }

    // ── Публичный API: переключение режима без перезагрузки страницы ──
    // Вызывается из настроек при включении/выключении "Режима производительности".
    window.setWaveProgressPerfMode = function (enabled) {
        if (enabled) {
            if (animFrame) {
                cancelAnimationFrame(animFrame);
                animFrame = null;
            }
            showPlainBar();
            updatePlainBar();
        } else {
            // Возвращаемся к волне: пересоздаём canvas, если его ещё нет
            if (!canvas) {
                buildDOM();
            } else {
                canvas.style.display = '';
                const mobileBg = document.getElementById('mobile-progress-bg');
                if (mobileBg) mobileBg.style.display = '';
                ['progress-wave', 'progressFill'].forEach(id => {
                    const el = document.getElementById(id);
                    if (el) el.style.display = 'none';
                });
                const container = document.querySelector('.progress-container');
                const bg = container && container.querySelector('.progress-bg');
                if (bg) bg.style.display = 'none';
            }
            if (!animFrame) loop();
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        setTimeout(init, 100);
    }
})();

/* ============================================================================
   Section: mobile player events
   ============================================================================ */

// ══════════════════════════════════════════════════════════════════
//  МОБИЛЬНАЯ КАРУСЕЛЬ МИНИ-ПЛЕЕРА
//  5 одинаковых карточек. При свайпе:
//  - крайняя карточка с противоположной стороны удаляется
//  - новая карточка с контентом добавляется со стороны свайпа
//  - все карточки всегда имеют один и тот же класс: player-side-card
// ══════════════════════════════════════════════════════════════════

(function () {
    'use strict';

    const PEEK = 16;   // px — сколько видно крайних карточек
    const GAP  = 8;    // px — зазор между карточками
    const N    = 5;    // количество карточек в ленте
    const MID  = 2;    // индекс центральной карточки (0-based)

    let _trk   = null;  // .player-carousel-track
    let _cards  = [];   // массив из N div-ов, _cards[MID] — текущий трек
    let _offset = 0;    // текущий translateX трека

    let _swipeInProgress  = false;
    let _swipeJustFinished = false;
    let _likeBusy = false;   // защита от двойного тапа по лайку

    // ── Ширина одной карточки ─────────────────────────────────────────────────
    function cardW() {
        return window.innerWidth - PEEK * 2;
    }

    // ── translateX чтобы карточка MID стояла в центре ────────────────────────
    function centerX() {
        return -MID * (cardW() + GAP) + PEEK;
    }

    // ── HTML одной карточки (все абсолютно одинаковые) ───────────────────────
    function makeCard(track) {
        const card = document.createElement('div');
        card.className = 'player-side-card';
        card.innerHTML = `
            <div class="player-info-section">
                <div class="fot-art"></div>
                <div class="track-info">
                    <label class="fot-song"></label>
                    <div id="now-playing-artist" class="mini"></div>
                </div>
            </div>
            <div class="player-extra-section">
                <button class="extra-btn" data-track-id="">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="white" stroke="none"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
                </button>
            </div>
            <div class="player-controls-section">
                <div class="control-buttons-row">
                    <button class="control-btn-main play-pause side-play-pause">
                        <svg width="32" height="32" viewBox="0 0 24 24" fill="white" class="play-icon"><path d="M8 6.82v10.36c0 .79.87 1.27 1.54.84l8.14-5.18c.62-.39.62-1.29 0-1.69L9.54 5.98C8.87 5.55 8 6.03 8 6.82z"/></svg>
                        <svg width="32" height="32" viewBox="0 0 24 24" fill="white" class="pause-icon" style="display:none;"><path d="M8 7c0-.55.45-1 1-1s1 .45 1 1v10c0 .55-.45 1-1 1s-1-.45-1-1V7zm7-1c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1s1-.45 1-1V7c0-.55-.45-1-1-1z"/></svg>
                    </button>
                </div>
            </div>`;
        fillCard(card, track);
        return card;
    }

    // ── Заполнить карточку данными трека ─────────────────────────────────────
    function fillCard(card, track) {
        const art     = card.querySelector('.fot-art');
        const title   = card.querySelector('.fot-song');
        const artist  = card.querySelector('.mini');
        const likeBtn = card.querySelector('.extra-btn');

        if (!track) {
            if (art)    art.style.backgroundImage = '';
            if (title)  { title.textContent = ''; title.classList.remove('legendary-text', 'gold-text', 'silver-text', 'bronze-text'); }
            if (artist) artist.textContent = '';
            if (likeBtn){ likeBtn.setAttribute('data-track-id', ''); likeBtn.classList.remove('active'); }
            card.dataset.trackId = '';
            card.style.visibility = 'hidden';
            return;
        }
        card.style.visibility = '';

        const trackId = String(track.id || track.trackId || '');
        card.dataset.trackId = trackId;
        MusicAwards.mark(card, 'track', trackId);

        // Обложка
        if (art) art.style.backgroundImage = track.cover ? `url('${track.cover}')` : '';

        // Название + рейтинг из кэша (эмодзи в названии остаются некрашеными)
        if (title) {
            const rawFotTitle = track.title || track.trackTitle || '—';
            applyRatingColorClass(title, rawFotTitle, '');
            const rating = (window.trackRatingsCache && trackId && window.trackRatingsCache[trackId]) || 0;
            if (rating > 0 && typeof getRatingClass === 'function') {
                const cls = getRatingClass(rating);
                if (cls) applyRatingColorClass(title, rawFotTitle, cls);
            } else if (trackId && typeof apiGetTrackRating === 'function') {
                apiGetTrackRating(trackId).then(r => {
                    if (String(card.dataset.trackId) !== trackId) return;
                    if (window.trackRatingsCache) window.trackRatingsCache[trackId] = r || 0;
                    const cls = (r > 0 && typeof getRatingClass === 'function') ? getRatingClass(r) : '';
                    applyRatingColorClass(title, rawFotTitle, cls);
                }).catch(() => {});
            }
        }

        // Артист + фит
        if (artist) {
            const base  = track.artist || '';
            const feats = (window.featCache && trackId && window.featCache[trackId]) || [];
            artist.textContent = feats.length > 0 ? `${base} feat. ${feats.join(', ')}` : base;

            if (trackId && typeof getFeatArtist === 'function' &&
                (!window.featCache || window.featCache[trackId] === undefined)) {
                getFeatArtist(trackId, base).then(full => {
                    if (String(card.dataset.trackId) !== trackId) return;
                    if (full !== base) artist.textContent = full;
                });
            }
        }

        // Лайк
        if (likeBtn) {
            likeBtn.setAttribute('data-track-id', trackId);
            // Сначала то, что уже известно (кэш → список избранного) — рисуем сразу, без мигания
            const known = _favState(track);
            if (known !== undefined) {
                likeBtn.classList.toggle('active', known);
            } else {
                likeBtn.classList.remove('active');   // статус ещё неизвестен
            }
            // Неизвестное (или ещё не сверенное с сервером) докачиваем и заполняем кэш
            if (trackId && window.FavCache && known === undefined) {
                window.FavCache.fetch(trackId).then(v => {
                    if (v === undefined || String(card.dataset.trackId) !== trackId) return;
                    card.querySelector('.extra-btn')?.classList.toggle('active', v);
                });
            }
        }
    }

    // true / false если статус известен (кэш → список избранного), иначе undefined
    function _favState(track) {
        if (!track) return false;
        const tid = String(track.id || track.trackId || '');
        if (tid && window.FavCache) {
            const c = window.FavCache.peek(tid);
            if (c !== undefined) return c;
        }
        const fav = (typeof favorites !== 'undefined' && Array.isArray(favorites)) ? favorites : [];
        if (fav.length > 0) return _isFav(track);
        return undefined;
    }

    function _isFav(track) {
        if (!track) return false;
        const fav = (typeof favorites !== 'undefined' && Array.isArray(favorites)) ? favorites : [];
        return fav.some(f =>
            (track.id      && f.id      && String(f.id)      === String(track.id)) ||
            (track.trackId && f.trackId && String(f.trackId) === String(track.trackId)) ||
            (track.audio   && f.audio   && f.audio           === track.audio)
        );
    }

    // ── Получить список треков и индекс текущего ──────────────────────────────
    function getListAndIdx() {
        let list, idx;
        if (window.SmartPlayer?.isActive) {
            list = window.SmartPlayer.smartPlaylist;
            idx  = window.SmartPlayer.currentIndex;
        } else if (window.isShuffleActive && window.shuffleQueue?.length > 0) {
            list = window.shuffleQueue;
            idx  = window.shuffleQueueIndex ?? -1;
        } else {
            list = window.currentTrackList || (typeof currentTrackList !== 'undefined' ? currentTrackList : null);
            idx  = -1;
        }

        if (!list || !Array.isArray(list) || list.length === 0) return { list: [], idx: -1 };

        if (idx < 0) {
            const cur = window.currentTrackData || (typeof currentTrackData !== 'undefined' ? currentTrackData : null);
            if (cur?.audio) idx = list.findIndex(t => t?.audio && t.audio === cur.audio);
            if (idx < 0) {
                const src  = window.audioPlayer?.src || '';
                const file = src ? src.split('/').pop() : null;
                if (file) idx = list.findIndex(t => t?.audio && t.audio.endsWith(file));
            }
            if (idx < 0 && cur?.trackId) {
                idx = list.findIndex(t => t?.id && String(t.id) === String(cur.trackId));
            }
        }

        return { list, idx };
    }

    // ── Получить трек по смещению от текущего ────────────────────────────────
    function trackAt(list, idx, offset) {
        const i = idx + offset;
        if (!list || i < 0 || i >= list.length) return null;
        const t = list[i];
        if (!t) return null;
        if (!t.cover) {
            // Обложки своей нет — берём обложку АЛЬБОМА ЭТОГО трека, а не
            // обложку текущего играющего трека (иначе соседние карточки
            // в карусели показывали чужую обложку).
            if (typeof findAlbumByTrack === 'function' && t.audio) {
                const info = findAlbumByTrack(t.audio);
                if (info?.album?.cover) return { ...t, cover: info.album.cover };
            }
        }
        return t;
    }

    // ── Предзагрузка обложек ─────────────────────────────────────────────────
    function preload(tracks) {
        tracks.forEach(t => { if (t?.cover) { const i = new Image(); i.src = t.cover; } });
    }

    // ── Создать viewport + track один раз ────────────────────────────────────
    function ensureDOM() {
        if (_trk) return;

        const footer = document.querySelector('footer');
        if (!footer) return;

        footer.querySelector('.player-carousel-viewport')?.remove();

        const vp = document.createElement('div');
        vp.className = 'player-carousel-viewport';

        const trk = document.createElement('div');
        trk.className = 'player-carousel-track';
        trk.id = 'player-carousel-track';
        vp.appendChild(trk);

        const mainRow = footer.querySelector('.player-main-row');
        footer.insertBefore(vp, mainRow || footer.firstChild);

        _trk = trk;
    }

    // ── Построить/перестроить 5 карточек с нуля ──────────────────────────────
    function buildCarousel() {
        if (window.innerWidth > 768) return;
        if (_swipeInProgress) return;

        ensureDOM();
        if (!_trk) return;

        const { list, idx } = getListAndIdx();

        const tracks = [];
        for (let d = -MID; d <= MID; d++) {
            tracks.push(trackAt(list, idx, d));
        }

        preload(tracks);

        _trk.innerHTML = '';
        _cards = tracks.map(t => makeCard(t));
        _cards.forEach((c, i) => {
            // Только центральная карточка интерактивна
            if (i === MID) c.classList.add('player-side-card--active');
            _trk.appendChild(c);
        });

        _offset = centerX();
        _trk.style.transition = 'none';
        _trk.style.transform  = `translateX(${_offset}px)`;
        void _trk.offsetWidth;

        syncPlayPauseIcon();
    }

    // ── СВАЙП ─────────────────────────────────────────────────────────────────
    function initSwipe() {
        const footer = document.querySelector('footer');
        if (!footer) return;

        // Обработчики вешаем на viewport карусели, а не на footer/player-main-row,
        // чтобы player-main-row не перехватывал события и не перекрывал карусель.
        // Viewport создаётся в ensureDOM(), поэтому ждём его появления.
        function attachToViewport() {
            const vp = footer.querySelector('.player-carousel-viewport');
            if (!vp) {
                // viewport ещё не создан — попробуем после его создания
                return false;
            }

            let startX = 0, startY = 0, curDx = 0;
            let active = false, locked = false, horiz = false;
            let didSwipe = false;

            vp.addEventListener('click', e => {
                if (_swipeInProgress) return;

                // ── Play/Pause на карусели (только мобилка) ───────────────
                if (e.target.closest('.side-play-pause')) {
                    e.stopPropagation();
                    if (typeof handlePlayClick === 'function') handlePlayClick();
                    return;
                }

                // ── Лайк на карусели ──────────────────────────────────────
                const likeBtn = e.target.closest('.extra-btn');
                if (likeBtn) {
                    e.stopPropagation();
                    const tid = likeBtn.getAttribute('data-track-id');
                    if (!tid) return;
                    const currentUser = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
                    if (!currentUser) {
                        if (typeof showPlayNotification === 'function') showPlayNotification('Требуется вход', 'Войдите, чтобы добавлять в избранное', 'warning');
                        if (typeof navigateTo === 'function') navigateTo('login');
                        return;
                    }
                    if (_likeBusy) return;
                    _likeBusy = true;
                    const wasFav = likeBtn.classList.contains('active');
                    likeBtn.classList.toggle('active', !wasFav); // оптимистичный UI
                    if (window.FavCache) window.FavCache.set(tid, !wasFav);
                    const setCardLike = (val) => {
                        // карточки могли быть пересозданы — ищем по trackId
                        _cards.forEach(c => {
                            if (String(c.dataset.trackId) === String(tid)) c.querySelector('.extra-btn')?.classList.toggle('active', val);
                        });
                    };
                    fetch('../api/toggle_favorite.php', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ track_id: tid, action: wasFav ? 'remove' : 'add', user_id: currentUser.id })
                    })
                    .then(r => r.json())
                    .then(data => {
                        if (data.success) {
                            const isFav = !!data.isFavorite;
                            if (window.FavCache) window.FavCache.set(tid, isFav);
                            setCardLike(isFav);
                            if (typeof EventBus !== 'undefined') EventBus.emit(EventBus.EVENTS.FAVORITE_CHANGED, { trackId: tid, isFavorite: isFav });
                        } else {
                            if (window.FavCache) window.FavCache.set(tid, wasFav);
                            setCardLike(wasFav); // откат
                        }
                    })
                    .catch(() => {
                        if (window.FavCache) window.FavCache.set(tid, wasFav);
                        setCardLike(wasFav);
                    })
                    .finally(() => { _likeBusy = false; });
                    return;
                }

                if (e.target.closest('button, input, .favorite-btn, #playButton')) return;
                // Клик по центральной карточке (MID) открывает полный плеер
                const card = e.target.closest('.player-side-card');
                if (!card || card !== _cards[MID]) return;
                if (typeof window.openFullPlayer === 'function') window.openFullPlayer();
            });

            vp.addEventListener('touchstart', e => {
                if (e.target.closest('button, input, .favorite-btn, #playButton')) return;
                const t = e.touches[0];
                startX = t.clientX; startY = t.clientY;
                curDx = 0; active = true; locked = false; horiz = false;
            }, { passive: true });

            vp.addEventListener('touchmove', e => {
                if (!active) return;
                const ddx = e.touches[0].clientX - startX;
                const ddy = e.touches[0].clientY - startY;
                if (!locked) {
                    if (Math.abs(ddx) < 5 && Math.abs(ddy) < 5) return;
                    horiz = Math.abs(ddx) > Math.abs(ddy);
                    locked = true;
                }
                if (!horiz) { active = false; return; }
                e.preventDefault();
                curDx = ddx;

                if (!_trk) return;
                const max = cardW() * 0.6;
                const clamped = Math.sign(curDx) * Math.min(Math.abs(curDx), max);
                _trk.style.transition = 'none';
                _trk.style.transform  = `translateX(${_offset + clamped}px)`;
            }, { passive: false });

            vp.addEventListener('touchend', () => {
                if (!active || !horiz) { active = false; return; }
                active = false;
                if (!_trk) return;

                const threshold = window.innerWidth * 0.2;

                if (curDx < -threshold) {
                    const { list, idx } = getListAndIdx();
                    const next = trackAt(list, idx, 1);
                    if (next) { doSwipe('left', next, list, idx); didSwipe = true; }
                    else       { snapBack(); }
                } else if (curDx > threshold) {
                    const { list, idx } = getListAndIdx();
                    const prev = trackAt(list, idx, -1);
                    if (prev) { doSwipe('right', prev, list, idx); didSwipe = true; }
                    else       { snapBack(); }
                } else {
                    snapBack();
                }
                curDx = 0;
            }, { passive: true });

            return true;
        }

        // ensureDOM() уже вызван перед initSwipe() в init(),
        // поэтому viewport должен существовать. Если нет — MutationObserver подхватит.
        if (!attachToViewport()) {
            const mo = new MutationObserver(() => {
                if (attachToViewport()) mo.disconnect();
            });
            mo.observe(footer, { childList: true, subtree: false });
        }
    }

    function snapBack() {
        if (!_trk) return;
        _trk.style.transition = 'transform 0.28s cubic-bezier(0.25,0.46,0.45,0.94)';
        _trk.style.transform  = `translateX(${_offset}px)`;
    }

    // ── Выполнить свайп ───────────────────────────────────────────────────────
    function doSwipe(dir, targetTrack, list, idx) {
        if (_swipeInProgress) return;
        _swipeInProgress = true;

        const cw   = cardW();
        const step = cw + GAP;

        const _savedAnimate = window.animatePlayPause;
        const _savedUI      = window.updatePlayerUI;
        window.animatePlayPause = () => {};
        window.updatePlayerUI   = () => {};

        // Найти индекс целевого трека
        const ti = list.findIndex(t =>
            (t?.id    && targetTrack.id    && String(t.id)    === String(targetTrack.id)) ||
            (t?.audio && targetTrack.audio && t.audio         === targetTrack.audio)
        );
        const targetIdx = ti >= 0 ? ti : (dir === 'left' ? idx + 1 : idx - 1);

        // Будущие 5 треков вокруг targetIdx
        const future = [];
        for (let d = -MID; d <= MID; d++) future.push(trackAt(list, targetIdx, d));
        preload(future);

        if (dir === 'left') {
            // Добавить карточку справа
            const newCard = makeCard(future[N - 1]);
            _trk.appendChild(newCard);
            _cards.push(newCard);

            // Анимация влево
            _trk.style.transition = 'transform 0.32s cubic-bezier(0.25,0.46,0.45,0.94)';
            _trk.style.transform  = `translateX(${_offset - step}px)`;

            setTimeout(() => {
                // Удалить крайнюю левую
                _cards[0].remove();
                _cards.shift();

                // Обновить контент карточек — пропускаем если трек не изменился
                for (let i = 0; i < N; i++) {
                    const ft = future[i];
                    const ftId = ft ? String(ft.id || ft.trackId || '') : '';
                    if (ftId && _cards[i].dataset.trackId === ftId) {
                        // трек тот же — не трогаем, лайк уже стоит правильно
                    } else {
                        fillCard(_cards[i], ft);
                    }
                    _cards[i].classList.toggle('player-side-card--active', i === MID);
                }

                // Снэп — offset не меняется, DOM вернулся к прежней раскладке
                _trk.style.transition = 'none';
                _trk.style.transform  = `translateX(${_offset}px)`;
                void _trk.offsetWidth;

                _finishSwipe(dir, _savedAnimate, _savedUI);
            }, 320);

        } else {
            // Добавить карточку слева
            const newCard = makeCard(future[0]);
            _trk.insertBefore(newCard, _trk.firstChild);
            _cards.unshift(newCard);

            // Компенсировать сдвиг из-за вставки слева — без анимации
            // Берём реальный текущий transform (юзер мог сдвинуть трек пальцем),
            // а не предполагаемый _offset
            const currentX = parseFloat(_trk.style.transform.replace('translateX(', '')) || _offset;
            _trk.style.transition = 'none';
            _trk.style.transform  = `translateX(${currentX - step}px)`;
            void _trk.offsetWidth;

            // Анимация вправо
            _trk.style.transition = 'transform 0.32s cubic-bezier(0.25,0.46,0.45,0.94)';
            _trk.style.transform  = `translateX(${_offset}px)`;

            setTimeout(() => {
                // Удалить крайнюю правую
                _cards[_cards.length - 1].remove();
                _cards.pop();

                // Обновить контент карточек — пропускаем если трек не изменился
                for (let i = 0; i < N; i++) {
                    const ft = future[i];
                    const ftId = ft ? String(ft.id || ft.trackId || '') : '';
                    if (ftId && _cards[i].dataset.trackId === ftId) {
                        // трек тот же — не трогаем, лайк уже стоит правильно
                    } else {
                        fillCard(_cards[i], ft);
                    }
                    _cards[i].classList.toggle('player-side-card--active', i === MID);
                }

                _trk.style.transition = 'none';
                _trk.style.transform  = `translateX(${_offset}px)`;
                void _trk.offsetWidth;

                _finishSwipe(dir, _savedAnimate, _savedUI);
            }, 320);
        }
    }

    function _finishSwipe(dir, _savedAnimate, _savedUI) {
        _swipeJustFinished = true;
        _swipeInProgress   = false;

        _syncMainRow();

        // Восстанавливаем настоящую updatePlayerUI ДО запуска следующего трека —
        // иначе playNextTrack()/playRandomTrack() вызовут updatePlayerUI() пока
        // она ещё является заглушкой, и обложка/название в full-плеере не обновятся.
        window.updatePlayerUI = _savedUI;

        if (dir === 'left') {
            if (window.SmartPlayer?.isActive)                             window.SmartPlayer.next();
            else if (window.isShuffleActive && typeof window.playRandomTrack === 'function') window.playRandomTrack();
            else if (typeof window.playNextTrack === 'function')          window.playNextTrack();
        } else {
            if (window.SmartPlayer?.isActive)                             window.SmartPlayer.prev();
            else if (typeof window.playPreviousTrack === 'function')      window.playPreviousTrack();
        }

        window.animatePlayPause = _savedAnimate;
        setTimeout(() => { _swipeJustFinished = false; }, 1500);
    }

    // ── Синхронизировать player-main-row с центральной карточкой ─────────────
    function _syncMainRow() {
        const center = _cards[MID];
        if (!center) return;
        const trackId = center.dataset.trackId || '';
        const { list } = getListAndIdx();
        const track = list?.find(t =>
            (t?.id      && String(t.id)      === trackId) ||
            (t?.trackId && String(t.trackId) === trackId)
        );
        if (!track) return;

        const coverEl  = document.getElementById('now-playing-cover');
        MusicAwards.mark(coverEl, 'track', trackId);
        const titleEl  = document.getElementById('now-playing-title');
        const artistEl = document.getElementById('now-playing-artist');
        const likeBtn  = document.getElementById('favoriteButton');

        if (coverEl && track.cover) coverEl.style.backgroundImage = `url('${track.cover}')`;
        if (titleEl) titleEl.textContent = track.title || track.trackTitle || '';
        if (artistEl) {
            const base  = track.artist || '';
            const feats = (window.featCache && trackId && window.featCache[trackId]) || [];
            artistEl.textContent = feats.length > 0 ? `${base} feat. ${feats.join(', ')}` : base;
        }
        if (likeBtn) {
            likeBtn.setAttribute('data-track-id', trackId);
            const known = _favState(track);
            if (known !== undefined) likeBtn.classList.toggle('active', known);
        }
    }

    // ── Синхронизировать иконку play/pause в центральной карточке ────────────
    function syncPlayPauseIcon() {
        const centerCard = _cards[MID];
        if (!centerCard) return;
        const playIcon  = centerCard.querySelector('.play-icon');
        const pauseIcon = centerCard.querySelector('.pause-icon');
        if (!playIcon || !pauseIcon) return;
        const isPlaying = window.audioPlayer && !window.audioPlayer.paused;
        playIcon.style.display  = isPlaying ? 'none'  : '';
        pauseIcon.style.display = isPlaying ? ''      : 'none';
    }

    // ── Хук на смену трека ────────────────────────────────────────────────────
    function hookTitleChange() {
        const titleEl = document.getElementById('now-playing-title');
        if (!titleEl) return;
        new MutationObserver(() => {
            if (_swipeInProgress || _swipeJustFinished) return;
            setTimeout(() => {
                if (_swipeInProgress || _swipeJustFinished) return;
                buildCarousel();
            }, 150);
        }).observe(titleEl, { childList: true, characterData: true, subtree: true });
    }

    // ── Лайки ─────────────────────────────────────────────────────────────────
    function refreshAllLikes() {
        const fav = (typeof favorites !== 'undefined' && Array.isArray(favorites)) ? favorites : [];
        _cards.forEach(card => {
            const btn = card.querySelector('.extra-btn');
            if (!btn) return;
            const tid = card.dataset.trackId;
            if (!tid) return;
            const isFav = fav.some(f =>
                (f.id      && String(f.id)      === tid) ||
                (f.trackId && String(f.trackId) === tid)
            );
            btn.classList.toggle('active', isFav);
        });
    }

    function onFavChanged(payload) {
        if (!payload || payload.trackId === undefined) return;
        if (_swipeInProgress || _swipeJustFinished) return;
        const tid = String(payload.trackId);
        _cards.forEach(card => {
            if (String(card.dataset.trackId) !== tid) return;
            card.querySelector('.extra-btn')?.classList.toggle('active', payload.isFavorite);
        });
        const mainBtn = document.getElementById('favoriteButton');
        if (mainBtn && String(mainBtn.dataset.trackId) === tid) {
            mainBtn.classList.toggle('active', payload.isFavorite);
        }
    }

    function patchFavButton() {
        const orig = window.updateFavoriteButton;
        if (typeof orig !== 'function') return;
        window.updateFavoriteButton = async function(trackId) {
            if (_swipeInProgress || _swipeJustFinished) return;
            const fav = (typeof favorites !== 'undefined' && Array.isArray(favorites)) ? favorites : [];
            const btn = document.getElementById('favoriteButton');
            if (btn && trackId) {
                let isFav = window.FavCache ? window.FavCache.peek(trackId) : undefined;
                if (isFav === undefined && fav.length > 0) {
                    isFav = fav.some(f =>
                        (f.id      && String(f.id)      === String(trackId)) ||
                        (f.trackId && String(f.trackId) === String(trackId))
                    );
                }
                if (isFav !== undefined) {
                    btn.classList.toggle('active', isFav);
                    btn.setAttribute('data-track-id', trackId);
                    return;
                }
            }
            return orig.apply(this, arguments);
        };

        // Блокируем updateFullFavoriteButton на время свайпа — кнопка уже
        // правильно выставлена через fillCard/_syncMainRow, лишние запросы не нужны
        const origFull = window.updateFullFavoriteButton;
        if (typeof origFull === 'function') {
            window.updateFullFavoriteButton = async function(trackId) {
                if (_swipeInProgress || _swipeJustFinished) return;
                return origFull.apply(this, arguments);
            };
        }
    }

    // ── Инициализация ─────────────────────────────────────────────────────────
    function init() {
        if (window.innerWidth > 768) return;

        ensureDOM();
        buildCarousel();
        initSwipe();
        hookTitleChange();
        patchFavButton();

        window.addEventListener('resize', () => {
            if (window.innerWidth <= 768) buildCarousel();
        });

        // Синхронизация иконки play/pause с состоянием плеера
        if (window.audioPlayer) {
            window.audioPlayer.addEventListener('play',  syncPlayPauseIcon);
            window.audioPlayer.addEventListener('pause', syncPlayPauseIcon);
        } else {
            // audioPlayer может ещё не быть готов — ждём
            document.addEventListener('DOMContentLoaded', () => {
                window.audioPlayer?.addEventListener('play',  syncPlayPauseIcon);
                window.audioPlayer?.addEventListener('pause', syncPlayPauseIcon);
            });
        }

        const origLoadFav = window.loadFavoriteTracks;
        if (typeof origLoadFav === 'function') {
            window.loadFavoriteTracks = async function(...args) {
                const r = await origLoadFav.apply(this, args);
                refreshAllLikes();
                return r;
            };
        }
        setTimeout(refreshAllLikes, 500);

        if (typeof EventBus !== 'undefined') {
            EventBus.on(EventBus.EVENTS.FAVORITE_CHANGED, onFavChanged);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        setTimeout(init, 100);
    }

    // ── Публичный API ─────────────────────────────────────────────────────────
    window.updatePlayerSideCards = buildCarousel;

    window._mobileCarousel = {
        get swipeInProgress()   { return _swipeInProgress; },
        get swipeJustFinished() { return _swipeJustFinished; }
    };

    window.mobileAutoAdvance = function() {
        if (window.innerWidth > 768) return false;
        if (!_trk) return false;
        const { list, idx } = getListAndIdx();
        const next = trackAt(list, idx, 1);
        if (!next) return false;
        doSwipe('left', next, list, idx);
        return true;
    };

})();

// ── Resize handler для страницы рейтинга ────────────────────────────────────
let _lastResizeWidth = window.innerWidth;
window.addEventListener('resize', function () {
    const w = window.innerWidth;
    if (w === _lastResizeWidth) return;
    _lastResizeWidth = w;
    if (document.getElementById('rating-page')?.style.display === 'block' && w <= 768) {
        const activeTab = document.querySelector('.rating-tab.active');
        const tabType   = activeTab?.getAttribute('onclick')?.includes('rating') ? 'rating' : 'popular';
        if (typeof switchRatingTab === 'function') switchRatingTab(tabType || 'rating');
    }
});
