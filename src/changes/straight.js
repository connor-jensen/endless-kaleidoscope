// Straight-edged tiles: stages 10 to 19. What goes in here is at the top of index.js.

import { FAMILY } from '../scenes.js';
import { cameraAt, panOf } from '../camera.js';
import { spanOf } from '../timeline.js';
import { ease, glide, lerp } from '../math.js';
import { rnd, between } from '../random.js';

const FULL = 2 * Math.PI;

// ---------- 10. Weave: one tiling opens up between the tiles of another ----------
// See straight.glsl. A tiling is given as [kind, how long its sides are, how long the others are or where its lines lie, how many axes], in its layout's own units.

/** The layouts that stand in rooms, wall to wall. */
const FLOORS = [FAMILY.ROOM, FAMILY.INTERLOCK, FAMILY.TRACERY];
/** How large tiles should be, seen on screen. Smaller ones go together, `by` by `by`, or there would be too many to follow. */
const ROOMY = 0.8;
/** The cells of a room with walls so far apart, whichever layout stands in it, or null. */
function wallsOf(sc) {
  if (sc.fam === FAMILY.TRACERY) return sc.four ? { x: sc.R1, y: sc.R1 } : { tall: Math.SQRT2 * 0.61237244 * sc.R1 };
  if (![FAMILY.ROOM, FAMILY.INTERLOCK, FAMILY.BLOCKS].includes(sc.fam)) return null;
  return sc.four ? { x: sc.L1, y: sc.L1 * (sc.narrow ?? 1) } : { tall: Math.SQRT2 * sc.L1 };
}
const nearest = (x, step) => Math.round(x / step) * step;
/** How many cells of scene sc go together each way, so that they make a square about `size` wide on screen, or null if no few of them do. */
function squareOf(sc, zoom, size = ROOMY) {
  const walls = wallsOf(sc);
  if (!walls || walls.tall) return null;
  let best = null;
  for (let i = 1; i < 9; i++) for (let k = 1; k < 9; k++) {
    const long = i * walls.x, off = Math.abs(Math.log(long / zoom / size));
    if (Math.abs(k * walls.y / long - 1) < 0.004 && (!best || off < best.off)) best = { by: [i, k], long, off };
  }
  return best;
}
/** The square tiling that scene sc is taken for: its tiles, a corner of one, and `heart`, the point near `at` that it is symmetrical about: the middle of a tile, or a corner. */
function tilingOf(sc, zoom, at, middle, size) {
  const { x, y } = wallsOf(sc), { by, long } = squareOf(sc, zoom, size), heart = [x, y].map((v, i) => { const half = middle && by[i] % 2 ? 0 : 0.5; return nearest(at[i] - half * v, v) + half * v; });
  return { tiling: [0, long, long, 2], corner: middle ? heart.map((h) => h - long / 2) : heart, heart, long };
}
/** The corner of a triangle nearest to `at`, in a room with three walls. */
function cornerOf(sc, at) {
  const tall = Math.SQRT2 * sc.L1, side = 1.1547005 * tall, e = [side * Math.cos(Math.PI / 6), side / 2], i = Math.round((at[0] - tall / 1.5) / e[0]);
  return [tall / 1.5 + i * e[0], i * e[1] + Math.round((at[1] - i * e[1]) / side) * side];
}

/** Where scene sc's camera is: the point of the layout in the middle of the screen, the turn, and the zoom. */
function viewOf(sc, seconds) {
  const view = cameraAt(sc.n, seconds);
  return { pan: panOf(view), turn: view.turn, zoom: Math.exp(view.zoom) };
}
const spun = ([x, y], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
/** Where three lines met in one point there would be no telling which two cross first, and in a symmetrical picture they often would. So one tiling is moved over by about a pixel. */
const ASKEW = [0.00131, 0.00083];
const lies = new WeakMap();
/**
 * How the two tilings lie on the ground, which is settled for the whole change: about as the cameras have them when it is half done, but moved a little, so that every tile of
 * the one lies in the same way among those of the other. They are parallel, with tiles as long, and corners where the others have their middles. Or one is turned by an eighth, and its
 * tiles are longer by the square root of two. Either way the picture is symmetrical all the while.
 */
function lieOf(a, b) {
  let lie = lies.get(a);
  if (lie?.b === b) return lie;
  const n = Math.min(a.n, b.n), { change, end } = spanOf(n), half = (change + end) / 2, [from, to] = [viewOf(a, half), viewOf(b, half)], middle = rnd(n, 122) < 0.5, turned = rnd(n, 124) < 0.5;
  const A = tilingOf(a, from.zoom, from.pan, middle), where = A.heart.map((h, i) => (h - from.pan[i]) / from.zoom), off = to.turn - from.turn, eighth = turned ? Math.PI / 4 : 0, turn = nearest(off - eighth, Math.PI / 2) + eighth;
  const long = A.long / from.zoom, sizes = turned ? [long * Math.SQRT2, long / Math.SQRT2] : [long], size = sizes.sort((x, y) => squareOf(b, to.zoom, x).off - squareOf(b, to.zoom, y).off)[0];
  const B = tilingOf(b, to.zoom, spun(where, -off).map((v, i) => v * to.zoom + to.pan[i]), !middle, size), scale = B.long / size, heart = spun(where, -turn);
  lie = { b, from, to, turn, scale, A, B, offset: B.heart.map((h, i) => h - scale * heart[i] + ASKEW[i] * scale) };
  lies.set(a, lie);
  return lie;
}

/** An interlocking floor whose sides have only this much of their bend left. */
const straightened = (layer, left) => ({ ...layer, p1: [layer.p1[0] * left, layer.p1[1] * left, ...layer.p1.slice(2)] });

const weave = {
  kind: 'weave', stages: [10, 10],
  fits: (a, b) => FLOORS.includes(a.fam) && FLOORS.includes(b.fam) && a.fam !== FAMILY.ROOM && b.fam !== FAMILY.INTERLOCK && !!squareOf(a, 1) && !!squareOf(b, 1),
  frame({ a, b, share, seconds, layers }) {
    const { from, turn, scale, offset, A, B } = lieOf(a, b), [now, then] = [viewOf(a, seconds), viewOf(b, seconds)];
    const t = Math.min(0.99999, Math.max(0.00001, glide(share))), facing = lerp(now.turn, then.turn - turn, ease(0, 1, share));
    const offA = from.pan.map((v, i) => (v - now.pan[i]) * (1 - t) / now.zoom), offB = spun(offset.map((v, i) => v - then.pan[i]), turn).map((v) => v * t / then.zoom);
    return {
      stage: 10, morph: t,
      move: [(1 - t) * from.zoom / now.zoom, t * scale / then.zoom, offA[0] + offB[0], offA[1] + offB[1],  facing % FULL, t, 1, a.fam === FAMILY.INTERLOCK ? 1 : 0,
        from.zoom, 0, ...from.pan,  scale * Math.cos(turn), -scale * Math.sin(turn), ...offset,  ...A.tiling, ...B.tiling, ...A.corner, ...B.corner],
      layers: a.fam === FAMILY.INTERLOCK ? [straightened(layers[0], 1 - ease(0, 0.6, share)), layers[1]] : layers,
    };
  },
};

// ---------- 11. Tilt: a stack of cubes turns till one kind of face closes edge-on, and opens again as the squares of a room, or as pairs of its triangles ----------
// The three edges of a cube are three arrows on screen. Two of them swing apart till they lie in one line, and the faces between them are closed. Then they
// swing back together to a square, with the new scene in it, while the third shrinks to nothing and takes the other two kinds of face with it.
const CLOSED = 0.42;                                        // when the faces are closed
const polar = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
/** Where a point of the layout is on screen. */
const shown = (view, y) => spun([(y[0] - view.pan[0]) / view.zoom, (y[1] - view.pan[1]) / view.zoom], view.turn);
/** And the other way. */
const under = (view, p) => spun(p, -view.turn).map((v, i) => v * view.zoom + view.pan[i]);
const tilts = new WeakMap();
/** What is settled for the whole change: which faces go, and which corner of a cube becomes which corner of the room. */
function tiltOf(a, b) {
  let plan = tilts.get(a);
  if (plan?.b === b) return plan;
  const n = Math.min(a.n, b.n), { change, end } = spanOf(n), half = (change + end) / 2, [from, to] = [viewOf(a, half), viewOf(b, half)];
  const axis = Math.floor(3 * rnd(n, 121)), origin = [Math.SQRT2 * a.L1 / 1.5, 0], px = (from.pan[0] - origin[0]) / a.side * 0.57735027, py = (from.pan[1]) / a.side;
  const corner = [Math.round(-px - py / 3), Math.round(px - py / 3)];
  corner.push(-corner[0] - corner[1]);
  const starts = -Math.PI / 6 + 2 * Math.PI / 3 * (axis - 1) + Math.PI + from.turn;
  if (!b.four) {
    // a face becomes two triangles of the room, wide open or half as wide, whichever takes less turning. (Its sides turn while it opens, too)
    const turning = (angle) => starts - to.turn - angle / 2 - Math.PI / 6, effort = (angle) => Math.abs(turning(angle) - nearest(turning(angle), Math.PI / 3)) + (Math.PI - angle) / 2;
    const angle = effort(Math.PI / 3) < effort(2 * Math.PI / 3) ? Math.PI / 3 : 2 * Math.PI / 3;
    const k = Math.round(turning(angle) / (Math.PI / 3)), heart = cornerOf(b, under(to, shown(from, placeIn(a, origin, corner))));
    const side = 1.1547005 * Math.SQRT2 * b.L1;
    plan = { b, axis, origin, corner, angle, way: Math.PI / 6 + k * Math.PI / 3, long: [side, side], place: heart };
    tilts.set(a, plan);
    return plan;
  }
  const k = Math.round((starts - to.turn - Math.PI / 4) / (Math.PI / 2));
  const step = [b.L1, b.L1 * b.narrow].map((v) => (b.across ? v / 2 : v)), off = b.across ? 0 : 0.5;
  const place = under(to, shown(from, placeIn(a, origin, corner))).map((v, i) => (Math.round(v / step[i] - off) + off) * step[i]);
  plan = { b, axis, origin, corner, angle: Math.PI / 2, way: k * Math.PI / 2, long: k % 2 ? [step[1], step[0]] : step, place };
  tilts.set(a, plan);
  return plan;
}
/** Where a corner of a cube is in the blocks' layout. */
const placeIn = (a, origin, [x, y, z]) => [origin[0] + a.side * 0.8660254 * (y - x), origin[1] + a.side * (z - (x + y) / 2)];

const tilt = {
  kind: 'tilt', stages: [11, 11],
  fits: (a, b) => a.fam === FAMILY.BLOCKS && b.fam === FAMILY.ROOM,
  frame({ a, b, share, seconds, layers }) {
    const { axis, origin, corner, angle, way, long, place } = tiltOf(a, b), [now, then] = [viewOf(a, seconds), viewOf(b, seconds)], t = glide(share), over = ease(0, 1, share);
    const facing = lerp(-Math.PI / 6 + 2 * Math.PI / 3 * (axis - 1) + Math.PI + now.turn, then.turn + way + angle / 2, over);
    const apart = share < CLOSED ? Math.PI * (2 + ease(0, CLOSED, share)) / 3 : lerp(Math.PI, angle, ease(CLOSED, 1, share)), grown = over, unit = a.side / now.zoom;
    const last = unit * (1 - ease(0.1, 1, share)), edges = [], full = long.map((v) => v / then.zoom), sides = full.map((v) => unit * (v / unit) ** grown);
    edges[axis] = polar(last, facing + Math.PI);
    edges[(axis + 1) % 3] = polar(sides[0], facing - apart / 2);
    edges[(axis + 2) % 3] = polar(sides[1], facing + apart / 2);
    const [p, q] = [shown(now, placeIn(a, origin, corner)), shown(then, place)];
    return {
      stage: 11, morph: t,
      move: [...edges.flat(), lerp(p[0], q[0], over), lerp(p[1], q[1], over),  ...corner, axis,  t, share >= CLOSED ? 1 : 0, ...place,
        ...long, Math.cos(way), Math.sin(way),  last, share < CLOSED ? 0 : ease(0, 0.35, Math.sin(apart)), Math.cos(angle), Math.sin(angle),  full[0] / sides[0], full[1] / sides[1]],
      layers,
    };
  },
};

// ---------- 12. Fan: one star of mirrors folds shut like a fan while another opens between its leaves ----------
/** The point of scene sc nearest to `at` where the most mirrors cross: where that is, how many, and which way one of them runs. Null for a scene without. */
function crossingOf(sc, at) {
  if ([FAMILY.WEDGE, FAMILY.ORIGAMI, FAMILY.PENROSE, FAMILY.TWELVEFOLD].includes(sc.fam)) return { x: [0, 0], count: sc.count, way: 0 };
  if (sc.fam !== FAMILY.ROOM) return null;
  if (!sc.four) return { x: cornerOf(sc, at), count: sc.across ? 6 : 3, way: Math.PI / 6 };
  const step = [sc.L1, sc.L1 * sc.narrow].map((v) => (sc.across ? v / 2 : v)), off = sc.across ? 0 : 0.5, i = step.map((v, k) => Math.round(at[k] / v - off));
  // (where the slanting mirrors of a square cross too, both numbers are even, or both odd)
  if (sc.across && sc.narrow === 1 && (i[0] + i[1]) % 2) i[0] += at[0] / step[0] > i[0] ? 1 : -1;
  return { x: i.map((v, k) => (v + off) * step[k]), count: sc.across && sc.narrow === 1 ? 4 : 2, way: 0 };
}
const twos = (n) => { let k = 0; while (n % 2 === 0) { n /= 2; k++; } return k; };
const fans = new WeakMap();
function fanOf(a, b) {
  let plan = fans.get(a);
  if (plan?.b === b) return plan;
  const n = Math.min(a.n, b.n), { change, end } = spanOf(n), half = (change + end) / 2, [from, to] = [viewOf(a, half), viewOf(b, half)];
  const A = crossingOf(a, from.pan), centre = shown(from, A.x), B = crossingOf(b, under(to, centre)), [hA, hB] = [A, B].map((c) => Math.PI / c.count);
  // Which kind has a leaf on the axis, and which of its mirrors is in the middle of a leaf: of all the ways there are, the one that turns the picture least from the one scene to the
  // other. Never may two leaves want the same place, so sometimes only one kind will do for the axis
  const [i, j] = [twos(A.count), twos(B.count)];
  let least = Infinity;
  for (const axisB of i === j ? [false, true] : [i > j]) for (const other of [[false, false], [false, true], [true, false], [true, true]]) {
    const turnA = A.way + (other[0] ? hA : 0) - (axisB ? hA : 0), turnB = B.way + (other[1] ? hB : 0) - (axisB ? 0 : hB), off = from.turn + turnA - to.turn - turnB, round = nearest(off, 2 * hB);
    if (Math.abs(off - round) < least - 1e-6) { least = Math.abs(off - round); plan = { b, A, B, hA, hB, axisB, other, turnA, turnB: turnB + round }; }
  }
  fans.set(a, plan);
  return plan;
}
const fan = {
  kind: 'fan', stages: [12, 12],
  fits: (a, b) => a.fam !== FAMILY.ROOM && !!crossingOf(a, [0, 0]) && !!crossingOf(b, [0, 0]),
  // a wedge is always in view, but these two have a single point where all their mirrors cross, and may have wandered far from it
  wish(a, b, way) {
    const spot = { x: 0, y: 0 }, far = (sc) => sc.fam === FAMILY.PENROSE || sc.fam === FAMILY.TWELVEFOLD, [old, next] = way > 0 ? [a, b] : [b, a];
    return { from: far(old) ? { spot, by: 0.45, over: 160 } : undefined, to: far(next) ? { spot, by: 0.55, over: 160 } : undefined };
  },
  frame({ a, b, share, seconds, layers }) {
    const { A, B, hA, hB, axisB, other, turnA, turnB } = fanOf(a, b), [now, then] = [viewOf(a, seconds), viewOf(b, seconds)], t = glide(share), over = ease(0, 1, share);
    const [p, q] = [shown(now, A.x), shown(then, B.x)];
    return {
      stage: 12, morph: t,
      move: [lerp(p[0], q[0], over), lerp(p[1], q[1], over), lerp(now.turn + turnA, then.turn + turnB, over) % FULL, t,  A.count, B.count, axisB ? 1 : 0, 0,
        hA * (1 - t), hB * t, hA, hB,  ...A.x, A.way, other[0] ? 1 : 0,  ...B.x, B.way, other[1] ? 1 : 0],
      layers,
    };
  },
};

// ---------- 13. Pleat: a floor is folded into pleats along its walls, and another comes out from between them ----------
/** When an interlocking floor has straight sides, and the pleats may begin. */
const STRAIGHT = 0.35;
/** The walls of scene sc that run one way, for each way they run: which way is across them, how far apart they are, and where the first is. */
function linesOf(sc) {
  const walls = wallsOf(sc);
  if (walls.tall) return [0, 1, 2].map((i) => ({ way: 2 * Math.PI / 3 * i, step: walls.tall, first: -walls.tall / 3 }));
  return [{ way: 0, step: walls.x, first: walls.x / 2 }, { way: Math.PI / 2, step: walls.y, first: walls.y / 2 }];
}
const across = (v, way) => v[0] * Math.cos(way) + v[1] * Math.sin(way);
const pleats = new WeakMap();
function pleatOf(a, b) {
  let plan = pleats.get(a);
  if (plan?.b === b) return plan;
  const n = Math.min(a.n, b.n), { change, end } = spanOf(n), half = (change + end) / 2, [from, to] = [viewOf(a, half), viewOf(b, half)], wide = between(0.6, 1, rnd(n, 121));
  // those walls of the two that lie most nearly the same way
  let least = Infinity, turn, A, B;
  for (const one of linesOf(a)) for (const two of linesOf(b)) {
    const off = to.turn + two.way - from.turn - one.way, round = nearest(off, Math.PI);
    if (Math.abs(off - round) < least - 1e-6) { least = Math.abs(off - round); turn = -round; A = one; B = two; }
  }
  // a band is some walls wide. With a mirror along its middle it is swallowed there; what a ball shows of itself on two sides of a wall is not alike, so that goes out at the sides
  const band = (sc, line, view, near, border) => {
    const size = Math.max(1, Math.round(wide * view.zoom / line.step)) * line.step, ball = sc.fam === FAMILY.TRACERY, off = border ? size / 2 : 0, at = across(near, line.way) + off;
    const middle = nearest(at - line.first, line.step) + line.first;
    return { ...line, size, folds: ball ? 0 : 1, x: near.map((v, i) => v + (middle - at) * [Math.cos(line.way), Math.sin(line.way)][i]), off: border ? size / 2 : 0 };
  };
  const one = band(a, A, from, from.pan, false), two = band(b, B, to, under(to, shown(from, one.x)), true);
  plan = { b, turn, A: one, B: two };
  pleats.set(a, plan);
  return plan;
}
const pleat = {
  kind: 'pleat', stages: [13, 13],
  fits: (a, b) => FLOORS.includes(a.fam) && FLOORS.includes(b.fam) && a.fam !== FAMILY.ROOM && b.fam !== FAMILY.INTERLOCK,
  frame({ a, b, share, seconds, layers }) {
    const { turn, A, B } = pleatOf(a, b), [now, then] = [viewOf(a, seconds), viewOf(b, seconds)], bends = a.fam === FAMILY.INTERLOCK, t = glide(bends ? Math.max(0, (share - STRAIGHT) / (1 - STRAIGHT)) : share), over = ease(0, 1, share);
    // turned round, what is on one side of a band of B is on the other
    const flip = Math.round(turn / Math.PI) % 2 ? Math.PI : 0, [p, q] = [shown(now, A.x), shown(then, B.x)];
    const wayB = B.way + flip, middle = B.x.map((v, i) => v + B.off * [Math.cos(wayB), Math.sin(wayB)][i]);
    return {
      stage: 13, morph: t,
      move: [lerp(p[0], q[0], over), lerp(p[1], q[1], over), lerp(now.turn + A.way, then.turn + B.way + turn, over) % FULL, t,
        A.size / now.zoom * (1 - t), A.size, A.folds, A.way,  ...A.x, 0, 0,  B.size / then.zoom * t, B.size, B.folds, wayB,  ...middle, 0, 0],
      layers: bends ? [straightened(layers[0], 1 - ease(0, STRAIGHT, share)), layers[1]] : layers,
    };
  },
};

export const CHANGES = [tilt, fan, pleat];
