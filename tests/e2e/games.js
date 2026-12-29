// Saved games for the browser tests, played forward to where a test starts.

import { makeGear, makeGun } from '../../src/sim/equipment.js';
import { place } from '../../src/sim/grid.js';
import { go } from '../../src/sim/home.js';
import { stepRun } from '../../src/sim/run.js';
import { xpToNext } from '../../src/sim/xp.js';
import { newState } from '../../src/state/state.js';

const TOO_LONG = 40000; // ticks

/** A saved game that was last open just now. */
export function game(change = () => {}, seed = 1) {
  const state = newState(seed, Date.now());
  change(state);
  return state;
}

/** A game with a run played until `until(state, events of the latest tick)` holds. */
export function running(until, change, seed) {
  const state = game(change, seed);
  const { ok, why } = go(state, 'blocks');
  if (!ok) throw new Error(why);
  for (let ticks = 0; ticks < TOO_LONG && state.run; ticks++) {
    if (until(state, stepRun(state))) return state;
  }
  throw new Error('the run ended first');
}

/** Finds a seed whose run gets to `until`. */
export function anyRunning(until, change) {
  for (let seed = 1; seed < 200; seed++) {
    try {
      return running(until, change, seed);
    } catch { /* that one ended first */ }
  }
  throw new Error('no run gets there');
}

/** The first seed whose whole free kit run is as wanted: `isWanted(summary, events)`. */
export function seedOf(isWanted) {
  for (let seed = 1; seed < 1000; seed++) {
    const state = game(() => {}, seed);
    const events = [];
    go(state, 'blocks');
    for (let ticks = 0; ticks < TOO_LONG && state.run; ticks++) events.push(...stepRun(state));
    if (state.last && isWanted(state.last, events)) return seed;
  }
  throw new Error('no run is like that');
}

export const levelXp = (level) => Array.from({ length: level - 1 }, (_, i) => xpToNext(i + 1)).reduce((sum, n) => sum + n, 0);

/** Equips a level 12 runner well. `gun` is the primary. */
export const equipped = (gun = 'arifle') => (state) => {
  state.xp = levelXp(12) + 900;
  state.cash = 4210;
  state.equipped.primary = makeGun(state, state, gun, 2);
  state.equipped.sidearm = makeGun(state, state, 'pistol', 1);
  for (const id of ['helmet2', 'armor2', 'rig3', 'backpack2', 'boots2', 'tool1']) {
    state.equipped[id.slice(0, -1)] = makeGear(state, state, id, 1);
  }
  Object.assign(state.items, {
    m_light: 3, r_light: 120, r_shell: 60, m_pistol: 2, r_pistol: 60, cell: 5,
    bandage: 3, tourniquet: 2, medkit: 2, splint: 1, painkiller: 1, water: 3, beans: 3,
  });
};

/** Fills the backpack with common things, so that the next find is swapped in or left. */
export function fillPack({ run }) {
  for (const id of ['cloth', 'paper', 'sketch', 'poster', 'zine', 'photo', 'coin', 'phone', 'scrapm', 'wire', 'badge', 'fuel', 'spud', 'cseed', 'comic', 'atlas', 'cassette']) {
    place(run.pack, { id, n: 1 });
  }
}
