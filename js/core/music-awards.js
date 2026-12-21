// Итоги закрытых сезонов. ID трека и релиза принадлежат разным таблицам.
// Используем ID, чтобы переименование, смена обложки и фиты не влияли на награду.
const MusicAwards = (() => {
    const tracks = new Set([
        2,    // 2024 — Район
        207,  // 2025 — Хабиби да
        767   // 2026 — ГАЗ ЗНАКОМИТСЯ
    ]);
    const albums = new Set([
        49, 1,     // 2025 — Биография, обложка VENOM
        343, 354   // 2026 — альбом GUFOWW, обложка диджей парень
    ]);

    function won(type, id) {
        if (type === 'track') return tracks.has(Number(id));
        if (type === 'album' || type === 'cover') return albums.has(Number(id));
        return false;
    }

    return {
        // Карточки плеера, оценки и открытого релиза используются повторно.
        mark(element, type, id) {
            element?.classList.toggle('music-award', won(type, id));
        },
        className(type, id) {
            return won(type, id) ? ' music-award' : '';
        }
    };
})();
