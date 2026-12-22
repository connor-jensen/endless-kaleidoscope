// What comes next. Every scene is chosen together with the change that leads to it: a transformation that fits the two, or the next scene's mirrors arriving as
// on main. Each entry of the series (series.js) follows from the ones before it and from random numbers of its own, so scene n is the same whoever asks, and when.
//
// Which layouts a transformation joins is found out from its own `fits`, by asking it about many scenes. Nothing here knows any of them but for how much each is
// liked. So a new one takes part as soon as it is in the lists of index.js.
//
// The rules:
//   - no transformation twice within three changes, and so never one and then its reverse; nor back to the layout just left
//   - mirrors arrive, as on main, in about every second change. Two running are fine, but not three, and they travel in another way than the last two times
//   - but a layout that no transformation joins to any other can only have mirrors arrive on both sides of it. Then those of two different scenes travel, in different ways,
//     and never its own in and out again
//   - of what is left, what was seen lately is less likely, layouts as well as kinds, and two of one group (they move alike) seldom follow one another
//   - a scene lies between two changes. So its settings are drawn until they fit the first, and are only kept if there is a way on from there

import { FAMILY, scene, shapeOf, textureFor, travelOf, TRAVEL, clash, pins, isPinned } from '../scenes.js';
import { RECIPE } from '../materials.js';
import { known, put, drop, entryAt } from '../series.js';
import { rnd, between } from '../random.js';
import { ENDLESS } from '../spots.js';

// ---------- what is liked ----------
/** How readily each kind of change is taken, against USUAL for one that is not named. MIRRORS is the change of the main branch: the next scene's mirrors arrive over the old one, or the old ones open out. */
export const MIRRORS = 'mirrors';
const USUAL = 1;
const ODDS = {
  stack: 3, collapse: 3, tilt: 3, unroll: 3, open: 5, unwind: 3, settle: 3, unreel: 3, crystal: 3, holes: 2, sink: 2, flatten: 2, curl: 1.4,
  drift: 1.5, slice: 1.5,
  weave: 2,
  bulge: 0.8,                                               // good, but it takes up to 12 ms to draw at 3456x2234, where 8.3 is the aim
  fan: 0.15, pleat: 0.25,                                   // the one is close to a wipe, the other the weakest there is
  // never by chance: for the eyes to be gone it has to go in on some spot between or beside them, where there is nothing to fall into, and out again. Only asked for by name
  wind: 0,
  [MIRRORS]: 5,
};
/** How readily mirrors arrive where a transformation could do it too: from such a layout, and to one. At 0 they only fill in where there is none, which left the old style out of sight for a quarter of an hour. */
const MIRRORS_BY_CHOICE = { from: 1, to: 0.6 };
/** Kinds that look much like another one, which count as that one wherever none may come again. */
const LIKE = { drift: 'fan' };
/** Where a kind is not at its best, how readily it is taken between two such scenes, against what it is otherwise. */
const WEAKER = { drift: (a) => (a.count < 5 ? 0.3 : 1) };        // (stars of three or four mirrors)
/** That, and what the change itself says of the two: see `odds` in index.js. */
const readiness = (change, a, b) => (WEAKER[change.kind]?.(a, b) ?? 1) * (change.odds?.(a, b) ?? 1);
/** How long a change takes, in seconds, from and to: any length, or what that kind needs. Mirrors arrive as quickly as on main. If it does not fit at that length it may take longer, up to LONGEST. */
const SECONDS = [80, 125], NEEDS = { [MIRRORS]: [60, 76], tilt: [112, 138], stack: [105, 135], wind: [105, 135], rows: [100, 135], holes: [120, 145], flatten: [118, 142], unwind: [122, 146], sink: [80, 125] };
const LONGEST = 150;
/** How readily layouts are taken, against 1. Every other one can be reached from the room, which would have it be every second scene. */
const LIKED = {
  [FAMILY.ROOM]: 0.3,
  // few transformations lead to these, but mirrors that the camera dives under do, and those are what they are best at
  [FAMILY.COIL]: 0.7, [FAMILY.ROSETTE]: 0.7, [FAMILY.TWINS]: 0.7, [FAMILY.EYEROWS]: 0.7,
};
/** And where mirrors arrive. Transformations lead to a room so often that it would hardly ever be its turn here, and its walls closing in are one of the main branch's changes. */
const LIKED_BY_MIRRORS = { [FAMILY.ROOM]: 12 };
/** How often mirrors open out rather than close in, where they could do either. More than half: those that have just closed in may not open again, so many of these fall through. */
const OPENS_OUT = 0.75;
/**
 * How often mirrors go the way that has the camera dive, where one of the two scenes shrinks away without end (see spots.js). If that is the old one, the next one's mirrors close in over it
 * while the camera falls into it. If it is the new one, the old one's open out, and the camera is deep in the new one and comes out.
 */
const DIVES = 0.8;
/** How often it is the new one, where both do. Mostly: elsewhere it more often can only be the old one, and in all the camera is to come out about as often as it falls in. */
const RISES = 0.65;
/** For how long the camera dives with nothing else going on, in seconds: before the next scene's mirrors are to be seen, or after the last one's have gone. The scene rests for that much longer. */
const DIVE_ALONE = [66, 92];
/** The same for those with only one kind of transformation: see kindsOf below. */
const LIKED_ONE_WAY = 0.3;
/** And for those with none, which take two arrivals of mirrors each time. */
const LIKED_NO_WAY = 0.1;
/** How many scenes a layout stays away for, at least, unless there is no other way on. The room is needed too often for that. */
const RESTS = 7, RESTS_OF = { [FAMILY.ROOM]: 3 };
/**
 * How long a scene is there by itself between two changes, in seconds: long enough to be looked at, and none much longer than another. The room comes far more often than the rest, so it
 * takes less. One that the camera dives in has that to show, and hardly needs any more.
 */
const REST = [16, 32], REST_OF = { [FAMILY.ROOM]: [9, 18] }, REST_BESIDE_DIVE = [3, 8];

// ---------- which layouts can become which ----------
const LAYOUTS = Object.values(FAMILY);
const DRAWS = 12, DRAWS_ASKED = 48;                         // how many draws of its settings a scene gets to fit, and where a change is asked for by name
const PROBES = 48, PROBE = 1 << 30;                         // a place in the series that nobody ever gets to, to try things out in
const probes = new Map(), reaches = new Map();
const samplesOf = (fam, n) => {
  const key = `${fam},${n}`;
  if (!probes.has(key)) probes.set(key, Array.from({ length: PROBES }, (_, i) => shapeOf(n, fam, RECIPE.VOID, i)));
  return probes.get(key);
};
/** What `ask` says while the change out of scene n is taken to be this long. */
function given(n, long, ask) {
  const held = known(n);
  put(n, { start: 0, rest: 0, ...held, n, long });
  const answer = ask();
  if (held) put(n, held); else drop(n);
  return answer;
}

/** The transformations between this layout and any other: { change, side, fam }. side: 1 if they are written from this one to `fam`, and -1 if the other way round. */
function reachOf(all, fam) {
  let reach = reaches.get(fam);
  if (reach) return reach;
  reaches.set(fam, reach = []);
  given(PROBE, LONGEST, () => {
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
const groupOf = (change) => Math.floor(change.stages[0] / 10);

/** Takes one of a list by weight, r from 0 to 1. */
function weighted(list, weight, r) {
  const weights = list.map(weight);
  let left = r * weights.reduce((x, y) => x + y, 0);
  return list[Math.max(0, weights.findIndex((w) => (left -= w) < 0))];
}

/** Which of the last two changes' kinds, the latest first, may not come next. Mirrors may arrive twice running, as they travel in many ways. */
const barred = ([last, before]) => (last === MIRRORS && before === MIRRORS ? [MIRRORS] : [last, before].filter((kind) => kind !== MIRRORS));
const mirrors = { kind: MIRRORS }, likeOf = (kind) => LIKE[kind] ?? kind;
/** What a change is called, for telling whether two are alike. Where mirrors arrive that goes by how they travel. */
export const nameOf = ({ change, travel }) => change?.kind ?? `${MIRRORS}, ${Object.keys(TRAVEL)[travel].toLowerCase()}`;
/** What a change is taken for, in the same way: its own name, or that of the kind it is like. */
export const alikeOf = (entry) => likeOf(nameOf(entry));

/** @param {object[]} all the transformations there are. Returns what series.js wants: see chooseBy there. It yields wherever it may be left for a while, as some of what it asks takes long to answer. */
export function dealer(all) {
  /** The transformations between a layout and any other that may be chosen. */
  const waysOf = (fam) => reachOf(all, fam).filter(({ change: { kind } }) => ODDS[kind] !== 0 || kind === pins().change);
  /** How many kinds of them it has. One with a single kind needs mirrors to arrive on the other side of it, so each such change does best to serve two of those. */
  const kindsOf = (fam) => new Set(waysOf(fam).map(({ change }) => likeOf(change.kind))).size;
  const likedOf = (fam) => {
    if (LIKED[fam] !== undefined) return LIKED[fam];
    const count = kindsOf(fam);
    return count > 1 ? 1 : count === 0 ? LIKED_NO_WAY : LIKED_ONE_WAY * Math.min(1, ODDS[waysOf(fam)[0].change.kind] ?? USUAL) ** 0.5;      // (less if that one is not much liked)
  };
  /** Whether scene sc has a transformation to go on by, to some layout, and not of these kinds. to: the number of the scene it would go to. */
  function* leads(sc, to, kinds, layouts, only) {
    if (!only && (!kinds.includes(MIRRORS) || kindsOf(sc.fam) === 0)) return true;
    for (const { change, side, fam } of waysOf(sc.fam)) {
      if (only ? change !== only.change || (only.fam ?? fam) !== fam : kinds.includes(likeOf(change.kind)) || layouts.includes(fam)) continue;
      for (let draw = 0; draw < (only ? DRAWS_ASKED : DRAWS); draw++) {
        const other = shapeOf(to, fam, RECIPE.VOID, draw);
        if (given(Math.min(sc.n, to), LONGEST, () => (side > 0 ? change.fits(sc, other) : change.fits(other, sc)))) return true;
        yield;
      }
    }
    return false;
  }

  return function* choose(n, way) {
    const r = (salt) => rnd(n, 2200 + salt), { pair, layout, change: asked } = pins(), wanted = all.find((c) => c.kind === asked);
    const pinned = pair ? pair[isPinned(n) ? 0 : 1] : layout !== undefined && isPinned(n) ? layout : undefined;
    const restOf = (fam) => {
      return between(...(REST_OF[fam] ?? REST), r(1));
    };
    if (n === 0) {
      const fam = pinned ?? FAMILY.WEDGE;                   // the opening scene
      put(0, { n, fam, texture: textureFor(0, fam), draw: 0, start: 0, rest: restOf(fam) });
      return;
    }
    // Before scene 0 the series runs the other way, and there what came "before" is what comes after
    if (way < 0) entryAt(n + LOOK_BACK);
    const past = (i) => (way < 0 || i >= 0 ? known(i) : undefined);
    const beside = known(n - way), from = scene(n - way), at = Math.min(n, n - way), layouts = [], kinds = [], travels = [];
    for (let i = 1; i <= LOOK_BACK && (way < 0 || n - i >= 0); i++) {
      layouts.push(known(n - i * way).fam);
      const gone = i > 1 || way < 0 ? known(way > 0 ? n - i : n + i) : null;
      if (gone) { kinds.push(likeOf(gone.change?.kind ?? MIRRORS)); if (!gone.change) travels.push(gone.travel); }
    }
    const stranded = kindsOf(from.fam) === 0, lastKinds = kinds.slice(0, 2), banned = stranded ? [] : barred(lastKinds), last = way > 0 ? known(n - 2)?.change : known(n + 1)?.change;
    // with ?change= every second change is that one, if there is any way
    const must = asked && isPinned(at) ? (wanted ? [wanted.kind] : [MIRRORS]) : pair ? [MIRRORS] : null, ahead = wanted && way > 0 && isPinned(n) ? { change: wanted, fam: pair?.[1] } : null;

    // A layout should not always come by the same change, nor always go by the same one
    const wentBy = kinds[layouts.indexOf(from.fam, 1) - 1], cameBy = (fam) => kinds[ago(layouts, fam) - 1];
    /** How long ago these two last stood side by side, whichever came first. The same two should not always meet. */
    const met = layouts.slice(1).map((fam, i) => (fam === from.fam ? layouts[i] : layouts[i] === from.fam ? fam : -1)), fresh = (fam) => { const i = met.indexOf(fam); return i < 0 ? 1 : 0.05 + 0.95 * ((i + 1) / LOOK_BACK) ** 2; };
    const weightOf = (fam, kind) => (kind === MIRRORS && LIKED_BY_MIRRORS[fam] || likedOf(fam)) * ago(layouts, fam) ** 2 * fresh(fam) * (cameBy(fam) === likeOf(kind) ? 0.3 : 1) * (kind === MIRRORS && kindsOf(fam) > 1 ? MIRRORS_BY_CHOICE.to : 1);
    const weightOfKind = ({ kind, stages }) => (ODDS[kind] ?? USUAL) * Math.min(1, ago(kinds, likeOf(kind)) / 10) * (stages && last && Math.floor(stages[0] / 10) === groupOf(last) ? 0.35 : 1)
      * (wentBy === likeOf(kind) ? 0.3 : 1) * (kind === MIRRORS && kindsOf(from.fam) > 1 ? MIRRORS_BY_CHOICE.from : 1);

    /** Tries to have scene n be of a layout, reached by one kind of change. */
    function* settle({ change, side, fam }, strict, anyhow = false) {
      const { rest: rested } = beside, texture = textureFor(n, fam, beside.texture), rest = restOf(fam), [least, most] = NEEDS[change.kind] ?? SECONDS;
      const moving = change === mirrors;
      for (let draw = 0; draw < (must && wanted ? DRAWS_ASKED : DRAWS); draw++) {
        const sc = shapeOf(n, fam, texture, draw), long = moving ? between(least, most, r(100 + draw)) : between(draw < 4 ? least : draw < 8 ? Math.max(least, 100) : most, draw < 8 ? most : LONGEST, r(100 + draw));
        const entry = { n, fam, texture, draw, start: way > 0 ? beside.start + rested + long : beside.start - long - rest, rest };
        const leaving = way > 0 ? beside : entry;
        if (moving) {
          // The fractal's mirrors cross in the middle of the screen and cannot travel, so it is always the one underneath
          const [old, next] = way > 0 ? [from, sc] : [sc, from], falls = ENDLESS.includes(old.fam) && !known(old.n)?.rises, rises = ENDLESS.includes(next.fam), free = (falls || rises) && r(150 + draw) < DIVES ? (falls && rises ? r(180 + draw) < RISES : rises) : r(120 + draw) < OPENS_OUT, opens = next.fam === FAMILY.FRACTAL || old.fam !== FAMILY.FRACTAL && free;
          entry.found = { opens, travel: travelOf(opens ? old : next) };
          // (its own mirrors have just come in, or are about to: not out again as well)
          const mine = way > 0 ? past(n - 2) : past(n + 1);
          if (!anyhow && mine && !mine.change && (way > 0 ? !mine.opens && opens : mine.opens && !opens)) continue;
          if (!anyhow && travels.slice(0, 2).includes(entry.found.travel)) continue;
        } else {
          const fits = given(at, long, () => (side > 0 ? change.fits(from, sc) : change.fits(sc, from)));
          yield;
          if (!fits || strict && r(140 + draw) >= readiness(change, ...(side > 0 ? [from, sc] : [sc, from]))) continue;
        }
        if (strict && !(yield* leads(sc, n + way, barred([likeOf(change.kind), lastKinds[0]]), [from.fam, fam], ahead))) continue;
        put(n, entry);
        // The scene that is dived into stays for longer. (Before scene 0 only the one that is being put in can: the start of the other is settled.)
        const { opens } = entry.found ?? {}, alone = between(...DIVE_ALONE, r(170));
        // Not one that the camera has just come up out of, or it would be there for twice as long as any other
        const whole = alone + between(...REST_BESIDE_DIVE, r(171));
        if (moving && !opens && ENDLESS.includes(leaving.fam) && !leaving.rises) { entry.start += way * (whole - leaving.rest); leaving.falls = alone; leaving.rest = whole; }
        if (moving && opens && way > 0 && ENDLESS.includes(fam)) { entry.rises = alone; entry.rest = whole; }
        Object.assign(leaving, { long, change: moving ? null : change, way: moving ? (entry.found.opens ? -1 : 1) : side * way, opens: moving && entry.found.opens, travel: moving ? entry.found.travel : undefined });
        delete entry.found;
        return true;
      }
      return false;
    }

    // One that joins two layouts whichever comes first is played as it is written, not backwards.
    const ways = waysOf(from.fam), forward = ways.filter(({ change, side, fam }) => side === way || !ways.some((o) => o.change === change && o.fam === fam && o.side === way));
    const everywhere = [...forward, ...LAYOUTS.filter((fam) => pinned !== undefined || !clash(fam, from.fam) && !(stranded && kindsOf(fam) === 0)).map((fam) => ({ change: mirrors, fam }))].filter(({ fam }) => pinned === undefined ? fam !== layout : fam === pinned);
    let tries = 0;
    for (const { rests, strict } of [{ rests: 1, strict: true }, { rests: 0.5, strict: true }, { rests: 0, strict: true }, { rests: 0, strict: false }]) {
      const away = (fam) => pinned !== undefined || ago(layouts, fam) > Math.max(2, Math.round(rests * (RESTS_OF[fam] ?? RESTS)));
      let open = everywhere.filter(({ change, fam }) => (must ? must.includes(change.kind) : !banned.includes(likeOf(change.kind))) && away(fam));
      while (open.length) {
        const by = [...new Set(open.map((o) => o.change))], best = (change) => Math.max(...open.filter((o) => o.change === change).map((o) => weightOf(o.fam, o.change.kind)));
        const change = weighted(by, (c) => weightOfKind(c) * Math.sqrt(best(c)), r(200 + tries)), choice = weighted(open.filter((o) => o.change === change), (o) => weightOf(o.fam, o.change.kind), r(300 + tries));
        tries++;
        if (yield* settle(choice, strict)) return;
        open = open.filter((o) => o !== choice);
      }
    }
    // Nothing fits by the rules: the mirrors arrive, which they can between any two layouts that do not clash
    const any = everywhere.filter((o) => o.change === mirrors);
    const found = weighted(any, (o) => weightOf(o.fam, o.change.kind), r(400));
    if (!(ahead && (yield* settle(found, true, true)))) yield* settle(found, false, true);      // (between the changes asked for by name, the same arrival over and over: but still one that leads there)
    known(at).forced = !pair && !must;
  };
}
