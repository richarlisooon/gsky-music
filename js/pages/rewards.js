/* ============================================================================
   Section: rewards page
   ============================================================================ */

/* Страница наград: фильтрация лауреатов и доступные состояния. */
(() => {
  const FILTER_NAMES = {
    all: 'все лауреаты',
    track: 'треки',
    album: 'альбомы',
    artist: 'артисты',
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
      const active = button.dataset.filter === filter;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    page.querySelectorAll('[data-year-block]').forEach(section => {
      section.hidden = !section.querySelector('.rw-card:not([hidden])');
    });

    const status = page.querySelector('#rewards-filter-status');
    if (status) {
      status.textContent = filter === 'all'
        ? 'Показаны все лауреаты'
        : `${FILTER_NAMES[filter]}: ${visibleCount}`;
    }

    page.dataset.activeFilter = filter;
  }

  function initRewardsPage() {
    const page = document.getElementById('rewards-page');
    if (!page || page.dataset.rewardsReady === 'true') return;

    page.querySelectorAll('.rw-filter[data-filter]').forEach(button => {
      button.addEventListener('click', () => {
        applyFilter(page, button.dataset.filter);
      });
    });

    page.dataset.rewardsReady = 'true';
    applyFilter(page, 'all');
  }

  window.initRewardsPage = initRewardsPage;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initRewardsPage, { once: true });
  } else {
    initRewardsPage();
  }
})();
