// The transformations: changes in which one pattern becomes the next, where otherwise the next one's mirrors arrive over it. See docs/transformations.md.
//
// Each group of them has a file here and a shader of the same name in ../shaders, and its own ten stages, so that groups never touch one another's code.
// A file exports CHANGES, a list of
//
//   kind           its name, for ?change=, and for telling two alike changes in a row
//   stages         [first, last]: the numbers of the shader builds it uses, from its group's ten
//   fits(a, b)     whether scene a, as it is, can become scene b, as it is. Backwards is tried by itself: see `way`. It is asked while scenes are still being chosen, so
//                  it may only go by the shapes of the two (shapeOf in scenes.js) and by how long the change is (spanOf), not by cameras, colours or other scenes
//   wish(a, b, way)        what it needs of the cameras: { from, to }, as in camera.js
//   frame(moment)          this moment of it: { stage, move, morph?, layers? }. move: up to 32 numbers, for the shader's uMove. layers: if they are not the two as handed over.
//                          moment: { a, b, way, share, seconds, corner, layers }. share runs from 0 (all a) to 1 (all b), evenly in time. layers: a's and b's, as at rest
//
// a is always the scene it is written from, and the shader's layer A; b the one it is written to, and layer B. With way -1 it is played backwards: b is on screen
// first, and share runs from 1 to 0.
//
// Which of them comes when is chosen in order.js, which also says how much each is liked.

import { scene } from '../scenes.js';
import { chooseBy, changeAfter } from '../series.js';
import { wish } from '../camera.js';
import { dealer, nameOf, alikeOf } from './order.js';
import { CHANGES as straight } from './straight.js';
import { CHANGES as round } from './round.js';
import { CHANGES as eyes } from './eyes.js';
import { CHANGES as circles } from './circles.js';

export const ALL = [...straight, ...round, ...eyes, ...circles];
chooseBy(dealer(ALL));

/** The transformation out of scene n, { change, way }, or null if mirrors arrive or open out as they always did. */
export function transformOf(n) {
  const { change, way } = changeAfter(n);
  return change ? { change, way } : null;
}

/** For the other changes, which way they go. False: the next scene's mirrors close in over this one. True: this scene's open out and uncover the next, which is the same change run backwards. */
export const opensOut = (n) => changeAfter(n).opens;

/** What the change out of scene n is: its name, the kind it is taken for (some are alike), and which way it runs. For the checks. */
export const changeOf = (n) => ({ kind: nameOf(changeAfter(n)), like: alikeOf(changeAfter(n)), way: changeAfter(n).way });

wish((n) => {
  const found = transformOf(n);
  if (!found?.change.wish) return null;
  return found.way > 0 ? found.change.wish(scene(n), scene(n + 1), 1) : found.change.wish(scene(n + 1), scene(n), -1);
});
