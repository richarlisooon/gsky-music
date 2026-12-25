/* ============================================================================
   Section: shared modals, upload forms and rating dialogs
   ============================================================================ */

// ── Блокировка скролла ──
// Не используем position:fixed на body — это создаёт новый containing block
// для position:fixed потомков и ломает позиционирование модалок внутри body.
// Вместо этого: сохраняем scrollY, блокируем overflow на html+body,
// восстанавливаем позицию при разблокировке.
function lockScroll() {
    const scrollY = window.scrollY;
    document.body.dataset.scrollY = scrollY;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    document.body.classList.add('scroll-locked');
    const bd = document.getElementById('modal-backdrop');
    if (bd) bd.classList.add('active');
}
function unlockScroll() {
    const savedY = parseInt(document.body.dataset.scrollY || '0', 10);
    document.documentElement.style.overflow = '';
    document.body.style.overflow = '';
    document.body.classList.remove('scroll-locked');
    window.scrollTo({ top: savedY, behavior: 'instant' });
    const bd = document.getElementById('modal-backdrop');
    if (bd) bd.classList.remove('active');
}

// ===== НОВОЕ: Глобальные переменные для защиты оценивания =====
let isRatingModalOpen = false;
let ratingTrackSnapshot = null;
Object.defineProperty(window, 'ratingTrackSnapshot', { get: () => ratingTrackSnapshot, set: v => { ratingTrackSnapshot = v; } }); // Снимок трека для защиты от переключения

function openUploadModal() {
    const modal = document.getElementById('upload-modal');
    if (!modal) return;

    // 1. Сначала сбрасываем DOM в исходное состояние
    umDisposeAllPreviews();
    trackCount = 1;
    document.getElementById('additional-tracks').innerHTML = '';

    // 2. Очищаем первую форму
    const firstForm = document.querySelector('.track-upload-form');
    if (firstForm) {
        const titleInput = firstForm.querySelector('.track-title');
        if (titleInput) titleInput.value = '';
        const coverInput = firstForm.querySelector('.track-cover');
        if (coverInput) coverInput.value = '';
        const audioInput = firstForm.querySelector('.track-audio');
        if (audioInput) audioInput.value = '';
        // Удаляем старые уведомления о файлах
        firstForm.querySelectorAll('.file-restore-notice').forEach(n => n.remove());
    }

    // 3. Обновляем поле artist актуальным пользователем
    document.querySelectorAll('.track-artist').forEach(el => {
        el.value = currentUser?.username || '';
    });

    // 4. Теперь пытаемся восстановить сохранённые данные
    ReleaseThemes.uploadPicker();
    restoreUploadFormData();

    // 5. Инициализируем TagsEditor на первой форме
    const firstFormEl = document.querySelector('.track-upload-form');
    if (firstFormEl && typeof TagsEditor !== 'undefined') TagsEditor.init(firstFormEl);

    // 6. Список вышедших синглов для добавления в альбом
    if (typeof renderUploadSinglesPicker === 'function') renderUploadSinglesPicker();
    if (typeof renderUploadOrderPicker === 'function') renderUploadOrderPicker();

    // 7. Публикация: по умолчанию «Сейчас» + список запланированных релизов
    if (typeof initPublishSchedule === 'function') initPublishSchedule();

    modal.style.display = 'flex';
    lockScroll();
}

function closeUploadModal() {
    const modal = document.getElementById('upload-modal');
    if (modal) {
        umPauseAllPreviews();
        saveUploadFormData(); // Сохраняем данные перед закрытием
        modal.style.display = 'none';
        unlockScroll();
    }
}

// Открытие модального окна загрузки видео
function openVideoUploadModal() {
    const modal = document.getElementById('video-upload-modal');
    if (modal) {
        modal.style.display = 'flex';
        lockScroll();
    }
}

// Закрытие модального окна загрузки видео
function closeVideoUploadModal() {
    const modal = document.getElementById('video-upload-modal');
    if (modal) {
        modal.style.display = 'none';
        unlockScroll();
        // Очищаем форму
        resetVideoUploadForm();
    }
}

// Функция сброса формы видео
function resetVideoUploadForm() {
    document.getElementById('video-title').value = '';
    document.getElementById('video-description').value = '';
    document.getElementById('video-thumbnail').value = '';
    document.getElementById('video-file').value = '';
    document.getElementById('video-upload-status').textContent = '';
}

// Стандартные окна, закрываемые при общем сбросе интерфейса.
const MODAL_IDS = [
    'upload-modal',
    'video-upload-modal',
    'rate-track-modal',
    'search-results-overlay'
];

function closeAllModals() {

    // 1. Сохраняем данные upload-формы перед закрытием (один раз)
    const uploadModal = document.getElementById('upload-modal');
    if (uploadModal && uploadModal.style.display !== 'none') {
        umPauseAllPreviews();
        saveUploadFormData();
    }

    // 2. Закрываем стандартные модалки
    MODAL_IDS.forEach(modalId => {
        const modal = document.getElementById(modalId);
        if (modal) modal.style.display = 'none';
    });

    // 3. Закрываем элементы вне конфига
    const searchOverlay = document.getElementById('search-results-overlay');
    if (searchOverlay) searchOverlay.style.display = 'none';
    unlockScroll();

    // 4. Убираем блокировку скролла
    document.body.classList.remove('modal-open');

}

// ===== ИСПРАВЛЕННАЯ: Функция отправки оценки с использованием snapshot =====
async function submitRating(songId, ratingData) {
    const user = JSON.parse(localStorage.getItem('currentUser')) || null;
    if (!user) {
        showPlayNotification('Требуется авторизация', 'Войдите в аккаунт, чтобы ставить оценки', 'warning');
        navigateTo('login');
        return { ok: false };
    }
    const trackToRate = ratingTrackSnapshot || currentTrackData;
    if (!trackToRate) {
        showPlayNotification('Ошибка', 'Информация о треке не найдена', 'error');
        return { ok: false };
    }
    const payload = {
        audio: songId, rating: ratingData.total,
        title: ratingData.title, artist: ratingData.artist,
        username: user.username, user_id: user.id
    };
    // Если модаль открыта для изменения оценки — добавляем force_update
    if (trackToRate._forceUpdate) {
        payload.force_update = true;
    }
    try {
        const result = await apiRateSong(payload);
        if (result.success) {
            EventBus.emit(EventBus.EVENTS.RATING_SUBMITTED, {
                track: trackToRate,
                rating: ratingData.total,
                songId: songId,
                trackId: trackToRate.trackId || trackToRate.id
            });
        }
        return { ok: true };
    } catch (error) {
        const msg = error.message || '';
        if (msg.includes('already rated')) return { ok: false, alreadyRated: true };
        return { ok: false, error: msg };
    }
}

// ===== НОВАЯ: Функция для защиты кнопок управления плеером =====
function protectPlayerDuringRating() {
    const nextBtn = document.getElementById('nextButton');
    const prevBtn = document.getElementById('prevButton');
    const shuffleBtn = document.getElementById('shuffleButton');
    const fullNextBtn = document.getElementById('full-next');
    const fullPrevBtn = document.getElementById('full-prev');
    
    if (isRatingModalOpen) {
        // ВКЛЮЧАЕМ защиту 🔒
        if (nextBtn) nextBtn.disabled = true;
        if (prevBtn) prevBtn.disabled = true;
        if (shuffleBtn) shuffleBtn.disabled = true;
        if (fullNextBtn) fullNextBtn.disabled = true;
        if (fullPrevBtn) fullPrevBtn.disabled = true;
        console.log('[RATING] Кнопки плеера защищены');
    } else {
        // ОТКЛЮЧАЕМ защиту 🔓
        if (nextBtn) nextBtn.disabled = false;
        if (prevBtn) prevBtn.disabled = false;
        if (shuffleBtn) shuffleBtn.disabled = false;
        if (fullNextBtn) fullNextBtn.disabled = false;
        if (fullPrevBtn) fullPrevBtn.disabled = false;
        console.log('🔓 [RATING] Кнопки плеера разблокированы');
    }
}

// Функция сброса оценки в модальном окне
function resetModalRatingForm() {
    document.querySelectorAll('.modal-slider').forEach(slider => {
        slider.value = 5;
        const valueDisplay = slider.nextElementSibling;
        valueDisplay.textContent = '5';
    });
    updateModalTotalRating();
}

// Функция обновления общего рейтинга в модальном окне
function updateModalTotalRating() {
    // Получаем все основные слайдеры (исключаем множитель)
    const modalSliders = document.querySelectorAll('#modal-rating-criteria .modal-slider');
    const mainSliders = Array.from(modalSliders).filter(s => !s.classList.contains('multiplier-slider'));
    const multiplierSlider = document.querySelector('#modal-rating-criteria .multiplier-slider');

    if (!multiplierSlider) {
        console.error('Modal multiplier slider not found');
        return 0;
    }

    let baseScore = 0;

    // Расчет базовой оценки
    const multipliers = [1, 0.9, 0.7, 0.7, 0.8, 0.9];

    mainSliders.forEach((slider, index) => {
        const value = parseFloat(slider.value);
        if (index < multipliers.length) {
            baseScore += value * multipliers[index];
        }
    });

    // Получаем значение множителя "Общее впечатление"
    let impressionValue = parseFloat(multiplierSlider.value);
    if (multiplierSlider.value == 10) impressionValue = 2;
    else if (multiplierSlider.value == 1) impressionValue = 1;
    else impressionValue = 1 + impressionValue / 10;
    const finalRating = Math.min((baseScore * impressionValue), 100);
    const roundedRating = parseFloat(finalRating.toFixed(1));
    const roundedTotal = parseFloat(finalRating.toFixed(1));

    // Обновляем отображение
    const modalTotalRatingElement = document.getElementById('modal-total-rating');
    if (modalTotalRatingElement) {
        modalTotalRatingElement.textContent = roundedTotal;
    }

    // Обновляем цвет названия трека (эмодзи в названии остаются некрашеными)
    const songTitle = document.getElementById('modal-song-title');
    if (songTitle) {
        let ratingClassPreview = '';
        if (roundedTotal > 0) {
            if (roundedTotal < 60) ratingClassPreview = 'bronze-text';
            else if (roundedTotal < 80) ratingClassPreview = 'silver-text';
            else if (roundedTotal < 95) ratingClassPreview = 'gold-text';
            else ratingClassPreview = 'legendary-text';
        }
        const rawSongTitle = (ratingTrackSnapshot && ratingTrackSnapshot.trackTitle) || 'Unknown Track';
        applyRatingColorClass(songTitle, rawSongTitle, ratingClassPreview);
    }

    return roundedTotal;
}

// Функция проверки, оценен ли уже трек
async function isTrackRated(trackAudio) {
    try {
        const currentUser = JSON.parse(localStorage.getItem('currentUser'));
        if (!currentUser) return false;

        const ratedTracks = await getRatedTracks(currentUser.id);
        return ratedTracks.some(rated => rated.song_id == trackAudio);
    } catch (error) {
        console.error('Error checking if track is rated:', error);
        return false;
    }
}

// ===== ИСПРАВЛЕННАЯ: Инициализация модального окна оценки =====
function initRateTrackModal() {
    // Обработчик кнопки оценки в footer
    document.getElementById('rateTrackButton').addEventListener('click', openRateTrackModal);

    // Обработчик закрытия модального окна
    document.getElementById('close-rate-modal').addEventListener('click', closeRateTrackModal);


    // Инициализация слайдеров в модальном окне
    document.querySelectorAll('.modal-slider').forEach(slider => {
        const valueDisplay = slider.nextElementSibling;

        slider.addEventListener('input', function() {
            valueDisplay.textContent = this.value;
            updateModalTotalRating();
        });

        valueDisplay.textContent = slider.value;
    });

    // Обработчик кнопки сброса в модальном окне
    document.getElementById('modal-reset-rating').addEventListener('click', resetModalRatingForm);

    // ===== ИСПРАВЛЕННАЯ: Обработчик отправки оценки =====
    document.getElementById('modal-submit-rating').addEventListener('click', async function() {
        // ✅ ИСПРАВЛЕНИЕ: Используем snapshot!
        if (!ratingTrackSnapshot) {
            showPlayNotification('Нет трека', 'Информация о треке потеряна, модаль может быть устаревшей', 'warning');
            return;
        }

        const ratingData = {
            total: updateModalTotalRating(),
            title: ratingTrackSnapshot.trackTitle,
            artist: ratingTrackSnapshot.artist
        };

        try {
            // Отправляем оценку, используя SNAPSHOT!
            const res = await submitRating(ratingTrackSnapshot.audio, ratingData);
            if (!res) return;
            if (res.alreadyRated) {
                // Этого не должно происходить при force_update, но на всякий случай
                closeRateTrackModal();
                showChangeRatingConfirmDialog(ratingTrackSnapshot);
                return;
            } else if (!res.ok) {
                showPlayNotification('Ошибка', res.error || 'Не удалось сохранить оценку', 'error');
            } else {
                const wasUpdate = ratingTrackSnapshot && ratingTrackSnapshot._forceUpdate;
                showPlayNotification(
                    wasUpdate ? 'Оценка обновлена!' : 'Оценка сохранена!',
                    ratingData.title,
                    'success'
                );
            }
            closeRateTrackModal();
            
            // Очищаем snapshot после успешной отправки
            ratingTrackSnapshot = null;
            isRatingModalOpen = false;
            protectPlayerDuringRating();
            
            resetModalRatingForm();
        } catch (error) {
            console.error('Ошибка при отправке оценки:', error);
        }
    });
}

function saveUploadFormData() {
    if (document.querySelector('#upload-modal.release-edit')) return;
    try {
        const mainForm = document.querySelector('.track-upload-form');
        const additionalForms = document.querySelectorAll('#additional-tracks .track-upload-form');
        const allCurrentForms = [mainForm, ...Array.from(additionalForms)].filter(form => form !== null);

        const albumTitle = document.getElementById('album-title')?.value || '';
        const albumCover = document.getElementById('album-cover');

        let albumCoverFile = null;

        if (albumCover && albumCover.files.length > 0) {
            albumCoverFile = {
                name: albumCover.files[0].name,
                size: albumCover.files[0].size
            };
        }

        const tracks = allCurrentForms.map(form => {
            const title = form.querySelector('.track-title')?.value || '';
            const artist = form.querySelector('.track-artist')?.value || '';
            const tags = []; // теги проставляются автоматически через librosa

            const coverInput = form.querySelector('.track-cover');
            const audioInput = form.querySelector('.track-audio');

            return {
                title,
                artist,
                tags,
                hasAudio: audioInput && audioInput.files.length > 0,
                audioName: audioInput?.files[0]?.name,
                hasCover: coverInput && coverInput.files.length > 0,
                coverName: coverInput?.files[0]?.name
            };
        });

        const formData = {
            releaseTheme: ReleaseThemes.selected(),
            albumTitle,
            albumCoverFile,
            tracks
        };

        sessionStorage.setItem('uploadFormData', JSON.stringify(formData));
        console.log('Данные формы сохранены');
    } catch (error) {
        console.error('Ошибка при сохранении данных формы:', error);
    }
}

function restoreUploadFormData() {
    try {
        const savedData = sessionStorage.getItem('uploadFormData');
        if (!savedData) {
            console.log('Нет сохранённых данных');
            return false;
        }

        const formData = JSON.parse(savedData);
        if (formData.releaseTheme) ReleaseThemes.uploadPicker(formData.releaseTheme);
        console.log('Восстанавливаем данные:', formData);

        // Восстанавливаем название альбома
        const albumTitleInput = document.getElementById('album-title');
        if (albumTitleInput) albumTitleInput.value = formData.albumTitle || '';

        // Если больше одного трека, показываем секцию альбома
        if (formData.tracks.length > 1) {
            const addAlbumSection = document.getElementById('addAlbum');
            if (addAlbumSection) addAlbumSection.style.display = 'block';
        }

        // Получаем основную форму
        const mainForm = document.querySelector('.track-upload-form');
        if (!mainForm) {
            console.warn('Основная форма не найдена');
            return false;
        }

        const additionalTracksContainer = document.getElementById('additional-tracks');
        if (!additionalTracksContainer) {
            console.warn('Контейнер для дополнительных форм не найден');
            return false;
        }

        // Очищаем контейнер дополнительных форм перед восстановлением
        additionalTracksContainer.innerHTML = '';

        // Создаём нужное количество форм
        for (let i = 1; i < formData.tracks.length; i++) {
            const newForm = createTrackUploadForm(i + 1);
            additionalTracksContainer.appendChild(newForm);
        }

        // Собираем все формы
        const allCurrentForms = [mainForm, ...document.querySelectorAll('#additional-tracks .track-upload-form')];

        // Заполняем данные в формы
        formData.tracks.forEach((trackData, index) => {
            const form = allCurrentForms[index];
            if (!form) return;

            const titleInput = form.querySelector('.track-title');
            const artistInput = form.querySelector('.track-artist');
            if (titleInput) titleInput.value = trackData.title || '';
            // НЕ восстанавливаем artist из сохранённых данных — берём актуального пользователя
            if (artistInput) artistInput.value = currentUser?.username || '';

            // теги проставляются автоматически, не восстанавливаем

            // Уведомление о файлах (их нельзя восстановить автоматически)
            form.querySelectorAll('.file-restore-notice').forEach(n => n.remove());
            if (trackData.hasAudio || trackData.hasCover) {
                const notice = document.createElement('div');
                notice.className = 'file-restore-notice';
                notice.style.cssText = 'font-size:10px;color:#ff9800;margin-bottom:10px';
                let text = 'Please re-select: ';
                if (trackData.hasAudio) text += `[Audio: ${trackData.audioName}] `;
                if (trackData.hasCover) text += `[Cover: ${trackData.coverName}]`;
                notice.textContent = text;
                form.prepend(notice);
            }
        });

        trackCount = formData.tracks.length;

        const albumSection = document.getElementById('addAlbum');
        if (albumSection) albumSection.style.display = trackCount > 1 ? 'block' : 'none';

        return true;

    } catch (error) {
        console.error('Ошибка восстановления формы:', error);
        return false;
    }
}

// Очищаем сохраненные данные
function clearSavedFormData() {
    sessionStorage.removeItem('uploadFormData');
}

// Создание новой формы трека
// ── Tab switcher for upload modal ──────────────────────
function umSwitchMode(mode) {
    document.getElementById('um-tab-single')?.classList.toggle('active', mode === 'single');
    document.getElementById('um-tab-album')?.classList.toggle('active', mode === 'album');
    const albumSection = document.getElementById('addAlbum');
    const addBtn = document.getElementById('add-another-track');
    const uploadBtn = document.getElementById('upload-tracks-btn');
    const sectionLabel = document.querySelector('#upload-modal .um-section-label');
    const modalHeading = document.querySelector('#upload-modal .modal-header h2.gradient-text');
    if (albumSection) albumSection.style.display = mode === 'album' ? '' : 'none';
    if (addBtn) addBtn.style.display = mode === 'album' ? '' : 'none';
    if (uploadBtn) uploadBtn.textContent = mode === 'album' ? 'ЗАГРУЗИТЬ АЛЬБОМ' : 'ЗАГРУЗИТЬ ТРЕК';
    if (sectionLabel) sectionLabel.textContent = mode === 'album' ? 'Параметры альбома' : 'Детали трека';
    if (modalHeading) modalHeading.textContent = mode === 'album' ? 'ЗАГРУЗИТЬ АЛЬБОМ' : 'ЗАГРУЗИТЬ ТРЕК';
    if (mode === 'album' && typeof renderUploadSinglesPicker === 'function') renderUploadSinglesPicker();
    if (typeof renderUploadOrderPicker === 'function') renderUploadOrderPicker();
}

// ── Audio drop-zone helpers ─────────────────────────────
// Превью-плееры выбранных аудиофайлов (по номеру трека): { audio, url }
const umPreviews = {};

function umFmtTime(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ':' + String(s).padStart(2, '0');
}

function umEscapeHtml(str) {
    return String(str).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// Полностью убирает превью одного трека (останавливает звук, освобождает blob-URL)
function umDisposePreview(trackNum) {
    const pv = umPreviews[trackNum];
    if (!pv) return;
    try { pv.audio.pause(); pv.audio.removeAttribute('src'); pv.audio.load(); } catch (e) {}
    try { URL.revokeObjectURL(pv.url); } catch (e) {}
    delete umPreviews[trackNum];
}

function umDisposeAllPreviews() {
    Object.keys(umPreviews).forEach(umDisposePreview);
}

// Ставит на паузу все превью (например, при закрытии окна) — файлы остаются выбранными
function umPauseAllPreviews() {
    Object.values(umPreviews).forEach(pv => {
        if (!pv.audio.paused) pv.audio.pause();
    });
}

function umTogglePreview(trackNum) {
    const pv = umPreviews[trackNum];
    if (!pv) return;
    if (pv.audio.paused) {
        // Одновременно играет только одно превью и не играет основной плеер сайта
        Object.keys(umPreviews).forEach(k => {
            if (+k !== +trackNum && !umPreviews[k].audio.paused) umPreviews[k].audio.pause();
        });
        if (typeof audioPlayer !== 'undefined' && audioPlayer && !audioPlayer.paused) audioPlayer.pause();
        pv.audio.play().catch(() => {});
    } else {
        pv.audio.pause();
    }
}

function umInitPreview(file, trackNum, card) {
    umDisposePreview(trackNum);

    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.src = url;
    umPreviews[trackNum] = { audio, url };

    const btn   = card.querySelector('.um-preview-btn');
    const seek  = card.querySelector('.um-preview-seek');
    const cur   = card.querySelector('.um-preview-cur');
    const total = card.querySelector('.um-preview-total');
    let dragging = false;

    const paint = () => {
        const d = audio.duration;
        if (isFinite(d) && d > 0) {
            const pct = (audio.currentTime / d) * 100;
            seek.value = pct;
            seek.style.setProperty('--um-pct', pct + '%');
        }
        cur.textContent = umFmtTime(audio.currentTime);
    };

    audio.addEventListener('loadedmetadata', () => {
        total.textContent = umFmtTime(audio.duration);
        seek.disabled = false;
    });
    audio.addEventListener('timeupdate', () => { if (!dragging) paint(); });
    audio.addEventListener('play',  () => btn.classList.add('playing'));
    audio.addEventListener('pause', () => btn.classList.remove('playing'));
    audio.addEventListener('ended', () => { btn.classList.remove('playing'); audio.currentTime = 0; paint(); });
    audio.addEventListener('error', () => {
        total.textContent = 'ошибка';
        btn.disabled = true;
        seek.disabled = true;
    });

    btn.addEventListener('click', () => umTogglePreview(trackNum));
    seek.addEventListener('input', () => {
        dragging = true;
        const d = audio.duration;
        if (isFinite(d) && d > 0) {
            cur.textContent = umFmtTime((seek.value / 100) * d);
            seek.style.setProperty('--um-pct', seek.value + '%');
        }
    });
    seek.addEventListener('change', () => {
        const d = audio.duration;
        if (isFinite(d) && d > 0) audio.currentTime = (seek.value / 100) * d;
        dragging = false;
    });
}

function umShowFileCard(input, trackNum) {
    const file = input.files[0];
    if (!file) return;
    const dz = document.getElementById(`um-audio-dz-${trackNum}`);
    const card = document.getElementById(`um-audio-card-${trackNum}`);
    if (!dz || !card) return;
    dz.style.display = 'none';
    const sz = file.size > 1048576
        ? (file.size / 1048576).toFixed(1) + ' MB'
        : (file.size / 1024).toFixed(0) + ' KB';
    card.style.display = 'block';
    card.innerHTML = `<div class="um-file-card">
        <div class="um-file-icon">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--accent-primary)" stroke-width="2" stroke-linecap="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
        </div>
        <div class="um-file-info">
            <div class="um-file-name">${umEscapeHtml(file.name)}</div>
            <div class="um-file-size">${sz}</div>
        </div>
        <button type="button" class="um-file-remove" onclick="umRemoveFileCard(${trackNum})">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
        <div class="um-preview-row">
            <button type="button" class="um-preview-btn" aria-label="Прослушать">
                <svg class="ico-play" width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                <svg class="ico-pause" width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>
            </button>
            <span class="um-preview-cur">0:00</span>
            <input type="range" class="um-preview-seek" min="0" max="100" step="0.1" value="0" disabled>
            <span class="um-preview-total">–:––</span>
        </div>
    </div>`;
    umInitPreview(file, trackNum, card);
    if (typeof TagsEditor !== 'undefined') TagsEditor.onAudioChanged(input.closest('.track-upload-form'));
}

function umRemoveFileCard(trackNum) {
    umDisposePreview(trackNum);
    const dz = document.getElementById(`um-audio-dz-${trackNum}`);
    const card = document.getElementById(`um-audio-card-${trackNum}`);
    if (dz) { dz.querySelector('.track-audio').value = ''; dz.style.display = ''; }
    if (card) { card.style.display = 'none'; card.innerHTML = ''; }
    if (dz && typeof TagsEditor !== 'undefined') TagsEditor.onAudioChanged(dz.closest('.track-upload-form'));
}

function umHandleAudioDrop(e, trackNum) {
    e.preventDefault();
    const dz = document.getElementById(`um-audio-dz-${trackNum}`);
    if (dz) dz.classList.remove('dragover');
    const file = e.dataTransfer?.files[0];
    if (!file) return;
    const input = dz?.querySelector('.track-audio');
    if (!input) return;
    try { const dt = new DataTransfer(); dt.items.add(file); input.files = dt.files; } catch(err) {}
    umShowFileCard(input, trackNum);
}

// ── Track form factory ──────────────────────────────────
function createTrackUploadForm(trackNumber) {
    const form = document.createElement('div');
    form.className = 'track-upload-form';
    form.id = `track-upload-form-${trackNumber}`;
    form.setAttribute('data-track-number', trackNumber);

    form.innerHTML = `
        <div class="um-track-num-label">
            <span>Трек ${trackNumber}</span>
            <div class="um-track-header-actions">
                <div class="um-track-move-controls" aria-label="Изменить порядок трека" style="display:none;">
                    <button type="button" class="um-track-move-btn" data-delta="-1" title="Переместить выше" aria-label="Переместить трек выше">▲</button>
                    <button type="button" class="um-track-move-btn" data-delta="1" title="Переместить ниже" aria-label="Переместить трек ниже">▼</button>
                </div>
                <button type="button" class="remove-track-btn" data-form-id="track-upload-form-${trackNumber}">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
            </div>
        </div>
        <div class="um-cover-layout">
            <div class="img-upload-preview track-cover-preview" onclick="this.querySelector('.track-cover').click()" style="cursor:pointer;">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                <span style="font-size:10px;font-family:var(--font-primary);letter-spacing:.5px;text-transform:uppercase;">Обложка</span>
                <input type="file" class="track-cover" accept="image/*" onchange="showImagePreview(this)" style="display:none;">
            </div>
            <div>
                <div class="form-group">
                    <label>Название <span style="color:var(--accent-primary)">*</span></label>
                    <input type="text" class="track-title" placeholder="Название трека…" required>
                </div>
                <div class="form-group" style="margin-bottom:0">
                    <label>Артист</label>
                    <input type="text" class="track-artist" value="${currentUser?.username || ''}" readonly>
                </div>
            </div>
        </div>
        <div class="feat-group">
            <label class="feat-toggle-label">
                <span class="feat-toggle-icon-wrap">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                </span>
                <input type="checkbox" class="feat-enabled-check">
                <span class="feat-toggle-text">Добавить соавторов</span>
                <span class="feat-toggle-arrow">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg>
                </span>
            </label>
            <div class="feat-selected-chips"></div>
            <div class="feat-picker" style="display:none;">
                <div class="feat-picker-header">
                    <div class="feat-picker-title">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                        <input type="text" class="feat-search-input" placeholder="Поиск артистов…">
                    </div>
                </div>
                <div class="feat-users-list"></div>
            </div>
        </div>

        <div class="form-group" style="margin-bottom:0">
            <label>Аудиофайл <span style="color:var(--accent-primary)">*</span></label>
            <div class="um-audio-dropzone" id="um-audio-dz-${trackNumber}"
                ondragover="event.preventDefault();this.classList.add('dragover')"
                ondragleave="this.classList.remove('dragover')"
                ondrop="umHandleAudioDrop(event,${trackNumber})">
                <input type="file" class="track-audio" accept="audio/*" onchange="umShowFileCard(this,${trackNumber})">
                <div class="um-dz-icon">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
                </div>
                <div class="um-dz-title">Перетащите аудио сюда</div>
                <div class="um-dz-sub">или <b>выберите файл</b> &middot; MP3, WAV, FLAC</div>
            </div>
            <div id="um-audio-card-${trackNumber}" style="display:none;"></div>
        </div>
    `;

    // Инициализируем feat-picker
    if (typeof initFeatPicker === 'function') initFeatPicker(form);

    // Инициализируем TagsEditor
    if (typeof TagsEditor !== 'undefined') TagsEditor.init(form);

    // Добавляем обработчик для кнопки удаления
    form.querySelector('.remove-track-btn').addEventListener('click', function() {
        const formId = this.getAttribute('data-form-id');
        const formToRemove = document.getElementById(formId);
        if (formToRemove) {
            formToRemove.remove();
            if (typeof TagsEditor !== 'undefined') TagsEditor.syncUploadButton();
            if (document.querySelector('#upload-modal.release-edit')) {
                renderUploadOrderPicker();
                return;
            }
            trackCount--;
            saveUploadFormData(); // Сохраняем после удаления
        }
    });

    return form;
}

function clearUploadForm() {
    if (confirm('Очистить все поля формы? Это действие нельзя отменить.')) {
        ReleaseThemes.uploadPicker();

        // Сбрасываем все превью изображений (включая обрезанный файл и обработчик клика,
        // который image-cropper.js назначает после выбора обложки)
        document.querySelectorAll('.img-upload-preview').forEach(p => {
            p.style.backgroundImage = '';
            p.style.backgroundPosition = '';
            p.style.backgroundSize = '';
            p.classList.remove('has-image', 'cropped-result');
            p.removeAttribute('data-pos-x');
            p.removeAttribute('data-pos-y');
            p.onclick = () => {
                const input = p.querySelector('input[type="file"]')
                    || p.parentElement?.querySelector('input[type="file"]');
                if (input) input.click();
            };
            p.querySelectorAll('svg, span').forEach(el => { el.style.display = ''; });
        });

        // Очищаем название альбома
        document.getElementById('album-title').value = '';

        // Очищаем файл обложки альбома
        const albumCover = document.getElementById('album-cover');
        if (albumCover) {
            albumCover.value = '';
            delete albumCover._croppedFile;
        }
        const albumCoverPreview = document.getElementById('album-cover-preview');
        if (albumCoverPreview) albumCoverPreview.onclick = () => document.getElementById('album-cover').click();

        // Получаем все формы треков
        const mainForm = document.querySelector('.track-upload-form');
        const additionalForms = document.querySelectorAll('#additional-tracks .track-upload-form');
        const allForms = [mainForm, ...Array.from(additionalForms)].filter(form => form !== null);

        // Очищаем каждую форму
        allForms.forEach((form, index) => {
            // Очищаем название трека
            const titleInput = form.querySelector('.track-title');
            if (titleInput) titleInput.value = '';

            // Очищаем файлы
            const coverInput = form.querySelector('.track-cover');
            if (coverInput) {
                coverInput.value = '';
                delete coverInput._croppedFile;
            }
            const coverPreview = form.querySelector('.track-cover-preview');
            if (coverPreview) coverPreview.onclick = () => coverPreview.querySelector('.track-cover').click();

            const audioInput = form.querySelector('.track-audio');
            if (audioInput) audioInput.value = '';

            // Сбрасываем аудио-карточку обратно к dropzone
            if (typeof umDisposeAllPreviews === 'function') umDisposeAllPreviews();
            const dz = form.querySelector('.um-audio-dropzone');
            const cardId = dz?.id ? dz.id.replace('um-audio-dz-', 'um-audio-card-') : null;
            const audioCard = cardId ? document.getElementById(cardId) : null;
            if (audioCard) { audioCard.style.display = 'none'; audioCard.innerHTML = ''; }
            if (dz) dz.style.display = '';

            // Сбрасываем теги — WeakMap-состояние TagsEditor не чистится само по себе
            if (typeof TagsEditor !== 'undefined') TagsEditor.reset(form);

            // Сбрасываем соавторов (фитов) — чекбоксы и чипы не снимались раньше
            if (typeof resetFeatPicker === 'function') resetFeatPicker(form);
        });

        // Удаляем все дополнительные формы, кроме первой
        const additionalTracks = document.getElementById('additional-tracks');
        if (additionalTracks) {
            additionalTracks.innerHTML = '';
        }

        // Сбрасываем счетчик треков
        trackCount = 1;

        // Скрываем секцию альбома
        document.getElementById("addAlbum").style.display = 'none';

        // Публикация — снова «Сейчас»
        if (typeof resetPublishSchedule === 'function') resetPublishSchedule();

        // Очищаем сохраненные данные
        clearSavedFormData();

        // Показываем уведомление
        showPlayNotification('Форма очищена', 'Все введённые данные сброшены');

    }
}

// ===== ИСПРАВЛЕННАЯ: Открытие модального окна оценки =====
// track (опционально) — конкретный трек для оценки; без аргумента используется трек в плеере
function openRateTrackModal(track) {
    const targetTrack = (track && track.audio) ? track : currentTrackData;
    if (!targetTrack) {
        // Убираем уведомление об ошибке - просто молча выходим
        return;
    }

    const currentUser = JSON.parse(localStorage.getItem('currentUser'));
    if (!currentUser) {
        showPlayNotification('Требуется авторизация', 'Войдите в аккаунт для оценки треков', 'warning');
        navigateTo('login');
        return;
    }

    // Асинхронная проверка
    isTrackRated(targetTrack.audio).then(isRated => {
        const modal = document.getElementById('rate-track-modal');
        if (!modal) return;

        // ✅ ИСПРАВЛЕНИЕ: Создаём snapshot при открытии модали
        isRatingModalOpen = true;
        ratingTrackSnapshot = {
            trackTitle: targetTrack.trackTitle || targetTrack.title,
            artist: targetTrack.artist,
            audio: targetTrack.audio,
            cover: targetTrack.cover,
            trackId: targetTrack.trackId ?? targetTrack.id
        };

        if (isRated) {
            // Трек уже оценён — показываем диалог подтверждения изменения
            isRatingModalOpen = false;
            showChangeRatingConfirmDialog(ratingTrackSnapshot);
            return;
        }
        
        console.log('[RATING] Модаль открыта, snapshot создан:', ratingTrackSnapshot.trackTitle);
        protectPlayerDuringRating();

        // Заполняем информацию
        document.getElementById('modal-song-cover').style.backgroundImage = `url('${ratingTrackSnapshot.cover}')`;
        document.getElementById('modal-song-title').textContent = ratingTrackSnapshot.trackTitle;
        MusicAwards.mark(modal.querySelector('.rate-track-hero'), 'track', ratingTrackSnapshot.trackId);
        document.getElementById('modal-song-artist').textContent = ratingTrackSnapshot.artist;

        resetModalRatingForm();
        modal.style.display = 'flex';
        lockScroll();
    }).catch(err => {
        console.warn('[openRateTrackModal] error:', err);
    });
}

function closeRateTrackModal() {
    const modal = document.getElementById('rate-track-modal');
    if (modal) {
        modal.style.display = 'none';
        unlockScroll();
        isRatingModalOpen = false;
        ratingTrackSnapshot = null;
        protectPlayerDuringRating();
    }
}

// Кнопка «Загрузить» живёт в навбаре — делегируем, чтобы обработчик не терялся
document.addEventListener('click', function (e) {
    const trigger = e.target.closest && e.target.closest('#open-upload-modal');
    if (trigger) openUploadModal();
});
document.getElementById('closeModal')?.addEventListener('click', closeAllModals);
document.getElementById('videoCloseModal')?.addEventListener('click', closeAllModals);
document.getElementById('open-video-upload-modal')?.addEventListener('click', openVideoUploadModal);
document.getElementById('clear-form-btn')?.addEventListener('click', clearUploadForm);
// ===== ДИАЛОГ ПОДТВЕРЖДЕНИЯ ИЗМЕНЕНИЯ ОЦЕНКИ =====

// ── Универсальный стилизованный confirm-диалог (компактный toast) ──────────────
function showConfirmDialog({ title, message, confirmText = 'Удалить', cancelText = 'Отмена', icon, danger = true } = {}) {
    return new Promise(resolve => {
        const existing = document.getElementById('app-confirm-dialog');
        if (existing) existing.remove();

        const color = danger ? 'var(--color-danger, #e5484d)' : 'var(--accent-primary, #7c3aed)';
        const warnIcon = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;

        // Сдвигаем существующие уведомления вниз, как обычные toast'ы
        document.querySelectorAll('.play-notification').forEach(n => {
            const top = parseInt(n.style.top) || 20;
            n.style.top = (top + 90) + 'px';
            if (n._restartTimer) n._restartTimer();
        });

        const dialog = document.createElement('div');
        dialog.id = 'app-confirm-dialog';
        dialog.className = 'play-notification';
        dialog.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: var(--bg-primary, #0a0a14);
            color: var(--text-primary, #fff);
            padding: 14px 16px;
            border-radius: 14px;
            border: 1.5px solid ${color};
            border-left: 4px solid ${color};
            z-index: 99999;
            min-width: 260px;
            max-width: 320px;
            box-shadow: 0 4px 30px ${color}33;
            opacity: 0;
            transform: translateX(40px);
            transition: opacity 0.35s ease, transform 0.35s cubic-bezier(0.34, 1.4, 0.64, 1);
        `;

        dialog.innerHTML = `
            <div style="display:flex; align-items:flex-start; gap:12px; margin-bottom:12px;">
                <div style="color:${color}; flex-shrink:0; margin-top:1px;">${icon || warnIcon}</div>
                <div style="flex:1; min-width:0;">
                    <div style="font-family:var(--font-primary); font-size:14px; font-weight:bold; color:${color}; margin-bottom:3px;">${title}</div>
                    ${message ? `<div style="font-size:12.5px; opacity:0.75; line-height:1.4;">${message}</div>` : ''}
                </div>
            </div>
            <div style="display:flex; gap:8px;">
                <button id="acd-cancel" style="
                    flex:1;padding:7px 0;border-radius:9px;
                    border:1px solid rgba(255,255,255,0.15);background:transparent;
                    color:var(--text-secondary,#aaa);font-size:12.5px;cursor:pointer;
                    transition:all 0.2s;font-family:inherit;
                ">${cancelText}</button>
                <button id="acd-confirm" style="
                    flex:1;padding:7px 0;border-radius:9px;
                    border:none;background:${color};
                    color:var(--text-on-primary,#fff);font-size:12.5px;font-weight:600;cursor:pointer;
                    transition:all 0.2s;font-family:inherit;
                ">${confirmText}</button>
            </div>
        `;

        document.body.appendChild(dialog);

        requestAnimationFrame(() => requestAnimationFrame(() => {
            dialog.style.opacity = '1';
            dialog.style.transform = 'translateX(0)';
        }));

        if (!document.getElementById('acd-styles')) {
            const style = document.createElement('style');
            style.id = 'acd-styles';
            style.textContent = `
                #acd-cancel:hover { background:rgba(255,255,255,0.08)!important; color:#fff!important; }
                #acd-confirm:hover { opacity:0.85; }
            `;
            document.head.appendChild(style);
        }

        function close(result) {
            dialog.style.opacity = '0';
            dialog.style.transform = 'translateX(40px)';
            setTimeout(() => dialog.remove(), 350);
            resolve(result);
        }

        document.getElementById('acd-cancel').addEventListener('click', () => close(false));
        document.getElementById('acd-confirm').addEventListener('click', () => close(true));
    });
}

function showChangeRatingConfirmDialog(trackSnapshot) {
    const existing = document.getElementById('change-rating-confirm-dialog');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'change-rating-confirm-dialog';
    overlay.style.cssText = `
        position: fixed; inset: 0; z-index: 99999;
        display: flex; align-items: center; justify-content: center;
        background: rgba(0,0,0,0.7); backdrop-filter: blur(6px);
        animation: crd-fadeIn 0.2s ease;
    `;

    const dialog = document.createElement('div');
    dialog.style.cssText = `
        background: var(--bg-secondary, #1a1a2e);
        border: 1px solid var(--accent-primary, #7c3aed);
        border-radius: 16px;
        padding: 28px 32px;
        max-width: 420px;
        width: 90%;
        box-shadow: 0 20px 60px rgba(0,0,0,0.6);
        text-align: center;
        animation: crd-slideUp 0.25s ease;
        font-family: inherit;
    `;

    dialog.innerHTML = `
        <div style="font-size:2rem;margin-bottom:12px;">⭐</div>
        <h3 style="margin:0 0 10px;font-size:1.1rem;font-weight:700;color:var(--text-primary,#fff);">
            У вас уже есть оценка на этот трек
        </h3>
        <p style="margin:0 0 24px;font-size:0.9rem;color:var(--text-secondary,#aaa);line-height:1.5;">
            Хотите изменить свою оценку?
        </p>
        <div style="display:flex;gap:12px;justify-content:center;">
            <button id="crd-cancel" style="
                flex:1;max-width:160px;padding:10px 20px;border-radius:10px;
                border:1px solid rgba(255,255,255,0.15);background:transparent;
                color:var(--text-secondary,#aaa);font-size:0.9rem;cursor:pointer;
                transition:all 0.2s;font-family:inherit;
            ">Отмена</button>
            <button id="crd-confirm" style="
                flex:1;max-width:160px;padding:10px 20px;border-radius:10px;
                border:none;
                background:linear-gradient(135deg,var(--accent-primary,#7c3aed),var(--accent-secondary,#a855f7));
                color:var(--text-on-primary,#fff);font-size:0.9rem;font-weight:600;cursor:pointer;
                transition:all 0.2s;font-family:inherit;
            ">Изменить оценку</button>
        </div>
    `;

    overlay.appendChild(dialog);
    document.body.appendChild(overlay);

    if (!document.getElementById('crd-styles')) {
        const style = document.createElement('style');
        style.id = 'crd-styles';
        style.textContent = `
            @keyframes crd-fadeIn { from { opacity:0; } to { opacity:1; } }
            @keyframes crd-slideUp { from { transform:translateY(20px);opacity:0; } to { transform:translateY(0);opacity:1; } }
            #crd-cancel:hover { background:rgba(255,255,255,0.08)!important; color:#fff!important; }
            #crd-confirm:hover { opacity:0.85; transform:scale(1.02); }
        `;
        document.head.appendChild(style);
    }

    function closeDialog() {
        overlay.style.animation = 'crd-fadeIn 0.15s ease reverse';
        setTimeout(() => overlay.remove(), 150);
    }

    document.getElementById('crd-cancel').addEventListener('click', closeDialog);
    overlay.addEventListener('click', e => { if (e.target === overlay) closeDialog(); });

    document.getElementById('crd-confirm').addEventListener('click', function() {
        closeDialog();
        // Открываем модальное окно оценки с пометкой "это изменение"
        openRateTrackModalForUpdate(trackSnapshot);
    });
}

function openRateTrackModalForUpdate(trackSnapshot) {
    const modal = document.getElementById('rate-track-modal');
    if (!modal) return;

    isRatingModalOpen = true;
    ratingTrackSnapshot = trackSnapshot;
    // Помечаем что это обновление — submitRating отправит force_update:true
    ratingTrackSnapshot._forceUpdate = true;

    console.log('[RATING] Открытие модали для изменения оценки:', ratingTrackSnapshot.trackTitle);
    protectPlayerDuringRating();

    document.getElementById('modal-song-cover').style.backgroundImage = `url('${ratingTrackSnapshot.cover}')`;
    document.getElementById('modal-song-title').textContent = ratingTrackSnapshot.trackTitle;
    MusicAwards.mark(modal.querySelector('.rate-track-hero'), 'track', ratingTrackSnapshot.trackId);
    document.getElementById('modal-song-artist').textContent = ratingTrackSnapshot.artist;

    resetModalRatingForm();
    modal.style.display = 'flex';
    lockScroll();
}
