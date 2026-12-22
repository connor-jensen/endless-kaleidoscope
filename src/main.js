// Entry point: the clock, the pause button, and the frame loop.
//
// One number drives everything: `seconds`. The picture follows from it and from nothing else. Time moves it forward, and scrolling moves it either way.
// Where it is in the endless series of scenes can also be said as a `journey` position: its whole part is the scene on screen and
// its fraction is how far the next one has come. See timeline.js.

import { clamp01 } from './math.js';
import { createRenderer } from './renderer.js';
import { frameAt, buildFor, createScreen } from './frame.js';
import { createAhead } from './ahead.js';
import { placeOf, spanOf, journeyAt, secondsAt, openingFrom } from './timeline.js';
import { lookAhead } from './series.js';
import { planAhead } from './changes/index.js';
import { createClock } from './clock.js';
import { scene, pin, FAMILY } from './scenes.js';
import { RECIPE } from './materials.js';
import { startScroll, scrolledScreens, scrolledWithin } from './scroll.js';

const canvas = document.getElementById('scope');
const pauseButton = document.getElementById('pause');
const params = new URLSearchParams(location.search);

// ?layout=disc and ?texture=strata give every odd-numbered scene that layout or texture, to see it in many settings.
const named = (table, name) => (name === null ? undefined : table[name.toUpperCase()]);
// ?pair=room,disc gives the first to odd-numbered scenes and the second to even ones, so that ?journey=5.6 is on the way from a room to a disc.
const pair = params.get('pair')?.split(',').map((name) => named(FAMILY, name.trim()));
// ?change=turn&pair=blocks,room has the changes out of odd-numbered scenes be that transformation: see changes/index.js
pin({ change: params.get('change') ?? undefined, layout: named(FAMILY, params.get('layout')), texture: named(RECIPE, params.get('texture')), pair: pair?.length === 2 && !pair.includes(undefined) ? pair : undefined });

// Every visit opens at a random scene, from as many as the screensaver chooses between.
const OPENINGS = 400;
const opening = params.has('journey') ? Number(params.get('journey')) || 0 : openingFrom(1 + Math.floor(Math.random() * OPENINGS));

let seconds = secondsAt(opening);
let owed = true;                 // a picture is due even if nothing moves: the last one could not be drawn yet, or was wiped

// Some graphics hardware refuses the shader of one scene or another. Then it opens at the next scene that works.
const TRIES = 8;
const openings = Array.from({ length: TRIES }, (_, i) => secondsAt(i ? Math.floor(opening) + i : opening));
const waiting = setTimeout(() => say('Setting up the mirrors…'), 2500);
let renderer = null;
try {
  renderer = await createRenderer(canvas, openings.map((at) => buildFor(frameAt(at, 2))));
  seconds = openings[renderer.opening];
  renderer.onrestored = () => { ahead?.forget(); owed = true; };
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
// Pausing and going on again take a moment, so that the picture never stops dead: see clock.js.
const clock = createClock(matchMedia('(prefers-reduced-motion: reduce)').matches || params.has('paused'), params.has('lull') ? Math.min(1, Math.max(0.02, Number(params.get('lull')) || 0)) : undefined);

function showPaused() {
  pauseButton.setAttribute('aria-pressed', String(clock.paused));
  pauseButton.setAttribute('aria-label', clock.paused ? 'Play motion' : 'Pause motion');
}
showPaused();

// Opened from an icon on a home screen, it has the whole screen to itself, and the button only shows for a while after a touch.
const TOUCHED = 3500;
if (navigator.standalone || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches) {
  const root = document.documentElement.classList;
  let timer = 0, unseen = false;
  const touched = (event) => {
    if (event.type === 'pointerdown') unseen = !clock.paused && !root.contains('touched');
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

pauseButton.addEventListener('click', () => { clock.paused = !clock.paused; showPaused(); });

addEventListener('resize', () => { owed = true; });

const ahead = renderer && createAhead(renderer, clock);

const planFor = createScreen(), cornerOf = (width, height) => Math.hypot(width, height) / Math.max(1, Math.min(width, height));
/** How far the corner is. A phone's window grows and shrinks with its address bar, so there it is the screen's own, if that is further. */
function cornerNow() {
  const { clientWidth: wide, clientHeight: high } = canvas, corner = cornerOf(wide, high);
  return Math.min(screen.width, screen.height) < 600 && wide > 0 && wide < high === screen.width < screen.height ? Math.max(corner, cornerOf(screen.width, screen.height)) : corner;
}

function draw() {
  if (!renderer) return;
  const picture = frameAt(seconds, planFor(seconds, cornerNow()));
  const build = buildFor(picture);
  owed = !renderer.draw(picture, build, clamp01(parseFloat(document.body.dataset.calm) || 0));
  if (owed && renderer.broken(build)) seconds = secondsAt(placeOf(seconds).n + 1);      // this hardware refuses it: on to the next scene
}

// ---------- loop ----------
/** How many scenes ahead are chosen, a little at each frame. The camera looks at the ones after the next. */
const AHEAD = 6;
let last = 0, drewLastFrame = false;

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
  if (pace?.asking && !clock.moving) pace.rest();
  clock.held = !!(pace?.asking || pace?.resting);
  if (pace?.resting && !owed) {                                  // leave this one out, to hear how often the browser hands out frames: see pace.js
    pace.listen(interval, now);
    requestAnimationFrame(frame);
    return;
  }

  seconds += clock.take(dt, scrolledScreens(dt, now));
  lookAhead(placeOf(seconds).n + AHEAD);

  const { n } = placeOf(seconds), warmed = ahead?.step(n, spanOf(n).change - seconds, scrolledWithin(800, now));
  // A still picture is not redrawn at all.
  if (warmed || clock.moving || owed || scrolledWithin(300, now)) {
    planAhead(placeOf(seconds).n);
    draw();
    drewLastFrame = !warmed && renderer?.settled();              // (what comes late because of that says nothing about how fast it draws)
  }
  requestAnimationFrame(frame);
}

startScroll();
draw();
requestAnimationFrame(frame);

// ---------- for looking around ----------
// ?journey=12.6 opens at a position and ?paused holds it still. ?lull=0.04 is how slowly it runs while shaders are got ready, against 1: see clock.js. The same is available from the console:
// kaleidoscope.seek(12.6) jumps, kaleidoscope.scene(13) shows what a scene is made of.
// kaleidoscope.seconds is the clock itself, to read or to set, and kaleidoscope.frame() what is drawn now.
window.kaleidoscope = {
  get journey() { return journeyAt(seconds); },
  get seconds() { return seconds; },
  set seconds(value) { seconds = Number(value) || 0; draw(); },
  get paused() { return clock.paused; },
  set paused(value) { clock.paused = !!value; showPaused(); },
  seek(position) { seconds = secondsAt(Number(position) || 0); draw(); },
  frame: (at = seconds, corner = 1.9) => frameAt(at, corner),
  get owed() { return owed; },                                 // whether that picture is still to come: its shader was not ready
  scene,
};
