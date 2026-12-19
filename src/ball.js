// The ball of mirrors: three mirrors through the middle of a ball, at angles that make their reflections close up after
// a finite number of triangles.
//
// The ball is described in its home pose, with the middle of one triangle, the home triangle, dead ahead (along z).
// Seen from there all three mirrors are equally far away, so they need only that distance and the direction each lies in.
//
// How it is turned is a quaternion, [x, y, z, w]. A reflection is half a turn about the mirror's own direction, then
// everything through the middle to the other side. So a pose with mirrors in it is a quaternion and whether it is `flipped`.

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const size = Math.hypot(...a); return a.map((x) => x / size); };

/** The turn about an axis by an angle. */
export const spin = (axis, angle) => [...axis.map((x) => x * Math.sin(angle / 2)), Math.cos(angle / 2)];

/** Turn b, then turn a. */
export function after(a, b) {
  const c = cross(a, b);
  return [0, 1, 2].map((i) => a[3] * b[i] + b[3] * a[i] + c[i]).concat(a[3] * b[3] - dot(a, b));
}

/** Where a turn takes the point dead ahead. */
const ahead = ([x, y, z, w]) => [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)];

/**
 * @param {number[]} orders how many mirrors cross at each of the triangle's corners
 * @returns {{near: number, around: number[], mirrors: number[][], corners: number[][]}}
 *   near: sine of the angle from the middle of the triangle to its mirrors; around: the direction of each mirror;
 *   mirrors: the same as unit vectors, pointing into the triangle; corners: in the order they were given
 */
export function ballOf(orders) {
  // How far round from one mirror to the next, if they were this near. Going round all three has to make a full turn.
  const steps = (near) => orders.map((m) => Math.acos(Math.max(-1, -(Math.cos(Math.PI / m) + near * near) / (1 - near * near))));
  let lo = 0, hi = Math.sin(Math.PI / 2 / Math.max(...orders));
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2, [a, b, c] = steps(mid);
    if (a + b + c < 2 * Math.PI) lo = mid; else hi = mid;
  }
  const near = lo, [a, b] = steps(near), around = [0, a, a + b], flat = Math.sqrt(1 - near * near);
  const mirrors = around.map((t) => [flat * Math.cos(t), flat * Math.sin(t), near]);
  const corners = [0, 1, 2].map((i) => {
    const c = unit(cross(mirrors[i], mirrors[(i + 1) % 3]));
    return c[2] < 0 ? c.map((x) => -x) : c;
  });
  return { near, around, mirrors, corners };
}

/**
 * The way home from a pose. Whichever triangle is dead ahead, reflecting it onto the home triangle leaves the picture
 * just as it was; what is left is a short `lean` to bring its middle dead ahead.
 * @returns {{home: number[], flipped: boolean, axis: number[], lean: number}}
 */
export function wayHome(ball, pose) {
  let home = [0, 0, 0, 1], flipped = false, v = ahead(pose);
  for (let i = 0; i < 20; i++) {
    const m = ball.mirrors.find((q) => dot(v, q) < -1e-9);
    if (!m) break;
    const d = dot(v, m);
    v = v.map((x, k) => x - 2 * d * m[k]);
    home = after([...m, 0], home);
    flipped = !flipped;
  }
  const across = Math.hypot(v[0], v[1]);
  return { home, flipped, axis: across > 1e-9 ? [v[1] / across, -v[0] / across, 0] : [1, 0, 0], lean: Math.atan2(across, v[2]) };
}
