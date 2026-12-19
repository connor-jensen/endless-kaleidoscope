export const clamp01 = (x) => Math.min(1, Math.max(0, x));

export const lerp = (a, b, t) => a + (b - a) * t;

/** Smoothstep: 0 below a, 1 above b, eased in between. */
export function smooth(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** Constant speed, soft at both ends. */
export function glide(x) {
  const soft = 0.12, peak = 1 / (1 - soft);
  x = clamp01(x);
  if (x < soft) return peak * x * x / (2 * soft);
  if (x > 1 - soft) return 1 - peak * (1 - x) * (1 - x) / (2 * soft);
  return peak * (x - soft / 2);
}

/**
 * Shrinks a tiling from size `from` to size `to` so that it looks equally fast all the way, for t from 0 to 1.
 * Everything in a shrinking tiling heads for the centre at a speed set by how far out it is, plus the size of its own
 * tile. So the big tiles at the start have to shrink more slowly, for their size, than the small ones at the end.
 * `bulge` is for a tiling whose outer tiles get bigger again as it shrinks: they add bulge / size to a tile's own size.
 */
export function shrink(from, to, t, bulge = 0) {
  const effort = (s) => Math.log(from / s) + 1 - s / from + bulge * (1 / s - 1 / from), goal = t * effort(to);
  let lo = to, hi = from;
  for (let i = 0; i < 30; i++) {
    const mid = Math.sqrt(lo * hi);
    if (effort(mid) > goal) lo = mid; else hi = mid;
  }
  return t <= 0 ? from : t >= 1 ? to : Math.sqrt(lo * hi);
}
