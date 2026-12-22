// The transformations: changes in which one pattern becomes the next, where otherwise the next one's mirrors arrive over it. See docs/transformations.md.
//
// Each group of them has a file here and a shader of the same name in ../shaders, and its own ten stages, so that groups never touch one another's code.
// A file exports CHANGES, a list of
//
//   kind           its name, for ?change=, and for telling two alike changes in a row
//   stages         [first, last]: the numbers of the shader builds it uses, from its group's ten
//   fits(a, b)     whether scene a, as it is, can become scene b, as it is. Backwards is tried by itself: see `way`
//   gives(seed)    for ?change=: settings [for a, for b] that make them fit, where they do not by themselves. scene() in scenes.js reads them with `given`
//   wish(a, b, way)        what it needs of the cameras: { from, to }, as in camera.js
//   plan(a, b, way)        if it has much to work out first: { step }, to do that a little at a time, before it is wanted. step() goes on with it and returns true once it is done.
//                          frame() has to come out the same however far that got
//   frame(moment)          this moment of it: { stage, move, morph?, layers? }. move: up to 32 numbers, for the shader's uMove. layers: if they are not the two as handed over.
//                          moment: { a, b, way, share, seconds, corner, layers }. share runs from 0 (all a) to 1 (all b), evenly in time. layers: a's and b's, as at rest
//
// a is always the scene it is written from, and the shader's layer A; b the one it is written to, and layer B. With way -1 it is played backwards: b is on screen
// first, and share runs from 1 to 0.

import { scene, pinnedChange, give } from '../scenes.js';
import { wish } from '../camera.js';
import { CHANGES as straight } from './straight.js';
import { CHANGES as round } from './round.js';
import { CHANGES as eyes } from './eyes.js';
import { CHANGES as circles } from './circles.js';

export const ALL = [...straight, ...round, ...eyes, ...circles];

/** The transformation out of scene n, { change, way }, or null if the next scene's mirrors arrive as they always did. For now only those asked for by ?change=. */
export function transformOf(n) {
  const change = ALL.find((c) => c.kind === pinnedChange());
  if (!change) return null;
  if (change.fits(scene(n), scene(n + 1))) return { change, way: 1 };
  if (change.fits(scene(n + 1), scene(n))) return { change, way: -1 };
  return null;
}

// With ?change= and ?pair=a,b the scenes 1 and 2, 3 and 4, and so on are given settings that fit, so look at the changes out of odd-numbered scenes. (Those out of
// even ones may not fit, and are then as before.)
give((n) => {
  const gives = ALL.find((c) => c.kind === pinnedChange())?.gives;
  return gives ? gives(Math.floor((n + 1) / 2))[Math.abs(n % 2) === 1 ? 0 : 1] : {};
});

wish((n) => {
  const found = transformOf(n);
  if (!found?.change.wish) return null;
  return found.way > 0 ? found.change.wish(scene(n), scene(n + 1), 1) : found.change.wish(scene(n + 1), scene(n), -1);
});

let ahead = { n: null, plan: null };
/** Gets the change out of scene n ready, a little at each call. To be called for every frame, or the first one of the change would be late. */
export function planAhead(n) {
  if (ahead.n !== n) {
    const found = transformOf(n), pair = found && (found.way > 0 ? [scene(n), scene(n + 1)] : [scene(n + 1), scene(n)]);
    ahead = { n, plan: found?.change.plan?.(...pair, found.way) };
  }
  if (ahead.plan?.step()) ahead.plan = null;
}
