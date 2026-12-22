// Turns a moment into the numbers the shader needs for one frame. The same moment always gives the same frame, however it was reached.

import { WIDEST, MORPH_START, MORPH_BAND } from './config.js';
import { ease, glide, shrink } from './math.js';
import { spline } from './paths.js';
import { placeOf, spanOf, journeyAt, textureTime } from './timeline.js';
import { scene, FAMILY } from './scenes.js';
import { cameraAt, panOf } from './camera.js';
import { transformOf, opensOut } from './changes/index.js';
import { nearHome, walkOf } from './disc.js';
import { rnd } from './random.js';
import { styleFor, RECIPE } from './materials.js';
import { paletteRamp } from './palette.js';

const FULL = 2 * Math.PI;
/** What is left of x after taking away whole numbers of `every`: GPUs lose sight of small steps in large numbers. */
const rest = (x, every) => x - every * Math.floor(x / every);

/** Where the light on the ball of mirrors comes from: up and to the left of whoever is looking. */
const LAMP = [-0.45, 0.6];

// ---------- the material inside the mirrors ----------
const drifts = new WeakMap();
const DRIFT = 12;                                           // seconds between two points of its line
/** Where scene sc's material is, `age` seconds into its life by its own clock: it slides about in long bends, and turns. */
function materialAt(sc, age) {
  let line = drifts.get(sc);
  if (!line) {
    const n = sc.n, start = [rnd(n, 42) * 40, rnd(n, 43) * 40];
    let heading = rnd(n, 45) * FULL;
    line = [[start[0]], [start[1]]];
    for (let j = 1; j < 32; j++) {
      heading += 0.5 * (2 * rnd(n, 700 + j) - 1);
      line[0].push(line[0][j - 1] + DRIFT * sc.matSpeed * Math.cos(heading));
      line[1].push(line[1][j - 1] + DRIFT * sc.matSpeed * Math.sin(heading));
    }
    drifts.set(sc, line);
  }
  return [...line.map((l) => spline(l, 2 + age / DRIFT)), rnd(sc.n, 44) * FULL + sc.matRotRate * age, sc.scale * Math.exp(0.12 * Math.sin(age * sc.f[3] + sc.ph[0]))];
}

// ---------- endless dives ----------
/**
 * The zoom and turn to draw a scene with. A spiral looks the same from closer by if it is turned to match, and a porthole does without turning, so a camera
 * that has zoomed for ever is brought back to where the same picture shows. Nothing on screen changes, and the numbers stay small.
 * @param {number} corner how far the screen's corner is from its middle
 */
function near(sc, view, corner) {
  const { zoom, turn, spot } = view;
  if (spot?.rings) {                                        // only once the whole screen is inside the porthole
    const { rim, period } = spot.rings, inside = Math.log(0.97 * rim / (corner + Math.hypot(...view.lean)));
    return zoom > inside ? { zoom, turn } : { zoom: zoom + period * Math.ceil((inside - period - zoom) / period), turn };
  }
  const again = sc.fam === FAMILY.COIL ? againOf(sc, sc.K, [2 * sc.band.step, 4]) : [FAMILY.SPIRAL, FAMILY.ROSETTE].includes(sc.fam) ? againOf(sc, sc.C, [2, 2]) : null;
  if (!again) return { zoom, turn };
  const times = Math.round(zoom / again.zoom);
  return { zoom: zoom - times * again.zoom, turn: turn + times * again.turn };
}
const agains = new WeakMap();
/** The least zoom after which a floor, rolled up round a point, looks the same again, and the turn that belongs to it. C: how it is rolled up. every: how often the floor repeats, each way. */
function againOf(sc, [cx, cy], every) {
  let best = agains.get(sc);
  if (best) return best;
  const size = cx * cx + cy * cy;
  best = { zoom: Infinity, turn: 0 };
  for (let i = -24; i <= 24; i++) for (let k = -24; k <= 24; k++) {
    const x = i * every[0], y = k * every[1], zoom = (x * cx + y * cy) / size, turn = (y * cx - x * cy) / size;
    if (zoom > 1e-6 && (zoom < best.zoom - 1e-9 || zoom < best.zoom + 1e-9 && Math.abs(turn) < Math.abs(best.turn))) best = { zoom, turn };
  }
  agains.set(sc, best);
  return best;
}

/**
 * One scene's mirror, camera and material settings.
 * @param {number} arrival   how far this scene has arrived, 0 to 1
 * @param {boolean} over     whether it is the one whose mirrors travel
 * @param {boolean} leaving  whether those are on their way out
 * @param {number} corner    how far the screen's corner is from its middle
 */
function layer(n, seconds, arrival, over, leaving, corner) {
  const sc = scene(n), view = cameraAt(n, seconds), a = arrival, { flow, time } = view;
  // how far from the middle the camera can see. Mirrors start just beyond it, and from there every layout is timed to look equally fast all the way in
  const reach = corner * WIDEST;
  let p0 = [0, 0, 0, 0], p1 = [0, 0, 0, 0], anim = [0, 0, 0, 0], spread = [1, 1];

  // While its mirrors travel, the picture beneath is seen by way of its first tile, so then it has to be the one that is shown. At other times any like it will do.
  const held = over ? { zoom: view.zoom, turn: view.turn } : near(sc, view, corner);
  let { turn } = held, tilt = 0;                            // tilt: a turn of the disc about its own middle, which has to be made before anything else
  const x = glide(a);

  // a wedge: the point where its mirrors meet starts far off screen and travels to the centre
  const wedge = () => {
    const far = reach / Math.sin(Math.PI / sc.count / 2), near = 0.45 * reach;
    return [sc.count, (near + far) * Math.pow(near / (near + far), x) - near, 0, 0];
  };
  // a room: its walls start far off all round the screen and close in. 0.4714 is from the middle of the triangle to its walls, for a
  // room of size 1 (the square has a little more, a narrow room less). Or, like curtains, the nearer pair closes in first, into
  // one long strip, and then the pair across it; on the way out they go in the opposite order
  const walls = (size, narrow = 1) => {
    if (sc.curtains !== (leaving ? 'out' : 'in')) { const now = shrink(reach / (0.4714 * narrow), size, x); spread = [now / size, now / size]; return [now, narrow]; }
    // one pair slows down as the other speeds up, a quarter of the way round a circle, so that together they are always equally fast
    const far = reach / 0.4714, turn = x * Math.PI / 2;
    const tall = shrink(far, size * narrow, Math.sin(turn)), wide = shrink(1.1 * far, size, 1 - Math.cos(turn));
    spread = [wide / size, tall / (size * narrow)];
    return [wide, tall / wide];
  };
  // the plain sort of layout, which goes from one size to another
  const sized = (from, to, bulge = 0) => { const now = shrink(from, to, x, bulge); spread = [now / to, now / to]; return now; };
  // layouts that unroll the plane round an eye start with it so far away, or so large, that this much of their first tile holds the screen
  const faraway = (tile) => reach / (1 - Math.exp(-tile)), close = 0.45;   // close: nearer than this, they no longer shrink
  const lamp = (t) => { const c = Math.cos(t), s = Math.sin(t); return [c * LAMP[0] + s * LAMP[1], c * LAMP[1] - s * LAMP[0]]; };       // it stays put while the camera turns

  if (sc.fam === FAMILY.WEDGE) {
    p0 = wedge();
  } else if (sc.fam === FAMILY.ROOM) {
    const [size, narrow] = walls(sc.L1, sc.narrow);
    p0 = [size, sc.four ? 1 : 0, sc.across ? 1 : 0, narrow];
  } else if (sc.fam === FAMILY.DISC) {
    // the disc starts so large that one tile covers the screen, then shrinks onto it and begins to glide
    const keep = 1 - ease(0.6, 1, a);                       // it centres itself late, when that is only a short way to go
    const { walk, turn: before } = view.glide ? walkOf(over ? view.glide : nearHome(view.glide, sc)) : { walk: [0, 0], turn: 0 };
    p0 = [shrink(reach / sc.margin, sc.R1, x), sc.anchor[0] * keep, sc.anchor[1] * keep, sc.al];
    p1 = [sc.HR, sc.HD, sc.ext, sc.inradius];
    anim = [...walk, 0, 0];
    tilt = before;
  } else if (sc.fam === FAMILY.SPIRAL) {
    // the spiral's centre starts far away, where its map is the identity, and travels in
    p0 = [shrink(faraway(0.5 / Math.hypot(...sc.C)) + close, close, x) - close, rest(flow, 2), 0, 0];
    p1 = [sc.C[0], sc.C[1], sc.dir[0], sc.dir[1]];
  } else if (sc.fam === FAMILY.SPHERE) {
    // the ball starts so large that one triangle covers the screen, then shrinks around it and begins to turn
    const { near, around } = sc.ball, start = reach / Math.tan(Math.asin(near) / 2);
    p0 = [shrink(start, sc.R1, x, reach * reach / start), near, around[1], around[2]];
    p1 = view.ball;
    anim = [...lamp(turn), sc.face[0], sc.face[1]];
  } else if (sc.fam === FAMILY.BUBBLES) {
    // the bubbles start so large that the screen fits in the open middle between them, then close in from all round
    const open = sc.big[0] - sc.big[1];
    p0 = [shrink(reach / open, sc.R1, x), sc.count, sc.big[0], sc.big[1]];
    p1 = [sc.small[0], sc.small[1], sc.heart, open];
  } else if (sc.fam === FAMILY.GASKET) {
    // the gasket starts so large that the screen fits in the open middle of its ring, then closes in and begins to walk
    const open = 1 - 2 * sc.ring;
    p0 = [shrink(reach / open, sc.R1, x), sc.count, sc.ring, 0];
    p1 = [0, 0, 0, 0.45];
    anim = [...view.walk, ...lamp(turn)];
  } else if (sc.fam === FAMILY.BAND) {
    // the strip starts so large that one tile covers the screen, then shrinks onto it and begins to slide. It
    // centres itself late, but only across: along the strip one place is as good as another
    const { al, HR, HD, ext, tilt, step, anchor, margin, inradius } = sc.band;
    p0 = [shrink(reach / margin, sc.R1, x), anchor[0] + rest(flow, 2 * step), anchor[1] * (1 - ease(0.6, 1, a)), al];
    p1 = [HR, HD, ext, inradius];
    anim = [anchor[0], step, tilt, 0];
  } else if (sc.fam === FAMILY.TWINS) {
    // the eyes start so far apart that one tile half-way between them covers the screen, then close in from both sides
    p0 = [shrink(reach / Math.tanh(0.25 / Math.hypot(...sc.C)), sc.apart, x), rest(flow, 2), 0, 0];
    p1 = [sc.C[0], sc.C[1], 0, 0];
  } else if (sc.fam === FAMILY.EYEROWS) {
    // the rows start so large that one tile covers the screen. Its sides are curved, so leave it some room
    p0 = [sized(reach * 4 * Math.hypot(...sc.C), sc.R1), rest(flow, 2), 0, 0];
    p1 = [sc.C[0], sc.C[1], 0, 0];
  } else if (sc.fam === FAMILY.COIL) {
    // the point it winds round starts far away and travels in, as the spiral's does, while the strips slide as the band's do
    const { al, HR, HD, ext, tilt, step, anchor, margin, inradius } = sc.band, wound = Math.hypot(...sc.K);
    p0 = [shrink(faraway(margin / wound) + close, close, x) - close, anchor[0] + rest(flow, 2 * step), anchor[1], al];
    p1 = [HR, HD, ext, inradius];
    anim = [sc.K[0], tilt ? -step : step, anchor[0], sc.K[1]];
  } else if (sc.fam === FAMILY.COAST) {
    // the chain starts so large that the screen fits inside it, then closes in and begins to walk
    const open = Math.min(1 - sc.chain[1], sc.chain[2] - sc.chain[3]);
    p0 = [shrink(reach / open, sc.R1, x), sc.chain[0], sc.chain[1], 0];
    p1 = [sc.chain[2], sc.chain[3], 0, open];
    anim = [...view.walk, 0, 0];
  } else if (sc.fam === FAMILY.MOONS) {
    const [size, narrow] = sc.count ? [] : walls(sc.L1);
    p0 = sc.count ? wedge() : [size, sc.four ? 1 : 0, 0, narrow];
    p1 = [sc.count ? 0 : 1, sc.moon, sc.out, sc.turn];
    anim = [sc.moonlet, sc.out2, 0, 0];
  } else if (sc.fam === FAMILY.INSIDEOUT) {
    // the point it is turned round starts so far away that one cell covers the screen, then travels in. The room keeps in step
    // with it, so that all there is to see is the whole picture shrinking
    const turn = 0.775, far = reach * (1 + 1.03 * turn / (0.4714 * sc.L1)), D = shrink(far + turn, turn, x) - turn;
    p0 = [sc.L1 * Math.hypot(D, turn) / turn, sc.four ? 1 : 0, sc.across ? 1 : 0, 1];
    p1 = [D, 0, 0, 0.25 * p0[0]];
  } else if (sc.fam === FAMILY.ORIGAMI) {
    p0 = wedge();
    p1 = [sc.creases[0], sc.creases[1], sc.creases[2] + 0.06 * Math.sin(time * 0.04 + sc.ph[1]), sc.creases[3]];      // the paper shifts a little
  } else if (sc.fam === FAMILY.PORTHOLES) {
    // the room starts so large that the screen fits in the open middle of a cell, and closes in with its portholes
    const { four, rim, depth, heart, heartDepth } = sc, open = four ? Math.min(0.5, 0.7071 - rim) : Math.min(0.2886, 0.5773 - rim);
    p0 = [sized(reach / open, sc.R1), four ? 1 : 0, rim, depth];
    p1 = [heart, heartDepth, open, 0.15];
  } else if (sc.fam === FAMILY.INTERLOCK) {
    // a room, whose walls only bend once they are on screen
    p0 = [sized(reach / 0.4714, sc.L1), sc.four ? 1 : 0, sc.across ? 1 : 0, 1];
    p1 = [sc.bend * ease(0.4, 1, a), sc.twist, sc.swap, sc.L1];
  } else if (sc.fam === FAMILY.PENROSE) {
    p0 = wedge();
    p1 = [sc.tile * Math.pow(1.6180339887, 8), 0, sc.swap, sc.tile];       // the triangle to start from: each of the 8 cuts makes it smaller by the golden ratio
  } else if (sc.fam === FAMILY.TWELVEFOLD) {
    p0 = wedge();                                           // three times over, tiles are cut into smaller ones: the first cover far more than the screen
    p1 = [sc.whole, 3, sc.swap, sc.tile];
    anim = [sc.shift, 0, 0, 0];
  } else if (sc.fam === FAMILY.LIMIT) {
    // a room. Where its tiles shrink towards the middle they also come out of it for ever, each step twice the size of the one before
    p0 = [sized(reach / (0.4714 * sc.narrow), sc.L1), 1, 0, sc.narrow];
    p1 = [sc.bend, sc.twist, sc.swap, 0.2];
    anim = [sc.way, rest(flow, 1), 0, 0];
  } else if (sc.fam === FAMILY.VORTEX) {
    p0 = [sized(reach / 0.4714, sc.L1), 1, 0, 1];
    p1 = [sc.bend, sc.twist, sc.swap, sc.tile];
    anim = [sc.sides, sc.shift, ...sc.middle];
  } else if (sc.fam === FAMILY.QUILT) {
    // the patches start so large that one tile covers the screen, then close in. Where a square is 1 long, the disc in it is drawn 1.85 times smaller in the middle, and a triangle's 3.06 times
    p0 = [sized(reach * (sc.four ? 1.8542 : 3.0599) / (0.97 * sc.open), sc.R1), sc.four ? 1 : 0, sc.sides, rest(flow, FULL)];
    p1 = [0, 0, 0, 0.35 * sc.open];
  } else if (sc.fam === FAMILY.TRACERY) {
    // the floor starts so large that one of the ball's triangles covers the screen, and turns as the ball does
    const { near, around } = sc.ball, steep = sc.four ? 1.8542 : 3.0599, start = steep * reach / (0.97 * Math.tan(Math.asin(near) / 2));
    p0 = [sized(start, sc.R1), near, around[1], around[2]];
    p1 = view.ball;
    anim = [sc.four ? 1 : 0, 0, ...lamp(turn)];
  } else if (sc.fam === FAMILY.LAGOONS) {
    // the lobes start so large that the middle tile of the middle one covers the screen. 0.8: its sides are curved, so leave it some room
    p0 = [shrink(reach * sc.steep / (0.8 * sc.open), sc.R1, x), sc.power, sc.near, sc.sea];
    p1 = [...sc.c, sc.sides, 0.35 * sc.open];
    anim = [...sc.fork, sc.seaOpen, rest(turn, FULL)];
  } else if (sc.fam === FAMILY.SUNFLOWER) {
    // the flower starts so large that one fold of one seed holds the screen, and shrinks. Its middle never comes quite to the middle of the screen, or it would
    // have to hurry. As it grows, every seed moves on to where the next one was
    const { here, ray, side, margin, middle } = sc.home, whole = Math.floor(flow), keep = 1 - 0.65 * ease(0.6, 1, a);
    p0 = [shrink(reach / margin, sc.R1, x), ...middle.map((v) => v * keep), flow - whole];
    p1 = [whole, 10 * sc.by + sc.ease, sc.swap, 1];
    anim = [...here, ray, side * (1 + 0.15 * ease(0.75, 1, a))];          // (how much the corners of the seeds are rounded: see foldCell)
  } else if (sc.fam === FAMILY.ROSETTE) {
    // its middle starts far away, as the spiral's does, and its tiles only bend once they are on screen
    p0 = [shrink(faraway(0.146 / Math.hypot(...sc.C)) + close, close, x) - close, rest(flow, 2), sc.puff * ease(0.4, 1, a), sc.rows];
    p1 = [...sc.C, sc.swap, 1];
  } else if (sc.fam === FAMILY.SNOWFLAKE) {
    const lean = (sc.lean + 4 * Math.sin(time * 0.05 + sc.ph[1])) * Math.PI / 180;      // its points rise and sink a little
    p0 = sc.count ? wedge() : [sized(reach / 0.4714, sc.size), sc.four ? 1 : 0, 1, 1];
    p1 = [sc.notch, lean, sc.swap, sc.tips * (sc.count ? 1 : sc.four ? 0.70710678 * p0[0] : 0.81649658 * p0[0])];
    anim = [0, 0, sc.count ? 0 : 1, 0];
  } else if (sc.fam === FAMILY.BLOCKS) {
    // a room with three walls, with the stack inside it
    p0 = [sized(reach / 0.4714, sc.L1), sc.big, sc.stack[0], sc.stack[1]];
    p1 = [sc.stack[2], 0, sc.swap, 0.6 * sc.side];
  } else if (sc.fam === FAMILY.ROSE) {
    p0 = wedge();
    p0[2] = sc.heart; p0[3] = flow;
    p1 = [sc.rings[4], sc.rings[5], sc.swap, 0.65];
    anim = sc.rings.slice(0, 4);
  } else if (sc.fam === FAMILY.SWELL) {
    p0 = [sized(reach / 0.4714, sc.L1), sc.four ? 1 : 0, sc.swell * (0.92 + 0.08 * Math.sin(time * 0.06 + sc.ph[1])), sc.dents];      // the cloth breathes a little
    p1 = [sc.tiles, sc.rim, sc.swap, 0.5 * sc.L1 / sc.tiles];
    anim = [...lamp(turn), 0, 0];
  } else {
    p0 = [sc.ks, sc.kc[0] + 0.07 * Math.sin(time * 0.05 + sc.kPhase), sc.kc[1] + 0.07 * Math.cos(time * 0.037 + sc.kPhase), sc.levels];
  }

  // the pan that goes with that zoom and turn, seen from the cell a room is going to land in, if its mirrors are on their way out
  const goal = leaving ? view.goal : [0, 0], ground = [view.ground[0] - goal[0], view.ground[1] - goal[1]];
  const pan = panOf({ ...view, ...held, ground }, spread), whole = panOf({ ...view, ground }, spread);
  const c = Math.cos(tilt), s = Math.sin(tilt), size = Math.exp(held.zoom);
  if (tilt) turn -= tilt;

  return {
    family: sc.fam,
    recipe: sc.recipe,
    p0, p1, anim,
    cam: [c * pan[0] - s * pan[1], s * pan[0] + c * pan[1], rest(turn, FULL), size],
    mat: materialAt(sc, view.drift),
    knobs: sc.knobs,
    lines: [sc.lines[0], sc.lines[1], sc.lines[2], ease(0.1, 0.5, a)],
    camera: { scene: n, x: whole[0] + goal[0], y: whole[1] + goal[1], zoom: view.zoom, turn: view.turn },
  };
}

// The colours between one scene's palette and the next are the same all through a transition, so keep them.
const ramps = new Map();
function rampBetween(from, to) {
  const key = `${from},${to}`;
  let ramp = ramps.get(key);
  if (!ramp) {
    ramp = paletteRamp(scene(from).lch, scene(to).lch);
    ramps.set(key, ramp);
    if (ramps.size > 6) ramps.delete(ramps.keys().next().value);
  }
  return ramp;
}

/** How scene n is coloured. The fractal borrows that from its neighbour. Two of them only ever meet when a pair is pinned, and then they borrow the crystals'. */
const styleOf = (n, neighbour) => styleFor(scene(n), scene(neighbour).recipe === RECIPE.VOID ? { recipe: RECIPE.CRYSTALS } : scene(neighbour));

/**
 * The screen that everything is planned for: how far its corner is from its middle, in halves of its shorter side. Plans go by how much of a scene shows. If they went by
 * the window as it is, all of them would change with it, in the middle of a change. So it comes in a few sizes, and is taken as the next one up: a phone held upright (2.45),
 * 16 : 9 (2.05), 16 : 10 (1.9), ... The larger it is, the further mirrors have to come in the same time.
 */
const SIZES = [1.7, 1.9, 2.05, 2.45, 2.8, 3.2, 4.4, 7];
const roomy = (corner) => SIZES.find((c) => corner <= c) ?? corner;

/** Remembers which size a window is planned for, as that may only change between one change and the next: call what it returns with the time and the corner as it is. */
export function createScreen() {
  let size = 0, last = null;
  return (seconds, corner) => {
    const { n, arrival } = placeOf(seconds);
    if (!arrival || n !== last) { size = roomy(corner); last = n; }
    return size;
  };
}

/**
 * Everything the shader needs to draw a moment. Slot 0 is the scene underneath, slot 1 the one whose mirrors are travelling over it: the next scene
 * closing in, or this one opening out. At rest only slot 0 shows. A pure function.
 * @param {number} corner how far the screen's corner is from its middle, in halves of its shorter side: from createScreen(), if that ever changes
 * @returns what goes to the shader, and for whoever wants to know
 *   seconds, journey, n: the moment, its place in the series, and the scene on screen
 *   camera: one for each scene that shows, in the order of the layers: { scene, x, y, zoom, turn }, the pan in the layout's units, zoom as a logarithm, turn never cut back
 */
export function frameAt(seconds, corner) {
  const { n, arrival } = placeOf(seconds);
  const found = arrival > 0 ? transformOf(n) : null;
  if (found) return transformed(found, n, arrival, seconds, corner);
  // a scene that is going to open out would cover the next one completely until it starts, so till then it is drawn alone
  const leaving = arrival > 0 && opensOut(n);
  const under = leaving ? n + 1 : n, over = leaving ? n : n + 1, overIn = leaving ? 1 - arrival : arrival;
  const layers = [layer(under, seconds, 1, false, false, corner), layer(over, seconds, overIn, true, leaving, corner)];
  return {
    seconds, journey: journeyAt(seconds), n,
    time: textureTime(seconds),
    arrival: overIn,
    morph: ease(MORPH_START, 1, overIn),
    band: MORPH_BAND,
    layers, move: NOTHING,
    camera: layers.slice(0, arrival > 0 ? 2 : 1).map((l) => l.camera),
    styles: [styleOf(under, over), styleOf(over, under)],
    palette: rampBetween(under, over),
  };
}

const NOTHING = new Array(32).fill(0);
/** A moment of a transformation: see changes/index.js. Layer 0 is the scene it is written from, whichever of the two is on screen first. */
function transformed({ change, way }, n, arrival, seconds, corner) {
  const [from, to] = way > 0 ? [n, n + 1] : [n + 1, n], share = way > 0 ? arrival : 1 - arrival;
  const rested = [layer(from, seconds, 1, false, false, corner), layer(to, seconds, 1, false, false, corner)];
  const { stage, move = [], morph = share, layers = rested } = change.frame({ a: scene(from), b: scene(to), way, share, seconds, corner, layers: rested });
  return {
    seconds, journey: journeyAt(seconds), n,
    time: textureTime(seconds),
    arrival: share, morph, stage,
    band: MORPH_BAND,
    layers, move: NOTHING.map((none, i) => move[i] ?? none),
    camera: layers.map((l) => l.camera),
    styles: [styleOf(from, to), styleOf(to, from)],
    palette: rampBetween(from, to),
  };
}

/** What a frame shows: one scene at rest, two with only the mirrors on the move, or two with their textures morphing. */
export const STAGE = { REST: 0, MIRRORS: 1, MORPH: 2 };

/**
 * Which build of the shader draws a frame: its stage, and the layouts and textures it needs, under and over. -1 stands for
 * one that does not show. A build that leaves everything else out is much faster than one that can draw anything.
 */
export function buildFor({ stage: own, arrival, morph, layers: [a, b] }) {
  if (own) return [own, a.family, a.recipe, b.family, b.recipe];
  const stage = arrival <= 0 ? STAGE.REST : morph <= 0 ? STAGE.MIRRORS : STAGE.MORPH;
  return [stage, a.family, a.recipe, stage === STAGE.REST ? -1 : b.family, stage === STAGE.MORPH ? b.recipe : -1];
}

/** The builds scene n needs, from its rest until the next scene has taken over. */
export function buildsOf(n) {
  const here = scene(n), next = scene(n + 1), [a, b] = opensOut(n) ? [next, here] : [here, next];
  const found = transformOf(n);
  if (found) {
    const { change: { stages: [first, last] }, way } = found, [from, to] = way > 0 ? [here, next] : [next, here];
    return [[STAGE.REST, here.fam, here.recipe, -1, -1], ...Array.from({ length: last - first + 1 }, (_, i) => [first + i, from.fam, from.recipe, to.fam, to.recipe])];
  }
  return [[STAGE.REST, here.fam, here.recipe, -1, -1], [STAGE.MIRRORS, a.fam, a.recipe, b.fam, -1], [STAGE.MORPH, a.fam, a.recipe, b.fam, b.recipe]];
}

/** How long a scene has to rest for more shaders to be got ready in it, in seconds: see ahead.js. */
const TIME_ENOUGH = 11;
/** All the builds from the scene n on that is on screen, in the order they are needed, until the next one that rests long enough (`upTo`), its first one too. The first `own` are the scene's own. */
export function buildsUntil(n) {
  const builds = [], own = buildsOf(n).length;
  for (let m = n; ; m++) {
    const [own, ...change] = buildsOf(m), { start, change: end } = spanOf(m);
    builds.push(own);
    if (m > n && end - start >= TIME_ENOUGH) return { builds, own, upTo: m };
    builds.push(...change);
  }
}
