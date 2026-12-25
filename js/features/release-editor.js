/* ============================================================================
   Section: cover image cropper
   ============================================================================ */

/**
 * image-cropper.js
 * Модальное окно обрезки обложки с поддержкой перетаскивания и зума.
 * Использует Canvas для рендера и возвращает обрезанный Blob.
 *
 * Экспортирует единственную функцию: openCropModal(file) → Promise<File>
 * Заменяет showImagePreview + initPreviewDrag из upload.js.
 */

(function () {

    // ── Внедрение HTML-разметки модалки ──────────────────────────────────────

    function injectCropperHTML() {
        if (document.getElementById('crop-modal-overlay')) return;

        const html = `
<div id="crop-modal-overlay" class="crop-overlay" style="display:none;" aria-modal="true" role="dialog">
    <div class="crop-modal">
        <div class="crop-modal-header">
            <span class="crop-modal-title">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>
                </svg>
                Обрезка обложки
            </span>
            <button class="crop-close-btn" id="crop-close-btn" aria-label="Закрыть">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
            </button>
        </div>

        <div class="crop-canvas-wrapper" id="crop-canvas-wrapper">
            <canvas id="crop-canvas"></canvas>
            <div class="crop-frame">
                <span class="cf cf-tl"></span><span class="cf cf-tr"></span>
                <span class="cf cf-bl"></span><span class="cf cf-br"></span>
            </div>
            <div class="crop-hint">Перетащите или прокрутите колёсиком для масштаба</div>
        </div>

        <div class="crop-controls">
            <div class="crop-zoom-row">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                    <line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/>
                </svg>
                <input type="range" id="crop-zoom-slider" min="100" max="400" value="100" step="1" class="crop-slider">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                    <line x1="8" y1="11" x2="14" y2="11"/>
                </svg>
                <span id="crop-zoom-label" class="crop-zoom-label">100%</span>
            </div>
            <div class="crop-actions">
                <button class="crop-btn crop-btn-cancel" id="crop-cancel-btn">Отмена</button>
                <button class="crop-btn crop-btn-ok" id="crop-ok-btn">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                        <polyline points="20 6 9 17 4 12"/>
                    </svg>
                    Применить
                </button>
            </div>
        </div>
    </div>
</div>`;

        // Вставляем в body. lockScroll() больше не использует position:fixed на body,
        // поэтому position:fixed потомки body корректно позиционируются по viewport.
        document.body.insertAdjacentHTML('beforeend', html);
        injectCropperCSS();
    }

    // ── CSS ───────────────────────────────────────────────────────────────────

    function injectCropperCSS() {
        if (document.getElementById('crop-modal-style')) return;
        const style = document.createElement('style');
        style.id = 'crop-modal-style';
        style.textContent = `
/* ── Crop Modal Overlay ─────────────────────────────── */
.crop-overlay {
    position: fixed; inset: 0; z-index: 99999;
    background: rgba(5, 5, 15, 0.92);
    backdrop-filter: blur(12px);
    display: flex !important;
    align-items: center; justify-content: center;
    animation: cropFadeIn .18s ease;
    pointer-events: all !important;
}
@keyframes cropFadeIn { from { opacity:0 } to { opacity:1 } }

.crop-modal {
    background: var(--bg-secondary, #141428);
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 20px;
    width: min(520px, 96vw);
    display: flex; flex-direction: column;
    box-shadow: 0 32px 80px rgba(0,0,0,0.7),
                0 0 0 1px rgba(0,255,157,0.06);
    /* overflow:hidden убран — создавал stacking context, мешавший кликам на мобильных */
    /* анимация убрана — transform смещал координаты во время анимации */
}

.crop-modal-header {
    display: flex; align-items: center; justify-content: space-between;
    padding: 16px 20px 14px;
    border-bottom: 1px solid rgba(255,255,255,0.06);
}
.crop-modal-title {
    display: flex; align-items: center; gap: 8px;
    font-size: 13px; font-weight: 600; letter-spacing: .04em;
    text-transform: uppercase; color: var(--text-secondary, rgba(255,255,255,0.8));
}
.crop-modal-title svg { color: var(--accent-primary, #00ff9d); }

.crop-close-btn {
    background: none; border: none; cursor: pointer; padding: 4px;
    color: var(--text-muted, rgba(255,255,255,0.4));
    transition: color .15s;
    display: flex; align-items: center;
    position: relative; z-index: 2;
}
.crop-close-btn:hover { color: var(--text-primary, #fff); }

/* ── Canvas Area ─────────────────────────────────────── */
.crop-canvas-wrapper {
    position: relative;
    background: #080810;
    background-image:
        linear-gradient(45deg, #111120 25%, transparent 25%),
        linear-gradient(-45deg, #111120 25%, transparent 25%),
        linear-gradient(45deg, transparent 75%, #111120 75%),
        linear-gradient(-45deg, transparent 75%, #111120 75%);
    background-size: 16px 16px;
    background-position: 0 0, 0 8px, 8px -8px, -8px 0;
    overflow: hidden;
    cursor: grab;
    user-select: none;
}
.crop-canvas-wrapper.dragging { cursor: grabbing; }
.crop-canvas-wrapper canvas {
    display: block;
    width: 100%; height: 100%;
    pointer-events: none;
}

.crop-frame {
    position: absolute; inset: 0;
    box-shadow: inset 0 0 0 2px rgba(0,255,157,0.5),
                0 0 0 9999px rgba(0,0,0,0.45);
    pointer-events: none;
    border-radius: 2px;
}
.cf {
    position: absolute; width: 14px; height: 14px;
    border-color: var(--accent-primary, #00ff9d);
    border-style: solid;
}
.cf-tl { top: -1px; left: -1px; border-width: 2px 0 0 2px; }
.cf-tr { top: -1px; right: -1px; border-width: 2px 2px 0 0; }
.cf-bl { bottom: -1px; left: -1px; border-width: 0 0 2px 2px; }
.cf-br { bottom: -1px; right: -1px; border-width: 0 2px 2px 0; }

.crop-hint {
    position: absolute; bottom: 10px; left: 50%; transform: translateX(-50%);
    background: rgba(0,0,0,0.65); color: rgba(255,255,255,0.55);
    font-size: 10px; padding: 4px 12px; border-radius: 20px;
    white-space: nowrap; pointer-events: none; letter-spacing: .03em;
    transition: opacity .3s;
}
.crop-canvas-wrapper.dragging .crop-hint { opacity: 0; }

/* ── Controls ────────────────────────────────────────── */
.crop-controls {
    padding: 14px 20px 18px;
    display: flex; flex-direction: column; gap: 12px;
    border-top: 1px solid rgba(255,255,255,0.06);
    position: relative; z-index: 2;
}
.crop-zoom-row {
    display: flex; align-items: center; gap: 10px;
    color: var(--text-muted, rgba(255,255,255,0.4));
}
.crop-slider {
    flex: 1; -webkit-appearance: none; appearance: none;
    height: 3px; background: rgba(255,255,255,0.1);
    border-radius: 3px; outline: none; cursor: pointer;
}
.crop-slider::-webkit-slider-thumb {
    -webkit-appearance: none; appearance: none;
    width: 16px; height: 16px; border-radius: 50%;
    background: var(--accent-primary, #00ff9d);
    box-shadow: 0 0 8px var(--accent-glow, rgba(0,255,157,0.5));
    cursor: pointer; transition: transform .12s;
}
.crop-slider::-webkit-slider-thumb:hover { transform: scale(1.2); }
.crop-zoom-label {
    font-size: 11px; color: var(--accent-primary, #00ff9d);
    min-width: 38px; text-align: right; font-variant-numeric: tabular-nums;
}

.crop-actions {
    display: flex; gap: 10px; justify-content: flex-end;
}
.crop-btn {
    border: none; border-radius: 10px; padding: 9px 20px;
    font-size: 13px; font-weight: 600; cursor: pointer;
    transition: opacity .15s, transform .1s; letter-spacing: .02em;
    position: relative; z-index: 2;
}
.crop-btn:active { transform: scale(.97); }
.crop-btn-cancel {
    background: rgba(255,255,255,0.06);
    color: var(--text-muted, rgba(255,255,255,0.5));
}
.crop-btn-cancel:hover { background: rgba(255,255,255,0.1); }
.crop-btn-ok {
    background: linear-gradient(135deg, var(--gradient-start, #00ff9d), var(--gradient-end, #7a04eb));
    color: var(--btn-text-color, #000);
    display: flex; align-items: center; gap: 6px;
    box-shadow: 0 4px 16px var(--accent-glow, rgba(0,255,157,0.3));
}
.crop-btn-ok:hover { opacity: .9; }

/* ── Thumbnail preview ──────────────────────────────── */
.img-upload-preview.cropped-result {
    cursor: pointer;
    border-style: solid !important;
    border-color: var(--accent-primary, #00ff9d) !important;
}
.img-upload-preview.cropped-result::after {
    content: '✎ изменить' !important;
}
`;
        document.head.appendChild(style);
    }

    // ── Основная функция ──────────────────────────────────────────────────────

    // GIF нельзя прогонять через canvas: он сохранит только первый кадр, и анимация пропадёт.
    // Поэтому анимированные обложки отдаём как есть, без обрезки (на сайте они
    // показываются через background-size: cover, т.е. по центру и без искажений).
    function isGif(file) {
        return !!file && (file.type === 'image/gif' || /\.gif$/i.test(file.name || ''));
    }

    window.openCropModal = function (file) {
        if (isGif(file)) return Promise.resolve(file);

        return new Promise((resolve, reject) => {
            injectCropperHTML();

            const overlay   = document.getElementById('crop-modal-overlay');
            const canvas    = document.getElementById('crop-canvas');
            const slider    = document.getElementById('crop-zoom-slider');
            const zoomLbl   = document.getElementById('crop-zoom-label');
            const okBtn     = document.getElementById('crop-ok-btn');
            const cancelBtn = document.getElementById('crop-cancel-btn');
            const closeBtn  = document.getElementById('crop-close-btn');
            const wrapper   = document.getElementById('crop-canvas-wrapper');

            const ctx = canvas.getContext('2d');
            const img = new Image();

            const SIZE = Math.min(window.innerWidth * 0.88, 460);
            canvas.width  = SIZE;
            canvas.height = SIZE;
            wrapper.style.height = SIZE + 'px';

            let scale     = 1;
            let baseScale = 1;
            let offX = 0, offY = 0;

            img.onload = () => {
                baseScale = Math.max(SIZE / img.naturalWidth, SIZE / img.naturalHeight);
                scale = baseScale;
                offX = 0; offY = 0;
                render();
                overlay.style.display = '';
            };

            const reader = new FileReader();
            reader.onload = e => { img.src = e.target.result; };
            reader.readAsDataURL(file);

            // ── Рендер ────────────────────────────────────────────────────────
            function render() {
                ctx.clearRect(0, 0, SIZE, SIZE);
                const w = img.naturalWidth  * scale;
                const h = img.naturalHeight * scale;
                ctx.drawImage(img, SIZE/2 - w/2 + offX, SIZE/2 - h/2 + offY, w, h);
            }

            function clampOffset() {
                const w = img.naturalWidth  * scale;
                const h = img.naturalHeight * scale;
                const maxX = Math.max(0, (w - SIZE) / 2);
                const maxY = Math.max(0, (h - SIZE) / 2);
                offX = Math.max(-maxX, Math.min(maxX, offX));
                offY = Math.max(-maxY, Math.min(maxY, offY));
            }

            // ── Зум (слайдер) ─────────────────────────────────────────────────
            slider.value = 100;
            slider.oninput = () => {
                const pct = parseInt(slider.value, 10);
                zoomLbl.textContent = pct + '%';
                scale = baseScale * (pct / 100);
                clampOffset();
                render();
            };

            // AbortController — удаляем ВСЕ обработчики при закрытии модалки
            const ac = new AbortController();

            // ── Зум (колёсико) ────────────────────────────────────────────────
            wrapper.addEventListener('wheel', e => {
                e.preventDefault();
                scale = Math.max(baseScale, Math.min(baseScale * 4,
                    scale * (e.deltaY < 0 ? 1.06 : 0.94)));
                const pct = Math.round(scale / baseScale * 100);
                slider.value = pct;
                zoomLbl.textContent = pct + '%';
                clampOffset();
                render();
            }, { passive: false, signal: ac.signal });

            // ── Drag ──────────────────────────────────────────────────────────
            let dragging = false;
            let dragStartX, dragStartY, dragOffX, dragOffY;

            wrapper.addEventListener('mousedown', e => {
                // Запускаем drag только если клик непосредственно по canvas/wrapper
                if (e.target !== wrapper && e.target !== canvas) return;
                e.preventDefault();
                dragging = true;
                dragStartX = e.clientX; dragStartY = e.clientY;
                dragOffX = offX; dragOffY = offY;
                wrapper.classList.add('dragging');
            }, { signal: ac.signal });

            document.addEventListener('mousemove', e => {
                if (!dragging) return;
                offX = dragOffX + (e.clientX - dragStartX);
                offY = dragOffY + (e.clientY - dragStartY);
                clampOffset(); render();
            }, { signal: ac.signal });

            document.addEventListener('mouseup', () => {
                dragging = false;
                wrapper.classList.remove('dragging');
            }, { signal: ac.signal });

            wrapper.addEventListener('touchstart', e => {
                if (e.target !== wrapper && e.target !== canvas) return;
                e.preventDefault();
                dragging = true;
                dragStartX = e.touches[0].clientX; dragStartY = e.touches[0].clientY;
                dragOffX = offX; dragOffY = offY;
                wrapper.classList.add('dragging');
            }, { passive: false, signal: ac.signal });

            document.addEventListener('touchmove', e => {
                if (!dragging) return;
                e.preventDefault();
                offX = dragOffX + (e.touches[0].clientX - dragStartX);
                offY = dragOffY + (e.touches[0].clientY - dragStartY);
                clampOffset(); render();
            }, { passive: false, signal: ac.signal });

            document.addEventListener('touchend', () => {
                dragging = false;
                wrapper.classList.remove('dragging');
            }, { signal: ac.signal });

            // Клик на фон оверлея — отмена
            overlay.addEventListener('click', e => {
                if (e.target === overlay) doCancel();
            }, { signal: ac.signal });

            // ── OK ────────────────────────────────────────────────────────────
            okBtn.onclick = () => {
                const OUTPUT = 800;
                const offscreen = document.createElement('canvas');
                offscreen.width  = OUTPUT;
                offscreen.height = OUTPUT;
                const offCtx = offscreen.getContext('2d');
                const ratio = OUTPUT / SIZE;
                offCtx.drawImage(img,
                    OUTPUT/2 - img.naturalWidth*scale*ratio/2 + offX*ratio,
                    OUTPUT/2 - img.naturalHeight*scale*ratio/2 + offY*ratio,
                    img.naturalWidth*scale*ratio,
                    img.naturalHeight*scale*ratio);
                offscreen.toBlob(blob => {
                    const croppedFile = new File([blob], 'cover.jpg', { type: 'image/jpeg' });
                    closeModal();
                    resolve(croppedFile);
                }, 'image/jpeg', 0.93);
            };

            // На мобильных touchend на кнопке может не породить click,
            // если document-уровневый touchend перехватит событие раньше.
            // Назначаем отдельный touchend-обработчик для надёжности.
            okBtn.addEventListener('touchend', e => {
                e.preventDefault();
                e.stopPropagation();
                okBtn.onclick();
            }, { signal: ac.signal });

            // ── Закрытие ──────────────────────────────────────────────────────
            function closeModal() {
                ac.abort();         // снимаем все listeners с signal
                dragging = false;
                // Удаляем overlay из DOM полностью — при следующем вызове
                // injectCropperHTML() создаст свежий экземпляр без накопленного состояния
                const el = document.getElementById('crop-modal-overlay');
                if (el) el.remove();
            }

            img.onerror = reader.onerror = () => { closeModal(); reject(new Error('crop_invalid')); };
            const doCancel = () => { closeModal(); reject(new Error('crop_cancelled')); };
            cancelBtn.onclick = doCancel;
            closeBtn.onclick  = doCancel;

            cancelBtn.addEventListener('touchend', e => { e.preventDefault(); e.stopPropagation(); doCancel(); }, { signal: ac.signal });
            closeBtn.addEventListener('touchend',  e => { e.preventDefault(); e.stopPropagation(); doCancel(); }, { signal: ac.signal });
        });
    };

    // ── Замена showImagePreview ───────────────────────────────────────────────
    window.showImagePreview = function (input, previewId) {
        const file = input.files[0];
        if (!file) return;

        openCropModal(file).then(croppedFile => {
            // для GIF croppedFile === исходный файл (анимация сохраняется)
            input._croppedFile = croppedFile;

            const preview = previewId
                ? document.getElementById(previewId)
                : (input.closest('.img-upload-preview') || input.parentElement);
            if (!preview) return;

            const url = URL.createObjectURL(croppedFile);
            preview.style.backgroundImage = `url('${url}')`;
            preview.style.backgroundPosition = '50% 50%';
            preview.style.backgroundSize = 'cover';
            preview.classList.add('has-image', 'cropped-result');

            preview.querySelectorAll('svg, span').forEach(el => { el.style.display = 'none'; });

            preview.onclick = () => {
                // Открываем системный диалог выбора файла заново,
                // чтобы можно было выбрать ДРУГУЮ картинку, а не только
                // перекадрировать ранее выбранную.
                input.value = '';
                input.click();
            };

        }).catch(err => {
            if (err.message !== 'crop_cancelled') console.error('Crop error:', err);
            input.value = '';
        });
    };

})();

/* ============================================================================
   Section: release tags editor
   ============================================================================ */

/**
 * tags-editor.js — редактор тегов для модала загрузки (закрытый словарь)
 *
 * Теги выбираются только из готового списка (чипы по группам: жанр, настроение,
 * звучание, «подходит для»). Свободного ввода нет, поэтому в БД попадают только
 * значения, которые понимают фильтры релизов и умный плеер (slow, sad, Hip Hop …).
 * AI-анализ (Essentia) заранее отмечает подходящие чипы зелёным — их можно снять.
 * Выбор пользователя всегда главнее AI: конфликтующие теги заменяются автоматически.
 * Теги AI, которых нет в словаре, показываются отдельной строкой и тоже снимаются.
 *
 * API (без изменений):
 *   TagsEditor.init(formEl)                 — вставить блок в форму
 *   TagsEditor.triggerAnalyze(formEl, path) — запустить анализ уже загруженного файла
 *   TagsEditor.analyzeTrack(formEl)         — кнопка «Определить теги»
 *   TagsEditor.ensureUploaded(formEl)       — загрузить аудио формы на сервер (один раз), вернёт путь
 *   TagsEditor.onAudioChanged(formEl)       — вызывать при выборе/удалении аудиофайла в форме
 *   TagsEditor.whenIdle(formEl)             — промис, который завершится, когда закончится идущий анализ
 *   TagsEditor.getTagsString(formEl)        — строка тегов для БД
 *   TagsEditor.getTags(formEl)              — массив { tag, source } для аналитики
 *   TagsEditor.label(tag)                   — русское название любого тега (для показа в других местах сайта)
 */

const TagsEditor = (() => {

    // Значение (первый элемент) — то, что пишется в БД и по чему работают фильтры/плеер
    // (остаётся каноничным, чтобы ничего не сломать). Подпись (второй) — то, что видит пользователь.
    const GROUPS = [
        {
            id: 'genre', title: 'Жанр', max: 3, hint: 'до 3', open: true,
            tags: [
                ['Hip Hop', 'Хип-хоп'], ['Rap', 'Рэп'], ['Trap', 'Трэп'], ['Drill', 'Дрилл'], ['Phonk', 'Фонк'],
                ['Pop', 'Поп'], ['Indie', 'Инди'], ['Alternative', 'Альтернатива'], ['K-Pop', 'К-поп'],
                ['Rock', 'Рок'], ['Punk', 'Панк'], ['Metal', 'Метал'],
                ['Electronic', 'Электроника'], ['House', 'Хаус'], ['Techno', 'Техно'], ['Trance', 'Транс'],
                ['Drum & Bass', 'Драм-н-бейс'], ['Dubstep', 'Дабстеп'], ['Synthwave', 'Синтвейв'],
                ['Ambient', 'Эмбиент'], ['Lo-Fi', 'Ло-фай'], ['Disco', 'Диско'],
                ['R&B', 'R&B'], ['Funk / Soul', 'Фанк / Соул'],
                ['Jazz', 'Джаз'], ['Blues', 'Блюз'], ['Classical', 'Классика'],
                ['Folk', 'Фолк'], ['Country', 'Кантри'], ['Reggae', 'Регги'], ['Latin', 'Латино'],
                ['Afrobeat', 'Афробит'], ['Chanson', 'Шансон'], ['Soundtrack', 'Саундтрек'],
            ],
        },
        {
            id: 'mood', title: 'Настроение', max: 4, hint: 'до 4', open: true,
            tags: [
                ['happy', 'Радостное'], ['upbeat', 'Бодрое'], ['fun', 'Весёлое'], ['uplifting', 'Воодушевляющее'],
                ['inspiring', 'Вдохновляющее'], ['motivational', 'Мотивирующее'],
                ['sad', 'Грустное'], ['melancholic', 'Меланхоличное'], ['nostalgic', 'Ностальгическое'],
                ['emotional', 'Эмоциональное'], ['dramatic', 'Драматичное'], ['epic', 'Эпичное'],
                ['romantic', 'Романтичное'], ['sensual', 'Чувственное'],
                ['dark', 'Тёмное'], ['mysterious', 'Загадочное'], ['tense', 'Напряжённое'],
                ['aggressive', 'Агрессивное'], ['powerful', 'Мощное'], ['energetic', 'Энергичное'],
                ['calm', 'Спокойное'], ['relaxed', 'Расслабленное'], ['dream', 'Мечтательное'],
                ['hypnotic', 'Гипнотическое'], ['groovy', 'Грувовое'],
            ],
        },
        {
            id: 'tempo', title: 'Темп', max: 1, hint: 'по BPM', open: true,
            tags: [['slow', 'Медленный'], ['fast', 'Быстрый']],
        },
        {
            id: 'vocal', title: 'Вокал', max: Infinity, open: false,
            tags: [
                ['vocal', 'С вокалом'], ['instrumental', 'Инструментал'],
                ['male vocal', 'Мужской вокал'], ['female vocal', 'Женский вокал'],
                ['duet', 'Дуэт'], ['choir', 'Хор'],
            ],
        },
        {
            id: 'sound', title: 'Звучание', max: Infinity, open: false,
            tags: [
                ['soft', 'Тихое'], ['loud', 'Громкое'], ['heavy', 'Тяжёлое'], ['deep', 'Глубокое'],
                ['bright', 'Яркое'], ['atmospheric', 'Атмосферное'], ['melodic', 'Мелодичное'],
                ['minimal', 'Минималистичное'], ['acoustic', 'Акустическое'], ['atonal', 'Атональное'],
            ],
        },
        {
            id: 'use', title: 'Под что слушать', max: Infinity, open: false,
            tags: [
                ['chill', 'Чилл'], ['focus', 'Фокус'], ['study', 'Учёба'], ['work', 'Работа'],
                ['workout', 'Спорт'], ['party', 'Вечеринка'], ['dance', 'Танцы'], ['driving', 'Дорога'],
                ['walk', 'Прогулка'], ['gaming', 'Игры'], ['meditation', 'Медитация'], ['sleep', 'Сон'],
                ['morning', 'Утро'], ['evening', 'Вечер'], ['night', 'Ночь'],
            ],
        },
        {
            id: 'lang', title: 'Язык', max: Infinity, open: false,
            tags: [['russian', 'Русский'], ['english', 'Английский'], ['foreign', 'Другой язык']],
        },
        {
            id: 'extra', title: 'Особенности', max: Infinity, open: false,
            tags: [['explicit', 'Нецензурное'], ['live', 'Живое выступление'], ['remix', 'Ремикс'], ['cover', 'Кавер']],
        },
    ];

    // Темп по BPM: ниже порога — медленный, от порога и выше — быстрый
    const TEMPO_LIMIT = 110;

    // value(lowercase) → { tag, label, group }
    const TAG_INDEX = new Map();
    GROUPS.forEach(g => g.tags.forEach(([tag, label]) =>
        TAG_INDEX.set(tag.toLowerCase(), { tag, label, group: g.id })));
    const GROUP_BY_ID = Object.fromEntries(GROUPS.map(g => [g.id, g]));

    // Синонимы, которые может вернуть AI → тег из словаря
    const ALIASES = {
        'hip-hop': 'Hip Hop', 'hiphop': 'Hip Hop', 'electronica': 'Electronic', 'drum n bass': 'Drum & Bass',
        'drum and bass': 'Drum & Bass', 'dnb': 'Drum & Bass', 'rnb': 'R&B', 'funk': 'Funk / Soul', 'soul': 'Funk / Soul',
        'lofi': 'Lo-Fi', 'lo fi': 'Lo-Fi', 'melancholy': 'melancholic', 'relaxing': 'relaxed', 'danceable': 'dance',
        'dreamy': 'dream', 'cheerful': 'happy', 'angry': 'aggressive', 'meditative': 'meditation',
        'soundtrack / score': 'Soundtrack', 'score': 'Soundtrack',
    };

    // Русские названия для тегов AI, которых нет в словаре (в БД остаются как есть)
    const EXTRA_RU = {
        'blues': 'Блюз', "children's": 'Детская', 'brass & military': 'Духовая и военная', 'non-music': 'Не музыка',
        'stage & screen': 'Сцена и экран', 'world': 'Этническая', 'folk, world, & country': 'Фолк, этника, кантри',
        'synth-pop': 'Синти-поп', 'synthpop': 'Синти-поп', 'indie rock': 'Инди-рок', 'alternative rock': 'Альтернативный рок',
        'hard rock': 'Хард-рок', 'soft rock': 'Софт-рок', 'prog rock': 'Прог-рок', 'progressive rock': 'Прогрессив-рок',
        'psychedelic rock': 'Психоделический рок', 'folk rock': 'Фолк-рок', 'garage rock': 'Гаражный рок',
        'post-punk': 'Пост-панк', 'new wave': 'Новая волна', 'grunge': 'Гранж', 'emo': 'Эмо', 'shoegaze': 'Шугейз',
        'hardcore': 'Хардкор', 'heavy metal': 'Хеви-метал', 'death metal': 'Дэт-метал', 'black metal': 'Блэк-метал',
        'doom metal': 'Дум-метал', 'nu metal': 'Ню-метал', 'metalcore': 'Метал-кор',
        'deep house': 'Дип-хаус', 'tech house': 'Тек-хаус', 'progressive house': 'Прогрессив-хаус', 'euro house': 'Евро-хаус',
        'electro': 'Электро', 'idm': 'IDM', 'breakbeat': 'Брейкбит', 'acid': 'Эйсид', 'downtempo': 'Даунтемпо',
        'experimental': 'Экспериментальная', 'noise': 'Нойз', 'abstract': 'Абстрактная', 'vaporwave': 'Вейпорвейв',
        'future bass': 'Фьючер-бас', 'hardstyle': 'Хардстайл', 'garage': 'Гараж', 'uk garage': 'Гэридж',
        'boom bap': 'Бум-бэп', 'cloud rap': 'Клауд-рэп', 'pop rap': 'Поп-рэп', 'gangsta': 'Гангста', 'grime': 'Грайм',
        'conscious': 'Осознанный рэп', 'emo rap': 'Эмо-рэп', 'hyperpop': 'Хайпер-поп', 'europop': 'Европоп',
        'ballad': 'Баллада', 'vocal': 'Вокальная', 'dance-pop': 'Танцевальный поп', 'electropop': 'Электро-поп',
        'smooth jazz': 'Смус-джаз', 'jazz-funk': 'Джаз-фанк', 'bossa nova': 'Босса-нова', 'swing': 'Свинг',
        'baroque': 'Барокко', 'romantic': 'Романтизм', 'modern': 'Модерн', 'opera': 'Опера', 'neo-classical': 'Неоклассика',
        'contemporary r&b': 'Современный R&B', 'neo soul': 'Нео-соул', 'gospel': 'Госпел', 'disco': 'Диско',
        'reggaeton': 'Реггитон', 'dancehall': 'Дэнсхолл', 'dub': 'Даб', 'ska': 'Ска', 'salsa': 'Сальса',
        'bachata': 'Бачата', 'samba': 'Самба', 'tango': 'Танго', 'flamenco': 'Фламенко', 'bluegrass': 'Блюграсс',
        'singer/songwriter': 'Авторская песня', 'acoustic': 'Акустическое', 'folk, world': 'Фолк и этника',
        'trap': 'Трэп', 'drill': 'Дрилл', 'phonk': 'Фонк', 'rock': 'Рок', 'pop': 'Поп', 'jazz': 'Джаз',
        'electronic': 'Электроника', 'classical': 'Классика', 'latin': 'Латино', 'reggae': 'Регги',
        'cool': 'Прохладное', 'relaxed': 'Расслабленное', 'bright': 'Яркое', 'dark': 'Тёмное', 'warm': 'Тёплое',
        'cold': 'Холодное', 'smooth': 'Плавное', 'rough': 'Резкое', 'sparse': 'Разреженное', 'dense': 'Плотное',
        'rhythmic': 'Ритмичное', 'percussive': 'Перкуссионное', 'orchestral': 'Оркестровое', 'cinematic': 'Кинематографичное',
        'piano': 'Пианино', 'guitar': 'Гитара', 'strings': 'Струнные', 'synth': 'Синтезаторы', 'bass': 'Бас',
        'drums': 'Ударные', 'sleep': 'Сон', 'lo-fi': 'Ло-фай', 'ambient': 'Эмбиент', 'no vocals': 'Без вокала',
        'slow': 'Медленный', 'fast': 'Быстрый', 'electronic_sound': 'Электронное звучание', 'acoustic_sound': 'Акустическое звучание',
        'major': 'Мажор', 'minor': 'Минор', 'tonal': 'Тональное', 'danceable': 'Танцевальное', 'not danceable': 'Нетанцевальное',
        'happy': 'Радостное', 'sad': 'Грустное', 'party': 'Вечеринка', 'aggressive': 'Агрессивное',
    };

    // Словарь для других экранов (например, фильтр на странице релизов):
    // [{ id, title, tags: [{ tag, label }] }]
    function groups() {
        return GROUPS.map(g => ({ id: g.id, title: g.title, tags: g.tags.map(([tag, text]) => ({ tag, label: text })) }));
    }

    // Русская подпись любого тега: из словаря → из таблицы → как есть
    function label(tag) {
        const key = String(tag ?? '').trim().toLowerCase();
        const canon = ALIASES[key] ? ALIASES[key].toLowerCase() : key;
        return TAG_INDEX.get(canon)?.label || EXTRA_RU[key] || tag;
    }

    // Взаимоисключающие теги (темп решается лимитом группы). Таблица симметризуется ниже.
    const _CONFLICT_PAIRS = {
        'happy':      ['sad', 'melancholic', 'dark', 'aggressive', 'tense'],
        'fun':        ['sad', 'melancholic', 'dark', 'tense'],
        'upbeat':     ['sad', 'melancholic', 'calm'],
        'sad':        ['uplifting', 'motivational', 'inspiring'],
        'dark':       ['uplifting'],
        'energetic':  ['calm', 'relaxed', 'sleep'],
        'aggressive': ['calm', 'relaxed', 'romantic', 'sensual'],
        'powerful':   ['calm', 'relaxed'],
        'vocal':      ['instrumental'],
        'instrumental': ['male vocal', 'female vocal', 'duet', 'choir'],
        'soft':       ['loud', 'heavy'],
        'chill':      ['workout', 'party', 'dance'],
        'sleep':      ['workout', 'party', 'dance', 'driving', 'gaming'],
        'meditation': ['party', 'workout'],
    };
    const CONFLICTS = {};
    Object.entries(_CONFLICT_PAIRS).forEach(([a, list]) => list.forEach(b => {
        (CONFLICTS[a] = CONFLICTS[a] || new Set()).add(b);
        (CONFLICTS[b] = CONFLICTS[b] || new Set()).add(a);
    }));

    const _state = new WeakMap();

    // ── Название цвета авто-тегов в подсказке (зависит от темы) ─────
    function _colorNamePlural(r, g, b) {
        r /= 255; g /= 255; b /= 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        const l = (max + min) / 2, d = max - min;
        const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
        if (s < 0.15) return l > 0.8 ? 'Светло-серые' : (l < 0.2 ? 'Тёмные' : 'Серые');
        let h;
        if (max === r)      h = ((g - b) / d) % 6;
        else if (max === g) h = (b - r) / d + 2;
        else                h = (r - g) / d + 4;
        h = (h * 60 + 360) % 360;
        if (h < 20 && l > 0.6) return 'Коралловые';
        if (h >= 345 || h < 12) return 'Красные';
        if (h < 45)  return 'Оранжевые';
        if (h < 70)  return 'Жёлтые';
        if (h < 165) return 'Зелёные';
        if (h < 195) return 'Бирюзовые';
        if (h < 255) return 'Синие';
        if (h < 290) return 'Фиолетовые';
        if (h < 320) return 'Пурпурные';
        return 'Розовые';
    }

    // Подставляет в подсказку реальный цвет авто-тегов текущей темы
    function _updateHintColors() {
        document.querySelectorAll('.te-hint-auto').forEach(el => {
            const probe = document.createElement('span');
            probe.style.color = 'var(--accent-primary, #00ff9d)';
            probe.style.display = 'none';
            el.parentNode.appendChild(probe);
            const m = getComputedStyle(probe).color.match(/[\d.]+/g);
            probe.remove();
            if (m && m.length >= 3) el.textContent = _colorNamePlural(+m[0], +m[1], +m[2]);
        });
    }

    // Тема меняется атрибутом data-theme / inline-переменными на <html> — обновляем подсказки
    let _themeObserver = null;
    function _watchTheme() {
        if (_themeObserver || typeof MutationObserver === 'undefined') return;
        _themeObserver = new MutationObserver(_updateHintColors);
        _themeObserver.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['data-theme', 'style', 'class']
        });
    }

    function _newState(token) {
        return {
            sel:         new Map(), // tag → 'auto' | 'user' (выбранные теги из словаря, порядок = порядок выбора)
            extra:       [],        // { tag, rejected } — теги AI, которых нет в словаре
            bpm:         null,      // BPM из анализа — по нему ставится темп
            open:        new Set(GROUPS.filter(g => g.open).map(g => g.id)), // развёрнутые списки
            analyzing:   false,
            analyzeData: null,
            audioFile:   null, // File, который уже лежит на сервере
            audioPath:   null, // серверный путь этого файла
            uploadJob:   null, // { file, promise } — идущая загрузка
            analyzeJob:  null, // промис идущего анализа
            token:       token || 0, // меняется при смене файла — отбрасывает устаревшие ответы
        };
    }

    function _getState(formEl) {
        if (!_state.has(formEl)) _state.set(formEl, _newState(0));
        return _state.get(formEl);
    }

    function _audioInput(formEl) {
        return formEl.querySelector('.track-audio');
    }

    // Обновляет кнопку «Определить теги»: доступна, только когда выбран файл и анализ не идёт
    function _syncBtn(formEl) {
        const btn = formEl.querySelector('.te-analyze-btn');
        if (!btn) return;
        const state = _getState(formEl);
        const hasFile = !!(_audioInput(formEl)?.files[0]);
        btn.disabled = !hasFile || state.analyzing;
        btn.querySelector('span').textContent = state.analyzeData ? 'Определить заново' : 'Определить теги';
    }

    // Кнопка «Загрузить» заблокирована, пока теги определяются хотя бы у одного трека
    function syncUploadButton() {
        const btn = document.getElementById('upload-tracks-btn');
        if (!btn) return;
        const busy = [...document.querySelectorAll('.track-upload-form')]
            .some(f => _state.has(f) && _state.get(f).analyzing);
        if (busy) {
            btn.disabled = true;
            btn.dataset.teLocked = '1';
            btn.title = 'Дождитесь определения тегов';
        } else if (btn.dataset.teLocked) {
            delete btn.dataset.teLocked;
            btn.removeAttribute('title');
            if (!window.__uploadInFlight) btn.disabled = false; // если идёт загрузка — её завершение само разблокирует кнопку
        }
    }

    // ── Логика выбора ───────────────────────────────────────────────

    function _groupTags(state, groupId) {
        return [...state.sel.keys()].filter(t => TAG_INDEX.get(t.toLowerCase())?.group === groupId);
    }

    function _conflictsWithSelected(state, tag) {
        const bad = CONFLICTS[tag];
        if (!bad) return false;
        return [...state.sel.keys()].some(t => bad.has(t));
    }

    // Выбор пользователя: убирает конфликтующие теги, а если в группе лимит — самый старый выбор
    function _selectByUser(state, tag) {
        const info = TAG_INDEX.get(tag.toLowerCase());
        if (!info) return;
        const bad = CONFLICTS[info.tag];
        if (bad) bad.forEach(t => state.sel.delete(t));

        const group = GROUP_BY_ID[info.group];
        const inGroup = _groupTags(state, info.group);
        while (inGroup.length >= group.max) state.sel.delete(inGroup.shift());

        state.sel.set(info.tag, 'user');
    }

    function _toggleChip(formEl, tag) {
        if (TAG_INDEX.get(tag.toLowerCase())?.group === 'tempo') return; // темп ставится только по BPM
        const state = _getState(formEl);
        if (state.sel.has(tag)) state.sel.delete(tag);
        else _selectByUser(state, tag);
        _render(formEl);
    }

    // Раскладывает ответ AI: теги из словаря — в выбранные (если не противоречат выбору
    // пользователя), остальные — в строку «Ещё от AI». Темп от AI игнорируется: его ставит BPM.
    function _applyAuto(state, tags) {
        // прошлые авто-результаты заменяются, ручной выбор остаётся
        [...state.sel.entries()].forEach(([t, src]) => { if (src === 'auto') state.sel.delete(t); });
        state.extra = [];

        tags.forEach(raw => {
            const t = String(raw ?? '').trim();
            if (!t) return;
            const key = t.toLowerCase();
            const info = TAG_INDEX.get((ALIASES[key] || t).toLowerCase());
            if (info) {
                if (info.group === 'tempo') return;
                if (state.sel.has(info.tag)) return;
                if (_conflictsWithSelected(state, info.tag)) return;
                if (_groupTags(state, info.group).length >= GROUP_BY_ID[info.group].max) return;
                state.sel.set(info.tag, 'auto');
            } else if (!state.extra.some(e => e.tag.toLowerCase() === key)) {
                state.extra.push({ tag: t, rejected: false });
            }
        });
    }

    // Темп определяется только по BPM, вручную его не выбирают
    function _tempoFromBpm(bpm) {
        if (!(bpm > 0)) return null;
        return bpm < TEMPO_LIMIT ? 'slow' : 'fast';
    }

    function _applyTempo(state, bpm) {
        _groupTags(state, 'tempo').forEach(t => state.sel.delete(t));
        state.bpm = bpm > 0 ? bpm : null;
        const tempo = _tempoFromBpm(bpm);
        if (tempo) state.sel.set(tempo, 'auto');
        return tempo;
    }

    function _plural(n, one, few, many) {
        const m10 = n % 10, m100 = n % 100;
        if (m10 === 1 && m100 !== 11) return one;
        if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
        return many;
    }

    // ── Отрисовка ───────────────────────────────────────────────────

    const _X_SVG = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
    const _OK_SVG = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><polyline points="20 6 9 17 4 12"/></svg>';
    const _CHEVRON = '<svg class="te-chevron" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';

    function _toggleGroup(formEl, id) {
        const state = _getState(formEl);
        if (state.open.has(id)) state.open.delete(id); else state.open.add(id);
        _render(formEl);
    }

    // Темп: не список, а индикатор результата. Показывает BPM и вывод из него.
    function _renderTempo(state) {
        const row = document.createElement('div');
        row.className = 'te-group te-tempo';

        const head = document.createElement('div');
        head.className = 'te-group-head static';
        head.innerHTML = '<span class="te-group-title">Темп</span>';
        row.appendChild(head);

        const pill = document.createElement('div');
        pill.className = 'te-tempo-pill';
        const tag = _groupTags(state, 'tempo')[0];
        if (state.analyzing) {
            pill.classList.add('pending');
            pill.textContent = 'Считаю BPM…';
        } else if (tag) {
            const bpm = Math.round(state.bpm);
            pill.classList.add('done');
            pill.textContent = `${TAG_INDEX.get(tag.toLowerCase()).label} · ${bpm} BPM`;
            pill.title = 'Определено автоматически по BPM';
        } else if (state.analyzeData) {
            pill.classList.add('pending');
            pill.textContent = 'BPM не определён';
        } else {
            pill.classList.add('pending');
            pill.textContent = 'Определится автоматически после анализа';
        }
        row.appendChild(pill);
        return row;
    }

    function _render(formEl) {
        _syncBtn(formEl);
        syncUploadButton();
        const area = formEl.querySelector('.te-tags-area');
        if (!area) return;
        const state = _getState(formEl);
        area.innerHTML = '';
        area.classList.toggle('is-analyzing', state.analyzing);

        GROUPS.forEach(group => {
            if (group.id === 'tempo') { area.appendChild(_renderTempo(state)); return; }
            const isOpen = state.open.has(group.id);
            const selectedCount = _groupTags(state, group.id).length;

            const row = document.createElement('div');
            row.className = 'te-group' + (isOpen ? ' open' : '');

            // Заголовок-переключатель
            const head = document.createElement('button');
            head.type = 'button';
            head.className = 'te-group-head';
            head.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
            head.innerHTML = _CHEVRON;

            const title = document.createElement('span');
            title.className = 'te-group-title';
            title.textContent = group.title;
            head.appendChild(title);

            let hint = group.hint || '';
            if (group.id === 'tempo') hint = state.bpm ? `${Math.round(state.bpm)} BPM · авто` : 'по BPM';
            if (hint) {
                const h = document.createElement('span');
                h.className = 'te-group-hint';
                h.textContent = hint;
                head.appendChild(h);
            }
            if (selectedCount) {
                const badge = document.createElement('span');
                badge.className = 'te-group-count';
                badge.textContent = selectedCount;
                head.appendChild(badge);
            }
            head.onclick = () => _toggleGroup(formEl, group.id);
            row.appendChild(head);

            // Чипы: в развёрнутом списке — все, в свёрнутом — только выбранные
            const chips = document.createElement('div');
            chips.className = 'te-chips';
            group.tags.forEach(([tag, text]) => {
                const src = state.sel.get(tag);
                if (!isOpen && !src) return;
                const chip = document.createElement('button');
                chip.type = 'button';
                chip.className = 'te-chip' + (src ? ' on ' + src : '');
                chip.setAttribute('aria-pressed', src ? 'true' : 'false');
                chip.title = src === 'auto'
                    ? (group.id === 'tempo' ? 'Определено по BPM — нажми, чтобы снять' : 'Предложено AI — нажми, чтобы снять')
                    : '';
                chip.textContent = text;
                chip.onclick = () => _toggleChip(formEl, tag);
                chips.appendChild(chip);
            });
            if (chips.childNodes.length) row.appendChild(chips);
            area.appendChild(row);
        });

        // Теги AI вне словаря (с русскими названиями, где они известны)
        if (state.analyzing || state.extra.length) {
            const row = document.createElement('div');
            row.className = 'te-group open';
            const head = document.createElement('div');
            head.className = 'te-group-head static';
            head.innerHTML = '<span class="te-group-title">Ещё от AI</span>';
            row.appendChild(head);

            const chips = document.createElement('div');
            chips.className = 'te-chips';
            if (state.analyzing) {
                [72, 56, 88].forEach(w => {
                    const sk = document.createElement('div');
                    sk.className = 'te-skeleton-tag';
                    sk.style.width = w + 'px';
                    chips.appendChild(sk);
                });
            } else {
                state.extra.forEach(item => {
                    const tag = document.createElement('span');
                    tag.className = 'te-tag auto' + (item.rejected ? ' rejected' : '');
                    tag.title = item.tag;
                    const lbl = document.createElement('span');
                    lbl.textContent = label(item.tag);
                    tag.appendChild(lbl);
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'te-tag-btn';
                    btn.title = item.rejected ? 'Принять' : 'Отклонить';
                    btn.innerHTML = item.rejected ? _OK_SVG : _X_SVG;
                    btn.onclick = () => { item.rejected = !item.rejected; _render(formEl); };
                    tag.appendChild(btn);
                    chips.appendChild(tag);
                });
            }
            row.appendChild(chips);
            area.appendChild(row);
        }
    }

    function _setStatus(formEl, cls, text) {
        const el = formEl.querySelector('.te-status');
        if (!el) return;
        el.className = 'te-status ' + cls;
        el.innerHTML = cls === 'analyzing'
            ? `<div class="te-spinner"></div><span>${text}</span>`
            : `<span>${text}</span>`;
    }

    function _renderMeta(formEl, data) {
        const meta = formEl.querySelector('.te-meta');
        if (!meta) return;
        meta.innerHTML = '';
        const pills = [];
        if (data.bpm)      pills.push(['♩', Math.round(data.bpm) + ' BPM']);
        if (data.key)      pills.push(['♪', data.key + (data.camelot ? ' · ' + data.camelot : '')]);
        if (data.duration) {
            const m = Math.floor(data.duration / 60);
            const s = Math.floor(data.duration % 60);
            pills.push(['⏱', m + ':' + String(s).padStart(2, '0')]);
        }
        pills.forEach(([icon, text]) => {
            const p = document.createElement('div');
            p.className = 'te-meta-pill';
            p.innerHTML = `<span>${icon}</span><span>${text}</span>`;
            meta.appendChild(p);
        });
        meta.classList.toggle('visible', pills.length > 0);
    }

    async function _analyze(formEl, filePath) {
        const state = _getState(formEl);
        const token = state.token;
        state.analyzing = true;
        _setStatus(formEl, 'analyzing', 'Анализ...');
        _render(formEl);

        try {
            const res = await fetch('api/auto_analyze.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ file_path: filePath })
            });
            const data = await res.json();
            if (token !== state.token) return; // файл успели заменить — ответ устарел
            state.analyzeData = data;

            const bpm = Number(data.bpm) || 0;
            if (data.success && (data.tags?.length || bpm > 0)) {
                _applyAuto(state, data.tags || []);
                _applyTempo(state, bpm);

                // Если жанр среди тегов не нашёлся — пробуем взять верхний жанр/стиль из анализа
                if (!_groupTags(state, 'genre').length && data.genres?.length) {
                    const g = data.genres[0];
                    for (const name of [g.style, g.genre]) {
                        const info = name && TAG_INDEX.get((ALIASES[String(name).toLowerCase()] || String(name)).toLowerCase());
                        if (info && info.group === 'genre') { state.sel.set(info.tag, 'auto'); break; }
                    }
                }

                _renderMeta(formEl, data);
                const n = [...state.sel.values()].filter(v => v === 'auto').length + state.extra.length;
                _setStatus(formEl, 'done', n + ' ' + _plural(n, 'тег', 'тега', 'тегов') + ' · AI');
            } else {
                _setStatus(formEl, 'done', 'Нет данных от AI');
            }
        } catch {
            if (token !== state.token) return;
            _setStatus(formEl, 'error', 'Ошибка анализа');
        }

        state.analyzing = false;
        _render(formEl);
    }

    // Загружает аудио формы на сервер один раз: повторные вызовы (кнопка «Определить теги»,
    // потом «Загрузить») возвращают уже готовый путь, не заливая файл заново.
    function ensureUploaded(formEl) {
        const file = _audioInput(formEl)?.files[0];
        if (!file) return Promise.reject(new Error('Сначала выберите аудиофайл'));
        const state = _getState(formEl);
        if (state.audioPath && state.audioFile === file) return Promise.resolve(state.audioPath);
        if (state.uploadJob && state.uploadJob.file === file) return state.uploadJob.promise;

        const ext  = file.name.split('.').pop();
        const path = `music/mp3/track_${Date.now()}_${Math.random().toString(36).substr(2, 5)}.${ext}`;
        const promise = uploadFile(file, path).then(result => {
            const uploaded = result.path || path;
            if (state.uploadJob && state.uploadJob.file === file) {
                state.audioFile = file;
                state.audioPath = uploaded;
            }
            state.uploadJob = null;
            return uploaded;
        }).catch(err => {
            state.uploadJob = null;
            throw err;
        });
        state.uploadJob = { file, promise };
        return promise;
    }

    // Кнопка «Определить теги» для конкретного трека
    function analyzeTrack(formEl) {
        const state = _getState(formEl);
        if (state.analyzeJob) return state.analyzeJob;

        const job = (async () => {
            const token = state.token;
            try {
                state.analyzing = true;
                _setStatus(formEl, 'analyzing', 'Загрузка файла...');
                _render(formEl);
                const path = await ensureUploaded(formEl);
                if (token !== state.token) return;
                await _analyze(formEl, path);
            } catch (e) {
                if (token !== state.token) return;
                state.analyzing = false;
                _setStatus(formEl, 'error', e.message || 'Ошибка загрузки');
                _render(formEl);
            }
        })().finally(() => {
            if (state.analyzeJob === job) state.analyzeJob = null;
        });
        state.analyzeJob = job;
        return job;
    }

    function whenIdle(formEl) {
        return _getState(formEl).analyzeJob || Promise.resolve();
    }

    // Файл в форме выбрали / заменили / удалили
    function onAudioChanged(formEl) {
        if (!formEl) return;
        const state = _getState(formEl);
        const file  = _audioInput(formEl)?.files[0] || null;
        if (file !== state.audioFile) {
            state.token++;
            state.audioFile = null;
            state.audioPath = null;
            state.uploadJob = null;
            state.analyzeJob = null;
            state.analyzing = false;
            // Авто-теги от прошлого файла больше не актуальны, выбор пользователя остаётся
            [...state.sel.entries()].forEach(([t, src]) => { if (src === 'auto') state.sel.delete(t); });
            state.extra = [];
            state.bpm = null;
            state.analyzeData = null;
            _renderMeta(formEl, {});
        }
        _setStatus(formEl, '', file ? '' : 'выберите файл');
        _render(formEl);
    }

    function _buildBlock(formEl) {
        const block = document.createElement('div');
        block.className = 'te-wrap';
        block.innerHTML = `
<div class="te-header">
    <div class="te-title">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>
        Теги
    </div>
    <div class="te-header-right">
        <div class="te-status">выберите файл</div>
        <button type="button" class="te-analyze-btn" disabled title="Определить теги по аудио с помощью AI">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/></svg>
            <span>Определить теги</span>
        </button>
    </div>
</div>
<div class="te-meta"></div>
<div class="te-tags-area"></div>
<div class="te-hint">
    Нажми на тег, чтобы выбрать или снять &nbsp;·&nbsp; <b class="te-hint-auto">Зелёные</b> — определил AI &nbsp;·&nbsp; <b class="te-hint-user">Фиолетовые</b> — твой выбор
</div>`;

        block.querySelector('.te-analyze-btn').onclick = () => analyzeTrack(formEl);

        // Вставляем сразу после блока с аудиофайлом
        const audioGroup = formEl.querySelector('.um-audio-dropzone')?.closest('.form-group');
        if (audioGroup) audioGroup.after(block);
        else formEl.appendChild(block);

        _updateHintColors();
        _watchTheme();
    }

    // ── Public API ──────────────────────────────────────────────────

    function init(formEl) {
        if (!formEl || formEl.dataset.teInit) return;
        formEl.dataset.teInit = '1';
        _buildBlock(formEl);
        _render(formEl);
    }

    async function triggerAnalyze(formEl, serverFilePath) {
        await _analyze(formEl, serverFilePath);
    }

    function getTags(formEl) {
        const state = _getState(formEl);
        const result = [];
        // Сначала теги из словаря в порядке групп (стабильная строка в БД), потом принятые «лишние» от AI
        GROUPS.forEach(g => g.tags.forEach(([tag]) => {
            const src = state.sel.get(tag);
            if (src) result.push({ tag, source: src });
        }));
        state.extra.forEach(t => {
            if (!t.rejected) result.push({ tag: t.tag, source: 'auto' });
        });
        return result;
    }

    function getTagsString(formEl) {
        return getTags(formEl).map(t => t.tag).join(', ');
    }

    function getAnalyzeData(formEl) {
        return _getState(formEl).analyzeData;
    }

    // Полностью сбрасывает состояние тегов формы и перерисовывает блок.
    // Используется при очистке формы.
    function reset(formEl) {
        if (!formEl) return;
        const prev = _state.get(formEl);
        _state.set(formEl, _newState((prev ? prev.token : 0) + 1));
        _setStatus(formEl, '', 'выберите файл');
        const meta = formEl.querySelector('.te-meta');
        if (meta) { meta.innerHTML = ''; meta.classList.remove('visible'); }
        _render(formEl);
    }

    return { init, triggerAnalyze, analyzeTrack, ensureUploaded, whenIdle, onAudioChanged, syncUploadButton, getTags, getTagsString, getAnalyzeData, reset, label, groups };

})();

/* ============================================================================
   Section: release scheduling
   ============================================================================ */

// ============================================================
//  SCHEDULE RELEASE — отложенный выход релиза
//  В форме загрузки можно выбрать: опубликовать сразу или в указанное время.
//  • Время выбирается в часовом поясе браузера, на сервер уходит ISO (UTC).
//  • До наступления времени релиз скрыт на сайте (фильтр publish_at в api/*.php).
//  • Здесь же — список «Запланированные релизы» с кнопкой «Опубликовать сейчас».
// ============================================================

const SCHEDULE_MIN_LEAD_MS = 60 * 1000;                // минимум 1 минута вперёд
const SCHEDULE_MAX_LEAD_MS = 365 * 24 * 3600 * 1000;   // максимум год вперёд

function _srEl(id) { return document.getElementById(id); }

function _srPad(n) { return String(n).padStart(2, '0'); }

// Date → значение для <input type="datetime-local"> (локальное время браузера)
function _srToLocalInputValue(d) {
    return d.getFullYear() + '-' + _srPad(d.getMonth() + 1) + '-' + _srPad(d.getDate()) +
        'T' + _srPad(d.getHours()) + ':' + _srPad(d.getMinutes());
}

function formatScheduledDate(date) {
    const d = date instanceof Date ? date : new Date(date);
    if (isNaN(d)) return '';
    return d.toLocaleString('ru-RU', {
        day: 'numeric', month: 'long', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
    });
}

function isPublishScheduled() {
    const r = document.querySelector('input[name="um-publish-mode"]:checked');
    return !!r && r.value === 'schedule';
}

// Возвращает null (опубликовать сразу) или ISO-строку времени выхода.
// Бросает Error с понятным текстом, если выбор некорректен.
function getPublishAtISO() {
    if (!isPublishScheduled()) return null;

    const input = _srEl('um-publish-at');
    if (!input || !input.value) throw new Error('Укажите дату и время публикации');

    const when = new Date(input.value); // "YYYY-MM-DDTHH:mm" трактуется как локальное время
    if (isNaN(when)) throw new Error('Неверная дата публикации');

    const lead = when.getTime() - Date.now();
    if (lead < SCHEDULE_MIN_LEAD_MS) throw new Error('Время публикации должно быть в будущем (минимум через минуту)');
    if (lead > SCHEDULE_MAX_LEAD_MS) throw new Error('Дата публикации не может быть позже чем через год');

    // Вышедшие синглы переезжают в альбом сразу и стали бы невидимыми — запрещаем сочетание
    if (typeof getSelectedSingleAlbumIds === 'function' && getSelectedSingleAlbumIds().length) {
        throw new Error('К запланированному альбому нельзя добавить вышедшие синглы — снимите их или выберите «Сейчас»');
    }

    return when.toISOString();
}

function _srUpdateHint() {
    const hint = _srEl('um-publish-hint');
    const input = _srEl('um-publish-at');
    if (!hint || !input) return;
    hint.classList.remove('um-publish-hint-error');
    if (!input.value) { hint.textContent = ''; return; }
    const when = new Date(input.value);
    if (isNaN(when)) { hint.textContent = ''; return; }
    const lead = when.getTime() - Date.now();
    if (lead < SCHEDULE_MIN_LEAD_MS) {
        hint.textContent = 'Время должно быть в будущем';
        hint.classList.add('um-publish-hint-error');
    } else if (lead > SCHEDULE_MAX_LEAD_MS) {
        hint.textContent = 'Не позже чем через год';
        hint.classList.add('um-publish-hint-error');
    } else {
        hint.textContent = 'Релиз выйдет ' + formatScheduledDate(when);
    }
}

function _srApplyMode() {
    const when = _srEl('um-publish-when');
    const input = _srEl('um-publish-at');
    const scheduled = isPublishScheduled();
    if (when) when.style.display = scheduled ? '' : 'none';
    if (scheduled && input) {
        input.min = _srToLocalInputValue(new Date(Date.now() + SCHEDULE_MIN_LEAD_MS));
        if (!input.value) {
            // Подсказка по умолчанию: через час, округлено вверх до 5 минут
            const d = new Date(Date.now() + 3600 * 1000);
            d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0);
            input.value = _srToLocalInputValue(d);
        }
    }
    _srUpdateHint();

    // Если форма уже в режиме подтверждения — подпись кнопки следует за выбором
    const btn = _srEl('upload-tracks-btn');
    if (btn && btn.classList.contains('um-confirm-mode')) btn.textContent = umPublishButtonLabel(true);
}

function resetPublishSchedule() {
    const now = document.querySelector('input[name="um-publish-mode"][value="now"]');
    if (now) now.checked = true;
    const input = _srEl('um-publish-at');
    if (input) input.value = '';
    _srApplyMode();
}

// Кнопка подтверждения/загрузки подписывается в зависимости от выбора
function umPublishButtonLabel(confirmMode) {
    if (confirmMode) return isPublishScheduled() ? '✓ CONFIRM & SCHEDULE' : '✓ CONFIRM & PUBLISH';
    return null;
}

// ── Список запланированных релизов пользователя ─────────────
async function renderScheduledReleases() {
    const section = _srEl('um-scheduled-section');
    const list = _srEl('um-scheduled-list');
    const count = _srEl('um-scheduled-count');
    if (!section || !list) return;

    let user = null;
    try { user = getCurrentUser(); } catch (e) {}
    if (!user) { section.style.display = 'none'; return; }

    let items = [];
    try {
        const res = await fetch('../api/get_scheduled.php?user_id=' + encodeURIComponent(user.id), { cache: 'no-store' });
        const data = await res.json();
        if (data && data.success) items = data.data || [];
    } catch (e) { /* нет сети — просто не показываем список */ }

    list.innerHTML = '';
    if (!items.length) { section.style.display = 'none'; return; }

    section.style.display = '';
    if (count) count.textContent = '(' + items.length + ')';

    items.forEach(item => {
        const row = document.createElement('div');
        row.className = 'um-scheduled-item';
        ReleaseThemes.paint(row, item.release_theme);

        const cover = document.createElement('div');
        cover.className = 'um-single-cover';
        if (item.cover) cover.style.backgroundImage = "url('" + String(item.cover).replace(/'/g, "\\'") + "')";

        const info = document.createElement('div');
        info.className = 'um-single-info';
        const title = document.createElement('div');
        title.className = 'um-single-title';
        title.textContent = item.title;
        const date = document.createElement('div');
        date.className = 'um-single-date';
        date.textContent = 'Выйдет ' + formatScheduledDate(item.publish_at);
        info.appendChild(title);
        info.appendChild(date);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'um-scheduled-now-btn';
        btn.textContent = 'Опубликовать сейчас';
        btn.addEventListener('click', () => publishScheduledNow(item.id, item.title, btn));

        row.appendChild(cover);
        row.appendChild(info);
        row.appendChild(btn);
        list.appendChild(row);
    });
}

async function publishScheduledNow(albumId, albumTitle, btn) {
    let user = null;
    try { user = getCurrentUser(); } catch (e) {}
    if (!user) return;
    if (!confirm('Опубликовать «' + albumTitle + '» прямо сейчас?')) return;

    if (btn) { btn.disabled = true; btn.textContent = 'Публикуем…'; }
    try {
        const res = await fetch('../api/publish_scheduled.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id: user.id, album_id: albumId })
        });
        const data = await res.json();
        if (!data.success) throw new Error(data.error || 'Не удалось опубликовать');
        if (typeof showPlayNotification === 'function') showPlayNotification('Релиз опубликован', '«' + albumTitle + '» уже на сайте');
        if (typeof EventBus !== 'undefined') EventBus.emit(EventBus.EVENTS.TRACK_UPLOADED, { albumTitle, userId: user.id });
    } catch (e) {
        if (typeof showPlayNotification === 'function') showPlayNotification('Ошибка', e.message, 'error');
        else alert(e.message);
    }
    renderScheduledReleases();
    if (typeof loadProfileScheduled === 'function') loadProfileScheduled(user);
}

// Вызывается из openUploadModal()
function initPublishSchedule() {
    resetPublishSchedule();
    renderScheduledReleases();
}

document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('input[name="um-publish-mode"]').forEach(r => r.addEventListener('change', _srApplyMode));
    const input = _srEl('um-publish-at');
    if (input) {
        input.addEventListener('input', _srUpdateHint);
        input.addEventListener('change', _srUpdateHint);
    }
});

/* ============================================================================
   Section: scheduled releases management
   ============================================================================ */

// ============================================================
//  SCHEDULED RELEASES — раздел «Запланированные» во вкладке «Релизы» профиля.
//  • Показывается только если у пользователя есть релизы, которые ещё не вышли.
//  • Действия: опубликовать сейчас, изменить (название, обложка, дата выхода,
//    названия/обложки/аудиофайлы треков, удаление треков), удалить релиз.
//  Зависит от: schedule-release.js (formatScheduledDate, publishScheduledNow),
//  api.js (uploadFile), image-cropper.js (openCropModal, необязательно).
// ============================================================

(function () {
    const API = '../api/';
    let _items = [];          // последние загруженные запланированные релизы
    let _tick = null;         // таймер обновления обратного отсчёта
    let _editing = null;      // состояние открытого окна редактирования

    const $ = (id) => document.getElementById(id);

    function me() { try { return getCurrentUser(); } catch (e) { return null; } }

    function fmtDate(iso) {
        if (typeof formatScheduledDate === 'function') return formatScheduledDate(iso);
        const d = new Date(iso);
        return isNaN(d) ? '' : d.toLocaleString('ru-RU');
    }

    function notify(title, text, type) {
        if (typeof showPlayNotification === 'function') showPlayNotification(title, text, type);
        else if (type === 'error') alert(title + ': ' + text);
    }

    function el(tag, cls, text) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        return n;
    }

    function setCover(node, path) {
        node.style.backgroundImage = path ? "url('" + String(path).replace(/'/g, "\\'") + "')" : '';
    }

    function trackWord(n) {
        return n === 1 ? 'трек' : (n >= 2 && n <= 4 ? 'трека' : 'треков');
    }

    function countdown(iso) {
        const ms = new Date(iso).getTime() - Date.now();
        if (ms <= 0) return 'выходит…';
        const m = Math.floor(ms / 60000);
        const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mi = m % 60;
        if (d > 0) return 'через ' + d + ' дн. ' + h + ' ч';
        if (h > 0) return 'через ' + h + ' ч ' + mi + ' мин';
        return 'через ' + Math.max(mi, 1) + ' мин';
    }

    // ── Раздел в профиле ────────────────────────────────────
    async function loadProfileScheduled(user) {
        user = user || me();
        const section = $('pp-scheduled-section');
        const grid = $('pp-scheduled-grid');
        if (!section || !grid) return;
        if (!user) { section.style.display = 'none'; return; }

        let items = [];
        try {
            const res = await fetch(API + 'get_scheduled.php?user_id=' + encodeURIComponent(user.id), { cache: 'no-store' });
            const data = await res.json();
            if (data && data.success) items = data.data || [];
        } catch (e) { /* нет сети — оставляем как есть */ }

        _items = items;
        renderScheduledGrid();
    }

    function renderScheduledGrid() {
        const section = $('pp-scheduled-section');
        const grid = $('pp-scheduled-grid');
        const count = $('pp-scheduled-count');
        if (!section || !grid) return;

        grid.innerHTML = '';
        if (!_items.length) {
            section.style.display = 'none';
            stopTick();
            return;
        }
        section.style.display = '';
        if (count) count.textContent = _items.length;

        _items.forEach(item => grid.appendChild(buildCard(item)));
        startTick();
    }

    function buildCard(item) {
        const card = el('div', 'pp-sched-card');
        ReleaseThemes.paint(card, item.release_theme);
        card.dataset.albumId = item.id;

        const cover = el('div', 'pp-sched-cover');
        setCover(cover, item.cover);
        const badge = el('div', 'pp-sched-badge');
        badge.innerHTML = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>';
        const badgeText = el('span', 'pp-sched-countdown', countdown(item.publish_at));
        badgeText.dataset.at = item.publish_at;
        badge.appendChild(badgeText);
        cover.appendChild(badge);

        const info = el('div', 'pp-sched-info');
        info.appendChild(el('div', 'pp-sched-title', item.title));
        const n = item.track_count || (item.tracks ? item.tracks.length : 0);
        info.appendChild(el('div', 'pp-sched-meta', n + ' ' + trackWord(n)));
        info.appendChild(el('div', 'pp-sched-date', 'Выйдет ' + fmtDate(item.publish_at)));

        const actions = el('div', 'pp-sched-actions');
        const pub = el('button', 'pp-sched-btn pp-sched-btn-primary', 'Опубликовать сейчас');
        pub.type = 'button';
        pub.addEventListener('click', () => publishNow(item, pub));
        const edit = el('button', 'pp-sched-btn', 'Изменить');
        edit.type = 'button';
        edit.addEventListener('click', () => openEditor(item));
        const del = el('button', 'pp-sched-btn pp-sched-btn-danger', 'Удалить');
        del.type = 'button';
        del.addEventListener('click', () => deleteRelease(item, del));
        actions.append(pub, edit, del);

        card.append(cover, info, actions);
        return card;
    }

    // Обновляем обратный отсчёт; когда время подошло — перезагружаем «Мои релизы»
    function startTick() {
        if (_tick) return;
        _tick = setInterval(() => {
            let due = false;
            document.querySelectorAll('#pp-scheduled-grid .pp-sched-countdown').forEach(s => {
                s.textContent = countdown(s.dataset.at);
                if (new Date(s.dataset.at).getTime() <= Date.now()) due = true;
            });
            if (due) {
                const u = me();
                loadProfileScheduled(u).then(() => {
                    if (typeof EventBus !== 'undefined' && u) EventBus.emit(EventBus.EVENTS.TRACK_UPLOADED, { userId: u.id });
                });
            }
        }, 30000);
    }
    function stopTick() { if (_tick) { clearInterval(_tick); _tick = null; } }

    // ── Опубликовать сейчас ─────────────────────────────────
    async function publishNow(item, btn) {
        const u = me();
        if (!u) return;
        if (!confirm('Опубликовать «' + item.title + '» прямо сейчас?')) return;
        btn.disabled = true;
        btn.textContent = 'Публикуем…';
        try {
            const res = await fetch(API + 'publish_scheduled.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: u.id, album_id: item.id })
            });
            const data = await res.json();
            if (!data.success) throw new Error(data.error || 'Не удалось опубликовать');
            notify('Релиз опубликован', '«' + item.title + '» уже на сайте');
            _items = _items.filter(i => i.id !== item.id);
            renderScheduledGrid();
            if (typeof EventBus !== 'undefined') EventBus.emit(EventBus.EVENTS.TRACK_UPLOADED, { albumTitle: item.title, userId: u.id });
        } catch (e) {
            notify('Ошибка', e.message, 'error');
            btn.disabled = false;
            btn.textContent = 'Опубликовать сейчас';
        }
    }

    // ── Удаление ────────────────────────────────────────────
    async function deleteRelease(item, btn) {
        const u = me();
        if (!u) return;
        if (!confirm('Удалить запланированный релиз «' + item.title + '» вместе со всеми треками?\nЭто действие нельзя отменить.')) return;
        btn.disabled = true;
        btn.textContent = 'Удаляем…';
        try {
            const res = await fetch(API + 'delete_scheduled.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: u.id, album_id: item.id })
            });
            const data = await res.json();
            if (!data.success) throw new Error(data.error || 'Не удалось удалить');
            notify('Релиз удалён', '«' + item.title + '» удалён из запланированных');
            _items = _items.filter(i => i.id !== item.id);
            renderScheduledGrid();
            if (typeof renderScheduledReleases === 'function') renderScheduledReleases(); // список в окне загрузки
        } catch (e) {
            notify('Ошибка', e.message, 'error');
            btn.disabled = false;
            btn.textContent = 'Удалить';
        }
    }

    // ── Окно редактирования ─────────────────────────────────
    function pad(n) { return String(n).padStart(2, '0'); }
    function toLocalInput(d) {
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
            'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    }

    function ensureEditorDom() {
        if ($('sr-edit-overlay')) return;
        const overlay = el('div', 'sr-overlay');
        overlay.id = 'sr-edit-overlay';
        overlay.innerHTML =
            '<div class="sr-dialog" role="dialog" aria-modal="true" aria-labelledby="sr-edit-title">' +
              '<div class="sr-head"><span id="sr-edit-title">ИЗМЕНИТЬ РЕЛИЗ</span>' +
                '<button type="button" class="sr-close" id="sr-edit-close" aria-label="Закрыть">×</button></div>' +
              '<div class="sr-body">' +
                '<div class="sr-top">' +
                  '<div class="sr-cover-pick" id="sr-album-cover" title="Сменить обложку"><span>Обложка</span></div>' +
                  '<div class="sr-top-fields">' +
                    '<label class="sr-label" for="sr-album-title" id="sr-album-title-label">Название релиза</label>' +
                    '<input type="text" class="sr-input" id="sr-album-title" maxlength="200" autocomplete="off">' +
                    '<label class="sr-label" for="sr-publish-at">Дата и время выхода</label>' +
                    '<input type="datetime-local" class="sr-input" id="sr-publish-at">' +
                    '<div class="sr-hint" id="sr-publish-hint"></div>' +
                  '</div>' +
                '</div>' +
                '<div class="sr-tracks-title">ТРЕКИ</div>' +
                '<div class="sr-tracks" id="sr-tracks"></div>' +
              '</div>' +
              '<div class="sr-foot">' +
                '<div class="sr-status" id="sr-status"></div>' +
                '<button type="button" class="pp-sched-btn" id="sr-cancel">Отмена</button>' +
                '<button type="button" class="pp-sched-btn pp-sched-btn-primary" id="sr-save">Сохранить</button>' +
              '</div>' +
            '</div>';
        document.body.appendChild(overlay);

        $('sr-edit-close').addEventListener('click', closeEditor);
        $('sr-cancel').addEventListener('click', closeEditor);
        overlay.addEventListener('mousedown', (e) => { if (e.target === overlay && !_editing?.busy) closeEditor(); });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && $('sr-edit-overlay').classList.contains('open') && !_editing?.busy) closeEditor();
        });
        $('sr-save').addEventListener('click', saveEditor);
        $('sr-publish-at').addEventListener('input', updateEditorHint);
        $('sr-publish-at').addEventListener('change', updateEditorHint);
        $('sr-album-cover').addEventListener('click', () => pickImage((file, url) => {
            _editing.albumCoverFile = file;
            setCover($('sr-album-cover'), url);
            $('sr-album-cover').classList.add('has-image');
        }));
    }

    // Выбор картинки: системный диалог → (по возможности) окно кадрирования
    function pickImage(done) {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.addEventListener('change', async () => {
            let file = input.files[0];
            if (!file) return;
            try {
                if (typeof openCropModal === 'function') file = await openCropModal(file);
            } catch (e) { return; } // кадрирование отменено
            done(file, URL.createObjectURL(file));
        });
        input.click();
    }

    function openEditor(item) {
        ensureEditorDom();
        _editing = {
            item,
            busy: false,
            albumCoverFile: null,
            tracks: item.tracks.map(t => ({
                id: t.id, title: t.title, origTitle: t.title, audioFile: null, coverFile: null, removed: false, coverUrl: t.cover
            })),
        };
        const single = item.tracks.length === 1;

        $('sr-album-title').value = item.title;
        $('sr-album-title-label').textContent = single ? 'Название' : 'Название релиза';
        setCover($('sr-album-cover'), item.cover);
        $('sr-album-cover').classList.toggle('has-image', !!item.cover);

        const input = $('sr-publish-at');
        input.min = toLocalInput(new Date(Date.now() + 60 * 1000));
        input.max = toLocalInput(new Date(Date.now() + 365 * 24 * 3600 * 1000));
        input.value = toLocalInput(new Date(item.publish_at));
        _editing.origPublishValue = input.value;
        updateEditorHint();

        renderEditorTracks();
        $('sr-status').textContent = '';
        $('sr-save').disabled = false;
        $('sr-save').textContent = 'Сохранить';
        $('sr-edit-overlay').classList.add('open');
        document.body.classList.add('sr-modal-open');
    }

    function closeEditor() {
        const o = $('sr-edit-overlay');
        if (o) o.classList.remove('open');
        document.body.classList.remove('sr-modal-open');
        _editing = null;
    }

    function updateEditorHint() {
        const hint = $('sr-publish-hint');
        const input = $('sr-publish-at');
        if (!hint || !input) return;
        hint.classList.remove('error');
        if (!input.value) { hint.textContent = 'Укажите дату и время'; hint.classList.add('error'); return; }
        const when = new Date(input.value);
        const lead = when.getTime() - Date.now();
        if (isNaN(when)) { hint.textContent = ''; return; }
        if (lead < 60 * 1000) { hint.textContent = 'Время должно быть в будущем (минимум через минуту)'; hint.classList.add('error'); }
        else if (lead > 365 * 24 * 3600 * 1000) { hint.textContent = 'Не позже чем через год'; hint.classList.add('error'); }
        else hint.textContent = 'Релиз выйдет ' + fmtDate(when) + ' · ' + countdown(when.toISOString());
    }

    function renderEditorTracks() {
        const wrap = $('sr-tracks');
        wrap.innerHTML = '';
        const single = _editing.tracks.length === 1;
        const alive = _editing.tracks.filter(t => !t.removed).length;

        // Для сингла название трека = названию релиза, отдельное поле не нужно
        wrap.parentElement.querySelector('.sr-tracks-title').textContent = single ? 'ФАЙЛ' : 'ТРЕКИ';

        _editing.tracks.forEach((t, idx) => {
            const row = el('div', 'sr-track' + (t.removed ? ' removed' : ''));

            const cover = el('div', 'sr-track-cover');
            setCover(cover, t.coverUrl);
            cover.title = 'Сменить обложку трека';
            cover.addEventListener('click', () => {
                if (t.removed) return;
                pickImage((file, url) => { t.coverFile = file; t.coverUrl = url; setCover(cover, url); });
            });

            const main = el('div', 'sr-track-main');
            if (!single) {
                const title = el('input', 'sr-input');
                title.type = 'text';
                title.maxLength = 200;
                title.value = t.title;
                title.disabled = t.removed;
                title.placeholder = 'Название трека';
                title.addEventListener('input', () => { t.title = title.value; });
                main.appendChild(title);
            }

            const fileRow = el('div', 'sr-file-row');
            const fileName = el('span', 'sr-file-name', t.audioFile ? t.audioFile.name : 'Текущий файл сохранён');
            if (t.audioFile) fileName.classList.add('changed');
            const fileBtn = el('button', 'sr-file-btn', 'Заменить файл');
            fileBtn.type = 'button';
            fileBtn.disabled = t.removed;
            fileBtn.addEventListener('click', () => {
                const inp = document.createElement('input');
                inp.type = 'file';
                inp.accept = 'audio/*';
                inp.addEventListener('change', () => {
                    if (!inp.files[0]) return;
                    t.audioFile = inp.files[0];
                    fileName.textContent = t.audioFile.name;
                    fileName.classList.add('changed');
                });
                inp.click();
            });
            fileRow.append(fileName, fileBtn);
            main.appendChild(fileRow);

            row.append(cover, main);

            if (!single) {
                const rm = el('button', 'sr-track-remove', t.removed ? 'Вернуть' : 'Убрать');
                rm.type = 'button';
                rm.title = t.removed ? 'Вернуть трек' : 'Убрать трек из релиза';
                if (!t.removed && alive <= 1) { rm.disabled = true; rm.title = 'В релизе должен остаться хотя бы один трек'; }
                rm.addEventListener('click', () => { t.removed = !t.removed; renderEditorTracks(); });
                row.appendChild(rm);
            }
            wrap.appendChild(row);
        });
    }

    function extOf(file) {
        const e = (file.name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        return e || 'bin';
    }
    function rnd() { return Date.now() + '_' + Math.random().toString(36).substr(2, 5); }

    async function upload(file, path) {
        const r = await uploadFile(file, path);
        return (r && r.path) || path; // сервер мог сконвертировать в mp3 и вернуть другой путь
    }

    async function saveEditor() {
        if (!_editing || _editing.busy) return;
        const u = me();
        if (!u) return;

        const item = _editing.item;
        const single = _editing.tracks.length === 1;
        const status = $('sr-status');
        const saveBtn = $('sr-save');

        // ── Проверка ──
        const title = $('sr-album-title').value.trim();
        if (!title) { status.textContent = 'Введите название'; return; }
        const atInput = $('sr-publish-at').value;
        if (!atInput) { status.textContent = 'Укажите дату и время выхода'; return; }
        const when = new Date(atInput);
        const lead = when.getTime() - Date.now();
        const timeChanged = atInput !== _editing.origPublishValue;
        // Если время не меняли и оно ещё в будущем — отправляем как было, иначе проверяем строго
        if (timeChanged && lead < 60 * 1000) { status.textContent = 'Время выхода должно быть в будущем (минимум через минуту)'; return; }
        if (lead > 365 * 24 * 3600 * 1000) { status.textContent = 'Дата выхода не может быть позже чем через год'; return; }
        if (!timeChanged && lead < 35 * 1000) { status.textContent = 'Время выхода почти наступило — измените его или опубликуйте релиз сейчас'; return; }
        for (const t of _editing.tracks) {
            if (!t.removed && !single && !t.title.trim()) { status.textContent = 'У каждого трека должно быть название'; return; }
        }

        _editing.busy = true;
        saveBtn.disabled = true;
        saveBtn.textContent = 'Сохраняем…';

        try {
            const payload = { user_id: u.id, album_id: item.id, tracks: [], remove_track_ids: [] };

            if (title !== item.title) payload.title = title;
            if (timeChanged) payload.publish_at = when.toISOString();

            if (_editing.albumCoverFile) {
                status.textContent = 'Загружаем обложку…';
                payload.cover = await upload(_editing.albumCoverFile, 'images/arts/album_' + rnd() + '.' + extOf(_editing.albumCoverFile));
            }

            for (const t of _editing.tracks) {
                if (t.removed) { payload.remove_track_ids.push(t.id); continue; }
                const edit = { id: t.id };
                const newTitle = single ? title : t.title.trim();
                if (newTitle !== t.origTitle) edit.title = newTitle;
                if (t.coverFile) {
                    status.textContent = 'Загружаем обложку трека…';
                    edit.cover = await upload(t.coverFile, 'images/arts/t_' + rnd() + '.' + extOf(t.coverFile));
                }
                if (t.audioFile) {
                    status.textContent = 'Загружаем «' + t.audioFile.name + '»…';
                    edit.audio = await upload(t.audioFile, 'music/mp3/track_' + rnd() + '.' + extOf(t.audioFile));
                }
                if (Object.keys(edit).length > 1) payload.tracks.push(edit);
            }

            const nothing = !payload.title && !payload.cover && !payload.publish_at &&
                !payload.tracks.length && !payload.remove_track_ids.length;
            if (nothing) { closeEditor(); return; }

            status.textContent = 'Сохраняем изменения…';
            const res = await fetch(API + 'update_scheduled.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!data.success) throw new Error(data.error || 'Не удалось сохранить');

            _items = _items.map(i => i.id === item.id ? data.data : i)
                .sort((a, b) => new Date(a.publish_at) - new Date(b.publish_at));
            closeEditor();
            renderScheduledGrid();
            if (typeof renderScheduledReleases === 'function') renderScheduledReleases(); // список в окне загрузки
            notify('Изменения сохранены', '«' + data.data.title + '» обновлён');
        } catch (e) {
            if (_editing) {
                _editing.busy = false;
                status.textContent = 'Ошибка: ' + e.message;
                saveBtn.disabled = false;
                saveBtn.textContent = 'Сохранить';
            }
        }
    }

    window.loadProfileScheduled = loadProfileScheduled;
})();

/* ============================================================================
   Section: release deletion
   ============================================================================ */

/**
 * delete-release.js — удаление релиза администратором со страницы релиза.
 *
 * Кнопка #adp-delete-btn видна только администратору. По клику открывается окно:
 * нужно ввести название релиза и отправить форму. Только после этого уходит запрос
 * на api/delete_release.php (сервер повторно проверяет роль и название).
 */
(function () {
    'use strict';

    let overlay = null;
    let current = null;     // { id, title, trackCount }
    let submitting = false;

    function notify(title, text, type) {
        if (typeof showPlayNotification === 'function') showPlayNotification(title, text, type || 'success');
    }

    function adminNow() {
        return typeof isAdmin === 'function' && isAdmin();
    }

    // ── Видимость кнопки ────────────────────────────────────
    function updateDeleteButton() {
        const btn = document.getElementById('adp-delete-btn');
        if (btn) btn.style.display = adminNow() ? '' : 'none';
    }

    // ── Окно подтверждения ──────────────────────────────────
    function buildOverlay() {
        const el = document.createElement('div');
        el.className = 'dr-overlay';
        el.id = 'dr-overlay';
        el.innerHTML =
            '<form class="dr-dialog" id="dr-form" autocomplete="off" role="dialog" aria-modal="true" aria-labelledby="dr-title">' +
                '<div class="dr-head">' +
                    '<span id="dr-title">УДАЛЕНИЕ РЕЛИЗА</span>' +
                    '<button type="button" class="dr-close" id="dr-close" aria-label="Закрыть">&times;</button>' +
                '</div>' +
                '<div class="dr-body">' +
                    '<p class="dr-warn">Релиз <b class="dr-name" id="dr-name"></b> будет удалён навсегда ' +
                    'вместе со всеми треками (<span id="dr-count"></span>), оценками, избранным и записями в плейлистах. ' +
                    'Это действие нельзя отменить.</p>' +
                    '<label class="dr-label" for="dr-input">Чтобы подтвердить, введите название релиза:</label>' +
                    '<input class="dr-input" id="dr-input" type="text" spellcheck="false" autocapitalize="off" autocorrect="off">' +
                    '<div class="dr-hint" id="dr-hint"></div>' +
                '</div>' +
                '<div class="dr-foot">' +
                    '<button type="button" class="dr-btn" id="dr-cancel">Отмена</button>' +
                    '<button type="submit" class="dr-btn dr-btn--danger" id="dr-submit" disabled>Удалить релиз</button>' +
                '</div>' +
            '</form>';
        document.body.appendChild(el);

        el.addEventListener('mousedown', e => { if (e.target === el) closeDialog(); });
        el.querySelector('#dr-close').addEventListener('click', closeDialog);
        el.querySelector('#dr-cancel').addEventListener('click', closeDialog);
        el.querySelector('#dr-input').addEventListener('input', syncSubmitState);
        el.querySelector('#dr-form').addEventListener('submit', onSubmit);
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape' && overlay && overlay.classList.contains('open')) closeDialog();
        });
        return el;
    }

    function matches() {
        const input = document.getElementById('dr-input');
        return !!current && !!input && input.value.trim() === String(current.title).trim();
    }

    function syncSubmitState() {
        const submit = document.getElementById('dr-submit');
        const hint = document.getElementById('dr-hint');
        const typed = document.getElementById('dr-input').value.trim();
        if (submit) submit.disabled = submitting || !matches();
        if (hint) {
            hint.classList.remove('error');
            hint.textContent = (typed && !matches()) ? 'Название пока не совпадает' : '';
        }
    }

    function openDeleteReleaseDialog() {
        if (!adminNow()) {
            if (typeof showNoPermissionToast === 'function') showNoPermissionToast('удалять релизы');
            return;
        }
        const albumId = sessionStorage.getItem('lastAlbumId');
        const album = (typeof albumsData !== 'undefined' && albumsData) ? albumsData[albumId] : null;
        if (!album) return;

        current = {
            id: parseInt(albumId, 10),
            title: String(album.title ?? ''),
            trackCount: album.tracks ? album.tracks.length : 0
        };

        if (!overlay) overlay = buildOverlay();
        overlay.querySelector('#dr-name').textContent = '«' + current.title + '»';
        const n = current.trackCount;
        overlay.querySelector('#dr-count').textContent =
            n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'трек'
                : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) ? 'трека' : 'треков');
        const input = overlay.querySelector('#dr-input');
        input.value = '';
        input.disabled = false;
        overlay.querySelector('#dr-hint').textContent = '';
        submitting = false;
        syncSubmitState();

        overlay.classList.add('open');
        setTimeout(() => input.focus(), 50);
    }

    function closeDialog() {
        if (submitting) return;
        if (overlay) overlay.classList.remove('open');
    }

    // ── Отправка формы ──────────────────────────────────────
    async function onSubmit(e) {
        e.preventDefault();
        if (submitting || !current || !matches()) return;

        const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
        if (!user || !adminNow()) return;

        const submit = document.getElementById('dr-submit');
        const input = document.getElementById('dr-input');
        const hint = document.getElementById('dr-hint');
        submitting = true;
        submit.disabled = true;
        input.disabled = true;
        submit.textContent = 'Удаляем…';
        hint.classList.remove('error');
        hint.textContent = '';

        const { id, title } = current;
        try {
            const res = await fetch('api/delete_release.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: user.id, album_id: id, confirm_title: input.value.trim() })
            });
            const data = await res.json();
            if (!data.success) throw new Error(data.error || 'Не удалось удалить релиз');

            submitting = false;
            overlay.classList.remove('open');
            submit.textContent = 'Удалить релиз';
            await afterDeleted(id, title);
        } catch (err) {
            submitting = false;
            submit.textContent = 'Удалить релиз';
            input.disabled = false;
            syncSubmitState();
            hint.classList.add('error');
            hint.textContent = err.message || 'Ошибка при удалении';
        }
    }

    async function afterDeleted(albumId, title) {
        // Если сейчас играет трек удалённого релиза — останавливаем
        try {
            if (typeof currentTrackData !== 'undefined' && currentTrackData &&
                String(currentTrackData.albumId) === String(albumId) &&
                typeof audioPlayer !== 'undefined') {
                audioPlayer.pause();
            }
        } catch (_) { /* не критично */ }

        sessionStorage.removeItem('lastAlbumId');
        if (typeof closeAlbumDetail === 'function') closeAlbumDetail();
        if (typeof loadAlbumsData === 'function') await loadAlbumsData();
        if (typeof EventBus !== 'undefined' && EventBus.emit) EventBus.emit('release:deleted', { albumId });
        notify('Релиз удалён', '«' + title + '» удалён навсегда');
    }

    window.openDeleteReleaseDialog = openDeleteReleaseDialog;
    window.updateDeleteReleaseButton = updateDeleteButton;

    document.addEventListener('DOMContentLoaded', () => {
        const btn = document.getElementById('adp-delete-btn');
        if (btn) btn.addEventListener('click', openDeleteReleaseDialog);
        updateDeleteButton();
    });
})();

/* ============================================================================
   Section: track and album uploads
   ============================================================================ */

function addAnotherTrack() {
    document.getElementById("addAlbum").style.display = '';
    // Switch tab UI to album mode
    umSwitchMode && umSwitchMode('album');
    trackCount++;

    const newForm = createTrackUploadForm(trackCount);
    document.getElementById('additional-tracks').appendChild(newForm);
    TagsEditor.init(newForm);

    // Сохраняем после добавления
    saveUploadFormData();
}

async function uploadTracks() {
    // Проверка роли
    if (typeof canUploadTracks === 'function' && !canUploadTracks()) {
        if (typeof showNoPermissionToast === 'function') showNoPermissionToast('загружать треки');
        return;
    }

    const uploadBtn = document.getElementById('upload-tracks-btn');
    const statusEl  = document.getElementById('upload-status');
    if (uploadBtn.disabled) return; // уже идёт загрузка или определяются теги

    window.__uploadInFlight = true;
    try {
        getPublishAtISO(); // бросит понятную ошибку, если время публикации указано неверно
        uploadBtn.disabled = true;
        statusEl.textContent = 'Preparing files...';

        const forms = document.querySelectorAll('.track-upload-form');
        if (forms.length === 0) throw new Error('Add at least one track');

        const albumCoverInput = document.getElementById('album-cover');
        const albumCoverFile  = albumCoverInput._croppedFile || albumCoverInput.files[0];
        const artist = getCurrentUser().username;
        const releaseTheme = ReleaseThemes.selected();
        if (releaseTheme) {
            const access = await ShopManager.releaseThemeAction('release_access', releaseTheme);
            if (!access.success) throw new Error('Подтвердите вход или выберите доступную тему релиза');
        }

        const tracksRaw = [];

        for (const form of forms) {
            const title     = form.querySelector('.track-title').value;
            const audioFile = form.querySelector('.track-audio').files[0];
            const coverInput = form.querySelector('.track-cover');
            const coverFile  = coverInput._croppedFile || coverInput.files[0];

            if (!title || !audioFile) continue;

            // Если для этого трека прямо сейчас идёт определение тегов — дожидаемся, чтобы они попали в релиз
            await TagsEditor.whenIdle(form);

            // Аудио грузится один раз: если его уже загрузили кнопкой «Определить теги», берём готовый путь
            statusEl.textContent = `Uploading "${title}"...`;
            const audioPath = await TagsEditor.ensureUploaded(form);

            tracksRaw.push({ form, title, artist, audioPath, coverFile });
        }

        if (tracksRaw.length === 0) throw new Error('No valid tracks to upload');

        // Теги берутся из редактора как есть: если их не определяли — трек уйдёт без авто-тегов
        await _saveTracksToDb({
            releaseTheme, tracksRaw,
            albumTitle: document.getElementById('album-title').value.trim(),
            albumCoverFile,
            artist,
        }, uploadBtn, statusEl);

    } catch (e) {
        statusEl.textContent = 'Error: ' + e.message;
        uploadBtn.disabled   = false;
    } finally {
        window.__uploadInFlight = false;
        // Если пока шла загрузка, у какого-то трека запустили определение тегов — кнопка снова блокируется
        if (typeof TagsEditor !== 'undefined') TagsEditor.syncUploadButton();
    }
}

async function _saveTracksToDb(pending, uploadBtn, statusEl) {
    try {
        uploadBtn.disabled    = true;
        statusEl.textContent  = 'Saving to database...';

        const { tracksRaw, artist } = pending;
        let { albumTitle } = pending;
        const publishAt = getPublishAtISO(); // null = сразу, иначе ISO-время выхода (UTC)

        // Обложку могли сменить уже после анализа, пока пользователь проверял теги,
        // поэтому берём актуальный файл из полей, а запомненный — только как запасной
        const _currentCover = (input, fallback) =>
            (input && (input._croppedFile || input.files[0])) || fallback;
        const albumCoverFile = _currentCover(document.getElementById('album-cover'), pending.albumCoverFile);
        const tracksDataForDB = [];

        // Порядок треков в альбоме (новые треки + добавленные синглы)
        const singleAlbumIds = getSelectedSingleAlbumIds();
        const positions = _umComputePositions(tracksRaw, singleAlbumIds);

        for (const { form, title, audioPath, coverFile: analyzedCoverFile } of tracksRaw) {
            const coverFile = _currentCover(form.querySelector('.track-cover'), analyzedCoverFile);
            // Берём теги из редактора — пользователь уже поправил их
            const tags = TagsEditor.getTagsString(form);

            // Загружаем обложку трека если есть
            let finalTrackCoverPath = null;
            if (coverFile) {
                const ext = coverFile.name.split('.').pop();
                finalTrackCoverPath = `images/arts/t_${Date.now()}_${Math.random().toString(36).substr(2, 5)}.${ext}`;
                await uploadFile(coverFile, finalTrackCoverPath);
            }

            const featUserIds = typeof getFeatUserIds === 'function' ? getFeatUserIds(form) : [];

            tracksDataForDB.push({
                title, artist,
                audio: audioPath,
                cover: finalTrackCoverPath,
                tags,
                feat_user_ids: featUserIds,
                track_number: positions.forms[form.id] || null,
                rawCoverFile: coverFile,
            });
        }

        if (!albumTitle) albumTitle = tracksDataForDB[0].title;

        let albumCoverPath;
        if (albumCoverFile) {
            const ext = albumCoverFile.name.split('.').pop();
            albumCoverPath = `images/arts/album_${Date.now()}.${ext}`;
            await uploadFile(albumCoverFile, albumCoverPath);
        } else if (tracksDataForDB[0].cover) {
            albumCoverPath = tracksDataForDB[0].cover;
        } else {
            albumCoverPath = 'images/logo.png';
        }

        tracksDataForDB.forEach(track => {
            if (!track.cover) track.cover = albumCoverPath;
            delete track.rawCoverFile;
        });

        const result = await saveAlbumToDB(
            { title: albumTitle, artist, release_theme: pending.releaseTheme, cover: albumCoverPath, track_count: tracksDataForDB.length + singleAlbumIds.length, publish_at: publishAt },
            tracksDataForDB,
            singleAlbumIds,
            positions.singles
        );

        if (result.success) {
            statusEl.textContent = publishAt
                ? `Scheduled! "${albumTitle}" will be published on ${formatScheduledDate(publishAt)}.`
                : `Success! "${albumTitle}" uploaded.`;
            resetUploadForm();
            closeUploadModal();
            if (publishAt && typeof showPlayNotification === 'function') {
                showPlayNotification('Релиз запланирован', `«${albumTitle}» выйдет ${formatScheduledDate(publishAt)}`);
            }
            EventBus.emit(EventBus.EVENTS.TRACK_UPLOADED, { albumTitle });
        } else {
            throw new Error(result.error);
        }

    } catch (e) {
        statusEl.textContent  = 'Error: ' + e.message;
        uploadBtn.disabled    = false;
    }
}
// Сбрасывает превью картинки (обложка альбома/трека) к пустому плейсхолдеру
function _resetCoverPreview(preview) {
    if (!preview) return;
    preview.style.backgroundImage = '';
    preview.style.backgroundPosition = '';
    preview.style.backgroundSize = '';
    preview.classList.remove('has-image', 'cropped-result');
    // Возвращаем обычный обработчик клика. Нельзя ставить null: onclick — это и есть inline-обработчик
    // из разметки, и после обнуления клик по превью переставал открывать выбор файла.
    preview.onclick = () => {
        // у обложки трека input внутри превью, у обложки альбома — соседний элемент
        const input = preview.querySelector('input[type="file"]')
            || preview.parentElement?.querySelector('input[type="file"]');
        if (input) input.click();
    };
    preview.querySelectorAll('svg, span').forEach(el => { el.style.display = ''; });
}

function resetUploadForm() {
    ReleaseThemes.uploadPicker();
    document.getElementById('album-title').value = '';
    const albumCoverInput = document.getElementById('album-cover');
    albumCoverInput.value = '';
    delete albumCoverInput._croppedFile;
    albumCoverInput.onclick = () => document.getElementById('album-cover').click();
    _resetCoverPreview(document.getElementById('album-cover-preview'));

    const forms = document.querySelectorAll('.track-upload-form');
    forms.forEach(form => {
        form.querySelector('.track-title').value = '';

        const coverInput = form.querySelector('.track-cover');
        coverInput.value = '';
        delete coverInput._croppedFile;
        _resetCoverPreview(form.querySelector('.track-cover-preview'));

        form.querySelector('.track-audio').value = '';

        // Сбрасываем аудио-карточку и dropzone обратно к исходному виду
        if (typeof umDisposeAllPreviews === 'function') umDisposeAllPreviews();
        const audioCard = form.querySelector('[id^="um-audio-card-"]');
        if (audioCard) { audioCard.style.display = 'none'; audioCard.innerHTML = ''; }
        const dropzone = form.querySelector('.um-audio-dropzone');
        if (dropzone) dropzone.style.display = '';

        // Сбрасываем теги
        if (typeof TagsEditor !== 'undefined') TagsEditor.reset(form);

        // Сбрасываем соавторов (фитов)
        if (typeof resetFeatPicker === 'function') resetFeatPicker(form);

        // Удаляем уведомления о восстановлении
        form.querySelectorAll('.file-restore-notice').forEach(notice => notice.remove());

    });

    document.getElementById('additional-tracks').innerHTML = '';
    trackCount = 1;

    // Публикация — снова «Сейчас»
    if (typeof resetPublishSchedule === 'function') resetPublishSchedule();

    // Снимаем выбор вышедших синглов
    document.querySelectorAll('#um-singles-list input[type="checkbox"]').forEach(cb => { cb.checked = false; });
    _umOrderKeys = [];
    _umUpdateSinglesCount();

    // Скрываем секцию альбома
    document.getElementById("addAlbum").style.display = 'none';

    const uploadBtn = document.getElementById('upload-tracks-btn');
    if (uploadBtn) uploadBtn.disabled = false;
    const statusEl = document.getElementById('upload-status');
    if (statusEl) statusEl.textContent = '';

    // Очищаем сохраненные данные
    clearSavedFormData();
}
async function uploadVideo() {
    const title = document.getElementById('video-title').value;
    const description = document.getElementById('video-description').value;
    const thumbnailInput = document.getElementById('video-thumbnail');
    const thumbnailFile = thumbnailInput._croppedFile || thumbnailInput.files[0];
    const videoFile = document.getElementById('video-file').files[0];

    // Валидация
    if (!title || !thumbnailFile || !videoFile) {
        showPlayNotification('Заполните поля', 'Заполните все обязательные поля', 'warning');
        return;
    }

    if (videoFile.size > 100 * 1024 * 1024) {
        showPlayNotification('Файл слишком большой', 'Максимальный размер видео — 100 МБ', 'warning');
        return;
    }

    const uploadBtn = document.getElementById('upload-video-btn');
    const statusEl = document.getElementById('video-upload-status');

    try {
        uploadBtn.disabled = true;
        statusEl.textContent = 'Uploading video...';

        // 1. Загружаем превью
        const thumbnailExt = thumbnailFile.name.split('.').pop();
        const thumbnailPath = `images/videos/thumb_${Date.now()}.${thumbnailExt}`;
        await uploadFile(thumbnailFile, thumbnailPath);

        // 2. Загружаем видео
        const videoExt = videoFile.name.split('.').pop();
        const videoPath = `videos/video_${Date.now()}.${videoExt}`;
        await uploadFile(videoFile, videoPath);

        // 3. Отправляем данные в БД через API
        const result = await apiUploadVideo({
            title: title,
            description: description,
            thumbnail: thumbnailPath,
            video_url: videoPath,
            author: currentUser.username
        });

        // 4. Обрабатываем результат
        statusEl.textContent = 'Video uploaded successfully!';
        resetVideoUploadForm();
        closeVideoUploadModal();
        EventBus.emit(EventBus.EVENTS.VIDEO_UPLOADED, { title });

    } catch (error) {
        statusEl.textContent = 'Error: ' + error.message;
    } finally {
        uploadBtn.disabled = false;
    }
}

// ===== IMAGE PREVIEW + POSITION EDITOR =====


// showImagePreview и initPreviewDrag перенесены в js/image-cropper.js

// ===== ВЫШЕДШИЕ СИНГЛЫ В АЛЬБОМЕ =====
// Список собственных синглов пользователя (релизы ровно с одним треком),
// которые можно добавить в загружаемый альбом. При публикации их отдельные релизы удаляются.

function _umCurrentUsername() {
    try {
        if (typeof currentUser !== 'undefined' && currentUser?.username) return currentUser.username;
        if (typeof getCurrentUser === 'function') return getCurrentUser()?.username || '';
    } catch (e) {}
    return '';
}

function getSelectedSingleAlbumIds() {
    // Синглы учитываются только когда открыт режим «Альбом»
    const albumSection = document.getElementById('addAlbum');
    if (!albumSection || albumSection.style.display === 'none') return [];
    return Array.from(document.querySelectorAll('#um-singles-list input[type="checkbox"]:checked'))
        .map(cb => parseInt(cb.value, 10))
        .filter(Boolean);
}

function _umUpdateSinglesCount() {
    if (typeof renderUploadOrderPicker === 'function') renderUploadOrderPicker();
    const el = document.getElementById('um-singles-count');
    if (!el) return;
    const n = document.querySelectorAll('#um-singles-list input[type="checkbox"]:checked').length;
    el.textContent = n ? `Выбрано: ${n}` : '';
}

function renderUploadSinglesPicker() {
    const section = document.getElementById('um-singles-section');
    const list    = document.getElementById('um-singles-list');
    if (!section || !list) return;

    // Запоминаем уже отмеченные, чтобы не терять выбор при перерисовке
    const checked = new Set(Array.from(list.querySelectorAll('input:checked')).map(cb => cb.value));

    const editing = window.ReleaseTracks?.activeAlbum;
    const me = (editing?.artist || _umCurrentUsername()).trim().toLowerCase();
    const singles = (me && typeof albumsData === 'object' && albumsData)
        ? Object.values(albumsData).filter(a =>
            a && a.artist && String(a.artist).trim().toLowerCase() === me &&
            (!editing || (a.id != editing.id && a.artist === editing.artist && a.tracks?.[0]?.artist === editing.artist)) &&
            Array.isArray(a.tracks) && a.tracks.length === 1)
        : [];

    singles.sort((a, b) => String(b.release_date || '').localeCompare(String(a.release_date || '')) || (b.id - a.id));

    list.innerHTML = '';
    if (!singles.length) {
        section.style.display = 'none';
        _umUpdateSinglesCount();
        return;
    }

    singles.forEach(a => {
        const label = document.createElement('label');
        label.className = 'um-single-item';
        MusicAwards.mark(label, 'album', a.id);
        ReleaseThemes.mark(label, a.id);

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = String(a.id);
        cb.dataset.title = a.tracks[0].title || a.title || '';
        cb.checked = checked.has(String(a.id));
        cb.addEventListener('change', _umUpdateSinglesCount);

        const cover = document.createElement('span');
        cover.className = 'um-single-cover';
        const coverUrl = a.cover || (a.tracks[0] && a.tracks[0].cover) || '';
        if (coverUrl) cover.style.backgroundImage = 'url("' + String(coverUrl).replace(/"/g, '%22') + '")';

        const info = document.createElement('span');
        info.className = 'um-single-info';
        const title = document.createElement('span');
        title.className = 'um-single-title';
        title.textContent = a.tracks[0].title || a.title;
        const date = document.createElement('span');
        date.className = 'um-single-date';
        date.textContent = a.release_date ? String(a.release_date).slice(0, 10) : '';
        info.appendChild(title);
        info.appendChild(date);

        const mark = document.createElement('span');
        mark.className = 'um-single-check';
        mark.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';

        label.appendChild(cb);
        label.appendChild(cover);
        label.appendChild(info);
        label.appendChild(mark);
        list.appendChild(label);
    });

    section.style.display = '';
    _umUpdateSinglesCount();
}
window.renderUploadSinglesPicker = renderUploadSinglesPicker;
window.getSelectedSingleAlbumIds = getSelectedSingleAlbumIds;

// ===== ПОРЯДОК ТРЕКОВ В АЛЬБОМЕ =====
// Единый список: новые загружаемые треки ('n:<id формы>') и добавленные синглы ('s:<album_id>').
// Пользователь двигает элементы кнопками ▲▼ или drag&drop — по итогу каждому треку
// записывается номер в альбоме (tracks.track_number).

let _umOrderKeys = [];
let _umDragKey = null;

// Делегированный обработчик работает и для первой статической карточки, и для добавленных треков.
document.addEventListener('click', e => {
    const btn = e.target.closest('.um-track-move-btn');
    if (!btn) return;
    const form = btn.closest('.track-upload-form');
    if (!form) return;
    renderUploadOrderPicker();
    // Стрелки на карточке перемещают её относительно других карточек треков,
    // а не относительно выбранных ранее синглов в общем списке порядка.
    _umMoveTrackCard('n:' + form.id, Number(btn.dataset.delta));
});

function _umOrderItems() {
    const items = (window.ReleaseTracks?.activeAlbum?.tracks || []).map(t => ({
        key: 't:' + t.id, label: t.title, kind: 'existing'
    }));
    document.querySelectorAll('.track-upload-form').forEach((form, i) => {
        const t = (form.querySelector('.track-title')?.value || '').trim();
        // Пустая форма не занимает место при переносе одних синглов.
        if (window.ReleaseTracks?.activeAlbum && !t && !form.querySelector('.track-audio').files.length &&
            !form.querySelector('.track-cover').files.length && !form.querySelector('.feat-enabled-check').checked) return;
        items.push({ key: 'n:' + form.id, label: t || `Трек ${i + 1}`, kind: 'new' });
    });
    document.querySelectorAll('#um-singles-list input[type="checkbox"]:checked').forEach(cb => {
        items.push({ key: 's:' + cb.value, label: cb.dataset.title || 'Сингл', kind: 'single' });
    });
    return items;
}

// Синхронизирует _umOrderKeys с текущими элементами: убирает исчезнувшие, добавляет новые.
// Новые синглы встают перед новыми треками (как раньше: вышедшие релизы идут первыми).
function _umSyncOrderKeys(items) {
    const present = new Set(items.map(i => i.key));
    _umOrderKeys = _umOrderKeys.filter(k => present.has(k));
    items.forEach(it => {
        if (_umOrderKeys.includes(it.key)) return;
        if (it.kind === 'single') {
            const firstNew = _umOrderKeys.findIndex(k => k.startsWith('n:'));
            if (firstNew === -1) _umOrderKeys.push(it.key);
            else _umOrderKeys.splice(firstNew, 0, it.key);
        } else {
            _umOrderKeys.push(it.key);
        }
    });
}

function _umMoveKey(key, delta) {
    const i = _umOrderKeys.indexOf(key);
    const j = i + delta;
    if (i === -1 || j < 0 || j >= _umOrderKeys.length) return;
    [_umOrderKeys[i], _umOrderKeys[j]] = [_umOrderKeys[j], _umOrderKeys[i]];
    renderUploadOrderPicker();
}

// Стрелки на самих карточках меняют порядок только новых загружаемых треков.
// При этом их позиции в общем порядке альбома тоже переставляются.
function _umMoveTrackCard(key, delta) {
    const trackKeys = _umOrderKeys.filter(k => k.startsWith('n:'));
    const i = trackKeys.indexOf(key);
    const j = i + delta;
    if (i === -1 || j < 0 || j >= trackKeys.length) return;

    const otherKey = trackKeys[j];
    const from = _umOrderKeys.indexOf(key);
    const to = _umOrderKeys.indexOf(otherKey);
    if (from === -1 || to === -1) return;
    [_umOrderKeys[from], _umOrderKeys[to]] = [_umOrderKeys[to], _umOrderKeys[from]];
    renderUploadOrderPicker();
}

// Физически переставляет карточки в DOM, чтобы визуальный порядок форм
// совпадал с порядком треков в альбоме. Перемещаются сами узлы, поэтому
// выбранные файлы, поля и уже назначенные обработчики не теряются.
function _umApplyTrackCardOrder() {
    const host = document.getElementById('additional-tracks');
    if (!host) return;

    const formsById = new Map();
    document.querySelectorAll('.track-upload-form').forEach(form => formsById.set('n:' + form.id, form));
    const desired = _umOrderKeys
        .filter(key => key.startsWith('n:'))
        .map(key => formsById.get(key))
        .filter(Boolean);
    if (desired.length < 2) return;

    const current = Array.from(host.querySelectorAll(':scope > .track-upload-form'));
    const alreadyOrdered = current.length === desired.length && current.every((form, i) => form === desired[i]);
    if (alreadyOrdered) return;

    // Переносим все карточки в общий контейнер и выставляем нужный порядок.
    // Первоначальная первая карточка также попадёт сюда при первой перестановке.
    desired.forEach((form, index) => {
        host.appendChild(form);
        const label = form.querySelector('.um-track-num-label > span');
        if (label) label.textContent = `Трек ${index + 1}`;
    });
}

function _umDropBefore(dragKey, targetKey) {
    if (!dragKey || dragKey === targetKey) return;
    const from = _umOrderKeys.indexOf(dragKey);
    if (from === -1) return;
    _umOrderKeys.splice(from, 1);
    const to = _umOrderKeys.indexOf(targetKey);
    _umOrderKeys.splice(to === -1 ? _umOrderKeys.length : to, 0, dragKey);
    renderUploadOrderPicker();
}

function _umSyncTrackCardControls(albumMode) {
    document.querySelectorAll('.track-upload-form').forEach(form => {
        const controls = form.querySelector('.um-track-move-controls');
        if (!controls) return;
        controls.style.display = albumMode ? 'inline-flex' : 'none';
        const trackKeys = _umOrderKeys.filter(key => key.startsWith('n:'));
        const index = trackKeys.indexOf('n:' + form.id);
        controls.querySelectorAll('.um-track-move-btn').forEach(btn => {
            const target = index + Number(btn.dataset.delta);
            btn.disabled = index < 0 || target < 0 || target >= trackKeys.length;
        });
    });
}

function renderUploadOrderPicker() {
    const section = document.getElementById('um-order-section');
    const list    = document.getElementById('um-order-list');
    if (!section || !list) return;

    const albumSection = document.getElementById('addAlbum');
    const albumMode = albumSection && albumSection.style.display !== 'none';
    const items = _umOrderItems();
    _umSyncOrderKeys(items);
    _umApplyTrackCardOrder();
    _umSyncTrackCardControls(albumMode);

    // Выбирать порядок есть смысл только в альбоме минимум из двух треков
    if (!albumMode || items.length < 2) {
        section.style.display = 'none';
        list.innerHTML = '';
        return;
    }

    const byKey = Object.fromEntries(items.map(i => [i.key, i]));
    list.innerHTML = '';

    _umOrderKeys.forEach((key, idx) => {
        const it = byKey[key];
        if (!it) return;

        const row = document.createElement('div');
        row.className = 'um-order-item';
        if (it.kind === 'existing') MusicAwards.mark(row, 'track', it.key.slice(2));
        if (it.kind === 'single') MusicAwards.mark(row, 'album', it.key.slice(2));
        if (it.kind === 'single') ReleaseThemes.mark(row, it.key.slice(2));
        row.draggable = true;
        row.dataset.key = key;

        const num = document.createElement('span');
        num.className = 'um-order-num';
        num.textContent = String(idx + 1);

        const title = document.createElement('span');
        title.className = 'um-order-title';
        title.textContent = it.label;

        const badge = document.createElement('span');
        badge.className = 'um-order-badge' + (it.kind === 'single' ? ' um-order-badge--single' : '');
        badge.textContent = it.kind === 'existing' ? 'в релизе' : it.kind === 'single' ? 'вышел' : 'новый';

        const mkBtn = (txt, label, delta, disabled) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'um-order-btn';
            b.textContent = txt;
            b.title = label;
            b.disabled = disabled;
            b.addEventListener('click', () => _umMoveKey(key, delta));
            return b;
        };

        row.appendChild(num);
        row.appendChild(title);
        row.appendChild(badge);
        row.appendChild(mkBtn('▲', 'Выше', -1, idx === 0));
        row.appendChild(mkBtn('▼', 'Ниже', 1, idx === _umOrderKeys.length - 1));

        row.addEventListener('dragstart', e => {
            _umDragKey = key;
            row.classList.add('dragging');
            try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', key); } catch (err) {}
        });
        row.addEventListener('dragend', () => {
            _umDragKey = null;
            row.classList.remove('dragging');
            list.querySelectorAll('.drag-over').forEach(r => r.classList.remove('drag-over'));
        });
        row.addEventListener('dragover', e => {
            e.preventDefault();
            if (_umDragKey && _umDragKey !== key) row.classList.add('drag-over');
        });
        row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
        row.addEventListener('drop', e => {
            e.preventDefault();
            row.classList.remove('drag-over');
            _umDropBefore(_umDragKey, key);
        });

        list.appendChild(row);
    });

    section.style.display = '';
    _umSyncTrackCardControls(albumMode);
}

// Итоговые номера: { forms: {formId: позиция}, singles: {album_id: позиция} }.
// Учитываются только реально загружаемые треки и выбранные синглы; без порядка (<2 треков) — пусто.
function _umComputePositions(tracksRaw, singleAlbumIds) {
    const res = { forms: {}, singles: {} };
    const formIds = new Set(tracksRaw.map(t => t.form.id));
    const singleSet = new Set(singleAlbumIds.map(String));
    if (formIds.size + singleSet.size < 2) return res;

    const items = _umOrderItems();
    _umSyncOrderKeys(items);

    let pos = 0;
    _umOrderKeys.forEach(key => {
        if (key.startsWith('n:')) {
            const id = key.slice(2);
            if (formIds.has(id)) res.forms[id] = ++pos;
        } else if (key.startsWith('s:')) {
            const id = key.slice(2);
            if (singleSet.has(id)) res.singles[id] = ++pos;
        }
    });
    return res;
}

window.renderUploadOrderPicker = renderUploadOrderPicker;

// Перерисовка порядка при вводе названия, добавлении/удалении треков
document.addEventListener('input', e => {
    if (e.target && e.target.matches && e.target.matches('.track-upload-form .track-title')) renderUploadOrderPicker();
});
(function _umWatchTracks() {
    const attach = () => {
        const box = document.getElementById('additional-tracks');
        if (!box) return;
        new MutationObserver(() => renderUploadOrderPicker()).observe(box, { childList: true });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attach);
    else attach();
})();
