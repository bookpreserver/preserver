// What a save has to have before the game can use it, and taking out what this version does not know.

import { PARTS } from '../data/balance.js';
import { GEAR } from '../data/gear.js';
import { GUNS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { MAPS } from '../data/maps.js';
import { isValid } from '../sim/grid.js';
import { rigStacks } from '../sim/rig.js';
import { gunToRefill, PHASES } from '../sim/run.js';
import { isCount } from '../sim/storage.js';

export const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
export const isObjectOrNull = (value) => value === null || isObject(value);
export const isSpot = (value) => Array.isArray(value) && value.length === 2 && value.every((n) => typeof n === 'number');
export const areNumbers = (object, keys) => keys.every((key) => typeof object[key] === 'number');

const hasId = (list, wanted) => list.some(({ id }) => id === wanted);
const isItem = (id) => Object.hasOwn(ITEMS, id);

/** Whether a run has what the runner is busy with: the container, the guards, the med or the meal. */
export function isBusyWith({ phase, target, fight, doing, containers, groups }) {
  if (target !== null && target !== 'exit' && !hasId(containers, target)) return false;
  if (phase === 'open') return hasId(containers, target);
  if (phase === 'fight') return fight !== null && hasId(groups, fight.group);
  if (phase === 'treat') return doing !== null && isItem(doing.med);
  if (phase === 'eat') return doing !== null && isItem(doing.id);
  return true;
}

// The largest bag is far smaller. Anything huge would take forever to look through.
const isSide = (n) => Number.isInteger(n) && n > 0 && n <= 16;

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
    && [pack, rig].every((bag) => isObject(bag) && [bag.w, bag.h].every(isSide) && Array.isArray(bag.stacks))
    && Array.isArray(rig.held)
    && isObject(found) && areNumbers(found, ['cash', 'coins'])
    && isObject(brought) && Array.isArray(brought.pack) && Array.isArray(brought.rig)
    && isObject(tally) && areNumbers(tally, ['kills', 'xp']);
}

const isPart = (part) => isObject(part) && areNumbers(part, ['hp', 'max', 'bleed'])
  && typeof part.broken === 'boolean' && typeof part.zero === 'boolean';

/** Whether the fields the game cannot do without are there. Items inside them are not checked. */
export function isState(state, isRunOk = isRun) {
  const { body, orders } = state;
  return areNumbers(state, ['uid', 'rng', 'at', 'cash', 'coins', 'xp', 'streak'])
    && ['seen', 'equipped', 'items'].every((key) => isObject(state[key]))
    && ['equipment', 'cells'].every((key) => Array.isArray(state[key]))
    && ['loadout', 'run', 'last'].every((key) => isObjectOrNull(state[key]))
    && (state.run === null || isRunOk(state.run))
    && typeof state.again === 'boolean'
    && (state.againOff === null || typeof state.againOff === 'string')
    && isObject(body) && areNumbers(body, ['food', 'water', 'painkiller', 'mend'])
    && isObject(body.parts)
    && PARTS.every((name) => isPart(body.parts[name]))
    && isObject(orders) && areNumbers(orders, ['leaveAt'])
    && Array.isArray(orders.keep?.ids) && Array.isArray(orders.keep?.types);
}

// --- What this version does not know ---

const isEquipment = (id) => Object.hasOwn(GUNS, id) || Object.hasOwn(GEAR, id);

function dropKeys(object, isWanted) {
  for (const [key, value] of Object.entries(object ?? {})) if (!isWanted(key, value)) delete object[key];
}

function dropFrom(list, isWanted) {
  for (let i = (list ?? []).length - 1; i >= 0; i--) if (!isWanted(list[i])) list.splice(i, 1);
}

/** Takes out every item, gun and piece of gear with an unknown id, which the screens cannot show. */
export function dropUnknown({ items, seen, equipped, equipment, loadout, orders, last, run }) {
  const isInst = ({ id }) => isEquipment(id);
  const isStack = ({ id, inst }) => (inst ? inst.id === id && isInst(inst) : isItem(id));
  for (const counts of [items, seen, last?.items, run?.brought.kit]) dropKeys(counts, isItem);
  const stacks = [loadout?.rig, loadout?.pack, run?.pack.stacks, run?.rig.stacks, run?.rig.held, run?.brought.pack, run?.brought.rig];
  for (const list of stacks) dropFrom(list, isStack);
  for (const list of [equipment, last?.equipment, last?.lost]) dropFrom(list, isInst);
  dropFrom(orders.keep.ids, isItem);
  dropKeys(loadout?.gear, (slot, gear) => isInst(gear));
  for (const [slot, inst] of Object.entries(equipped)) if (inst && !isInst(inst)) equipped[slot] = null;
}

/** Whether every stack of a run says how many it holds, and each magazine and cell how many rounds are in it. */
export function hasSoundStacks({ pack, rig }) {
  return [...pack.stacks, ...rigStacks(rig)].every(({ id, n, inst, rounds }) => (
    isCount(n) && (inst || ITEMS[id].type !== 'mag' || (rounds.length === n && rounds.every((count) => typeof count === 'number')))
  ));
}

/** Whether what is carried on a run, if there is one, is sound and lies in its bags without overlapping. */
export const hasSoundBags = ({ run }) => !run || (hasSoundStacks(run) && isValid(run.pack) && isValid(run.rig));

/** Whether the run can go on with the guns and rounds that are left: the gun in hand, or something to refill. */
export function canGoOn(state) {
  const { run, equipped } = state;
  if (run?.phase === 'fight') return [null, 'fists'].includes(run.fight.runner.active) || Boolean(equipped[run.fight.runner.active]);
  return run?.phase !== 'refill' || Boolean(gunToRefill(state));
}
