// Colour. Palettes are built in OKLCH so lightness and colourfulness stay under control,
// and one palette becomes the next by travelling round the hue wheel, never through grey.

import { clamp01, lerp } from './math.js';

/** OKLCH to gamma-encoded sRGB. A colour too vivid for the screen has its chroma eased off until it fits. */
export function oklchToSrgb([L, C, hDeg]) {
  const h = hDeg * Math.PI / 180;
  let out;
  for (let k = 0; k < 24; k++) {
    const a = C * Math.cos(h), b = C * Math.sin(h);
    const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
    const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
    const s = Math.pow(L - 0.0894841775 * a - 1.2914855480 * b, 3);
    out = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
           -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
           -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
    if (Math.min(...out) >= -0.002 && Math.max(...out) <= 1.002) break;
    C *= 0.92;
  }
  return out.map((x) => {
    x = clamp01(x);
    return x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
  });
}

/** Lightness and chroma of the five colours (dark base, deep, mid, bright, accent) for a dark, medium or light scene. */
const KEYS = [
  { L: [0.10, 0.28, 0.64, 0.93, 0.76], C: [0.04, 0.09, 0.18, 0.05, 0.21] },
  { L: [0.17, 0.40, 0.67, 0.94, 0.73], C: [0.06, 0.13, 0.16, 0.05, 0.20] },
  { L: [0.30, 0.56, 0.80, 0.975, 0.64], C: [0.10, 0.14, 0.10, 0.02, 0.20] },
];

/**
 * A scene's five colours as [L, C, h] triples: dark base, deep, mid, bright, accent.
 * @param {number} hue    base hue in degrees
 * @param {number} key    0 dark, 1 medium, 2 light
 * @param {number} accent how far round the wheel the accent colour sits from the base
 */
export function paletteLch(hue, key, accent) {
  const k = KEYS[key];
  const shift = [0, 0, 20, 35, accent];
  hue = ((hue % 360) + 360) % 360;
  if (hue >= 85 && hue < 130) hue = 130 + (hue - 85) * 50 / 45;   // olive and mustard read as mud: move them into the greens
  const warm = hue >= 25 && hue < 85 && key < 2;                   // dark oranges read as brown: lift them to amber and gold
  return k.L.map((L, i) => {
    const lift = warm && (i === 1 || i === 2) ? 0.14 : 0;
    return [L + lift, k.C[i] * (warm ? 1.3 : 1), hue + shift[i]];
  });
}

/** Between two OKLCH colours, the short way round the hue wheel. */
function mixLch(a, b, t) {
  const turn = ((((b[2] - a[2]) % 360) + 540) % 360) - 180;
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), a[2] + turn * t];
}

export const RAMP_STOPS = 4;

/**
 * The colours a palette passes through on its way to the next: RAMP_STOPS palettes of five sRGB colours,
 * the first equal to `from` and the last to `to`. The shader interpolates between neighbouring stops,
 * so a pixel part-way through a morph gets a vivid in-between hue, not the grey a straight blend would give.
 */
export function paletteRamp(from, to) {
  const out = new Float32Array(RAMP_STOPS * 5 * 3);
  for (let stop = 0; stop < RAMP_STOPS; stop++) {
    const t = stop / (RAMP_STOPS - 1);
    for (let i = 0; i < 5; i++) out.set(oklchToSrgb(mixLch(from[i], to[i], t)), (stop * 5 + i) * 3);
  }
  return out;
}
