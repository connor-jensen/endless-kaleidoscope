// Decides how large the picture is drawn, and how often. Sharpness comes first: it starts at the screen's full resolution and 60 frames a
// second. A GPU that cannot keep up draws fewer frames, down to 30 a second, and only when that is still too many does it draw fewer pixels.
// After a long smooth spell it tries to go back up the same way.
//
// Frames can also come slowly because the browser hands out fewer of them, as phones do to save power and some do for a page inside another
// page. To tell that from a slow GPU it rests now and then: for a few frames nothing is drawn, so however far apart those come is the
// browser's own doing. Before a rest it asks for the picture to come to a stop, or it would freeze on the move. What a rest tells is the beat, and pictures are drawn on every beat, or every second or third, so that they come evenly.

const FASTEST = 1 / 60, SLOWEST = 1 / 30;     // seconds from one picture to the next
const REST = 10;               // how many frames a rest lasts. They show the last picture, for a sixth of a second as a rule
const SETTLE = 2;              // the first of them may still be waiting for the GPU to finish
const TRUST = 10000;           // how long what a rest told is taken to hold, in milliseconds
const TRIAL = 20000;           // how long a step up is on trial
const FLOOR = 60000;           // and how long to keep off one that turned out to be too much

/**
 * @param {number[]} shares    the sizes there are to choose from, as shares of the screen's own resolution, largest first
 * @param {() => void} changed called when another one is chosen
 */
export function createPace(shares, changed) {
  let beat = FASTEST, heard = [], heardAt = -1e9, resting = true, asking = false;  // it starts with a rest, to know the beat before there is anything to judge
  let steps = ladder(), step = 0, late = [], slow = 0, quick = 0, early = 0, raisedAt = -1e9, floor = 0, floorUntil = 0;

  /** What to try, best first: all the rates at full size, then all the sizes at the slowest rate. `every` counts beats. */
  function ladder() {
    const rates = [Math.max(1, Math.ceil(0.95 * FASTEST / beat))];
    while ((rates[rates.length - 1] + 1) * beat < 1.05 * SLOWEST) rates.push(rates[rates.length - 1] + 1);
    return [...rates.map((every) => ({ share: shares[0], every })), ...shares.slice(1).map((share) => ({ share, every: rates[rates.length - 1] }))];
  }

  function choose(next) {
    const { share } = steps[step];
    step = next;
    late = [];
    slow = quick = 0;
    if (steps[step].share !== share) changed();
  }

  /** The step down that should be enough, from how late the last pictures were. */
  function enough() {
    const { share, every } = steps[step], typical = late.sort((a, b) => a - b)[late.length >> 1], over = typical / (every * beat);
    let next = step + 1;
    // Lateness comes in whole beats and so looks worse than it is. Only go further than one step when it is far too much.
    while (next < steps.length - 1 && over > 2 && steps[next].share ** 2 / steps[next].every > 1.5 * share ** 2 / every / over) next++;
    return next;
  }

  function rest() { asking = true; }

  return {
    /** How large to draw, as a share of the screen's own resolution. */
    get share() { return steps[step].share; },
    /** Whether the next frame is one to leave out, and to tell `listen` about. */
    get resting() { return resting; },
    /** Whether it would like to rest. Call `rest` once nothing moves any more. */
    get asking() { return asking; },
    rest() { heard = []; resting = true; asking = false; },
    /** Whether it is too soon for the next picture, this many seconds after the last one. */
    tooSoon(since) { return since < (steps[step].every - 0.5) * beat; },

    /** Call with the time since the last frame, in seconds, and the time now, in milliseconds, for every frame of a rest. */
    listen(interval, now) {
      heard.push(interval);
      if (heard.length < REST) return;
      const { share } = steps[step], found = heard.slice(SETTLE).sort((a, b) => a - b)[(REST - SETTLE) >> 1];
      resting = false;
      heardAt = now;
      slow = quick = early = 0;
      late = [];
      if (Math.abs(found / beat - 1) < 0.2) return;
      beat = Math.min(0.05, Math.max(0.004, found));
      steps = ladder();
      step = steps.findIndex((s) => s.share === share);            // the same size, and at full size the fastest rate again
      floor = 0;
    },

    /** Call with the same for every picture that follows another one. */
    tune(interval, now) {
      if (asking || interval > 0.25) return;                                  // the page was away, or something else held it up
      const due = steps[step].every * beat;
      // One in ten may come late. More than that shows as a stutter, and fewer frames that come evenly look better.
      if (interval > due + 0.4 * beat) { slow++; late.push(interval); quick = 0; } else { slow = Math.max(0, slow - 0.1); quick++; }
      if (slow === 0) late = [];
      early = interval < due - 0.4 * beat ? early + 1 : 0;
      if (early > 30) { rest(); return; }                           // the browser has begun to hand out more
      if (slow > 10) {
        if (now - heardAt > TRUST) { rest(); return; }              // or fewer
        if (step === steps.length - 1) { slow = 0; late = []; return; }
        if (now - raisedAt < TRIAL) { floor = step + 1; floorUntil = now + FLOOR; }
        choose(enough());
      } else if (quick > 180 && step > 0 && (step - 1 >= floor || now > floorUntil)) {
        raisedAt = now;
        choose(step - 1);
      }
    },
  };
}
