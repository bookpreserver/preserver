// Loading and saving. `store` is the browser's storage, or anything with its getItem and setItem.

import B, { PARTS } from '../data/balance.js';
import { ITEMS } from '../data/items.js';
import { MAPS } from '../data/maps.js';
import { PHASES } from '../sim/run.js';
import { newState } from './state.js';

export const KEY = 'preserver.v2';
const BAD = `${KEY}.bad`;

/** MIGRATIONS[i] takes a save from version i + 1 to i + 2. */
export const MIGRATIONS = [];

// States from a load that left something in the store which must not be overwritten.
const unsaveable = new WeakSet();

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isObjectOrNull = (value) => value === null || isObject(value);
const isSpot = (value) => Array.isArray(value) && value.length === 2 && value.every((n) => typeof n === 'number');
const areNumbers = (object, keys) => keys.every((key) => typeof object[key] === 'number');

const hasId = (list, wanted) => list.some(({ id }) => id === wanted);
const isItem = (id) => Object.hasOwn(ITEMS, id);

/** Whether a run has what the runner is busy with: the container, the guards, the med or the meal. */
function isBusyWith({ phase, target, fight, doing, containers, groups }) {
  if (target !== null && target !== 'exit' && !hasId(containers, target)) return false;
  if (phase === 'open') return hasId(containers, target);
  if (phase === 'fight') return fight !== null && hasId(groups, fight.group);
  if (phase === 'treat') return doing !== null && isItem(doing.med);
  if (phase === 'eat') return doing !== null && isItem(doing.id);
  return true;
}

/** Whether a run has everything it is played from. What is in its lists, stats and fight is mostly not checked. */
function isRun(run) {
  const { map, phase, now, pos, leaving, pack, rig, found, brought, tally } = run;
  return areNumbers(run, ['rng', 't', 'timer', 'startXp'])
    && Object.hasOwn(MAPS, map)
    && Object.hasOwn(PHASES, phase) && typeof now === 'string'
    && isSpot(pos) && (run.leftFrom === null || isSpot(run.leftFrom))
    && (run.area === null || typeof run.area === 'number')
    && (leaving === null || typeof leaving === 'string')
    && ['skipped', 'kitLoad', 'stats'].every((key) => isObject(run[key]))
    && ['fight', 'doing'].every((key) => isObjectOrNull(run[key]))
    && ['containers', 'groups'].every((key) => Array.isArray(run[key]))
    && isBusyWith(run)
    && [pack, rig].every((bag) => isObject(bag) && areNumbers(bag, ['slots']) && Array.isArray(bag.stacks))
    && isObject(found) && areNumbers(found, ['cash', 'coins']) && Array.isArray(found.equipment)
    && isObject(brought) && Array.isArray(brought.pack) && Array.isArray(brought.rig)
    && isObject(tally) && areNumbers(tally, ['kills', 'xp']);
}

const isPart = (part) => isObject(part) && areNumbers(part, ['hp', 'max', 'bleed'])
  && typeof part.broken === 'boolean' && typeof part.zero === 'boolean';

/** Whether the fields the game cannot do without are there. Items inside them are not checked. */
function isState(state) {
  const { body, orders } = state;
  return areNumbers(state, ['uid', 'rng', 'at', 'cash', 'coins', 'xp', 'streak'])
    && ['seen', 'equipped', 'items'].every((key) => isObject(state[key]))
    && ['equipment', 'cells'].every((key) => Array.isArray(state[key]))
    && ['loadout', 'run', 'last'].every((key) => isObjectOrNull(state[key]))
    && (state.run === null || isRun(state.run))
    && typeof state.again === 'boolean'
    && (state.againOff === null || typeof state.againOff === 'string')
    && isObject(body) && areNumbers(body, ['food', 'water', 'painkiller', 'mend'])
    && isObject(body.parts)
    && PARTS.every((name) => isPart(body.parts[name]))
    && isObject(orders) && areNumbers(orders, ['leaveAt'])
    && Array.isArray(orders.keep?.ids) && Array.isArray(orders.keep?.types);
}

// A number too big for a double parses as Infinity.
function finite(key, value) {
  if (typeof value === 'number' && !Number.isFinite(value)) throw new RangeError(`${key} is not finite`);
  return value;
}

/** The state in a stored save, brought up to the latest version, or null if it cannot be read. */
function read(raw, migrations) {
  const latest = migrations.length + 1;
  try {
    let state = JSON.parse(raw, finite);
    const { version } = state;
    if (!Number.isInteger(version) || version < 1 || version > latest) return null;
    for (let from = version; from < latest; from++) {
      state = { ...migrations[from - 1](state), version: from + 1 };
    }
    return isState(state) ? state : null;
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
 * The saved game, or a new one seeded from `now`. `note` is null, 'new' (nothing was saved), 'bad'
 * (the save could not be read) or 'blocked' (neither can the store).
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

  const state = read(raw, migrations);
  if (state) return { state, note: null };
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
