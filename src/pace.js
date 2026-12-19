// Decides how large the picture is drawn: smaller when frames come slowly, and larger again after a long smooth spell.
//
// Frames can come slowly for two reasons. The GPU may not keep up, and then a smaller picture helps. Or the browser may hand out fewer of
// them, as phones do to save power and some do for a page inside another page, and then a smaller picture is only a worse one. To tell
// the two apart it rests now and then: for a few frames nothing is drawn, so however far apart those come is the browser's own doing.

const REST = 10;               // how many frames a rest lasts. They show the last picture, for a sixth of a second as a rule
const SETTLE = 2;              // the first of them may still be waiting for the GPU to finish
const TRUST = 10000;           // how long what a rest told is taken to hold, in milliseconds
const FLOOR = 60000;           // and how long to keep off a size that has just turned out to be too large

/**
 * @param {number} sizes     how many sizes there are to choose from, largest first
 * @param {() => void} changed called when another one is chosen
 */
export function createPace(sizes, changed) {
  let size = 0, slow = 0, quick = 0, raisedAt = -1e9, floor = 0, floorUntil = 0;
  let beat = 0, heard = [], heardAt = -1e9, resting = true;        // it starts with a rest, to know the beat before there is anything to judge

  function choose(next) {
    size = next;
    slow = quick = 0;
    changed();
  }

  return {
    /** Which size to draw at. */
    get size() { return size; },
    /** Whether the next frame is one to leave out, and to tell `listen` about. */
    get resting() { return resting; },

    /** Call with the time since the last frame, in seconds, and the time now, in milliseconds, for every frame of a rest. */
    listen(interval, now) {
      heard.push(interval);
      if (heard.length < REST) return;
      const calm = heard.slice(SETTLE).sort((a, b) => a - b);
      beat = Math.min(0.05, calm[calm.length >> 1]);
      heard = [];
      heardAt = now;
      resting = false;
    },

    /** Call with the same for every frame that follows one that was drawn. */
    tune(interval, now) {
      if (interval > 0.25) return;                                  // the page was away, or something else held it up
      slow = interval > Math.max(0.03, 1.35 * beat) ? slow + 1 : Math.max(0, slow - 1);
      quick = interval < Math.max(0.02, 1.15 * beat) ? quick + 1 : 0;
      if (slow > 12) {
        slow = 0;
        if (now - heardAt > TRUST) { resting = true; return; }      // the beat itself may have changed
        if (size === sizes - 1) return;
        if (now - raisedAt < 4000) { floor = size + 1; floorUntil = now + FLOOR; }        // the step up was too much
        choose(size + 1);
      } else if (quick > 240 && size > 0 && (size - 1 >= floor || now > floorUntil)) {
        raisedAt = now;
        choose(size - 1);
      }
    },
  };
}
