// How the clock runs when it is paused, set going or scrolled. It knows nothing of the page, so that it can be tested without one.

import { SCENE_SECONDS, SCREENS_PER_SCENE } from './config.js';

/**
 * A number that follows another one a little behind, by way of four stages. However suddenly the other jumps, this one's speed, and the change in its speed, and the change in
 * that, all run on without a break.
 * @param {number} eager how quickly each stage follows, in shares a second
 */
function follower(eager, at = 0) {
  const stages = [at, at, at, at];
  return {
    get value() { return stages[3]; },
    step(goal, h) { stages.forEach((x, i) => { stages[i] = x + (1 - Math.exp(-eager * h)) * ((i ? stages[i - 1] : goal) - x); }); },
    /** Whether all of it has got there, near enough to stop. */
    settled: (goal, close) => stages.every((x) => Math.abs(x - goal) < close),
    rest(goal) { stages.fill(goal); },
  };
}

/**
 * How fast it runs in a lull, against 1. At a fifth a late picture was missed the least, but the braking itself showed. The camera is so calm now that at about half its pace a
 * picture a quarter of a second late moves on by three pixels at most, and it gets there over five seconds or so, which nobody notices.
 */
const LULL = 0.45;

/** It begins at rest, and gets going by itself. @param {boolean} paused whether it begins paused @param {number} calmest how fast it runs in a lull */
export function createClock(paused = false, calmest = LULL) {
  const STEP = 1 / 240;                                     // seconds: it goes in small steps, so that it comes out alike at any frame rate
  const pace = follower(7), scrolled = follower(12), lull = follower(1.2, calmest);
  let asked = 0;                                            // how far it has been scrolled since `scrolled` last came to rest, in screens
  return {
    paused,
    /** Whether the page itself has it stand still for a moment. */
    held: false,
    /** Whether it is to run on so slowly for a while that nobody sees if a picture comes late: see ahead.js. It begins that way. */
    slowed: true,
    /** Whether it has slowed down as far as it does in a lull, near enough. */
    get lulled() { return this.rate < 1.3 * calmest; },
    /** How fast it runs, against 1, but for any scrolling. */
    get rate() { return pace.value * lull.value; },
    /** Whether anything still moves. */
    get moving() { return !(this.paused || this.held) || pace.value > 0 || asked !== scrolled.value; },
    /** How many seconds of the kaleidoscope go by in dt seconds of real time, if `screens` screens have been scrolled since the last call. */
    take(dt, screens = 0) {
      const goal = this.paused || this.held ? 0 : 1, calm = this.slowed ? calmest : 1, before = scrolled.value;
      let gone = 0;
      asked += screens;
      for (let t = 0; t < dt - 1e-9; t += STEP) {
        const h = Math.min(STEP, dt - t);
        pace.step(goal, h); lull.step(calm, h); scrolled.step(asked, h);
        gone += h * pace.value * lull.value;
      }
      const moved = scrolled.value - before;
      if (pace.settled(goal, 1e-5)) pace.rest(goal);
      if (lull.settled(calm, 1e-5)) lull.rest(calm);
      if (scrolled.settled(asked, 1e-7)) { scrolled.rest(0); asked = 0; }
      return gone + moved * SCENE_SECONDS / SCREENS_PER_SCENE;
    },
  };
}
