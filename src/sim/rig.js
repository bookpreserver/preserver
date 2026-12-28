// The rig: ammo, magazines and meds, and how rounds get into guns.

import B from '../data/balance.js';
import { ITEMS } from '../data/items.js';
import { GUNS } from '../data/guns.js';

/** The item types the rig holds. The backpack holds everything else. */
export const RIG_TYPES = ['ammo', 'mag', 'med'];

const ammoOf = (gun) => GUNS[gun.id].ammo;
const holds = (id, ammo) => ITEMS[id].type === 'mag' && ITEMS[id].ammo === ammo;

/** The item that is a gun's magazine of this size. Cells come in one size. */
export function magId(ammo, size) {
  if (ammo === 'cell') return 'cell';
  return size === ITEMS[`m_${ammo}`].rounds ? `m_${ammo}` : `m_${ammo}_x`;
}

/** Seconds until a cell with this many rounds left is charged. */
export const chargeTime = (rounds) => B.cellCharge * (1 - rounds / ITEMS.cell.rounds);

/** Seconds until a cell in a gun is charged. `charge` is what it has charged towards its next round. */
export const cellTimeLeft = ({ rounds, charge = 0 }) => chargeTime(rounds) - charge;

const openStack = (rig, id) => rig.stacks.find((stack) => stack.id === id && stack.n < ITEMS[id].stack);

const emptyStack = (id) => (ITEMS[id].type === 'mag' ? { id, n: 0, rounds: [] } : { id, n: 0 });

function drop(rig, stack) {
  rig.stacks.splice(rig.stacks.indexOf(stack), 1);
}

// Takes one from a stack. For a magazine, `index` says which one.
function takeOne(rig, stack, index = 0) {
  stack.n -= 1;
  stack.rounds?.splice(index, 1);
  if (!stack.n) drop(rig, stack);
}

const smallestStack = (rig, id) => rig.stacks.filter((stack) => stack.id === id).sort((a, b) => a.n - b.n)[0];

// Meds, and ammo or magazines that fit a carried gun.
function isUseful(id, guns) {
  const { type, ammo } = ITEMS[id];
  return type === 'med' || guns.some((gun) => ammoOf(gun) === ammo);
}

// The stack to give up for a useful find: the useless one with the lowest total value.
function leastUseful(rig, guns) {
  const value = ({ id, n }) => ITEMS[id].value * n;
  return rig.stacks.filter((stack) => !isUseful(stack.id, guns)).sort((a, b) => value(a) - value(b))[0];
}

// Where the next one of a find goes, or null if there is no room for it.
function roomFor(rig, id, guns) {
  const open = openStack(rig, id);
  if (open) return open;
  const stack = emptyStack(id);
  if (rig.stacks.length < rig.slots) {
    rig.stacks.push(stack);
    return stack;
  }
  const useless = isUseful(id, guns) && leastUseful(rig, guns);
  if (!useless) return null;
  rig.stacks.splice(rig.stacks.indexOf(useless), 1, stack);
  return stack;
}

/** Returns how many fitted. `rounds` lists the rounds in each magazine or cell, full if left out. */
export function addToRig(rig, id, n, guns, rounds) {
  let added = 0;
  while (added < n) {
    const stack = roomFor(rig, id, guns);
    if (!stack) break;
    stack.n += 1;
    stack.rounds?.push(rounds?.[added] ?? ITEMS[id].rounds);
    added += 1;
  }
  return added;
}

// A magazine out of a gun is always kept, even if that puts the rig a slot over.
function keepMag(rig, id, rounds) {
  let stack = openStack(rig, id);
  if (!stack) {
    stack = emptyStack(id);
    rig.stacks.push(stack);
  }
  stack.n += 1;
  stack.rounds.push(rounds);
}

function fullestSpare(rig, ammo) {
  return rig.stacks
    .filter((stack) => holds(stack.id, ammo))
    .flatMap((stack) => stack.rounds.map((rounds, index) => ({ stack, index, rounds })))
    .sort((a, b) => b.rounds - a.rounds)[0];
}

/** Puts the fullest spare in the gun, if it has more rounds than what is loaded. */
export function swapMag(rig, gun) {
  const ammo = ammoOf(gun);
  const spare = fullestSpare(rig, ammo);
  const old = gun.loaded;
  if (!spare || spare.rounds <= (old?.rounds ?? 0)) return false;
  takeOne(rig, spare.stack, spare.index);
  if (old) keepMag(rig, magId(ammo, old.size), old.rounds);
  gun.loaded = { size: ITEMS[spare.stack.id].rounds, rounds: spare.rounds };
  return true;
}

/** Whether loadShell or swapMag would leave the gun able to fire. */
export function canReload(rig, gun) {
  const { ammo, use } = GUNS[gun.id];
  const loaded = gun.loaded?.rounds ?? 0;
  if (ammo === 'shell') return loaded < gun.loaded.size && Boolean(smallestStack(rig, 'r_shell'));
  const spare = fullestSpare(rig, ammo)?.rounds ?? 0;
  return spare > loaded && spare >= use;
}

/** Moves one loose shell into a shotgun. */
export function loadShell(rig, gun) {
  const shells = smallestStack(rig, 'r_shell');
  if (ammoOf(gun) !== 'shell' || !shells || gun.loaded.rounds >= gun.loaded.size) return false;
  takeOne(rig, shells);
  gun.loaded.rounds += 1;
  return true;
}

// Every magazine that can be filled by hand, with a way to add rounds to it. Cells cannot.
function refillable(rig, gun) {
  const spares = rig.stacks
    .filter(({ id }) => ITEMS[id].type === 'mag' && ITEMS[id].ammo !== 'cell')
    .flatMap((stack) => stack.rounds.map((rounds, index) => ({
      ammo: ITEMS[stack.id].ammo,
      size: ITEMS[stack.id].rounds,
      rounds,
      fill: (count) => { stack.rounds[index] += count; },
    })));
  if (!gun?.loaded || ['cell', 'shell'].includes(ammoOf(gun))) return spares;
  const loaded = { ammo: ammoOf(gun), ...gun.loaded, fill: (count) => { gun.loaded.rounds += count; } };
  return [loaded, ...spares];
}

/** The fullest magazine that is not full and has loose rounds to fill it. */
function nextRefill(rig, gun) {
  return refillable(rig, gun)
    .filter(({ ammo, size, rounds }) => rounds < size && smallestStack(rig, `r_${ammo}`))
    .sort((a, b) => b.rounds - a.rounds)[0];
}

/** Whether refillMags would move any rounds. */
export const canRefill = (rig, gun) => Boolean(nextRefill(rig, gun));

/** Tops up the fullest magazine that is not full from loose rounds. Returns the rounds moved. */
export function refillMags(rig, gun) {
  const mag = nextRefill(rig, gun);
  if (!mag) return 0;
  let moved = 0;
  while (mag.rounds + moved < mag.size) {
    const loose = smallestStack(rig, `r_${mag.ammo}`);
    if (!loose) break;
    const count = Math.min(loose.n, mag.size - mag.rounds - moved);
    loose.n -= count;
    moved += count;
    if (!loose.n) drop(rig, loose);
  }
  mag.fill(moved);
  return moved;
}

/** Uses up one med, if there is one. */
export function useMed(rig, id) {
  const stack = smallestStack(rig, id);
  if (!stack || ITEMS[id].type !== 'med') return false;
  takeOne(rig, stack);
  return true;
}

/** Rounds of each kind in the carried guns, spare magazines and cells, and loose. */
export function countRounds(rig, guns) {
  const total = { pistol: 0, light: 0, heavy: 0, shell: 0, cell: 0 };
  for (const gun of guns) total[ammoOf(gun)] += gun.loaded?.rounds ?? 0;
  for (const { id, n, rounds } of rig.stacks) {
    const { type, ammo } = ITEMS[id];
    if (type === 'ammo') total[ammo] += n;
    if (type === 'mag') total[ammo] += rounds.reduce((sum, count) => sum + count, 0);
  }
  return total;
}

/** A tube, or the magazine in the gun, or a standard one if there is none. */
export function reloadSize(gun) {
  const { tube, ammo } = GUNS[gun.id];
  return tube ?? gun.loaded?.size ?? ITEMS[ammo === 'cell' ? 'cell' : `m_${ammo}`].rounds;
}

/** True when no carried gun has a full reload left, counting only what that gun can use. Also true with no guns. */
export function lowAmmo(rig, guns) {
  return guns.every((gun) => countRounds(rig, [gun])[ammoOf(gun)] < reloadSize(gun));
}

/** Whether home storage (item id to count) can arm the gun, or it can already fire. */
export function canLoad(gun, items) {
  const ammo = ammoOf(gun);
  if (gun.loaded?.rounds >= GUNS[gun.id].use) return true;
  if (ammo === 'cell') return items.cell > 0;
  if (ammo === 'shell') return items.r_shell > 0;
  const hasMag = Boolean(gun.loaded) || items[`m_${ammo}`] > 0 || items[`m_${ammo}_x`] > 0;
  return items[`r_${ammo}`] > 0 && hasMag;
}
