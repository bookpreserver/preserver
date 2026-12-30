// The end of a run: what came home, or what killed the runner and what it cost.

import { ITEMS } from '../data/items.js';
import { MAPS } from '../data/maps.js';
import { gainedSkills } from '../sim/describe.js';
import { label, rarityName } from '../sim/equipment.js';
import { deathText, leftText } from '../sim/nowText.js';
import { el } from './dom.js';
import { duration, money, number } from './format.js';
import { icon } from './icons.js';
import { button, PART_NAMES } from './parts.js';
import { equipmentArt } from './silhouettes.js';

const count = (n, one) => `${number(n)} ${one}${n === 1 ? '' : 's'}`;
const itemCount = ({ items, equipment }) => Object.values(items).reduce((sum, n) => sum + n, 0) + equipment.length;

/** A safe return in one line: "back safe with 12 items worth $430, $310 cash and 1 ghost coin". */
export function summaryLine(summary) {
  const { value, cash, coins, streakCoins } = summary;
  const parts = [
    `${count(itemCount(summary), 'item')} worth ${money(value)}`,
    cash && `${money(cash)} cash`,
    coins + streakCoins && count(coins + streakCoins, 'ghost coin'),
  ].filter(Boolean);
  const last = parts.pop();
  return `back safe with ${parts.length ? `${parts.join(', ')} and ` : ''}${last}`;
}

const stat = (name, value, className = '') => el('div', { class: `result ${className}` }, el('dt', {}, name), el('dd', {}, value));

/** Everything found, one line per rarity from the best down. */
function foundList({ items, equipment }) {
  const finds = [
    ...equipment.map((inst) => ({ art: equipmentArt(inst.id), name: label(inst), rarity: inst.rarity })),
    ...Object.entries(items).map(([id, n]) => (
      { art: icon(ITEMS[id].icon), name: `${ITEMS[id].name}${n > 1 ? ` ×${n}` : ''}`, rarity: ITEMS[id].rarity }
    )),
  ];
  const rarities = [...new Set(finds.map(({ rarity }) => rarity))].sort((a, b) => b - a);
  return el('div', { class: 'haul-list' }, rarities.map((rarity) => el('div', { class: `haul-row edge-${rarity}` },
    el('h3', { class: `rarity-${rarity}` }, rarityName(rarity)),
    el('ul', { class: 'chips' }, finds.filter((find) => find.rarity === rarity).map(({ art, name }) => el('li', { class: 'chip' }, art, name))))));
}

/** The skills and masteries that rose, or nothing. */
function gainedList(summary) {
  const names = gainedSkills(summary);
  return names.length > 0 && el('div', { class: 'gained' }, el('h3', {}, 'Skill levels gained'), el('ul', { class: 'chips' }, names.map((name) => el('li', { class: 'chip' }, name))));
}

function survived(summary) {
  const { value, cash, coins, streakCoins, xp, level, kills, streak } = summary;
  return [
    el('dl', { class: 'results' },
      stat('Items worth', money(value), 'big'),
      stat('Cash', money(cash), 'big'),
      stat('Ghost coins', number(coins)),
      streakCoins > 0 && stat('Streak reward', count(streakCoins, 'ghost coin'), 'coins'),
      stat('XP', `+${number(xp)}`),
      stat('Guards beaten', number(kills)),
      stat('Safe runs in a row', number(streak))),
    level && el('p', { class: 'level-up' }, `Level ${level} reached`),
    gainedList(summary),
    el('h3', {}, itemCount(summary) ? 'Brought home' : 'Nothing found this time'),
    foundList(summary),
  ];
}

function died(summary) {
  const { death, lost, xp, level, kills, cash, coins } = summary;
  const funds = [cash && `${money(cash)} cash`, coins && count(coins, 'ghost coin')].filter(Boolean).join(' and ');
  return [
    el('dl', { class: 'results cause' },
      stat('Part that failed', PART_NAMES[death.part]),
      death.hint && stat('What went wrong', death.hint, 'hint')),
    el('div', { class: 'losses' },
      el('p', {}, el('b', {}, 'Lost: everything they carried and everything they wore.')),
      lost.length > 0 && el('p', { class: 'dim' }, `Worn: ${lost.map(label).join(', ')}.`),
      el('p', { class: 'dim' }, `Carried: all supplies in the backpack and rig${funds ? `, and ${funds} found` : ''}.`)),
    itemCount(summary) > 0 && el('h3', {}, 'Found on this run, and lost'),
    itemCount(summary) > 0 && foundList(summary),
    el('p', { class: 'kept-xp' }, `You keep the ${number(xp)} XP from this run`,
      level ? `, and reached level ${level}` : '', `. Guards beaten: ${number(kills)}.`),
    gainedList(summary),
  ];
}

/**
 * Shows how a run ended. Beyond what the rules put in it, the summary may have a `note` to add and an
 * `offer` for the main button: { label, act }, where act returns whether it worked.
 */
export function showSummary(root, summary, onClose) {
  const { out, map, leaving, seconds, death, note, offer } = summary;
  const why = out ? leaving && leftText(leaving, summary) : deathText(death);
  const accept = offer && button(offer.label, () => { if (offer.act()) onClose(); }, 'main');
  root.replaceChildren(el('div', { class: `summary ${out ? 'safe' : 'dead'}` },
    el('div', { class: 'summary-head' },
      el('h2', { tabIndex: -1 }, out ? 'Back safe' : 'Your runner died'),
      why && el('p', { class: 'summary-why' }, why),
      el('p', { class: 'dim' }, `${MAPS[map].name}, ${duration(seconds)}`)),
    out ? survived(summary) : died(summary),
    note && el('p', { class: 'summary-note' }, note),
    el('div', { class: 'summary-actions' }, accept, button('Back home', onClose, offer ? '' : 'main'))));
}

/** The short form for while run again is on, which leaves the rest of the screen usable. */
export function showShortSummary(root, summary, onOpen, onClose) {
  const line = summaryLine(summary);
  const gains = [`+${number(summary.xp)} XP`, summary.level && `level ${summary.level} reached`, ...gainedSkills(summary)].filter(Boolean);
  root.replaceChildren(el('div', { class: 'short-summary' },
    el('p', {}, el('b', {}, line[0].toUpperCase() + line.slice(1)), ' ',
      el('span', { class: 'dim' }, gains.join(', '))),
    button('Details', onOpen), button('Close', onClose)));
}
