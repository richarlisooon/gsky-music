/* ============================================================================
   Section: shop state, catalog and cosmetics
   ============================================================================ */

/**
 * shop.js — магазин монеток G-SKY MUSIC
 *
 * Вкладки:
 *   1. Темы          — часть бесплатна, часть по 1000 монет, свой цвет — 5000
 *   2. Рамки аватара  — от 2000 монет, отображаются в профиле и на странице артистов
 *   3. Фон карточки   — цвет/градиент фона карточки артиста на вкладке «Артисты»
 *   4. Оформление профиля
 *   5. Цвет ника      — цвет никнейма на карточке артиста и в топ-5 артистов на главной
 *   6. Предметы       — расходуемые предметы (сейчас: «Сохранение стрика»)
 */

// ══════════════════════════════════════════════════
//  КАТАЛОГ (должен совпадать с api/shop.php)
// ══════════════════════════════════════════════════
const SHOP_FREE_THEMES = ['cyberpunk', 'retrowave', 'minimal', 'emerald', 'ruby'];
const SHOP_PAID_THEMES = [
    'album', 'sapphire', 'gold', 'neon', 'cosmic', 'plasma',
    'sunset', 'ocean', 'forest', 'vampire', 'arctic', 'toxic', 'royal', 'candy',
];
const SHOP_THEME_PRICE = 625;
const SHOP_CUSTOM_COLOR_PRICE = 3125;

// Расходуемый предмет: при пропуске одного дня сохраняет стрик и сгорает.
// Одновременно можно иметь только одно (сервер вернёт already_owned).
const SHOP_STREAK_SAVER = {
    id: 'streak_saver',
    label: 'Сохранение стрика',
    price: 750,
    desc: 'Если пропустишь один день, стрик не сгорит — предмет потратится вместо него. Можно держать только одно.',
};

// price: { coins, diamonds } — diamonds > 0 только у премиальных рамок ниже.
// Бриллианты начисляются автоматически за легендарные треки (рейтинг 95+, старше 3 дней).
const SHOP_FRAMES = [
    { id: 'inferno', label: 'Инферно',   price: { coins: 1250, diamonds: 0 }, rarity: 'common', gradient: 'conic-gradient(from 0deg, #ff4500, #ffd23f, #ff4500)', desc: 'Огненное кольцо вокруг аватара' },
    { id: 'glacier', label: 'Ледник',    price: { coins: 1375, diamonds: 0 }, rarity: 'common', gradient: 'conic-gradient(from 0deg, #00eaff, #c8faff, #0072ff, #00eaff)', desc: 'Холодное сияние льда' },
    { id: 'toxic',   label: 'Токсик',    price: { coins: 1500, diamonds: 0 }, rarity: 'common', gradient: 'conic-gradient(from 0deg, #ccff00, #1a936f, #ccff00)', desc: 'Ядовитое зелёное свечение' },
    { id: 'royal',   label: 'Королевская', price: { coins: 1875, diamonds: 0 }, rarity: 'common', gradient: 'conic-gradient(from 0deg, #ffd700, #6a11cb, #ffd700)', desc: 'Золото и пурпур для королей сцены' },
    { id: 'aurora',  label: 'Аврора',    price: { coins: 2200, diamonds: 0 }, rarity: 'common', gradient: 'conic-gradient(from 0deg, #ff00ff, #00ffff, #ffff00, #ff00ff)', desc: 'Переливающееся северное сияние' },
    // ── Премиальные рамки: монеты + бриллианты ──
    { id: 'ruby',          label: 'Рубин',     price: { coins: 1800, diamonds: 1 }, rarity: 'elite', gem: true, gradient: 'conic-gradient(from 0deg, #ff1a3c, #6e0000, #ff5470, #6e0000, #ff1a3c)', desc: 'Яркая алая рамка, будто огранённый рубин ловит свет' },
    { id: 'sapphire_gem',  label: 'Сапфир',    price: { coins: 2000, diamonds: 1 }, rarity: 'elite', gem: true, gradient: 'conic-gradient(from 0deg, #0a4bff, #001a66, #4fa6ff, #001a66, #0a4bff)', desc: 'Глубокий синий блеск с холодными бликами граней' },
    { id: 'emerald_shard', label: 'Изумруд',   price: { coins: 2000, diamonds: 2 }, rarity: 'elite', gem: true, gradient: 'conic-gradient(from 0deg, #00ffa2, #026b40, #6dffc4, #026b40, #00ffa2)', desc: 'Насыщенный изумрудный свет с искрящимися гранями' },
    { id: 'amethyst',      label: 'Аметист',   price: { coins: 2200, diamonds: 2 }, rarity: 'elite', gem: true, gradient: 'conic-gradient(from 0deg, #b026ff, #3d0066, #e0aaff, #3d0066, #b026ff)', desc: 'Мерцающий фиолетовый кристалл с мягким сиянием' },
    { id: 'diamond_prime', label: 'Бриллиант', price: { coins: 2500, diamonds: 3 }, rarity: 'unique', gem: true, diamondTier: true, gradient: 'conic-gradient(from 0deg, #ffffff, #7fdcff, #ffffff, #b98cff, #ffffff, #7fdcff, #ffffff)', desc: 'Вершина коллекции — многогранное радужное сияние настоящего бриллианта' },
];

// Оформления профиля — полностью переопределяют вид страницы профиля
// (свой профиль и профиль артиста/пользователя): фон, карточки, кнопки,
// шрифты — независимо от того, какая тема сайта выбрана. Реализация —
// см. css/cosmetics/cosmetics.css (классы .profile-deco-*).
const SHOP_PROFILE_THEMES = [
    { id: 'noir',  label: 'Нуар',    price: 1800, desc: 'Строгий чёрно-белый монохром, печатный шрифт и тонкая сетка-скан' },
    { id: 'aurum', label: 'Аурум',   price: 2000, desc: 'Роскошь золота на чёрном, гравированные обрамления и антикварная типографика' },
    { id: 'abyss', label: 'Абисс',   price: 2200, desc: 'Глубина океана — бирюза и синева, светящиеся частицы в толще воды' },
    { id: 'ember', label: 'Эмбер',   price: 2400, desc: 'Раскалённая лава и угли, крупный плакатный шрифт и искры по краям' },
    { id: 'bloom', label: 'Блум',    price: 2600, desc: 'Мечтательный розово-сиреневый градиент с мягкими светящимися бликами' },
];

const SHOP_ARTIST_BG = [
    { id: 'midnight',  label: 'Полночь',        price: 1250, rarity: 'common', gradient: 'linear-gradient(135deg, #0f0c29, #302b63, #24243e)' },
    { id: 'sunset',    label: 'Закат',          price: 1375, rarity: 'common', gradient: 'linear-gradient(135deg, #ff6a00, #ee0979)' },
    { id: 'emerald',   label: 'Изумрудный лес', price: 1500, rarity: 'common', gradient: 'linear-gradient(135deg, #11998e, #38ef7d)' },
    { id: 'bloodmoon', label: 'Кровавая луна',  price: 1750, rarity: 'common', gradient: 'linear-gradient(135deg, #1a0000, #8e0e00, #1f1c18)' },
    { id: 'galaxy',    label: 'Галактика',      price: 2000, rarity: 'common', gradient: 'linear-gradient(135deg, #360033, #0b8793)' },
    // За монеты и бриллианты (цены дублируют api/shop.php). gem — оформление за бриллианты.
    { id: 'cherry_dusk', label: 'Сакура', price: { coins: 1500, diamonds: 0 }, rarity: 'common', gradient: 'linear-gradient(135deg, #7b2d6b, #c2477f 55%, #f08aa8)' },
    { id: 'deep_sea', label: 'Глубина', price: { coins: 1625, diamonds: 0 }, rarity: 'common', gradient: 'linear-gradient(180deg, #06233f, #031225)' },
    { id: 'desert_dune', label: 'Дюны', price: { coins: 1750, diamonds: 0 }, rarity: 'common', gradient: 'linear-gradient(180deg, #b4691f, #5c2c0a)' },
    { id: 'retro_grid', label: 'Ретро-сетка', price: { coins: 2000, diamonds: 0 }, rarity: 'common', gradient: 'linear-gradient(180deg, #12062e, #2a0a4a)' },
    { id: 'nebula_ink', label: 'Туманность', price: { coins: 2200, diamonds: 1 }, rarity: 'elite', gem: true, gradient: 'linear-gradient(135deg, #090618, #0b1030)' },
    { id: 'molten_core', label: 'Расплав', price: { coins: 2400, diamonds: 2 }, rarity: 'elite', gem: true, gradient: 'linear-gradient(180deg, #140404, #2b0a05)' },
    { id: 'crystal_cave', label: 'Кристальная пещера', price: { coins: 2600, diamonds: 2 }, rarity: 'elite', gem: true, gradient: 'linear-gradient(135deg, #052e3a, #0e5a6b 55%, #073b4c)' },
    { id: 'golden_vault', label: 'Золотое хранилище', price: { coins: 3000, diamonds: 3 }, rarity: 'unique', gem: true, gradient: 'linear-gradient(135deg, #6b3f04, #b8860b 35%, #e3b73c 50%, #a9760a 70%, #4d3002)' },
];

// Цвета никнейма (цены и ключи должны совпадать с api/shop.php → $NICK_COLORS,
// сами градиенты — в css/cosmetics/cosmetics.css, классы .nick-color-<id>).
// gradient здесь нужен только для иконок/превью без CSS-класса.
const SHOP_NICK_COLORS = [
    { id: 'coral',  label: 'Коралл',   price: { coins: 750,  diamonds: 0 }, rarity: 'common', gradient: 'linear-gradient(90deg, #ff9a8b, #ff5f7e)', desc: 'Тёплый розово-красный' },
    { id: 'amber',  label: 'Янтарь',   price: { coins: 750,  diamonds: 0 }, rarity: 'common', gradient: 'linear-gradient(90deg, #ffc86b, #ff9a3c)', desc: 'Солнечный оранжевый' },
    { id: 'lime',   label: 'Лайм',     price: { coins: 800,  diamonds: 0 }, rarity: 'common', gradient: 'linear-gradient(90deg, #d4f56b, #8fdc4a)', desc: 'Свежий жёлто-зелёный' },
    { id: 'mint',   label: 'Мята',     price: { coins: 800,  diamonds: 0 }, rarity: 'common', gradient: 'linear-gradient(90deg, #7ef0c8, #3fcf9f)', desc: 'Прохладный бирюзово-зелёный' },
    { id: 'sky',    label: 'Небо',     price: { coins: 875,  diamonds: 0 }, rarity: 'common', gradient: 'linear-gradient(90deg, #8fdcff, #4aa8ff)', desc: 'Ясный голубой' },
    { id: 'indigo', label: 'Индиго',   price: { coins: 875,  diamonds: 0 }, rarity: 'common', gradient: 'linear-gradient(90deg, #9aa5ff, #6f6bff)', desc: 'Глубокий сине-фиолетовый' },
    { id: 'orchid', label: 'Орхидея',  price: { coins: 1000, diamonds: 0 }, rarity: 'common', gradient: 'linear-gradient(90deg, #f08cff, #b57bff)', desc: 'Нежный сиреневый' },
    { id: 'rose',   label: 'Роза',     price: { coins: 1000, diamonds: 0 }, rarity: 'common', gradient: 'linear-gradient(90deg, #ffb3c7, #ff6f9c)', desc: 'Мягкий розовый' },
    // ── Необычные: анимированные, за монеты + бриллианты ──
    { id: 'gold_foil', label: 'Золотая фольга', price: { coins: 1800, diamonds: 2 }, rarity: 'elite',  gem: true, gradient: 'linear-gradient(100deg, #a9760a, #e3b73c 30%, #fff3b8 45%, #e3b73c 60%, #a9760a)', desc: 'Тёмное золото с бликом, который медленно пробегает по нику' },
    { id: 'prism',     label: 'Призма',         price: { coins: 2500, diamonds: 3 }, rarity: 'unique', gem: true, diamondTier: true, gradient: 'linear-gradient(90deg, #ff6ec7, #ffd36e, #7dffb2, #6ecbff, #b48cff)', desc: 'Голографический перелив всеми цветами радуги и мягкое свечение' },
];

// Цвета ника за достижения (выдаются автоматически, не продаются —
// см. api/shop.php → $ACH_NICK; градиент и анимация — css/cosmetics/cosmetics.css)
const SHOP_ACH_NICK = [
    { id: 'annual_nick', label: 'Легенда', annual: true, rarity: 'legendary', desc: 'За победу на ежегодной премии G-SKY MUSIC' },
    { id: 'rainbow', label: 'Радужный ник', achievement: 'm3_triple_crown', achName: 'Тройная корона', rarity: 'unique', gradient: 'linear-gradient(90deg, #ff4d4d, #ffa63d, #ffe53d, #4dff88, #3dc8ff, #6a6dff, #c24dff)', desc: 'Плавно переливается всеми цветами радуги — награда за рекорды на всех трёх уровнях в «Три в ряд»' },
];

// Классы для никнейма с надетым цветом (для users.js / main-page.js).
// Неизвестный ключ → пустая строка, чтобы с сервера не прилетал произвольный CSS-класс.
function nickColorClasses(id) {
    if (!id || !(SHOP_NICK_COLORS.some(n => n.id === id) || SHOP_ACH_NICK.some(n => n.id === id))) return '';
    return ` nick-colored nick-color-${id}`;
}
function applyNickColorClass(el, id) {
    if (!el) return;
    [...el.classList].filter(c => c === 'nick-colored' || c.startsWith('nick-color-')).forEach(c => el.classList.remove(c));
    const cls = nickColorClasses(id).trim();
    if (cls) el.classList.add(...cls.split(' '));
}

// ══════════════════════════════════════════════════
//  ПРЕДМЕТЫ ЗА ДОСТИЖЕНИЯ (выдаются автоматически, не продаются)
//  achievement — ключ ачивки (см. api/get_achievements.php)
//  rarity — common | elite | unique (влияет на визуал)
// ══════════════════════════════════════════════════
const SHOP_ACH_FRAMES = [
    { id: 'annual_frame', label: 'Корона света', annual: true, rarity: 'legendary', desc: 'За победу на ежегодной премии G-SKY MUSIC' },
    { id: 'oracle_taste',  label: 'Оракул вкуса',       achievement: 'rate_500',           achName: 'Оракул Вкуса',      rarity: 'common', desc: 'За глубокое чувство музыкального вкуса' },
    { id: 'oldtimer',      label: 'Старожил',           achievement: 'anniversary_1y',     achName: 'Старожил',          rarity: 'common', desc: 'За год на платформе' },
    { id: 'immortal',      label: 'Бессмертный',        achievement: 'streak_120',         achName: 'Бессмертный',       rarity: 'unique', desc: 'За 120 дней непрерывного стрика' },
    { id: 'pantheon',      label: 'Пантеон легенд',     achievement: 'legendary_tracks_5', achName: 'Пантеон Легенд',    rarity: 'unique', desc: 'За 5 легендарных треков' },
    { id: 'eternal_check', label: 'Вечный шах',         achievement: 'chess_wins_25',      achName: 'Вечный Шах',        rarity: 'elite',  desc: 'За 25 побед в шахматах' },
    { id: 'music_oracle',  label: 'Музыкальный оракул', achievement: 'gt_hard_5',          achName: 'Музыкальный Оракул',rarity: 'unique', desc: 'За 5 побед в «Угадай песню» на сложном' },
    { id: 'bomb_fuse',     label: 'Бикфордов шнур',     achievement: 'ms_ultra_1',         achName: 'Повелитель Мин',    rarity: 'unique', desc: 'За прохождение ультрасложного режима в сапёре' },
    // Секретные — achName хранится только для внутренней логики (равно названию
    // ачивки), но нигде не показывается пользователю: см. _achReqText/_achLockedNotify
    // в settings-page.js, которые для rarity==='secret' выводят обезличенный текст.
    { id: 'max_love',      label: 'Максимум любви',     achievement: 'secret_melomaniac',  achName: 'Меломан',           rarity: 'secret', desc: 'Рамка из переливающихся сердец — награда за секретное достижение' },
    { id: 'true_bronze',   label: 'Истинная бронза',    achievement: 'secret_bad_taste',   achName: 'Испорченный вкус',  rarity: 'secret', desc: 'Благородный бронзовый отблеск — награда за секретное достижение' },
    { id: 'eggplant_quill', label: 'Историк',   achievement: 'secret_pisyun_story', achName: 'Историк',       rarity: 'secret', desc: 'Фиолетовое сияние и баклажан 🍆 над аватаром — награда за секретное достижение' },
    { id: 'search_secret', label: 'В поисках секрета', achievement: 'secret_search_secret', achName: 'Секретный Поиск', rarity: 'secret', desc: 'Кружащая вокруг аватара лупа — награда за секретное достижение' },
    // Только из «Колеса удачи» (ежедневный бонус) — не продаётся и не даётся за ачивку.
    // wheel: true → в UI вместо «За ачивку…» пишем «Только в колесе удачи» (см. _achReqText).
    { id: 'wheel_fortune', label: 'Фортуна', wheel: true, rarity: 'unique', desc: 'Разноцветные сектора колеса удачи вращаются вокруг аватара — выпадает только в колесе удачи' },
];

const SHOP_ACH_BG = [
    { id: 'annual_bg', label: 'Алмазная пыль', annual: true, rarity: 'legendary', desc: 'За победу на ежегодной премии G-SKY MUSIC' },
    { id: 'eternal_listener', label: 'Вечный слушатель',       achievement: 'listen_2500', achName: 'Вечный Слушатель',      rarity: 'common', desc: 'За 2500 прослушанных треков' },
    { id: 'stage_legend',     label: 'Легенда сцены',          achievement: 'upload_250',  achName: 'Легенда Сцены',         rarity: 'elite',  desc: 'За 250 выложенных треков' },
    { id: 'living_legend',    label: 'Живая легенда',          achievement: 'plays_2500',  achName: 'Живая Легенда',         rarity: 'elite',  desc: 'За 2500 прослушиваний твоих треков' },
    { id: 'king_hill',        label: 'Король горы',            achievement: 'ever_top1',   achName: 'Король Горы',           rarity: 'elite',  desc: 'За 1-е место в рейтинге артистов' },
    { id: 'collab_legend',    label: 'Легенда коллабораций',   achievement: 'feat_75',     achName: 'Легенда Коллабораций',  rarity: 'elite',  desc: 'За 75 совместных треков' },
    { id: 'chart_album',      label: 'Альбом хит-парада',      achievement: 'top5_album_ever', achName: 'Альбом Хит-Парада', rarity: 'unique', desc: 'Крутящаяся виниловая пластинка — за альбом, побывавший в топ-5 на главной' },
    { id: 'platform_hit',     label: 'Хит платформы',          achievement: 'top5_track_ever', achName: 'Хит Платформы',     rarity: 'unique', desc: 'Золотые волны эфира — за трек, побывавший в топ-5 на главной' },
    // Секретные
    { id: 'friendly',     label: 'Дружелюбная', achievement: 'secret_connection', achName: 'Связь',          rarity: 'secret', desc: 'Тёплый фон с приветливым лицом — награда за секретное достижение', gradient: "linear-gradient(rgba(20,10,35,.45), rgba(20,10,35,.7)), url('/images/avatars/avatar_1_69ee2a561dd4d7b9.PNG') center/cover no-repeat" },
    { id: 'komon_dance', label: 'Камон дэнс:)', achievement: 'secret_true_fan',   achName: 'Истинный фанат', rarity: 'secret', desc: 'Танцевальный фон для настоящих фанатов — награда за секретное достижение', gradient: "linear-gradient(rgba(10,5,25,.35), rgba(10,5,25,.6)), url('/images/arts/album_1748823097073_iva0bi.png') center/cover no-repeat" },
    { id: 'lucky_spark', label: 'Джекпот', achievement: 'secret_random_luck', achName: 'Искра удачи', rarity: 'secret', desc: 'Зелёное сукно игорного стола и блеск рулетки, выпавшие по чистой случайности — награда за секретное достижение', gradient: "radial-gradient(circle at 50% 50%, transparent 0 18%, rgba(212,175,55,.9) 18% 19.5%, transparent 19.5% 100%), conic-gradient(from 90deg at 50% 50%, #8f1626 0deg 17deg, #0b0b0b 17deg 34deg, #8f1626 34deg 51deg, #0b0b0b 51deg 68deg, #8f1626 68deg 85deg, #0b0b0b 85deg 102deg, #8f1626 102deg 119deg, #0b0b0b 119deg 136deg, #8f1626 136deg 153deg, #0f7a44 153deg 189deg, #8f1626 189deg 206deg, #0b0b0b 206deg 223deg, #8f1626 223deg 240deg, #0b0b0b 240deg 257deg, #8f1626 257deg 274deg, #0b0b0b 274deg 291deg, #8f1626 291deg 308deg, #0b0b0b 308deg 325deg, #8f1626 325deg 342deg, #0b0b0b 342deg 360deg), radial-gradient(circle at 50% 50%, rgba(255,224,130,.45), transparent 55%), linear-gradient(135deg, #063d24, #041b10)" },
    { id: 'blockblast_legend', label: 'Архитектор легенд', achievement: 'bb_architect', achName: 'Архитектор легенд', rarity: 'unique', gradient: 'linear-gradient(135deg, #090817, #171039 52%, #071b32)', desc: 'Неоновая мозаика Block Blast — награда за 5 000 очков' },
    // Только из «Колеса удачи» (ежедневный бонус). Рисуется CSS-классом .artist-bg-lucky_confetti (shop.css).
    { id: 'lucky_confetti', label: 'Конфетти удачи', wheel: true, rarity: 'unique', desc: 'Лучи праздничного салюта и золотое конфетти — выпадает только в колесе удачи' },
];

// Оформления профиля за достижения (выдаются автоматически, аналогично
// SHOP_ACH_FRAMES/SHOP_ACH_BG — см. css/cosmetics/cosmetics.css классы .profile-deco-*)
const SHOP_ACH_PROFILE = [
    { id: 'annual_profile', label: 'Хрустальный пик', annual: true, rarity: 'legendary', desc: 'За победу на ежегодной премии G-SKY MUSIC' },
    { id: 'gas_haze', label: 'Газуем', achievement: 'secret_gas_addiction', achName: 'На всех парах', rarity: 'secret', desc: 'Прослушать все треки со словом газ' },
    { id: 'arcade', label: 'Аркада', achievement: 'mg_any_500', achName: 'Король Аркады', rarity: 'unique', desc: 'Неоновый зал игровых автоматов — за 500 партий в одной мини-игре' },
];

const SHOP_ACH_THEMES = [
    { name: 'masterpiece', label: 'Создатель шедевра', achievement: 'legendary_track', achName: 'Создатель Шедевра', rarity: 'elite', gradient: 'linear-gradient(135deg, #ffb347, #e63946)', desc: 'За легендарный трек (95+)' },
    { name: 'newyear', label: 'Новогодняя ночь', achievement: 'secret_new_year_album', achName: 'Зимняя сказка', rarity: 'secret', gradient: 'linear-gradient(135deg, #ff4d5e, #ffcf5c)', desc: 'Снегопад, гирлянда и ёлочные огни — награда за секретное достижение' },
];

const _coinSvg = '<svg class="coin-svg-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="10" fill="#f0a500"/><circle cx="12" cy="12" r="10" stroke="#c47d00" stroke-width="1.5"/><circle cx="12" cy="12" r="6.5" stroke="#c47d00" stroke-width="0.8" opacity="0.5"/><ellipse cx="10.5" cy="9.5" rx="3.5" ry="1.5" fill="rgba(255,255,255,0.25)" transform="rotate(-20 10.5 9.5)"/><text x="12" y="16" text-anchor="middle" font-size="9" font-weight="700" font-family="Georgia,serif" fill="#c47d00">G</text></svg>';
// DIAMOND_SVG приходит из coins.js (грузится раньше shop.js) — но подстрахуемся фоллбэком.
// Без <defs>/gradient-id намеренно: эта иконка вставляется многократно на одной странице
// (цена на каждой карточке рамки + бейджи баланса) — повторяющийся id ломал заливку.
const _diamondSvg = (typeof DIAMOND_SVG !== 'undefined') ? DIAMOND_SVG
    : '<svg class="diamond-svg-icon" width="15" height="15" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M5 8L9 8L12 21L5 8Z" fill="#4fa6ff"/><path d="M19 8L15 8L12 21L19 8Z" fill="#1f8fe0"/><path d="M9 8L15 8L12 21L9 8Z" fill="#7fdcff"/><path d="M5 8L12 3L9 8L5 8Z" fill="#eafcff"/><path d="M19 8L12 3L15 8L19 8Z" fill="#c8f0ff"/><path d="M9 8L12 3L15 8L9 8Z" fill="#ffffff"/><path d="M5 8L12 3L19 8L12 21L5 8Z" fill="none" stroke="#0d5a9c" stroke-width="0.8" stroke-linejoin="round"/></svg>';

// Цена фона карточки в едином виде {coins, diamonds} (у старых фонов это просто число монет)
function _bgPrice(meta) {
    const p = meta.price;
    return (typeof p === 'number') ? { coins: p, diamonds: 0 } : { coins: p.coins, diamonds: p.diamonds || 0 };
}

// Печатает цену товара — монеты, либо монеты + бриллианты (для премиальных рамок)
function _priceHtml(price) {
    if (price === undefined || price === null) return '';
    if (typeof price === 'number') return `${price} ${_coinSvg}`;
    const parts = [`${price.coins} ${_coinSvg}`];
    if (price.diamonds > 0) parts.push(`${price.diamonds} ${_diamondSvg}`);
    return parts.join(' <span class="shop-price-plus">+</span> ');
}

// ══════════════════════════════════════════════════
//  МЕНЕДЖЕР СОСТОЯНИЯ
// ══════════════════════════════════════════════════
const ShopManager = (() => {
    let _state = {
        coins: 0,
        owned_themes: [],
        custom_unlocked: false,
        owned_frames: [],
        equipped_frame: null,
        owned_release_themes: [],
        owned_artist_bg: [],
        equipped_artist_bg: null,
        owned_profile_themes: [],
        equipped_profile_theme: null,
        owned_nick_colors: [],
        equipped_nick_color: null,
        streak_saver: false,
    };
    let _loaded = false;

    function _userId() {
        const u = (typeof getCurrentUser === 'function') ? getCurrentUser() : null;
        return u?.id ?? null;
    }

    async function _api(action, extra = {}) {
        const uid = _userId();
        if (!uid) return null;
        try {
            const res = await fetch('../api/shop.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action, user_id: uid, ...extra }),
            });
            return await res.json();
        } catch { return null; }
    }

    // После покупки пробрасываем новый баланс в CoinsManager —
    // иначе навбар, профиль и кэш баланса остаются со старыми значениями.
    function _syncBalances() {
        if (typeof CoinsManager !== 'undefined' && typeof CoinsManager.setBalances === 'function') {
            CoinsManager.setBalances(_state.coins, _state.diamonds);
        }
    }

    async function init() {
        const uid = _userId();
        if (!uid) return;
        const data = await _api('state');
        if (!data?.success) return;
        _state = data;
        _loaded = true;
        applyEquippedVisuals();
        // Проверяем, что применённая на клиенте тема реально куплена на этом
        // аккаунте — иначе откатываем на бесплатную (см. customizations.js)
        if (typeof revalidateThemeOwnership === 'function') revalidateThemeOwnership();
    }

    // Повторно синхронизирует инвентарь после получения достижения.
    // Серверный state уже включает награды за все открытые достижения,
    // поэтому достаточно обновить кэш без перезагрузки страницы.
    async function refreshState() {
        const uid = _userId();
        if (!uid) return false;
        const data = await _api('state');
        if (!data?.success) return false;
        _state = data;
        _loaded = true;
        applyEquippedVisuals();
        if (typeof revalidateThemeOwnership === 'function') revalidateThemeOwnership();
        document.dispatchEvent(new CustomEvent('shop:state-updated'));
        return true;
    }

    function getState() { return _state; }
    function isLoaded() { return _loaded; }

    // Баланс поменялся вне магазина (начисление за прослушивание, бонус, награда, трата) —
    // обновляем кэш магазина, иначе проверки «хватает ли монет» работают по старому значению.
    function setBalances(coins, diamonds) {
        if (typeof coins === 'number') _state.coins = coins;
        if (typeof diamonds === 'number') _state.diamonds = diamonds;
    }

    // Сбрасывает состояние при выходе из аккаунта — иначе _state/_loaded
    // переживают logout (модуль не перезагружается без reload страницы),
    // и при входе в другой аккаунт updateHeader() видит isLoaded()===true
    // из старой сессии, пропускает init(), и магазин показывает предметы
    // предыдущего пользователя как купленные.
    function reset() {
        _state = {
            coins: 0,
            owned_themes: [],
            custom_unlocked: false,
            owned_frames: [],
            equipped_frame: null,
            owned_release_themes: [],
            owned_artist_bg: [],
            equipped_artist_bg: null,
            owned_profile_themes: [],
            equipped_profile_theme: null,
            owned_nick_colors: [],
            equipped_nick_color: null,
            streak_saver: false,
        };
        _loaded = false;
    }

    function isThemeOwned(name) {
        return SHOP_FREE_THEMES.includes(name) || _state.owned_themes.includes(name);
    }
    function isThemeFree(name) { return SHOP_FREE_THEMES.includes(name); }
    function isCustomUnlocked() { return !!_state.custom_unlocked; }
    function isFrameOwned(id) { return _state.owned_frames.includes(id); }
    function isArtistBgOwned(id) { return _state.owned_artist_bg.includes(id); }
    function isProfileThemeOwned(id) { return _state.owned_profile_themes.includes(id); }
    function isNickColorOwned(id) { return (_state.owned_nick_colors || []).includes(id); }
    function hasStreakSaver() { return !!_state.streak_saver; }

    async function buyTheme(name) {
        const currentCoins = ShopManager.getState().coins;
        if (currentCoins < (name === 'album' ? 1750 : SHOP_THEME_PRICE)) {
            _shopNotify('Ошибка', 'Недостаточно монет для покупки темы!', 'error');
            return { success: false, error: 'not_enough_coins', silent: true };
        }
        
        if (!SHOP_PAID_THEMES.includes(name)) return { success: false, error: 'invalid_item' };
        const data = await _api('buy', { item_type: 'theme', item_id: name });
        if (data?.success) { _state = data; _syncBalances(); }
        return data || { success: false };
    }

    async function buyCustomColor() {
        const currentCoins = ShopManager.getState().coins;
        if (currentCoins < SHOP_CUSTOM_COLOR_PRICE) {
            _shopNotify('Ошибка', 'Недостаточно монет для кастомного цвета!', 'error');
            return { success: false, error: 'not_enough_coins', silent: true };
        }

        const data = await _api('buy', { item_type: 'custom_color', item_id: 'custom_color' });
        if (data?.success) { _state = data; _syncBalances(); }
        return data || { success: false };
    }

    async function buyFrame(id) {
        const frameMeta = SHOP_FRAMES.find(f => f.id === id);
        const currentCoins = ShopManager.getState().coins;
        const currentDiamonds = ShopManager.getState().diamonds || 0;

        if (frameMeta) {
            const price = frameMeta.price;
            if (currentCoins < price.coins || currentDiamonds < price.diamonds) {
                _shopNotify('Ошибка', `Недостаточно ${currentCoins < price.coins ? 'монет' : 'бриллиантов'} для рамки "${frameMeta.label}"!`, 'error');
                return { success: false, error: 'not_enough_coins', silent: true };
            }
        }

        const data = await _api('buy', { item_type: 'frame', item_id: id });
        if (data?.success) { _state = data; _syncBalances(); }
        return data || { success: false };
    }

    async function buyArtistBg(id) {
        const bgMeta = SHOP_ARTIST_BG.find(b => b.id === id);
        const currentCoins = ShopManager.getState().coins;

        const currentDiamonds = ShopManager.getState().diamonds || 0;
        if (bgMeta) {
            const bp = _bgPrice(bgMeta);
            if (currentCoins < bp.coins || currentDiamonds < bp.diamonds) {
                _shopNotify('Ошибка', `Недостаточно ${currentCoins < bp.coins ? 'монет' : 'бриллиантов'} для фона "${bgMeta.label}"!`, 'error');
                return { success: false, error: 'not_enough_coins', silent: true };
            }
        }

        const data = await _api('buy', { item_type: 'artist_bg', item_id: id });
        if (data?.success) { _state = data; _syncBalances(); }
        return data || { success: false };
    }

    async function buyNickColor(id) {
        const meta = SHOP_NICK_COLORS.find(n => n.id === id);
        const currentCoins = ShopManager.getState().coins;
        const currentDiamonds = ShopManager.getState().diamonds || 0;
        if (meta) {
            if (currentCoins < meta.price.coins || currentDiamonds < meta.price.diamonds) {
                _shopNotify('Ошибка', `Недостаточно ${currentCoins < meta.price.coins ? 'монет' : 'бриллиантов'} для цвета ника "${meta.label}"!`, 'error');
                return { success: false, error: 'not_enough_coins', silent: true };
            }
        }
        const data = await _api('buy', { item_type: 'nick_color', item_id: id });
        if (data?.success) { _state = data; _syncBalances(); }
        return data || { success: false };
    }

    async function releaseThemeAction(action, id) {
        const uid = _userId();
        const params = { item_type: 'release_theme', item_id: id, artist: getCurrentUser()?.username };
        let data = await _api(action, params);
        if (data?.error === 'login_required') {
            if (!await ReleaseThemes.confirmLogin() || uid !== _userId()) return { success:false, silent:true };
            data = await _api(action, params);
        }
        if (action === 'buy' && data?.success && uid === _userId()) {
            _state = data;
            _syncBalances();
        }
        return data || { success:false };
    }

    async function buyProfileTheme(id) {
        const meta = SHOP_PROFILE_THEMES.find(p => p.id === id);
        const currentCoins = ShopManager.getState().coins;

        if (meta && currentCoins < meta.price) {
            _shopNotify('Ошибка', `Недостаточно монет для оформления "${meta.label}"!`, 'error');
            return { success: false, error: 'not_enough_coins', silent: true };
        }

        const data = await _api('buy', { item_type: 'profile_theme', item_id: id });
        if (data?.success) { _state = data; _syncBalances(); }
        return data || { success: false };
    }

    async function buyStreakSaver() {
        if (_state.streak_saver) {
            _shopNotify('Магазин', 'У вас уже есть сохранение стрика', 'warning');
            return { success: false, error: 'already_owned', silent: true };
        }
        if (ShopManager.getState().coins < SHOP_STREAK_SAVER.price) {
            _shopNotify('Ошибка', 'Недостаточно монет для сохранения стрика!', 'error');
            return { success: false, error: 'not_enough_coins', silent: true };
        }

        const data = await _api('buy', { item_type: 'streak_saver', item_id: 'streak_saver' });
        if (data?.success) { _state = data; _syncBalances(); }
        return data || { success: false };
    }

    async function getPopular(limit = 10) {
        const data = await _api('popular', { limit });
        return (data?.success && Array.isArray(data.items)) ? data.items : [];
    }

    async function equipNickColor(id) {
        const data = await _api('equip', { item_type: 'nick_color', item_id: id || '' });
        if (data?.success) { _state = data; applyEquippedVisuals(); }
        return data || { success: false };
    }

    async function equipProfileTheme(id) {
        const data = await _api('equip', { item_type: 'profile_theme', item_id: id || '' });
        if (data?.success) { _state = data; applyEquippedVisuals(); }
        return data || { success: false };
    }

    async function equipFrame(id) {
        const data = await _api('equip', { item_type: 'frame', item_id: id || '' });
        if (data?.success) { _state = data; applyEquippedVisuals(); }
        return data || { success: false };
    }

    async function equipArtistBg(id) {
        const data = await _api('equip', { item_type: 'artist_bg', item_id: id || '' });
        if (data?.success) { _state = data; applyEquippedVisuals(); }
        return data || { success: false };
    }

    // ── Применение визуальных эффектов к своему аватару/карточке ──
    function applyEquippedVisuals(opts = {}) {
        window.NickColors?.setMine(_state.equipped_nick_color);
        const frame = _state.equipped_frame;
        const wraps = [
            document.querySelector('.pp-avatar-wrap'), // свой профиль
        ];
        wraps.forEach(w => {
            if (!w) return;
            SHOP_FRAMES.forEach(f => w.classList.remove('avatar-frame-' + f.id));
            SHOP_ACH_FRAMES.forEach(f => w.classList.remove('avatar-frame-' + f.id));
            if (frame) w.classList.add('avatar-frame-' + frame);
        });

        // Обновляем свою карточку в списке артистов, если она уже отрисована
        const myCard = document.querySelector('.user-card--me');
        if (myCard) {
            [...SHOP_ARTIST_BG, ...SHOP_ACH_BG].forEach(b => myCard.classList.remove('artist-bg-' + b.id));
            if (_state.equipped_artist_bg) myCard.classList.add('artist-bg-' + _state.equipped_artist_bg);

            applyNickColorClass(myCard.querySelector('.user-username'), _state.equipped_nick_color);

            const coverWrap = myCard.querySelector('.user-cover-wrapper');
            if (coverWrap) {
                SHOP_FRAMES.forEach(f => coverWrap.classList.remove('avatar-frame-' + f.id));
                SHOP_ACH_FRAMES.forEach(f => coverWrap.classList.remove('avatar-frame-' + f.id));
                if (frame) coverWrap.classList.add('avatar-frame-' + frame);
            }
        }

        // Цвет ника в топ-5 артистов на главной (если мы в нём)
        const myId = _userId();
        if (myId) {
            document.querySelectorAll(`.chart-item[data-user-id="${myId}"] .item-title`)
                .forEach(el => applyNickColorClass(el, _state.equipped_nick_color));
        }

        // Оформление профиля — применяется ко всей странице своего профиля.
        // Не снимаем и не навешиваем заново тот же самый класс, чтобы браузер
        // не сбрасывал растрированный слой ::before и анимации при каждом входе.
        const profileTheme = _state.equipped_profile_theme;
        const profileEl = document.getElementById('profile-page');
        if (profileEl) {
            const targetClass = profileTheme ? ('profile-deco-' + profileTheme) : null;
            [...profileEl.classList].forEach(c => {
                if (c.startsWith('profile-deco-') && c !== targetClass) {
                    profileEl.classList.remove(c);
                }
            });
            if (targetClass && !profileEl.classList.contains(targetClass)) {
                profileEl.classList.add(targetClass);
            }
        }
        if (!opts.skipCoverTheme && typeof updateProfileCoverTheme === 'function') {
            updateProfileCoverTheme();
        }
    }

    return {
        init, refreshState, getState, isLoaded, reset,
        isThemeOwned, isThemeFree, isCustomUnlocked, isFrameOwned, isArtistBgOwned, isProfileThemeOwned, isNickColorOwned, hasStreakSaver,
        buyTheme, buyCustomColor, buyFrame, buyArtistBg, equipFrame, equipArtistBg,
        releaseThemeAction, buyProfileTheme, buyStreakSaver, equipProfileTheme, buyNickColor, equipNickColor, getPopular,
        applyEquippedVisuals, setBalances,
    };
})();

document.addEventListener('userLoggedOut', () => ShopManager.reset());
document.addEventListener('userLoggedIn', () => ShopManager.init());

// Единая точка синхронизации: вызывается непосредственно из ответа API,
// который подтвердил выдачу нового достижения (уведомления для этого не нужны).
window.syncShopAfterAchievement = function() {
    document.dispatchEvent(new CustomEvent('achievement:received'));
};

document.addEventListener('achievement:received', async () => {
    const updated = await ShopManager.refreshState();
    if (!updated) return;
    const shopPage = document.getElementById('shop-page');
    if (shopPage && shopPage.offsetParent !== null && typeof _renderShopTab === 'function') {
        _renderShopTab();
    }
    // Если настройки открыты в момент получения награды, перерисуем
    // списки предметов, чтобы новая рамка/тема появилась сразу.
    const settingsPage = document.getElementById('settings-page');
    if (settingsPage && settingsPage.offsetParent !== null) {
        if (typeof _renderFramesGrid === 'function') _renderFramesGrid();
        if (typeof _renderCardsGrid === 'function') _renderCardsGrid();
        if (typeof _renderNickGrid === 'function') _renderNickGrid();
        if (typeof _renderProfileThemeGrid === 'function') _renderProfileThemeGrid();
        if (typeof _renderThemeGrid === 'function') _renderThemeGrid();
    }
});

// ══════════════════════════════════════════════════
//  Применение рамки/фона к карточкам чужих артистов (публичные данные с сервера)
// ══════════════════════════════════════════════════
function applyShopVisualsToProfileModal(user) {
    const wrap = document.querySelector('#user-profile-page .adp-cover-wrap');
    if (!wrap) return;
    // Снимаем ВСЕ возможные классы рамок — и покупные (SHOP_FRAMES),
    // и выданные за ачивки (SHOP_ACH_FRAMES), иначе рамка предыдущего
    // просмотренного профиля (или своя) остаётся висеть на аватаре.
    SHOP_FRAMES.forEach(f => wrap.classList.remove('avatar-frame-' + f.id));
    SHOP_ACH_FRAMES.forEach(f => wrap.classList.remove('avatar-frame-' + f.id));
    if (user && user.equipped_frame) {
        wrap.classList.add('avatar-frame-' + user.equipped_frame);
    }

    // Оформление профиля артиста/пользователя (публичный просмотр) — на весь модал
    const modalInnerEl = document.querySelector('#user-profile-page .adp-modal-inner');
    if (modalInnerEl) {
        const targetClass = (user && user.equipped_profile_theme) ? ('profile-deco-' + user.equipped_profile_theme) : null;
        [...modalInnerEl.classList].forEach(c => {
            if (c.startsWith('profile-deco-') && c !== targetClass) {
                modalInnerEl.classList.remove(c);
            }
        });
        if (targetClass && !modalInnerEl.classList.contains(targetClass)) {
            modalInnerEl.classList.add(targetClass);
        }
        syncGasScene(modalInnerEl);
    }
    if (typeof updateProfileCoverTheme === 'function') updateProfileCoverTheme();
}

// Анимированный фон «Газуем» (дрифт + следы шин) в чужом профиле / на странице артиста.
// Берём готовую сцену из #profile-page и клонируем с уникальными id (иначе
// маски/градиенты двух SVG на странице путаются между собой).
function syncGasScene(modalInnerEl) {
    if (!modalInnerEl) return;
    const existing = modalInnerEl.querySelectorAll(':scope > .gas-track');
    const need = modalInnerEl.classList.contains('profile-deco-gas_haze');
    if (!need) { existing.forEach(el => el.remove()); return; }
    if (existing.length) return;
    const src = document.querySelector('#profile-page .gas-track-a')
        || document.querySelector('template[data-page-template="profile-page"]')?.content.querySelector('.gas-track-a');
    if (!src) return;
    const a = document.createElement('div');
    a.className = 'gas-track gas-track-a';
    a.innerHTML = src.innerHTML
        .replace(/id="(m1|m2|sm)"/g, 'id="u$1"')
        .replace(/url\(#(m1|m2|sm)\)/g, 'url(#u$1)');
    const b = document.createElement('div');
    b.className = 'gas-track gas-track-b';
    modalInnerEl.prepend(b);
    modalInnerEl.prepend(a);
}

// Уведомления используются и методами ShopManager вне страницы магазина.
function _shopNotify(title, msg, type) {
    if (typeof showPlayNotification === 'function') showPlayNotification(title, msg, type);
}
