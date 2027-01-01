// Skills and masteries. Only their points are stored; levels and boosts follow from them, so that a new level
// counts at once. An id is a skill or a mastery, never both, so everything here takes either.

import { CURVE, MASTERIES, MAX_LEVEL, SKILLS } from '../data/skills.js';

const ALL = { ...SKILLS, ...MASTERIES };

const noPoints = (table) => Object.fromEntries(Object.keys(table).map((id) => [id, 0]));

/** The skills and masteries of someone who has trained nothing. */
export const newSkills = () => ({ skills: noPoints(SKILLS), masteries: noPoints(MASTERIES) });

/** The part of the state that holds the points of a skill or mastery. */
const holderOf = (state, id) => (id in SKILLS ? state.skills : state.masteries);

const SHARES = Array.from({ length: MAX_LEVEL + 1 }, (_, level) => level ** CURVE); // worked out once: runs ask at every step

const pointsAt = (level, first) => first * SHARES[level];

/** The level these points give, how many count towards the next, and how many that needs: null at the last level. */
export function skillLevel(points, first) {
  let level = 0;
  while (level < MAX_LEVEL && points >= pointsAt(level + 1, first)) level += 1;
  if (level === MAX_LEVEL) return { level, into: 0, need: null };
  const start = pointsAt(level, first);
  return { level, into: points - start, need: pointsAt(level + 1, first) - start };
}

const levelIn = (state, id) => skillLevel(holderOf(state, id)[id], ALL[id].first).level;

/** What a skill or mastery adds to one thing now, from 0 to what it is at the last level. */
export const boost = (state, id, key) => (ALL[id].max[key] * levelIn(state, id)) / MAX_LEVEL;

/** What gear that slows to `slow`, a factor up to 1, slows someone this strong to. */
export const liftedSlow = (state, slow) => 1 - (1 - slow) * (1 - boost(state, 'strength', 'slow'));

/** Adds points, up to the last level. Returns the new level if it rose, otherwise null. */
export function train(state, id, points) {
  const before = levelIn(state, id);
  const holder = holderOf(state, id);
  holder[id] = Math.min(holder[id] + points, pointsAt(MAX_LEVEL, ALL[id].first));
  const level = levelIn(state, id);
  return level > before ? level : null;
}

/** What the masteries do for each gun, from its stats: { reload, acc, recoil } as in MASTERIES. Bare hands have none. */
export const handlingOf = (state) => ({ type }) => {
  const of = (key) => (type ? boost(state, type, key) : 0);
  return { reload: of('reload'), acc: of('acc'), recoil: of('recoil') };
};
