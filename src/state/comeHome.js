// Ending a run that this version cannot go on with. The runner is home with everything they carried and found.

import { GUNS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { carriedGuns } from '../sim/equipment.js';
import { bringHome, countKitRounds } from '../sim/finish.js';
import { foundEquipment } from '../sim/pack.js';
import { magId } from '../sim/rig.js';
import { areCounts, hasSoundStacks, isWhole } from './checks.js';

/** Whether what is loaded in a gun of this kind can be: a size there is, with no more rounds than that. */
function isSoundLoad({ id }, { size, rounds }) {
  const { tube, ammo } = GUNS[id];
  return size === (tube ?? ITEMS[magId(ammo, size)].rounds) && isWhole(rounds) && rounds <= size;
}

/** Whether every number that bringHome adds up is a count that can be. */
function canCount(state) {
  const { fight, kitLoad, brought, found, pack } = state.run;
  const guns = [...carriedGuns(state), ...foundEquipment(pack).filter(({ id }) => GUNS[id])];
  const kitGun = guns.find(({ kit }) => kit);
  return hasSoundStacks(state.run)
    && areCounts(found, ['cash', 'coins'])
    && guns.every((gun) => gun.loaded === null || isSoundLoad(gun, gun.loaded))
    && (!kitGun || isSoundLoad(kitGun, kitLoad))
    && [fight?.kitFired, kitLoad.fired].every((n) => n === undefined || isWhole(n))
    && Object.values(brought.kit ?? {}).every(isWhole);
}

/** Ends the run as if the runner had got out, but without a reward for it. Throws if it cannot be counted. */
export function comeHome(state, now) {
  const { run } = state;
  if (!canCount(state)) throw new Error('What the runner carries cannot be read');
  if (run.fight) countKitRounds(run);
  bringHome(state);
  if (run.usedBefore) state.healedWith = run.usedBefore; // there will be no summary to say it
  state.run = null;
  state.at = now; // time at home starts here
  state.again = false; // load says so
}
