const app = document.querySelector('#app');
const route = location.pathname.replace(/\/$/, '') || '/';
document.body.classList.toggle('game-theme', route === '/game');
const links = [
  ['/', 'Главная'],
  ['/schedule', 'Расписание'],
  ['/game', 'Мини-игра'],
  ['/about', 'О событии'],
];

const titles = {
  '/': 'Ночь Солянки — 20–21 февраля 2027',
  '/schedule': 'Расписание — Ночь Солянки',
  '/game': 'Мини-игра — Ночь Солянки',
  '/about': 'О событии — Ночь Солянки',
};
document.title = titles[route] || titles['/'];

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
}

function header() {
  return `
    <header class="site-header">
      <a class="brand" href="/" aria-label="26PM — на главную">26PM<span class="brand-dot">.</span></a>
      <button class="menu-toggle" type="button" aria-label="Открыть меню" aria-controls="site-nav" aria-expanded="false">
        <span></span><span></span>
      </button>
      <nav class="site-nav" id="site-nav" aria-label="Основное меню">
        ${links.map(([href, label]) => `<a href="${href}" ${route === href ? 'aria-current="page"' : ''}>${label}</a>`).join('')}
      </nav>
    </header>`;
}

function footer() {
  return `<footer class="site-footer"><span>Ночь Солянки · 20—21.02.2027</span><span>МатИнфо × МатФиз · 26PM</span></footer>`;
}

function facadePicture(className = '') {
  return `<picture class="${className}">
    <source media="(max-width: 700px)" srcset="/assets/facade-front-mobile.webp">
    <img src="/assets/facade-front-desktop.webp" alt="Ночной лицей с центральным входом и пятью этажами." fetchpriority="high">
  </picture>`;
}

function home() {
  return `${header()}
  <main class="home-page">
    <section class="home-hero" aria-labelledby="home-title">
      <div class="hero-copy">
        <p class="eyebrow">МатИнфо × МатФиз представляют</p>
        <h1 id="home-title">Ночь<br>Солянки<span class="title-period">.</span></h1>
        <p class="hero-date">Ночь с 20 на 21 февраля 2027</p>
        <p class="hero-place">Для лицеистов НИУ ВШЭ</p>
        <div class="hero-actions">
          <a class="button button-primary" href="/game">Играть <span aria-hidden="true">↗</span></a>
          <a class="button button-text" href="/schedule">Смотреть расписание <span aria-hidden="true">→</span></a>
        </div>
        <p class="hero-label">Событие хостит 26PM</p>
      </div>
      <div class="hero-image"><div class="hero-scene">${facadePicture('hero-picture')}</div><span class="hero-image-index">01 / НОЧЬ НА СОЛЯНКЕ</span></div>
    </section>
    <section class="home-intro content-width" aria-labelledby="intro-title">
      <p class="section-index">01 / В ПРОГРАММЕ</p>
      <div><h2 id="intro-title">Лицей после заката<br>звучит по-другому.</h2>
      <p>Лекции, воркшопы, музыка, настолки, мастер-классы и кинопоказ. Одна ночь, три корпуса и много поводов задержаться.</p></div>
    </section>
    <section class="teaser content-width" aria-labelledby="teaser-title">
      <a class="teaser-art" href="/game?floor=1" aria-label="Начать мини-игру с первого этажа">
        <img src="/assets/window-teaser-front.webp" alt="Светящееся окно за крупной мозаикой">
      </a>
      <div class="teaser-copy">
        <p class="section-index">02 / ПОСЛЕДНИЙ КАДР</p>
        <h2 id="teaser-title">Пять этажей.<br>Первый открыт.</h2>
        <p>Остальные пока спрятаны за мозаикой. Отметь пройденный этаж, чтобы открылся следующий.</p>
        <a class="inline-link" href="/game?floor=1">Перейти в мини-игру <span aria-hidden="true">↗</span></a>
      </div>
    </section>
  </main>${footer()}`;
}

function game() {
  return `${header()}
  <main class="game-page" aria-label="Мини-игра">
    <div class="game-frame" id="game-frame">
      <div class="facade-stage" id="facade-stage">
        ${facadePicture('game-picture')}
        <div class="facade-lights" aria-hidden="true"><span class="window-glow glow-1"></span><span class="window-glow glow-2"></span><span class="window-glow glow-3"></span></div>
        <div class="wet-reflections" aria-hidden="true"><span></span><span></span><span></span></div>
        <div class="building-censor" id="building-censor" aria-hidden="true"><picture><source media="(max-width: 700px)" srcset="/assets/facade-front-mobile-censored.webp"><img src="/assets/facade-front-desktop-censored.webp" alt=""></picture></div>
        <div class="floor-zones" id="floor-zones" aria-label="Этажи игры"></div>
      </div>
      <div class="story-stage" id="story-stage" hidden></div>
      <div class="shutter" id="shutter" aria-hidden="true"><span></span><span></span></div>
    </div>
    <div class="game-bar">
      <div class="game-bar-progress"><span class="game-progress" id="game-progress" aria-live="polite">0 / 5</span><button type="button" class="game-reset" id="game-reset" aria-label="Сбросить прогресс"><span class="reset-long">Сбросить прогресс</span><span class="reset-short">Сбросить</span></button></div>
      <span class="game-instruction" id="game-instruction" aria-live="polite">Начни с первого этажа</span>
      <a href="/schedule" class="game-schedule">Расписание <span aria-hidden="true">↗</span></a>
    </div>
  </main>`;
}

function about() {
  return `${header()}
  <main class="editorial-page about-page content-width">
    <p class="eyebrow">26PM / МАТИНФО × МАТФИЗ</p>
    <h1>О Ночи<br>Солянки<span class="title-period">.</span></h1>
    <div class="about-grid">
      <p class="about-lead">Одна ночь, в которую лицей остаётся открытым для идей, музыки и встреч.</p>
      <div class="about-details">
        <p>«Ночь Солянки» делают МатИнфо и МатФиз для лицеистов НИУ ВШЭ. Событие хостит лейбл 26PM.</p>
        <p>В программе: лекции, воркшопы, музыка, настолки, мастер-классы и кинопоказ. Можно выбрать свой маршрут или просто идти на свет.</p>
        <p class="about-date">Ночь с 20 на 21 февраля 2027 года · Москва</p>
        <a class="inline-link" href="/game">Подняться на первый этаж <span aria-hidden="true">↗</span></a>
      </div>
    </div>
  </main>${footer()}`;
}

function scheduleShell() {
  return `${header()}
  <main class="editorial-page schedule-page content-width">
    <p class="eyebrow">20—21 ФЕВРАЛЯ 2027 / МОСКВА</p>
    <div class="schedule-heading"><h1>Расписание<span class="title-period">.</span></h1><p>Прямая ссылка для QR: <span>/schedule</span></p></div>
    <div class="demo-note"><strong>Деморасписание</strong><span>Программа и аудитории примерные. Точные данные появятся позже.</span></div>
    <div class="live-status" id="live-status" aria-live="polite"></div>
    <div class="schedule-controls" id="schedule-controls" aria-label="Фильтр по корпусу"></div>
    <div class="timeline" id="timeline"><p class="loading">Загружаем расписание…</p></div>
  </main>${footer()}`;
}

function initNav() {
  const toggle = document.querySelector('.menu-toggle');
  const nav = document.querySelector('.site-nav');
  toggle?.addEventListener('click', () => {
    const isOpen = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', String(!isOpen));
    toggle.setAttribute('aria-label', isOpen ? 'Открыть меню' : 'Закрыть меню');
    nav.classList.toggle('is-open', !isOpen);
  });
}

const FLOOR_PROGRESS_KEY = 'solyanka-floors-v1';

function storedFloors() {
  try {
    const value = JSON.parse(localStorage.getItem(FLOOR_PROGRESS_KEY) || '[]');
    const saved = new Set(Array.isArray(value) ? value : []);
    const completed = new Set();
    for (let floor = 1; floor <= 5 && saved.has(floor); floor++) completed.add(floor);
    return completed;
  } catch { return new Set(); }
}

function initGame() {
  const completed = storedFloors();
  const facade = document.querySelector('#facade-stage');
  const storyStage = document.querySelector('#story-stage');
  const censor = document.querySelector('#building-censor');
  const floorZones = document.querySelector('#floor-zones');
  const progress = document.querySelector('#game-progress');
  const reset = document.querySelector('#game-reset');
  const instruction = document.querySelector('#game-instruction');
  const shutter = document.querySelector('#shutter');
  const query = new URLSearchParams(location.search);
  let selected = Number(query.get('floor') || query.get('window')) || 1;
  if (selected < 1 || selected > 5) selected = 1;
  let isOpening = false;

  function unlockedFloor() { return Math.min(completed.size + 1, 5); }

  function renderFloors(justUnlocked = 0) {
    progress.textContent = `${completed.size} / 5`;
    const desktopCutoffs = [73, 60, 47, 34, 19, 19];
    const mobileCutoffs = [65, 57, 49, 42, 34, 34];
    requestAnimationFrame(() => {
      censor.style.setProperty('--desktop-bottom', `${desktopCutoffs[completed.size]}%`);
      censor.style.setProperty('--mobile-bottom', `${mobileCutoffs[completed.size]}%`);
      censor.style.opacity = completed.size === 5 ? '0' : '1';
    });
    floorZones.innerHTML = [1, 2, 3, 4, 5].map(floor => {
      const locked = floor > unlockedFloor();
      const passed = completed.has(floor);
      const state = locked ? 'скрыт' : passed ? 'пройден' : 'открыт';
      return `<button type="button" class="floor-zone floor-zone-${floor} ${locked ? 'is-locked' : 'is-open'} ${passed ? 'is-passed' : ''} ${floor === selected ? 'is-selected' : ''} ${floor === justUnlocked ? 'is-uncensoring' : ''}" data-floor="${floor}" aria-label="Этаж ${floor}: ${state}">
        <span class="floor-zone-label">ЭТАЖ 0${floor}</span><span class="floor-zone-state">${state}</span>
      </button>`;
    }).join('');
  }

  function closeFloor(focusFloor = selected) {
    storyStage.hidden = true;
    facade.hidden = false;
    isOpening = false;
    instruction.textContent = completed.size === 5 ? 'Все пять этажей пройдены' : `Открыт этаж ${unlockedFloor()}`;
    floorZones.querySelector(`[data-floor="${focusFloor}"]`)?.focus();
  }

  function markComplete(floor) {
    if (completed.has(floor) || floor > unlockedFloor()) return;
    completed.add(floor);
    try { localStorage.setItem(FLOOR_PROGRESS_KEY, JSON.stringify([...completed])); } catch {}
    const next = floor < 5 ? floor + 1 : floor;
    selected = next;
    renderFloors(floor < 5 ? next : 0);
    closeFloor(next);
  }

  function showFloor(floor) {
    if (isOpening) return;
    const locked = floor > unlockedFloor();
    isOpening = true;
    selected = floor;
    history.replaceState(null, '', `/game?floor=${floor}`);
    renderFloors();
    shutter.classList.remove('flash');
    void shutter.offsetWidth;
    shutter.classList.add('flash');
    window.setTimeout(() => {
      storyStage.innerHTML = floor === 1 ? `
        <div class="story-visual"><img src="/assets/disco-corridor.webp" alt="Пустой ночной коридор с диско-шаром"></div>
        <div class="story-caption">
          <span class="story-number">ЭТАЖ 01 / 05</span>
          <div><h2>Пока играет свет</h2><p>В пустом коридоре медленно вращается диско-шар. Музыка ещё не началась, а её отражения уже добрались до каждой двери.</p></div>
          <div class="floor-actions"><label class="complete-check"><input type="checkbox" class="floor-complete" ${completed.has(1) ? 'checked disabled' : ''}><span>Задание пройдено</span></label><button type="button" class="story-back">← К фасаду</button></div>
        </div>` : `
        <div class="blank-floor"><button type="button" class="story-back blank-back">← К фасаду</button><label class="complete-check blank-check"><input type="checkbox" class="floor-complete" ${completed.has(floor) ? 'checked disabled' : locked ? 'disabled' : ''}><span>Задание пройдено</span></label></div>`;
      facade.hidden = true;
      storyStage.hidden = false;
      instruction.textContent = locked ? `Сначала пройди этаж ${unlockedFloor()}` : `Этаж ${floor} из 5`;
      storyStage.querySelector('.floor-complete').addEventListener('change', event => {
        if (event.target.checked) markComplete(floor);
      });
      storyStage.querySelector('.story-back').addEventListener('click', () => closeFloor(floor));
      storyStage.querySelector('.story-back').focus();
    }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 150);
  }

  floorZones.addEventListener('click', event => {
    const button = event.target.closest('button[data-floor]');
    if (button) showFloor(Number(button.dataset.floor));
  });
  reset.addEventListener('click', () => {
    completed.clear();
    try { localStorage.removeItem(FLOOR_PROGRESS_KEY); } catch {}
    selected = 1;
    history.replaceState(null, '', '/game?floor=1');
    renderFloors();
    closeFloor(1);
    instruction.textContent = 'Прогресс сброшен. Начни с первого этажа';
  });
  renderFloors();
  if (selected > unlockedFloor()) instruction.textContent = `Этаж ${selected} скрыт. Сначала пройди этаж ${unlockedFloor()}`;
}

const moscowTime = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit' });
function time(iso) { return moscowTime.format(new Date(iso)); }

function initSchedule() {
  const timeline = document.querySelector('#timeline');
  const controls = document.querySelector('#schedule-controls');
  const status = document.querySelector('#live-status');
  let selectedBuilding = 'Все корпуса';

  fetch('/api/schedule')
    .then(response => { if (!response.ok) throw new Error('schedule'); return response.json(); })
    .then(data => {
      const events = data.events.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
      const filters = ['Все корпуса', ...data.buildings];

      function renderStatus() {
        const now = Date.now();
        const current = events.filter(event => Date.parse(event.start) <= now && now < Date.parse(event.end));
        const next = events.find(event => Date.parse(event.start) > now);
        let label, detail;
        if (now < Date.parse(events[0].start)) {
          label = 'До начала'; detail = 'Ночь стартует 20 февраля в 20:00 МСК';
        } else if (current.length) {
          label = 'Сейчас идёт'; detail = current.map(event => event.title).join(' · ');
        } else if (next) {
          label = 'Сейчас пауза'; detail = `Далее в ${time(next.start)} — ${next.title}`;
        } else {
          label = 'Ночь завершилась'; detail = 'Спасибо, что были с нами';
        }
        const nextLine = current.length && next ? `<span class="next-line">Далее в ${time(next.start)} — ${escapeHtml(next.title)}</span>` : '';
        status.innerHTML = `<span class="status-pulse" aria-hidden="true"></span><div><strong>${label}</strong><p>${escapeHtml(detail)}</p>${nextLine}</div>`;
      }

      function renderTimeline() {
        const filtered = events.filter(event => selectedBuilding === 'Все корпуса' || event.building === selectedBuilding);
        const groups = new Map();
        filtered.forEach(event => {
          if (!groups.has(event.start)) groups.set(event.start, []);
          groups.get(event.start).push(event);
        });
        let lastDate = '';
        timeline.innerHTML = [...groups].map(([start, items]) => {
          const date = start.slice(0, 10);
          const day = date !== lastDate ? `<p class="timeline-day">${date === '2027-02-20' ? '20 ФЕВРАЛЯ · СУББОТА' : '21 ФЕВРАЛЯ · ВОСКРЕСЕНЬЕ'}</p>` : '';
          lastDate = date;
          return `${day}<section class="time-group"><h2>${time(start)}</h2><div class="time-events">${items.map(event => `
            <article class="schedule-event" data-start="${event.start}" data-end="${event.end}">
              <div><span class="event-kind">${escapeHtml(event.kind)}</span><h3>${escapeHtml(event.title)}</h3></div>
              <p>${escapeHtml(event.building)} <span aria-hidden="true">/</span> ${escapeHtml(event.room)}</p>
            </article>`).join('')}</div></section>`;
        }).join('');
        if (!filtered.length) timeline.innerHTML = '<p>Здесь пока нет событий.</p>';
        const now = Date.now();
        timeline.querySelectorAll('.schedule-event').forEach(element => {
          element.classList.toggle('is-current', Date.parse(element.dataset.start) <= now && now < Date.parse(element.dataset.end));
        });
      }

      controls.innerHTML = filters.map(filter => `<button type="button" data-filter="${escapeHtml(filter)}" aria-pressed="${filter === selectedBuilding}">${escapeHtml(filter)}</button>`).join('');
      controls.addEventListener('click', event => {
        const button = event.target.closest('button[data-filter]');
        if (!button) return;
        selectedBuilding = button.dataset.filter;
        controls.querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
        renderTimeline();
      });
      renderStatus();
      renderTimeline();
      window.setInterval(() => { renderStatus(); renderTimeline(); }, 60000);
    })
    .catch(() => { timeline.innerHTML = '<p>Не удалось загрузить расписание. Обновите страницу позже.</p>'; });
}

if (route === '/game') app.innerHTML = game();
else if (route === '/schedule') app.innerHTML = scheduleShell();
else if (route === '/about') app.innerHTML = about();
else app.innerHTML = home();

initNav();
if (route === '/game') initGame();
if (route === '/schedule') initSchedule();
