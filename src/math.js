export const clamp01 = (x) => Math.min(1, Math.max(0, x));

export const lerp = (a, b, t) => a + (b - a) * t;

/** Smoothstep: 0 below a, 1 above b, eased in between. */
export function smooth(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** The same, but softer still: its speed has no corners either, so whatever moves by it never jerks. Anything that is seen to move goes by this one. */
export function ease(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * t * (10 + t * (6 * t - 15));
}

/** Constant speed, soft at both ends, with no corner in its speed. */
export function glide(x) {
  const soft = 0.14, peak = 1 / (1 - soft), ramp = (u) => peak * soft * u * u * u * (1 - u / 2);
  x = clamp01(x);
  return x < soft ? ramp(x / soft) : x > 1 - soft ? 1 - ramp((1 - x) / soft) : peak * (x - soft / 2);
}

/** The smaller of two numbers, but turning from one to the other smoothly, over about `soft`. */
export const softMin = (a, b, soft) => Math.min(a, b) - soft * Math.log1p(Math.exp(-Math.abs(a - b) / soft));
/** The same, but it is exactly the smaller one wherever they are more than `soft` apart. */
export const exactMin = (a, b, soft) => Math.min(a, b) - soft * Math.max(0, 1 - Math.abs(a - b) / soft) ** 3 / 6;

/**
 * Shrinks a tiling from size `from` to size `to` so that it looks equally fast all the way, for t from 0 to 1.
 * Everything in a shrinking tiling heads for the centre at a speed set by how far out it is, plus the size of its own
 * tile. So the big tiles at the start have to shrink more slowly, for their size, than the small ones at the end.
 * `bulge` is for a tiling whose outer tiles get bigger again as it shrinks: they add bulge / size to a tile's own size.
 */
export function shrink(from, to, t, bulge = 0) {
  const effort = (s) => Math.log(from / s) + 1 - s / from + bulge * (1 / s - 1 / from), goal = t * effort(to);
  let lo = to, hi = from;
  for (let i = 0; i < 46; i++) {                            // to the last digit: less would show as a tremble in its speed
    const mid = Math.sqrt(lo * hi);
    if (effort(mid) > goal) lo = mid; else hi = mid;
  }
  return t <= 0 ? from : t >= 1 ? to : Math.sqrt(lo * hi);
}
