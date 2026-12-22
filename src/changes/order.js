// What comes next. Every scene is chosen together with the change that leads to it: a transformation that fits the two, or the next scene's mirrors arriving as
// on main. Each entry of the series (series.js) follows from the ones before it and from random numbers of its own, so scene n is the same whoever asks, and when.
//
// Which layouts a transformation joins is found out from its own `fits`, by asking it about many scenes. Nothing here knows any of them but for how much each is
// liked. So a new one takes part as soon as it is in the lists of index.js.
//
// The rules:
//   - no kind of change twice within three changes, and so never one and then its reverse; nor back to the layout just left
//   - of what is left, what was seen lately is less likely, layouts as well as kinds, and two of one group (they move alike) seldom follow one another
//   - a scene lies between two changes. So its settings are drawn until they fit the first, and are only kept if there is a way on from there

import { FAMILY, scene, shapeOf, textureFor, travelOf, clash, pins, isPinned } from '../scenes.js';
import { RECIPE } from '../materials.js';
import { known, put, drop, entryAt } from '../series.js';
import { rnd, between } from '../random.js';

// ---------- what is liked ----------
/** How readily each kind of change is taken, against USUAL for one that is not named. MIRRORS is the change of the main branch: the next scene's mirrors arrive over the old one, or the old ones open out. */
export const MIRRORS = 'mirrors';
const USUAL = 1;
const ODDS = {
  tilt: 2, weave: 2, unroll: 2, open: 2, bulge: 2, holes: 2, sink: 2, flatten: 2, curl: 2,
  fan: 0.25, pleat: 0.25,                                   // the one is close to a wipe, the other the weakest there is
  [MIRRORS]: 1,
};
/** How long a change takes, in seconds, from and to: any length, or what that kind needs. If it does not fit at that length it may take longer, up to LONGEST. */
const SECONDS = [76, 125], NEEDS = {};
const LONGEST = 150;
/** How readily layouts are taken, against 1. Every other one can be reached from the room, which would have it be every second scene. */
const LIKED = { [FAMILY.ROOM]: 0.3 };
/** The same for those with only one kind of transformation: see kindsOf below. */
const LIKED_ONE_WAY = 0.3;
/** How many scenes a layout stays away for, at least, unless there is no other way on. The room is needed too often for that. */
const RESTS = 7, RESTS_OF = { [FAMILY.ROOM]: 3 };
/** How often a scene does not rest at all, or only for a moment, so that two changes run on into one long one; and how long others rest at most, in seconds. */
const PASSING = 0.25, PASSING_OF = { [FAMILY.ROOM]: 0.65 }, LONGEST_REST = 40;

// ---------- which layouts can become which ----------
const LAYOUTS = Object.values(FAMILY);
const DRAWS = 12;                                           // how many draws of its settings a scene gets to fit
const PROBES = 24, PROBE = 1 << 30;                         // a place in the series that nobody ever gets to, to try things out in
const probes = new Map(), reaches = new Map();
const samplesOf = (fam, n) => {
  const key = `${fam},${n}`;
  if (!probes.has(key)) probes.set(key, Array.from({ length: PROBES }, (_, i) => shapeOf(n, fam, RECIPE.VOID, i)));
  return probes.get(key);
};
/** Has `ask` called while the change out of scene n takes as long as any may. */
function given(n, ask) {
  const held = known(n), { long } = held ?? {};
  if (held) held.long = LONGEST; else put(n, { n, start: 0, rest: 0, long: LONGEST });
  const answer = ask();
  if (held) held.long = long; else drop(n);
  return answer;
}

/** The transformations between this layout and any other: { change, side, fam }. side: 1 if they are written from this one to `fam`, and -1 if the other way round. */
function reachOf(all, fam) {
  let reach = reaches.get(fam);
  if (reach) return reach;
  reaches.set(fam, reach = []);
  given(PROBE, () => {
    const from = samplesOf(fam, PROBE);
    for (const other of LAYOUTS) if (other !== fam) {
      const to = samplesOf(other, PROBE + 1);
      for (const change of all) for (const side of [1, -1]) if (from.some((a, i) => (side > 0 ? change.fits(a, to[i]) : change.fits(to[i], a)))) reach.push({ change, side, fam: other });
    }
  });
  return reach;
}

// ---------- choosing ----------
const LOOK_BACK = 120;
/** How many steps back something was last seen in a list, or LOOK_BACK. */
const ago = (list, x) => { const i = list.indexOf(x); return i < 0 ? LOOK_BACK : i + 1; };
/** How many kinds of transformation a layout has. Those with only one need the mirrors to arrive on the other side of them, so each such change does best to serve two of them. */
const kindsOf = (all, fam) => new Set(reachOf(all, fam).map(({ change }) => change)).size;
const groupOf = (change) => Math.floor(change.stages[0] / 10);

/** Takes one of a list by weight, r from 0 to 1. */
function weighted(list, weight, r) {
  const weights = list.map(weight);
  let left = r * weights.reduce((x, y) => x + y, 0);
  return list[Math.max(0, weights.findIndex((w) => (left -= w) < 0))];
}

const mirrors = { kind: MIRRORS };

/** @param {object[]} all the transformations there are. Returns what series.js wants: see chooseBy there. */
export function dealer(all) {
  /** Whether scene sc has a transformation to go on by, to some layout, and not of these kinds. to: the number of the scene it would go to. */
  function leads(sc, to, kinds, layouts, only) {
    if (!only && !kinds.includes(MIRRORS)) return true;
    const way = to > sc.n ? 1 : -1;
    return given(Math.min(sc.n, to), () => reachOf(all, sc.fam).some(({ change, side, fam }) => (only ? change === only.change && (only.fam ?? fam) === fam : !kinds.includes(change.kind) && !layouts.includes(fam))
      && Array.from({ length: DRAWS }, (_, i) => shapeOf(to, fam, RECIPE.VOID, i)).some((other) => (side > 0 ? change.fits(sc, other) : change.fits(other, sc)))));
  }

  return function choose(n, way) {
    const r = (salt) => rnd(n, 2200 + salt), { pair, layout, change: asked } = pins(), wanted = all.find((c) => c.kind === asked);
    const pinned = pair ? pair[isPinned(n) ? 0 : 1] : layout !== undefined && isPinned(n) ? layout : undefined;
    const restOf = (fam) => {
      if (r(0) < (PASSING_OF[fam] ?? PASSING)) return 2 * r(1);
      return 4 + (LONGEST_REST - 4) * r(1) ** 1.5;
    };
    if (n === 0) {
      const fam = pinned ?? FAMILY.WEDGE;                   // the opening scene
      put(0, { n, fam, texture: textureFor(0, fam), draw: 0, start: 0, rest: restOf(fam) });
      return;
    }
    // Before scene 0 the series runs the other way, and there what came "before" is what comes after
    if (way < 0) entryAt(n + LOOK_BACK);
    const beside = known(n - way), from = scene(n - way), at = Math.min(n, n - way), layouts = [], kinds = [], travels = [];
    for (let i = 1; i <= LOOK_BACK && (way < 0 || n - i >= 0); i++) {
      layouts.push(known(n - i * way).fam);
      const past = i > 1 || way < 0 ? known(way > 0 ? n - i : n + i) : null;
      if (past) { kinds.push(past.change?.kind ?? MIRRORS); if (!past.change) travels.push(past.travel); }
    }
    const lastKinds = kinds.slice(0, 2), last = way > 0 ? known(n - 2)?.change : known(n + 1)?.change;
    // with ?change= every second change is that one, if there is any way
    const must = asked && isPinned(at) ? (wanted ? [wanted.kind] : [MIRRORS]) : pair ? [MIRRORS] : null, ahead = wanted && way > 0 && isPinned(n) ? { change: wanted, fam: pair?.[1] } : null;

    // A layout should not always come by the same change, nor always go by the same one
    const lastly = ago(layouts, from.fam), wentBy = kinds[lastly - 1], cameBy = (fam) => kinds[ago(layouts, fam)];
    const weightOf = (fam, kind) => (LIKED[fam] ?? (kindsOf(all, fam) < 2 ? LIKED_ONE_WAY : 1)) * ago(layouts, fam) ** 2 * (cameBy(fam) === kind ? 0.3 : 1) * (kind === MIRRORS && kindsOf(all, fam) > 1 ? 0.2 : 1);
    const weightOfKind = ({ kind, stages }) => (ODDS[kind] ?? USUAL) * Math.min(1, ago(kinds, kind) / 10) * (stages && last && Math.floor(stages[0] / 10) === groupOf(last) ? 0.35 : 1)
      * (wentBy === kind ? 0.3 : 1) * (kind === MIRRORS && kindsOf(all, from.fam) > 1 ? 0.04 : 1);

    /** Tries to have scene n be of a layout, reached by one kind of change. */
    function settle({ change, side, fam }, strict) {
      const { rest: rested } = beside, texture = textureFor(n, fam, beside.texture), rest = restOf(fam), [least, most] = NEEDS[change.kind] ?? SECONDS;
      const moving = change === mirrors;
      for (let draw = 0; draw < DRAWS; draw++) {
        const sc = shapeOf(n, fam, texture, draw), long = between(draw < 4 ? least : draw < 8 ? Math.max(least, 100) : most, draw < 8 ? most : LONGEST, r(100 + draw));
        const entry = { n, fam, texture, draw, start: way > 0 ? beside.start + rested + long : beside.start - long - rest, rest };
        const leaving = way > 0 ? beside : entry;
        if (moving) {
          // The fractal's mirrors cross in the middle of the screen and cannot travel, so it is always the one underneath
          const [old, next] = way > 0 ? [from, sc] : [sc, from], free = r(120 + draw) < 0.5, opens = next.fam === FAMILY.FRACTAL || old.fam !== FAMILY.FRACTAL && free;
          entry.found = { opens, travel: travelOf(opens ? old : next) };
          if (strict && travels.slice(0, 2).includes(entry.found.travel)) continue;
        } else {
          put(n, entry);
          leaving.long = long;
          const fits = side > 0 ? change.fits(from, sc) : change.fits(sc, from);
          leaving.long = undefined;
          drop(n);
          if (!fits) continue;
        }
        put(n, entry);
        if (strict && !leads(sc, n + way, [change.kind, lastKinds[0]], [from.fam, fam], ahead)) { drop(n); continue; }
        Object.assign(leaving, { long, change: moving ? null : change, way: moving ? (entry.found.opens ? -1 : 1) : side * way, opens: moving && entry.found.opens, travel: moving ? entry.found.travel : undefined });
        delete entry.found;
        return true;
      }
      return false;
    }

    const everywhere = [...reachOf(all, from.fam), ...LAYOUTS.filter((fam) => pinned !== undefined || !clash(fam, from.fam)).map((fam) => ({ change: mirrors, fam }))].filter(({ fam }) => pinned === undefined ? fam !== layout : fam === pinned);
    let tries = 0;
    for (const { rests, strict } of [{ rests: 1, strict: true }, { rests: 0.5, strict: true }, { rests: 0, strict: true }, { rests: 0, strict: false }]) {
      const away = (fam) => pinned !== undefined || ago(layouts, fam) > Math.max(2, Math.round(rests * (RESTS_OF[fam] ?? RESTS)));
      let open = everywhere.filter(({ change, fam }) => (must ? must.includes(change.kind) : !lastKinds.includes(change.kind)) && away(fam));
      while (open.length) {
        const by = [...new Set(open.map((o) => o.change))], best = (change) => Math.max(...open.filter((o) => o.change === change).map((o) => weightOf(o.fam, o.change.kind)));
        const change = weighted(by, (c) => weightOfKind(c) * Math.sqrt(best(c)), r(200 + tries)), choice = weighted(open.filter((o) => o.change === change), (o) => weightOf(o.fam, o.change.kind), r(300 + tries));
        tries++;
        if (settle(choice, strict)) return;
        open = open.filter((o) => o !== choice);
      }
    }
    // Nothing fits by the rules: the mirrors arrive, which they can between any two layouts that do not clash
    const any = everywhere.filter((o) => o.change === mirrors);
    settle(weighted(any, (o) => weightOf(o.fam, o.change.kind), r(400)), false);
    known(at).forced = !pair && !must;
  };
}
