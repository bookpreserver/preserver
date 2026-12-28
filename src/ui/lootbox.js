// The lootbox: a box that opens on the latest find. It has its own place on the run screen, only ever
// shows the newest, and stays until the next one.

import { ITEMS } from '../data/items.js';
import { definition, label, rarityName } from '../sim/equipment.js';
import { el, svg } from './dom.js';
import { money, number } from './format.js';
import { icon } from './icons.js';
import { equipmentArt } from './silhouettes.js';

const GOOD = 2; // rarity from which a find gets a bigger moment

const BOX = `
  <g class="loot-lid"><rect x="7" y="13" width="50" height="12" rx="2"/><path d="M28 17h8v5h-8z"/></g>
  <rect x="9" y="25" width="46" height="30" rx="2"/><path d="M9 33h46M27 29h10v9H27z"/>`;

const times = (n) => (n > 1 ? ` ×${n}` : '');

/** What an event found, as { art, name, rarity, kept, left }. Money has no rarity. `left` is how many did not fit. */
function findsOf({ type, id, n, inst, rarity, kept, left, cash, coins }) {
  if (type === 'identified') {
    const art = inst ? equipmentArt(id) : icon(ITEMS[id].icon);
    return [{ art, name: inst ? label(inst) : ITEMS[id].name + times(kept || n), rarity, named: Boolean(inst), kept: kept > 0, left }];
  }
  return [
    cash && { art: icon('coin'), name: `${money(cash)} cash`, kept: true },
    coins && { art: icon('ghost'), name: `${number(coins)} ghost coin${coins > 1 ? 's' : ''}`, kept: true },
  ].filter(Boolean);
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

/** What was given up for a find: "Swapped Canned beans and Wire ×3 for Vinyl record". */
function swapText({ id: kept, dropped }) {
  const names = dropped.map(({ id, n, inst }) => (inst ? label(inst) : ITEMS[id].name + times(n)));
  const last = names.pop();
  return `Swapped ${names.length ? `${names.join(', ')} and ` : ''}${last} for ${(ITEMS[kept] ?? definition(kept)).name}`;
}

/** Shows what an 'opened', 'looted' or 'identified' event found, in place of the last one. `from` says where. */
export function showLoot(node, event, from) {
  const [best, ...others] = findsOf(event);
  const isGood = best?.rarity >= GOOD && best.kept;

  const card = el('div', { class: `loot-card edge-${best?.rarity ?? 0} ${isGood ? 'good' : ''} ${best ? '' : 'nothing'}` },
    el('div', { class: 'loot-box' }, el('i', { class: 'loot-rays' }), svg('0 0 64 64', BOX, 'loot-art')),
    el('div', { class: 'loot-text' },
      el('p', { class: 'loot-from' }, from, isGood && el('em', { class: `rarity-${best.rarity}` }, `${rarityName(best.rarity)} find`)),
      best ? el('p', { class: 'hero' }, best.art, el('span', {}, nameOf(best, 'b', isGood))) : el('p', { class: 'hero' }, 'Empty'),
      others.length > 0 && el('ul', { class: 'others' }, others.map((find) => el('li', {}, nameOf(find, 'span')))),
      event.dropped?.length > 0 && el('p', { class: 'swap' }, swapText(event))));
  node.replaceChildren(card);
}
