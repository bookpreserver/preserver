// The Shop tab: everything sold, by kind, with what opens later.

import { GEAR } from '../data/gear.js';
import { GUNS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { shapeOf } from '../data/shapes.js';
import { effectOf } from '../sim/describe.js';
import { definition, gridInside, label, rarityName } from '../sim/equipment.js';
import { buy, shopStock } from '../sim/home.js';
import { roundsStored } from '../sim/storage.js';
import { el, keyed, setText, show } from './dom.js';
import { equipmentDetails } from './equipmentRow.js';
import { money, number } from './format.js';
import { icon } from './icons.js';
import { button, entry, filters, ROUNDS_STEP, SLOT_NAMES } from './parts.js';
import { equipmentArt } from './silhouettes.js';

const ofTypes = (...types) => ({ id }) => types.includes(ITEMS[id]?.type);

const GROUPS = [
  { id: 'ammo', name: 'Ammo', sells: ofTypes('ammo', 'mag') },
  { id: 'med', name: 'Meds', sells: ofTypes('med') },
  { id: 'food', name: 'Food and drink', sells: ofTypes('food', 'drink') },
  { id: 'gun', name: 'Guns', sells: ({ id }) => id in GUNS },
  { id: 'gear', name: 'Gear', sells: ({ id }) => id in GEAR },
];

const keyOf = ({ id, rarity }) => `${id} ${rarity}`;

/** How many you own: in storage, with the rounds in magazines, plus worn guns and gear. */
function owned({ items, filled, equipment, equipped }, { id, rarity }) {
  if (ITEMS[id]?.type === 'ammo') return roundsStored({ items, filled }, ITEMS[id].ammo);
  if (ITEMS[id]) return items[id] ?? 0;
  const all = [...equipment, ...Object.values(equipped)];
  return all.filter((inst) => inst && !inst.kit && inst.id === id && inst.rarity === rarity).length;
}

function buyButton(ctx, { id, rarity, price }, n) {
  const name = ITEMS[id]?.name ?? label({ id, rarity });
  const node = button([el('small', {}, n > 1 ? `Buy ${n}` : 'Buy'), el('b', {}, money(price * n))], () => ctx.act(buy, id, n, rarity), 'buy');
  node.setAttribute('aria-label', `Buy ${n} ${name} for ${money(price * n)}`);
  node.update = () => node.classList.toggle('short', price * n > ctx.state.cash);
  return node;
}

/** What is inside an item's row. */
function itemMore(id) {
  const facts = [`Stacks to ${ITEMS[id].stack}`, effectOf(id)].filter(Boolean).join('. ');
  const node = el('div', {}, el('p', { class: 'lore' }, ITEMS[id].text), el('p', { class: 'dim' }, facts));
  node.update = () => {};
  return node;
}

/** A gun or piece of gear as it is sold. */
const pieceOf = ({ id, rarity }) => ({ uid: null, id, rarity, perks: [], bonus: null });

/** What is inside a gun's or a piece of gear's row. */
function equipmentMore(ctx, stock) {
  const { id, rarity } = stock;
  const inst = pieceOf(stock);
  const details = equipmentDetails(inst);
  const extra = rarity > 0 && el('p', { class: 'dim' }, `${rarityName(rarity)} also comes with one small stat bonus.`);
  const node = el('div', {}, details, extra);
  node.update = () => details.update(inst, ctx.state.equipped[definition(id).slot], ctx.state.equipped);
  return node;
}

/** A row for something sold. `update(stock, open)`. */
function shopRow(ctx, stock, ontoggle) {
  const { id, rarity } = stock;
  const item = ITEMS[id];
  const amounts = !item ? [1] : [item.type === 'ammo' ? ROUNDS_STEP : 1, item.stack];
  const buttons = amounts.map((n) => buyButton(ctx, stock, n));
  const lockText = el('span');
  const lock = el('span', { class: 'lock' }, icon('lock'), lockText);
  const row = entry({
    art: item ? icon(item.icon) : equipmentArt(id),
    title: item ? item.name : label({ id, rarity }),
    rarity,
    tinted: item ? 'sub' : 'title',
    size: shapeOf(id),
    inside: item ? null : gridInside(pieceOf(stock)),
    ontoggle,
    more: () => (item ? itemMore(id) : equipmentMore(ctx, stock)),
    side: el('div', { class: 'entry-side' }, buttons, lock),
  });
  const { update } = row;
  row.update = ({ price, locked }, open) => {
    const have = owned(ctx.state, stock);
    const kind = item ? rarityName(rarity) : SLOT_NAMES[definition(id).slot];
    update({ sub: have ? `${kind}, own ${number(have)}` : kind, value: locked ? money(price) : '' }, open);
    row.classList.toggle('locked', Boolean(locked));
    if (show(lock, locked)) setText(lockText, `Level ${locked}`);
    for (const node of buttons) if (show(node, !locked)) node.update();
  };
  return row;
}

let refresh;

export function mount(root, ctx) {
  let chosen = 'all';
  let open = null; // the key of the open row

  const bar = filters('Show', (id) => {
    chosen = id;
    ctx.redraw();
  });
  const make = (stock) => shopRow(ctx, stock, () => {
    open = open === keyOf(stock) ? null : keyOf(stock);
    ctx.redraw();
  });
  const sections = GROUPS.map(({ id, name, sells }) => {
    const list = el('ul', { class: 'entries' });
    const node = el('div', { class: 'group' }, el('div', { class: 'group-head' }, el('h2', {}, name)), list);
    return { id, name, sells, list, node };
  });
  root.append(
    el('div', { class: 'view-head' }, el('p', {}, 'Rare and Epic only come from runs.'), bar),
    el('div', { class: 'groups' }, sections.map(({ node }) => node)),
  );

  refresh = () => {
    const stock = shopStock(ctx.state).sort((a, b) => (a.locked ?? 0) - (b.locked ?? 0)); // what opens next comes first
    bar.update([{ id: 'all', name: 'All' }, ...GROUPS], chosen);
    for (const { id, sells, list, node } of sections) {
      if (!show(node, ['all', id].includes(chosen))) continue;
      keyed(list, stock.filter(sells), keyOf, make, (row, entryStock) => row.update(entryStock, open === keyOf(entryStock)));
    }
  };
}

export const update = () => refresh();
