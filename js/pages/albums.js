/* ============================================================================
   Section: releases catalog, filters and album details
   ============================================================================ */

// Отдельный полный список треков для позиций в деталях альбома
// Не зависит от topTracks, который подгружается лениво на странице рейтинга
let albumDetailRanks = [];
let albumDetailRanksLoaded = false;

async function loadAlbumDetailRanks() {
    if (albumDetailRanksLoaded) return albumDetailRanks;
    try {
        const resp = await fetch('../api/get_top_tracks.php');
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const data = await resp.json();
        albumDetailRanks = Array.isArray(data) ? data : (data.data || []);
        albumDetailRanksLoaded = true;
    } catch (e) {
        albumDetailRanks = [];
    }
    return albumDetailRanks;
}

// Текущий режим сортировки ('date' по умолчанию)
let currentAlbumsSort = 'date';

// Фильтр по типу релиза: 'all' | 'single' | 'ep' | 'album'
// single: 1–2 трека, ep: 2–3 трека, album: 4+ треков
let releasesActiveType = 'all';

// ── Фильтр «Не оценено»: показывает только релизы, где есть хотя бы один
// трек, который текущий пользователь ещё не оценил ──
let releasesUnratedOnly = false;
let _releasesRatedAudioSet = null;

async function toggleReleasesUnratedFilter(btn) {
    const currentUser = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
    if (!currentUser) {
        if (typeof showPlayNotification === 'function') showPlayNotification('Требуется вход', 'Войдите, чтобы видеть неоценённые треки', 'warning');
        return;
    }
    releasesUnratedOnly = !releasesUnratedOnly;
    if (btn) btn.classList.toggle('active', releasesUnratedOnly);

    if (releasesUnratedOnly && !_releasesRatedAudioSet) {
        try {
            const rated = await getRatedTracks(currentUser.id);
            _releasesRatedAudioSet = new Set(rated.map(r => r.song_id));
        } catch (e) {
            _releasesRatedAudioSet = new Set();
        }
    }
    applyReleasesFilter();
}

function _albumHasUnratedTrack(album) {
    if (!album || !album.tracks || !_releasesRatedAudioSet) return false;
    return album.tracks.some(t => t.audio && !_releasesRatedAudioSet.has(t.audio));
}

function getAlbumType(album) {
    const n = album.tracks ? album.tracks.length : 0;
    if (n >= 4) return 'album';
    if (n === 2 || n === 3) return 'ep';
    return 'single';
}

// Рендерит фит-подпись альбома с ОТДЕЛЬНОЙ кликабельной ссылкой на каждого
// гостя — album.feat_artist может быть списком через ", " (синглы/EP с
// разными фит-гостями на разных треках), единая ссылка на весь список вела
// бы в никуда (искала бы юзера с ником "A, B").
function renderAlbumFeatLabel(album, searchTerm) {
    if (!album.feat_artist) return '';
    const names = album.feat_artist.split(', ').filter(Boolean);
    const linksHtml = names.map(name => {
        const safeName = name.replace(/'/g, "\\'");
        const displayName = searchTerm ? highlightSearchText(name, searchTerm) : name;
        return `<span class="artist-link" onclick="event.stopPropagation(); openArtistProfile('${safeName}')">${displayName}</span>`;
    }).join(', ');
    const fullClass = album.feat_is_full ? ' feat-label-full' : '';
    return `<span class="feat-label${fullClass}"> feat. ${linksHtml}</span>`;
}

function setReleasesType(type, btn) {
    releasesActiveType = type;
    // Кнопка «Не оценено» — это отдельный независимый фильтр, а не тип релиза,
    // поэтому она не должна гаснуть при переключении вкладок синглы/EP/альбомы
    document.querySelectorAll('.releases-type-btn:not(.releases-unrated-btn)').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    applyReleasesFilter();
}

// Обратная сортировка
let albumsSortReversed = false;

// Sort dropdown state
let releasesSortDropdownOpen = false;

const sortLabels = {
    date: 'Дата',
    rating: 'Рейтинг',
    plays: 'Прослуш.'
};

const sortIcons = {
    date: '<svg class="ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>',
    rating: '<svg class="ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>',
    plays: '<svg class="ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>'
};

// Открытие/закрытие sort dropdown
function toggleReleasesSortDropdown() {
    releasesSortDropdownOpen = !releasesSortDropdownOpen;
    const dropdown = document.getElementById('releases-sort-dropdown');
    const btn = document.getElementById('releases-sort-toggle-btn');
    if (dropdown) dropdown.classList.toggle('open', releasesSortDropdownOpen);
    if (btn) btn.classList.toggle('open', releasesSortDropdownOpen);
}

// Закрытие при клике вне
document.addEventListener('click', function(e) {
    const wrap = document.getElementById('releases-sort-dropdown-wrap');
    if (wrap && !wrap.contains(e.target) && releasesSortDropdownOpen) {
        releasesSortDropdownOpen = false;
        const dropdown = document.getElementById('releases-sort-dropdown');
        const btn = document.getElementById('releases-sort-toggle-btn');
        if (dropdown) dropdown.classList.remove('open');
        if (btn) btn.classList.remove('open');
    }
});

// Инициализация кнопки toggle
document.addEventListener('DOMContentLoaded', function() {
    const toggleBtn = document.getElementById('releases-sort-toggle-btn');
    if (toggleBtn) {
        toggleBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            toggleReleasesSortDropdown();
        });
    }
});

// Выбор сортировки из dropdown
function setAlbumsSortDropdown(mode, clickedBtn) {
    // Обновляем визуал в dropdown
    const checkSvg = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="var(--bg-primary, #0a0a14)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>';
    document.querySelectorAll('.releases-sort-item[data-sort]').forEach(item => {
        const isActive = item.dataset.sort === mode;
        item.classList.toggle('active', isActive);
        const check = item.querySelector('.releases-sort-check');
        if (check) check.innerHTML = isActive ? checkSvg : '';
    });

    // Обновляем label + иконку на кнопке
    const label = document.getElementById('releases-sort-label');
    if (label) label.innerHTML = (sortIcons[mode] || '') + ' ' + (sortLabels[mode] || mode);

    // Вызываем основную функцию сортировки
    setAlbumsSort(mode);
}

// Переключение обратного порядка из dropdown
function toggleAlbumsSortReverse() {
    albumsSortReversed = !albumsSortReversed;
    const toggle = document.getElementById('releases-sort-reverse-toggle');
    if (toggle) toggle.classList.toggle('active', albumsSortReversed);

    // Обратная совместимость со старой кнопкой
    const btn = document.getElementById('albums-sort-reverse-btn');
    if (btn) btn.classList.toggle('active', albumsSortReversed);

    setAlbumsSort(currentAlbumsSort);
}

// Кеш рейтингов альбомов { albumId: rating }
let albumRatingsCache = {};

function setAlbumsSort(mode) {
    currentAlbumsSort = mode;

    // Обновляем активную кнопку (обратная совместимость со старыми .sort-btn)
    document.querySelectorAll('#albums-sort-buttons .sort-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.sort === mode);
    });

    // При lazy loading не все карточки могут быть в DOM — всегда делаем полный перерендер
    updateAlbumDisplays();
}
function getSortedAlbumIds() {
    const ids = [...filteredAlbums];

    if (currentAlbumsSort === 'rating') {
        const sorted = ids.sort((a, b) => {
            const ra = albumRatingsCache[a] ?? -1;
            const rb = albumRatingsCache[b] ?? -1;
            return rb - ra;
        });
        return albumsSortReversed ? sorted.reverse() : sorted;
    }

    // ✅ Сортировка по суммарным прослушиваниям альбома
    if (currentAlbumsSort === 'plays') {
        const sorted = ids.sort((a, b) => {
            const albumA = allAlbumsData[a];
            const albumB = allAlbumsData[b];
            const totalA = albumA?.tracks?.reduce((sum, t) => sum + (t.plays || 0), 0) ?? 0;
            const totalB = albumB?.tracks?.reduce((sum, t) => sum + (t.plays || 0), 0) ?? 0;
            return totalB - totalA;
        });
        return albumsSortReversed ? sorted.reverse() : sorted;
    }

    // date — по убыванию ID (новые сначала)
    const sorted = ids.sort((a, b) => parseInt(b) - parseInt(a));
    return albumsSortReversed ? sorted.reverse() : sorted;
}

// ✅ НОВАЯ: Функция для отображения даты в цифровом формате (YYYY-MM-DD)
function formatDateNumeric(dateString) {
    if (!dateString) return 'N/A';
    // Если дата уже в формате YYYY-MM-DD, просто возвращаем её
    if (dateString.match(/^\d{4}-\d{2}-\d{2}$/)) {
        return dateString;
    }
    // Если нужно преобразовать из другого формата
    try {
        const [year, month, day] = dateString.split('-');
        return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    } catch (e) {
        return dateString;
    }
}

// Lazy loader для альбомов
let _albumsLazyObserver = null;
const ALBUMS_BATCH_SIZE = 16;

function updateAlbumDisplays() {
    const albumsContainer = document.querySelector('.albums-grid');
    if (!albumsContainer) return;

    // Сохраняем состояние фокуса поиска
    const searchInput = document.getElementById('releases-search');
    const wasFocused = document.activeElement === searchInput;
    const selectionStart = wasFocused ? searchInput.selectionStart : null;
    const selectionEnd   = wasFocused ? searchInput.selectionEnd   : null;

    albumsContainer.innerHTML = '';

    // Отключаем предыдущий observer
    if (_albumsLazyObserver) {
        _albumsLazyObserver.disconnect();
        _albumsLazyObserver = null;
    }

    // Устанавливаем активную кнопку при первом рендере
    document.querySelectorAll('#albums-sort-buttons .sort-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.sort === currentAlbumsSort);
    });

    if (filteredAlbums.length === 0) {
        albumsContainer.innerHTML = `
            <div class="no-albums-message">
                <svg viewBox="0 0 100 100" width="80" height="80">
                    <circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" stroke-width="2" opacity="0.3"/>
                    <path d="M35 50 Q50 35 65 50 Q50 65 35 50" fill="none" stroke="currentColor" stroke-width="2"/>
                </svg>
                <p>No releases found matching your search</p>
            </div>
        `;
    } else {
        const searchTerm = searchInput ? searchInput.value.toLowerCase().trim() : '';
        const hasSearch  = searchTerm.length > 0;
        const sortedAlbums = getSortedAlbumIds();
        let rendered = 0;

        function buildAlbumCard(albumId) {
            const album = allAlbumsData[albumId];
            if (!album) return null;

            const albumCard = document.createElement('div');
            albumCard.className = 'album-card';
            albumCard.setAttribute('data-album-id', albumId);

            let matchedTracks = [];
            if (hasSearch) {
                matchedTracks = album.tracks.filter(track =>
                    track.title.toLowerCase().includes(searchTerm) ||
                    track.artist.toLowerCase().includes(searchTerm)
                );
            }

            albumCard.innerHTML = `
                    <div class="album-card-inner${MusicAwards.className('album', albumId)}" ${ReleaseThemes.attrs(albumId)}>
                        <div class="album-cover-wrapper">
                            <div class="album-cover" style="background-image: url('${album.cover}')"></div>
                            <div class="album-overlay"></div>
                            <div class="album-rating">
                                <span class="rating-value" data-album-rating>0.0</span><span class="rating-icon"><svg class="ico" width="12" height="12" viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg></span>
                            </div>
                        </div>
                        <div class="album-info">
                            <div class="album-title">${highlightSearchText(album.title, searchTerm)}</div>
                            <div class="album-artist">
                                <span class="artist-link" onclick="openArtistProfile('${album.artist}')">
                                    ${highlightSearchText(album.artist, searchTerm)}
                                </span>${renderAlbumFeatLabel(album, searchTerm)}
                            </div>
                            <div class="album-meta">
                                <span class="track-count">${album.tracks.length} track${album.tracks.length !== 1 ? 's' : ''}</span>
                                <span class="meta-separator meta-separator-rating">•</span>
                                <span class="album-meta-rating"><span class="rating-value" data-album-rating>0.0</span><span class="rating-icon"><svg class="ico" width="12" height="12" viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg></span></span>
                                <span class="meta-separator meta-separator-rating">•</span>
                                <span class="album-date">${formatDateNumeric(album.release_date)}</span>
                            </div>
                        </div>
                    </div>
                `;

            albumCard.addEventListener('click', function(e) {
                if (!e.target.closest('.artist-link')) {
                    showAlbumDetail(albumId);
                }
            });

            // Если рейтинг уже в кеше — сразу подставляем
            if (albumRatingsCache[albumId] != null) {
                const val = parseFloat(albumRatingsCache[albumId]);
                const colorClass = _albumRatingClass(val);
                albumCard.querySelectorAll('.rating-value').forEach(el => {
                    el.textContent = val.toFixed(1);
                    el.className = 'rating-value ' + colorClass;
                });
                albumCard.querySelectorAll('.rating-icon').forEach(el => {
                    el.className = 'rating-icon ' + colorClass;
                });
                const ratingBadge = albumCard.querySelector('.album-rating');
                if (ratingBadge) {
                    ratingBadge.classList.remove('bronze', 'silver', 'gold', 'legendary');
                    const tierMap = { 'bronze-text': 'bronze', 'silver-text': 'silver', 'gold-text': 'gold', 'legendary-text': 'legendary' };
                    if (tierMap[colorClass]) ratingBadge.classList.add(tierMap[colorClass]);
                }
            }

            return albumCard;
        }

        function renderBatch() {
            const batch = sortedAlbums.slice(rendered, rendered + ALBUMS_BATCH_SIZE);
            batch.forEach(albumId => {
                const card = buildAlbumCard(albumId);
                if (card) albumsContainer.appendChild(card);
            });
            rendered += batch.length;

            if (rendered < sortedAlbums.length) {
                attachAlbumsSentinel();
            }
        }

        function attachAlbumsSentinel() {
            const old = albumsContainer.querySelector('.albums-lazy-sentinel');
            if (old) old.remove();

            const sentinel = document.createElement('div');
            sentinel.className = 'albums-lazy-sentinel';
            sentinel.style.cssText = 'height:1px;width:100%;grid-column:1/-1;';
            albumsContainer.appendChild(sentinel);

            _albumsLazyObserver = new IntersectionObserver((entries) => {
                if (entries[0].isIntersecting) {
                    _albumsLazyObserver.disconnect();
                    _albumsLazyObserver = null;
                    sentinel.remove();
                    renderBatch();
                }
            }, { rootMargin: '300px' });

            _albumsLazyObserver.observe(sentinel);
        }

        // Первый батч — сразу
        renderBatch();
    }

    // Восстанавливаем фокус поиска
    if (wasFocused && searchInput) {
        searchInput.focus();
        if (selectionStart !== null && selectionEnd !== null) {
            searchInput.setSelectionRange(selectionStart, selectionEnd);
        }
    }

    // Загружаем рейтинги
    return loadAlbumRatings();
}


async function loadTrackRatings(albumId) {
    const album = allAlbumsData[albumId];
    if (!album || !album.tracks) return {};

    const results = {};
    await Promise.all(album.tracks.map(async (track) => {
        if (!track.id) return;
        try {
            const rating = await apiGetTrackRating(track.id);
            results[track.id] = { averageRating: rating };
        } catch (e) {
            // трек без рейтинга — пропускаем
        }
    }));
    return results;
}

// ─── ЛАЙК РЕЛИЗА ────────────────────────────────────────────
function updateAlbumLikeButton(isLiked) {
    const btn = document.getElementById('adp-like-btn');
    if (!btn) return;
    btn.classList.toggle('liked', !!isLiked);
    const icon = document.getElementById('adp-like-icon');
    if (icon) icon.setAttribute('fill', isLiked ? 'currentColor' : 'none');
    btn.title = isLiked ? 'Убрать из понравившихся' : 'Нравится';
}

async function toggleCurrentAlbumLike() {
    const albumId = sessionStorage.getItem('lastAlbumId');
    if (!albumId) return;

    const currentUser = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
    if (!currentUser) {
        if (typeof showPlayNotification === 'function') {
            showPlayNotification('Ошибка', 'Войдите, чтобы отмечать понравившиеся релизы', 'error');
        }
        return;
    }

    const btn = document.getElementById('adp-like-btn');
    const wasLiked = btn ? btn.classList.contains('liked') : false;

    // Оптимистичное обновление интерфейса
    updateAlbumLikeButton(!wasLiked);

    try {
        const res = await apiToggleAlbumLike(albumId, currentUser.id);
        if (res && res.success) {
            updateAlbumLikeButton(!!res.isLiked);
            const titleEl = document.getElementById('album-detail-title');
            const albumTitle = titleEl ? titleEl.textContent : 'Альбом';
            if (typeof showPlayNotification === 'function') {
                showPlayNotification(
                    res.isLiked ? 'Добавлено в понравившиеся' : 'Убрано из понравившихся',
                    albumTitle,
                    'success'
                );
            }
        } else {
            updateAlbumLikeButton(wasLiked);
        }
    } catch (e) {
        // Откатываем интерфейс при ошибке
        updateAlbumLikeButton(wasLiked);
        if (typeof showPlayNotification === 'function') {
            showPlayNotification('Ошибка', 'Не удалось обновить лайк', 'error');
        }
    }
}

function closeAlbumDetail() {
  const modal = document.getElementById('album-detail-page');
  if (!modal) return;
  modal.classList.remove('adp-open');
  modal.style.zIndex = '';  // сброс z-index
  if (typeof setCoverThemeSource === 'function') setCoverThemeSource('album', null);
  if (typeof updateProfileCoverTheme === 'function') updateProfileCoverTheme();
  if (typeof updateBottomMenuVisibility === 'function') updateBottomMenuVisibility();

  const overUserProfile = sessionStorage.getItem('albumDetailOverUserProfile') === '1';
  sessionStorage.removeItem('albumDetailOverUserProfile');

  if (!overUserProfile) {
    // Снимаем фиксацию только если мы сами её ставили
    const savedY = parseInt(sessionStorage.getItem('albumDetailScrollY') || '0', 10);
    document.body.style.top = `-${savedY}px`;
    document.body.style.position = '';
    document.body.style.top = '';
    document.body.style.width = '';
    window.scrollTo({ top: savedY, behavior: 'instant' });
  }

  setTimeout(() => {
    modal.style.display = 'none';
  }, 350);

  // Восстанавливаем URL
  const returnPage = sessionStorage.getItem('albumDetailReturnPage');
  sessionStorage.removeItem('albumDetailReturnPage');

  const pageToUrl = {
    'main-page': 'main',
    'albums-page': 'albums',
    'rating-page': 'rating',
    'rewards-page': 'rewards',
    'rate-page': 'rate',
    'profile-page': 'profile',
    'users-page': 'users',
    'videos-page': 'videos',
  };

  const urlPage = returnPage
    ? (pageToUrl[returnPage] || returnPage.replace('-page', ''))
    : 'albums';

  if (typeof updateUrl === 'function') {
    updateUrl(urlPage);
  } else if (history.pushState) {
    history.pushState(null, null, `#${urlPage}`);
  }
}


let _showAlbumDetailInProgress = null;

async function showAlbumDetail(albumId) {
    // Защита от двойного вызова с одним и тем же albumId
    if (_showAlbumDetailInProgress === albumId) {
        return;
    }
    _showAlbumDetailInProgress = albumId;

      // Если модалка уже открыта — только обновляем данные, не трогаем скролл/URL
      const modal = document.getElementById('album-detail-page');
      const isAlreadyOpen = modal && modal.classList.contains('adp-open');

      if (!isAlreadyOpen) {
        // Определяем, открыт ли user-profile поверх всего
        const userProfileOpen = (() => {
          const up = document.getElementById('user-profile-page');
          return up && up.classList.contains('adp-open');
        })();

        sessionStorage.setItem('albumDetailOverUserProfile', userProfileOpen ? '1' : '0');

        if (!userProfileOpen) {
          // Обычный режим — фиксируем фон
          const scrollY = window.scrollY;
          sessionStorage.setItem('albumDetailScrollY', scrollY);
          sessionStorage.setItem('scrollY_albums-page', scrollY);
          document.body.style.position = 'fixed';
          document.body.style.top = `-${scrollY}px`;
          document.body.style.width = '100%';
        }

        // Запоминаем страницу возврата
        const currentPage = typeof getCurrentPageId === 'function' ? getCurrentPageId() : null;
        if (currentPage && currentPage !== 'album-detail-page') {
          sessionStorage.setItem('albumDetailReturnPage', currentPage);
        }
      
        // Обновляем URL — после фиксации фона
        if (typeof updateUrlWithParams === 'function') {
          updateUrlWithParams('albums', { id: albumId });
        }
      }
    
      const album = albumsData[albumId];
      if (!album) {
        return;
      }
    sessionStorage.setItem('lastAlbumId', albumId);
    const albumDetailCover  = document.getElementById('album-detail-cover');
    MusicAwards.mark(albumDetailCover, 'album', albumId);
    ReleaseThemes.mark(modal?.querySelector('.adp-bg-overlay'), albumId);
    const albumDetailTitle  = document.getElementById('album-detail-title');
    const albumDetailArtist = document.getElementById('album-detail-artist');
    const tracksContainer   = document.getElementById('album-tracks');
    if (typeof updateAlbumTheme === 'function') updateAlbumTheme(album.cover);
    if (typeof setCoverThemeSource === 'function') setCoverThemeSource('album', album.cover);
    if (typeof updateProfileCoverTheme === 'function') updateProfileCoverTheme();
    if (albumDetailCover)  albumDetailCover.style.backgroundImage = `url('${album.cover}')`;
    if (albumDetailTitle)  albumDetailTitle.textContent = album.title;
    if (albumDetailArtist) {
        const featLabel = renderAlbumFeatLabel(album, '');
        albumDetailArtist.innerHTML = `<span class="adp-artist-name" onclick="openArtistProfile('${album.artist}')">${album.artist}</span>${featLabel}`;
    }

    // Заполняем hero элементы
    const adpBg = document.getElementById('adp-bg');
    const adpGlow = document.getElementById('adp-cover-glow');
    if (adpBg) adpBg.style.backgroundImage = `url('${album.cover}')`;
    if (adpGlow) adpGlow.style.backgroundImage = `url('${album.cover}')`;
    const trackCount = album.tracks ? album.tracks.length : 0;
    const countEl = document.getElementById('adp-track-count');
    if (countEl) countEl.textContent = `${trackCount} ${trackCount === 1 ? 'ТРЕК' : trackCount < 5 ? 'ТРЕКА' : 'ТРЕКОВ'}`;
    const backBtn = document.getElementById('adp-back-btn');
    if (backBtn) backBtn.onclick = () => closeAlbumDetail();
    const playAllBtn = document.getElementById('adp-play-all');
    if (playAllBtn) playAllBtn.onclick = () => playTrack(albumId, 0);
    const shuffleBtn = document.getElementById('adp-shuffle-all');
    if (shuffleBtn) shuffleBtn.onclick = () => playTrack(albumId, Math.floor(Math.random() * trackCount));

    window.ReleaseTracks?.bind(album);
    // Кнопка удаления релиза — только для администратора
    if (typeof updateDeleteReleaseButton === 'function') updateDeleteReleaseButton();

    // Состояние лайка релиза
    updateAlbumLikeButton(false);
    const likeBtn = document.getElementById('adp-like-btn');
    if (likeBtn) {
        const currentUser = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
        if (currentUser) {
            apiCheckAlbumLike(albumId, currentUser.id)
                .then(res => updateAlbumLikeButton(!!(res && res.isLiked)))
                .catch(() => updateAlbumLikeButton(false));
        }
    }
    
    // Устанавливаем рейтинг альбома из кеша, если есть
    const albumRatingEl = document.getElementById('adp-album-rating');
    if (albumRatingEl) {
        albumRatingEl.innerHTML = ''; // сбрасываем рейтинг предыдущего альбома
        if (albumRatingsCache[albumId]) {
            const rating = albumRatingsCache[albumId];
            const colorClass = _albumRatingClass(rating);
            albumRatingEl.innerHTML = `<span class="${colorClass}"><svg class="ico" width="12" height="12" viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg> ${rating.toFixed(1)}/100</span>`;
        }
    }
    
    if (tracksContainer) {
        tracksContainer.innerHTML = '';

        // Загружаем фиты для всех треков альбома разом
        const trackIds = album.tracks.map(t => t.id).filter(Boolean);
        let featMap = {};
        if (trackIds.length && typeof fetch !== 'undefined') {
            try {
                const fr = await fetch('../api/feat_invite.php?action=get_feats_bulk', {
                    method: 'POST', headers: {'Content-Type':'application/json'},
                    body: JSON.stringify({track_ids: trackIds})
                });
                const fd = await fr.json();
                if (fd.success) featMap = fd.feats || {};
            } catch(e) {}
        }

        album.tracks.forEach((track, index) => {
            const trackElement = document.createElement('div');
            trackElement.className = 'track';
            MusicAwards.mark(trackElement, 'track', track.id);
            trackElement.innerHTML = `
                <div class="track-number-wrap">
                    <div class="track-number">${index + 1}</div>
                    <svg class="track-eq" viewBox="0 0 16 16" fill="var(--accent-primary)">
                        <rect x="1" y="6" width="2" height="8" rx="1"><animate attributeName="height" values="8;4;8" dur=".9s" repeatCount="indefinite"/><animate attributeName="y" values="6;8;6" dur=".9s" repeatCount="indefinite"/></rect>
                        <rect x="5" y="4" width="2" height="10" rx="1"><animate attributeName="height" values="10;5;10" dur=".7s" repeatCount="indefinite"/><animate attributeName="y" values="4;7;4" dur=".7s" repeatCount="indefinite"/></rect>
                        <rect x="9" y="7" width="2" height="7" rx="1"><animate attributeName="height" values="7;3;7" dur="1.1s" repeatCount="indefinite"/><animate attributeName="y" values="7;9;7" dur="1.1s" repeatCount="indefinite"/></rect>
                        <rect x="13" y="5" width="2" height="9" rx="1"><animate attributeName="height" values="9;4;9" dur=".8s" repeatCount="indefinite"/><animate attributeName="y" values="5;8;5" dur=".8s" repeatCount="indefinite"/></rect>
                    </svg>
                </div>
                <div class="track-title">${track.title}${featMap[track.id] && featMap[track.id].length ? `<span class="track-feat-label"> feat. ${featMap[track.id].join(', ')}</span>` : ''}</div>
                <button class="track-rate-btn" data-track-rate-btn title="Оценить трек">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                </button>
                <div class="track-rating-badge" data-track-rating-badge>
                    <span class="trb-value">—</span>
                    <span class="trb-star"><svg class="ico" width="12" height="12" viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg></span>
                </div>
                <div class="track-top-rank" data-top-rank>—</div>
            `;
            trackElement.style.position = 'relative';
            trackElement.setAttribute('data-track-id', track.id || index);
            trackElement.setAttribute('data-track-audio', track.audio || '');
            const rateBtn = trackElement.querySelector('[data-track-rate-btn]');
            if (rateBtn) {
                rateBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (typeof openRateTrackModal === 'function') openRateTrackModal(track);
                });
            }
            // Наведение на рейтинг трека → окно со всеми оценившими и их оценками
            const ratingBadgeEl = trackElement.querySelector('[data-track-rating-badge]');
            if (ratingBadgeEl && typeof attachTrackRatersPopover === 'function') {
                attachTrackRatersPopover(ratingBadgeEl, track);
            }
            trackElement.addEventListener('click', () => {
                if (window.smartPlayer && window.smartPlayer.isActive) {
                    // Настоящая деактивация — чистит и window.isSmartModeActive,
                    // и localStorage('smartModeWasActive'), иначе после reload
                    // смарт-плеер включится обратно и затрёт контекст релиза.
                    if (typeof window.smartPlayer.deactivate === 'function') {
                        window.smartPlayer.deactivate(false);
                    }
                }
                playTrack(albumId, index);
            });
            if (typeof attachTrackMenuButton === 'function') {
                attachTrackMenuButton(trackElement, track, { play: () => playTrack(albumId, index) });
            }
            tracksContainer.appendChild(trackElement);
        });
        
        // Загружаем рейтинги треков после отрисовки
        setTimeout(async () => {
            const trackRatings = await loadTrackRatings(albumId);

            // Загружаем полный рейтинг в отдельную переменную
            const allRanked = await loadAlbumDetailRanks();

            // Помечаем звёздочкой те треки, которые текущий пользователь ещё не оценил
            const currentUser = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
            if (currentUser && typeof getRatedTracks === 'function') {
                try {
                    const rated = await getRatedTracks(currentUser.id);
                    const ratedSet = new Set(rated.map(r => r.song_id));
                    album.tracks.forEach(track => {
                        const trackElement = tracksContainer.querySelector(`[data-track-id="${track.id}"]`);
                        const rateBtn = trackElement && trackElement.querySelector('[data-track-rate-btn]');
                        if (rateBtn) {
                            const isUnrated = track.audio && !ratedSet.has(track.audio);
                            rateBtn.classList.toggle('unrated', isUnrated);
                            rateBtn.title = isUnrated ? 'Оценить трек' : 'Вы уже оценили этот трек';
                        }
                    });
                } catch (e) {}
            }

            let totalRating = 0;
            let ratedTracks = 0;

            // Ищем лучший трек релиза (по рейтингу) — метка ставится только
            // для полноценных альбомов (4+ треков), не для синглов/EP.
            let bestTrackId = null;
            let bestRating = -1;

            Object.keys(trackRatings).forEach(trackId => {
                const trackElement = tracksContainer.querySelector(`[data-track-id="${trackId}"]`);
                if (!trackElement) return;
                const badge = trackElement.querySelector('[data-track-rating-badge]');
                if (!badge) return;
                const rating = parseFloat(trackRatings[trackId].averageRating || 0);
                
                // Добавляем цветовой класс к бейджу
                const colorClass = _albumRatingClass(rating);
                badge.className = `track-rating-badge ${colorClass}`;
                badge.querySelector('.trb-value').textContent = rating > 0 ? rating.toFixed(1) : '—';
                
                // Позиция в топ-рейтинге (из отдельного полного списка)
                if (allRanked.length > 0) {
                    const trackAudio = trackElement.getAttribute('data-track-audio') || '';
                    const filename = trackAudio.split('/').pop();
                    const rankIdx = allRanked.findIndex(t => {
                        const tFile = (t.audio || '').split('/').pop();
                        return t.id == trackId || tFile === filename;
                    });
                    if (rankIdx !== -1) {
                        const rankEl = trackElement.querySelector('[data-top-rank]');
                        if (rankEl) {
                            rankEl.textContent = '#' + (rankIdx + 1);
                            rankEl.style.display = '';
                        }
                    }
                }

                if (rating > 0) {
                    totalRating += rating;
                    ratedTracks++;
                    if (rating > bestRating) {
                        bestRating = rating;
                        bestTrackId = trackId;
                    }
                }
            });

            // Метка "Лучший трек" — только для альбомов (4+ треков в релизе)
            // и только если у трека действительно есть рейтинг.
            if (trackCount >= 4 && bestTrackId !== null && bestRating > 0) {
                const bestTrackElement = tracksContainer.querySelector(`[data-track-id="${bestTrackId}"]`);
                const titleEl = bestTrackElement && bestTrackElement.querySelector('.track-title');
                if (titleEl && !titleEl.querySelector('.track-best-label')) {
                    const bestLabel = document.createElement('span');
                    bestLabel.className = 'track-best-label';
                    bestLabel.innerHTML = '<svg class="ico" width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg> Лучший трек';
                    titleEl.appendChild(bestLabel);
                }
            }

            // Позиции в топе проставляются выше через data-top-rank
            
        }, 100);
    }
    const adpModal = document.getElementById('album-detail-page');
    if (!adpModal) return;
    // Всегда поднимаем наверх при открытии — в том числе если модалка уже
    // была открыта, но перекрыта другой (альбом -> профиль -> снова тот же
    // альбом). Раньше тут была проверка isAlreadyOpen, которая в таком кейсе
    // ошибочно пропускала переназначение z-index, и альбом оставался под
    // уже открытым профилем.
    adpModal.style.zIndex = (typeof nextAdpZIndex === 'function') ? nextAdpZIndex() : String(Date.now());
    adpModal.style.display = 'block';
    adpModal.scrollTop = 0;
    setTimeout(() => {
        adpModal.classList.add('adp-open');
        if (typeof updateBottomMenuVisibility === 'function') updateBottomMenuVisibility();
    }, 10);

    // Восстанавливаем подсветку текущего играющего трека
    if (typeof highlightCurrentTrackInAlbum === 'function' &&
        typeof currentTrackData !== 'undefined' && currentTrackData &&
        currentTrackData.albumId == albumId &&
        currentTrackData.trackIndex !== null) {
        setTimeout(() => highlightCurrentTrackInAlbum(albumId, currentTrackData.trackIndex), 50);
    }

    _showAlbumDetailInProgress = null;
    // Не меняем URL — модалка не требует навигации
}

async function loadAlbumRatings() {
    try {
        const albums = await apiGetAlbumRatings();

        // Сначала кешируем все рейтинги
        albums.forEach(album => {
            albumRatingsCache[album.id] = parseFloat(album.averageRating) || 0;
        });

        // Обновляем значения рейтинга на карточках
        albums.forEach(album => {
            updateAlbumCard(album.id, album.averageRating);
        });

        return albumRatingsCache;

    } catch (error) {
    }
}

function updateAlbumCard(albumId, rating) {
    const albumCard = document.querySelector(`.album-card[data-album-id="${albumId}"]`);
    if (albumCard) {
        const val = parseFloat(rating);
        const colorClass = _albumRatingClass(val);

        albumCard.querySelectorAll('.rating-value').forEach(el => {
            el.textContent = val.toFixed(1);
            el.className = 'rating-value ' + colorClass;
        });

        albumCard.querySelectorAll('.rating-icon').forEach(el => {
            el.className = 'rating-icon ' + colorClass;
        });

        // Граница контейнера в цвет рейтинга
        const ratingBadge = albumCard.querySelector('.album-rating');
        if (ratingBadge) {
            ratingBadge.classList.remove('bronze', 'silver', 'gold', 'legendary');
            const tierMap = { 'bronze-text': 'bronze', 'silver-text': 'silver', 'gold-text': 'gold', 'legendary-text': 'legendary' };
            if (tierMap[colorClass]) ratingBadge.classList.add(tierMap[colorClass]);
        }
    }
}

// Порог, при котором гость считается "фитом релиза" целиком, а не отдельного
// трека: гость должен встречаться минимум в 80% треков релиза. Раньше для
// синглов/EP бэкенд просто объединял ВСЕХ гостей со всех треков без порога —
// из-за этого на карточке EP выводились фиты, которых на самом деле нет на
// большинстве треков. Считаем сами на фронте, единым способом для альбомов,
// EP и синглов.
const RELEASE_FEAT_THRESHOLD = 0.8;

function computeReleaseFeat(tracks) {
    const list = tracks || [];
    const total = list.length;
    if (!total) return { feat_artist: null, feat_is_full: false };

    const counts = {};
    const order = []; // сохраняем порядок первого появления
    list.forEach(track => {
        const names = (track.feat_artists || '').split(', ').map(n => n.trim()).filter(Boolean);
        // Уникализируем на случай дублей внутри одного трека
        [...new Set(names)].forEach(name => {
            if (!(name in counts)) order.push(name);
            counts[name] = (counts[name] || 0) + 1;
        });
    });

    const qualifying = order.filter(name => (counts[name] / total) >= RELEASE_FEAT_THRESHOLD);
    if (qualifying.length === 0) return { feat_artist: null, feat_is_full: false };

    const isFull = qualifying.every(name => counts[name] === total);
    return { feat_artist: qualifying.join(', '), feat_is_full: isFull };
}

function formatAlbumsData(rawData) {
    const formattedData = {};
    Object.keys(rawData).forEach(albumId => {
        const album = rawData[albumId];
        const tracks = (album.tracks || []).map(track => ({
            id: track.id,
            duration: formatDuration(track.duration),
            title: track.title,
            audio: track.audio,
            cover: track.cover,
            artist: track.artist || album.artist,
            plays: track.play_count || track.plays || 0,
            feat_artists: track.feat_artists || ''
        }));

        const { feat_artist, feat_is_full } = computeReleaseFeat(tracks);

        formattedData[albumId] = {
            id: albumId,
            release_theme: album.release_theme || '',
            title: album.title,
            artist: album.artist,
            cover: album.cover,
            release_date: album.release_date,
            feat_artist,
            feat_is_full,
            tracks
        };
    });
    return formattedData;
}

async function loadAlbumsData(waitForRatings = false) {
    try {
        const rawAlbumsData = await fetchAlbumsFromAPI();
        const formattedData = formatAlbumsData(rawAlbumsData);

        albumsData     = formattedData;
        ReleaseThemes.sync();
        allAlbumsData  = { ...formattedData };
        filteredAlbums = Object.keys(formattedData);
        updateSearchInfo(filteredAlbums.length, '');

        updateLastRelease();
        const ratings = updateAlbumDisplays();
        if (waitForRatings === true) await ratings;


        if (typeof initReleasesSearch === 'function') {
            initReleasesSearch();
        }

        // Уведомляем подписчиков о готовности данных альбомов
        if (typeof EventBus !== 'undefined') {
            EventBus.emit('albums:loaded', { albumsData });
        }

        return true;

    } catch (error) {
        if (typeof showNotification === 'function') {
            showPlayNotification('Ошибка загрузки', 'Не удалось загрузить альбомы', 'error');
        }
        return false;
    }
}
// ============================================================
//  ТЕГОВЫЙ ФИЛЬТР НА СТРАНИЦЕ RELEASES
// ============================================================

// Множественный выбор тегов (пустой = все)
let releasesActiveTags = new Set();
let releasesTagsDropdownOpen = false;

// Открытие/закрытие dropdown тегов
function toggleReleasesTagsDropdown() {
    releasesTagsDropdownOpen = !releasesTagsDropdownOpen;
    const dropdown = document.getElementById('releases-tags-dropdown');
    const btn = document.getElementById('releases-tags-toggle-btn');
    if (dropdown) dropdown.classList.toggle('open', releasesTagsDropdownOpen);
    if (btn) btn.classList.toggle('open', releasesTagsDropdownOpen);
    if (releasesTagsDropdownOpen) _rtdOnOpen();
}

// Закрытие dropdown при клике вне. Путь события берём в момент клика: после перерисовки
// списка нажатый элемент уже убран из DOM, и wrap.contains(target) дал бы ложное «вне».
function _closeReleasesTagsDropdown() {
    if (!releasesTagsDropdownOpen) return;
    releasesTagsDropdownOpen = false;
    document.getElementById('releases-tags-dropdown')?.classList.remove('open');
    document.getElementById('releases-tags-toggle-btn')?.classList.remove('open');
}
document.addEventListener('click', function(e) {
    const wrap = document.getElementById('releases-tags-dropdown-wrap');
    if (!wrap || !releasesTagsDropdownOpen) return;
    const inside = typeof e.composedPath === 'function' ? e.composedPath().includes(wrap) : wrap.contains(e.target);
    if (!inside) _closeReleasesTagsDropdown();
});
document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') _closeReleasesTagsDropdown();
});

// Инициализация кнопки toggle
document.addEventListener('DOMContentLoaded', function() {
    const toggleBtn = document.getElementById('releases-tags-toggle-btn');
    if (toggleBtn) {
        toggleBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            toggleReleasesTagsDropdown();
        });
    }
    _rtdInit();
});

// Переключение тега в dropdown
function toggleReleasesTag(btn) {
    const tag = btn.dataset.tag;
    if (releasesActiveTags.has(tag)) {
        releasesActiveTags.delete(tag);
    } else {
        releasesActiveTags.add(tag);
    }
    _renderReleasesTagItems();
    _updateReleasesPlayBtn();
    applyReleasesFilter();
}

// Сброс всех тегов
function resetReleasesTagFilter() {
    releasesActiveTags.clear();
    _renderReleasesTagItems();
    _updateReleasesPlayBtn();
    applyReleasesFilter();
}

// Обновление всего, что зависит от выбранных тегов: бейдж на кнопке, полоса выбранных, список
function _renderReleasesTagItems() {
    const countEl = document.getElementById('releases-tags-count');
    if (countEl) {
        if (releasesActiveTags.size > 0) {
            countEl.textContent = releasesActiveTags.size;
            countEl.classList.add('visible');
        } else {
            countEl.classList.remove('visible');
        }
    }
    _rtdRenderSelected();
    _rtdRenderList();
}

// ============================================================
//  DROPDOWN ТЕГОВ: все теги, группы-аккордеон, поиск, счётчики
// ============================================================

// Какие группы развёрнуты (без поискового запроса). Остальные свёрнуты.
const _rtdOpenGroups = new Set(['genre']);
let _rtdQuery = '';

function _rtdNorm(s) {
    return String(s ?? '').toLowerCase().replace(/ё/g, 'е').trim();
}

function _rtdLabel(tag) {
    return (typeof TagsEditor !== 'undefined' && TagsEditor.label) ? TagsEditor.label(tag) : tag;
}

// Сколько треков в базе с каждым тегом (по точному значению — так же, как работает фильтр)
function _rtdCounts() {
    const src = window.allTracksWithTags ||
                (typeof allTracksWithTags !== 'undefined' ? allTracksWithTags : []);
    const counts = new Map();
    src.forEach(t => {
        const tags = Array.isArray(t.tags) ? t.tags : String(t.tags || '').split(',').map(x => x.trim()).filter(Boolean);
        new Set(tags).forEach(tag => counts.set(tag, (counts.get(tag) || 0) + 1));
    });
    return { counts, loaded: src.length > 0 };
}

// Группы словаря + «Другие (из базы)» — теги, которые есть у треков, но не входят в словарь
function _rtdGroups(counts) {
    const base = (typeof TagsEditor !== 'undefined' && TagsEditor.groups) ? TagsEditor.groups() : [];
    const known = new Set();
    base.forEach(g => g.tags.forEach(t => known.add(t.tag)));

    const others = [...counts.keys()]
        .filter(t => !known.has(t))
        .sort((a, b) => (counts.get(b) - counts.get(a)) || a.localeCompare(b));
    if (others.length) {
        base.push({ id: 'other', title: 'Другие (из базы)', tags: others.map(t => ({ tag: t, label: _rtdLabel(t) })) });
    }
    return base;
}

function _rtdOnOpen() {
    _rtdRenderSelected();
    _rtdRenderList();
    // Счётчики берутся из загруженных треков; если их ещё нет — подгружаем и перерисовываем
    const src = window.allTracksWithTags || (typeof allTracksWithTags !== 'undefined' ? allTracksWithTags : []);
    if (!src.length && typeof loadAllTracksWithTags === 'function') {
        loadAllTracksWithTags().then(() => { if (releasesTagsDropdownOpen) _rtdRenderList(); });
    }
    // Фокус в поиск только там, где нет экранной клавиатуры
    if (window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
        setTimeout(() => document.getElementById('releases-tags-search')?.focus(), 50);
    }
}

function _rtdChip(tag, text, count, loaded) {
    const chip = document.createElement('button');
    chip.type = 'button';
    const active = releasesActiveTags.has(tag);
    chip.className = 'rtd-chip' + (active ? ' active' : '') + (loaded && !count ? ' empty' : '');
    chip.dataset.tag = tag;
    chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    chip.title = loaded ? `${tag} · треков: ${count || 0}` : tag;
    const lbl = document.createElement('span');
    lbl.textContent = text;
    chip.appendChild(lbl);
    if (loaded && count) {
        const n = document.createElement('span');
        n.className = 'rtd-chip-n';
        n.textContent = count;
        chip.appendChild(n);
    }
    return chip;
}

function _rtdRenderList() {
    const list = document.getElementById('releases-tags-list');
    if (!list) return;
    const scrollTop = list.scrollTop;
    const { counts, loaded } = _rtdCounts();
    const q = _rtdNorm(_rtdQuery);
    list.innerHTML = '';

    let shown = 0;
    _rtdGroups(counts).forEach(group => {
        const tags = q
            ? group.tags.filter(t => _rtdNorm(t.label).includes(q) || _rtdNorm(t.tag).includes(q))
            : group.tags;
        if (!tags.length) return;
        shown += tags.length;

        const isOpen = q ? true : _rtdOpenGroups.has(group.id);
        const selectedInGroup = group.tags.filter(t => releasesActiveTags.has(t.tag)).length;

        const box = document.createElement('div');
        box.className = 'rtd-group' + (isOpen ? ' open' : '');

        const head = document.createElement('button');
        head.type = 'button';
        head.className = 'rtd-group-head';
        head.dataset.group = group.id;
        head.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        head.innerHTML = '<svg class="rtd-chevron" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';
        const title = document.createElement('span');
        title.className = 'rtd-group-title';
        title.textContent = group.title;
        head.appendChild(title);
        const total = document.createElement('span');
        total.className = 'rtd-group-total';
        total.textContent = q ? tags.length : group.tags.length;
        head.appendChild(total);
        if (selectedInGroup) {
            const sel = document.createElement('span');
            sel.className = 'rtd-group-sel';
            sel.textContent = selectedInGroup;
            head.appendChild(sel);
        }
        box.appendChild(head);

        if (isOpen) {
            const chips = document.createElement('div');
            chips.className = 'rtd-chips';
            tags.forEach(t => chips.appendChild(_rtdChip(t.tag, t.label, counts.get(t.tag), loaded)));
            box.appendChild(chips);
        }
        list.appendChild(box);
    });

    if (!shown) {
        const empty = document.createElement('div');
        empty.className = 'rtd-empty';
        empty.textContent = 'Такого тега нет';
        list.appendChild(empty);
    }
    list.scrollTop = scrollTop;
}

// Полоса выбранных тегов сверху — чтобы видеть выбор, даже когда группы свёрнуты
function _rtdRenderSelected() {
    const box = document.getElementById('releases-tags-selected');
    if (!box) return;
    box.innerHTML = '';
    box.classList.toggle('visible', releasesActiveTags.size > 0);
    if (!releasesActiveTags.size) return;

    releasesActiveTags.forEach(tag => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'rtd-sel-chip';
        chip.dataset.tag = tag;
        chip.title = 'Убрать';
        chip.innerHTML = '<span></span><svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
        chip.firstChild.textContent = _rtdLabel(tag);
        box.appendChild(chip);
    });

    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'rtd-reset';
    reset.textContent = 'Сбросить';
    box.appendChild(reset);
}

function _rtdSetQuery(value) {
    _rtdQuery = value;
    const clear = document.getElementById('releases-tags-search-clear');
    if (clear) clear.classList.toggle('visible', !!value);
    _rtdRenderList();
}

function _rtdInit() {
    const dd = document.getElementById('releases-tags-dropdown');
    if (!dd || dd.dataset.rtdBound) return;
    dd.dataset.rtdBound = '1';

    // Список: чипы и заголовки групп (делегирование — элементы пересоздаются)
    document.getElementById('releases-tags-list').addEventListener('click', e => {
        const chip = e.target.closest('.rtd-chip');
        if (chip) { toggleReleasesTag(chip); return; }
        const head = e.target.closest('.rtd-group-head');
        if (head) {
            const id = head.dataset.group;
            if (_rtdOpenGroups.has(id)) _rtdOpenGroups.delete(id); else _rtdOpenGroups.add(id);
            _rtdRenderList();
        }
    });

    // Полоса выбранных
    document.getElementById('releases-tags-selected').addEventListener('click', e => {
        const chip = e.target.closest('.rtd-sel-chip');
        if (chip) { toggleReleasesTag(chip); return; }
        if (e.target.closest('.rtd-reset')) resetReleasesTagFilter();
    });

    // Поиск по тегам
    const input = document.getElementById('releases-tags-search');
    input.addEventListener('input', () => _rtdSetQuery(input.value));
    input.addEventListener('keydown', e => {
        // Enter — выбрать первый найденный тег
        if (e.key === 'Enter') {
            e.preventDefault();
            const first = document.querySelector('#releases-tags-list .rtd-chip');
            if (first) toggleReleasesTag(first);
        }
    });
    document.getElementById('releases-tags-search-clear').addEventListener('click', () => {
        input.value = '';
        _rtdSetQuery('');
        input.focus();
    });
}

function _updateReleasesPlayBtn() {
    const label = document.getElementById('releases-play-tag-label');
    if (!label) return;
    if (releasesActiveTags.size === 0) {
        label.textContent = 'ИГРАТЬ ВСЁ';
    } else if (releasesActiveTags.size === 1) {
        label.textContent = 'ИГРАТЬ ПО ТЕГУ';
    } else {
        label.textContent = `ИГРАТЬ (${releasesActiveTags.size} ТЕГА)`;
    }
}

// Единая точка фильтрации: теги + текстовый поиск применяются вместе
function applyReleasesFilter() {
    const searchInput = document.getElementById('releases-search');
    const searchTerm = searchInput ? searchInput.value.toLowerCase().trim() : '';

    // 1. Начинаем со всех альбомов
    let ids = Object.keys(allAlbumsData);

    // 2. Фильтр по тексту
    if (searchTerm) {
        ids = ids.filter(id => {
            const a = allAlbumsData[id];
            return a.title.toLowerCase().includes(searchTerm) ||
                   a.artist.toLowerCase().includes(searchTerm) ||
                   (a.tracks || []).some(t => t.title.toLowerCase().includes(searchTerm));
        });
    }

    // 3. Фильтр по типу релиза
    if (releasesActiveType !== 'all') {
        ids = ids.filter(id => getAlbumType(allAlbumsData[id]) === releasesActiveType);
    }

    // 3.5 Фильтр «Не оценено»
    if (releasesUnratedOnly && _releasesRatedAudioSet) {
        ids = ids.filter(id => _albumHasUnratedTrack(allAlbumsData[id]));
    }
    if (releasesActiveTags.size > 0) {
        const tagsSource = window.allTracksWithTags ||
                           (typeof allTracksWithTags !== 'undefined' ? allTracksWithTags : []);

        if (tagsSource.length === 0) {
            if (typeof loadAllTracksWithTags === 'function') {
                loadAllTracksWithTags().then(() => applyReleasesFilter());
            }
            return;
        }

        // Строим map: albumId → массив треков с их тегами
        const albumTrackTagsMap = {};
        tagsSource.forEach(track => {
            const trackTags = Array.isArray(track.tags)
                ? track.tags
                : (track.tags || '').split(',').map(t => t.trim()).filter(Boolean);

            Object.entries(allAlbumsData).forEach(([albumId, album]) => {
                if (album.tracks && album.tracks.some(t => t.audio === track.audio || t.id === track.id)) {
                    if (!albumTrackTagsMap[albumId]) albumTrackTagsMap[albumId] = [];
                    albumTrackTagsMap[albumId].push(trackTags);
                }
            });
        });

        // Для каждого альбома считаем долю треков, у которых есть ВСЕ выбранные теги
        const getMatchRatio = (albumId) => {
            const trackTagsList = albumTrackTagsMap[albumId];
            if (!trackTagsList || trackTagsList.length === 0) return 0;
            const totalTracks = allAlbumsData[albumId]?.tracks?.length || trackTagsList.length;
            const matchingTracks = trackTagsList.filter(tags =>
                [...releasesActiveTags].every(tag => tags.includes(tag))
            ).length;
            return matchingTracks / totalTracks;
        };

        // Сначала пробуем показать альбомы где >= 50% треков подходят
        const qualified = ids.filter(id => getMatchRatio(id) >= 0.5);

        // Если таких нет — показываем все (фолбэк)
        ids = qualified.length > 0 ? qualified : ids;
    }

    filteredAlbums = ids;
    updateAlbumDisplays();

    // Обновляем счётчик поиска
    if (typeof updateSearchInfo === 'function') {
        updateSearchInfo(ids.length, searchTerm);
    }
}

async function playReleasesTagPlaylist() {
    if (releasesActiveTags.size > 0) {
        selectedTags = [...releasesActiveTags];
        document.querySelectorAll('#tag-settings-panel .tag-item input[type="checkbox"]').forEach(cb => {
            cb.checked = selectedTags.includes(cb.value);
        });
    } else {
        selectedTags = [];
        document.querySelectorAll('#tag-settings-panel .tag-item input[type="checkbox"]').forEach(cb => {
            cb.checked = true;
        });
    }
    localStorage.setItem('selectedTags', JSON.stringify(selectedTags));
    await startRandomPlaylist();
}

// Переопределяем initReleasesSearch чтобы поиск шёл через applyReleasesFilter
function initReleasesSearch() {
    const input = document.getElementById('releases-search');
    if (!input || input.dataset.releasesBound) return;
    input.dataset.releasesBound = '1';
    input.addEventListener('input', () => applyReleasesFilter());
}

function _albumRatingClass(rating) {
    // Округляем так же, как рейтинг отображается (toFixed(1)) — иначе цвет
    // может не совпадать с видимым числом на границе тиров.
    const r = Math.round(parseFloat(rating) * 10) / 10;
    if (r <= 0) return '';
    if (r < 60)  return 'bronze-text';
    if (r < 80)  return 'silver-text';
    if (r < 95)  return 'gold-text';
    return 'legendary-text';
}

