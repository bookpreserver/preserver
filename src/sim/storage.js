// Counts of items in storage, and moving rounds, magazines and cells between storage and guns.
// `home` is anything with { items, cells }: the whole state, or a copy to try things out on.

import { GUNS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { chargeTime, magId, reloadSize } from './rig.js';

export const LOCKED = 'You cannot change that during a run.';
export const refuse = (why) => ({ ok: false, why });
export const isCount = (n) => Number.isSafeInteger(n) && n > 0;

export function add(counts, id, n) {
  counts[id] = (counts[id] ?? 0) + n;
}

/** Takes up to n and returns how many there were. Nothing is ever left at zero. */
export function take(counts, id, n) {
  const taken = Math.min(n, counts[id] ?? 0);
  if (taken) counts[id] -= taken;
  if (!counts[id]) delete counts[id];
  return taken;
}

/** Puts what is in a gun that is about to go into storage: a magazine and its rounds, shells, or a cell. */
export function unloadGun(home, gun) {
  const { ammo } = GUNS[gun.id];
  const { loaded } = gun;
  if (!loaded) return;
  if (ammo === 'cell') {
    storeCell(home, loaded);
    return;
  }
  if (ammo !== 'shell') add(home.items, magId(ammo, loaded.size), 1);
  if (loaded.rounds) add(home.items, `r_${ammo}`, loaded.rounds);
}

/** A used cell goes on charge, keeping any charging it did in the gun. */
function storeCell(home, { rounds, size, charge = 0 }) {
  if (rounds < size) home.cells.push(chargeTime(rounds) - charge);
  else add(home.items, 'cell', 1);
}

/** Loads a gun as full as storage allows. Returns what it is short of, as item counts. */
export function loadGun(home, gun) {
  const { ammo } = GUNS[gun.id];
  if (ammo === 'cell') return loadCell(home, gun);

  if (!gun.loaded) {
    const mag = [`m_${ammo}_x`, `m_${ammo}`].find((id) => take(home.items, id, 1));
    if (!mag) return { [`m_${ammo}`]: 1 };
    gun.loaded = { size: ITEMS[mag].rounds, rounds: 0 };
  }
  const { size, rounds } = gun.loaded;
  gun.loaded.rounds += take(home.items, `r_${ammo}`, size - rounds);
  const short = size - gun.loaded.rounds;
  return short ? { [`r_${ammo}`]: short } : {};
}

function loadCell(home, gun) {
  const size = reloadSize(gun);
  if (gun.loaded?.rounds === size) return {};
  if (!take(home.items, 'cell', 1)) return { cell: 1 };
  if (gun.loaded) storeCell(home, gun.loaded);
  gun.loaded = { size, rounds: size };
  return {};
}

/** Empties a slot into storage. Kit items disappear, with what is loaded in them. */
export function stow(state, slot) {
  const inst = state.equipped[slot];
  if (inst && !inst.kit) state.equipment.push(inst);
  state.equipped[slot] = null;
}
