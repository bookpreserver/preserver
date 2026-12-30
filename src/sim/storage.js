// Counts of items in storage, and moving rounds, magazines and cells between storage and guns.
// `home` is anything with { items, filled, cells } and, for the worn guns, { equipped, loadout }: the whole state, or a
// copy to try things out on.

import { GUNS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { carriedGuns } from './equipment.js';
import { cellTimeLeft, magId, reloadSize } from './rig.js';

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

// --- Magazines ---
// items[id] counts all magazines of a kind, and filled[id] lists the rounds in those that hold any, fullest first.

/** The magazines that rounds are loaded into by hand. Cells only charge. */
export const MAG_IDS = Object.keys(ITEMS).filter((id) => ITEMS[id].type === 'mag' && ITEMS[id].ammo !== 'cell');

const sum = (list) => list.reduce((total, n) => total + n, 0);

function setFilled(home, id, list) {
  const some = list.filter((rounds) => rounds > 0).sort((a, b) => b - a);
  if (some.length) home.filled[id] = some;
  else delete home.filled[id];
}

/** Puts a magazine in storage with the rounds in it. */
export function storeMag(home, id, rounds) {
  add(home.items, id, 1);
  setFilled(home, id, [...home.filled[id] ?? [], rounds]);
}

/** Takes up to n magazines, the fullest first, and returns the rounds in each. */
export function takeMags(home, id, n) {
  const taken = take(home.items, id, n);
  const list = home.filled[id] ?? [];
  setFilled(home, id, list.slice(taken));
  return Array.from({ length: taken }, (_, i) => list[i] ?? 0);
}

/** Takes up to n magazines away, the emptiest first, and leaves their rounds as loose ones. */
export function sellMags(home, id, n) {
  take(home.items, id, n);
  const list = home.filled[id] ?? [];
  const left = home.items[id] ?? 0;
  const loose = sum(list.slice(left));
  setFilled(home, id, list.slice(0, left));
  if (loose) add(home.items, `r_${ITEMS[id].ammo}`, loose);
}

/** The rounds in all stored magazines for this ammo. */
export const roundsInMags = ({ filled }, ammo) => (
  sum(MAG_IDS.filter((id) => ITEMS[id].ammo === ammo).flatMap((id) => filled[id] ?? [])));

/** All rounds of this ammo in storage, loose and in magazines. */
export const roundsStored = (home, ammo) => (home.items[`r_${ammo}`] ?? 0) + roundsInMags(home, ammo);

/** Takes up to n rounds out of storage: loose ones first, then out of the emptiest magazines. Returns how many. */
export function takeRounds(home, ammo, n) {
  let left = n - take(home.items, `r_${ammo}`, n);
  for (const id of MAG_IDS.filter((other) => ITEMS[other].ammo === ammo)) {
    const list = [...home.filled[id] ?? []];
    for (let i = list.length - 1; i >= 0 && left; i--) {
      const count = Math.min(left, list[i]);
      list[i] -= count;
      left -= count;
    }
    setFilled(home, id, list);
  }
  return n - left;
}

// --- Guns ---

/** Puts what is in a gun that is about to go into storage: a magazine as full as it is, shells, or a cell. */
export function unloadGun(home, gun) {
  const { ammo } = GUNS[gun.id];
  const { loaded } = gun;
  if (!loaded) return;
  if (ammo === 'cell') storeCell(home, loaded);
  else if (ammo !== 'shell') storeMag(home, magId(ammo, loaded.size), loaded.rounds);
  else if (loaded.rounds) add(home.items, 'r_shell', loaded.rounds);
}

/** A used cell goes on charge, keeping any charging it did in the gun. */
function storeCell(home, cell) {
  if (cell.rounds < cell.size) home.cells.push(cellTimeLeft(cell));
  else add(home.items, 'cell', 1);
}

/** How many of an item the saved loadout packs in the rig. */
const packs = ({ loadout }, id) => loadout?.rig.find((entry) => entry.id === id)?.n ?? 0;

/**
 * Swaps the magazine in a gun for a stored one with more rounds, if that can also be filled as far with the loose
 * rounds. One of another size only if the saved loadout doesn't pack it and it needs fewer rounds to be full, so
 * that nothing gets short by it. A gun without a magazine takes any. Returns whether it did.
 */
function swapStored(home, gun) {
  const { ammo } = GUNS[gun.id];
  const loose = home.items[`r_${ammo}`] ?? 0;
  const reach = ({ size, rounds }) => Math.min(size, rounds + loose);
  const now = gun.loaded ?? { size: 0, rounds: -1 };
  const [best] = [`m_${ammo}_x`, `m_${ammo}`]
    .filter((id) => home.items[id])
    .map((id) => ({ id, size: ITEMS[id].rounds, rounds: home.filled[id]?.[0] ?? 0 }))
    .filter((mag) => mag.rounds > now.rounds && reach(mag) >= reach(now)
      && (!gun.loaded || mag.size === now.size
        || (home.items[mag.id] > packs(home, mag.id) && mag.size - mag.rounds < now.size - now.rounds)))
    .sort((a, b) => reach(b) - reach(a) || b.rounds - a.rounds);
  if (!best) return false;
  takeMags(home, best.id, 1);
  if (gun.loaded) unloadGun(home, gun);
  gun.loaded = { size: best.size, rounds: best.rounds };
  return true;
}

/** The worn guns that are loaded from storage. What is in a kit gun disappears with it, so that is never one. */
export const ownGuns = (home) => carriedGuns(home).filter(({ kit }) => !kit);

/** Gives the worn guns the best magazines there are, primary first. Returns whether that changed anything. */
export function swapMags(home) {
  let changed = false;
  for (const gun of ownGuns(home)) {
    const { ammo } = GUNS[gun.id];
    if (ammo !== 'cell' && ammo !== 'shell' && swapStored(home, gun)) changed = true;
  }
  return changed;
}

/** Gives a gun a charged cell, or loads it by hand as full as storage allows. Returns what it is short of, as item counts. */
export function loadGun(home, gun) {
  const { ammo } = GUNS[gun.id];
  if (ammo === 'cell') return loadCell(home, gun);
  if (ammo !== 'shell') swapStored(home, gun);
  if (!gun.loaded) return { [`m_${ammo}`]: 1 };
  const { size, rounds } = gun.loaded;
  gun.loaded.rounds += take(home.items, `r_${ammo}`, size - rounds);
  const short = size - gun.loaded.rounds;
  return short ? { [`r_${ammo}`]: short } : {};
}

/** Loads the worn guns at once, primary first. Returns what they are short of, as item counts. */
export function loadGuns(home) {
  const missing = {};
  for (const gun of ownGuns(home)) {
    for (const [id, n] of Object.entries(loadGun(home, gun))) add(missing, id, n);
  }
  return missing;
}

/** Readies the worn guns with what takes no time: the best magazines and charged cells. */
export function armGuns(home) {
  swapMags(home);
  for (const gun of ownGuns(home)) if (GUNS[gun.id].ammo === 'cell') loadCell(home, gun);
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
