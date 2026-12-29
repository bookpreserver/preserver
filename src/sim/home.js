// Everything the player can do at home. Actions return { ok: true, ... } or { ok: false, why },
// and a refused action changes nothing. The shop and the loadout live in their own files.

import B from '../data/balance.js';
import { GUNS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { applyTreatment, consume, isWellDown, nextMeal, nextTreatment, recover, shouldLeave, total, treatable, treatments } from './body.js';
import { carriedGuns, definition } from './equipment.js';
import { go, waitingForCells } from './loadout.js';
import { RIG_TYPES } from './rig.js';
import { add, LOCKED, refuse, stow, take } from './storage.js';
import { gainXp } from './xp.js';

export { buy, confirmsSale, itemPrice, itemSellPrice, sellEquipment, sellItem, shopStock } from './shop.js';
export { checkGo, defaultLoadout, fitsLoadout, go, kitOffered, needsText, packPlan, previewLoadout, refill, saveLoadout, takeKit } from './loadout.js';

// Rounding slack, so that many small steps add up the same as one big one.
const EPSILON = 1e-6;

// --- Changing equipment ---

/** Puts on something from storage. What was worn goes back there. */
export function equip(state, uid) {
  if (state.run) return refuse(LOCKED);
  const inst = state.equipment.find((other) => other.uid === uid);
  if (!inst) return refuse('That is not in storage.');
  const { slot } = definition(inst.id);
  state.equipment.splice(state.equipment.indexOf(inst), 1);
  stow(state, slot);
  state.equipped[slot] = inst;
  return { ok: true };
}

export function unequip(state, slot) {
  if (state.run) return refuse(LOCKED);
  if (!Object.hasOwn(state.equipped, slot) || !state.equipped[slot]) return refuse('There is nothing to take off.');
  stow(state, slot);
  return { ok: true };
}

// --- Using items ---

const LEARN = { book: B.xp.read, art: B.xp.study, relic: B.xp.study };

/** Eats, drinks, treats, reads or studies one item. Learning returns the `xp`, and the new `level` or null. */
export function use(state, id, part) {
  if (!Object.hasOwn(state.items, id)) return refuse('You have none of those.');
  const { type } = ITEMS[id];
  if (LEARN[type]) return learn(state, id);
  if (state.run) return refuse(LOCKED);
  if (type === 'food' || type === 'drink') return eat(state, id);
  if (type === 'med') return treat(state, id, part);
  return refuse('You cannot use that.');
}

/** The XP for reading or studying an item, or 0 if it teaches nothing. */
export function learnXp(id) {
  const { type, rarity } = ITEMS[id];
  return Math.round(B.xp.item[rarity] * (LEARN[type] ?? 0));
}

function learn(state, id) {
  const xp = learnXp(id);
  take(state.items, id, 1);
  return { ok: true, xp, level: gainXp(state, xp) };
}

function eat(state, id) {
  const item = ITEMS[id];
  const { body } = state;
  const helps = ['food', 'water'].some((meter) => item[meter] && body[meter] < B.body.meter);
  if (!helps) return refuse(item.type === 'drink' ? 'You are not thirsty.' : 'You are not hungry.');
  take(state.items, id, 1);
  consume(body, item);
  return { ok: true };
}

function treat(state, med, chosen) {
  const part = treatable(state.body, med, chosen);
  if (part === undefined) {
    return refuse(med === 'painkiller' ? 'You are not in pain.' : 'There is nothing to treat with that.');
  }
  take(state.items, med, 1);
  applyTreatment(state.body, med, part);
  return { ok: true };
}

/** Something to eat or drink that raises a meter: the smallest there is in storage, else the cheapest sold. */
function mealFor({ items }, meter) {
  const type = { food: 'food', water: 'drink' }[meter];
  const those = (ids) => ids.filter((id) => ITEMS[id].type === type);
  const [smallest] = those(Object.keys(items)).sort((a, b) => ITEMS[a][meter] - ITEMS[b][meter] || ITEMS[a].value - ITEMS[b].value);
  const [cheapest] = those(B.shop.items).sort((a, b) => ITEMS[a].value - ITEMS[b].value);
  return smallest ?? cheapest;
}

/**
 * What to put right before the next run, most serious first: { id, part, meter }, where `id` is the item that
 * does it, owned or not, and `part` or `meter` what it is for, or null. `turnsBack` is what checkGo said.
 * Medkits and painkillers are only worth a line if there is one to use, but for a medkit that is needed.
 */
export function remedies(state, turnsBack) {
  const { body, items } = state;
  const needsMedkit = turnsBack === 'hurt' || isWellDown(body);
  const wounds = treatments(body)
    .filter(({ med, part }) => part || items[med] || (med === 'medkit' && needsMedkit))
    .map(({ med, part }) => ({ id: med, part, meter: null }));
  const low = ['food', 'water'].filter((meter) => [meter, 'supplies'].includes(turnsBack));
  return [...wounds, ...low.map((meter) => ({ id: mealFor(state, meter), part: null, meter }))];
}

// --- Standing orders ---

const ITEM_TYPES = new Set(Object.values(ITEMS).map(({ type }) => type));

/** The types a keep rule matters for: those that go in the backpack. */
export const KEEP_TYPES = [...ITEM_TYPES].filter((type) => !RIG_TYPES.includes(type));

/** Adds or removes a keep rule. `kind` is 'id' for one item or 'type' for all of a type. */
export function setKeep(state, kind, value, on) {
  if (state.run) return refuse(LOCKED);
  if (kind !== 'id' && kind !== 'type') return refuse('You can keep items or types of item.');
  if (kind === 'id' && !Object.hasOwn(ITEMS, value)) return refuse('There is no such item.');
  if (kind === 'type' && !ITEM_TYPES.has(value)) return refuse('There is no such type of item.');
  const list = `${kind}s`;
  const others = state.orders.keep[list].filter((other) => other !== value);
  state.orders.keep[list] = on ? [...others, value] : others;
  return { ok: true };
}

/** Sets "head out when hurt", as a percentage. 0 turns it off. */
export function setLeaveAt(state, n) {
  if (state.run) return refuse(LOCKED);
  if (!Number.isInteger(n) || n < 0 || n > B.leaveAtMax) return refuse(`Choose a number from 0 to ${B.leaveAtMax}.`);
  state.orders.leaveAt = n;
  return { ok: true };
}

export function setAgain(state, on) {
  state.again = Boolean(on);
  if (on) state.againOff = null;
  return { ok: true };
}

// --- Passing time ---

/** Rests at home: heals the body and charges cells, all at the same time. Does nothing during a run. */
export function recoverHome(state, seconds) {
  if (state.run || !(seconds >= 0)) return;
  recover(state.body, seconds);

  const left = state.cells.map((time) => time - seconds);
  state.cells = left.filter((time) => time > EPSILON);
  const charged = left.length - state.cells.length;
  if (charged) add(state.items, 'cell', charged);

  for (const gun of [...carriedGuns(state), ...state.equipment]) {
    if (GUNS[gun.id]?.ammo === 'cell' && gun.loaded) chargeInGun(gun.loaded, seconds);
  }
}

/** Charges a cell where it is, one round at a time. `charge` is the seconds towards the next round. */
function chargeInGun(loaded, seconds) {
  if (loaded.rounds >= loaded.size) return;
  const perRound = B.cellCharge / loaded.size;
  const time = (loaded.charge ?? 0) + seconds;
  const gained = Math.floor((time + EPSILON) / perRound);
  loaded.rounds = Math.min(loaded.size, loaded.rounds + gained);
  loaded.charge = Math.max(0, time - gained * perRound);
  if (loaded.rounds === loaded.size) delete loaded.charge;
}

/** Treats with the meds in storage, most urgent first. state.healedWith lists those used until the next run. */
function treatFromStorage(state, { painkillers }) {
  for (;;) {
    const meds = painkillers ? state.items : { ...state.items, painkiller: 0 };
    const treatment = nextTreatment(state.body, meds);
    if (!treatment) return;
    const { med, part } = treatment;
    take(state.items, med, 1);
    applyTreatment(state.body, med, part);
    state.healedWith = [...new Set([...state.healedWith ?? [], med])];
  }
}

function eatFromStorage(state) {
  for (;;) {
    const id = nextMeal(state.body, Object.keys(state.items));
    if (!id) return;
    take(state.items, id, 1);
    consume(state.body, ITEMS[id]);
  }
}

const isUnfit = ({ body, orders }) => total(body) < B.againHealth - EPSILON || shouldLeave(body, orders.leaveAt);

/** What run again needs before the next run: 'go' (a first run by hand), 'health', 'cells' or null. */
export function waitingFor(state) {
  if (!state.last?.out) return 'go';
  if (isUnfit(state)) return 'health';
  return waitingForCells(state) ? 'cells' : null;
}

/**
 * Run again: gets ready and goes back to the last map. Returns whether a run started. Waits for health,
 * overall and enough that the runner would not turn straight back, and for charging cells. Switches itself
 * off, with the reason in state.againOff, if the loadout is short of anything but cells that are
 * charging. Dying, or a run that achieved nothing, does the same in finishRun.
 */
export function tryAgain(state) {
  if (!state.again || state.run || !state.last?.out) return false;
  treatFromStorage(state, { painkillers: false });
  eatFromStorage(state);
  if (waitingFor(state)) return false;
  treatFromStorage(state, { painkillers: true }); // they wear off, so not while still waiting

  const result = go(state, state.last.map, { complete: true });
  if (!result.ok) Object.assign(state, { again: false, againOff: `Run again is off. ${result.why}` });
  return result.ok;
}
