// Keeps the shaders of the coming scenes ready, and hides what the last step of that costs.
//
// A build of the shader is made in the background, but the graphics driver finishes it only when it first draws, and nothing on the page can move while it does: see
// `warm` in renderer.js. So that is done while a scene rests, for all that is needed until the next scene that rests for long enough, and for that while the clock is
// eased down until hardly anything moves. A picture that comes a quarter of a second late then looks like all the others.

import { buildsUntil } from './frame.js';

const GAP = 3;                                              // pictures between one build and the next, so that they come through now and then
const SLOW = 0.055;                                         // how slowly the clock has to run, against 1
const SOON = 8, LAST = 3;                                   // seconds before a change: when to warm whatever is ready, and when to wait for the rest
const PATIENCE = 4000;                                      // ms: how long a page just opened stays that slow for shaders that are not ready to be warmed yet

export function createAhead(renderer, clock) {
  let known = null, needed = [], own = [], free = 0, opening = performance.now();

  return {
    /** Call when the page has to look again at what it needs, as all of it was lost. */
    forget() { known = null; },

    /**
     * Call before each picture, with the scene on screen, how many seconds of its rest are left, and whether somebody is scrolling, who would see the clock ease and is
     * not to be kept waiting. Returns whether a picture has to be drawn now, moving or not.
     */
    step(n, left, busy) {
      if (n !== known) {
        known = n;
        const { builds, own: first, upTo } = buildsUntil(n);
        needed = builds;
        own = builds.slice(0, first);
        // and what will be needed there. Those of the scene before are for whoever scrolls back
        renderer.prepare([...builds, ...buildsUntil(upTo).builds, ...buildsUntil(n - 1).builds]);
      }
      renderer.next();
      const calm = renderer.settled(), cold = renderer.cold(needed), warmable = cold.filter(renderer.warmable), hidden = !renderer.quick();
      if (!cold.length || busy || performance.now() - opening > PATIENCE) opening = -Infinity;
      // They are done all together, so that it is only eased once, unless one of them takes too long. And no change begins without its own: it waits for those.
      const due = warmable.length > 0 && (warmable.length === cold.length || left < SOON);
      const missing = left < LAST && renderer.cold(own).length > 0;
      clock.slowed = !calm || !busy && (hidden && due || missing || opening > 0 && cold.length > 0);
      free = calm ? free + 1 : 0;
      if (!calm || !warmable.length || free <= GAP || busy || hidden && clock.rate > SLOW) return false;
      renderer.warm(warmable[0]);
      return true;
    },
  };
}
