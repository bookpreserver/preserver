// How fit the runner is: what there is to treat, and how they will be once it is.

import B from '../data/balance.js';
import { ITEMS } from '../data/items.js';
import { applyTreatment, nextTreatment, total } from './body.js';
import { packItems } from './pack.js';
import { rigStacks, useMed } from './rig.js';

const { worn: WORN } = B.run;

/** The most urgent treatment the runner has a med for, or null. */
export function dueTreatment({ run, body }) {
  const meds = {};
  for (const { id, n } of rigStacks(run.rig)) if (ITEMS[id].type === 'med') meds[id] = (meds[id] ?? 0) + n;
  return nextTreatment(body, meds);
}

/** The runner's `body` and `rig` as they will be once they have used the meds they carry. */
export function onceTreated({ run, body }) {
  const trial = { run: { rig: structuredClone(run.rig) }, body: structuredClone(body) };
  for (let treatment; (treatment = dueTreatment(trial));) {
    useMed(trial.run.rig, treatment.med);
    applyTreatment(trial.body, treatment.med, treatment.part);
  }
  return { body: trial.body, rig: trial.run.rig };
}

const isMedkit = ({ id }) => id === 'medkit';

/**
 * Whether the runner is hurt and has used up the medkits they packed. Whoever packed none is judged as at the
 * start, and turning off "head out when hurt" turns this off too.
 */
export const isWorn = ({ run, body, orders }) => orders.leaveAt > 0 && total(body) < WORN.health
  && run.brought.rig.some(isMedkit) && !rigStacks(run.rig).some(isMedkit);

/** What is in the pack that raises food or water. */
export const refillsFor = ({ pack }, meter) => packItems(pack).map(({ id }) => ITEMS[id]).filter((item) => item[meter]);

/** Whether food or water is at 0, which costs health, with nothing in the pack that raises it. */
export const isStarving = ({ run, body }) => ['food', 'water'].some((meter) => body[meter] <= 0 && !refillsFor(run, meter).length);
