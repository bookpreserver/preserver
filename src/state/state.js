// The whole game state, as a new player gets it, and the free basic kit.

import B from '../data/balance.js';
import { newBody } from '../sim/body.js';
import { makeGear, makeGun } from '../sim/equipment.js';
import { bagWith } from '../sim/grid.js';
import { newSkills } from '../sim/skills.js';

const noEquipment = () => ({
  primary: null, sidearm: null, helmet: null, armor: null, rig: null, backpack: null, boots: null, tool: null,
});

/** The kit's gun, fully loaded, and gear, as a full set of equipment slots. */
export function kitEquipment(state) {
  const equipped = noEquipment();
  for (const [slot, id] of Object.entries(B.kit.guns)) equipped[slot] = { ...makeGun(state, state, id, 0), kit: true };
  for (const [slot, id] of Object.entries(B.kit.gear)) equipped[slot] = { ...makeGear(state, state, id, 0), kit: true };
  return equipped;
}

const stacks = (counts) => Object.entries(counts).map(([id, n]) => ({ id, n }));

/**
 * The kit's supplies, ready for beginRun, with places that fit any backpack and rig, or none. `kit` marks
 * what is taken back if it returns unused.
 */
export function kitSupplies() {
  const { rig, pack } = B.kit;
  return { rig: bagWith(B.grid.rig, stacks(rig)).stacks, pack: bagWith(B.grid.pack, stacks(pack)).stacks, kit: { ...rig, ...pack } };
}

export function newState(seed, now) {
  const state = {
    version: 4,
    uid: 1,
    rng: seed >>> 0,
    at: now,
    cash: B.start.cash,
    coins: 0,
    xp: 0,
    streak: 0,
    seen: {}, // ids of items found at least once
    ...newSkills(), // skills and masteries: the points in each
    body: newBody(),
    equipped: noEquipment(),
    items: {}, // how many of each, with all magazines but only loose rounds
    filled: {}, // magazine id: the rounds in those that hold any, fullest first
    loading: 0, // seconds already spent on the next round to load
    equipment: [],
    cells: [], // seconds until charged, one per cell
    loadout: null,
    orders: { keep: { ids: [], types: [] }, leaveAt: B.start.leaveAt, deeper: B.start.deeper },
    again: false,
    againOff: null, // why run again switched itself off
    // healedWith: what was used at home since the last run, see treat.js
    run: null,
    last: null, // the latest run's summary
  };
  state.equipped = kitEquipment(state);
  return state;
}
