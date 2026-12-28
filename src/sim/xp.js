// XP and levels. Only the XP total is stored; the level follows from it.

import B from '../data/balance.js';

const { base, power } = B.xp.level;

/** The XP it takes to go from this level to the next. */
export const xpToNext = (level) => Math.round(base * level ** power);

/** The level an XP total gives, how much of it counts towards the next, and how much that needs. */
export function levelOf(xp) {
  let level = 1;
  let into = xp;
  while (into >= xpToNext(level)) {
    into -= xpToNext(level);
    level += 1;
  }
  return { level, into, need: xpToNext(level) };
}

/** Skill points banked so far: one for each level gained. */
export const skillPoints = (xp) => levelOf(xp).level - 1;

/** Adds XP. Returns the new level if it rose, otherwise null. */
export function gainXp(state, n) {
  const before = levelOf(state.xp).level;
  state.xp += n;
  const { level } = levelOf(state.xp);
  return level > before ? level : null;
}
