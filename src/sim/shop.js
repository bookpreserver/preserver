// Buying and selling. Both work during a run.

import B from '../data/balance.js';
import { GEAR } from '../data/gear.js';
import { GUNS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { makeGear, makeGun, sellPrice } from './equipment.js';
import { RIG_TYPES } from './rig.js';
import { add, isCount, refuse, sellMags, take, unloadGun } from './storage.js';
import { levelOf } from './xp.js';

/** What the shop asks for one of an item. */
export const itemPrice = (id) => ITEMS[id].value;

// Everything ever sold, with the level it opens at.
const CATALOGUE = [
  ...B.shop.items.map((id) => ({ id, rarity: ITEMS[id].rarity, price: itemPrice(id), level: 1 })),
  ...[...Object.values(GUNS), ...Object.values(GEAR)].flatMap(({ id, price, level }) => (
    B.shop.equipmentDelay.map((delay, rarity) => (
      { id, rarity, price: Math.round(price * B.rarity.price[rarity]), level: level + delay }
    ))
  )),
];

/** What the shop sells. `locked` is the level it opens at, or null if it can be bought now. */
export function shopStock(state) {
  const { level: reached } = levelOf(state.xp);
  return CATALOGUE.map(({ level, ...entry }) => ({ ...entry, locked: level > reached ? level : null }));
}

/** Buys n. Guns and gear are sold in more than one rarity; without one, it is the lowest. */
export function buy(state, id, n, rarity) {
  const entry = shopStock(state).find((other) => other.id === id && (rarity ?? other.rarity) === other.rarity);
  if (!entry) return refuse('The shop does not sell that.');
  if (!isCount(n)) return refuse('Choose how many to buy.');
  if (entry.locked) return refuse(`That opens at level ${entry.locked}.`);
  const cost = entry.price * n;
  if (cost > state.cash) return refuse(`You need $${cost - state.cash} more.`);

  state.cash -= cost;
  if (ITEMS[id]) add(state.items, id, n);
  else {
    const make = GUNS[id] ? makeGun : makeGear;
    for (let i = 0; i < n; i++) state.equipment.push(make(state, state, id, entry.rarity));
  }
  return { ok: true };
}

/** What n of an item sell for: ammo, magazines and meds at a share of their price, the rest in full. */
export function itemSellPrice(id, n) {
  const { type, value } = ITEMS[id];
  return Math.floor(value * n * (RIG_TYPES.includes(type) ? B.sell : 1));
}

/** Whether selling this should take a second tap: guns, gear and the rarer items. */
export const confirmsSale = (id) => !ITEMS[id] || ITEMS[id].rarity >= B.confirmSale;

/** Sells n of an item from storage. The rounds in magazines are not sold with them. */
export function sellItem(state, id, n) {
  if (!isCount(n)) return refuse('Choose how many to sell.');
  if (!Object.hasOwn(state.items, id) || state.items[id] < n) return refuse('You do not have that many.');
  const price = itemSellPrice(id, n);
  if (!price) return refuse('That is too few to be worth anything.');
  if (ITEMS[id].type === 'mag') sellMags(state, id, n);
  else take(state.items, id, n);
  state.cash += price;
  return { ok: true };
}

/** Sells a gun or piece of gear from storage. What is loaded in a gun goes to storage. */
export function sellEquipment(state, uid) {
  const worn = Object.values(state.equipped).find((inst) => inst?.uid === uid);
  if (worn) return refuse(worn.kit ? 'The free kit cannot be sold.' : 'Take it off first.');
  const inst = state.equipment.find((other) => other.uid === uid);
  if (!inst) return refuse('That is not in storage.');
  state.equipment.splice(state.equipment.indexOf(inst), 1);
  if (GUNS[inst.id]) unloadGun(state, inst);
  state.cash += sellPrice(inst);
  return { ok: true };
}
