// Plays many runs through the real rules, to check the balance targets in the spec.
// tools/report.js prints the results against the targets.

import { ITEMS } from '../src/data/items.js';
import { MAPS } from '../src/data/maps.js';
import { buy, equip, go, saveLoadout, unequip } from '../src/sim/home.js';
import { stepRun } from '../src/sim/run.js';
import { xpToNext } from '../src/sim/xp.js';
import { newState } from '../src/state/state.js';

export const MAP = 'blocks';
export const AREAS = MAPS[MAP].areas;

const MID_GEAR = ['helmet1', 'armor1', 'rig1', 'backpack1', 'boots1'];
const MID_AMMO = { m_light: 3, r_light: 60, m_pistol: 1 }; // magazines are packed full
const MID_MEDS = { medkit: 2, bandage: 3, tourniquet: 1 }; // with the ammo, 11 of a small rig's 12 squares
const MID_PACK = { water: 2, beans: 2 };

/** Runs to measure. Without `gear`, the runner has the free kit. */
export const SCENARIOS = {
  kit: { level: 1 },
  mid: { level: 4, gear: ['arifle', 'pistol', ...MID_GEAR], rig: { ...MID_AMMO, ...MID_MEDS }, pack: MID_PACK },
  midNoMeds: { level: 4, gear: ['arifle', 'pistol', ...MID_GEAR], rig: MID_AMMO, pack: MID_PACK },
  // Only the magazine in each gun, and no spare rounds.
  midOneMag: { level: 4, gear: ['arifle', 'pistol', ...MID_GEAR], rig: MID_MEDS, pack: MID_PACK },
};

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

/** A runner at home who has bought and packed what the scenario lists. */
export function prepare({ level, gear = [], rig = {}, pack = {} }) {
  const state = newState(1, 0);
  state.xp = xpAt(level);
  if (!gear.length) return state;
  for (const slot of Object.keys(state.equipped)) if (state.equipped[slot]) must(unequip(state, slot)); // the kit
  state.cash = 1e6;
  for (const id of gear) {
    must(buy(state, id, 1));
    must(equip(state, state.equipment.at(-1).uid));
  }
  for (const { id, n } of asList(stockFor({ ...rig, ...pack }))) must(buy(state, id, n));
  must(saveLoadout(state, asList(rig), asList(pack)));
  state.cash = 0;
  return state;
}

/** Plays the run that is under way to its end. Returns its summary, with the areas and fights seen. */
export function playRun(state) {
  const { run } = state;
  const fights = [];
  let started = 0;
  while (state.run) {
    for (const event of stepRun(state)) {
      if (event.type === 'fight') started = run.t;
      if (event.type === 'looted') fights.push(run.t - started);
    }
  }
  const areas = AREAS.map((_, index) => run.containers.some(({ area, open }) => open && area === index));
  return { ...state.last, areas, fights };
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

/**
 * Averages over many runs from the same start. `value` is the loot and cash brought home, so nothing
 * after a death. `leaving` is the share of all runs, with `none` for dying before a reason came up;
 * `deaths` is the share of deaths.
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
  const minutes = results.map(({ seconds }) => seconds / 60);
  return {
    survival: 1 - dead.length / runs,
    minutes: mean(minutes),
    medianMinutes: median(minutes),
    xp: mean(results.map(({ xp }) => xp)),
    value: mean(results.map(({ out, value, cash }) => (out ? value + cash : 0))),
    coins: mean(results.map(({ out, coins }) => (out ? coins : 0))),
    leaving: { ammo: 0, ...shares(results.map(({ leaving }) => leaving ?? 'none')) },
    deaths: shares(dead.map(({ death }) => death.cause)),
    killers: shares(dead.filter(({ death }) => death.by).map(({ death }) => death.by)),
    areas: Object.fromEntries(AREAS.map(({ place }, index) => [place, mean(results.map(({ areas }) => Number(areas[index])))])),
    kills: mean(results.map(({ kills }) => kills)),
    fightSeconds: median(results.flatMap(({ fights }) => fights)),
  };
}
