// Spirals and eyes: stages 30 to 39. What goes in here is at the top of index.js.
//
// ---------- curl ----------
// A flat room winds up round an eye. Both scenes are drawn on one floor, u, which reaches the screen through a map that is flat for the room and a logarithm for the
// spiral, and everything in between on the way: it is a logarithm all along, but its eye starts endlessly far away, where a logarithm is flat. As the eye travels in,
// the room's straight rows bend, then curl, and then run round. Nothing is ever stretched, as every one of these maps leaves shapes as they are.
//
// The textures change with the tiles, once the floor is wound up: along its arms, in rings, or from its mirrors. See "how two textures change places". Both scenes lie on the floor with
// their mirrors a whole number of units apart, along which both are cut: the room's tiles have their middles halfway between two whole numbers, and the spiral's on the whole numbers.
//
// The floor has to meet itself again all the way round the eye. The spiral's arms do, by their number. The room does once a whole number of its repeats fits in a turn, and to
// make them, what is between its cuts grows or shrinks a little before the eye is on screen. By then the floor has to be wound as tightly as the spiral, too.

import { rnd, pick, between } from '../random.js';
import { ease, glide, lerp, smooth } from '../math.js';
import { spline } from '../paths.js';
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

/** The families of parallel mirrors a room has: the way across them, how far apart they are, where the first is, how far along them the room repeats, and
 * where along them it looks the same turned half round, there and every half repeat on, if anywhere. */
function mirrorsOf({ four, across, narrow, L1 }) {
  if (four) {
    const step = across ? 0.5 : 1, first = across ? 0 : 0.5, list = [0, 1].map((k) => { const size = L1 * (k ? narrow : 1); return { angle: k * QUARTER, gap: step * size, first: first * size, again: 2 * step * L1 * (k ? 1 : narrow), half: first * L1 * (k ? 1 : narrow) }; });
    if (across && narrow > 0.999) for (const k of [0.5, 1.5]) list.push({ angle: k * QUARTER, gap: Math.SQRT1_2 * L1, first: 0, again: Math.SQRT2 * L1, half: 0 });
    return list;
  }
  const tall = Math.SQRT2 * L1, list = [0, 1, 2].map((k) => ({ angle: k * TURN / 3, gap: tall, first: -tall / 3, again: 2 * tall / (across ? Math.sqrt(3) : Math.sqrt(1 / 3)), half: across ? 0 : null }));
  if (across) for (let k = 0; k < 3; k++) list.push({ angle: k * TURN / 3 - TURN / 12, gap: tall / Math.sqrt(3), first: 0, again: 2 * tall, half: tall / 3 });
  return list;
}

/** Where scene n's camera has the layout's middle on screen, how it is turned and how large it shows, never cut back. slip: to take another point for the middle that is just like it. */
function viewOf(n, seconds, slip = [0, 0]) {
  const view = cameraAt(n, seconds), pan = add(panOf(view), slip);
  return { zoom: view.zoom, turn: view.turn, flow: view.flow, pan, middle: mul(by(pan, -Math.exp(-view.zoom)), polar(1, view.turn)) };
}

// ---------- the layouts with eyes ----------
// Each says what its floor is while its eyes are on their way in. The screen is a floor by way of  tight * G(x),  where x is a point of the screen seen from `at`, turned and drawn
// together so that an eye is about 1 away, and G is a map that leaves small x alone: a logarithm, or one of its kin. See eyeFloor in eyes.glsl.
//
//   period      how far the floor has slipped by after a turn round an eye, in the layout's own units. Both scenes and the ribbons have to meet themselves again there.
//   cuts        for ribbons that run up its floor (0) and across it (1): how wide they are, where there is a mirror to cut along, and how far along them the pattern repeats
//   floor(view, { far, way, meet })   far: how far off its eye is. way: from the eye to the screen, as an angle. Comes back with
//     at        the point of the screen the floor is held at        native   where that is on the floor
//     long      how far the eye is from there                      turn     and the way it lies, which is the way x is turned
//     tight     as above, as a logarithm: how large, and its turn
//   turnTo(view, lean)   the `way` that has the floor lie at the angle `lean`
const R0 = Math.sqrt(0.2);                                  // the floor is held this far from the eye, once that is on screen: see foldSpiral
const R1 = Math.sqrt(0.6);                                  // and here from what a room is turned inside out round: see foldInsideOut

/** An eye that comes in from one side, as the one of a spiral does. */
function oneEye(far, way, middle, near) {
  if (!Number.isFinite(far)) return { at: middle, long: Infinity };
  const long = Math.hypot(far, near);
  return { at: add(middle, polar(near * near / (long + far), way)), long };
}
/** The spiral and its kin. angle: the way from the eye that its logarithm counts from. offset: what is added to it. */
const wound = (C, period, cuts, offset, angle = 0) => ({
  period: [period], cuts, turnTo: (view, lean) => angleOf(C) - lean,
  floor(view, { far, way, meet, roll }) {
    // On its way in the floor runs a little, too, out of the eye or into it. roll: 1 if not at all
    const eye = oneEye(far, way, view.middle, R0), inward = 0.5 * (1 - roll) * Math.log((R0 ** -2 + meet ** -2) / (eye.long ** -2 + meet ** -2));
    return { ...eye, turn: way, tight: logOf(C), native: add(mul(C, [inward + view.zoom, way - view.turn - angle]), offset(view)) };
  },
});
/** Those whose eyes come in from all round. size: how far from the middle they stand, as a share of `unit`, by which the map is drawn together. */
const spread = (C, period, cuts, slope, unit, size) => ({
  period: [period], cuts, size, turnTo: (view, lean) => nearest(angleOf(C) + slope[1] - lean - view.turn, TURN),
  floor(view, { far, way, meet }) {
    const long = unit * Math.exp(-view.zoom) * (1 + (Number.isFinite(far) ? far / (size * unit * Math.exp(-view.zoom)) : Infinity));
    return { at: view.middle, long, turn: view.turn + way, tight: [logOf(C)[0] + slope[0], angleOf(C) + slope[1]], native: [0.5 - view.flow, 0.5], turned: way };
  },
});

const SQUARES = [0, 1].map(() => [{ unit: 1, from: 0, again: 2 }]);
const F = FAMILY;
const EYES = {
  [F.SPIRAL]: (b) => wound(b.C, mul(b.C, [0, TURN]), SQUARES, (view) => [0.5 - view.flow, 0.5], angleOf(b.dir)),
  // its floor lies the other way about
  [F.ROSETTE]: (b) => wound(b.C, mul(b.C, [0, TURN]), SQUARES, (view) => [0.35355339 + 0.5 - view.flow, -(0.14644661 + 0.5 - view.flow)]),
  [F.COIL]: ({ K, band }) => wound(K, mul(K, [0, TURN]), [[1, 2].map((k) => ({ unit: k * band.step, from: 0, again: 4 })), [{ unit: 2, from: 1, again: 2 * band.step }]], (view) => [band.anchor[0] + view.flow, band.anchor[1]]),
  [F.TWINS]: (b) => spread(by(b.C, -2), mul(b.C, [0, TURN]), SQUARES, [0, 0], b.apart, 1),
  [F.EYEROWS]: (b) => spread(b.C, mul(b.C, [0, TURN / 2]), SQUARES, [Math.log(1.1800653171), -0.7852762], b.R1, 1.11),
  // nothing runs round the point a room is turned inside out round, so there nothing has to meet itself
  [F.INSIDEOUT]: (b) => ({
    period: [], turnTo: (view, lean) => (view.turn - lean) / 2,
    cuts: b.four ? [0, 1].map(() => [{ unit: b.across ? 0.5 * b.L1 : b.L1, from: b.across ? 0 : 0.5 * b.L1, again: b.across ? b.L1 : 2 * b.L1 }]) : [[{ unit: Math.SQRT2 * b.L1, from: -Math.SQRT2 / 3 * b.L1, again: 2 * Math.SQRT2 * b.L1 * (b.across ? Math.sqrt(1 / 3) : Math.sqrt(3)) }], []],
    floor(view, { far, way }) {
      const eye = oneEye(far, way, view.middle, R1), tight = [Math.log(0.6 / R1) - view.zoom, view.turn - way];
      return { ...eye, turn: way, tight, native: less([R1, 0], polar(Math.exp(tight[0]), tight[1])) };
    },
  }),
};

// ---------- open ----------
// The same floors and ribbons, but here the eye does not come from anywhere. The camera falls into it, and the room lies in there: what was a point opens up, and the arms that ran
// down into it come to an end on a flat floor, which grows until it is all there is. Instead of the logarithm the map is its kin asinh, which is flat out to about 1 and a
// logarithm from there on. That turns half round two points, one at either end of the opening, so there both patterns have to look the same turned half round.
// The room's ribbons are widest in the eye, and taper off along the arms.
const DEEP = -5.5;                                          // how small the opening is at first, as a logarithm: about four pixels of a large screen, and its tiles two
const FLAT = 0.2;                                           // how far along the way back the opening is as large as the screen
const TAPER = [0.3, 3];                                     // from where to where a spiral's ribbons widen, as logarithms of how many openings away: see eyes.glsl
function opening(b) {
  const { C } = b, around = mul(C, [0, Math.PI / 2]);        // from the middle to either of the two points, on the floor
  /** What the spiral's floor has beside C times the logarithm of a place on screen. */
  const rest = (view) => add(mul(C, [view.zoom - Math.log(R0), -view.turn - angleOf(b.dir)]), [0.5 - view.flow, 0.5]);
  /** How large the opening is, as a logarithm, and how it is turned, if the floor's middle is to stay at `lock`. */
  const small = (view, lock) => div(less(add(lock, mul(C, [Math.LN2, 0])), rest(view)), C);
  return {
    period: [mul(C, [0, TURN])], cuts: SQUARES, around,
    /** All that will do for the floor's middle, so that the opening is about as small as it has to be when the spiral is at rest, and lies about the way it should when it is large. */
    locksFor(atRest, wanted, atMeet) {
      const base = less(add(rest(atRest), mul(C, [DEEP, 0])), around).map(Math.round), found = [];
      for (let i = -12; i <= 12; i++) for (let k = -12; k <= 12; k++) {
        const lock = add(add(base, [i, k]), around), size = small(atRest, lock)[0] - DEEP, turn = nearest(small(atMeet, lock)[1] - wanted, TURN);
        if (Math.abs(size - 0.1) < 0.35 && Math.abs(turn) < 0.6) found.push({ lock, off: 1.3 * Math.abs(turn) - 1.8 * size });
      }
      return found;
    },
    floor(view, { t, plan }) {
      const [size, turn] = small(view, plan.lock), span = (Math.log(plan.meet) - plan.deep + Math.log(FLAT)) / (1 - FLAT);
      const long = t <= 0 ? Infinity : Math.exp(plan.deep - Math.log(t) + span * (1 - t) + ease(0.35, 1, t) * (size - plan.deep));
      return { at: view.middle, long, turn, tight: logOf(C), native: plan.lock, small: size };
    },
  };
}

// ---------- bend ----------
// For a layout as flat as the room itself, the vortex. An eye goes by just off the screen: both floors bend round it as it comes near, and are flat again when it is gone. As it
// never shows, nothing has to meet itself round it.
const passing = (b, corner) => ({
  period: [], flat: true, turnTo: (view, lean) => nearest(-view.turn - lean, TURN),
  // its walls are far apart, so there are ribbons in between, too
  cuts: [0, 1].map(() => [2, 3, 4].map((k) => ({ unit: b.L1 / k, from: 0.5 * b.L1 }))),
  // nearest: how near the eye comes, as a share of the way from the middle of the screen to its corners. past: how far round the screen it goes meanwhile
  floor(view, { t, plan: { way = 0, nearest = 1.2, past = 0 } }) {
    const near = Math.sin(Math.PI * Math.min(1, Math.max(0, t))) ** 2 / (nearest * corner), turn = way + past * (ease(0, 1, t) - 0.5);
    return { at: [0, 0], long: near > 1e-9 ? 1 / near : Infinity, turn, tight: [view.zoom, turn - view.turn], native: view.pan };
  },
});

// ---------- how two textures change places ----------
// Through windows on the floor, small at first, which open until they are all there is. Not all at once: a front runs over the floor, out of the eyes or down into them, and the
// windows open as it goes by. It goes by how small the tiles are, so whether there is one eye or rows of them, it is the same round each. What kind of window:
//   ARMS     along the arms, one or more to each
//   RINGS    round the eye, or, if they turn, wound round it as spirals of their own, one way or the other
//   MIRRORS  along all the mirrors of one of the two scenes, so that every tile of the first is left as a smaller one of its own shape, or the second comes in along its own mirrors
const WINDOWS = { ARMS: 0, RINGS: 1, MIRRORS: 2 };
/** How far out of the eyes, for the front, where a step on screen is `size` on the floor: 0 in the middle of an eye. The same as in eyes.glsl. */
const outward = (size) => Math.log(1 + 8 / (size + 0.25));
const OUTERMOST = outward(0);
/** The same where there are two fronts, from the eye and from far away, which meet at `middle`. */
const fromEnds = (x, middle) => (middle ? -Math.hypot(x - middle, 0.15) : x);

const middling = (list) => list.sort((a, b) => a - b)[list.length >> 1];
/** How many units of the floor there have to be to half a screen, in the middle of the change, for its mirrors to be opened. */
const SMALL = 1.05;

/** Picks one for change n. mirrors: whether they may be opened. eyes, unit, quarter: the floor that the windows are on, and which of its cuts the arms run along. from, to: when it happens. scenes: both, a and b. */
function tradeOf(n, r, floor, from, to, scenes, mirrors = true) {
  const { eyes, unit, quarter } = floor;
  const arms = eyes.period.length ? Math.round(Math.abs(mul(eyes.period[0], polar(1 / unit, -quarter * QUARTER))[0])) : 0, kinds = [WINDOWS.ARMS];
  // (not along a coil's mirrors, as most of its tiles are like dust, nor along the other's then: a coil is slow to draw, and so all of it would be for longer)
  if (mirrors && !scenes.some(({ fam }) => fam === F.COIL)) kinds.push(WINDOWS.MIRRORS);
  if (!eyes.size) kinds.push(WINDOWS.RINGS);
  // (the next one along is always of another kind)
  const window = kinds[Math.floor(kinds.length * ((n * 0.618034 + 0.41) % 1))], out = r(30) < 0.5 ? 1 : -1, both = window !== WINDOWS.MIRRORS && r(35) < 0.35;
  // few arms are cut up finer, so that there are always many windows at once
  const fine = pick(arms && arms < 6 ? [3, 4] : arms > 9 ? [1, 2] : [2, 3], r(36)), wide = window === WINDOWS.ARMS && out < 0 && !both;
  // More often the mirrors of the scene that comes, so that the last of the other lies in the middles of its tiles
  const comes = scenes[0].n < scenes[1].n ? 1 : 0, whose = r(39) < 0.65 ? comes : 1 - comes;
  return {
    window, out, both, whose, from, to, ...(window === WINDOWS.MIRRORS ? { instead: tradeOf(n, r, floor, from, to, scenes, false) } : {}),
    // arms that open from their outer ends do so over the whole screen, or there would be one of them at first, in a corner
    fine: wide && fine === 1 ? 2 : fine, soft: window === WINDOWS.MIRRORS ? between(2.6, 6, r(31)) : both ? between(0.8, 1.5, r(31)) : wide ? between(2, 3.2, r(31)) : between(0.9, 2.6, r(31)),
    turns: pick([0, 1, -1, 2, -2, 3, -3, 5, -5], r(37)), rings: between(2.4, 4.4, r(32)), pointed: between(0, 0.15, r(38)), travel: between(2, 5, r(33)) * (r(34) < 0.5 ? -1 : 1),
  };
}
/**
 * Finds the way of the front, such that as much of the screen changes hands in one moment as in the next, however much of it is close to an eye. at(t): the floor, and
 * sizeAt(floor, p): how large a step is on it at p. Before and after, the front is out of reach of everything. `alone`: until when, and from when, only one of the two scenes shows.
 */
function* runs(trade, at, sizeAt, corner) {
  const { from, to, out, soft, both } = trade, track = [], ends = [], points = [[0, 0]], N = 80;
  for (let k = 0; k < 24; k++) for (const share of [0.3, 0.55, 0.8, 1]) points.push(polar(share * corner, k * TURN / 24));
  const seen = at((from + to) / 2);
  // tiles of which only two or three are on screen would be left as so many lone blocks
  if (trade.instead && middling(points.map((p) => sizeAt(seen, p))) < SMALL) { Object.assign(trade, trade.instead, { instead: null }); return yield* runs(trade, at, sizeAt, corner); }
  trade.middle = both ? middling(points.map((p) => outward(sizeAt(seen, p)))) : 0;
  for (let i = 0; i <= N; i++) {
    const t = i / N, now = at(Math.min(1 - 1e-4, Math.max(1e-4, t))), there = points.map((p) => fromEnds(outward(sizeAt(now, p)), trade.middle)), least = Math.min(...there), most = Math.max(...there);
    const spare = 0.1 + OUTERMOST * (1 - ease(0.4 * from, from, t) + ease(to, 1 - 0.4 * (1 - to), t)), goal = glide(Math.min(1, Math.max(0, (t - from) / (to - from))));
    const shut = out > 0 ? least - spare : most + spare, wide = out > 0 ? most + soft + spare : least - soft - spare;
    let lo = 0, hi = 1;
    if (goal <= 0) hi = 0;
    else if (goal >= 1) lo = 1;
    else for (let k = 0; k < 16; k++) {
      const mid = (lo + hi) / 2, front = lerp(shut, wide, mid);
      if (there.reduce((sum, x) => sum + smooth(0, 1, out * (front - x) / soft), 0) / there.length < goal) lo = mid; else hi = mid;
    }
    track.push(lerp(shut, wide, (lo + hi) / 2));
    // (however near an eye a pixel is, and a little beyond the points looked at)
    ends.push([Math.min(least, fromEnds(0, trade.middle)) - 0.05, Math.max(most, both ? -0.15 : most) + 0.1]);
    yield;
  }
  for (let k = 0; k < 6; k++) for (let i = 1, before = track[0]; i < N; i++) { const own = track[i]; track[i] = (before + 2 * own + track[i + 1]) / 4; before = own; }
  trade.track = track;
  const shows = track.map((x, i) => (out > 0 ? [x > ends[i][0], x < ends[i][1] + soft] : [x < ends[i][1], x > ends[i][0] - soft])), last = shows.map(([, old]) => old).lastIndexOf(true);
  trade.alone = [(shows.findIndex(([own]) => own) - 3) / N, (last + 3) / N];
}
/** Where the front is at t of the way. */
export const frontAt = ({ track }, t) => spline(track, t * (track.length - 1));
/** How far open the windows are there. */
const openAt = ({ out, soft, middle }, front, size) => smooth(0, 1, out * (front - fromEnds(outward(size), middle)) / soft);
/** The same for the shader. */
function tradeFor(trade, t) {
  const { window, soft, out, fine, turns, rings, pointed, whose, middle, travel, from, to } = trade, mirrors = window === WINDOWS.MIRRORS;
  return [window, frontAt(trade, t), soft, out, fine, mirrors ? whose : turns, mirrors ? pointed : rings, middle, travel * ease(from, to, t)];
}

/** Which build of the shader: the first where only a shows, the second where both do, and the third where only b does. Either is quicker to draw alone. */
const buildAt = ({ alone: [until, since] }, t, first) => (t < until ? first : t > since ? first + 2 : first + 1);

// ---------- one change ----------
const STEPS = 160;
const plans = new Map(), MOST_PLANS = 24;
/** The sizes that a screen may be planned for, the usual ones first: see createScreen in frame.js. */
const CORNERS = [1.9, 2.05, 2.45, 1.7, 2.8, 3.2, 4.4, 7];
let drawnFor = null;                                        // the one of the last picture

/** The plan of one change on one screen, as far as it has been worked out: { a, b, work, plan }. */
function planned(a, b, corner, kind) {
  const key = `${a.n},${b.n},${kind},${corner}`, known = plans.get(key);
  if (known?.a === a && known.b === b) return known;
  const made = { a, b, work: (kind === 'wind' ? winding : planning)(a, b, corner, kind), plan: null };
  plans.delete(key);
  plans.set(key, made);
  if (plans.size > MOST_PLANS) plans.delete(plans.keys().next().value);
  return made;
}
/** Goes on with it a little. True once it is done. */
function further(made) {
  if (made.plan) return true;
  const { done, value } = made.work.next();
  if (done) made.plan = value;
  return done;
}
/** Everything about one change that is settled once. */
function planOf(a, b, corner, kind = 'curl') {
  const made = planned(a, b, corner, kind);
  while (!further(made));
  return made.plan;
}
/** Does that ahead of time, a little at each step. Until something has been drawn nobody knows how large the screen is. So then it is done for one size after another. */
function inSteps(kind) {
  return (a, b) => {
    const left = drawnFor ? [drawnFor] : [...CORNERS];
    return { step: () => { if (further(planned(a, b, left[0], kind))) left.shift(); return !left.length; } };
  };
}

/** Works it out, a little between one yield and the next: some 20 ms in all. */
function* planning(a, b, corner, kind) {
  const opens = kind === 'open';
  const n = Math.min(a.n, b.n), onward = a.n < b.n, r = (salt) => rnd(n, 3000 + salt), { change, end } = spanOf(n), secondsAt = (share) => lerp(change, end, onward ? share : 1 - share);
  const eyes = opens ? opening(b) : kind === 'bend' ? passing(b, corner) : EYES[b.fam](b), plan = { a, b, corner, kind, opens, eyes, near: 2, roll: between(0.45, 1, r(1)), step: 0, slip: homeward(b, viewOf(b.n, secondsAt(0.6))) };
  const meet = secondsAt(0.3), va = viewOf(a.n, meet), vb = viewOf(b.n, meet, plan.slip);

  // The nearest that an eye can be while none is on screen. From there on, everything has to meet itself round it.
  plan.meet = corner + 0.1 + Math.max(...[0.2, 0.35, 0.5, 0.7].map((s) => Math.hypot(...viewOf(b.n, secondsAt(s), plan.slip).middle)));
  plan.shut = opens ? FLAT : eyes.period.length ? plan.near / (plan.near + plan.meet) : 0.9;

  if (kind === 'curl') plan.still = viewOf(b.n, secondsAt(0.42), plan.slip);

  // Which mirrors are cut along, and how many of their gaps make one ribbon. Some of what goes well together: tiles about as large as the other scene's are when its eye comes in,
  // a room whose repeats nearly fit a turn as they are, and a floor that need not turn far.
  const seen = opens ? { tight: logOf(b.C), long: plan.meet } : eyes.floor(vb, { t: 0.5, plan, far: plan.meet, way: 0, meet: plan.meet, roll: plan.roll }), choices = [];
  for (const mirrors of mirrorsOf(a)) for (const gaps of eyes.flat ? [1, 2, 3, 4] : [1, 2, 3]) for (const quarter of [0, 1, 2, 3]) for (const { unit, from, again } of eyes.cuts[quarter % 2]) {
    const wide = gaps * mirrors.gap, [across, along] = (eyes.period.length ? mul(eyes.period[0], polar(1 / unit, -quarter * QUARTER)) : [0, 0]).map((x) => (Math.abs(x) < 1e-6 ? 0 : Math.abs(x)));
    if ((Math.round(across) % 2 || opens) && gaps !== 2 || opens && mirrors.half === null) continue;      // then a ribbon meets its own mirror image, and has to be one
    const turns = eyes.size === 1.11 ? common(Math.round(across), Math.round(along)) : along, repeats = Math.max(1, Math.round(turns * wide / mirrors.again)), fit = turns ? repeats * mirrors.again / (turns * wide) : 1;
    const lean = -va.turn - mirrors.angle + quarter * QUARTER, way = opens ? angleOf(b.C) - lean : eyes.turnTo(vb, lean), size = seen.tight[0] - Math.log(unit) - (eyes.flat ? 0 : Math.log(Math.min(seen.long, plan.meet)));
    choices.push({ mirrors, wide, quarter, unit, from, again, fit, way, off: Math.abs(va.zoom - Math.log(wide) - size) + 3 * Math.abs(Math.log(fit)) + (eyes.size || eyes.flat ? 0.7 * Math.abs(way) : 0) });
  }
  yield;
  const best = Math.min(...choices.map((c) => c.off));
  Object.assign(plan, pick(choices.filter((c) => c.off < best + 0.35), r(2)));
  plan.ribbons = [between(0, 0.15, r(4)), between(0.94, 1, r(5))];
  if (eyes.flat) Object.assign(plan, { way: TURN * r(6), nearest: between(1.1, 1.3, r(7)), past: between(1, 2.4, r(8)) * (r(9) < 0.5 ? -1 : 1) });      // from wherever it likes
  if (opens) {
    // the camera has far to go as it is, so the room should have little left to do
    const atRest = viewOf(b.n, secondsAt(1)), all = [];
    for (const choice of choices) {
      yield;
      for (const { lock, off } of eyes.locksFor(atRest, choice.way, vb)) {
        const { half, again } = choice.mirrors, it = { ...plan, ...choice, lock, deep: 0 };
        it.deep = eyes.floor(atRest, { t: 1, plan: it }).small;
        const { floorA, apart } = floorsOf(it, FLAT, { va, vb }), end = mul(eyes.around, polar(it.fit * it.wide, -it.quarter * QUARTER))[1];
        // the room is held where it, too, looks the same turned half round at both ends of the opening
        it.hold = (half - end + 0.5 * again * Math.round((floorA[1] * it.wide - half + end) / (0.5 * again))) / it.wide;
        all.push({ it, off: off + 1.5 * choice.off + Math.hypot(nearest(apart, 2), it.hold - floorA[1]) * it.wide * Math.exp(-va.zoom) });
      }
    }
    yield;
    const least = Math.min(...all.map((c) => c.off));
    Object.assign(plan, pick(all.filter((c) => c.off < least + 0.25), r(2)).it);
  }
  plan.step = 2 * Math.round(floorsOf(plan, 0.5 * plan.shut, { va, vb }).apart / 2);

  // Pace it by how far the picture moves, with both cameras held. (But as an eye opens, the spiral's own running into it or out of it is a good part of the way, and round the point
  // that a room is turned inside out round everything goes fastest where the camera adds the most to it.)
  const seenAt = (t) => (opens || kind === 'curl' && !eyes.period.length ? { va: viewOf(a.n, secondsAt(t)), vb: viewOf(b.n, secondsAt(t), plan.slip) } : { va, vb });
  const points = [[0, 0]], speeds = [];
  for (let k = 0; k < 12; k++) for (const out of [0.55, 1]) points.push(polar(out * corner, k * TURN / 12));
  if (kind === 'curl') {
    // only once there is an eye to run out of or into
    const at = (t) => floorsOf(plan, t, { va: viewOf(a.n, secondsAt(t)), vb: viewOf(b.n, secondsAt(t), plan.slip) }), sizeAt = (now, p) => onFloor(plan, now, p)[1];
    plan.trade = tradeOf(n, r, { eyes, unit: plan.unit, quarter: plan.quarter }, eyes.period.length ? (eyes.size ? 0.7 : 1) * plan.shut : 0.45, 0.95, [a, b]);
    yield* runs(plan.trade, at, sizeAt, corner);
  }
  for (let i = 0; i <= STEPS; i++) {
    const t = Math.min(1 - 1e-4, Math.max(1e-4, i / STEPS)), h = 1e-5, x = floorsOf(plan, t - h, seenAt(t - h)), y = floorsOf(plan, t + h, seenAt(t + h));
    let sum = 0;
    for (const p of points) {
      const [u, slope, out] = onFloor(plan, x, p), [v] = onFloor(plan, y, p), open = opens ? tapered(x.open, out) : plan.trade ? openAt(plan.trade, frontAt(plan.trade, t), slope) : x.open;
      // the room's ribbons and the other scene's, each by how much of the picture they are
      if (Math.hypot(...less(v, u)) > 0.5) continue;       // (just where one turn round an eye ends and the next begins)
      const own = add(less(y.floorA, x.floorA), [v[0] - u[0], v[1] * y.fit - u[1] * x.fit]), its = add(less(y.floorB, x.floorB), less(v, u));
      sum += (1 - open) * (Math.hypot(own[0], own[1] / x.fit) / slope / (2 * h)) ** 6 + open * (Math.hypot(...its) / slope / (2 * h)) ** 6;
    }
    speeds.push((sum / points.length) ** (1 / 6));
    if (i % 2) yield;
  }
  // Where a room's tiles have come to the size of the spiral's and go on the other way with those, the picture all but stands still for a moment. It must not rush through that, or it
  // would be turned about in a second: so no moment counts for much less than those around it do
  paced(plan, opens ? speeds.map((v, i) => { const around = speeds.slice(Math.max(0, i - 14), i + 15), least = 0.78 * around.reduce((sum, x) => sum + x, 0) / around.length; return (v + least + Math.hypot(v - least, 0.3 * least)) / 2; }) : speeds);
  return plan;
}
/** Has a change go through all it does evenly. speeds: how fast the picture would move at every step of the way if it did not. */
function paced(plan, speeds) {
  // (rounded off, as a pace that changes too quickly is a push)
  const at = (i) => speeds[Math.min(STEPS, Math.max(0, i))], round = speeds.map((_, i) => [-3, -2, -1, 0, 1, 2, 3].reduce((sum, k) => sum + at(i + k) * [20, 15, 6, 1][Math.abs(k)] / 64, 0)), done = [-2 * round[0] / STEPS];
  for (let i = -1; i <= STEPS + 2; i++) done.push(done[done.length - 1] + (round[Math.min(STEPS, Math.max(0, i - 1))] + round[Math.min(STEPS, Math.max(0, i))]) / 2 / STEPS);
  const first = spline(done, 2);
  Object.assign(plan, { speeds, done, first, effort: spline(done, STEPS + 2) - first });
}
const common = (a, b) => (b ? common(b, a % b) : a);
/** Eyes that stand in rows without end: which of them to take for the first, so that it is near the middle of the screen. */
function homeward(b, { zoom, turn, pan }) {
  if (b.fam !== F.EYEROWS) return [0, 0];
  return pan.map((x) => -Math.PI * b.R1 * Math.round(x / (Math.PI * b.R1)));
}

/** How much of all the moving is done when it is at t of its way. */
const doneAt = ({ done, first, effort }, t) => (spline(done, 2 + t * STEPS) - first) / effort;
/** And how far along that is when the change has run `share` of its time. */
function pathAt(plan, share) {
  if (share <= 0 || share >= 1) return Math.min(1, Math.max(0, share));
  const goal = glide(share);
  let lo = 0, hi = 1;
  for (let i = 0; i < 46; i++) { const mid = (lo + hi) / 2; if (doneAt(plan, mid) < goal) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

/**
 * What a scene's camera does to its floor while the eye is far off: hardly anything. It zooms and turns round the eye, and the farther that is the faster the picture would go by.
 * So the floor stays as at one moment, `still`, and takes all that up as the eye comes in. t: how far along that is, and shut: when it may be on screen.
 */
function calmed(view, still, t, shut) {
  const w = ease(0.5 * shut, Math.min(1, 1.3 * shut), t);
  return { ...view, zoom: lerp(still.zoom, view.zoom, w), turn: lerp(still.turn, view.turn, w), flow: lerp(still.flow, view.flow, w) };
}

/** The floors at t of the way: where the map is held, how steep it is, and what it is there on the floors of a and b, in ribbons. */
function floorsOf(plan, t, { va, vb }) {
  if (plan.still) vb = calmed(vb, plan.still, t, plan.shut);
  const { eyes, mirrors, wide, quarter, unit, from, meet } = plan, settled = ease(0, plan.shut, t), far = t <= 0 ? Infinity : plan.near * (1 - t) / t;
  const found = eyes.floor(vb, { t, plan, far, way: eyes.size ? plan.way * (1 - ease(plan.shut, 1, t)) : plan.way, meet, roll: plan.roll });
  // the room's own: how steep, and where the held point is
  const steepA = [va.zoom - Math.log(wide), -va.turn - mirrors.angle];
  const y = add(mul(by(found.at, Math.exp(va.zoom)), polar(1, -va.turn)), va.pan), floorA = by(mul(less(y, polar(mirrors.first, mirrors.angle)), polar(1, -mirrors.angle)), 1 / wide);
  // And the other one's, turned so that its cuts lie the same way. Where the eye has yet to come in the floor need not close round it, and then its tiles are not let
  // grow with how far off it is
  const reach = Math.log(found.long), beyond = reach - Math.log(meet), long = beyond > 0 ? Math.log(meet) + 0.3 * Math.tanh(beyond / 0.3) : reach, held = eyes.flat ? 0 : long;
  const steepB = [found.tight[0] - Math.log(unit) - held, found.tight[1] - quarter * QUARTER - found.turn];
  const f = by(mul(found.native, polar(1, -quarter * QUARTER)), 1 / unit), floorB = [f[0] - from / unit + 0.5 + plan.step, f[1]];
  if (eyes.flat) { floorA[0] -= plan.step; floorB[0] -= plan.step; }      // it is the room that looks the same two ribbons on, and not always the vortex
  const turn = steepA[1] + nearest(steepB[1] - steepA[1], TURN);
  const steep = settled <= 0 ? steepA : [lerp(steepA[0], steepB[0], settled), lerp(steepA[1], turn, settled)];
  const x = lerp(floorA[0], floorB[0], settled), along = plan.hold === undefined ? floorA[1] : lerp(floorA[1], plan.hold, settled);
  return { apart: floorA[0] - floorB[0], at: found.at, long: found.long, turn: found.turn, steep, open: plan.opens ? ease(0.93, 1, t) : ease(...plan.ribbons, t), fit: Math.exp(settled * Math.log(plan.fit)), floorA: [x, along], floorB: [x, floorB[1]] };
}

const SLOPE = [0.8345338990989534, -0.8343304644753774], HOME = [Math.PI / 4, Math.PI / 4], NOME = 0.0432139;
const csin = (z) => [Math.sin(z[0]) * Math.cosh(z[1]), Math.cos(z[0]) * Math.sinh(z[1])], ccos = (z) => [Math.cos(z[0]) * Math.cosh(z[1]), -Math.sin(z[0]) * Math.sinh(z[1])];
/** The same map as `eyed` in folds.glsl, and its slope. */
function eyed(z) {
  z = z.map((v) => v - Math.floor(v / Math.PI + 0.5) * Math.PI);
  const a = less(csin(z), by(csin(by(z, 3)), NOME * NOME)), b = add([1, 0], by(ccos(by(z, 2)), 2 * NOME));
  return [div(a, b), add(div(less(ccos(z), by(ccos(by(z, 3)), 3 * NOME * NOME)), a), div(by(csin(by(z, 2)), 4 * NOME), b))];
}
/** G and its slope at x: see eyeFloor in eyes.glsl. */
function mapped(fam, x) {
  const one = [1, 0];
  if (Math.hypot(...x) < 1e-3) { const bend = by(x, fam === F.INSIDEOUT ? -1 : fam === F.TWINS || fam === F.EYEROWS ? 0 : -0.5); return [mul(x, add(one, bend)), add(one, by(bend, 2))]; }
  if (fam === F.TWINS) { const u = add(one, x), v = less(one, x); return [by(logOf(div(u, v)), 0.5), div(one, mul(u, v))]; }
  if (fam === F.EYEROWS) { const [z, slope] = eyed(add(HOME, x)); return [div(logOf(div(z, eyed(HOME)[0])), SLOPE), div(slope, SLOPE)]; }
  const u = add(one, x);
  return fam === F.INSIDEOUT ? [div(x, u), div(one, mul(u, u))] : [logOf(u), div(one, u)];
}
/** The same for an eye that opens: asinh. */
function opened(x) {
  if (x[0] < 0) { const [g, slope] = opened(by(x, -1)); return [by(g, -1), slope]; }
  if (Math.hypot(...x) < 1e-3) return [x, [1, 0]];
  const [size, turn] = logOf(add([1, 0], mul(x, x))), root = polar(Math.exp(size / 2), turn / 2);
  return [logOf(add(x, root)), div([1, 0], root)];
}
/** How wide the spiral's ribbons are, so many openings from the middle. */
const tapered = (all, out) => lerp(ease(...TAPER, Math.log(Math.max(out, 1e-9))), 1, all);
/** A point of the screen on the floor, against where that is held, how large a step is there, and how far out it is. */
function onFloor({ b, opens }, { at, long, turn, steep }, p) {
  const M = polar(Math.exp(steep[0]), steep[1]), x = mul(less(p, at), polar(1 / long, -turn)), [g, slope] = opens ? opened(x) : mapped(b.fam, x);
  return [mul(mul(M, polar(long, turn)), g), Math.max(1e-9, Math.hypot(...M) * Math.hypot(...slope)), Math.hypot(...x)];
}

const FAR = 20;                                             // farther than this, and the map is told by its first few terms: see eyes.glsl

const curl = {
  kind: 'curl', stages: [33, 35],
  // Eyes that stand all round only come in, and never leave: for that the camera would have to go in on the empty middle between them, where there is nothing to fall into. They are left by a dive instead
  fits: (a, b) => a.fam === F.ROOM && EYES[b.fam] !== undefined && (a.n < b.n || !EYES[b.fam](b).size),
  // Close to one of several eyes, all the others are out of sight. So there the camera keeps from diving into one
  wish: (a, b, way) => { const near = EYES[b.fam](b).size ? { spot: {}, by: 0.5 } : 'free'; return way > 0 ? { from: 'free', to: near } : { from: near, to: 'free' }; },
  plan: inSteps('curl'),
  frame: (moment) => drawn(moment, 33, 'curl'),
};

/** How many seconds the change between two scenes takes. Some need more than others for not going too fast. */
const lasts = (a, b) => { const { change, end } = spanOf(Math.min(a.n, b.n)); return end - change; };
const open = {
  kind: 'open', stages: [31, 31],
  fits: (a, b) => a.fam === F.ROOM && b.fam === F.SPIRAL && (a.four || a.across) && lasts(a, b) > 98,
  wish: (a, b, way) => (way > 0 ? { from: 'free', to: { spot: {}, by: 0.5 } } : { from: { spot: {}, by: 0.5 }, to: 'free' }),
  plan: inSteps('open'),
  frame: (moment) => drawn(moment, 31, 'open'),
};

const bend = {
  kind: 'bend', stages: [30, 30],
  fits: (a, b) => a.fam === F.ROOM && b.fam === F.VORTEX,
  wish: () => ({ from: 'free', to: 'free' }),
  plan: inSteps('bend'),
  frame: (moment) => drawn(moment, 30, 'bend'),
};

function drawn({ a, b, share, seconds, corner }, stage, kind) {
  drawnFor = corner;
  const plan = planOf(a, b, corner, kind), t = pathAt(plan, share), now = floorsOf(plan, t, { va: viewOf(a.n, seconds), vb: viewOf(b.n, seconds, plan.slip) });
  const { mirrors, wide, quarter, unit, from, again, eyes } = plan, far = now.long > FAR ? 1 : 0, M = polar(Math.exp(now.steep[0]), now.steep[1]), once = eyes.period.length ? 2 : 0;
  return { stage: plan.trade ? buildAt(plan.trade, t, stage) : stage, move: [
    ...polar(1 / now.long, -now.turn), ...now.at,
    ...(far ? M : mul(M, polar(now.long, now.turn))), far, now.fit,
    once ? nearest(now.floorA[0], 2) : now.floorA[0], now.floorA[1], once ? nearest(now.floorB[1], again / unit) : now.floorB[1], now.open,
    ...polar(1, mirrors.angle), wide, mirrors.first,
    ...[[1, 0], [0, 1], [-1, 0], [0, -1]][quarter], unit, from,
    ...(plan.trade ? tradeFor(plan.trade, t) : []),
  ] };
}

// ---------- wind ----------
// From one layout with an eye to another. A floor cannot be wound otherwise while its eye is on screen, or it would no longer meet itself there. So the first one's eye leaves, and what
// ran round it unrolls until it is flat. Then another one comes in, from wherever it likes, and winds it up
// again. The textures change places round the first or the second, while the floor is wound up.
const curled = (s) => s * s * (2 - s);                      // (coming to a rest where the floor is flat, as it bends another way afterwards)
function* winding(a, b, corner) {
  const n = Math.min(a.n, b.n), onward = a.n < b.n, { change, end } = spanOf(n), secondsAt = (t) => lerp(change, end, onward ? t : 1 - t), r = (salt) => rnd(n, 3000 + salt), near = 2, plan = { a, b, corner, kind: 'wind', step: 0 };
  // They change places round one of the two eyes: the one that leaves, or the one that comes. A rosette's tiles are no mirror images, so it has to be round its own.
  const host = a.fam === F.ROSETTE ? 0 : b.fam === F.ROSETTE ? 1 : r(24) < 0.5 ? 0 : 1, guest = 1 - host;
  const sides = [a, b].map((sc, i) => {
    const at = (s) => secondsAt(0.5 + (i ? 0.5 : -0.5) * s), slip = homeward(sc, viewOf(sc.n, at(0.8))), eyes = EYES[sc.fam](sc);
    const meet = corner + 0.1 + Math.max(...[0.3, 0.6, 0.8].map((s) => Math.hypot(...viewOf(sc.n, at(s), slip).middle))), goal = near / (near + meet);
    let shut = 0;
    while (curled(shut) < goal) shut += 1e-3;                // from here on its eye may be on screen
    return { sc, eyes, slip, meet, near, shut, roll: between(0.45, 1, r(20 + i)), view: viewOf(sc.n, at(0.5), slip) };
  });

  // Which way everything lies when it is flat, and which mirrors of either are cut along: such that both are about as large, and rows of eyes need not turn far
  const all = [], start = TURN * r(22);
  for (let i = 0; i < 24; i++) for (const qa of [0, 1, 2, 3]) for (const qb of [0, 1, 2, 3]) {
    if (qb % 2 === 0) yield;
    const lean = start + i * TURN / 24, picks = sides.map(({ eyes, view, meet, roll }, k) => eyes.cuts[[qa, qb][k] % 2].map((cut) => {
      const quarter = [qa, qb][k], way = eyes.turnTo(view, lean + quarter * QUARTER), seen = eyes.floor(view, { far: meet, way: 0, meet, roll });
      return { ...cut, quarter, way, size: seen.tight[0] - Math.log(cut.unit) - Math.log(Math.min(seen.long, meet)), far: eyes.size ? 0.7 * Math.abs(nearest(way, TURN)) : 0 };
    }));
    for (const x of picks[0]) for (const y of picks[1]) for (const twice of [1, 2]) {
      // round that eye the other one's tiles have to fit a turn, too, as the room's do for `curl`
      const cuts = [x, y], own = cuts[host], its = { ...cuts[guest], unit: cuts[guest].unit * twice, size: cuts[guest].size - Math.log(twice) }, { period, size } = sides[host].eyes;
      const [across, along] = (period.length ? mul(period[0], polar(1 / own.unit, -own.quarter * QUARTER)) : [0, 0]).map((v) => (Math.abs(v) < 1e-6 ? 0 : Math.abs(v)));
      if (Math.round(across) % 2 && twice < 2) continue;
      const turns = size === 1.11 ? common(Math.round(across), Math.round(along)) : along, ideal = turns * its.unit / its.again;
      its.fit = turns ? Math.max(1, Math.round(ideal)) / ideal : 1;
      cuts[guest] = its;
      all.push({ lean, cuts, size: (own.size + its.size) / 2, off: Math.abs(own.size - its.size) + x.far + y.far + 3 * Math.abs(Math.log(its.fit)) });
    }
  }
  const best = Math.min(...all.map((c) => c.off)), { lean, cuts, size } = pick(all.filter((c) => c.off < best + 0.3), r(23));
  sides.forEach((side, k) => Object.assign(side, cuts[k]));
  Object.assign(plan, { sides, host, guest, flat: [size, lean] });
  const seenAt = () => sides.map(({ view }) => view), liveAt = (t) => sides.map(({ sc, slip }) => viewOf(sc.n, secondsAt(t), slip));
  plan.step = 2 * Math.round(windsOf(plan, 0.5, seenAt()).apart / 2);
  // round the eye the guest goes along with its host's floor
  const beside = windsOf(plan, 0.5 + (host ? 0.25 : -0.25) * sides[host].shut, seenAt()).floors;
  plan.hold = beside[guest][1] - beside[host][1];

  // paced as the others are
  const points = [[0, 0]], speeds = [];
  for (let k = 0; k < 12; k++) for (const out of [0.55, 1]) points.push(polar(out * corner, k * TURN / 12));
  // while its eye is on screen, or, as several come from all round, soon will be
  const half = (sides[host].eyes.size ? 0.35 : 0.5) * sides[host].shut;
  const at = (t) => windsOf(plan, t, liveAt(t)), sizeAt = (now, p) => onFloor({ b: now.of }, now, p)[1];
  plan.trade = tradeOf(n, r, sides[host], host ? 0.5 + half : 0.05, host ? 0.95 : 0.5 - half, [a, b]);
  yield* runs(plan.trade, at, sizeAt, corner);
  for (let i = 0; i <= STEPS; i++) {
    const t = Math.min(1 - 1e-4, Math.max(1e-4, i / STEPS)), h = 1e-5, x = windsOf(plan, t - h, liveAt(t - h)), y = windsOf(plan, t + h, liveAt(t + h));
    let sum = 0;
    for (const p of points) {
      const [u, slope] = onFloor({ b: x.of }, x, p), [v] = onFloor({ b: y.of }, y, p), moved = [0, 1].map((k) => Math.hypot(...add(less(y.floors[k], x.floors[k]), [v[0] - u[0], v[1] * y.fits[k] - u[1] * x.fits[k]])) / slope / (2 * h)), open = openAt(plan.trade, frontAt(plan.trade, t), slope);
      if (Math.max(...moved) * h > 0.2 / slope) continue;      // (where one turn round an eye ends and the next begins)
      sum += (1 - open) * moved[0] ** 6 + open * moved[1] ** 6;
    }
    speeds.push((sum / points.length) ** (1 / 6));
    if (i % 2) yield;
  }
  // Where the floor is flat there is little to pace by, and it must not rush through. There it slows down
  const least = 0.6 * speeds.reduce((sum, v) => sum + v, 0) / speeds.length;
  paced(plan, speeds.map((v) => Math.hypot(v, least)));
  return plan;
}

/** Where both floors are at t of the way, as floorsOf has it. The map is that of the one whose eye is the nearer. */
function windsOf(plan, t, views) {
  const { sides, flat } = plan, now = t < 0.5 ? 0 : 1, side = sides[now], s = Math.abs(2 * t - 1);
  const { eyes, near, meet, roll, shut } = side, round = curled(s), settled = ease(0, shut, s);
  const seen = sides.map((it, k) => it.eyes.floor(views[k], { far: k !== now ? Infinity : near * (1 - round) / Math.max(round, 1e-7), way: it.eyes.size && k === now ? it.way * (1 - ease(shut, 1, s)) : it.way, meet: it.meet, roll: it.roll }));
  const found = seen[now], reach = Math.log(found.long), beyond = reach - Math.log(meet), long = beyond > 0 ? Math.log(meet) + 0.3 * Math.tanh(beyond / 0.3) : reach;
  const own = [found.tight[0] - Math.log(side.unit) - long, found.tight[1] - side.quarter * QUARTER - found.turn], steep = [lerp(flat[0], own[0], settled), flat[1] + settled * nearest(own[1] - flat[1], TURN)], M = polar(Math.exp(steep[0]), steep[1]);
  const floors = sides.map(({ quarter, unit, from }, k) => {
    const f = by(mul(seen[k].native, polar(1, -quarter * QUARTER)), 1 / unit), there = k === now ? f : add(f, mul(M, less(found.at, seen[k].at)));      // the other is as if it had no eye at all
    return [there[0] - from / unit + (k ? 0.5 + plan.step : 0), there[1]];
  });
  const close = now === plan.host ? settled : 0;
  if (plan.hold !== undefined) floors[plan.guest][1] = lerp(floors[plan.guest][1], floors[plan.host][1] + plan.hold, close);
  const fits = [1, 1];
  fits[plan.guest] = Math.exp(close * Math.log(sides[plan.guest].fit));
  const shift = ease(0.5 - 0.5 * sides[0].shut, 0.5 + 0.5 * sides[1].shut, t), x = lerp(floors[0][0], floors[1][0], shift);
  return { apart: floors[0][0] - floors[1][0], of: side.sc, now, at: found.at, long: found.long, turn: found.turn, steep, fits, floors: floors.map((f) => [x, f[1]]) };
}

const NEAR = { spot: {}, by: 0.5 }, askFor = (sc) => (EYES[sc.fam](sc).size ? NEAR : 'free');
const wind = {
  kind: 'wind', stages: [36, 38],
  fits: (a, b) => a.fam !== b.fam && EYES[a.fam] !== undefined && EYES[b.fam] !== undefined && lasts(a, b) > (a.fam === F.EYEROWS || b.fam === F.EYEROWS ? 100 : 92),
  wish: (a, b) => ({ from: askFor(a), to: askFor(b) }),
  plan: inSteps('wind'),
  frame({ a, b, share, seconds, corner }) {
    drawnFor = corner;
    const plan = planOf(a, b, corner, 'wind'), t = pathAt(plan, share), now = windsOf(plan, t, plan.sides.map(({ sc, slip }) => viewOf(sc.n, seconds, slip)));
    const far = now.long > FAR ? 1 : 0, M = polar(Math.exp(now.steep[0]), now.steep[1]), cuts = plan.sides.map(({ unit, from, quarter }) => [unit, from, ...[[1, 0], [0, 1], [-1, 0], [0, -1]][quarter]]);
    const [first, second] = plan.sides, whole = first.eyes.period.length && second.eyes.period.length;
    return { stage: buildAt(plan.trade, t, 36), move: [
      ...polar(1 / now.long, -now.turn), ...now.at,
      ...(far ? M : mul(M, polar(now.long, now.turn))), far, now.now,
      whole ? nearest(now.floors[0][0], 2) : now.floors[0][0], ...now.floors.map(([, y], k) => (plan.sides[k].again ? nearest(y, plan.sides[k].again / plan.sides[k].unit) : y)), 0,
      ...cuts[0], ...cuts[1], ...tradeFor(plan.trade, t), ...now.fits,
    ] };
  },
};

export const CHANGES = [curl, open, bend, wind];
/** For looking into it: see checks. */
export const curlPlan = planOf, windPlan = (a, b, corner) => planOf(a, b, corner, 'wind'), whereIs = pathAt, floorOfCurl = floorsOf, floorOfWind = windsOf, seenOf = viewOf, sizeOn = onFloor, openIn = openAt;
