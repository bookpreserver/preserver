// The lootbox: a box that opens on the latest find. It has its own place on the run screen, only ever
// shows the newest, and stays until the next one.

import { ITEMS } from '../data/items.js';
import { CONTAINERS } from '../data/maps.js';
import { definition, label, rarityName } from '../sim/equipment.js';
import { el, svg } from './dom.js';
import { money, number } from './format.js';
import { icon } from './icons.js';
import { equipmentArt } from './silhouettes.js';

const MAX_OTHERS = 3; // finds named beside the best one
const GOOD = 2; // rarity from which a find gets a bigger moment

const BOX = `
  <g class="loot-lid"><rect x="7" y="13" width="50" height="12" rx="2"/><path d="M28 17h8v5h-8z"/></g>
  <rect x="9" y="25" width="46" height="30" rx="2"/><path d="M9 33h46M27 29h10v9H27z"/>`;

const times = (n) => (n > 1 ? ` ×${n}` : '');

/** Everything in an event, best first: { art, name, rarity, kept, left }. Money has no rarity. `left` is how many did not fit. */
function findsOf({ items, equipment, cash, coins }) {
  const loot = items.map(({ id, n, kept }) => ({
    art: icon(ITEMS[id].icon), name: ITEMS[id].name + times(kept || n), rarity: ITEMS[id].rarity, kept: kept > 0, left: n - kept,
  }));
  const gear = equipment.map((inst) => ({ art: equipmentArt(inst.id), name: label(inst), rarity: inst.rarity, named: true, kept: inst.kept > 0, left: 1 - inst.kept }));
  const funds = [
    cash && { art: icon('coin'), name: `${money(cash)} cash`, kept: true },
    coins && { art: icon('ghost'), name: `${number(coins)} ghost coin${coins > 1 ? 's' : ''}`, kept: true },
  ].filter(Boolean);
  const rank = ({ kept, rarity }) => (kept ? 10 : 0) + rarity;
  return [...[...gear, ...loot].sort((a, b) => rank(b) - rank(a)), ...funds];
}

/**
 * A find's name in its rarity's colour, with the rarity in words. A gun's name already has it, and
 * so does a line that is `isTagged`.
 */
function nameOf({ name, rarity, named, kept, left }, tag, isTagged = false) {
  const isLoot = rarity !== undefined;
  const words = [isLoot && !named && !isTagged && rarityName(rarity), !kept ? 'left behind' : left > 0 && `${left} left behind`].filter(Boolean).join(', ');
  return [el(tag, { class: isLoot ? `rarity-${rarity}` : '' }, name), words && el('span', { class: 'dim' }, ` ${words}`)];
}

/** What was given up for each find: "Swapped Canned beans and Wire ×3 for Vinyl record, Fuel can for Bronze bust". */
function swapText(dropped) {
  const swaps = new Map(); // names of what was dropped, by what was kept
  for (const { id, n, inst, kept } of dropped) swaps.set(kept, [...(swaps.get(kept) ?? []), inst ? label(inst) : ITEMS[id].name + times(n)]);
  const each = [...swaps].map(([kept, names]) => {
    const last = names.pop();
    return `${names.length ? `${names.join(', ')} and ` : ''}${last} for ${(ITEMS[kept] ?? definition(kept)).name}`;
  });
  return `Swapped ${each.join(', ')}`;
}

/**
 * Shows what an 'opened' or 'looted' event found, in place of the last one. `event.dropped` lists the
 * 'dropped' events that came with it.
 */
export function showLoot(node, event) {
  const finds = findsOf(event);
  const [best, ...others] = finds;
  const isGood = best?.rarity >= GOOD && best.kept;
  const from = event.type === 'looted' ? 'Dropped by guards' : CONTAINERS[event.kind].name;
  const hidden = others.length - MAX_OTHERS;

  const card = el('div', { class: `loot-card edge-${best?.rarity ?? 0} ${isGood ? 'good' : ''} ${best ? '' : 'nothing'}` },
    el('div', { class: 'loot-box' }, el('i', { class: 'loot-rays' }), svg('0 0 64 64', BOX, 'loot-art')),
    el('div', { class: 'loot-text' },
      el('p', { class: 'loot-from' }, from, isGood && el('em', { class: `rarity-${best.rarity}` }, `${rarityName(best.rarity)} find`)),
      best ? el('p', { class: 'hero' }, best.art, el('span', {}, nameOf(best, 'b', isGood))) : el('p', { class: 'hero' }, 'Empty'),
      others.length > 0 && el('ul', { class: 'others' },
        others.slice(0, MAX_OTHERS).map((find) => el('li', {}, nameOf(find, 'span'))),
        hidden > 0 && el('li', { class: 'dim' }, `and ${hidden} more`)),
      event.dropped?.length > 0 && el('p', { class: 'swap' }, swapText(event.dropped))));
  node.replaceChildren(card);
}
