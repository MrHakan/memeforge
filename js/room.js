// The room takes its colour from the meme.
//
// Every surface in css/app.css is an OKLCH colour built from two numbers: a hue
// (--room-h) and how much of it to use (--room-c). Lightness is fixed in the
// stylesheet, so contrast holds whatever picture lands on the bench.

import { $ } from './util.js';

const HOME = { hue: 262, amount: 1 };
const SIZE = 40;
const BINS = 36;

let current = HOME.hue;

const linear = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** sRGB bytes to OKLab. */
function oklab(r, g, b) {
  r = linear(r); g = linear(g); b = linear(b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** The picture's dominant hue, and how colourful it is overall (0 to 1). */
export function readHue(source) {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let data;
  try {
    ctx.drawImage(source, 0, 0, SIZE, SIZE);
    ({ data } = ctx.getImageData(0, 0, SIZE, SIZE));
  } catch {
    return HOME; // a picture we may show but not read
  }

  const bins = Array.from({ length: BINS }, () => ({ weight: 0, a: 0, b: 0 }));
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const [lightness, a, b] = oklab(data[i], data[i + 1], data[i + 2]);
    const chroma = Math.hypot(a, b);
    total += chroma;
    if (chroma < 0.025 || lightness < 0.12) continue;
    const hue = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
    const bin = bins[Math.floor(hue / (360 / BINS))];
    bin.weight += chroma;
    bin.a += a;
    bin.b += b;
  }

  // Judge each hue together with its neighbours so one that straddles a bin
  // edge is not split in half.
  let best = null;
  bins.forEach((bin, i) => {
    const group = [bins[(i + BINS - 1) % BINS], bin, bins[(i + 1) % BINS]];
    const weight = group.reduce((sum, g) => sum + g.weight, 0);
    if (!best || weight > best.weight) best = { weight, group };
  });
  if (!best?.weight) return { hue: HOME.hue, amount: 0.12 };

  const a = best.group.reduce((sum, g) => sum + g.a, 0);
  const b = best.group.reduce((sum, g) => sum + g.b, 0);
  return {
    hue: flattering((Math.atan2(b, a) * 180 / Math.PI + 360) % 360),
    amount: Math.min(1, Math.max(0.12, (total / (SIZE * SIZE)) * 14)),
  };
}

/** Dark yellow is olive drab. Lean those pictures to amber or to green. */
function flattering(hue) {
  if (hue <= 76 || hue >= 134) return hue;
  return hue < 106 ? 76 : 134;
}

export function paintRoom({ hue, amount } = HOME) {
  // Turn the short way round the wheel; the property is a plain number.
  current += ((hue - current + 540) % 360) - 180;
  const root = document.documentElement;
  root.style.setProperty('--room-h', current.toFixed(1));
  root.style.setProperty('--room-c', amount.toFixed(3));
  tintBrowser();
}

/** Match the browser's own toolbar to the top bar. */
export function tintBrowser() {
  const meta = document.querySelector('meta[name=theme-color]');
  const bar = $('.topbar');
  if (meta && bar) requestAnimationFrame(() => meta.setAttribute('content', getComputedStyle(bar).backgroundColor));
}
