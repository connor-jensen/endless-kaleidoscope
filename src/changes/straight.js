// Straight-edged tiles: stages 10 to 19. What goes in here is at the top of index.js.

import { FAMILY } from '../scenes.js';
import { cameraAt, panOf } from '../camera.js';
import { spanOf } from '../timeline.js';
import { ease, glide, lerp } from '../math.js';
import { rnd, between, pick } from '../random.js';

const FULL = 2 * Math.PI;

// ---------- 10. Weave: one tiling opens up between the tiles of another ----------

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
  return { corner: middle ? heart.map((h) => h - long / 2) : heart, heart, long };
}
/** The corner of a triangle nearest to `at`, in a room with three walls. */
function cornerOf(sc, at, tall = Math.SQRT2 * sc.L1) {
  const side = 1.1547005 * tall, e = [side * Math.cos(Math.PI / 6), side / 2], i = Math.round((at[0] - tall / 1.5) / e[0]);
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
    const t = Math.min(0.999999, Math.max(0.000001, glide(share))), facing = lerp(now.turn, then.turn - turn, ease(0, 1, share));
    const offA = from.pan.map((v, i) => (v - now.pan[i]) * (1 - t) / now.zoom), offB = spun(offset.map((v, i) => v - then.pan[i]), turn).map((v) => v * t / then.zoom);
    return {
      stage: 10, morph: t,
      move: [(1 - t) * from.zoom / now.zoom, t * scale / then.zoom, offA[0] + offB[0], offA[1] + offB[1],  facing % FULL, t, A.long, a.fam === FAMILY.INTERLOCK ? 1 : 0,
        from.zoom, 0, ...from.pan,  scale * Math.cos(turn), -scale * Math.sin(turn), ...offset,  B.long, 0, 0, 0,  ...A.corner, ...B.corner],
      layers: a.fam === FAMILY.INTERLOCK ? [straightened(layers[0], 1 - ease(0, 0.6, share)), layers[1]] : layers,
    };
  },
};

// ---------- 11. Tilt: a stack of cubes turns till one kind of face closes edge-on, and opens again as the squares of a room, or as pairs of its triangles ----------
// The three edges of a cube are three arrows on screen. Two of them swing apart till they lie in one line, and the faces between them are closed. Then they
// swing back together to a square, with the new scene in it, while the third shrinks to nothing and takes the other two kinds of face with it.
const CLOSED = 0.42;                                        // when the faces are closed
/** When the room is there, and its walls may bend. */
const BENT = 0.78;
const polar = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
/** Where a point of the layout is on screen. */
const shown = (view, y) => spun([(y[0] - view.pan[0]) / view.zoom, (y[1] - view.pan[1]) / view.zoom], view.turn);
/** And the other way. */
const under = (view, p) => spun(p, -view.turn).map((v, i) => v * view.zoom + view.pan[i]);
/**
 * How tiles come to be the cells of room b, whose camera is at `to`: starts is where the middle between two sides of one points on screen, and `at` a corner. They will be cells of a square or
 * two triangles, with that angle in the corner, sides so long, the first of them that way, and that corner at `place`. turning: by how much they have to turn.
 */
function landing(b, to, starts, at) {
  const off = (x, step) => Math.abs(x - nearest(x, step));
  if (!b.four) {
    // wide open or half as wide, whichever takes less turning. (The sides turn while it opens, too)
    const turning = (angle) => starts - to.turn - angle / 2 - Math.PI / 6, effort = (angle) => off(turning(angle), Math.PI / 3) + (Math.PI - angle) / 2;
    const angle = effort(Math.PI / 3) < effort(2 * Math.PI / 3) ? Math.PI / 3 : 2 * Math.PI / 3, side = 1.1547005 * Math.SQRT2 * b.L1;
    return { angle, way: Math.PI / 6 + nearest(turning(angle), Math.PI / 3), long: [side, side], place: cornerOf(b, under(to, at)), turning: off(turning(angle), Math.PI / 3) };
  }
  const turning = starts - to.turn - Math.PI / 4, k = Math.round(turning / (Math.PI / 2)), step = [b.L1, b.L1 * (b.narrow ?? 1)].map((v) => (b.across ? v / 2 : v)), first = b.across ? 0 : 0.5;
  return { angle: Math.PI / 2, way: k * Math.PI / 2, long: k % 2 ? [step[1], step[0]] : step, place: under(to, at).map((v, i) => (Math.round(v / step[i] - first) + first) * step[i]), turning: off(turning, Math.PI / 2) };
}
/** Which way the middle between two sides of a cube's face points, for the faces that stand across an axis. */
const faced = (axis) => 5 * Math.PI / 6 + 2 * Math.PI / 3 * (axis - 1);
const tilts = new WeakMap();
/** What is settled for the whole change: which faces go, and which corner of a cube becomes which corner of the room. */
function tiltOf(a, b) {
  let plan = tilts.get(a);
  if (plan?.b === b) return plan;
  const n = Math.min(a.n, b.n), { change, end } = spanOf(n), half = (change + end) / 2, [from, to] = [viewOf(a, half), viewOf(b, half)];
  const axis = Math.floor(3 * rnd(n, 121)), { origin, corner } = cubeAt(a, from.pan);
  plan = { b, axis, origin, corner, ...landing(b, to, faced(axis) + from.turn, shown(from, placeIn(a, origin, corner))) };
  tilts.set(a, plan);
  return plan;
}
/** Where a corner of a cube is in the blocks' layout. */
const placeIn = (a, origin, [x, y, z]) => [origin[0] + a.side * 0.8660254 * (y - x), origin[1] + a.side * (z - (x + y) / 2)];

const tilt = {
  kind: 'tilt', stages: [11, 11],
  fits: (a, b) => a.fam === FAMILY.BLOCKS && (b.fam === FAMILY.ROOM || b.fam === FAMILY.INTERLOCK),
  frame({ a, b, share: whole, seconds, layers }) {
    // an interlocking floor is a room whose walls are bent, and they only bend once there is nothing left between its tiles
    const bends = b.fam === FAMILY.INTERLOCK, share = bends ? Math.min(1, whole / BENT) : whole;
    const { axis, origin, corner, angle, way, long, place } = tiltOf(a, b), [now, then] = [viewOf(a, seconds), viewOf(b, seconds)], t = glide(share), over = ease(0, 1, share);
    const facing = lerp(faced(axis) + now.turn, then.turn + way + angle / 2, over);
    const apart = share < CLOSED ? Math.PI * (2 + ease(0, CLOSED, share)) / 3 : lerp(Math.PI, angle, ease(CLOSED, 1, share)), grown = over, unit = a.side / now.zoom;
    const last = unit * (1 - ease(0.1, 1, share)), edges = [], full = long.map((v) => v / then.zoom), sides = full.map((v) => unit * (v / unit) ** grown);
    edges[axis] = polar(last, facing + Math.PI);
    edges[(axis + 1) % 3] = polar(sides[0], facing - apart / 2);
    edges[(axis + 2) % 3] = polar(sides[1], facing + apart / 2);
    const [p, q] = [shown(now, placeIn(a, origin, corner)), shown(then, place)];
    return {
      stage: 11, morph: t,
      move: [...edges.flat(), lerp(p[0], q[0], over), lerp(p[1], q[1], over),  ...corner, axis,  t, share >= CLOSED ? 1 : 0, ...place,
        ...long, way, 0,  last, share < CLOSED ? 0 : ease(0, 0.35, Math.sin(apart)), Math.cos(angle), Math.sin(angle),  full[0] / sides[0], full[1] / sides[1]],
      layers: bends ? [layers[0], straightened(layers[1], ease(BENT - 0.06, 1, whole))] : layers,
    };
  },
};

// ---------- 12. Fan: one star of mirrors folds shut like a fan while another opens between its leaves ----------
const STARS = [FAMILY.WEDGE, FAMILY.ORIGAMI, FAMILY.PENROSE, FAMILY.TWELVEFOLD];
/** The corner of a small cube nearest to `at`, in a stack of them. */
function cubeAt(sc, at) {
  const origin = [Math.SQRT2 * sc.L1 / 1.5, 0], px = (at[0] - origin[0]) / sc.side * 0.57735027, py = at[1] / sc.side, x = Math.round(-px - py / 3), y = Math.round(px - py / 3);
  return { origin, corner: [x, y, -x - y] };
}
/**
 * The point of scene sc nearest to `at` that a fan can turn about: where that is, how many leaves it has, which way one of its mirrors runs, and whether the leaves are plain cuts. Then `way`
 * is the middle of one of them. Fewer than five leaves look like a door and not like a fan, so where only a few mirrors cross, every piece between two of them is a leaf.
 */
function crossingOf(sc, at) {
  const cut = (x, count, way) => ({ x, count, way, cuts: true });
  if (STARS.includes(sc.fam)) return sc.count < 5 ? cut([0, 0], 2 * sc.count, Math.PI / (2 * sc.count)) : { x: [0, 0], count: sc.count, way: 0 };
  if (sc.fam === FAMILY.BLOCKS) { const { origin, corner } = cubeAt(sc, at); return cut(placeIn(sc, origin, corner), 6, 0); }
  if (!FLOORS.includes(sc.fam)) return null;
  const walls = wallsOf(sc);
  if (walls.tall) { const x = cornerOf(sc, at, walls.tall); return sc.fam === FAMILY.ROOM && sc.across ? { x, count: 6, way: Math.PI / 6 } : cut(x, 6, 0); }
  const step = [walls.x, walls.y].map((v) => (sc.across ? v / 2 : v)), off = sc.across ? 0 : 0.5, i = step.map((v, k) => Math.round(at[k] / v - off));
  // (where the slanting mirrors of a square cross too, both numbers are even, or both odd)
  if (sc.across && walls.x === walls.y && (i[0] + i[1]) % 2) i[0] += at[0] / step[0] > i[0] ? 1 : -1;
  return cut(i.map((v, k) => (v + off) * step[k]), 8, Math.PI / 8);
}
const twos = (n) => { let k = 0; while (n % 2 === 0) { n /= 2; k++; } return k; };
/** When the last of the old leaves has shut. After that there is only one picture, and it goes on to where it will be. */
const SHUT = 0.8;
const fans = new WeakMap();
function fanOf(a, b) {
  let plan = fans.get(a);
  if (plan?.b === b) return plan;
  const n = Math.min(a.n, b.n), { change, end } = spanOf(n), when = (share) => lerp(change, end, a.n < b.n ? share : 1 - share), half = when(0.5), [from, to] = [viewOf(a, half), viewOf(b, half)];
  // the centre goes from the one to the other, and each is chosen to be in the middle of the screen while it counts for most of the way
  const A = crossingOf(a, viewOf(a, when(0.3)).pan), B = crossingOf(b, viewOf(b, when(0.68)).pan), [hA, hB] = [A, B].map((c) => Math.PI / c.count);
  // Which kind has a leaf on the axis, and which of its mirrors is in the middle of a leaf: of all the ways there are, the one that turns the picture least from the one scene to the
  // other. Never may two leaves want the same place, so sometimes only one kind will do for the axis
  const [i, j] = [twos(A.count), twos(B.count)], first = (c, h, on) => c.way + (on ? (c.cuts ? 2 * h : h) : 0);
  let least = Infinity;
  for (const axisB of i === j ? [false, true] : [i > j]) for (const other of [[false, false], [false, true], [true, false], [true, true]]) {
    const turnA = first(A, hA, other[0]) - (axisB ? hA : 0), turnB = first(B, hB, other[1]) - (axisB ? 0 : hB), off = from.turn + turnA - to.turn - turnB, round = nearest(off, 2 * hB);
    // (turned by a leaf or more, plain cuts of a picture that is not the same all round are other cuts of it)
    const lieB = B.cuts ? [first(B, hB, other[1]) + round, 2] : [B.way, other[1] ? 1 : 0], lieA = A.cuts ? [first(A, hA, other[0]), 2] : [A.way, other[0] ? 1 : 0];
    if (Math.abs(off - round) < least - 1e-6) { least = Math.abs(off - round); plan = { b, A, B, hA, hB, axisB, turnA, turnB: turnB + round, lieA, lieB }; }
  }
  fans.set(a, plan);
  return plan;
}
const fan = {
  kind: 'fan', stages: [12, 12],
  fits: (a, b) => a.fam !== FAMILY.ROOM && (STARS.includes(a.fam) || STARS.includes(b.fam)) && !!crossingOf(a, [0, 0]) && !!crossingOf(b, [0, 0]),
  // a wedge is always in view, but these two have a single point where all their mirrors cross, and may have wandered far from it
  wish(a, b, way) {
    const spot = { x: 0, y: 0 }, far = (sc) => sc.fam === FAMILY.PENROSE || sc.fam === FAMILY.TWELVEFOLD, [old, next] = way > 0 ? [a, b] : [b, a];
    return { from: far(old) ? { spot, by: 0.45, over: 160 } : undefined, to: far(next) ? { spot, by: 0.6, over: 160 } : undefined };
  },
  frame({ a, b, share, seconds, layers }) {
    const { A, B, hA, hB, axisB, turnA, turnB, lieA, lieB } = fanOf(a, b), [now, then] = [viewOf(a, seconds), viewOf(b, seconds)], over = ease(0, 1, share);
    const t = glide(a.n < b.n ? share / SHUT : (share - 1 + SHUT) / SHUT), [p, q] = [shown(now, A.x), shown(then, B.x)];
    return {
      stage: 12, morph: t,
      move: [lerp(p[0], q[0], over), lerp(p[1], q[1], over), lerp(now.turn + turnA, then.turn + turnB, over) % FULL, t,  A.count, B.count, axisB ? 1 : 0, 0,
        hA * (1 - t), hB * t, hA, hB,  ...A.x, ...lieA,  ...B.x, ...lieB],
      layers,
    };
  },
};

// ---------- 13. Pleat: a floor is folded into pleats along its walls, both ways, and another comes out from between them ----------
/** When an interlocking floor has straight sides, and the pleats may begin. */
const STRAIGHT = 0.35;
/**
 * The ways to lay two axes over the floor of scene sc, square to one another. For either: which way it runs, how far apart the lines are that bands go by, where the first is, and whether
 * those are mirrors. What a ball shows of itself on two sides of a wall is not alike, and a room with three walls has mirrors square to them only if there are any but the walls.
 */
function axesOf(sc) {
  const walls = wallsOf(sc), folds = sc.fam !== FAMILY.TRACERY;
  if (!walls.tall) return [[walls.x, walls.y].map((v, i) => ({ way: i * Math.PI / 2, step: folds && sc.across ? v / 2 : v, first: v / 2, folds }))];
  return [0, 1, 2].map((i) => [{ way: 2 * Math.PI / 3 * i, step: walls.tall, first: -walls.tall / 3, folds }, { way: 2 * Math.PI / 3 * i + Math.PI / 2, step: 0.57735027 * walls.tall, first: 0, folds: folds && !!sc.across }]);
}
/** How wide a band is, in the layout: about `wide` on screen. Best is an even number of steps, as then there are mirrors at its sides as well. */
function bandOf({ step }, zoom, wide) {
  const off = (k) => Math.abs(Math.log(k * step / zoom / wide)) + (k % 2 ? 0.35 : 0);
  let best = 1;
  for (let k = 2; k < 13; k++) if (off(k) < off(best)) best = k;
  return best * step;
}
const pleats = new WeakMap();
function pleatOf(a, b) {
  let plan = pleats.get(a);
  if (plan?.b === b) return plan;
  const n = Math.min(a.n, b.n), { change, end } = spanOf(n), half = (change + end) / 2, [from, to] = [viewOf(a, half), viewOf(b, half)], wide = between(0.7, 1.05, rnd(n, 121));
  // those axes of the two that lie most nearly the same way
  let least = Infinity, A, B, turn;
  for (const one of axesOf(a)) for (const two of axesOf(b)) {
    const off = to.turn + two[0].way - from.turn - one[0].way, round = nearest(off, Math.PI / 2);
    if (Math.abs(off - round) < least - 1e-6) { least = Math.abs(off - round); A = one; B = two; turn = -round; }
  }
  const point = (axes, at) => [0, 1].map((i) => axes.reduce((sum, axis, k) => sum + at[k] * [Math.cos(axis.way), Math.sin(axis.way)][i], 0)), along = (v, axis) => v[0] * Math.cos(axis.way) + v[1] * Math.sin(axis.way);
  // where the middle of a band may be: on a mirror, or, without one, so that its sides are on walls
  const middle = (axis, size, at) => { const from = axis.first + (axis.folds ? 0 : size / 2); return nearest(at - from, axis.step) + from; };
  const sizeA = A.map((axis) => bandOf(axis, from.zoom, wide)), midA = point(A, A.map((axis, i) => middle(axis, sizeA[i], along(from.pan, axis))));
  // B's axes, turned by quarters to go along with A's: which of its own each is, and whether it runs the other way
  const wayB = B[0].way + turn, near = under(to, shown(from, midA)), on = [0, 1].map((i) => { const k = Math.abs(Math.cos(wayB + i * Math.PI / 2 - B[0].way)) > 0.5 ? 0 : 1; return { k, sign: Math.sign(Math.cos(wayB + i * Math.PI / 2 - B[k].way)) }; });
  const sizeB = on.map(({ k }) => bandOf(B[k], to.zoom, wide)), midB = [0, 0], cornerB = [0, 0];
  on.forEach(({ k, sign }, i) => { midB[k] = middle(B[k], sizeB[i], along(near, B[k]) + sign * sizeB[i] / 2); cornerB[k] = midB[k] - sign * sizeB[i] / 2; });
  plan = { b, wayA: A[0].way, wayB, sizeA, sizeB, midA, midB: point(B, midB), cornerB: point(B, cornerB), folds: [...A.map((axis) => +axis.folds), ...on.map(({ k }) => +B[k].folds)] };
  pleats.set(a, plan);
  return plan;
}
const pleat = {
  kind: 'pleat', stages: [13, 13],
  // tracery has no mirrors to be folded along, and is better woven where it can be
  fits: (a, b) => FLOORS.includes(a.fam) && FLOORS.includes(b.fam) && a.fam !== FAMILY.ROOM && b.fam !== FAMILY.INTERLOCK && !((a.fam === FAMILY.TRACERY || b.fam === FAMILY.TRACERY) && weave.fits(a, b)),
  frame({ a, b, share, seconds, layers }) {
    const { wayA, wayB, sizeA, sizeB, midA, midB, cornerB, folds } = pleatOf(a, b), [now, then] = [viewOf(a, seconds), viewOf(b, seconds)], bends = a.fam === FAMILY.INTERLOCK;
    const t = glide(bends ? Math.max(0, (share - STRAIGHT) / (1 - STRAIGHT)) : share), over = ease(0, 1, share), [p, q] = [shown(now, midA), shown(then, cornerB)];
    return {
      stage: 13, morph: t,
      move: [lerp(p[0], q[0], over), lerp(p[1], q[1], over), lerp(now.turn + wayA, then.turn + wayB, over) % FULL, t,
        ...[0, 1].flatMap((i) => [sizeA[i] / now.zoom * (1 - t), sizeA[i], sizeB[i] / then.zoom * t, sizeB[i]]),  ...folds,  ...midA, wayA, 0,  ...midB, wayB, 0],
      layers: bends ? [straightened(layers[0], 1 - ease(0, STRAIGHT, share)), layers[1]] : layers,
    };
  },
};

// ---------- 14. Collapse: whole directions of ribbons shrink to nothing, till what is left of a Penrose tiling is a room ----------
/** The lines on the ground that stand for the Penrose tiling of folds.glsl: five ways, a fifth of a turn apart, and this far from its middle. */
const FIVE = [0, 1, 2, 3, 4].map((m) => polar(1, m * FULL / 5)), OFF = 0.4;
/** When the tiles that go are flat. */
const FLAT = 0.4;
/** Edges that have gone are still so long, as nobody could say on which side of an edge of no length a point is. */
const LEAST = 1e-6;
/** How tiles come to be the faces of cubes that stand across an axis: as landing(). */
function stacking(b, to, starts, at, axis) {
  const facing = faced(axis), { origin, corner } = cubeAt(b, under(to, at)), off = starts - to.turn - facing, round = nearest(off, FULL);
  return { axis, corner3: corner, place: placeIn(b, origin, corner), way: facing + round - Math.PI / 3, angle: 2 * Math.PI / 3, long: [b.side, b.side], turning: Math.abs(off - round) };
}
const collapses = new WeakMap();
/** What is settled for the whole change: which tiles become the cells of the room, and which corner of theirs is where. */
function collapseOf(a, b) {
  const cubes = b.fam === FAMILY.BLOCKS;
  let plan = collapses.get(a);
  if (plan?.b === b) return plan;
  const n = Math.min(a.n, b.n), { change, end } = spanOf(n), half = (change + end) / 2, [from, to] = [viewOf(a, half), viewOf(b, half)];
  // the corner nearest to the middle of the screen, more or less
  const ground = from.pan.map((v) => v / a.tile * 0.4), lines = FIVE.map((g) => Math.ceil(g[0] * ground[0] + g[1] * ground[1] - OFF)), between2 = FIVE.map((g, m) => lines[m] + OFF - g[0] * ground[0] - g[1] * ground[1]);
  const corner = [0, 1].map((i) => a.tile * FIVE.reduce((sum, g, m) => sum + lines[m] * g[i], 0)), at = shown(from, corner);
  // Thin tiles go, of the kind that has to turn least. Their sides are one edge, and another taken the other way round
  let best = null;
  for (let i = 0; i < 5; i++) for (const back of [0, 1]) {
    const facing = i * FULL / 5 - Math.PI / 10 + back * Math.PI;
    for (const land of cubes ? [0, 1, 2].map((axis) => stacking(b, to, facing + from.turn, at, axis)) : [landing(b, to, facing + from.turn, at)]) if (!best || land.turning < best.turning - 1e-6) best = { ...land, facing, pair: back ? [(i + 2) % 5, i + 10] : [(i + 2) % 5 + 10, i] };
  }
  plan = { b, corner, between2, number: lines.reduce((x, y) => x + y), ...best };
  collapses.set(a, plan);
  return plan;
}
/** The five edges on screen, when the middle between the sides of the tiles that go points along `facing` and the angle between them is `apart`. sides: how long those two are, rest: the others. */
function edgesOf({ facing: was, pair }, facing, apart, sides, rest) {
  return FIVE.map((_, m) => {
    const which = pair.findIndex((v) => v % 10 === m), minus = which >= 0 && pair[which] >= 10;
    if (which >= 0) return polar(sides[which] * (minus ? -1 : 1), facing + (which ? 0.5 : -0.5) * apart);
    // the others stay outside those two, one on either side and one square to them
    const off = m * FULL / 5 - was, turned = nearest(off, Math.PI), wide = 0.35 * ease(1.1, 2.1, apart);
    return polar(rest * (Math.round(turned / Math.PI) % 2 ? -1 : 1), facing + off - turned + Math.sign(Math.round((off - turned) * 100) % 157) * (Math.abs(off - turned) > 1.5 ? 0 : wide));
  });
}
const collapse = {
  kind: 'collapse', stages: [14, 14],
  fits: (a, b) => a.fam === FAMILY.PENROSE && b.fam === FAMILY.ROOM,
  frame({ a, b, share, seconds, layers }) {
    const plan = collapseOf(a, b), { corner, between2, number, angle, way, long, place, pair } = plan, [now, then] = [viewOf(a, seconds), viewOf(b, seconds)], t = glide(share), over = ease(0, 1, share);
    const facing = lerp(plan.facing + now.turn, then.turn + way + angle / 2, over), apart = 0.002 + (share < FLAT ? (Math.PI / 5 - 0.002) * (1 - ease(0, FLAT, share)) : (angle - 0.002) * ease(FLAT, 1, share));
    const unit = a.tile / now.zoom, full = long.map((v) => v / then.zoom), grown = ease(0.28, 1, share), sides = full.map((v) => unit * (v / unit) ** grown), open = share >= FLAT ? 100 : 0;
    const [p, q] = [shown(now, corner), shown(then, place)];
    return {
      stage: 14, morph: t,
      move: [lerp(p[0], q[0], over), lerp(p[1], q[1], over), t, Math.min(1, share / 0.32),  ...between2, number, unit, 0.9 * ease(0, 0.2, share) * (1 - ease(0.9, 1, share)),
        ...edgesOf(plan, facing, apart, sides, unit * Math.max(LEAST, 1 - ease(0.3, 1, share))).flat(), pair[0] + open, pair[1],  ...place, way, angle,  ...long, full[0] / sides[0], full[1] / sides[1]],
      layers,
    };
  },
};

/** When the cells stand alone, and the other two kinds of face open up between them. */
const ALONE = 0.66;
/** When edges begin to differ in length. By then a tile's picture must go by its nearest edge alone. */
const BEGIN = 0.21;
/** And how much larger they are then: with everything between them gone, what is far out would rush in otherwise. */
const swell = 1.6;
const stack = {
  kind: 'stack', stages: [15, 15],
  fits: (a, b) => a.fam === FAMILY.PENROSE && b.fam === FAMILY.BLOCKS,
  frame({ a, b, share, seconds, layers }) {
    const plan = collapseOf(a, b), { corner, corner3, axis, between2, number, way, angle, place, pair } = plan, [now, then] = [viewOf(a, seconds), viewOf(b, seconds)], t = glide(share), over = ease(0, 1, share), flat = 0.3;
    const facing = lerp(plan.facing + now.turn, then.turn + way + angle / 2, over), apart = 0.002 + (share < flat ? (Math.PI / 5 - 0.002) * (1 - ease(0, flat, share)) : (angle - 0.002) * ease(flat, 1, share));
    const unit = a.tile / now.zoom, full = b.side / then.zoom, side = unit * (full / unit) ** ease(BEGIN, 1, share) * swell ** (ease(BEGIN, ALONE, share) * (1 - ease(ALONE, 1, share))), [p, q] = [shown(now, corner), shown(then, place)], at = [lerp(p[0], q[0], over), lerp(p[1], q[1], over)];
    if (share < ALONE) return {
      stage: 15, morph: t,
      move: [...at, t, Math.min(1, share / (BEGIN + 0.01)),  ...between2, number, unit, 0.9 * ease(0, 0.2, share) * (1 - ease(0.4, ALONE, share)),
        ...edgesOf(plan, facing, apart, [side, side], unit * Math.max(LEAST, 1 - ease(BEGIN, ALONE, share))).flat(), pair[0] + (share >= flat ? 100 : 0), pair[1],  axis, 0, 0, 0,  b.side, 0, 0, 0],
      layers,
    };
    const edges = [];
    edges[axis] = polar(side * Math.max(LEAST, ease(ALONE, 1, share)), facing + Math.PI);
    edges[(axis + 1) % 3] = polar(side, facing - apart / 2);
    edges[(axis + 2) % 3] = polar(side, facing + apart / 2);
    return { stage: 15, morph: t, move: [...edges.flat(), ...at,  ...corner3, axis,  t, 0, 0, 0,  0, 0, 0, 0,  side, 0, 0, 0,  0, 0, side, 0], layers };
  },
};

// ---------- 16. Drift: the middle of a star goes off, its mirrors swing until they are parallel, and between them open the walls of a room ----------
/** How far from the middle the point is that all is told from. When the middle is out of sight for certain: from then on the leaves need not fit round it any more. */
const NEAR = 0.6, GONE = 0.5;
const drifts = new WeakMap();
function driftOf(a, b) {
  let plan = drifts.get(a);
  if (plan?.b === b) return plan;
  const n = Math.min(a.n, b.n), { change, end } = spanOf(n), when = (share) => lerp(change, end, a.n < b.n ? share : 1 - share), half = when(0.5), [from, to] = [viewOf(a, half), viewOf(b, half)];
  const whole = crossingOf(a, viewOf(a, when(0.15)).pan), A = whole.cuts ? whole : { x: whole.x, count: 2 * whole.count, way: whole.way + Math.PI / (2 * whole.count) };      // (every mirror is the side of a leaf)
  const h = Math.PI / A.count, last = viewOf(b, when(1)), at = viewOf(b, when(0.8)).pan, walls = wallsOf(b);
  const corner = walls.tall ? cornerOf(b, at, walls.tall) : [walls.x, walls.y].map((v, i) => (Math.round(at[i] / v - 0.5) + 0.5) * v), ways = [];
  // which mirror it goes off along, and which way that lies in the room: one of those that take little turning
  for (let i = 0; i < A.count; i++) for (let k = 0; k < (walls.tall ? 6 : 4); k++) {
    const wayA = A.way + h + 2 * h * i, wayB = walls.tall ? Math.PI / 2 + k * Math.PI / 3 : k * Math.PI / 2, off = from.turn + wayA - to.turn - wayB, round = nearest(off, FULL);
    ways.push({ wayA, wayB: wayB + round, k, turning: Math.abs(off - round) });
  }
  const least = Math.min(...ways.map((w) => w.turning)), way = pick(ways.filter((w) => w.turning < least + 0.2), rnd(n, 131)), e = [Math.cos(way.wayB), Math.sin(way.wayB)];
  const wide = walls.tall ?? (way.k % 2 ? walls.x : walls.y), along = (at[0] - corner[0]) * e[0] + (at[1] - corner[1]) * e[1];
  const off = (w) => Math.abs(Math.log(4 * h * last.zoom / w)), step = [wide, ...(2 * wide / last.zoom < 1.35 ? [2 * wide] : []), ...(b.across && !walls.tall ? [wide / 2] : [])].sort((x, y) => off(x) - off(y))[0], much = off(step);      // (a leaf becomes one of its cells, or half of one, or two if that is not so wide that only a few patches would be left)
  // even: when the leaves are as wide as the room's cells. The more they have to change, the longer that takes
  plan = { b, A, h, ...way, place: corner.map((c, i) => c + along * e[i]), wide: step, even: Math.min(1, 0.7 + 0.25 * much) };
  drifts.set(a, plan);
  return plan;
}
const drift = {
  kind: 'drift', stages: [16, 16],
  fits: (a, b) => STARS.includes(a.fam) && b.fam === FAMILY.ROOM,       // (a tracery's cells are so wide that only two or three patches of each would stand on screen)
  wish: fan.wish,
  frame({ a, b, share, seconds, layers }) {
    const { A, h, wayA, wayB, place, wide, even } = driftOf(a, b), [now, then] = [viewOf(a, seconds), viewOf(b, seconds)], over = ease(0, 1, share), t = glide(share);
    const facing = lerp(now.turn + wayA, then.turn + wayB, over), gone = 1.1 * share * share / (share + 0.1), bent = (1 - gone) ** 2 / NEAR, open = ease(0, 1, share);
    const middle = shown(now, A.x), p = [middle[0] + NEAR * Math.cos(now.turn + wayA), middle[1] + NEAR * Math.sin(now.turn + wayA)], q = shown(then, place), free = ease(GONE, even, share);
    const pitch = free < 1 ? Math.exp(lerp(Math.log(2 * h / Math.max(bent, 1e-9)), Math.log(wide / then.zoom), free)) : wide / then.zoom;
    return { stage: 16, morph: t, move: [lerp(p[0], q[0], over), lerp(p[1], q[1], over), facing % FULL, t,  bent, 0.5 * pitch * (1 - open), 0.5 * pitch * open, NEAR,  ...A.x, wayA % FULL, h,  ...place, wayB % FULL, wide], layers };
  },
};

export const CHANGES = [weave, tilt, collapse, stack, drift, fan, pleat];
