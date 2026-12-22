// The camera of each scene, and what the layout does of its own accord: its arms winding, its ball rolling, its disc gliding.
//
// Every scene has a camera of its own, and while two scenes show, two cameras are at work. Nothing is remembered: a scene's whole course is laid down
// from its number, and cameraAt() reads off where it is at a moment. No jerk is possible, as it is only ever made of smooth lines (paths.js) put into one another.
//
// ---------- how a course is made ----------
// A scene picks a `lead`, the move it is about, out of those that suit its layout (MOVES), and never the one the scene before or after it has. The gentler things go on
// under it all the time: some turning, some breathing in and out, some leaning, each at its own random pace and size. All of them overlap.
// Two clocks drive these. `ease` runs all the time, and moves what never goes far. `venture` moves what does go far: glides, dives, and the layout's own motion. It
// stands at 0 while the scene's mirrors come in or go, so that then the camera is at home, where the mirrors can come and go unseen.
// Neither clock runs evenly. At every moment the speed of everything together is worked out as it looks in the corner of the screen, and both clocks are slowed down
// where it would be too much, and hurried on a little where it would be next to nothing. So the speed limit holds whatever a scene picks.
// A scene whose mirrors come in ventures out from home and has no need to return, since the next one covers it up: it can go on gliding or diving to the end.
// A scene whose mirrors go out does all of that backwards, and pulls out from wherever it was. One that does both goes out and returns.
//
// A dive towards an edge or a point that things shrink away to for ever has a clock of its own, `plunge`, which only runs before and while the
// next scene's mirrors come in over this one. Or it runs the other way: a scene comes into sight from deep down, and the camera comes out and out until it is at its usual size. So every scene rests at its usual size, as on main. Then the camera falls in, on and on, and all the while the next scene comes in at its own usual size: one has
// zoomed in without end, and is back where one began. That is all that dives are for: only where there is no end to it, and never while a scene rests.
//
// ---------- where it is ----------
// A place on screen p shows the point  y = turned(-turn, p) * exp(zoom) + pan  of the layout. Two things make up the pan:
//   pan = ground - exp(zoom) * turned(-turn, lean)
// `ground` is a point of the layout, and `lean` where on screen that point is. Zooming and turning go round it. So a dive cannot miss: its ground is the very
// point it dives to, for good, and only the lean brings it into view.
//
// ---------- for a transformation ----------
// A transformation says what it needs of the two cameras in a function of the change's number alone, n for the one from scene n to n + 1, and gives that to `wish`:
//
//   wish((n) => (isMine(n) ? { from: 'free', to: 'carry' } : null));
//
// from is about the camera of the scene that leaves, to about that of the scene that comes. Each is one of
//   'free'      does as it likes. For a scene that nobody has to find in any particular place.
//   'home'      at home at the moment its mirrors have no effect: at the start of the change for `to`, at the end for `from`. The view is then upright on the layout's
//               own middle, but for a turn, and no wider than WIDEST. This is what a layer needs whose fold leaves the picture as it was when its arrival is 0.
//   'carry'     (only for to) the old scene's camera goes on: same place, speed and bend. It turns into the new scene's own over the next
//               minute or so, or longer if that is far from it. The old scene then does without dives and glides, so that it is never far.
//   { carry: [scale, turn, x, y] }   the same, handed over to a layout that lies elsewhere: a point y of the old one is at  turned(turn, y) * scale + [x, y]  in the new.
//               On screen nothing happens at all. Or a function that gives those four numbers, from where the old camera is as the change starts: { ground, lean, zoom, turn }.
//   { spot: { x, y, zoom, turn }, by: 0.4, turns: 6 }   comes to be at this very place when the change has run 0.4 of its way, in full motion, not stopping there. Then it goes its own way.
//               Leave out what does not matter. turns: how many ways round look the same, so that it takes the nearest. Add hold: true to have it stand still there,
//               until the end of its life. Allow it time: it sets out up to 80 seconds before, and half a screen takes 20. over: 130 lets it take longer, both there and on from there.
// What nobody wishes for goes as on main: the mirrors that travel belong to a camera at home, and the other is free.

import { rnd, pick, between } from './random.js';
import { lerp, ease, softMin, exactMin } from './math.js';
import { spline, wander, travel, follow } from './paths.js';
import { spanOf } from './timeline.js';
import { changeAfter, entryAt } from './series.js';
import { scene, FAMILY } from './scenes.js';
import { spin, after } from './ball.js';
import { STILL, join, glided, towards } from './disc.js';
import { spotOf, ENDLESS } from './spots.js';

// Calm comes first. What holds the eye is the mirrors closing in and the patterns turning over, and the camera only has to keep all of it afloat, as on the main branch: there
// the corner of the screen moves by 0.024 half-screens a second as a rule, seldom by more than 0.04, and hardly ever changes its pace. Twice that felt restless.
/**
 * The most that anything may move in the corner of the screen, in half-screens a second, all motions together: at rest, under mirrors that travel, under those that also
 * show what is beneath them larger than it is (LENSES), and on the mirrors that travel, which are fast enough by themselves. And in a dive.
 */
const FASTEST = { rest: 0.042, under: 0.036, enlarged: 0.03, over: 0.026, plunge: 0.085 };
const LENSES = [FAMILY.EYEROWS, FAMILY.INSIDEOUT, FAMILY.SPIRAL, FAMILY.ROSETTE, FAMILY.TWINS, FAMILY.COIL, FAMILY.QUILT, FAMILY.TRACERY, FAMILY.SPHERE, FAMILY.DISC, FAMILY.LAGOONS];
/** And the least, if it can be helped. */
const SLOWEST = 0.02;
/** How far away that corner is taken to be. */
const CORNER = 2;
/** How far in and out a scene is zoomed at the most, as a logarithm: as on the main branch, where a room breathes more than the rest. Only a dive goes further: see `plunge` below. */
const ZOOM = (sc) => (sc.fam === FAMILY.ROOM ? [-0.2, 0.2] : [-0.1, 0.1]);
/** How near a spot has to be when a dive to it begins, in half-screens. To one that is further off the camera starts to drift while the scene still rests, or the dive would be over before it was in sight. */
const NEARBY = 0.8;
/** At home: how far the camera may lean, and how far it may be zoomed out, as a logarithm. With WIDEST in config.js this has to keep it inside the mirrors. */
const HOME = { lean: 0.08, zoom: [-0.08, 0.04] };

/**
 * What suits each kind of layout. leads: the moves it may be about.
 *   glide    over ground that goes on for ever (or as far as `field`), straight on or in long bends; for the disc through hyperbolic space
 *   dive     in to a point of spots.js while the scene changes. Only for layouts that shrink away to nothing somewhere, at an edge or in an eye, so that there is no end to it
 *   turn     round and round, more than otherwise    breathe  far in and far out, slowly
 *   orbit    the middle of the layout goes round the middle of the screen    lean  it wanders off to one side and another
 * lean: how far from the middle of the screen the layout's own may be.
 */
const PLANE = { leads: ['glide', 'glide', 'glide', 'breathe', 'turn'], lean: 0.25 };
const ROUND = { leads: ['turn', 'breathe', 'orbit', 'lean'], lean: 0.5 };
const EYE = { leads: ['dive', 'dive', 'dive', 'orbit', 'turn'], lean: 0.45 };
const HOLES = { leads: ['dive', 'dive', 'dive', 'orbit', 'lean', 'turn'], lean: 0.35 };
const MOVES = {
  [FAMILY.WEDGE]: ROUND, [FAMILY.ORIGAMI]: ROUND, [FAMILY.ROSE]: ROUND,
  [FAMILY.PENROSE]: { ...PLANE, field: 5 }, [FAMILY.TWELVEFOLD]: { ...PLANE, field: 5 },
  [FAMILY.SNOWFLAKE]: ROUND,
  [FAMILY.INSIDEOUT]: ROUND, [FAMILY.SUNFLOWER]: ROUND,
  [FAMILY.SPHERE]: { ...ROUND, lean: 0.35 },
  [FAMILY.SPIRAL]: EYE, [FAMILY.COIL]: EYE, [FAMILY.ROSETTE]: EYE,
  [FAMILY.TWINS]: { ...EYE, leads: ['dive', 'dive', 'lean', 'breathe', 'turn'], lean: 0.35 },
  [FAMILY.EYEROWS]: { ...PLANE, leads: ['glide', 'glide', 'dive', 'dive', 'turn'] },
  [FAMILY.PORTHOLES]: { ...PLANE, leads: ['glide', 'glide', 'dive', 'dive', 'dive'] },
  [FAMILY.LIMIT]: { ...PLANE, leads: ['glide', 'dive', 'dive', 'breathe'] },
  [FAMILY.DISC]: { leads: ['glide', 'glide', 'dive', 'dive', 'dive', 'orbit'], lean: 0.4 },
  [FAMILY.BAND]: { leads: ['glide', 'dive', 'dive', 'breathe', 'turn'], lean: 0.45 },
  [FAMILY.GASKET]: HOLES, [FAMILY.BUBBLES]: HOLES, [FAMILY.COAST]: HOLES,
  [FAMILY.LAGOONS]: { leads: ['orbit', 'lean', 'turn', 'breathe'], lean: 0.4 },
  [FAMILY.VORTEX]: { ...PLANE, leads: ['glide', 'orbit', 'turn', 'breathe'] },
  [FAMILY.BLOCKS]: { ...PLANE, leads: ['glide', 'glide', 'breathe'] },
  [FAMILY.FRACTAL]: { leads: ['turn', 'orbit', 'lean', 'breathe'], lean: 0.35 },
};
/** What suits scene `sc`. Moons and snowflakes stand in a wedge or in a room. */
function movesFor(sc) {
  if (sc.fam === FAMILY.MOONS) return sc.count ? ROUND : PLANE;
  if (sc.fam === FAMILY.SNOWFLAKE && !sc.count) return PLANE;
  if (sc.fam === FAMILY.LIMIT && sc.way === 2) return { ...EYE, leads: ['dive', 'orbit', 'turn'] };
  return MOVES[sc.fam] ?? PLANE;
}

/**
 * Whether the camera may dive while scene n goes: only where the next one's mirrors come in over it. In a transformation both cameras are part of how one pattern turns into the other,
 * and a dive there is only a zoom from nowhere.
 */
const fallsFrom = (n) => { const { change, opens, falls } = changeAfter(n); return !change && !opens && falls || 0; };
/** The same for the way out: whether scene n comes into sight from deep down, as the last one's mirrors open out over it. Either gives for how many seconds it goes on while the scene rests. */
const risesFrom = (n) => { const { change, opens } = changeAfter(n - 1); return !change && opens && entryAt(n).rises || 0; };
/**
 * The move that scene n is about. The odd ones look at the even ones on either side, and pick another. One that has a spot to be at, or whose camera the next scene
 * takes over, stays near the middle, or it would have to hurry back from wherever it had got to.
 */
function leadOf(n) {
  const next = wishFor(n), near = next.from?.spot || next.to === 'carry' || next.to?.carry || wishFor(n - 1).to?.spot;
  let kept = movesFor(scene(n)).leads.filter((lead) => !near || !['dive', 'glide'].includes(lead));
  const spot = ENDLESS.includes(scene(n).fam) ? spotOf(scene(n)) : null, open = fallsFrom(n) || risesFrom(n);
  if (spot) { if (open) return 'dive'; kept = kept.filter((lead) => lead !== 'dive'); }
  const all = kept.length ? kept : ['turn'], taken = n % 2 ? [leadOf(n - 1), leadOf(n + 1)] : [], free = all.filter((lead) => !taken.includes(lead));
  return pick(free.length ? free : all, rnd(n, 73));
}

// ---------- wishes ----------
const wishes = [];
/** Has a transformation say what it needs of the cameras. See above. */
export function wish(ask) { wishes.push(ask); plans.clear(); }
function wishFor(n) {
  for (const ask of wishes) { const found = ask(n); if (found) return found; }
  return changeAfter(n).opens ? { from: 'home', to: 'free' } : { from: 'free', to: 'home' };
}

// ---------- complex numbers: [x, y] ----------
const mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const spun = (p, a) => mul(p, [Math.cos(a), Math.sin(a)]);
/** Two wanders at once. They are kept within a circle. */
function roaming(n, channel, every) {
  const x = wander(n, channel, every), y = wander(n, channel + 1, every * between(0.8, 1.25, rnd(n, 640 + channel)));
  return (t) => { const a = x(t), b = y(t); return [a * Math.sqrt(1 - b * b / 2), b * Math.sqrt(1 - a * a / 2)]; };
}

// ---------- what a scene does, by its two clocks ----------
/** Everything about scene n's motion that is settled once. Returns where all of it is, for any two times of the clocks. */
function motionOf(n) {
  const sc = scene(n), kind = movesFor(sc), lead = leadOf(n), r = (salt) => rnd(n, salt), way = (salt) => (r(salt) < 0.5 ? -1 : 1);
  const { FRACTAL, BLOCKS, DISC, SPHERE, TRACERY, BAND, GASKET, COAST } = FAMILY;

  // turning: one way round, at a rate that comes and goes a little
  const most = lead === 'turn' ? between(0.014, 0.02, r(80)) : lead === 'glide' ? between(0.007, 0.011, r(80)) : between(0.009, 0.015, r(80));
  const hand = way(82), start = r(40) * 6.283;
  const turned = travel(between(25, 45, r(83)), (j) => most * hand * (0.55 + 0.45 * rnd(n, 800 + j)));
  const upright = wander(n, 0, between(35, 55, r(83)));      // cubes only look like cubes while they stand upright

  // breathing: every scene swells and shrinks all the time, over most of what it can bear, in two to three minutes. On the main branch that is a good part of what makes it feel alive.
  // A wave that wanders a little, as a line that only wanders seldom gets far and often all but stops
  const [closest, widest] = ZOOM(sc), share = lead === 'breathe' ? 1 : between(0.8, 1, r(84));
  const low = lerp(closest, widest - share * (widest - closest), sc.fam === DISC && lead === 'glide' ? 0.15 * r(85) : r(85));
  const breathing = (channel, period, at) => { const strays = wander(n, channel, 50); return (x) => 0.85 * Math.sin(6.283 * (x / period + at)) + 0.15 * strays(x); };
  const breath = breathing(1, lead === 'breathe' ? between(90, 125, r(86)) : between(120, 185, r(86)), r(79)), atHome = breathing(2, between(100, 150, r(78)), r(77));

  // leaning, and orbits
  const leaning = roaming(n, 4, between(40, 70, r(87))), homely = roaming(n, 6, 32), far = kind.lean * (lead === 'lean' ? 1.15 : lead === 'orbit' ? 0.3 : lead === 'glide' ? 0.5 : between(0.4, 0.8, r(88)));
  const orbit = lead === 'orbit' || lead === 'dive' && r(109) < 0.35 ? { r: kind.lean * between(0.65, 1, r(89)), at: r(90) * 6.283, rate: way(91) * between(0.022, 0.036, r(92)), flat: between(0.6, 1, r(93)) } : null;

  // gliding: legs of one direction each, some of them only a little different from the last, some a good deal
  const pace = lead === 'glide' ? between(0.016, 0.026, r(94)) : 0.007, bend = r(95) < 0.4 ? 0.25 : between(0.5, 1.3, r(95)), leg = between(30, 50, r(96)), headings = [r(97) * 6.283];
  for (let j = 1; j < 80; j++) headings.push(headings[j - 1] + bend * (2 * rnd(n, 900 + j) - 1));
  const tile = [kind.leads === ROUND.leads ? 0 : pace, 0];
  const over = [Math.cos, Math.sin].map((f) => travel(leg, (j) => tile[0] * f(headings[j]) * (0.75 + 0.5 * rnd(n, 980 + j % 20))));
  const grounded = kind.leads.includes('glide') && ![DISC, BAND].includes(sc.fam) && lead !== 'dive';

  // diving
  const spot = lead === 'dive' ? spotOf(sc) : null;
  const deep = spot ? Math.min(between(0.026, 0.033, r(98)), (spot.floor ?? 9) / 100) : 0, out = spot?.free && r(99) < 0.5 ? -1 : 1;
  const wave = between(50, 90, r(100)), swing = between(0, 0.12, r(101)), distant = spot ? Math.hypot(...spot.at) : 0, into = Math.max(36, 75 * Math.min(NEARBY, distant)), early = Math.max(0, 1 - NEARBY / Math.max(distant, 1e-6)), facing = roaming(n, 8, between(40, 70, r(102)));

  // and what the layout does itself. The arms of a spiral run the way the dive goes, or they would undo each other
  const signed = [FAMILY.SPIRAL, FAMILY.TWINS, FAMILY.EYEROWS, FAMILY.LIMIT, FAMILY.ROSETTE, FAMILY.SUNFLOWER].includes(sc.fam);
  const running = (sc.flowRate ?? 0) * between(0.8, 1.25, r(103)) * ([TRACERY, FAMILY.QUILT, FAMILY.EYEROWS].includes(sc.fam) ? 0.55 : 1) * (!signed ? 1 : spot ? Math.sign(spot.flows ?? out) : way(104)) * (sc.fam === BAND && spot ? 0 : 1), fades = spot?.floor && (spot.flows || spot.still) ? deep : 0;
  const gust = between(20, 40, r(105)), walking = sc.walkSize && !spot ? roaming(n, 10, between(14, 24, r(106))) : null;
  const heading = travel(between(12, 22, r(107)), (j) => (j < 6 ? 0 : 0.05 * (2 * rnd(n, 860 + j) - 1))), straight = r(108) * 6.283;
  const hasBall = [SPHERE, TRACERY].includes(sc.fam), rolls = hasBall && sc.axis[2] === 0;
  const ball = !hasBall ? null : follow((x) => (rolls ? [...spun([1, 0], straight + heading(x)), 0] : sc.axis).map((v) => v * running),
    (v, w, h) => {
      const c = [v[1] * w[2] - v[2] * w[1], v[2] * w[0] - v[0] * w[2], v[0] * w[1] - v[1] * w[0]].map((x) => x * h * h * Math.sqrt(3) / 12);
      const by = v.map((x, i) => (x + w[i]) * h / 2 + c[i]), size = Math.hypot(...by);
      return size < 1e-12 ? [0, 0, 0, 1] : spin(by.map((x) => x / size), size);
    }, after, [0, 0, 0, 1]);
  // the disc glides on in a straight line at first, while its mirrors may still be coming in, because a bent path would also turn it
  const gliding = sc.fam !== DISC || spot ? null : follow((x) => spun([lead === 'glide' ? pace * 0.45 : 0.014, 0], straight + ease(34, 60, x) * heading(x)), glided, join, STILL);

  /** Where everything is, by the two clocks, and a third that only dives go by. */
  return { sc, lead, spot, grounded, plunges: !!spot, fades, at(gentle, venture, plunge = 0, ran = venture) {
    const away = ease(0, 25, venture), s = { turn: sc.fam === BLOCKS ? 0.07 * upright(gentle) : start + turned(gentle), flow: 0, walk: [0, 0], ball: null, glide: null };
    s.zoom = lerp(lerp(HOME.zoom[0], HOME.zoom[1], 0.5 + 0.5 * atHome(gentle)), low + share * (widest - closest) * (0.5 + 0.5 * breath(gentle)), away);
    let lean = leaning(gentle).map((v) => v * far);
    if (orbit) { const a = orbit.at + orbit.rate * gentle, p = [orbit.r * Math.cos(a), orbit.r * orbit.flat * Math.sin(a)]; lean = [lean[0] + p[0], lean[1] + p[1]]; }
    s.lean = mix(homely(gentle).map((v) => v * HOME.lean), lean, away);
    s.ground = grounded ? within([over[0](venture), over[1](venture)], kind.field) : [0, 0];
    // Zoomed in on one eye, the arms round all the others would race by. So there it comes to rest, until the dive has them run for its own ends
    s.flow = fades ? running * ran : running * (venture + 0.4 * gust / 6.283 * Math.sin(6.283 * venture / gust));
    if (spot) {
      const by = plunge, t = Math.min(1, by / 30), gone = by < 30 ? 30 * t ** 4 * (2.5 - 3 * t + t * t) : by - 15;       // gets going over 30 seconds, while the spot moves to the middle: the other way round it would race off
      const x = deep * (gone + swing * wave / 6.283 * Math.sin(6.283 * gone / wave)), whole = spot.floor === undefined ? x : softMin(x, spot.floor, 0.4) - softMin(0, spot.floor, 0.4);
      s.zoom -= out * whole;
      if (spot.flows) s.flow += spot.flows * (x - whole);
      if (spot.glides !== undefined) s.glide = towards(spot.glides, x - whole);
      // the camera is at home on the middle of the layout, with the spot wherever that puts it, and then the spot moves to where it is to be looked at
      const seen = spun(spot.at, s.turn).map((v) => v * Math.exp(-s.zoom)), look = facing(gentle).map((v) => 0.45 * v);
      s.lean = mix([s.lean[0] + seen[0], s.lean[1] + seen[1]], look, 1 - (1 - early * ease(0, 45, venture)) * (1 - ease(0, into, by)));
      s.ground = spot.at;
    }
    if (walking) s.walk = walking(gentle).map((v) => v * sc.walkSize * away);
    if (gliding) s.glide = gliding(venture);
    if (ball) s.ball = ball(venture);
    return s;
  } };
}

/** Keeps a point within `field` of the middle, slowing down gently as it gets there. */
function within(p, field) {
  const r = Math.hypot(...p);
  return !field || r < 1e-6 ? p : p.map((v) => v * (softMin(r, field, 0.5) - softMin(0, field, 0.5)) / r);
}

/** How fast the picture moves in the corner of the screen, at most, while everything goes from s to z in a time h. */
function speedOf(sc, s, z, h) {
  const w = Math.exp(s.zoom), grow = [(s.zoom - z.zoom) / h, (z.turn - s.turn) / h], by = mul(grow, s.lean), slide = spun([(z.ground[0] - s.ground[0]) / h / w, (z.ground[1] - s.ground[1]) / h / w], s.turn);
  const seen = Math.hypot((z.lean[0] - s.lean[0]) / h - by[0] - slide[0], (z.lean[1] - s.lean[1]) / h - by[1] - slide[1]) + CORNER * Math.hypot(...grow);
  return seen + stir(sc, s, z, h, w);
}

/** The same for what a layout does itself. Some of these are only near enough. */
function stir(sc, s, z, h, w) {
  const flow = Math.abs(z.flow - s.flow) / h, off = CORNER + Math.hypot(...s.lean), F = FAMILY;
  const bulge = (R) => (1 + ((CORNER * w + Math.hypot(...planOut(s, w))) / R) ** 2) * R / w;        // on a ball or in a disc of radius R things move faster the further out they are
  switch (sc.fam) {
    case F.SPIRAL: return flow / Math.hypot(...sc.C) * off;
    case F.ROSETTE: return 1.42 * flow / Math.hypot(...sc.C) * off;
    case F.COIL: return flow / Math.hypot(...sc.K) * off;
    case F.LIMIT: return 0.7 * flow * off;
    case F.TWINS: return flow / Math.hypot(...sc.C) * bulge(sc.apart) / 2;
    case F.EYEROWS: return 1.3 * flow / Math.hypot(...sc.C) * sc.R1 / w;
    case F.SPHERE: return flow * bulge(sc.R1) / 2;
    case F.TRACERY: case F.QUILT: return 1.6 * flow * sc.R1 / w;      // where four patches or six meet, what turns in them has to hurry round the corner
    case F.BAND: return flow * sc.R1 / w;
    case F.ROSE: return flow;
    case F.SUNFLOWER: return 0.1 * flow;
    case F.GASKET: case F.COAST: return Math.hypot(z.walk[0] - s.walk[0], z.walk[1] - s.walk[1]) / h * bulge(sc.R1);
    case F.DISC: {
      if (!s.glide || !z.glide) return 0;
      const { a, b } = { a: s.glide, b: z.glide }, by = join([[a[0][0], -a[0][1]], [-a[1][0], -a[1][1]]], b);              // the step between the two
      return Math.hypot(...by[1]) / h * Math.min(bulge(sc.R1), w < 0.5 ? 2 * off : 1e9);
    }
    default: return 0;
  }
}
const planOut = (s, w) => { const p = spun(s.lean, -s.turn); return [s.ground[0] - w * p[0], s.ground[1] - w * p[1]]; };

// ---------- the two clocks ----------
const KNOT = 4;                                             // seconds from one point of the clocks' lines to the next
const plans = new Map();

function planFor(n) {
  const held = plans.get(n), sc = scene(n);
  if (held?.sc === sc) return held;
  const { change: t0 } = spanOf(n - 1), { start: t1, change: t2, end: t3 } = spanOf(n), came = wishFor(n - 1).to, goes = wishFor(n).from;
  const homeFirst = came === 'home', homeLast = goes === 'home', carried = came === 'carry' || came?.carry;
  const motion = motionOf(n), before = scene(n - 1).fam, next = scene(n + 1).fam, falls = motion.plunges ? fallsFrom(n) : 0, rises = motion.plunges ? risesFrom(n) : 0;
  const backwards = homeLast && !homeFirst || !homeFirst && !homeLast && !carried && rnd(n, 110) < 0.5;

  // how far its mirrors are in, at either end of its life. At home it ventures out late, once they are nearly in place
  const inAt = (t) => [Math.min(1, Math.max(0, (t - t0) / (t1 - t0))), Math.min(1, Math.max(0, (t3 - t) / (t3 - t2)))];
  /** How far a dive is under way, at either end of the scene's life: 1 while it falls, or comes up again, and 0 in between. */
  const falling = (t) => (falls ? ease(t2 - falls, t2 - falls + 18, t) : 0), rising = (t) => (rises ? 1 - ease(t1 + rises - 18, t1 + rises, t) : 0);
  const letGo = (home, a) => (home ? ease(LENSES.includes(sc.fam) ? 0.75 : 0.6, 1, a) : 1), limit = (home, a, other) => (home ? lerp(FASTEST.over, FASTEST.rest, ease(0.7, 1, a)) : lerp(LENSES.includes(other) ? FASTEST.enlarged : FASTEST.under, FASTEST.rest, ease(0.85, 1, a)));
  const from = Math.floor(t0 / KNOT) - 3, count = Math.ceil((t3 + 90) / KNOT) - from + 4, gentle = new Array(count).fill(0), first = new Array(count).fill(0), rates = new Array(count).fill(0), depths = new Array(count).fill(0), flown = new Array(count).fill(0), drift = new Array(count).fill(0);
  const order = Array.from({ length: count - 1 }, (_, i) => (backwards ? count - 2 - i : i)), rooms = lattice(sc, motion);

  // Dives go by the plain clock, as they are slow enough by themselves. So they are laid down first: from the middle of the scene's life to either end
  for (let i = 1; i < count; i++) depths[i] = depths[i - 1] + KNOT * falling((from + i - 0.5) * KNOT);
  for (let i = count - 2, up = 0; i >= 0; i--) depths[i] += up += KNOT * rising((from + i + 0.5) * KNOT);
  const deepAt = (t) => spline(depths, t / KNOT - from), fading = 1.5 * motion.fades, onwards = backwards ? -1 : 1;
  let ran = 0, u = 0, v = homeFirst || homeLast ? 0 : 20 * rnd(n, 111), was = 1;
  const seenFrom = backwards ? count - 1 : 0;
  gentle[seenFrom] = u; first[seenFrom] = v;
  for (const i of order) {
    const t = (from + i + 0.5) * KNOT, [a, b] = inAt(t), opens = letGo(homeFirst, a) * letGo(homeLast && (backwards || rooms), b), fall = Math.max(falling(t), rising(t)), still = Math.exp(-fading * deepAt(t)), most = lerp(Math.min(limit(homeFirst, a, before), limit(homeLast, b, next)), FASTEST.plunge, fall);
    let speed = 0;
    for (const ahead of [0, 3, 7]) speed = Math.max(speed, speedOf(sc, motion.at(u + ahead, v + ahead * opens, deepAt(t + onwards * ahead), ran + ahead * opens * still), motion.at(u + ahead + 1, v + (ahead + 1) * opens, deepAt(t + onwards * (ahead + 1)), ran + (ahead + 1) * opens * still), 1));
    const rate = Math.min((rooms && homeFirst && homeLast ? 0.8 : 1) * most / speed, Math.max(1, Math.min(2.2, SLOWEST / speed)));
    was = Math.min(was + 0.05, Math.max(was - 0.1, rate));
    rates[i] = was;
    u += KNOT * was; v += KNOT * was * opens; ran += KNOT * was * opens * still;
    gentle[backwards ? i : i + 1] = u; first[backwards ? i : i + 1] = v; flown[backwards ? i : i + 1] = ran;
  }
  // The texture inside the mirrors drifts along by a clock of its own, which slows down as a dive goes in: there some tiles fill the screen, and what drifts in them is seen that much larger
  for (let i = 1; i < count; i++) drift[i] = drift[i - 1] + KNOT * (motion.spot && !motion.spot.free ? Math.max(0.12, Math.min(1, 1.2 * Math.exp(motion.at(gentle[i], first[i], depths[i]).zoom))) : 1);

  const plan = { sc, n, motion, t0, t1, t2, t3, came, goes, carried };
  const place = (t) => t / KNOT - from;
  plan.gentle = (t) => spline(gentle, place(t));
  plan.venture = (t) => spline(first, place(t));
  plan.plunge = deepAt;
  plan.ran = (t) => spline(flown, place(t));
  plan.drift = (t) => spline(drift, place(t));
  if (homeFirst && homeLast) {
    if (rooms) {                                            // lands in the middle of another cell, just like the one it set out from
      const whole = plan.venture(t3), { ground } = motion.at(0, whole), to = ground.map((x, i) => Math.round(x / rooms[i]) * rooms[i]);
      plan.lands = { whole, to, by: [to[0] - ground[0], to[1] - ground[1]] };
    } else {                                                // goes out and returns the same way, but for all that depends on the other clock
      const last = new Array(count).fill(0);
      for (let i = count - 2; i >= 0; i--) last[i] = last[i + 1] + KNOT * rates[i] * letGo(true, inAt((from + i + 0.5) * KNOT)[1]);
      // at either end one of them is 0, and it has to be 0 exactly there, as the mirrors magnify whatever is left over
      const soft = Math.min(24, spline(first, place(t3)), spline(last, place(t0)));
      plan.venture = (t) => exactMin(spline(first, place(t)), spline(last, place(t)), soft);
    }
  }
  plans.set(n, plan);
  if (plans.size > 40) plans.delete(plans.keys().next().value);
  return plan;
}

/** How far apart the cells of a room lie that look the same, if a scene that glides over them has to be able to end up in the middle of one. */
function lattice(sc, { lead, spot }) {
  const square = [FAMILY.LIMIT, FAMILY.VORTEX].includes(sc.fam) || sc.four && [FAMILY.ROOM, FAMILY.MOONS, FAMILY.INTERLOCK, FAMILY.SWELL, FAMILY.SNOWFLAKE].includes(sc.fam);
  if (spot || !square) return null;
  const size = sc.L1 ?? sc.size;
  return [2 * size, 2 * size * (sc.narrow ?? 1)];
}

// ---------- reading it off ----------
/** Where scene n's own camera is, before anybody's wishes. */
function ownAt(plan, seconds) {
  const v = plan.venture(seconds), s = plan.motion.at(plan.gentle(seconds), v, plan.plunge(seconds), plan.motion.fades ? plan.ran(seconds) : v);
  if (plan.lands) { const { whole, by } = plan.lands, t = ease(0.1, 0.95, v / whole); s.ground = [s.ground[0] + by[0] * t, s.ground[1] + by[1] * t]; }
  return s;
}

/** The same camera over a layout that lies elsewhere: see 'carry' above. */
function handedOver(s, map) {
  if (!Array.isArray(map)) return s;
  const [scale, turn, x, y] = map, ground = spun(s.ground, turn);
  return { ...s, ground: [ground[0] * scale + x, ground[1] * scale + y], zoom: s.zoom + Math.log(scale), turn: s.turn - turn };
}
const between2 = (a, b, t) => ({ ...b, ground: mix(a.ground, b.ground, t), lean: mix(a.lean, b.lean, t), zoom: lerp(a.zoom, b.zoom, t), turn: lerp(a.turn, b.turn, t) });
/** The very same view, told as one of another point of the layout. */
function about(s, ground) {
  const off = spun([ground[0] - s.ground[0], ground[1] - s.ground[1]], s.turn), w = Math.exp(s.zoom);
  return { ...s, ground, lean: [s.lean[0] + off[0] / w, s.lean[1] + off[1] / w] };
}

/** The scene's camera with the wishes of the changes on either side of it granted. */
function stateAt(n, seconds) {
  const plan = planFor(n);
  let s = ownAt(plan, seconds);
  if (plan.carried) {
    plan.map ??= typeof plan.carried === 'function' ? plan.carried(stateAt(n - 1, plan.t0)) : plan.carried;
    if (!plan.joins) {
      // (One that has to be at home when it goes keeps to its own course, and so runs it backwards like any other that does.)
      // The turn it was on is as good as any. So is the place, over ground that goes on for ever. Otherwise it takes as long as there is way to go
      // (A change can ask for a later moment to lie on the old course, `by` as a share of it: where there is but one middle, the new one has to stay near that for long.)
      const by = (plan.came.by ?? 0) * (plan.t1 - plan.t0), t = plan.t0 + Math.max(25, by), a = handedOver(stateAt(n - 1, t), plan.map), b = ownAt(plan, t), round = 2 * Math.PI;
      const on = plan.sc.fam === FAMILY.BLOCKS ? Math.round((a.turn - b.turn) / round) * round : a.turn - b.turn;
      const { x, y } = { x: a.ground[0] - b.ground[0], y: a.ground[1] - b.ground[1] }, shift = plan.motion.grounded && !movesFor(plan.sc).field && plan.goes !== 'home' ? [x, y] : [0, 0], seen = about(a, [b.ground[0] + shift[0], b.ground[1] + shift[1]]);
      const far = Math.hypot(seen.lean[0] - b.lean[0], seen.lean[1] - b.lean[1]) + CORNER * Math.hypot(a.zoom - b.zoom, a.turn - b.turn - on);
      plan.joins = { on, shift, long: Math.min(plan.t3 - plan.t0, Math.max(60, by, far * 1.9 / 0.02)) };
    }
    const { on, shift, long } = plan.joins, t = ease(plan.t0, plan.t0 + long, seconds);
    s.turn += on;
    s.ground = [s.ground[0] + shift[0], s.ground[1] + shift[1]];
    if (t < 1) s = between2(about(handedOver(stateAt(n - 1, seconds), plan.map), s.ground), s, t);      // (not asked for once it no longer counts, or every camera would ask the one before it, for ever)
  }
  for (const [ask, at] of [[plan.came, plan.t0 + (plan.t1 - plan.t0) * (plan.came?.by ?? 0)], [plan.goes, plan.t2 + (plan.t3 - plan.t2) * (plan.goes?.by ?? 0)]]) if (ask?.spot) s = drawnTo(plan, s, ask, at, seconds);
  return s;
}

/** Draws the camera to a spot. What it is off by at that moment is taken away from its whole course, little by little on the way there. */
function drawnTo(plan, s, ask, at, seconds) {
  const { spot, turns = 1, hold = false } = ask, there = ownAt(plan, at), round = 2 * Math.PI / turns;
  if (plan.joins) { there.turn += plan.joins.on; there.ground = [there.ground[0] + plan.joins.shift[0], there.ground[1] + plan.joins.shift[1]]; }
  const zoom = spot.zoom ?? there.zoom, turn = spot.turn === undefined ? there.turn : spot.turn + Math.round((there.turn - spot.turn) / round) * round;
  let lean = there.lean;
  if (spot.x !== undefined) lean = spun([there.ground[0] - spot.x, there.ground[1] - spot.y], turn).map((v) => v * Math.exp(-zoom));
  const off = { zoom: zoom - there.zoom, turn: turn - there.turn, lean: [lean[0] - there.lean[0], lean[1] - there.lean[1]] };
  const far = Math.hypot(...off.lean) + CORNER * Math.hypot(off.zoom, off.turn), t = ease(at - Math.min(ask.over ?? 80, Math.max(40, far * 1.9 / 0.03)), at, seconds) * (ask === plan.came && !hold ? 1 - ease(at + 5, Math.max(at + (ask.over ?? 45), plan.t2 + 20), seconds) : 1);
  const drawn = { ...s, zoom: s.zoom + t * off.zoom, turn: s.turn + t * off.turn, lean: [s.lean[0] + t * off.lean[0], s.lean[1] + t * off.lean[1]] };
  return hold ? between2(drawn, { ...s, ground: there.ground, lean, zoom, turn }, ease(at - 25, at, seconds)) : drawn;
}

/**
 * Where scene n's camera is, and how far its layout has got with its own motion. A pure function: ask for any moment, in any order.
 * @returns ground, lean, zoom, turn: see above. zoom is a logarithm and has no end, nor does the turn.
 *   time: seconds since the scene came to rest, before that below 0    flow: how far arms, strips, petals or panes have run    walk: the pan of a gasket or a coast
 *   ball: how a ball of mirrors is turned, a quaternion    glide: how far a disc has glided, a map as in disc.js
 *   goal: where a room lands that goes as it came, or 0    drift: the clock the material inside the mirrors goes by    lead, spot: what the scene is about
 */
export function cameraAt(n, seconds) {
  const s = stateAt(n, seconds), plan = planFor(n);
  return { ...s, time: seconds - plan.t1, spot: plan.motion.spot, lead: plan.motion.lead, goal: plan.lands ? plan.lands.to : [0, 0], drift: plan.drift(seconds) };
}

/** The pan that goes with it. `spread` is how much larger the layout still is than it will be, each way: a glide goes by its cells, so that they grow and shrink round the middle of the screen. */
export function panOf({ ground, lean, turn, zoom, spot }, spread = [1, 1]) {
  const p = spun(lean, -turn), w = Math.exp(zoom), [a, b] = spot ? [1, 1] : spread;
  return [ground[0] * a - w * p[0], ground[1] * b - w * p[1]];
}
