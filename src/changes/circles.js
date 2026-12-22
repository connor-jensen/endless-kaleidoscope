// Circles, and the layouts hardest to join: stages 40 to 49. What goes in here is at the top of index.js.
//
// In all of these the first scene is a flat room. The new pattern is born at points of it that its mirrors cross in, or in the middle of its cells, and grows from
// there: its shapes start at no size at all and carry their own texture with them, while the old texture is left in windows that close. Both lie
// in the one cell that all the mirrors show again and again, so every reflection of it changes alike, and nothing ever tears.
// Or, in the last three, the new pattern's own parts are carried over to the room's cells one for one: a seed, a light, a pane becomes a tile.

import { rnd, between } from '../random.js';
import { ease, smooth, glide, lerp } from '../math.js';
import { spanOf } from '../timeline.js';
import { cameraAt } from '../camera.js';
import { scene, FAMILY } from '../scenes.js';
import { RECIPE } from '../materials.js';
import { walkOf } from '../disc.js';

// ---------- one camera for both ----------
// The scene that comes takes over the camera of the one that goes. So wherever the picture is worked out it can be told in the layout of either: a point y of the one
// that goes is at  turned(turn, y) * scale + [x, y]  in the one that comes.

const turned = ([x, y], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
/** The place in its layout that a camera has in the middle of the screen. */
function middleOf({ ground, lean, zoom, turn }) {
  const p = turned(lean, -turn), w = Math.exp(zoom);
  return [ground[0] - w * p[0], ground[1] - w * p[1]];
}
const held = new WeakMap();
/**
 * Where the two layouts lie on each other, in the change between a and b. link(a, b) says which place of a's is to be the middle of b, `at`, and with which scale and turn. Of all
 * the places in the room that look just like it, that is the one nearest to the middle of the screen as the change starts.
 *   carry: the four numbers for the cameras   scale, turn, at: as from link, for the scene that goes and the one that comes, whichever is which
 */
function meet(a, b, way, link) {
  const [goes, comes] = way > 0 ? [a, b] : [b, a];
  let found = held.get(comes);
  if (found) return found;
  const { scale, turn, at } = link(a, b), middle = middleOf(cameraAt(goes.n, spanOf(goes.n).change));
  if (way > 0) {
    const like = likeMiddle([middle[0] - at[0], middle[1] - at[1]], a.L1, a.narrow, a.four), to = turned([at[0] + like[0], at[1] + like[1]], turn);
    found = { carry: [scale, turn, -scale * to[0], -scale * to[1]], scale, turn, at };
  } else {
    // the holes have a room of their own, which looks the same in many places too. The others have but one middle
    const like = b.fam === FAMILY.PORTHOLES || roomy(b) ? likeMiddle(middle, sizeOf(b), 1, b.four) : [0, 0], to = turned(like, -turn);
    found = { carry: [1 / scale, -turn, at[0] - to[0] / scale, at[1] - to[1] / scale], scale, turn, at };
  }
  held.set(comes, found);
  return found;
}
/** The two layers, both seen by the camera of the one that comes, and as if the two had only one place in common, a's `at` and b's middle. */
function together([a, b], way, { carry, scale, turn, at }) {
  const [goes, comes] = way > 0 ? [a, b] : [b, a], c = comes.camera, pan = turned([c.x - carry[2], c.y - carry[3]], -carry[1]).map((v) => v / carry[0]);
  const seen = { scene: goes.camera.scene, x: pan[0], y: pan[1], zoom: c.zoom - Math.log(carry[0]), turn: c.turn + carry[1] };
  const here = way > 0 ? turned([c.x, c.y], -turn).map((v, i) => v / scale + at[i]) : turned([c.x - at[0], c.y - at[1]], turn).map((v) => v * scale);
  const from = { ...goes, camera: seen, cam: [...here, rest(seen.turn), Math.exp(seen.zoom)] }, to = { ...comes, cam: [c.x, c.y, rest(c.turn), Math.exp(c.zoom)] };
  return way > 0 ? [from, to] : [to, from];
}
/** A camera that is handed over depends on the one before, and that on the one before it. There has to be a first. */
const begun = (a, b) => Math.min(a.n, b.n) > 0;
/** Whether a layout is a room itself, with the same thing in every cell. */
const roomy = (sc) => (sc.fam === FAMILY.MOONS || sc.fam === FAMILY.SNOWFLAKE) && !sc.count;
/**
 * What a transformation wishes of the cameras, from its link. The new camera lies on the old one's course at 0.65 of the change, about half-way through going over from the one to the other. Any
 * earlier and it would be well off on a glide of its own by then, and its speed and that of the going over would add up.
 */
const carried = (link) => (a, b, way) => ({ from: 'free', to: { carry: () => meet(a, b, way, link).carry, by: 0.65 } });
const rest = (x, full = 2 * Math.PI) => x - full * Math.floor(x / full);

/** The nearest to y of all the places in a room that look just like its middle: every other cell each way, or two heights of the triangle along each of its sides. */
function likeMiddle(y, size, narrow, four) {
  if (four) return [2 * size * Math.round(y[0] / (2 * size)), 2 * size * narrow * Math.round(y[1] / (2 * size * narrow))];
  const step = 2 * Math.SQRT2 * size, j = y[1] / (step * 0.8660254), i = y[0] / step - j / 2;
  let best = null, least = Infinity;
  for (const a of [Math.floor(i), Math.ceil(i)]) for (const b of [Math.floor(j), Math.ceil(j)]) {
    const at = [step * (a + b / 2), step * 0.8660254 * b], far = Math.hypot(at[0] - y[0], at[1] - y[1]);
    if (far < least) { least = far; best = at; }
  }
  return best;
}

// ---------- 40. holes: ROOM to PORTHOLES ----------
// Where the walls cross, a round mirror opens, and another further out goes ahead of it. Between the two is the new room, inside is all of it again, ring within
// ring. When the outer ones have met, the last of the old room closes up in the middle of each cell.

const sizeOf = (sc) => (sc.fam === FAMILY.PORTHOLES ? sc.R1 * (sc.four ? 1 : 0.61237244) : sc.fam === FAMILY.SNOWFLAKE ? sc.size : sc.L1);
const HOLES = {
  kind: 'holes',
  stages: [40, 40],
  // The camera is handed over at the scale of the cells. With cells of very different sizes it would be so far in that everything it does is much too fast
  fits: (a, b) => begun(a, b) && a.fam === FAMILY.ROOM && b.fam === FAMILY.PORTHOLES && a.four === b.four && Math.abs(Math.log(sizeOf(b) / sizeOf(a))) < 0.53,
  gives: (seed) => { const four = rnd(seed, 90) < 0.5; return [{ four }, { four }]; },
  wish: carried(ontoHoles),
  frame({ a, b, way, share, layers }) {
    const [A, B] = together(layers, way, meet(a, b, way, ontoHoles)), grown = glide(share), late = between(0.75, 1.7, rnd(Math.min(a.n, b.n), 91));
    const narrow = lerp(a.narrow, 1, ease(0, 0.7, share));                // a room with two walls nearer than the others first becomes a square one
    return {
      stage: 40, morph: share,
      layers: [A, B],
      move: [grown, grown ** late, narrow, 0],
    };
  },
};
function ontoHoles(a, b) { return { scale: sizeOf(b) / sizeOf(a), turn: 0, at: [0, 0] }; }

// ---------- 41. bulge: ROOM to BUBBLES, GASKET and COAST ----------
// The walls round one cell of the room bend outwards behind it, until each is a round mirror. As they do, the corners between them grow sharper, and new tiles come out of the
// lines that meet there; and what lies behind the walls comes in from far away. New round mirrors grow from the corners. Meanwhile the new texture opens in the middle of
// the cell, and the old one is left in its corners, which close up when the mirrors come to touch.
//
// Every mirror is given by the direction it lies in, how near it comes, and how much it is bent, 0 for a straight one. Folding along them one by one never tears the picture, wherever
// they lie. So that nothing leans to one side they also lie alike all round: `ways` times the same, and each time the same on both sides of a line.

const TURN = 2 * Math.PI;
/** Which cell of the room becomes the middle, by how many mirrors there are to a ring: a square, a triangle, or the six triangles round a crossing. */
const CELLS = { 3: 'triangle', 4: 'square', 5: 'square', 6: 'round', 7: 'square', 8: 'square', 10: 'square', 12: 'round' };
/** The rings of a layout, each a list of [how far out, radius], from the direction 0 on, and what else it has. */
function ringsOf(sc) {
  if (sc.fam === FAMILY.BUBBLES) return { count: sc.count, main: sc.big, other: sc.small, spin: 0 };
  if (sc.fam === FAMILY.GASKET) return { count: sc.count, main: [1 - sc.ring, sc.ring], other: null, spin: 0 };
  const [count, r, far, small] = sc.chain;                  // the walls become the nearer mirrors, unless there are twice as many of those as fit
  return count > 6 ? { count, main: [1, r], other: [far, small], spin: 0 } : { count, main: [far, small], other: [1, r], spin: -Math.PI / count };
}
const bends = new WeakMap();
/** Everything about a change of this kind that stays as it is: for each mirror how it starts and how it ends, and which come out of the corner between which two others. The rest is worked out by timed(). */
function bendOf(a, b) {
  let plan = bends.get(b);
  if (plan?.a === a) return plan;
  const { count, main, other, spin } = ringsOf(b), cell = CELLS[count], step = TURN / count, wide = b.R1, mirrors = [];
  const even = cell === 'square' ? (count % 4 === 0 ? (a.narrow === 1 ? 4 : 2) : count % 2 === 0 ? 2 : 1) : cell === 'triangle' ? 3 : 6;
  // the walls, as seen from the middle of that cell: how far away, and in which directions
  const tall = Math.SQRT2 * a.L1, near = cell === 'square' ? a.L1 / 2 : cell === 'triangle' ? tall / 3 : tall, scale = Math.min(1.25, Math.max(0.6, 0.5 * wide / near)), wall = (k) => near * scale / wide * (k % 2 ? a.narrow : 1);
  const half = Math.PI / even, last = Math.floor(half / step + 1e-6), walls = cell !== 'square' ? [0] : { 1: [0, 90, 180], 2: [0, 90], 4: [0] }[even].map((x) => x * Math.PI / 180);
  const onto = walls.map((angle) => Math.min(last, Math.round(angle / step - 0.01)));       // which mirror of the ring each wall becomes
  for (let i = 0; i <= last; i++) {
    const k = onto.indexOf(i);
    if (k >= 0) mirrors.push({ i, angle: [walls[k], i * step], near: [wall(k), main[0] - main[1]], r: main[1] });
    else mirrors.push({ i, born: true, angle: i * step, out: main[0], r: main[1] });
  }
  const chain = [...mirrors], ends = Math.abs(last * step - half) > 1e-6;       // past the last one its own mirror image comes next
  for (const [j, m] of chain.entries()) if (m.born) m.between = [chain[j - 1], chain[j + 1] ?? 'itself'];
  if (other) for (let i = 0; i < chain.length - (ends ? 0 : 1); i++) mirrors.push({ born: true, second: true, angle: (i + 0.5) * step, out: other[0], r: other[1], between: [chain[i], chain[i + 1] ?? 'itself'] });
  const at = cell === 'round' ? [0.94280904 * a.L1, 0] : [0, 0], face = cell === 'triangle' ? Math.PI : 0;
  plan = { a, b, ends: main[0] + main[1], count, even, spin, mirrors, chain, link: { scale, turn: face - spin, at }, wall: b.fam !== FAMILY.COAST, half };
  bends.set(b, plan);
  return plan;
}
/** When its mirrors come and how fast it goes, a little between one yield and the next. In all it takes 4 to 11 ms. */
function* timing(plan, way) {
  const { mirrors, half } = plan;
  plan.open = 1;
  // A new mirror has left its corner before that comes apart. (Those in the second ring depend on where the others are.)
  for (const second of [false, true]) {
    const free = new Set(mirrors.filter((m) => m.born && !m.second === !second));
    for (let i = 8; i <= 64 && free.size; i++) {
      const { now } = standing(plan, i / 100);
      for (const m of free) { const [p, q] = m.between.map((k) => now.get(k)); if (!meets(p, q ?? { ...p, angle: 2 * half - p.angle })) { m.by = Math.max(0.3, i / 100 - 0.02); free.delete(m); } }
      if (i % 8 === 7) yield;
    }
  }
  for (let i = 0; i <= 160; i++) {
    if (standing(plan, i / 160).open) { plan.open = i / 160; break; }
    if (i % 8 === 7) yield;
  }
  plan.reach = [standing(plan, 0).reach, standing(plan, plan.open).reach];
  plan.pace = yield* paceOf(plan, way);                     // (last, as that says that it is all there)
}
/** Goes on with that a little. True once it is done. */
function further(plan, way) {
  if (!plan.pace) { plan.work ??= timing(plan, way); plan.work.next(); }
  return !!plan.pace;
}
function timed(plan, way) { while (!further(plan, way)); return plan; }
const KNOTS = 44, SOON = 1.5;                             // (some cells are open very soon, so there the bending is looked at more closely)
/** How much of the cell the new texture has filled, and how far out it comes. It has filled it when that comes open, and not before. */
function fillingOf(plan, { reach }, u) {
  const filled = ease(0, plan.open, u);
  return { u, reach, filled, far: filled >= 1 ? 1e3 : filled * lerp(plan.reach[0], plan.reach[1], ease(0, plan.open, u)) * 1.04 };
}
/** Where in the cell a place of the texture is a moment later that is now at z: the new one grows with the disc it fills, and what lies outside all the mirrors has a size of its own. See circles.glsl. */
function carriedIn({ b }, z, now, next) {
  const r = Math.hypot(...z), outer = r > now.reach, by = (x) => z.map((v) => v * x);
  if (!outer) return r < now.far ? by(next.filled / now.filled) : z;
  if (b.fam === FAMILY.BUBBLES) return by(next.wall ** (next.filled - 1) / now.wall ** (now.filled - 1));
  if (b.fam === FAMILY.COAST) return by((6 - 5 * next.u) / (6 - 5 * now.u));
  const gap = Math.PI / b.count, a = (Math.floor(Math.atan2(z[1], z[0]) / (2 * gap)) + 0.5) * 2 * gap, out = 1 / Math.cos(gap), c = 0.57735027 / Math.tan(Math.PI / 4 + gap / 2);
  const [n, m] = [now, next].map(({ wall, u }) => ({ wide: Math.tan(gap) * lerp(2, 1, wall), lean: (c - 1) / (c + 1) * smooth(0.5, 1, u) })), over = ([x, y], k) => { const d = (1 + k * x) ** 2 + (k * y) ** 2; return [((x + k) * (1 + k * x) + k * y * y) / d, y * (1 - k * k) / d]; };
  const [x, y] = turned(z, -a), q = over(over([(x - out) / n.wide, y / n.wide], -n.lean), m.lean);
  return turned([q[0] * m.wide + out, q[1] * m.wide], a);
}
/** How the screen lies on b's layout at some share of the change: a function from a place on screen to one in the layout, in terms of its size, and the way back. */
const screenOn = (plan, way) => (share) => {
  const { a, b, link } = plan, [goes, comes] = way > 0 ? [a, b] : [b, a], { change, end } = spanOf(goes.n), t = lerp(change, end, way > 0 ? share : 1 - share);
  const c = cameraAt(comes.n, t), walk = cameraAt(b.n, t).walk ?? [0, 0], { carry } = meet(a, b, way, () => link);
  let at = middleOf(c), turn = c.turn, zoom = Math.exp(c.zoom);
  if (way < 0) { at = turned([at[0] - link.at[0], at[1] - link.at[1]], link.turn).map((v) => v * link.scale); turn += carry[1]; zoom /= carry[0]; }
  const R = b.R1, times = (p, q) => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]], over = (p, q) => times(p, [q[0] / (q[0] ** 2 + q[1] ** 2), -q[1] / (q[0] ** 2 + q[1] ** 2)]);
  const panned = (z, w) => { const den = times([-w[0], w[1]], z); return over([z[0] - w[0], z[1] - w[1]], [1 + den[0], den[1]]); };
  return (u) => {
    const w = walk.map((v) => v * ease(0.2, 1, u));
    return {
      to: (p) => turned(panned(turned(p, -turn).map((v, i) => (v * zoom + at[i]) / R), w), plan.spin),
      back: (z) => turned(panned(turned(z, -plan.spin), [-w[0], -w[1]]).map((v, i) => (v * R - at[i]) / zoom), turn),
    };
  };
};
/** How far most of the picture moves on screen from one moment to a later one: where some points of it are in the cell, and where those places of the cell are to be seen then. */
function movedBy(plan, [now, here], [next, there]) {
  const sector = 2 * plan.half;
  const mirror = ([x, y], { angle, near, bend }) => {       // [where it lands, if it lies behind the mirror]
    const e = [Math.cos(angle), Math.sin(angle)], d = [x - near * e[0], y - near * e[1]], g = 0.5 * bend * (d[0] ** 2 + d[1] ** 2) - d[0] * e[0] - d[1] * e[1], m = Math.max(1 + 2 * bend * g, 1e-9);
    return [[x + 2 * g / m * (e[0] - bend * d[0]), y + 2 * g / m * (e[1] - bend * d[1])], g < 0];
  };
  const wall = ([x, y], w) => { const k = 1 / Math.max(w * w * (x * x + y * y), 1e-9); return [x * k, y * k]; };
  const all = [];
  for (let i = 0; i < 100; i++) {
    const p = [(((i * 0.7548777) % 1) * 2 - 1) * 1.6, ((i * 0.5698403) % 1) * 2 - 1], done = [];
    let z = here.to(p);
    for (let k = 0; k < 14; k++) {
      const far = Math.hypot(...z), round = far * now.wall > 1 ? 'wall' : far * now.heart < 1 ? 'heart' : null;
      if (round) { z = wall(z, now[round]); done.push(round); continue; }
      const angle = Math.atan2(z[1], z[0]), c = Math.round(angle / sector) * sector, side = angle - c < 0 ? -1 : 1, v = turned(z, -c);
      v[1] *= side;
      const j = now.mirrors.findIndex((m) => mirror(v, m)[1]);
      if (j < 0) break;
      const [to] = mirror(v, now.mirrors[j]);
      z = turned([to[0], to[1] * side], c); done.push([j, c, side]);
    }
    z = carriedIn(plan, z, now, next);
    for (const step of done.reverse()) {
      if (typeof step === 'string') { z = wall(z, next[step]); continue; }
      const [j, c, side] = step, v = turned(z, -c), [to] = mirror([v[0], v[1] * side], next.mirrors[j]);
      z = turned([to[0], to[1] * side], c);
    }
    const q = there.back(z);
    all.push(Math.hypot(q[0] - p[0], q[1] - p[1]));
  }
  // the largest count for most, but one or two may lie on the other side of a crease by then
  const large = 1.5 * all.sort((x, y) => x - y)[95];
  return (all.reduce((sum, x) => sum + Math.min(x, large) ** 8, 0) / 100) ** 0.125;
}
/** A curve over these heights, or with Math.min under them, evened out a little: { even, sums }, and what lies below it up to each. */
function smoothed(raw, most = Math.max) {
  const soft = (list) => list.map((x, i) => (list[Math.max(i - 1, 0)] + 2 * x + list[Math.min(i + 1, KNOTS)]) / 4), around = raw.map((_, i) => most(...raw.slice(Math.max(i - 1, 0), i + 2))), even = soft(soft(around)), sums = [0];
  for (let i = 0; i < KNOTS; i++) sums.push(sums[i] + (even[i] + even[i + 1]) / 2);
  return { even, sums };
}
/** The pace at which the walls should bend for the picture to move evenly on the screen, the cameras' own moves counted in: they bend slower while those are fast. How the cameras lie by then depends on the
 *  pace, so it goes over it twice. { bend, time }: how much there is to move for each step of the bending, and how much may move in each stretch of the time. */
function* paceOf(plan, way) {
  const screen = screenOn(plan, way), du = 1e-4, flat = smoothed(Array(KNOTS + 1).fill(1)), knots = [...flat.even.keys()];
  const at = (u, seen) => { const now = standing(plan, u); return [{ ...now, ...fillingOf(plan, now, u) }, seen(u)]; };
  let pace = { bend: flat, time: flat };
  for (let round = 0; round < 2; round++) {
    const bend = [], own = [];
    for (const i of knots) {
      const x = lerp(0.002, 0.997, i / KNOTS), u = x ** SOON;
      let lo = 0, hi = 1;
      for (let k = 0; k < 12; k++) { const mid = (lo + hi) / 2; if (bentBy({ pace }, mid) < u) lo = mid; else hi = mid; }
      const seen = screen(lo);
      bend.push(movedBy(plan, at(u, seen), at((x + du) ** SOON, seen)) / du);
      if (i % 2) yield;
    }
    for (const i of knots) {
      const share = lerp(0.002, 0.997, i / KNOTS), u = Math.min(0.998, Math.max(0.002, bentBy({ pace }, share)));
      own.push(movedBy(plan, at(u, screen(share)), at(u, screen(share + du))) / du);
      if (i % 2) yield;
    }
    const usual = bend.reduce((x, y) => x + y) / bend.length, way1 = smoothed(bend.map((x) => x + 0.1 * usual)), all = way1.sums[KNOTS] / KNOTS;
    // as fast altogether as it takes to be done in time
    let lo = all, hi = all + Math.max(...own) * 1.5;
    const left = (most) => own.map((x) => Math.max(most - x, 0.25 * most));
    for (let k = 0; k < 20; k++) { const mid = (lo + hi) / 2, time = smoothed(left(mid), Math.min); if (time.sums[KNOTS] / KNOTS < all) lo = mid; else hi = mid; }
    pace = { bend: way1, time: smoothed(left(hi), Math.min) };
  }
  return pace;
}
/** What lies below such a curve up to x, from 0 to 1, as a share of all of it. */
function belowOf({ even, sums }, x) {
  const at = Math.min(1, Math.max(0, x)) * KNOTS, i = Math.min(KNOTS - 1, Math.floor(at)), t = at - i;
  return (sums[i] + t * (even[i] + t * (even[i + 1] - even[i]) / 2)) / sums[KNOTS];
}
/** How far the walls have bent at some share of the change, so that the picture moves evenly. */
function bentBy({ pace: { bend: { even, sums }, time } }, share) {
  const want = belowOf(time, glide(share)) * sums[KNOTS];
  let i = 0;
  while (i < KNOTS - 1 && sums[i + 1] < want) i++;
  const rest1 = want - sums[i], slope = even[i + 1] - even[i];
  return Math.min(1, Math.max(0, (i + 2 * rest1 / (even[i] + Math.sqrt(Math.max(even[i] ** 2 + 2 * slope * rest1, 0)))) / KNOTS)) ** SOON;
}
const meets = (m, k) => { const c = (x) => { const d = x.near + 1 / Math.max(x.bend, 1e-9); return [d * Math.cos(x.angle), d * Math.sin(x.angle)]; }, p = c(m), q = c(k); return Math.hypot(p[0] - q[0], p[1] - q[1]) < 1 / Math.max(m.bend, 1e-9) + 1 / Math.max(k.bend, 1e-9) + 1e-6; };
/** The point where two mirrors cross, the one nearer to the middle, or half-way between them if they are apart. */
function pointBetween(p, q) {
  if (Math.max(p.bend, q.bend) < 1e-6) {                    // both straight
    const c = Math.sin(q.angle - p.angle);
    if (Math.abs(c) < 1e-9) return turned([p.near, 0], p.angle);
    return [(p.near * Math.sin(q.angle) - q.near * Math.sin(p.angle)) / c, (q.near * Math.cos(p.angle) - p.near * Math.cos(q.angle)) / c];
  }
  const [a, b] = [p, q].map((m) => turned([m.near + 1 / Math.max(m.bend, 1e-7), 0], m.angle)), [r1, r2] = [p, q].map((m) => 1 / Math.max(m.bend, 1e-7));
  const to = [b[0] - a[0], b[1] - a[1]], far = Math.hypot(...to);
  if (far < 1e-9 * r1) return turned([p.near, 0], p.angle);   // a wall and its own mirror image, one on the other
  const t = (far + (r1 - r2) * (r1 + r2) / far) / 2, h = Math.sqrt(Math.max((r1 - t) * (r1 + t), 0)), at = [0, 1].map((i) => a[i] + to[i] * t / far);
  if (h === 0) return at;
  const side = (at[0] * -to[1] + at[1] * to[0]) > 0 ? -h / far : h / far;
  return [at[0] - to[1] * side, at[1] + to[0] * side];
}
/** The mirrors that stand next to each other round the cell, two by two, in the order of their directions. Those with a radius under `least` are left out. */
function pairsOf({ mirrors, half }, now, least) {
  const all = mirrors.map((m) => now.get(m)).filter((m) => 1 / m.bend > least).sort((p, q) => p.angle - q.angle), last = all[all.length - 1];
  const pairs = all.slice(1).map((m, i) => [all[i], m]);
  if (half - last.angle > 1e-6) pairs.push([last, { ...last, angle: 2 * half - last.angle }]);
  return pairs;
}
/** Where all the mirrors are when the walls have bent `u` of their way. */
function standing(plan, u) {
  const { mirrors, b, half } = plan, a2 = Math.SQRT2 * b.R1 / 2.3, e = ease(0, 1, u), now = new Map();
  for (const m of mirrors) if (!m.born) {
    // Far out the picture moves the more for the same bend the straighter a wall still is. This has it move evenly
    now.set(m, { angle: lerp(...m.angle, e), near: lerp(...m.near, e), bend: a2 * Math.tan(u * Math.atan(1 / m.r / a2)) });
  }
  const flipped = (m) => ({ ...m, angle: 2 * half - m.angle });
  for (const m of mirrors) if (m.born) {
    const [p, q] = m.between.map((k) => (k === 'itself' ? null : now.get(k))), late = m.second && m.between.some((k) => k.born), grown = ease(late ? 0.25 : 0.06, 1, u), moved = ease(0.05, m.by ?? 0.62, u);
    const from = moved < 1 ? pointBetween(p, q ?? flipped(p)) : [0, 0], to = turned([m.out, 0], m.angle), at = [0, 1].map((x) => lerp(from[x], to[x], moved)), r = Math.max(m.r * grown, 1e-4);
    now.set(m, { angle: Math.atan2(at[1], at[0]), near: Math.hypot(...at) - r, bend: 1 / r });
  }
  // How far out its furthest corner is, or the middle of the way out between two mirrors that are apart
  // Those that have hardly come out of a corner yet count for little, and then for more and more.
  // (So it is the average over what counts as hardly, all the way from 0.002 to 0.06 and evenly by its logarithm. Between two mirrors' sizes nothing changes, so it is a sum of a few parts, and it never jumps.)
  const [low, high] = [Math.log(0.002), Math.log(0.06)], cuts = [low, ...mirrors.map((m) => -Math.log(now.get(m).bend)).filter((x) => x > low && x < high).sort((x, y) => x - y), high];
  const reach = cuts.slice(1).reduce((sum, cut, i) => (cut - cuts[i] < 1e-9 ? sum : sum + (cut - cuts[i]) * Math.max(...pairsOf(plan, now, Math.exp((cut + cuts[i]) / 2)).map(([p, q]) => Math.hypot(...pointBetween(p, q))))), 0) / (high - low);
  // The cell is open once there is a way out between the mirrors
  const list = plan.chain, pairs = list.slice(1).map((m, i) => [list[i], m]);
  if (mirrors.length && Math.abs(now.get(list[list.length - 1]).angle - half) > 1e-6) pairs.push([list[list.length - 1], 'itself']);
  const place = (m, p) => (m === 'itself' ? flipped(now.get(p)) : now.get(m));
  const open = pairs.some(([p, q]) => {
    if (meets(now.get(p), place(q, p))) return false;
    const mid = mirrors.find((m) => m.second && m.between[0] === p);
    return !mid || !meets(now.get(p), now.get(mid)) || !meets(now.get(mid), place(q, p));
  });
  // The wall round everything, given as 1 over its radius. It comes from infinitely far away. The bubbles' is always just outside the mirrors, which start as large as that themselves
  const first = now.get(mirrors[0]), wall = plan.wall ? (b.fam === FAMILY.BUBBLES ? 1 : ease(0.3, 1, u)) * plan.ends / (first.near + 2 / first.bend) : 0;
  const heart = b.heart ? 1 / Math.max(1e-4, b.heart * ease(0, plan.open, u)) : Infinity;      // and the small one in the bubbles' middle, which grows with their texture
  return { wall, heart, mirrors: mirrors.map((m) => now.get(m)), now, open, reach };
}
/** Whether there is time enough. The camera comes to a gasket from close by, so everything has further to go on the screen than on the way back. */
const slowly = (a, b) => { const { change, end } = spanOf(Math.min(a.n, b.n)); return b.fam !== FAMILY.GASKET || b.n < a.n || end - change > 118; };
/** About how many milliseconds its slowest frame takes at 3456x2234, by what the two textures cost: as in round.js, but only the dear ones are told apart. Measured in 24 changes, which it is off by a fifth in on the average. */
const DEAR = { [RECIPE.SPOTS]: 5.1, [RECIPE.FILIGREE]: 4.9, [RECIPE.AGATE]: 4.7, [RECIPE.CRYSTALS]: 4.2 };
const slowest = (a, b) => (b.fam === FAMILY.COAST ? 0.9 : 1.15) * [a, b].reduce((sum, sc) => sum + (DEAR[sc.recipe] ?? 3.3), 0);
const BULGE = {
  kind: 'bulge',
  stages: [41, 41],
  fits: (a, b) => begun(a, b) && a.fam === FAMILY.ROOM && [FAMILY.BUBBLES, FAMILY.GASKET, FAMILY.COAST].includes(b.fam) && a.four === (CELLS[ringsOf(b).count] === 'square') && bendOf(a, b).mirrors.length <= 6 && slowly(a, b) && !(b.fam === FAMILY.COAST && ringsOf(b).count > 6 && a.narrow < 0.8 && b.R1 > 1.2 * a.L1),      // (that last would stretch too far)
  gives(seed) {                                             // a room with four walls for some numbers of mirrors, and one with three for others
    const four = rnd(seed, 90) < 0.6;
    return [{ four }, { counts: four ? [4, 5, 8, 10, 7] : [3, 6, 12] }];
  },
  /** How readily to take it, from 1 down: less where it would draw slower than 120 frames a second. */
  odds: (a, b) => Math.min(1, (8.3 / slowest(a, b)) ** 3),
  plan: (a, b, way) => { const plan = bendOf(a, b); return { step: () => further(plan, way) }; },
  wish: carried((a, b) => bendOf(a, b).link),
  frame({ a, b, way, share, layers }) {
    const plan = timed(bendOf(a, b), way), [A, B] = together(layers, way, meet(a, b, way, () => plan.link)), u = bentBy(plan, share), now = standing(plan, u), { mirrors, reach, wall } = now, { filled, far } = fillingOf(plan, now, u);
    const stir = ease(0.2, 1, u);
    const [x, y] = b.fam === FAMILY.BUBBLES ? [0, 0] : B.anim, list = mirrors.flatMap((m) => [Math.cos(m.angle), Math.sin(m.angle), m.near, m.bend]);
    return { stage: 41, morph: share, layers: [A, B], move: [(10 * plan.even + mirrors.length) * (plan.spin ? -1 : 1), u, x * stir, y * stir, wall, filled, far, reach * 1.00001, ...list] };
  },
};

// ---------- a room and a sunflower ----------
// Go by the numbers of a sunflower's seeds and by their angles, and they lie on a grid. Seen from far enough out it is a grid on the screen as well, only bent round the
// flower's middle, and at some distances from that its cells are square. So the middle drifts off the screen until such a place is in view, the bend straightens
// out, and every seed has become a cell of a room, turned and as large as it has to be. The room's own picture opens in the middle of every seed. Backwards the rows
// of a room start to bend, and wind up into spirals.

const GOLDEN = Math.PI * (3 - Math.sqrt(5)), wrapped = (x) => x - 2 * Math.PI * Math.round(x / (2 * Math.PI));
const by2 = ([a, b, c, d], [x, y]) => [a * x + b * y, c * x + d * y];                // (a matrix is held row by row)
const times2 = ([a, b, c, d], [e, f, g, h]) => [a * e + b * g, a * f + b * h, c * e + d * g, c * f + d * h];
const back2 = ([a, b, c, d]) => { const det = a * d - b * c; return [d / det, -b / det, -c / det, a / det]; };
const spun = (a) => [Math.cos(a), -Math.sin(a), Math.sin(a), Math.cos(a)];
/** A matrix as a turn and a stretch along two directions square to each other: its logarithm, for going there evenly. */
function takenApart(m) {
  const turn = Math.atan2(m[2] - m[1], m[0] + m[3]), [p, q, , r] = times2(spun(-turn), m), mid = (p + r) / 2, far = Math.hypot((p - r) / 2, q), lean = Math.atan2(q, (p - r) / 2) / 2;
  return { turn, lean, long: Math.log(mid + far), short: Math.log(mid - far) };
}
const unwinds = new WeakMap();
/** How the middle goes off and the grid comes to its seats, `u` of the way from the flower to the room. The matrix is from the grid to the layout, and `at` is where the grid's own middle is. */
function carriedOff({ r, whole, first }, size, middle, u) {
  // a turn, and a stretch that is the same each way for the flower
  const away = glide(u / 0.51), bend = 1 - ease(0.43, 0.97, u), grown = glide((u - 0.25) / 0.75), long = Math.exp(lerp(Math.log(size), whole.long, grown)), short = Math.exp(lerp(Math.log(size), whole.short, grown));
  const map = times2(spun(whole.turn), times2(spun(whole.lean), times2([long, 0, 0, short], spun(-whole.lean)))), out = turned([r * size, 0], whole.turn);
  return { bend, long, short, map, at: first.map((v, i) => lerp(out[i] - size * middle[i], v, away)) };
}
/** Whether the flower's middle stays out of sight for as long as the bend is not whole: until then there is a cut behind it, and seeds come up in it all at once. way: 1 if the room goes, -1 if it comes. */
function unseen(plan, b, way, comes, { change, end }) {
  for (let u = 0.41; u < 0.8; u += 0.03) {
    const { bend, long, short, map, at } = carriedOff(plan, b.R1, b.home.middle.map((v) => 0.35 * v), u), c = cameraAt(comes, lerp(change, end, way > 0 ? 1 - u : u)), from = middleOf(c), w = Math.exp(c.zoom);
    const [x, y] = turned(by2(map, [-plan.r / bend, 0]).map((v, i) => (v + at[i] - from[i]) / w), c.turn);
    if (Math.hypot(Math.max(Math.abs(x) - 1.85, 0), Math.max(Math.abs(y) - 1, 0)) < 2 * Math.sqrt(long * short) / w) return false;
  }
  return true;
}
/** What stays the same all through the change between room a and sunflower b. */
function unwindOf(a, b) {
  const kept = unwinds.get(b)?.get(a);
  if (kept) return kept;
  const n = Math.min(a.n, b.n), span = spanOf(n), { change, end } = span;
  // The seats of the seeds in the room: the middles of its cells, two of them for one seed where they are narrow, or the corners of its triangles. A seed's sides have to come
  // down on mirrors, so without mirrors across the triangles only every third corner will do.
  const pair = a.four && a.narrow < 0.7 ? 2 : 1, side = 1.6329932 * a.L1, seats = a.four ? [a.L1, 0, 0, a.L1 * a.narrow * pair] : a.across ? [side * 0.8660254, 0, side / 2, side] : [side * 1.7320508, side * 0.8660254, 0, side * 1.5], first = a.four ? [0, a.L1 * a.narrow * (pair - 1) / 2] : [side * 0.5773503, 0];
  const turns = a.four ? [[1, 0, 0, 1], [0, -1, 1, 0], [-1, 0, 0, -1], [0, 1, -1, 0]] : [[1, 0, 0, 1], [0, -1, 1, 1], [-1, -1, 1, 0], [-1, 0, 0, -1], [0, 1, -1, -1], [1, 1, -1, 0]];
  // The grid lies at the nearest distance from the middle that keeps this out of sight, as a longer way would be a faster one, and goes any way round that will do: which seeds are
  // next to each other goes by Fibonacci's numbers
  let plan;
  for (let f = 5, g = 8; ; [f, g] = [g, f + g]) {
    const s = wrapped(GOLDEN * f), t = wrapped(GOLDEN * g), r = (-f * g / (4 * s * t)) ** 0.25 * (a.four ? 1 : 1.12784);      // where a grid is least like squares it is nearest to triangles, and that is halfway between
    let grid = [f / (2 * r), g / (2 * r), r * s, r * t];                           // its two steps, one in each column
    if (grid[0] * grid[3] - grid[1] * grid[2] < 0) grid = [grid[1], grid[0], grid[3], grid[2]];
    if (!a.four && grid[0] * grid[1] + grid[2] * grid[3] < 0) grid = [grid[0] + grid[1], grid[1], grid[2] + grid[3], grid[3]];        // the two steps at sixty degrees, not a hundred and twenty
    const ways = turns.map((turn) => { const steps = times2(seats, turn); return { r, grid: back2(grid), steps, first, whole: takenApart(times2(steps, back2(grid))) }; });
    const good = ways.filter((way) => unseen(way, b, a.n < b.n ? 1 : -1, Math.max(a.n, b.n), span));
    if (good.length || r * b.R1 > 6) { const list = good.length ? good : ways; plan = list[Math.floor(rnd(n, 94) * list.length)]; break; }
  }
  // which seed goes to the seat in the middle of the screen: the one that is nearest to it anyway
  const flow = cameraAt(b.n, (change + end) / 2).flow, { r, whole } = plan;
  let least = Infinity;
  for (let k = Math.floor(r * r - flow) - 60; k < r * r - flow + 60; k++) {
    const far = Math.hypot((k + flow - r * r) / (2 * r), r * wrapped(GOLDEN * k - whole.turn));
    if (far < least) { least = far; plan.seed = k; }
  }
  if (!unwinds.has(b)) unwinds.set(b, new WeakMap());
  unwinds.get(b).set(a, plan);
  return plan;
}
const UNWIND = {
  kind: 'unwind',
  stages: [43, 43],
  fits: (a, b) => begun(a, b) && a.fam === FAMILY.ROOM && b.fam === FAMILY.SUNFLOWER,
  wish: carried(() => ({ scale: 1, turn: 0, at: [0, 0] })),
  frame({ a, b, way, share, seconds, layers }) {
    const [A, B] = together(layers, way, meet(a, b, way, UNWIND.link)), plan = unwindOf(a, b), { r, grid, steps, first, whole, seed } = plan, u = 1 - share, n = Math.min(a.n, b.n);
    const { bend, long, short, map, at } = carriedOff(plan, B.p0[0], [B.p0[1], B.p0[2]], u), from = back2(map), scale = Math.sqrt(long * short), seated = ease(0.3, 0.85, u);
    // where the middle seed is, by number and angle. It glides to its seat, but does not turn there before what lies behind the flower's middle is off the screen: that is cut open
    const natural = seed + cameraAt(b.n, seconds).flow, age = lerp(natural, r * r, seated), angle = wrapped(GOLDEN * seed - whole.turn) * (1 - ease(0.52, 0.95, u));
    const late = 0.12 * rnd(n, 95), open = [ease(0.36, 0.88 + late, u), ease(0.46 - late, 1, u)];
    return {
      stage: 43, morph: share, layers: [A, B],
      move: [...from, ...by2(from, at).map((v) => -v), r, bend, age, angle, b.ease / Math.max(1 - ease(0.39, 0.48, u), 1e-4), rest(seed, b.by), ...map.map((v) => v / scale), ...grid, ...steps, ...first, ...open, scale, Math.exp((whole.long + whole.short) / 2), (scale / B.p0[0]) ** 0.7],
    };
  },
  link: () => ({ scale: 1, turn: 0, at: [0, 0] }),
};

// ---------- a room and the fractal ----------
// Each fold of the fractal mirrors a point in two lines, makes it larger or smaller by how far out it is, within two limits, and moves it by c. Bring those limits together at 1
// and only the mirrors and the move are left, and folds like that are the walls of a room, c apart. So the fractal's own numbers run until it is one. Its lights are where a
// point comes back to the middle, and in the room that is where walls cross. Each of them opens into the tile that lies there, the many small ones too.
// In a room with three walls those cross at sixty degrees, so there the second line of every fold turns by thirty as well, away from being square to the first. A point is still folded
// along one line and then along the other, and that never tears anything, whatever is between the two.

const side3 = (a) => 1.6329932 * a.L1;                      // how long a wall is in a room with three
/** How many of the room's cells go to one step of the fractal's, each way: about as many as are as large as that already, and enough for all of its folds to cover the screen. */
function cellsFor(a, b) {
  const steps = (cell, was, across) => {
    let best = 1, least = Infinity;
    for (let k = 1; k < 8; k++) { const off = Math.abs(Math.log(k * cell / was)) + (k * cell * b.levels * across < 2.7 ? 9 : 0); if (off < least) { least = off; best = k; } }
    return best * cell;
  };
  if (!a.four) { const far = steps(side3(a), Math.hypot(...b.kc) / b.ks, 0.866); return [far * 0.8660254, far / 2]; }
  return [steps(a.L1, b.kc[0] / b.ks, 1), steps(a.L1 * a.narrow, b.kc[1] / b.ks, 1)];
}
const SETTLE = {
  kind: 'settle',
  stages: [44, 44],
  fits: (a, b) => begun(a, b) && a.fam === FAMILY.ROOM && b.fam === FAMILY.FRACTAL,
  wish: carried((a) => SETTLE.link(a)),
  frame({ a, b, way, share, layers }) {
    const [A, B] = together(layers, way, meet(a, b, way, SETTLE.link)), u = 1 - share, n = Math.min(a.n, b.n), step = cellsFor(a, b), size = B.p0[0], moved = ease(0.2, 1, u), open = ease(0.2, 0.92, u);
    // the two limits close in at times of their own: the small things at the lights' middles grow first, or the wide dark between them fills first
    const [low, high] = [96, 97].map((k) => 1 - glide(u / between(0.76, 0.94, rnd(n, k))));
    const c = [0, 1].map((i) => lerp(B.p0[1 + i], step[i] * size, moved)), lean = a.four ? 0 : Math.PI / 6 * moved;
    return { stage: 44, morph: share, layers: [A, B], move: [...c, size, open, 0.12 ** low, 4 ** high, ...SETTLE.link(a).at, ...step, Math.max(low, high), ease(0.3, 0.9, open), Math.sin(lean), Math.cos(lean), a.four ? 0 : 1, 0] };
  },
  link: (a) => ({ scale: 1, turn: 0, at: a.four ? [a.L1 / 2, a.L1 * a.narrow / 2] : [side3(a) * 0.5773503, 0] }),
};

// ---------- a room and a rose window ----------
// The rings of a rose window are rows of panes that are rolled up. The middle drifts off the screen, and then the bend straightens out as in a sunflower, by a map that keeps
// shapes. Meanwhile every row becomes as high as some whole number of the room's cells, and its panes as wide, and each slides along the lead between the rows until its panes
// lie on cells. The room's own picture opens in the middle of every pane.

/** The rings of a rose window as foldRose has them, from the middle out: how far out each starts and ends, half the angle of a pane, and which way it turns. */
function ringsIn({ heart, rings }) {
  const list = [];
  for (let i = 0, r = heart; i < 12; i++) {
    const n = i < 4 ? rings[i] : rings[4 + i % 2], shape = Math.floor(n / 1000), g = Math.PI / Math.floor(n % 1000 / 10), s = Math.sin(g), t = Math.tan(g), k = 1.9 * s, from = r;
    r *= shape === 1 ? 1 + Math.min(3.2 * t / Math.max(1 - 1.98 * t, 0.3), 2.2) : shape === 2 || shape === 4 ? (1 + s) / (1 - s) : shape === 3 ? 1 + 2 * Math.min(k / Math.max(1 - k, 0.3), 1.1) : 1 + 2.4 * s;
    list.push({ ring: i, from, to: r, g, turn: i % 2 ? 1 : -1 });
  }
  return list;
}
/** How it all lies, `u` of the way from the window to the room. */
function reeledOff({ r, turn, at }, u) {
  const away = glide(u / 0.5), out = turned([r, 0], turn);
  return { bend: 1 - ease(0.43, 0.97, u), laid: ease(0.4, 0.97, u), open: ease(0.42, 1, u), from: turned(at.map((v, i) => -lerp(out[i], v, away)), -turn) };
}
/** Between which heights the rows on the screen lie then, by the scale they are laid out on. */
function heightsSeen(plan, u, a, b, { change, end }) {
  const { bend, from } = reeledOff(plan, u), c = cameraAt(Math.max(a.n, b.n), lerp(change, end, a.n < b.n ? 1 - u : u)), mid = middleOf(c), w = Math.exp(c.zoom), all = [];
  for (let i = -8; i <= 8; i++) for (const p of [[1.85 * i / 8, 1], [1.85 * i / 8, -1], [1.85, i / 8], [-1.85, i / 8]]) {
    const y = turned(p, -c.turn).map((v, k) => v * w + mid[k]), g = turned(y, -plan.turn).map((v, k) => v + from[k]), k = bend / plan.r;
    all.push(bend < 1e-5 ? g[0] : Math.log(Math.max(Math.hypot(1 + k * g[0], k * g[1]), 1e-3)) / k);
  }
  return [Math.min(...all), Math.max(...all)];
}
const reels = new WeakMap();
/** What stays the same all through the change between room a and rose window b. It is laid out further off if the screen would not be covered otherwise. */
function reelOf(a, b) {
  const kept = reels.get(b)?.get(a);
  if (kept) return kept;
  let best;
  for (const r of [2.15, 2.5, 2.9, 3.4, 4, 4.7, 5.5]) { const plan = reelAt(a, b, r); if (!best || plan.short < best.short - 1e-6) best = plan; if (best.short < 1e-6) break; }
  if (!reels.has(b)) reels.set(b, new WeakMap());
  reels.get(b).set(a, best);
  return best;
}
function reelAt(a, b, r) {
  const n = Math.min(a.n, b.n), span = spanOf(n), { change, end } = span, flow = cameraAt(b.n, (change + end) / 2).flow, nearest = (x) => Math.max(1, Math.abs(Math.log(x / Math.floor(x))) < Math.log(Math.ceil(x) / x) ? Math.floor(x) : Math.ceil(x));
  // which way the middle goes, in quarter turns of the room or in sixths. high, wide: the room's cells as the rows see them
  const way = Math.floor(rnd(n, 94) * (a.four ? 4 : 6)), turn = way * Math.PI / (a.four ? 2 : 3), side = 1.6329932 * a.L1;
  const [high, wide] = !a.four ? [side * 0.8660254, side] : way % 2 ? [a.L1 * a.narrow, a.L1] : [a.L1, a.L1 * a.narrow];
  const rows = ringsIn(b).map(({ ring, from, to, g, turn: hand }) => {
    const low = r * Math.log(from / r), top = r * Math.log(to / r), width = 2 * g * r, tall = nearest((top - low) / high), broad = nearest(width / wide), first = -(turn + hand * flow / (0.6 + from)) / (2 * g);
    // The seats are a cell apart, and lie so that the sides of a pane come down on walls. slid: how many half cells the pane counted as 0 is off the middle in the end
    const slid = 2 * Math.round(first * broad - broad / 2) + broad;
    return { ring, from, low, top, width, tall, broad, hand, g, slid };
  });
  // the edge between two rows that is nearest to the middle of the screen comes to a wall there, and the others go by that one
  let pinned = 0;
  rows.forEach(({ low }, i) => { if (Math.abs(low) < Math.abs(rows[pinned].low)) pinned = i; });
  let up = 0;
  for (let i = pinned; i < rows.length; i++) { rows[i].at = up; up += rows[i].tall; }
  up = 0;
  for (let i = pinned - 1; i >= 0; i--) { up -= rows[i].tall; rows[i].at = up; }
  const pin = rows[pinned].low, corner = a.four ? [a.L1 / 2, a.L1 * a.narrow / 2] : [side * 0.5773503, 0], off = turned([pin, 0], turn);
  const plan = { r, turn, high, wide, pin, at: corner.map((v, i) => v - off[i]), short: Infinity };
  // There is room for six rows, and the glass past those does not open. So take those that cover the screen for as long as it does, wherever the camera has got to by then
  const views = [0.55, 0.62, 0.7, 0.78, 0.86, 0.94, 1].map((u) => { const { laid, open } = reeledOff(plan, u); return { laid, much: ease(0, 1, open) + 0.01, see: heightsSeen(plan, u, a, b, span) }; });
  for (let i = 0; i + 6 <= rows.length; i++) {
    const [first, last] = [rows[i], rows[i + 5]];
    const short = views.reduce((sum, { laid, much, see: [least, most] }) => sum + much * (Math.max(lerp(first.low, pin + first.at * high, laid) - least, 0) + Math.max(most - lerp(last.top, pin + (last.at + last.tall) * high, laid), 0)), 0);
    if (short < plan.short) Object.assign(plan, { short, rows: rows.slice(i, i + 6) });
  }
  return plan;
}
const UNREEL = {
  kind: 'unreel',
  stages: [45, 45],
  fits: (a, b) => begun(a, b) && a.fam === FAMILY.ROOM && b.fam === FAMILY.ROSE,
  wish: carried(() => ({ scale: 1, turn: 0, at: [0, 0] })),
  frame({ a, b, way, share, layers }) {
    const [A, B] = together(layers, way, meet(a, b, way, UNREEL.link)), plan = reelOf(a, b), { r, turn, high, wide, rows, pin } = plan, u = 1 - share, { bend, laid, open, from } = reeledOff(plan, u);
    // for each row where it starts, how wide a pane is, which pane is in the middle, and where it all goes, as one number: see the shader
    const list = rows.flatMap(({ ring, from: start, low, width, broad, tall, at: up, hand, g, slid }) => [lerp(low, pin + up * high, laid), lerp(width, broad * wide, laid),
      lerp((turn + hand * B.p0[3] / (0.6 + start)) / (2 * g), -slid / 2 / broad, laid), tall + 8 * (broad + 8 * (rest(slid, 12) + 16 * (rest(up, 12) + 16 * ring)))]);
    const last = rows[rows.length - 1];
    return { stage: 45, morph: share, layers: [A, B], move: [...from, r, bend, turn, open, lerp(last.top, pin + (last.at + last.tall) * high, laid), laid, ...list] };
  },
  link: () => ({ scale: 1, turn: 0, at: [0, 0] }),
};

// ---------- a room and moons, or snowflakes, that stand in one ----------
// Both have the room's own cells, and only what is in those differs. The walls stay and move to where they have to be. Of the many mirrors of a moon every second one opens
// like a fan, and its wedges come out of there, while the room's own turn on to the nearest of their mirrors and go into that. The edge of a snowflake, with its points laid
// flat and its star as large as can be, runs along the walls (or, where six triangles meet, along the mirrors across them). So it leaves them, and rises in points
// as it does, while the room is left along the star's mirrors. (Those with a count have but one middle, and arrive as they always did.)

const sameCells = (a, b) => begun(a, b) && a.fam === FAMILY.ROOM && roomy(b) && b.four === a.four;
const cellsNow = (A, B, a, far) => [Math.exp(lerp(Math.log(A.p0[0]), Math.log(B.p0[0]), far)), a.four ? lerp(a.narrow, 1, far) : 1];
const still = () => ({ scale: 1, turn: 0, at: [0, 0] });
const SLICE = {
  kind: 'slice',
  stages: [42, 42],
  fits: (a, b) => sameCells(a, b) && b.fam === FAMILY.MOONS,
  gives(seed) { const four = rnd(seed, 90) < 0.6; return [{ four }, { four }]; },
  wish: carried(still),
  frame({ a, b, way, share, layers }) {
    const [A, B] = together(layers, way, meet(a, b, way, still));
    return { stage: 42, morph: share, layers: [A, B], move: [...cellsNow(A, B, a, glide(share)), glide(share), ease(0.02, 0.5, share), 0.6 * ease(0.45, 1, share)] };
  },
};
const CRYSTAL = {
  kind: 'crystal',
  stages: [46, 46],
  fits: (a, b) => sameCells(a, b) && b.fam === FAMILY.SNOWFLAKE,
  gives(seed) { const four = rnd(seed, 90) < 0.5; return [{ four }, four ? { starred: true } : {}]; },
  wish: carried(still),
  frame({ a, b, way, share, layers }) {
    const [A, B] = together(layers, way, meet(a, b, way, still)), [size, narrow] = cellsNow(A, B, a, glide(share)), [notch, lean, , tips] = B.p1, full = a.four ? Math.SQRT1_2 : 0.81649658;
    const shaped = glide(share), open = glide(share / 0.94);
    return {
      stage: 46, morph: share, layers: [A, B],
      move: [size, narrow, open, 1 + 0.25 * ease(0, 1, share), size * lerp(full, tips / B.p0[0], shaped), lerp(a.four ? Math.SQRT1_2 : 1.15470054, notch, shaped), lean * ease(0, 0.8, share)],
    };
  },
};

// ---------- 47. ripen: LAGOONS to DISC ----------
// The middle one of the lagoons is a disc that was pressed into a lobe, and the closer to its middle, the less it is squashed. So the map is taken from ever closer to the middle, while the disc keeps
// its size: the outline grows round, and the other lagoons and the sea move off the screen. Its tiles have to be the disc's.

/** Where the middle of the disc and that of the lagoon lie on each other. See lobeSize in folds.glsl. */
function ontoLagoon({ power, c, R1 }, b) {
  let [x, y] = [power, 0];
  for (let i = 1; i < power; i++) [x, y] = [x * c[0] - y * c[1], x * c[1] + y * c[0]];
  const large = Math.hypot(x, y) ** (1 / (power - 1)), angle = Math.atan2(y, x) * (power % 2 ? 0.5 : 1);
  return { scale: large * b.R1 / R1, turn: angle, at: [0, 0] };
}
const handed = (a, b, way) => { const { scale, turn, at } = ontoLagoon(a, b); return { carry: way > 0 ? [scale, turn, 0, 0] : [1 / scale, -turn, 0, 0], scale, turn, at }; };
/** How far from its mirrors one can get in a piece of the disc: that far is the middle of the circle that touches all three. */
function roomIn({ al, HR, HD }) {
  const [c, s] = [Math.cos(al / 2), Math.sin(al / 2)], m = HD * c + HR * s;
  return s * (m - Math.sqrt(m * m - c * c)) / (c * c);
}
const RIPEN = {
  kind: 'ripen',
  stages: [47, 47],
  fits: (a, b) => begun(a, b) && a.fam === FAMILY.LAGOONS && b.fam === FAMILY.DISC && Math.abs(Math.PI / a.sides - b.al) < 1e-6 && Math.abs(b.HD - b.HR - a.open) < 1e-6,
  wish: (a, b, way) => ({ from: 'home', to: { carry: () => handed(a, b, way).carry, by: 0.65 } }),
  frame({ a, b, way, share, seconds, layers }) {
    // (the disc's own glide, and not the one that looks the same but lies nearer: that is another from one moment to the next, and is only the same when all of it is there)
    const { glide: on } = cameraAt(b.n, seconds), { walk, turn } = on ? walkOf(on) : { walk: [0, 0], turn: 0 }, [x, y] = walk;
    const [A, B] = together(layers, way, handed(a, b, way)), glided = ease(0.35, 1, share);
    return { stage: 47, morph: share, layers: [A, B], move: [1 - 0.997 * glide(share), ease(0.25, 0.95, share), x * glided, y * glided, -turn * glided, 1 - ease(0, 0.7, share), 1.001 * roomIn(b)] };
  },
};

export const CHANGES = [HOLES, BULGE, UNWIND, SETTLE, UNREEL, SLICE, CRYSTAL, RIPEN];
