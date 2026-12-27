import { excerpts as tracks } from '../data/excerpts';

export function mountPoster(root: HTMLElement) {
  const $ = (selector: string) => root.querySelector<HTMLElement>(selector)!;
  const $$ = (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];
  const hash = location.hash.slice(1);
  if (['apply', 'account', 'schedule'].includes(hash)) {
    location.replace(hash === 'schedule' ? 'schedule' : 'account');
    return;
  }
  const wall = $('.wall');
  const lines = tracks.map((t) => t.line);
  for (let i = 0; i < 9; i++) {
    const row = document.createElement('div');
    const start = [0, 4, 8, 13, 16, 2, 6, 11, 18][i];
    for (let j = 0; j < 7; j++) {
      const fragment = document.createElement(i === 3 && j === 1 ? 'mark' : 'span');
      fragment.textContent = lines[(start + j) % lines.length];
      row.append(fragment, ' ');
    }
    wall.append(row);
  }
  const title = $('h1 svg'),
    narrow = matchMedia('(max-width:680px)');
  const thin = matchMedia('(max-width:900px)');
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  const gone = new Set();
  const feed = $('.lyrics');
  const slips = $('.slips');
  const count = () => (narrow.matches ? 7 : thin.matches ? 14 : tracks.length);

  function populate() {
    slips.innerHTML = Array.from({ length: count() }, (_, i) => {
      const id = i % tracks.length,
        t = tracks[id];
      let bars = '';
      for (let j = 0; j < 28; j++)
        bars +=
          '<rect x="0" y="' +
          j * 3.5 +
          '" width="12" height="' +
          (1 + ((j * 11 + id * 13 + j * id) % 6) * 0.31) +
          '"/>';
      return (
        '<button data-slip="' +
        id +
        '" class="slip' +
        (gone.has(id) ? ' gone' : '') +
        '" ' +
        (gone.has(id) ? 'disabled' : '') +
        ' aria-label="Сорвать отрывок · ' +
        t.state +
        '"><span>' +
        t.state +
        '</span><svg aria-hidden="true" viewBox="0 0 12 100" preserveAspectRatio="none">' +
        bars +
        '</svg></button>'
      );
    }).join('');
  }
  function layout() {
    title.setAttribute('viewBox', narrow.matches ? '0 0 526 307' : '0 0 934 150');
    $('#you').setAttribute('transform', narrow.matches ? 'translate(-408 157)' : 'translate(0 0)');
    populate();
  }
  layout();
  narrow.onchange = layout;
  thin.onchange = layout;
  let selected = -1;
  function reveal(id: number, save = true) {
    selected = id;
    const dest = $('#track-' + (id + 1));
    $$('.selected').forEach((n) => n.classList.remove('selected'));
    dest.classList.add('selected');
    if (save) history.replaceState(null, '', '#' + dest.id);
    dest.focus({ preventScroll: true });
    dest.scrollIntoView({ block: 'center', behavior: reduced.matches ? 'instant' : 'smooth' });
  }
  const floor = document.createElement('div');
  floor.className = 'landing';
  floor.setAttribute('aria-hidden', 'true');
  $('.afisha-footer').before(floor);
  function drop(b: HTMLButtonElement) {
    const pos = b.getBoundingClientRect(),
      style = getComputedStyle(b);
    const w = parseFloat(style.width),
      h = parseFloat(style.height);
    const p = document.createElement('div');
    p.className = 'slip loose';
    p.innerHTML = b.innerHTML;
    Object.assign(p.style, {
      width: w + 'px',
      height: h + 'px',
      gap: style.gap,
      borderLeft: style.borderLeft,
      borderTop: style.borderTop,
    });
    p.querySelector('span')!.style.fontSize = getComputedStyle(b.querySelector('span')!).fontSize;
    p.querySelector('svg')!.style.width = getComputedStyle(b.querySelector('svg')!).width;
    floor.style.height = h + 36 + 'px';
    floor.append(p);
    const area = floor.getBoundingClientRect();
    const x0 = pos.left + pos.width / 2 - area.left,
      y0 = pos.top + pos.height / 2 - area.top;
    const rotation = new DOMMatrix(getComputedStyle($('.paper')).transform);
    const start = Math.atan2(rotation.b, rotation.a);
    const dir = Math.random() < 0.5 ? -1 : 1,
      phase = Math.random() * 6.28;
    const end = dir * (1.1 + Math.random() * 0.42);
    const ground = area.height - 4 - Math.random() * 8;
    const radius = (a: number) => (Math.abs(Math.cos(a)) * h + Math.abs(Math.sin(a)) * w) / 2;
    const edge = Math.hypot(w, h) / 2;
    const x1 = Math.max(edge, Math.min(area.width - edge, x0 + (Math.random() - 0.5) * area.width * 0.32));
    const y1 = ground - radius(end);
    const D = y1 - y0;
    const flight = D / (410 + Math.random() * 65) + 0.72;
    const peel = 0.32,
      settle = 0.55;
    const duration = peel + flight + settle;
    const smooth = (z: number) => {
      z = Math.min(1, Math.max(0, z));
      return z * z * (3 - 2 * z);
    };
    const frame = (x: number, y: number, a: number, tilt: number) =>
      'translate3d(' + (x - x1) + 'px,' + (y - y1) + 'px,0) rotate(' + a + 'rad) rotateY(' + tilt + 'rad)';
    p.style.left = (x1 / area.width) * 100 + '%';
    p.style.top = (y1 / area.height) * 100 + '%';
    p.style.marginLeft = -w / 2 + 'px';
    p.style.marginTop = -h / 2 + 'px';
    p.style.transform = frame(x1, y1, end, 0);
    if (reduced.matches) return;
    const frames = [];
    const n = Math.ceil(duration * 45);
    const fall = (t: number) => t - 0.55 * (1 - Math.exp(-t / 0.55));
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * duration - peel;
      let x, y, a, tilt;
      if (t < 0) {
        const u = smooth(1 + t / peel);
        a = start + 0.17 * dir * u;
        x = x0 - h * 0.5 * (Math.sin(a) - Math.sin(start));
        y = y0 + u * 5;
        tilt = 0.23 * u;
      } else if (t < flight) {
        const f = fall(t) / fall(flight),
          rem = flight - t;
        const sway = smooth(t / 0.65) * smooth(rem / 0.95);
        const wind = Math.sin(t * 4.9 + phase) + 0.32 * Math.sin(t * 7.1);
        const release = 1 - smooth(t / 0.72);
        x =
          x0 +
          (x1 - x0) * smooth(f) -
          h * 0.5 * (Math.sin(start + 0.17 * dir) - Math.sin(start)) * release +
          sway * wind * Math.min(55, area.width * 0.075);
        a =
          start +
          0.17 * dir * release +
          sway * (wind * 0.56 + 0.12 * Math.sin(t * 2)) +
          (end - dir * 0.29 - start) * smooth(f);
        tilt = 0.23 * release + sway * 0.91 * Math.sin(6 * t + phase);
        y = y0 + 5 + (D - 5) * f + sway * 9 * Math.sin(t * 9);
        y = Math.min(y, ground - radius(a));
      } else {
        const u = (t - flight) / settle;
        a = end - dir * 0.29 * (1 - u) ** 3 * Math.cos(8 * u);
        x = x1;
        y = ground - radius(a) - 7 * Math.abs(Math.sin(7 * u)) * (1 - u) ** 3;
        tilt = 0;
      }
      frames.push({ transform: frame(x, y, a, tilt) });
    }
    p.animate(frames, { duration: duration * 1000, easing: 'linear' });
  }
  slips.onclick = (e) => {
    const b = e.target instanceof Element && e.target.closest('button');
    if (!b || b.disabled) return;
    drop(b);
    gone.add(Number(b.dataset.slip));
    b.disabled = true;
    b.classList.add('gone');
  };
  const spin = $('.surprise');
  const reels = [...spin.querySelectorAll('.reel')];
  spin.onclick = async () => {
    if (spin.getAttribute('aria-busy') === 'true') return;
    spin.setAttribute('aria-busy', 'true');
    let id;
    do {
      id = Math.floor(Math.random() * tracks.length);
    } while (id === selected);
    const symbols = ['7', '★', '♥', '✦', '?'];
    const result = symbols[Math.floor(Math.random() * 4)];
    await Promise.all(
      reels.map(async (reel, j) => {
        const strip = reel.firstElementChild!;
        const old = strip.lastElementChild!.textContent;
        const items = [old, ...Array.from({ length: 8 + 3 * j }, (_, i) => symbols[(i + j) % 5]), result];
        strip.innerHTML = items.map((x) => '<i>' + x + '</i>').join('');
        if (!reduced.matches) {
          await strip.animate(
            [{ transform: 'translateY(0)' }, { transform: 'translateY(-' + (items.length - 1) * 100 + '%)' }],
            { duration: 620 + 240 * j, easing: 'cubic-bezier(.21,.62,.22,1)' },
          ).finished;
        }
        strip.innerHTML = '<i>' + result + '</i>';
      }),
    );
    selected = id;
    const choice = $('#track-' + (id + 1));
    $$('.selected').forEach((el) => el.classList.remove('selected'));
    choice.classList.add('selected');
    feed.prepend(choice);
    $('.announcement').textContent = choice.innerText;
    if (!reduced.matches)
      choice.animate(
        [
          { transform: 'translateY(-25px)', opacity: 0 },
          { transform: 'translateY(3px)', opacity: 1, offset: 0.77 },
          { transform: 'translateY(0)', opacity: 1 },
        ],
        { duration: 380, easing: 'ease-out' },
      );
    spin.removeAttribute('aria-busy');
  };
  if (hash === 'collection' || hash === 'excerpts')
    requestAnimationFrame(() => $('#excerpts').scrollIntoView());
  if (/^track-\d+$/.test(hash) && tracks[+hash.slice(6) - 1])
    requestAnimationFrame(() => reveal(+hash.slice(6) - 1, false));
  return () => {
    narrow.onchange = thin.onchange = null;
    spin.onclick = slips.onclick = null;
    wall.replaceChildren();
    floor.remove();
  };
}
