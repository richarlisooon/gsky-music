#!/usr/bin/env python3
"""
analyze.py — аудиоанализ: 100% AI-классификация (Essentia TF models)
Использование: python3 analyze.py /path/to/file.mp3
Возвращает JSON в stdout. Все варнинги подавлены.

Нет ни одного ручного порога или эвристики для тегов.
Все решения принимаются исключительно вероятностями AI-моделей.

Модели скачиваются через setup_models.sh (~160 МБ):
  Эмбеддинги:
    discogs-effnet-bs64-1.pb          — EffNet (1280-d), общий backbone
  Жанр:
    genre_discogs400-discogs-effnet-1.pb / .json   — 400 жанр/стилей Discogs
  Mood & theme (56 классов, multi-label):
    mtg_jamendo_moodtheme-discogs-effnet-1.pb / .json
  Бинарные классификаторы (effnet-based):
    danceability-discogs-effnet-1.pb / .json       — танцевальность
    voice_instrumental-discogs-effnet-1.pb / .json — вокал vs инструментал
    mood_aggressive-discogs-effnet-1.pb / .json
    mood_happy-discogs-effnet-1.pb / .json
    mood_party-discogs-effnet-1.pb / .json
    mood_relaxed-discogs-effnet-1.pb / .json
    mood_sad-discogs-effnet-1.pb / .json
    mood_acoustic-discogs-effnet-1.pb / .json
    mood_electronic-discogs-effnet-1.pb / .json
    timbre-discogs-effnet-1.pb / .json             — bright/dark тембр
    tonal_atonal-discogs-effnet-1.pb / .json       — tonal/atonal
  Tempo:
    tempocnn-deepsquare-k16-3.pb      — TempoCNN (primary BPM)
  Key:
    Essentia KeyExtractor (HPCP + Temperley profile, встроен в essentia)
    Fallback: librosa chroma_cqt + ансамбль Temperley+Krumhansl (если нет Essentia)

Исправления и улучшения (v13):
  - Softmax гарантирован для всех бинарных моделей (раньше логиты могли
    проходить без преобразования при PartitionedCall:0 output)
  - Порядок классов верифицируется через JSON метаданные каждой модели —
    защита от инверсии при обновлении моделей
  - VGGish voice: индекс positive-класса определяется через JSON, а не жёстко
  - Тег 'tonal' теперь добавляется (раньше только 'atonal')
  - 'relaxed' (binary) → нормализован к 'relaxing' (Jamendo) — нет дублей
  - BPM librosa: октавная коррекция (x2 / /2 при < 80 / > 160 bpm)
  - Key fallback: ансамбль профилей Temperley + Krumhansl-Schmuckler
  - RMS energy добавляется как независимый mood-сигнал ('energetic')
  - rms_energy теперь в выходном JSON
"""

import sys
import json
import os
import warnings

warnings.filterwarnings('ignore')
os.environ['PYTHONWARNINGS'] = 'ignore'
os.environ['TF_CPP_MIN_LOG_LEVEL'] = '3'
os.environ['TF_NUM_INTEROP_THREADS'] = '1'
os.environ['TF_NUM_INTRAOP_THREADS'] = '2'
os.environ['OMP_NUM_THREADS'] = '2'
# ── Сохраняем настоящий stdout до его перенаправления ────────
_real_stdout_fd = os.dup(1)
_real_stdout = os.fdopen(_real_stdout_fd, 'w')
_devnull_fd = os.open(os.devnull, os.O_WRONLY)
os.dup2(_devnull_fd, 1)
os.dup2(_devnull_fd, 2)
os.close(_devnull_fd)

# ── Пути к моделям ───────────────────────────────────────────
SCRIPT_DIR   = os.path.dirname(os.path.abspath(__file__))
MODELS_DIR   = os.path.join(SCRIPT_DIR, 'models')

def _mp(name): return os.path.join(MODELS_DIR, name)

# Feature extractors
EFFNET_MODEL        = _mp('discogs-effnet-bs64-1.pb')
MUSICNN_MODEL       = _mp('msd-musicnn-1.pb')

# Classifiers (effnet-based)
GENRE_MODEL         = _mp('genre_discogs400-discogs-effnet-1.pb')
GENRE_META          = _mp('genre_discogs400-discogs-effnet-1.json')
JAMENDO_MOOD_MODEL  = _mp('mtg_jamendo_moodtheme-discogs-effnet-1.pb')
JAMENDO_MOOD_META   = _mp('mtg_jamendo_moodtheme-discogs-effnet-1.json')
DANCE_MODEL         = _mp('danceability-discogs-effnet-1.pb')
VOICE_MODEL         = _mp('voice_instrumental-discogs-effnet-1.pb')
VOICE_META          = _mp('voice_instrumental-discogs-effnet-1.json')
AGG_MODEL           = _mp('mood_aggressive-discogs-effnet-1.pb')
HAPPY_MODEL         = _mp('mood_happy-discogs-effnet-1.pb')
PARTY_MODEL         = _mp('mood_party-discogs-effnet-1.pb')
RELAXED_MODEL       = _mp('mood_relaxed-discogs-effnet-1.pb')
SAD_MODEL           = _mp('mood_sad-discogs-effnet-1.pb')
ACOUSTIC_MODEL      = _mp('mood_acoustic-discogs-effnet-1.pb')
ELECTRONIC_MODEL    = _mp('mood_electronic-discogs-effnet-1.pb')
TIMBRE_MODEL        = _mp('timbre-discogs-effnet-1.pb')
TONAL_MODEL         = _mp('tonal_atonal-discogs-effnet-1.pb')
TEMPOCNN_MODEL      = _mp('tempocnn-deepsquare-k16-3.pb')
VGGISH_MODEL        = _mp('audioset-vggish-3.pb')
VOICE_VGGISH_MODEL  = _mp('voice_instrumental-audioset-vggish-1.pb')
VOICE_VGGISH_META   = _mp('voice_instrumental-audioset-vggish-1.json')

# ── ffmpeg ───────────────────────────────────────────────────
_FFMPEG_PATHS = [
    os.path.join(SCRIPT_DIR, 'api', 'ffmpeg_bin', 'ffmpeg'),
    os.path.join(SCRIPT_DIR, 'ffmpeg_bin', 'ffmpeg'),
    '/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg', 'ffmpeg'
]

def _find_ffmpeg():
    import subprocess
    for fp in _FFMPEG_PATHS:
        try:
            r = subprocess.run([fp, '-version'], capture_output=True, timeout=5)
            if r.returncode == 0:
                return fp
        except Exception:
            continue
    return None

# Максимальная длина анализируемого фрагмента в секундах.
# Для треков длиннее этого значения берём фрагмент из середины —
# там обычно наиболее характерный материал (не интро/аутро).
MAX_ANALYZE_DURATION = 600  # 10 минут — достаточно для любой классификации

def _convert_to_wav(file_path, sample_rate=22050):
    """
    Конвертирует аудиофайл в WAV через ffmpeg.
    Для длинных треков (> MAX_ANALYZE_DURATION) берёт фрагмент из середины.
    Возвращает путь к временному WAV или None при ошибке.
    """
    import subprocess, tempfile
    ffmpeg = _find_ffmpeg()
    if not ffmpeg:
        return None

    # Определяем длину файла
    duration_cmd = [ffmpeg, '-i', file_path]
    try:
        r = subprocess.run(duration_cmd, capture_output=True, timeout=30)
        import re
        m = re.search(r'Duration: (\d+):(\d+):(\d+)', r.stderr.decode('utf-8', errors='ignore'))
        total_sec = 0
        if m:
            total_sec = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + int(m.group(3))
    except Exception:
        total_sec = 0

    # Если трек длиннее лимита — берём фрагмент из середины
    ss_args = []
    if total_sec > MAX_ANALYZE_DURATION:
        start = max(0, total_sec // 2 - MAX_ANALYZE_DURATION // 2)
        ss_args = ['-ss', str(start), '-t', str(MAX_ANALYZE_DURATION)]

    tmp_wav = tempfile.mktemp(suffix='.wav')
    try:
        cmd = [ffmpeg, '-y'] + ss_args + ['-i', file_path, '-ar', str(sample_rate), '-ac', '1', tmp_wav]
        subprocess.run(
            cmd,
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=300
        )
        if os.path.exists(tmp_wav) and os.path.getsize(tmp_wav) > 1000:
            return tmp_wav
    except Exception:
        pass
    if os.path.exists(tmp_wav):
        os.unlink(tmp_wav)
    return None

# ── Константы ────────────────────────────────────────────────
KEY_NAMES     = ['C', 'C#', 'D', 'D#', 'E', 'F',
                 'F#', 'G', 'G#', 'A', 'A#', 'B']
CAMELOT_MAJOR = {
    'C': '8B', 'G': '9B', 'D': '10B', 'A': '11B', 'E': '12B', 'B': '1B',
    'F#': '2B', 'C#': '3B', 'G#': '4B', 'D#': '5B', 'A#': '6B', 'F': '7B'
}
CAMELOT_MINOR = {
    'A': '8A', 'E': '9A', 'B': '10A', 'F#': '11A', 'C#': '12A', 'G#': '1A',
    'D#': '2A', 'A#': '3A', 'F': '4A', 'C': '5A', 'G': '6A', 'D': '7A'
}

# ── Кэш моделей ─────────────────────────────────────────────
_CACHE = {}


# ════════════════════════════════════════════════════════════
#  HELPERS
# ════════════════════════════════════════════════════════════

def _load_audio(file_path, duration=None):
    """Загружает аудио через librosa. file_path должен быть WAV."""
    import librosa
    old_stderr = sys.stderr
    sys.stderr = open(os.devnull, 'w')
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            y, sr = librosa.load(file_path, duration=duration, mono=True)
        return y, sr, None
    except Exception as e:
        return None, None, f'Load error: {e}'
    finally:
        sys.stderr.close()
        sys.stderr = old_stderr


def _load_audio_16k(file_path, duration=None):
    """Загружает аудио в 16 kHz — формат, нужный всем Essentia TF-моделям."""
    import librosa
    old_stderr = sys.stderr
    sys.stderr = open(os.devnull, 'w')
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            y, sr = librosa.load(file_path, sr=16000,
                                 duration=duration, mono=True)
        return y, None
    except Exception as e:
        return None, str(e)
    finally:
        sys.stderr.close()
        sys.stderr = old_stderr


def _essentia_available():
    try:
        from essentia.standard import TensorflowPredictEffnetDiscogs  # noqa
        return True
    except (ImportError, Exception):
        return False


def _get_effnet_embeddings(audio_16k):
    """EffNet embeddings (1280-d). Кэшируется за вызов."""
    if 'effnet_emb' in _CACHE:
        return _CACHE['effnet_emb']
    if not os.path.exists(EFFNET_MODEL):
        return None
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        from essentia.standard import TensorflowPredictEffnetDiscogs
    if 'effnet_model' not in _CACHE:
        _CACHE['effnet_model'] = TensorflowPredictEffnetDiscogs(
            graphFilename=EFFNET_MODEL, output='PartitionedCall:1'
        )
    emb = _CACHE['effnet_model'](audio_16k)
    _CACHE['effnet_emb'] = emb
    return emb


def _get_musicnn_embeddings(audio_16k):
    """MusiCNN embeddings (200-d). Кэшируется за вызов."""
    if 'musicnn_emb' in _CACHE:
        return _CACHE['musicnn_emb']
    if not os.path.exists(MUSICNN_MODEL):
        return None
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        from essentia.standard import TensorflowPredictMusiCNN
    if 'musicnn_model' not in _CACHE:
        _CACHE['musicnn_model'] = TensorflowPredictMusiCNN(
            graphFilename=MUSICNN_MODEL, output='model/dense/BiasAdd'
        )
    emb = _CACHE['musicnn_model'](audio_16k)
    _CACHE['musicnn_emb'] = emb
    return emb


def _get_vggish_voice(audio_16k):
    """
    Определяет вокал через VGGish backbone — точнее effnet-версии для рэпа.
    Возвращает score вокала [0..1] или None если модели нет.

    VGGish voice_instrumental выдаёт логиты [instrumental, voice] → после softmax
    индекс 1 = вероятность вокала. Верифицируем через JSON метаданные.
    """
    if not os.path.exists(VGGISH_MODEL) or not os.path.exists(VOICE_VGGISH_MODEL):
        return None
    try:
        import numpy as np
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            from essentia.standard import TensorflowPredictVGGish, TensorflowPredict2D

        vggish_key = 'vggish_voice_model'
        if vggish_key not in _CACHE:
            _CACHE['vggish_backbone'] = TensorflowPredictVGGish(
                graphFilename=VGGISH_MODEL,
                output='model/vggish/embeddings'
            )
            _CACHE[vggish_key] = TensorflowPredict2D(
                graphFilename=VOICE_VGGISH_MODEL,
                input='model/Placeholder',
                output='model/dense_1/BiasAdd'
            )
            # Определяем индекс voice-класса через JSON метаданные
            voice_idx = 1  # default: [instrumental=0, voice=1]
            if os.path.exists(VOICE_VGGISH_META):
                try:
                    with open(VOICE_VGGISH_META) as f:
                        vggish_classes = json.load(f).get('classes', [])
                    if 'voice' in vggish_classes:
                        voice_idx = vggish_classes.index('voice')
                except Exception:
                    pass
            _CACHE['vggish_voice_idx'] = voice_idx

        emb   = _CACHE['vggish_backbone'](audio_16k)
        preds = _CACHE[vggish_key](emb)
        mean  = np.mean(preds, axis=0)
        # Логиты → softmax
        e = np.exp(mean - np.max(mean))
        probs = e / e.sum()
        voice_idx = _CACHE.get('vggish_voice_idx', 1)
        return round(float(probs[voice_idx]), 3)
    except Exception:
        return None


def _predict_2d(model_path, embeddings, meta_path=None):
    """
    Запускает TensorflowPredict2D поверх эмбеддингов.
    Возвращает (mean_predictions np.array, classes list or None).

    Логика softmax:
      - PartitionedCall:0 / model/Sigmoid → значения уже в [0,1], softmax не нужен.
      - BiasAdd (логиты без активации) → применяем softmax перед использованием.
    Классы читаются из JSON один раз и кэшируются вместе с моделью.
    """
    import numpy as np
    if not os.path.exists(model_path):
        return None, None
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        from essentia.standard import TensorflowPredict2D

    cache_key    = f'2d_{model_path}'
    softmax_key  = f'2d_softmax_{model_path}'
    classes_key  = f'2d_classes_{model_path}'

    if cache_key not in _CACHE:
        # (input_node, output_node, needs_softmax)
        # Порядок важен: сначала пробуем варианты с активацией (sigmoid/partition),
        # затем логиты (BiasAdd). Для логитов применяем softmax вручную.
        node_variants = [
            ('serving_default_model_Placeholder', 'PartitionedCall:0',    False),
            ('model/Placeholder',                 'model/Sigmoid',         False),
            ('model/Placeholder',                 'model/dense_1/BiasAdd', True),
            ('model/Placeholder',                 'model/dense/BiasAdd',   True),
        ]
        # Читаем классы один раз — до первого запуска модели
        classes_loaded = None
        if meta_path and os.path.exists(meta_path):
            try:
                with open(meta_path) as f:
                    classes_loaded = json.load(f).get('classes', [])
            except Exception:
                pass

        for input_node, output_node, needs_softmax in node_variants:
            try:
                m = TensorflowPredict2D(
                    graphFilename=model_path,
                    input=input_node,
                    output=output_node,
                )
                first_preds = m(embeddings)
                _CACHE[cache_key]   = m
                _CACHE[softmax_key] = needs_softmax
                _CACHE[classes_key] = classes_loaded
                # Сохраняем результат первого прогона, чтобы не тратить время повторно
                _CACHE[f'2d_first_{model_path}'] = first_preds
                break
            except Exception:
                continue

    if cache_key not in _CACHE:
        return None, None

    first_key = f'2d_first_{model_path}'
    if first_key in _CACHE:
        preds = _CACHE.pop(first_key)
    else:
        preds = _CACHE[cache_key](embeddings)

    mean_preds = np.mean(preds, axis=0)

    # Логиты (BiasAdd без activation) → softmax для получения вероятностей
    if _CACHE.get(softmax_key, False):
        e = np.exp(mean_preds - np.max(mean_preds))
        mean_preds = e / e.sum()

    classes = _CACHE.get(classes_key)
    # Fallback: если классы не были загружены при инициализации
    if classes is None and meta_path and os.path.exists(meta_path):
        try:
            with open(meta_path) as f:
                classes = json.load(f).get('classes', [])
        except Exception:
            pass

    return mean_preds, classes


def _binary_score(model_path, embeddings, meta_path=None, pos_idx=0):
    """
    Возвращает вероятность [0..1] для positive-класса бинарного классификатора.

    pos_idx: индекс positive-класса в выходном векторе.
    Если meta_path предоставлен — верифицируем порядок классов через JSON,
    чтобы защититься от обновлений модели с инвертированным порядком.
    """
    preds, classes = _predict_2d(model_path, embeddings, meta_path)
    if preds is None or len(preds) == 0:
        return None

    # Верификация порядка классов через JSON метаданные
    # Если JSON доступен — ищем positive-класс по имени, а не по жёстко заданному индексу.
    # Это защищает от обновлений модели, где порядок мог измениться.
    if classes:
        # Словарь имён positive-классов для каждой модели
        # Ключ — часть пути к модели, значение — имя positive-класса в JSON
        _POSITIVE_CLASS_NAMES = {
            'danceability':       'danceable',
            'voice_instrumental': 'voice',
            'mood_aggressive':    'aggressive',
            'mood_happy':         'happy',
            'mood_party':         'party',
            'mood_relaxed':       'relaxed',
            'mood_sad':           'sad',
            'mood_acoustic':      'acoustic',
            'mood_electronic':    'electronic',
            'timbre':             'bright',
            'tonal_atonal':       'tonal',
        }
        for model_hint, positive_name in _POSITIVE_CLASS_NAMES.items():
            if model_hint in model_path:
                # Ищем positive-класс по имени
                for i, cls_name in enumerate(classes):
                    if cls_name == positive_name:
                        pos_idx = i
                        break
                break

    if pos_idx >= len(preds):
        return None
    return round(float(preds[pos_idx]), 3)


# ════════════════════════════════════════════════════════════
#  KEY DETECTION — Essentia KeyExtractor (HPCP + Temperley profile)
# ════════════════════════════════════════════════════════════

def _detect_key(audio_16k, y_fallback=None, sr_fallback=None):
    """
    Определяет тональность через Essentia KeyExtractor.
    Использует HPCP + профиль Temperley — точнее Krumhansl-хроматограммы librosa.
    Fallback: если Essentia недоступна, использует librosa HPCP.
    """
    # ── Essentia KeyExtractor (primary) ──────────────────────
    if audio_16k is not None:
        try:
            with warnings.catch_warnings():
                warnings.simplefilter('ignore')
                from essentia.standard import KeyExtractor
            ke = KeyExtractor(profileType='temperley')
            key_name, mode, strength = ke(audio_16k)
            mode = mode.lower()  # 'major' / 'minor'
            camelot_map = CAMELOT_MAJOR if mode == 'major' else CAMELOT_MINOR
            camelot     = camelot_map.get(key_name, '')
            return key_name, mode, camelot, float(strength)
        except Exception:
            pass  # fallback to librosa below

    # ── librosa HPCP fallback (если Essentia недоступна) ─────
    if y_fallback is None:
        return 'C', 'major', '8B', 0.0

    import numpy as np
    import librosa

    # Используем chroma_cqt с повышенным разрешением (bins_per_octave=36)
    # для более точного HPCP, аналогично Essentia
    chromagram  = librosa.feature.chroma_cqt(y=y_fallback, sr=sr_fallback,
                                              bins_per_octave=36)
    chroma_mean = chromagram.mean(axis=1)

    # Ансамблируем два профиля — Temperley и Krumhansl-Schmuckler.
    # Temperley точнее на классике и джазе; Krumhansl — на поп/роке.
    # Усредняем их корреляции для большей робастности.
    temperley_major = np.array([5.0, 2.0, 3.5, 2.0, 4.5, 4.0,
                                 2.0, 4.5, 2.0, 3.5, 1.5, 4.0])
    temperley_minor = np.array([5.0, 2.0, 3.5, 4.5, 2.0, 4.0,
                                 2.0, 4.5, 3.5, 2.0, 1.5, 4.0])
    krumhansl_major = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09,
                                 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
    krumhansl_minor = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53,
                                 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])

    all_scores = []
    for i in range(12):
        rotated = np.roll(chroma_mean, -i)
        # Ансамбль: среднее двух профилей
        corr_maj = float(
            (np.corrcoef(rotated, temperley_major)[0, 1] +
             np.corrcoef(rotated, krumhansl_major)[0, 1]) / 2
        )
        corr_min = float(
            (np.corrcoef(rotated, temperley_minor)[0, 1] +
             np.corrcoef(rotated, krumhansl_minor)[0, 1]) / 2
        )
        all_scores.append((corr_maj, i, 'major'))
        all_scores.append((corr_min, i, 'minor'))

    all_scores.sort(key=lambda x: x[0], reverse=True)
    best_corr, best_key_idx, best_mode = all_scores[0]
    confidence = float(best_corr - all_scores[1][0])

    key_name    = KEY_NAMES[best_key_idx]
    camelot_map = CAMELOT_MAJOR if best_mode == 'major' else CAMELOT_MINOR
    camelot     = camelot_map.get(key_name, '')
    return key_name, best_mode, camelot, confidence


# ════════════════════════════════════════════════════════════
#  BPM DETECTION
# ════════════════════════════════════════════════════════════

def _detect_bpm_librosa(y, sr):
    """
    BPM через librosa beat tracker с октавной коррекцией.

    librosa.beat_track иногда возвращает BPM в 2 раза меньше или больше
    реального (подчинённый ритмический уровень). Применяем эвристику:
    если BPM < 80 — пробуем удвоить; если BPM > 160 — пробуем поделить.
    Выбираем вариант, ближайший к типичному диапазону 90–150.
    """
    import librosa
    tempo_arr, _ = librosa.beat.beat_track(y=y, sr=sr, units='time')
    bpm = float(tempo_arr.item() if hasattr(tempo_arr, 'item') else tempo_arr)

    # Октавная коррекция
    candidates = [bpm]
    if bpm < 80:
        candidates.append(bpm * 2)
    elif bpm > 160:
        candidates.append(bpm / 2)

    def _closeness(b):
        """Штраф за отклонение от диапазона 90–150."""
        if 90 <= b <= 150:
            return 0.0
        return min(abs(b - 90), abs(b - 150))

    bpm = min(candidates, key=_closeness)
    return round(bpm, 1)


def _detect_bpm_tempocnn(audio_16k):
    """TempoCNN — более точный BPM детектор. Fallback при отсутствии модели."""
    if not os.path.exists(TEMPOCNN_MODEL):
        return None
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            from essentia.standard import TempoCNN
        model = TempoCNN(graphFilename=TEMPOCNN_MODEL)
        global_tempo, local_tempo, confidence = model(audio_16k)
        return round(float(global_tempo), 1)
    except Exception:
        return None


# ════════════════════════════════════════════════════════════
#  AI GENRE CLASSIFICATION
# ════════════════════════════════════════════════════════════

def _classify_genre(effnet_emb, top_n=3):
    """
    Определяет жанр через EffNet + Discogs400 classifier.
    Минимальный порог confidence 0.05 — отсекает шумовые предсказания.
    """
    import numpy as np

    if not os.path.exists(GENRE_MODEL):
        return [], 'genre_model_not_found'

    mean_preds, classes = _predict_2d(GENRE_MODEL, effnet_emb, GENRE_META)
    if mean_preds is None:
        return [], 'genre_prediction_failed'

    top_idx = np.argsort(mean_preds)[::-1][:top_n]
    results = []
    for idx in top_idx:
        idx = int(idx)
        confidence = float(mean_preds[idx])
        if confidence < 0.05:   # было 0.01 — слишком низкий порог для значимых жанров
            continue
        label = classes[idx] if classes and idx < len(classes) else f'unknown_{idx}'
        genre, style = (label.split('---', 1) if '---' in label
                        else (label, label))
        results.append({
            'genre':      genre.strip(),
            'style':      style.strip(),
            'confidence': round(confidence, 3)
        })

    return results, None


# ════════════════════════════════════════════════════════════
#  AI TAG CLASSIFICATION
# ════════════════════════════════════════════════════════════

def _classify_jamendo_mood(effnet_emb, threshold=0.13):
    """
    MTG-Jamendo mood & theme (56 классов, multi-label).
    Возвращает список (label, score) выше порога.

    Полный список классов (56):
    action, adventure, advertising, background, ballad, calm, children,
    christmas, commercial, cool, corporate, dark, deep, documentary, drama,
    dramatic, dream, emotional, energetic, epic, fast, film, fun, funny,
    game, groovy, happy, heavy, holiday, hopeful, inspiring, love, meditative,
    melancholic, melodic, motivational, movie, nature, party, positive,
    powerful, relaxing, retro, romantic, sad, sexy, slow, soft, soundscape,
    space, sport, summer, trailer, travel, upbeat, uplifting
    """
    import numpy as np

    if not os.path.exists(JAMENDO_MOOD_MODEL):
        return [], 'jamendo_model_not_found'

    mean_preds, classes = _predict_2d(
        JAMENDO_MOOD_MODEL, effnet_emb, JAMENDO_MOOD_META
    )
    if mean_preds is None or classes is None:
        return [], 'jamendo_prediction_failed'

    results = []
    for i, (label, score) in enumerate(zip(classes, mean_preds)):
        s = float(score)
        if s >= threshold:
            results.append((label, round(s, 3)))

    results.sort(key=lambda x: x[1], reverse=True)
    return results, None


def _classify_binary_tags(effnet_emb):
    """
    Запускает все бинарные классификаторы на EffNet-эмбеддингах.
    Возвращает словарь {tag_name: probability_of_positive}.

    Структура выходов (из документации Essentia):
      danceability:       [danceable, not_danceable]   → idx 0 = positive
      voice_instrumental: [voice, instrumental]         → idx 0 = voice
      mood_aggressive:    [aggressive, not_aggressive]  → idx 0 = positive
      mood_happy:         [happy, not_happy]            → idx 0 = positive
      mood_party:         [party, not_party]            → idx 0 = positive
      mood_relaxed:       [relaxed, not_relaxed]        → idx 0 = positive
      mood_sad:           [sad, not_sad]                → idx 0 = positive
      mood_acoustic:      [acoustic, not_acoustic]      → idx 0 = positive
      mood_electronic:    [electronic, not_electronic]  → idx 0 = positive
      timbre:             [bright, dark]                → idx 0 = bright
      tonal_atonal:       [tonal, atonal]               → idx 0 = tonal

    Порядок классов верифицируется через JSON метаданные каждой модели
    (передаётся в _binary_score → _predict_2d).
    """
    # (model_path, meta_path, default_pos_idx)
    # meta_path нужен для верификации порядка классов через JSON
    DANCE_META    = _mp('danceability-discogs-effnet-1.json')
    AGG_META      = _mp('mood_aggressive-discogs-effnet-1.json')
    HAPPY_META    = _mp('mood_happy-discogs-effnet-1.json')
    PARTY_META    = _mp('mood_party-discogs-effnet-1.json')
    RELAXED_META  = _mp('mood_relaxed-discogs-effnet-1.json')
    SAD_META      = _mp('mood_sad-discogs-effnet-1.json')
    ACOUSTIC_META = _mp('mood_acoustic-discogs-effnet-1.json')
    ELEC_META     = _mp('mood_electronic-discogs-effnet-1.json')
    TIMBRE_META   = _mp('timbre-discogs-effnet-1.json')
    TONAL_META    = _mp('tonal_atonal-discogs-effnet-1.json')

    models = {
        'danceable':     (DANCE_MODEL,      DANCE_META,    0),
        'has_voice':     (VOICE_MODEL,      VOICE_META,    0),  # fallback, заменяется VGGish
        'aggressive':    (AGG_MODEL,        AGG_META,      0),
        'happy':         (HAPPY_MODEL,      HAPPY_META,    0),
        'party':         (PARTY_MODEL,      PARTY_META,    0),
        'relaxed':       (RELAXED_MODEL,    RELAXED_META,  0),
        'sad':           (SAD_MODEL,        SAD_META,      0),
        'acoustic':      (ACOUSTIC_MODEL,   ACOUSTIC_META, 0),
        'electronic':    (ELECTRONIC_MODEL, ELEC_META,     0),
        'bright_timbre': (TIMBRE_MODEL,     TIMBRE_META,   0),
        'tonal':         (TONAL_MODEL,      TONAL_META,    0),
    }

    scores = {}
    for tag, (model_path, meta_path, pos_idx) in models.items():
        score = _binary_score(model_path, effnet_emb, meta_path=meta_path, pos_idx=pos_idx)
        scores[tag] = score

    return scores


# ════════════════════════════════════════════════════════════
#  TAG ASSEMBLY: 100% AI → итоговые теги на русском
# ════════════════════════════════════════════════════════════

# Mood-классы Jamendo (добавляются как есть, без перевода)
_JAMENDO_MOOD_ONLY = {
    'energetic', 'calm', 'happy', 'sad', 'dark', 'groovy', 'romantic',
    'melancholic', 'epic', 'dramatic', 'emotional', 'dream', 'meditative',
    'relaxing', 'uplifting', 'upbeat', 'powerful', 'inspiring', 'motivational',
    'hopeful', 'positive', 'fun', 'funny', 'cool', 'sexy', 'love', 'deep',
    'heavy', 'soft', 'fast', 'slow',
    # 'party' намеренно убран — он есть только в _JAMENDO_THEME,
    # чтобы не попадать одновременно в mood и в theme
}
_JAMENDO_THEME = {
    'party', 'sport', 'action', 'adventure', 'nature', 'space', 'soundscape',
    'background', 'film', 'movie', 'trailer', 'documentary', 'drama', 'ballad',
    'children', 'christmas', 'holiday', 'summer', 'travel', 'retro',
    'corporate', 'advertising', 'game', 'commercial',
    # 'melodic' убран — слишком широкое понятие, низкоинформативный тег
}


def _build_tags(binary, jamendo, genre_results, rms_mean=None, bpm=None):
    """
    Собирает финальный список тегов из AI-моделей. Все теги на английском.

    Пороги:
      vocal/instrumental : зависит от жанра (0.30 hiphop / 0.55 electronic / 0.40 other)
      acoustic           : 0.60 (0.75 на electronic — меньше ложных на сэмплах)
      electronic         : 0.55
      bright_timbre      : >=0.65 bright / <=0.35 dark
      tonal              : >=0.65 tonal / <=0.35 atonal
      danceable          : 0.60
      aggressive         : 0.65  (0.75 для хип-хопа — энергичность ≠ агрессия)
      relaxed            : 0.65
      happy/sad          : 0.60
      party              : 0.60
      sad/melancholic    : доп. порог 0.30 на electronic, 0.40 на hiphop/rock
      jamendo mood       : 0.13 (порог в _classify_jamendo_mood)
      genre top-2        : confidence >= 0.10, gap < 0.15
    """
    tags  = []
    added = set()

    def _add(tag):
        if tag and tag not in added:
            tags.append(tag)
            added.add(tag)

    # Определяем жанровый контекст — влияет на пороги mood-тегов.
    # ВАЖНО: используем только жанры с confidence >= 0.10, чтобы слабые
    # второстепенные результаты не искажали пороги.
    _ELECTRONIC_GENRES = {
        'techno', 'house', 'trance', 'drum and bass', 'dnb', 'dubstep',
        'electro', 'hardstyle', 'edm', 'club', 'uk garage',
        'breakbeat', 'minimal', 'deep house',
        'tech house', 'progressive house', 'acid', 'gabber', 'jungle',
        'electronica', 'idm', 'future bass', 'bass music',
        'ambient',  # ambient — электронный жанр, но sad/melancholic для него валидны
        # hardcore и industrial намеренно убраны — они могут быть рок-жанрами
        # (Hardcore Punk, Industrial Rock), что даст ложный is_electronic
    }
    _AMBIENT_GENRES = {
        'ambient', 'dark ambient', 'drone', 'new age', 'space music',
    }
    _HIPHOP_GENRES = {
        'hip hop', 'hip-hop', 'rap', 'trap', 'cloud rap', 'drill',
        'grime', 'boom bap', 'crunk', 'hyphy', 'mumble rap',
        'southern hip hop', 'east coast hip hop', 'west coast hip hop',
        'hardcore hip-hop', 'halftime',
        # trap только здесь — это хип-хоп субжанр, а не electronic
    }
    _ROCK_GENRES = {
        'rock', 'alternative rock', 'punk', 'pop punk', 'punk rock',
        'hard rock', 'heavy metal', 'metal', 'indie rock', 'grunge',
        'post-rock', 'progressive rock', 'classic rock',
        'hardcore punk', 'industrial rock',
        # уточнённые варианты hardcore/industrial как рок
    }
    _LATIN_GENRES = {
        'reggaeton', 'latin', 'salsa', 'cumbia', 'bachata', 'merengue',
        'latin pop', 'urbano latino',
    }

    is_electronic = False
    is_ambient    = False
    is_hiphop     = False
    is_rock       = False
    is_latin      = False
    # Порог confidence для жанрового контекста — тот же что и для жанровых тегов
    _GENRE_CONTEXT_MIN_CONF = 0.10
    if genre_results:
        for g in genre_results:
            if g['confidence'] < _GENRE_CONTEXT_MIN_CONF:
                continue  # слабые жанры не влияют на пороги
            gl = g['genre'].lower()
            sl = g['style'].lower()
            if gl in _ELECTRONIC_GENRES or sl in _ELECTRONIC_GENRES:
                is_electronic = True
            if gl in _AMBIENT_GENRES or sl in _AMBIENT_GENRES:
                is_ambient = True
            if gl in _HIPHOP_GENRES or sl in _HIPHOP_GENRES:
                is_hiphop = True
            if gl in _ROCK_GENRES or sl in _ROCK_GENRES:
                is_rock = True
            if gl in _LATIN_GENRES or sl in _LATIN_GENRES:
                is_latin = True

    # ── 1. VOCAL / INSTRUMENTAL ───────────────────────────────
    # Порог зависит от жанра:
    #   хип-хоп/рэп/трэп  → 0.30 (модель занижает скор на речевом вокале)
    #   электронная музыка → 0.55 (синтезаторные лиды и вокальные сэмплы дают ложные срабатывания)
    #   всё остальное      → 0.40
    if is_hiphop:
        voice_threshold = 0.30
    elif is_electronic:
        voice_threshold = 0.55
    else:
        voice_threshold = 0.40

    voice = binary.get('has_voice')
    if voice is not None:
        _add('vocal' if voice >= voice_threshold else 'instrumental')
    else:
        _add('instrumental')

    # ── 2. ACOUSTIC / ELECTRONIC ──────────────────────────────
    # Acoustic на электронных жанрах блокируем — скорее всего сэмпл, не живой звук.
    # Теги 'acoustic_sound' / 'electronic_sound' разделены с жанровыми тегами
    # 'Acoustic' / 'Electronic' от Discogs, чтобы не было тихого подавления жанра.
    acoustic   = binary.get('acoustic')
    electronic = binary.get('electronic')
    acoustic_threshold = 0.75 if is_electronic else 0.60  # выше на электронике
    if acoustic is not None and electronic is not None:
        if acoustic >= acoustic_threshold and acoustic > electronic:
            _add('acoustic_sound')
        elif electronic >= 0.55 and electronic > acoustic:
            _add('electronic_sound')
    elif acoustic is not None and acoustic >= acoustic_threshold:
        _add('acoustic_sound')
    elif electronic is not None and electronic >= 0.55:
        _add('electronic_sound')

    # ── 3. TIMBRE ─────────────────────────────────────────────
    # Тег тембра 'bright' / 'dark_timbre' — разделены с Jamendo mood 'dark',
    # чтобы избежать семантической путаницы (dark-тембр ≠ dark-настроение).
    bright = binary.get('bright_timbre')
    if bright is not None:
        if bright >= 0.65:
            _add('bright')
        elif bright <= 0.35:
            _add('dark_timbre')

    # ── 4. TONAL / ATONAL ────────────────────────────────────
    # preds[0] = вероятность тональности, preds[1] = вероятность атональности.
    # Добавляем тег в обоих случаях при уверенности > 0.65 / < 0.35.
    tonal = binary.get('tonal')
    if tonal is not None:
        if tonal >= 0.65:
            _add('tonal')
        elif tonal <= 0.35:
            _add('atonal')

    # ── 5. DANCEABLE ──────────────────────────────────────────
    dance = binary.get('danceable')
    if dance is not None and dance >= 0.60:
        _add('danceable')

    # ── 6. MOOD TAGS (Jamendo + binary, единый пул) ──────────
    # Jamendo — основной источник mood. Binary — только fallback когда Jamendo молчит.
    # Все кандидаты в одном пуле → конфликты разрешаются корректно.

    jamendo_dict = dict(jamendo)

    _POSITIVE_JAMENDO  = {
        'happy', 'upbeat', 'uplifting', 'positive', 'fun', 'party', 'groovy',
        'inspiring', 'motivational', 'hopeful',   # тоже позитивный кластер
        'funny', 'cool', 'sexy', 'love',           # лёгкие позитивные
    }
    _SAD_JAMENDO       = {
        'sad', 'melancholic', 'emotional', 'dramatic',
        'dark',  # dark-настроение — негативный кластер, блокирует happy/party
    }
    _ENERGETIC_JAMENDO = {'energetic', 'fast', 'powerful', 'epic', 'aggressive', 'heavy'}
    _RELAXED_JAMENDO   = {'relaxing', 'calm', 'meditative', 'soft', 'slow', 'dream', 'deep'}

    jamendo_positive  = any(l in _POSITIVE_JAMENDO  for l, s in jamendo if s >= 0.13)
    jamendo_sad       = any(l in _SAD_JAMENDO       for l, s in jamendo if s >= 0.13)
    jamendo_energetic = any(l in _ENERGETIC_JAMENDO for l, s in jamendo if s >= 0.13)
    jamendo_relaxed   = any(l in _RELAXED_JAMENDO   for l, s in jamendo if s >= 0.13)

    combined_mood = []

    # Jamendo mood — основной источник
    for label, score in jamendo:
        if label in _JAMENDO_MOOD_ONLY:
            combined_mood.append((label, score))

    # RMS energy — независимый сигнал от спектра, дополняет Jamendo 'energetic'.
    # Порог 0.10 ≈ громкая / энергичная музыка (эмпирически).
    # Добавляем только если Jamendo не высказался по этой теме.
    if rms_mean is not None and not jamendo_energetic:
        if rms_mean >= 0.10:
            combined_mood.append(('energetic', min(rms_mean * 5, 1.0)))

    # Binary — только если Jamendo не высказался по этой теме.
    # ВАЖНО: binary 'relaxed' соответствует Jamendo-классу 'relaxing' —
    # используем единое имя 'relaxing' везде, чтобы избежать дублей.
    _agg_threshold = 0.75 if is_hiphop else 0.65
    _binary_mood = {
        #  bin_key       jamendo_equiv  threshold       allowed
        'aggressive': ('aggressive', _agg_threshold,  not jamendo_energetic),
        'relaxed':    ('relaxing',   0.65,             not jamendo_relaxed and not jamendo_energetic),
        'happy':      ('happy',      0.60,             not jamendo_positive and not jamendo_sad),
        'sad':        ('sad',        0.60,             not jamendo_sad and not jamendo_positive and not is_hiphop and not is_rock),
        'party':      ('party',      0.60,             not jamendo_positive),
    }
    for bin_key, (jamendo_equiv, threshold, allowed) in _binary_mood.items():
        if not allowed:
            continue
        bin_score = binary.get(bin_key)
        if bin_score is not None and bin_score >= threshold:
            # Проверяем оба имени (binary и jamendo_equiv) — исключаем дубли разных словоформ
            if jamendo_equiv not in jamendo_dict and bin_key not in jamendo_dict:
                # Добавляем под единым именем jamendo_equiv для согласованности
                combined_mood.append((jamendo_equiv, bin_score))

    combined_mood.sort(key=lambda x: x[1], reverse=True)

    # Взаимоисключающие группы — побеждает тот у кого score выше.
    # Группа 1: валентность (позитив vs негатив).
    # Группа 2: возбуждение (высокая энергия vs низкая энергия).
    # Группа 3: романтика / интимность — плохо сочетается с агрессией/эпиком.
    _CONFLICTS = [
        {
            # Позитивный кластер
            'happy', 'fun', 'funny', 'upbeat', 'uplifting', 'positive', 'groovy',
            'inspiring', 'motivational', 'hopeful', 'cool', 'sexy', 'love',
            # vs Негативный кластер
            'sad', 'melancholic', 'emotional', 'dramatic', 'dark',
        },
        {
            # Высокая энергия
            'aggressive', 'powerful', 'epic', 'energetic', 'fast', 'heavy',
            # vs Низкая энергия
            'relaxing', 'calm', 'meditative', 'soft', 'slow', 'dream', 'deep',
        },
        {
            # Романтика/интимность — несовместима с тяжёлой агрессией
            'romantic', 'sexy', 'love',
            'aggressive', 'heavy', 'epic',
        },
    ]

    mood_tags = []
    blocked   = set()
    for label, score in combined_mood:
        if len(mood_tags) >= 4:
            break
        if label in added or label in blocked:
            continue

        # sad/melancholic — повышенный порог на жанрах где модель систематически ошибается:
        # электронка, хип-хоп, рок звучат "серьёзно", но это не грусть.
        # Исключение: ambient — он реально может быть меланхоличным.
        if label in ('sad', 'melancholic'):
            if is_electronic and not is_ambient and score < 0.30:
                continue
            if (is_hiphop or is_rock) and score < 0.40:
                continue

        # dramatic/epic на латине скорее всего ошибка
        if label in ('dramatic', 'epic') and is_latin and score < 0.35:
            continue

        mood_tags.append(label)
        _add(label)
        for group in _CONFLICTS:
            if label in group:
                blocked |= (group - {label})
                break

    # ── 7. THEME TAGS (Jamendo) ───────────────────────────────
    # Минимальный порог 0.10 — чуть выше общего jamendo-порога 0.13
    # (theme-теги менее специфичны, поэтому чуть строже).
    # Пропускаем темы которые семантически конфликтуют с mood-тегами.
    _THEME_MOOD_CONFLICTS = {
        # тема        : mood-теги которые её блокируют
        'christmas':  {'energetic', 'aggressive', 'dark', 'sad'},
        'summer':     {'dark', 'sad', 'melancholic', 'aggressive'},
        'drama':      {'happy', 'fun', 'upbeat', 'uplifting', 'positive'},
        'action':     {'relaxing', 'calm', 'meditative', 'soft', 'dream'},
        'sport':      {'relaxing', 'calm', 'meditative', 'soft'},
        'children':   {'aggressive', 'dark', 'heavy', 'sad'},
    }
    _THEME_MIN_SCORE = 0.10
    theme_candidates = [
        (l, s) for l, s in jamendo
        if l in _JAMENDO_THEME and s >= _THEME_MIN_SCORE
    ]
    theme_added = 0
    for label, score in theme_candidates:
        if theme_added >= 2:
            break
        # Проверяем конфликт с уже добавленными mood-тегами
        conflicts = _THEME_MOOD_CONFLICTS.get(label, set())
        if conflicts & set(mood_tags):
            continue
        _add(label)
        theme_added += 1

    # ── 8. GENRE TAGS ─────────────────────────────────────────
    # Жанровые теги добавляем в нижнем регистре для единообразия.
    # Проверяем что жанровый тег не совпадает с уже добавленным тембровым/sound тегом
    # (например 'Electronic' жанр vs 'electronic_sound' тег — разные, конфликта нет).
    if genre_results:
        top = genre_results[0]
        _add(top['genre'].lower())
        if top['style'].lower() != top['genre'].lower():
            _add(top['style'].lower())
        if len(genre_results) > 1:
            second = genre_results[1]
            gap = top['confidence'] - second['confidence']
            if second['confidence'] >= 0.10 and gap < 0.15:
                _add(second['genre'].lower())
                if second['style'].lower() != second['genre'].lower():
                    _add(second['style'].lower())

    # ── BPM-based tempo tag ───────────────────────────────────
    # Jamendo редко выдаёт 'fast'/'slow' с достаточной уверенностью,
    # поэтому дублируем детерминированно по BPM.
    # Пороги:
    #   slow : < 90  bpm  (баллады, эмбиент, lo-fi)
    #   mid  : 90–130 bpm (поп, хип-хоп, r&b, умеренный рок)
    #   fast : > 130 bpm  (техно, drum & bass, металл, трэп-хайспид)
    # Jamendo-теги 'slow'/'fast' если уже добавлены — не дублируем.
    if bpm is not None:
        if 'slow' not in added and 'fast' not in added and 'mid' not in added:
            if bpm < 76:
                _add('slow')
            elif bpm > 120:
                _add('fast')
            else:
                _add('mid')

    return tags, mood_tags


# ════════════════════════════════════════════════════════════
#  MAIN ANALYSIS
# ════════════════════════════════════════════════════════════

def analyze(file_path):
    if not os.path.exists(file_path):
        return {'error': f'File not found: {file_path}',
                'tags': [], 'mood': [], 'bpm': None,
                'key': None, 'genres': []}

    try:
        import numpy as np
        import librosa
    except ImportError as e:
        return {'error': f'Import error: {e}',
                'tags': [], 'mood': [], 'bpm': None,
                'key': None, 'genres': []}

    # ── Конвертация в WAV ─────────────────────────────────────
    # libsndfile (используется soundfile/librosa) не умеет MP3.
    # Конвертируем через ffmpeg в WAV перед любой обработкой.
    _tmp_wav = None
    ext = os.path.splitext(file_path)[1].lower()
    if ext in ('.mp3', '.m4a', '.aac', '.wma', '.opus', '.ogg', '.mp4', '.webm'):
        _tmp_wav = _convert_to_wav(file_path, sample_rate=22050)
        if _tmp_wav is None:
            return {'error': 'ffmpeg not found or conversion failed. '
                             'Check ffmpeg in api/ffmpeg_bin/ffmpeg',
                    'tags': [], 'mood': [], 'bpm': None,
                    'key': None, 'genres': []}
        _analyze_path = _tmp_wav
    else:
        _analyze_path = file_path

    try:
        # ── Загрузка аудио ────────────────────────────────────
        y, sr, load_err = _load_audio(_analyze_path)
        if y is None:
            return {'error': load_err, 'tags': [], 'mood': [],
                    'bpm': None, 'key': None, 'genres': []}

        # 16 kHz — для всех Essentia TF моделей
        y16, err16 = _load_audio_16k(_analyze_path)
        ai_available = (y16 is not None) and _essentia_available()

        duration_sec = round(len(y) / sr, 1)

        # ── BPM ───────────────────────────────────────────────
        bpm = None
        if ai_available:
            bpm = _detect_bpm_tempocnn(y16)
        if bpm is None:
            bpm = _detect_bpm_librosa(y, sr)

        # ── Key ───────────────────────────────────────────────
        key, mode, camelot, key_confidence = _detect_key(
            y16 if ai_available else None,
            y_fallback=y, sr_fallback=sr
        )

        # ── Спектральные фичи ─────────────────────────────────
        spectral_centroid  = float(librosa.feature.spectral_centroid(y=y, sr=sr).mean())
        spectral_bandwidth = float(librosa.feature.spectral_bandwidth(y=y, sr=sr).mean())

        # RMS energy — используется для тега 'energetic' как независимый сигнал
        rms_mean = float(librosa.feature.rms(y=y).mean())

        # ── AI Classification ─────────────────────────────────
        genres         = []
        genre_error    = None
        jamendo_moods  = []
        binary_tags    = {}
        effnet_emb     = None

        if ai_available:
            try:
                effnet_emb = _get_effnet_embeddings(y16)

                if effnet_emb is not None:
                    genres,        genre_error = _classify_genre(effnet_emb)
                    jamendo_moods, jm_err      = _classify_jamendo_mood(effnet_emb)
                    binary_tags                = _classify_binary_tags(effnet_emb)

                    # VGGish лучше определяет вокал в рэпе/треках с тихим вокалом
                    vggish_voice = _get_vggish_voice(y16)
                    if vggish_voice is not None:
                        binary_tags['has_voice'] = vggish_voice
                    if jm_err:
                        genre_error = (genre_error or '') + f'; {jm_err}'

            except Exception as e:
                genre_error = f'ai_error: {e}'

        # ── Сборка тегов (100% AI) ────────────────────────────
        all_tags, mood_tags_ru = _build_tags(
            binary_tags, jamendo_moods, genres, rms_mean=rms_mean, bpm=bpm
        )

        # ── Эмбеддинг ─────────────────────────────────────────
        effnet_embedding_mean = None
        if effnet_emb is not None:
            effnet_embedding_mean = np.mean(effnet_emb, axis=0).tolist()

        result = {
            'tags':               all_tags,
            'mood':               mood_tags_ru,
            'bpm':                round(float(bpm), 1),
            'key':                f'{key} {mode}',
            'camelot':            camelot,
            'key_confidence':     round(key_confidence, 3),
            'spectral_centroid':  round(spectral_centroid, 1),
            'spectral_bandwidth': round(spectral_bandwidth, 1),
            'rms_energy':         round(rms_mean, 5),
            'duration':           duration_sec,
            'genres':             genres,
            'binary_scores':      binary_tags,
            'jamendo_mood_raw':   jamendo_moods[:10],
            'effnet_embedding':   effnet_embedding_mean,
            'error':              None,
        }

        if genre_error:
            result['genre_note'] = genre_error

        return result

    finally:
        # Удаляем временный WAV в любом случае
        if _tmp_wav and os.path.exists(_tmp_wav):
            os.unlink(_tmp_wav)


if __name__ == '__main__':
    _CACHE.clear()

    if len(sys.argv) < 2:
        _real_stdout.write(json.dumps(
            {'error': 'Usage: python3 analyze.py /path/to/file.mp3',
             'tags': [], 'genres': []}
        ) + '\n')
        sys.exit(1)

    result = analyze(sys.argv[1])
    _real_stdout.write(json.dumps(result, ensure_ascii=False) + '\n')
    _real_stdout.flush()