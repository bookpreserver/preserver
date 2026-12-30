// Plays whole careers with a simple, sensible player, to check how fast levels come.

import B from '../src/data/balance.js';
import { GEAR } from '../src/data/gear.js';
import { GUNS } from '../src/data/guns.js';
import { ITEMS } from '../src/data/items.js';
import { nextTreatment, shouldLeave, total } from '../src/sim/body.js';
import { gridInside } from '../src/sim/equipment.js';
import {
  buy, equip, fitsLoadout, go, kitOffered, loadingLeft, recoverHome, refill, saveLoadout, sellEquipment, sellItem, setAgain, shopStock, takeKit, treatAtHome, tryAgain, unequip,
} from '../src/sim/home.js';
import { roundsStored } from '../src/sim/storage.js';
import { levelOf } from '../src/sim/xp.js';
import { newState } from '../src/state/state.js';
import { AREAS, MAP, mean, measure, median, playRun, seedOf, shares, stockFor } from './simulate.js';

const MAX_MINUTES = 60 * 60; // a career this long has stalled

const LAST_LEVEL = 16;
// Levels grouped for the report. Careers end on reaching the last level, so no run starts at it.
const BANDS = [[1, 3], [4, 6], [7, 10], [11, 12], [13, 16]];

const RARE = B.rarity.names.indexOf('Rare');

const SLOTS = ['primary', 'armor', 'helmet', 'sidearm', 'rig', 'backpack', 'boots', 'tool']; // in order of use
const MEDS = { bandage: 3, tourniquet: 2, medkit: 2, splint: 1 }; // the first to pack come first
const PACK = { water: 2, beans: 2 };

const definition = (id) => GUNS[id] ?? GEAR[id];
const worth = (inst) => (inst && !inst.kit ? definition(inst.id).price * B.rarity.price[inst.rarity] : 0);
/** The squares of a backpack or rig, 0 for anything else. */
const squaresOf = ({ id }) => {
  const [w, h] = GEAR[id]?.packGrid ?? GEAR[id]?.rigGrid ?? [0, 0];
  return w * h;
};

/** Whether to wear one piece rather than another: a backpack or rig for its room first, the rest for its price. */
const isBetter = (one, other) => !other || (squaresOf(one) - squaresOf(other) || worth(one) - worth(other)) > 0;
const priceOf = (id) => ITEMS[id].value;
/** How many there are in storage, with the rounds in magazines. */
const owned = (state, id) => (ITEMS[id].type === 'ammo' ? roundsStored(state, ITEMS[id].ammo) : state.items[id] ?? 0);
const bill = (state, stock) => Object.entries(stock)
  .reduce((sum, [id, n]) => sum + Math.max(0, n - owned(state, id)) * priceOf(id), 0);

/** What a trip cannot do without: everything but the dearer meds. */
const essentials = (stock) => Object.fromEntries(Object.entries(stock)
  .filter(([id]) => ITEMS[id].type !== 'med' || id === 'bandage'));

const packed = new Map(); // what `packing` gave, by all that it depends on. Careers ask for the same few over and over

/** What to pack with these guns: two spare magazines or cells for each, then loose rounds, meds and a meal. */
function packing(equipped) {
  const guns = [equipped.primary, equipped.sidearm].map((gun) => (gun && !gun.kit ? gun.id : null));
  const key = `${guns}|${equipped.rig && gridInside(equipped.rig)}`;
  if (!packed.has(key)) packed.set(key, newPacking(equipped));
  return packed.get(key);
}

function newPacking(equipped) {
  const rig = {};
  for (const gun of [equipped.primary, equipped.sidearm]) {
    if (!gun || gun.kit) continue;
    const { ammo } = GUNS[gun.id];
    if (ammo === 'cell') rig.cell = 3;
    else if (ammo === 'shell') rig.r_shell = 40;
    else Object.assign(rig, { [`m_${ammo}`]: 2, [`r_${ammo}`]: ITEMS[`r_${ammo}`].stack });
  }
  const addIfRoom = (meds) => {
    const list = Object.entries({ ...rig, ...meds }).map(([id, n]) => ({ id, n }));
    if (fitsLoadout({ equipped }, list, []).rig) Object.assign(rig, meds);
  };
  for (const [med, n] of Object.entries(MEDS)) addIfRoom({ [med]: n });
  if (Object.keys(MEDS).every((med) => rig[med])) addIfRoom({ medkit: 3, bandage: 6 });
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
    const [best] = state.equipment.filter(({ id }) => definition(id).slot === slot).sort((a, b) => squaresOf(b) - squaresOf(a) || worth(b) - worth(a));
    if (!best || !isBetter(best, state.equipped[slot])) continue;
    const after = { ...state.equipped, [slot]: best };
    if (GUNS[best.id] && bill(state, essentials(tripStock(after))) > state.cash) continue;
    equip(state, best.uid);
  }
}

/** Sells what the next trip has no use for. */
function sellSurplus(state) {
  const needed = isArmed(state) ? tripStock(state.equipped) : {};
  for (const [id, n] of Object.entries(state.items)) {
    const spare = Math.min(n, owned(state, id) - (needed[id] ?? 0));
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
      .filter(({ id, rarity }) => isBetter({ id, rarity }, state.equipped[definition(id).slot]))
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
  const wanted = Object.entries(tripStock(state.equipped)).map(([id, n]) => [id, n - owned(state, id)]);
  // Ammo first: a trip with too few meds beats one with too few rounds.
  const order = ['ammo', 'mag', 'med', 'drink', 'food'];
  wanted.sort(([a], [b]) => order.indexOf(ITEMS[a].type) - order.indexOf(ITEMS[b].type));
  for (const [id, n] of wanted) {
    const count = Math.min(n, Math.floor(state.cash / priceOf(id)));
    if (count > 0) buy(state, id, count);
  }
  const inStock = (list) => Object.entries(list)
    .map(([id, n]) => ({ id, n: Math.min(n, state.items[id] ?? 0) })).filter(({ n }) => n > 0);
  saveLoadout(state, inStock(rig), inStock(pack));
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

/** Fit to go: what run again waits for. */
const isRested = ({ body, orders }) => total(body) >= B.againHealth && !shouldLeave(body, orders.leaveAt);

/** Buys meds against a long rest with cash over the next trip's. The runner uses them as soon as there are any to spare. */
function heal(state) {
  for (;;) {
    treatAtHome(state);
    if (isRested(state)) return;
    const { med } = nextTreatment(state.body, MEDS) ?? {};
    if (!med) return;
    const held = (state.loadout?.rig ?? []).find(({ id }) => id === med)?.n ?? 0;
    const count = Math.max(0, held - (state.items[med] ?? 0)) + 1;
    const kept = isArmed(state) ? bill(state, tripStock(state.equipped)) : 0;
    if (state.cash - count * priceOf(med) < kept || !buy(state, med, count).ok) return;
  }
}

function visitHome(state) {
  treatAtHome(state);
  wearBest(state);
  sellSurplus(state);
  buyUpgrades(state);
  sellUnfed(state);
  if (kitOffered(state)) takeKit(state);
  heal(state);
  restock(state);
}

/**
 * After an empty run something must change before the next. A hurt runner heals fully, in setOff. One who
 * was healthy has too weak a loadout, so the player sells their guns for better gear or the free kit.
 */
function rethink(state) {
  if (total(state.body) < 1) return;
  const own = ['primary', 'sidearm'].filter((slot) => worth(state.equipped[slot]));
  if (!own.length) throw new Error('Stuck: nothing is left to change after an empty run');
  for (const slot of own) {
    const { uid } = state.equipped[slot];
    unequip(state, slot);
    sellEquipment(state, uid);
  }
}

/** Rests until the runner sets off, with everything loaded, and fully healed after an empty run. Returns the seconds waited. */
function setOff(state, wasEmpty) {
  let waited = 0;
  const rest = (seconds) => {
    recoverHome(state, seconds);
    waited += seconds;
  };
  while (wasEmpty && total(state.body) < 1) rest(B.clock.againEvery);
  while (!isRested(state)) rest(B.clock.againEvery);
  if (state.last?.out) {
    setAgain(state, true);
    while (state.again) {
      rest(B.clock.againEvery); // an open tab tries this often, never at once
      if (tryAgain(state)) return waited;
    }
    restock(state); // resting used up some of the meds
  }
  while (loadingLeft(state)) rest(B.clock.againEvery);
  const result = go(state, MAP);
  if (!result.ok) throw new Error(`Stuck: ${result.why}`);
  return waited;
}

/**
 * One career up to a level. Returns the run and the open play time, in minutes, at which each level
 * came, and a log of every run with the level it started at. `watch` is shown the state before every run.
 */
export function playCareer(seed, target, watch = () => {}) {
  const state = newState(seed, 0);
  const reached = {}; // level: { run, minutes }
  let seconds = 0;
  const log = [];
  let level = 1;
  let empty = false; // whether the last run opened and beat nothing
  while (level < target && seconds < MAX_MINUTES * 60) {
    if (empty) rethink(state);
    visitHome(state);
    watch(state);
    const waited = setOff(state, empty);
    watch(state);
    const result = playRun(state);
    const { out, seconds: length, areas, kills, death } = result;
    empty = out && !kills && !areas.some(Boolean);
    log.push({ ...result, waited, level, empty, cause: death?.cause });
    seconds += waited + length;
    for (const now = levelOf(state.xp).level; level < now;) reached[++level] = { run: log.length, minutes: seconds / 60 };
  }
  return { reached, log };
}

/** What the runs that started within these levels were like. */
function bandOf(runs, [from, to]) {
  const within = runs.filter(({ level }) => level >= from && level <= to);
  const share = (matches) => mean(within.map((run) => Number(matches(run))));
  return {
    levels: `${from}-${to}`,
    runs: within.length,
    ...measure(within),
    survival: share(({ out }) => out),
    areas: Object.fromEntries(AREAS.map(({ id }, index) => [id, share(({ areas }) => areas[index])])),
    deaths: shares(within.filter(({ out }) => !out).map(({ cause }) => cause)),
  };
}

const playAll = (count, seed, target) => Array.from({ length: count }, (_, n) => playCareer(seedOf(seed, n), target));

/** The first run in which a career found something Rare or better, or Infinity if none did. */
function firstRareRun({ log }) {
  const run = log.findIndex(({ notes }) => notes.finds.slice(RARE).some(Boolean));
  return run < 0 ? Infinity : run + 1;
}

/**
 * What the first levels were like, over careers played only that far: far quicker than whole ones. `band` is
 * their runs, `firstRare` the median run of the first Rare find, and `noRare` the share of careers without one.
 */
export function firstLevels(count, seed) {
  const [first] = BANDS;
  const all = playAll(count, seed, first[1] + 1);
  const rare = all.map(firstRareRun);
  return {
    band: bandOf(all.flatMap(({ log }) => log), first),
    firstRare: median(rare),
    noRare: mean(rare.map((run) => Number(run === Infinity))),
  };
}

/** Medians over many careers played to level 16. A career that stalls counts as never reaching a level. */
export function careers(count, seed) {
  const all = playAll(count, seed, LAST_LEVEL);
  const at = (level, key) => median(all.map(({ reached }) => reached[level]?.[key] ?? Infinity));
  const runs = all.flatMap(({ log }) => log);
  return {
    level2Runs: at(2, 'run'),
    level4Minutes: at(4, 'minutes'),
    level12Hours: at(12, 'minutes') / 60,
    lastHours: at(LAST_LEVEL, 'minutes') / 60,
    runs: median(all.map(({ log }) => log.length)),
    turnedBack: runs.filter((run) => run.empty).length,
    survival: mean(runs.map(({ out }) => Number(out))),
    stalled: all.filter(({ reached }) => !reached[LAST_LEVEL]).length,
    bands: BANDS.map((band) => bandOf(runs, band)),
  };
}
