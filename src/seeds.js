// The sunflower: where its seeds are, and the piece of it that a scene starts in. The same seeds as foldSunflower in shaders/folds.glsl.

/** The angle from each seed to the next. It is the one that keeps them furthest from ever lining up. */
export const GOLDEN_TURN = Math.PI * (3 - Math.sqrt(5));

function seedAt(k, ease) {
  const out = Math.sqrt(Math.log1p(Math.exp(ease * k)) / ease);
  return [out * Math.cos(GOLDEN_TURN * k), out * Math.sin(GOLDEN_TURN * k)];
}

/** The corners of a seed's cell, in order, as seen from the seed: a large square, cut back half-way to every other seed. */
function cellOf(k, ease) {
  const here = seedAt(k, ease);
  let cell = [[-9, -9], [9, -9], [9, 9], [-9, 9]];
  for (let j = k - 60; j <= k + 60; j++) {
    if (j === k) continue;
    const there = seedAt(j, ease), d = [there[0] - here[0], there[1] - here[1]], most = (d[0] * d[0] + d[1] * d[1]) / 2;
    const past = (p) => p[0] * d[0] + p[1] * d[1] - most, next = [];
    cell.forEach((p, i) => {
      const q = cell[(i + 1) % cell.length], a = past(p), b = past(q);
      if (a <= 0) next.push(p);
      if (a * b < 0) next.push([p[0] + (q[0] - p[0]) * a / (a - b), p[1] + (q[1] - p[1]) * a / (a - b)]);
    });
    cell = next;
  }
  return { here, cell };
}

/**
 * The piece between two creases that a scene starts in, large enough to hold the screen: the roomiest of those near the middle.
 * @returns here: its seed. ray: the direction of the cell's corner it lies next to, seen from there. side: on which side of that, 1 or -1.
 *   middle: its own middle, and margin: how far that is from its edges.
 */
export function homeOf(ease) {
  let best = { margin: 0 };
  for (let k = -20; k <= 20; k++) {
    const { here, cell } = cellOf(k, ease), out = Math.hypot(...here);
    if (out * out > 1 + 0.35 / ease) continue;
    cell.forEach((a, i) => {
      for (const side of [1, -1]) {
        const b = cell[(i + side + cell.length) % cell.length], la = Math.hypot(...a), lb = Math.hypot(...b);
        // half-way between the two corners, by angle, is the next crease: it cuts the side between them in the same shares as their distances
        const c = [0, 1].map((x) => (a[x] * lb + b[x] * la) / (la + lb)), lc = Math.hypot(...c), ac = Math.hypot(a[0] - c[0], a[1] - c[1]);
        const round = la + lc + ac, margin = Math.abs(a[0] * c[1] - a[1] * c[0]) / round;
        if (margin <= best.margin) continue;
        best = { here, ray: Math.atan2(a[1], a[0]), side, margin, middle: [0, 1].map((x) => here[x] + (a[x] * lc + c[x] * la) / round) };
      }
    });
  }
  return best;
}
