// Drives the kaleidoscope for the screensaver. It runs in JavaScriptCore, with no browser and no page: the scenes, the
// motion and the pacing are the web version's own modules, and this only keeps the clock and packs the result for the GPU.

import { frameAt, buildFor, buildsOf, createScreen } from '../src/frame.js';
import { placeOf, journeyAt, secondsAt, openingFrom } from '../src/timeline.js';
import { lookAhead } from '../src/series.js';
import { planAhead } from '../src/changes/index.js';

/** The clock. The picture follows from it and from nothing else: see timeline.js. */
let seconds = 0;

const planFor = createScreen();

/** Jumps to a position in the journey. */
function start(position) { seconds = secondsAt(position); }

/** Opens at scene n, or the first one after it that rests for long enough. */
function open(n) { start(openingFrom(n)); }

/** Moves on by dt seconds, and goes on a little with choosing the scenes to come. The camera looks at the ones after the next. */
function advance(dt) {
  seconds += dt;
  lookAhead(placeOf(seconds).n + 6);
  planAhead(placeOf(seconds).n);
}

/**
 * Packs one frame into `out`, four floats to a slot. Uniforms in shader-head.metal reads it back in the same order.
 * The five numbers after them say which build of the shader draws it.
 */
function write(out, width, height) {
  const corner = Math.hypot(width, height) / Math.max(1, Math.min(width, height));
  const f = frameAt(seconds, planFor(seconds, corner));
  let at = 0;
  const slot = (v) => { for (let i = 0; i < 4; i++) out[at++] = v[i] ?? 0; };
  slot([width, height, f.time, f.arrival]);
  slot([f.morph, f.band]);
  for (const l of f.layers) {
    slot([l.family, l.recipe]);
    slot(l.p0); slot(l.p1); slot(l.cam); slot(l.mat); slot(l.anim); slot(l.knobs); slot(l.lines);
  }
  for (const s of f.styles) { slot(s.stops); slot(s.soft); slot(s.accent); slot([s.pivot, s.spread, s.average[4]]); slot(s.average); }
  for (let i = 0; i < f.palette.length; i += 3) slot([f.palette[i], f.palette[i + 1], f.palette[i + 2]]);
  for (let i = 0; i < 32; i += 4) slot(f.move.slice(i, i + 4));
  for (const number of buildFor(f)) out[at++] = number;
}

/** The builds coming up, five numbers each, so they can be ready before they are wanted: this scene's and the next ones'. */
function upcoming(scenes) {
  const { n } = placeOf(seconds);
  return Array.from({ length: scenes }, (_, i) => buildsOf(n + i)).flat(2);
}

globalThis.director = { start, open, advance, write, upcoming, journey: () => journeyAt(seconds) };
