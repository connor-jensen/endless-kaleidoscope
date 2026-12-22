// The one file of the checks that knows how the kaleidoscope is asked for a frame. Everything else sees only what openSource() returns.
//
// It understands two kinds of source, and looks for itself which it has:
//
//   frameAt   frame.js offers frameAt(seconds, corner): a frame is a function of the time alone. See docs/transformations.md
//   drift     the older kind, where main.js winds two clocks on, frame by frame: drift() and describeFrame(journey, clock, corner)
//
// ---------- what a source can offer, beyond that ----------
//
//   pin({ pair: [a, b] })   in scenes.js: gives every other scene layout a, and those between them layout b (which of them are the even ones does not
//                           matter), so that the changes out of scenes 2 and 3 are a > b and b > a. With it the checks can go through every ordered pair of layouts.
//                           (An unknown key is ignored by an older pin, so this is tried, and then the layouts are looked at.)
//   changeOf(n)             in changes/index.js, frame.js, timeline.js or scenes.js: what the change out of scene n is, as { kind, way }. `kind` names the
//                           transformation, and `way` which way it runs (1, or -1 for the same one run backwards), and `like`, if there is one, a kind it looks like. Two changes in a row
//                           of one kind count as alike. Without it the kind is made up from how the mirrors travel.
//   frame.camera            [{ scene, x, y, zoom, turn }], one for each layer that shows, in the order of `layers`; zoom a logarithm
//   frame.scenes            the scene of each of the two layers, where there is no frame.camera

/** The same modules the page would load, from the checkout at `root`. */
export async function openSource(root, { endless = false, bridges, way, pair, layout, change } = {}) {
  const load = (name) => import(`${root}/src/${name}.js`);
  const config = await load('config');
  if (endless) {
    if (!config.goEndless) throw new Error('this source has no endless mode');
    config.goEndless();
  }
  const [frames, scenes] = [await load('frame'), await load('scenes')];
  let timeline = {};
  try { timeline = await load('timeline'); } catch (err) { if (!/timeline|not|open|resolve/i.test(String(err))) throw err; }
  let changes = {};
  try { changes = await load('changes/index'); } catch (err) { if (!/index|not|open|resolve/i.test(String(err))) throw err; }
  const { scene, pin, FAMILY } = scenes, NAMES = Object.keys(FAMILY).map((name) => name.toLowerCase());
  const seen = (n) => scene(n).fam;

  /** Scenes are chained from scene 0, so walk there: main.js does the same. */
  const walk = (n) => { for (let i = 0; i <= n + 2; i++) scene(i); };

  if (pair || layout !== undefined || bridges !== undefined || way || change) pin({ change, pair, layout, bridges, way });
  const pairs = !pair || (walk(3), String([seen(2), seen(3)].sort()) === String([...pair].sort()));

  const SCENE = config.SCENE_SECONDS ?? 75, SCREENS = config.SCREENS_PER_SCENE ?? 3, MOTION = config.MOTION_PER_SCREEN ?? 5;
  const pure = typeof frames.frameAt === 'function';

  /** One frame as the checks want it: the renderer's own, and beside it whose layers those are and where their cameras stand. */
  function seenAs(frame, journey, seconds, build) {
    let ids = frame.camera?.map((c) => c.scene) ?? frame.scenes;
    if (!ids) {                                        // main: see describeFrame there
      const { n, arrival } = frames.locate(journey), leaving = arrival > 0 && scenes.opensOut(n);
      ids = leaving ? [n + 1, n] : [n, n + 1];
    }
    const resting = build[0] === 0, camera = frame.layers.map((l, i) => {
      if (i > 0 && resting) return null;               // the second layer waits out of sight
      const c = frame.camera ? frame.camera[i] : { scene: ids[i], x: l.cam[0], y: l.cam[1], turn: l.cam[2], zoom: Math.log(l.cam[3]) };
      return c ?? null;
    });
    return { frame, journey, seconds, build, scenes: [ids[0] ?? -1, resting ? -1 : ids[1] ?? -1], camera };
  }

  /** The time at which the journey gets to a position: the timeline's own answer if it has one, and otherwise by looking. */
  function secondsAt(journey) {
    if (timeline.secondsAt) return timeline.secondsAt(journey);
    let lo = 0, hi = SCENE;
    while (frames.frameAt(hi, 2).journey < journey) { lo = hi; hi *= 2; }
    for (let i = 0; i < 60 && hi - lo > 1e-9; i++) { const mid = (lo + hi) / 2; if (frames.frameAt(mid, 2).journey < journey) lo = mid; else hi = mid; }
    return hi;
  }

  /**
   * Somebody watching, from a position on. advance(dt, screens, going) is main.js's: dt seconds go by, and `screens` are scrolled. `going` is 1
   * while it plays and 0 while it is paused.
   * (A `drift` source has only one memory, so only one of these can play at a time. Its clock starts at 0, as on a page just opened.)
   */
  function play(from) {
    walk(Math.ceil(from));
    if (pure) {
      // (It asks for no more frames than it is asked for itself: a source that remembers what it should not would forget it over those.)
      let seconds = secondsAt(from), corner = 2, journey = null, planFor = frames.createScreen?.();
      const times = new Map([[from, seconds]]);
      return {
        advance(dt, screens = 0, going = 1) { seconds += dt * going + screens * SCENE / SCREENS; journey = null; },
        /** Finds a position's time beforehand, for seek(). */
        expect(position) { walk(Math.ceil(position)); times.set(position, secondsAt(position)); },
        seek(position) { if (!times.has(position)) this.expect(position); seconds = times.get(position); journey = null; planFor = frames.createScreen?.(); },
        frame(shape) { corner = planFor?.(seconds, shape) ?? shape; const f = frames.frameAt(seconds, corner); journey = f.journey; return seenAs(f, journey, seconds, frames.buildFor(f)); },
        journey: () => (journey ??= frames.frameAt(seconds, corner).journey),
      };
    }
    let journey = from, clock = 0;
    frames.afresh?.();
    return {
      advance(dt, screens = 0, going = 1) {
        const motion = dt * going + screens * MOTION;
        frames.drift(journey, motion, clock);
        clock += motion;
        journey += dt * going * (frames.tempoOf?.(journey) ?? 1) / SCENE + screens / SCREENS;
      },
      expect() {},
      seek(position) { walk(Math.ceil(position)); journey = position; },
      frame(corner) { const f = frames.describeFrame(journey, clock, corner); return seenAs(f, journey, clock, frames.buildFor(f)); },
      journey: () => journey,
    };
  }

  /** What the change out of scene n is. */
  function changeOf(n) {
    const own = changes.changeOf ?? frames.changeOf ?? timeline.changeOf ?? scenes.changeOf;
    if (own) { const { kind, like = kind, way: runs = 1 } = own(n); return { kind: String(kind), like: String(like), way: runs }; }
    if (scenes.sharesMirrors?.(n)) return { kind: 'shared mirrors', way: 1 };
    const bridge = scenes.bridgeOf?.(n);
    if (bridge) return { kind: `bridge ${bridge.back ? 'back' : 'onward'}`, way: 1 };
    const out = scenes.opensOut(n), mover = out ? n : n + 1;
    if (!scenes.travelOf) return { kind: `mirrors of ${NAMES[seen(mover)]}`, way: out ? -1 : 1 };
    const [name] = Object.entries(scenes.TRAVEL).find(([, v]) => v === scenes.travelOf(mover, seen(mover))) ?? ['?'];
    // (a room's walls can close in like curtains, a pair at a time, or all round: scenes.js counts those as two kinds)
    const curtains = scene(mover).curtains === (out ? 'out' : 'in') ? ' like curtains' : '';
    return { kind: name.toLowerCase() + curtains, way: out ? -1 : 1 };
  }

  /** What the page has just drawn, from what can be seen of it from outside: its position, and the clocks it goes by. */
  function reseen({ journey, seconds, clock }, corner) {
    if (pure) { const f = frames.frameAt(seconds, frames.createScreen?.()(seconds, corner) ?? corner); return seenAs(f, f.journey, seconds, frames.buildFor(f)); }
    const f = frames.describeFrame(journey, clock, corner);
    return seenAs(f, journey, clock, frames.buildFor(f));
  }

  return { pure, pairs, reseen, names: NAMES, layoutOf: (n) => { return seen(n); }, walk, play, changeOf, sceneSeconds: SCENE, screensPerScene: SCREENS };
}
