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
import { MASTERIES, SKILLS } from '../src/data/skills.js';
import { skillLevel } from '../src/sim/skills.js';
import { AREAS, MAP, mean, measure, median, playRun, pointsFor, seedOf, shares, stockFor, xpAt } from './simulate.js';

const MAX_MINUTES = 60 * 60; // a career this long has stalled

const LAST_LEVEL = 16;
// Levels grouped for the report. Careers end on reaching the last level, so no run starts at it.
export const BANDS = [[1, 3], [4, 6], [7, 10], [11, 12], [13, 16]];

const RARE = B.rarity.names.indexOf('Rare');

const SLOTS = ['primary', 'armor', 'helmet', 'sidearm', 'rig', 'backpack', 'boots', 'tool']; // in order of use
const MEDS = { bandage: 3, tourniquet: 2, medkit: 2, splint: 1 }; // the first to pack come first
const PACK = { water: 2, beans: 2 };

const definition = (id) => GUNS[id] ?? GEAR[id];
const worth = (inst) => (inst && !inst.kit ? definition(inst.id).price * B.rarity.price[inst.rarity] : 0);
/**
 * What counts before the price: the squares of a backpack or rig, and for a tool how many containers of the area the
 * player expects to go to can have a lock that it opens. 0 for anything else.
 */
const useOf = ({ id }, { area }) => {
  const { packGrid, rigGrid, opens } = GEAR[id] ?? {};
  if (opens) return opens.reduce((sum, kind) => sum + (AREAS[area].containers[kind] ?? 0), 0);
  const [w, h] = packGrid ?? rigGrid ?? [0, 0];
  return w * h;
};

/** Sorts equipment from the best to wear down. */
const byWorth = (player) => (a, b) => useOf(b, player) - useOf(a, player) || worth(b) - worth(a);

/** Whether to wear one piece rather than another. */
const isBetter = (one, other, player) => !other || byWorth(player)(one, other) < 0;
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

// A player is { type, area }: the one type of gun they stick to, if any, and the area their runner last went to.

/** Whether this player would use this gun, or any gear. */
const isForThem = (id, { type }) => !type || !GUNS[id] || GUNS[id].type === type;

/** The slot of the first gun to buy: only pistols have no primary among them. */
const mainSlot = (type) => (type === 'pistol' ? 'sidearm' : 'primary');

/** Puts on found or stored equipment that is worth more than what is worn. */
function wearBest(state, player) {
  for (const slot of SLOTS) {
    const [best] = state.equipment.filter(({ id }) => definition(id).slot === slot && isForThem(id, player)).sort(byWorth(player));
    if (!best || !isBetter(best, state.equipped[slot], player)) continue;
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
function buyUpgrades(state, player) {
  const main = mainSlot(player.type);
  for (;;) {
    const first = !worth(state.equipped[main]);
    const [best] = shopStock(state)
      .filter(({ id, locked }) => !locked && definition(id) && isForThem(id, player) && (!first || definition(id).slot === main))
      .filter(({ id, rarity }) => isBetter({ id, rarity }, state.equipped[definition(id).slot], player))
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

function visitHome(state, player) {
  treatAtHome(state);
  wearBest(state, player);
  sellSurplus(state);
  buyUpgrades(state, player);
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

/** Rests until the runner sets off, with every magazine loaded, and fully healed after an empty run. Returns the seconds waited. */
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
 * One career up to a level. Returns the run and the open play time, in minutes, at which each level came, and a
 * log of every run with the level it started at and, after it, the minutes played and the points in each skill and
 * mastery. `watch` is shown the state before every run.
 */
export function playCareer(seed, target, watch = () => {}) {
  return play(newState(seed, 0), { target, watch });
}

/** Plays on from a state, to a level or for some minutes. With a `type`, only guns of it are used, and cash never runs out. */
function play(state, { target = Infinity, minutes = MAX_MINUTES, type, watch = () => {} }) {
  const reached = {}; // level: { run, minutes }
  let seconds = 0;
  const log = [];
  let { level } = levelOf(state.xp);
  const player = { type, area: AREAS.findLastIndex((area) => area.level <= level) };
  let empty = false; // whether the last run opened and beat nothing
  while (level < target && seconds < minutes * 60) {
    if (type) state.cash = Math.max(state.cash, PRACTICE.cash);
    if (empty) rethink(state);
    visitHome(state, player);
    watch(state);
    const waited = setOff(state, empty);
    watch(state);
    const levels = levelsOf(state);
    const hasTool = Boolean(state.equipped.tool);
    const result = playRun(state);
    const { out, seconds: length, areas, kills, death } = result;
    empty = out && !kills && !areas.some(Boolean);
    if (areas.some(Boolean)) player.area = areas.lastIndexOf(true);
    seconds += waited + length;
    const points = { ...state.skills, ...state.masteries };
    log.push({ ...result, waited, level, levels, hasTool, empty, cause: death?.cause, minutes: seconds / 60, points });
    for (const now = levelOf(state.xp).level; level < now;) reached[++level] = { run: log.length, minutes: seconds / 60 };
  }
  return { reached, log };
}

// --- Skills and masteries ---

const ALL_SKILLS = { ...SKILLS, ...MASTERIES };
const PRACTICE = { cash: 1500, minutes: 8 * 60 };

/** The level of each skill and mastery. */
const levelsOf = ({ skills, masteries }) => Object.fromEntries(Object.entries({ ...skills, ...masteries })
  .map(([id, points]) => [id, skillLevel(points, ALL_SKILLS[id].first).level]));

/** The hours of open play to a level of a skill. What a career did not play is worked out from its last half. */
function hoursTo(log, id, level) {
  const wanted = pointsFor(id, level);
  const at = log.find(({ points }) => points[id] >= wanted);
  if (at) return at.minutes / 60;
  const [half, last] = [log[Math.floor(log.length / 2)], log.at(-1)];
  const pace = (last.points[id] - half.points[id]) / (last.minutes - half.minutes);
  return pace > 0 ? (last.minutes + (wanted - last.points[id]) / pace) / 60 : Infinity;
}

/** How fast the median career learns a skill: the run that brings level 1, and the hours to levels 10 and 20. */
function learning(logs, id) {
  const firstRun = (log) => {
    const run = log.findIndex(({ points }) => points[id] >= pointsFor(id, 1));
    return run < 0 ? Infinity : run + 1;
  };
  return {
    firstRun: median(logs.map(firstRun)),
    level10: median(logs.map((log) => hoursTo(log, id, 10))),
    level20: median(logs.map((log) => hoursTo(log, id, 20))),
  };
}

/**
 * The same for a mastery, for players who use only guns of its type, from the level at which the shop sells the first.
 * They always have the cash for it, so that no death puts them back to the free kit's pistol.
 */
export function practice(type, count, seed) {
  const level = Math.min(...Object.values(GUNS).filter((gun) => gun.type === type && gun.slot === mainSlot(type)).map((gun) => gun.level));
  const logs = Array.from({ length: count }, (_, n) => {
    const state = newState(seedOf(seed, n), 0);
    state.xp = xpAt(level);
    return play(state, { minutes: PRACTICE.minutes, type }).log;
  });
  return learning(logs, type);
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

/** Seconds of opening and identifying for each thing in a container, in runs without a tool and with one. */
export function paceOf(runs) {
  const pace = (wanted) => {
    const containers = runs.filter(({ hasTool }) => hasTool === wanted).flatMap(({ notes }) => notes.containers);
    return mean(containers.map(({ seconds }) => seconds)) / mean(containers.map(({ stacks }) => stacks));
  };
  return { noTool: pace(false), tool: pace(true) };
}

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
    skills: Object.fromEntries(Object.keys(SKILLS).map((id) => [id, learning(all.map(({ log }) => log), id)])),
    // The average level of each skill and mastery in runs that start at these levels, for the scenarios.
    skillsAt: Object.fromEntries(Array.from({ length: LAST_LEVEL - 1 }, (_, n) => n + 1).map((now) => {
      const those = runs.filter((run) => run.level === now);
      return [now, Object.fromEntries(Object.keys(ALL_SKILLS).map((id) => [id, mean(those.map(({ levels }) => levels[id]))]))];
    })),
    pace: paceOf(runs),
    turnedBack: runs.filter((run) => run.empty).length,
    survival: mean(runs.map(({ out }) => Number(out))),
    stalled: all.filter(({ reached }) => !reached[LAST_LEVEL]).length,
    bands: BANDS.map((band) => bandOf(runs, band)),
  };
}
