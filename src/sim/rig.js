// The rig: a grid of ammo, magazines and meds, and how rounds get into guns. Magazines out of a gun that
// had no room are `held`, without a place, and count like the rest until there is room for them.

import B from '../data/balance.js';
import { ITEMS } from '../data/items.js';
import { GUNS } from '../data/guns.js';
import { leastToDrop, place } from './grid.js';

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

/** Everything in the rig, with the magazines that are held. */
export const rigStacks = ({ stacks, held }) => [...stacks, ...held];

const openStack = (rig, id) => rig.stacks.find((stack) => stack.id === id && stack.n < ITEMS[id].stack);

const emptyStack = (id) => (ITEMS[id].type === 'mag' ? { id, n: 0, rounds: [] } : { id, n: 0 });

function drop(rig, stack) {
  const list = rig.held.includes(stack) ? rig.held : rig.stacks;
  list.splice(list.indexOf(stack), 1);
}

// Takes one from a stack. For a magazine, `index` says which one.
function takeOne(rig, stack, index = 0) {
  stack.n -= 1;
  stack.rounds?.splice(index, 1);
  if (!stack.n) drop(rig, stack);
}

const smallestStack = (rig, id) => rigStacks(rig).filter((stack) => stack.id === id).sort((a, b) => a.n - b.n)[0];

// Meds, and ammo or magazines that fit a carried gun.
function isUseful(id, guns) {
  const { type, ammo } = ITEMS[id];
  return type === 'med' || guns.some((gun) => ammoOf(gun) === ammo);
}

// The useless stacks to give up for a useful find: as few as make room, with the lowest total value.
function toDropFor(rig, id, guns) {
  const useless = rig.stacks.filter((stack) => !isUseful(stack.id, guns));
  return leastToDrop(rig, id, useless.map((stack) => ({ stack, rank: 0, value: ITEMS[stack.id].value * stack.n })));
}

// Where the next one of a find goes, or null if there is no room for it.
function roomFor(rig, id, guns) {
  const open = openStack(rig, id);
  if (open) return open;
  const stack = emptyStack(id);
  if (place(rig, stack)) return stack;
  const useless = isUseful(id, guns) && toDropFor(rig, id, guns);
  if (!useless) return null;
  for (const other of useless) drop(rig, other);
  place(rig, stack);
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
  putHeldAway(rig);
  return added;
}

// A magazine out of a gun is always kept: held if the rig has no room for it.
function keepMag(rig, id, rounds) {
  let stack = openStack(rig, id);
  if (!stack) {
    stack = emptyStack(id);
    if (!place(rig, stack)) rig.held.push(stack);
  }
  stack.n += 1;
  stack.rounds.push(rounds);
}

// For whenever something may have left the rig.
function putHeldAway(rig) {
  if (!rig.held.length) return;
  const held = rig.held.splice(0);
  for (const { id, rounds } of held) for (const count of rounds) keepMag(rig, id, count);
}

function fullestSpare(rig, ammo) {
  return rigStacks(rig)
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
  putHeldAway(rig);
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

/** The first of these guns that has a fuller magazine or cell in the rig, one it can fire with, or undefined. */
export const nextSwap = (rig, guns) => guns.find((gun) => ammoOf(gun) !== 'shell' && canReload(rig, gun));

/** Moves one loose shell into a shotgun. */
export function loadShell(rig, gun) {
  const shells = smallestStack(rig, 'r_shell');
  if (ammoOf(gun) !== 'shell' || !shells || gun.loaded.rounds >= gun.loaded.size) return false;
  takeOne(rig, shells);
  putHeldAway(rig);
  gun.loaded.rounds += 1;
  return true;
}

// A gun's tube, or every magazine for it, the one inside first. Cells cannot be filled by hand.
function refillable(rig, gun) {
  const ammo = ammoOf(gun);
  if (ammo === 'cell') return [];
  const spares = rigStacks(rig).filter(({ id }) => holds(id, ammo)).flatMap((stack) => stack.rounds.map((rounds, index) => (
    { ammo, size: ITEMS[stack.id].rounds, rounds, load: () => { stack.rounds[index] += 1; } }
  )));
  return gun.loaded ? [{ ammo, ...gun.loaded, load: () => { gun.loaded.rounds += 1; } }, ...spares] : spares;
}

/**
 * Where the next loose round goes between fights, or undefined: for the first gun with something to load, its tube,
 * or the fullest of its magazines that is not full. As { ammo, size, rounds, load }.
 */
export function nextRefill(rig, guns) {
  for (const gun of guns) {
    const [mag] = refillable(rig, gun)
      .filter(({ ammo, size, rounds }) => rounds < size && smallestStack(rig, `r_${ammo}`))
      .sort((a, b) => b.rounds - a.rounds);
    if (mag) return mag;
  }
  return undefined;
}

/** Loads that one round. Returns { ammo, rounds, size } of what it went into, or null. */
export function loadRound(rig, guns) {
  const mag = nextRefill(rig, guns);
  if (!mag) return null;
  const { ammo, size, rounds } = mag;
  takeOne(rig, smallestStack(rig, `r_${ammo}`));
  mag.load();
  putHeldAway(rig);
  return { ammo, rounds: rounds + 1, size };
}

/** Uses up one med, if there is one. */
export function useMed(rig, id) {
  const stack = smallestStack(rig, id);
  if (!stack || ITEMS[id].type !== 'med') return false;
  takeOne(rig, stack);
  putHeldAway(rig);
  return true;
}

/** Rounds of each kind in the carried guns, spare magazines and cells, and loose. */
export function countRounds(rig, guns) {
  const total = { pistol: 0, light: 0, heavy: 0, shell: 0, cell: 0 };
  for (const gun of guns) total[ammoOf(gun)] += gun.loaded?.rounds ?? 0;
  for (const { id, n, rounds } of rigStacks(rig)) {
    const { type, ammo } = ITEMS[id];
    if (type === 'ammo') total[ammo] += n;
    if (type === 'mag') total[ammo] += rounds.reduce((sum, count) => sum + count, 0);
  }
  return total;
}

/**
 * The rounds of one kind that the carried guns can come to fire: those in them and in spare magazines and cells, and as
 * many loose ones as there is still room for in there.
 */
export function usableRounds(rig, guns, ammo) {
  const spares = rigStacks(rig).filter(({ id }) => holds(id, ammo))
    .flatMap(({ id, rounds }) => rounds.map((count) => ({ size: ITEMS[id].rounds, rounds: count })));
  const loads = [...guns.filter((gun) => ammoOf(gun) === ammo).flatMap(({ loaded }) => loaded ?? []), ...spares];
  const loose = rigStacks(rig).filter(({ id }) => id === `r_${ammo}`).reduce((sum, { n }) => sum + n, 0);
  const [inside, space] = [loads.reduce((sum, { rounds }) => sum + rounds, 0), loads.reduce((sum, { size, rounds }) => sum + size - rounds, 0)];
  return inside + Math.min(loose, space);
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

/** Whether this share of a full load is in the gun, or in a spare magazine for it, and enough for a shot. */
export function hasShare(rig, gun, share) {
  const most = Math.max(gun.loaded?.rounds ?? 0, fullestSpare(rig, ammoOf(gun))?.rounds ?? 0);
  return most >= Math.max(GUNS[gun.id].use, share * reloadSize(gun));
}

/** Whether home storage, { items, filled }, can arm the gun, or it can already fire. */
export function canLoad(gun, { items, filled }) {
  const ammo = ammoOf(gun);
  if (gun.loaded?.rounds >= GUNS[gun.id].use) return true;
  if (ammo === 'cell') return items.cell > 0;
  if (ammo === 'shell') return items.r_shell > 0;
  const mags = [`m_${ammo}`, `m_${ammo}_x`];
  if (mags.some((id) => filled[id])) return true;
  return items[`r_${ammo}`] > 0 && (Boolean(gun.loaded) || mags.some((id) => items[id] > 0));
}
