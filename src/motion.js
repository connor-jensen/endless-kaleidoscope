// Each live scene's camera and material position. These are wound on a little every frame instead of being
// computed from the clock, so the motion stays smooth when scrolling speeds time up or runs it backwards.

import { rnd } from './random.js';
import { smooth } from './math.js';
import { scene, FAMILY } from './scenes.js';

const states = new Map();

/** Where scene n's camera and material are now. Starts from a position fixed by the scene's number. */
export function stateOf(n) {
  let st = states.get(n);
  if (!st) {
    st = {
      rot: rnd(n, 40) * 6.283,
      matPan: [rnd(n, 42) * 40, rnd(n, 43) * 40],
      matRot: rnd(n, 44) * 6.283,
      matHeading: rnd(n, 45) * 6.283,
      flow: 0,
      walkAngle: rnd(n, 46) * 6.283,
    };
    states.set(n, st);
    if (states.size > 6) states.delete(states.keys().next().value);
  }
  return st;
}

/**
 * Winds scene n on by dt seconds of motion (negative winds it back).
 * @param {number} arrival how far the scene has arrived, 0 to 1
 * @param {number} clock   the motion clock, which sets where each slow rhythm is in its cycle
 * @param {boolean} leaving whether its mirrors are on their way out
 */
export function wind(n, arrival, dt, clock, leaving = false) {
  const sc = scene(n), st = stateOf(n);
  st.rot += sc.rotRate * (0.6 + 0.4 * Math.sin(clock * sc.f[0] + sc.ph[0])) * dt;
  st.matHeading += 0.03 * Math.sin(clock * sc.f[2] + sc.ph[2]) * dt;
  st.matPan[0] += sc.matSpeed * Math.cos(st.matHeading) * dt;
  st.matPan[1] += sc.matSpeed * Math.sin(st.matHeading) * dt;
  st.matRot += sc.matRotRate * dt;
  if ([FAMILY.SPIRAL, FAMILY.TWINS, FAMILY.EYEROWS, FAMILY.LIMIT, FAMILY.ROSETTE].includes(sc.fam) && !leaving) st.flow += sc.flowRate * smooth(0.45, 0.7, arrival) * dt;
  if ([FAMILY.SPHERE, FAMILY.BAND, FAMILY.COIL, FAMILY.TRACERY, FAMILY.SUNFLOWER].includes(sc.fam) && !leaving) st.flow += sc.flowRate * smooth(0.65, 1, arrival) * dt;
  if (sc.fam === FAMILY.QUILT) st.flow += sc.flowRate * smooth(0.65, 1, arrival) * dt;
  if (sc.fam === FAMILY.ROSE) st.flow += sc.flowRate * dt;       // on its way out too: its rings have nowhere to get to
  if ([FAMILY.DISC, FAMILY.GASKET, FAMILY.COAST].includes(sc.fam)) st.walkAngle += sc.walkRate * dt;
}
