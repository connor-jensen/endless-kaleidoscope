// Plays the kaleidoscope with nobody watching: jsc -m play.js -- '<job>'. qa.py starts it, once for each stretch it wants played.
//
// It writes every frame's shader inputs for look.swift to draw (<out>.frames, floats) and what the checks need to know about each frame
// (<out>.about, doubles: ABOUT of them), and looks for breaks in the plain numbers itself (<out>.json).
//
// A smooth line has no break in its value, its slope or the slope of that. All three are looked for in one way: by how much the line
// after a moment departs from where the line before it was heading. Cameras are judged by what they do to the picture, in half-screens
// and seconds, so a turn that goes round by a whole turn is no jump. Other numbers have no such measure: a break in one of them is only
// written down here, and becomes a fault if look.swift finds that the picture broke with it.

import { openSource } from './source.js';
import { takeUniforms } from './uniforms.js';
import { openPage } from './page.js';

const job = JSON.parse(globalThis.arguments[0]);
const { root, out, schema, limits } = job;
/** dt, rate, journey, seconds, two scenes, eight numbers for the build, and x, y, zoom, turn of either camera. */
const ABOUT = 22, FPS = 60;

const rng = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** From 0 to 1 with no break in speed or acceleration at either end. */
const ease = (t) => t * t * t * (t * (6 * t - 15) + 10);

// ---------- ways of playing ----------
// Each hands out one step after another: { dt, screens, going, view }. `going` is 0 while it is paused. `view` is half the screen's width and height, in halves of its shorter side.
const dt = 1 / FPS, WIDE = [1.6, 1];
const cornerOf = (view) => Math.hypot(...view);

const ways = {
  *forward(p) { while (p.journey() < job.to) yield { dt }; },
  /** Only a few seconds, from `before` seconds ahead of the position: for prove.py. */
  *moment(p) { p.advance(-job.before); for (let i = 0; i < job.lasts * FPS; i++) yield { dt }; },
  /** From the end to the start, by scrolling at the pace it plays at. */
  *backward(p, source) { while (p.journey() > job.to) yield { dt, screens: -dt * source.screensPerScene / source.sceneSeconds, going: 0 }; },
  /**
   * Forward past the end, scrolled back over it all, uneven and with a turn on the way, and on again. The scrolling back is done while it is paused: on a source
   * with two clocks, that is where they drift apart the most.
   */
  *scroll(p, source) {
    yield* ways.forward(p);
    const far = job.to - (job.from + 0.5), seconds = 24 * far;
    const settle = 1.5 * FPS;
    for (let i = 0; i < settle; i++) yield { dt, going: 1 - ease((i + 1) / settle) };
    for (const way of [-0.6, 0.25, -0.65]) {           // most of the way back, a little forward again, and the rest
      const span = 6 + seconds * Math.abs(way), screens = way * far * source.screensPerScene;
      for (let i = 0; i < span * FPS; i++) yield { dt, screens: screens * (ease((i + 1) / (span * FPS)) - ease(i / (span * FPS))), going: 0 };
    }
    for (let i = 0; i < settle; i++) yield { dt, going: ease((i + 1) / settle) };
    yield* ways.forward(p);
  },
  /** Stopped now and then, for a second. */
  *pause(p) {
    const random = rng(job.seed ?? 1);
    while (p.journey() < job.to) {
      for (let i = 0, on = FPS * (1 + 6 * random()); i < on && p.journey() < job.to; i++) yield { dt };
      for (let i = 0; i < 12; i++) yield { dt, going: 0 };
    }
  },
  /** On a computer that cannot keep up: frames come late, by up to the tenth of a second main.js allows. */
  *dropped(p) {
    const random = rng(job.seed ?? 1);
    while (p.journey() < job.to) { const r = random(); yield { dt: r < 0.6 ? dt : r < 0.85 ? 2 * dt : r < 0.95 ? 3 * dt : 0.1 }; }
  },
  /** In a window that is dragged from wide to tall and back, all the way through. */
  *shape(p) {
    for (let t = 0; p.journey() < job.to; t += dt) { const k = 0.5 - 0.5 * Math.cos(t * 0.8); yield { dt, view: [1.6 + (1 - 1.6) * k, 1 + 1.17 * k] }; }
  },
};

// ---------- breaks in a line ----------
const NEAR = 1, SHORT = 2, LONG = 8;                   // frames
/** How the speed changes about frame i, over h frames on either side, less what it was changing by anyway: [x...] of the difference. */
function bend(line, times, i, h) {
  // line[k] is where it is at times[k]; speeds are between frames, so centred half-way
  const speed = (k) => line[k].map((x, c) => (x - line[k - 1][c]) / (times[k] - times[k - 1])), at = (k) => (times[k] + times[k - 1]) / 2;
  const a = speed(i - h), b = speed(i), c = speed(i + h), share = (at(i + h) - at(i)) / (at(i) - at(i - h));
  return b.map((_, k) => c[k] - b[k] - (b[k] - a[k]) * share);
}
const size = (v) => Math.hypot(...v);

/** The five places on screen a camera is judged by. */
const SPOTS = [[0, 0], [1.4, 0.8], [-1.4, 0.8], [-1.4, -0.8], [1.4, -0.8]];
/** Where a point that was at p on screen under camera a is under camera b. */
function carried([px, py], a, b) {
  const [ax, ay, az, at] = a, [bx, by, bz, bt] = b, k = Math.exp(az), c = Math.cos(at), s = Math.sin(at);
  const x = k * (c * px + s * py) + ax - bx, y = k * (-s * px + c * py) + ay - by, m = Math.exp(-bz), d = Math.cos(bt), e = Math.sin(bt);
  return [m * (d * x - e * y), m * (e * x + d * y)];
}

/** Follows one camera, and says when it breaks: { what, frame, size }, sizes as seen on screen. */
function cameraBreaks(track, note) {
  // track: frames in a row, [{ frame, time, rate, cam }]
  const times = track.map((t) => t.time);
  let quiet = -1;
  for (let i = 2; i < track.length - 2; i++) {
    const rate = Math.max(1, track[i].rate, track[i - 1].rate, track[i + 1].rate);
    let jump = 0, corner = 0, jolt = 0;
    for (const p of SPOTS) {
      const line = [], from = Math.max(0, i - LONG - 1), to = Math.min(track.length - 1, i + LONG);
      for (let k = from; k <= to; k++) line[k] = carried(p, track[i].cam, track[k].cam);
      const step = (k) => line[k].map((x, c) => x - line[k - 1][c]), len = (k) => size(step(k)) / Math.max(1e-9, times[k] - times[k - 1]);
      // (it may be back where it belongs one frame later, which is as fast a move again)
      jump = Math.max(jump, (len(i) - Math.max(len(i - 1), Math.min(len(i + 1), i + 2 < track.length ? len(i + 2) : Infinity))) * (times[i] - times[i - 1]));
      corner = Math.max(corner, size(bend(line, times, i, NEAR)));
      if (i - LONG - 1 >= 0 && i + LONG < track.length) {
        jolt = Math.max(jolt, Math.min(...[SHORT, LONG].map((h) => size(bend(line, times, i, h)) / (times[i + h] - times[i]))));
      }
    }
    if (jump > limits.jump * rate) { note('jump', track[i].frame, jump); quiet = i + LONG + 2; }
    else if (i > quiet && corner > limits.corner * rate) note('corner', track[i].frame, corner);
    else if (i > quiet && jolt > limits.jolt * rate * rate) note('jolt', track[i].frame, jolt);
  }
}

/** Follows every plain number, and gives [name, 'value' | 'speed' | 'push', frame, size] for each break in one. */
function numberBreaks() {
  const kept = new Map(), found = [];
  return {
    found,
    take(frame, numbers) {
      for (const [name, x] of numbers) {
        let v = kept.get(name);
        if (!v || v.last !== frame - 1) kept.set(name, v = { x: [] });
        v.last = frame;
        v.x.push(x);
        if (v.x.length > 7) v.x.shift();
        if (v.x.length < 7) continue;
        const d = v.x.slice(1).map((y, i) => y - v.x[i]), a = d.slice(1).map((y, i) => y - d[i]), j = a.slice(1).map((y, i) => y - a[i]);
        const floor = 1 + Math.abs(v.x[3]), stands = (list, m, k) => Math.abs(list[m]) > k * Math.max(...list.filter((_, i) => i !== m).map(Math.abs));
        if ((stands(d, 3, 5) || Math.abs(d[3]) > 5 * Math.max(...[0, 1, 2, 5].map((i) => Math.abs(d[i])))) && Math.abs(d[3]) > 1e-5 * floor) found.push([name, 'value', frame - 2, d[3]]);
        else if (stands(a, 2, 5) && Math.abs(a[2]) > 2e-7 * floor) found.push([name, 'speed', frame - 3, a[2] * FPS]);
        else if (stands(j, 1, 4) && Math.abs(j[1]) > 5e-9 * floor) found.push([name, 'push', frame - 3, j[1] * FPS * FPS]);
      }
      if (kept.size > 400) for (const [name, v] of kept) if (v.last < frame - 1) kept.delete(name);
    },
  };
}

function numbersOf(seen) {
  const list = [['morph', seen.frame.morph], ['arrival', seen.frame.arrival]];
  seen.frame.layers.forEach((l, i) => {
    if (seen.scenes[i] < 0) return;
    for (const [key, v] of Object.entries(l)) if (Array.isArray(v) && key !== 'knobs') v.forEach((x, k) => { if (typeof x === 'number') list.push([`scene ${seen.scenes[i]} ${key}.${k}`, x]); });
  });
  for (const [key, v] of Object.entries(seen.frame)) {
    if (['layers', 'styles', 'palette', 'camera', 'scenes', 'plan'].includes(key) || !Array.isArray(v)) continue;
    v.flat().forEach((x, k) => { if (typeof x === 'number') list.push([`${key}/${v.length}.${k}`, x]); });
  }
  return list;
}

// ---------- the jobs ----------

async function play() {
  const source = await openSource(root, job.options), p = source.play(job.from);
  if (!source.pairs) { writeFile(`${out}.json`, JSON.stringify({ unsupported: 'pair' })); return; }
  const CHUNK = 256;
  const about = [], breaks = [], cameras = new Map(), numbers = numberBreaks(), chunks = [];
  let pack = null, block = null, frames = 0, time = 0, before = null;
  const first = p.frame(cornerOf(job.view)), started = { journey: first.journey, seconds: first.seconds };
  pack = await takeUniforms(root, schema, first.build);
  const wide = 4 * schema.slots;
  const flush = (track, id) => cameraBreaks(track, (what, frame, size) => breaks.push({ what, frame, size, scene: id }));
  for (const step of ways[job.play](p, source)) {
    const was = [p.journey(), before?.seconds ?? 0];
    p.advance(step.dt, step.screens ?? 0, step.going ?? 1);
    const seen = p.frame(cornerOf(step.view ?? job.view));
    if (step.going === 0 && !step.screens) {                  // while it is stopped, nothing may move at all
      const now = new Float32Array(wide);
      pack(seen, now, 0);
      const last = block.subarray(((frames - 1) % CHUNK) * wide, ((frames - 1) % CHUNK + 1) * wide);
      const differs = now.findIndex((x, i) => x !== last[i]);
      if (differs >= 0) { breaks.push({ what: 'moves while paused', frame: frames - 1, size: now[differs] - last[differs], scene: seen.scenes[0] }); }
      continue;
    }
    time += step.dt;
    // how many times faster than by itself it goes, by whichever of its clocks is the fastest. While its shape changes, mirrors that are on their way hurry too
    const rate = Math.max(source.pure ? 0 : Math.abs(seen.journey - was[0]) * source.sceneSeconds, before ? Math.abs(seen.seconds - was[1]) : 0) / step.dt * (step.view ? 8 : 1);
    if (frames % CHUNK === 0) chunks.push(block = new Float32Array(CHUNK * wide));
    pack(seen, block, (frames % CHUNK) * wide);
    about.push(step.dt, rate, seen.journey, seen.seconds, ...seen.scenes, ...Array.from({ length: 8 }, (_, i) => seen.build[i] ?? -1), ...[0, 1].flatMap((i) => { const c = seen.camera[i]; return c ? [c.x, c.y, c.zoom, c.turn] : [NaN, NaN, NaN, NaN]; }));
    seen.camera.forEach((c, i) => {
      if (!c) return;
      const id = seen.scenes[i];
      let track = cameras.get(id);
      if (!track || track[track.length - 1].frame !== frames - 1) { if (track) flush(track, id); cameras.set(id, track = []); }
      track.push({ frame: frames, time, rate, cam: [c.x, c.y, c.zoom, c.turn] });
    });
    for (const [id, track] of cameras) if (track[track.length - 1].frame < frames - 1) { flush(track, id); cameras.delete(id); }
    if (job.play !== 'dropped') numbers.take(frames, numbersOf(seen));
    before = seen;
    frames++;
  }
  for (const [id, track] of cameras) flush(track, id);
  const all = new Float32Array(frames * wide);
  chunks.forEach((c, i) => all.set(c.subarray(0, Math.min(CHUNK, frames - i * CHUNK) * wide), i * CHUNK * wide));
  writeFile(`${out}.frames`, all);
  writeFile(`${out}.about`, new Float64Array(about));
  const scenes = [...new Set(about.filter((_, i) => i % ABOUT === 4 || i % ABOUT === 5))].filter((n) => n >= 0);
  writeFile(`${out}.json`, JSON.stringify({ frames, breaks, numbers: numbers.found, started, pure: source.pure, unknown: [...pack.unknown],
    layouts: Object.fromEntries(scenes.map((n) => [n, source.names[source.layoutOf(n)]])) }));
}

/**
 * The page itself, in rough hands: see page.js. What is written down is what stands on the screen at every frame the browser asks for, so a page that leaves
 * a picture up for a while and then goes on shows as one that stops dead and starts again.
 */
async function page() {
  const source = await openSource(root, job.options), shown = await openPage(root, schema, job.from), CHUNK = 256, wide = 4 * schema.slots;
  const { graphics, kaleidoscope } = shown, timeSlot = 4 * schema.places.uTime, corner = cornerOf([1728 / 1117, 1]);
  const now = new Float32Array(wide), again = new Float32Array(wide), chunks = [], about = [], paces = [], seens = [], breaks = [], cameras = new Map();
  let frames = 0, time = 0, was = null, seen = null, unlike = 0, still = 0, late = 0, missed = 0;
  const pack = await takeUniforms(root, schema, source.play(job.from).frame(2).build);
  graphics.take(now, 0);
  kaleidoscope.seek(job.from);                              // so that there is a first picture to take note of
  shown.play(job.hand, FPS, rng(job.seed ?? 1), ({ dt, drew }) => {
    if (drew || !seen) {
      const at = { journey: kaleidoscope.journey, seconds: kaleidoscope.seconds, clock: now[timeSlot] };
      seen = source.reseen(at, corner);
      if (source.pure) { pack(seen, again, 0); if (now.some((x, i) => Math.abs(x - again[i]) > 1e-6 * Math.max(1, Math.abs(x)))) unlike++; }
    } else {
      // Now and then a picture is left out: on a slow computer the page draws every second one, on purpose and evenly. So a few are counted as one long one, and only
      // more than that as a picture that stands still
      late += dt;
      if (++missed <= 3) return;
      still++;
    }
    dt += late; late = 0;
    if (drew) missed = 0;
    time += dt;
    // (on two clocks the faster one counts)
    const place = source.pure ? seen.seconds : seen.journey * source.sceneSeconds, clock = seen.seconds;
    paces.push(was ? Math.max(Math.abs(place - was[0]), Math.abs(clock - was[1])) / dt : 1);
    was = [place, clock];
    if (frames % CHUNK === 0) chunks.push(new Float32Array(CHUNK * wide));
    chunks[chunks.length - 1].set(now, (frames % CHUNK) * wide);
    seens.push({ time, dt, seen });
    frames++;
  });
  // A hand that pulls hard pulls the picture hard: a break is held against how fast it goes a moment before and after, and not only at that very frame
  const rates = paces.map((_, i) => Math.max(1, ...paces.slice(Math.max(0, i - LONG), i + LONG + 1)));
  seens.forEach(({ time: at, dt, seen: s }, i) => {
    about.push(dt, rates[i], s.journey, s.seconds, ...s.scenes, ...Array.from({ length: 8 }, (_, k) => s.build[k] ?? -1), ...[0, 1].flatMap((k) => { const c = s.camera[k]; return c ? [c.x, c.y, c.zoom, c.turn] : [NaN, NaN, NaN, NaN]; }));
    s.camera.forEach((c, k) => {
      if (!c) return;
      const id = s.scenes[k];
      if (!cameras.has(id)) cameras.set(id, [[]]);
      const tracks = cameras.get(id), track = tracks[tracks.length - 1], next = { frame: i, time: at, rate: rates[i], cam: [c.x, c.y, c.zoom, c.turn] };
      if (track.length && track[track.length - 1].frame !== i - 1) tracks.push([next]); else track.push(next);
    });
  });
  for (const [id, tracks] of cameras) for (const track of tracks) cameraBreaks(track, (what, frame, size) => breaks.push({ what, frame, size, scene: id }));
  const all = new Float32Array(frames * wide);
  chunks.forEach((c, i) => all.set(c.subarray(0, Math.min(CHUNK, frames - i * CHUNK) * wide), i * CHUNK * wide));
  writeFile(`${out}.frames`, all);
  writeFile(`${out}.about`, new Float64Array(about));
  const scenes = [...new Set(seens.flatMap(({ seen: s }) => s.scenes))].filter((n) => n >= 0);
  writeFile(`${out}.json`, JSON.stringify({ frames, breaks, numbers: [], unlike, still, most: Math.max(...paces), started: { journey: job.from }, pure: source.pure, unknown: [...graphics.unknown],
    layouts: Object.fromEntries(scenes.map((n) => [n, source.names[source.layoutOf(n)]])) }));
}

/** The page's clock alone, for one hand, at `rate` frames a second: [time, clock] of each. See unbroken() in qa.py, which holds two rates against each other. */
async function clock() {
  const source = await openSource(root, job.options), { kaleidoscope, play: go } = await openPage(root, schema, job.from), line = [];
  kaleidoscope.seek(job.from);
  go(job.hand, job.rate, rng(1), ({ time }) => line.push(time, kaleidoscope.seconds ?? kaleidoscope.journey * source.sceneSeconds));
  writeFile(`${out}.json`, JSON.stringify({ line }));
}

/** What the source can do, and which layouts its scenes have: for choosing what to play. */
async function look() {
  const source = await openSource(root, job.options), layouts = [], changes = [];
  source.walk(job.scenes);
  for (let n = 0; n < job.scenes; n++) { layouts.push(source.layoutOf(n)); changes.push(source.changeOf(n)); }
  const first = source.play(1.05).frame(cornerOf(WIDE));
  await takeUniforms(root, { places: {} }, first.build, (pixels) => writeFile(`${out}.maze`, pixels));
  let pair = false;
  try { pair = (await openSource(root, { ...job.options, pair: [1, 2] })).pairs; } catch { /* an older pin refuses it */ }
  writeFile(`${out}.json`, JSON.stringify({ names: source.names, layouts, changes, pure: source.pure, pair }));
}

/** How every scene's camera moves in all the time it shows, seen a few times a second, and how long each change takes: see alike() in qa.py. */
async function survey() {
  const source = await openSource(root, job.options), STEP = 0.25, tracks = new Map(), changing = new Map(), whole = new Map();
  const p = source.play(job.from);
  for (let time = 0; p.journey() < job.to; time += STEP) {
    for (let i = 0; i < 5; i++) p.advance(STEP / 5);
    const seen = p.frame(cornerOf(WIDE)), n = Math.floor(seen.journey);
    whole.set(n, (whole.get(n) ?? 0) + STEP);
    if (seen.build[0] !== 0) changing.set(n, (changing.get(n) ?? 0) + STEP);
    seen.camera.forEach((c) => { if (c) { if (!tracks.has(c.scene)) tracks.set(c.scene, []); tracks.get(c.scene).push([time, c.x, c.y, c.zoom, c.turn]); } });
  }
  const scenes = [];
  for (const [n, track] of [...tracks].sort((a, b) => a[0] - b[0])) {
    if (n <= job.from + 1 || n >= job.to - 1 || track.length < 40) continue;      // only those seen from start to end
    const bins = 24, moves = [], T = track[track.length - 1][0] - track[0][0];
    let path = 0, zoom = [Infinity, -Infinity];
    for (let b = 0; b < bins; b++) {
      const at = (k) => track[Math.round((k / bins) * (track.length - 1))], a = at(b), c = at(b + 1), t = c[0] - a[0];
      const d = carried([0, 0], a.slice(1), c.slice(1));                        // where the middle of the screen has gone
      moves.push(d[0] / t, d[1] / t, (c[3] - a[3]) / t, (c[4] - a[4]) / t);
      path += Math.hypot(...d);
    }
    for (const [, , , z] of track) zoom = [Math.min(zoom[0], z), Math.max(zoom[1], z)];
    scenes.push({ n, layout: source.layoutOf(n), seconds: T, moves, path, turn: track[track.length - 1][4] - track[0][4], zoom: zoom[1] - zoom[0] });
  }
  const round = (m) => [...m].filter(([n]) => n > job.from && n < job.to - 1).map(([n, s]) => [n, s]);
  writeFile(`${out}.json`, JSON.stringify({ scenes, changing: round(changing), whole: round(whole), changes: round(whole).map(([n]) => [n, source.changeOf(n)]) }));
}

/** The same moments asked for in different ways, to see whether anything is remembered that shows: each frame's inputs, moment by moment. */
async function moments() {
  const source = await openSource(root, job.options), wide = 4 * schema.slots, random = rng(5);
  const all = new Float32Array(job.moments.length * wide), about = [];
  const p = source.play(job.moments[0]), pack = await takeUniforms(root, schema, p.frame(2).build);
  if (job.wander) {
    // ways to have come here: played on from before, scrolled back from after, and from far away, on a screen of another shape
    for (const far of [40, 3, 1.5, 0.4]) for (let i = 0; i < 12; i++) { p.seek(Math.max(0.5, job.moments[0] + (random() * 2 - 1) * far)); p.frame(1.5 + random()); }
  }
  job.moments.forEach((journey, i) => {
    p.expect(journey);
    if (job.wander) {
      const before = Math.max(0, journey + (i % 2 ? 0.9 : -0.9));
      p.seek(before);
      for (let k = 0; k < 60; k++) { p.advance(1 / FPS, (i % 2 ? -1 : 1) * 0.9 * source.screensPerScene / 60, 0); p.frame(k % 7 === 0 || k === 59 ? 2.4 : cornerOf(WIDE)); }      // (the very last one too: what is remembered may be no more than that)
    }
    p.seek(journey);
    const seen = p.frame(cornerOf(WIDE));
    pack(seen, all, i * wide);
    about.push(1 / FPS, 1, seen.journey, seen.seconds, ...seen.scenes, ...Array.from({ length: 8 }, (_, k) => seen.build[k] ?? -1), ...Array(8).fill(NaN));
  });
  writeFile(`${out}.frames`, all);
  writeFile(`${out}.about`, new Float64Array(about));
  writeFile(`${out}.json`, JSON.stringify({ frames: job.moments.length, pure: source.pure }));
}

try { await ({ look, survey, moments, page, clock }[job.play] ?? play)(); } catch (err) { printErr(`${err}\n${err.stack ?? ''}`); quit(1); }
