// A runner who would turn straight back: the warning before go, and what puts it right.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import B from '../../src/data/balance.js';
import { GEAR } from '../../src/data/gear.js';
import { GUNS } from '../../src/data/guns.js';
import { ITEMS } from '../../src/data/items.js';
import { makeGear, makeGun } from '../../src/sim/equipment.js';
import * as home from '../../src/sim/home.js';
import { canLoad } from '../../src/sim/rig.js';
import { chance, int, next, pick } from '../../src/sim/rng.js';
import { stepRun } from '../../src/sim/run.js';
import { newState } from '../../src/state/state.js';

const { buy, checkGo, equip, go, kitOffered, saveLoadout, setLeaveAt, takeKit, unequip, use } = home;

const HURT = "Too hurt: they'll turn straight back. Use a medkit or rest.";
const ROUNDS = "Too few rounds: they'll turn straight back. Buy more.";
const SHELLS = "Too few shells: they'll turn straight back. Buy more.";
const CELLS = "Too few charged cells: they'll turn straight back. Buy one or wait.";
const TAKE_KIT = "Too few rounds: they'll turn straight back. Take the free kit.";
const FOOD = "No food: they'll turn straight back. Eat first or pack some.";
const WATER = "No water: they'll turn straight back. Drink first or pack some.";
const BOTH = "No food or water: they'll turn straight back. Eat and drink first.";

/** A healthy runner with these guns, no kit, and these items. */
function owner(guns = ['smg'], items = {}, cash = 0) {
  const state = newState(1, 0);
  for (const slot of Object.keys(state.equipped)) state.equipped[slot] = null;
  for (const id of guns) state.equipped[GUNS[id].slot] = makeGun(state, state, id, 0);
  return Object.assign(state, { items, cash });
}

const warningOf = (state) => checkGo(state, 'blocks').warning;
const setRounds = (gun, rounds, size = gun.loaded.size) => { gun.loaded = { size, rounds }; };

/** What the runner really does at the start: the reason they turn back before reaching anything, or null. */
function reallyTurnsBack(start) {
  const state = structuredClone(start);
  assert.ok(go(state, 'blocks').ok);
  let walked = 0;
  while (state.run && !state.run.leaving && walked < B.run.straightBack / B.tick) {
    const events = stepRun(state);
    assert.ok(!events.some(({ type }) => ['opened', 'fight'].includes(type)), 'nothing can be reached this soon');
    if (state.run?.phase === 'walk') walked += 1;
  }
  return state.run?.leaving ?? null;
}

/** The warning is this, go says the same, and that is what happens. */
function assertWarns(state, warning, why) {
  const { ok, turnsBack, warning: said, note = '' } = checkGo(state, 'blocks');
  assert.deepEqual([ok, turnsBack, said], [true, why, warning]);
  assert.ok(!note.includes('straight back'), 'the note does not repeat it');
  assert.equal(reallyTurnsBack(state), ['food', 'water'].includes(why) ? 'supplies' : why);
  assert.ok(go(structuredClone(state), 'blocks').note.includes(warning));
}

function assertFine(state) {
  const { ok, turnsBack, warning } = checkGo(state, 'blocks');
  assert.deepEqual([ok, turnsBack, warning], [true, undefined, undefined]);
  assert.equal(reallyTurnsBack(state), null);
}

test('no setting of "Go deeper" changes the warning', () => {
  for (const deeper of ['always', 'healthy', 'never']) {
    const state = owner();
    assert.ok(home.setDeeper(state, deeper).ok);
    assertFine(state);
    state.body.parts.chest.hp = 5;
    assertWarns(state, HURT, 'hurt');
  }
});

test('a hurt runner is warned about, just below the setting and not at it', () => {
  for (const [part, leaveAt] of [['chest', 35], ['head', 35], ['chest', 80]]) {
    const state = owner();
    setLeaveAt(state, leaveAt);
    const { max } = state.body.parts[part];
    state.body.parts[part].hp = (max * leaveAt) / 100 - 0.01;
    assertWarns(state, HURT, 'hurt');
    state.body.parts[part].hp = (max * leaveAt) / 100;
    assertFine(state);
  }
  const off = owner();
  setLeaveAt(off, 0);
  off.body.parts.chest.hp = 1;
  assert.equal(warningOf(off), undefined);
  assert.equal(reallyTurnsBack(off), 'clear'); // too dangerous, which go says once the guards are placed
});

test('a medkit the runner uses first prevents the warning, but only if it prevents the turn-back', () => {
  const state = owner(['smg'], { medkit: 1 });
  state.body.parts.chest.hp = 18;
  assertFine(state); // packed without a saved loadout
  saveLoadout(state, [], []);
  assertWarns(state, HURT, 'hurt'); // left at home
  saveLoadout(state, [{ id: 'medkit', n: 1 }], []);
  assertFine(state);

  // Too little is missing for the runner to use one, though the setting asks for more.
  setLeaveAt(state, 90);
  state.body.parts.chest.hp = state.body.parts.chest.max * 0.85;
  assertWarns(state, HURT, 'hurt');
});

test('too little ammo for one full reload is warned about, for each kind', () => {
  for (const [id, warning] of [['smg', ROUNDS], ['arifle', ROUNDS], ['sniper', ROUNDS], ['pump', SHELLS], ['lrifle', CELLS]]) {
    const state = owner([id], {}, 1000);
    const { primary } = state.equipped;
    setRounds(primary, primary.loaded.size - 1);
    assertWarns(state, warning, 'ammo');
    setRounds(primary, primary.loaded.size);
    assertFine(state);
  }
});

test('stored rounds, a spare or a second gun prevent the ammo warning', () => {
  const state = owner(['smg'], { r_pistol: 3 });
  setRounds(state.equipped.primary, 15);
  assertFine(state);
  state.items.r_pistol = 2;
  assertWarns(state, TAKE_KIT, 'ammo');
  state.equipped.sidearm = makeGun(state, state, 'hcannon', 0);
  assertFine(state);
  setRounds(state.equipped.sidearm, 9);
  assertWarns(state, TAKE_KIT, 'ammo');

  const laser = owner(['lrifle'], { cell: 1 });
  setRounds(laser.equipped.primary, 5);
  assertFine(laser);
});

test('no food or water is warned about, unless something to eat or drink goes along', () => {
  for (const [meter, item, warning] of [['water', 'water', WATER], ['food', 'beans', FOOD]]) {
    const state = owner();
    state.body[meter] = B.run.leaveBelow - 5;
    assertWarns(state, warning, meter);
    state.items[item] = 1;
    assertFine(state); // packed without a saved loadout
    saveLoadout(state, [], []);
    assertWarns(state, warning, meter);
    saveLoadout(state, [], [{ id: item, n: 1 }]);
    assertFine(state);
    state.body[meter] = 2;
    assertFine(state);
  }
  const state = owner();
  Object.assign(state.body, { food: 5, water: 5 });
  assert.deepEqual([checkGo(state, 'blocks').turnsBack, warningOf(state)], ['supplies', BOTH]);
  assert.equal(reallyTurnsBack(state), 'supplies');
});

test('a meter that runs too low within the first steps counts too, and not one that lasts', () => {
  for (const [meter, warning] of [['water', WATER], ['food', FOOD]]) {
    const state = owner();
    const drained = (B.body.drain[meter] / 60) * B.run.straightBack;
    state.body[meter] = B.run.leaveBelow;
    assertWarns(state, warning, meter);
    state.body[meter] = B.run.leaveBelow + drained * 0.6;
    assertWarns(state, warning, meter);
    state.body[meter] = B.run.leaveBelow + drained * 1.1;
    assertFine(state);
  }
});

test('a refusal comes without the warning', () => {
  const state = owner([]);
  state.body.parts.chest.hp = 5;
  const { ok, warning } = checkGo(state, 'blocks');
  assert.deepEqual([ok, warning], [false, undefined]);
});

/** A runner in any state a player could be in, and some they could hardly be in. */
function anyone(src) {
  const state = newState(int(src, 1, 1e9), 0);
  const isThirsty = chance(src, 0.2);
  if (chance(src, 0.8)) for (const slot of Object.keys(state.equipped)) state.equipped[slot] = null;
  state.xp = pick(src, [0, 500, 5000, 50000]);
  const share = () => pick(src, [0, 0.05, 0.5, 0.9, 0.99, 1, 1, 1]);
  for (const slot of ['primary', 'sidearm']) {
    if (chance(src, 0.35)) continue;
    const gun = makeGun(state, src, pick(src, Object.keys(GUNS).filter((id) => GUNS[id].slot === slot)), int(src, 0, 3));
    gun.loaded.rounds = Math.floor(gun.loaded.size * share());
    if (!GUNS[gun.id].tube && chance(src, 0.1)) gun.loaded = null;
    state.equipped[slot] = gun;
  }
  for (const id of Object.keys(GEAR)) if (chance(src, 0.15)) state.equipped[GEAR[id].slot] = makeGear(state, src, id, int(src, 0, 3));
  for (const { id, type } of Object.values(ITEMS)) {
    const isSupply = ['ammo', 'mag', 'med', 'food', 'drink'].includes(type);
    if (isSupply && !(isThirsty && type !== 'ammo') && chance(src, 0.12)) state.items[id] = int(src, 1, type === 'ammo' ? 40 : 3);
  }
  for (const part of Object.values(state.body.parts)) {
    if (chance(src, 0.4)) part.hp = Math.max(0.5, part.max * next(src));
  }
  for (const name of ['stomach', 'armL', 'armR', 'legL', 'legR']) {
    const part = state.body.parts[name];
    if (chance(src, 0.08)) Object.assign(part, { hp: 0, zero: true });
    if (name !== 'stomach' && chance(src, 0.08)) part.broken = true;
  }
  for (const meter of ['food', 'water']) if (isThirsty || chance(src, 0.4)) state.body[meter] = pick(src, [0, 10, 19.9, 20, 20.3, 21, 25, 39, 60]);
  setLeaveAt(state, pick(src, [0, 20, 35, 35, 35, 60, 90]));
  if (chance(src, 0.4)) {
    const owned = (...types) => Object.keys(state.items).filter((id) => types.includes(ITEMS[id].type) && chance(src, 0.6)).slice(0, 3);
    const asList = (ids) => ids.map((id) => ({ id, n: int(src, 1, 3) }));
    const [rig, pack] = [asList(owned('ammo', 'mag', 'med')), asList(owned('food', 'drink'))];
    while (!saveLoadout(state, rig, pack).ok) (rig.length ? rig : pack).pop(); // until it fits
  }
  return state;
}

test('the warning always matches what really happens at the start of a run', () => {
  const src = { rng: 20261228 };
  const seen = {};
  let runs = 0;
  while (runs < 1500) {
    const state = anyone(src);
    const before = structuredClone(state);
    const { ok, turnsBack, warning } = checkGo(state, 'blocks');
    assert.deepEqual(state, before, 'checkGo changed something');
    if (!ok) continue;
    runs += 1;
    const really = reallyTurnsBack(state);
    const expected = ['food', 'water'].includes(turnsBack) ? 'supplies' : turnsBack ?? null;
    // With every area too dangerous they turn back at once, before running out of anything on the way.
    if (['clear', 'worn'].includes(really)) assert.ok([null, 'supplies'].includes(expected), `${expected}, but ${really}`);
    else assert.equal(expected, really, JSON.stringify(state));
    assert.equal(Boolean(warning), Boolean(turnsBack));
    seen[turnsBack ?? 'fine'] = (seen[turnsBack ?? 'fine'] ?? 0) + 1;
  }
  for (const key of ['fine', 'hurt', 'ammo', 'food', 'water', 'supplies']) assert.ok(seen[key] >= 20, JSON.stringify(seen));
});

// --- Putting it right at home ---

const listed = (state) => home.remedies(state, checkGo(state, 'blocks').turnsBack).map(({ id, part, meter }) => [id, part, meter]);

test('lost health is listed with its cure when it would turn them back or is well down, medkit or not', () => {
  const state = owner(['smg'], {}, 20);
  assert.deepEqual(listed(state), []);
  state.body.parts.legL.hp -= 10;
  assert.deepEqual(listed(state), []); // a scratch
  state.items.medkit = 1;
  assert.deepEqual(listed(state), [['medkit', null, null]]); // but there is something to use
  delete state.items.medkit;

  state.body.parts.chest.hp = 18;
  assert.deepEqual(listed(state), [['medkit', null, null]]);
  assert.ok(buy(state, 'medkit', 1).ok);
  assert.ok(use(state, 'medkit').ok);
  assert.deepEqual([listed(state), state.cash], [[], 0]);
  assertFine(state);

  // Well down, though nothing turns them back.
  setLeaveAt(state, 0);
  const setAll = (share) => { for (const part of Object.values(state.body.parts)) part.hp = part.max * share; };
  setAll(B.body.wellDown);
  assert.deepEqual(listed(state), []);
  setAll(B.body.wellDown - 0.01);
  assert.deepEqual(listed(state), [['medkit', null, null]]);
  setAll(1);
  state.body.parts.chest.hp = state.body.parts.chest.max * B.body.critical - 1;
  assert.deepEqual(listed(state), [['medkit', null, null]]);
});

test('food and drink are listed when the lack of them would turn the runner back: the smallest owned, else the cheapest sold', () => {
  const state = owner(['smg'], {}, 10);
  saveLoadout(state, [], []);
  state.body.water = 10;
  assert.deepEqual(listed(state), [['water', null, 'water']]);
  Object.assign(state.items, { canteen: 1, tea: 1 });
  assert.deepEqual(listed(state), [['tea', null, 'water']]);
  assert.ok(use(state, 'tea').ok);
  assert.deepEqual(listed(state), []);
  Object.assign(state.body, { food: 0, water: 0 });
  assert.deepEqual(listed(state), [['bread', null, 'food'], ['canteen', null, 'water']]);
});

// --- The free kit ---

test('the kit is offered too when every gun would turn the runner back for ammo and cash cannot fix it', () => {
  const state = owner(['smg'], {}, 2);
  setRounds(state.equipped.primary, 15);
  assert.equal(kitOffered(state), true); // 3 rounds at $1
  state.cash = 3;
  assert.equal(kitOffered(state), false);
  assert.equal(warningOf(state), ROUNDS);
  state.cash = 2;
  state.items.r_pistol = 1;
  assert.equal(kitOffered(state), false); // $2 buys the rest
  state.cash = 1;
  assert.equal(kitOffered(state), true);
  state.items.r_pistol = 3;
  assert.equal(kitOffered(state), false); // enough of their own
  delete state.items.r_pistol;

  // A gun in storage counts as much as a worn one.
  const rifle = makeGun(state, state, 'arifle', 0);
  state.equipment.push(rifle);
  assert.equal(kitOffered(state), false);
  setRounds(rifle, 28);
  assert.equal(kitOffered(state), true);
  state.items.r_light = 1; // and $1 for the last one
  assert.equal(kitOffered(state), false);
});

test('a missing magazine counts with the rounds to fill it, and a cell at its price', () => {
  const state = owner(['smg'], { r_pistol: 10 }, 13);
  state.equipped.primary.loaded = null;
  state.equipped.sidearm = makeGun(state, state, 'hcannon', 0);
  setRounds(state.equipped.sidearm, 2);
  assert.equal(kitOffered(state), true); // a magazine at $6 and 8 rounds
  state.cash = 14;
  assert.equal(kitOffered(state), false);

  const laser = owner(['lrifle'], {}, 29);
  setRounds(laser.equipped.primary, 12);
  assert.equal(kitOffered(laser), true);
  laser.cash = 30;
  assert.equal(kitOffered(laser), false);
});

test('taking the kit stores the worn guns with their rounds, and the runner then stays out', () => {
  const state = owner(['smg', 'hcannon'], { m_pistol: 1 });
  const { primary, sidearm } = state.equipped;
  setRounds(primary, 15);
  setRounds(sidearm, 4);
  const helmet = makeGear(state, state, 'helmet1', 0);
  state.equipped.helmet = helmet;
  assertWarns(state, TAKE_KIT, 'ammo');
  assert.ok(takeKit(state).ok);
  assert.deepEqual(state.equipment, [primary, sidearm]);
  assert.deepEqual([primary.loaded.rounds, sidearm.loaded.rounds, state.items], [15, 4, { m_pistol: 1 }]);
  assert.deepEqual([state.equipped.primary, state.equipped.sidearm.kit, state.equipped.helmet], [null, true, helmet]);
  assert.equal(kitOffered(state), false);
  assertFine(state);
});

test('a used kit gun beside an own gun with too few rounds can be swapped for a fresh kit', () => {
  const state = newState(1, 0);
  state.cash = 0;
  state.equipped.primary = makeGun(state, state, 'smg', 0);
  setRounds(state.equipped.primary, 5);
  assert.equal(kitOffered(state), false); // the kit gun is still full
  setRounds(state.equipped.sidearm, 6);
  assertWarns(state, TAKE_KIT, 'ammo');
  assert.equal(kitOffered(state), true);
  assert.ok(takeKit(state).ok);
  assert.deepEqual([state.equipment.length, state.equipped.sidearm.loaded.rounds], [1, 18]);
  assertFine(state);

  // With only the kit gun worn it is filled for free anyway.
  setRounds(state.equipped.sidearm, 6);
  assert.equal(kitOffered(state), false);
  assertFine(state);
});

test('the kit is offered exactly when the runner has no way to stay out with what they own or can buy', () => {
  const src = { rng: 77 };
  let offered = 0;
  for (let i = 0; i < 600; i++) {
    const state = anyone(src);
    state.cash = int(src, 0, 40);
    Object.assign(state, { loadout: null, body: newState(1, 0).body });
    if (chance(src, 0.5)) unequip(state, 'primary');
    const isOffered = kitOffered(state);
    offered += isOffered;
    const guns = [...Object.values(state.equipped), ...state.equipment].filter((inst) => inst && GUNS[inst.id] && !inst.kit);
    // Each gun on its own, with everything bought that it lacks.
    const works = guns.some((gun) => {
      const trial = structuredClone(state);
      for (const slot of ['primary', 'sidearm']) unequip(trial, slot);
      assert.ok(equip(trial, gun.uid).ok);
      for (;;) {
        const { ok, missing, turnsBack } = checkGo(trial, 'blocks');
        if (ok && !turnsBack) return true;
        const { ammo } = GUNS[gun.id];
        const lacks = missing.length ? missing : [{ id: ammo === 'cell' ? 'cell' : `r_${ammo}`, n: 1 }];
        if (!lacks.every(({ id, n }) => buy(trial, id, n).ok)) return false;
      }
    });
    const hasKit = Object.values(state.equipped).some((inst) => inst?.kit && GUNS[inst.id]);
    // With none that can be loaded it is offered whatever the cash, as ever.
    if (isOffered && guns.some((gun) => canLoad(gun, state))) assert.ok(!works, `offered to a runner who can stay out: ${JSON.stringify(state)}`);
    if (!isOffered && !works) assert.ok(hasKit, `not offered to a stuck runner: ${JSON.stringify(state)}`);
  }
  assert.ok(offered > 50, `${offered} offered`);
});
