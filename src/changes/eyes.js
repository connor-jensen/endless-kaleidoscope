// Spirals and eyes: stages 30 to 39. What goes in here is at the top of index.js.
//
// ---------- curl ----------
// A flat room winds up round an eye. Both scenes are drawn on one floor, u, which reaches the screen through a map that is flat for the room and a logarithm for the
// spiral, and everything in between on the way: it is a logarithm all along, but its eye starts endlessly far away, where a logarithm is flat. As the eye travels in,
// the room's straight rows bend, then curl, and then run round. Nothing is ever stretched, as every one of these maps leaves shapes as they are.
//
// The textures change with the tiles. The room is cut into ribbons along one family of its mirrors, and a ribbon of the spiral opens in every cut. As those widen, the room's own
// close, each a window that narrows round what is in it, until they are gone where the spiral has its mirrors. The ribbons are one unit of the floor apart: the room's
// are in the middle between two whole numbers, and the spiral's round the whole numbers themselves.
//
// The floor has to meet itself again all the way round the eye. The spiral's arms do, by their number. The room does once a whole number of its repeats fits in a turn, and to
// make them, what is in its ribbons grows or shrinks a little before the eye is on screen. By then the floor has to be wound as tightly as the spiral, too.

import { rnd, pick, between } from '../random.js';
import { ease, glide, lerp } from '../math.js';
import { FAMILY } from '../scenes.js';
import { cameraAt, panOf } from '../camera.js';
import { spanOf } from '../timeline.js';

const TURN = 2 * Math.PI, QUARTER = Math.PI / 2;
const mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const div = (a, b) => { const s = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / s, (a[1] * b[0] - a[0] * b[1]) / s]; };
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const less = (a, b) => [a[0] - b[0], a[1] - b[1]];
const by = (a, k) => [a[0] * k, a[1] * k];
const polar = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
const logOf = (z) => [0.5 * Math.log(z[0] * z[0] + z[1] * z[1]), Math.atan2(z[1], z[0])];
const angleOf = (z) => Math.atan2(z[1], z[0]);
/** Takes a turn to the one nearest to 0 that looks the same. */
const nearest = (x, every) => x - every * Math.round(x / every);

/** The families of parallel mirrors a room has: the way across them, how far apart they are, where the first is, and how far along them the room repeats. */
function mirrorsOf({ four, across, narrow, L1 }) {
  if (four) {
    const step = across ? 0.5 : 1, first = across ? 0 : 0.5, list = [0, 1].map((k) => { const size = L1 * (k ? narrow : 1); return { angle: k * QUARTER, gap: step * size, first: first * size, again: 2 * step * L1 * (k ? 1 : narrow) }; });
    if (across && narrow > 0.999) for (const k of [0.5, 1.5]) list.push({ angle: k * QUARTER, gap: Math.SQRT1_2 * L1, first: 0, again: Math.SQRT2 * L1 });
    return list;
  }
  const tall = Math.SQRT2 * L1, list = [0, 1, 2].map((k) => ({ angle: k * TURN / 3, gap: tall, first: -tall / 3, again: 2 * tall / (across ? Math.sqrt(3) : Math.sqrt(1 / 3)) }));
  if (across) for (let k = 0; k < 3; k++) list.push({ angle: k * TURN / 3 - TURN / 12, gap: tall / Math.sqrt(3), first: 0, again: 2 * tall });
  return list;
}

/** Where scene n's camera has the layout's middle on screen, how it is turned and how large it shows, never cut back. */
function viewOf(n, seconds) {
  const view = cameraAt(n, seconds), pan = panOf(view);
  return { zoom: view.zoom, turn: view.turn, flow: view.flow, pan, middle: mul(by(pan, -Math.exp(-view.zoom)), polar(1, view.turn)) };
}

const R0 = Math.sqrt(0.2);                                  // the floor is held where this far from the eye, once that is on screen: see foldSpiral

/** The floor of an eye on its way in. D: how far off it still is. Comes back as the point of the screen the floor is held at, where the eye is, and what the floor is there. */
const EYES = {
  [FAMILY.SPIRAL]: (b, view, { way, far, roll, shut }) => {
    const D = far, long = Number.isFinite(D) ? Math.hypot(D, R0) : Infinity, dir = polar(1, way);
    const at = add(view.middle, by(dir, Number.isFinite(D) ? R0 * R0 / (long + D) : 0));
    const inward = Math.log(R0) + 0.5 * (1 - roll) * Math.log((R0 ** -2 + shut ** -2) / (long ** -2 + shut ** -2));
    const floor = mul(b.C, [inward + view.zoom - Math.log(R0), way - view.turn - angleOf(b.dir)]);
    return { at, eye: Number.isFinite(D) ? less(view.middle, by(dir, D)) : [0, 0], tight: b.C, slope: [-Math.log(long), -way], floor: [floor[0] + 0.5 - view.flow, floor[1] + 0.5] };
  },
};

const plans = new WeakMap();
const STEPS = 160;

/** Everything about one change that is settled once. */
function planOf(a, b, corner) {
  const held = plans.get(b);
  if (held?.a === a && held.corner === corner) return held;
  const n = Math.min(a.n, b.n), way = a.n < b.n ? 1 : -1, r = (salt) => rnd(n, 3000 + salt), { change, end } = spanOf(n), secondsAt = (share) => lerp(change, end, way > 0 ? share : 1 - share);
  const plan = { a, b, corner, secondsAt, roll: between(0.45, 1, r(1)) };
  const meet = secondsAt(0.3), va = viewOf(a.n, meet), vb = viewOf(b.n, meet), eyed = EYES[b.fam];

  // the eye is on screen from here on, and everything has to meet itself round it
  plan.near = 2;                                            // how far off it is half-way
  const shut = corner + 0.1 + Math.max(...[0.2, 0.35, 0.5, 0.7].map((s) => Math.hypot(...viewOf(b.n, secondsAt(s)).middle)));
  plan.far = shut;
  plan.shut = plan.near / (plan.near + shut);

  // Which mirrors are cut along, how many of their gaps make one ribbon, and which of the spiral's two families of mirrors lie the same way. Some of what goes well together:
  // tiles should be about as large as the spiral's are when its eye comes in, and the room's repeats nearly fit a turn as they are.
  const wanted = Math.log(Math.hypot(...b.C) / shut), choices = [];
  for (const mirrors of mirrorsOf(a)) for (const gaps of [1, 2, 3]) for (const quarter of [0, 1, 2, 3]) {
    const wide = gaps * mirrors.gap, turns = Math.round(Math.abs(mul(b.C, polar(TURN, QUARTER - quarter * QUARTER))[1])), repeats = Math.max(1, Math.round(turns * wide / mirrors.again));
    const fit = turns ? turns * wide / mirrors.again / repeats : 1;
    choices.push({ mirrors, wide, quarter, fit, off: Math.abs(va.zoom - Math.log(wide) - wanted) + 3 * Math.abs(Math.log(fit)) });
  }
  const best = Math.min(...choices.map((c) => c.off));
  Object.assign(plan, pick(choices.filter((c) => c.off < best + 0.35), r(2)), { step: 0 });
  const { mirrors, quarter } = plan;
  plan.lean = angleOf(b.C) - quarter * QUARTER;
  plan.way = plan.lean + va.turn + mirrors.angle;           // where the eye comes from, so that the floor need not turn
  plan.ribbons = [between(0, 0.15, r(4)), between(0.94, 1, r(5))];

  const mid = floorsOf(plan, 0.5 * plan.shut, { va, vb });
  plan.step = 2 * Math.round(mid.apart / 2);

  // Pace it by how far the picture moves, with both cameras held
  const points = [[0, 0]];
  for (let k = 0; k < 12; k++) for (const far of [0.55, 1]) points.push(polar(far * corner, k * TURN / 12));
  const speeds = [];
  for (let i = 0; i <= STEPS; i++) {
    const t = Math.min(1 - 1e-4, Math.max(1e-4, i / STEPS)), h = 1e-5, x = floorsOf(plan, t - h, { va, vb }), y = floorsOf(plan, t + h, { va, vb });
    let sum = 0;
    for (const p of points) {
      const [u, slope] = onFloor(b, x, p), [v] = onFloor(b, y, p), run = less(v, u);
      // the room's ribbons and the eye's, each by how much of the picture they are
      const own = add(less(y.floorA, x.floorA), [run[0], (v[1] * y.fit - u[1] * x.fit)]);
      sum += (1 - x.open) * (Math.hypot(own[0], own[1] / x.fit) / slope / (2 * h)) ** 6 + x.open * (Math.hypot(...add(run, less(y.floorB, x.floorB))) / slope / (2 * h)) ** 6;
    }
    speeds.push((sum / points.length) ** (1 / 6));
  }
  const way_ = [0];
  for (let i = 1; i <= STEPS; i++) way_.push(way_[i - 1] + (speeds[i - 1] + speeds[i]) / 2 / STEPS);
  Object.assign(plan, { speeds, ways: way_, effort: way_[STEPS] });
  plans.set(b, plan);
  return plan;
}
/** How far along the path it has gone, i.e. how much of all the moving is done, when it is at t of it. And the way back. */
function doneAt({ speeds, ways, effort }, t) {
  const i = Math.min(STEPS - 1, Math.floor(t * STEPS)), f = t * STEPS - i, g = 1 - f, h = 1 / STEPS;
  return (g * g * (1 + 2 * f) * ways[i] + f * f * (3 - 2 * f) * ways[i + 1] + h * f * g * (g * speeds[i] - f * speeds[i + 1])) / effort;
}
const solve = (f, goal) => { let lo = 0, hi = 1; for (let i = 0; i < 46; i++) { const mid = (lo + hi) / 2; if (f(mid) < goal) lo = mid; else hi = mid; } return (lo + hi) / 2; };
const pathAt = (plan, share) => (share <= 0 ? 0 : share >= 1 ? 1 : solve((t) => doneAt(plan, t), glide(share)));

/** The floors at t of the way: where the map is held, how steep it is, and what it is there on the floors of a and b. */
function floorsOf(plan, t, { va, vb }) {
  const { b, mirrors, wide } = plan, settled = ease(0, plan.shut, t);
  const found = EYES[b.fam](b, vb, { way: plan.way, roll: plan.roll, shut: plan.far, far: t <= 0 ? Infinity : plan.near * (1 - t) / t });
  // the room's own: how steep, and where the held point is
  const steepA = [va.zoom - Math.log(wide), -va.turn - mirrors.angle];
  const y = add(mul(by(found.at, Math.exp(va.zoom)), polar(1, -va.turn)), va.pan), floorA = by(mul(less(y, polar(mirrors.first, mirrors.angle)), polar(1, -mirrors.angle)), 1 / wide);
  // and the eye's, turned so that its cuts lie the same way
  // (where the eye has yet to come in the floor need not close round it, and then its tiles are not let grow with how far off it is)
  const beyond = -found.slope[0] - Math.log(plan.far), long = beyond > 0 ? Math.log(plan.far) + 0.3 * Math.tanh(beyond / 0.3) : -found.slope[0];
  const steepB = [logOf(found.tight)[0] - long, plan.lean + found.slope[1]];
  const f = mul(found.floor, polar(1, -plan.quarter * QUARTER)), floorB = [f[0] + 0.5 + plan.step, f[1]];
  const steep = settled <= 0 ? steepA : [lerp(steepA[0], steepB[0], settled), lerp(steepA[1], steepB[1], settled)];
  const x = lerp(floorA[0], settled <= 0 ? 0 : floorB[0], settled);
  return { apart: floorA[0] - floorB[0], at: found.at, eye: found.eye, slope: found.slope, steep, open: ease(...plan.ribbons, t), fit: Math.exp(settled * Math.log(plan.fit)), floorA: [x, floorA[1]], floorB: [x, settled <= 0 ? 0 : floorB[1]] };
}
/** The same map as in eyes.glsl: a point of the screen on the floor, against where that is held, and how large a step is there. */
function onFloor(b, { at, eye, slope, steep }, p) {
  const ref = polar(Math.exp(-slope[0]), -slope[1]), M = polar(Math.exp(steep[0]), steep[1]), tight = mul(M, ref), off = less(p, eye);
  return [mul(tight, logOf(div(off, ref))), Math.hypot(...tight) / Math.max(1e-6, Math.hypot(...off))];
}

const FAR = 20;                                             // farther than this, and the logarithm is told by its first few terms: see eyes.glsl

const curl = {
  kind: 'curl', stages: [30, 30],
  fits: (a, b) => a.fam === FAMILY.ROOM && EYES[b.fam] !== undefined,
  wish: () => ({ from: 'free', to: 'free' }),
  frame({ a, b, share, seconds, corner }) {
    const plan = planOf(a, b, corner), t = pathAt(plan, share), va = viewOf(a.n, seconds), vb = viewOf(b.n, seconds), now = floorsOf(plan, t, { va, vb });
    const long = Math.exp(-now.slope[0]), far = long > FAR ? 1 : 0, ref = far ? [0, 0] : polar(long, -now.slope[1]), M = polar(Math.exp(now.steep[0]), now.steep[1]);
    const { mirrors, wide, quarter } = plan;
    const x = now.floorA[0] - 2 * Math.round(now.floorA[0] / 2), turn = [[1, 0], [0, 1], [-1, 0], [0, -1]][quarter];
    return { stage: 30, move: [
      ...ref, ...now.eye,
      ...(far ? M : mul(M, ref)), ...now.at,
      x, now.floorA[1], nearest(now.floorB[1], 2), now.open,
      ...polar(1, mirrors.angle), wide, mirrors.first,
      ...turn, far, now.fit,
      ...polar(1 / long, now.slope[1]), 0, 0,
    ] };
  },
};

export const CHANGES = [curl];
/** For looking into it: see checks. */
export const curlPlan = planOf;
