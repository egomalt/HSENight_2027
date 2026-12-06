import { siteYellowRgb } from '../../theme';

const title = 'THERE YOU ARE';
const { exp, hypot, max, min, sin } = Math;
const { red, green, blue } = siteYellowRgb;

const clamp = (value: number) => min(1, max(0, value));

function smooth(value: number) {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
}

function preparePoster(
  canvas: HTMLCanvasElement,
  context: CanvasRenderingContext2D,
  reducedMotion: MediaQueryList,
) {
  const { clientWidth, clientHeight } = canvas;
  if (!clientWidth || !clientHeight) return;

  const scale = min(window.devicePixelRatio, 2300 / max(clientWidth, clientHeight));
  const width = canvas.width = max(1, Math.round(clientWidth * scale));
  const height = canvas.height = max(1, Math.round(clientHeight * scale));
  const cell = max(1, Math.round(min(width * 0.081, height * 0.118)));
  const left = width - cell * 2.51;

  const plate = document.createElement('canvas');
  plate.width = width;
  plate.height = height;
  const lettering = plate.getContext('2d');
  if (!lettering) return;

  const fontSize = height * 0.68;
  lettering.font = `800 ${fontSize}px Poster`;
  lettering.textAlign = 'center';
  lettering.letterSpacing = `${-fontSize * 0.055}px`;

  const metrics = lettering.measureText(title);
  const textWidth = metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight;
  const textHeight = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
  const baseline = lettering.measureText('T').actualBoundingBoxAscent;
  lettering.translate(width / 2, -max(3 * scale, 0.0032 * height));
  lettering.scale(0.986 * width / textWidth, 0.5 * height / textHeight);
  lettering.translate((metrics.actualBoundingBoxLeft - metrics.actualBoundingBoxRight) / 2, 0);
  lettering.fillText(title, 0, baseline);

  const sharp = lettering.getImageData(0, 0, width, height).data;
  lettering.save();
  lettering.resetTransform();
  lettering.clearRect(0, 0, width, height);
  lettering.restore();
  lettering.filter = `blur(${cell * 0.105}px)`;
  lettering.fillText(title, 0, baseline);
  const blurred = lettering.getImageData(0, 0, width, height).data;

  const poster = context.createImageData(width, height);
  const background = poster.data;
  for (let y = 0, pixel = 0; y < height; y++) {
    const fade = min(1, max(0, (y / height - 0.85) / 0.145));
    for (let x = 0; x < width; x++, pixel += 4) {
      const ink = sharp[pixel + 3] / 255;
      const grain = (Math.random() + Math.random() - 1) * 14;
      const light = 1 - 0.13 * ((x / width - 0.5) ** 2 + (y / height - 0.5) ** 2);
      background[pixel] = ((red + 6) * light * (1 - ink) + 13 * ink + grain) * (1 - fade) + red * fade;
      background[pixel + 1] = (((green + 3) * light + 7 * y / height) * (1 - ink) + 10 * ink + grain) * (1 - fade) + green * fade;
      background[pixel + 2] = blue + ((5 - blue) * ink + grain * 0.8) * (1 - fade);
      background[pixel + 3] = 255;
    }
  }

  context.putImageData(poster, 0, 0);
  const frame = context.createImageData(width, height);
  const output = frame.data;
  const falloff = cell * 0.31;
  const dirtyLeft = max(0, Math.floor(left - falloff));
  let previousOffset: number | undefined;
  let previousTop: number | undefined;
  let previousBottom: number | undefined;

  return function drawGlass() {
    const offset = reducedMotion.matches ? 0 : Math.round(min(max(0, window.scrollY) * scale * 0.17, height * 0.075));
    if (offset === previousOffset) return;
    previousOffset = offset;

    const top = height * 0.27 + offset;
    const gridTop = min(height, max(0, Math.floor(top - falloff)));
    const gridBottom = min(height, Math.ceil(top + 3 * cell + falloff));
    const dirtyTop = min(gridTop, previousTop ?? gridTop);
    const dirtyBottom = max(gridBottom, previousBottom ?? gridBottom);
    previousTop = gridTop;
    previousBottom = gridBottom;

    // Restore the previous position of the glass before drawing its new one.
    for (let row = dirtyTop; row < dirtyBottom; row++) {
      const from = (row * width + dirtyLeft) * 4;
      const to = (row + 1) * width * 4;
      output.set(background.subarray(from, to), from);
    }

    for (let row = gridTop; row < gridBottom; row++) {
      const y = (row - top) / cell;
      for (let column = dirtyLeft; column < width; column++) {
        const x = (column - left) / cell;
        // Blend the irregular outline into the poster behind it.
        const outline = hypot((x - 1.69) * 0.73, (y - 1.53) * 0.69);
        const breakup = 0.14 * sin(6.7 * y + 1.6 * x) + 0.07 * sin(14 * x - 8 * y);
        const coverage = smooth((1.12 - outline + breakup) / 0.31);
        if (coverage === 0) continue;

        const warpedX = x + 0.025 * sin(8 * y + x) + 0.014 * sin(21 * y);
        const warpedY = y + 0.029 * sin(7 * x - y) + 0.013 * sin(18 * x + 1.5);
        const wave = sin(5.1 * x + 3.4 * y + 1.4 * sin(4 * y - 2 * x)) * 0.115;
        const crossWave = sin(4.5 * y - 3.7 * x + 1.3 * sin(5 * x)) * 0.12;
        const sampleX = min(width - 1, max(0, Math.round(column + cell * (wave + 0.16 * sin(2 * Math.PI * warpedX)))));
        const sampleY = min(height - 1, max(0, Math.round(row + cell * (crossWave + 0.16 * sin(2 * Math.PI * warpedY)))));
        const ink = blurred[(sampleY * width + sampleX) * 4 + 3] / 255;
        const folds = sin(4.9 * x - 3.1 * y + 2.25 * sin(3.2 * y + x))
          + 0.65 * sin(6.9 * y + 4.4 * x + 1.3 * sin(5 * x));
        const pools = smooth((folds + 0.78) / 1.9);
        const reflection = exp(-(((folds - 0.05) / 0.12) ** 2));
        const shade = clamp(0.05 + 0.76 * pools + 0.52 * ink);
        const glow = 0.255 * reflection;
        const pixel = (row * width + column) * 4;
        const grain = (background[pixel + 2] - (blue + (5 - blue) * sharp[pixel + 3] / 255)) * 0.62;
        output[pixel] += (19 + (red - 24) * (1 - shade) + 28 * glow + grain - output[pixel]) * coverage;
        output[pixel + 1] += (12 + (green - 21) * (1 - shade) + 39 * glow + grain - output[pixel + 1]) * coverage;
        output[pixel + 2] += (4 + (blue + 3) * (1 - shade) + 18 * glow + grain * 0.5 - output[pixel + 2]) * coverage;
      }
    }

    context.putImageData(frame, 0, 0, dirtyLeft, dirtyTop, width - dirtyLeft, dirtyBottom - dirtyTop);
  };
}

export function mountPosterGlass(canvas: HTMLCanvasElement, onReady: () => void) {
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) return;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let stopped = false;
  let ready = false;
  let drawGlass: (() => void) | undefined;
  let frameRequest = 0;
  let resizeTimer = 0;

  const prepare = () => {
    drawGlass = preparePoster(canvas, context, reducedMotion);
    drawGlass?.();
    if (drawGlass && !ready) {
      ready = true;
      onReady();
    }
  };

  function scheduleGlass() {
    if (frameRequest) return;
    frameRequest = window.requestAnimationFrame(() => {
      frameRequest = 0;
      drawGlass?.();
    });
  }

  function onResize() {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(prepare, 120);
  }

  void document.fonts.load('800 100px Poster').then(() => {
    if (stopped) return;
    prepare();
    window.addEventListener('scroll', scheduleGlass, { passive: true });
    window.addEventListener('resize', onResize);
    reducedMotion.addEventListener('change', scheduleGlass);
  }).catch(() => {
    // The real heading remains visible if the poster font cannot load.
  });

  return () => {
    stopped = true;
    window.cancelAnimationFrame(frameRequest);
    window.clearTimeout(resizeTimer);
    window.removeEventListener('scroll', scheduleGlass);
    window.removeEventListener('resize', onResize);
    reducedMotion.removeEventListener('change', scheduleGlass);
  };
}
