// Scenes: an endless series, each one built from its number alone, so the series can be walked in either direction.

import { rnd, pick, pickByOdds, between } from './random.js';
import { paletteLch } from './palette.js';
import { RECIPE } from './materials.js';
import { ballOf } from './ball.js';
import { bandOf } from './band.js';
import { homeOf } from './seeds.js';
import { lookOf } from './looks.js';

/** The mirror layouts. The numbers match the switch in shaders/folds.glsl. */
export const FAMILY = { WEDGE: 0, ROOM: 1, DISC: 2, SPIRAL: 3, FRACTAL: 4, SPHERE: 5, BUBBLES: 6, GASKET: 7, BAND: 8,
  TWINS: 9, COIL: 10, COAST: 11, MOONS: 12, EYEROWS: 13, INSIDEOUT: 14, ORIGAMI: 15, PORTHOLES: 16,
  INTERLOCK: 17, PENROSE: 18, TWELVEFOLD: 19, LIMIT: 20, VORTEX: 21, QUILT: 22, TRACERY: 23, LAGOONS: 24,
  SUNFLOWER: 25, ROSETTE: 26, SNOWFLAKE: 27, BLOCKS: 28, ROSE: 29, SWELL: 30 };

// ---------- the rules that keep neighbouring scenes different ----------
// Hue and brightness are chained from one scene to the next: always a clear jump in hue, never the same brightness twice
// running. Layouts are chosen so that neither neighbouring scenes nor the changes between them are alike.
/** The layouts that take turns. The fractal is dealt out separately, below. */
const TURNS = Object.values(FAMILY).filter((fam) => fam !== FAMILY.FRACTAL);
/** Layouts that look alike, and so never come next to each other. */
const KIN = [
  [FAMILY.SPIRAL, FAMILY.TWINS, FAMILY.EYEROWS, FAMILY.INSIDEOUT, FAMILY.COIL, FAMILY.VORTEX, FAMILY.SUNFLOWER, FAMILY.ROSETTE],
  [FAMILY.DISC, FAMILY.BAND, FAMILY.COIL, FAMILY.QUILT, FAMILY.LIMIT],
  [FAMILY.WEDGE, FAMILY.ORIGAMI, FAMILY.MOONS, FAMILY.PENROSE, FAMILY.TWELVEFOLD, FAMILY.ROSE, FAMILY.SNOWFLAKE],
  [FAMILY.ROOM, FAMILY.INTERLOCK, FAMILY.BLOCKS, FAMILY.LIMIT, FAMILY.SWELL],
  [FAMILY.SPHERE, FAMILY.TRACERY, FAMILY.SWELL, FAMILY.BUBBLES, FAMILY.PORTHOLES],
  // These stretch the picture a little, and one seen through another would be stretched twice.
  [FAMILY.INTERLOCK, FAMILY.PENROSE, FAMILY.LIMIT, FAMILY.VORTEX, FAMILY.ROSETTE, FAMILY.SWELL, FAMILY.BLOCKS],
  // All of these are full of small round detail, so the change would be a jumble too, and slow to draw.
  [FAMILY.GASKET, FAMILY.BUBBLES, FAMILY.COAST, FAMILY.PORTHOLES, FAMILY.LAGOONS, FAMILY.DISC, FAMILY.COIL, FAMILY.QUILT],
];
const clash = (a, b) => a === b || KIN.some((kin) => kin.includes(a) && kin.includes(b));

const chain = new Map([[0, { hue: 165, key: 0 }]]);
const hueStep = (n) => (70 + rnd(n, 2) * 110) * (rnd(n, 4) < 0.5 ? -1 : 1);

function link(n) {
  let c = chain.get(n);
  if (c) return c;
  if (n > 0) {
    const p = link(n - 1);
    c = { hue: (p.hue + hueStep(n) + 720) % 360, key: (p.key + 1 + Math.floor(rnd(n, 3) * 2)) % 3 };
  } else {
    const q = link(n + 1);
    c = { hue: (q.hue - hueStep(n + 1) + 720) % 360, key: (q.key - 1 - Math.floor(rnd(n + 1, 3) * 2) + 6) % 3 };
  }
  chain.set(n, c);
  return c;
}

/**
 * Which way changes go. A change either has the next scene's mirrors close in, or this scene's own open out and uncover the
 * next. A scene that closed in and then opened out would show the same change twice, the second time backwards. So now and
 * then there is a still scene, whose mirrors never travel: it is uncovered, and then covered up again. After it changes all
 * close in, until a scene somewhere before the next still one, and from there they all open out. Only that one scene does
 * both. It is always a room with four walls, which can come one way and go another: see `curtains` below.
 */
const STRIDE = 9;                                           // one still scene in every nine, 4 to 14 apart
const stillIn = (stretch) => stretch * STRIDE + 1 + Math.floor(rnd(stretch, 50) * (STRIDE - 3));
const stillAt = (n) => stillIn(Math.floor(n / STRIDE)) === n;
/** Most still scenes are fractals, whose mirrors cross in the middle of the screen and cannot travel. */
const fractalAt = (n) => stillAt(n) && rnd(n, 54) < 0.9;

/** The scene where changes turn round, in the stretch between still scenes that n is in, or that starts at n. Never next to a still one. */
function turnOf(n) {
  const own = Math.floor(n / STRIDE), stretch = stillIn(own) <= n ? own : own - 1;
  const from = stillIn(stretch) + 2, to = stillIn(stretch + 1) - 2;
  const turn = from + Math.floor(rnd(stretch, 51) * (to - from + 1));
  return turn !== 0 ? turn : from < 0 ? -1 : 1;             // scene 0 is always a wedge
}
const turnsHere = (n) => turnOf(n) === n;

/**
 * How a layout's mirrors travel, which is what a change looks like. STAR: a burst of straight mirrors sweeps in from one side.
 * EYE: so does a point that everything winds or crowds round. WALLS: straight ones close in from all round. RINGS: round ones do.
 * ROWS: pairs or rows of points draw together.
 */
export const TRAVEL = { STAR: 0, EYE: 1, WALLS: 2, RINGS: 3, ROWS: 4 };
const TRAVELS = [
  [FAMILY.WEDGE, FAMILY.ORIGAMI, FAMILY.PENROSE, FAMILY.TWELVEFOLD, FAMILY.ROSE],
  [FAMILY.SPIRAL, FAMILY.COIL, FAMILY.INSIDEOUT, FAMILY.ROSETTE],
  [FAMILY.ROOM, FAMILY.INTERLOCK, FAMILY.LIMIT, FAMILY.VORTEX, FAMILY.BLOCKS, FAMILY.SWELL, FAMILY.TRACERY, FAMILY.SUNFLOWER],
  [FAMILY.DISC, FAMILY.SPHERE, FAMILY.BUBBLES, FAMILY.GASKET, FAMILY.COAST, FAMILY.PORTHOLES, FAMILY.LAGOONS, FAMILY.QUILT],
  [FAMILY.BAND, FAMILY.TWINS, FAMILY.EYEROWS],
];
/** The same for a layout in scene n: moons and snowflakes come in a wedge or in a room. */
export function travelOf(n, fam) {
  const kind = fam === FAMILY.MOONS ? moonsOf(n) : fam === FAMILY.SNOWFLAKE ? snowflakeOf(n) : null;
  return kind ? (kind.count ? TRAVEL.STAR : TRAVEL.WALLS) : TRAVELS.findIndex((travel) => travel.includes(fam));
}
const sideways = (travel) => travel === TRAVEL.STAR || travel === TRAVEL.EYE;

/** How many scenes a layout stays away for, and how many changes a way of travelling does. */
const LAYOUT_RESTS = 6, TRAVEL_RESTS = 2;

/**
 * How readily a scene takes each layout, against 1 for the rest, so that all are seen about equally often. Rooms and moons also
 * have every place where the changes turn round, which leaves fewer for the others with walls; and there are few with rows.
 */
const LAYOUT_ODDS = {
  [FAMILY.ROOM]: 0.5, [FAMILY.MOONS]: 0.5, [FAMILY.BAND]: 0.6, [FAMILY.TWINS]: 0.7, [FAMILY.EYEROWS]: 0.7,
  [FAMILY.INTERLOCK]: 2, [FAMILY.LIMIT]: 2.5, [FAMILY.VORTEX]: 2.5, [FAMILY.BLOCKS]: 2, [FAMILY.SWELL]: 2.5, [FAMILY.TRACERY]: 2, [FAMILY.SUNFLOWER]: 2,
};

/** Up to `count` scenes whose mirrors travel, from n on in steps of `way`, nearest first, and not past scene 0 coming from above. */
function movers(n, way, count) {
  const list = [];
  for (let i = n + way; list.length < count && (n < 0 || i >= 0); i += way) if (!stillAt(i)) list.push(i);
  return list;
}

// Every scene but a still one has its mirrors travel once, or twice where the changes turn round, and in the order of the scenes.
// So changes differ as long as the scenes on either side of this one do, leaving still ones out.
const layouts = new Map();
function layoutOf(n) {
  let fam = layouts.get(n);
  if (fam === undefined) layouts.set(n, fam = chooseLayout(n));
  return fam;
}

function chooseLayout(n) {
  if (n === 0) return FAMILY.WEDGE;                         // the opening scene
  if (fractalAt(n)) return FAMILY.FRACTAL;
  if (turnsHere(n)) return rnd(n, 52) < 0.5 ? FAMILY.ROOM : FAMILY.MOONS;

  const back = n > 0 ? -1 : 1;                              // scenes are chained outwards from scene 0
  // Of the scenes still to come, only those where the changes turn round are known.
  const recent = Array.from({ length: LAYOUT_RESTS }, (_, i) => n + back * (i + 1)).filter((i) => n < 0 || i >= 0).map(layoutOf);
  const beside = [layoutOf(n + back), ...(turnsHere(n - back) ? [layoutOf(n - back)] : [])];
  const travels = (way) => (stillAt(n) ? [] : movers(n, way, TRAVEL_RESTS).map((i) => (way === back || turnsHere(i) ? travelOf(i, layoutOf(i)) : null)));
  const around = [travels(back), travels(-back)];

  const fresh = (travel, changes) => around.every((list) => !list.slice(0, changes).includes(travel)
    && !(sideways(travel) && list.length && sideways(list[0])));       // nor two in a row from one side, whatever they are
  // In a tight spot, a layout that was seen a little sooner will do, and then a way of travelling that was. But never the same one twice running.
  for (let changes = TRAVEL_RESTS; changes > 0; changes--) {
    const fits = TURNS.filter((turn) => !beside.some((other) => clash(turn, other)) && fresh(travelOf(n, turn), changes));
    for (let rests = LAYOUT_RESTS; rests > 0; rests--) {
      const choice = fits.filter((turn) => !recent.slice(0, rests).includes(turn));
      if (choice.length) return pickByOdds(choice, LAYOUT_ODDS, rnd(n, 1));
    }
  }
  throw new Error(`no layout fits scene ${n}`);
}

// For trying things out: a layout, texture or both that every odd-numbered scene is given, or a pair of layouts, the first for odd-numbered scenes and the
// second for even ones, so that the change out of an odd one goes from the first to the second. See main.js.
let pinned = {};
export function pin(choice) { pinned = choice; scenes.clear(); textures.clear(); }
/** The transformation asked for with ?change=, by name: see changes/index.js. */
export const pinnedChange = () => pinned.change;
let given = () => ({});
/** Has a function say which settings scene n is given, where a transformation needs them: scene() takes `given(n).x ?? what it would pick`. */
export function give(settings) { given = settings; }
const isPinned = (n) => Math.abs(n % 2) === 1;

function family(n) {
  if (pinned.pair) return pinned.pair[isPinned(n) ? 0 : 1];
  const fam = layoutOf(n);
  if (pinned.layout === undefined) return fam;
  if (isPinned(n)) return pinned.layout;
  return fam === pinned.layout || fam === FAMILY.FRACTAL ? pick(TURNS.filter((turn) => turn !== pinned.layout), rnd(n, 1)) : fam;
}
const isFractal = (n) => family(n) === FAMILY.FRACTAL;

/**
 * Which way the change out of scene n goes. False: the next scene's mirrors close in over this one. True: this scene's
 * mirrors open out and uncover the next, which is the same change run backwards. The fractal has no choice: it is
 * always the one underneath.
 */
export function opensOut(n) {
  if (isFractal(n + 1)) return true;
  if (isFractal(n)) return false;
  if (pinned.layout !== undefined || pinned.pair) return rnd(n, 51) < 0.5;       // to see it come and go
  return n >= turnOf(n);
}

// Textures that suit each brightness, dark, medium and light: ribbons, foliage and filigree need a dark ground, crystals a light one.
const TEXTURES_FOR_KEY = (({ RIBBONS, CRYSTALS, FOLIAGE, FILIGREE, VOID, ...rest }) => {
  const any = Object.values(rest);
  return [[RIBBONS, FOLIAGE, FILIGREE, ...any], [CRYSTALS, FOLIAGE, FILIGREE, ...any], [CRYSTALS, ...any]];
})(RECIPE);
// And the ones each layout cannot carry. Bands turn to speckle where tiles shrink away to nothing. Feathers in many small
// tiles become a crowd of staring eyes. Silk is lit from where mirrors cross, which on a ball leaves seams between its
// triangles. Filigree is built to fit its mirrors, and knows only the first four layouts and the band, whose tiles are the disc's.
const UNSUITED = {
  [FAMILY.DISC]: [RECIPE.RIBBONS, RECIPE.STRATA, RECIPE.FEATHERS],
  [FAMILY.SPIRAL]: [RECIPE.RIBBONS, RECIPE.STRATA, RECIPE.FEATHERS],
  [FAMILY.SPHERE]: [RECIPE.SILK, RECIPE.FEATHERS, RECIPE.FILIGREE],
  [FAMILY.BUBBLES]: [RECIPE.STRATA, RECIPE.FILIGREE, RECIPE.CHLADNI, RECIPE.WHIRLPOOLS],
  [FAMILY.GASKET]: [RECIPE.STRATA, RECIPE.FEATHERS, RECIPE.FILIGREE, RECIPE.WHIRLPOOLS],
  [FAMILY.BAND]: [RECIPE.STRATA, RECIPE.FEATHERS],
  [FAMILY.TWINS]: [RECIPE.RIBBONS, RECIPE.STRATA, RECIPE.FEATHERS],
  [FAMILY.COIL]: [RECIPE.RIBBONS, RECIPE.STRATA, RECIPE.FEATHERS],
  [FAMILY.COAST]: [RECIPE.STRATA, RECIPE.FILIGREE],
  [FAMILY.MOONS]: [RECIPE.FILIGREE],
  [FAMILY.EYEROWS]: [RECIPE.RIBBONS, RECIPE.STRATA, RECIPE.FEATHERS],
  [FAMILY.INSIDEOUT]: [RECIPE.RIBBONS, RECIPE.STRATA, RECIPE.FEATHERS, RECIPE.FILIGREE],
  [FAMILY.ORIGAMI]: [RECIPE.FILIGREE],
  [FAMILY.PORTHOLES]: [RECIPE.STRATA, RECIPE.FILIGREE],
  [FAMILY.INTERLOCK]: [RECIPE.FILIGREE],
  [FAMILY.PENROSE]: [RECIPE.FILIGREE],
  [FAMILY.TWELVEFOLD]: [RECIPE.FILIGREE, RECIPE.STRATA],
  [FAMILY.LIMIT]: [RECIPE.FILIGREE, RECIPE.STRATA, RECIPE.FEATHERS],
  [FAMILY.VORTEX]: [RECIPE.FILIGREE, RECIPE.STRATA, RECIPE.FOLIAGE],
  [FAMILY.QUILT]: [RECIPE.RIBBONS, RECIPE.STRATA, RECIPE.FEATHERS, RECIPE.FILIGREE],
  [FAMILY.TRACERY]: [RECIPE.STRATA, RECIPE.FILIGREE],
  [FAMILY.LAGOONS]: [RECIPE.RIBBONS, RECIPE.STRATA, RECIPE.FEATHERS, RECIPE.FILIGREE, RECIPE.WHIRLPOOLS, RECIPE.LABYRINTH],
  [FAMILY.SUNFLOWER]: [RECIPE.STRATA, RECIPE.FEATHERS, RECIPE.FILIGREE],
  [FAMILY.ROSETTE]: [RECIPE.FILIGREE],
  [FAMILY.SNOWFLAKE]: [RECIPE.FILIGREE],
  [FAMILY.BLOCKS]: [RECIPE.FILIGREE],
  [FAMILY.ROSE]: [RECIPE.STRATA, RECIPE.FILIGREE],
  [FAMILY.SWELL]: [RECIPE.STRATA, RECIPE.FOLIAGE, RECIPE.FEATHERS, RECIPE.FILIGREE],
};

/**
 * How readily a scene takes each texture, against 1 for the rest. Those that suit few layouts or brightnesses would hardly be
 * seen otherwise. These bring every texture about halfway to an equal share, between 2.5 and 4.4 scenes in a hundred: all the
 * way would have feathers and strata fill the few layouts they suit.
 */
const ODDS = {
  [RECIPE.RIBBONS]: 3.3, [RECIPE.FEATHERS]: 1.85, [RECIPE.STRATA]: 2.3, [RECIPE.FILIGREE]: 3.8, [RECIPE.FOLIAGE]: 1.3,
  [RECIPE.CRYSTALS]: 1.2, [RECIPE.WHIRLPOOLS]: 1.2, [RECIPE.SILK]: 1.05, [RECIPE.CHLADNI]: 1.05,
};

// The texture is chained too, outwards from scene 0: never the same one twice running.
const textures = new Map();
function textureOf(n) {
  if (family(n) === FAMILY.FRACTAL) return RECIPE.VOID;     // it paints with light
  if (pinned.texture !== undefined && isPinned(n)) return pinned.texture;
  if (n === 0) return RECIPE.RIBBONS;                       // the opening scene
  let texture = textures.get(n);
  if (texture === undefined) {
    const last = textureOf(n > 0 ? n - 1 : n + 1), unsuited = UNSUITED[family(n)] ?? [];
    texture = pickByOdds(TEXTURES_FOR_KEY[link(n).key].filter((r) => r !== last && !unsuited.includes(r)), ODDS, rnd(n, 5));
    textures.set(n, texture);
  }
  return texture;
}

/** How much of each texture fits one mirror cell. Filigree is built to its cell: its number only spaces out the light that plays on it. */
const DENSITY = [2.0, 3.1, 4.4, 3.0, 2.0, 0, 3.2, 4.6, 2.2, 1,
  2.5,   // chladni
  3.0,   // quasicrystal
  2.4,   // marble
  2.2,   // agate
  3.4,   // spots
  2.4, 3.4, 1.7, 2.2, 2.4, 1.7, 1.6, 2.4, 2.0,   // girih, knots, frost, blooms, caustics, veins, whirlpools, shells, beads
];
/** Hyperbolic tilings: p-sided tiles meeting q to a corner. */
const DISCS = [[7, 3], [8, 3], [5, 4], [6, 4], [4, 5], [5, 5], [4, 6], [6, 6], [3, 7], [3, 8], [10, 3], [12, 3], [8, 4], [5, 6], [4, 8], [4, 12]];
/** The same for the band, and whether its middle line runs slantwise, from corner to corner, instead of along a tile's side. */
const BANDS = [[8, 3, false], [10, 3, false], [12, 3, false], [4, 5, false], [4, 6, false], [6, 4, false], [6, 6, false], [8, 4, false],
               [6, 4, true], [4, 8, true], [6, 6, true]];

/**
 * Balls of mirrors: how many mirrors cross at each kind of corner, and how big the ball can be. The first has the mirrors
 * of a twenty-sided die, the second a cube's, the last a pyramid's. The others are globes: meridians meeting at two poles,
 * and an equator.
 */
const BALLS = [
  { orders: [2, 3, 5], size: [0.85, 1.35] },
  { orders: [2, 3, 4], size: [0.75, 1.1] },
  { orders: [2, 2, 6], size: [0.8, 1.1] },
  { orders: [2, 2, 8], size: [0.85, 1.2] },
  { orders: [2, 2, 5], size: [0.8, 1.1] },
  { orders: [2, 2, 10], size: [0.9, 1.25] },
  { orders: [2, 3, 3], size: [0.75, 1.05] },
];

/** How large each texture is drawn on a ball, against the size of its triangles. Bands need far more room than the rest. */
const ROOM_ON_BALL = [2.2, 1.6, 6.6, 1.6, 2.2, 0, 2.2, 2.2, 2.2, 0,
  2.2,   // chladni
  2.2,   // quasicrystal
  2.2,   // marble
  2.2,   // agate
  2.2,   // spots
  2.2, 2.2, 2.0, 2.2, 2.2, 2.0, 2.0, 2.2, 2.0,   // girih, knots, frost, blooms, caustics, veins, whirlpools, shells, beads
];


/**
 * Arrangements of bubbles inside a round wall of radius 1, as many of each size as `count`. Each ring is [how far out, radius];
 * the small ones sit between the big ones. They may touch, the wall too, but never cross.
 */
const BUBBLES = [
  { count: 6, big: [0.65, 0.28], small: [0.85, 0.1], heart: 0.27 },
  { count: 5, big: [0.6, 0.32], small: [0.83, 0.12], heart: 0 },
  { count: 8, big: [0.72, 0.22], small: [0.89, 0.07], heart: 0.38 },
  { count: 4, big: [0.56, 0.36], small: [0.8, 0.15], heart: 0 },
  { count: 3, big: [0.58, 0.34], small: [0.69, 0.24], heart: 0.17 },
  { count: 12, big: [0.785, 0.165], small: [0.925, 0.045], heart: 0.52 },
  { count: 7, big: [0.68, 0.26], small: [0.875, 0.085], heart: 0.32 },
  { count: 10, big: [0.75, 0.2], small: [0.91, 0.06], heart: 0.46 },
  { count: 6, big: [0.74, 0.17], small: [0.74, 0.17], heart: 0.4 },
  { count: 4, big: [0.63, 0.27], small: [0.63, 0.17], heart: 0.28 },
];

/** How many arms run from one of the twin eyes to the other, and how far round they wind. Even numbers, or the arms would not meet. */
const TWINS = [[12, 4], [8, 6], [16, 0], [10, 10], [20, 6], [6, 2], [12, 8], [14, 2]];
/** The same for rows of eyes. These have to be multiples of 4. */
const EYEROWS = [[8, 4], [12, 0], [8, 8], [12, 4], [4, 4], [8, 0], [12, 8]];

/**
 * Coils: a tiling, as for the band, how tightly its strips are wound, and how many wind inwards. With none, strips close up into
 * rings. Not wound at all, they run straight into the middle.
 */
const COILS = [
  { tiling: [8, 3, false], wound: 1.5, inwards: 0 },
  { tiling: [6, 4, false], wound: 1.3, inwards: 1 },
  { tiling: [10, 3, false], wound: 0, inwards: 1 },
  { tiling: [12, 3, false], wound: 1.4, inwards: -2 },
  { tiling: [4, 6, false], wound: 1.2, inwards: 0 },
  { tiling: [6, 4, true], wound: 0, inwards: 2 },
  { tiling: [12, 3, false], wound: 2, inwards: -1 },
  { tiling: [6, 6, true], wound: 0, inwards: 3 },
  { tiling: [8, 4, false], wound: 1.6, inwards: 1 },
];

/** Chains of round mirrors for a coast: how many of each kind, the radius of the first, which lie 1 from the middle, and how far out the others do. */
const COASTS = [[5, 0.42, 0.6], [4, 0.5, 0.55], [3, 0.6, 0.45], [6, 0.3, 0.75], [8, 0.25, 0.8], [7, 0.33, 0.72], [6, 0.4, 0.62]];

/**
 * Moons. Those with a count are wedges, with a ring of rosettes of `moon` points `out` from the middle, and round each of those maybe
 * smaller ones, `out2` from it. The rest are rooms with a rosette in every cell, also of kinds that could never fill a floor by themselves.
 */
const MOONS = [
  { count: 6, moon: 5, out: 0.62 }, { count: 5, moon: 8, out: 0.75, moonlet: 6, out2: 0.3 }, { count: 8, moon: 7, out: 0.8, moonlet: 5, out2: 0.22 },
  { count: 4, moon: 6, out: 0.7, moonlet: 5, out2: 0.28 }, { count: 7, moon: 4, out: 0.75 },
  { moon: 7, four: true, size: 1.05 }, { moon: 5, four: false, size: 1.0 }, { moon: 10, four: false, size: 1.2 }, { moon: 8, four: true, size: 1.15 }, { moon: 9, four: true, size: 1.2 },
];

/** The moons in scene n. Where the changes turn round they have to be in a room with four walls. */
const moonsOf = (n) => pick(turnsHere(n) ? MOONS.filter((moons) => moons.four) : MOONS.filter((moons) => given(n).four === undefined || moons.count || moons.four === given(n).four), rnd(n, 10));

/** Ways to fold paper: the wedge it starts from, then how many creases, how far out the first is, the angle between two, and how much nearer each one is than the last. */
const ORIGAMI = [[6, 5, 0.55, 1.05, 0.62], [5, 7, 0.5, 2.1, 0.75], [8, 4, 0.6, 0.79, 0.5], [3, 8, 0.6, 1.26, 0.7], [4, 6, 0.45, 1.57, 0.6], [7, 5, 0.5, 1.4, 0.7]];

/**
 * Portholes: whether the room has four walls or three, the radius of the portholes (walls are 1 long), and how deep each is before its
 * next ring. Some have another in the middle of each cell.
 */
const PORTHOLES = [
  { four: true, rim: 0.36, depth: 0.9, heart: 0, size: 1.4 },
  { four: false, rim: 0.36, depth: 0.7, heart: 0, size: 1.7 },
  { four: true, rim: 0.45, depth: 0.6, heart: 0, size: 1.3 },
  { four: true, rim: 0.4, depth: 0.5, heart: 0.28, size: 1.6 },
  { four: false, rim: 0.3, depth: 0.5, heart: 0.25, size: 1.9 },
  { four: false, rim: 0.45, depth: 0.5, heart: 0, size: 1.5 },
];

/**
 * Interlocking tiles: the room they are made from, its size, how far its walls bend, and how far the picture in each tile is turned.
 * Both stretch the picture, turning most of all in the smallest tiles. These are as far as they go without stretching it past 3.
 */
const INTERLOCKS = [
  { four: true, across: true, size: 0.95, bend: 0.46, twist: 0.05 },   // four tiles turn about a point
  { four: false, across: true, size: 1.05, bend: 0.6, twist: 0.08 },  // six
  { four: false, across: false, size: 0.62, bend: 0.38, twist: 0.3 }, // three
  { four: true, across: false, size: 0.6, bend: 0.33, twist: 0.42 },  // two
];

/**
 * Twelvefold tilings: how long a tile's sides are, what is left uncut (1 the six-sided middle of each wheel, 2 whole wheels, as great
 * twelve-sided tiles), which way the wheels lie, and how many mirrors the wedge has: six put a wheel in the middle, three a triangle.
 */
const TWELVEFOLDS = [
  { tile: 0.36, whole: 2, shift: 0 }, { tile: 0.3, whole: 2, shift: 1, count: 3 }, { tile: 0.44, whole: 2, shift: 0, count: 3 },
];
/**
 * Limits: whether tiles shrink towards all four walls (0), two of them (1) or the middle (2), how large a cell is, how far sides are bent
 * and the picture in each tile is spun. Both stretch the picture, and this is as far as they go without stretching it past 3.
 */
const LIMITS = [
  { way: 0, size: 2.1, bend: 0.6, twist: 0.1 },
  { way: 1, size: 2.7, narrow: 0.5, bend: 0.6, twist: 0.1 },
  { way: 0, size: 2, bend: 0, twist: 0 },
  { way: 2, size: 1.7, bend: 0.6, twist: 0.1 },
];

/**
 * Vortices: how many slices the plane is cut into, which has to be even, and by how many tiles one half is slid along. With one there are
 * two arms winding from the middle, with more they turn back round two centres. middle: where a tile's middle is taken to be, as a share of
 * the way from its base to its tip, and the height of the shape it is pressed into. bend and twist as above.
 */
const VORTICES = [
  { sides: 12, shift: 1, size: 3, tile: 0.42, bend: 0, twist: 0, middle: [0.3, 0.26] },
  { sides: 8, shift: 1, size: 2.4, tile: 0.36, bend: 0.7, twist: 0.15, middle: [0.277, 0.358] },
  { sides: 8, shift: 2, size: 2.8, tile: 0.42, bend: 0.4, twist: 0.1, middle: [0.277, 0.358] },
  { sides: 10, shift: 3, size: 3, tile: 0.36, bend: 0.5, twist: 0.1, middle: [0.295, 0.29] },
  { sides: 12, shift: 4, size: 3.2, tile: 0.36, bend: 0.3, twist: 0.1, middle: [0.3, 0.26] },
];

/** Quilts: square patches or triangles, their tiling (sides, and how many tiles meet at a corner, which has to be even), and how long a patch is. */
const QUILTS = [
  { four: true, tiling: [8, 4], size: 1.25 }, { four: false, tiling: [6, 6], size: 1.9 }, { four: true, tiling: [4, 8], size: 1.3 },
  { four: false, tiling: [9, 4], size: 1.7 }, { four: true, tiling: [12, 4], size: 1.5 }, { four: true, tiling: [8, 6], size: 1.1 },
];

/** Traceries: which ball, whether it is unrolled over squares or triangles, and how long those are. */
const TRACERIES = [
  { ball: 1, four: true, size: 1.35 }, { ball: 0, four: false, size: 2.0 }, { ball: 0, four: true, size: 1.6 },
  { ball: 6, four: false, size: 1.5 }, { ball: 3, four: true, size: 1.5 }, { ball: 2, four: false, size: 1.7 },
];

/**
 * Julia sets for lagoons: the power, and c, which brings 0 back to itself in two steps, then a distance that tells the middle lobe from those that move into
 * it, the tiling in the lobes, how many sides the tiles of the sea around have (always four to a corner), and the size of it all. (Those where it takes three steps,
 * such as Douady's rabbit, take twice as long to draw.)
 */
const LAGOONS = [
  { power: 2, c: [-1, 0], near: 0.8, tiling: [6, 6], sea: 6, size: 1.1 },
  { power: 4, c: [-1, 0], near: 0.8, tiling: [8, 4], sea: 8, size: 1.05 },
  { power: 6, c: [-1, 0], near: 0.83, tiling: [6, 6], sea: 12, size: 1.0 },
  { power: 3, c: [0, 1], near: 0.8, tiling: [6, 6], sea: 6, size: 1.0 },
];

/** How far the sides of a hyperbolic tile lie from its middle: `sides` of them, with `meet` tiles at every corner. */
function openOf([sides, meet]) {
  const ratio = Math.cos(Math.PI / meet) / Math.sin(Math.PI / sides), HR = 1 / Math.sqrt(ratio * ratio - 1);
  return Math.sqrt(1 + HR * HR) - HR;
}

/**
 * Sunflowers: how large the seeds are, how wide the middle is where they are smaller (a larger number is a narrower one), and whether every second seed
 * or every third is of the other kind. swap: 1 for light and dark to change places in those.
 */
const SUNFLOWERS = [
  { size: 0.16, ease: 0.15, by: 3, swap: 1 },
  { size: 0.25, ease: 0.15, by: 3, swap: 1 },
  { size: 0.13, ease: 0.08, by: 3, swap: 1 },
];

/** Rosettes: how many spirals of petals run one way and the other, and how far each petal bulges out. Past 0.17 they would be stretched. */
const ROSETTES = [
  { arms: [8, 8], puff: 0.16, swap: 0 },
  { arms: [5, 8], puff: 0.16, swap: 0 },
  { arms: [8, 13], puff: 0.16, swap: 0 },
  { arms: [5, 5], puff: 0.16, swap: 0 },
  { arms: [12, 12], puff: 0.16, swap: 1 },
  { arms: [8, 5], puff: 0.16, swap: 1 },
];

/**
 * Snowflakes: the wedge or the room each stands in, how far out its points reach, how far out the notches between them are, as a share of that, and how
 * steep the points on its sides are. In the first room they are just large enough to touch, and what is left between them is snowflakes too.
 */
const SNOWFLAKES = [
  { count: 6, tips: 0.95, notch: 0.57735, lean: 60, swap: 1 },
  { four: false, size: 1.1, tips: 1, notch: 0.57735, lean: 60, swap: 1 },
  { count: 5, tips: 1.0, notch: 0.5, lean: 60, swap: 1 },
  { four: true, size: 1.5, tips: 0.8, notch: 0.6, lean: 60, swap: 1 },
  { count: 8, tips: 1.0, notch: 0.65, lean: 75, swap: 0 },
  { count: 4, tips: 1.1, notch: 0.5, lean: 80, swap: 1 },
  { four: false, size: 1.2, tips: 1, notch: 0.7, lean: 70, swap: 1 },
];

/** The snowflake in scene n. One change can only make those that stand alone or in a square. */
const snowflakeOf = (n) => pick(SNOWFLAKES.filter((kind) => !given(n).starred || kind.count || kind.four), rnd(n, 10));

/**
 * Stacks of blocks: how many small cubes wide a big one is, how many are bitten out of its corner, how large a cube stands in the bite, and
 * how large a stud is in the hollows. Then the length of a small cube's edge.
 */
const BLOCKS = [[1, 0, 0, 0, 0.62], [2, 1, 0, 0, 0.5], [3, 2, 1, 0, 0.42], [3, 1, 0, 1, 0.42], [4, 2, 1, 2, 0.36], [4, 3, 2, 1, 0.36]];

/** Rose windows: how large the middle is, the wedge it lies in, and its rings from the middle out, written as foldRose in folds.glsl reads them. */
const ROSES = [
  { heart: 0.32, count: 6, rings: [1121, 2166, 1241, 2248, 5241, 2246] },
  { heart: 0.3, count: 6, rings: [3081, 4124, 1161, 2245, 1321, 2326] },
  { heart: 0.4, count: 5, rings: [2105, 1201, 4204, 3201, 2306, 1301] },
  { heart: 0.26, count: 7, rings: [1141, 3141, 2287, 1281, 2286, 1281] },
  { heart: 0.5, count: 6, rings: [4123, 1241, 2248, 3241, 2246, 1241] },
];

/** Swelling cloths: the room the balls stand in and how many tiles go across it, how large the balls are, how far they swell, and whether every other one is a hollow. */
const SWELLS = [
  { four: true, size: 1.2, tiles: 5, rim: 0.48, swell: 0.7, dents: 0 },
  { four: false, size: 1.05, tiles: 4, rim: 0.46, swell: 0.7, dents: 0 },
  { four: true, size: 1.9, tiles: 7, rim: 0.44, swell: 0.78, dents: 0 },
  { four: true, size: 0.95, tiles: 3, rim: 0.46, swell: 0.7, dents: 1 },
  { four: false, size: 1.5, tiles: 7, rim: 0.46, swell: 0.75, dents: 1 },
];

/** How many folds a fractal has. Each one adds a finer crop of lights, so this is how many dots there are: few to a great many. */
const FRACTAL_LEVELS = [4, 5, 6, 7];

// ---------- settings of the textures ----------
/**
 * Pairs of notes for the singing plate, whose figures go well together: waves of m and n to a plate, then of another m and n.
 * A minus sign sets the crossed waves against each other, which puts stars of still lines where the others have rings.
 */
const CHORDS = [
  [5, 1, 3, 3], [5, 1, 3, 1], [-5, 1, 3, 1], [5, 3, 5, 1], [-5, 3, 5, 1], [-3, 1, 5, 3],
  [3, 0, 4, 1], [-3, 0, 4, 1], [4, 2, 4, 0], [-4, 2, 4, 0], [4, 2, 2, 0],
];

/**
 * How many waves cross in a quasicrystal, and how much closer together they run in some layouts: closer where a cell is
 * large, so that whole rosettes fit in it, and wider apart where cells are many and small.
 */
const WAVES = [4, 5, 5, 6, 7];
const CLOSER = { [FAMILY.WEDGE]: 1.5, [FAMILY.BUBBLES]: 1.3, [FAMILY.SPIRAL]: 0.8, [FAMILY.DISC]: 0.7, [FAMILY.GASKET]: 0.7, [FAMILY.BAND]: 0.7 };

/**
 * Ways to marble paper: how far a comb with all its teeth drawn one way pulls the ink, the same for one whose teeth go up and
 * down by turns, how far the stylus turns its curls, and how drawn out the drops were before. The first is the close arches
 * of nonpareil, then chevrons, then curls in lightly combed ink, then curls among round drops.
 * Small tiles only suit the last two, and the spiral all but the first.
 */
const MARBLING = [[0.8, 0, 0, 1.8], [0, 0.45, 0, 1.8], [0.3, 0, 2.6, 1.4], [0, 0, 2, 1.1]];

/**
 * The texture's own settings in scene n: four numbers, whose meaning is up to its recipe.
 * @param {object} look the way this texture comes out here, for those that have several: see looks.js
 */
function knobsOf(n, texture, fam, key, look) {
  const small = [FAMILY.DISC, FAMILY.GASKET, FAMILY.BAND, FAMILY.COIL].includes(fam);      // layouts with many small tiles
  switch (texture) {
    // a wedge's middle rosette, which motif comes first, and how large they are
    case RECIPE.FILIGREE: return [between(0.28, 0.4, rnd(n, 7)), Math.floor(rnd(n, 8) * 3), between(0.32, 0.48, rnd(n, 9)), 0];
    case RECIPE.CHLADNI: return pick(CHORDS, rnd(n, 7));
    // how many waves, and how close together; the rest is up to its look
    case RECIPE.QUASICRYSTAL: return [pick(WAVES, rnd(n, 7)), between(10, 14, rnd(n, 8)) * (CLOSER[fam] ?? 1), look.knobs[2], look.knobs[3]];
    case RECIPE.MARBLE: {
      const pull = between(0.85, 1.2, rnd(n, 8)), [comb, zigzag, curl, drawn] = pick(MARBLING.slice(small ? 2 : fam === FAMILY.SPIRAL ? 1 : 0), rnd(n, 7));
      return [comb * pull, zigzag * pull, curl * pull, drawn];
    }
    // how many bands, how many of the hearts are hollow, how small their crystals are, and how lobed the nodules are
    case RECIPE.AGATE: {
      const room = fam === FAMILY.WEDGE || fam === FAMILY.BUBBLES ? 1 : fam === FAMILY.ROOM ? 0.8 : 0.62;
      return [between(5.5, 8, rnd(n, 7)) * room, between(0.3, 0.8, rnd(n, 8)), between(9, 13, rnd(n, 9)), between(0.15, 0.75, rnd(n, 17))];
    }
    // how large solid spots are, how readily they open into rosettes or run into bars, and the skin: 0 fur, 1 scales, 2 dark scales
    case RECIPE.SPOTS: {
      const skin = rnd(n, 18) < [0.65, 0.25, 0][key] ? 2 : rnd(n, 19) < 0.5 ? 1 : 0;
      return [between(0.22, 0.32, rnd(n, 7)), between(-0.05, 0.35, rnd(n, 8)), between(-0.2, 0.2, rnd(n, 9)), skin];
    }
    default: return look?.knobs ?? [0, 0, 0, 0];
  }
}

// ---------- one scene, from its number alone ----------
const scenes = new Map();

/**
 * Four walls can close in from all round, or like curtains, one pair and then the other. A room does one of them on its way in
 * and the other on its way out, so that where the changes turn round, it does not go as it came.
 */
const curtainsOf = (n) => (rnd(n, 53) < 0.5 ? 'in' : 'out');

/**
 * Everything fixed about scene n: its mirror layout and that layout's dimensions, its texture and colours,
 * and the rates of its slow motions. Its camera is in camera.js, and what changes over time in frame.js.
 */
export function scene(n) {
  let sc = scenes.get(n);
  if (sc) return sc;

  const c = link(n), fam = family(n);
  sc = { n, fam };
  sc.key = fam === FAMILY.FRACTAL ? 0 : c.key;              // the fractal paints with light, so it is always dark

  const texture = textureOf(n);
  sc.recipe = texture;
  sc.lch = paletteLch(c.hue, sc.key, pick([180, 150, 210, 120, -120], rnd(n, 6)));
  const look = lookOf(n, texture);
  sc.knobs = knobsOf(n, texture, fam, sc.key, look);
  sc.average = look?.average;

  let cell = 1;                                             // rough size of one mirror cell, in screen units
  if (fam === FAMILY.WEDGE) {
    sc.count = pick([3, 4, 5, 6, 6, 7, 8, 9, 10, 12, 14], rnd(n, 10));
    cell = 1.6;
  } else if (fam === FAMILY.ROOM) {
    const piece = between(0.3, 0.55, rnd(n, 10));           // rough size of the smallest piece between mirrors
    const turning = turnsHere(n), square = texture === RECIPE.FILIGREE;       // filigree's circles need a square
    sc.four = given(n).four ?? (turning || rnd(n, 12) < 0.5);                  // four walls, or three
    sc.across = rnd(n, 11) < 0.65 && !(turning && square);  // mirrors across each cell too, for rounder patterns
    // Half of those with four are narrower one way.
    sc.narrow = sc.four && !square && (rnd(n, 14) < 0.5 || (turning && sc.across)) ? between(0.42, 0.8, rnd(n, 16)) : 1;
    sc.L1 = piece * (sc.across ? 2 : 1.25) / Math.sqrt(sc.narrow);   // those cut a cell into small pieces, so it has to be bigger
    if (sc.four && !(sc.across && sc.narrow === 1)) sc.curtains = curtainsOf(n);      // (a square's slanting mirrors have no place in a cell that is not one)
    cell = 2 * piece;
  } else if (fam === FAMILY.DISC) {
    const pq = pick(DISCS, rnd(n, 10)), al = Math.PI / pq[0];
    const ratio = Math.cos(Math.PI / pq[1]) / Math.sin(al);
    sc.al = al;
    sc.HR = 1 / Math.sqrt(ratio * ratio - 1);
    sc.HD = Math.sqrt(1 + sc.HR * sc.HR);
    const dc = sc.HD * Math.cos(al);
    sc.ext = dc - Math.sqrt(dc * dc - 1);
    const cr = Math.min(0.62 * (sc.HD - sc.HR), 0.28);      // no farther out than that, or it would have to hurry to centre itself
    sc.anchor = [cr * Math.cos(al / 2), cr * Math.sin(al / 2)];
    const margin = Math.min(sc.anchor[1], Math.sin(al) * sc.anchor[0] - Math.cos(al) * sc.anchor[1],
                            Math.hypot(sc.anchor[0] - sc.HD, sc.anchor[1]) - sc.HR);
    sc.margin = margin;
    sc.inradius = margin * 1.1;                             // about as far from the mirrors as a tile allows
    sc.R1 = between(0.92, 1.2, rnd(n, 11));
    sc.walkSize = between(0.28, 0.42, rnd(n, 12));
    cell = 0.35;
  } else if (fam === FAMILY.SPIRAL) {
    const arms = pick([6, 8, 10, 12, 12, 14, 16, 18, 20], rnd(n, 10)), twist = pick([-6, -4, -2, 2, 2, 4, 6], rnd(n, 11));
    sc.C = [arms / 6.2831853, -twist / 6.2831853];
    const ang = rnd(n, 12) * 6.283;
    sc.dir = [Math.cos(ang), Math.sin(ang)];
    sc.flowRate = between(0.035, 0.06, rnd(n, 13));         // always inward
  } else if (fam === FAMILY.SPHERE) {
    const banded = texture === RECIPE.STRATA;               // bands only hold together in the die's small, even triangles
    const solid = texture === RECIPE.FOLIAGE;               // foliage only makes mud of a globe's long ones
    const kind = banded ? BALLS[0] : pick(solid ? BALLS.slice(0, 2) : BALLS, rnd(n, 10)), globe = kind.orders[1] === 2;
    sc.ball = ballOf(kind.orders);
    sc.R1 = between(...kind.size, rnd(n, 11));
    const ang = rnd(n, 12) * 6.283;
    sc.axis = globe ? sc.ball.corners[2] : [Math.cos(ang), Math.sin(ang), 0];   // a globe turns about its poles, the others roll by
    sc.flowRate = between(0.016, 0.024, rnd(n, 13)) * (rnd(n, 16) < 0.5 ? -1 : 1);
    // The triangles round one kind of corner make up a flat face, and each face catches the lamp as a whole. (Not those
    // round a globe's pole: that would be half of it.)
    sc.face = pick([...sc.ball.corners.slice(0, globe ? 2 : 3), [0, 0, 1]], rnd(n, 14));
    cell = ROOM_ON_BALL[texture] * sc.ball.near;
  } else if (fam === FAMILY.BUBBLES) {
    Object.assign(sc, pick(BUBBLES.filter((kind) => given(n).counts?.includes(kind.count) ?? true), rnd(n, 10)));
    sc.R1 = between(1.05, 1.3, rnd(n, 11));
    cell = 0.9;
  } else if (fam === FAMILY.GASKET) {
    sc.count = pick([4, 5, 6, 7].filter((count) => given(n).counts?.includes(count) ?? true), rnd(n, 10));
    const s = Math.sin(Math.PI / sc.count);
    sc.ring = s / (1 + s);                                  // the radius at which the mirrors of the ring touch each other and the wall
    sc.R1 = between(0.7, 0.9, rnd(n, 11)) / Math.pow(Math.tan(Math.PI / sc.count), 0.8);   // so that the largest discs fill much of the screen
    sc.walkSize = between(0.15, 0.36, rnd(n, 12));
    cell = 0.62;
  } else if (fam === FAMILY.BAND) {
    sc.band = bandOf(...pick(BANDS, rnd(n, 10)));
    sc.R1 = between(0.6, 1.0, rnd(n, 11));
    sc.flowRate = between(0.018, 0.028, rnd(n, 13)) / sc.R1 * (rnd(n, 14) < 0.5 ? -1 : 1);
    cell = 4 * sc.band.inradius;
  } else if (fam === FAMILY.TWINS) {
    const [arms, twist] = pick(TWINS, rnd(n, 10));
    sc.C = [arms / 6.2831853, (rnd(n, 11) < 0.5 ? -twist : twist) / 6.2831853];
    sc.apart = between(0.65, 0.9, rnd(n, 12));
    sc.flowRate = between(0.02, 0.035, rnd(n, 13));
  } else if (fam === FAMILY.EYEROWS) {
    const [arms, twist] = pick(EYEROWS, rnd(n, 10));
    sc.C = [arms / 6.2831853, (rnd(n, 11) < 0.5 ? -twist : twist) / 6.2831853];
    sc.R1 = between(0.5, 0.8, rnd(n, 12));
    sc.flowRate = between(0.012, 0.02, rnd(n, 13));
  } else if (fam === FAMILY.COIL) {
    const { tiling, wound, inwards } = pick(COILS, rnd(n, 10));
    sc.band = bandOf(...tiling);
    // Once round the middle has to be a whole number of repeats: some along the strip, and four units across for each that winds inwards.
    sc.K = [2 * inwards / Math.PI, -sc.band.step / Math.PI * Math.round(Math.PI * wound / sc.band.step)];
    sc.flowRate = Math.hypot(...sc.K) * between(0.016, 0.026, rnd(n, 13)) * (rnd(n, 14) < 0.5 ? -1 : 1);
    cell = 4 * sc.band.inradius;
  } else if (fam === FAMILY.COAST) {
    const [count, big, far] = pick(COASTS.filter(([count]) => given(n).counts?.includes(count) ?? true), rnd(n, 10));
    sc.chain = [count, big, far, Math.sqrt(1 + far * far - 2 * far * Math.cos(Math.PI / count)) - big];       // the last is the others' radius, so that all touch
    sc.R1 = between(0.8, 1.05, rnd(n, 11));
    sc.walkSize = between(0.08, 0.2, rnd(n, 12));
    cell = 0.8;
  } else if (fam === FAMILY.MOONS) {
    const { count = 0, moon, out = 0, moonlet = 0, out2 = 0, four = false, size = 0 } = moonsOf(n);
    Object.assign(sc, { count, moon, out, moonlet, out2, four, turn: rnd(n, 11) * 6.283, L1: size * between(0.85, 1.15, rnd(n, 12)) });
    if (four) sc.curtains = curtainsOf(n);
    cell = 0.75;
  } else if (fam === FAMILY.INSIDEOUT) {
    sc.four = rnd(n, 12) < 0.5;
    sc.across = rnd(n, 11) < 0.6;
    sc.L1 = between(0.4, 0.55, rnd(n, 10));
    cell = 0.8 * sc.L1;
  } else if (fam === FAMILY.ORIGAMI) {
    [sc.count, ...sc.creases] = pick(ORIGAMI, rnd(n, 10));
    cell = 0.75;
  } else if (fam === FAMILY.PORTHOLES) {
    const { size, ...holes } = pick(given(n).four === undefined ? PORTHOLES : PORTHOLES.filter((kind) => kind.four === given(n).four), rnd(n, 10));
    Object.assign(sc, holes, { heartDepth: holes.depth, R1: size * between(0.9, 1.15, rnd(n, 11)) });
    cell = 0.75;
  } else if (fam === FAMILY.INTERLOCK) {
    const { size, bend, twist, ...room } = pick(INTERLOCKS, rnd(n, 10)), hand = rnd(n, 12) < 0.5 ? -1 : 1;
    Object.assign(sc, room, { bend: hand * bend, twist: hand * twist, L1: size * between(0.85, 1.15, rnd(n, 11)), swap: rnd(n, 14) < 0.65 ? 1 : 0 });
    cell = (room.across && room.four ? 0.65 : 0.85) * sc.L1;
  } else if (fam === FAMILY.PENROSE) {
    sc.count = 5;                                           // the only wedge it fits
    sc.tile = between(0.32, 0.54, rnd(n, 11));
    sc.swap = rnd(n, 14) < 0.55 ? 1 : 0;
    cell = 1.3 * sc.tile;
  } else if (fam === FAMILY.TWELVEFOLD) {
    sc.count = 6;
    Object.assign(sc, pick(TWELVEFOLDS, rnd(n, 10)));
    sc.tile *= between(0.9, 1.12, rnd(n, 11));
    sc.swap = rnd(n, 14) < 0.5 ? 1 : 0;
    cell = 0.9 * sc.tile;
  } else if (fam === FAMILY.VORTEX) {
    const { size, tile, ...rest } = pick(VORTICES, rnd(n, 10));
    Object.assign(sc, rest, { L1: size, tile: tile * between(0.9, 1.12, rnd(n, 11)) });
    sc.swap = 1;
    cell = 0.8 * sc.tile;
  } else if (fam === FAMILY.LIMIT) {
    const { size, bend, twist, narrow = 1, way } = pick(LIMITS, rnd(n, 10)), hand = rnd(n, 12) < 0.5 ? -1 : 1;
    Object.assign(sc, { way, narrow, bend: hand * bend, twist: hand * twist, L1: size * between(0.92, 1.12, rnd(n, 11)) });
    sc.swap = 1;
    sc.flowRate = way === 2 ? 0.02 : 0;
    cell = 1.1;
  } else if (fam === FAMILY.QUILT) {
    const { four, tiling, size } = pick(QUILTS, rnd(n, 10));
    Object.assign(sc, { four, sides: tiling[0], open: openOf(tiling), R1: size * between(0.9, 1.15, rnd(n, 11)) });
    sc.flowRate = between(0.02, 0.035, rnd(n, 13)) * (rnd(n, 14) < 0.5 ? -1 : 1);
    cell = 1.1 * sc.open;
  } else if (fam === FAMILY.TRACERY) {
    const { ball, four, size } = pick(TRACERIES, rnd(n, 10)), ang = rnd(n, 12) * 6.283;
    Object.assign(sc, { four, ball: ballOf(BALLS[ball].orders), R1: size * between(0.9, 1.15, rnd(n, 11)), axis: [Math.cos(ang), Math.sin(ang), 0] });
    sc.flowRate = between(0.016, 0.024, rnd(n, 13)) * (rnd(n, 14) < 0.5 ? -1 : 1);
    cell = ROOM_ON_BALL[texture] * sc.ball.near;
  } else if (fam === FAMILY.LAGOONS) {
    const { power, c, near, tiling, sea, size } = pick(LAGOONS, rnd(n, 10));
    Object.assign(sc, { power, c, near, sides: tiling[0], open: openOf(tiling), sea, seaOpen: openOf([sea, 4]), R1: size * between(0.92, 1.1, rnd(n, 11)) });
    sc.fork = c.map((x) => -x / 2);                         // from c to the point where the middle lobe meets its neighbours
    sc.steep = power ** (1 / (power - 1));                  // how many times smaller the middle lobe's map is there than the disc it holds
    cell = 1.1 * sc.open;
  } else if (fam === FAMILY.SUNFLOWER) {
    const { size, ease, by, swap } = pick(SUNFLOWERS, rnd(n, 10));
    Object.assign(sc, { ease, by, swap, home: homeOf(ease), R1: size * between(0.9, 1.15, rnd(n, 11)) });
    sc.flowRate = between(0.25, 0.37, rnd(n, 13));          // seeds a second
    cell = 1.9;
  } else if (fam === FAMILY.ROSETTE) {
    const { arms: [m, k], puff, swap } = pick(ROSETTES, rnd(n, 10)), hand = rnd(n, 11) < 0.5;
    const [a, b] = hand ? [m, k] : [k, m];
    Object.assign(sc, { C: [a / 6.2831853, -b / 6.2831853], puff, swap, rows: a % 2 === b % 2 ? 1 : a % 2 === 0 ? 3 : 2 });       // the rows whose number is even, or light and dark would not meet where they close up
    sc.flowRate = between(0.02, 0.035, rnd(n, 13));
    cell = 0.7;
  } else if (fam === FAMILY.SNOWFLAKE) {
    Object.assign(sc, snowflakeOf(n));
    cell = 0.6;
  } else if (fam === FAMILY.BLOCKS) {
    const [big, ...stack] = pick(BLOCKS, rnd(n, 10)), side = stack.pop() * between(0.85, 1.15, rnd(n, 11));
    Object.assign(sc, { big, stack, side, L1: big * side / 1.6329932, swap: rnd(n, 14) < 0.75 ? 1 : 0 });
    cell = 1.1 * side;
  } else if (fam === FAMILY.ROSE) {
    Object.assign(sc, pick(ROSES, rnd(n, 10)), { swap: rnd(n, 14) < 0.7 ? 1 : 0 });
    sc.flowRate = between(0.012, 0.022, rnd(n, 13)) * (rnd(n, 16) < 0.5 ? -1 : 1);
    cell = 0.45;
  } else if (fam === FAMILY.SWELL) {
    const { size, ...rest } = pick(SWELLS, rnd(n, 10));
    Object.assign(sc, rest, { L1: size * between(0.88, 1.12, rnd(n, 11)), swap: rnd(n, 14) < 0.5 ? 1 : 0 });
    cell = 1.2 * sc.L1 / sc.tiles;
  } else {
    sc.ks = between(0.46, 0.66, rnd(n, 10));
    sc.kc = [between(0.64, 0.78, rnd(n, 11)), between(0.56, 0.76, rnd(n, 12))];
    sc.kPhase = rnd(n, 13) * 6.283;
    sc.levels = pick(FRACTAL_LEVELS, rnd(n, 14));
  }
  sc.scale = DENSITY[texture] / cell * between(0.85, 1.25, rnd(n, 15)) * (look?.size ?? 1);
  // Spots would only be speckle in many small tiles, and blots in a wide open wedge.
  if (texture === RECIPE.SPOTS) sc.scale *= [FAMILY.DISC, FAMILY.GASKET, FAMILY.BAND, FAMILY.COIL].includes(fam) ? 0.7 : fam === FAMILY.WEDGE ? 1.5 : 1;
  // Whirlpools have small tiles of their own, which would be lost in tiles that shrink.
  if (texture === RECIPE.WHIRLPOOLS && [FAMILY.DISC, FAMILY.SPIRAL, FAMILY.BAND, FAMILY.TWINS, FAMILY.COIL, FAMILY.EYEROWS, FAMILY.INSIDEOUT,
    FAMILY.SUNFLOWER, FAMILY.ROSETTE].includes(fam)) sc.scale *= 0.6;

  // Mirror lines: grout for strata, frost for crystals, veins for foliage. The disc shows its veins, except across textures
  // that run on from one tile to the next, where a line would look like a scratch.
  const bright = texture === RECIPE.STRATA ? 0.85 : texture === RECIPE.CRYSTALS ? 0.3 : 0;
  let dark = texture === RECIPE.FOLIAGE ? 0.5 : texture === RECIPE.POLYPS ? 0.2 : 0;
  const unbroken = texture > RECIPE.VOID && texture !== RECIPE.FEATHERS;
  if (fam === FAMILY.DISC && !unbroken) dark = Math.max(dark, 0.4);
  sc.lines = [bright, dark, [FAMILY.SPIRAL, FAMILY.TWINS, FAMILY.EYEROWS].includes(fam) ? 0.012 : 0.006 * cell];

  // Slow motion, each at its own pace so the rhythms never line up.
  const sign = (salt) => (rnd(n, salt) < 0.5 ? -1 : 1);
  sc.f = [0, 1, 2, 3, 4, 5].map((i) => between(0.021, 0.047, rnd(n, 24 + i)));
  sc.ph = [0, 1, 2, 3, 4, 5].map((i) => rnd(n, 30 + i) * 6.283);
  sc.matSpeed = between(0.018, 0.04, rnd(n, 36));
  sc.matRotRate = between(0.006, 0.014, rnd(n, 37)) * sign(38);
  if ([FAMILY.INSIDEOUT, FAMILY.EYEROWS, FAMILY.QUILT, FAMILY.SWELL].includes(fam)) { sc.matSpeed *= 0.4; sc.matRotRate *= 0.4; }   // some of their tiles are so large that a small drift in them looks fast
  if (fam === FAMILY.TRACERY) { sc.matSpeed *= 0.25; sc.matRotRate *= 0.25; }     // the same goes for where its patches meet

  scenes.set(n, sc);
  if (scenes.size > 48) scenes.delete(scenes.keys().next().value);
  return sc;
}
