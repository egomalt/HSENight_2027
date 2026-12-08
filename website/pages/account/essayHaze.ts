import { siteYellowRgb } from '../../theme';

const { sin, exp, hypot, min, max } = Math;
const { red, green, blue } = siteYellowRgb;

function smooth(value: number) {
  const t = min(1, max(0, value));
  return t * t * (3 - 2 * t);
}

export function paintEssayHaze(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d');
  if (!context) return;

  const width = canvas.width = 620;
  const height = canvas.height = 215;
  const picture = context.createImageData(width, height);

  for (let row = 0, pixel = 0; row < height; row++) {
    const y = row / height * 3.8 - 0.45;
    for (let column = 0; column < width; column++, pixel += 4) {
      const x = column / width * 4.1 - 0.5;
      const outline = hypot((x - 1.59) * 0.66, (y - 1.49) * 0.68);
      const breakup = 0.14 * sin(6.7 * y + 1.6 * x) + 0.07 * sin(14 * x - 8 * y);
      const alpha = smooth((1.12 - outline + breakup) / 0.31);
      if (!alpha) continue;

      const folds = sin(4.9 * x - 3.1 * y + 2.25 * sin(3.2 * y + x))
        + 0.65 * sin(6.9 * y + 4.4 * x + 1.3 * sin(5 * x));
      const shade = 0.05 + 0.76 * smooth((folds + 0.78) / 1.9);
      const glow = 0.255 * exp(-(((folds - 0.05) / 0.12) ** 2));
      const grain = (Math.random() - 0.5) * 7;

      picture.data[pixel] = 19 + (red - 24) * (1 - shade) + 28 * glow + grain;
      picture.data[pixel + 1] = 12 + (green - 21) * (1 - shade) + 39 * glow + grain;
      picture.data[pixel + 2] = 4 + (blue + 3) * (1 - shade) + 18 * glow;
      picture.data[pixel + 3] = 255 * alpha;
    }
  }

  context.putImageData(picture, 0, 0);
}
