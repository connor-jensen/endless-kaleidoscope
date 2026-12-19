// Turns a position in the journey into the numbers the shader needs for one frame.

import { SCENE_SECONDS, HOLD, WIDEST, MORPH_START, MORPH_BAND } from './config.js';
import { clamp01, smooth, glide, shrink } from './math.js';
import { scene, opensOut, FAMILY } from './scenes.js';
import { stateOf, wind } from './motion.js';
import { spin, after, wayHome } from './ball.js';
import { slideOf } from './band.js';
import { styleFor } from './materials.js';
import { paletteRamp } from './palette.js';

/**
 * Splits a journey position into the scene on screen, and how far the next one has arrived (0 while resting).
 */
export function locate(journey) {
  const n = Math.floor(journey);
  return { n, arrival: clamp01((journey - n - HOLD) / (1 - HOLD)) };
}

/** How far in each scene's mirrors are between scene n and the next: [scene n, the next]. Only one of them moves. */
function mirrorsIn(n, arrival) {
  return opensOut(n) ? [1 - arrival, 1] : [1, arrival];
}

/** Winds both scenes that are on screen on by dt seconds of motion. */
export function drift(journey, dt, clock) {
  const { n, arrival } = locate(journey), [hereIn, nextIn] = mirrorsIn(n, arrival);
  wind(n, hereIn, dt, clock, hereIn < 1);
  wind(n + 1, nextIn, dt, clock);
}

/** Where the light on the ball of mirrors comes from: up and to the left of whoever is looking. */
const LAMP = [-0.45, 0.6];

/**
 * How the ball of mirrors is turned. On its way out it rolls on, ever slower, and leans over to a pose with the middle of
 * a triangle dead ahead, so that this triangle is all there is to see once the ball has grown.
 */
function poseOf(sc, flow, arrival, leaving) {
  if (!leaving) return { pose: spin(sc.axis, flow * smooth(0.65, 1, arrival)), flipped: false };   // at arrival 0 it has to be at home, also when scrolled back to
  const share = 0.6, t = Math.min(1, (1 - arrival) / share);
  const coast = sc.flowRate * SCENE_SECONDS * (1 - HOLD) * share / 3;
  const { home, flipped, axis, lean } = wayHome(sc.ball, spin(sc.axis, flow + coast));
  const rolled = spin(sc.axis, flow + coast * (1 - (1 - t) ** 3));
  return { pose: after(spin(axis, lean * smooth(0, 1, t)), after(home, rolled)), flipped };
}

/**
 * One scene's mirror, camera and material settings.
 * @param {number} arrival   how far this scene has arrived, 0 to 1
 * @param {number} clock     the motion clock
 * @param {boolean} leaving  whether its mirrors are on their way out
 * @param {number} reach     how far from the middle the camera can see. Mirrors start just beyond it, and from there
 *                           every layout is timed to look equally fast all the way in
 */
function layer(n, arrival, clock, leaving, reach) {
  const sc = scene(n), st = stateOf(n), a = arrival;
  let p0 = [0, 0, 0, 0], p1 = [0, 0, 0, 0], anim = [0, 0, 0, 0];

  // The camera wanders gently around the middle of the layout, and only once the scene has arrived. It never goes far:
  // mirrors opening out from a point well off centre would sweep across the screen.
  const room = sc.fam === FAMILY.ROOM;
  const roam = room ? 0.4 * smooth(0.4, 1, a) : (sc.fam === FAMILY.BUBBLES || sc.fam === FAMILY.GASKET ? 0.1 : 0.22) * smooth(0, 0.35, a);
  const pan = [roam * Math.sin(clock * sc.f[3] + sc.ph[3]), roam * Math.cos(clock * sc.f[4] + sc.ph[4])];
  const x = glide(a);
  const zoom = Math.exp(sc.zoomAmp * Math.sin(clock * sc.f[5] + sc.ph[5]));

  if (sc.fam === FAMILY.WEDGE) {
    // the point where the mirrors meet starts far off screen and travels to the centre
    const far = reach / Math.sin(Math.PI / sc.count / 2), near = 0.45 * reach;
    p0 = [sc.count, (near + far) * Math.pow(near / (near + far), x) - near, 0, 0];
  } else if (room) {
    // the room starts huge and shrinks around the screen. 0.4714 is from the middle of the triangle to its walls, for
    // a room of size 1 (the square has a little more)
    p0 = [shrink(reach / 0.4714, sc.L1, x), sc.four ? 1 : 0, sc.across ? 1 : 0, 0];
  } else if (sc.fam === FAMILY.DISC) {
    // the disc starts so large that one tile covers the screen, then shrinks onto it and begins to walk
    const keep = 1 - smooth(0.65, 1, a);                    // it centres itself late, when that is only a short way to go
    p0 = [shrink(reach / sc.margin, sc.R1, x), sc.anchor[0] * keep, sc.anchor[1] * keep, sc.al];
    p1 = [sc.HR, sc.HD, sc.ext, sc.inradius];
    const walk = sc.walkSize * (0.7 + 0.3 * Math.sin(clock * sc.f[2] + sc.ph[2])) * smooth(0.65, 1, a);
    anim = [walk * Math.cos(st.walkAngle), walk * Math.sin(st.walkAngle), 0, 0];
  } else if (sc.fam === FAMILY.SPIRAL) {
    // the spiral's centre starts far away, where its map is the identity, and travels in
    const far = reach / (1 - Math.exp(-0.5 / Math.hypot(sc.C[0], sc.C[1]))), near = 0.45;   // near: closer than this, the spiral no longer shrinks
    // a spiral on its way out flows on to the end of its step, where its tiles line up with where they started,
    // except that every other step leaves them the other way round
    const goal = Math.ceil(st.flow);
    const flow = leaving ? st.flow + (goal - st.flow) * glide((1 - a) / 0.65) : st.flow;
    p0 = [shrink(far + near, near, x) - near, flow, leaving && goal % 2 !== 0 ? 1 : 0, 0];
    p1 = [sc.C[0], sc.C[1], sc.dir[0], sc.dir[1]];
  } else if (sc.fam === FAMILY.SPHERE) {
    // the ball starts so large that one triangle covers the screen, then shrinks around it and begins to turn
    const { near, around } = sc.ball, start = reach / Math.tan(Math.asin(near) / 2);
    const { pose, flipped } = poseOf(sc, st.flow, a, leaving);
    const size = shrink(start, sc.R1, x, reach * reach / start);
    p0 = [flipped ? -size : size, near, around[1], around[2]];
    p1 = pose;
    const c = Math.cos(st.rot), s = Math.sin(st.rot);        // the lamp stays put while the camera turns
    anim = [c * LAMP[0] + s * LAMP[1], c * LAMP[1] - s * LAMP[0], sc.face[0], sc.face[1]];
  } else if (sc.fam === FAMILY.BUBBLES) {
    // the bubbles start so large that the screen fits in the open middle between them, then close in from all round.
    // 0.87: its camera hardly wanders, so it can start nearer than `reach` and still be out of sight
    const open = sc.big[0] - sc.big[1];
    p0 = [shrink(0.87 * reach / open, sc.R1, x), sc.count, sc.big[0], sc.big[1]];
    p1 = [sc.small[0], sc.small[1], sc.heart, open];
  } else if (sc.fam === FAMILY.GASKET) {
    // the gasket starts so large that the screen fits in the open middle of its ring, then closes in and begins to walk
    const open = 1 - 2 * sc.ring, walk = sc.walkSize * smooth(0.65, 1, a);
    p0 = [shrink(reach / open, sc.R1, x), sc.count, sc.ring, 0];
    // a fine texture needs several looks at a pixel sooner than its mirrors do
    p1 = [0, 0, 0, Math.min(0.45, 1.3 / sc.scale)];
    const c = Math.cos(st.rot), s = Math.sin(st.rot);        // the lamp stays put while the camera turns
    anim = [walk * Math.cos(st.walkAngle), walk * Math.sin(st.walkAngle), c * LAMP[0] + s * LAMP[1], c * LAMP[1] - s * LAMP[0]];
  } else if (sc.fam === FAMILY.BAND) {
    // the strip starts so large that one tile covers the screen, then shrinks onto it and begins to slide. Like the disc it
    // centres itself late, but only across: along the strip one place is as good as another
    const { al, HR, HD, ext, tilt, step, anchor, margin, inradius } = sc.band;
    const start = reach / margin, size = shrink(start, sc.R1, x), { slide, flipped } = slideOf(sc, st.flow, a, leaving, size, start);
    p0 = [flipped ? -size : size, anchor[0] + slide, anchor[1] * (1 - smooth(0.65, 1, a)), al];
    p1 = [HR, HD, ext, inradius];
    anim = [anchor[0], step, tilt, 0];
  } else {
    p0 = [sc.ks, sc.kc[0] + 0.07 * Math.sin(clock * 0.05 + sc.kPhase), sc.kc[1] + 0.07 * Math.cos(clock * 0.037 + sc.kPhase), sc.levels];
  }

  return {
    family: sc.fam,
    recipe: sc.recipe,
    p0, p1, anim,
    cam: [pan[0], pan[1], st.rot, zoom],
    mat: [st.matPan[0], st.matPan[1], st.matRot, sc.scale * Math.exp(0.12 * Math.sin(clock * sc.f[3] + sc.ph[0]))],
    knobs: sc.knobs,
    lines: [sc.lines[0], sc.lines[1], sc.lines[2], smooth(0.1, 0.5, a)],
  };
}

// The colours between one scene's palette and the next are the same all through a transition, so keep them.
const ramps = new Map();
function rampBetween(from, to) {
  const key = `${from},${to}`;
  let ramp = ramps.get(key);
  if (!ramp) {
    ramp = paletteRamp(scene(from).lch, scene(to).lch);
    ramps.set(key, ramp);
    if (ramps.size > 6) ramps.delete(ramps.keys().next().value);
  }
  return ramp;
}

/**
 * Everything the shader needs to draw the journey at one position. Slot 0 is the scene underneath, slot 1 the one
 * whose mirrors are travelling over it: the next scene closing in, or this one opening out. At rest only slot 0 shows.
 * @param {number} corner how far the screen's corner is from its middle, in halves of its shorter side
 */
export function describeFrame(journey, clock, corner) {
  const { n, arrival } = locate(journey);
  // a scene that is going to open out would cover the next one completely until it starts, so till then it is drawn alone
  const leaving = arrival > 0 && opensOut(n);
  const under = leaving ? n + 1 : n, over = leaving ? n : n + 1, overIn = leaving ? 1 - arrival : arrival;
  return {
    time: clock,
    arrival: overIn,
    morph: smooth(MORPH_START, 1, overIn),
    band: MORPH_BAND,
    layers: [layer(under, 1, clock, false, corner * WIDEST), layer(over, overIn, clock, leaving, corner * WIDEST)],
    styles: [styleFor(scene(under), scene(over)), styleFor(scene(over), scene(under))],
    palette: rampBetween(under, over),
  };
}

/** What a frame shows: one scene at rest, two with only the mirrors on the move, or two with their textures morphing. */
export const STAGE = { REST: 0, MIRRORS: 1, MORPH: 2 };

/**
 * Which build of the shader draws a frame: its stage, and the layouts and textures it needs, under and over. -1 stands for
 * one that does not show. A build that leaves everything else out is much faster than one that can draw anything.
 */
export function buildFor({ arrival, morph, layers: [a, b] }) {
  const stage = arrival <= 0 ? STAGE.REST : morph <= 0 ? STAGE.MIRRORS : STAGE.MORPH;
  return [stage, a.family, a.recipe, stage === STAGE.REST ? -1 : b.family, stage === STAGE.MORPH ? b.recipe : -1];
}

/** The builds scene n needs, from its rest until the next scene has taken over. */
export function buildsOf(n, clock) {
  const rest = buildFor(describeFrame(n, clock, 2));
  const { layers: [a, b] } = describeFrame(n + 0.5, clock, 2);
  return [rest, [STAGE.MIRRORS, a.family, a.recipe, b.family, -1], [STAGE.MORPH, a.family, a.recipe, b.family, b.recipe]];
}
