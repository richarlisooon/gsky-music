#!/bin/bash
# ============================================================
#  setup_models.sh — скачивает модели Essentia для жанровой классификации
#  Запустить один раз на сервере: bash setup_models.sh
#  Модели ~20МБ, лежат рядом с analyze.py в папке models/
# ============================================================

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
MODELS_DIR="$SCRIPT_DIR/models"

echo "╔══════════════════════════════════════════════════╗"
echo "║  Установка моделей для жанровой классификации    ║"
echo "╚══════════════════════════════════════════════════╝"
echo ""

# 1. Создаём папку
mkdir -p "$MODELS_DIR"

# 2. Скачиваем EffNet-Discogs (feature extractor, ~18МБ)
EFFNET_URL="https://essentia.upf.edu/models/feature-extractors/discogs-effnet/discogs-effnet-bs64-1.pb"
EFFNET_FILE="$MODELS_DIR/discogs-effnet-bs64-1.pb"

if [ -f "$EFFNET_FILE" ]; then
    echo "✅ EffNet-Discogs уже скачан"
else
    echo "⬇️  Скачиваю EffNet-Discogs (~18МБ)..."
    curl -L -o "$EFFNET_FILE" "$EFFNET_URL"
    echo "✅ EffNet-Discogs готов"
fi

# 3. Скачиваем Genre Discogs400 classification head (~1.6МБ)
GENRE_URL="https://essentia.upf.edu/models/classification-heads/genre_discogs400/genre_discogs400-discogs-effnet-1.pb"
GENRE_FILE="$MODELS_DIR/genre_discogs400-discogs-effnet-1.pb"

if [ -f "$GENRE_FILE" ]; then
    echo "✅ Genre Discogs400 model уже скачан"
else
    echo "⬇️  Скачиваю Genre Discogs400 (~1.6МБ)..."
    curl -L -o "$GENRE_FILE" "$GENRE_URL"
    echo "✅ Genre Discogs400 model готов"
fi

# 4. Скачиваем JSON с метаданными (список 400 классов)
META_URL="https://essentia.upf.edu/models/classification-heads/genre_discogs400/genre_discogs400-discogs-effnet-1.json"
META_FILE="$MODELS_DIR/genre_discogs400-discogs-effnet-1.json"

if [ -f "$META_FILE" ]; then
    echo "✅ Метаданные (классы жанров) уже скачаны"
else
    echo "⬇️  Скачиваю метаданные..."
    curl -L -o "$META_FILE" "$META_URL"
    echo "✅ Метаданные готовы"
fi

echo ""
echo "═══════════════════════════════════════════════════"
echo "  Модели установлены в: $MODELS_DIR"
echo ""
ls -lh "$MODELS_DIR"
echo ""
echo "═══════════════════════════════════════════════════"
echo ""

# 5. Проверяем Python зависимости
echo "Проверяю Python зависимости..."

python3 -c "import librosa" 2>/dev/null && echo "✅ librosa установлена" || echo "❌ librosa НЕ установлена — pip install librosa"

python3 -c "import essentia" 2>/dev/null && echo "✅ essentia-tensorflow установлена" || {
    echo "❌ essentia-tensorflow НЕ установлена"
    echo ""
    echo "Установите командой:"
    echo "  pip install essentia-tensorflow"
    echo ""
    echo "⚠️  Без essentia analyze.py будет работать,"
    echo "   но жанр определяться не будет."
}

echo ""
echo "🎵 Готово! Теперь analyze.py умеет определять жанр."
echo "   Пример: python3 analyze.py /path/to/track.mp3"
