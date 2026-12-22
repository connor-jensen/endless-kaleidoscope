// The series: what comes after what. One entry for each scene, with the change out of it and how long both take, each chosen by what is beside it. So they are
// chained, outwards from scene 0. What was chosen is kept, and choosing the next one takes a fraction of a millisecond, so any scene is soon reached.
//
// This only keeps the entries and finds them again. What goes into one is chosen in changes/order.js:
//
//   n, fam, texture     the scene, its layout and its texture
//   draw                which draw of its shape settings it has: see shapeOf in scenes.js
//   start, rest, long   when it comes to rest, how long it does, and how long the change out of it takes, in seconds
//   change, way         that change: a transformation as in changes/index.js, and which way it runs. change is null where the next scene's mirrors arrive as on main
//   falls, rises        for how many seconds of its rest the camera dives, at the end of it or from the start, if it does: see camera.js
//   opens               for those: whether they are this scene's own, which open out, and not the next one's, which close in

let entries = new Map(), first = 0, last = 0, choose = null, underway = null;

/**
 * Has a generator choose the entries: choose(n, way) puts in the one for scene n, next to the one before it if way is 1, and after it if way is -1, and completes that.
 * It may take several steps over it, and leaves everything as it was between them.
 */
export function chooseBy(how) { choose = how; restart(); }
/** Forgets all of it, for when something is pinned. */
export function restart() { entries.clear(); first = last = 0; underway = null; }

/** What is known of scene n so far, for whoever chooses. */
export const known = (n) => entries.get(n);
export function put(n, entry) { entries.set(n, entry); }
export function drop(n) { entries.delete(n); }

/** Scene n: its layout, texture and settings. The change out of it may not have been chosen yet. */
export function entryAt(n) {
  let entry = entries.get(n);
  if (entry) return entry;
  if (!entries.has(0)) for (const _ of choose(0, 1));
  while (last < n) while (!onward());
  while (first > n) { for (const _ of choose(first - 1, -1)); first--; }
  return entries.get(n);
}

/** Goes on for one step with choosing the next one at the end. Returns whether that is done. */
function onward() {
  underway ??= choose(last + 1, 1);
  if (!underway.next().done) return false;
  underway = null;
  last++;
  return true;
}

/** Has everything up to scene n chosen, a little at each call, so that it is there when it is wanted. To be called for every frame. */
export function lookAhead(n) { if (last < n) onward(); }

/** The same with the change out of it. */
export function changeAfter(n) {
  const entry = entryAt(n);
  if (entry.long === undefined) entryAt(n + 1);
  return entry;
}

/** The scene on screen at a moment. */
export function sceneAt(seconds) {
  if (seconds < 0) { while (entryAt(first).start > seconds) entryAt(first - 1); } else while (entryAt(last).start <= seconds) entryAt(last + 1);
  let lo = first, hi = last;                                // it is not after hi
  while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (entries.get(mid).start <= seconds) lo = mid; else hi = mid - 1; }
  return lo;
}
