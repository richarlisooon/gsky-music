/* ============================================================================
   Section: rewards page
   ============================================================================ */

/* Страница наград: фильтрация лауреатов и доступные состояния. */
(() => {
  const TITLES = {
    track: 'Трек года', album: 'Альбом года', artist: 'Артист года',
    freshman: 'Фрешмен года', cover: 'Обложка года'
  };
  const FILTER_NAMES = {
    all: 'все лауреаты',
    track: 'треки',
    album: 'альбомы',
    artist: 'артисты',
    freshman: 'фрешмены',
    cover: 'обложки'
  };

  function applyFilter(page, filter) {
    const cards = [...page.querySelectorAll('.rw-card[data-category]')];
    const buttons = [...page.querySelectorAll('.rw-filter[data-filter]')];
    let visibleCount = 0;

    cards.forEach(card => {
      const visible = filter === 'all' || card.dataset.category === filter;
      card.hidden = !visible;
      if (visible) visibleCount += 1;
    });

    buttons.forEach(button => {
      const key = button.dataset.filter;
      button.querySelector('span').textContent = key === 'all' ? cards.length :
        cards.filter(card => card.dataset.category === key).length;
      const active = key === filter;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    page.querySelectorAll('[data-year-block]').forEach(section => {
      section.hidden = !section.querySelector('.rw-card:not([hidden]), .rw-feedback:not([hidden])');
    });

    const status = page.querySelector('#rewards-filter-status');
    if (status) {
      status.textContent = filter === 'all'
        ? 'Показаны все лауреаты'
        : `${FILTER_NAMES[filter]}: ${visibleCount}`;
    }

    page.dataset.activeFilter = filter;
  }

  function winnerCard(category, nominee) {
    const track = category === 'track';
    const person = category === 'artist' || category === 'freshman';
    const card = document.createElement('article');
    card.dataset.category = category;
    card.className = track ? 'rw-card rw-card--poster' :
      'rw-card rw-card--sleeve rw-card--' + (person ? 'artist' : category);
    card.innerHTML = `
      ${track ? '<div class="rw-card-cover"></div><span class="rw-card-place">Главная награда</span>' :
        '<div class="rw-sleeve-art"><span class="rw-disc" aria-hidden="true"></span><div class="rw-card-cover"></div></div>'}
      <div class="rw-card-body">
        <div class="rw-card-topline"><span></span><span aria-hidden="true"></span></div>
        <p class="rw-card-winner"></p>
        <h3 class="rw-card-title"></h3>
      </div>`;
    const img = document.createElement('img');
    MusicAwards.mark(card, category, nominee.id);
    if (category === 'album' || category === 'cover') ReleaseThemes.mark(card, nominee.id);
    img.src = nominee.image || 'images/default-avatar.png';
    img.alt = '';
    img.width = img.height = 320;
    if (!track) img.loading = 'lazy';
    card.querySelector('.rw-card-cover').append(img);
    card.querySelector('.rw-card-topline span').textContent = TITLES[category];
    card.querySelector('.rw-card-winner').textContent = person ? 'Лауреат премии' :
      nominee.artist + (nominee.feats ? ' feat. ' + nominee.feats : '');
    card.querySelector('.rw-card-title').textContent = nominee.title;
    return card;
  }

  async function loadSeason(page) {
    const section = page.querySelector('#rw-year-2026');
    const message = section.querySelector('.rw-feedback');
    const total = page.querySelector('[data-laureates]');
    page.dataset.season = 'loading';
    message.textContent = 'Загружаем итоги…';
    try {
      const response = await fetch('api/premia.php?view=winners');
      const data = await response.json();
      if (!data.success || !data.winners) throw new Error();
      const poster = section.querySelector('.rw-poster-row');
      const shelf = section.querySelector('.rw-shelf');
      let count = 0;
      for (const category of Object.keys(TITLES)) {
        for (const nominee of data.winners[category] || []) {
          (category === 'track' ? poster : shelf).append(winnerCard(category, nominee));
          count++;
        }
      }
      total.textContent = count;
      message.hidden = count > 0;
      message.textContent = count ? '' : 'В этом сезоне нет победителей.';
      page.dataset.season = 'ready';
    } catch {
      total.textContent = '—';
      message.textContent = 'Не удалось загрузить итоги 2026 года. Откройте награды ещё раз.';
      page.dataset.season = 'failed';
    }
    applyFilter(page, page.dataset.activeFilter);
  }

  function initRewardsPage() {
    const page = document.getElementById('rewards-page');
    if (!page) return;
    if (!page.dataset.rewardsReady) {
      page.querySelectorAll('.rw-filter[data-filter]').forEach(button => {
        button.addEventListener('click', () => applyFilter(page, button.dataset.filter));
      });
      page.querySelectorAll('.rw-stage a[href^="#rw-year-"]').forEach(link => {
        link.addEventListener('click', event => {
          event.preventDefault();
          applyFilter(page, 'all');
          page.querySelector(link.hash).scrollIntoView();
        });
      });
      page.dataset.rewardsReady = 'true';
      applyFilter(page, 'all');
    }
    if (!page.dataset.season || page.dataset.season === 'failed') loadSeason(page);
  }

  window.initRewardsPage = initRewardsPage;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initRewardsPage, { once: true });
  } else {
    initRewardsPage();
  }
})();
