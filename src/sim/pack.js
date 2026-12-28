// The backpack: a grid of loot, food, drink, and the guns and gear found on the way. When something doesn't
// fit, less rare things are dropped for it. A found gun or piece of gear is a stack of one with its `inst`.

import { ITEMS } from '../data/items.js';
import { sellPrice } from './equipment.js';
import { leastToDrop, place } from './grid.js';

export const rarityOf = ({ id, inst }) => (inst ?? ITEMS[id]).rarity;

/** What a whole stack is worth. A gun or piece of gear counts at what it sells for. */
export const valueOf = ({ id, n, inst }) => (inst ? sellPrice(inst) : ITEMS[id].value * n);

// The keep list, plus food and drink packed in the loadout. Only swapping respects this.
function isProtected({ id, inst }, { keep, loadoutIds }) {
  if (inst) return false;
  const { type } = ITEMS[id];
  if (keep.ids.includes(id) || keep.types.includes(type)) return true;
  return (type === 'food' || type === 'drink') && loadoutIds.includes(id);
}

/** What to drop for a stack that doesn't fit, or null if it has to stay behind. */
function toDropFor(pack, find, guard) {
  const lesser = pack.stacks.filter((stack) => rarityOf(stack) < rarityOf(find) && !isProtected(stack, guard));
  return leastToDrop(pack, find.id, lesser.map((stack) => ({ stack, rank: rarityOf(stack), value: valueOf(stack) })));
}

/**
 * Adds a stack: onto open stacks of the same item, then on free squares, then in place of less rare things.
 * Returns how many were `kept` and `left` behind, and the stacks `dropped` for them.
 */
export function addToPack(pack, { id, n, inst }, guard) {
  const limit = inst ? 1 : ITEMS[id].stack;
  const dropped = [];
  let left = n;
  for (const open of inst ? [] : pack.stacks.filter((stack) => stack.id === id)) {
    const more = Math.min(left, limit - open.n);
    open.n += more;
    left -= more;
  }
  while (left) {
    const stack = { id, n: Math.min(left, limit), ...(inst && { inst }) };
    if (!place(pack, stack)) {
      const lesser = toDropFor(pack, stack, guard);
      if (!lesser) break;
      pack.stacks = pack.stacks.filter((other) => !lesser.includes(other));
      dropped.push(...lesser);
      place(pack, stack);
    }
    left -= stack.n;
  }
  return { kept: n - left, left, dropped };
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

/** The guns and gear found, out of everything in the pack. */
export const foundEquipment = (pack) => pack.stacks.flatMap(({ inst }) => inst ?? []);

/** The items in the pack, without guns and gear. */
export const packItems = (pack) => pack.stacks.filter(({ inst }) => !inst);

export const packValue = (pack) => pack.stacks.reduce((sum, stack) => sum + valueOf(stack), 0);
