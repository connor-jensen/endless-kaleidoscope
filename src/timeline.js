// The one clock. `seconds` is all there is to know about a moment: everything drawn follows from it, and nothing is remembered.
//
// It also counts out the scenes. Each has a length of its own, and rests and changes for as long as it likes, all drawn from its number.
// A place in the series can also be given as a `journey` position: the whole part is the scene on screen, and the fraction how far
// the next one has come. The first HOLD of the fraction is the scene at rest, and the rest of it is the change.

import { rnd, between } from './random.js';
import { SCENE_SECONDS, UNEVEN, CHANGE_SECONDS, LEAST_REST, HOLD } from './config.js';

/** When scene n starts to rest: at even steps, each moved a little to either side. So any scene can be found without adding up those before it. */
const startOf = (n) => SCENE_SECONDS * (n + UNEVEN * (rnd(n, 60) - 0.5));

/** When scene n begins to rest, when it starts to change into the next, and when it is gone. */
export function spanOf(n) {
  const start = startOf(n), end = startOf(n + 1);
  return { start, change: end - Math.min(end - start - LEAST_REST, between(...CHANGE_SECONDS, rnd(n, 61))), end };
}

/** The scene on screen at a moment, and how far the next one has arrived, 0 while it rests. */
export function placeOf(seconds) {
  let n = Math.floor(seconds / SCENE_SECONDS);
  while (startOf(n) > seconds) n--;
  while (startOf(n + 1) <= seconds) n++;
  const { change, end } = spanOf(n);
  return { n, arrival: Math.max(0, (seconds - change) / (end - change)) };
}

export function journeyAt(seconds) {
  const { n, arrival } = placeOf(seconds), { start, change } = spanOf(n);
  return n + (arrival > 0 ? HOLD + (1 - HOLD) * arrival : HOLD * (seconds - start) / (change - start));
}

export function secondsAt(journey) {
  const n = Math.floor(journey), part = journey - n, { start, change, end } = spanOf(n);
  return part <= HOLD ? start + (change - start) * part / HOLD : change + (end - change) * (part - HOLD) / (1 - HOLD);
}

/**
 * The time the textures drift by. A GPU's numbers are too coarse for a clock that has run for days, and the textures would begin to judder. So this
 * one runs up and down between 0 and an hour, and takes half a minute over turning round.
 */
export function textureTime(seconds) {
  const HOUR = 3600, TURN = 15, away = Math.abs(seconds / HOUR - 2 * Math.round(seconds / HOUR / 2)) * HOUR;      // plain ups and downs, with sharp corners
  const round = (x) => (x >= TURN ? x : TURN * (3 + 6 * (x / TURN) ** 2 - (x / TURN) ** 4) / 8);                     // a parabola's kin, that runs on into a straight line without a seam
  return away < HOUR / 2 ? round(away) : HOUR - round(HOUR - away);
}
