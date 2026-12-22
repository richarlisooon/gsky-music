/* ============================================================================
   Section: player state, navigation history and persistence
   ============================================================================ */

// Сохраняем состояние при обновлении страницы
window.addEventListener('beforeunload', function() {
    savePlayerState();
});
function savePlayerState() {
    if (!currentTrackData) return;
    // Не сохраняем если плеер был намеренно остановлен (смарт деактивирован)
    if (localStorage.getItem('playerStopped') === '1') return;

    // Определяем тип очереди и ID для восстановления
    let queueType = currentContext;
    let queueData = null;
    // Сохраняем ID треков в очереди в зависимости от контекста
    if (currentContext === 'album' && currentAlbumId && albumsData[currentAlbumId]) {
        
        queueData = {
            type: 'album',
            id: currentAlbumId,
            trackIndex: currentTrackIndex,
            trackIds: albumsData[currentAlbumId].tracks.map(t => t.id)
        };
    }
    else if (currentContext === 'rating' && topTracks.length > 0) {
        queueData = {
            type: 'rating',
            trackIds: topTracks.map(t => t.id),
            currentTrackId: currentTrackData?.trackId
        };
    }
    else if (currentContext === 'popular' && popularTracks.length > 0) {
        queueData = {
            type: 'popular',
            trackIds: popularTracks.map(t => t.id),
            currentTrackId: currentTrackData?.trackId
        };
    }
    else if (currentContext === 'favorites' && favorites.length > 0) {
        queueData = {
            type: 'favorites',
            trackIds: favorites.map(t => t.id),
            currentTrackId: currentTrackData?.trackId
        };
    }
    else if (currentContext === 'tagged-playlist' && currentTrackList && currentTrackList.length > 0) {
        queueData = {
            type: 'tagged-playlist',
            trackIds: currentTrackList.map(t => t.id),
            currentTrackId: currentTrackData?.trackId,
            selectedTags: selectedTags // Сохраняем выбранные теги
        };
    }
    else if (currentContext === 'user-playlist' && currentTrackList && currentTrackList.length > 0) {
        queueData = {
            type: 'user-playlist',
            trackIds: currentTrackList.map(t => t.id),
            currentTrackId: currentTrackData?.trackId,
            playlistId: (typeof _detailPlaylistId !== 'undefined') ? _detailPlaylistId : null
        };
    }
    else if (currentContext === 'recent-ratings' && window.recentRatingsTrackList && window.recentRatingsTrackList.length > 0) {
        queueData = {
            type: 'recent-ratings',
            trackIds: window.recentRatingsTrackList.map(t => t.id),
            currentTrackId: currentTrackData?.trackId
        };
    }
    else if (currentContext === 'nav-search' && window.navSearchTrackList && window.navSearchTrackList.length > 0) {
        queueData = {
            type: 'nav-search',
            trackIds: window.navSearchTrackList.map(t => t.id),
            currentTrackId: currentTrackData?.trackId
        };
    }
    else if (currentContext === 'smart' && smartPlayer?.smartPlaylist?.length > 0) {
        queueData = {
            type: 'smart',
            trackIds: smartPlayer.smartPlaylist.map(t => t.id),
            currentTrackId: currentTrackData?.trackId,
            currentIndex: smartPlayer.currentIndex
        };
    }

    const playerState = {
        trackData: {
            trackId: currentTrackData.trackId,
            albumId: currentTrackData.albumId,
            trackIndex: currentTrackData.trackIndex,
            albumTitle: currentTrackData.albumTitle,
            artist: currentTrackData.artist,
            trackTitle: currentTrackData.trackTitle,
            audio: currentTrackData.audio,
            cover: currentTrackData.cover
        },
        currentTime: audioPlayer.currentTime,
        context: currentContext,
        queueData: queueData, // Сохраняем данные очереди
        albumId: currentAlbumId,
        trackIndex: currentTrackIndex,
        timestamp: Date.now(),
        isPlaying: !audioPlayer.paused,
        volume: volumeSlider.value,
        repeatMode: repeatMode,
        isShuffleActive: isShuffleActive,
        shuffleHistory: shuffleHistory,
        shuffleHistoryIndex: shuffleHistoryIndex,
        isTaggedPlaylistActive: isTaggedPlaylistActive,
        selectedTags: selectedTags, // Сохраняем выбранные теги
        isSmartModeActive: isSmartModeActive
    };

    localStorage.setItem('playerState', JSON.stringify(playerState));
}


// Функция сохранения в историю шаффла
function saveToShuffleHistory(trackData, context) {
    // Удаляем все треки после текущего индекса (если мы не в конце истории)
    if (shuffleHistoryIndex < shuffleHistory.length - 1) {
        shuffleHistory = shuffleHistory.slice(0, shuffleHistoryIndex + 1);
    }

    // Проверяем, не является ли трек уже последним в истории
    if (shuffleHistory.length > 0) {
        const lastTrack = shuffleHistory[shuffleHistory.length - 1].track;
        if (lastTrack.audio === trackData.audio) {
            return;
        }
    }

    // Добавляем новый трек в историю
    shuffleHistory.push({
        track: trackData,
        context: context || currentContext,
        timestamp: Date.now()
    });
    shuffleHistoryIndex = shuffleHistory.length - 1;

    // Ограничиваем размер истории
    if (shuffleHistory.length > 50) {
        shuffleHistory.shift();
        shuffleHistoryIndex = Math.max(0, shuffleHistoryIndex - 1);
    }

}
// Сохраняем состояние при смене трека
function saveStateOnTrackChange() {
    savePlayerState();
}

async function restorePlayerState() {
    // Если плеер был намеренно остановлен — не восстанавливаем.
    // Сразу сбрасываем флаг чтобы следующие перезагрузки работали нормально.
    if (localStorage.getItem('playerStopped') === '1') {
        localStorage.removeItem('playerStopped');
        return false;
    }

    const savedState = localStorage.getItem('playerState');
    if (!savedState) return false;

    try {
        const state = JSON.parse(savedState);

        // Проверяем, не устарело ли состояние (более 2 часов)
        if (Date.now() - state.timestamp > 2 * 60 * 60 * 1000) {
            localStorage.removeItem('playerState');
            return false;
        }

        if (!state.trackData || !state.trackData.audio) {
            return false;
        }

        // Восстанавливаем основные параметры
        repeatMode = state.repeatMode || 'off';
        updateRepeatButton();

        isShuffleActive = state.isShuffleActive || false;
        document.querySelectorAll('#shuffleButton, #full-shuffle').forEach(btn => {
            if (btn) btn.classList.toggle('active', isShuffleActive);
        });

        if (state.volume !== undefined) {
            volumeSlider.value = state.volume;
            audioPlayer.volume = state.volume;
            updateVolumeFill();
        }

        if (state.shuffleHistory) {
            shuffleHistory = state.shuffleHistory;
            shuffleHistoryIndex = state.shuffleHistoryIndex || -1;
        }

        if (state.selectedTags) {
            selectedTags = state.selectedTags;
        }

        isTaggedPlaylistActive = state.isTaggedPlaylistActive || false;
        
        // Флаг смарт-режима — восстановится через activate() в блоке case 'smart'

        // ВОССТАНАВЛИВАЕМ КОНТЕКСТ И ОЧЕРЕДЬ
        const queueData = state.queueData;

        if (queueData) {

            switch (queueData.type) {
                case 'album':
                    if (queueData.id && albumsData[queueData.id]) {
                        currentContext = 'album';
                        currentAlbumId = queueData.id;
                        currentTrackList = albumsData[queueData.id].tracks;

                        // Находим трек по ID или индексу
                        if (queueData.trackIndex !== undefined) {
                            currentTrackIndex = queueData.trackIndex;
                        } else {
                            // Ищем по ID трека
                            const trackIndex = albumsData[queueData.id].tracks.findIndex(
                                t => t.id === state.trackData.trackId
                            );
                            if (trackIndex !== -1) currentTrackIndex = trackIndex;
                        }
                    }
                    break;

                case 'rating':
                    // Ждем загрузки topTracks
                    await waitForTracks('rating');
                    if (topTracks.length > 0) {
                        currentContext = 'rating';
                        currentTrackList = topTracks;

                        // Находим трек по ID
                        const trackIndex = topTracks.findIndex(t => t.id === state.trackData.trackId);
                        if (trackIndex !== -1) {
                            currentTrackIndex = trackIndex;
                        }
                    }
                    break;

                case 'popular':
                    await waitForTracks('popular');
                    if (popularTracks.length > 0) {
                        currentContext = 'popular';
                        currentTrackList = popularTracks;

                        const trackIndex = popularTracks.findIndex(t => t.id === state.trackData.trackId);
                        if (trackIndex !== -1) {
                            currentTrackIndex = trackIndex;
                        }
                    }
                    break;

                case 'favorites':
                    await waitForFavorites();
                    if (favorites.length > 0) {
                        currentContext = 'favorites';
                        currentTrackList = favorites;

                        const trackIndex = favorites.findIndex(t => t.id === state.trackData.trackId);
                        if (trackIndex !== -1) {
                            currentTrackIndex = trackIndex;
                        }
                    }
                    break;

                case 'tagged-playlist':
                    await loadAllTracksWithTags();
                    if (allTracksWithTags.length > 0) {
                        // Восстанавливаем плейлист с тегами
                        const playlist = generateTaggedPlaylist();
                        if (playlist.length > 0) {
                            currentContext = 'tagged-playlist';
                            currentTrackList = playlist;

                            const trackIndex = playlist.findIndex(t => t.id === state.trackData.trackId);
                            if (trackIndex !== -1) {
                                currentTrackIndex = trackIndex;
                            }
                        }
                    }
                    break;

                case 'user-playlist':
                    if (queueData?.playlistId && typeof PlaylistsAPI !== 'undefined') {
                        try {
                            const res = await PlaylistsAPI.getTracks(queueData.playlistId);
                            const playlist = res.tracks || [];
                            if (playlist.length > 0) {
                                currentContext = 'user-playlist';
                                currentTrackList = playlist;

                                const trackIndex = playlist.findIndex(t => t.id === state.trackData.trackId);
                                if (trackIndex !== -1) {
                                    currentTrackIndex = trackIndex;
                                }
                            }
                        } catch (e) {}
                    }
                    break;

                case 'nav-search':
                    if (queueData?.trackIds?.length && typeof window.rebuildNavSearchTrackList === 'function') {
                        const list = window.rebuildNavSearchTrackList(queueData.trackIds);
                        if (list.length > 0) {
                            currentContext = 'nav-search';
                            window.navSearchTrackList = list;
                            currentTrackList = list;

                            const trackIndex = list.findIndex(t => t.id === state.trackData.trackId);
                            if (trackIndex !== -1) {
                                currentTrackIndex = trackIndex;
                            }
                        }
                    }
                    break;

                case 'recent-ratings':
                    if (queueData?.trackIds?.length && typeof window.rebuildNavSearchTrackList === 'function') {
                        const list = window.rebuildNavSearchTrackList(queueData.trackIds);
                        if (list.length > 0) {
                            currentContext = 'recent-ratings';
                            window.recentRatingsTrackList = list;
                            currentTrackList = list;

                            const trackIndex = list.findIndex(t => t.id === state.trackData.trackId);
                            if (trackIndex !== -1) {
                                currentTrackIndex = trackIndex;
                            }
                        }
                    }
                    break;

                case 'smart':
                    // Восстанавливаем состояние смарт-плеера только если он был активен при сохранении.
                    // Если пользователь выключил смарт перед перезагрузкой — не включаем снова.
                    if (state.isSmartModeActive) {
                        currentContext = 'smart';
                        window.isSmartModeActive = true;
                        localStorage.setItem('smartModeWasActive', '1');
                        // _state.isActive и кнопка восстановятся в SmartPlayer.init()

                        // Обновляем карточку волны сохранёнными данными трека
                        setTimeout(() => {
                            const td = state.trackData;
                            const waveTitle  = document.getElementById('wave-track-title');
                            MusicAwards.mark(waveTitle?.closest('.smart-player-card'), 'track', td.trackId ?? td.id);
                            const waveArtist = document.getElementById('wave-track-artist');
                            const waveCover  = document.getElementById('wave-track-cover');
                            if (waveTitle)  waveTitle.textContent  = td.trackTitle || '';
                            if (waveArtist) waveArtist.textContent = td.artist || '';
                            if (waveCover && td.cover) waveCover.style.backgroundImage = `url('${td.cover}')`;
                        }, 300);
                    } else {
                        // Смарт был выключен — восстанавливаем только трек, контекст сбрасываем на album
                        // чтобы кнопки next/prev работали в обычном режиме
                        currentContext = 'album';
                        window.isSmartModeActive = false;
                        localStorage.removeItem('smartModeWasActive');
                    }
                    break;
            }
        }

        // Если смарт был выключен до перезагрузки — не восстанавливаем трек и футер
        if (state.context === 'smart' && !state.isSmartModeActive) {
            return false;
        }

        // Восстанавливаем данные трека
        const albumInfo = findAlbumByTrack(state.trackData.audio);

        if (albumInfo) {
            // Не перезаписываем контекст если он уже выставлен switch-блоком выше
            if (!currentContext || currentContext === 'album') {
                currentContext = state.context || 'album';
            }
            currentAlbumId = albumInfo.albumId;
            currentTrackIndex = albumInfo.trackIndex;
            currentTrackData = {
                ...state.trackData,
                albumId: albumInfo.albumId,
                trackIndex: albumInfo.trackIndex
            };
        } else {
            currentTrackData = state.trackData;
        }

        // Устанавливаем источник и время
        audioPlayer.src = state.trackData.audio;
        audioPlayer.currentTime = state.currentTime || 0;

        // Показываем футер
        document.querySelector('footer').classList.add('visible');

        // Обновляем интерфейс
        nowPlayingTitle.textContent = state.trackData.trackTitle;
        MusicAwards.mark(nowPlayingCover, 'track', state.trackData.trackId ?? state.trackData.id);
        if (window.innerWidth > 768 && typeof applyMarquee === 'function') applyMarquee(nowPlayingTitle);
        // Показываем артиста с фитом через единую функцию
        if (typeof applyArtistWithFeat === 'function') {
            applyArtistWithFeat(state.trackData.trackId, state.trackData.artist);
        } else {
            nowPlayingArtist.innerHTML = `<span class="artist-link" onclick="loadUserProfileByUsername('${state.trackData.artist}')">${state.trackData.artist}</span>`;
        }
        if (window.innerWidth > 768 && typeof applyMarquee === 'function') applyMarquee(nowPlayingArtist);

        // Восстанавливаем обложку через setCoverImage чтобы и мини-, и полный плеер получили обложку
        if (state.trackData.cover) {
            if (typeof setCoverImage === 'function') {
                if (nowPlayingCover) {
                    setCoverImage(nowPlayingCover, state.trackData.cover, {});
                }
                // Обновляем полный плеер если он открыт
                if (typeof updateFullPlayer === 'function') {
                    setTimeout(() => updateFullPlayer(), 0);
                }
            } else if (nowPlayingCover) {
                nowPlayingCover.style.backgroundImage = `url('${state.trackData.cover}')`;
            }
        }
    
        // Обновляем Media Session
        updateMediaSessionMetadata(currentTrackData);

        await updateNowPlayingTitleColor(state.trackData);

        // Кэш рейтингов грузится с задержкой 2с — повторяем окраску когда он готов
        const _retryColorTrack = { ...state.trackData };
        setTimeout(async () => {
            if (typeof updateNowPlayingTitleColor === 'function' && window.trackRatingsCache) {
                await updateNowPlayingTitleColor(_retryColorTrack);
            }
        }, 2500);

        if (state.trackData.trackId) {
            updateFavoriteButton(state.trackData.trackId);
        }

        if (audioPlayer.duration) {
            updateDurationDisplay(audioPlayer.currentTime, audioPlayer.duration);
            updateMediaSessionPositionState();
        }

        // Если контекст смарт — обновляем кнопку через публичный API
        if (state.context === 'smart' && window.smartPlayer) {
            smartPlayer.updateButtonState();
        }

        // Воспроизводим, если нужно
        if (state.isPlaying) {
            // Применяем нормализацию ДО play() — как при обычном воспроизведении
            let normReady = true;
            if (typeof window.normalizeTrack === 'function' && state.trackData?.audio) {
                try {
                    normReady = (await window.normalizeTrack(currentTrackData || state.trackData)) !== false;
                } catch (e) {}
            }
            // Нормализация невозможна без жеста (нет AudioContext). Если запустить звук
            // сейчас (браузер может разрешить autoplay после перезагрузки), он пойдёт
            // мимо gain, а на первом клике резко станет тише. Ждём нажатия на play.
            const playPromise = normReady
                ? audioPlayer.play()
                : Promise.reject(new Error('normalization-not-ready'));
            playPromise
                .then(() => {
                    updatePlayButton(true);
                    updateMediaSessionPlaybackState();
                })
                .catch(error => {
                    updatePlayButton(false);
                    // Подсвечиваем кнопку play как подсказку пользователю
                    const playBtn = document.getElementById('playButton');
                    if (playBtn) {
                        playBtn.style.animation = 'pulse 1.5s ease-in-out 3';
                        playBtn.title = 'Нажмите для продолжения';
                    }
                });
        } else {
            updatePlayButton(false);
            updateMediaSessionPlaybackState();
        }

        // Обновляем карусель мобильного плеера после восстановления состояния.
        // Две попытки: mobile-events.js инициализируется с задержкой 100мс,
        // поэтому первая попытка через 300мс, вторая страховочная через 800мс.
        const _tryRebuildCarousel = () => {
            if (window.innerWidth <= 768 && typeof window.updatePlayerSideCards === 'function') {
                window.updatePlayerSideCards();
                return true;
            }
            return false;
        };
        setTimeout(() => { if (!_tryRebuildCarousel()) setTimeout(_tryRebuildCarousel, 500); }, 300);

        return true;

    } catch (error) {
        localStorage.removeItem('playerState');
        return false;
    }
}
// Сохраняем историю в sessionStorage (живет до закрытия вкладки)
function saveHistory() {
    sessionStorage.setItem('pageHistory', JSON.stringify(pageHistory));
}

// Загружаем историю
function loadHistory() {
    const saved = sessionStorage.getItem('pageHistory');
    if (saved) {
        pageHistory = JSON.parse(saved);
    } else {
        pageHistory = [];
    }
}

// Очищаем историю (например, при выходе)
function clearHistory() {
    pageHistory = [];
    sessionStorage.removeItem('pageHistory');
}
function addToHistory(pageId) {
    // Не добавляем дубликаты подряд
    if (pageHistory.length === 0 || pageHistory[pageHistory.length - 1] !== pageId) {
        pageHistory.push(pageId);

        // Ограничиваем размер истории (максимум 50 шагов)
        if (pageHistory.length > 50) {
            pageHistory = pageHistory.slice(-50);
        }

        saveHistory();
    }
}

/* ============================================================================
   Section: API requests and server data
   ============================================================================ */

async function fetchAlbumsFromAPI() {
    try {
        const response = await fetch('../api/get_albums.php', { cache: 'no-cache' });
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await response.json();
        
        if (!data.success || !data.data) {
            throw new Error(data.error || 'Invalid data format');
        }
        
        return data.data;
    } catch (error) {
        throw error;
    }
}

async function getUsersData() {
    try {
        const response = await fetch('../api/get_users.php');
        if (!response.ok) throw new Error('Network response was not ok');
        const data = await response.json();
        return (data.success && data.data) ? data.data : [];
    } catch (error) {
        return [];
    }
}

async function incrementTrackPlayCount(trackId) {
    try {
        const cu = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
        const response = await fetch('../api/track_play.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ track_id: trackId, user_id: cu ? cu.id : null })
        });

        if (!response.ok) {
            throw new Error('Failed to increment play count');
        }

        const data = await response.json();
        EventBus.emit(EventBus.EVENTS.TRACK_PLAYED, { trackId, playCount: data.play_count });
    } catch (error) {
    }
}

// Загрузка популярных треков с пагинацией
async function apiGetPopularTracks(offset = null, limit = null) {
    try {
        let url = '../api/get_popular_tracks.php';
        if (offset !== null && limit !== null) {
            url += `?offset=${offset}&limit=${limit}`;
        }
        const response = await fetch(url);
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (!data.success) {
            throw new Error(data.error || 'Failed to load popular tracks');
        }

        // Заполняем featCache из ответа — не нужен отдельный запрос
        const tracks = data.data || [];
        if (window.featCache) {
            tracks.forEach(t => {
                if (t.id && window.featCache[t.id] === undefined) {
                    window.featCache[t.id] = t.feat_artists
                        ? t.feat_artists.split(', ').filter(Boolean)
                        : [];
                }
            });
        }
        
        // Если пагинация — возвращаем весь объект
        if (offset !== null && limit !== null) {
            return data;
        }
        
        return tracks;
        
    } catch (error) {
        throw error;
    }
}
async function loadFavoriteTracks() {
    try {
        const currentUser = getCurrentUser();
        if (!currentUser) {
            return;
        }

        const response = await fetch(`../api/get.php?user_id=${currentUser.id}`);
        if (!response.ok) throw new Error('Failed to load favorites');

        const data = await response.json();
        if (data.success) {
            favorites = data.data;
            displayFavoriteTracks(favorites);
            updateFavoriteButton(data.data);
        }
    } catch (error) {
    }
}
async function uploadFile(file, targetPath) {
    const formData = new FormData();
    formData.append('file', file);      // Файл пойдет в $_FILES
    formData.append('path', targetPath); // Путь пойдет в $_POST['path']

    const response = await fetch('../api/upload_file.php', {
        method: 'POST',
        body: formData // Для FormData заголовок Content-Type ставить НЕ НУЖНО
    });

    const result = await response.json();
    if (!result.success) {
        throw new Error(result.error || 'Upload failed');
    }
    return result;
}

// Создание альбома и треков
async function saveAlbumToDB(albumData, tracksData, mergeAlbumIds = [], mergePositions = {}) {
    // 1. Создаем альбом
    const albumRes = await fetch('../api/add_album.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(albumData)
    });
    const albumResult = await albumRes.json();
    if (!albumResult.success) {
        throw new Error('Album save failed: ' + (albumResult.error || 'unknown error'));
    }

    // 2. Добавляем треки, передавая album_id созданного альбома
    const tracksRes = await fetch('../api/add_tracks.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            album_id: albumResult.album_id,
            from_user_id: (() => { try { return getCurrentUser()?.id; } catch(e) { return null; } })(),
            // Уже вышедшие синглы, которые переезжают в этот альбом (их отдельные релизы удаляются)
            merge_album_ids: mergeAlbumIds,
            // Номер сингла в альбоме: { album_id: позиция }
            merge_positions: mergePositions,
            // Время выхода (ISO, UTC) или null — опубликовать сразу
            publish_at: albumData.publish_at || null,
            tracks: tracksData
        })
    });

    return await tracksRes.json();
}
async function updateProfile(username, password) {
    const currentUser = getCurrentUser();
    const response = await fetch('../api/update_profile.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            user_id:  currentUser ? currentUser.id : null,
            username: username,
            password: password
        })
    });

    return await response.json();
}
async function apiRegister(username, password, confirmPassword) {
    try {
        
        const response = await fetch('../api/register.php', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                username: username,
                password: password,
                confirm_password: confirmPassword
            })
        });
 
        // ✅ ИСПРАВЛЕНИЕ 1: Сначала пробуем получить JSON, независимо от статуса
        let data;
        try {
            data = await response.json();
        } catch (e) {
            throw new Error('Invalid response from server');
        }
 
        // ✅ ИСПРАВЛЕНИЕ 2: Проверяем success в JSON, а не response.ok
        // Потому что пользователь может быть создан, но скрипт выбросить 500 ошибку потом
        if (data.success) {
            return data;  // Возвращаем успех, даже если response.ok = false
        }
 
        // Если success = false, показываем ошибку
        if (data.error) {
            throw new Error(data.error);
        }
 
        // На случай, если нет success и нет error
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
 
        throw new Error('Unknown error');
 
    } catch (error) {
        throw error;
    }
}
async function apiUploadAvatar(file, userId) {
    const formData = new FormData();
    formData.append('avatar', file);    // Поле должно называться 'avatar', как в PHP ($_FILES['avatar'])
    formData.append('user_id', userId); // Передаем ID пользователя для PHP ($_POST['user_id'])

    const response = await fetch('../api/upload_avatar.php', {
        method: 'POST',
        // Заголовки Content-Type для FormData браузер ставит сам!
        body: formData
    });

    if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Ошибка загрузки на сервер');
    }

    return await response.json(); // Возвращает { success: true, avatarUrl: "..." }
}
async function apiRateSong(ratingPayload) {
    const response = await fetch('../api/rate_song.php', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(ratingPayload)
    });

    if (!response.ok) {
        const errorText = await response.text();
        let errorMessage;
        try {
            const errorData = JSON.parse(errorText);
            errorMessage = errorData.error;
        } catch (e) {
            errorMessage = errorText;
        }
        throw new Error(errorMessage || `Ошибка сервера: ${response.status}`);
    }

    return await response.json();
}
async function apiGetAlbumRatings() {
    const response = await fetch('../api/get_album_ratings.php');

    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Ошибка загрузки рейтингов альбомов');
    }

    const data = await response.json();
    if (!data.success) {
        throw new Error(data.error || 'Неверный формат данных от сервера');
    }

    return data.data; // Возвращаем только массив альбомов
}
// ─── ЛАЙКИ РЕЛИЗОВ (АЛЬБОМОВ) ───────────────────────────────
async function apiToggleAlbumLike(albumId, userId, action = null) {
    const response = await fetch('../api/toggle_album_like.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ album_id: albumId, user_id: userId, action })
    });

    if (!response.ok) {
        let errorMessage;
        try {
            const errorData = await response.json();
            errorMessage = errorData.error;
        } catch (e) {}
        throw new Error(errorMessage || `Ошибка сервера: ${response.status}`);
    }

    return await response.json();
}

async function apiCheckAlbumLike(albumId, userId) {
    const response = await fetch(`../api/check_album_like.php?album_id=${albumId}&user_id=${userId}`);

    if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
    }

    return await response.json();
}

async function apiGetLikedAlbums(userId) {
    const response = await fetch(`../api/get_liked_albums.php?user_id=${userId}`);

    if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    if (!data.success) {
        throw new Error(data.error || 'Ошибка загрузки понравившихся релизов');
    }

    return data.data;
}

// Чистый API запрос для загрузки видео
async function apiUploadVideo(videoData) {
    const response = await fetch('../api/upload_video.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(videoData)
    });
    const data = await response.json();
    if (!data.success) throw new Error(data.error || 'Upload failed');
    return data;
}

async function apiGetUsers() {
    const response = await fetch('../api/get_users.php');
    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
    const data = await response.json();
    const users = Array.isArray(data) ? data : data.success && data.data;
    if (Array.isArray(users)) {
        window.NickColors?.sync(users);
        return users;
    }
    throw new Error(data.error || 'Invalid data format from server');
}

async function apiGetUserProfile(userId) {
    const response = await fetch(`../api/get_user_profile.php?id=${encodeURIComponent(userId)}`);

    if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();

    if (!data.success) {
        throw new Error(data.error || 'Failed to load user profile');
    }

    return data.data; // Возвращаем только данные профиля
}
async function apiCheckAuth(userId) {
    const response = await fetch('../api/check_auth.php', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ id: userId })
    });

    if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
    }

    const text = await response.text();

    // Проверяем, не пустой ли ответ
    if (!text || text.trim() === '') {
        throw new Error('Empty response from server');
    }

    // Пытаемся распарсить JSON
    try {
        return JSON.parse(text);
    } catch (e) {
        throw new Error('Server response is not valid JSON');
    }
}

async function apiLogin(username, password) {
    const response = await fetch('../api/login.php', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            username: username,
            password: password
        })
    });

    if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();

    // Проверяем структуру ответа
    if (!data || typeof data !== 'object') {
        throw new Error('Invalid server response');
    }

    return data;
}

async function getRatedTracks(userId) {
    try {
        const response = await fetch(`../api/get_rated_tracks.php?user_id=${userId}`);
        if (!response.ok) throw new Error('Failed to fetch rated tracks');
        const data = await response.json();
        return data.success ? data.ratedTracks : [];
    } catch (error) {
        return [];
    }
}


// Загружает ВСЕ треки постранично, возвращает полный массив
async function apiGetAllTracksPaged() {
    const allTracks = [];
    let offset = 0;
    const batchSize = 500;
    while (true) {
        const response = await fetch(`../api/get_all_tracks.php?offset=${offset}&limit=${batchSize}`);
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        const data = await response.json();
        if (!data.success) throw new Error(data.error || 'Invalid response');
        const batch = data.data || [];
        allTracks.push(...batch);
        if (!data.has_more || batch.length === 0) break;
        offset += batch.length;
    }
    return allTracks;
}

async function apiGetTrackRating(trackId) {
    const response = await fetch(`../api/get_track_rating.php?track_id=${trackId}`);

    if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();

    if (!data.success) {
        throw new Error(data.error || 'Failed to get track rating');
    }

    return data.rating; // Возвращаем только рейтинг
}
async function apiGetAllTracksRatings() {
    const response = await fetch('../api/get_all_tracks_ratings.php');

    if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();

    if (!data.success) {
        throw new Error(data.error || 'Failed to load track ratings');
    }

    return data.tracks; // Возвращаем массив треков с рейтингами
}
// Загрузка топ треков с пагинацией
// Без параметров — возвращает все треки (обратная совместимость)
// С offset/limit — возвращает {success, data, total, has_more}
async function apiGetTopTracks(offset = null, limit = null) {
    let url = '../api/get_top_tracks.php';
    if (offset !== null && limit !== null) {
        url += `?offset=${offset}&limit=${limit}`;
    }
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
    const data = await response.json();

    // Заполняем featCache из ответа — не нужен отдельный запрос
    const tracks = Array.isArray(data) ? data : (data.data || []);
    if (window.featCache && tracks.length) {
        tracks.forEach(t => {
            if (t.id && window.featCache[t.id] === undefined) {
                window.featCache[t.id] = t.feat_artists
                    ? t.feat_artists.split(', ').filter(Boolean)
                    : [];
            }
        });
    }

    // Обратная совместимость: если вернулся массив (без пагинации)
    if (Array.isArray(data)) {
        return data;
    }
    return data;
}

async function checkFavoriteStatus(trackId) {
    try {
        const currentUser = getCurrentUser();
        if (!currentUser) return null;
        
        const response = await fetch(`../api/check_favorite.php?track_id=${trackId}&user_id=${currentUser.id}`);
        if (response.ok) {
            return await response.json(); // Возвращает { isFavorite: true/false }
        }
    } catch (error) {
    }
    return null;
}
// ─── ГЛАВНАЯ СТРАНИЦА: последние оценки / достижения ────────
async function apiGetRecentRatings(limit = 20) {
    const response = await fetch(`../api/get_recent_ratings.php?limit=${limit}`);
    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
    const data = await response.json();
    if (!data.success) throw new Error(data.error || 'Ошибка загрузки последних оценок');
    return data.ratings;
}

async function apiGetRecentAchievements(limit = 10, latestId = null) {
    let viewerId = 0;
    try { viewerId = getCurrentUser()?.id || 0; } catch (e) {}
    const cursor = latestId == null ? '' : '&latest_id=' + latestId;
    const response = await fetch(`../api/get_recent_achievements.php?limit=${limit}&viewer_id=${viewerId}${cursor}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
    const data = await response.json();
    if (!data.success) throw new Error(data.error || 'Ошибка загрузки последних достижений');
    return data.unchanged ? null : data.achievements;
}
