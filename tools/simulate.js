// Plays many runs through the real rules, to check the balance targets in the spec.
// tools/report.js prints the results against the targets.

import B from '../src/data/balance.js';
import { GUNS } from '../src/data/guns.js';
import { ITEMS } from '../src/data/items.js';
import { CONTAINERS, MAPS } from '../src/data/maps.js';
import { CURVE, MASTERIES, MAX_LEVEL, SKILLS } from '../src/data/skills.js';
import { penalties, restNeeded } from '../src/sim/body.js';
import { carriedGuns } from '../src/sim/equipment.js';
import { buy, equip, go, saveLoadout, unequip } from '../src/sim/home.js';
import { loadAll, loadingLeft } from '../src/sim/loading.js';
import { addToPack, rarityOf, valueOf } from '../src/sim/pack.js';
import { RIG_TYPES } from '../src/sim/rig.js';
import { isPiece } from '../src/sim/rooms.js';
import { stepRun } from '../src/sim/run.js';
import { newSearch } from '../src/sim/search.js';
import { isAtExit } from '../src/sim/wayOut.js';
import { foundGun, rollContainer } from '../src/sim/world.js';
import { xpToNext } from '../src/sim/xp.js';
import { newState } from '../src/state/state.js';

export const MAP = 'blocks';
export const AREAS = MAPS[MAP].areas;

const MID_GEAR = ['helmet1', 'armor1', 'rig1', 'backpack1', 'boots1'];
const MID_AMMO = { m_light: 3, r_light: 60, m_pistol: 1 }; // magazines are packed full
const MID_MEDS = { medkit: 2, bandage: 3, tourniquet: 1 }; // with the ammo, 11 of a small rig's 12 squares
const MID_PACK = { water: 2, beans: 2 };

const MID_LEVELS = { loot: 2, mags: 2, strength: 2, endurance: 2, pistol: 1, shotgun: 1 };
const MID = { level: 4, levels: MID_LEVELS, gear: ['arifle', 'pistol', ...MID_GEAR], rig: { ...MID_AMMO, ...MID_MEDS }, pack: MID_PACK };
// Who goes to the Ministry vaults as soon as they open.
const LATE_LEVELS = { loot: 7, mags: 8, strength: 6, endurance: 7, pistol: 4, smg: 1, rifle: 1, shotgun: 5, energy: 1 };
const LATE = { ...MID, level: 12, levels: LATE_LEVELS, gear: ['arifle', 'pistol', 'helmet2', 'armor2', 'rig2', 'backpack2', 'boots2'] };

/** Runs to measure. Without `gear`, the runner has the free kit. `levels` are the skills that careers have by then, and `toolRarity` is for who has a better tool than the shop's. */
export const SCENARIOS = {
  kit: { level: 1 },
  mid: MID,
  // The same runner with a backpack that a level 4 player can buy.
  midMedium: { ...MID, gear: MID.gear.map((id) => (id === 'backpack1' ? 'backpack2' : id)) },
  midNoMeds: { ...MID, rig: MID_AMMO },
  // Sent out by run again, as soon as they are fit for it.
  midAgain: { ...MID, health: B.againHealth },
  // Only the magazine in each gun, and no spare rounds.
  midOneMag: { ...MID, rig: MID_MEDS },
  // What skills are worth: none at all, and every one that counts here at its last level.
  midUntrained: { ...MID, levels: {} },
  midMastered: { ...MID, levels: Object.fromEntries([...Object.keys(SKILLS), 'rifle', 'pistol'].map((id) => [id, MAX_LEVEL])) },
  // What the right tool for the area they go to is worth. Without one, level 4 is `mid`.
  midTool: { ...MID, gear: [...MID.gear, 'tool1'] },
  midRareTool: { ...MID, gear: [...MID.gear, 'tool1'], toolRarity: 2 },
  late: LATE,
  lateTool: { ...LATE, gear: [...LATE.gear, 'tool3'] },
  lateRareTool: { ...LATE, gear: [...LATE.gear, 'tool3'], toolRarity: 2 },
};

/** The points at which a skill or mastery reaches a level. */
export const pointsFor = (id, level) => ({ ...SKILLS, ...MASTERIES })[id].first * level ** CURVE;

/** Gives skills and masteries these levels, as { id: level }. */
export function teach(state, levels) {
  for (const [id, level] of Object.entries(levels)) (id in SKILLS ? state.skills : state.masteries)[id] = pointsFor(id, level) + 1e-6;
}

const asList = (counts) => Object.entries(counts).map(([id, n]) => ({ id, n }));

function must(result) {
  if (!result.ok) throw new Error(result.why);
  return result;
}

/** The XP at which a level starts. */
export function xpAt(level) {
  let xp = 0;
  for (let n = 1; n < level; n++) xp += xpToNext(n);
  return xp;
}

/** Everything a list of supplies takes from storage, with the rounds that fill its magazines. */
export function stockFor(supplies) {
  const stock = { ...supplies };
  for (const [id, n] of Object.entries(supplies)) {
    const { type, ammo, rounds } = ITEMS[id];
    if (type === 'mag' && ammo !== 'cell') stock[`r_${ammo}`] = (stock[`r_${ammo}`] ?? 0) + n * rounds;
  }
  return stock;
}

/** A runner at home who has bought, packed and loaded what the scenario lists, with these skill `levels` and share of `health`. */
export function prepare({ level, gear = [], rig = {}, pack = {}, levels = {}, health = 1, toolRarity = 0 }) {
  const state = newState(1, 0);
  state.xp = xpAt(level);
  teach(state, levels);
  for (const part of Object.values(state.body.parts)) part.hp *= health;
  if (!gear.length) return state;
  for (const slot of Object.keys(state.equipped)) if (state.equipped[slot]) must(unequip(state, slot)); // the kit
  state.cash = 1e6;
  for (const id of gear) {
    must(buy(state, id, 1));
    must(equip(state, state.equipment.at(-1).uid));
  }
  if (toolRarity) state.equipped.tool.rarity = toolRarity;
  for (const { id, n } of asList(stockFor({ ...rig, ...pack }))) must(buy(state, id, n));
  must(saveLoadout(state, asList(rig), asList(pack)));
  loadAll(state);
  state.cash = 0;
  return state;
}

/** Seconds it takes at home to fill two spare magazines for each of the scenario's guns, and the ones in them, from empty. */
export function loadingTime(scenario) {
  const mags = scenario.gear.filter((id) => GUNS[id]).map((id) => `m_${GUNS[id].ammo}`);
  const state = prepare({ ...scenario, rig: Object.fromEntries(mags.map((id) => [id, 2])) });
  for (const { loaded } of carriedGuns(state)) loaded.rounds = 0;
  state.filled = {};
  for (const id of mags) state.items[`r_${ITEMS[id].ammo}`] = 1000;
  return loadingLeft(state);
}

/** Whether nothing slows this runner's searching: no hurt arms and no heavy helmet. */
const isUnhindered = ({ run, body }) => penalties(body).search === 1 && run.stats.search.drops === 1;

/** Whether the runner stands at the exit, waiting to be let out. The game calls that walking too. */
const isLeaving = isAtExit;

/** Notes what is found, and how long finding it takes. */
function newNotes() {
  return {
    searching: 0, // seconds
    walking: 0,
    longestWalk: 0, // seconds of walking with nothing in between
    containers: [], // { stacks, seconds } for each one opened
    longestWait: 0, // seconds without anything opened or identified while searching unhindered
    finds: [0, 0, 0, 0, 0], // loot, guns and gear by rarity. Ammo, magazines and meds are not counted
    guns: 0,
    offers: { made: 0, left: 0 }, // see offerGun
    gear: 0,
  };
}

function noteFind(notes, { id, n, rarity, inst }) {
  if (inst || !RIG_TYPES.includes(ITEMS[id].type)) notes.finds[rarity] += n;
  if (inst && GUNS[id]) notes.guns += 1;
  else if (inst) notes.gear += 1;
}

/**
 * Tries a gun on a copy of the backpack as it is while searching a container that can hold one. Runs find too
 * few guns to tell how many are left behind, so every find in such a container stands in for one, weighted by
 * the chance of a gun there. Guns taken and later dropped for something rarer are not counted.
 */
function offerGun(offers, src, { run, orders }, from) {
  const { type, area } = run.containers.find(({ id }) => id === from);
  const weight = CONTAINERS[type].gun;
  if (!weight) return;
  const gun = foundGun({ uid: 1 }, src, AREAS[area], run.stats.luck + (CONTAINERS[type].luck ?? 0));
  const guard = { keep: orders.keep, loadoutIds: run.brought.pack.map(({ id }) => id) };
  const { left } = addToPack(structuredClone(run.pack), { id: gun.id, n: 1, inst: gun }, guard);
  offers.made += weight;
  offers.left += weight * left;
}

/** Plays the run that is under way to its end. Returns its summary, with the areas, fights and finds seen, and the seconds of `rest` they need. */
export function playRun(state) {
  const { run } = state;
  const fights = [];
  const notes = newNotes();
  const src = { rng: ~run.rng >>> 0 }; // its own, so that the run plays as it would without
  let started = 0;
  let opening = 0;
  let wait = 0;
  let walk = 0;
  let unhindered = false;
  while (state.run) {
    const { phase, search } = run;
    if (phase === 'open' || phase === 'identify') {
      unhindered = isUnhindered(state);
      notes.searching += B.tick;
      wait += B.tick;
      if (phase === 'open') opening += B.tick;
      else if (search.from !== null) notes.containers.at(-1).seconds += B.tick;
    } else [wait, opening] = [0, 0]; // a container left while opening it is not the next one's time
    walk = phase === 'walk' && !isLeaving(run) ? walk + B.tick : 0;
    if (walk) notes.walking += B.tick;
    notes.longestWalk = Math.max(notes.longestWalk, walk);
    for (const event of stepRun(state)) {
      if (event.type === 'fight') started = run.t;
      if (event.type === 'looted') fights.push(run.t - started);
      if (event.type === 'opened') {
        notes.containers.push({ stacks: run.search.stacks.filter((stack) => !isPiece(stack)).length, seconds: opening });
        opening = 0;
      }
      if (event.type === 'identified' && !isPiece(event)) {
        noteFind(notes, event);
        if (event.from !== null) offerGun(notes.offers, src, state, event.from);
      }
      if (event.type === 'opened' || event.type === 'identified') {
        if (unhindered) notes.longestWait = Math.max(notes.longestWait, wait);
        wait = 0;
      }
    }
  }
  const areas = AREAS.map((_, index) => run.containers.some(({ area, open }) => open && area === index));
  return { ...state.last, areas, fights, notes, rest: Math.max(...Object.values(restNeeded(state.body))) };
}

/** A different seed for each run of a set. */
export const seedOf = (seed, n) => (Math.imul(seed, 0x9e3779b1) + Math.imul(n, 0x85ebca6b)) >>> 0;

const sum = (values) => values.reduce((a, b) => a + b, 0);
export const mean = (values) => (values.length ? sum(values) / values.length : 0);

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** How often each key comes up, as shares of the total, most frequent first. */
export function shares(keys) {
  const counts = {};
  for (const key of keys) counts[key] = (counts[key] ?? 0) + 1;
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  return Object.fromEntries(sorted.map(([key, n]) => [key, n / keys.length]));
}

const FULL = [3, 6]; // how many things a container normally holds

/**
 * What a set of runs brought and found, by the summaries from playRun. `value` is the loot and cash brought
 * home, so nothing after a death. `leaving` is the share of all runs for each reason to leave, with `none` for
 * dying before one came up. The rates are per hour of running, over everything that was found, also what
 * was left or lost. `waitShare` is the share of open time spent at home before these runs, by their `waited`
 * seconds; only careers have that.
 */
export function measure(results) {
  const total = (of) => sum(results.map(of));
  const hours = total(({ seconds }) => seconds) / 3600;
  const waited = total((run) => run.waited ?? 0) / 3600;
  const value = total((run) => (run.out ? run.value + run.cash : 0));
  const xp = total((run) => run.xp);
  const containers = results.flatMap(({ notes }) => notes.containers);
  const offers = total(({ notes }) => notes.offers.made);
  const holding = (test) => mean(containers.map(({ stacks }) => Number(test(stacks))));
  return {
    minutes: (hours * 60) / results.length,
    value: value / results.length,
    xp: xp / results.length,
    valuePerHour: value / hours,
    xpPerHour: xp / hours,
    waitShare: waited / (waited + hours),
    searchShare: total(({ notes }) => notes.searching) / 3600 / hours,
    walkShare: total(({ notes }) => notes.walking) / 3600 / hours,
    longestWalk: median(results.map(({ notes }) => notes.longestWalk)),
    longestWait: Math.max(...results.map(({ notes }) => notes.longestWait)),
    containers: containers.length / results.length,
    containerSeconds: median(containers.map(({ seconds }) => seconds)),
    full: holding((n) => n >= FULL[0] && n <= FULL[1]),
    sparse: holding((n) => n < FULL[0]),
    finds: B.search.identify.map((_, rarity) => total(({ notes }) => notes.finds[rarity]) / hours),
    leaving: shares(results.map(({ leaving }) => leaving ?? 'none')),
    guns: total(({ notes }) => notes.guns) / hours,
    gear: total(({ notes }) => notes.gear) / hours,
    gunsLeft: offers ? total(({ notes }) => notes.offers.left) / offers : 0,
  };
}

/**
 * Averages over many runs from the same start, with what `measure` gives. `deaths` is the share of deaths.
 */
export function simulate(scenario, runs, seed) {
  const home = prepare(typeof scenario === 'string' ? SCENARIOS[scenario] : scenario);
  const results = Array.from({ length: runs }, (_, n) => {
    const state = structuredClone(home);
    state.rng = seedOf(seed, n);
    must(go(state, MAP));
    return playRun(state);
  });
  const dead = results.filter(({ out }) => !out);
  return {
    ...measure(results),
    survival: 1 - dead.length / runs,
    medianMinutes: median(results.map(({ seconds }) => seconds / 60)),
    coins: mean(results.map(({ out, coins }) => (out ? coins : 0))),
    deaths: shares(dead.map(({ death }) => death.cause)),
    killers: shares(dead.filter(({ death }) => death.by).map(({ death }) => death.by)),
    areas: Object.fromEntries(AREAS.map(({ place }, index) => [place, mean(results.map(({ areas }) => Number(areas[index])))])),
    kills: mean(results.map(({ kills }) => kills)),
    restSeconds: mean(results.map(({ rest }) => rest)),
    fightSeconds: median(results.flatMap(({ fights }) => fights)),
  };
}

/**
 * What the containers of each area hold, over many of every type, unlocked and locked: how many things, the share that had
 * more than fits, and the share of each rarity and the average worth, both of loot, guns and gear.
 */
export function contents(rolls, seed) {
  const src = { rng: seedOf(seed, 0) };
  return AREAS.flatMap((area) => [false, true].map((locked) => {
    const kinds = Object.entries(area.containers).filter(([type]) => !locked || CONTAINERS[type].lock);
    const all = kinds.flatMap(([type, count]) => Array.from({ length: rolls * count }, () => {
      const found = rollContainer(src, { uid: 1, equipped: {} }, { type, ...(locked && { locked }) }, area, 0);
      const { stacks } = newSearch({ from: 1, group: null }, found, CONTAINERS[type].grid);
      return { stacks, isCut: stacks.length < found.items.length + found.equipment.length };
    }));
    const loot = all.flatMap(({ stacks }) => stacks).filter(({ id, inst }) => inst || !RIG_TYPES.includes(ITEMS[id].type));
    return {
      name: `${area.name}${locked ? ', locked' : ''}`,
      things: mean(all.map(({ stacks }) => stacks.length)),
      cut: mean(all.map(({ isCut }) => Number(isCut))),
      rarities: B.search.identify.map((_, rarity) => loot.filter((stack) => rarityOf(stack) === rarity).length / loot.length),
      value: sum(loot.map(valueOf)) / all.length,
    };
  }));
}
