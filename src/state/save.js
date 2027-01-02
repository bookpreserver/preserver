// Loading and saving. `store` is the browser's storage, or anything with its getItem and setItem.

import B from '../data/balance.js';
import { canGoOn, dropUnknown, hasSoundStacks, isFilledSoundly, isOnMap, isPacked, isState, mendUses } from './checks.js';
import { comeHome } from './comeHome.js';
import { newState } from './state.js';
import { fromVersion1 } from './version1.js';
import { fromVersion2 } from './version2.js';
import { fromVersion3 } from './version3.js';

export const KEY = 'preserver.v2';
const BAD = `${KEY}.bad`;

/** MIGRATIONS[i] takes a save, and the time, from version i + 1 to i + 2. It throws if it cannot read it. */
export const MIGRATIONS = [fromVersion1, fromVersion2, fromVersion3];

// States from a load that left something in the store which must not be overwritten.
const unsaveable = new WeakSet();

// A number too big for a double parses as Infinity.
function finite(key, value) {
  if (typeof value === 'number' && !Number.isFinite(value)) throw new RangeError(`${key} is not finite`);
  return value;
}

/**
 * The state in a stored save, brought up to the latest version, or null if it cannot be read. If its run
 * could not go on, the runner is home.
 */
function read(raw, now, migrations) {
  const latest = migrations.length + 1;
  try {
    let state = JSON.parse(raw, finite);
    const { version } = state;
    if (!Number.isInteger(version) || version < 1 || version > latest) return null;
    for (let from = version; from < latest; from++) {
      state = { ...migrations[from - 1](state, now), version: from + 1 };
    }
    if (!isState(state)) return null;
    dropUnknown(state);
    mendUses(state);
    if (!isFilledSoundly(state)) return null;
    if (!state.run) return state;
    if (!hasSoundStacks(state.run) || !canGoOn(state)) return null;
    // Sizes and maps can change between versions. That must not cost anyone what they have.
    if (!isPacked(state.run) || !isOnMap(state.run)) comeHome(state, now);
    return state;
  } catch {
    return null;
  }
}

/**
 * Copies an unreadable save aside, in the first place that is free or already holds it, else the
 * last. Returns whether it is safe there.
 */
function keepAside(store, raw) {
  const keys = Array.from({ length: B.badSaves }, (_, i) => (i ? `${BAD}.${i + 1}` : BAD));
  try {
    const key = keys.find((other) => [null, raw].includes(store.getItem(other))) ?? keys.at(-1);
    store.setItem(key, raw);
    return true;
  } catch {
    return false;
  }
}

/**
 * The saved game, or a new one seeded from `now`. `note` is null, 'new' (nothing was saved), 'home' (the
 * run could not go on after an update, so the runner came home), 'homeOff' (the same, and it switched run
 * again off), 'bad' (the save could not be read) or 'blocked' (neither can the store).
 */
export function load(store, now, migrations = MIGRATIONS) {
  const start = (note) => ({ state: newState(now, now), note });
  let raw;
  try {
    raw = store.getItem(KEY);
  } catch {
    const blocked = start('blocked');
    unsaveable.add(blocked.state);
    return blocked;
  }
  if (raw === null) return start('new');

  const state = read(raw, now, migrations);
  if (state) {
    const { run, again } = JSON.parse(raw);
    const cameHome = run && !state.run;
    return { state, note: cameHome ? (again ? 'homeOff' : 'home') : null };
  }
  const bad = start('bad');
  if (!keepAside(store, raw)) unsaveable.add(bad.state);
  return bad;
}

/** Saves the game. Returns false, leaving the earlier save as it was, if it cannot. */
export function save(store, state) {
  if (unsaveable.has(state)) return false;
  try {
    store.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
