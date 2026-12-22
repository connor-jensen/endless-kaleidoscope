// Discs, balls and bands: stages 20 to 29. What goes in here is at the top of index.js.
//
// ---------- one triangle in a space that bends ----------
// The disc, the band, the quilt, the ball, the plain room and the swelling cloth are all one thing: a triangle with a mirror along each side. Only its three angles
// differ, and the space it lies in follows from them. Where they add up to less than half a turn space is hyperbolic, like the disc's; where they add up to more it is a
// ball; and just half a turn makes it flat. So as the angles run from those of one layout to those of the other, a disc's edge moves out for ever, space goes flat, and
// it may go on to close up into a ball. (A narrow room has four mirrors: the fourth comes in at the triangle's tip and cuts it off.)
//
// Half-way no whole number of tiles fits round a corner. But the picture is made by folding: along one mirror, then the next, over and over, until a point is in the
// triangle. Every fold leaves the picture whole, whatever the angles are, so all of them do. Where tiles are left over, one that is not whole yet stands opposite the
// place the folding began: a window that opens or closes along a line, while the others move round to make room. Nothing is ever stretched.
//
// The band and the quilt are that same picture seen through a map that keeps shapes: h -> tanh(m h) / m unrolls a disc into a strip, a little for a small m and wholly
// for m = 1, and the quilt's does the same for a floor of patches. As space goes flat both maps turn into no map at all.
//
// The texture changes tile by tile, from one of the triangle's corners or its sides on, while the tiles turn and grow: see round_ in round.glsl.
//
// ---------- numbers ----------
// k is how space bends: below 0 the edge of the disc is 1 / sqrt(-k) out, above 0 the ball's radius is 1 / sqrt(k). A move of such a space is held as [a, b], two complex
// numbers, and takes z to (a z + b) / (a* - k b* z). (* turns the sign of the second part.) Lengths are the layouts' own, as on screen at zoom 0.

import { FAMILY } from '../scenes.js';
import { RECIPE } from '../materials.js';
import { cameraAt, panOf } from '../camera.js';
import { spanOf } from '../timeline.js';
import { ease, glide, lerp } from '../math.js';
import { spline } from '../paths.js';
import { rnd } from '../random.js';

const mul = (p, q) => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]];
const conj = (p) => [p[0], -p[1]];
const times = (p, s) => [p[0] * s, p[1] * s];
const plus = (p, q) => [p[0] + q[0], p[1] + q[1]];
const over = (p, q) => times(mul(p, conj(q)), 1 / (q[0] * q[0] + q[1] * q[1]));
const at = (angle) => [Math.cos(angle), Math.sin(angle)];
const size = (p) => Math.hypot(p[0], p[1]);

/** Move q, then move p. */
const after = (k, [a, b], [c, d]) => [plus(mul(a, c), times(mul(b, conj(d)), -k)), plus(mul(a, d), mul(b, conj(c)))];
const back = ([a, b]) => [conj(a), times(b, -1)];
const moved = (k, [a, b], z) => over(plus(mul(a, z), b), plus(conj(a), times(mul(conj(b), z), -k)));
const evened = (k, [a, b]) => { const s = 1 / Math.sqrt(a[0] * a[0] + a[1] * a[1] + k * (b[0] * b[0] + b[1] * b[1])); return [times(a, s), times(b, s)]; };
/** Seen in a mirror along the x axis, before and after. */
const mirrored = ([a, b]) => [conj(a), conj(b)];

/** How many times smaller the disc in a patch of the quilt is drawn, in the middle: four sides, and three. */
const PRESSED = [1.8542305, 3.0599081];
const HOME = [[1, 0], [0, 0]];
/** How far out in a disc the middle of the screen may be while it turns into something flat, against the disc's edge. */
const NEAR = 0.35;

// ---------- what each layout is made of ----------
const pieces = new WeakMap();
/**
 * The tile of scene sc, in its own numbers, where its texture is: k, its corners and the angle at each (four of them for a narrow room), and `unit`, how many of the
 * layout's lengths one of its texture's is. band, quilt: 1 where it is seen through that map
 */
function pieceOf(sc) {
  let p = pieces.get(sc);
  if (p) return p;
  const F = FAMILY, hyperbolic = (al, HR, R, more) => {
    const HD = Math.sqrt(1 + HR * HR), dc = HD * Math.cos(al), ext = dc - Math.sqrt(dc * dc - 1);
    return { k: -1 / (R * R), unit: R, corners: [[0, 0], [(HD - HR) * R, 0], times(at(al), ext * R)], angles: [al, Math.PI / 2, Math.acos(Math.min(1, Math.sqrt(1 + 1 / (HR * HR)) * Math.sin(al)))], ...more };
  };
  const room = (L, narrow, four, across) => {
    const flat = { k: 0, unit: 1 }, tall = Math.SQRT2 * L, x = L / 2, y = narrow * L / 2;
    if (!four) return across ? { ...flat, corners: [[0, 0], [tall * 2 / 3, 0], [tall / 6, tall * 0.28867513]], angles: [Math.PI / 3, Math.PI / 6, Math.PI / 2] }
      : { ...flat, corners: [0, 1, 2].map((i) => times(at(i * 2 * Math.PI / 3), tall * 2 / 3)), angles: [1, 1, 1].map((a) => a * Math.PI / 3) };
    if (across && narrow > 0.999) return { ...flat, corners: [[0, 0], [x, 0], [x, x]], angles: [Math.PI / 4, Math.PI / 2, Math.PI / 4] };
    return { ...flat, corners: across ? [[0, 0], [x, 0], [x, y], [0, y]] : [[-x, -y], [x, -y], [x, y], [-x, y]], angles: [1, 1, 1, 1].map((a) => a * Math.PI / 2) };
  };
  switch (sc.fam) {
    case F.DISC: p = hyperbolic(sc.al, sc.HR, sc.R1); break;
    case F.BAND: p = hyperbolic(sc.band.al, sc.band.HR, sc.R1 * 4 / Math.PI, { band: 1 }); break;
    case F.QUILT: p = hyperbolic(Math.PI / sc.sides, 0.5 * (1 / sc.open - sc.open), sc.R1 / PRESSED[sc.four ? 0 : 1], { quilt: 1 }); break;
    case F.SPHERE: p = { k: 1 / (sc.R1 * sc.R1), unit: sc.R1, corners: sc.ball.corners.map((c) => [c[0] / (1 + c[2]) * sc.R1, c[1] / (1 + c[2]) * sc.R1]), angles: sc.ball.mirrors.map((m, i, all) => { const o = all[(i + 1) % 3]; return Math.acos(-(m[0] * o[0] + m[1] * o[1] + m[2] * o[2])); }) }; break;
    case F.ROOM: p = room(sc.L1, sc.narrow, sc.four, sc.across); break;
    case F.LIMIT: { const S = sc.narrow * sc.L1 / 4; p = { k: 0, unit: 1, corners: [[0, 0], [S, 0], [S / 2, S / 2]], angles: [Math.PI / 4, Math.PI / 4, Math.PI / 2], side: S }; break; }      // one of its largest, once they lie in rows that are all alike
    case F.SWELL: p = room(sc.L1 / sc.tiles, 1, sc.four, true); break;
  }
  pieces.set(sc, p);
  return p;
}

/** Ways to lay the tile with one corner in the middle and the next along the x axis: { in: the move there, turned: whether it is mirrored after that, angles there, at the corner on the x axis and at the other, c, tip }. */
function laid({ k, corners, angles }) {
  const n = corners.length, ways = [];
  for (let i = 0; i < n; i++) for (const step of [1, n - 1]) {
    const first = [[1, 0], times(corners[i], -1)], x = moved(k, first, corners[(i + step) % n]), turn = evened(k, after(k, [at(-Math.atan2(x[1], x[0]) / 2), [0, 0]], first));
    const y = moved(k, turn, corners[(i + n - step) % n]), r = size(x), angle = n > 3 ? [Math.PI / 2, Math.PI / 2, 0] : [angles[i], angles[(i + step) % n], angles[(i + n - step) % n]];
    // c: how far off the third mirror is, twice over (in a flat space), and likewise as a sine in one that bends
    ways.push({ in: turn, turned: y[1] < 0, angle, c: 2 * r / (1 + k * r * r) * Math.sin(angle[1]), tip: n > 3 ? 1 / size(y) : 0, corner: i, next: (i + step) % n });
  }
  return ways;
}

// ---------- where each layout is ----------
/** The point nearest to p that looks just like the middle of the first cell, on the floor of a room of this size, so that numbers stay small. single: any cell will do that lies the same way round. */
function alike(p, L, narrow, four, single) {
  if (four) { const w = single ? L : 2 * L, h = w * narrow; return [Math.round(p[0] / w) * w, Math.round(p[1] / h) * h]; }
  // they stand in columns `wide` apart, `high` from one to the next, and every second column is half a step further up
  const wide = Math.SQRT2 * L, high = wide * (single ? 2 / Math.sqrt(3) : 2 * Math.sqrt(3)), i = Math.round(p[0] / wide);
  let best = null;
  for (const j of [i - 1, i, i + 1]) {
    const odd = Math.abs(j % 2) / 2, y = (Math.round(p[1] / high - odd) + odd) * high, x = j * wide, far = Math.hypot(p[0] - x, p[1] - y);
    if (!best || far < best.far) best = { far, at: [x, y] };
  }
  return best.at;
}

/** Scene sc's own view at a moment: the camera, and the move its layout has made by itself, from the middle of its map to the tile where its texture is. */
function viewOf(sc, seconds) {
  const v = cameraAt(sc.n, seconds), F = FAMILY, { unit } = pieceOf(sc), pan = panOf(v);
  let own = HOME;
  if (sc.fam === F.DISC && v.glide) own = [v.glide[0], times(v.glide[1], unit)];
  if (sc.fam === F.BAND) own = [[1, 0], [0, 0]];            // see fixed(): a strip slides so far that its whole steps have to be taken away first
  if (sc.fam === F.SPHERE) own = [[v.ball[3], v.ball[2]], times([v.ball[1], -v.ball[0]], unit)];
  // the limit's eyes go off to two sides, and a quarter turn, which it looks the same after, makes those the other two
  if (sc.fam === F.LIMIT && sc.way === 2 && rnd(sc.n, 3040) < 0.5) return { pan: [-pan[1], pan[0]], zoom: v.zoom, turn: v.turn - Math.PI / 2, flow: v.flow, own };
  return { pan, zoom: v.zoom, turn: v.turn, flow: v.flow, own };
}

/** What stays the same for a layer all through a change: which of all its like tiles is the one to go by, and which cell of its floor. */
function fixed(sc, seconds, until) {
  const v = viewOf(sc, seconds), F = FAMILY, piece = pieceOf(sc), hold = { cell: [0, 0], flow: 0, odd: 0 };
  if (sc.fam === F.ROOM) hold.cell = alike(v.pan, sc.L1, sc.narrow, sc.four, false);
  if (sc.fam === F.QUILT) hold.cell = alike(v.pan, sc.R1 * (sc.four ? 1 : 0.61237244), 1, sc.four, false);
  if (sc.fam === F.SWELL) { hold.cell = alike(v.pan, sc.L1, 1, sc.four, true); hold.odd = sc.four ? Math.abs(Math.round(hold.cell[0] / sc.L1) + Math.round(hold.cell[1] / sc.L1)) % 2 : 0; }
  if (sc.fam === F.LIMIT) {                                 // (and its cells are mirror images of each other)
    hold.cell = alike(v.pan, sc.L1, sc.narrow, true, true);
    hold.signs = [hold.cell[0] / sc.L1, hold.cell[1] / (sc.L1 * sc.narrow)].map((n) => (Math.abs(Math.round(n)) % 2 ? -1 : 1));
  }
  if (sc.fam === F.LIMIT && sc.way === 2) {                 // goes by the nearest wall between two rows of eyes, and by the whole step of its flow that is nearest once its sides are straight
    const across = Math.round(v.pan[0] / sc.L1), up = Math.round(v.pan[1] / sc.L1 - 0.5);
    hold.cell = [across * sc.L1, (up + 0.5) * sc.L1];
    hold.signs = [across, up + 1].map((n) => (Math.abs(n) % 2 ? -1 : 1));
    hold.flow = Math.round(viewOf(sc, lerp(seconds, until, STRAIGHT)).flow);
  }
  if (sc.fam === F.BAND) hold.flow = 2 * sc.band.step * Math.round((v.flow + sc.band.anchor[0]) / (2 * sc.band.step));
  if (sc.fam === F.QUILT) hold.flow = 2 * Math.PI / sc.sides * Math.round(v.flow * sc.sides / (2 * Math.PI));
  hold.piece = piece;
  return hold;
}

/** The same view, from that cell. */
function held(sc, hold, seconds) {
  const v = viewOf(sc, seconds), F = FAMILY, { unit } = hold.piece;
  if (sc.fam === F.BAND) {
    const s = Math.PI / 4 * (sc.band.anchor[0] + v.flow - hold.flow), tilt = at(sc.band.tilt / 2);
    v.own = [times(tilt, Math.cosh(s)), times(tilt, Math.sinh(s) * unit)];
  }
  if (sc.fam === F.QUILT) v.own = [at(-(v.flow - hold.flow) / 2), [0, 0]];
  v.pan = [v.pan[0] - hold.cell[0], v.pan[1] - hold.cell[1]];
  if (hold.middle) { v.pan = plus(v.pan, times(hold.middle, -1)); v.own = [[1, 0], hold.middle]; }
  return v;
}

// ---------- all of it, part of the way ----------
/** The third mirror, and how space bends, for a triangle with these angles whose third mirror is c off. */
function bend([al, be, ga], c) {
  const x = -(Math.cos(ga) + Math.cos(al) * Math.cos(be)) / Math.sin(al), y = -Math.cos(be);
  return { third: [x, y], k: (1 - x * x - y * y) / (c * c) };
}

/** How far each part of the shape has come when the whole is s of the way: some start a little sooner than others, and some end later. */
const part = (plan, i, s) => { const [from, to] = plan.windows[i]; return ease(from, to, s); };

// ---------- the limit ----------
// Its tiles get smaller towards the walls, so before it can be one triangle it has to come to lie in rows that are all alike. New rows of the largest tiles come out
// of the middle of each cell, along the lines where its halves (or quarters) meet, and push the others and the walls outwards until only new ones show. Its sides are
// straightened first: a half cut off by a mirror fits the other half only if it is the same in it.
// Where they shrink towards the middle instead, it is the walls that new rows come out of, and only the ones above and below: they push the eyes away, row by row, while the
// walls to the left and right stay, which are mirrors of the new floor too. For that the endless flow has to come to rest on a whole step while the sides are straightened.
/** Until when that goes on, and by when the sides are straight. */
const ROWS = 0.45, STRAIGHT = 0.14;
/** The limit at s: half a cell's height, against what it is at rest, how much of the bend is left, and from the triangle's plane to the cell. null once it is a floor like any other. */
function rowsAt(plan, s, corner, flow) {
  const { a: sc, A } = plan;
  if (sc.fam !== FAMILY.LIMIT || s >= ROWS) return null;
  const across = 2 / (sc.L1 * sc.narrow), last = Math.max(2, Math.ceil(2 * ((1.03 * corner * plan.seen.wide + plan.seen.off) * across + 1.05)) / 2);
  // how far the walls of an eye are from it, in the numbers its tiles go by
  const still = 1 - ease(0, STRAIGHT, s), eye = sc.way === 2 ? 2 ** ((A.hold.flow - flow) * still) : 0;
  // (it ends on a whole row, as then the lines where the halves meet are mirrors of the floor itself. The last bit past the screen's corner may be of either kind)
  return { half: (eye || 1) + (last - 1) * ease(STRAIGHT, ROWS, s), last, bent: still, eye, across, home: back(A.to), signs: A.hold.signs, ends: eye || (sc.way === 1 ? 1 / sc.narrow : 0) };
}

/** The shape at s, and the view that goes with it. a, b: the views of both, as held() gives them. */
function shapeAt(plan, s, a, b, corner = 2.1) {
  const { A, B } = plan, angle = [0, 1, 2].map((i) => lerp(A.way.angle[i], B.way.angle[i], part(plan, i, s))), c = Math.exp(lerp(Math.log(A.way.c), Math.log(B.way.c), part(plan, 3, s)));
  const { third, k } = bend(angle, c), way = at(angle[0]);
  const lead = third[0] * way[0] + third[1] * way[1], tip = (Math.sin(angle[2]) - lead) / c;      // 1 over how far out the tip is
  const cut = lerp(A.way.tip, B.way.tip, part(plan, 3, s)), r = 1 / (tip + cut);
  const both = [a, b].map((v, i) => after([A, B][i].piece.k, [A, B][i].to, v.own));
  const t = part(plan, 4, s), mix = (p, q) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
  // Turned and moved evenly. On a ball there is no telling how far round it lies, so there the numbers themselves go from the one to the other
  const between = ([p, q], [u, v]) => {
    if (plan.ball) return [mix(p, times(u, plan.sign)), mix(q, times(v, plan.sign))];
    const on = times(mul(u, conj(p)), plan.sign), half = at(Math.atan2(p[1], p[0]) + t * Math.atan2(on[1], on[0]));
    return [half, mul(half, mix(over(q, p), over(v, u)))];
  };
  const u = part(plan, 5, s), share = (x, y) => lerp(x ?? 0, y ?? 0, u);
  const pan = mix(a.pan, b.pan);
  let cell = null;                                          // the swelling cloth's own floor: all its balls but the one in the middle move away
  for (const [i, X] of [A, B].entries()) if ([plan.a, plan.b][i].fam === FAMILY.SWELL) {
    const sc = [plan.a, plan.b][i], { L1, four } = sc, gone = ease(0, 1, i ? 1 - s : s), { middle } = X.hold, far = (1.1 * corner + size(plus(pan, middle))) / 0.4714;
    cell = { four, size: L1 * Math.exp(Math.log(Math.max(1, far / L1)) * gone), off: times(middle, 1 - gone), reach: sc.rim * sc.L1, deep: 0.96 * sc.swell * (1 - ease(0, 0.8, i ? 1 - s : s)) };      // (off: from the point that space bends round to the middle of the cell)
  }
  const zoom = lerp(a.zoom, b.zoom, t);
  return {
    rows: rowsAt(plan, s, corner, a.flow),
    angle, c, third, k, way, four: plan.four, cell, pan,
    c4: cut > 1e-7 ? 2 * r / (1 + k * r * r) : 0,
    zoom, turn: lerp(a.turn, b.turn + plan.round, t),
    move: between(both[0], both[1]),
    band: share(A.piece.band ?? 0, B.piece.band ?? 0), quilt: share(A.piece.quilt ?? 0, B.piece.quilt ?? 0),
  };
}

/** How far in from its sides the triangle goes, on the scale that the shader measures in. */
function inside({ third, c, k, way, c4 }) {
  const far = (z) => { const w = 1 - k * (z[0] * z[0] + z[1] * z[1]), d4 = c4 ? c4 * w - 2 * Math.sqrt(1 - k * c4 * c4) * (z[0] * way[0] + z[1] * way[1]) : 1e9;
    return Math.min(2 * z[1], 2 * (z[0] * way[1] - z[1] * way[0]), 2 * (third[0] * z[0] + third[1] * z[1]) + c * w, d4) / (2 - w); };
  const half = at(Math.atan2(way[1], way[0]) / 2);
  let lo = 0, hi = c;                                       // along the line between the first two, it is farthest in where the third is as near
  for (let i = 0; i < 40; i++) { const a = lo + (hi - lo) * 0.382, b = lo + (hi - lo) * 0.618; if (far(times(half, a)) < far(times(half, b))) lo = a; else hi = b; }
  return far(times(half, lo));
}

// ---------- how fast it moves ----------
/** The band's map, as in round.glsl: where a point is, and how much larger a small step gets. */
function unrolledAt(y, { k, band }) {
  const m = band * Math.sqrt(Math.abs(k));
  if (m < 1e-4) return { z: y, grown: 1 };
  const a = 2 * m * y[0], b = 2 * m * y[1], wide = k < 0 ? Math.cosh(a) + Math.cos(b) : Math.cos(a) + Math.cosh(b), w = 1 / Math.max(1e-9, wide);
  return { z: k < 0 ? [Math.sinh(a) * w / m, Math.sin(b) * w / m] : [Math.sin(a) * w / m, Math.sinh(b) * w / m], grown: 2 * w };
}
const csin = ([x, y]) => [Math.sin(x) * Math.cosh(y), Math.cos(x) * Math.sinh(y)], ccos = ([x, y]) => [Math.cos(x) * Math.cosh(y), -Math.sin(x) * Math.sinh(y)];
/** From a patch of the quilt whose sides are 1 long to a disc of radius 1: see pressed() in folds.glsl. */
function pressed(z, four) {
  if (four) {
    const NOME = 0.0432139, e = mul(z, [Math.PI / 2, Math.PI / 2]);
    return times(mul(over(plus(csin(e), times(csin(times(e, 3)), -NOME * NOME)), plus([1, 0], times(ccos(times(e, 2)), 2 * NOME))), [1, -1]), 0.6448335);
  }
  const thrice = (u) => plus(csin(u), plus(times(csin(times(u, 3)), 0.00433342051), times(csin(times(u, 5)), -8.13753e-8))), u = [Math.PI * z[1], -Math.PI * z[0]];
  return times(mul(at(4.1887902 * z[1]), over(thrice(u), thrice([u[0], u[1] - 1.81379936]))), 3.35080146 * Math.exp(4.1887902 * z[0]));
}
/** Folds z into the middle one of a floor of squares or triangles, whose sides are `off` from its middle. word: as below. */
function floored(z, four, off, word, making) {
  const sides = four ? 4 : 3, facing = (i) => at((four ? 0 : Math.PI / 3) + i * 2 * Math.PI / sides);
  const meet = (i) => { const f = facing(i), d = z[0] * f[0] + z[1] * f[1] - off; z = [z[0] - 2 * d * f[0], z[1] - 2 * d * f[1]]; };
  if (!making) for (const i of word) meet(i); else {
    for (let round = 0, still = false; round < 20 && !still; round++) { still = true; for (let i = 0; i < sides; i++) { const f = facing(i); if (z[0] * f[0] + z[1] * f[1] > off + 1e-9) { meet(i); word.push(i); still = false; } } }
  }
  return z;
}
/** The quilt's map, likewise. Its patches are mirror images of each other, so a point is folded into the middle one first, and in every other one it comes out beyond the disc's edge. */
function quiltedAt(y, { k, quilt, four }, word, making) {
  const steep = PRESSED[four ? 0 : 1], wide = quilt * Math.sqrt(Math.abs(k)), n = wide / steep;
  if (n < 1e-3) return { z: y, grown: 1 };
  const z = floored(times(y, n), four, four ? 0.5 : 0.28867513, word.patch, making);
  const map = (q) => { const w = pressed(q, four); return times(w, word.patch.length % 2 ? 1 / (wide * Math.max(1e-12, w[0] * w[0] + w[1] * w[1])) : 1 / wide); };
  const found = map(z), beside = map([z[0] + 1e-6, z[1]]);
  return { z: found, grown: n * Math.hypot(found[0] - beside[0], found[1] - beside[1]) * 1e6 };
}
/** The cloth's own floor and balls: z in the cell in the middle, and how much larger a small step becomes. On top of a ball everything is up to three times larger than it is below, and as much faster. */
function clothed(y, { cell }, word, making) {
  if (!cell) return { z: y, grown: 1 };
  const { off, four, size: wide, reach, deep } = cell, d = floored(plus(y, off), four, wide * (four ? 0.5 : 0.47140452), word.cell, making), t = size(d) / reach, up = t < 1 ? deep * (1 - t * t) : 0;
  return { z: plus(times(d, 1 - up), times(off, -1)), grown: t < 1 ? 1 - up + deep * t * t : 1 };
}
/** Follows a point of the screen into the triangle. `word` is the list of mirrors it met: given one it goes by that, and else it makes it. */
function folded(shape, p, word, making) {
  const { third, c, k, way, c4, move, pan, zoom, turn } = shape, w = Math.exp(zoom), y = plus(times(mul(p, at(-turn)), w), pan), cloth = clothed(y, shape, word, making), strip = unrolledAt(cloth.z, shape), patch = quiltedAt(strip.z, shape, word, making), first = patch.z, grown = cloth.grown * strip.grown * patch.grown;
  const edge = 1 + k * (first[0] ** 2 + first[1] ** 2);
  let z = moved(k, move, edge < 0 ? times(first, 1 / (1 - edge)) : first), step = 0;
  if (shape.rows) {                                         // in the limit: how far along its row it is, and how far from the wall
    const { half, across, home, signs, ends, eye } = shape.rows, high = 2 * half, wide = 2 * (ends || half), q = times(moved(0, home, z), across * (eye || 1)), cell = making ? (word.cell = [Math.round(q[0] / wide), eye ? Math.floor(q[1] / high) : Math.round(q[1] / high)]) : word.cell;
    if (eye) return { z: times([q[0] - cell[0] * wide, q[1] - (cell[1] + 0.5) * high], 1 / across), grown: w * grown * eye, whole: true };      // from the eye that it goes with
    const x = q[0] - cell[0] * wide, u = q[1] - cell[1] * high;
    if (making) word.upright = ends > 0 || Math.abs(u) >= Math.abs(x);
    return { z: times(word.upright ? [x, half - Math.abs(u)] : [u, half - Math.abs(x)], 1 / across), grown: w * grown, whole: signs !== null };
  }
  const fourth = times(way, -Math.sqrt(Math.max(0, 1 - k * c4 * c4)));
  const meet = [
    () => { z = [z[0], -z[1]]; }, () => { const d = z[0] * way[1] - z[1] * way[0]; z = [z[0] - 2 * d * way[1], z[1] + 2 * d * way[0]]; },
    () => off(third, c), () => off(fourth, c4),
  ];
  const sine = (a, e) => 2 * (a[0] * z[0] + a[1] * z[1]) + e * (1 - k * (z[0] * z[0] + z[1] * z[1]));
  const off = (a, e) => { const d = sine(a, e); z = times([z[0] - d * a[0], z[1] - d * a[1]], 1 / (1 - d * k * e)); };
  if (!making) for (const i of word) meet[i](); else {
    for (; step < 40; step++) {
      const n = word.length;
      if (z[1] < 0) { meet[0](); word.push(0); }
      if (z[0] * way[1] - z[1] * way[0] < 0) { meet[1](); word.push(1); }
      if (sine(third, c) < 0) { meet[2](); word.push(2); }
      if (word.length === n && c4 && sine(fourth, c4) < 0) { meet[3](); word.push(3); }
      if (word.length === n) break;
    }
  }
  return { z, grown: w * grown * (1 + k * (z[0] ** 2 + z[1] ** 2)) / Math.max(1e-3, Math.abs(edge)), whole: 1 + k * (z[0] ** 2 + z[1] ** 2) > 0 };
}

const LOOKS = [];
for (let i = 0; i < 10; i++) for (let j = 0; j < 7; j++) LOOKS.push([(i + 0.5) * 0.32 - 1.6, (j + 0.5) * 2 / 7 - 1]);
const FEW = LOOKS.filter((_, i) => i % 6 === 0), MANY = [];
for (let i = 0; i < 16; i++) for (let j = 0; j < 10; j++) MANY.push([(i + 0.5) * 0.2 - 1.6, (j + 0.5) * 0.2 - 1]);

/** How many places the new texture should open in at once, at least, and into how many parts a tile's sides are cut for that at most. */
const OPENINGS = 8, MOST_PARTS = 5;
const GRID = [24, 15];
/** How many tiles there are on the screen, by how much of it the one takes up that a usual point lies in (so not counting how many crowd at a disc's rim). */
function tilesSeen(shape, wide = 1.6) {
  const [n, m] = GRID, marks = [], sizes = [];
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const word = Object.assign([], { patch: [], cell: [] }); folded(shape, [((i + 0.5) / n * 2 - 1) * wide, (j + 0.5) / m * 2 - 1], word, true); marks.push([word.length % 2, ...word.patch, ...word.cell].join()); }
  // (from one tile to the next is always one mirror more, or less)
  const seen = marks.map(() => false);
  for (let start = 0; start < marks.length; start++) if (!seen[start]) {
    const tile = [start]; seen[start] = true;
    for (const at of tile) for (const [to, ok] of [[at - 1, at % n > 0], [at + 1, at % n < n - 1], [at - n, at >= n], [at + n, at + n < marks.length]]) if (ok && !seen[to] && marks[to] === marks[start]) { seen[to] = true; tile.push(to); }
    for (const _ of tile) sizes.push(tile.length);
  }
  return marks.length / sizes.sort((x, y) => x - y)[sizes.length >> 1];
}

/** views(s): both layouts' views when the shape is s of the way. How far the picture moves, in half-screens, over each of `steps` equal parts of the way: what all but a twentieth or so of it stays under. along: where the shape is, if not at s. */
function* pathOf(plan, views, steps, looks = LOOKS, along = (s) => s) {
  const far = [];
  for (let i = 0; i < steps; i++) {
    const h = 1e-4, half = (i + 0.5) / steps, s = half + (along(half - h) < ROWS && along(half + h) >= ROWS ? 2 * h : 0), here = shapeAt(plan, along(s - h), ...views(s - h)), next = shapeAt(plan, along(s + h), ...views(s + h)), grew = here.c / next.c;      // (as its tile grows a picture grows with it)
    const seen = looks.map((p) => { const word = Object.assign([], { patch: [], cell: [] }), q = folded(here, p, word, true), r = folded(next, p, word, false); return q.whole ? Math.hypot(q.z[0] - r.z[0] * grew, q.z[1] - r.z[1] * grew) / q.grown / (2 * h * steps) : 9; });
    seen.sort((x, y) => x - y);
    // (several, as one alone would leap about. The limit's neighbours in a corner go three times as fast as it does itself)
    const [low, high] = here.rows ? [0.95, 0.99] : [0.91, 0.97], top = seen.slice(Math.floor(looks.length * low), Math.floor(looks.length * high));
    far.push(top.reduce((x, y) => x + y, 0) / top.length);
    if ((i + 1) * looks.length % 140 < looks.length || i === steps - 1) yield;      // (after about as much work every time)
  }
  return far;
}

// ---------- which tile becomes which ----------
/** The tiles round the one that the screen's middle is in, as ways to bring each to the tile where the texture is: `map`, made after a look in the mirror if `flip`. walls: how many of the far side it takes. */
function* tilesNear(piece, view, many) {
  const { k } = piece, sides = laid(piece).filter((_, i) => i % 2 === 0).map((way) => ({ ...way, across: after(k, back(way.in), mirrored(way.in)) }));
  // (or, in a disc, the nearest that is not far out: from there all that shows would be a long way round)
  const near = k < 0 ? Math.min(1, NEAR / Math.sqrt(-k) / Math.max(1e-9, size(view.pan))) : 1, middle = moved(k, view.own, times(view.pan, near));
  const seen = [], list = [], find = ({ map, flip }, z) => moved(k, map, flip ? conj(z) : z);
  const reflect = (t, i) => ({ map: evened(k, after(k, sides[i].across, mirrored(t.map))), flip: !t.flip, walls: t.walls + (i === 1 ? 1 : 0) });
  const add = (t) => {
    const marks = [...find(t, [0, 0]), ...find(t, [0.11, 0.07]), ...find(t, [-0.05, 0.13])];
    if (!seen.some((other) => Math.hypot(...other.map((x, i) => x - marks[i])) < 1e-5)) { seen.push(marks); list.push(t); }
  };
  let here = { map: HOME, flip: false, walls: 0 };
  for (let i = 0; i < 400; i++) {
    const z = find(here, middle), out = sides.findIndex((way) => moved(k, way.in, z)[1] * (way.turned ? -1 : 1) < -1e-9);
    if (out < 0) break;
    here = reflect(here, out);
  }
  add(here);
  for (let i = 0; i < list.length && list.length < many; i++) { sides.forEach((_, j) => add(reflect(list[i], j))); if (i % 4 === 3) yield; }
  return list;
}

const plans = new Map();
/** The plan of the change from a to b, as far as it has been worked out: { a, b, work, plan }. */
function planned(a, b, way) {
  const key = `${way > 0 ? a.n : b.n},${way}`, known = plans.get(key);
  if (known && known.a === a && known.b === b) return known;
  const made = { a, b, work: planning(a, b, way), plan: null };
  plans.set(key, made);
  if (plans.size > 6) plans.delete(plans.keys().next().value);
  return made;
}
/** Goes on with it a little. True once it is done. */
function further(made) {
  if (made.plan) return true;
  const { done, value } = made.work.next();
  if (done) made.plan = value;
  return done;
}
/** Everything about the change from a to b that stays the same all through it. */
function planFor(a, b, way) {
  const made = planned(a, b, way);
  while (!further(made));
  return made.plan;
}
/** Works that out, a little between one yield and the next, in some 300 steps. In all it takes some 20 ms, and several times that when the code runs for the first time: a frame or more left out. */
function* planning(a, b, way) {
  const first = way > 0 ? a.n : b.n;                        // the number of the scene on screen first
  const { change, end } = spanOf(first), [ta, tb] = way > 0 ? [change, end] : [end, change], r = (salt) => rnd(first, 3000 + salt);
  const ends = [];
  for (const [sc, t] of [[a, ta], [b, tb]]) { const hold = fixed(sc, t, t === ta ? tb : ta); ends.push({ hold, piece: hold.piece, view: held(sc, hold, t) }); yield; }
  // A flat floor has no middle of its own to bend round, so it takes the other's
  for (const [i, sc] of [[0, a], [1, b]]) if (pieceOf(sc).k === 0) {
    const { hold, view } = ends[i], there = ends[1 - i].view;
    const { k } = ends[1 - i].piece, near = k < 0 ? Math.min(1, NEAR / Math.sqrt(-k) / Math.max(1e-9, size(there.pan))) : 1;      // (and not far out in a disc: it would be a long way round)
    hold.middle = plus(view.pan, times(mul(there.pan, at(view.turn * -1 + there.turn)), -near));
    ends[i].view = held(sc, hold, i ? tb : ta);
  }
  // how much of the limit is ever seen while its rows come: how far from the middle of the new ones the screen's gets, and how large it is
  const glimpse = { off: 0, wide: 0 };
  yield;
  if (a.fam === FAMILY.LIMIT) for (let i = 0; i <= 12; i++) {
    const { hold } = ends[0], t = lerp(ta, tb, 0.06 * i), v = held(a, hold, t), next = held(b, ends[1].hold, t);
    for (const by of [0, ease(0, 1, ROWS)]) {               // (by then the camera is that much of the way to the next scene's)
      const p = plus([lerp(v.pan[0], next.pan[0], by), lerp(v.pan[1], next.pan[1], by)], hold.middle ?? [0, 0]);
      glimpse.off = Math.max(glimpse.off, a.way ? Math.abs(p[1]) : size(p)); glimpse.wide = Math.max(glimpse.wide, Math.exp(lerp(v.zoom, next.zoom, by)));
    }
  }
  const round = 2 * Math.PI * Math.round((ends[0].view.turn - ends[1].view.turn) / (2 * Math.PI));
  const windows = Array.from({ length: 6 }, (_, i) => (i === 4 ? [0, 1] : [0.1 * r(i), 1 - 0.1 * r(10 + i)]));
  // Any tile of the one may become any of the other, lying any way round. Take a pair that is nearly in place already, or will be half-way there
  const spots = [[0, 0], [1, 0], [-0.5, 0.8], [-0.5, -0.8]];
  const nearest = function* (views, many) {
    const layings = [[], []], tries = [];
    for (const [e, end] of ends.entries()) {
      const { piece } = end, { k } = piece, ways = laid(piece), view = views[e], seen = spots.map((p) => plus(times(mul(p, at(-view.turn)), Math.exp(view.zoom)), view.pan)), tiles = yield* tilesNear(piece, view, e ? 60 : 1);
      for (const [i, tile] of tiles.entries()) {
        for (const way of ways) {
          const inward = after(k, way.in, tile.map), to = tile.flip ? mirrored(inward) : inward, m = after(k, to, view.own);            // (a picture folded along the x axis first is the same upside down, so there is no need to be a mirror image)
          layings[e].push({ lay: { ...end, way, tile, to }, at: seen.map((p) => moved(k, m, p)) });
        }
        if (i % 6 === 5) yield;
      }
    }
    for (const { lay: la, at: pa } of layings[0]) {
      for (const { lay: lb, at: pb } of layings[1]) {
        let shift = 0, swirl = 0;
        for (let i = 0; i < 4; i++) shift += Math.hypot(pa[i][0] - pb[i][0], pa[i][1] - pb[i][1]) / 4;
        for (let i = 0; i < 3; i++) swirl += Math.abs(la.way.angle[i] - lb.way.angle[i]) * (i ? 1 : 2.2);
        tries.push({ la, lb, cost: Math.min(shift, 6) + swirl });
      }
      yield;
    }
    // (only the best are wanted, and to put all of them in order would take long)
    const best = [];
    for (const [i, one] of tries.entries()) {
      if (best.length < many || one.cost < best[many - 1].cost) { let j = best.length; while (j > 0 && best[j - 1].cost > one.cost) j--; best.splice(j, 0, one); if (best.length > many) best.pop(); }
      if (i % 500 === 499) yield;
    }
    return best;
  };
  const seen = new Set(), twice = ({ la, lb }) => { const mark = [la, lb].map(({ to, way: { corner, next } }) => [corner, next, ...to.flat().map((x) => Math.round(x * 100))].join()).join(); return seen.has(mark) || !seen.add(mark); };
  yield;
  const near = yield* nearest(ends.map(({ view }) => view), 30);
  const tries = [...near, ...yield* nearest(ends.map(({ hold }, i) => held([a, b][i], hold, (ta + tb) / 2)), 30)].filter((pair) => !twice(pair));
  // (when it will be that far is not known yet, but near enough: a layout goes on moving by itself meanwhile)
  yield;
  const seenAt = (when) => (s) => { const t = lerp(ta, tb, when(s)); return ends.map(({ hold }, i) => held([a, b][i], hold, t)); };
  const steps = (count) => { const views = Array.from({ length: count }, (_, i) => seenAt((s) => s)((i + 0.5) / count)); return (s) => views[Math.floor(s * count)]; }, few = steps(4), dozen = steps(12);
  yield;
  const judged = function* (plan, views, count, looks) { plan.path = yield* pathOf(plan, views, count, looks); plan.length = plan.path.reduce((x, y) => x + y, 0) + 3 * Math.max(...plan.path) * 14 / count; return plan; };
  const shorter = (x, y) => x.length - y.length;
  let made = [];
  for (const { la: A, lb: B } of tries) {
    // small tiles in a space that bends as much as large ones do would lie in a tiny disc: of the flat one's, small ones grow first, or shrink last
    const wide = Math.log(A.way.c / B.way.c), first = (k) => Math.min(0.6, Math.max(0, Math.abs(wide) - (k > 0 ? 0.5 : 0)));      // (and in the same way on a tiny ball, which matters only where they differ much)
    const late = A.piece.k !== 0 && B.piece.k === 0 && wide > 0 ? first(A.piece.k) : 0, early = B.piece.k !== 0 && A.piece.k === 0 && wide < 0 ? first(B.piece.k) : 0;
    const later = a.fam === FAMILY.LIMIT ? (x) => ROWS + (1 - ROWS) * x : (x) => x;
    const plan = { a, b, A, B, round, seen: glimpse, windows: windows.map((w, i) => (i === 4 ? w : (i === 3 ? [w[0] + late, w[1] - early] : w).map(later))), sign: 1, ball: A.piece.k > 0 || B.piece.k > 0, four: (a.fam === FAMILY.QUILT ? a : b).four }, [ma, mb] = [A, B].map(({ piece, to, view }) => after(piece.k, to, view.own));
    if (ma[0][0] * mb[0][0] + ma[0][1] * mb[0][1] < 0) plan.sign = -1;      // [a, b] and [-a, -b] are one and the same
    made.push(yield* judged(plan, few, 4, FEW));
  }
  made = made.sort(shorter).slice(0, 8);
  for (const plan of made) yield* judged(plan, dozen, 12, LOOKS);
  made.sort(shorter);
  const good = made.filter((p) => p === made[0] || p.length < Math.min(1.2 * made[0].length, 0.1 * Math.abs(tb - ta))),      // (one of the shorter ones, but the shortest where time is short)
     plan = good[Math.floor(good.length * r(20))];

  // Evenly paced: `course` is how far the shape has come after each 48th of the time, so that the picture always moves about equally fast
  const STEPS = 48, total = (list) => { const sums = [0]; for (const v of list) sums.push(sums[sums.length - 1] + v); return sums; };
  const rough = total(plan.path.map((v) => Math.max(v, 0.25 * plan.path.reduce((x, y) => x + y, 0) / 12)));      // which tells well enough when it will be how far
  const far = yield* pathOf(plan, seenAt((s) => { const i = Math.min(11, Math.floor(s * 12)); return lerp(rough[i], rough[i + 1], s * 12 - i) / rough[12]; }), STEPS), mean = far.reduce((x, y) => x + y, 0) / STEPS, slow = far.map((v) => Math.max(v, 0.25 * mean));
  const smooth = (list, by) => list.map((_, i) => { let sum = 0, all = 0; for (let j = -by; j <= by; j++) { const v = list[Math.min(STEPS - 1, Math.max(0, i + j))], w = by + 1 - Math.abs(j); sum += w * v; all += w; } return Math.max(sum / all, 0.8 * list[i]); });
  /** Where to be after each part of the time, so that equal times take equal parts of a way that is this long over each of its steps. */
  const even = (list) => { const sums = total(list); return Array.from({ length: STEPS + 1 }, (_, j) => { const goal = j / STEPS * sums[STEPS]; let i = 0; while (i < STEPS - 1 && sums[i + 1] < goal) i++; return Math.min(1, (i + (goal - sums[i]) / list[i]) / STEPS); }); };
  const steady = (list) => [-list[1], ...list, 2 - list[STEPS - 1]], during = (u) => { const t = lerp(ta, tb, u); return ends.map(({ hold }, i) => held([a, b][i], hold, t)); };
  plan.course = steady(even(smooth(slow, 4)));
  // Where much happens within one of those steps, that misses it. So go along that course, look again, and spend more time where it is still too fast. And once more
  for (let i = 0; i < 2; i++) {
    const before = plan.course, along = (u) => Math.min(1, Math.max(0, spline(before, 1 + STEPS * u)));
    const again = yield* pathOf(plan, during, STEPS, MANY, along), least = 0.5 * again.reduce((x, y) => x + y, 0) / STEPS, left = smooth(again.map((v, i) => Math.max(least, ...again.slice(Math.max(0, i - 2), i + 3))), 2);      // (what is fast comes and goes within a few steps)
    plan.far = total(left)[STEPS];
    plan.course = steady(even(left).map(along));
  }
  // The fewest tiles there are on screen at any time while the texture changes
  let fewest = Infinity;
  for (const u of [0.13, 0.24, 0.35, 0.46, 0.57, 0.68, 0.79, 0.88]) { const now = Math.min(1, spline(plan.course, 1 + STEPS * glide(u))); if (a.fam !== FAMILY.LIMIT || now > ROWS + 0.05) fewest = Math.min(fewest, tilesSeen(shapeAt(plan, now, ...during(u)))); yield; }
  plan.fewest = fewest;
  // Which way the new texture spreads over a tile. From one mirror to another, like a hand of a clock round the sharpest corner, so that it both opens and closes as bands along
  // whole mirrors: 3 to 5 for which two, 6 to 8 for the other way round. From a corner it would come as lone plates that grow on top. Only the balls' plain, whose tiles those
  // fill well, has that too, where no more than six tiles meet: 0 from the last corner to the mirror across, 1 from there to the first corner, 2 back again
  plan.order = Math.floor(r(21) * 3);
  const sharp = [0, 1, 2].map((i) => Math.min(plan.A.way.angle[i], plan.B.way.angle[i])), meet = [0, 2, 1].map((i) => plan.A.way.angle[i] + plan.B.way.angle[i]);
  const corner = sharp[plan.order ? 0 : 2];
  if (![a.fam, b.fam].includes(FAMILY.SWELL) || corner < Math.PI / 3 - 1e-6 || fewest * corner / (2 * Math.PI) < OPENINGS) plan.order = 3 + meet.indexOf(Math.min(...meet)) + (r(23) < 0.5 ? 3 : 0);
  // Each such band lies between two tiles. Where that makes only a few at a time, they would look like pieces laid on top, so then a tile is cut into parts x parts small ones: see finer() in round.glsl
  plan.parts = plan.order < 3 ? 1 : Math.min(MOST_PARTS, Math.max(1, Math.ceil(Math.sqrt(2 * OPENINGS / fewest))));
  plan.spread = 0.5 * r(22) - 0.25;                         // the middle of the screen first, or its corners, by this much
  for (const X of [plan.A, plan.B]) {
    const [p, q] = back(X.way.in), t = over(q, p), { turned, corner } = X.way, { flip, walls } = X.tile;
    X.texture = [2 * Math.atan2(p[1], p[0]), t[0], t[1], X.piece.k];
    // which of the triangle's mirrors is the one across from the tile's first corner, and whether an odd number of those stood between it and the tile this goes by
    const wall = corner === 0 ? 2 : X.way.next === 0 ? 1 : 0;
    X.wall = wall + 4 * ((walls + (wall === 0 && turned !== flip ? 1 : 0)) % 2);
  }
  return plan;
}

/** The same shape, for the shader: see round_ in round.glsl. */
function frame({ a, b, way, share, seconds, layers, corner }) {
  const plan = planFor(a, b, way), va = held(a, plan.A.hold, seconds), vb = held(b, plan.B.hold, seconds), s = Math.min(1, Math.max(0, spline(plan.course, 1 + 48 * glide(share))));
  const shape = shapeAt(plan, s, va, vb, corner), { pan, zoom, turn, k, move, third, way: along, c, c4 } = shape, w = Math.exp(zoom);
  const quilted = a.fam === FAMILY.QUILT ? a : b.fam === FAMILY.QUILT ? b : null, steep = quilted ? PRESSED[quilted.four ? 0 : 1] : 1;
  const mine = [plan.A, plan.B].map((X, i) => {
    const sc = [a, b][i], L = { ...layers[i] }, gone = i ? 1 - s : s;
    if (sc.fam === FAMILY.SPHERE) {                         // the light it catches goes as it flattens. It stays put while the camera turns
      const lamp = mul([L.anim[0], L.anim[1]], at((i ? vb : va).turn - turn));
      L.anim = [lamp[0], lamp[1], L.anim[2], L.anim[3]];
      L.p0 = [Math.min(1, Math.max(0, k / X.piece.k)), ...L.p0.slice(1)];
    }
    if (sc.fam === FAMILY.LIMIT) {
      const { rows } = shape, { signs } = X.hold;
      L.p0 = [X.piece.side, rows ? rows.half : 0, rows ? rows.ends : 0, rows ? 2 * rows.last + (signs[0] * signs[1] < 0 ? 1 : 0) : 0];
      L.p1 = [L.p1[0] * (rows?.bent ?? 0), L.p1[1] * (rows?.bent ?? 0), L.p1[2], L.p1[3]];
      L.anim = [L.anim[0], rows?.eye || 1, ...signs];
      L.cam = rows ? [mul(rows.home[0], rows.home[0]), over(rows.home[1], conj(rows.home[0]))].flat() : [1, 0, 0, 0];
    }
    if (sc.fam === FAMILY.QUILT) L.anim = [1 - ease(0, 0.3, gone), 0, 0, 0];      // how thin the lines are along the mirrors where it has none
    if (sc.fam === FAMILY.SWELL) {                          // the balls sink into the cloth, and all but the one in the middle move away
      const sunk = ease(0, 0.8, gone), { cell } = shape, wide = cell.size / sc.L1;
      L.p0 = [cell.size, L.p0[1], L.p0[2] * (1 - sunk), L.p0[3]];
      L.cam = [...cell.off, 0, 1];
      L.p1 = [X.hold.odd, L.p1[1] / wide, L.p1[2], L.p1[3]];
      const lamp = mul([L.anim[0], L.anim[1]], at((i ? vb : va).turn - turn));
      L.anim = [lamp[0], lamp[1], 1 - sunk, 0];
    }
    return L;
  });
  // how far every second tile's own light and dark have drawn back, up to a half, and the new ones' have spread: see swapped() in round.glsl. (A limit's do while its last rows come.)
  const swaps = 0.5 * (glide((s - (a.fam === FAMILY.LIMIT ? 0.33 : 0)) / 0.24) + glide((s - 0.68) / 0.31));
  const flags = (plan.A.way.turned ? 1 : 0) + (plan.B.way.turned ? 2 : 0) + 4 * plan.order + 36 * (plan.parts - 1);
  const spin = at(-turn);
  return {
    stage: 20, layers: mine, morph: a.fam === FAMILY.LIMIT ? glide((s - ROWS) / (0.96 - ROWS)) : glide((share - 0.08) / 0.84),
    move: [...pan, ...times(spin, w), k, shape.band * Math.sqrt(Math.abs(k)), shape.quilt * Math.sqrt(Math.abs(k)) / steep, plan.A.way.c / c, ...move[0], ...move[1], ...along, ...third,
      c, c4, inside(shape), flags + 0.5 + plan.spread, plan.A.piece.unit, plan.B.piece.unit, plan.A.wall + 8 * plan.B.wall + 0.999 * swaps, plan.B.way.c / c, ...plan.A.texture, ...plan.B.texture],
  };
}

// ---------- the transformations ----------
const { DISC, BAND, QUILT, ROOM, SPHERE, SWELL, LIMIT } = FAMILY;
/** How many seconds the change between two scenes takes, and how many some need for not going too fast: the limit's rows have a long way to go before anything else can start. */
const lasts = (a, b) => { const { change, end } = spanOf(Math.min(a.n, b.n)); return end - change; };
/** How long the sides of its tile are, about: the root of twice its area. */
const wideOf = (sc) => { const { corners } = pieceOf(sc); return Math.sqrt(Math.abs(corners.reduce((sum, p, i) => { const q = corners[(i + 1) % corners.length]; return sum + p[0] * q[1] - p[1] * q[0]; }, 0))); };
// (and then, the larger the tiles that its own have to grow into, the further everything goes)
const needs = (a, b) => {
  const more = Math.log(wideOf(b) / wideOf(a));
  if (a.fam === LIMIT) return (b.fam === SPHERE ? 92 : 84) + 55 * Math.max(0, more - 0.4);
  if (a.fam === SWELL && b.fam !== ROOM) return 76 + 45 * Math.max(0, more - 0.6);
  return 0;
};
/** About how many milliseconds its slowest frame takes at 3456x2234: tiles crowd at the rim of a disc or a band, and there both textures are wanted at once. Fitted to 130 changes timed on an M-series Mac; most come within a seventh of it. */
const COSTS = { SPOTS: 5.1, FILIGREE: 4.9, AGATE: 4.7, CRYSTALS: 4.2, KNOTS: 3.8, QUASICRYSTAL: 3.6, CAUSTICS: 3.5, POLYPS: 3.4, STRATA: 3.3, CHLADNI: 3.2, MARBLE: 3, SILK: 2.8, GIRIH: 2.8, VEINS: 2.8, LABYRINTH: 2, WHIRLPOOLS: 1.7 };
const costs = new Map(Object.entries(COSTS).map(([name, cost]) => [RECIPE[name], cost])), CROWDED = [[DISC, 1.2], [BAND, 1.05], [QUILT, 0.92], [LIMIT, 0.69]];
const slowest = (...two) => (CROWDED.find(([fam]) => two.some((sc) => sc.fam === fam))?.[1] ?? 0.5) * two.reduce((sum, sc) => sum + (costs.get(sc.recipe) ?? 3.5), 0);
/** A quilt whose patches are small, for how many corners they have. While it forms or goes, one of those may cross the screen, and next to it everything races. To go slower there would only keep it on screen for longer. */
const sharp = (sc) => sc.R1 < (sc.four ? 1.25 : 1.68);
const make = (kind, from, to) => ({
  kind, stages: [20, 20],
  fits: (a, b) => a.fam !== b.fam && from.includes(a.fam) && to.includes(b.fam) && lasts(a, b) > needs(a, b) && !(a.fam === QUILT && sharp(a)),
  /** How readily to take it for these two, from 1 down, for whoever chooses: less where it would draw slower than 120 frames a second. It goes only by their layouts and textures, as `fits` does. */
  odds: (a, b) => Math.min(1, (8.3 / slowest(a, b)) ** 3),
  // near the middle of its layout while it changes, and otherwise as it likes
  wish: (a, b, way) => { const near = (sc, by) => (sc.fam === SPHERE ? { spot: {}, by } : 'home'); return { from: near(way > 0 ? a : b, 0), to: near(way > 0 ? b : a, 1) }; },
  plan: (a, b, way) => { const made = planned(a, b, way); return { step: () => further(made) }; },
  frame,
});

export const CHANGES = [
  // (a quilt only from and to a room, and a limit not to a band: towards the others they have too far to go, and in places the picture would race)
  make('unroll', [DISC], [BAND]),
  make('flatten', [DISC, BAND, QUILT], [ROOM]),
  make('ball', [SPHERE], [ROOM, DISC, BAND]),
  make('sink', [SWELL], [ROOM, DISC, BAND, SPHERE]),
  make('rows', [LIMIT], [ROOM, DISC, SPHERE]),
];
/** For the checks: how far the picture moves in the change from a to b, in half-screens. */
export const farOf = (a, b, way) => planFor(a, b, way).far;
/** For the checks: how few tiles are on screen while the texture changes, and how that goes about it. */
export const tradeOf = (a, b, way) => { const { fewest, parts, order } = planFor(a, b, way); return { fewest, parts, order }; };
