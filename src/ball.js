// The ball of mirrors: three mirrors through the middle of a ball, at angles that make their reflections close up after
// a finite number of triangles.
//
// The ball is described in its home pose, with the middle of one triangle, the home triangle, dead ahead (along z).
// Seen from there all three mirrors are equally far away, so they need only that distance and the direction each lies in.
//
// How it is turned is a quaternion, [x, y, z, w].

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
