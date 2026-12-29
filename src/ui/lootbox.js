// The line under the grids that names a find, and what was dropped for it.

import { ITEMS } from '../data/items.js';
import { label, rarityName } from '../sim/equipment.js';
import { el } from './dom.js';
import { money, number } from './format.js';
import { isGood } from './gridView.js';

const LONGEST = 42; // characters of the names of two things dropped for a find, or only one is named

const times = (n) => (n > 1 ? ` ×${n}` : '');

/**
 * What an event found, as { name, rarity, named, kept, left }. Money has no rarity, and `short` is its name on the
 * map. `left` is how many did not fit.
 */
export function findsOf({ type, id, n, inst, rarity, kept, left, cash, coins }) {
  if (type === 'identified') {
    return [{ name: inst ? label(inst) : ITEMS[id].name + times(kept || n), rarity, named: Boolean(inst), kept: kept > 0, left }];
  }
  const ghosts = `${number(coins)} ghost coin${coins > 1 ? 's' : ''}`;
  return [
    cash && { name: `${money(cash)} cash`, short: `+${money(cash)}`, kept: true },
    coins && { name: ghosts, short: `+${ghosts}`, kept: true },
  ].filter(Boolean);
}

/** A find's name in its rarity's colour, with the rarity in words. A gun's name already has it. */
function nameOf({ name, rarity, named, kept, left }) {
  const isLoot = rarity !== undefined;
  const words = [isLoot && !named && rarityName(rarity), left > 0 && `${kept ? `${left} ` : ''}left behind, no room`].filter(Boolean);
  return el('span', {}, el('b', { class: isLoot ? `rarity-${rarity}` : '' }, name), words.map((word) => `, ${word}`));
}

/** What was given up for the find above it: "Swapped Canned beans, Wire ×3 and 1 more for it". */
function swapText({ dropped }) {
  let names = dropped.slice(0, 2).map(({ id, n, inst }) => (inst ? label(inst) : ITEMS[id].name + times(n)));
  if (names.join('').length > LONGEST) names = names.slice(0, 1);
  const more = dropped.length - names.length;
  const all = more ? `${names.join(', ')} and ${more} more` : names.join(' and ');
  return `Swapped ${all} for it`;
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
