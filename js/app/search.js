/* ============================================================================
   Section: global and releases search
   ============================================================================ */

// Сохранение оригинального порядка при загрузке
function saveMasterOrder() {
    if (Object.keys(allAlbumsData).length > 0 && masterAlbumsOrder.length === 0) {
        masterAlbumsOrder = Object.keys(allAlbumsData);
        originalAlbumsOrder = [...masterAlbumsOrder]; // Для обратной совместимости
    }
}

function performSearch(searchTerm) {
    const tracks = [];
    const albums = [];
    
    // Сохраняем оригинальный порядок альбомов при первом поиске
    if (masterAlbumsOrder.length === 0) {
        masterAlbumsOrder = Object.keys(allAlbumsData);
    }
    
    // Для обратной совместимости
    if (originalAlbumsOrder.length === 0) {
        originalAlbumsOrder = [...masterAlbumsOrder];
    }

    // Получаем ID альбомов в порядке (новые сначала) для поиска
    const sortedAlbumIds = [...masterAlbumsOrder].sort((a, b) => {
        return parseInt(b) - parseInt(a); // Новые сначала
    });

    // Ищем в альбомах в порядке (новые сначала)
    sortedAlbumIds.forEach(albumId => {
        const album = allAlbumsData[albumId];
        if (!album) return;

        const albumMatch = album.title.toLowerCase().includes(searchTerm) ||
                          album.artist.toLowerCase().includes(searchTerm);

        if (albumMatch) {
            albums.push({
                id: albumId,
                title: album.title,
                artist: album.artist,
                cover: album.cover,
                type: 'album'
            });
        }

        album.tracks.forEach((track, index) => {
            const trackMatch = track.title.toLowerCase().includes(searchTerm) ||
                             track.artist.toLowerCase().includes(searchTerm);

            if (trackMatch) {
                tracks.push({
                    id: track.id,
                    title: track.title,
                    artist: track.artist,
                    albumId: albumId,
                    albumTitle: album.title,
                    albumArtist: album.artist,
                    cover: album.cover,
                    audio: track.audio,
                    trackIndex: index,
                    duration: track.duration,
                    type: 'track',
                    matchType: track.title.toLowerCase().includes(searchTerm) ? 'title' : 'artist'
                });
            }
        });
    });

    return { tracks, albums };
}

function showSearchResults() {
    const overlay = document.getElementById('search-results-overlay');
    const stats = document.getElementById('search-results-stats');
    const tracksList = document.getElementById('search-tracks-list');

    const totalMatches = searchResults.tracks.length + searchResults.albums.length;
    stats.innerHTML = `
        Found ${searchResults.tracks.length} track${searchResults.tracks.length !== 1 ? 's' : ''} 
        and ${searchResults.albums.length} album${searchResults.albums.length !== 1 ? 's' : ''} 
        for "<span style="color: #00eeff">${currentSearchTerm}</span>"
    `;

    tracksList.innerHTML = '';

    // Получаем список альбомов в порядке (новые сначала)
    const sortedAlbumIds = [...new Set(searchResults.tracks.map(t => t.albumId))]
        .sort((a, b) => parseInt(b) - parseInt(a));

    // Сортируем треки: сначала новые альбомы, потом по индексу трека
    const sortedTracks = [];
    sortedAlbumIds.forEach(albumId => {
        const albumTracks = searchResults.tracks
            .filter(t => t.albumId === albumId)
            .sort((a, b) => a.trackIndex - b.trackIndex);
        sortedTracks.push(...albumTracks);
    });

    // Очередь для плеера (контекст 'nav-search') — ровно в том порядке, в каком
    // треки показаны в оверлее.
    window.searchOverlayTrackList = sortedTracks;

    sortedTracks.forEach((track) => {
        const trackElement = document.createElement('div');
        trackElement.className = 'search-track-result';
        MusicAwards.mark(trackElement, 'track', track.id);
        trackElement.innerHTML = `
            <div class="search-track-cover" style="background-image: url('${track.cover}')"></div>
            <div class="search-track-info">
                <div class="search-track-main-title">
                    ${highlightSearchText(track.title, currentSearchTerm)}
                </div>
                <div class="search-track-main-artist">
                    ${highlightSearchText(track.artist, currentSearchTerm)}
                </div>
                <div class="search-track-album">from "${track.albumTitle}"</div>
                <div class="search-match-type">
                    <span class="match-badge ${track.matchType}">
                        ${track.matchType === 'title' ? 'Title' : 'Artist'}
                    </span>
                </div>
            </div>
            <div class="search-track-actions">
                <div class="search-track-number">#${track.trackIndex + 1}</div>
                <button class="search-track-play" onclick="playSearchResult('${track.albumId}', ${track.trackIndex})">
                    Play
                </button>
            </div>
        `;

        trackElement.addEventListener('click', function(e) {
            if (!e.target.classList.contains('search-track-play')) {
                playSearchResult(track.albumId, track.trackIndex);
            }
        });

        trackElement.style.position = 'relative';
        if (typeof attachTrackMenuButton === 'function') {
            attachTrackMenuButton(trackElement, track, { play: () => playSearchResult(track.albumId, track.trackIndex) });
        }

        tracksList.appendChild(trackElement);
    });

    overlay.style.display = 'flex';
    document.body.style.overflow = 'hidden';
}

function playSearchResult(albumId, trackIndex) {
    // Играем в контексте поиска 'nav-search': очередь — все треки из оверлея
    // (next/prev/шаффл ходят по ним, а не по альбому выбранного трека).
    const list = window.searchOverlayTrackList || [];
    const idx = list.findIndex(t => String(t.albumId) === String(albumId) && t.trackIndex === trackIndex);
    if (idx !== -1 && typeof window.playTrackFromNavSearch === 'function') {
        window.navSearchTrackList = list.slice();
        window.playTrackFromNavSearch(list[idx], idx);
    } else {
        playTrack(albumId, trackIndex);
    }
    // Оверлей поиска не закрываем — можно сразу включать следующие треки.
    // Закрывается крестиком, Esc или кликом по затемнённому фону.

    const album = allAlbumsData[albumId];
    const track = album.tracks[trackIndex];
    showPlayNotification(track.title, album.artist);
}

function updateSearchInfo(resultsCount, searchTerm, totalMatches = 0) {
    const searchInfo = document.getElementById('releases-search-info');
    if (!searchInfo) return;
    
    if (searchTerm === '') {
        searchInfo.textContent = `Showing all ${resultsCount} releases`;
    } else if (resultsCount > 0) {
        if (totalMatches > 0) {
            searchInfo.textContent = `Showing ${resultsCount} matching albums • Found ${totalMatches} total matches for "${searchTerm}"`;
        } else {
            searchInfo.textContent = `Found ${resultsCount} albums for "${searchTerm}"`;
        }
    } else {
        searchInfo.textContent = `No results found for "${searchTerm}"`;
    }
}

function initSearchCloseButton() {
    const closeBtn = document.querySelector('.close-search-results');
    if (closeBtn) {
        closeBtn.addEventListener('click', function() {
            hideSearchResults();
        });
    }
}

function showSearchButton(results, searchTerm) {
    const searchContainer = document.querySelector('.search-container');
    let searchInputWithButton = document.querySelector('.search-input-with-button');

    // Создаем контейнер если его нет
    if (!searchInputWithButton) {
        searchInputWithButton = document.createElement('div');
        searchInputWithButton.className = 'search-input-with-button';

        // Получаем оригинальный input
        const originalInput = document.getElementById('releases-search');

        // Перемещаем оригинальный input в контейнер
        searchInputWithButton.appendChild(originalInput);

        // Создаем кнопку
        const button = document.createElement('button');
        button.className = 'show-results-btn';
        button.textContent = 'SHOW TRACKS';
        button.onclick = showSearchResults;

        // Добавляем кнопку в контейнер
        searchInputWithButton.appendChild(button);

        // Вставляем контейнер в search-container
        searchContainer.insertBefore(searchInputWithButton, searchContainer.firstChild);
    }

    // Показываем контейнер
    searchInputWithButton.style.display = 'flex';

    const totalMatches = results.tracks.length + results.albums.length;

    // Обновляем информацию о поиске
    updateSearchInfo(results.albums.length, searchTerm, totalMatches);
}

function closeSearch() {
    const overlay = document.getElementById('search-results-overlay');
    if (overlay) overlay.style.display = 'none';
    document.body.style.overflow = '';

    const searchContainer = document.querySelector('.search-container');
    const searchInputWithButton = document.querySelector('.search-input-with-button');

    if (searchInputWithButton) {
        const originalInput = document.getElementById('releases-search');
        if (originalInput) {
            searchContainer.insertBefore(originalInput, searchInputWithButton);
        }
        searchInputWithButton.remove();
    }

    currentSearchTerm = '';

    // ВОССТАНАВЛИВАЕМ ИЗНАЧАЛЬНЫЙ ПОРЯДОК (как при загрузке страницы)
    if (masterAlbumsOrder.length > 0) {
        filteredAlbums = [...masterAlbumsOrder]; // БЕЗ СОРТИРОВКИ!
    } else {
        filteredAlbums = Object.keys(allAlbumsData);
    }


    updateAlbumDisplays();
    updateSearchInfo(filteredAlbums.length, '');
}

function hideSearchResults() {
    const overlay = document.getElementById('search-results-overlay');
    if (overlay) {
        overlay.style.display = 'none';
    }
    document.body.style.overflow = '';
}

// Функция для подсветки текста
function highlightSearchText(text, searchTerm) {
    if (!searchTerm) return text;
    const regex = new RegExp(`(${searchTerm})`, 'gi');
    return text.replace(regex, '<span class="search-highlight">$1</span>');
}

