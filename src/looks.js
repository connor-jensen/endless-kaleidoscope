// The ways a texture can come out. Its recipe in shaders/fields.glsl has four knobs, and what each does is said there. Turned at
// random they would mostly make a muddle, so each texture has a few looks that were picked by eye, and a scene takes one of
// them and turns its knobs a little.
//
// Nothing may look stretched, and checks/motion.js cannot see inside a texture, so it is up to the numbers here. A recipe's "drawn
// out" knob makes shapes longer by its square (strata's are already that long at 1.73), and that has to stay at 3 or below. So
// does what the labyrinth's swirl does, which is about 3 at 0.55.

import { rnd, pick, between } from './random.js';
import { RECIPE } from './materials.js';

/**
 * knobs:   one range for each, or one number where it is fixed
 * size:    how closely the pattern is packed, against the texture's usual: less than 1 draws it larger
 * average: the colour it comes to when it is too small to make out, as in materials.js, where that differs from the texture's usual
 */
const LOOKS = {
  [RECIPE.RIBBONS]: [
    { knobs: [[2.0, 2.8], [22, 32], 1, 1.8] }, // curtains, under stars
    { knobs: [[2.0, 2.8], [22, 32], 0, [1.6, 2.2]], average: [0, 0.25, 0.28, 0, 0.13] },
    { knobs: [[2.2, 2.6], [44, 60], 1, [0.5, 0.9]], average: [0, 0.27, 0.3, 0.01, 0.13] }, // straight, finely rayed
    { knobs: [[1.1, 1.5], [7, 12], 0, [2.8, 3.8]], size: 0.8, average: [0, 0.05, 0.26, 0.03, 0.15] }, // broad billows
  ],
  [RECIPE.CRYSTALS]: [
    { knobs: [0.4, 1, 0, 0.03] },
    { knobs: [[0, 0.1], [1.4, 1.65], 0, 0.03], average: [0, 0.21, 0.48, 0.14, 0.07] }, // straight-cut shards
    { knobs: [[0.1, 0.3], 1, [0.7, 0.9], 0.05], size: 0.75, average: [0, 0.04, 0.56, 0.15, 0.01] }, // facets within facets
    { knobs: [[1.4, 1.8], 1, 0, [0.10, 0.15]], size: 0.9, average: [0, 0.06, 0.51, 0.19, 0.05] }, // melted, in heavy lead
    { knobs: [[0, 0.15], [1.1, 1.4], [0.4, 0.6], 0.02], size: 0.45, average: [0.03, 0.1, 0.56, 0.1, 0] }, // large cut slabs
  ],
  [RECIPE.STRATA]: [
    { knobs: [[10, 15], 2.3, 1.7320508, 0] },
    { knobs: [[6, 8], [0.4, 0.7], [1.5, 1.7], 0], size: 0.7, average: [0.2, 0.24, 0.01, 0.22, 0.26] }, // calm and broad
    { knobs: [[11, 14], [4.4, 5.4], [1.0, 1.2], 0], size: 0.55, average: [0.01, 0.06, 0.11, 0.11, 0.1] }, // turbulent
    { knobs: [[9, 12], [0.8, 1.1], [1.6, 1.7], 1], size: 0.8, average: [0.06, 0.12, 0.02, 0.14, 0.14] }, // light against dark
    { knobs: [[10, 14], [2.6, 3.4], [1.1, 1.3], 2], size: 0.6, average: [0.03, 0.27, 0.21, 0.07, 0] }, // up the ramp and down, like contours on a map
    { knobs: [[8, 10], [2.8, 3.6], [1.1, 1.3], 3], size: 0.7, average: [0.06, 0.18, 0.04, 0.06, 0.15] }, // laced with the accent colour
  ],
  [RECIPE.FOLIAGE]: [
    { knobs: [1.9, 1, 0, 0] },
    { knobs: [[1.7, 2.1], 1, 1, 0], size: 0.8, average: [0, 0.18, 0.23, 0.37, 0.01] }, // ridges
    { knobs: [[0.2, 0.5], 1, 0, [0.04, 0.07]], size: 0.8, average: [0.04, 0.2, 0.2, 0.05, 0.01] }, // smooth clouds
    { knobs: [[0.8, 1.2], [1.35, 1.45], 0, [0, 0.03]], average: [0.07, 0.44, 0.21, 0.04, 0] }, // a long grain
    { knobs: [[4, 5], 1, [0.7, 0.9], [0.06, 0.09]], size: 0.6, average: [0.05, 0.31, 0.2, 0.3, 0.01] }, // marbled ridges
  ],
  [RECIPE.POLYPS]: [
    { knobs: [0.7, 0, 0, 0.1] },
    { knobs: [[0.3, 0.5], 0, [2.2, 2.8], 0.08], size: 0.8, average: [0.03, 0.23, 0.08, 0.07, 0.04] }, // ringed, like targets
    { knobs: [[0.6, 0.9], 1, 0, [0.12, 0.16]], average: [0, 0, 0.17, 0.21, 0.13] }, // packed cells
    { knobs: [[1.0, 1.4], 1, [2.5, 3.2], 0], size: 0.8, average: [0.05, 0.18, 0.15, 0.06, 0.11] }, // packed and ringed
    { knobs: [[2.1, 2.6], 0, [1.3, 1.7], [0.18, 0.22]], size: 0.8, average: [0.06, 0.24, 0.14, 0.06, 0.05] }, // wild and open
  ],
  [RECIPE.SILK]: [
    { knobs: [0.62, 1, 0.34, 0.09] },
    { knobs: [[0.15, 0.25], [1.5, 1.8], 0, [0.10, 0.13]], average: [0, 0.24, 0.3, 0.07, 0.05] }, // even pleats
    { knobs: [[0.85, 0.95], [0.7, 0.8], 0.2, 0.03], size: 0.8, average: [0, 0.1, 0.41, 0.1, 0.03] }, // deep folds
    { knobs: [[0.2, 0.3], [1.1, 1.3], [0.7, 0.85], 0], size: 1.1, average: [0, 0.24, 0.34, 0.1, 0.09] }, // quilted
    { knobs: [[0.75, 0.85], [1.4, 1.6], [0.5, 0.7], [0.16, 0.22]], size: 0.8, average: [0, 0.3, 0.34, 0.08, 0.13] }, // crushed
  ],
  [RECIPE.LABYRINTH]: [
    { knobs: [1, 0, 0, 1] },
    { knobs: [[2.1, 2.7], 0, 0, 1], average: [0.06, 0.11, 0.12, 0.05, 0.1] }, // narrow walls
    { knobs: [[0.4, 0.5], 0, 0, 1], average: [0.05, 0.02, 0.23, 0.2, 0.19] }, // narrow channels
    { knobs: [1, [0.45, 0.55], 0, 1], size: 0.8, average: [0.19, 0.24, 0.08, 0.14, 0.15] }, // swirled
    { knobs: [1, [0.2, 0.35], 2, 1], size: 0.5, average: [0.18, 0.29, 0.02, 0.16, 0.09] }, // contour lines
    { knobs: [[0.8, 1.4], [0, 0.2], 0, [1.4, 1.6]], average: [0.07, 0.19, 0.18, 0.11, 0.11] }, // long channels
  ],
  [RECIPE.FEATHERS]: [
    { knobs: [[20, 30], [0.17, 0.26], 0.82, 1.15] },
    { knobs: [[14, 18], [0.20, 0.25], [0.48, 0.52], [0.52, 0.58]], average: [0, 0.09, 0.2, 0.02, 0.07] }, // scales
    { knobs: [[26, 36], [0.13, 0.16], [1.05, 1.15], [1.6, 1.8]], size: 0.9, average: [0.06, 0.24, 0.21, 0.03, 0] }, // long and slender
    { knobs: [[9, 12], [0.28, 0.32], [0.80, 0.88], [0.95, 1.05]], size: 0.8, average: [0.01, 0.12, 0.16, 0.02, 0.09] }, // broad, with large eyes
  ],
  // only the last two knobs: the others depend on the layout, and are set in scenes.js
  [RECIPE.QUASICRYSTAL]: [
    { knobs: [0, 0, 1, 0] },
    { knobs: [0, 0, [0.15, 0.35], [-0.1, 0.1]], average: [0.13, 0.15, 0.22, 0.11, 0.02] }, // plain, large stars
    { knobs: [0, 0, [1.5, 1.8], [-0.1, 0.1]], average: [0.16, 0.14, 0.09, 0.12, 0.04] }, // intricate
    { knobs: [0, 0, [0.8, 1.2], [-0.55, -0.4]], average: [0.14, 0.18, 0.06, 0.05, 0.04] }, // rosettes far apart on a dark ground
    { knobs: [0, 0, [0.8, 1.2], [0.4, 0.55]], average: [0.09, 0.14, 0.22, 0.21, 0.05] }, // dark eyes in a bright net
  ],
  [RECIPE.GIRIH]: [
    { knobs: [0, [1.0, 1.15], 0.045, 0.5] }, // eights
    { knobs: [1, [1.05, 1.2], 0.028, 0.5], size: 0.7, average: [0.17, 0.08, 0.09, 0.14, 0.17] }, // twelves, edge to edge
    { knobs: [2, [1.0, 1.15], 0.026, 0.5], size: 0.7, average: [0.19, 0.06, 0.09, 0.17, 0.05] }, // twelves, sixes and fours
    { knobs: [0, [0.75, 0.85], 0.06, 0.35], size: 0.8, average: [0.09, 0.03, 0.15, 0.24, 0.04] }, // wide straps, sharp points
  ],
  [RECIPE.KNOTS]: [
    { knobs: [[0.3, 0.45], 0.19, 4, 0.15] },
    { knobs: [[0.1, 0.15], 0.26, 3, 0.1], average: [0.09, 0.13, 0.21, 0.07, 0.17] }, // heavy rope, close woven
    { knobs: [[0.65, 0.75], 0.14, 5, 0.2], average: [0.17, 0.21, 0.13, 0.04, 0.09] }, // loose and wandering
  ],
  [RECIPE.FROST]: [
    { knobs: [[0.10, 0.12], 0.3, 0.9, 0.6] },
    { knobs: [[0.07, 0.08], 0.1, 0.9, 0], average: [0.07, 0.3, 0.35, 0.15, 0] }, // fine and straight
    { knobs: [[0.14, 0.16], 0.8, 0.8, 0.9], size: 0.8, average: [0.17, 0.33, 0.12, 0.11, 0.1] }, // open, with coloured hearts
  ],
  [RECIPE.BLOOMS]: [
    { knobs: [[10, 13], [1.27, 1.33], 0.35, 0.5] },
    { knobs: [8, [1.39, 1.45], 0.22, 0.382], size: 0.9, average: [0.06, 0.1, 0.17, 0.01, 0.17] }, // broad round petals
    { knobs: [[15, 18], [1.18, 1.22], 0.3, 0.618], average: [0.11, 0.14, 0.12, 0, 0.12] }, // many small ones
  ],
  [RECIPE.CAUSTICS]: [
    { knobs: [[2.6, 3.2], 8, 0.1, 0.8] },
    { knobs: [[1.8, 2.2], 14, 0.22, 0], average: [0, 0.31, 0.34, 0.03, 0] }, // thin threads on a lit floor
    { knobs: [[3.6, 4.2], 6, 0.05, 0.9], average: [0, 0.15, 0.17, 0.09, 0.32] }, // a close net
  ],
  [RECIPE.VEINS]: [
    { knobs: [[0.4, 0.6], 0.028, 0, 0.3] },
    { knobs: [[0.1, 0.3], 0.022, 1, 0.35], average: [0.09, 0.08, 0.3, 0.15, 0.07] }, // dark and straight, like leading
    { knobs: [[0.8, 1.0], 0.034, 1, 0.5], average: [0.12, 0.1, 0.19, 0.15, 0.12] }, // dark and bent
  ],
  // the first two knobs are whole numbers, and have to go together: see the recipe
  [RECIPE.WHIRLPOOLS]: [
    { knobs: [4, 4, 0.10, 2] }, // ribbons
    { knobs: [8, 4, 0.16, 0], average: [0.29, 0.08, 0.14, 0.21, 0.01] }, // a chequer, winding
    { knobs: [6, 4, 0.20, 1], average: [0.17, 0.1, 0.1, 0.1, 0.15] }, // pearls
    { knobs: [10, 0, 0.14, 0], average: [0.28, 0.1, 0.16, 0.19, 0.01] }, // a chequer, straight from eye to eye
    { knobs: [9, 9, 0.16, 1], average: [0.14, 0.1, 0.1, 0.11, 0.18] }, // small pearls, winding
    { knobs: [4, 8, 0.12, 2], size: 0.8, average: [0.04, 0.17, 0.17, 0.17, 0.21] }, // ribbons, winding tighter
  ],
  [RECIPE.SHELLS]: [
    { knobs: [[24, 32], 2.0, 1.2, 0.45] },
    { knobs: [[15, 20], 2.5, 0.6, 0.45], average: [0.06, 0.13, 0.13, 0.04, 0.07] }, // broad, wide open
    { knobs: [[40, 48], 1.7, 2.0, 0.45], average: [0.03, 0.11, 0.25, 0.02, 0.05] }, // tight, finely ribbed
  ],
  [RECIPE.BEADS]: [
    { knobs: [[10, 12], 0.9, [2.0, 2.6], 12] },
    { knobs: [[8, 10], 1.2, 0.5, 9], average: [0.12, 0.1, 0.19, 0.11, 0.21] }, // large beads, calm shapes
    { knobs: [[13, 15], 0.8, 4, 12], average: [0.16, 0.17, 0.16, 0.13, 0.11] }, // small ones, wild shapes
  ],
};

/** The look of scene n's texture, with its knobs set. Nothing for a texture that has no looks listed. */
export function lookOf(n, texture) {
  const looks = LOOKS[texture];
  if (!looks) return undefined;
  const look = pick(looks, rnd(n, 60));
  return { ...look, knobs: look.knobs.map((knob, i) => (Array.isArray(knob) ? between(...knob, rnd(n, 61 + i)) : knob)) };
}
