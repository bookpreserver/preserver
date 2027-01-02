// The Storage tab: everything at home, by type, and what can be done with it.

import { ITEMS } from '../data/items.js';
import { shapeOf } from '../data/shapes.js';
import { effectOf } from '../sim/describe.js';
import { definition, rarityName, sellPrice } from '../sim/equipment.js';
import { confirmsSale, itemSellPrice, KEEP_TYPES, learnXp, sellItem, setKeep, use } from '../sim/home.js';
import { LOCKED, roundsInMags } from '../sim/storage.js';
import { el, keyed, setAttr, setText, show } from './dom.js';
import { equipmentRow } from './equipmentRow.js';
import { money, number, timeLeft } from './format.js';
import { icon } from './icons.js';
import { button, confirmButton, entry, filters, lockedLine, ROUNDS_STEP, SLOT_NAMES } from './parts.js';

const GROUPS = [
  { id: 'gear', name: 'Guns and gear' },
  { id: 'ammo', name: 'Ammo', types: ['ammo', 'mag'] },
  { id: 'med', name: 'Meds', types: ['med'] },
  { id: 'food', name: 'Food and drink', types: ['food', 'drink'] },
  { id: 'book', name: 'Books', types: ['book'] },
  { id: 'art', name: 'Art', types: ['art'] },
  { id: 'relic', name: 'Artifacts', types: ['relic'] },
  { id: 'tech', name: 'Tech', types: ['tech'] },
  { id: 'mat', name: 'Materials', types: ['mat'] },
  { id: 'seed', name: 'Seeds', types: ['seed'] },
];

const USES = { food: 'Eat', drink: 'Drink', med: 'Treat', book: 'Read', art: 'Study', relic: 'Study' };

const SLOTS = Object.keys(SLOT_NAMES);
const slotOrder = ({ id }) => SLOTS.indexOf(definition(id).slot);
const byWorth = (a, b) => ITEMS[b].rarity - ITEMS[a].rarity || ITEMS[b].value - ITEMS[a].value;

/** What is in a group now: a list of rows, and what they would sell for, with the rounds in magazines. */
function contents(state, { types }) {
  if (!types) {
    const things = [...state.equipment].sort((a, b) => (
      slotOrder(a) - slotOrder(b) || b.rarity - a.rarity || sellPrice(b) - sellPrice(a) || a.uid - b.uid
    ));
    return { things, value: things.reduce((sum, inst) => sum + sellPrice(inst), 0) };
  }
  const things = Object.keys(state.items).filter((id) => types.includes(ITEMS[id].type)).sort(byWorth);
  const rounds = Object.keys(ITEMS).filter((id) => ITEMS[id].type === 'ammo' && types.includes('ammo'));
  const inMags = rounds.reduce((sum, id) => sum + itemSellPrice(id, roundsInMags(state, ITEMS[id].ammo)), 0);
  return { things, value: things.reduce((sum, id) => sum + itemSellPrice(id, state.items[id]), inMags) };
}

/** A row for an item. `update(id, open)`. */
function itemRow(ctx, id, ontoggle) {
  const { name, type, rarity, icon: art, text } = ITEMS[id];
  const count = () => ctx.state.items[id] ?? 0;
  const few = type === 'ammo' ? ROUNDS_STEP : 1;

  const more = () => {
    const useIt = button(USES[type], () => {
      const { ok, xp, level } = ctx.act(use, id);
      if (ok && xp) ctx.note(level ? `+${xp} XP. You reached level ${level}.` : `+${xp} XP`);
    }, 'main');
    const seller = (amount) => confirmButton({
      asks: confirmsSale(id),
      question: () => `Tap again to sell for ${money(itemSellPrice(id, amount()))}`,
      onclick: () => ctx.act(sellItem, id, amount()),
    });
    const sellFew = seller(() => few);
    const sellAll = seller(count);
    const keep = button([icon('keep'), 'Keep on runs'], () => (
      ctx.act(setKeep, 'id', id, !ctx.state.orders.keep.ids.includes(id))
    ), 'toggle');
    const locked = lockedLine();
    const facts = [`Stacks to ${ITEMS[id].stack}`, effectOf(id)].filter(Boolean).join('. ');
    const node = el('div', {},
      el('p', { class: 'lore' }, text), el('p', { class: 'dim' }, facts), locked,
      el('div', { class: 'actions' }, USES[type] && useIt, sellFew, sellAll, KEEP_TYPES.includes(type) && keep));

    node.update = () => {
      const { run, orders } = ctx.state;
      const locks = Boolean(run) && (KEEP_TYPES.includes(type) || (USES[type] && !learnXp(id)));
      locked.update(locks && LOCKED);
      useIt.disabled = Boolean(run) && !learnXp(id);
      keep.disabled = Boolean(run);
      setAttr(keep, 'aria-pressed', String(orders.keep.ids.includes(id)));
      if (show(sellFew, count() > few && itemSellPrice(id, few) > 0)) {
        sellFew.update(`Sell ${few} for ${money(itemSellPrice(id, few))}`);
      }
      const all = money(itemSellPrice(id, count()));
      sellAll.update(count() > 1 ? `Sell all ${number(count())} for ${all}` : `Sell for ${all}`);
    };
    return node;
  };

  const row = entry({ art: icon(art), title: name, rarity, tinted: 'sub', size: shapeOf(id), ontoggle, more });
  const { update } = row;
  row.update = (_, open) => {
    const inside = (ctx.state.filled[id] ?? []).reduce((sum, n) => sum + n, 0);
    update({ sub: `${rarityName(rarity)}${inside ? `, ${number(inside)} round${inside === 1 ? '' : 's'} inside` : ''}`, amount: `×${number(count())}`, value: money(itemSellPrice(id, count())) }, open);
  };
  return row;
}

let refresh;

export function mount(root, ctx) {
  let chosen = 'all';
  let open = null; // the key of the open row

  const total = el('b');
  const bar = filters('Show', (id) => {
    chosen = id;
    ctx.redraw();
  });
  const chargingCount = el('b');
  const chargingTimes = el('span');
  const charging = el('p', { class: 'charging' }, icon('cell'), el('span', {}, chargingCount, el('br'), chargingTimes));
  const empty = el('p', { class: 'empty' }, 'Nothing here yet. What your runner brings back is kept here, with no limit.');

  const sections = GROUPS.map((group) => {
    const summary = el('span', { class: 'dim' });
    const list = el('ul', { class: 'entries' });
    const node = el('div', { class: 'group' },
      el('div', { class: 'group-head' }, el('h2', {}, group.name), summary), list, group.id === 'ammo' && charging);
    const keyOf = (thing) => (group.types ? thing : thing.uid);
    const make = (thing) => {
      const key = keyOf(thing);
      const ontoggle = () => {
        open = open === key ? null : key;
        ctx.redraw();
      };
      return group.types ? itemRow(ctx, thing, ontoggle) : equipmentRow(ctx, thing, ontoggle);
    };
    return {
      ...group,
      node,
      update(things, value) {
        const unit = group.types ? 'kind' : 'piece';
        setText(summary, `${number(things.length)} ${unit}${things.length === 1 ? '' : 's'}, ${money(value)}`);
        keyed(list, things, keyOf, make, (row, thing) => row.update(thing, open === keyOf(thing)));
      },
    };
  });

  root.append(
    el('div', { class: 'view-head' }, el('p', {}, 'Worth ', total), bar),
    empty,
    el('div', { class: 'groups' }, sections.map(({ node }) => node)),
  );

  refresh = () => {
    const { state } = ctx;
    const now = sections.map((section) => ({ section, ...contents(state, section) }));
    const isUsed = ({ section, things }) => things.length > 0 || (section.id === 'ammo' && state.cells.length > 0);
    const used = now.filter(isUsed);
    if (!used.some(({ section }) => section.id === chosen)) chosen = 'all';

    setText(total, money(now.reduce((sum, { value }) => sum + value, 0)));
    show(empty, !used.length);
    show(bar, used.length > 1);
    bar.update([{ id: 'all', name: 'All' }, ...used.map(({ section }) => section)], chosen);
    for (const group of now) {
      const { section, things, value } = group;
      if (show(section.node, isUsed(group) && ['all', section.id].includes(chosen))) section.update(things, value);
    }
    if (show(charging, state.cells.length)) {
      const { length } = state.cells;
      setText(chargingCount, `${length} ${length === 1 ? 'cell' : 'cells'} charging`);
      const next = timeLeft(Math.min(...state.cells));
      setText(chargingTimes, length === 1 ? `Ready in ${next}` : `Next in ${next}, all in ${timeLeft(Math.max(...state.cells))}`);
    }
  };
}

export const update = () => refresh();
