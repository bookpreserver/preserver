// Loading magazines by hand, one round at a time: how long it takes, and what the runner does of it at home. There
// it goes on by itself, one round after the other: first the worn guns, then what the loadout packs, then the rest.

import B from '../data/balance.js';
import { GUNS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { runnerStats } from './equipment.js';
import { boost, train } from './skills.js';
import { MAG_IDS, ownGuns, swapMags, take } from './storage.js';
import { draftOf, isKitRun, loadoutOf, trim } from './supplies.js';

// Rounding slack for timers.
const EPSILON = 1e-6;

/** Seconds without rounding errors, so that many small steps add up to exactly the same as one big one. */
const tidy = (seconds) => Math.max(0, Math.round(seconds / EPSILON) / Math.round(1 / EPSILON));

/** Seconds it takes to load one round of this ammo now. */
export const roundTime = (state, ammo) => B.loadRound[ammo] * (1 - boost(state, 'mags', 'load'));

const looseRounds = ({ items }, ammo) => Math.max(0, items[`r_${ammo}`] ?? 0);

/** What the loadout has room for in the rig: its magazines, and how many rounds of each ammo it packs `loose`. */
function wantedOf(state) {
  const list = trim(loadoutOf(state).rig, runnerStats(state.equipped).rigGrid);
  const loose = list.filter(({ id }) => ITEMS[id].type === 'ammo').map(({ id, n }) => [ITEMS[id].ammo, n]);
  return { mags: list.filter(({ id }) => MAG_IDS.includes(id)), loose: Object.fromEntries(loose) };
}

/** The first of the fullest `among` stored magazines of a kind that is not full, as { index, room }, or null. */
function openMag({ items, filled }, id, among = Infinity) {
  const list = filled[id] ?? [];
  const { rounds: size } = ITEMS[id];
  const found = list.findIndex((rounds) => rounds < size);
  const index = found < 0 ? list.length : found;
  return index < Math.min(among, items[id] ?? 0) ? { index, room: size - (list[index] ?? 0) } : null;
}

/** A step for nextToLoad: `n` rounds fit and are there, and `load(count)` puts them in. */
function step({ items }, ammo, n, isNeeded, put) {
  return {
    ammo, n, isNeeded,
    load(count = 1) {
      take(items, `r_${ammo}`, count);
      put(count);
    },
  };
}

function intoMag(state, id, { index, room }, loose, isNeeded) {
  return step(state, ITEMS[id].ammo, Math.min(room, loose), isNeeded, (count) => {
    const list = state.filled[id] ??= [];
    list[index] = (list[index] ?? 0) + count; // those before it are full, so the fullest stay first
  });
}

/**
 * Where the next loose round at home goes, or null: { ammo, load() }, with `n`, the rounds in all that fit there,
 * and `isNeeded`, whether that goes along on the next run. The rest of the magazines leave the rounds that the
 * loadout packs loose. While the runner is out, so are the guns. `wanted` gives what wantedOf does, if it is known.
 */
export function nextToLoad(state, wanted = () => wantedOf(state)) {
  for (const gun of state.run ? [] : ownGuns(state)) {
    const { ammo } = GUNS[gun.id];
    const n = ammo === 'cell' || !gun.loaded ? 0 : Math.min(gun.loaded.size - gun.loaded.rounds, looseRounds(state, ammo));
    if (n > 0) return step(state, ammo, n, true, (count) => { gun.loaded.rounds += count; });
  }

  const loose = (id) => looseRounds(state, ITEMS[id].ammo);
  const open = MAG_IDS.filter((id) => loose(id) && openMag(state, id));
  if (!open.length) return null;
  const { mags, loose: kept } = wanted();
  for (const { id, n } of mags) {
    const mag = open.includes(id) && openMag(state, id, n);
    if (mag) return intoMag(state, id, mag, loose(id), true);
  }
  for (const id of open) {
    const spare = loose(id) - (kept[ITEMS[id].ammo] ?? 0);
    if (spare > 0) return intoMag(state, id, openMag(state, id), spare, false);
  }
  return null;
}

/** Calls `visit` with what nextToLoad gives, with the best magazines in the guns, until it returns false or nothing is left. */
function loadWhile(state, visit) {
  let known = null; // only asked for once the guns can take no more, and from then on nothing changes it
  for (;;) {
    if (!state.run) swapMags(state);
    const next = nextToLoad(state, () => known ??= wantedOf(state));
    if (!next) return true;
    if (!visit(next)) return false;
  }
}

/** Loads for this long at home, and trains Mag loading. Returns the level that rose to, or null. Does nothing during a run. */
export function loadAtHome(state, seconds) {
  if (state.run || !(seconds >= 0)) return null;
  let level = null;
  let time = tidy(state.loading + seconds);
  const isDone = loadWhile(state, ({ ammo, load }) => {
    const needs = roundTime(state, ammo);
    if (time < needs - EPSILON / 2) return false;
    load();
    level = train(state, 'mags', 1) ?? level;
    time = tidy(time - needs);
    return true;
  });
  state.loading = isDone ? 0 : time;
  return level;
}

/**
 * Loads everything there is to load at once. For what it would come to, and for saves from before it took time.
 * Returns how many loose rounds of each ammo went into what goes along on the next run.
 */
export function loadAll(home) {
  const along = {};
  loadWhile(home, ({ ammo, n, isNeeded, load }) => {
    if (isNeeded) along[ammo] = (along[ammo] ?? 0) + n;
    load(n);
    return true;
  });
  return along;
}

/**
 * What is left to load until the worn guns and the loadout's magazines are as full as the rounds allow: the `seconds`
 * that takes, with the levels gained on the way, and whether it is `onlyShells`. Nothing while the free kit is what
 * goes along.
 */
export function leftToLoad(state) {
  if (state.run || isKitRun(state)) return { seconds: 0, onlyShells: false };
  const trial = { ...draftOf(state), skills: { ...state.skills } };
  let left = 0;
  let onlyShells = true;
  loadWhile(trial, ({ ammo, n, isNeeded, load }) => {
    if (!isNeeded) return false;
    if (ammo !== 'shell') onlyShells = false;
    for (let i = 0; i < n; i++) {
      left += roundTime(trial, ammo);
      train(trial, 'mags', 1);
    }
    load(n);
    return true;
  });
  return { seconds: left && tidy(left - state.loading), onlyShells: left > 0 && onlyShells };
}

export const loadingLeft = (state) => leftToLoad(state).seconds;
