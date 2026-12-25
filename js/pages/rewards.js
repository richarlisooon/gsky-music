/* ============================================================================
   Section: rewards page — G-SKY MUSIC AWARDS Ceremony
   ============================================================================ */

(() => {
  const CAT_LABELS = {
    track: 'Трек года',
    album: 'Альбом года',
    artist: 'Артист года',
    freshman: 'Фрешмен года',
    cover: 'Обложка года'
  };

  const CAT_ICONS = {
    crown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 18h18M5 14l-2-8 5 4 4-6 4 6 5-4-2 8z"/></svg>',
    track: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
    album: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/></svg>',
    artist: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a4 4 0 0 1 4 4v5a4 4 0 0 1-8 0V6a4 4 0 0 1 4-4z"/><path d="M19 10v1a7 7 0 0 1-14 0v-1M12 18v4M8 22h8"/></svg>',
    freshman: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8l-6.2 4.5 2.4-7.4L2 9.4h7.6z"/></svg>',
    cover: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5-11 11"/></svg>'
  };

  // Архив прошлых сезонов
  const ARCHIVE_SEASONS = {
    '2025': [
      { category: 'track',  year: '2025', title: 'Хабиби да',         artist: 'Иностранный исполнитель',    image: 'images/arts/track_1763068646886_lee6md.jpg', award: true },
      { category: 'album',  year: '2025', title: 'Биография',         artist: 'Профессор Владислав Гейский', image: 'images/arts/track_1748455551232_l2unl9.png', award: true },
      { category: 'artist', year: '2025', title: 'dima',              artist: 'Лауреат премии 2025',        image: 'images/avatars/avatar_2_82904865cea2b328.png' },
      { category: 'artist', year: '2025', title: 'Профессор Гейский', artist: 'Лауреат премии 2025',        image: 'images/avatars/avatar_14_4056797791dc88fd.png' },
      { category: 'cover',  year: '2025', title: 'VENOM',             artist: 'pinkpotato',                 image: 'images/001.png', award: true }
    ],
    '2024': [
      { category: 'track',  year: '2024', title: 'Район',             artist: 'Vlad GAYSKY',                image: 'images/arts/logo.png', award: true }
    ]
  };

  let season2026 = [];
  let season2026Status = 'idle'; // idle | loading | ready | failed
  let activeSeason = '2025';
  let activeCategory = 'all';

  function getItemsForSeason(season) {
    if (season === '2026') return season2026;
    if (season === '2025') return ARCHIVE_SEASONS['2025'];
    if (season === '2024') return ARCHIVE_SEASONS['2024'];
    return [...season2026, ...ARCHIVE_SEASONS['2025'], ...ARCHIVE_SEASONS['2024']];
  }

  // Лёгкий 3D-наклон и световой блик за курсором на десктопе
  function attachGlassMotion(el, maxTilt = 5) {
    if (!window.matchMedia('(hover: hover)').matches) return;
    el.addEventListener('pointermove', e => {
      if (document.documentElement.classList.contains('perf-mode')) return;
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
      el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
      el.style.setProperty('--rx', `${((0.5 - y) * maxTilt).toFixed(2)}deg`);
      el.style.setProperty('--ry', `${((x - 0.5) * maxTilt).toFixed(2)}deg`);
    });
    el.addEventListener('pointerleave', () => {
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
    });
  }

  function wireCardNavigation(el, item) {
    if (!item.id) return;
    if ((item.category === 'album' || item.category === 'cover') && typeof showAlbumDetail === 'function') {
      el.classList.add('aw-poster--clickable');
      el.addEventListener('click', () => showAlbumDetail(item.id));
    } else if ((item.category === 'artist' || item.category === 'freshman') && typeof openUserProfile === 'function') {
      el.classList.add('aw-poster--clickable');
      el.addEventListener('click', () => openUserProfile(item.id));
    }
  }

  function createPodium(item, delayMs = 0) {
    const imgUrl = item.image || 'images/default-avatar.png';
    const el = document.createElement('article');
    el.className = 'aw-podium aw-anim' + (item.award ? ' music-award' : '');
    el.style.animationDelay = `${delayMs}ms`;
    el.innerHTML = `
      <div class="aw-podium-glow" aria-hidden="true"></div>
      <div class="aw-podium-cover-wrap"><img alt="" width="360" height="360"></div>
      <div class="aw-podium-info">
        <div class="aw-podium-badges">
          <span class="aw-crown-tag">${CAT_ICONS.crown}<span>Главная награда · ${CAT_LABELS[item.category] || 'Трек года'}</span></span>
          <span class="aw-year-pill">Сезон ${item.year}</span>
        </div>
        <h2 class="aw-podium-title"></h2>
        <p class="aw-podium-artist"></p>
        <div class="aw-podium-divider" aria-hidden="true"></div>
        <p class="aw-podium-caption">Выбор слушателей G-SKY MUSIC</p>
      </div>`;

    el.querySelector('.aw-podium-glow').style.backgroundImage = `url('${imgUrl}')`;
    const img = el.querySelector('img');
    img.src = imgUrl;
    img.onerror = () => { img.src = 'images/arts/logo.png'; };
    el.querySelector('.aw-podium-title').textContent = item.title;
    el.querySelector('.aw-podium-artist').textContent = item.artist;

    if (item.id && typeof MusicAwards !== 'undefined') MusicAwards.mark(el, item.category, item.id);
    attachGlassMotion(el, 4);
    wireCardNavigation(el, item);
    return el;
  }

  function createPosterCard(item, index) {
    const imgUrl = item.image || 'images/default-avatar.png';
    const isPerson = item.category === 'artist' || item.category === 'freshman';
    const el = document.createElement('article');
    el.className = 'aw-poster aw-anim' + (isPerson ? ' aw-poster--artist' : '') + (item.award ? ' music-award' : '');
    el.style.animationDelay = `${Math.min(index, 8) * 55}ms`;
    el.innerHTML = `
      <img class="aw-poster-img" alt="" width="360" height="480" loading="lazy">
      <div class="aw-poster-top">
        <span class="aw-poster-cat">${CAT_ICONS[item.category] || ''}<span>${CAT_LABELS[item.category] || item.category}</span></span>
        <span class="aw-poster-year">${item.year}</span>
      </div>
      <div class="aw-poster-bottom">
        <h3 class="aw-poster-title"></h3>
        <p class="aw-poster-sub"></p>
        <div class="aw-poster-bar" aria-hidden="true"></div>
      </div>`;

    const img = el.querySelector('img');
    img.src = imgUrl;
    img.onerror = () => { img.src = isPerson ? 'images/default-avatar.png' : 'images/arts/logo.png'; };
    el.querySelector('.aw-poster-title').textContent = item.title;
    el.querySelector('.aw-poster-sub').textContent = item.artist;

    if (item.id && typeof MusicAwards !== 'undefined') MusicAwards.mark(el, item.category, item.id);
    if (item.id && (item.category === 'album' || item.category === 'cover') && typeof ReleaseThemes !== 'undefined') {
      ReleaseThemes.mark(el, item.id);
    }
    attachGlassMotion(el, 6);
    wireCardNavigation(el, item);
    return el;
  }

  function renderStage(page) {
    const stage = page.querySelector('#aw-stage');
    if (!stage) return;

    // Подсвечиваем активную вкладку сезона
    page.querySelectorAll('.aw-season-btn[data-season]').forEach(btn => {
      const on = btn.dataset.season === activeSeason;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
    });

    const allItems = getItemsForSeason(activeSeason);
    stage.innerHTML = '';

    // Пустой сезон 2026 (до публикации победителей или при загрузке)
    if (activeSeason === '2026' && allItems.length === 0) {
      const box = document.createElement('div');
      box.className = 'aw-empty-stage aw-anim';
      const title = season2026Status === 'loading'
        ? 'Загружаем итоги 2026…'
        : season2026Status === 'failed'
          ? 'Не удалось загрузить итоги 2026'
          : 'Сезон 2026 скоро откроется';
      const desc = season2026Status === 'loading'
        ? 'Собираем список лауреатов текущего сезона премии G-SKY MUSIC.'
        : 'Победители пяти номинаций появятся здесь сразу после подведения итогов голосования. А пока можно посмотреть лауреатов 2025 года.';
      box.innerHTML = `
        <div class="aw-empty-icon">${CAT_ICONS.crown}</div>
        <h2>${title}</h2>
        <p>${desc}</p>
        <button type="button" class="aw-empty-btn">Смотреть лауреатов 2025 →</button>`;
      box.querySelector('.aw-empty-btn').addEventListener('click', () => {
        activeSeason = '2025';
        activeCategory = 'all';
        renderStage(page);
      });
      stage.append(box);
      return;
    }

    // Разделяем главную награду (Трек года) и остальные номинации
    const showPodium = activeCategory === 'all' && activeSeason !== 'all';
    const podiumItems = showPodium ? allItems.filter(i => i.category === 'track') : [];
    const galleryPool = showPodium ? allItems.filter(i => i.category !== 'track') : allItems;

    // 1. Пьедестал главной награды
    podiumItems.forEach((item, idx) => {
      stage.append(createPodium(item, idx * 80));
    });

    // Если в сезоне был только 1 лауреат (как в 2024) и он уже на пьедестале — готово
    if (galleryPool.length === 0) return;

    // 2. Панель фильтров по номинациям
    const bar = document.createElement('div');
    bar.className = 'aw-gallery-bar aw-anim';
    const headingText = activeSeason === 'all'
      ? 'Все лауреаты G-SKY'
      : `Лауреаты ${activeSeason}`;
    bar.innerHTML = `<h3 class="aw-gallery-heading">${headingText}</h3><div class="aw-chips"></div>`;

    const chipsWrap = bar.querySelector('.aw-chips');
    const presentCats = ['all', ...Object.keys(CAT_LABELS).filter(c => allItems.some(i => i.category === c))];
    if (presentCats.length > 2) {
      presentCats.forEach(cat => {
        const count = cat === 'all' ? allItems.length : allItems.filter(i => i.category === cat).length;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'aw-chip' + (activeCategory === cat ? ' is-active' : '');
        btn.innerHTML = `${cat === 'all' ? 'Все' : CAT_LABELS[cat]} <span>${count}</span>`;
        btn.addEventListener('click', () => {
          activeCategory = cat;
          renderStage(page);
        });
        chipsWrap.append(btn);
      });
    }
    stage.append(bar);

    // 3. Сетка постер-карточек
    const visibleGallery = activeCategory === 'all'
      ? galleryPool
      : allItems.filter(i => i.category === activeCategory);

    const grid = document.createElement('div');
    grid.className = 'aw-grid';
    visibleGallery.forEach((item, idx) => {
      grid.append(createPosterCard(item, idx));
    });
    stage.append(grid);
  }

  async function loadSeason2026(page) {
    season2026Status = 'loading';
    try {
      const response = await fetch('api/premia.php?view=winners');
      const data = await response.json();
      if (!data.success || !data.winners) throw new Error();
      const loaded = [];
      for (const category of Object.keys(CAT_LABELS)) {
        for (const nominee of data.winners[category] || []) {
          const isPerson = category === 'artist' || category === 'freshman';
          loaded.push({
            id: nominee.id,
            category,
            year: '2026',
            title: nominee.title,
            artist: isPerson ? 'Лауреат премии 2026' : (nominee.artist + (nominee.feats ? ' feat. ' + nominee.feats : '')),
            image: nominee.image || 'images/default-avatar.png',
            award: true
          });
        }
      }
      season2026 = loaded;
      season2026Status = 'ready';
      // Если у 2026 уже есть победители — сразу показываем актуальный сезон
      if (loaded.length > 0) activeSeason = '2026';
    } catch {
      season2026Status = 'failed';
    }
    renderStage(page);
  }

  function initRewardsPage() {
    const page = document.getElementById('rewards-page');
    if (!page) return;

    if (!page.dataset.rewardsReady) {
      page.querySelectorAll('.aw-season-btn[data-season]').forEach(btn => {
        btn.addEventListener('click', () => {
          activeSeason = btn.dataset.season;
          activeCategory = 'all';
          renderStage(page);
        });
      });
      page.dataset.rewardsReady = 'true';
      renderStage(page);
    }

    if (season2026Status === 'idle' || season2026Status === 'failed') {
      loadSeason2026(page);
    }
  }

  window.initRewardsPage = initRewardsPage;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initRewardsPage, { once: true });
  } else {
    initRewardsPage();
  }
})();
