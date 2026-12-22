// The exact places worth zooming in on: eyes, edges, and points that a layout's mirrors crowd round for ever.
//
// at: where, in the layout's own units on screen, once its scene has arrived. floor: how far in the camera may go, as a logarithm: what the layout, or the
// numbers on the GPU, can bear. Past the floor some go on for ever by other means, which look the same:
//   glides: the disc glides on towards that point of its edge     flows: the arms run on out of the eye, this much for each unit of zoom
// free: the zoom itself never has to end, because frame.js brings it back to where the picture looks the same. Then out may be as good as in.

import { rnd, pick } from './random.js';
import { FAMILY } from './scenes.js';

const turned = (r, a) => [r * Math.cos(a), r * Math.sin(a)];

/** Where a point ends up that is reflected in these round mirrors, over and over: [x, y, radius] each. Deeper and deeper reflections of them all lie round it. */
function limitOf(mirrors) {
  let p = [0.01, 0.02];
  for (let i = 0; i < 60; i++) {
    for (const [x, y, r] of mirrors) {
      const d = [p[0] - x, p[1] - y], k = r * r / Math.max(d[0] * d[0] + d[1] * d[1], 1e-12);
      p = [x + d[0] * k, y + d[1] * k];
    }
  }
  return p;
}

/** The mirrors that a dive goes through by turns. They have to be apart, or touch without all touching in one point. */
function ringed(sc, r) {
  const wall = [0, 0, 1], gap = 2 * Math.PI / (sc.fam === FAMILY.COAST ? sc.chain[0] : sc.count), first = Math.floor(rnd(sc.n, 70) * 12) * gap;
  if (sc.fam === FAMILY.GASKET) {
    const ring = (k) => [...turned(1 - sc.ring, first + k * gap), sc.ring];
    return pick([[ring(0), ring(1), wall], [ring(0), wall, ring(1)], [ring(0), ring(1), ring(2), wall], [ring(0), ring(2), wall]], r);
  }
  if (sc.fam === FAMILY.COAST) {
    const [, big, far, small] = sc.chain, a = (k) => [...turned(1, first + k * gap), big], b = (k) => [...turned(far, first + (k + 0.5) * gap), small];
    return pick([[a(0), b(0), a(1)], [b(0), a(1), b(1)], [a(0), b(1), a(1), b(0)]], r);
  }
  const big = (k) => [...turned(sc.big[0], first + k * gap), sc.big[1]], small = (k) => [...turned(sc.small[0], first + (k + 0.5) * gap), sc.small[1]];
  return pick([[big(0), big(1), wall], [big(0), small(0), wall], [small(0), big(0), big(1)], [big(0), wall]], r);
}

/** The fractal's finest places: where its folds make the most of a small step, out of many tried. */
function finestOf(sc) {
  const [cx, cy] = sc.kc, tried = [];
  for (let i = 0; i < 300; i++) {
    const at = turned(0.75 * Math.sqrt(rnd(sc.n, 7000 + i)), 6.283 * rnd(sc.n, 7400 + i));
    let x = at[0] * sc.ks, y = at[1] * sc.ks, grown = 0, lit = 0;
    for (let k = 0; k < sc.levels; k++) {
      const size = Math.min(4, Math.max(0.12, x * x + y * y));
      x = Math.abs(x) / size - cx; y = Math.abs(y) / size - cy;
      grown -= Math.log(size);
      lit += Math.exp(-9 * Math.abs(x * x + y * y - 0.3));
    }
    tried.push({ at, worth: grown + lit });
  }
  return pick(tried.sort((a, b) => b.worth - a.worth).slice(0, 12), rnd(sc.n, 70)).at;
}

/** The place scene `sc` zooms in on, or null for a layout that has none. */
export function spotOf(sc) {
  const r = rnd(sc.n, 71), s = rnd(sc.n, 72), side = s < 0.5 ? -1 : 1, F = FAMILY;
  switch (sc.fam) {
    case F.SPIRAL: case F.COIL: case F.ROSETTE: return { at: [0, 0], free: true };
    case F.LIMIT: {
      if (sc.way === 2) return { at: [0, 0], floor: 6 };
      // the walls, half a cell from the middle, at places where the ever smaller tiles come back to the same arrangement each time they halve, or every other time
      const along = pick([0, 0.5, 1 / 3, -1 / 3, -0.5], r) * sc.L1 * sc.narrow / 2;
      return { at: sc.way === 0 && s < 0.25 ? [side * sc.L1 / 2, along] : [along, side * sc.L1 * sc.narrow / 2], floor: 4 };
    }
    case F.TWINS: return { at: [side * sc.apart, 0], floor: 2.2, flows: side * unwinding(sc) };
    // the two eyes nearest the middle of the first tile: arms run out of one and into the other
    case F.EYEROWS: return { at: [side * Math.PI / 4 * sc.R1, side * Math.PI / 4 * sc.R1], floor: 2, flows: -side * unwinding(sc) };
    case F.DISC: {                                          // where one of the mirrors through its middle meets the edge
      const angle = Math.floor(r * 2 * Math.round(Math.PI / sc.al)) * sc.al;
      return { at: turned(sc.R1, angle), floor: 2.2, glides: angle };
    }
    case F.BAND: {                                          // the same, unrolled
      const { al, tilt, anchor } = sc.band, along = [];
      for (let angle = al; angle < 2 * Math.PI; angle += al) along.push(2 / Math.PI * Math.log(Math.abs(1 / Math.tan((angle - tilt) / 2))) - anchor[0]);
      return { at: [sc.R1 * pick(along.filter((x) => Math.abs(x) < 0.9), r), side * sc.R1], floor: 3.4 };
    }
    case F.GASKET: case F.BUBBLES: case F.COAST: return { at: limitOf(ringed(sc, r)).map((v) => v * sc.R1), floor: 4.2 };
    case F.PORTHOLES: {
      const inMiddle = sc.heart > 0 && r < 0.4, rim = inMiddle ? sc.heart : sc.rim, angle = sc.four ? (Math.floor(s * 4) + 0.5) * Math.PI / 2 : Math.floor(s * 3) * 2 * Math.PI / 3;
      return { at: inMiddle ? [0, 0] : turned((sc.four ? Math.SQRT1_2 : 0.57735027) * sc.R1, angle), rings: { rim: rim * sc.R1, period: 2 * (inMiddle ? sc.heartDepth : sc.depth) } };
    }
    case F.LAGOONS: {                                       // where the middle lobe meets a neighbour: a point that z^n + c leaves where it is
      let z = [sc.c[0] / 2, sc.c[1] / 2];
      for (let i = 0; i < 60; i++) {                       // the way back, z = (z - c)^(1/n), closes in on it. Of the n roots take the one nearest by
        const d = [z[0] - sc.c[0], z[1] - sc.c[1]], size = Math.hypot(...d) ** (1 / sc.power), a = Math.atan2(d[1], d[0]) / sc.power;
        z = Array.from({ length: sc.power }, (_, k) => turned(size, a + 2 * Math.PI * k / sc.power)).sort((p, q) => Math.hypot(p[0] - z[0], p[1] - z[1]) - Math.hypot(q[0] - z[0], q[1] - z[1]))[0];
      }
      return { at: z.map((v) => v * sc.R1), floor: 1.2 };
    }
    case F.SUNFLOWER: return { at: sc.home.middle.map((v) => -0.35 * sc.R1 * v), floor: 2.4 };          // its middle, where every seed is smaller than the last. frame.js keeps it this far off
    // the middle of a seam, where the tiles of two patches shrink away. The discs in them stop turning on the way there, or the tiles would race along it
    case F.QUILT: return { at: turned(sc.R1 * (sc.four ? 0.5 : 0.28867513), sc.four ? Math.floor(r * 4) * Math.PI / 2 : Math.PI / 3 + Math.floor(r * 3) * 2 * Math.PI / 3), floor: 2, still: true };
    case F.SNOWFLAKE: return sc.count ? { at: turned(sc.tips, Math.floor(r * sc.count) * 2 * Math.PI / sc.count), floor: 0.8 } : null;
    case F.FRACTAL: return { at: finestOf(sc), floor: 1.3 };
    default: return null;
  }
}

/** Layouts that shrink away without end, towards an edge or into an eye. Only these are ever dived into, and only while the scene changes. (A snowflake's points end after four steps, and what crowds round an inside-out room's point only turns to noise.) */
export const ENDLESS = [FAMILY.SPIRAL, FAMILY.COIL, FAMILY.ROSETTE, FAMILY.TWINS, FAMILY.EYEROWS, FAMILY.PORTHOLES, FAMILY.SUNFLOWER, FAMILY.DISC, FAMILY.BAND, FAMILY.LIMIT, FAMILY.QUILT,
  FAMILY.GASKET, FAMILY.BUBBLES, FAMILY.COAST, FAMILY.LAGOONS, FAMILY.FRACTAL];

/** How far arms have to run to look like one unit of zoom. */
const unwinding = ({ C }) => (C[0] * C[0] + C[1] * C[1]) / C[0];
