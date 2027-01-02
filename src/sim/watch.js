// Facts about a run that the screen shows but the rules do not store. Nothing here changes the state.

import B from '../data/balance.js';
import { GUARDS } from '../data/guards.js';
import { GUNS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { CONTAINERS, MAPS } from '../data/maps.js';
import { freeSquares, placedShape } from './grid.js';
import { isToOpen } from './locks.js';
import { rarityOf } from './pack.js';
import { rigStacks } from './rig.js';
import { isOutside, missing, roomData } from './rooms.js';
import { refillTime, runLevel, swapTime } from './run.js';
import { identifyingTime, openingTime, titleOf } from './search.js';
import { isAtExit } from './wayOut.js';
import { levelOf } from './xp.js';

const AREA_TEXT = {
  level: ({ level }) => `Opens at level ${level}`,
  unlocked: () => 'Unlocked',
  next: () => 'Unlocked for the next run',
  danger: () => 'Too dangerous with this gear',
  worn: () => 'Too dangerous while hurt',
  done: () => 'Everything opened',
  locks: () => 'Only locked ones left',
  open: ({ opened, total }) => `${opened} of ${total} opened`,
};

/**
 * Each area of the run's map: { name, side, rect, level, state, isOut, text, opened, total, locked, groups }.
 * `state` is 'level', 'danger', 'worn' or 'next' if the runner stays out, which `isOut` tells too. It is 'next'
 * if the level was reached with XP earned at home meanwhile, which counts from the next run on. It is
 * 'unlocked' if the run reached the level since the runner last chose an area, 'done' if everything is open,
 * 'locks' if all that is left is locked and the runner has no tool for it, else 'open'. An area left halfway because
 * the runner is worn is 'worn' too, but not `isOut`: its guards still notice them.
 * `locked` is how many containers are locked and not opened, and `groups` how many guard groups still stand.
 * What is in inner rooms does not count.
 */
export function areaStatus({ xp, run }) {
  const { map, skipped } = run;
  const [containers, groups] = [run.containers, run.groups].map((list) => list.filter(isOutside));
  const reached = levelOf(xp).level;
  const reachedOnRun = runLevel(run);
  return MAPS[map].areas.map(({ name, side, rect, level }, index) => {
    const boxes = containers.filter(({ area }) => area === index);
    const opened = boxes.filter(({ open }) => open).length;
    const locked = boxes.filter((box) => box.locked && !box.open).length;
    const hasMore = boxes.some((box) => isToOpen(run, box));
    const unlocked = reachedOnRun >= level ? 'unlocked' : 'next';
    const skip = skipped[index] === 'level' && reached >= level ? unlocked : skipped[index];
    const isLeft = run.leaving === 'worn' && index === run.area && hasMore;
    const state = skip ?? (isLeft ? 'worn' : hasMore ? 'open' : opened < boxes.length ? 'locks' : 'done');
    const isOut = !isLeft && ['level', 'danger', 'worn', 'next'].includes(state);
    const status = { name, side, rect, level, state, isOut, opened, total: boxes.length, locked };
    const standing = groups.filter(({ area, done }) => area === index && !done).length;
    return { ...status, text: AREA_TEXT[state](status), groups: standing };
  });
}

/**
 * The inner rooms of the run's map: { id, name, area, have, need, piece, status, why }. `area` is an index and `piece` the
 * id of the item, of which the runner has `have`, never more than they `need`. `status` is 'closed' while some are
 * missing, 'ready' while the runner goes there, 'skipped' if they don't, 'open', or 'cleared' once nothing is left
 * inside. `why` is for a skipped one what verdict in rooms.js says, and else null. skippedText in
 * nowText.js has the words for it.
 * Empty at home, and on runs from before there were rooms.
 */
export function roomsView({ run, orders }) {
  if (!run) return [];
  return run.rooms.map(({ id, area, open, why = null }) => {
    const { name, need, piece } = roomData(run, id);
    const inside = (each) => each.room === id;
    const isCleared = run.containers.filter(inside).every((box) => box.open) && run.groups.filter(inside).every(({ done }) => done);
    const reason = open ? null : orders.deeper === 'never' ? 'never' : why;
    const closed = reason ? 'skipped' : missing(run, id) ? 'closed' : 'ready';
    return { id, name, area, have: need - missing(run, id), need, piece, status: open ? (isCleared ? 'cleared' : 'open') : closed, why: reason };
  });
}

/** The gun the runner is using, or null for bare hands. */
export function gunInHand({ run, equipped }) {
  const active = run?.fight?.runner.active;
  if (active) return equipped[active] ?? null;
  return equipped.primary ?? equipped.sidearm;
}

/**
 * What the rig holds for a gun: magazines or cells that are `full`, `part` full or `empty`, the `rounds` in all of them
 * out of the `size` that fits, and `loose` rounds.
 */
export function spareAmmo(rig, gun) {
  const spare = { full: 0, part: 0, empty: 0, rounds: 0, size: 0, loose: 0 };
  for (const { id, n, rounds } of rigStacks(rig)) {
    const { type, ammo, rounds: size } = ITEMS[id];
    if (ammo !== GUNS[gun.id].ammo) continue;
    if (type === 'ammo') spare.loose += n;
    else {
      for (const count of rounds) spare[count === size ? 'full' : count ? 'part' : 'empty'] += 1;
      spare.rounds += rounds.reduce((sum, count) => sum + count, 0);
      spare.size += size * n;
    }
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
  if (run.phase === 'open') return openingTime(state);
  if (run.phase === 'identify') return identifyingTime(state);
  if (run.phase === 'treat') return B.body.treatTime[run.doing.med] * run.stats.treat;
  if (run.phase === 'swap') return swapTime(state);
  if (run.phase === 'refill') return refillTime(state);
  if (run.phase === 'eat') return B.run.eat;
  return run.phase === 'walk' && isAtExit(run) ? B.run.exfil : null;
}

/** How far along the runner is with what they are doing, from 0 to 1, or null if it has no set time. */
function phaseShare(state) {
  const time = phaseTime(state);
  return time === null ? null : Math.min(1, Math.max(0, 1 - state.run.timer / time));
}

/**
 * How far along the runner is with a whole search, a treatment, a swap, a refill, a meal or getting out, from 0 to 1,
 * or null. Every stack is an equal part of a search, since its real share would tell how rare it is.
 */
export function progress(state) {
  const { phase, search } = state.run;
  const share = phaseShare(state);
  if (phase === 'open') return share * B.search.openShare;
  if (phase !== 'identify') return share;
  const before = search.from === null ? 0 : B.search.openShare;
  return before + (1 - before) * ((search.next + share) / search.stacks.length);
}

/** A stack as it may be shown: of an unknown one only where it is and how big. */
function stackView(stack, active) {
  const [w, h] = placedShape(stack);
  const { x, y, known, fate, id, n } = stack;
  return { x, y, w, h, known, fate, active, ...(known && { id, n, rarity: rarityOf(stack) }) };
}

/**
 * The container or drops being searched, or searched last, or null: { title, w, h, stacks, known, total,
 * progress }. One stack is `active` while it is being identified, and `progress` is how far along that is,
 * or opening. An unknown stack gives away nothing but its place and size.
 */
export function searchView(state) {
  const { run } = state;
  if (run?.phase === 'open') {
    const { name, grid: [w, h] } = CONTAINERS[run.containers.find(({ id }) => id === run.target).type];
    return { title: name, w, h, stacks: [], known: 0, total: 0, progress: phaseShare(state) };
  }
  if (!run?.search) return null;
  const { w, h, stacks, next } = run.search;
  const isIdentifying = run.phase === 'identify';
  return {
    title: titleOf(run, run.search), w, h,
    stacks: stacks.map((stack, i) => stackView(stack, isIdentifying && i === next)),
    known: stacks.filter(({ known }) => known).length,
    total: stacks.length,
    progress: isIdentifying ? phaseShare(state) : Number(next === null),
  };
}

/** The kind of ammo a guard fires, or null for one that bites. */
export const attackKind = (kind) => GUARDS[kind].ammo?.type ?? null;
