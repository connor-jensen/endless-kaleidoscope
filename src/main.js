// Entry point: the clock, the pause button, and the frame loop.
//
// Two numbers drive everything. `journey` is the position in the endless series of scenes: its whole part is the
// scene on screen and its fraction is how far the next one has come. `motionTime` is the clock for the slow
// drifting of cameras and materials. Time moves both forward; scrolling moves both, in either direction.

import { SCENE_SECONDS, SCREENS_PER_SCENE, MOTION_PER_SCREEN } from './config.js';
import { clamp01 } from './math.js';
import { createRenderer } from './renderer.js';
import { describeFrame, drift, locate, buildFor, buildsOf } from './frame.js';
import { scene, pin, FAMILY } from './scenes.js';
import { RECIPE } from './materials.js';
import { startScroll, scrolledScreens, scrolledWithin } from './scroll.js';

const canvas = document.getElementById('scope');
const pauseButton = document.getElementById('pause');
const params = new URLSearchParams(location.search);

// ?layout=disc and ?texture=strata give every odd-numbered scene that layout or texture, to see it in many settings.
const named = (table, name) => (name === null ? undefined : table[name.toUpperCase()]);
pin({ layout: named(FAMILY, params.get('layout')), texture: named(RECIPE, params.get('texture')) });

// Every visit opens at a random scene, from as many as the screensaver chooses between. Scenes are chained from scene 0,
// so walk there instead of recursing all the way back.
const OPENINGS = 400;
let journey = params.has('journey') ? Number(params.get('journey')) || 0 : 1 + Math.floor(Math.random() * OPENINGS);
for (let n = 0; n < journey; n++) scene(n);

let motionTime = 0;
let preparedFor = null;          // the scene whose shaders were last asked for
let owed = true;                 // a picture is due even if nothing moves: the last one could not be drawn yet, or was wiped

// Some graphics hardware refuses the shader of one scene or another. Then it opens at the next scene that works.
const TRIES = 8;
const openings = Array.from({ length: TRIES }, (_, i) => (i ? Math.floor(journey) + i : journey));
const waiting = setTimeout(() => say('Setting up the mirrors…'), 2500);
let renderer = null;
try {
  renderer = await createRenderer(canvas, openings.map((at) => buildFor(describeFrame(at, motionTime, 2))));
  journey = openings[renderer.opening];
  renderer.onrestored = () => { preparedFor = null; owed = true; };
} catch (err) {
  console.error('The kaleidoscope cannot start:', err);
  document.documentElement.classList.add('no-gl');
  explain(err);
}
clearTimeout(waiting);
if (renderer) say('');

/** Puts words on the page, or takes them away. The second line is small print. */
function say(words, small = '') {
  const note = document.getElementById('note');
  note.hidden = !words;
  note.querySelector('p').textContent = words;
  note.querySelector('small').textContent = small;
}

/** Says why there is no picture, with enough small print to find the fault from. */
function explain(err) {
  const missing = err.message === 'No WebGL 2';
  say(missing
    ? 'This browser can’t draw the kaleidoscope: it needs WebGL 2, which is missing or turned off. Try turning on graphics acceleration in the browser’s settings, or another browser.'
    : 'The kaleidoscope couldn’t start on this device. Try reloading, or another browser.',
  [err.message.trim().split('\n')[0].slice(0, 300), err.hardware].filter(Boolean).join(' · '));
}

// ---------- pause ----------
// With reduced motion on, it holds still until asked to play.
let paused = matchMedia('(prefers-reduced-motion: reduce)').matches || params.has('paused');

function showPaused() {
  pauseButton.setAttribute('aria-pressed', String(paused));
  pauseButton.setAttribute('aria-label', paused ? 'Play motion' : 'Pause motion');
}
showPaused();

// Opened from an icon on a home screen, it has the whole screen to itself, and the button only shows for a while after a touch.
const TOUCHED = 3500;
if (navigator.standalone || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches) {
  const root = document.documentElement.classList;
  let timer = 0, unseen = false;
  const touched = (event) => {
    if (event.type === 'pointerdown') unseen = !paused && !root.contains('touched');
    root.add('touched');
    clearTimeout(timer);
    timer = setTimeout(() => root.remove('touched'), TOUCHED);
  };
  root.add('alone');
  addEventListener('pointerdown', touched);
  addEventListener('pointermove', touched);
  // the touch that brings the button up does not press it too
  pauseButton.addEventListener('click', (event) => { if (unseen && event.detail > 0) event.stopImmediatePropagation(); }, { capture: true });
}

pauseButton.addEventListener('click', () => { paused = !paused; showPaused(); });

// ---------- clock ----------
/** Moves on by dt seconds of real time and `screens` screens of scrolling. */
function advance(dt, screens) {
  const auto = paused ? 0 : 1;
  const motion = dt * auto + screens * MOTION_PER_SCREEN;
  drift(journey, motion, motionTime);
  motionTime += motion;
  journey += dt * auto / SCENE_SECONDS + screens / SCREENS_PER_SCENE;
}

addEventListener('resize', () => { owed = true; });

/** Gets the shaders for this scene and its neighbours on either side under way, each time the scene changes. */
function prepare() {
  const { n } = locate(journey);
  if (n === preparedFor) return;
  preparedFor = n;
  renderer.prepare([n, n + 1, n - 1].flatMap((scene) => buildsOf(scene, motionTime)));
}

function draw() {
  if (!renderer) return;
  prepare();
  const corner = Math.hypot(canvas.clientWidth, canvas.clientHeight) / Math.max(1, Math.min(canvas.clientWidth, canvas.clientHeight));
  const picture = describeFrame(journey, motionTime, corner);
  const build = buildFor(picture);
  owed = !renderer.draw(picture, build, clamp01(parseFloat(document.body.dataset.calm) || 0));
  if (owed && renderer.broken(build)) journey = Math.floor(journey) + 1;      // this hardware refuses it: on to the next scene
}

// ---------- loop ----------
let pendingScreens = 0, last = 0, drewLastFrame = false;

function frame(now) {
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
  const interval = (now - last) / 1000, pace = renderer?.pace;
  if (last && pace && !pace.resting && pace.tooSoon(interval)) {   // a screen that refreshes more often than pictures are drawn
    requestAnimationFrame(frame);
    return;
  }
  if (last && drewLastFrame) pace?.tune(interval, now);
  last = now;
  drewLastFrame = false;
  if (pace?.resting && !owed) {                                  // leave this one out, to hear how often the browser hands out frames: see pace.js
    pace.listen(interval, now);
    requestAnimationFrame(frame);
    return;
  }

  pendingScreens += scrolledScreens(dt, now);
  const release = pendingScreens * (1 - Math.exp(-dt * 9));      // ease scroll in, so it never jerks
  pendingScreens -= release;
  advance(dt, release);

  // A still picture is not redrawn at all.
  const scrolling = scrolledWithin(300, now) || Math.abs(pendingScreens) > 0.002;
  if (scrolling || owed || !paused) {
    draw();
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
