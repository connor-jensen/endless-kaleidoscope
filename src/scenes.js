// Scenes: an endless series, each one built from its number alone, so the series can be walked in either direction.

import { rnd, pick, between } from './random.js';
import { paletteLch } from './palette.js';
import { RECIPE } from './materials.js';
import { ballOf } from './ball.js';

/** The mirror layouts. The numbers match the switch in shaders/folds.glsl. */
export const FAMILY = { WEDGE: 0, ROOM: 1, DISC: 2, SPIRAL: 3, FRACTAL: 4, SPHERE: 5, BUBBLES: 6 };

// ---------- the rules that keep neighbouring scenes different ----------
// Layout, hue and brightness are chained from one scene to the next: never the same layout twice running,
// always a clear jump in hue, never the same brightness twice running.
/** The layouts that take turns. The fractal is dealt out separately, below. */
const TURNS = [FAMILY.WEDGE, FAMILY.ROOM, FAMILY.DISC, FAMILY.SPIRAL, FAMILY.SPHERE, FAMILY.BUBBLES];
const chain = new Map([[0, { turn: 0, hue: 165, key: 0 }]]);
const hueStep = (n) => (70 + rnd(n, 2) * 110) * (rnd(n, 4) < 0.5 ? -1 : 1);

function link(n) {
  let c = chain.get(n);
  if (c) return c;
  if (n > 0) {
    const p = link(n - 1);
    c = {
      turn: (p.turn + 1 + Math.floor(rnd(n, 1) * (TURNS.length - 1))) % TURNS.length,
      hue: (p.hue + hueStep(n) + 720) % 360,
      key: (p.key + 1 + Math.floor(rnd(n, 3) * 2)) % 3,
    };
  } else {
    const q = link(n + 1);
    c = {
      turn: (q.turn - 1 - Math.floor(rnd(n + 1, 1) * (TURNS.length - 1)) + 2 * TURNS.length) % TURNS.length,
      hue: (q.hue - hueStep(n + 1) + 720) % 360,
      key: (q.key - 1 - Math.floor(rnd(n + 1, 3) * 2) + 6) % 3,
    };
  }
  chain.set(n, c);
  return c;
}

// The fractal is a rarer guest: about one scene in six, and never close to another.
const fractalRoll = (n) => rnd(n, 50) < 0.16;
const isFractal = (n) => family(n) === FAMILY.FRACTAL;

// For trying things out: a layout, texture or both that every odd-numbered scene is given. See main.js.
let pinned = {};
export function pin(choice) { pinned = choice; scenes.clear(); textures.clear(); }
const isPinned = (n) => Math.abs(n % 2) === 1;

function family(n) {
  const turn = link(n).turn;
  if (pinned.layout === undefined) return n !== 0 && fractalRoll(n) && !fractalRoll(n - 1) && !fractalRoll(n - 2) ? FAMILY.FRACTAL : TURNS[turn];
  if (isPinned(n)) return pinned.layout;
  return TURNS[turn] === pinned.layout ? TURNS[(turn + 1) % TURNS.length] : TURNS[turn];
}

/**
 * Which way the change out of scene n goes. False: the next scene's mirrors close in over this one. True: this scene's
 * mirrors open out and uncover the next, which is the same change run backwards. Of every two changes one goes each
 * way, in either order, so neither direction runs on. The fractal has no choice: its mirrors cross in the middle of the
 * screen and cannot travel, so it is always the one underneath.
 */
export function opensOut(n) {
  if (isFractal(n + 1)) return true;
  if (isFractal(n)) return false;
  const pair = Math.floor(n / 2), first = rnd(pair, 51) < 0.5;
  return n - pair * 2 === 0 ? first : !first;
}

// Textures that suit each brightness: ribbons, foliage and filigree need a dark ground, crystals a light one.
const TEXTURES_FOR_KEY = (({ RIBBONS, CRYSTALS, STRATA, FOLIAGE, POLYPS, SILK, LABYRINTH, FEATHERS, FILIGREE }) => [
  [RIBBONS, RIBBONS, STRATA, FOLIAGE, POLYPS, SILK, LABYRINTH, FEATHERS, FILIGREE],
  [CRYSTALS, STRATA, FOLIAGE, POLYPS, SILK, LABYRINTH, FEATHERS, FILIGREE],
  [CRYSTALS, STRATA, POLYPS, SILK, LABYRINTH, FEATHERS],
])(RECIPE);
// And the ones each layout cannot carry. Bands turn to speckle where tiles shrink away to nothing. Feathers in many small
// tiles become a crowd of staring eyes. Silk is lit from where mirrors cross, which on a ball leaves seams between its
// triangles. Filigree is built to fit its mirrors, and knows only the first four layouts.
const UNSUITED = {
  [FAMILY.DISC]: [RECIPE.RIBBONS, RECIPE.STRATA, RECIPE.FEATHERS],
  [FAMILY.SPIRAL]: [RECIPE.RIBBONS, RECIPE.STRATA, RECIPE.FEATHERS],
  [FAMILY.SPHERE]: [RECIPE.SILK, RECIPE.FEATHERS, RECIPE.FILIGREE],
  [FAMILY.BUBBLES]: [RECIPE.STRATA, RECIPE.FILIGREE],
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
    texture = pick(TEXTURES_FOR_KEY[link(n).key].filter((r) => r !== last && !unsuited.includes(r)), rnd(n, 5));
    textures.set(n, texture);
  }
  return texture;
}

/** How much of each texture fits one mirror cell. Filigree is built to its cell: its number only spaces out the light that plays on it. */
const DENSITY = [2.0, 3.1, 4.4, 3.0, 2.0, 0, 3.2, 4.6, 2.2, 1];
/** Hyperbolic tilings: p-sided tiles meeting q to a corner. */
const DISCS = [[7, 3], [8, 3], [5, 4], [6, 4], [4, 5], [5, 5], [4, 6], [6, 6]];

/**
 * Balls of mirrors: how many mirrors cross at each kind of corner, and how big the ball can be. The first has the mirrors
 * of a twenty-sided die, the second a cube's. The others are globes: meridians meeting at two poles, and an equator.
 */
const BALLS = [
  { orders: [2, 3, 5], size: [0.85, 1.35] },
  { orders: [2, 3, 4], size: [0.75, 1.1] },
  { orders: [2, 2, 6], size: [0.8, 1.1] },
  { orders: [2, 2, 8], size: [0.85, 1.2] },
];

/** How large each texture is drawn on a ball, against the size of its triangles. Bands need far more room than the rest. */
const ROOM_ON_BALL = [2.2, 1.6, 6.6, 1.6, 2.2, 0, 2.2, 2.2, 2.2, 0];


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
];

/** How many folds a fractal has. Each one adds a finer crop of lights, so this is how many dots there are: few to a great many. */
const FRACTAL_LEVELS = [4, 5, 6, 7];

// ---------- one scene, from its number alone ----------
const scenes = new Map();

/**
 * Everything fixed about scene n: its mirror layout and that layout's dimensions, its texture and colours,
 * and the rates of its slow motions. What changes over time lives in motion.js.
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
  sc.knobs = texture === RECIPE.RIBBONS
    ? [between(2.0, 2.8, rnd(n, 7)), between(22, 32, rnd(n, 8)), rnd(n, 9) < 0.6 ? 1 : 0, 0]
    : texture === RECIPE.FEATHERS
      ? [between(20, 30, rnd(n, 7)), between(0.17, 0.26, rnd(n, 8)), 0, 0]       // how fine the barbs are, and the size of the eyes
      : texture === RECIPE.FILIGREE
        ? [between(0.28, 0.4, rnd(n, 7)), Math.floor(rnd(n, 8) * 3), between(0.32, 0.48, rnd(n, 9)), 0]   // a wedge's middle rosette, which motif comes first, and how large they are
        : [between(10, 15, rnd(n, 7)), 0, 0, 0];

  let cell = 1;                                             // rough size of one mirror cell, in screen units
  if (fam === FAMILY.WEDGE) {
    sc.count = pick([3, 4, 5, 6, 6, 8, 10, 12], rnd(n, 10));
    cell = 1.6;
  } else if (fam === FAMILY.ROOM) {
    const piece = between(0.3, 0.55, rnd(n, 10));           // rough size of the smallest piece between mirrors
    sc.four = rnd(n, 12) < 0.5;                             // four walls, or three
    sc.across = rnd(n, 11) < 0.65;                          // mirrors across each cell too, for rounder patterns
    sc.L1 = piece * (sc.across ? 2 : 1.25);                 // those cut a cell into small pieces, so it has to be bigger
    cell = 2 * piece;
  } else if (fam === FAMILY.DISC) {
    const pq = pick(DISCS, rnd(n, 10)), al = Math.PI / pq[0];
    const ratio = Math.cos(Math.PI / pq[1]) / Math.sin(al);
    sc.al = al;
    sc.HR = 1 / Math.sqrt(ratio * ratio - 1);
    sc.HD = Math.sqrt(1 + sc.HR * sc.HR);
    const dc = sc.HD * Math.cos(al);
    sc.ext = dc - Math.sqrt(dc * dc - 1);
    const cr = 0.62 * (sc.HD - sc.HR);
    sc.anchor = [cr * Math.cos(al / 2), cr * Math.sin(al / 2)];
    const margin = Math.min(sc.anchor[1], Math.sin(al) * sc.anchor[0] - Math.cos(al) * sc.anchor[1],
                            Math.hypot(sc.anchor[0] - sc.HD, sc.anchor[1]) - sc.HR);
    sc.margin = margin;
    sc.inradius = margin * 1.1;                             // about as far from the mirrors as a tile allows
    sc.R1 = between(0.92, 1.2, rnd(n, 11));
    sc.walkSize = between(0.3, 0.5, rnd(n, 12));
    sc.walkRate = between(0.02, 0.04, rnd(n, 13)) * (rnd(n, 14) < 0.5 ? -1 : 1);
    cell = 0.35;
  } else if (fam === FAMILY.SPIRAL) {
    const arms = pick([6, 8, 10, 12, 12, 14, 16], rnd(n, 10)), twist = pick([-4, -2, 2, 2, 4], rnd(n, 11));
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
    Object.assign(sc, pick(BUBBLES, rnd(n, 10)));
    sc.R1 = between(1.05, 1.3, rnd(n, 11));
    cell = 0.9;
  } else {
    sc.ks = between(0.46, 0.66, rnd(n, 10));
    sc.kc = [between(0.64, 0.78, rnd(n, 11)), between(0.56, 0.76, rnd(n, 12))];
    sc.kPhase = rnd(n, 13) * 6.283;
    sc.levels = pick(FRACTAL_LEVELS, rnd(n, 14));
  }
  sc.scale = DENSITY[texture] / cell * between(0.85, 1.25, rnd(n, 15));

  // Mirror lines: grout for strata, frost for crystals, veins for foliage. The disc shows its veins, except across textures
  // that run on from one tile to the next, where a line would look like a scratch.
  const bright = texture === RECIPE.STRATA ? 0.85 : texture === RECIPE.CRYSTALS ? 0.3 : 0;
  let dark = texture === RECIPE.FOLIAGE ? 0.5 : texture === RECIPE.POLYPS ? 0.2 : 0;
  const unbroken = [RECIPE.SILK, RECIPE.LABYRINTH, RECIPE.FILIGREE].includes(texture);
  if (fam === FAMILY.DISC && !unbroken) dark = Math.max(dark, 0.4);
  sc.lines = [bright, dark, fam === FAMILY.SPIRAL ? 0.012 : 0.006 * cell];

  // Slow motion, each on its own clock so the rhythms never line up.
  const sign = (salt) => (rnd(n, salt) < 0.5 ? -1 : 1);
  sc.rotRate = between(0.008, 0.02, rnd(n, 20)) * sign(21);
  sc.zoomAmp = fam === FAMILY.ROOM ? 0.2 : 0.1;
  sc.f = [0, 1, 2, 3, 4, 5].map((i) => between(0.021, 0.047, rnd(n, 24 + i)));
  sc.ph = [0, 1, 2, 3, 4, 5].map((i) => rnd(n, 30 + i) * 6.283);
  sc.matSpeed = between(0.018, 0.04, rnd(n, 36));
  sc.matRotRate = between(0.006, 0.014, rnd(n, 37)) * sign(38);

  scenes.set(n, sc);
  if (scenes.size > 12) scenes.delete(scenes.keys().next().value);
  return sc;
}
