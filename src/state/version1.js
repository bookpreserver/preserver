// Saves of version 1, from before the backpack and rig were grids. Everything at home stays as it is. A run
// cannot go on, since what is carried may not fit any more, so the runner comes home with all of it.

import { MAPS } from '../data/maps.js';
import { carriedGuns } from '../sim/equipment.js';
import { bringHome, countKitRounds } from '../sim/finish.js';
import { areNumbers, dropUnknown, hasSoundStacks, isBusyWith, isObject, isObjectOrNull, isSpot, isState } from './checks.js';

const PHASES = ['walk', 'open', 'fight', 'treat', 'refill', 'eat'];
const NEW_BONUS = { rigSlots: 'rigGrid', packSlots: 'packGrid' };

/** Whether a run is one that version 1 could go on with. */
function isRun(run) {
  const { map, phase, now, pos, leaving, pack, rig, found, brought, tally } = run;
  return areNumbers(run, ['rng', 't', 'timer', 'startXp'])
    && Object.hasOwn(MAPS, map)
    && PHASES.includes(phase) && typeof now === 'string'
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

/** The bonus of rigs and backpacks has another name now. */
function renameBonus(inst) {
  if (inst && Object.hasOwn(NEW_BONUS, inst.bonus)) inst.bonus = NEW_BONUS[inst.bonus];
}

/** Whether every number that bringHome adds up is one. */
function canCount(state) {
  const { fight, kitLoad, brought } = state.run;
  const guns = carriedGuns(state);
  return hasSoundStacks(state.run)
    && guns.every(({ loaded }) => loaded === null || areNumbers(loaded, ['size', 'rounds']))
    && (!guns.some(({ kit }) => kit) || areNumbers(kitLoad, ['size', 'rounds']))
    && [fight?.kitFired, kitLoad.fired].every((n) => n === undefined || typeof n === 'number')
    && Object.values(brought.kit ?? {}).every((n) => typeof n === 'number');
}

/** Ends the run as if the runner had got out, but without a reward for it. */
function endRun(state, now) {
  const { run } = state;
  run.rig.held = [];
  run.pack.stacks.push(...run.found.equipment.map((inst) => ({ id: inst.id, n: 1, inst })));
  dropUnknown(state);
  if (!canCount(state)) throw new Error('What the runner carries cannot be read');
  if (run.fight) countKitRounds(run);
  bringHome(state);
  state.run = null;
  state.at = now; // time at home starts here
  if (state.again) Object.assign(state, { again: false, againOff: 'The game was updated, so your runner came home.' });
}

/** Brings a version 1 save up to version 2. Throws if it cannot be read. */
export function fromVersion1(old, now) {
  if (!isState(old, isRun)) throw new Error('Not a version 1 save');
  const { equipped, equipment, last, run } = old;
  for (const inst of [...Object.values(equipped), ...equipment, ...last?.equipment ?? [], ...run?.found.equipment ?? []]) renameBonus(inst);
  if (run) endRun(old, now);
  return old;
}
