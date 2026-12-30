// Counting magazines, cells and rounds, wherever they are.

import { GUNS } from '../../src/data/guns.js';
import { ITEMS } from '../../src/data/items.js';

const isAmmo = (id) => ['ammo', 'mag'].includes(ITEMS[id]?.type);
const sum = (list) => list.reduce((total, n) => total + n, 0);

/** Adds what is loaded in a gun by calling `add(id, n)`. */
export function addLoaded({ id, loaded }, add) {
  const { ammo } = GUNS[id];
  if (!loaded) return;
  if (ammo === 'cell') return add('cell', 1);
  if (ammo !== 'shell') add(loaded.size === ITEMS[`m_${ammo}`].rounds ? `m_${ammo}` : `m_${ammo}_x`, 1);
  add(`r_${ammo}`, loaded.rounds);
}

/** Every magazine, cell and round there is. Cells count whatever their charge. Kit guns count only if asked. */
export function census(state, { kitGuns = false } = {}) {
  const count = {};
  const add = (id, n) => { if (n) count[id] = (count[id] ?? 0) + n; };
  for (const [id, n] of Object.entries(state.items)) if (isAmmo(id)) add(id, n);
  for (const [id, rounds] of Object.entries(state.filled ?? {})) add(`r_${ITEMS[id].ammo}`, sum(rounds)); // not in version 2
  add('cell', state.cells.length);
  const worn = [state.equipped.primary, state.equipped.sidearm].filter(Boolean);
  for (const gun of [...worn, ...state.equipment].filter(({ id, kit }) => GUNS[id] && (kitGuns || !kit))) addLoaded(gun, add);
  for (const { id, n, rounds } of [...state.run?.rig.stacks ?? [], ...state.run?.rig.held ?? []]) {
    if (!isAmmo(id)) continue;
    add(id, n);
    if (rounds && id !== 'cell') add(`r_${ITEMS[id].ammo}`, sum(rounds));
  }
  for (const { id, inst } of state.run?.pack.stacks ?? []) if (GUNS[id]) addLoaded(inst, add);
  return count;
}

/** What was added from one count to another, without zeros. */
export function change(before, after) {
  const ids = new Set([...Object.keys(before), ...Object.keys(after)]);
  return Object.fromEntries([...ids].map((id) => [id, (after[id] ?? 0) - (before[id] ?? 0)]).filter(([, n]) => n));
}
