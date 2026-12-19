// Drives the kaleidoscope for the screensaver. It runs in JavaScriptCore, with no browser and no page: the scenes, the
// motion and the pacing are the web version's own modules, and this only winds them on and packs the result for the GPU.

import { SCENE_SECONDS } from '../src/config.js';
import { describeFrame, drift, locate, buildFor, buildsOf } from '../src/frame.js';
import { scene } from '../src/scenes.js';
import { RECIPE } from '../src/materials.js';

/** The textures whose recipes in fields.glsl never read uTime. Keep this in step with them. */
const TIMELESS = [RECIPE.STRATA, RECIPE.VOID, RECIPE.LABYRINTH, RECIPE.FEATHERS, RECIPE.CHLADNI, RECIPE.MARBLE, RECIPE.AGATE, RECIPE.SPOTS,
  RECIPE.KNOTS, RECIPE.FROST, RECIPE.BLOOMS, RECIPE.VEINS, RECIPE.SHELLS, RECIPE.BEADS];

/** How long the shader's clock runs, in seconds, before it looks for a chance to start again. */
const CLOCK_LIMIT = 7200;

let journey = 0, motionTime = 0, clockStart = 0;

/**
 * The time the shader is given. A GPU's numbers are too coarse for a clock that has run for days: the drifting textures
 * would begin to judder. So it starts again now and then, while both scenes in play have textures that take no notice.
 */
function shaderTime(layers) {
  if (motionTime - clockStart > CLOCK_LIMIT && layers.every((l) => TIMELESS.includes(l.recipe))) clockStart = motionTime;
  return motionTime - clockStart;
}

/** Jumps to a position in the journey. Scenes are chained from scene 0, so walk there instead of recursing all the way back. */
function start(position) {
  for (let n = 0; n <= position; n++) scene(n);
  journey = position;
  motionTime = clockStart = 0;
}

/** Moves on by dt seconds. */
function advance(dt) {
  drift(journey, dt, motionTime);
  motionTime += dt;
  journey += dt / SCENE_SECONDS;
}

/**
 * Packs one frame into `out`, four floats to a slot. Uniforms in shader-head.metal reads it back in the same order.
 * The five numbers after them say which build of the shader draws it.
 */
function write(out, width, height) {
  const corner = Math.hypot(width, height) / Math.max(1, Math.min(width, height));
  const f = describeFrame(journey, motionTime, corner);
  let at = 0;
  const slot = (v) => { for (let i = 0; i < 4; i++) out[at++] = v[i] ?? 0; };
  slot([width, height, shaderTime(f.layers), f.arrival]);
  slot([f.morph, f.band]);
  for (const l of f.layers) {
    slot([l.family, l.recipe]);
    slot(l.p0); slot(l.p1); slot(l.cam); slot(l.mat); slot(l.anim); slot(l.knobs); slot(l.lines);
  }
  for (const s of f.styles) { slot(s.stops); slot(s.soft); slot(s.accent); slot([s.pivot, s.spread, s.average[4]]); slot(s.average); }
  for (let i = 0; i < f.palette.length; i += 3) slot([f.palette[i], f.palette[i + 1], f.palette[i + 2]]);
  for (const number of buildFor(f)) out[at++] = number;
}

/** The builds coming up, five numbers each, so they can be ready before they are wanted: this scene's and the next ones'. */
function upcoming(scenes) {
  const { n } = locate(journey);
  return Array.from({ length: scenes }, (_, i) => buildsOf(n + i, motionTime)).flat(2);
}

globalThis.director = { start, advance, write, upcoming, journey: () => journey, setClock: (t) => { motionTime = t; } };
