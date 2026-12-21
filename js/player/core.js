/* ============================================================================
   Section: player interface and track rendering
   ============================================================================ */

function updateRepeatButton() {
    // Используем глобальную переменную из config.js
    if (!repeatButton) {
        return;
    }
    

    // Удаляем все классы состояния
    repeatButton.classList.remove('active', 'one');

    // Находим SVG внутри кнопки
    const svg = repeatButton.querySelector('svg');
    if (!svg) {
        return;
    }

    // Находим все элементы внутри SVG
    const paths = svg.querySelectorAll('path');
    const circle = svg.querySelector('circle');

    // Сбрасываем атрибуты   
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
            repeatButton.classList.add('active');
            repeatButton.title = 'Повтор всех (включен)';
            paths.forEach(path => {
                path.setAttribute('stroke', '#00eeff');
            });
            if (circle) {
                circle.setAttribute('fill', '#00eeff');
            }
            break;

        case 'one':
            repeatButton.classList.add('active', 'one');
            repeatButton.title = 'Повтор одного (включен)';
            paths.forEach(path => {
                path.setAttribute('stroke', '#ff6b6b');
            });
            if (circle) {
                circle.setAttribute('fill', '#ff6b6b');
            }
            break;

        case 'off':
            repeatButton.title = 'Повтор выключен';
            paths.forEach(path => {
                path.setAttribute('stroke', 'currentColor');
            });
            if (circle) {
                circle.setAttribute('fill', 'currentColor');
            }
            break;
    }
    
}
function updateVolumeFill() {
    const volumeSlider = document.getElementById('volumeSlider');
    const volumeFill = document.getElementById('volumeFill');
    
    if (!volumeSlider || !volumeFill) return;
    
    // Мгновенное обновление без задержки
    const percent = (volumeSlider.value / volumeSlider.max) * 100;
    volumeFill.style.width = `${percent}%`;
}

// Добавьте обработчик для более плавного обновления
if (volumeSlider) {
    volumeSlider.addEventListener('input', function(e) {
        // Запускаем обновление синхронно, без setTimeout
        updateVolumeFill();
    });
}
async function updateFavoriteButton(trackId) {
    // Не перезаписываем лайк если карусель только что завершила свайп —
    // updateMainCard уже выставил правильное состояние синхронно из favorites.
    // Без этой проверки async-ответ прилетает после снятия _swipeJustFinished
    // и перетирает innerHTML кнопки, визуально сбрасывая лайк.
    if (window._mobileCarousel?.swipeInProgress || window._mobileCarousel?.swipeJustFinished) return;

    const favoriteBtn = document.getElementById('favoriteButton');
    const paint = (isFav) => {
        if (!favoriteBtn) return;
        if (favoriteBtn.classList.contains('active') === !!isFav &&
            String(favoriteBtn.getAttribute('data-track-id')) === String(trackId)) return;   // уже так — не трогаем
        favoriteBtn.innerHTML = isFav ? ICO.heartFill : ICO.heart;
        favoriteBtn.classList.toggle('active', !!isFav);
        favoriteBtn.setAttribute('data-track-id', trackId);
    };

    // Сначала мгновенно из кэша (без «снялся → поставился»), потом сверка с сервером
    const cached = window.FavCache ? window.FavCache.peek(trackId) : undefined;
    if (cached !== undefined) paint(cached);

    let isFav;
    if (window.FavCache) {
        isFav = await window.FavCache.fetch(trackId);
    } else {
        const data = await checkFavoriteStatus(trackId);
        isFav = data ? data.isFavorite : undefined;
    }
    if (isFav === undefined || isFav === null) return;
    if (window._mobileCarousel?.swipeInProgress || window._mobileCarousel?.swipeJustFinished) return;

    paint(isFav);
}

// Глобальные переменные для анимации волны
let waveAnimationFrame = null;
let waveOffset = 0;
let progressWaveCanvas = null;
let progressWaveCtx = null;

function initProgressWave() {
    progressWaveCanvas = document.getElementById('progress-wave');
    if (!progressWaveCanvas) {
        return;
    }
    
    progressWaveCtx = progressWaveCanvas.getContext('2d');
    
    resizeProgressWave();
    window.addEventListener('resize', resizeProgressWave);
}

function resizeProgressWave() {
    if (!progressWaveCanvas) return;
    
    const container = progressWaveCanvas.parentElement;
    if (container) {
        const width = container.offsetWidth;
        const height = container.offsetHeight;
        
        progressWaveCanvas.width = width;
        progressWaveCanvas.height = height;
        
        updateProgressWave();
    }
}

// Старый canvas #progress-wave скрывает wave-progress.js (рисует свою волну),
// но этот код продолжал рисовать в скрытый canvas с shadowBlur 60 раз в секунду.
function isOldWaveHidden() {
    return !progressWaveCanvas || progressWaveCanvas.style.display === 'none';
}

function drawProgressWave(progress = 0) {
    if (!progressWaveCtx || !progressWaveCanvas) return;
    if (isOldWaveHidden()) return;
    
    const ctx = progressWaveCtx;
    const width = progressWaveCanvas.width;
    const height = progressWaveCanvas.height;
    
    if (width === 0 || height === 0) return;
    
    // Очищаем canvas
    ctx.clearRect(0, 0, width, height);
    
    // Граница прогресса
    const progressX = width * (progress / 100);
    
    // Параметры волны
    const amplitude = height * 0.15; // Небольшая амплитуда
    const frequency = 0.04;
    
    // Рисуем волну ТОЛЬКО на заполненной части
    if (progressX > 0) {
        // Рисуем толстую линию с градиентом
        ctx.beginPath();
        
        for (let x = 0; x <= progressX; x++) {
            const y = height/2 + Math.sin(x * frequency + waveOffset) * amplitude;
            
            if (x === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }
        
        // Градиент для линии
        const gradient = ctx.createLinearGradient(0, 0, width, 0);
        gradient.addColorStop(0, 'rgba(0, 238, 255, 1)');
        gradient.addColorStop(1, 'rgba(255, 255, 255, 0.9)');
        
        ctx.strokeStyle = gradient;
        ctx.lineWidth = 4;
        ctx.shadowColor = '#00eeff';
        ctx.shadowBlur = 5;
        ctx.stroke();
        
        // Рисуем вторую, более тонкую линию для объема
        ctx.beginPath();
        for (let x = 0; x <= progressX; x++) {
            const y = height/2 + Math.sin(x * frequency + waveOffset + 0.5) * amplitude * 0.7;
            
            if (x === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }
        
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.lineWidth = 2;
        ctx.shadowBlur = 10;
        ctx.stroke();
    }
    


}

function startWaveAnimation() {
    if (!progressWaveCanvas) initProgressWave();
    
    if (waveAnimationFrame) {
        cancelAnimationFrame(waveAnimationFrame);
        waveAnimationFrame = null;
    }
    // Старая волна скрыта — цикл анимации не нужен
    if (isOldWaveHidden()) return;
    
    // На мобильном ограничиваем волновую анимацию до 30fps
    const _waveMobile = window.innerWidth < 768;
    const _waveInterval = _waveMobile ? 33 : 16; // ~30fps / ~60fps
    let _waveLastTime = 0;

    function animate(ts) {
        if (ts - _waveLastTime < _waveInterval) {
            waveAnimationFrame = requestAnimationFrame(animate);
            return;
        }
        _waveLastTime = ts;
        if (isOldWaveHidden()) { waveAnimationFrame = null; return; }
        waveOffset += _waveMobile ? 0.06 : 0.1;
        
        const progress = (audioPlayer.currentTime / audioPlayer.duration) * 100 || 0;
        drawProgressWave(progress);
        
        waveAnimationFrame = requestAnimationFrame(animate);
    }
    
    animate(0);
}

function stopWaveAnimation() {
    if (waveAnimationFrame) {
        cancelAnimationFrame(waveAnimationFrame);
        waveAnimationFrame = null;
    }
    
    if (progressWaveCtx && progressWaveCanvas) {
        const progress = (audioPlayer.currentTime / audioPlayer.duration) * 100 || 0;
        drawProgressWave(progress);
    }
}

function updateProgressWave() {
    if (!progressWaveCanvas) initProgressWave();
    
    if (!audioPlayer.paused) return;
    
    const progress = (audioPlayer.currentTime / audioPlayer.duration) * 100 || 0;
    drawProgressWave(progress);
}

// ── Управление CPU-тяжёлыми анимациями через play/pause ──────────────────────
// Бесконечные CSS-анимации (.equalizer-animate, .now-playing-pulse, .album-cover-animate,
// .smart-player-glow) держат GPU занятым даже в паузе. Включаем только во время
// воспроизведения и отключаем сразу при паузе.
function setPlayingAnimations(active) {
    const sel = ['.equalizer-animate', '.smart-player-glow', '.album-cover-animate',
                 '.now-playing-pulse', '.playing-indicator', '.progress-glow'];
    sel.forEach(s => {
        document.querySelectorAll(s).forEach(el => {
            el.style.animationPlayState = active ? 'running' : 'paused';
        });
    });
    // Эквалайзер умной волны — крутится только пока реально активна волна,
    // а не при воспроизведении любого трека
    const waveEq = document.getElementById('wave-equalizer');
    if (waveEq) {
        const isSmartActive = !!window.isSmartModeActive || !!(window.smartPlayer && window.smartPlayer.isActive);
        const shouldRun = active && isSmartActive;
        waveEq.querySelectorAll('span').forEach(s => {
            s.style.animationPlayState = shouldRun ? 'running' : 'paused';
        });
    }
    // Класс на body позволяет CSS-правилам реагировать декларативно
    document.body.classList.toggle('audio-playing', active);
}

// Подключаем события
if (audioPlayer) {
    audioPlayer.addEventListener('play', () => { startWaveAnimation(); setPlayingAnimations(true); });
    audioPlayer.addEventListener('pause', () => { stopWaveAnimation(); setPlayingAnimations(false); });
    audioPlayer.addEventListener('seeked', updateProgressWave);
    audioPlayer.addEventListener('timeupdate', updateProgressWave);
    // Инициализируем состояние если плеер уже играет (например, после reload страницы)
    if (!audioPlayer.paused) setPlayingAnimations(true);
}

// Инициализация
document.addEventListener('DOMContentLoaded', () => {
    initProgressWave();
    
    window.addEventListener('resize', () => {
        resizeProgressWave();
        updateProgressWave();
    });
    
    setTimeout(updateProgressWave, 1000);
});
function updatePlayButton(isPlaying) {
    const playBtn = document.getElementById('playButton');
    const fullPlayBtn = document.getElementById('full-playButton');
    
    if (playBtn) {
        const playIcon = playBtn.querySelector('.play-icon');
        const pauseIcon = playBtn.querySelector('.pause-icon');
        
        if (playIcon && pauseIcon) {
            playIcon.style.display = isPlaying ? 'none' : 'block';
            pauseIcon.style.display = isPlaying ? 'block' : 'none';
        } else {
            // Fallback если иконки не найдены
            playBtn.innerHTML = isPlaying ? ICO.pause : ICO.play;
        }
    }

    
    if (typeof animateEqualizer === 'function') {
        animateEqualizer(isPlaying);
    }
}
// Функция для обновления цвета названия трека в плеере
async function updateNowPlayingTitleColor(track) {
    try {
        // Получаем рейтинг трека
        let trackRating = 0;

        // Нормализуем ID — трек может хранить его как .id или .trackId
        const trackId = track.trackId || track.id;

        // 0. Принудительный рейтинг — передаётся из event-bus сразу после оценки
        if (track._forcedRating) {
            trackRating = track._forcedRating;
            if (window.trackRatingsCache && trackId) {
                window.trackRatingsCache[trackId] = trackRating;
            }
        }
        // 1. Сначала проверяем кэш рейтингов (по обоим вариантам ключа)
        else if (window.trackRatingsCache) {
            const cached = window.trackRatingsCache[trackId]
                        ?? window.trackRatingsCache[track.id]
                        ?? window.trackRatingsCache[track.trackId];
            if (cached) trackRating = cached;
        }

        // 2. Ищем в topTracks если кэш не дал результата
        if (!trackRating && topTracks && topTracks.length > 0) {
            const foundTrack = topTracks.find(t =>
                (trackId && (t.id == trackId || t.trackId == trackId)) ||
                (track.audio && t.audio === track.audio)
            );
            if (foundTrack && foundTrack.rating) {
                trackRating = foundTrack.rating;
                // Пишем в кэш чтобы следующий вызов не ходил в topTracks
                if (window.trackRatingsCache && trackId) {
                    window.trackRatingsCache[trackId] = trackRating;
                }
            }
        }

        // 3. Если всё ещё нет — запрашиваем с сервера (всегда, не только если 0)
        if (!trackRating && trackId) {
            try {
                trackRating = await apiGetTrackRating(trackId);
                // Сохраняем в кэш
                if (window.trackRatingsCache && trackRating) {
                    window.trackRatingsCache[trackId] = trackRating;
                }
            } catch (error) {
            }
        }

        // Получаем класс цвета
        const colorClass = getRatingClass(trackRating);

        // Обновляем цвет в маленьком плеере
        updateElementColor(nowPlayingTitle, colorClass, trackRating);

        // Обновляем цвет в большом плеере если он открыт
        const fullPlayerTitle = document.getElementById('full-player-title');
        if (fullPlayerTitle) {
            updateElementColor(fullPlayerTitle, colorClass, trackRating);
        }


    } catch (error) {
    }
}
async function preloadTrackRatings() {
    try {

        // Используем чистую API функцию
        const tracks = await apiGetAllTracksRatings();

        // Создаем кэш рейтингов
        window.trackRatingsCache = {};

        tracks.forEach(track => {
            if (track.id && track.rating) {
                window.trackRatingsCache[track.id] = track.rating;
            }
        });

        // Обновляем цвета в карусели мобильного плеера — она могла отрисоваться
        // до заполнения кэша и показывает карточки без цвета
        if (window.innerWidth <= 768 && typeof window.updatePlayerSideCards === 'function') {
            window.updatePlayerSideCards();
        }
        // Обновляем цвет главного тайтла
        if (window.currentTrackData && typeof updateNowPlayingTitleColor === 'function') {
            updateNowPlayingTitleColor(window.currentTrackData);
        }


    } catch (error) {
        window.trackRatingsCache = {}; // Пустой кэш при ошибке
    }
}
// ── Централизованное обновление обложки — защита от мигания ──────────────────
// Каждый DOM-элемент имеет свой pending Image, чтобы параллельные вызовы
// (мини-плеер + полный плеер) не отменяли загрузку друг друга.
if (!window._coverImgMap) window._coverImgMap = new WeakMap();

function setCoverImage(el, url, opts) {
    if (!el || !url) return;
    opts = opts || {};

    // Отменяем предыдущую загрузку для этого конкретного элемента
    const prev = window._coverImgMap.get(el);
    if (prev) {
        prev.onload = null;
        prev.onerror = null;
        window._coverImgMap.delete(el);
    }

    // Уже стоит эта обложка — не перезагружаем, но обновим extraEl если нужно
    const current = el.style.backgroundImage;
    if (current && current.includes(url)) {
        if (opts.extraEl && !opts.extraEl.style.backgroundImage.includes(url)) {
            opts.extraEl.style.backgroundImage = `url('${url}')`;
        }
        return;
    }

    const img = new Image();
    window._coverImgMap.set(el, img);

    img.onload = () => {
        // Проверяем что этот Image всё ещё актуален для данного элемента
        if (window._coverImgMap.get(el) !== img) return;
        window._coverImgMap.delete(el);

        el.style.backgroundImage = `url('${url}')`;
        if (opts.extraEl) opts.extraEl.style.backgroundImage = `url('${url}')`;
        if (opts.animate) {
            el.classList.remove('cover-change');
            void el.offsetWidth;
            el.classList.add('cover-change');
            setTimeout(() => el.classList.remove('cover-change'), 500);
        }
    };
    img.onerror = () => {
        if (window._coverImgMap.get(el) === img) window._coverImgMap.delete(el);
    };
    img.src = url;
}

function updatePlayerUI(data) {
    if (!data) return;
    MusicAwards.mark(nowPlayingCover, 'track', data.trackId ?? data.id);

    // 1. Обновляем названия и обложку в маленьком плеере
    if (nowPlayingTitle) {
        nowPlayingTitle.dataset.rawTitle = data.trackTitle || data.title;
        nowPlayingTitle.textContent = data.trackTitle || data.title;
        if (typeof applyMarquee === 'function') applyMarquee(nowPlayingTitle);
    }
    
    if (nowPlayingArtist) {
        const artistName = data.artist;
        const trackId = data.trackId || data.id;
        // Используем единую функцию с marquee — не пишем innerHTML напрямую
        if (typeof applyArtistWithFeat === 'function') {
            applyArtistWithFeat(trackId, artistName);
        } else {
            nowPlayingArtist.innerHTML = `<span class="artist-link" onclick="loadUserProfileByUsername('${artistName}')">${artistName}</span>`;
        }
        if (window.innerWidth > 768 && typeof applyMarquee === 'function') applyMarquee(nowPlayingArtist);
    }
    
    if (nowPlayingCover) {
        const coverUrl = data.cover || 'images/logo.png';
        setCoverImage(nowPlayingCover, coverUrl, { animate: true });
    }

    // 2. Показываем футер (плеер), если он был скрыт
    const footer = document.querySelector('footer');
    if (footer) footer.classList.add('visible');

    // 3. Обновляем большой плеер — setCoverImage внутри него не создаст новый Image()
    //    setCoverImage для каждого элемента ведёт свою очередь через _coverImgMap
    if (typeof updateFullPlayer === 'function') {
        updateFullPlayer();
    }
    
    // 4. Красим заголовок, если есть такая логика
    if (typeof updateNowPlayingTitleColor === 'function') {
        updateNowPlayingTitleColor(data);
    }

    // 5. Обновляем кнопку дизлайка под текущий трек
    if (typeof DislikeManager !== 'undefined') {
        DislikeManager.refreshButtons();
    }

    // 6. Обновляем боковые карточки карусели (prev/next трек)
    if (typeof updatePlayerSideCards === 'function') {
        setTimeout(updatePlayerSideCards, 50);
    }

    // 7. Обновляем карточку "Умная волна" на главной, если она на странице
    //    (иначе текущий трек в смарт-режиме не отображался бы там до перезагрузки)
    if (typeof updateSmartPlayerCard === 'function') {
        updateSmartPlayerCard();
    }

    // 8. Обновляем панель "Очередь проигрывания" — трек сменился
    if (typeof window.refreshQueuePanel === 'function') {
        window.refreshQueuePanel();
    }
}
function updateDurationDisplay(currentTime, totalDuration) {
    const currentEl = document.getElementById('now-playing-current');
    const durationElement = document.getElementById('now-playing-duration');

    const current = Math.floor(currentTime);
    const total = Math.floor(totalDuration) || 0;

    if (currentEl) currentEl.textContent = formatDuration(current);
    if (durationElement) durationElement.textContent = formatDuration(total);
}
async function openCurrentTrackAlbum() {
    // Проверяем, что есть текущий трек
    if (!currentTrackData || !currentTrackData.trackId) {
        showPlayNotification('Нет трека', 'Сначала выберите трек', 'warning');
        return;
    }

    try {
        
        // Способ 1: Используем currentAlbumId, если он доступен
        if (currentAlbumId) {
            showAlbumDetail(currentAlbumId);
            return;
        }
        
        // Способ 2: Ищем альбом по треку
        
        // Проходим по всем альбомам
        for (const albumId in albumsData) {
            const album = albumsData[albumId];
            
            // Ищем трек в этом альбоме
            const foundTrack = album.tracks.find(track => 
                track.id === currentTrackData.trackId || 
                track.audio === currentTrackData.audio
            );
            
            if (foundTrack) {
                showAlbumDetail(albumId);
                return;
            }
        }
        
        // Если не нашли в локальных данных, запрашиваем с сервера
        const albumId = await apiGetTrackAlbum(currentTrackData.trackId);
        
        if (albumId) {
            showAlbumDetail(albumId);
        } else {
            showPlayNotification('Альбом не найден', 'Не удалось найти альбом для этого трека', 'error');
        }
        
    } catch (error) {
        showPlayNotification('Ошибка', 'Не удалось открыть альбом', 'error');
    }
}
async function loadUserProfileByUsername(username) {
    
    if (!username || username.trim() === '') {
        return;
    }

    // Просто используем openArtistProfile которая уже всё делает
    await openArtistProfile(username);
}
async function downloadCurrentTrack() {
    if (!currentTrackData || !currentTrackData.audio) {
        showPlayNotification('Ошибка', 'Нет активного трека для скачивания', 'error');
        return;
    }

    const btn  = document.getElementById('downloadTrackButton');
    const btnF = document.getElementById('full-downloadButton');

    // Анимация загрузки
    const loadingSvg = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="animation:spin 1s linear infinite"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>`;
    if (btn)  btn.innerHTML  = loadingSvg;
    if (btnF) btnF.innerHTML = loadingSvg;

    const downloadSvg = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;

    try {
        const response = await fetch(currentTrackData.audio);
        if (!response.ok) throw new Error('Fetch failed');
        const blob = await response.blob();

        const ext      = currentTrackData.audio.split('.').pop().split('?')[0] || 'mp3';
        const artist   = currentTrackData.artist   || 'Unknown Artist';
        const title    = currentTrackData.trackTitle || 'track';
        const filename = `${artist} - ${title}.${ext}`.replace(/[<>:"/\\|?*]/g, '_');

        const url = URL.createObjectURL(blob);
        const a   = document.createElement('a');
        a.href     = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        showPlayNotification('Скачивание', `${title} сохранён`, 'success');
    } catch (e) {
        showPlayNotification('Ошибка', 'Не удалось скачать трек', 'error');
    } finally {
        if (btn)  btn.innerHTML  = downloadSvg;
        if (btnF) btnF.innerHTML = downloadSvg;
    }
}
// ── Поделиться треком ─────────────────────────────────────────────────────────
async function shareCurrentTrack() {
    if (!currentTrackData || !currentTrackData.trackId) {
        showPlayNotification('Ошибка', 'Нет активного трека', 'error');
        return;
    }

    const btn = document.getElementById('full-shareButton');

    // Ищем albumId в локальных данных
    let albumId = null;
    if (typeof albumsData === 'object' && albumsData) {
        for (const [aId, album] of Object.entries(albumsData)) {
            if ((album.tracks || []).find(t => t.id == currentTrackData.trackId)) {
                albumId = aId;
                break;
            }
        }
    }
    // Если не нашли локально — спрашиваем сервер
    if (!albumId && typeof apiGetTrackAlbum === 'function') {
        albumId = await apiGetTrackAlbum(currentTrackData.trackId);
    }

    // Формируем ссылку
    const base = window.location.origin + window.location.pathname;
    let hash;
    if (albumId) {
        hash = `#albums?id=${albumId}&track=${currentTrackData.trackId}`;
    } else {
        hash = `#main?track=${currentTrackData.trackId}`;
    }
    const url = base + hash;

    // Копируем в буфер
    try {
        await navigator.clipboard.writeText(url);
        const title = currentTrackData.trackTitle || 'трек';
        showPlayNotification('Ссылка скопирована', title, 'success');
        if (btn) {
            const orig = btn.innerHTML;
            btn.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
            setTimeout(() => { btn.innerHTML = orig; }, 1500);
        }
    } catch {
        // Fallback для старых браузеров
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        showPlayNotification('Ссылка скопирована', currentTrackData.trackTitle || 'трек', 'success');
    }
}
window.shareCurrentTrack = shareCurrentTrack;

async function shareCurrentAlbum() {
    const albumId = sessionStorage.getItem('lastAlbumId');
    if (!albumId) {
        showPlayNotification('Ошибка', 'Альбом не открыт', 'error');
        return;
    }

    const base = window.location.origin + window.location.pathname;
    const url = base + `#albums?id=${albumId}`;

    const btn = document.getElementById('adp-share-btn');
    const origHTML = btn ? btn.innerHTML : null;

    try {
        await navigator.clipboard.writeText(url);
    } catch {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.style.cssText = 'position:fixed;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
    }

    // Получаем название альбома для уведомления
    const titleEl = document.getElementById('album-detail-title');
    const albumTitle = titleEl ? titleEl.textContent : 'Альбом';
    showPlayNotification('Ссылка скопирована', albumTitle, 'success');

    if (btn) {
        btn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> СКОПИРОВАНО`;
        setTimeout(() => { btn.innerHTML = origHTML; }, 1500);
    }
}
window.shareCurrentAlbum = shareCurrentAlbum;

// ── Меню "три точки" в full player ───────────────────────────────────────────
function togglePlayerMoreMenu() {
    const menu = document.getElementById('player-more-menu');
    if (!menu) return;
    const isOpen = menu.style.display !== 'none' && menu.classList.contains('open');
    if (isOpen) {
        closePlayerMoreMenu();
    } else {
        menu.style.display = 'block';
        requestAnimationFrame(() => menu.classList.add('open'));
        document.getElementById('full-moreButton')?.classList.add('active');
        document.getElementById('footerMoreButton')?.classList.add('active');
    }
}

function closePlayerMoreMenu() {
    const menu = document.getElementById('player-more-menu');
    if (!menu) return;
    menu.classList.remove('open');
    document.getElementById('full-moreButton')?.classList.remove('active');
    document.getElementById('footerMoreButton')?.classList.remove('active');
    setTimeout(() => { menu.style.display = 'none'; }, 300);
}
window.togglePlayerMoreMenu = togglePlayerMoreMenu;
window.closePlayerMoreMenu = closePlayerMoreMenu;

// === FOOTER MORE POPUP ===
function toggleFooterMoreMenu(e) {
    if (e) e.stopPropagation();
    const popup = document.getElementById('footerMorePopup');
    const btn = document.getElementById('footerMoreButton');
    if (!popup) return;
    const isOpen = popup.classList.contains('open');
    if (isOpen) {
        closeFooterMoreMenu();
    } else {
        popup.classList.add('open');
        btn?.classList.add('active');
        // close on outside click
        setTimeout(() => {
            document.addEventListener('click', _footerMoreOutside, { once: true });
        }, 0);
    }
}

function closeFooterMoreMenu() {
    const popup = document.getElementById('footerMorePopup');
    const btn = document.getElementById('footerMoreButton');
    popup?.classList.remove('open');
    btn?.classList.remove('active');
}

function _footerMoreOutside(e) {
    const popup = document.getElementById('footerMorePopup');
    const btn = document.getElementById('footerMoreButton');
    if (!popup?.contains(e.target) && !btn?.contains(e.target)) {
        closeFooterMoreMenu();
    }
}

window.toggleFooterMoreMenu = toggleFooterMoreMenu;
window.closeFooterMoreMenu = closeFooterMoreMenu;

// === ЗАКРЫТЬ ПЛЕЕР ===
// Останавливает воспроизведение и убирает плеер с экрана.
// Плеер снова появится, когда пользователь запустит любой трек.
function closePlayer() {
    // Закрываем меню «три точки» (обоих видов)
    try { closeFooterMoreMenu(); } catch (e) {}
    try { closePlayerMoreMenu(); } catch (e) {}

    // Если играет «волна» — выключаем её без уведомления и без повторной остановки
    try {
        if (window.smartPlayer && window.smartPlayer.isActive) window.smartPlayer.softDeactivate();
    } catch (e) {}

    // Останавливаем аудио
    try {
        const audio = document.getElementById('audioPlayer') || document.querySelector('audio');
        if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
    } catch (e) {}

    // Не сохраняем и не восстанавливаем состояние плеера после перезагрузки
    try { localStorage.setItem('playerStopped', '1'); } catch (e) {}

    // Закрываем полноэкранный плеер (мобильный), если он открыт
    try { if (typeof window.closeFullPlayer === 'function') window.closeFullPlayer(); } catch (e) {}

    // Прячем футер с плеером
    const footer = document.querySelector('footer');
    if (footer) footer.classList.remove('visible');

    // Системный медиа-контроль (шторка/экран блокировки)
    try {
        if ('mediaSession' in navigator) {
            navigator.mediaSession.metadata = null;
            navigator.mediaSession.playbackState = 'none';
        }
    } catch (e) {}

    if (typeof updateBottomMenuVisibility === 'function') {
        try { updateBottomMenuVisibility(); } catch (e) {}
    }
}
window.closePlayer = closePlayer;

/* ============================================================================
   Section: playback state and audio events
   ============================================================================ */

audioPlayer.addEventListener('ended', () => {
    // Базовые логи (можно убрать в продакшене)

    // 1. Повтор одного трека
    if (repeatMode === 'one') {
        // Короткий трек мог закончиться раньше, чем сработал timeupdate с порогом
        _registerPlayIfEligible();
        // Отправляем накопленные секунды перед сбросом
        _flushListenSeconds(false);
        // Сбрасываем флаг прослушивания чтобы следующий круг снова засчитался
        _playCountRegistered = false;
        _playCountTrackId = null;  // форсируем сброс в следующем timeupdate
        _listenAccumulated = 0;
        _listenSentSeconds = 0;
        _listenLastTime = null;
        audioPlayer.currentTime = 0;
        audioPlayer.play().catch(e => {});
        return;
    }

    // Отключаем loop, если не 'one'
    if (repeatMode !== 'one') {
        audioPlayer.loop = false;
    }

    _registerPlayIfEligible();
    // Отправляем накопленные секунды перед переходом к следующему треку
    _flushListenSeconds(false);

    // 2. Смарт-режим — трек закончился, SmartPlayer сам обработает это через 'ended' listener,
    //    но на случай если он не успел — делегируем next()
    if ((typeof isSmartModeActive !== 'undefined' && isSmartModeActive) ||
        window.isSmartModeActive) {
        if (typeof window.mobileAutoAdvance === 'function' && window.mobileAutoAdvance()) return;
        if (typeof smartPlayer !== 'undefined' && smartPlayer?.next) {
            smartPlayer.next();
        } else if (window.smartPlayer?.next) {
            window.smartPlayer.next();
        }
        return;
    }

    // 3. Шаффл-режим (если не смарт и не ручной выбор)
    if (isShuffleActive && !isManualSelection) {
        if (typeof window.mobileAutoAdvance === 'function' && window.mobileAutoAdvance()) return;
        playRandomTrack();
        return;
    }

    // 4. Обычное воспроизведение по контексту
    if (!currentTrackList || !Array.isArray(currentTrackList) || currentTrackList.length === 0) {
        
        // ===== ОСОБАЯ ОБРАБОТКА ДЛЯ АЛЬБОМА =====
        if (currentContext === 'album' && currentAlbumId && albumsData[currentAlbumId]) {
            currentTrackList = albumsData[currentAlbumId].tracks;
        } else if (currentContext === 'rate-page' && window.ratePageTrackList && window.ratePageTrackList.length > 0) {
            currentTrackList = window.ratePageTrackList;
        } else {
            updatePlayButton(false);
            return;
        }
    }

    // Находим текущий индекс по src (самый надёжный способ)
    const currentSrc = audioPlayer.src;
    const currentFile = currentSrc ? currentSrc.split('/').pop() : null;

    let currentIndex = -1;
    
    // Для альбома особый поиск
    if (currentContext === 'album' && currentAlbumId && albumsData[currentAlbumId]) {
        const album = albumsData[currentAlbumId];
        if (album.tracks) {
            currentIndex = album.tracks.findIndex(track => 
                track?.audio && track.audio.endsWith(currentFile)
            );
        }
    } else {
        currentIndex = currentTrackList.findIndex(track => 
            track?.audio && track.audio.endsWith(currentFile)
        );
    }

    if (currentIndex === -1) {
        updatePlayButton(false);
        return;
    }

    const nextIndex = currentIndex + 1;

    if (nextIndex < currentTrackList.length) {
        // Следующий трек
        const nextTrack = currentTrackList[nextIndex];

        // На мобилке — анимируем карусель; она сама вызовет play после анимации
        if (typeof window.mobileAutoAdvance === 'function' && window.mobileAutoAdvance()) return;

        switch (currentContext) {
            case 'album':
                playTrack(currentAlbumId, nextIndex);
                break;
            case 'rate-page':
                playTrackFromRatePage(nextTrack);
                break;
            case 'rating':
                playTrackFromRating(nextTrack);
                break;
            case 'popular':
                playTrackFromPopular(nextTrack);
                break;
            case 'weekly':
                playTrackFromWeekly(nextTrack);
                break;
            case 'rising':
                playTrackFromRising(nextTrack);
                break;
            case 'mostplayed':
                playTrackFromMostPlayed(nextTrack);
                break;
            case 'favorites':
                playTrackFromFavorites(nextTrack);
                break;
            case 'user-profile':
                playTrackFromUserProfile(nextTrack);
                break;
            case 'tagged-playlist':
                playTrackFromTaggedPlaylist(nextTrack, nextIndex);
                break;
            case 'user-playlist':
                playTrackFromUserPlaylist(nextTrack, nextIndex);
                break;
            case 'nav-search':
                playTrackFromNavSearch(nextTrack, nextIndex);
                break;
            case 'recent-ratings':
                playTrackFromRecentRatings(nextTrack, nextIndex);
                break;
            
            default:
        }
    } else if (repeatMode === 'all') {
        // Зацикливаем плейлист
        const firstTrack = currentTrackList[0];
        
        switch (currentContext) {
            case 'album':
                playTrack(currentAlbumId, 0);
                break;
            case 'rate-page':
                playTrackFromRatePage(firstTrack);
                break;
            case 'rating':
                playTrackFromRating(firstTrack);
                break;
            case 'popular':
                playTrackFromPopular(firstTrack);
                break;
            case 'weekly':
                playTrackFromWeekly(firstTrack);
                break;
            case 'rising':
                playTrackFromRising(firstTrack);
                break;
            case 'mostplayed':
                playTrackFromMostPlayed(firstTrack);
                break;
            case 'favorites':
                playTrackFromFavorites(firstTrack);
                break;
            case 'user-profile':
                playTrackFromUserProfile(firstTrack);
                break;
            case 'tagged-playlist':
                playTrackFromTaggedPlaylist(firstTrack, 0);
                isTaggedPlaylistActive = true; // сохраняем флаг
                break;
            case 'user-playlist':
                playTrackFromUserPlaylist(firstTrack, 0);
                break;
            case 'nav-search':
                playTrackFromNavSearch(firstTrack, 0);
                break;
            case 'recent-ratings':
                playTrackFromRecentRatings(firstTrack, 0);
                break;
        }
    } else {
        // Конец плейлиста
        updatePlayButton(false);
        
        if (currentContext === 'album') {
            showPlayNotification('Альбом завершён', 'Все треки проиграны');
        } else if (currentContext === 'tagged-playlist') {
            isTaggedPlaylistActive = false;
            showPlayNotification('Плейлист завершён', 'Все треки проиграны');
        } else if (currentContext === 'user-playlist') {
            showPlayNotification('Плейлист завершён', 'Все треки проиграны');
        } else if (currentContext === 'nav-search') {
            showPlayNotification('Поиск завершён', 'Все найденные треки проиграны');
        } else if (currentContext === 'recent-ratings') {
            showPlayNotification('Очередь завершена', 'Все треки из последних оценок проиграны');
        }
    }

    isManualSelection = false;
});

audioPlayer.addEventListener('loadedmetadata', function() {
    if (!isNaN(audioPlayer.duration)) {
        // Обновляем обычный прогресс бар
        progressBar.max = Math.floor(audioPlayer.duration);

        // Обновляем прогресс бар большого плеера
        const fullProgressBar = document.getElementById('full-progress-bar');
        const fullTotalTime = document.getElementById('full-total-time');

        if (fullProgressBar) {
            fullProgressBar.max = audioPlayer.duration;
            fullProgressBar.value = audioPlayer.currentTime;
        }

        if (fullTotalTime) {
            fullTotalTime.textContent = formatTime(audioPlayer.duration);
        }

        updateMediaSessionPositionState();
    }
});

// === Подсчёт реального времени прослушивания (play_count) ===
// Считаем только реально прошедшее время воспроизведения,
// перемотка прогресс-бара не влияет на счётчик.
let _playCountRegistered = false;
let _playCountTrackId = null;
let _listenAccumulated = 0;   // накопленное время прослушивания (сек)
let _listenLastTime = null;   // timestamp последнего play/timeupdate (Date.now())
let _listenLastPos = null;    // позиция аудио на момент последнего timeupdate
let _listenSentSeconds = 0;   // сколько секунд уже отправлено на сервер для текущего трека
const _LISTEN_SEND_INTERVAL = 15; // отправляем каждые N накопленных секунд

// Восстанавливаем несохранённые секунды с прошлой сессии
(function _restoreUnsentSeconds() {
    try {
        const unsent = parseInt(sessionStorage.getItem('_listenUnsent') || '0', 10);
        if (unsent > 0) {
            sessionStorage.removeItem('_listenUnsent');
            if (typeof trackListenedForStats === 'function') {
                // Отложенно — ждём загрузки currentUser
                setTimeout(() => trackListenedForStats(unsent, false), 2000);
            }
        }
    } catch(e) {}
})();

/** Подсчитывает текущее total listened для активного трека */
function _getTotalListened() {
    let total = _listenAccumulated;
    if (_listenLastTime !== null) {
        total += (Date.now() - _listenLastTime) / 1000;
    }
    return total;
}

/** Порог засчитывания прослушивания: 30 секунд, но не больше 90% длины трека.
 *  Так короткие треки (≤30 сек, а также чуть длиннее 30) тоже записываются. */
function _playCountThreshold() {
    const d = audioPlayer.duration;
    return (d && isFinite(d)) ? Math.min(30, d * 0.9) : 30;
}

/** Засчитывает прослушивание текущего трека, если порог уже набран.
 *  Вызывается из timeupdate и при завершении трека ('ended') — у очень коротких
 *  треков последний timeupdate может не успеть, и без этого плей терялся. */
function _registerPlayIfEligible() {
    if (_playCountRegistered || !currentTrackData || !currentTrackData.trackId) return;
    if (_playCountTrackId !== currentTrackData.trackId) return;
    if (isNaN(audioPlayer.duration)) return;
    if (_getTotalListened() >= _playCountThreshold()) {
        _playCountRegistered = true;
        incrementTrackPlayCount(currentTrackData.trackId);
        // Первая отправка — с add_track = true
        _flushListenSeconds(true);
        // Секретное достижение "Искра удачи" — крошечный случайный шанс
        // за каждое засчитанное (не спам) прослушивание любого трека.
        _tryAwardSecretRandomLuck();
    }
}

/** Отправляет накопленные секунды на сервер (delta от последней отправки) */
function _flushListenSeconds(addTrack) {
    const total = _getTotalListened();
    const toSend = Math.floor(total - _listenSentSeconds);
    if (toSend > 0 && typeof trackListenedForStats === 'function') {
        _listenSentSeconds += toSend;
        trackListenedForStats(toSend, addTrack);
    }
    // Сохраняем несохранённый остаток в sessionStorage на случай перезагрузки
    const remainder = Math.floor(total - _listenSentSeconds);
    try {
        if (remainder > 0) {
            sessionStorage.setItem('_listenUnsent', String(
                parseInt(sessionStorage.getItem('_listenUnsent') || '0', 10) + remainder
            ));
        }
    } catch(e) {}
}

// Отправляем накопленное при уходе со страницы
window.addEventListener('beforeunload', function() {
    const total = _getTotalListened();
    const unsent = Math.floor(total - _listenSentSeconds);
    if (unsent > 0) {
        // Используем sendBeacon для гарантированной отправки
        const user = (() => { try { return getCurrentUser(); } catch { return null; } })();
        if (user) {
            const data = JSON.stringify({ user_id: user.id, seconds: unsent, add_track: 0 });
            navigator.sendBeacon('../api/update_listen_stats.php', new Blob([data], { type: 'application/json' }));
        }
    }
});

audioPlayer.addEventListener('play', function() {
    // Запоминаем момент начала/возобновления воспроизведения
    _listenLastTime = Date.now();
    _listenLastPos = audioPlayer.currentTime;
});

audioPlayer.addEventListener('pause', function() {
    // Добавляем накопленное с момента последнего play/timeupdate
    if (_listenLastTime !== null) {
        _listenAccumulated += (Date.now() - _listenLastTime) / 1000;
        _listenLastTime = null;
    }
});

audioPlayer.addEventListener('seeked', function() {
    // При перемотке — сбрасываем точку отсчёта,
    // чтобы "прыжок" по прогресс-бару не добавил лишнее время
    if (_listenLastTime !== null) {
        // Если currentTime близко к 0 — это скорее всего repeat-one перезапуск,
        // а не ручная перемотка. В этом случае не добавляем время к аккумулятору.
        if (audioPlayer.currentTime > 1) {
            _listenAccumulated += (Date.now() - _listenLastTime) / 1000;
        }
        _listenLastTime = Date.now(); // перезапускаем с новой позиции
    }
});

audioPlayer.addEventListener('timeupdate', function() {
    if (!isNaN(audioPlayer.duration)) {
        // Обновляем обычный прогресс бар
        progressBar.value = audioPlayer.currentTime;
        progressBar.max = audioPlayer.duration;
        progressFill.style.transform = `scaleX(${audioPlayer.currentTime / audioPlayer.duration})`;

        // Обновляем прогресс бар большого плеера
        updateFullPlayerProgress();
        // Обновляем время
        updateDurationDisplay(audioPlayer.currentTime, audioPlayer.duration);
        // Обновляем позицию в Media Session каждые 5 секунд
        if (Math.floor(audioPlayer.currentTime) % 5 === 0 && audioPlayer.currentTime > 0) {
            updateMediaSessionPositionState();
        }
        // Сохраняем состояние каждые 10 секунд
        if (Math.floor(audioPlayer.currentTime) % 10 === 0 && audioPlayer.currentTime > 0) {
            savePlayerState();
        }

        // === Подсчёт прослушиваний по реальному времени ===
        if (currentTrackData && currentTrackData.trackId) {
            const trackId = currentTrackData.trackId;

            // Сбрасываем счётчик при смене трека
            if (_playCountTrackId !== trackId) {
                // Отправляем оставшееся время предыдущего трека
                if (_playCountTrackId !== null) {
                    _flushListenSeconds(false);
                }
                _playCountRegistered = false;
                _playCountTrackId = trackId;
                _listenAccumulated = 0;
                _listenSentSeconds = 0;
                _listenLastTime = audioPlayer.paused ? null : Date.now();
                _listenLastPos = audioPlayer.currentTime;
                _secretTrueFanAwarded = false;
                _secretPisyunStoryAwarded = false;
            }

            const totalListened = _getTotalListened();

            // Засчитываем прослушивание (порог — см. _playCountThreshold)
            _registerPlayIfEligible();

            // Периодическая отправка каждые _LISTEN_SEND_INTERVAL секунд
            const unsentSeconds = totalListened - _listenSentSeconds;
            if (unsentSeconds >= _LISTEN_SEND_INTERVAL) {
                _flushListenSeconds(false);
            }

            // === Секретное достижение "Истинный фанат" ===
            // Трек id=147 должен быть прослушан целиком, без перемотки вперёд.
            if (
                String(trackId) === '147' &&
                !_secretTrueFanAwarded &&
                !isNaN(audioPlayer.duration) &&
                totalListened >= (audioPlayer.duration - 3)
            ) {
                _secretTrueFanAwarded = true;
                _tryAwardSecretTrueFan(totalListened);
            }

            // === Секретное достижение "Летописец" ===
            // Трек id=1328 ("История о писюне") должен быть прослушан целиком,
            // без перемотки вперёд — условие в точности как у "Истинного фаната".
            if (
                String(trackId) === '1328' &&
                !_secretPisyunStoryAwarded &&
                !isNaN(audioPlayer.duration) &&
                totalListened >= (audioPlayer.duration - 3)
            ) {
                _secretPisyunStoryAwarded = true;
                _tryAwardSecretPisyunStory(totalListened);
            }

        }
    }
});

let _secretTrueFanAwarded = false;
function _tryAwardSecretTrueFan(seconds) {
    try {
        const user = getCurrentUser();
        if (!user) return;
        fetch('../api/award_secret_achievement.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id: user.id, key: 'secret_true_fan', seconds: Math.floor(seconds) })
        }).then(r => r.json()).then(data => {
            if (data?.success && data.awarded && typeof window.syncShopAfterAchievement === 'function') {
                window.syncShopAfterAchievement();
            }
        }).catch(() => {});
    } catch (e) {}
}

let _secretPisyunStoryAwarded = false;
function _tryAwardSecretPisyunStory(seconds) {
    try {
        const user = getCurrentUser();
        if (!user) return;
        fetch('../api/award_secret_achievement.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id: user.id, key: 'secret_pisyun_story', seconds: Math.floor(seconds) })
        }).then(r => r.json()).then(data => {
            if (data?.success && data.awarded && typeof window.syncShopAfterAchievement === 'function') {
                window.syncShopAfterAchievement();
            }
        }).catch(() => {});
    } catch (e) {}
}

// === Секретное достижение "Искра удачи" ===
// Небольшой случайный шанс срабатывает на сервере при каждом полноценном
// прослушивании любого трека (см. награду выше). Клиент лишь сообщает о
// событии — сама проверка шанса и запись в БД происходят в award_secret_achievement.php.
function _tryAwardSecretRandomLuck() {
    try {
        const user = getCurrentUser();
        if (!user) return;
        fetch('../api/award_secret_achievement.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id: user.id, key: 'secret_random_luck' })
        }).then(r => r.json()).then(data => {
            if (data?.success && data.awarded && typeof window.syncShopAfterAchievement === 'function') {
                window.syncShopAfterAchievement();
            }
        }).catch(() => {});
    } catch (e) {}
}

async function playTrack(albumId, trackIndex, isSmartMode = false) {
    // Пользователь явно запустил трек — сбрасываем флаг остановки
    localStorage.removeItem('playerStopped');
    if (isLoadingTrack) {
        return;
    }
    isLoadingTrack = true;

    try {
        const album = albumsData[albumId];
        const track = album.tracks[trackIndex];

        // Получаем теги для трека
        let trackTags = track.tags || [];
        
        // Если у трека нет тегов, ищем в allTracksWithTags
        if ((!trackTags || trackTags.length === 0) && window.allTracksWithTags) {
            const fullTrack = window.allTracksWithTags.find(t => t.id == track.id);
            if (fullTrack && fullTrack.tags) {
                trackTags = fullTrack.tags;
            }
        }

        if (document.getElementById('album-detail-page').style.display === 'block') {
            highlightCurrentTrackInAlbum(albumId, trackIndex);
        }

        // Сбрасываем смарт-режим СРАЗУ, синхронно, до любых пауз/await —
        // иначе если страница перезагрузится в течение следующих 500мс,
        // localStorage ещё будет думать что смарт активен и восстановит его
        // при загрузке, затерев контекст, на который переключился пользователь.
        if (!isSmartMode && window.isSmartModeActive && window.smartPlayer) {
            if (typeof window.smartPlayer.softDeactivate === 'function') {
                window.smartPlayer.softDeactivate();
            } else {
                window.isSmartModeActive = false;
                localStorage.removeItem('smartModeWasActive');
            }
        }

        audioPlayer.pause();
        await new Promise(resolve => setTimeout(resolve, 500));

        audioPlayer.src = track.audio;

        // Обновляем контекст
        if (isSmartMode) {
            currentContext = 'smart';
            isSmartModeActive = true;
            if (!currentTrackList || currentTrackList.length === 0) {
                currentTrackList = album.tracks;
            }
        } else {
            currentContext = 'album';
            isSmartModeActive = false;
            currentTrackList = album.tracks;
        }

        currentAlbumId = albumId;
        currentTrackIndex = trackIndex;

        document.querySelector('footer').classList.add('visible');

        currentTrackData = {
            trackId: track.id,
            albumId: albumId,
            trackIndex: trackIndex,
            albumTitle: album.title,
            artist: album.artist,
            trackTitle: track.title,
            audio: track.audio,
            cover: track.cover || album.cover,
            tags: trackTags  // <- ДОБАВЛЯЕМ ТЕГИ!
        };


        if (isShuffleActive && currentTrackData) {
            saveToShuffleHistory(currentTrackData, currentContext);
        }

        // Обновляем UI — updatePlayerUI обновляет и мини-плеер (nowPlayingCover) и вызывает updateFullPlayer
        updateFavoriteButton(track.id);
        if (typeof DislikeManager !== 'undefined') DislikeManager.refreshButtons();
        if (typeof updatePlayerUI === 'function') {
            updatePlayerUI(currentTrackData);
        } else {
            updateFullPlayer();
        }
        saveStateOnTrackChange();

        updateNowPlayingTitleColor(track);
        updateMediaSessionMetadata(currentTrackData);

        await new Promise(resolve => {
            audioPlayer.addEventListener('loadedmetadata', resolve, { once: true });
        });

        await audioPlayer.play();

        updatePlayButton(true);
        updateMediaSessionPlaybackState();
        updateMediaSessionPositionState();
        saveStateOnTrackChange();
        updateMiniPlayer();
        animateEqualizer(true);
        
        savePlayerState();

        // Prefetch нормализации для следующего трека в альбоме
        if (typeof window.prefetchNormalization === 'function') {
            const nextTrack = album.tracks[trackIndex + 1];
            if (nextTrack?.audio) {
                setTimeout(() => window.prefetchNormalization(nextTrack), 2000);
            }
        }
        
    } catch (error) {
        updatePlayButton(false);
        animateEqualizer(false);
    } finally {
        isLoadingTrack = false;
    }
}

// Обновляем обработчики событий audioPlayer
let _normAppliedForAudio = null;
audioPlayer.addEventListener('play', () => {
    updatePlayButton(true);
    updateMediaSessionPlaybackState();
    updateMiniPlayer();
    saveStateOnTrackChange();

    // Применяем нормализацию из кеша при каждом старте воспроизведения
    // (особенно важно после перезагрузки страницы)
    if (typeof window.normalizeTrack === 'function' && audioPlayer.src && audioPlayer.src !== _normAppliedForAudio) {
        _normAppliedForAudio = audioPlayer.src;
        window.normalizeTrack(typeof currentTrackData !== 'undefined' ? currentTrackData : audioPlayer.src).catch(() => {});
    }
});

audioPlayer.addEventListener('pause', () => {
    updatePlayButton(false);
    updateMediaSessionPlaybackState();
    updateMiniPlayer();
    saveStateOnTrackChange();
});
const originalPlayTrack = playTrack;
playTrack = function(albumId, trackIndex, isSmart = false) {
    animateTrackChange();
    originalPlayTrack(albumId, trackIndex, isSmart);
};

/* ============================================================================
   Section: playback controls
   ============================================================================ */

// ===== ИНИЦИАЛИЗАЦИЯ ВСЕХ ОБРАБОТЧИКОВ =====
function initPlayerControls() {
    
    // ===== 1. REPEAT BUTTON =====
    if (repeatButton) {
        // Удаляем старый обработчик, если был
        repeatButton.removeEventListener('click', toggleRepeatMode);
        // Добавляем новый
        repeatButton.addEventListener('click', function(e) {
            e.preventDefault();
            e.stopPropagation();
            toggleRepeatMode();
        });
    } else {
    }
    
    // ===== 2. VOLUME SLIDER =====
    if (volumeSlider) {
        volumeSlider.removeEventListener('input', handleVolumeInput);
        volumeSlider.addEventListener('input', handleVolumeInput);
    }
    
    // ===== 3. PROGRESS BAR =====
    if (progressBar) {
        progressBar.removeEventListener('input', handleProgressInput);
        progressBar.addEventListener('input', handleProgressInput);
    }
    
    // ===== 4. NEXT BUTTON =====
    if (nextButton) {
        nextButton.removeEventListener('click', handleNextClick);
        nextButton.addEventListener('click', handleNextClick);
    }
    
    // ===== 5. PREV BUTTON =====
    if (prevButton) {
        prevButton.removeEventListener('click', handlePrevClick);
        prevButton.addEventListener('click', handlePrevClick);
    }
    
    // ===== 6. SHUFFLE BUTTON =====
    if (shuffleButton) {
        shuffleButton.removeEventListener('click', handleShuffleClick);
        shuffleButton.addEventListener('click', handleShuffleClick);
    }
    
    // ===== 7. PLAY BUTTON =====
    if (playButton) {
        playButton.removeEventListener('click', handlePlayClick);
        playButton.addEventListener('click', handlePlayClick);
    }
    
    // ===== 8. FAVORITE BUTTON =====
    if (favoriteButton) {
        favoriteButton.removeEventListener('click', handleFavoriteClick);
        favoriteButton.addEventListener('click', handleFavoriteClick);
    }
}

// ===== ОТДЕЛЬНЫЕ ФУНКЦИИ-ОБРАБОТЧИКИ =====

function handleVolumeInput() {
    audioPlayer.volume = volumeSlider.value;
    if (typeof updateVolumeFill === 'function') {
        updateVolumeFill();
    }
    if (typeof animateVolumeChange === 'function') {
        animateVolumeChange(volumeSlider.value);
    }
}

function handleProgressInput() {
    const progressPercent = (progressBar.value / progressBar.max) * 100;
    if (progressFill) {
        progressFill.style.transform = `scaleX(${progressPercent / 100})`;
    }
    audioPlayer.currentTime = progressBar.value;
}

function handleNextClick() {
    if (isShuffleActive) {
        if (typeof playRandomTrack === 'function') playRandomTrack();
    } else {
        if (typeof playNextTrack === 'function') playNextTrack();
    }
}

function handlePrevClick() {
    if (typeof playPreviousTrack === 'function') playPreviousTrack();
}

function handleShuffleClick() {
    isShuffleActive = !isShuffleActive;

    if (isShuffleActive) {
        // Инициализируем очередь с текущим треком как стартовой точкой
        if (typeof initShuffleQueue === 'function') {
            initShuffleQueue(
                typeof currentTrackData !== 'undefined' ? currentTrackData : null
            );
        }
        console.log('[SHUFFLE ON] shuffleQueue.length=', typeof shuffleQueue !== 'undefined' ? shuffleQueue.length : 'N/A',
            'idx=', typeof shuffleQueueIndex !== 'undefined' ? shuffleQueueIndex : 'N/A',
            'currentTrackList===shuffleQueue:', typeof currentTrackList !== 'undefined' && typeof shuffleQueue !== 'undefined' ? currentTrackList === shuffleQueue : 'N/A',
            'window.currentTrackList===shuffleQueue:', window.currentTrackList === shuffleQueue,
            'next:', typeof shuffleQueue !== 'undefined' && shuffleQueue[1]?.title);
        // Сразу перерисовываем карусель — следующий трек уже рандомный
        if (typeof window.updatePlayerSideCards === 'function') {
            window.updatePlayerSideCards();
        }
    } else {
        // Сбрасываем очередь при выключении
        if (typeof shuffleQueue !== 'undefined') {
            shuffleQueue = [];
            shuffleQueueIndex = -1;
        }
        window.nextShuffleTrack = null;
        // Восстанавливаем список треков до шаффла, чтобы карусель показала
        // правильных соседей по контексту (альбом, плейлист и т.д.)
        const savedList = window.preShuffleTrackList;
        if (savedList && Array.isArray(savedList) && savedList.length > 0) {
            if (typeof currentTrackList !== 'undefined') currentTrackList = savedList;
            window.currentTrackList = savedList;
            window.preShuffleTrackList = null;
        }
        // Перерисовываем карусель — соседи теперь из обычного контекста
        if (typeof window.updatePlayerSideCards === 'function') {
            window.updatePlayerSideCards();
        }
    }

    document.querySelectorAll('#shuffleButton, #full-shuffle').forEach(btn => {
        if (btn) btn.classList.toggle('active', isShuffleActive);
    });

    localStorage.setItem('shuffleActive', isShuffleActive);

    if (typeof savePlayerState === 'function') {
        savePlayerState();
    }
    
}

function handlePlayClick() {
    if (audioPlayer.paused) {
        audioPlayer.play()
            .then(() => {
                if (typeof updatePlayButton === 'function') {
                    updatePlayButton(true);
                }
                if (typeof animatePlayPause === 'function') {
                    animatePlayPause(true);
                }
            })
            .catch(() => {});
    } else {
        audioPlayer.pause();
        if (typeof updatePlayButton === 'function') {
            updatePlayButton(false);
        }
        if (typeof animatePlayPause === 'function') {
            animatePlayPause(false);
        }
    }
}

async function handleFavoriteClick() {
    const btn = favoriteButton;
    const wasFavorite = btn.classList.contains('active');
    const trackId = btn.getAttribute('data-track-id') || (currentTrackData ? currentTrackData.trackId : null);
    const currentUser = getCurrentUser();

    if (!currentUser) {
        showPlayNotification('Требуется вход', 'Войдите, чтобы добавлять в избранное', 'warning');
        navigateTo('login');
        return;
    }

    if (!trackId) {
        return;
    }

    try {
        const response = await fetch('../api/toggle_favorite.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                track_id: trackId,
                action: wasFavorite ? 'remove' : 'add',
                user_id: currentUser.id
            })
        });

        const data = await response.json();
        if (data.success) {
            // Используем состояние с сервера, а не локальную догадку
            const isFav = data.isFavorite;
            btn.innerHTML = isFav ? ICO.heartFill : ICO.heart;
            btn.classList.toggle('active', isFav);

            if (isFav && typeof animateFavorite === 'function') {
                animateFavorite();
            }

            // Уведомление о результате
            if (isFav) {
                showPlayNotification('Добавлено в избранное', 'Трек сохранён в вашем плейлисте', 'success');
            } else {
                showPlayNotification('Удалено из избранного', 'Трек убран из вашего плейлиста', 'info');
            }

            // Синхронизируем другие кнопки избранного
            if (typeof EventBus !== 'undefined') {
                EventBus.emit(EventBus.EVENTS.FAVORITE_CHANGED, { trackId, isFavorite: isFav });
            }

            if (document.getElementById('profile-page') && 
                document.getElementById('profile-page').style.display === 'block' &&
                typeof loadFavoriteTracks === 'function') {
                loadFavoriteTracks();
            }
        } else {
            showPlayNotification('Ошибка', data.error || 'Не удалось обновить избранное', 'error');
        }
    } catch (error) {
        showPlayNotification('Ошибка', 'Не удалось подключиться к серверу', 'error');
    }
}


// ===== ОБРАБОТЧИК ДЛЯ КНОПОК SHUFFLE В FULL PLAYER =====
document.querySelectorAll('#full-shuffle').forEach(btn => {
    if (btn) {
        btn.addEventListener('click', function(e) {
            e.preventDefault();
            e.stopPropagation();
            // Делегируем в handleShuffleClick — там и initShuffleQueue, и updatePlayerSideCards
            handleShuffleClick();
        });
    }
});

/* ============================================================================
   Section: queue navigation and playback logic
   ============================================================================ */

function toggleRepeatMode() {
    switch (repeatMode) {
        case 'off':
            repeatMode = 'all';
            audioPlayer.loop = false; // all режим не использует loop
            break;
        case 'all':
            repeatMode = 'one';
            // Раньше здесь стоял audioPlayer.loop = true, но при нативном loop
            // событие 'ended' вообще не срабатывает (так по спецификации HTML5) —
            // из-за этого сброс счётчика прослушиваний в обработчике 'ended'
            // (player-core.js) никогда не выполнялся, и после первых 30 секунд
            // повторные прослушивания трека на повторе больше не засчитывались.
            // Поэтому перезапуск трека для 'one' делаем вручную через 'ended',
            // не используя нативный loop.
            audioPlayer.loop = false;
            break;
        case 'one':
            repeatMode = 'off';
            audioPlayer.loop = false;
            break;
    }
    savePlayerState();
    updateRepeatButton();
    updateFullRepeatButton(); // Синхронизируем с большим плеером
}

// Обновляем функцию toggleRepeatMode
const originalToggleRepeatMode = toggleRepeatMode;
toggleRepeatMode = function() {
    originalToggleRepeatMode();
    animateRepeatMode(repeatMode);
};
// Упрощенная функция воспроизведения последнего релиза
function playLatestRelease(albumId) {

    const album = albumsData[albumId];
    if (album && album.tracks && album.tracks.length > 0) {
        playTrack(albumId, 0);
        showPlayNotification('Воспроизведение', `${album.title} - ${album.artist}`);
    } else {
        showPlayNotification('Ошибка', 'Не удалось воспроизвести альбом');
    }
}

let _currentLoadController = null; // AbortController для отмены текущей загрузки

async function playTrackWithContext(track, context, index = null) {
    // Отменяем предыдущую загрузку если она ещё идёт
    if (_currentLoadController) {
        _currentLoadController.abort();
    }
    _currentLoadController = new AbortController();
    const signal = _currentLoadController.signal;

    isLoadingTrack = true;
    // Пользователь явно запустил трек — сбрасываем флаг остановки
    localStorage.removeItem('playerStopped');

    try {
        if (!track || !track.audio) throw new Error('Invalid track object');

        // 1. Установка глобального контекста
        // При смене контекста сбрасываем шаффл-цикл
        if (context !== currentContext && typeof shufflePlayedAudios !== 'undefined') {
            shufflePlayedAudios.clear();
        }
        currentContext = context;
        window.currentContext = context;
        trackPlayReported = false;

        // Обновляем список треков для каждого контекста.
        // tagged-playlist теперь используется ИСКЛЮЧИТЕЛЬНО "умной волной"
        // (обычные плейлисты — отдельный контекст user-playlist), поэтому
        // здесь безопасно не деактивировать смарт для tagged-playlist —
        // а user-playlist корректно пройдёт в общую ветку деактивации ниже.
        const _smartFromBtn = context === 'tagged-playlist' && window.isSmartModeActive;
        if (!_smartFromBtn && window.isSmartModeActive && window.smartPlayer?.deactivate) {
            window.smartPlayer.deactivate(false);
        }

        if (context === 'rate-page') {
            currentAlbumId = null;
            if (window.ratePageTrackList) currentTrackList = window.ratePageTrackList;
        } else if (context === 'rating') {
            currentAlbumId = null;
            currentTrackList = topTracks;
        } else if (context === 'popular') {
            currentAlbumId = null;
            currentTrackList = popularTracks;
        } else if (context === 'weekly') {
            currentAlbumId = null;
            currentTrackList = window.weeklyTracks || [];
        } else if (context === 'rising') {
            currentAlbumId = null;
            currentTrackList = window.risingTracks || [];
        } else if (context === 'mostplayed') {
            currentAlbumId = null;
            currentTrackList = window.mostPlayedTracks || [];
        } else if (context === 'favorites') {
            currentAlbumId = null;
            currentTrackList = favorites;
        } else if (context === 'tagged-playlist') {
            currentAlbumId = null;
            if (index !== null) currentTrackIndex = index;
        } else if (context === 'user-playlist') {
            currentAlbumId = null;
            if (index !== null) currentTrackIndex = index;
        } else if (context === 'search') {
            currentAlbumId = null;
            currentTrackList = searchResults;
        } else if (context === 'nav-search') {
            // Поиск из навбара: очередь = снимок результатов, по которому кликнули
            currentAlbumId = null;
            if (window.navSearchTrackList && window.navSearchTrackList.length > 0) {
                currentTrackList = window.navSearchTrackList;
            }
            if (index !== null) currentTrackIndex = index;
        } else if (context === 'recent-ratings') {
            // Последние оценки на главной: очередь = снимок списка на момент клика
            currentAlbumId = null;
            if (window.recentRatingsTrackList && window.recentRatingsTrackList.length > 0) {
                currentTrackList = window.recentRatingsTrackList;
            }
            if (index !== null) currentTrackIndex = index;
        } else if (context === 'album') {
            currentTrackList = albumsData;
        } else if (context === 'user-profile') {
            currentAlbumId = null;
            // currentTrackList уже установлен перед вызовом через window.userProfileTrackList
            if (window.userProfileTrackList) currentTrackList = window.userProfileTrackList;
        }

        // 2. Подготовка плеера
        audioPlayer.pause();
        await new Promise(resolve => setTimeout(resolve, 500));
        
        const footer = document.querySelector('footer');
        if (footer) footer.classList.add('visible');

        // 3. Поиск информации об альбоме (чтобы достать обложку)
        const albumInfo = findAlbumByTrack(track.audio);

        // 4. ПОЛУЧАЕМ ТЕГИ из track или ищем в allTracksWithTags
        let trackTags = track.tags || [];
        
        // Если у track нет тегов, пробуем найти в allTracksWithTags
        if ((!trackTags || trackTags.length === 0) && window.allTracksWithTags) {
            const fullTrack = window.allTracksWithTags.find(t => t.id == track.id);
            if (fullTrack && fullTrack.tags) {
                trackTags = fullTrack.tags;
            }
        }
        
        // Если все еще нет тегов, пробуем найти через альбом
        if ((!trackTags || trackTags.length === 0) && albumInfo && albumInfo.album.tracks) {
            const albumTrack = albumInfo.album.tracks.find(t => t.id == track.id);
            if (albumTrack && albumTrack.tags) {
                trackTags = albumTrack.tags;
            }
        }

        // 5. Формирование данных текущего трека с тегами
        currentTrackData = {
            trackId: track.id,
            albumId: albumInfo?.albumId || null,
            trackIndex: albumInfo?.trackIndex ?? null,
            albumTitle: albumInfo?.album.title || null,
            artist: albumInfo?.album.artist || track.artist,
            trackTitle: track.title,
            audio: track.audio,
            cover: track.cover || albumInfo?.album.cover || 'images/logo.png',
            tags: trackTags  // <- ДОБАВЛЯЕМ ТЕГИ!
        };


        // 7. Обновление UI
        if (typeof updatePlayerUI === 'function') {
            updatePlayerUI(currentTrackData);
        }
        updateFavoriteButton(track.id);
        if (typeof updateNowPlayingTitleColor === 'function') {
            updateNowPlayingTitleColor(track);
        }
        // updateFullPlayer() уже вызывается внутри updatePlayerUI

        // Подсвечиваем трек в деталях альбома если страница открыта
        if (typeof highlightCurrentTrackInAlbum === 'function' &&
            currentTrackData.albumId !== null &&
            currentTrackData.trackIndex !== null) {
            const albumDetailPage = document.getElementById('album-detail-page');
            if (albumDetailPage && albumDetailPage.style.display !== 'none') {
                highlightCurrentTrackInAlbum(currentTrackData.albumId, currentTrackData.trackIndex);
            }
        }

        // Подсвечиваем трек в деталях плейлиста, если страница открыта —
        // работает при любом переходе (клик, skip, авто-переход по окончании трека),
        // а не только при ручном клике по треку в списке.
        if (context === 'user-playlist' && typeof highlightCurrentTrackInPlaylist === 'function') {
            highlightCurrentTrackInPlaylist(track.id);
        }

        // 7. Работа с Media Session и Shuffle
        if (isShuffleActive) saveToShuffleHistory(currentTrackData, context);
        updateMediaSessionMetadata(currentTrackData);

        // 8. Запуск звука
        // Нормализация и loadedmetadata стартуют ПАРАЛЛЕЛЬНО —
        // к моменту play() gain уже посчитан (из кеша или Range-fetch)
        audioPlayer.src = currentTrackData.audio;

        const metadataPromise = new Promise((resolve, reject) => {
            audioPlayer.addEventListener('loadedmetadata', resolve, { once: true });
            signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
        });

        const normPromise = (typeof window.normalizeTrack === 'function')
            ? normalizeTrack({ id: currentTrackData.trackId, audio: currentTrackData.audio, gain: track.gain }).catch(e => {})
            : Promise.resolve();

        await Promise.all([metadataPromise, normPromise]);

        if (signal.aborted) return;

        await audioPlayer.play();

        // 9. Финализация состояния
        updatePlayButton(true);
        updateMediaSessionPlaybackState();
        updateMediaSessionPositionState();
        saveStateOnTrackChange();

        // Если контекст — страница оценки, обновляем форму и подсветку на текущий трек
        if (context === 'rate-page' && typeof selectTrackForRating === 'function') {
            const rateTrack = (window.ratePageTrackList || []).find(t => t.audio === track.audio);
            if (rateTrack) selectTrackForRating(rateTrack);
        }

        // Prefetch нормализации для следующего трека
        if (typeof window.prefetchNormalization === 'function' && currentTrackList?.length > 0) {
            const currentIdx = currentTrackList.findIndex(t => t.audio === currentTrackData?.audio);
            const nextTrack = currentTrackList[currentIdx + 1];
            if (nextTrack?.audio) {
                setTimeout(() => window.prefetchNormalization(nextTrack), 2000);
            }
        }
    } catch (e) {
        if (e.name === 'AbortError') {
            return;
        }
        updatePlayButton(false);
    } finally {
        isLoadingTrack = false;
        updateMiniPlayer();
        if (window.animateEqualizer) animateEqualizer(!audioPlayer.paused);
    }
}

// Эти функции остаются доступными глобально, как и раньше
window.playTrackFromRating = (track) => playTrackWithContext(track, 'rating');
window.playTrackFromRatePage = (track) => playTrackWithContext(track, 'rate-page');
window.playTrackFromPopular = (track) => playTrackWithContext(track, 'popular');
window.playTrackFromWeekly = (track) => playTrackWithContext(track, 'weekly');
window.playTrackFromRising = (track) => playTrackWithContext(track, 'rising');
window.playTrackFromMostPlayed = (track) => playTrackWithContext(track, 'mostplayed');
window.playTrackFromFavorites = (track) => playTrackWithContext(track, 'favorites');
window.playTrackFromUserProfile = (track) => playTrackWithContext(track, 'user-profile');
window.playTrackFromTaggedPlaylist = (track, index) => playTrackWithContext(track, 'tagged-playlist', index);
// Отдельный контекст для обычных пользовательских плейлистов — раньше они
// использовали 'tagged-playlist', тот же контекст, что и "умная волна", из-за
// чего плеер не мог отличить плейлист от волны (не выключал волну, путал пулы).
window.playTrackFromUserPlaylist = (track, index) => playTrackWithContext(track, 'user-playlist', index);

// ── Контекст 'nav-search' — поиск в навбаре ────────────────────────────────
// Отдельный контекст: после клика по треку в выпадашке поиска плеер играет
// очередь из ВСЕХ найденных треков (а не только из 5 показанных и не из альбома).
// navSearchTrackList — снимок выдачи на момент клика (см. navSearchPlayTrack
// в navbar.js), поэтому новый ввод в поиске очередь не ломает.
window.navSearchTrackList = window.navSearchTrackList || [];
window.playTrackFromNavSearch = (track, index) => playTrackWithContext(track, 'nav-search', index);

// ── Контекст 'recent-ratings' — блок «Последние оценки» на главной ───────────
// recentRatingsTrackList — снимок списка (без повторов) на момент клика,
// поэтому обновление блока очередь не ломает.
window.recentRatingsTrackList = window.recentRatingsTrackList || [];
window.playTrackFromRecentRatings = (track, index) => playTrackWithContext(track, 'recent-ratings', index);

// Восстановление очереди из списка id (после перезагрузки страницы, см. storage.js)
window.rebuildNavSearchTrackList = function(trackIds) {
    const src = (typeof allAlbumsData !== 'undefined' && allAlbumsData && Object.keys(allAlbumsData).length)
        ? allAlbumsData
        : (typeof albumsData !== 'undefined' ? albumsData : {});
    const byId = new Map();
    Object.keys(src).forEach(albumId => {
        const album = src[albumId];
        if (!album || !Array.isArray(album.tracks)) return;
        album.tracks.forEach((t, i) => {
            byId.set(String(t.id), {
                id: t.id,
                title: t.title,
                artist: t.artist,
                albumId: albumId,
                albumTitle: album.title,
                albumArtist: album.artist,
                cover: t.cover || album.cover,
                audio: t.audio,
                trackIndex: i,
                duration: t.duration,
                type: 'track'
            });
        });
    });
    return (trackIds || []).map(id => byId.get(String(id))).filter(Boolean);
};
// ── SHUFFLE QUEUE ──────────────────────────────────────────────────────────
// Возвращает пул доступных треков для текущего контекста
function getShufflePool() {
    let pool = [];
    switch (currentContext) {
        case 'album':
            if (currentAlbumId && albumsData[currentAlbumId]) pool = albumsData[currentAlbumId].tracks;
            break;
        case 'rate-page':   pool = window.ratePageTrackList || []; break;
        case 'rating':      pool = topTracks; break;
        case 'popular':     pool = popularTracks; break;
        case 'weekly':      pool = window.weeklyTracks || []; break;
        case 'rising':      pool = window.risingTracks || []; break;
        case 'mostplayed':  pool = window.mostPlayedTracks || []; break;
        case 'favorites':   pool = favorites; break;
        case 'tagged-playlist': pool = preShuffleTrackList || currentTrackList || []; break;
        case 'user-playlist':   pool = preShuffleTrackList || currentTrackList || []; break;
        case 'nav-search':      pool = window.navSearchTrackList || []; break;
        case 'recent-ratings':  pool = window.recentRatingsTrackList || []; break;
        default:
            // ВАЖНО: currentTrackList к этому моменту уже подменена на
            // shuffleQueue (см. initShuffleQueue/playRandomTrack/playNextTrack).
            // Если брать пул из неё, он схлопывается до уже выбранных треков
            // очереди и шаффл начинает повторяться по кругу через ~10 треков.
            // Поэтому берём оригинальный список, сохранённый до включения шаффла.
            pool = preShuffleTrackList?.length > 0 ? preShuffleTrackList
                 : currentTrackList?.length > 0    ? currentTrackList
                 : favorites?.length > 0           ? favorites
                 : topTracks;
    }
    // Фильтруем заблокированные
    if (typeof DislikeManager !== 'undefined') {
        const nb = pool.filter(t => !DislikeManager.isBlocked(t.audio));
        if (nb.length > 0) pool = nb;
    }
    return pool;
}

// Добавляет N случайных треков в конец shuffleQueue, избегая повторов
function extendShuffleQueue(n = 10) {
    const pool = getShufflePool();
    if (pool.length === 0) return;

    // Аудио уже в очереди (хвост, который ещё не сыгран)
    const inQueue = new Set(
        shuffleQueue.slice(shuffleQueueIndex + 1).map(t => t.audio)
    );

    // Трек, играющий прямо сейчас
    const currentAudio = currentTrackData?.audio;

    let unplayed = pool.filter(t =>
        t.audio !== currentAudio &&
        !inQueue.has(t.audio) &&
        !shufflePlayedAudios.has(t.audio)
    );

    // Сбрасываем цикл (снова разрешаем уже сыгранные треки), только если
    // включён повтор всего плейлиста. Раньше цикл сбрасывался всегда —
    // из-за этого шаффл после реального завершения плейлиста тут же по-тихому
    // начинал новый круг и играл уже прослушанные треки, как будто повторяя их,
    // хотя пользователь этого не просил (repeatMode !== 'all').
    if (unplayed.length === 0) {
        if (repeatMode !== 'all') return; // очередь исчерпана — треков больше нет
        shufflePlayedAudios.clear();
        unplayed = pool.filter(t => t.audio !== currentAudio && !inQueue.has(t.audio));
    }

    // Fisher–Yates на нужных n треков
    const src = [...unplayed];
    const take = Math.min(n, src.length);
    for (let i = 0; i < take; i++) {
        const j = i + Math.floor(Math.random() * (src.length - i));
        [src[i], src[j]] = [src[j], src[i]];
        shuffleQueue.push(src[i]);
    }
}

// Инициализирует очередь с нуля (при включении шаффла или смене контекста)
function initShuffleQueue(startTrack = null) {
    // Сохраняем оригинальный список ДО сброса shuffleQueue.
    // Условие: сохраняем если preShuffleTrackList ещё не задан,
    // ИЛИ если currentTrackList — это не предыдущая shuffleQueue
    // (при повторной инициализации currentTrackList === старый shuffleQueue,
    //  не перезаписываем preShuffleTrackList, иначе потеряем оригинал).
    if (!preShuffleTrackList || currentTrackList !== shuffleQueue) {
        preShuffleTrackList = currentTrackList;
        window.preShuffleTrackList = currentTrackList;
    }

    shuffleQueue = [];
    shuffleQueueIndex = -1;
    shufflePlayedAudios.clear();

    // Если уже играет трек — он первый в очереди
    if (startTrack) {
        shuffleQueue.push(startTrack);
        shuffleQueueIndex = 0;
        shufflePlayedAudios.add(startTrack.audio);
    }

    extendShuffleQueue(10);
    // Обновляем currentTrackList чтобы карусель видела очередь
    currentTrackList = shuffleQueue;
    window.currentTrackList = shuffleQueue;
}

// Пополняет очередь если до конца осталось ≤ 3 треков
function maybeExtendShuffleQueue() {
    const remaining = shuffleQueue.length - 1 - shuffleQueueIndex;
    if (remaining <= 3) {
        extendShuffleQueue(10);
        currentTrackList = shuffleQueue;
        window.currentTrackList = shuffleQueue;
    }
}

window.initShuffleQueue   = initShuffleQueue;
window.extendShuffleQueue = extendShuffleQueue;
window.maybeExtendShuffleQueue = maybeExtendShuffleQueue;

// Экспортируем shuffleQueue и shuffleQueueIndex как геттеры —
// карусель (mobile-events.js) читает актуальные значения напрямую
Object.defineProperty(window, 'shuffleQueue', {
    get: () => shuffleQueue,
    configurable: true
});
Object.defineProperty(window, 'shuffleQueueIndex', {
    get: () => shuffleQueueIndex,
    set: (v) => { shuffleQueueIndex = v; },
    configurable: true
});
Object.defineProperty(window, 'isShuffleActive', {
    get: () => isShuffleActive,
    set: (v) => { isShuffleActive = v; },
    configurable: true
});
// ──────────────────────────────────────────────────────────────────────────

async function playRandomTrack() {
    // Если очередь пустая — инициализируем
    if (shuffleQueue.length === 0) {
        initShuffleQueue(currentTrackData);
    }

    // Берём следующий трек из очереди
    shuffleQueueIndex++;
    if (shuffleQueueIndex >= shuffleQueue.length) {
        extendShuffleQueue(10);
    }
    const nextTrack = shuffleQueue[shuffleQueueIndex];
    if (!nextTrack) {
        // Очередь реально закончилась (repeat выключен) — останавливаемся,
        // как это делает обычный (нешаффл) плейлист по достижении конца,
        // вместо того чтобы молча замирать или откатывать назад.
        shuffleQueueIndex = shuffleQueue.length - 1;
        updatePlayButton(false);
        if (typeof showPlayNotification === 'function') {
            showPlayNotification('Плейлист завершён', 'Все треки проиграны');
        }
        return;
    }

    shufflePlayedAudios.add(nextTrack.audio);

    // Сохраняем в историю
    if (currentTrackData) saveToShuffleHistory(currentTrackData, currentContext);

    // Синхронизируем currentTrackList с очередью
    currentTrackList = shuffleQueue;
    window.currentTrackList = shuffleQueue;

    await playTrackWithContext(nextTrack, currentContext);

    // Пополняем очередь если нужно
    maybeExtendShuffleQueue();
}

// Исправленная функция playNextTrack с поддержкой repeat one
async function playNextTrack() {

    // ===== 1. ПРОВЕРКА REPEAT ONE =====
    if (repeatMode === 'one') {
        audioPlayer.currentTime = 0;
        audioPlayer.play().catch(e => {});
        return;
    }

    trackPlayReported = false;
    isManualSelection = true;

    // Если активен шаффл, проверяем есть ли следующий трек в очереди
    if (isShuffleActive) {
        // Если в очереди есть трек впереди — берём его
        if (shuffleQueueIndex < shuffleQueue.length - 1) {
            shuffleQueueIndex++;
        } else {
            // Добираем ещё и берём следующий
            extendShuffleQueue(10);
            shuffleQueueIndex++;
        }
        const qTrack = shuffleQueue[shuffleQueueIndex];
        if (qTrack) {
            shufflePlayedAudios.add(qTrack.audio);
            if (currentTrackData) saveToShuffleHistory(currentTrackData, currentContext);
            currentTrackList = shuffleQueue;
            window.currentTrackList = shuffleQueue;
            await playTrackWithContext(qTrack, currentContext);
            maybeExtendShuffleQueue();
        } else {
            // Очередь реально закончилась (repeat выключен) — останавливаемся.
            shuffleQueueIndex = shuffleQueue.length - 1;
            updatePlayButton(false);
            if (typeof showPlayNotification === 'function') {
                showPlayNotification('Плейлист завершён', 'Все треки проиграны');
            }
        }
        return;
    }

    // Обычное воспроизведение по контексту
    if (!currentTrackList || !Array.isArray(currentTrackList) || currentTrackList.length === 0) {
        
        if (currentContext === 'album' && currentAlbumId && albumsData[currentAlbumId]) {
            currentTrackList = albumsData[currentAlbumId].tracks;
        } else if (currentContext === 'rate-page' && window.ratePageTrackList && window.ratePageTrackList.length > 0) {
            currentTrackList = window.ratePageTrackList;
        } else {
            updatePlayButton(false);
            return;
        }
    }

    // Находим текущий индекс
    const currentSrc = audioPlayer.src;
    const currentFile = currentSrc ? currentSrc.split('/').pop() : null;

    let currentIndex = -1;
    
    if (currentContext === 'album' && currentAlbumId && albumsData[currentAlbumId]) {
        const album = albumsData[currentAlbumId];
        if (album.tracks) {
            currentIndex = album.tracks.findIndex(track => 
                track?.audio && track.audio.endsWith(currentFile)
            );
        }
    } else {
        currentIndex = currentTrackList.findIndex(track => 
            track?.audio && track.audio.endsWith(currentFile)
        );
    }

    if (currentIndex === -1) {
        updatePlayButton(false);
        return;
    }

    const nextIndex = currentIndex + 1;
    let nextTrack = null;

    if (nextIndex < currentTrackList.length) {
        // Следующий трек
        nextTrack = currentTrackList[nextIndex];

        switch (currentContext) {
            case 'album':
                playTrack(currentAlbumId, nextIndex);
                break;
            case 'rate-page':
                playTrackFromRatePage(nextTrack);
                break;
            case 'rating':
                playTrackFromRating(nextTrack);
                break;
            case 'popular':
                playTrackFromPopular(nextTrack);
                break;
            case 'weekly':
                playTrackFromWeekly(nextTrack);
                break;
            case 'rising':
                playTrackFromRising(nextTrack);
                break;
            case 'mostplayed':
                playTrackFromMostPlayed(nextTrack);
                break;
            case 'favorites':
                playTrackFromFavorites(nextTrack);
                break;
            case 'user-profile':
                playTrackFromUserProfile(nextTrack);
                break;
            case 'tagged-playlist':
                playTrackFromTaggedPlaylist(nextTrack, nextIndex);
                break;
            case 'user-playlist':
                playTrackFromUserPlaylist(nextTrack, nextIndex);
                break;
            case 'nav-search':
                playTrackFromNavSearch(nextTrack, nextIndex);
                break;
            case 'recent-ratings':
                playTrackFromRecentRatings(nextTrack, nextIndex);
                break;
            default:
        }
    } else if (repeatMode === 'all') {
        // Зацикливаем плейлист
        const firstTrack = currentTrackList[0];
        
        switch (currentContext) {
            case 'album':
                playTrack(currentAlbumId, 0);
                break;
            case 'rate-page':
                playTrackFromRatePage(firstTrack);
                break;
            case 'rating':
                playTrackFromRating(firstTrack);
                break;
            case 'popular':
                playTrackFromPopular(firstTrack);
                break;
            case 'weekly':
                playTrackFromWeekly(firstTrack);
                break;
            case 'rising':
                playTrackFromRising(firstTrack);
                break;
            case 'mostplayed':
                playTrackFromMostPlayed(firstTrack);
                break;
            case 'favorites':
                playTrackFromFavorites(firstTrack);
                break;
            case 'user-profile':
                playTrackFromUserProfile(firstTrack);
                break;
            case 'tagged-playlist':
                playTrackFromTaggedPlaylist(firstTrack, 0);
                isTaggedPlaylistActive = true;
                break;
            case 'user-playlist':
                playTrackFromUserPlaylist(firstTrack, 0);
                break;
            case 'nav-search':
                playTrackFromNavSearch(firstTrack, 0);
                break;
            case 'recent-ratings':
                playTrackFromRecentRatings(firstTrack, 0);
                break;
        }
    } else {
        // Конец плейлиста
        updatePlayButton(false);
        
        if (currentContext === 'album') {
            showPlayNotification('Альбом завершён', 'Все треки проиграны');
        } else if (currentContext === 'tagged-playlist') {
            isTaggedPlaylistActive = false;
            showPlayNotification('Плейлист завершён', 'Все треки проиграны');
        } else if (currentContext === 'user-playlist') {
            showPlayNotification('Плейлист завершён', 'Все треки проиграны');
        } else if (currentContext === 'nav-search') {
            showPlayNotification('Поиск завершён', 'Все найденные треки проиграны');
        } else if (currentContext === 'recent-ratings') {
            showPlayNotification('Очередь завершена', 'Все треки из последних оценок проиграны');
        }
    }
}

// Исправленная функция playPreviousTrack с поддержкой repeat one
async function playPreviousTrack() {

    // ===== 1. ПРОВЕРКА REPEAT ONE =====
    if (repeatMode === 'one') {
        audioPlayer.currentTime = 0;
        audioPlayer.play().catch(e => {});
        return;
    }

    trackPlayReported = false;
    isManualSelection = true;

    // Если активен шаффл — идём назад по очереди
    if (isShuffleActive) {
        if (shuffleQueueIndex > 0) {
            shuffleQueueIndex--;
            const qTrack = shuffleQueue[shuffleQueueIndex];
            if (qTrack) {
                currentTrackList = shuffleQueue;
                window.currentTrackList = shuffleQueue;
                await playTrackWithContext(qTrack, currentContext);
            }
        } else {
            audioPlayer.currentTime = 0;
            audioPlayer.play().catch(() => {});
        }
        return;
    }

    // Обычное воспроизведение по контексту
    if (!currentTrackList || !Array.isArray(currentTrackList) || currentTrackList.length === 0) {
        
        if (currentContext === 'album' && currentAlbumId && albumsData[currentAlbumId]) {
            currentTrackList = albumsData[currentAlbumId].tracks;
        } else if (currentContext === 'rate-page' && window.ratePageTrackList && window.ratePageTrackList.length > 0) {
            currentTrackList = window.ratePageTrackList;
        } else {
            updatePlayButton(false);
            return;
        }
    }

    // Находим текущий индекс
    const currentSrc = audioPlayer.src;
    const currentFile = currentSrc ? currentSrc.split('/').pop() : null;

    let currentIndex = -1;
    
    if (currentContext === 'album' && currentAlbumId && albumsData[currentAlbumId]) {
        const album = albumsData[currentAlbumId];
        if (album.tracks) {
            currentIndex = album.tracks.findIndex(track => 
                track?.audio && track.audio.endsWith(currentFile)
            );
        }
    } else {
        currentIndex = currentTrackList.findIndex(track => 
            track?.audio && track.audio.endsWith(currentFile)
        );
    }

    if (currentIndex === -1) {
        updatePlayButton(false);
        return;
    }

    const prevIndex = currentIndex - 1;
    let prevTrack = null;

    if (prevIndex >= 0) {
        // Предыдущий трек
        prevTrack = currentTrackList[prevIndex];

        switch (currentContext) {
            case 'album':
                playTrack(currentAlbumId, prevIndex);
                break;
            case 'rate-page':
                playTrackFromRatePage(prevTrack);
                break;
            case 'rating':
                playTrackFromRating(prevTrack);
                break;
            case 'popular':
                playTrackFromPopular(prevTrack);
                break;
            case 'weekly':
                playTrackFromWeekly(prevTrack);
                break;
            case 'rising':
                playTrackFromRising(prevTrack);
                break;
            case 'mostplayed':
                playTrackFromMostPlayed(prevTrack);
                break;
            case 'favorites':
                playTrackFromFavorites(prevTrack);
                break;
            case 'user-profile':
                playTrackFromUserProfile(prevTrack);
                break;
            case 'tagged-playlist':
                playTrackFromTaggedPlaylist(prevTrack, prevIndex);
                break;
            case 'user-playlist':
                playTrackFromUserPlaylist(prevTrack, prevIndex);
                break;
            case 'nav-search':
                playTrackFromNavSearch(prevTrack, prevIndex);
                break;
            case 'recent-ratings':
                playTrackFromRecentRatings(prevTrack, prevIndex);
                break;
            default:
        }
    } else if (repeatMode === 'all') {
        // Зацикливаем плейлист (переход на последний)
        const lastTrack = currentTrackList[currentTrackList.length - 1];
        const lastIndex = currentTrackList.length - 1;
        
        switch (currentContext) {
            case 'album':
                playTrack(currentAlbumId, lastIndex);
                break;
            case 'rate-page':
                playTrackFromRatePage(lastTrack);
                break;
            case 'rating':
                playTrackFromRating(lastTrack);
                break;
            case 'popular':
                playTrackFromPopular(lastTrack);
                break;
            case 'weekly':
                playTrackFromWeekly(lastTrack);
                break;
            case 'rising':
                playTrackFromRising(lastTrack);
                break;
            case 'mostplayed':
                playTrackFromMostPlayed(lastTrack);
                break;
            case 'favorites':
                playTrackFromFavorites(lastTrack);
                break;
            case 'user-profile':
                playTrackFromUserProfile(lastTrack);
                break;
            case 'tagged-playlist':
                playTrackFromTaggedPlaylist(lastTrack, lastIndex);
                isTaggedPlaylistActive = true;
                break;
            case 'user-playlist':
                playTrackFromUserPlaylist(lastTrack, lastIndex);
                break;
            case 'nav-search':
                playTrackFromNavSearch(lastTrack, lastIndex);
                break;
            case 'recent-ratings':
                playTrackFromRecentRatings(lastTrack, lastIndex);
                break;
        }
    } else {
        // Начало плейлиста
        showPlayNotification('Начало плейлиста', 'Это первый трек');
    }
}
// Обновляем функцию playTrackFromRating
const originalPlayTrackWithContext = playTrackWithContext;
playTrackWithContext = function(track, context, index = null) {
    animateTrackChange();
    originalPlayTrackWithContext(track, context, index);
};
// Обновляем функцию playRandomTrack
const originalPlayRandomTrack = playRandomTrack;
playRandomTrack = function() {
    animateTrackChange();
    originalPlayRandomTrack();
};

// Обновляем функцию playNextTrack
const originalPlayNextTrack = playNextTrack;
playNextTrack = function() {
    animateTrackChange();
    originalPlayNextTrack();
};

// Обновляем функцию playPreviousTrack
const originalPlayPreviousTrack = playPreviousTrack;
playPreviousTrack = function() {
    animateTrackChange();
    originalPlayPreviousTrack();
};

/* ============================================================================
   Section: Media Session integration
   ============================================================================ */

// ================ MEDIA SESSION API ================
// Инициализация Media Session для управления с телефона
function initMediaSession() {
    if (!('mediaSession' in navigator)) {
        return;
    }


    // Устанавливаем обработчики событий
    navigator.mediaSession.setActionHandler('play', () => {
        audioPlayer.play();
    });

    navigator.mediaSession.setActionHandler('pause', () => {
        audioPlayer.pause();
    });

    navigator.mediaSession.setActionHandler('previoustrack', () => {
        playPreviousTrack();
    });

    navigator.mediaSession.setActionHandler('nexttrack', () => {
        if (isShuffleActive) {
            playRandomTrack();
        } else {
            playNextTrack();
        }
    });

    navigator.mediaSession.setActionHandler('stop', () => {
        audioPlayer.pause();
        audioPlayer.currentTime = 0;
    });

    // Для Android: кнопка перемотки назад
    try {
        navigator.mediaSession.setActionHandler('seekbackward', (details) => {
            const skipTime = details.seekOffset || 10;
            audioPlayer.currentTime = Math.max(0, audioPlayer.currentTime - skipTime);
        });
    } catch (e) {
    }

    // Для Android: кнопка перемотки вперед
    try {
        navigator.mediaSession.setActionHandler('seekforward', (details) => {
            const skipTime = details.seekOffset || 10;
            audioPlayer.currentTime = Math.min(audioPlayer.duration, audioPlayer.currentTime + skipTime);
        });
    } catch (e) {
    }

    // Для Android: кнопка перемотки к определенной позиции
    try {
        navigator.mediaSession.setActionHandler('seekto', (details) => {
            if (details.seekTime) {
                audioPlayer.currentTime = details.seekTime;
            }
        });
    } catch (e) {
    }
}

// Обновление метаданных для Media Session
function updateMediaSessionMetadata(trackData) {
    if (!('mediaSession' in navigator)) return;

    // Определяем обложку
    let artwork = [];
    if (trackData && trackData.cover) {
        artwork = [
            { src: trackData.cover, sizes: '96x96', type: 'image/png' },
            { src: trackData.cover, sizes: '128x128', type: 'image/png' },
            { src: trackData.cover, sizes: '192x192', type: 'image/png' },
            { src: trackData.cover, sizes: '256x256', type: 'image/png' },
            { src: trackData.cover, sizes: '384x384', type: 'image/png' },
            { src: trackData.cover, sizes: '512x512', type: 'image/png' }
        ];
    } else {
        // Заглушка
        artwork = [
            { src: 'images/default-cover.png', sizes: '512x512', type: 'image/png' }
        ];
    }

    // Устанавливаем метаданные
    navigator.mediaSession.metadata = new MediaMetadata({
        title: trackData?.trackTitle || 'Неизвестный трек',
        artist: trackData?.artist || 'Неизвестный исполнитель',
        album: trackData?.albumTitle || 'GAYSKY MUSIC',
        artwork: artwork
    });

}

// Обновление состояния воспроизведения для Media Session
function updateMediaSessionPlaybackState() {
    if (!('mediaSession' in navigator)) return;

    navigator.mediaSession.playbackState = audioPlayer.paused ? 'paused' : 'playing';
}

// Обновление позиции воспроизведения для Media Session
function updateMediaSessionPositionState() {
    if (!('mediaSession' in navigator) || !audioPlayer.duration || !audioPlayer.currentTime) return;

    try {
        navigator.mediaSession.setPositionState({
            duration: audioPlayer.duration,
            playbackRate: 1,
            position: audioPlayer.currentTime
        });
    } catch (e) {
    }
}

/* ============================================================================
   Section: audio normalization
   ============================================================================ */

// ========== НОРМАЛИЗАЦИЯ ЗВУКА v8 ==========
//
// Gain хранится в колонке tracks.gain (общий для всех, считается один раз).
// Иерархия получения gain перед play():
//
//   1. Трек пришёл из API уже с gain → мгновенно, ДО play()
//   2. БД-запрос по track id          → мгновенно, ДО play()
//   3. Range-fetch первых 300 KB      → параллельно с loadedmetadata, ДО play()
//   4. Полный анализ в фоне           → уточняет + сохраняет в БД для всех
//
// v7: gain по RMS больше не режется жёстким пиковым капом (это убивало буст
// тихих треков с живыми пиками). Защита от клиппинга перенесена на лимитер
// (DynamicsCompressorNode) в самом audio-графе: _gain → _limiter → destination.
//
// v8: расчёт gain полностью переписан — вместо голого RMS теперь упрощённый
// ITU-R BS.1770 (K-weighting + гейтинг тишины, цель -14 LUFS вместо RMS=0.12).
// Это ДРУГАЯ шкала и другие числа gain, поэтому все gain, сохранённые в БД
// версиями v6/v7, несовместимы и обязательно должны быть пересчитаны —
// просто задеплоить этот файл недостаточно, старый кэш в tracks.gain
// не заменится сам. Проще всего — один раз очистить колонку:
//   UPDATE tracks SET gain = NULL;
// после чего normalizeTrack()/prefetch* пересчитают всё заново по новой формуле.

const NORM = {
    // v8: цель теперь в LUFS (интегральная громкость по упрощённому ITU-R BS.1770),
    // а не в сыром RMS. -14 LUFS — стандарт стриминга (Spotify/YouTube Music).
    // Старый targetRMS=0.12 был занижен относительно типичного современного
    // мастеринга (~-14..-10 LUFS у большинства треков), из-за чего gain почти
    // всегда получался < 1 — нормализация выглядела так, будто "только тише".
    targetLoudnessLUFS:  -14,
    absoluteGateLUFS:    -70,   // блоки тише этого — считаем тишиной, не учитываем
    relativeGateLU:      -10,   // относительный гейт: -10 LU от предварительного среднего
    blockSizeSec:        0.4,   // размер блока измерения (400 мс, как в BS.1770)
    kWeightSampleRate:   48000, // коэффициенты K-weighting заданы для этой частоты, поэтому ресемплим перед фильтрацией

    peakThreshold:       0.95,  // используется лимитером (DynamicsCompressorNode), а не как жёсткий кап на gain
    minGain:             0.3,
    maxGain:             4.0,
    fadeInDuration:      0,      // сек — плавный старт когда gain уже известен
    correctionDuration:  1.8,    // сек — фоновая корректировка
    rangeSizeBytes:      300000,
    correctionThreshold: 0.12,
    apiUrl:              '../api/normalization.php',
    enabled:             true,
    debug:               false,
};

// ─── Web Audio граф ───────────────────────────────────────────────
let _ctx     = null;
let _gain    = null;
let _source  = null;
let _limiter = null; // защита от клиппинга ПОСЛЕ gain — раньше эту роль выполнял жёсткий кап на сам gain

let _currentGain     = 1.0;
let _currentTrackId  = null; // чтобы не применять gain от старого трека

// Сессионный кеш: trackId → gain (число)
// Заполняется из: данных API при загрузке треков, БД-запросов, расчёта
const _gainCache = {};

// ─── Флаг пользовательского жеста ────────────────────────────────
// AudioContext нельзя создать без жеста пользователя (политика браузера).
// Выставляем флаг при первом клике/тапе, после чего _initCtx() начнёт работать.
let _userGestureReceived = false;
let _pendingInit = false; // true = _initCtx ждёт жеста

function _onFirstGesture() {
    if (_userGestureReceived) return;
    _userGestureReceived = true;
    // Контекст нужен, если кто-то уже просил нормализацию ИЛИ трек уже загружен
    // (восстановлен после перезагрузки страницы). Во втором случае раньше контекст
    // создавался только в 'play'-событии — то есть ПОСЛЕ старта звука, и первые
    // мгновения (а иногда и весь трек) играли с gain=1.0 без нормализации.
    const hasLoadedTrack = typeof audioPlayer !== 'undefined' && audioPlayer && !!audioPlayer.src;
    if (_pendingInit || (NORM.enabled && hasLoadedTrack)) {
        _pendingInit = false;
        if (_initCtx()) {
            // Если контекст завис в suspended — размораживаем
            if (_ctx.state === 'suspended') _ctx.resume().catch(() => {});
            // Сразу, синхронно, ДО того как обработчик клика вызовет play()
            _applyCachedForCurrent();
        }
    }
}

// Применяет gain текущего трека из сессионного кеша без единого await.
// Нужна в момент создания контекста: там нельзя ждать сеть — play() следует сразу.
function _applyCachedForCurrent() {
    if (!_gain || !_ctx) return false;
    if (typeof currentTrackData === 'undefined' || !currentTrackData) return false;
    const id = currentTrackData.trackId != null ? String(currentTrackData.trackId)
             : (currentTrackData.id != null ? String(currentTrackData.id) : null);
    if (!id || _gainCache[id] == null) return false;
    _currentTrackId = id;
    _applyGain(_gainCache[id], 0, id);
    return true;
}

// Повторная попытка нормализации на первом жесте. Слушатели вешаются ОДИН раз и
// снимаются все разом (раньше каждый вызов добавлял по 3 слушателя с once:true,
// и два из трёх оставались висеть и срабатывали позже — на случайном keydown/touchstart).
let _gestureRetryArmed = false;
function _armGestureRetry() {
    if (_gestureRetryArmed) return;
    _gestureRetryArmed = true;
    const ac = new AbortController();
    const run = () => {
        ac.abort();
        _gestureRetryArmed = false;
        if (typeof currentTrackData !== 'undefined' && currentTrackData) {
            normalizeTrack(currentTrackData).catch(() => {});
        }
    };
    ['click', 'touchstart', 'keydown'].forEach(evt =>
        document.addEventListener(evt, run, { capture: true, signal: ac.signal }));
}

['click', 'touchstart', 'keydown', 'mousedown'].forEach(evt => {
    document.addEventListener(evt, _onFirstGesture, { once: false, passive: true, capture: true });
});

// ─── 1. Инициализация AudioContext ───────────────────────────────

function _initCtx() {
    if (_ctx) return true;
    // Нельзя создать AudioContext без жеста пользователя
    if (!_userGestureReceived) {
        _pendingInit = true; // запомним — создадим при первом жесте
        return false;
    }
    try {
        _ctx    = new (window.AudioContext || window.webkitAudioContext)();
        _gain   = _ctx.createGain();
        _source = _ctx.createMediaElementSource(audioPlayer);

        // Лимитер вместо жёсткого капа на gain по пикам.
        // Раньше _calcGain урезал буст ЛЮБОГО трека с высоким пиком, даже
        // если RMS был тихим (типичный случай для живых/акустических записей) —
        // из-за этого буст тихих треков почти никогда не срабатывал.
        // Теперь gain считается только по RMS и может доходить до NORM.maxGain,
        // а редкие пики после буста мягко подрезает лимитер, не трогая
        // основной уровень громкости.
        _limiter = _ctx.createDynamicsCompressor();
        _limiter.threshold.setValueAtTime(-2, _ctx.currentTime);  // дБ, ~ NORM.peakThreshold
        _limiter.knee.setValueAtTime(0, _ctx.currentTime);        // жёсткое колено — работает как лимитер, а не компрессор
        _limiter.ratio.setValueAtTime(20, _ctx.currentTime);      // максимально доступное соотношение = жёсткий лимит
        _limiter.attack.setValueAtTime(0.003, _ctx.currentTime);  // быстрая реакция на транзиенты
        _limiter.release.setValueAtTime(0.25, _ctx.currentTime);

        _source.connect(_gain);
        _gain.connect(_limiter);
        _limiter.connect(_ctx.destination);
        _gain.gain.value = 1.0;
        _log('AudioContext инициализирован (с лимитером)');
        return true;
    } catch (e) {
        _ctx = null;
        return false;
    }
}

// ─── 2. Применение gain ──────────────────────────────────────────

function _applyGain(value, durationSec, trackId) {
    if (!_gain || !_ctx) return;
    if (trackId !== undefined && trackId !== _currentTrackId) {
        _log('Игнорируем устаревший gain для трека ' + trackId);
        return;
    }
    const v = Math.max(NORM.minGain, Math.min(value, NORM.maxGain));
    _currentGain = v;
    _gain.gain.cancelScheduledValues(_ctx.currentTime);
    if (!durationSec || durationSec <= 0) {
        _gain.gain.setValueAtTime(v, _ctx.currentTime);
    } else {
        _gain.gain.setValueAtTime(_gain.gain.value, _ctx.currentTime);
        _gain.gain.linearRampToValueAtTime(v, _ctx.currentTime + durationSec);
    }
    _log('Gain → ' + v.toFixed(3) + (durationSec ? ' (' + durationSec + 's)' : ''));
}

// ─── 3. Расчёт gain из AudioBuffer (упрощённый ITU-R BS.1770 / LUFS) ─────
//
// Три проблемы старого RMS-подхода и как они решены здесь:
//
// 1) "Только понижает" — targetRMS был занижен относительно типичного
//    современного мастеринга. Решение: цель теперь в LUFS (-14, как у
//    Spotify/YouTube), а не в произвольных единицах амплитуды.
// 2) "Не учитывает частоты" (бас "весит" в RMS как вокал, хотя звучит
//    тише) — решение: K-weighting фильтр (2 биквада) перед измерением,
//    как того требует BS.1770.
// 3) "Тихие интро/паузы размывают среднее" — решение: гейтинг блоков
//    по 400 мс (абсолютный порог -70 LUFS + относительный -10 LU от
//    предварительного среднего), тихие блоки не участвуют в оценке.

// Коэффициенты K-weighting заданы стандартом для fs=48000 Гц (см. ITU-R
// BS.1770-4, Table 1). Поэтому перед фильтрацией всегда ресемплим в 48kHz.
const _KW_STAGE1 = { b0: 1.53512485958697, b1: -2.69169618940638, b2: 1.19839281085285,
                     a1: -1.69065929318241, a2: 0.73248077421585 }; // shelving pre-filter
const _KW_STAGE2 = { b0: 1.0, b1: -2.0, b2: 1.0,
                     a1: -1.99004745483398, a2: 0.99007225036621 }; // RLB high-pass

function _biquad(data, c) {
    const out = new Float32Array(data.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < data.length; i++) {
        const x0 = data[i];
        const y0 = c.b0 * x0 + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
        out[i] = y0;
        x2 = x1; x1 = x0;
        y2 = y1; y1 = y0;
    }
    return out;
}

async function _resampleTo48k(audioBuffer) {
    if (audioBuffer.sampleRate === NORM.kWeightSampleRate) return audioBuffer;
    const targetLen = Math.ceil(audioBuffer.duration * NORM.kWeightSampleRate);
    const offline = new OfflineAudioContext(audioBuffer.numberOfChannels, targetLen, NORM.kWeightSampleRate);
    const src = offline.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(offline.destination);
    src.start(0);
    return offline.startRendering();
}

function _calcGain_sync(audioBuffer48k) {
    const sr          = audioBuffer48k.sampleRate;
    const blockSize    = Math.max(1, Math.round(sr * NORM.blockSizeSec));
    const numChannels  = audioBuffer48k.numberOfChannels;
    let maxPeak        = 0;

    // K-weight каждый канал целиком (2 каскада биквадов)
    const weighted = [];
    for (let ch = 0; ch < numChannels; ch++) {
        const raw = audioBuffer48k.getChannelData(ch);
        for (let i = 0; i < raw.length; i++) {
            const abs = Math.abs(raw[i]);
            if (abs > maxPeak) maxPeak = abs;
        }
        weighted.push(_biquad(_biquad(raw, _KW_STAGE1), _KW_STAGE2));
    }

    const len = weighted[0] ? weighted[0].length : 0;
    const numBlocks = Math.floor(len / blockSize);
    if (numBlocks < 1) return 1.0;

    // Мощность (сумма квадратов) по блокам, каналы суммируются (вес 1.0 — L/R)
    const blockPower = new Array(numBlocks).fill(0);
    for (let ch = 0; ch < numChannels; ch++) {
        const data = weighted[ch];
        for (let b = 0; b < numBlocks; b++) {
            let sumSq = 0;
            const start = b * blockSize;
            for (let i = start; i < start + blockSize; i++) sumSq += data[i] * data[i];
            blockPower[b] += sumSq / blockSize;
        }
    }

    const powerToLufs = p => (p > 0 ? -0.691 + 10 * Math.log10(p) : -Infinity);
    const absGatePower = Math.pow(10, (NORM.absoluteGateLUFS + 0.691) / 10);

    // Первый проход: абсолютный гейт
    const passAbs = blockPower.filter(p => p > absGatePower);
    if (passAbs.length === 0) return 1.0; // трек тише абсолютного порога целиком — не трогаем

    const meanAbs = passAbs.reduce((s, p) => s + p, 0) / passAbs.length;
    const relGateLufs  = powerToLufs(meanAbs) + NORM.relativeGateLU;
    const relGatePower = Math.pow(10, (relGateLufs + 0.691) / 10);

    // Второй проход: относительный гейт от среднего, полученного после первого
    const passRel = passAbs.filter(p => p > relGatePower);
    const finalSet = passRel.length > 0 ? passRel : passAbs;
    const integratedPower = finalSet.reduce((s, p) => s + p, 0) / finalSet.length;
    const integratedLufs  = powerToLufs(integratedPower);

    const gainDb = NORM.targetLoudnessLUFS - integratedLufs;
    let gain = Math.pow(10, gainDb / 20);

    // Подстраховка на случай уже клиппированного/перегруженного исходника —
    // не даём умножать явный клиппинг источника (обычный лимитер в графе
    // всё равно есть, это только доп. защита на этапе расчёта).
    if (maxPeak > 0.98) gain = Math.min(gain, 1 / maxPeak);

    return gain;
}

async function _calcGain(audioBuffer) {
    const resampled = await _resampleTo48k(audioBuffer);
    return _calcGain_sync(resampled);
}

// ─── 4. Range-fetch анализ ───────────────────────────────────────

async function _analyzeRange(audioUrl) {
    const resp = await fetch(audioUrl, {
        mode: 'cors',
        credentials: 'same-origin',
        headers: { 'Range': 'bytes=0-' + (NORM.rangeSizeBytes - 1) }
    });
    if (!resp.ok && resp.status !== 206) throw new Error('HTTP ' + resp.status);
    const buf    = await resp.arrayBuffer();
    const tmpCtx = new OfflineAudioContext(1, 44100 * 30, 44100);
    const audio  = await tmpCtx.decodeAudioData(buf);
    return await _calcGain(audio);
}

// ─── 5. Полный анализ ────────────────────────────────────────────

async function _analyzeFull(audioUrl) {
    const resp = await fetch(audioUrl, { mode: 'cors', credentials: 'same-origin' });
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const buf    = await resp.arrayBuffer();
    const tmpCtx = new OfflineAudioContext(1, 44100 * 600, 44100);
    const audio  = await tmpCtx.decodeAudioData(buf);
    return await _calcGain(audio);
}

// ─── 6. БД: загрузить gain для списка треков ─────────────────────

async function _fetchGainsFromDb(trackIds) {
    if (!trackIds || trackIds.length === 0) return;
    const CHUNK_SIZE = 50;
    let totalReceived = 0;
    try {
        for (let i = 0; i < trackIds.length; i += CHUNK_SIZE) {
            const chunk  = trackIds.slice(i, i + CHUNK_SIZE);
            const params = chunk.map(id => 'ids[]=' + id).join('&');
            const resp   = await fetch(NORM.apiUrl + '?' + params);
            if (!resp.ok) continue;
            const json = await resp.json();
            if (json.success && json.data) {
                for (const [id, gain] of Object.entries(json.data)) {
                    _gainCache[String(id)] = gain;
                }
                totalReceived += Object.keys(json.data).length;
            }
        }
        _log('БД: получено ' + totalReceived + ' значений gain');
    } catch (e) {
        _log('БД fetch ошибка: ' + e.message);
    }
}

// ─── 7. БД: сохранить gain ───────────────────────────────────────

function _saveGainToDb(trackId, gain) {
    fetch(NORM.apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: trackId, gain: gain })
    }).catch(() => {});
}

// ─── 8. Главная функция ──────────────────────────────────────────
//
// trackData = { id, audio, gain? }
// gain? — если трек пришёл из API уже с gain, используем сразу.
//
// Вызывается в player-logic.js параллельно с loadedmetadata:
//   await Promise.all([metadataPromise, normalizeTrack(trackData)])

//
// Возвращает:
//   true  — нормализация применена (или не нужна: выключена / нечего нормализовать)
//   false — нормализация нужна, но ещё невозможна (нет пользовательского жеста →
//           нет AudioContext). Звук в этот момент запускать НЕЛЬЗЯ: он пойдёт
//           мимо графа с gain=1.0, а на первом клике контекст создастся и
//           громкость резко просядет — это и есть эффект «нормализация сработала
//           второй раз после перезагрузки».

async function normalizeTrack(trackData) {
    if (!NORM.enabled) return true;

    // Если жеста ещё не было — ставим отложенное применение
    if (!_userGestureReceived) {
        _pendingInit = true;
        _armGestureRetry();
        return false;
    }

    if (!_initCtx()) return false;
    if (_ctx.state === 'suspended') await _ctx.resume();

    // Совместимость: принимаем и строку (старый вызов) и объект трека
    if (typeof trackData === 'string') {
        trackData = { id: null, audio: trackData };
    }

    const trackId  = trackData.id != null ? String(trackData.id)
                    : (trackData.trackId != null ? String(trackData.trackId) : null);
    const audioUrl = trackData.audio;

    if (!audioUrl) {
        return true;
    }
    _currentTrackId = trackId;

    // ── Приоритет 1: gain уже есть в объекте трека (пришёл из API)
    if (trackData.gain != null) {
        _gainCache[trackId] = trackData.gain;
    }

    // ── Приоритет 2: gain есть в сессионном кеше
    if (_gainCache[trackId] != null) {
        _applyGain(_gainCache[trackId], 0, trackId);
        _log('Кеш (мгновенно): gain=' + _gainCache[trackId].toFixed(3));
        return true;
    }

    // ── Нет кеша — пробуем БД по trackId
    if (trackId) {
        await _fetchGainsFromDb([trackId]);
        if (_gainCache[trackId] != null) {
            if (_currentTrackId !== trackId) return true;
            _applyGain(_gainCache[trackId], 0, trackId);
            _log('БД (мгновенно): gain=' + _gainCache[trackId].toFixed(3));
            return true;
        }
    }

    // ── Нет в БД — глушим ДО play, потом вычисляем
    _gain.gain.setValueAtTime(0, _ctx.currentTime);
    _currentGain = 0;
    _log('Нет кеша — gain=0, запускаем Range-анализ');

    // ── Приоритет 3: Range-fetch (параллельно с loadedmetadata в player-logic)
    let rangeGain = null;
    try {
        rangeGain = await _analyzeRange(audioUrl);
        if (_currentTrackId !== trackId) return true;
        _log('Range готов: gain=' + rangeGain.toFixed(3));
    } catch (e) {
        _log('Range ошибка: ' + e.message);
    }

    // Применяем с fade-in (нет резкого старта)
    _applyGain(rangeGain !== null ? rangeGain : 1.0, NORM.fadeInDuration, trackId);

    // ── Приоритет 4: Полный анализ в фоне
    _runFullAnalysis(audioUrl, trackId, rangeGain !== null ? rangeGain : 1.0);
    return true;
}

async function _runFullAnalysis(audioUrl, trackId, appliedGain) {
    try {
        const fullGain = await _analyzeFull(audioUrl);
        if (_currentTrackId !== trackId) return;

        // Сохраняем в кеш и БД
        _gainCache[trackId] = fullGain;
        if (trackId) _saveGainToDb(parseInt(trackId), fullGain);

        // Плавная корректировка если отличается
        const diff = Math.abs(fullGain - appliedGain) / (appliedGain || 1);
        _log('Полный анализ: gain=' + fullGain.toFixed(3) + ' diff=' + (diff * 100).toFixed(1) + '%');
        if (diff > NORM.correctionThreshold) {
            _applyGain(fullGain, NORM.correctionDuration, trackId);
        } else {
            _applyGain(fullGain, 0.3, trackId);
        }
    } catch (e) {
    }
}

// ─── 9. Предзагрузка gain для плейлиста ─────────────────────────
//
// Вызывай при загрузке любого списка треков.
// Треки у которых gain уже есть в объекте — кешируются из данных API.
// Остальные — один запрос к БД.

window.prefetchNormalizationBatch = async function(tracks) {
    if (!NORM.enabled || !tracks || !tracks.length) return;

    const needDb = [];
    for (const t of tracks) {
        const id = String(t.id ?? t.trackId ?? '');
        if (!id) continue;
        if (t.gain != null) {
            _gainCache[id] = t.gain;  // уже пришло из API — просто кешируем
        } else if (_gainCache[id] == null) {
            needDb.push(id);
        }
    }

    if (needDb.length > 0) {
        _log('Запрашиваем gain из БД для ' + needDb.length + ' треков');
        await _fetchGainsFromDb(needDb);
    } else {
        _log('Batch: всё уже в кеше');
    }
};

// ─── 10. Prefetch следующего трека ───────────────────────────────

const _prefetching = new Set();

window.prefetchNormalization = async function(trackData) {
    if (!NORM.enabled || !trackData?.audio) return;
    const id = String(trackData.id ?? trackData.trackId ?? '');

    // Если gain уже известен — просто кешируем
    if (trackData.gain != null && id) {
        _gainCache[id] = trackData.gain;
        return;
    }

    if (!id || _gainCache[id] != null || _prefetching.has(id)) return;
    _prefetching.add(id);
    _log('Prefetch: id=' + id);
    try {
        const gain = await _analyzeFull(trackData.audio);
        _gainCache[id] = gain;
        if (id) _saveGainToDb(parseInt(id), gain);
        _log('Prefetch готов: gain=' + gain.toFixed(3));
    } catch (e) {
    } finally {
        _prefetching.delete(id);
    }
};

// ─── Утилиты ─────────────────────────────────────────────────────

function _log(msg) {
    if (NORM.debug) console.log('[Norm] ' + msg);
}

// ─── Экспорт ─────────────────────────────────────────────────────

window.normalizeTrack = normalizeTrack;

window.getNormalizationStatus = function() {
    return {
        enabled:    NORM.enabled,
        currentGain: _currentGain,
        cacheSize:  Object.keys(_gainCache).length,
        prefetching: _prefetching.size,
        audioCtx:   _ctx ? _ctx.state : 'off',
    };
};

window.debugNormalization = {
    status:   () => window.getNormalizationStatus(),
    cache:    () => Object.entries(_gainCache).slice(0, 15).map(([id, g]) =>
                  ({ id, gain: (+g).toFixed(3) })),
    clearCache: () => {
        for (const k in _gainCache) delete _gainCache[k];
    },
    toggle:   () => {
        NORM.enabled = !NORM.enabled;
        if (!NORM.enabled && _gain) _gain.gain.setValueAtTime(1.0, _ctx?.currentTime || 0);
    },
    setDebug: (v) => { NORM.debug = v; },
};

_log('Загружена v8 (LUFS/K-weighting)');
