const title = 'THERE YOU ARE';
const { abs, exp, hypot, max, min } = Math;

function preparePoster(
  canvas: HTMLCanvasElement,
  context: CanvasRenderingContext2D,
  reducedMotion: MediaQueryList,
) {
  const { clientWidth, clientHeight } = canvas;
  if (!clientWidth || !clientHeight) return;

  const scale = min(window.devicePixelRatio, 2300 / clientWidth);
  const width = canvas.width = Math.round(clientWidth * scale);
  const height = canvas.height = Math.round(clientHeight * scale);
  const cell = max(1, Math.round(min(width * 0.076, height * 0.116)));
  const left = width - cell * 2.51;
  const radius = cell * 0.192;
  const gridHalf = 1.5 * cell;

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
  lettering.filter = `blur(${cell * 0.166}px)`;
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
      background[pixel] = (261 * light * (1 - ink) + 13 * ink + grain) * (1 - fade) + 255 * fade;
      background[pixel + 1] = ((204 * light + 7 * y / height) * (1 - ink) + 10 * ink + grain) * (1 - fade) + 201 * fade;
      background[pixel + 2] = 14 + (-9 * ink + grain * 0.8) * (1 - fade);
      background[pixel + 3] = 255;
    }
  }

  context.putImageData(poster, 0, 0);
  const frame = context.createImageData(width, height);
  const output = frame.data;
  const falloff = cell * 0.065;
  const dirtyLeft = max(0, Math.floor(left - falloff));
  let previousOffset: number | undefined;
  let previousTop: number | undefined;
  let previousBottom: number | undefined;

  return function drawGlass() {
    const offset = reducedMotion.matches ? 0 : Math.round(min(max(0, window.scrollY) * scale * 0.17, height * 0.075));
    if (offset === previousOffset) return;
    previousOffset = offset;

    const top = height * 0.044 + offset;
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

    const centerX = left + gridHalf;
    const centerY = top + gridHalf;
    for (let row = gridTop; row < gridBottom; row++) {
      const gridY = row - centerY;
      const cellY = (row - top) / cell;
      const y = (cellY - Math.floor(cellY) - 0.5) * cell;
      for (let column = dirtyLeft; column < width; column++) {
        const gridX = column - centerX;
        const ax = abs(gridX) - gridHalf + radius;
        const ay = abs(gridY) - gridHalf + radius;
        const dx = max(0, ax);
        const dy = max(0, ay);
        const length = hypot(dx, dy);
        const depth = radius - length - min(0, max(ax, ay));
        const pixel = (row * width + column) * 4;

        if (depth < 0) {
          const shadow = 0.135 * exp(depth / (cell * 0.032));
          for (let channel = 0; channel < 3; channel++) {
            output[pixel + channel] *= 1 - shadow;
          }
          continue;
        }

        // The entire grid has one rounded outline, including at the tile seams.
        const cellX = (column - left) / cell;
        const x = (cellX - Math.floor(cellX) - 0.5) * cell;
        const seamDepth = cell / 2 - max(abs(x), abs(y));
        const atOutline = depth < seamDepth;
        const nx = atOutline
          ? Math.sign(gridX) * (length ? dx / length : Number(ax > ay))
          : Math.sign(x) * Number(abs(x) > abs(y));
        const ny = atOutline
          ? Math.sign(gridY) * (length ? dy / length : Number(ay >= ax))
          : Math.sign(y) * Number(abs(y) >= abs(x));
        const t = min(depth, seamDepth) / cell;
        const curve = 0.122 * exp(-t * 32);
        const sampleX = min(width - 1, max(0, Math.round(column - x * 0.21 - nx * curve * cell)));
        const sampleY = min(height - 1, max(0, Math.round(row - y * 0.21 - ny * curve * cell)));
        const ink = blurred[(sampleY * width + sampleX) * 4 + 3] / 255;
        const reflection = abs(nx * 0.76 + ny * 0.65) ** 4;
        const rim = exp(-t * 93);
        const shine = 0.054 + 0.055 * (0.5 - y / cell)
          + (0.14 + 0.55 * reflection) * rim + 0.14 * exp(-t * 26) * reflection;
        const shadow = 0.18 * exp(-abs(t - 0.036) * 46) + 0.052 * exp(-t * 10);
        const grain = background[pixel + 2] - (14 - 9 * sharp[pixel + 3] / 255);
        const green = 201 + 7 * row / height;
        const reflectionMix = min(1, shine);
        const transmission = (1 - shadow) * (1 - reflectionMix);
        const reflected = 255 * reflectionMix + grain;
        output[pixel] = (259 * (1 - ink) + 13 * ink) * transmission + reflected;
        output[pixel + 1] = (green * (1 - ink) + 10 * ink) * transmission + reflected;
        output[pixel + 2] = (13 * (1 - ink) + 5 * ink) * transmission + reflected;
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
