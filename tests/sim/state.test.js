import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kitSupplies, newState } from '../../src/state/state.js';
import { newBody } from '../../src/sim/body.js';

test('a new state has the shared shape, $50, full health and the free kit equipped', () => {
  const state = newState(7, 1234);
  const { equipped, ...rest } = state;
  assert.deepEqual(rest, {
    version: 4, uid: 4, rng: 7, at: 1234, cash: 50, coins: 0, xp: 0, streak: 0, seen: {},
    skills: { loot: 0, mags: 0, strength: 0, endurance: 0 },
    masteries: { pistol: 0, smg: 0, rifle: 0, marksman: 0, shotgun: 0, lmg: 0, energy: 0 },
    body: newBody(), items: {}, filled: {}, loading: 0, equipment: [], cells: [],
    loadout: null, orders: { keep: { ids: [], types: [] }, leaveAt: 35, deeper: 'healthy' },
    again: false, againOff: null, run: null, last: null,
  });
  const common = { rarity: 0, perks: [], bonus: null, kit: true };
  assert.deepEqual(equipped, {
    primary: null,
    sidearm: { uid: 1, id: 'pistol', ...common, loaded: { size: 18, rounds: 18 } },
    helmet: null, armor: null, rig: null,
    backpack: { uid: 2, id: 'backpack1', ...common },
    boots: { uid: 3, id: 'boots1', ...common },
    tool: null,
  });
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
});

test('the kit supplies are 36 rounds, a bandage, a water and a stale bread, counted as kit, and have their places', () => {
  assert.deepEqual(kitSupplies(), {
    rig: [{ id: 'r_pistol', n: 36, x: 0, y: 0 }, { id: 'bandage', n: 1, x: 1, y: 0 }],
    pack: [{ id: 'water', n: 1, x: 0, y: 0 }, { id: 'bread', n: 1, x: 1, y: 0 }],
    kit: { r_pistol: 36, bandage: 1, water: 1, bread: 1 },
  });
});
