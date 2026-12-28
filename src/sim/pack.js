// The backpack: stacking loot, food and drink, and swapping up when it is full.

import { ITEMS } from '../data/items.js';

const value = ({ id, n }) => ITEMS[id].value * n;

// The keep list, plus food and drink packed in the loadout. Only swapping respects this.
function isProtected(id, { keep, loadoutIds }) {
  const { type } = ITEMS[id];
  if (keep.ids.includes(id) || keep.types.includes(type)) return true;
  return (type === 'food' || type === 'drink') && loadoutIds.includes(id);
}

// The slot to give up first: lowest rarity, then lowest total value, then earliest.
function weakestSlot(stacks, guard) {
  const rank = (a, b) => ITEMS[a.id].rarity - ITEMS[b.id].rarity || value(a) - value(b);
  return stacks.filter((stack) => !isProtected(stack.id, guard)).sort(rank)[0];
}

// Adds one item. `full` means it did not fit without a swap, whether or not it was kept.
export function addToPack(pack, id, guard) {
  const { stack: limit, rarity } = ITEMS[id];
  const open = pack.stacks.find((stack) => stack.id === id && stack.n < limit);
  if (open) {
    open.n += 1;
    return { kept: true, full: false, dropped: null };
  }
  if (pack.stacks.length < pack.slots) {
    pack.stacks.push({ id, n: 1 });
    return { kept: true, full: false, dropped: null };
  }
  const weakest = weakestSlot(pack.stacks, guard);
  if (!weakest || rarity <= ITEMS[weakest.id].rarity) return { kept: false, full: true, dropped: null };
  pack.stacks.splice(pack.stacks.indexOf(weakest), 1, { id, n: 1 });
  return { kept: true, full: true, dropped: weakest };
}

// Takes from the smallest stack first and returns how many were actually taken.
export function takeFromPack(pack, id, n = 1) {
  let taken = 0;
  while (taken < n) {
    const [smallest] = pack.stacks.filter((stack) => stack.id === id).sort((a, b) => a.n - b.n);
    if (!smallest) break;
    const count = Math.min(smallest.n, n - taken);
    smallest.n -= count;
    taken += count;
    if (!smallest.n) pack.stacks.splice(pack.stacks.indexOf(smallest), 1);
  }
  return taken;
}

export const packValue = (pack) => pack.stacks.reduce((sum, stack) => sum + value(stack), 0);
