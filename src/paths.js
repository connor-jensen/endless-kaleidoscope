// Smooth lines through time, for the camera and whatever else moves. Every one of them has a smooth speed, and a speed that itself changes
// smoothly: no corners in a line, nor in its slope, nor in the slope of that.
//
// Most are splines: a list of points at even steps, and a line drawn near them (a uniform cubic B-spline). Two things make these useful here. The line never leaves
// the points it runs between, so points within bounds make a line within bounds. And it never goes faster than the points are apart.

import { rnd } from './random.js';

/** The line near `points`, at place x: at a whole x it is near points[x]. Past either end it stays at the last one. */
export function spline(points, x) {
  const i = Math.floor(x), t = x - i, s = 1 - t, last = points.length - 1, at = (k) => points[k < 0 ? 0 : k > last ? last : k];
  return (s * s * s * at(i - 1) + (4 - 6 * t * t + 3 * t * t * t) * at(i) + (4 - 6 * s * s + 3 * s * s * s) * at(i + 1) + t * t * t * at(i + 2)) / 6;
}

/** A line that wanders at random between -1 and 1, and turns about every `every`. It is fixed by the scene and a channel, a number below 64. */
export function wander(n, channel, every) {
  const points = Array.from({ length: 64 }, (_, j) => 2 * rnd(n, 1000 + 64 * channel + j) - 1), from = 4 + rnd(n, 600 + channel);
  return (x) => spline(points, from + x / every);
}

/** Adds up a rate that changes every `every`: how far that gets. rate(j) is what it is in step j. */
export function travel(every, rate, steps = 80) {
  const FROM = 4, points = [0];
  for (let j = 1; j < steps; j++) points.push(points[j - 1] + every * rate(j));
  const home = spline(points, FROM);
  return (x) => spline(points, FROM + x / every) - home;
}

// ---------- turns, added up ----------
// A ball that rolls on in a new direction, or a disc that glides, cannot just add up its x and y: what comes next depends on how it lies by now.
// So both are followed step by step from the start. The steps are short, and each is worked out so closely (after Magnus) that there is no telling where they join.

const STEP = 0.5, G = Math.sqrt(3) / 6;

/**
 * @param {(x: number) => number[]} speed which way it goes at x, and how fast
 * @param {(a, b, h) => any} move   the turn made in a short time h, from its speeds a little after the start of that and a little before the end
 * @param {(held, by) => any} join  one turn after another
 */
export function follow(speed, move, join, home) {
  const held = [home];
  const step = (x, h) => move(speed(x + (0.5 - G) * h), speed(x + (0.5 + G) * h), h);
  return (x) => {
    x = Math.max(0, x);
    const i = Math.floor(x / STEP);
    while (held.length <= i) held.push(join(held[held.length - 1], step((held.length - 1) * STEP, STEP)));
    return join(held[i], step(i * STEP, x - i * STEP));
  };
}
