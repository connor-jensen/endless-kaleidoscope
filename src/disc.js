// Gliding over a disc of mirrors, the hyperbolic tiling, for as long and as far as one likes.
//
// Its size, seen from inside, has no end: the edge is infinitely far away. A glide is a map of the disc onto itself, z -> (a z + b) / (b* z + a*), held here as [a, b], two
// complex numbers with |a|^2 - |b|^2 = 1 (* turns the sign of the second part). After a long one b is huge, more than a GPU's numbers can hold. But the
// tiling is the same everywhere, so there is always a tile near the middle that looks just like the one it has come to: `nearHome` finds it.

const mul = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
const conj = ([a, b]) => [a, -b];
const add = (p, q) => [p[0] + q[0], p[1] + q[1]];
const over = (p, q) => { const d = q[0] * q[0] + q[1] * q[1]; return [(p[0] * q[0] + p[1] * q[1]) / d, (p[1] * q[0] - p[0] * q[1]) / d]; };

export const STILL = [[1, 0], [0, 0]];

/** Two maps in one. The second is made first: it is the newer glide, and the first is where that starts from. */
export function join([a, b], [c, d]) {
  const p = add(mul(a, c), mul(b, conj(d))), q = add(mul(a, d), mul(b, conj(c)));
  const size = 1 / Math.sqrt(Math.max(1e-300, p[0] * p[0] + p[1] * p[1] - q[0] * q[0] - q[1] * q[1]));      // rounding would grow
  return [p.map((x) => x * size), q.map((x) => x * size)];
}

/** The glide made in a time h at a speed that goes from v to w. A speed is which way the view moves, in the middle of the disc. See follow in paths.js. */
export function glided(v, w, h) {
  const b = [0.5 * h * (v[0] + w[0]), 0.5 * h * (v[1] + w[1])], twist = Math.sqrt(3) / 12 * h * h * 2 * (v[1] * w[0] - v[0] * w[1]);
  const k = b[0] * b[0] + b[1] * b[1] - twist * twist, r = Math.sqrt(Math.abs(k)), c = k > 0 ? Math.cosh(r) : Math.cos(r), s = r < 1e-9 ? 1 : (k > 0 ? Math.sinh(r) : Math.sin(r)) / r;
  return [[c, s * twist], [s * b[0], s * b[1]]];
}

/** A glide straight for the point of the edge in direction `angle`. Near that point it is the same as zooming in on it. */
export const towards = (angle, far) => [[Math.cosh(far / 2), 0], [Math.sinh(far / 2) * Math.cos(angle), Math.sinh(far / 2) * Math.sin(angle)]];

/** Where the middle of the view is by now. */
const middle = ([a, b]) => over(b, conj(a));

/**
 * The same view of the same tiling, from near the middle: an even number of its mirrors, one after another. al, HR and HD are its mirrors, as in scenes.js.
 */
export function nearHome(map, { al, HR, HD }) {
  const round = [[0, HD / HR], [0, -1 / HR]], slant = [[Math.cos(al), Math.sin(al)], [0, 0]], flat = STILL;
  const reflect = (mirror) => { map = join(mirror, map.map(conj)); odd = !odd; };
  let odd = false;
  for (let i = 0; i < 200; i++) {
    const z = middle(map);
    if (z[1] < -1e-9) reflect(flat);
    else if (z[0] * Math.sin(al) - z[1] * Math.cos(al) < -1e-9) reflect(slant);
    else if (Math.hypot(z[0] - HD, z[1]) < HR - 1e-9) reflect(round);
    else break;
  }
  if (odd) reflect(flat);
  return map;
}

/** What the shader is told: the glide without a turn, `walk`, and the turn that has to be made before it. */
export function walkOf([a, b]) {
  const turn = 2 * Math.atan2(a[1], a[0]), to = over(b, a);
  return { walk: mul([Math.cos(turn), Math.sin(turn)], [-to[0], -to[1]]), turn };
}
