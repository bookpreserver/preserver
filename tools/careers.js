// Plays whole careers with a simple, sensible player, to check how fast levels come.

import B from '../src/data/balance.js';
import { GEAR } from '../src/data/gear.js';
import { GUNS } from '../src/data/guns.js';
import { ITEMS } from '../src/data/items.js';
import { nextTreatment, total } from '../src/sim/body.js';
import { runnerStats } from '../src/sim/equipment.js';
import {
  buy, equip, go, kitOffered, recoverHome, refill, saveLoadout, sellEquipment, sellItem, setAgain, shopStock, takeKit, tryAgain, unequip, use,
} from '../src/sim/home.js';
import { levelOf } from '../src/sim/xp.js';
import { newState } from '../src/state/state.js';
import { MAP, median, playRun, seedOf, stockFor } from './simulate.js';

const MAX_MINUTES = 60 * 60; // a career this long has stalled

const SLOTS = ['primary', 'armor', 'helmet', 'sidearm', 'rig', 'backpack', 'boots', 'tool']; // in order of use
const MEDS = { bandage: 3, tourniquet: 2, medkit: 2, splint: 1 }; // the first to pack come first
const PACK = { water: 2, beans: 2 };

const definition = (id) => GUNS[id] ?? GEAR[id];
const worth = (inst) => (inst && !inst.kit ? definition(inst.id).price * B.rarity.price[inst.rarity] : 0);
const priceOf = (id) => ITEMS[id].value;
const bill = (state, stock) => Object.entries(stock)
  .reduce((sum, [id, n]) => sum + Math.max(0, n - (state.items[id] ?? 0)) * priceOf(id), 0);

/** What a trip cannot do without: everything but the dearer meds. */
const essentials = (stock) => Object.fromEntries(Object.entries(stock)
  .filter(([id]) => ITEMS[id].type !== 'med' || id === 'bandage'));

/** What to pack with these guns: two spare magazines or cells for each, then loose rounds, meds and a meal. */
function packing(equipped) {
  const rig = {};
  for (const gun of [equipped.primary, equipped.sidearm]) {
    if (!gun || gun.kit) continue;
    const { ammo } = GUNS[gun.id];
    if (ammo === 'cell') rig.cell = 3;
    else if (ammo === 'shell') rig.r_shell = 40;
    else Object.assign(rig, { [`m_${ammo}`]: 2, [`r_${ammo}`]: ITEMS[`r_${ammo}`].stack });
  }
  const { rigSlots } = runnerStats(equipped);
  let free = rigSlots - Object.entries(rig).reduce((sum, [id, n]) => sum + Math.ceil(n / ITEMS[id].stack), 0);
  for (const [med, n] of Object.entries(MEDS)) if (free-- > 0) rig[med] = n;
  if (free > 0) Object.assign(rig, { medkit: 3, bandage: 6 });
  return { rig, pack: PACK };
}

/** Everything a trip with this equipment takes from storage, counting what fills the guns. */
function tripStock(equipped) {
  const { rig, pack } = packing(equipped);
  const stock = stockFor({ ...rig, ...pack });
  for (const gun of [equipped.primary, equipped.sidearm]) {
    if (!gun || gun.kit) continue;
    const { ammo, tube } = GUNS[gun.id];
    if (ammo === 'cell') continue; // charges in the gun
    const size = gun.loaded?.size ?? ITEMS[`m_${ammo}`]?.rounds ?? tube;
    stock[`r_${ammo}`] = (stock[`r_${ammo}`] ?? 0) + size - (gun.loaded?.rounds ?? 0);
  }
  return stock;
}

const isArmed = ({ equipped: { primary, sidearm } }) => [primary, sidearm].some((gun) => gun && !gun.kit);

/** Puts on found or stored equipment that is worth more than what is worn. */
function wearBest(state) {
  for (const slot of SLOTS) {
    const [best] = state.equipment.filter(({ id }) => definition(id).slot === slot).sort((a, b) => worth(b) - worth(a));
    if (!best || worth(best) <= worth(state.equipped[slot])) continue;
    const after = { ...state.equipped, [slot]: best };
    if (GUNS[best.id] && bill(state, essentials(tripStock(after))) > state.cash) continue;
    equip(state, best.uid);
  }
}

/** Sells what the next trip has no use for. */
function sellSurplus(state) {
  const needed = isArmed(state) ? tripStock(state.equipped) : {};
  for (const [id, n] of Object.entries(state.items)) {
    const spare = n - (needed[id] ?? 0);
    if (spare > 0) sellItem(state, id, spare); // refused when it is worth nothing
  }
  for (const { uid } of [...state.equipment]) sellEquipment(state, uid);
}

/** Buys a first primary, then the dearest upgrades, that leave enough cash for a trip. */
function buyUpgrades(state) {
  for (;;) {
    const first = !worth(state.equipped.primary);
    const [best] = shopStock(state)
      .filter(({ id, locked }) => !locked && definition(id) && (!first || definition(id).slot === 'primary'))
      .filter(({ id, price }) => price > worth(state.equipped[definition(id).slot]))
      .filter(({ id, price, rarity }) => {
        const { slot } = definition(id);
        const inst = { id, rarity, perks: [], bonus: null, kit: false };
        const after = { ...state.equipped, [slot]: inst };
        if (GUNS[id]) inst.loaded = { size: GUNS[id].tube ?? 0, rounds: GUNS[id].tube ?? 0 };
        return price + 2 * bill(state, essentials(tripStock(after))) <= state.cash;
      })
      .sort((a, b) => b.price - a.price || SLOTS.indexOf(definition(a.id).slot) - SLOTS.indexOf(definition(b.id).slot));
    if (!best) return;
    buy(state, best.id, 1, best.rarity);
    const { uid } = state.equipment.at(-1);
    const { slot } = definition(best.id);
    const old = state.equipped[slot];
    equip(state, uid);
    if (old && !old.kit) sellEquipment(state, old.uid);
  }
}

function restock(state) {
  if (!isArmed(state)) return;
  const { rig, pack } = packing(state.equipped);
  const wanted = Object.entries(tripStock(state.equipped)).map(([id, n]) => [id, n - (state.items[id] ?? 0)]);
  // Ammo first: a trip with too few meds beats one with too few rounds.
  const order = ['ammo', 'mag', 'med', 'drink', 'food'];
  wanted.sort(([a], [b]) => order.indexOf(ITEMS[a].type) - order.indexOf(ITEMS[b].type));
  for (const [id, n] of wanted) {
    const count = Math.min(n, Math.floor(state.cash / priceOf(id)));
    if (count > 0) buy(state, id, count);
  }
  const owned = (list) => Object.entries(list)
    .map(([id, n]) => ({ id, n: Math.min(n, state.items[id] ?? 0) })).filter(({ n }) => n > 0);
  saveLoadout(state, owned(rig), owned(pack));
  refill(state);
}

/** Sells guns that there is no cash to supply, so that the free kit is offered instead. */
function sellUnfed(state) {
  for (const slot of ['primary', 'sidearm']) {
    const gun = state.equipped[slot];
    if (!gun || gun.kit || bill(state, essentials(tripStock(state.equipped))) <= state.cash) continue;
    unequip(state, slot);
    sellEquipment(state, gun.uid);
  }
}

/**
 * Fit to go: as healthy as run again asks for overall, and in the head and chest too. Run again alone
 * would set off with a badly hurt chest and turn back at once.
 */
const isRested = ({ body }) => total(body) >= B.againHealth
  && ['head', 'chest'].every((name) => body.parts[name].hp >= B.againHealth * body.parts[name].max);

/** Uses meds on wounds, and buys them if there is cash over the next trip's to spare a long rest. */
function heal(state) {
  for (;;) {
    const treatment = nextTreatment(state.body, MEDS);
    if (!treatment) return;
    const { med } = treatment;
    const kept = isArmed(state) ? bill(state, tripStock(state.equipped)) : 0;
    if (!state.items[med] && isRested(state)) return;
    if (!state.items[med] && !(state.cash - priceOf(med) >= kept && buy(state, med, 1).ok)) return;
    if (!use(state, med).ok) return;
  }
}

function visitHome(state) {
  wearBest(state);
  sellSurplus(state);
  buyUpgrades(state);
  sellUnfed(state);
  if (kitOffered(state)) takeKit(state);
  heal(state);
  restock(state);
}

/** Rests until the runner sets off. Returns the seconds waited. */
function setOff(state) {
  let waited = 0;
  const rest = (seconds) => {
    recoverHome(state, seconds);
    waited += seconds;
  };
  while (!isRested(state)) rest(B.clock.againEvery);
  if (state.last?.out) {
    setAgain(state, true);
    while (state.again) {
      if (tryAgain(state)) return waited;
      if (state.again) rest(B.clock.againEvery);
    }
    restock(state); // resting used up some of the meds
  }
  const result = go(state, MAP);
  if (!result.ok) throw new Error(`Stuck: ${result.why}`);
  return waited;
}

/**
 * One career up to a level. Returns the run and the open play time, in minutes, at which each level
 * came.
 */
export function playCareer(seed, target) {
  const state = newState(seed, 0);
  const reached = {}; // level: { run, minutes }
  let seconds = 0;
  let runs = 0;
  let deaths = 0;
  let level = 1;
  while (level < target && seconds < MAX_MINUTES * 60) {
    visitHome(state);
    const waited = setOff(state);
    const { out, seconds: length } = playRun(state);
    runs += 1;
    deaths += out ? 0 : 1;
    seconds += waited + length;
    for (const now = levelOf(state.xp).level; level < now;) reached[++level] = { run: runs, minutes: seconds / 60 };
  }
  return { reached, runs, deaths, minutes: seconds / 60 };
}

/** Medians over many careers. A career that stalls counts as never reaching the level. */
export function careers(count, seed, target = 12) {
  const all = Array.from({ length: count }, (_, n) => playCareer(seedOf(seed, n), target));
  const at = (level, key) => median(all.map(({ reached }) => reached[level]?.[key] ?? Infinity));
  return {
    level2Runs: at(2, 'run'),
    level4Minutes: at(4, 'minutes'),
    level12Hours: at(target, 'minutes') / 60,
    runs: median(all.map(({ runs }) => runs)),
    survival: 1 - all.reduce((sum, { deaths }) => sum + deaths, 0) / all.reduce((sum, { runs }) => sum + runs, 0),
    stalled: all.filter(({ reached }) => !reached[target]).length,
  };
}
