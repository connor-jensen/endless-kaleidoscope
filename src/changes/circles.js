// Circles, and the layouts hardest to join: stages 40 to 49. What goes in here is at the top of index.js.
//
// In all of these the first scene is a flat room. The new pattern is born at points of it that its mirrors cross in, or in the middle of its cells, and grows from
// there: its shapes start at no size at all and carry their own texture with them, while the old texture is left in windows that close. Both lie
// in the one cell that all the mirrors show again and again, so every reflection of it changes alike, and nothing ever tears.

import { rnd, between } from '../random.js';
import { ease, glide, lerp } from '../math.js';
import { spanOf } from '../timeline.js';
import { cameraAt } from '../camera.js';
import { scene, FAMILY } from '../scenes.js';

// ---------- one camera for both ----------
// The scene that comes takes over the camera of the one that goes. So wherever the picture is worked out it can be told in the layout of either: a point y of the one
// that goes is at  turned(turn, y) * scale + [x, y]  in the one that comes.

const turned = ([x, y], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
/** The place in its layout that a camera has in the middle of the screen. */
function middleOf({ ground, lean, zoom, turn }) {
  const p = turned(lean, -turn), w = Math.exp(zoom);
  return [ground[0] - w * p[0], ground[1] - w * p[1]];
}
const held = new WeakMap();
/** The numbers for `carry` in the change between a and b. fit(scene that goes, scene that comes, middle of the screen) works them out. */
function mapOf(a, b, way, fit) {
  const [goes, comes] = way > 0 ? [a, b] : [b, a];
  if (!held.has(comes)) held.set(comes, fit(goes, comes, middleOf(cameraAt(goes.n, spanOf(goes.n).change))));
  return held.get(comes);
}
/**
 * The two layers, both seen by the camera of the one that comes. Its own middle is where the two layouts meet: there the one that goes has a place just like its own
 * middle, `x, y` away, so that may as well be taken for it.
 */
function together([a, b], way, [scale, turn, x, y]) {
  const [goes, comes] = way > 0 ? [a, b] : [b, a], c = comes.camera, pan = turned([c.x - x, c.y - y], -turn).map((v) => v / scale);
  const seen = { scene: goes.camera.scene, x: pan[0], y: pan[1], zoom: c.zoom - Math.log(scale), turn: c.turn + turn };
  const from = { ...goes, camera: seen, cam: [...turned([c.x, c.y], -turn).map((v) => v / scale), rest(seen.turn), Math.exp(seen.zoom)] }, to = { ...comes, cam: [c.x, c.y, rest(c.turn), Math.exp(c.zoom)] };
  return way > 0 ? [from, to] : [to, from];
}
const rest = (x) => x - 2 * Math.PI * Math.floor(x / (2 * Math.PI));

/** The nearest to y of all the places in a room that look just like its middle: every other cell each way, or two heights of the triangle along each of its sides. */
function likeMiddle(y, size, narrow, four) {
  if (four) return [2 * size * Math.round(y[0] / (2 * size)), 2 * size * narrow * Math.round(y[1] / (2 * size * narrow))];
  const step = 2 * Math.SQRT2 * size, j = y[1] / (step * 0.8660254), i = y[0] / step - j / 2;
  let best = null, least = Infinity;
  for (const a of [Math.floor(i), Math.ceil(i)]) for (const b of [Math.floor(j), Math.ceil(j)]) {
    const at = [step * (a + b / 2), step * 0.8660254 * b], far = Math.hypot(at[0] - y[0], at[1] - y[1]);
    if (far < least) { least = far; best = at; }
  }
  return best;
}

// ---------- 40. holes: ROOM to PORTHOLES ----------
// Where the walls cross, a round mirror opens, and another further out goes ahead of it. Between the two is the new room, inside is all of it again, ring within
// ring. When the outer ones have met, the last of the old room closes up in the middle of each cell.

const sizeOf = (sc) => (sc.fam === FAMILY.PORTHOLES ? sc.R1 * (sc.four ? 1 : 0.61237244) : sc.L1);
const HOLES = {
  kind: 'holes',
  stages: [40, 40],
  fits: (a, b) => a.fam === FAMILY.ROOM && b.fam === FAMILY.PORTHOLES && a.four === b.four,
  gives: (seed) => { const four = rnd(seed, 90) < 0.5; return [{ four }, { four }]; },
  wish: (a, b, way) => ({ from: 'free', to: { carry: () => mapOf(a, b, way, joined) } }),
  frame({ a, b, way, share, layers }) {
    const [A, B] = together(layers, way, mapOf(a, b, way, joined)), grown = glide(share), late = between(0.75, 1.7, rnd(Math.min(a.n, b.n), 91));
    const narrow = lerp(a.narrow, 1, ease(0, 0.7, share));                // a room with two walls nearer than the others first becomes a square one
    return {
      stage: 40, morph: share,
      layers: [A, B],
      move: [grown, grown ** late, narrow, 0],
    };
  },
};
function joined(goes, comes, middle) {
  const scale = sizeOf(comes) / sizeOf(goes), at = likeMiddle(middle, sizeOf(goes), goes.narrow ?? 1, goes.four);
  return [scale, 0, -scale * at[0], -scale * at[1]];
}

export const CHANGES = [HOLES];
