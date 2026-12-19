// Entry point: the clock, the pause button, and the frame loop.
//
// Two numbers drive everything. `journey` is the position in the endless series of scenes: its whole part is the
// scene on screen and its fraction is how far the next one has come. `motionTime` is the clock for the slow
// drifting of cameras and materials. Time moves both forward; scrolling moves both, in either direction.

import { SCENE_SECONDS, SCREENS_PER_SCENE, MOTION_PER_SCREEN } from './config.js';
import { clamp01 } from './math.js';
import { createRenderer } from './renderer.js';
import { describeFrame, drift } from './frame.js';
import { scene, pin, FAMILY } from './scenes.js';
import { RECIPE } from './materials.js';
import { startScroll, scrolledScreens, scrolledWithin } from './scroll.js';

const canvas = document.getElementById('scope');
const pauseButton = document.getElementById('pause');
const params = new URLSearchParams(location.search);

// ?layout=disc and ?texture=strata give every odd-numbered scene that layout or texture, to see it in many settings.
const named = (table, name) => (name === null ? undefined : table[name.toUpperCase()]);
pin({ layout: named(FAMILY, params.get('layout')), texture: named(RECIPE, params.get('texture')) });

const renderer = await createRenderer(canvas);
if (!renderer) document.documentElement.classList.add('no-gl');

// ---------- pause ----------
// With reduced motion on, it holds still until asked to play.
let paused = matchMedia('(prefers-reduced-motion: reduce)').matches || params.has('paused');

function showPaused() {
  pauseButton.setAttribute('aria-pressed', String(paused));
  pauseButton.setAttribute('aria-label', paused ? 'Play motion' : 'Pause motion');
}
pauseButton.addEventListener('click', () => { paused = !paused; showPaused(); });
showPaused();

// ---------- clock ----------
let journey = Number(params.get('journey')) || 0;
let motionTime = 0;

/** Moves on by dt seconds of real time and `screens` screens of scrolling. */
function advance(dt, screens) {
  const auto = paused ? 0 : 1;
  const motion = dt * auto + screens * MOTION_PER_SCREEN;
  drift(journey, motion, motionTime);
  motionTime += motion;
  journey += dt * auto / SCENE_SECONDS + screens / SCREENS_PER_SCENE;
}

function draw() {
  if (!renderer) return;
  const corner = Math.hypot(canvas.clientWidth, canvas.clientHeight) / Math.max(1, Math.min(canvas.clientWidth, canvas.clientHeight));
  renderer.draw(describeFrame(journey, motionTime, corner), clamp01(parseFloat(document.body.dataset.calm) || 0));
}

// ---------- loop ----------
let pendingScreens = 0, last = 0, lastDrawn = -1e9, drewLastFrame = false;

function frame(now) {
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
  if (drewLastFrame && last && renderer) renderer.tune((now - last) / 1000, now);
  last = now;

  pendingScreens += scrolledScreens(dt, now);
  const release = pendingScreens * (1 - Math.exp(-dt * 9));      // ease scroll in, so it never jerks
  pendingScreens -= release;
  advance(dt, release);

  // Battery: a still picture is not redrawn at all, slow drift is drawn 30 times a second,
  // and only active scrolling gets every frame.
  const scrolling = scrolledWithin(300, now) || Math.abs(pendingScreens) > 0.002;
  drewLastFrame = false;
  if (scrolling || (!paused && now - lastDrawn >= 32)) {
    draw();
    lastDrawn = now;
    drewLastFrame = true;
  }
  requestAnimationFrame(frame);
}

startScroll();
draw();
requestAnimationFrame(frame);

// ---------- for looking around ----------
// ?journey=12.6 opens at a position and ?paused holds it still. The same is available from the console:
// kaleidoscope.seek(12.6) jumps, kaleidoscope.scene(13) shows what a scene is made of.
window.kaleidoscope = {
  get journey() { return journey; },
  get paused() { return paused; },
  set paused(value) { paused = !!value; showPaused(); },
  seek(position) { journey = Number(position) || 0; draw(); },
  scene,
};
