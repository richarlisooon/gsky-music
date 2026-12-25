// Премия. Шаблон изолирован от стилей текущей темы сайта.
window.AnnualPrizes = (() => {
  const ids = ['annual_frame', 'annual_bg', 'annual_nick', 'annual_release', 'annual_profile'];
  const names = ['Корона света', 'Алмазная пыль', 'Легенда', 'Огранка', 'Хрустальный пик'];
  const kinds = ['Рамка аватара', 'Карточка артиста', 'Цвет ника', 'Тема релиза', 'Оформление профиля'];

  const svg = (v, s, cls = '') =>
    '<svg class="' +
    cls +
    '" viewBox="0 0 ' +
    v +
    '" width="100%" height="100%" aria-hidden="true">' +
    s +
    '</svg>';
  const gem = (x, y, w, a = 0) =>
    '<use href="#gem" x="' +
    x +
    '" y="' +
    y +
    '" width="' +
    w +
    '" height="' +
    w * 0.82 +
    '" transform="rotate(' +
    a +
    ' ' +
    (x + w / 2) +
    ' ' +
    (y + w * 0.4) +
    ')"/>';
  const star = (x, y, w) =>
    '<use href="#star" x="' + x + '" y="' + y + '" width="' + w + '" height="' + w + '"/>';
  const dust = (w, h) =>
    Array.from({ length: 34 }, (_, i) => star((i * 71) % w, (i * 41) % h, 1 + (i % 6))).join('');
  const hero = svg(
    '550 200',
    dust(540, 195) +
      Array.from(
        { length: 18 },
        (_, i) =>
          '<ellipse cx="327" cy="106" rx="' +
          (156 + i * 11) +
          '" ry="' +
          (43 + i * 2) +
          '" fill="none" transform="rotate(' +
          (-16 + i * 0.7) +
          ' 327 100)" stroke="url(#wave)" stroke-opacity="' +
          (i === 0 || i === 10 ? 0.65 : 0.14) +
          '"/>',
      ).join('') +
      gem(244, 31, 174, -9) +
      gem(140, 106, 38, -24) +
      gem(455, 35, 48, 20) +
      gem(416, 147, 21, 28) +
      star(270, 11, 45) +
      star(387, 62, 29) +
      star(189, 46, 16) +
      star(489, 120, 12),
    'scene',
  );
  const avatar = (n = 37) =>
    '<div class="avatar" style="--size:' +
    n +
    'px">' +
    svg(
      '100 100',
      '<rect width="100" height="100" fill="#101437"/>' +
        dust(100, 100) +
        '<circle cx="50" cy="49" r="32" fill="url(#planet)"/><path d="M22 48 Q-9 73 40 56 T80 28" fill="none" stroke="#282250" stroke-width="9"/><path d="M21 47 Q-10 73 40 56 T80 28" fill="none" stroke="url(#wave)" stroke-width="5"/>' +
        star(72, 10, 20),
    ) +
    '</div>';
  const crystal = (x, y, w, h, ang) =>
    '<g transform="translate(' +
    x +
    ' ' +
    y +
    ') rotate(' +
    ang +
    ') scale(' +
    w / 40 +
    ' ' +
    h / 100 +
    ')"><path d="M0 0V-76L18-100 40-72V0Z" fill="url(#ice)"/><path d="M0-76 18-100 13-65Z" fill="#fff"/><path d="M13-65 18-100 40-72Z" fill="#a2c6ff"/><path d="M13-65 40-72 40 0 13 0Z" fill="#4a3ab2" opacity=".58"/><path d="M13-65V0M0-76 13-65 40-72" fill="none" stroke="#fff9"/></g>';
  const rocks = svg(
    '180 110',
    dust(180, 60) +
      crystal(113, 81, 39, 73, 4) +
      crystal(96, 83, 19, 52, -21) +
      crystal(143, 80, 24, 64, 22) +
      crystal(81, 69, 22, 44, 12) +
      crystal(122, 89, 20, 45, 19) +
      star(116, 14, 12) +
      star(152, 29, 17),
  );
  const trophy =
    '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M6 3H18V9C18 18 6 18 6 9ZM6 5H2Q2 12 7 11M18 5H22Q22 12 17 11M12 16V21M6 21H18"/></svg>';

  function visual(i) {
    const v = [
      '<div class="ring">' +
        avatar(94) +
        svg(
          '140 140',
          '<circle cx="70" cy="70" r="58" fill="none" stroke="url(#wave)" stroke-width="1.3" stroke-dasharray="31 6 3 5"/>' +
            gem(24, 16, 24, -22) +
            gem(96, 17, 22, 25) +
            gem(53, 105, 34) +
            star(13, 71, 17) +
            star(112, 65, 21) +
            star(46, 8, 11),
        ) +
        '</div>',
      '<div class="artist cosmic rim">' +
        svg(
          '130 124',
          dust(124, 120) +
            gem(-18, 60, 55, -24) +
            gem(92, 2, 47, 19) +
            gem(102, 85, 23, -14) +
            gem(8, 15, 16, 22) +
            star(16, 54, 15) +
            star(99, 28, 12),
        ) +
        avatar(53) +
        '<b><span class="sample-name"></span></b><small>Артист</small></div>',
      '<div class="nick grad"><span class="sample-name"></span>' +
        svg('130 95', star(1, 63, 14) + star(107, 5, 21) + star(27, 3, 9)) +
        '</div>',
      '<div class="album cosmic rim">' +
        svg('140 130', gem(96, 93, 42, -8) + gem(-8, 62, 18, 20) + dust(130, 75)) +
        '<div class="cover">' +
        svg(
          '140 100',
          '<rect width="140" height="100" fill="#17112f"/>' +
            dust(135, 85) +
            '<circle cx="71" cy="45" r="31" fill="url(#planet)"/><path fill="#392f75" d="M0 81 30 55 56 70 91 40 140 86V100H0Z"/><path fill="#9ea7f6" d="M91 40 62 70 84 54 94 57 103 51Z"/><path fill="#0c1026" d="M0 60 39 85 70 69 92 81 140 57V100H0Z"/>' +
            star(37, 13, 16),
        ) +
        '</div><strong>Орбита</strong><small><span class="sample-name"></span> • Альбом</small></div>',
      '<div class="profile cosmic">' +
        rocks +
        '<div class="id">' +
        avatar(45) +
        '<b><span class="sample-name"></span></b></div><div class="bars"></div></div>',
    ];
    return '<div class="visual">' + v[i] + '</div>';
  }

  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<link rel="stylesheet" href="css/cosmetics/annual-dialog.css?v=1">
<dialog aria-label="Награды премии G-SKY MUSIC"><svg style="position:absolute;width:0;height:0"><defs>
<linearGradient id="ice" x2="1" y2="1"><stop stop-color="#baffea"/><stop offset=".32" stop-color="#57d8ff"/><stop offset=".58" stop-color="#7077ff"/><stop offset=".85" stop-color="#ffabf4"/><stop offset="1" stop-color="#49ddeb"/></linearGradient>
<linearGradient id="wave" x2="1" y2=".3"><stop stop-color="#40ffca"/><stop offset=".4" stop-color="#dffffe"/><stop offset=".7" stop-color="#985dff"/><stop offset="1" stop-color="#ff92de"/></linearGradient>
<radialGradient id="planet" cx=".28" cy=".2" r=".8"><stop stop-color="#eefffa"/><stop offset=".25" stop-color="#56e2fa"/><stop offset=".63" stop-color="#4c4fea"/><stop offset="1" stop-color="#140d47"/></radialGradient>
<symbol id="star" viewBox="0 0 40 40"><path fill="white" d="M20 0 Q21 19 40 20 Q21 21 20 40 Q19 21 0 20 Q19 19 20 0"/></symbol>
<symbol id="gem" viewBox="0 0 200 164">
<path fill="url(#ice)" d="M0 49 40 3 153 3 200 49 100 161Z"/>
<path fill="#9effeb" d="M0 49 40 3 56 52Z"/><path fill="#398dcf" d="M0 49 56 52 100 161Z"/>
<path fill="#bffbff" d="M0 49 33 67 100 161Z"/><path fill="#3386d9" d="M40 3 56 52 100 3Z"/>
<path fill="#eaffff" d="M40 3 56 52 67 5Z"/><path fill="#d2edff" d="M56 52 100 3 145 52Z"/>
<path fill="#9e8aff" d="M100 3 145 52 153 3Z"/><path fill="#ffddff" d="M153 3 145 52 200 49Z"/>
<path fill="#7b73ed" d="M145 52 200 49 100 161Z"/><path fill="#f3afff" d="M165 78 200 49 100 161Z"/>
<path fill="#e7fffe" d="M56 52 100 161 100 100Z"/><path fill="#577bee" d="M56 52 100 100 145 52Z"/>
<path fill="#aafafa" d="M56 52 100 73 145 52Z"/><path fill="#9475ed" d="M100 100 145 52 100 161Z"/>
<path fill="#fff" opacity=".66" d="M13 35 40 3 153 3 171 21 89 10Z"/>
<path fill="none" stroke="#fff" stroke-width="1.2" d="M1 49 40 3 153 3 199 49 100 161Z M1 49 56 52 145 52 199 49 M40 3 56 52 100 3 145 52 153 3 M56 52 100 161 145 52"/>
</symbol></defs></svg>
<div class="body"></div></dialog>`;
  const dialog = root.querySelector('dialog'),
    body = root.querySelector('.body');
  let userId = 0,
    pending = [],
    owned = [],
    active = null,
    picked = null,
    busy = false,
    revision = 0;
  function reset() {
    revision++;
    userId = 0;
    pending = [];
    owned = [];
    active = null;
    picked = null;
    dialog.close();
  }
  function setState(data) {
    pending = data.pending;
    owned = data.owned;
    _notifCounts.prizes = available() ? pending.length : 0;
    updateNotifBadges();
  }
  async function request(action, fields = {}) {
    const res = await fetch('../api/annual_prizes.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId, action, ...fields }),
    });
    return res.json();
  }
  async function refresh() {
    const uid = Number(getCurrentUser()?.id);
    if (!uid) {
      reset();
      return;
    }
    if (uid !== userId) {
      reset();
      userId = uid;
    }
    const current = ++revision;
    const data = await request('state');
    if (current === revision && data.success) setState(data);
    if (!data.success) throw Error(data.error);
  }
  function available() {
    return ids.some((id) => !owned.includes(id));
  }
  async function notifications() {
    const list = document.getElementById('notif-list');
    const before = _activeNotifTab;
    try {
      await refresh();
    } catch (e) {
      if (_activeNotifTab === before)
        list.innerHTML = '<div class="notif-empty">Не удалось загрузить награды премии</div>';
      return;
    }
    if (before !== _activeNotifTab || userId !== Number(getCurrentUser()?.id)) return;
    list.replaceChildren();
    if (!pending.length) list.innerHTML = '<div class="notif-empty">Нет наград для выбора</div>';
    for (const award of pending) {
      const el = document.createElement('div');
      el.className = 'notif-item annual-notice';
      el.innerHTML =
        '<div class="notif-body"><div class="notif-text"></div><button class="notif-btn notif-accept"></button></div>';
      el.querySelector('.notif-text').textContent =
        'Выберите награду за победу в номинации «' + award.name + '» в ' + award.year + ' году.';
      const btn = el.querySelector('button');
      btn.textContent = available() ? 'Выбрать награду' : 'Коллекция собрана. Право на выбор сохранено';
      btn.onclick = () => open(award);
      list.append(el);
    }
  }
  function open(award) {
    active = award;
    picked = null;
    if (!host.isConnected) document.body.append(host);
    render();
    if (!dialog.open) dialog.showModal();
  }
  function tile(i) {
    const locked = owned.includes(ids[i]),
      on = picked === i;
    return (
      '<button class="tile ' +
      (on ? 'chosen ' : '') +
      (locked ? 'owned' : '') +
      '" data-index="' +
      i +
      '" ' +
      (locked ? 'disabled' : 'aria-pressed="' + on + '"') +
      '>' +
      visual(i) +
      (locked
        ? '<span class="flag">✓ Получено</span>'
        : '<span class="check">' + (on ? '✓' : '') + '</span>') +
      '<div class="caption"><h3>' +
      names[i] +
      '</h3><div class="kind">' +
      kinds[i] +
      '</div><div class="tag">◇ Легендарная</div></div></button>'
    );
  }
  function personalize() {
    const user = getCurrentUser();
    body.querySelectorAll('.sample-name').forEach((el) => {
      el.textContent = user.username;
      if (el.closest('.nick'))
        el.style.fontSize = Math.min(62, 242 / Math.max(1, user.username.length)) + 'px';
    });
    if (user.avatar)
      body.querySelectorAll('.avatar').forEach((el) => {
        const img = new Image();
        img.onload = () => el.replaceChildren(img);
        img.src = user.avatar;
      });
  }
  function render() {
    const help = !available()
      ? 'Все предметы собраны. Вы сможете выбрать награду, когда появятся новые.'
      : picked === null
        ? 'Уже полученные предметы выбрать нельзя.'
        : picked === 3
          ? 'Тема появится в окне загрузки релиза.'
          : 'Предмет появится в настройках оформления.';
    body.innerHTML =
      '<div class="box"><div class="hero">' +
      hero +
      '<div class="eyebrow">' +
      trophy +
      'Ежегодная премия G-SKY MUSIC · ' +
      active.year +
      '</div><h1>Выберите награду</h1><p>За победу в номинации <b>«' +
      active.name +
      '»</b></p></div><div class="content"><div class="row"><h2>Легендарная коллекция</h2><span class="muted">Один предмет за победу</span></div>' +
      '<div class="grid">' +
      ids.map((_, i) => tile(i)).join('') +
      '</div><div class="foot"><div><h3>' +
      (picked === null
        ? available()
          ? 'Выберите один предмет'
          : 'Выбор сохранён'
        : 'Ваш выбор — ' + names[picked]) +
      '</h3><div class="muted">' +
      help +
      '</div></div><button class="cta" ' +
      (picked === null ? 'disabled' : '') +
      '>Получить награду　→</button></div></div></div><button class="close" aria-label="Закрыть">×</button>';
    personalize();
    body.querySelector('.close').onclick = () => dialog.close();
    body.querySelectorAll('.tile').forEach(
      (btn) =>
        (btn.onclick = () => {
          picked = Number(btn.dataset.index);
          render();
          body.querySelector('.chosen').focus({ preventScroll: true });
        }),
    );
    body.querySelector('.cta').onclick = confirm;
  }
  function confirm() {
    body.innerHTML =
      '<div class="prompt">' +
      visual(picked) +
      '<h2>Выбрать «' +
      names[picked] +
      '»?</h2><p>За победу в номинации «' +
      active.name +
      '» в ' +
      active.year +
      ' году можно получить только один предмет. Изменить выбор потом нельзя.</p>' +
      '<p role="alert"></p><div class="line"><button class="ghost">Назад</button><button class="cta">Подтвердить</button></div></div>';
    personalize();
    body.querySelector('.ghost').onclick = () => {
      if (!pending.some((p) => p.key === active.key)) {
        dialog.close();
        switchNotifTab('prizes');
        return;
      }
      if (owned.includes(ids[picked])) picked = null;
      render();
    };
    body.querySelector('.cta').onclick = claim;
    body.querySelector('.ghost').focus();
  }
  async function claim() {
    if (busy || picked === null) return;
    busy = true;
    const uid = userId,
      key = active.key,
      item = ids[picked];
    const buttons = body.querySelectorAll('button');
    buttons.forEach((b) => (b.disabled = true));
    try {
      let data = await request('claim', { key, item });
      if (data.error === 'login_required') {
        if (!(await ReleaseThemes.confirmLogin('получения награды')) || uid !== userId) return;
        data = await request('claim', { key, item });
      }
      if (uid !== userId || uid !== Number(getCurrentUser()?.id)) return;
      if (!data.success) throw Error(data.error);
      ++revision;
      setState(data);
      body.innerHTML =
        '<div class="prompt">' +
        visual(picked) +
        '<h2>Награда получена</h2><p>«' +
        names[picked] +
        '» теперь доступна ' +
        (picked === 3 ? 'при загрузке релиза' : 'в настройках оформления') +
        '.' +
        (pending.length && !available() ? ' Коллекция собрана. Остальные победы сохранятся для будущих наград.' : '') +
        '</p><button class="cta">' +
        (pending.length && available() ? 'К следующей награде' : 'Готово') +
        '</button></div>';
      personalize();
      body.querySelector('button').onclick = () =>
        pending.length && available() ? open(pending[0]) : dialog.close();
      body.querySelector('button').focus();
      window.syncShopAfterAchievement();
      if (_notifOpen) switchNotifTab(_activeNotifTab);
    } catch (e) {
      if (uid !== userId) return;
      const error = body.querySelector('[role=alert]');
      if (error) error.textContent = e.message;
      await refresh().catch(() => {});
    } finally {
      busy = false;
      buttons.forEach((b) => (b.disabled = false));
    }
  }
  dialog.oncancel = (e) => {
    if (busy) e.preventDefault();
  };
  document.addEventListener('shop:state-updated', () => {
    if (document.getElementById('upload-release-look')) ReleaseThemes.uploadPicker(ReleaseThemes.selected());
  });
  return { notifications, refresh, reset };
})();
