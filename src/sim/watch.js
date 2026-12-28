// Facts about a run that the screen shows but the rules do not store. Nothing here changes the state.

import B from '../data/balance.js';
import { GUARDS } from '../data/guards.js';
import { GUNS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { MAPS } from '../data/maps.js';
import { freeSquares } from './grid.js';
import { rigStacks } from './rig.js';
import { runLevel, searchTime } from './run.js';
import { pathLength } from './world.js';
import { levelOf } from './xp.js';

const AREA_TEXT = {
  level: ({ level }) => `Opens at level ${level}`,
  unlocked: () => 'Unlocked',
  next: () => 'Unlocked for the next run',
  danger: () => 'Too dangerous with this gear',
  done: () => 'Everything opened',
  open: ({ opened, total }) => `${opened} of ${total} opened`,
};

/**
 * Each area of the run's map: { name, side, rect, level, state, isOut, text, opened, total, groups }.
 * `state` is 'level', 'danger' or 'next' if the runner stays out, which `isOut` tells too. It is 'next'
 * if the level was reached with XP earned at home meanwhile, which counts from the next run on. It is
 * 'unlocked' if the run reached the level since the runner last chose an area, 'done' if nothing is left
 * to open, else 'open'.
 * `groups` is how many guard groups still stand.
 */
export function areaStatus({ xp, run }) {
  const { map, containers, groups, skipped } = run;
  const reached = levelOf(xp).level;
  const reachedOnRun = runLevel(run);
  return MAPS[map].areas.map(({ name, side, rect, level }, index) => {
    const boxes = containers.filter(({ area }) => area === index);
    const opened = boxes.filter(({ open }) => open).length;
    const unlocked = reachedOnRun >= level ? 'unlocked' : 'next';
    const skip = skipped[index] === 'level' && reached >= level ? unlocked : skipped[index];
    const state = skip ?? (opened === boxes.length ? 'done' : 'open');
    const isOut = ['level', 'danger', 'next'].includes(state);
    const status = { name, side, rect, level, state, isOut, opened, total: boxes.length };
    const standing = groups.filter(({ area, done }) => area === index && !done).length;
    return { ...status, text: AREA_TEXT[state](status), groups: standing };
  });
}

/** The gun the runner is using, or null for bare hands. */
export function gunInHand({ run, equipped }) {
  const active = run?.fight?.runner.active;
  if (active) return equipped[active] ?? null;
  return equipped.primary ?? equipped.sidearm;
}

/** What the rig holds for a gun: magazines or cells that are `full`, `part` full or `empty`, and `loose` rounds. */
export function spareAmmo(rig, gun) {
  const spare = { full: 0, part: 0, empty: 0, loose: 0 };
  for (const { id, n, rounds } of rigStacks(rig)) {
    const { type, ammo, rounds: size } = ITEMS[id];
    if (ammo !== GUNS[gun.id].ammo) continue;
    if (type === 'ammo') spare.loose += n;
    else for (const count of rounds) spare[count === size ? 'full' : count ? 'part' : 'empty'] += 1;
  }
  return spare;
}

/** How many squares of a bag are taken, out of how many. */
export function squares(bag) {
  const total = bag.w * bag.h;
  return { used: total - freeSquares(bag), total };
}

/** How long what the runner is doing takes in all, or null if it is not something with a set time. */
function phaseTime(state) {
  const { run } = state;
  if (run.phase === 'open') return searchTime(state);
  if (run.phase === 'treat') return B.body.treatTime[run.doing.med] * run.stats.treat;
  if (run.phase === 'refill') return B.run.refill;
  if (run.phase === 'eat') return B.run.eat;
  const isAtExit = run.phase === 'walk' && run.target === 'exit' && pathLength(run.pos, MAPS[run.map].exit) === 0;
  return isAtExit ? B.run.exfil : null;
}

/** How far along the runner is with a search, a treatment, a refill, a meal or getting out, from 0 to 1, or null. */
export function progress(state) {
  const time = phaseTime(state);
  return time === null ? null : Math.min(1, Math.max(0, 1 - state.run.timer / time));
}

/** The kind of ammo a guard fires, or null for one that bites. */
export const attackKind = (kind) => GUARDS[kind].ammo?.type ?? null;
