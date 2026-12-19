// Random numbers that depend only on a scene's number and a salt, so any scene can be rebuilt from its number alone.

function hash32(n, salt) {
  let x = (n | 0) ^ Math.imul(salt + 1, 0x9E3779B9);
  x = Math.imul(x ^ (x >>> 16), 0x85EBCA6B);
  x = Math.imul(x ^ (x >>> 13), 0xC2B2AE35);
  return (x ^ (x >>> 16)) >>> 0;
}

/** A number in [0, 1) fixed by (n, salt). */
export const rnd = (n, salt) => hash32(n, salt) / 4294967296;

/** Picks from a list with a number r in [0, 1). */
export const pick = (list, r) => list[Math.min(list.length - 1, Math.floor(r * list.length))];

/** The same, but an item with odds of 2 comes up twice as often as one with 1, which is what those not in `odds` have. */
export function pickByOdds(list, odds, r) {
  let left = r * list.reduce((sum, item) => sum + (odds[item] ?? 1), 0);
  return list.find((item) => (left -= odds[item] ?? 1) < 0) ?? list[list.length - 1];
}

export const between = (a, b, r) => a + (b - a) * r;
