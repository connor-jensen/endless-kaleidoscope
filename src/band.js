// The band: a hyperbolic tiling, like the disc's, unrolled into an endless strip by w = 4/pi atanh(z). The strip's middle
// line is one of the tiling's own mirrors, which other mirrors cross squarely every `step`, so between two of those is all
// there is to know of it. Along that line hyperbolic space slides without changing size, and so does the strip.

import { SCENE_SECONDS, HOLD } from './config.js';
import { smooth } from './math.js';

/**
 * @param {number} p     how many mirrors cross at the corner the tile is described from. Has to be even, or none of them crosses the middle squarely
 * @param {number} q     and at its other corner, not counting the square one
 * @param {boolean} slant whether the middle line runs from the first corner to the other (q has to be even too), and not to the square one
 * @returns the tile's mirrors as the shader needs them, how far its corners are, and the point in it that is farthest from
 *   its sides, with that distance: `anchor` and `margin`, in strip units (the strip is 2 wide)
 */
export function bandOf(p, q, slant) {
  const al = Math.PI / p, ratio = Math.cos(Math.PI / q) / Math.sin(al);
  const HR = 1 / Math.sqrt(ratio * ratio - 1), HD = Math.sqrt(1 + HR * HR);          // the round mirror: its radius, and how far out its centre is
  const dc = HD * Math.cos(al), ext = dc - Math.sqrt(dc * dc - 1), square = HD - HR;  // how far out the other two corners are
  const tilt = slant ? al : 0, step = 4 / Math.PI * Math.atanh(slant ? ext : square);

  const sides = [], turn = Math.asin(ext * Math.sin(al) / HR);
  for (let i = 0; i <= 60; i++) {
    const t = i / 60, a = turn * t;
    sides.push([square * t, 0], [ext * t * Math.cos(al), ext * t * Math.sin(al)], [HD - HR * Math.cos(a), HR * Math.sin(a)]);
  }
  const strip = sides.map(([x, y]) => {
    const u = x * Math.cos(tilt) + y * Math.sin(tilt), v = y * Math.cos(tilt) - x * Math.sin(tilt);
    return [Math.log(((1 + u) ** 2 + v * v) / ((1 - u) ** 2 + v * v)) / Math.PI, 2 / Math.PI * Math.atan2(2 * v, 1 - u * u - v * v)];
  });
  const room = (x, y) => Math.min(...strip.map(([a, b]) => Math.hypot(a - x, b - y)));
  let anchor = [0, 1].map((k) => (strip[60 * 3][k] + strip[60 * 3 + 1][k]) / 3), margin = room(...anchor);   // start from the middle of its corners
  for (let reach = 0.1; reach > 1e-4; reach *= 0.8) {
    for (let k = 0; k < 8; k++) {
      const at = [anchor[0] + reach * Math.cos(k * Math.PI / 4), anchor[1] + reach * Math.sin(k * Math.PI / 4)], found = room(...at);
      if (found > margin) { margin = found; anchor = at; }
    }
  }
  // the same, but as the crow flies in the disc, where the shader measures how far a point is from its mirrors
  const along = (Math.PI / 4) * anchor[0], up = (Math.PI / 4) * anchor[1], d = Math.cosh(2 * along) + Math.cos(2 * up);
  const u = Math.sinh(2 * along) / d, v = Math.sin(2 * up) / d, x = u * Math.cos(tilt) - v * Math.sin(tilt), y = v * Math.cos(tilt) + u * Math.sin(tilt);
  const inradius = 1.1 * Math.min(y, Math.sin(al) * x - Math.cos(al) * y, Math.hypot(x - HD, y) - HR);
  return { al, HR, HD, ext, tilt, step, anchor, margin, inradius };
}

/**
 * How far the strip has slid, in strip units. On its way out it slides on, ever slower, and comes to rest with a tile just
 * where the first one started, or its mirror image (`flipped`), so that this tile is all there is to see once the strip has
 * grown. The pattern repeats every two steps.
 * @param {number} size  how large the strip is now, half its width on screen
 * @param {number} start and at arrival 0
 */
export function slideOf({ band: { step, anchor }, flowRate, R1 }, flow, arrival, leaving, size, start) {
  const every = 2 * step, turns = (x) => ((x % every) + every) % every;
  if (!leaving) return { slide: turns(flow * smooth(0.65, 1, arrival)), flipped: false };   // at arrival 0 it has to be at home, also when scrolled back to
  const share = 0.6, t = Math.min(1, (1 - arrival) / share), way = Math.sign(flowRate);
  const coast = Math.abs(flowRate) * SCENE_SECONDS * (1 - HOLD) * share / 3;                // how far it runs on while it slows down
  const [home, mirrored] = [0, -2 * anchor[0]].map((rest) => turns(way * (rest - flow) - coast));
  // From there it is this far to the nearest place to rest. The strip is growing, and the larger it is the faster it seems
  // to slide, so it covers that in step with its growth: then it looks equally fast all the way.
  const rest = Math.min(home, mirrored) * (1 - R1 / size) / (1 - R1 / start);
  return { slide: turns(flow + way * (coast * (1 - (1 - t) ** 3) + rest)), flipped: mirrored < home };
}
