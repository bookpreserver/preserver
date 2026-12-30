// What the runner takes along: the free kit's supplies, the saved loadout, or a choice from what there is, and how
// a list of supplies fits in a bag.

import B from '../data/balance.js';
import { GUNS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { carriedGuns, runnerStats } from './equipment.js';
import { canPlace, place } from './grid.js';
import { canLoad } from './rig.js';
import { add, loadGuns, take, takeMags } from './storage.js';

/** A copy of what is at home to try things out on. */
export const draftOf = ({ equipped, items, filled, cells, loadout }) => (
  { ...structuredClone({ equipped, items, filled, cells }), loadout });

export const asList = (counts) => Object.entries(counts).map(([id, n]) => ({ id, n }));

/** The kit gun is topped up and supplied for free, but only while no other worn gun can be loaded. */
export function isKitRun(home) {
  const guns = carriedGuns(home);
  return guns.some(({ kit }) => kit) && !guns.some((gun) => !gun.kit && canLoad(gun, home));
}

/** Stacks as large as they can be. */
export function inStacks(id, n) {
  const { stack: limit } = ITEMS[id];
  return Array.from({ length: Math.ceil(n / limit) }, (_, i) => ({ id, n: Math.min(limit, n - i * limit) }));
}

const isMag = ({ id }) => ITEMS[id].type === 'mag';

/**
 * Packs a list of { id, n } into a grid of [width, height]: `stacks` with their places, and in `noRoom` what
 * doesn't fit. Magazines go first, and the rest in the order of the list. `supply` makes the stacks of what fits;
 * it may give fewer than it is asked for.
 */
export function packPlan(list, [w, h], supply = inStacks) {
  const bag = { w, h, stacks: [] };
  const noRoom = [];
  for (const { id, n } of [...list].sort((a, b) => isMag(b) - isMag(a))) {
    const { stack: limit } = ITEMS[id];
    let fits = 0;
    while (fits < n && canPlace(bag, Array(fits / limit + 1).fill(id))) fits += limit;
    fits = Math.min(fits, n);
    if (fits < n) noRoom.push({ id, n: n - fits });
    for (const stack of supply(id, fits)) place(bag, stack);
  }
  return { stacks: bag.stacks, noRoom };
}

/** The list cut to what fits in the grid. */
export function trim(list, grid) {
  const counts = {};
  for (const { id, n } of packPlan(list, grid).stacks) add(counts, id, n);
  return asList(counts);
}

/** What to pack with no saved loadout, as { rig, pack } lists of { id, n }. Never more than there is. */
export function defaultLoadout(state) {
  const home = draftOf(state);
  loadGuns(home);
  return chooseSupplies(home);
}

/** The saved loadout, or the default one. */
export const loadoutOf = (state) => state.loadout ?? defaultLoadout(state);

/** The kind of magazine or cell for this ammo that will hold the most, or undefined. Takes one, and the rounds to fill it. */
function takeSpare(home, ammo) {
  const { items, filled } = home;
  const loose = items[`r_${ammo}`] ?? 0;
  const willHold = (id) => (ammo === 'cell' ? ITEMS[id].rounds : Math.min(ITEMS[id].rounds, (filled[id]?.[0] ?? 0) + loose));
  const kinds = ammo === 'cell' ? ['cell'] : [`m_${ammo}_x`, `m_${ammo}`];
  const [best] = kinds.filter((id) => items[id] && willHold(id)).sort((a, b) => willHold(b) - willHold(a));
  if (!best) return undefined;
  const holds = willHold(best);
  const [rounds] = takeMags(home, best, 1);
  if (ammo !== 'cell') take(items, `r_${ammo}`, holds - rounds);
  return best;
}

/** Picks from what is left after loading the guns, and takes the magazines out. */
function chooseSupplies(home) {
  const { spareMags, roundStacks, meds } = B.defaultLoadout;
  const { equipped, items } = home;
  const { rigGrid, packGrid } = runnerStats(equipped);
  const kinds = carriedGuns(home).map(({ id }) => GUNS[id].ammo);
  const rig = {};

  for (const ammo of kinds) {
    for (let i = 0; i < spareMags; i++) {
      const id = takeSpare(home, ammo);
      if (id) add(rig, id, 1);
    }
  }
  for (const id of new Set(kinds.map((ammo) => `r_${ammo}`))) {
    if (items[id]) rig[id] = Math.min(items[id], ITEMS[id].stack * roundStacks);
  }
  for (const id of meds) if (items[id]) rig[id] = 1;

  const cheapest = (type) => Object.keys(items)
    .filter((id) => ITEMS[id].type === type).sort((a, b) => ITEMS[a].value - ITEMS[b].value).slice(0, 1);
  const pack = [...cheapest('drink'), ...cheapest('food')].map((id) => ({ id, n: 1 }));
  return { rig: trim(asList(rig), rigGrid), pack: trim(pack, packGrid) };
}
