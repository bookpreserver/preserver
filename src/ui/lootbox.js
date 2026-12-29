// The line under the grids that names the latest find, and what was dropped for it. It stays until the next.

import { ITEMS } from '../data/items.js';
import { definition, label, rarityName } from '../sim/equipment.js';
import { el } from './dom.js';
import { money, number } from './format.js';
import { isGood } from './gridView.js';

const times = (n) => (n > 1 ? ` ×${n}` : '');

/** What an event found, as { name, rarity, named, kept, left }. Money has no rarity. `left` is how many did not fit. */
function findsOf({ type, id, n, inst, rarity, kept, left, cash, coins }) {
  if (type === 'identified') {
    return [{ name: inst ? label(inst) : ITEMS[id].name + times(kept || n), rarity, named: Boolean(inst), kept: kept > 0, left }];
  }
  return [
    cash && { name: `${money(cash)} cash`, kept: true },
    coins && { name: `${number(coins)} ghost coin${coins > 1 ? 's' : ''}`, kept: true },
  ].filter(Boolean);
}

/** A find's name in its rarity's colour, with the rarity in words. A gun's name already has it. */
function nameOf({ name, rarity, named, kept, left }) {
  const isLoot = rarity !== undefined;
  const words = [isLoot && !named && rarityName(rarity), !kept ? 'left behind' : left > 0 && `${left} left behind`].filter(Boolean).join(', ');
  return el('span', {}, el('b', { class: isLoot ? `rarity-${rarity}` : '' }, name), words && ` ${words}`);
}

/** What was given up for a find: "Swapped Canned beans and Wire ×3 for Vinyl record". */
function swapText({ id: kept, dropped }) {
  const names = dropped.map(({ id, n, inst }) => (inst ? label(inst) : ITEMS[id].name + times(n)));
  const last = names.pop();
  return `Swapped ${names.length ? `${names.join(', ')} and ` : ''}${last} for ${(ITEMS[kept] ?? definition(kept)).name}`;
}

/** Shows what an 'opened', 'looted' or 'identified' event found, in place of the last one. `from` says where. */
export function showLoot(node, event, from) {
  const finds = findsOf(event);
  const [best] = finds;
  node.replaceChildren(el('div', { class: `loot-card edge-${best?.rarity ?? 0} ${isGood(best?.rarity) ? 'good' : ''}` },
    el('p', { class: 'hero' },
      el('span', { class: 'loot-from' }, `${from}:`), ' ',
      finds.length ? finds.flatMap((find, i) => [i > 0 && ' and ', nameOf(find)]) : 'Empty'),
    event.dropped?.length > 0 && el('p', { class: 'swap' }, swapText(event))));
}
