import { test } from 'node:test';
import assert from 'node:assert/strict';
import B from '../../src/data/balance.js';
import { GEAR } from '../../src/data/gear.js';
import { GUNS } from '../../src/data/guns.js';
import { ITEMS } from '../../src/data/items.js';
import { MAPS } from '../../src/data/maps.js';
import { restNeeded, shouldLeave, total } from '../../src/sim/body.js';
import { makeGear, makeGun, runnerStats, sellPrice } from '../../src/sim/equipment.js';
import { isValid } from '../../src/sim/grid.js';
import {
  buy, checkGo, confirmsSale, defaultLoadout, eatAndDrink, eatRefusal, equip, fitsLoadout, go, healedText, itemSellPrice, KEEP_TYPES, healAll, healRefusal, kitOffered, learnXp, recoverHome,
  packPlan, previewLoadout, refill, saveLoadout, sellEquipment, sellItem, setAgain, setDeeper, setKeep, setLeaveAt, shopStock, takeKit, treatAtHome, tryAgain, usedBeforeText,
  unequip, use, waitingFor,
} from '../../src/sim/home.js';
import { loadAll } from '../../src/sim/loading.js';
import { cellTimeLeft } from '../../src/sim/rig.js';
import { finishRun, stepRun } from '../../src/sim/run.js';
import { levelOf, xpToNext } from '../../src/sim/xp.js';
import { kitSupplies, newState } from '../../src/state/state.js';

const KIT_SUPPLIES = { ...B.kit.rig, ...B.kit.pack };
const LOCKED = 'You cannot change that during a run.';
const refused = (why) => ({ ok: false, why });

/** An action that must be refused with this reason and change nothing. */
function assertRefused(state, action, why) {
  const before = structuredClone(state);
  assert.deepEqual(action(state), refused(why));
  assert.deepEqual(state, before);
}

/** A runner with these guns and gear (no kit) and these items in storage. */
function owner(ids = [], items = {}) {
  const state = newState(1, 0);
  for (const slot of Object.keys(state.equipped)) state.equipped[slot] = null;
  for (const id of ids) wear(state, id);
  Object.assign(state.items, items);
  return state;
}

function wear(state, id, rarity = 0) {
  const inst = GUNS[id] ? makeGun(state, state, id, rarity) : makeGear(state, state, id, rarity);
  state.equipped[(GUNS[id] ?? GEAR[id]).slot] = inst;
  return inst;
}

function store(state, id, rarity = 0) {
  const inst = GUNS[id] ? makeGun(state, state, id, rarity) : makeGear(state, state, id, rarity);
  state.equipment.push(inst);
  return inst;
}

function atLevel(state, level) {
  state.xp = 0;
  for (let n = 1; n < level; n++) state.xp += xpToNext(n);
  assert.equal(levelOf(state.xp).level, level);
  return state;
}

const load = (gun, rounds, size = gun.loaded.size) => { gun.loaded = { size, rounds }; };
/** What is in a bag, whose places have to be valid. */
function packed(bag) {
  assert.ok(isValid(bag));
  return bag.stacks.map(({ x, y, turned, ...stack }) => stack);
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

// --- Go ---

test('new game can go straight away', () => {
  const state = newState(1, 0);
  assert.ok(go(state, 'blocks').ok);
  assert.deepEqual(packed(state.run.rig), [{ id: 'r_pistol', n: 36 }, { id: 'bandage', n: 1 }]);
  assert.deepEqual(packed(state.run.pack), [{ id: 'water', n: 1 }, { id: 'bread', n: 1 }]);
  assert.deepEqual(state.run.brought.kit, KIT_SUPPLIES);
});

test('go refuses a gun with no usable ammo and says what is missing', () => {
  const cases = [
    ['arifle', { m_light: 2 }, 'Your Assault rifle has no light rounds.'],
    ['arifle', { r_light: 9 }, 'Your Assault rifle has no light magazine.'],
    ['pistol', {}, 'Your Pistol has no pistol rounds.'],
    ['pump', {}, 'Your Pump shotgun has no shells.'],
    ['lrifle', {}, 'Your Laser rifle has no charged cells.'],
  ];
  for (const [id, items, why] of cases) {
    const state = owner([id], items);
    const gun = state.equipped[GUNS[id].slot];
    gun.loaded = id === 'pump' ? { size: 6, rounds: 0 } : null;
    assertRefused(state, (s) => go(s, 'blocks'), why);
  }
});

test('a railgun with one round left cannot fire, so it counts as empty', () => {
  const state = owner(['rail']);
  load(state.equipped.primary, 1);
  assertRefused(state, (s) => go(s, 'blocks'), 'Your Railgun has no charged cells.');
  assert.equal(kitOffered(state), true);
});

test('go refuses with no gun, and on an unknown or locked map', () => {
  assertRefused(owner(['armor1']), (s) => go(s, 'blocks'), 'You have no gun equipped.');
  for (const id of ['nowhere', 'toString', undefined]) {
    assertRefused(newState(1, 0), (s) => go(s, id), 'There is no such map.');
  }
  MAPS.far = { ...MAPS.blocks, id: 'far', name: 'Far blocks', areas: MAPS.blocks.areas.slice(1) };
  try {
    assertRefused(newState(1, 0), (s) => go(s, 'far'), 'Far blocks opens at level 2.');
    assert.ok(go(atLevel(newState(1, 0), 2), 'far').ok);
  } finally {
    delete MAPS.far;
  }
});

test('one empty gun is only a note when the other works', () => {
  const state = owner(['arifle', 'pistol']);
  load(state.equipped.sidearm, 0);
  const result = go(state, 'blocks');
  assert.ok(result.ok);
  assert.match(result.note, /^Your Pistol has no pistol rounds\./);
  assert.deepEqual(result.missing, [{ id: 'r_pistol', n: 18 }]);
});

test('a second go while running does nothing', () => {
  const state = newState(1, 0);
  go(state, 'blocks');
  assertRefused(state, (s) => go(s, 'blocks'), 'Already on a run.');
});

test('go never puts on gear, but says what the loadout lacks', () => {
  const state = owner(['arifle', 'helmet1']);
  saveLoadout(state, [], []);
  unequip(state, 'helmet');
  const result = go(state, 'blocks');
  assert.equal(state.equipped.helmet, null);
  assert.deepEqual(result.missing, [{ slot: 'helmet', id: 'helmet1', rarity: 0 }]);
  assert.equal(result.note, 'Short of Common Level 1 helmet.');
});

// --- Locks ---

test('equipment, treatment, keep list and leave setting are locked during a run; buying and selling are not', () => {
  const state = newState(1, 0);
  const spare = store(state, 'smg');
  const spare2 = store(state, 'helmet1');
  Object.assign(state.items, { bandage: 1, beans: 1, poetry: 1, oil: 1, water: 1 });
  state.body.food = 10;
  state.body.parts.armL.bleed = 1;
  go(state, 'blocks');
  const locked = [
    (s) => equip(s, spare.uid), (s) => unequip(s, 'sidearm'), (s) => use(s, 'beans'), (s) => use(s, 'water'),
    (s) => use(s, 'bandage', 'armL'), (s) => setKeep(s, 'id', 'beans', true), (s) => setLeaveAt(s, 50),
    (s) => setDeeper(s, 'never'), (s) => saveLoadout(s, [], []), refill, takeKit,
  ];
  for (const action of locked) assertRefused(state, action, LOCKED);

  assert.ok(buy(state, 'bandage', 1).ok);
  assert.ok(sellItem(state, 'beans', 1).ok);
  assert.ok(sellEquipment(state, spare2.uid).ok);
  assert.ok(use(state, 'poetry').ok);
  assert.ok(use(state, 'oil').ok);
  assert.ok(setAgain(state, true).ok);
});

test('levelling up by reading during a run does not open areas on that run', () => {
  const state = newState(3, 0);
  state.items.gutenberg = 200;
  go(state, 'blocks');
  while (state.items.gutenberg) use(state, 'gutenberg');
  assert.ok(levelOf(state.xp).level >= 12);
  const { run } = state;
  for (const box of run.containers) box.open = box.area === 0; // time to choose the next area
  stepRun(state);
  assert.deepEqual(run.skipped, { 1: 'level', 2: 'level', 3: 'level' });
  assert.equal(run.leaving, 'clear');
});

// --- Refill and packing ---

test('refill says the loadout is complete before its magazines are loaded, which takes time', () => {
  const state = owner(['arifle', 'rig1'], { r_light: 100, m_light: 3 });
  load(state.equipped.primary, 12);
  saveLoadout(state, [{ id: 'm_light', n: 2 }, { id: 'r_light', n: 10 }], []);
  assert.deepEqual(refill(state), { ok: true, missing: [] });
  assert.deepEqual([state.equipped.primary.loaded.rounds, state.items], [12, { r_light: 100, m_light: 3 }]);
  loadAll(state);
  assert.deepEqual(state.equipped.primary.loaded, { size: 30, rounds: 30 });
  assert.deepEqual([state.items, state.filled], [{ r_light: 10, m_light: 3 }, { m_light: [30, 30, 12] }]); // supplies stay in storage until go

  assert.deepEqual(go(state, 'blocks'), { ok: true, missing: [] });
  assert.deepEqual(packed(state.run.rig), [{ id: 'm_light', n: 2, rounds: [30, 30] }, { id: 'r_light', n: 10 }]);
  assert.deepEqual([state.items, state.filled], [{ m_light: 1 }, { m_light: [12] }]);
});

test('loading takes the largest magazine, shells and charged cells, and puts a used cell on charge', () => {
  const state = owner(['arifle'], { r_light: 70, m_light: 1, m_light_x: 1 });
  state.equipped.primary.loaded = null;
  saveLoadout(state, [], []);
  refill(state);
  assert.deepEqual([state.equipped.primary.loaded, state.items], [{ size: 60, rounds: 0 }, { r_light: 70, m_light: 1 }]);
  loadAll(state);
  assert.deepEqual(state.equipped.primary.loaded, { size: 60, rounds: 60 });
  assert.deepEqual([state.items, state.filled], [{ m_light: 1 }, { m_light: [10] }]);

  const pump = owner(['pump'], { r_shell: 10 });
  load(pump.equipped.primary, 2);
  saveLoadout(pump, [], []);
  refill(pump);
  loadAll(pump);
  assert.equal(pump.equipped.primary.loaded.rounds, 6);
  assert.deepEqual(pump.items, { r_shell: 6 });

  const laser = owner(['lrifle'], { cell: 1 });
  load(laser.equipped.primary, 5);
  saveLoadout(laser, [], []);
  refill(laser);
  assert.deepEqual(laser.equipped.primary.loaded, { size: 20, rounds: 20 });
  assert.deepEqual([laser.items, laser.cells], [{}, [450]]);
});

test('refill replaces lost gear with the same item: same rarity first, then the lowest', () => {
  const state = owner(['arifle']);
  wear(state, 'helmet1', 1);
  wear(state, 'boots1', 2);
  saveLoadout(state, [], []);
  state.equipped.helmet = null;
  state.equipped.boots = null;
  store(state, 'helmet1', 0);
  const sameHelmet = store(state, 'helmet1', 1);
  store(state, 'boots1', 3);
  const lowBoots = store(state, 'boots1', 1);
  store(state, 'boots2', 0);
  const result = refill(state);
  assert.equal(state.equipped.helmet, sameHelmet);
  assert.equal(state.equipped.boots, lowBoots);
  assert.equal(state.equipment.length, 3);
  assert.deepEqual(result, { ok: true, missing: [], note: 'Put on Uncommon Light boots instead of Rare.' });
});

/** A runner who lost a full loadout, took the kit and has a spare of everything named in storage. */
function kitted(spares, items) {
  const state = owner(['arifle', 'hcannon', 'backpack2', 'boots2']);
  saveLoadout(state, [], []);
  for (const slot of Object.keys(state.equipped)) state.equipped[slot] = null;
  assert.ok(takeKit(state).ok);
  for (const id of spares) {
    const spare = store(state, id);
    if (spare.loaded) load(spare, 0);
  }
  Object.assign(state.items, items);
  return state;
}

const wornIds = ({ equipped }) => Object.fromEntries(
  Object.entries(equipped).filter(([, inst]) => inst).map(([slot, { id, kit }]) => [slot, kit ? `kit ${id}` : id]),
);

test('refill replaces kit items with the real ones', () => {
  const state = kitted(['arifle', 'hcannon', 'backpack2', 'boots2'], { r_light: 30, r_heavy: 10 });
  assert.deepEqual(refill(state), { ok: true, missing: [] });
  assert.deepEqual(wornIds(state), { primary: 'arifle', sidearm: 'hcannon', backpack: 'backpack2', boots: 'boots2' });
  assert.deepEqual([state.equipment, state.items], [[], { r_light: 30, r_heavy: 10 }]); // still to be loaded
});

test('refill lists loadout gear the player does not own, and keeps the kit item there', () => {
  const state = kitted(['arifle', 'boots2'], { r_light: 30 });
  assert.deepEqual(refill(state).missing, [
    { slot: 'sidearm', id: 'hcannon', rarity: 0 }, { slot: 'backpack', id: 'backpack2', rarity: 0 },
  ]);
  assert.deepEqual(wornIds(state), { primary: 'arifle', sidearm: 'kit pistol', backpack: 'kit backpack1', boots: 'boots2' });
  assert.deepEqual(go(state, 'blocks'), { ok: true, missing: [] }); // kit gear is no shortage by itself
});

test('refill keeps the kit gun if no usable gun would be left', () => {
  const state = kitted(['arifle', 'hcannon'], {});
  const result = refill(state);
  assert.deepEqual(wornIds(state), { primary: 'arifle', sidearm: 'kit pistol', backpack: 'kit backpack1', boots: 'kit boots1' });
  assert.deepEqual(state.equipment.map(({ id }) => id), ['hcannon']);
  assert.deepEqual(result.missing, [
    { slot: 'backpack', id: 'backpack2', rarity: 0 }, { slot: 'boots', id: 'boots2', rarity: 0 },
    { id: 'r_light', n: 30 }, { id: 'r_heavy', n: 10 },
  ]);
  assert.match(result.note, /^Kept the free kit gun\. Your Hand cannon has no heavy rounds\./);
  assert.ok(go(state, 'blocks').ok);

  // Another usable gun is enough to give it up.
  const armed = kitted(['arifle', 'hcannon'], { r_light: 30 });
  refill(armed);
  assert.equal(armed.equipped.sidearm.id, 'hcannon');
  assert.ok(go(armed, 'blocks').ok);
});

test('refill never replaces gear already worn, and needs a saved loadout', () => {
  assertRefused(owner(['arifle']), refill, 'Save a loadout first.');
  const state = owner(['arifle']);
  saveLoadout(state, [], []);
  const smg = wear(state, 'smg');
  store(state, 'arifle');
  assert.deepEqual(refill(state), { ok: true, missing: [] });
  assert.equal(state.equipped.primary, smg);
});

test('refill that is short lists what is missing and still packs the rest', () => {
  const state = owner(['arifle', 'helmet1'], { r_light: 40, m_light: 2, bandage: 1, beans: 1 });
  saveLoadout(state, [{ id: 'm_light', n: 3 }, { id: 'bandage', n: 2 }, { id: 'medkit', n: 1 }], [{ id: 'beans', n: 3 }]);
  state.equipped.helmet = null;
  const missing = [
    { slot: 'helmet', id: 'helmet1', rarity: 0 }, { id: 'm_light', n: 1 }, { id: 'r_light', n: 20 },
    { id: 'bandage', n: 1 }, { id: 'medkit', n: 1 }, { id: 'beans', n: 2 },
  ];
  const note = 'Short of Common Level 1 helmet, light magazine ×1, light rounds ×20, bandage ×1, medkit ×1 and canned beans ×2.';
  assert.deepEqual(refill(state), { ok: true, missing, note });
  loadAll(state);
  assert.deepEqual(go(state, 'blocks'), { ok: true, missing, note });
  assert.deepEqual(packed(state.run.rig), [{ id: 'm_light', n: 2, rounds: [30, 10] }, { id: 'bandage', n: 1 }]);
  assert.deepEqual(packed(state.run.pack), [{ id: 'beans', n: 1 }]);
  assert.deepEqual(state.items, {});
});

test('a smaller rig than the loadout needs packs what fits and says so', () => {
  const state = owner(['arifle', 'rig1'], { r_light: 500, m_light: 6, bandage: 9 });
  assert.ok(saveLoadout(state, [{ id: 'bandage', n: 9 }, { id: 'r_light', n: 120 }, { id: 'm_light', n: 6 }], []).ok);
  unequip(state, 'rig');
  state.loadout.gear = {};
  loadAll(state);
  const result = go(state, 'blocks');
  assert.deepEqual(result, { ok: true, missing: [], note: 'Your rig is too small for light rounds ×60.' });
  assert.deepEqual(packed(state.run.rig), [
    { id: 'm_light', n: 3, rounds: [30, 30, 30] }, { id: 'm_light', n: 3, rounds: [30, 30, 30] },
    { id: 'bandage', n: 3 }, { id: 'bandage', n: 3 }, { id: 'bandage', n: 3 }, { id: 'r_light', n: 60 },
  ]);
  assert.deepEqual(state.items, { r_light: 260 });
});

test('saveLoadout stores ids and rarities without the kit, and checks the lists', () => {
  const state = newState(1, 0);
  wear(state, 'arifle', 2);
  const twice = [{ id: 'bandage', n: 1 }, { id: 'bandage', n: 2 }];
  assert.ok(saveLoadout(state, twice, [{ id: 'beans', n: 80 }]).ok);
  assert.deepEqual(state.loadout, {
    gear: { primary: { id: 'arifle', rarity: 2 } }, rig: [{ id: 'bandage', n: 3 }], pack: [{ id: 'beans', n: 80 }],
  });
  const cases = [
    [[{ id: 'beans', n: 1 }], [], 'Only ammo, magazines and meds go in the rig.'],
    [[], [{ id: 'bandage', n: 1 }], 'Only food and drink go in the backpack.'],
    [[], [{ id: 'oil', n: 1 }], 'Only food and drink go in the backpack.'],
    [[{ id: 'bandage', n: 25 }], [], 'That does not fit in your rig. It needs room for bandage ×25, which you are short of.'],
    [[{ id: 'medkit', n: 6 }, { id: 'bandage', n: 1 }], [], 'That does not fit in your rig. It needs room for medkit ×6 and bandage ×1, which you are short of.'],
    [[], [{ id: 'beans', n: 81 }], 'That does not fit in your backpack. It needs room for canned beans ×81, which you are short of.'],
    [[{ id: 'nothing', n: 1 }], [], 'There is no such item.'],
    [[{ id: 'bandage', n: 0 }], [], 'Choose how many of each to pack.'],
    [[{ id: 'bandage', n: 1.5 }], [], 'Choose how many of each to pack.'],
    [[], [{ id: 'beans', n: NaN }], 'Choose how many of each to pack.'],
  ];
  for (const [rig, pack, why] of cases) assertRefused(state, (s) => saveLoadout(s, rig, pack), why);
});

test('with no saved loadout, go packs the sensible default', () => {
  const state = owner(['arifle', 'lpistol', 'rig3'], {
    r_light: 200, m_light: 1, m_light_x: 1, m_pistol: 4, r_pistol: 50, cell: 3,
    bandage: 5, medkit: 2, bread: 4, whisky: 1, water: 3, coffee: 1, oil: 2,
  });
  const wanted = {
    rig: [
      { id: 'm_light_x', n: 1 }, { id: 'm_light', n: 1 }, { id: 'cell', n: 2 }, { id: 'r_light', n: 60 },
      { id: 'medkit', n: 1 }, { id: 'bandage', n: 1 },
    ],
    pack: [{ id: 'water', n: 1 }, { id: 'bread', n: 1 }],
  };
  assert.deepEqual(defaultLoadout(state), wanted);
  loadAll(state);
  assert.deepEqual(defaultLoadout(state), wanted);
  assert.deepEqual(go(state, 'blocks'), { ok: true, missing: [] });
  assert.deepEqual(packed(state.run.rig)[0], { id: 'm_light_x', n: 1, rounds: [60] });
  assert.deepEqual(packed(state.run.rig)[2], { id: 'cell', n: 2, rounds: [20, 20] });
  assert.deepEqual(packed(state.run.pack), wanted.pack);
});

test('the default is never short and stops at what fits', () => {
  const few = owner(['arifle'], { r_light: 40, m_light: 5 });
  assert.deepEqual(defaultLoadout(few), { rig: [{ id: 'm_light', n: 2 }], pack: [] });
  loadAll(few);
  assert.deepEqual(go(few, 'blocks'), { ok: true, missing: [] });
  assert.deepEqual(packed(few.run.rig), [{ id: 'm_light', n: 2, rounds: [30, 10] }]);

  const full = owner(['arifle'], {
    r_light: 400, m_light: 5, bandage: 1, tourniquet: 1, medkit: 1, splint: 1, painkiller: 1, surgery: 1,
  });
  // 2 squares of magazines, 1 of rounds, 1 for the tourniquet and 4 for the medkit.
  assert.deepEqual(defaultLoadout(full).rig.map(({ id }) => id), ['m_light', 'r_light', 'tourniquet', 'medkit']);
  loadAll(full);
  assert.deepEqual(go(full, 'blocks'), { ok: true, missing: [] });
});

// --- The kit ---

test('kit is offered only with no loadable gun; it cannot be sold, stored or farmed', () => {
  const state = newState(1, 0);
  assert.equal(kitOffered(state), false);
  assertRefused(state, takeKit, 'You already have a gun you can load.');
  assertRefused(state, (s) => sellEquipment(s, s.equipped.sidearm.uid), 'The free kit cannot be sold.');

  for (const slot of ['sidearm', 'backpack', 'boots']) assert.ok(unequip(state, slot).ok);
  assert.deepEqual([state.equipment, state.items], [[], {}]);
  assert.equal(kitOffered(state), true);
  const stored = store(state, 'smg');
  assert.equal(kitOffered(state), false);
  load(stored, 0);
  assert.equal(kitOffered(state), true);
  state.items.r_pistol = 1;
  assert.equal(kitOffered(state), false);

  // Take the kit and get out without firing, 10 times: only finds may be left.
  const farmer = owner();
  for (let i = 1; i <= 10; i++) {
    const saved = farmer.items; // set aside, as rounds make the kit unavailable
    farmer.items = {};
    assert.ok(takeKit(farmer).ok);
    farmer.items = saved;
    assert.ok(go(farmer, 'blocks').ok);
    farmer.run.rig.stacks[0].n += 3; // found on the run
    finishRun(farmer, 'out');
    for (const slot of ['sidearm', 'backpack', 'boots']) unequip(farmer, slot);
    assert.deepEqual([farmer.items, farmer.equipment], [{ r_pistol: 3 * i }, []]);
  }
});

test('a kit gun is topped up for free only while no other gun can be loaded', () => {
  const state = newState(1, 0);
  state.items = { r_pistol: 5, bandage: 4 };
  saveLoadout(state, [{ id: 'bandage', n: 4 }], []);
  load(state.equipped.sidearm, 2);
  const result = go(state, 'blocks');
  assert.deepEqual(result, { ok: true, missing: [], note: 'The free kit brings its own supplies. Your loadout stays in storage.' });
  assert.equal(state.equipped.sidearm.loaded.rounds, 18);
  assert.deepEqual(state.items, { r_pistol: 5, bandage: 4 });

  const both = newState(1, 0);
  wear(both, 'arifle');
  both.items = { r_pistol: 5, r_shell: 1 };
  load(both.equipped.sidearm, 2);
  assert.deepEqual(go(both, 'blocks'), { ok: true, missing: [] }); // a kit gun is no part of the loadout
  assert.equal(both.equipped.sidearm.loaded.rounds, 2); // storage never fills a kit gun
  assert.deepEqual([both.run.brought.kit, both.items], [undefined, { r_shell: 1 }]);
});

test("a kit gun comes home with no more than it left with, so the player's own ammo never vanishes in it", () => {
  const state = newState(1, 0);
  wear(state, 'smg');
  load(state.equipped.sidearm, 4);
  Object.assign(state.items, { r_pistol: 60, m_pistol_x: 1 });
  saveLoadout(state, [{ id: 'm_pistol_x', n: 1 }, { id: 'r_pistol', n: 24 }], []);
  loadAll(state);
  assert.deepEqual(state.filled, { m_pistol_x: [36] });
  go(state, 'blocks');
  // On the run, the kit pistol took the extended magazine and its own went into the rig.
  load(state.equipped.sidearm, 36, 36);
  state.run.rig.stacks = [{ id: 'm_pistol', n: 1, rounds: [4] }, { id: 'r_pistol', n: 24 }];
  finishRun(state, 'out');
  assert.deepEqual(state.equipped.sidearm.loaded, { size: 18, rounds: 4 });
  assert.deepEqual([state.items, state.filled], [{ r_pistol: 24, m_pistol_x: 1 }, { m_pistol_x: [36] }]);
  unequip(state, 'sidearm');
  assert.deepEqual([state.items, state.filled], [{ r_pistol: 24, m_pistol_x: 1 }, { m_pistol_x: [36] }]);
});

test('rounds of the player that refilled a kit gun come home, and only free ones not yet fired stay in it', () => {
  const state = newState(4, 0);
  wear(state, 'smg');
  load(state.equipped.sidearm, 5);
  state.items.r_pistol = 42;
  saveLoadout(state, [{ id: 'r_pistol', n: 42 }], []);
  go(state, 'blocks');
  assert.equal(state.run.brought.kit, undefined);
  const { primary: smg, sidearm } = state.equipped;

  // With the SMG dry, the kit pistol does the shooting.
  const [group] = state.run.groups;
  group.guards = [{ kind: 'drone', hp: 15 }];
  Object.assign(state.run, { pos: [group.x, group.y], groups: [group] });
  load(smg, 0);
  state.run.rig.stacks = [];
  while (!group.done) stepRun(state);
  const fired = 5 - sidearm.loaded.rounds;
  assert.ok(fired > 0 && fired < 5, `${fired} fired`);

  // Between fights it is filled up from the 42 rounds in the rig.
  load(smg, 18);
  load(sidearm, 18);
  state.run.rig.stacks = [{ id: 'r_pistol', n: 42 - 13 - fired }];
  finishRun(state, 'out');
  assert.equal(sidearm.loaded.rounds, 5 - fired);
  unequip(state, 'sidearm');
  assert.deepEqual([state.items.r_pistol, smg.loaded.rounds], [42, 18]);
});

test('takeKit stores guns that cannot be loaded and otherwise fills only empty slots', () => {
  const state = owner(['hcannon', 'boots2']);
  load(state.equipped.sidearm, 0);
  const { sidearm, boots } = state.equipped;
  assert.ok(takeKit(state).ok);
  assert.deepEqual(state.equipment, [sidearm]);
  assert.equal(state.equipped.boots, boots);
  assert.deepEqual([state.equipped.sidearm.kit, state.equipped.backpack.kit], [true, true]);
});

const EMPTY_RIFLE = 'Your Assault rifle is empty and would be lost on death.';

test('an unloadable primary next to an empty kit pistol can go, with the kit supplies', () => {
  const state = owner(['arifle'], { m_light: 1 });
  load(state.equipped.primary, 0);
  state.equipped.sidearm = { ...makeGun(state, state, 'pistol', 0), kit: true };
  load(state.equipped.sidearm, 0);
  const { uid } = state.equipped.primary;
  assert.deepEqual(go(state, 'blocks'), { ok: true, missing: [], note: EMPTY_RIFLE });
  assert.equal(state.equipped.primary.uid, uid);
  assert.equal(state.equipped.sidearm.loaded.rounds, 18);
  assert.deepEqual(state.run.brought.kit, KIT_SUPPLIES);
  assert.deepEqual(state.items, { m_light: 1 });
});

test('an unloadable primary with no kit gun is offered the kit and can go after taking it', () => {
  const state = owner(['arifle']);
  load(state.equipped.primary, 0);
  assertRefused(state, (s) => go(s, 'blocks'), 'Your Assault rifle has no light rounds.');
  assert.equal(kitOffered(state), true);
  assert.ok(takeKit(state).ok);
  assert.deepEqual([state.equipped.primary, state.equipment.map(({ id }) => id)], [null, ['arifle']]); // safe at home
  assert.deepEqual(go(state, 'blocks'), { ok: true, missing: [] });
  assert.deepEqual(state.run.brought.kit, KIT_SUPPLIES);
});

test('an own gun cannot bring home the free kit rounds', () => {
  const state = owner(['smg']);
  load(state.equipped.primary, 0);
  takeKit(state);
  equip(state, state.equipment[0].uid); // worn again, still empty
  go(state, 'blocks');
  state.run.rig.stacks[0].n = 36 - 18 + 5; // 18 went into the SMG and 5 were found
  load(state.equipped.primary, 18);
  finishRun(state, 'out');
  assert.equal((state.items.r_pistol ?? 0) + state.equipped.primary.loaded.rounds, 5);
});

test('no dead ends: after any death a player with nothing can take the kit and go', () => {
  const state = newState(9, 0);
  state.cash = 0;
  for (const cause of ['shot', 'bleed', 'starved']) {
    assert.ok(go(state, 'blocks').ok);
    Object.assign(state.body, { food: 0, water: 0 });
    Object.assign(state.body.parts.chest, { hp: 0, zero: true, last: cause });
    stepRun(state);
    assert.equal(state.last.out, false);
    assert.deepEqual([state.items, state.equipment], [{}, []]);
    assert.equal(kitOffered(state), true);
    assert.ok(takeKit(state).ok);
  }
  assert.ok(go(state, 'blocks').ok);
});

// --- Equipment ---

test('equip swaps with storage; unequip stores; kit items disappear', () => {
  const state = newState(1, 0);
  const pistol = store(state, 'pistol');
  const smg = store(state, 'smg');
  assert.ok(equip(state, pistol.uid).ok);
  assert.equal(state.equipped.sidearm, pistol);
  assert.deepEqual(state.equipment, [smg]);
  equip(state, smg.uid);
  const other = store(state, 'arifle');
  equip(state, other.uid);
  assert.deepEqual(state.equipment, [smg]);
  unequip(state, 'primary');
  assert.deepEqual(state.equipment, [smg, other]);
  assert.equal(state.equipped.primary, null);
  assertRefused(state, (s) => unequip(s, 'primary'), 'There is nothing to take off.');
  assertRefused(state, (s) => unequip(s, 'toString'), 'There is nothing to take off.');
  assertRefused(state, (s) => equip(s, 999), 'That is not in storage.');
});

// --- Shop ---

test('shop: Common by its level, Uncommon three levels later, never Rare or better', () => {
  const equipmentIds = [...Object.keys(GUNS), ...Object.keys(GEAR)];
  for (const level of [1, 4, 18]) {
    const state = atLevel(newState(1, 0), level);
    const stock = shopStock(state);
    for (const id of equipmentIds) {
      const { level: opens, price } = GUNS[id] ?? GEAR[id];
      const lock = (at) => (at > level ? at : null);
      assert.deepEqual(stock.filter((entry) => entry.id === id), [
        { id, rarity: 0, price, locked: lock(opens) },
        { id, rarity: 1, price: Math.round(price * 1.6), locked: lock(opens + 3) },
      ]);
    }
    const supplies = stock.filter(({ id }) => ITEMS[id]);
    for (const id of ['r_shell', 'm_heavy_x', 'cell', 'surgery', 'water', 'bread']) {
      assert.deepEqual(supplies.find((entry) => entry.id === id),
        { id, rarity: ITEMS[id].rarity, price: ITEMS[id].value, locked: null });
    }
    for (const { id } of supplies) {
      assert.ok(['ammo', 'mag', 'med', 'food', 'drink'].includes(ITEMS[id].type), id);
    }
  }
});

test('buying takes the cash and puts it in storage; a gun comes loaded', () => {
  const state = newState(1, 0);
  state.cash = 1000;
  assert.ok(buy(state, 'r_light', 60).ok);
  assert.deepEqual([state.cash, state.items], [940, { r_light: 60 }]);
  assert.ok(buy(state, 'smg', 2).ok);
  assert.equal(state.cash, 780);
  assert.deepEqual(state.equipment.map(({ id, rarity, loaded, kit }) => ({ id, rarity, loaded, kit })),
    Array(2).fill({ id: 'smg', rarity: 0, loaded: { size: 18, rounds: 18 }, kit: false }));

  assertRefused(state, (s) => buy(s, 'smg', 1, 1), 'That opens at level 4.');
  assertRefused(state, (s) => buy(s, 'arifle', 1), 'That opens at level 3.');
  assertRefused(state, (s) => buy(s, 'smg', 1, 2), 'The shop does not sell that.');
  assertRefused(state, (s) => buy(s, 'whisky', 1), 'The shop does not sell that.');
  assertRefused(state, (s) => buy(s, 'medkit', 40), 'You need $20 more.');
  for (const n of [0, -1, 1.5, NaN, Infinity, '2']) {
    assertRefused(state, (s) => buy(s, 'bandage', n), 'Choose how many to buy.');
  }
  atLevel(state, 4);
  assert.ok(buy(state, 'smg', 1, 1).ok);
  assert.equal(state.equipment.at(-1).rarity, 1);
  assert.equal(state.cash, 652);
});

test('selling: loot at full value, supplies at half, and a gun gives back its magazine with the rounds in it', () => {
  const state = owner([], { oil: 2, r_light: 5, r_pistol: 3, bandage: 1 });
  sellItem(state, 'oil', 1);
  assert.equal(state.cash, 50 + 40);
  sellItem(state, 'r_light', 5);
  sellItem(state, 'bandage', 1);
  assert.equal(state.cash, 90 + 2 + 2);
  assert.deepEqual(state.items, { oil: 1, r_pistol: 3 });
  assert.equal(itemSellPrice('r_pistol', 3), 1);
  assertRefused(state, (s) => sellItem(s, 'r_pistol', 1), 'That is too few to be worth anything.');
  assertRefused(state, (s) => sellItem(s, 'oil', 2), 'You do not have that many.');
  assertRefused(state, (s) => sellItem(s, 'toString', 1), 'You do not have that many.');
  assertRefused(state, (s) => sellItem(s, 'oil', 0.5), 'Choose how many to sell.');

  state.items = {};
  const sell = (id, rounds, size) => {
    const gun = store(state, id);
    load(gun, rounds, size);
    assert.ok(sellEquipment(state, gun.uid).ok);
  };
  sell('arifle', 40, 60);
  sell('pump', 4);
  sell('lrifle', 20);
  sell('lrifle', 5);
  assert.deepEqual([state.items, state.filled], [{ m_light_x: 1, r_shell: 4, cell: 1 }, { m_light_x: [40] }]);
  assert.deepEqual(state.cells, [450]);
  assert.equal(state.cash, 94 + 90 + 70 + 210 * 2);

  const worn = wear(state, 'smg');
  assertRefused(state, (s) => sellEquipment(s, worn.uid), 'Take it off first.');
  assertRefused(state, (s) => sellEquipment(s, 999), 'That is not in storage.');
});

test('buying then selling never makes money', () => {
  const state = atLevel(newState(1, 0), 30);
  for (const { id, rarity, price } of shopStock(state)) {
    if (ITEMS[id]) {
      for (let n = 1; n <= 25; n++) assert.ok(itemSellPrice(id, n) <= price * n, `${n} ${id}`);
      continue;
    }
    state.cash = price;
    state.items = {};
    assert.ok(buy(state, id, 1, rarity).ok);
    const inst = state.equipment.at(-1);
    assert.equal(state.cash, 0);
    sellEquipment(state, inst.uid);
    for (const [item, n] of Object.entries(state.items)) sellItem(state, item, n);
    assert.ok(state.cash >= sellPrice(inst) && state.cash < price, `${id} sold for ${state.cash} of ${price}`);
  }
});

// --- Using items ---

test('reading gives 3× item XP, studying 4.5×, and uses the item up', () => {
  const state = owner([], { poetry: 2, sketch: 1, vinyl: 1, history: 1, scrapm: 1 });
  assert.deepEqual(use(state, 'poetry'), { ok: true, xp: 15, level: null });
  assert.deepEqual(use(state, 'sketch'), { ok: true, xp: 5, level: null });
  assert.deepEqual(use(state, 'vinyl'), { ok: true, xp: 23, level: null }); // 22.5, rounded
  state.xp = 90;
  assert.deepEqual(use(state, 'history'), { ok: true, xp: 36, level: 2 });
  assert.equal(state.xp, 126);
  assert.deepEqual(state.items, { poetry: 1, scrapm: 1 });
  assertRefused(state, (s) => use(s, 'scrapm'), 'You cannot use that.');
  assertRefused(state, (s) => use(s, 'history'), 'You have none of those.');
  assertRefused(state, (s) => use(s, 'toString'), 'You have none of those.');
});

test('eating and drinking raise the meters and are refused when full', () => {
  const state = owner([], { beans: 1, water: 1, juice: 2 });
  assertRefused(state, (s) => use(s, 'beans'), 'You are not hungry.');
  assertRefused(state, (s) => use(s, 'water'), 'You are not thirsty.');
  assertRefused(state, (s) => use(s, 'juice'), 'You are not thirsty.');
  Object.assign(state.body, { food: 95, water: 30 });
  use(state, 'beans');
  use(state, 'water');
  assert.deepEqual([state.body.food, state.body.water], [100, 75]);
  state.body.food = 50;
  state.body.water = 100;
  assert.ok(use(state, 'juice').ok);
  assert.deepEqual([state.body.food, state.items], [60, { juice: 1 }]);
});

test('each med treats its injury, on the chosen part, and is refused if it would do nothing', () => {
  const meds = ['bandage', 'tourniquet', 'splint', 'medkit', 'painkiller', 'surgery'];
  const state = owner([], Object.fromEntries(meds.map((id) => [id, 1])));
  const { parts } = state.body;
  for (const id of meds) {
    assertRefused(state, (s) => use(s, id), id === 'painkiller' ? 'You are not in pain.' : 'There is nothing to treat with that.');
  }
  Object.assign(parts.stomach, { hp: 0, zero: true });
  assertRefused(state, (s) => use(s, 'medkit'), 'There is nothing to treat with that.');

  parts.armL.bleed = 1;
  parts.legL.bleed = 1;
  parts.armR.bleed = 2;
  parts.legR.broken = true;
  assertRefused(state, (s) => use(s, 'bandage', 'armR'), 'There is nothing to treat with that.');
  assertRefused(state, (s) => use(s, 'bandage', 'toString'), 'There is nothing to treat with that.');
  use(state, 'bandage', 'legL');
  assert.deepEqual([parts.armL.bleed, parts.legL.bleed], [1, 0]);
  use(state, 'tourniquet');
  assert.equal(parts.armR.bleed, 0);
  use(state, 'painkiller');
  assert.equal(state.body.painkiller, 240);
  use(state, 'splint');
  assert.equal(parts.legR.broken, false);
  use(state, 'surgery', 'stomach');
  assert.equal(parts.stomach.zero, false);
  parts.chest.hp -= 1; // a medkit works at home on any missing HP
  use(state, 'medkit');
  assert.equal(parts.chest.hp, parts.chest.max);
  assert.deepEqual(state.items, {});
});

// --- Standing orders ---

test('setKeep adds and removes ids and types once; setLeaveAt takes 0 to 90', () => {
  const state = newState(1, 0);
  setKeep(state, 'id', 'oil', true);
  setKeep(state, 'id', 'oil', true);
  setKeep(state, 'type', 'book', true);
  assert.deepEqual(state.orders.keep, { ids: ['oil'], types: ['book'] });
  setKeep(state, 'id', 'oil', false);
  assert.deepEqual(state.orders.keep, { ids: [], types: ['book'] });
  assertRefused(state, (s) => setKeep(s, 'id', 'book', true), 'There is no such item.');
  assertRefused(state, (s) => setKeep(s, 'type', 'oil', true), 'There is no such type of item.');
  assertRefused(state, (s) => setKeep(s, 'ids', 'oil', true), 'You can keep items or types of item.');

  for (const n of [0, 90, 35]) {
    assert.ok(setLeaveAt(state, n).ok);
    assert.equal(state.orders.leaveAt, n);
  }
  for (const n of [-1, 91, NaN, '50']) assertRefused(state, (s) => setLeaveAt(s, n), 'Choose a number from 0 to 90.');
});

test('setDeeper takes always, healthy and never', () => {
  const state = newState(1, 0);
  for (const value of ['always', 'never', 'healthy']) {
    assert.ok(setDeeper(state, value).ok);
    assert.equal(state.orders.deeper, value);
  }
  for (const value of ['', 'Always', null, undefined, 1]) assertRefused(state, (s) => setDeeper(s, value), 'There is no such choice.');
});

// --- Recovery ---

test('cells recharge 10 minutes each in proportion to what was used', () => {
  const state = owner(['lrifle'], { cell: 1 });
  load(state.equipped.primary, 20);
  saveLoadout(state, [{ id: 'cell', n: 1 }], []);
  go(state, 'blocks');
  state.run.rig.stacks[0].rounds[0] = 15; // a quarter used
  finishRun(state, 'out');
  state.cells.push(600);
  recoverHome(state, 149);
  assert.deepEqual([state.cells, state.items], [[1, 451], {}]);
  recoverHome(state, 1);
  assert.deepEqual([state.cells, state.items], [[450], { cell: 1 }]);
  recoverHome(state, 1e9);
  assert.deepEqual([state.cells, state.items], [[], { cell: 2 }]);
});

test('a cell left in a gun charges in place, worn or stored', () => {
  const state = owner(['lrifle']);
  const stored = store(state, 'lpistol');
  load(state.equipped.primary, 0);
  load(stored, 19);
  recoverHome(state, 45);
  assert.equal(state.equipped.primary.loaded.rounds, 1);
  assert.deepEqual(stored.loaded, { size: 20, rounds: 20 });
  sellEquipmentAfterStoring(state);
  near(state.cells[0], 600 - 45);
});

function sellEquipmentAfterStoring(state) {
  const { uid } = state.equipped.primary;
  unequip(state, 'primary');
  sellEquipment(state, uid);
}

test('one long recovery equals many short ones, and nothing recovers during a run', () => {
  const hurt = () => {
    const state = owner(['lrifle', 'arifle']);
    const laser = wear(state, 'lrifle');
    load(laser, 3);
    state.cells = [100, 450, 600];
    Object.assign(state.body, { food: 5, water: 20 });
    state.body.parts.legL = { hp: 0, max: 39, bleed: 0, broken: true, zero: true };
    state.body.parts.chest.hp = 10;
    return state;
  };
  const long = hurt();
  const short = hurt();
  recoverHome(long, 500);
  for (let i = 0; i < 5000; i++) recoverHome(short, 0.1);
  assert.deepEqual(short.items, long.items);
  assert.equal(short.cells.length, 1);
  near(short.cells[0], long.cells[0]);
  assert.equal(short.equipped.primary.loaded.rounds, long.equipped.primary.loaded.rounds);
  near(total(short.body), total(long.body));
  near(short.body.mend, long.body.mend);
  near(short.body.food, long.body.food);

  const running = hurt();
  load(running.equipped.primary, 20);
  go(running, 'blocks');
  const before = structuredClone(running);
  recoverHome(running, 1e6);
  assert.deepEqual(running, before);
  for (const seconds of [-5, NaN]) {
    const state = hurt();
    recoverHome(state, seconds);
    assert.deepEqual(state, hurt());
  }
});

test('mending from a save of when it took longer is done at once, and gives no food or water', () => {
  for (const items of [{}, { medkit: 1 }]) {
    const state = Object.assign(newState(1, 0), { items });
    Object.assign(state.body, { mend: 1800, food: 10, water: 10 });
    state.body.parts.legL.broken = true;
    Object.assign(state.body.parts.armL, { hp: 0, zero: true });
    assert.equal(restNeeded(state.body).mend, 0);
    recoverHome(state, 0.1);
    assert.deepEqual([state.body.parts.legL.broken, state.body.parts.armL.zero, state.body.mend], [false, false, 0]);
    assert.ok(state.body.food < 10.1 && state.body.water < 10.1, `${state.body.food}`);
  }
});

test('bleeding stops on getting home', () => {
  const state = newState(1, 0);
  go(state, 'blocks');
  state.body.parts.legL.bleed = 2;
  finishRun(state, 'out');
  assert.equal(state.body.parts.legL.bleed, 0);
});

// --- Run again ---

/** A runner back from a successful run, with run again on. */
function returned(items = { r_light: 90 }) {
  const state = owner(['arifle'], items);
  saveLoadout(state, [{ id: 'r_light', n: 30 }], []);
  assert.ok(go(state, 'blocks').ok);
  finishRun(state, 'out');
  setAgain(state, true);
  return state;
}

const setHealth = ({ body }, share) => { for (const part of Object.values(body.parts)) part.hp = part.max * share; };

test('run again waits for 70% health, restarts after success, and switches off after death or a short refill', () => {
  const state = returned();
  setHealth(state, 0.69);
  assert.equal(tryAgain(state), false);
  assert.deepEqual([state.again, state.run], [true, null]);
  setHealth(state, 0.7);
  assert.equal(tryAgain(state), true);
  assert.equal(state.run.map, 'blocks');
  assert.equal(tryAgain(state), false);

  state.body.parts.head.hp = 0;
  stepRun(state);
  assert.equal(state.again, false);
  assert.equal(state.againOff, 'Run again is off because you died.');
  assert.equal(tryAgain(state), false);

  const short = returned();
  short.items.r_light = 10;
  assert.equal(tryAgain(short), false);
  assert.deepEqual([short.again, short.run], [false, null]);
  assert.equal(short.againOff, 'Run again is off. Short of light rounds ×20.');
  assert.deepEqual(short.items, { r_light: 10 });
  setAgain(short, true);
  assert.deepEqual([short.again, short.againOff], [true, null]);
});

test('run again needs a success first, and turning it on after a death waits for the player', () => {
  const state = newState(1, 0);
  setAgain(state, true);
  assert.equal(tryAgain(state), false);
  assert.equal(state.again, true);
  go(state, 'blocks');
  finishRun(state, 'dead');
  setAgain(state, true);
  takeKit(state);
  assert.equal(tryAgain(state), false);
  assert.equal(state.again, true);

  const off = returned();
  setAgain(off, false);
  assert.equal(tryAgain(off), false);
  assert.equal(off.run, null);
});

/** Home from a run, fit except for the head, which has this share of its health. */
function headHurt(share, leaveAt = 35, items = undefined) {
  const state = returned(items);
  setLeaveAt(state, leaveAt);
  state.body.parts.head.hp = state.body.parts.head.max * share;
  assert.ok(total(state.body) > 0.7);
  return state;
}

/** Rests a second at a time until run again starts, and returns how long that took. */
function restUntilAgain(state) {
  for (let seconds = 0; seconds < 3600; seconds++) {
    if (tryAgain(state)) return seconds;
    assert.deepEqual([state.again, state.againOff, state.run], [true, null, null]);
    recoverHome(state, 1);
  }
  return assert.fail('it waited for ever');
}

test('run again waits while the runner would turn straight back, then goes once healed', () => {
  for (const leaveAt of [35, 90]) {
    const state = headHurt(0.2, leaveAt);
    assert.ok(restUntilAgain(state) > 0);
    const { hp, max } = state.body.parts.head;
    assert.ok(hp / max >= leaveAt / 100 && hp / max < leaveAt / 100 + 0.01, `${hp} of ${max} at ${leaveAt}%`);
    stepRun(state);
    assert.equal(state.run.leaving, null);
  }
});

test('run again does not wait for a hurt head when "head out when hurt" is off', () => {
  assert.equal(restUntilAgain(headHurt(0.2, 0)), 0);
});

test('run again treats what would send the runner home before deciding to wait', () => {
  assert.equal(restUntilAgain(headHurt(0.2, 35, { r_light: 90, medkit: 1 })), 0);

  const strapped = returned({ r_light: 90, tourniquet: 1 });
  strapped.body.parts.legL.bleed = 2;
  assert.equal(restUntilAgain(strapped), 0);
  assert.equal(strapped.items.tourniquet, 1); // being home stops it

  const bleeding = returned();
  bleeding.body.parts.legL.bleed = 2;
  assert.equal(restUntilAgain(bleeding), 1); // resting does too
});

const share = ({ body }, part) => body.parts[part].hp / body.parts[part].max;

test('a runner at home treats themselves with spare meds, whether run again is on or off', () => {
  for (const again of [true, false]) {
    const state = Object.assign(headHurt(0.2, 35, { medkit: 1, splint: 2, tourniquet: 1 }), { again });
    state.body.parts.armL.broken = true;
    treatAtHome(state);
    assert.equal(share(state, 'head'), 1);
    assert.equal(state.body.parts.armL.broken, false);
    assert.deepEqual([state.items.medkit, state.items.splint, state.items.tourniquet], [undefined, 1, 1]);
    assert.deepEqual(Object.entries(state.healedWith), [['medkit', 1], ['splint', 1]]); // the most urgent first
    assert.equal(healedText(state), 'Used for healing: medkit and splint.');
  }
});

test('meds that the saved loadout packs are held back, and run again goes with them', () => {
  const state = headHurt(0.2, 35, { r_light: 90, medkit: 1 });
  assert.ok(saveLoadout(state, [{ id: 'medkit', n: 1 }], []).ok);
  assert.equal(tryAgain(state), false);
  assert.deepEqual([state.items.medkit, state.again, state.healedWith], [1, true, undefined]);
  assert.equal(healedText(state), null);
  assert.ok(restUntilAgain(state) > 0);
  assert.ok(state.run.rig.stacks.some(({ id }) => id === 'medkit'));

  // Only the ones beyond it are used, also painkillers.
  const more = headHurt(0.2, 35, { r_light: 90, medkit: 3, painkiller: 1 });
  assert.ok(saveLoadout(more, [{ id: 'medkit', n: 2 }, { id: 'painkiller', n: 1 }], []).ok);
  Object.assign(more.body.parts.legL, { hp: 0, zero: true });
  assert.equal(tryAgain(more), true);
  assert.equal(more.items.medkit, undefined);
  assert.equal(more.run.rig.stacks.find(({ id }) => id === 'medkit').n, 2);
  assert.ok(more.run.rig.stacks.some(({ id }) => id === 'painkiller'));
});

test('heal all treats everything, also scratches and with meds of the saved loadout, but wastes none', () => {
  const state = returned({ medkit: 4, splint: 2, bandage: 1, tourniquet: 1, painkiller: 2, surgery: 1 });
  Object.assign(state.body.parts.legL, { hp: 0, zero: true });
  Object.assign(state.body.parts.armL, { broken: true, bleed: 1 });
  state.body.parts.head.hp -= 1;
  assert.ok(saveLoadout(state, [{ id: 'medkit', n: 3 }], []).ok);
  assert.equal(healRefusal(state), null);
  assert.deepEqual(healAll(state), { ok: true, note: 'Used for healing: surgery kit, splint and medkit.' });
  assert.equal(total(state.body), 1);
  assert.ok(Object.values(state.body.parts).every(({ zero, broken, bleed }) => !zero && !broken && !bleed));
  assert.deepEqual(state.items, { medkit: 3, splint: 1, bandage: 1, tourniquet: 1, painkiller: 2 });
  assert.deepEqual(state.healedWith, { surgery: 1, splint: 1, medkit: 1 });

  const before = structuredClone(state);
  assert.deepEqual(healAll(state), { ok: false, why: 'Nothing to heal.' });
  assert.deepEqual(state, before);
});

test('heal all takes painkillers only for pain it cannot treat, and refuses without a med that helps', () => {
  const state = returned({ painkiller: 3, splint: 1 });
  Object.assign(state.body.parts.legL, { hp: 0, zero: true });
  assert.ok(healAll(state).ok);
  assert.deepEqual([state.items, state.healedWith], [{ painkiller: 2, splint: 1 }, { painkiller: 1 }]);
  const before = structuredClone(state);
  assert.deepEqual(healAll(state), { ok: false, why: 'No meds in storage that help.' });
  assert.deepEqual(state, before);

  // The note is about this time only.
  state.items.surgery = 1;
  assert.equal(healAll(state).note, 'Used for healing: surgery kit.');

  const away = headHurt(0.2, 35, { medkit: 1, water: 1 });
  assert.ok(go(away, 'blocks').ok);
  const same = structuredClone(away);
  assert.equal(healAll(away).ok, false);
  assert.equal(eatAndDrink(away).ok, false);
  assert.deepEqual([healRefusal(away), eatRefusal(away)], [healAll(away).why, eatAndDrink(away).why]);
  assert.deepEqual(away, same);
});

test('eat and drink fills up without waste, plainest first, and leaves what is kept or worth reading', () => {
  const state = returned({ beans: 1, rice: 1, honey: 5, orange: 1, juice: 1, water: 2, coffee: 9, poetry: 2 });
  Object.assign(state.body, { food: 10, water: 0 });
  assert.ok(setKeep(state, 'id', 'honey', true).ok);
  assert.equal(eatRefusal(state), null);
  assert.deepEqual(eatAndDrink(state), { ok: true, note: 'Eaten or drunk: water bottle ×2, canned beans and rice sack.' });
  // Water 45 + 45, then neither juice nor coffee fits. Beans 20 and rice 30; the oranges' 50 would be too much.
  assert.deepEqual([state.body.water, state.body.food], [90, 60]);
  assert.deepEqual(state.items, { honey: 5, orange: 1, juice: 1, coffee: 9, poetry: 2 });
  assert.equal(healedText(state), 'Eaten or drunk: water bottle ×2, canned beans and rice sack.');

  const before = structuredClone(state);
  assert.deepEqual(eatAndDrink(state), { ok: false, why: 'Nothing in storage to eat or drink without waste.' });
  Object.assign(state.body, { food: 100, water: 100 });
  assert.deepEqual(eatAndDrink(state), { ok: false, why: 'Not hungry or thirsty.' });
  assert.deepEqual(state, { ...before, body: { ...before.body, food: 100, water: 100 } });
});

test('no medkit goes on a scratch', () => {
  const state = returned({ medkit: 1 });
  state.body.parts.chest.hp -= B.body.otherHp - 1;
  treatAtHome(state);
  assert.equal(state.items.medkit, 1);
  state.body.parts.chest.hp -= 1;
  treatAtHome(state);
  assert.equal(state.items.medkit, undefined);
});

test('painkillers wait until the runner sets out', () => {
  const state = returned({ r_light: 90, painkiller: 1 });
  Object.assign(state.body.parts.legL, { hp: 0, zero: true });
  recoverHome(state, 60);
  assert.equal(state.items.painkiller, 1);
  assert.equal(tryAgain(state), true);
  assert.equal(state.items.painkiller, undefined);
});

test('meds that are bought, or that a smaller loadout frees, are used if the runner is still hurt', () => {
  const state = headHurt(0.2, 35);
  state.cash = 1000;
  assert.ok(buy(state, 'medkit', 1).ok);
  recoverHome(state, B.tick);
  assert.deepEqual([state.items.medkit, share(state, 'head')], [undefined, 1]);

  const packed = headHurt(0.2, 35, { medkit: 1 });
  assert.ok(saveLoadout(packed, [{ id: 'medkit', n: 1 }], []).ok);
  recoverHome(packed, B.tick);
  assert.equal(packed.items.medkit, 1);
  assert.ok(saveLoadout(packed, [], []).ok);
  recoverHome(packed, B.tick);
  assert.equal(packed.items.medkit, undefined);
});

test('nobody is treated at home during a run, and what was used is forgotten on the next', () => {
  const state = headHurt(0.2, 35, { r_light: 90, medkit: 1 });
  treatAtHome(state);
  assert.ok(go(state, 'blocks').ok);
  assert.equal(healedText(state), null);
  assert.deepEqual(state.run.usedBefore, { medkit: 1 });
  state.items.medkit = 1;
  state.body.parts.chest.hp = 5;
  treatAtHome(state);
  assert.equal(state.items.medkit, 1);

  // The summary of that run still says it, and the one after no longer.
  assert.deepEqual(finishRun(state, 'out').usedBefore, { medkit: 1 });
  assert.equal(usedBeforeText(state.last), 'Used at home before this run: medkit.');
  assert.ok(go(state, 'blocks').ok);
  assert.equal(usedBeforeText(finishRun(state, 'out')), null);
  assert.equal(usedBeforeText({ usedBefore: { medkit: 2, painkiller: 1 } }), 'Used at home before this run: medkit ×2, painkillers.');
});

test('run again leaves what is kept and what the loadout packs, says what it took, and does not wait for ever', () => {
  const state = returned({ r_light: 90, water: 1, juice: 1, beans: 3, bread: 1 });
  assert.ok(saveLoadout(state, [{ id: 'r_light', n: 30 }], [{ id: 'beans', n: 2 }]).ok);
  assert.ok(setKeep(state, 'id', 'water', true).ok);
  Object.assign(state.body, { food: 10, water: 30 });
  assert.equal(tryAgain(state), true);
  assert.equal(state.items.water, 1);
  assert.equal(state.run.pack.stacks.find(({ id }) => id === 'beans').n, 2);
  assert.ok(state.run.usedBefore.juice === 1 && Object.keys(state.run.usedBefore).every((id) => ['juice', 'beans', 'bread'].includes(id)));

  // The only bottle is for the loadout, so it is drunk on the run.
  const last = returned({ r_light: 90, water: 1 });
  assert.ok(saveLoadout(last, [{ id: 'r_light', n: 30 }], [{ id: 'water', n: 1 }]).ok);
  last.body.water = 10;
  assert.equal(restUntilAgain(last), 0);
  assert.equal(last.run.usedBefore, undefined);

  // Before they have eaten what they may, they are not resting for it.
  const fed = returned({ r_light: 90, water: 1, beans: 2 });
  Object.assign(fed.body, { water: 30, food: 30 });
  assert.equal(waitingFor(fed), null);
  assert.equal(tryAgain(fed), true);

  // Nothing they may drink: they rest until they would not turn straight back.
  const dry = returned({ r_light: 90, water: 1 });
  assert.ok(setKeep(dry, 'id', 'water', true).ok);
  Object.assign(dry.body, { water: 5, food: 5 });
  assert.equal(tryAgain(dry), false);
  assert.equal(waitingFor(dry), 'supplies');
  assert.ok(restUntilAgain(dry) > 0);
  assert.equal(dry.items.water, 1);
  while (dry.run.t < 30) stepRun(dry); // not only a few steps
  assert.notEqual(dry.run.leaving, 'supplies');
});

test('a painkiller is only spent on a run that starts, by hand or by itself', () => {
  const inPain = (items) => {
    const state = returned({ r_light: 90, ...items });
    state.body.parts.legL.broken = true;
    return state;
  };
  const short = inPain({ painkiller: 1 });
  assert.ok(saveLoadout(short, [{ id: 'medkit', n: 1 }], []).ok);
  assert.equal(tryAgain(short), false);
  assert.deepEqual([short.again, short.items.painkiller, short.body.painkiller, short.healedWith], [false, 1, 0, undefined]);

  const byHand = inPain({ painkiller: 2 });
  const { supplies } = checkGo(byHand, 'blocks');
  assert.deepEqual([byHand.items.painkiller, byHand.body.painkiller], [2, 0]); // asking takes nothing
  const { ok, note } = go(byHand, 'blocks');
  assert.ok(ok);
  assert.match(note, /^Used for healing: painkillers\./);
  assert.deepEqual([byHand.items.painkiller, byHand.body.painkiller, byHand.run.usedBefore], [1, B.body.painkiller, { painkiller: 1 }]);
  assert.deepEqual(byHand.run.rig.stacks.map(({ id, n }) => [id, n]), supplies.rig.map(({ id, n }) => [id, n]));

  // One that the loadout packs is for the run.
  const packed = inPain({ painkiller: 1 });
  assert.ok(saveLoadout(packed, [{ id: 'painkiller', n: 1 }], []).ok);
  assert.ok(go(packed, 'blocks').ok);
  assert.deepEqual([packed.body.painkiller, packed.run.usedBefore], [0, undefined]);

  const well = returned({ r_light: 90, painkiller: 1 });
  assert.ok(go(well, 'blocks').ok);
  assert.equal(well.body.painkiller, 0);
});

test('a drink that also feeds wastes no food', () => {
  const state = returned({ juice: 1 });
  Object.assign(state.body, { food: 95, water: 40 });
  assert.equal(eatRefusal(state), 'Nothing in storage to eat or drink without waste.');
  state.body.food = 90;
  assert.ok(eatAndDrink(state).ok);
  assert.deepEqual([state.body.food, state.body.water], [100, 70]);
});

test('surgery at home takes nothing off a limb that rest has healed well', () => {
  for (const heal of [healAll, (state) => recoverHome(state, 0)]) {
    const state = returned({ surgery: 1 });
    Object.assign(state.body.parts.legL, { hp: 50, zero: true });
    heal(state);
    assert.deepEqual([state.body.parts.legL.hp, state.body.parts.legL.zero, state.items.surgery], [50, false, undefined]);
  }
});

test('run again says so when meds that a later loadout needs were used for healing', () => {
  const state = headHurt(0.2, 35, { r_light: 90, medkit: 1 });
  treatAtHome(state);
  state.items.medkit = 1;
  assert.ok(saveLoadout(state, [{ id: 'medkit', n: 1 }], []).ok);
  delete state.items.medkit;
  assert.equal(tryAgain(state), false);
  assert.equal(state.againOff, 'Run again is off. Short of medkit ×1. The medkit was used for healing.');
});

test('run again saves painkillers while it waits for a hurt head', () => {
  const state = headHurt(0.2, 35, { r_light: 90, painkiller: 1 });
  Object.assign(state.body.parts.legL, { hp: 0, zero: true });
  assert.ok(total(state.body) > 0.7);
  assert.equal(tryAgain(state), false);
  assert.equal(state.items.painkiller, 1);
});

test('go starts a runner who would turn straight back, but says so', () => {
  const note = "Too hurt: they'll turn straight back. Use a medkit or rest.";
  const hurt = headHurt(0.2);
  const result = go(hurt, 'blocks');
  assert.deepEqual([result.ok, result.note], [true, note]);
  assert.ok(hurt.run && shouldLeave(hurt.body, 35));
  while (!hurt.run.leaving) stepRun(hurt);
  assert.equal(hurt.run.leaving, 'hurt');

  const kit = newState(1, 0);
  kit.body.parts.chest.hp = 10;
  assert.equal(go(kit, 'blocks').note, note);

  assert.equal(go(headHurt(0.2, 0), 'blocks').note, undefined);
  assert.equal(go(headHurt(0.5), 'blocks').note, undefined);
});

test('go says so when the runner is certain to find every open area too dangerous', () => {
  const note = 'Every open area looks too dangerous right now.';
  const worn = newState(3, 0); // hurt, but not enough to head home for it
  worn.body.parts.chest.hp = 30;
  worn.body.parts.head.hp = 13;
  assert.equal(shouldLeave(worn.body, worn.orders.leaveAt), false);
  const result = go(worn, 'blocks');
  assert.deepEqual([result.ok, result.note], [true, note]);
  const { run } = worn;
  while (worn.run) stepRun(worn);
  assert.deepEqual([worn.last.leaving, worn.last.tooDangerous], ['clear', true]);
  assert.ok(run.containers.every(({ open }) => !open));

  // Not certain with a medkit that they will use first, nor for a healthy runner.
  const treated = owner(['pistol'], { r_pistol: 60, m_pistol: 1, medkit: 1 });
  treated.body.parts.chest.hp = 30;
  treated.body.parts.head.hp = 13;
  assert.equal(go(treated, 'blocks').note, undefined);
  assert.equal(go(newState(1, 0), 'blocks').note, undefined);
});

test('run again never puts on gear, and stops with a gun it cannot load', () => {
  const state = returned();
  store(state, 'arifle');
  state.equipped.primary = null;
  wear(state, 'pistol');
  assert.equal(tryAgain(state), false);
  assert.equal(state.equipped.primary, null);
  assert.equal(state.againOff, 'Run again is off. Short of Common Assault rifle.');

  const empty = returned({ r_light: 30 });
  load(empty.equipped.primary, 0);
  empty.items = {};
  assert.equal(tryAgain(empty), false);
  assert.equal(empty.againOff, 'Run again is off. Your Assault rifle has no light rounds.');
});

test('run again treats, eats and drinks from storage first', () => {
  const state = returned({ r_light: 90, medkit: 3, splint: 1, painkiller: 2, water: 2, bread: 4, whisky: 1 });
  setHealth(state, 0.4);
  Object.assign(state.body.parts.legL, { hp: 0, zero: true });
  state.body.parts.armL.broken = true;
  Object.assign(state.body, { food: 10, water: 39 });
  tryAgain(state);
  assert.equal(state.body.parts.armL.broken, false);
  assert.ok(total(state.body) >= 0.7);
  assert.ok(state.run);
  assert.deepEqual([state.body.food, state.body.water], [50, 84]);
  assert.deepEqual([state.items.bread, state.items.water, state.items.whisky], [2, 1, 1]);
  assert.equal(state.items.painkiller, 1); // for the zeroed leg, taken once
});

test('painkillers are not wasted while waiting for health', () => {
  const state = returned({ r_light: 90, painkiller: 3 });
  setHealth(state, 0.2);
  Object.assign(state.body.parts.legL, { hp: 0, zero: true });
  assert.equal(tryAgain(state), false);
  assert.equal(state.items.painkiller, 3);
});

/** A laser user back from a successful run with this much left in the gun. */
function laserReturned(rounds, cells = [], rig = []) {
  const state = owner(['lrifle']);
  saveLoadout(state, rig, []);
  go(state, 'blocks');
  load(state.equipped.primary, rounds);
  finishRun(state, 'out');
  state.cells = cells;
  setAgain(state, true);
  return state;
}

test('run again waits for charging cells, then starts once they are charged', () => {
  const spare = [{ id: 'cell', n: 1 }];
  const cases = [
    ['a part-used cell in the gun', laserReturned(5), 450],
    ['an empty cell in the gun', laserReturned(0), 600],
    ['a spare on charge', laserReturned(20, [300], spare), 300],
    ['both', laserReturned(10, [500], spare), 500],
  ];
  for (const [name, state, seconds] of cases) {
    assert.equal(tryAgain(state), false, name);
    recoverHome(state, seconds - 1);
    assert.equal(tryAgain(state), false, name);
    assert.deepEqual([state.again, state.againOff], [true, null], name);
    recoverHome(state, 1);
    assert.equal(tryAgain(state), true, name);
    assert.equal(state.equipped.primary.loaded.rounds, 20);
  }
});

test('run again waits for an own laser worn next to a kit gun', () => {
  const state = laserReturned(0);
  state.equipped.sidearm = { ...makeGun(state, state, 'pistol', 0), kit: true };
  assert.equal(tryAgain(state), false);
  assert.equal(state.again, true);
  recoverHome(state, 600);
  assert.equal(tryAgain(state), true);
  assert.equal(state.run.brought.kit, undefined);
});

test('run again never takes an own gun that cannot be loaded on a kit run', () => {
  const state = newState(1, 0);
  wear(state, 'arifle');
  saveLoadout(state, [{ id: 'r_light', n: 30 }, { id: 'bandage', n: 1 }], []);
  go(state, 'blocks');
  load(state.equipped.primary, 0);
  finishRun(state, 'out');
  setAgain(state, true);
  assert.equal(tryAgain(state), false);
  assert.deepEqual([state.run, state.again], [null, false]);
  assert.equal(state.againOff, 'Run again is off. Your Assault rifle has no light rounds.');
  assert.ok(go(state, 'blocks').ok); // the player may still choose to

  finishRun(state, 'out');
  unequip(state, 'primary');
  setAgain(state, true);
  assert.equal(tryAgain(state), true); // only the kit gun is worn, with a loadout saved
});

test('run again switches off when short of a cell that is not charging, or of anything else too', () => {
  const none = laserReturned(20, [], [{ id: 'cell', n: 1 }]);
  assert.equal(tryAgain(none), false);
  assert.deepEqual([none.again, none.againOff], [false, 'Run again is off. Short of charge cell ×1.']);

  const tooFew = laserReturned(10, [500], [{ id: 'cell', n: 2 }]);
  assert.equal(tryAgain(tooFew), false);
  assert.equal(tooFew.againOff, 'Run again is off. Short of charge cell ×3.');

  const noCell = laserReturned(20);
  noCell.equipped.primary.loaded = null;
  assert.equal(tryAgain(noCell), false);
  assert.equal(noCell.againOff, 'Run again is off. Your Laser rifle has no charged cells.');

  const other = laserReturned(5, [], [{ id: 'bandage', n: 1 }]);
  assert.equal(tryAgain(other), false);
  assert.equal(other.againOff, 'Run again is off. Short of charge cell ×1 and bandage ×1.');
});

test('run again keeps going with the free kit', () => {
  const state = newState(2, 0);
  setAgain(state, true);
  go(state, 'blocks');
  for (let i = 0; i < 5; i++) {
    state.run.containers[0].open = true; // an empty run would switch it off
    finishRun(state, 'out');
    assert.equal(tryAgain(state), true);
  }
});

const TOO_DANGEROUS = 'Every open area is too dangerous with this gear.';
const NOTHING_TO_OPEN = 'The last run found nothing to open.';

/** Plays a run by a runner whose chest is this healthy, with run again on. The free pistol is all they have. */
function playedWith(chest) {
  const state = newState(1, 0);
  setLeaveAt(state, 0);
  state.body.parts.chest.hp *= chest;
  setAgain(state, true);
  go(state, 'blocks');
  while (state.run) stepRun(state);
  return state;
}

test('run again stops after a run with every open area too dangerous, until the player turns it back on', () => {
  const state = playedWith(0.05);
  assert.deepEqual([state.last.out, state.last.leaving, state.last.kills], [true, 'clear', 0]);
  assert.deepEqual([state.again, state.againOff], [false, TOO_DANGEROUS]);
  setHealth(state, 1);
  assert.equal(tryAgain(state), false);

  setAgain(state, true);
  assert.deepEqual([state.again, state.againOff], [true, null]);
  assert.equal(tryAgain(state), true);

  const manual = playedWith(0.05);
  assert.ok(go(manual, 'blocks').ok);
});

test('run again stops after any other run that opened and beat nothing, and only then', () => {
  const ended = (change, again = true) => {
    const state = newState(1, 0);
    state.xp = xpToNext(1) + xpToNext(2) + xpToNext(3);
    setAgain(state, again);
    go(state, 'blocks');
    change(state.run);
    finishRun(state, 'out');
    return [state.again, state.againOff];
  };
  assert.deepEqual(ended(() => {}), [false, NOTHING_TO_OPEN]);
  assert.deepEqual(ended((run) => { run.skipped = { 2: 'danger', 3: 'level' }; }), [false, NOTHING_TO_OPEN]); // others were open
  assert.deepEqual(ended((run) => { run.skipped = { 0: 'danger', 1: 'danger', 2: 'danger', 3: 'level' }; }), [false, TOO_DANGEROUS]);
  assert.deepEqual(ended((run) => { run.containers[0].open = true; }), [true, null]);
  assert.deepEqual(ended((run) => { run.groups[0].done = true; }), [true, null]);
  assert.deepEqual(ended(() => {}, false), [false, null]);
  // Turning back for the runner's own sake is the real reason, whatever was skipped.
  const turnedBack = (leaving) => ended((run) => { Object.assign(run, { leaving, skipped: { 0: 'danger', 1: 'danger', 2: 'danger', 3: 'level' } }); });
  assert.deepEqual(turnedBack('hurt'), [false, 'Your runner was too hurt to go on.']);
  assert.deepEqual(turnedBack('worn'), [false, 'Your runner was hurt and out of medkits.']);
  assert.deepEqual(turnedBack('ammo'), [false, 'Your runner was low on ammo.']);
  assert.deepEqual(turnedBack('supplies'), [false, 'Your runner ran out of food or water.']);
  assert.deepEqual(turnedBack('clear'), [false, TOO_DANGEROUS]);
});

// --- What the home screen asks ---

test('checkGo says what go would, with the supplies, and changes nothing', () => {
  const cases = [
    newState(1, 0),
    owner(['arifle'], { m_light: 2, r_light: 50, bandage: 1 }),
    owner(['arifle'], { m_light: 2 }), // cannot be loaded
    owner(),
  ];
  cases[2].equipped.primary.loaded = null;
  for (const state of cases) {
    const before = structuredClone(state);
    const { supplies, ...result } = checkGo(state, 'blocks');
    assert.deepEqual(state, before);
    const { missing, loadingLeft = 0, ...said } = result;
    assert.equal(loadingLeft > 0, state === cases[1]);
    const { missing: goMissing = missing, ...did } = go(state, 'blocks');
    assert.deepEqual([said, missing], [did, goMissing]);
    if (result.ok) assert.deepEqual(supplies, { rig: state.run.rig.stacks, pack: state.run.pack.stacks, ...(supplies.kit && { kit: KIT_SUPPLIES }) });
    else assert.deepEqual(supplies.pack, []);
  }
  assert.equal(checkGo(cases[0], 'blocks').why, 'Already on a run.');
});

test('packPlan gives stacks their places, magazines first, and says what does not fit', () => {
  assert.deepEqual(packPlan([], [4, 2]), { stacks: [], noRoom: [] });
  const { stacks, noRoom } = packPlan([{ id: 'r_light', n: 61 }, { id: 'medkit', n: 5 }, { id: 'm_light', n: 4 }, { id: 'bandage', n: 1 }], [4, 2]);
  // Two stacks of magazines and two of rounds leave no 2x2 for medkits, but there is room for a bandage.
  assert.deepEqual(packed({ w: 4, h: 2, stacks }), [
    { id: 'm_light', n: 3 }, { id: 'm_light', n: 1 }, { id: 'r_light', n: 60 }, { id: 'r_light', n: 1 }, { id: 'bandage', n: 1 },
  ]);
  assert.deepEqual(noRoom, [{ id: 'medkit', n: 5 }]);
  // Part of an entry can fit.
  assert.deepEqual(packPlan([{ id: 'medkit', n: 7 }], [4, 2]).noRoom, [{ id: 'medkit', n: 1 }]);
});

test('previewLoadout gives what would be packed of two lists once all is loaded, as go would, and changes nothing', () => {
  const state = owner(['arifle'], { m_light: 3, r_light: 95, bandage: 1, water: 2 });
  state.equipped.primary.loaded.rounds = 10;
  const [rig, pack] = [[{ id: 'm_light', n: 3 }, { id: 'bandage', n: 2 }], [{ id: 'water', n: 2 }]];
  const before = structuredClone(state);
  const preview = previewLoadout(state, rig, pack);
  assert.deepEqual(state, before);
  // The gun takes 20 rounds first, so the last magazine is only part full. The second bandage is not there.
  assert.deepEqual(preview.rig.stacks.map(({ id, n, rounds }) => [id, n, rounds]), [['m_light', 3, [30, 30, 15]], ['bandage', 1, undefined]]);
  assert.deepEqual([preview.rig.noRoom, preview.pack.noRoom], [[], []]);
  assert.ok(saveLoadout(state, rig, pack).ok);
  loadAll(state);
  assert.ok(go(state, 'blocks').ok);
  assert.deepEqual([preview.rig.stacks, preview.pack.stacks], [state.run.rig.stacks, state.run.pack.stacks]);

  const none = owner(['arifle'], { medkit: 9, water: 40 });
  const { rigGrid: [w, h] } = runnerStats(none.equipped);
  const most = Math.floor(w / 2) * Math.floor(h / 2) * ITEMS.medkit.stack;
  const small = previewLoadout(none, [{ id: 'medkit', n: most + 2 }], []);
  assert.deepEqual(small.rig.noRoom, [{ id: 'medkit', n: 2 }]);
});

test('previewLoadout says what is short of what was asked, what used it, and what of it needs room', () => {
  const rifle = owner(['arifle'], { m_light: 2, r_light: 60, medkit: 1, bandage: 1 });
  const { rig } = previewLoadout(rifle, [{ id: 'm_light', n: 2 }, { id: 'r_light', n: 40 }], []);
  assert.deepEqual(rig.stacks.map(({ id }) => id), ['m_light']);
  assert.deepEqual([rig.short, rig.needs], [[{ id: 'r_light', n: 40, after: 'mags' }], [{ id: 'r_light', n: 40 }]]);
  // Two more medkits go on the one that is there, so they need no room.
  const { rig: meds } = previewLoadout(rifle, [{ id: 'medkit', n: 3 }], []);
  assert.deepEqual([meds.short, meds.needs], [[{ id: 'medkit', n: 2, after: 'guns' }], []]);

  const shotgun = owner(['pump'], { r_shell: 5 });
  shotgun.equipped.primary.loaded.rounds = 0;
  const [{ n, after }] = previewLoadout(shotgun, [{ id: 'r_shell', n: 5 }], []).rig.short;
  assert.deepEqual([n, after], [5, 'guns']);
});

test('saveLoadout says what it needs room for that is short when the rest does not fit', () => {
  const state = owner(['arifle'], { medkit: 1, bandage: 9, water: 1 });
  const rig = [{ id: 'medkit', n: 6 }, { id: 'bandage', n: 1 }];
  assertRefused(state, () => saveLoadout(state, rig, []), 'That does not fit in your rig. It needs room for medkit ×5, which you are short of.');
  state.items.medkit = 6;
  assertRefused(state, () => saveLoadout(state, rig, []), 'That does not fit in your rig.');

  // The first medkits fit, and the one there is hides that the rest do not.
  Object.assign(state.items, { medkit: 1, m_light: 6 });
  wear(state, 'rig1');
  const more = [{ id: 'm_light', n: 6 }, { id: 'bandage', n: 1 }, { id: 'medkit', n: 6 }];
  assertRefused(state, () => saveLoadout(state, more, []), 'That does not fit in your rig. It needs room for medkit ×5, which you are short of.');
});

test('checkGo also says what has no room when it refuses', () => {
  for (const gun of [null, 'arifle']) {
    const state = owner(gun ? [gun] : [], { medkit: 40 }); // no gun, or one with nothing to load
    if (gun) state.equipped.primary.loaded = null;
    state.loadout = { gear: {}, rig: [{ id: 'medkit', n: 40 }], pack: [] };
    const { ok, note } = checkGo(state, 'blocks');
    assert.equal(ok, false);
    assert.match(note, /^Your rig is too small for medkit ×\d+\.$/);
  }
});

test('fitsLoadout goes by size, with the gear that is worn', () => {
  const state = owner();
  const [medkits, water] = [[{ id: 'medkit', n: 9 }], [{ id: 'water', n: 25 }]];
  assert.deepEqual(fitsLoadout(state, medkits, water), { rig: false, pack: false });
  wear(state, 'rig1'); // 12 squares, but only two rows of a 2x2 and one to spare
  assert.deepEqual(fitsLoadout(state, medkits, water), { rig: false, pack: false });
  wear(state, 'rig2');
  assert.deepEqual(fitsLoadout(state, medkits, water), { rig: true, pack: false });
  wear(state, 'backpack1');
  assert.deepEqual(fitsLoadout(state, medkits, water), { rig: true, pack: true });
});

test('the kit and every default loadout fit', () => {
  const kit = kitSupplies();
  for (const [gear, stacks] of [[[], kit], [['rig1', 'backpack3'], kit]]) {
    const { rigGrid, packGrid } = runnerStats(owner(gear).equipped);
    assert.ok(isValid({ w: rigGrid[0], h: rigGrid[1], stacks: stacks.rig }) && isValid({ w: packGrid[0], h: packGrid[1], stacks: stacks.pack }));
  }

  const guns = Object.values(GUNS);
  for (const primary of guns.filter(({ slot }) => slot === 'primary')) {
    for (const sidearm of guns.filter(({ slot }) => slot === 'sidearm')) {
      for (const gear of [[], ['rig1', 'backpack1'], ['rig2', 'backpack2'], ['rig3', 'backpack3']]) {
        const state = owner([primary.id, sidearm.id, ...gear]);
        for (const id of Object.keys(ITEMS)) state.items[id] = 200;
        const { rig, pack } = defaultLoadout(state);
        const name = [primary.id, sidearm.id, ...gear].join();
        assert.deepEqual(fitsLoadout(state, rig, pack), { rig: true, pack: true }, name);
        assert.ok(rig.some(({ id }) => ITEMS[id].type === 'mag') || primary.ammo === 'shell', name);
        loadAll(state);
        assert.deepEqual(go(state, 'blocks'), { ok: true, missing: [] }, name);
        assert.deepEqual(packed(state.run.rig).reduce((sum, { n }) => sum + n, 0), rig.reduce((sum, { n }) => sum + n, 0), name);
      }
    }
  }
});

test('waitingFor says what run again is waiting for', () => {
  const state = newState(1, 0);
  assert.equal(waitingFor(state), 'go');
  state.last = { out: false, map: 'blocks' };
  assert.equal(waitingFor(state), 'go');
  state.last.out = true;
  assert.equal(waitingFor(state), null);
  setHealth(state, 0.5);
  assert.equal(waitingFor(state), 'health');

  const laser = owner(['lpistol']);
  laser.last = { out: true, map: 'blocks' };
  load(laser.equipped.sidearm, 1);
  assert.equal(waitingFor(laser), 'cells');
});

test('learnXp is what reading or studying gives, and 0 for anything else', () => {
  assert.equal(learnXp('beans'), 0);
  for (const id of ['poetry', 'bust', 'radio']) {
    const state = owner([], { [id]: 1 });
    assert.ok(learnXp(id) > 0);
    assert.equal(use(state, id).xp, learnXp(id));
  }
});

test('keep rules are offered for what goes in the backpack', () => {
  assert.ok(KEEP_TYPES.includes('mat') && KEEP_TYPES.includes('food'));
  for (const type of ['ammo', 'mag', 'med']) assert.ok(!KEEP_TYPES.includes(type));
});

test('selling guns, gear and anything Rare or better needs confirming', () => {
  assert.deepEqual(['smg', 'boots1', 'bust', 'master', 'mural'].map(confirmsSale), [true, true, true, true, true]);
  assert.deepEqual(['beans', 'oil', 'r_light'].map(confirmsSale), [false, false, false]);
});

test('a cell in a gun says how long it still charges', () => {
  const state = owner(['lpistol']);
  const { loaded } = state.equipped.sidearm;
  assert.equal(cellTimeLeft(loaded), 0);
  loaded.rounds = 10;
  near(cellTimeLeft(loaded), B.cellCharge / 2);
  recoverHome(state, 100);
  near(cellTimeLeft(loaded), B.cellCharge / 2 - 100);
});

test('the refusals of heal all and of eat and drink are known beforehand, and asking changes nothing', () => {
  const well = returned({});
  const hurt = returned({ beans: 1 });
  hurt.body.parts.legL.broken = true;
  Object.assign(hurt.body, { food: 95, water: 100 });
  for (const state of [well, hurt]) {
    const before = structuredClone(state);
    const refusals = [healRefusal(state), eatRefusal(state)];
    assert.deepEqual(state, before);
    assert.deepEqual(refusals, [healAll(state).why, eatAndDrink(state).why]);
    assert.ok(refusals.every(Boolean));
  }
});
