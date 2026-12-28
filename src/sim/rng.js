// Seeded randomness (mulberry32). The 32-bit state lives in o.rng, so it saves with the game.

/** Advances o.rng and returns a number in [0,1). */
export function next(o) {
  o.rng = (o.rng + 0x6d2b79f5) >>> 0;
  let t = o.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** A whole number from min to max, both included. */
export function int(o, min, max) {
  return min + Math.floor(next(o) * (max - min + 1));
}

/** True with probability p. */
export function chance(o, p) {
  return next(o) < p;
}

/** One of the array, which must not be empty. */
export function pick(o, array) {
  if (!array.length) throw new RangeError('Nothing to pick from');
  return array[int(o, 0, array.length - 1)];
}

/** A key of weights, chosen in proportion to its weight. At least one must be above 0. */
export function weighted(o, weights) {
  const entries = Object.entries(weights).filter(([, w]) => w > 0);
  if (!entries.length) throw new RangeError('No positive weight to choose by');
  let roll = next(o) * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [key, w] of entries) {
    roll -= w;
    if (roll < 0) return key;
  }
  return entries.at(-1)[0]; // only reached through floating-point rounding
}
