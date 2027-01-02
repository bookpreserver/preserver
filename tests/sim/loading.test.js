import { test } from 'node:test';
import assert from 'node:assert/strict';
import B from '../../src/data/balance.js';
import { GEAR } from '../../src/data/gear.js';
import { GUNS } from '../../src/data/guns.js';
import { ITEMS } from '../../src/data/items.js';
import { SKILLS } from '../../src/data/skills.js';
import { total } from '../../src/sim/body.js';
import { makeGear, makeGun } from '../../src/sim/equipment.js';
import {
  buy, checkGo, defaultLoadout, go, kitOffered, previewLoadout, recoverHome, refill, sellEquipment, sellItem, tryAgain, waitingFor,
} from '../../src/sim/home.js';
import { loadAll, loadAtHome, loadingLeft, nextToLoad } from '../../src/sim/loading.js';
import { chance, int, pick } from '../../src/sim/rng.js';
import { addToRig, rigStacks, swapMag } from '../../src/sim/rig.js';
import { beginRun, finishRun, stepRun, turnsBack, willFindDanger } from '../../src/sim/run.js';
import { skillLevel } from '../../src/sim/skills.js';
import { storeMag, takeMags } from '../../src/sim/storage.js';
import { advance } from '../../src/state/clock.js';
import { newState } from '../../src/state/state.js';
import { census } from './census.js';

/** A runner at home with these guns and gear, full unless `rounds` says otherwise, and without the kit. */
function home({ worn = [], rounds = {}, items = {}, filled = {}, rig = null, seed = 1 } = {}) {
  const state = newState(seed, 0);
  for (const slot of Object.keys(state.equipped)) state.equipped[slot] = null;
  for (const id of worn) {
    const inst = GUNS[id] ? makeGun(state, state, id, 0) : makeGear(state, state, id, 0);
    if (id in rounds) inst.loaded.rounds = rounds[id];
    state.equipped[(GUNS[id] ?? GEAR[id]).slot] = inst;
  }
  Object.assign(state, { items: { ...items }, filled: structuredClone(filled) });
  if (rig) state.loadout = { gear: {}, rig: Object.entries(rig).map(([id, n]) => ({ id, n })), pack: [] };
  return state;
}

const magsLevel = ({ skills }) => skillLevel(skills.mags, SKILLS.mags.first).level;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);
const LONG = 1e6;

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

/** Home from a run, with run again on. */
function returned(state) {
  return Object.assign(state, { last: { out: true, map: 'blocks' }, again: true });
}

// --- How long it takes ---

test('a round takes its time, less with the skill', () => {
  const state = home({ items: { m_pistol: 1, r_pistol: 18 } });
  loadAtHome(state, 0.3 * 5);
  assert.deepEqual(state.filled.m_pistol, [5]);
  assert.equal(state.items.r_pistol, 13);
  assert.equal(state.skills.mags, 5);
  assert.equal(state.items.m_pistol, 1);

  const skilled = home({ items: { m_pistol: 1, r_pistol: 18 } });
  skilled.skills.mags = 1e9;
  loadAtHome(skilled, 0.3 * 3); // 40% less at the last level
  assert.deepEqual(skilled.filled.m_pistol, [5]);
});

test('each kind of round has its own time, and a shotgun is filled shell by shell', () => {
  for (const [ammo, seconds] of Object.entries({ pistol: 0.3, light: 0.35, heavy: 0.5 })) {
    const state = home({ items: { [`m_${ammo}`]: 1, [`r_${ammo}`]: 9 } });
    loadAtHome(state, seconds * 4 - 0.01);
    assert.deepEqual(state.filled[`m_${ammo}`], [3], ammo);
    loadAtHome(state, 0.01);
    assert.deepEqual(state.filled[`m_${ammo}`], [4], ammo);
  }
  const pump = home({ worn: ['pump'], rounds: { pump: 1 }, items: { r_shell: 9 } });
  loadAtHome(pump, 1);
  assert.deepEqual([pump.equipped.primary.loaded.rounds, pump.items.r_shell], [3, 7]);
  loadAtHome(pump, LONG);
  assert.deepEqual([pump.equipped.primary.loaded.rounds, pump.items.r_shell, pump.loading], [6, 4, 0]);
});

test('many small steps give the same as one big one', () => {
  const start = () => home({ worn: ['arifle'], rounds: { arifle: 3 }, items: { m_light: 4, m_light_x: 1, r_light: 400 } });
  const [short, long] = [start(), start()];
  for (let i = 0; i < 600; i++) loadAtHome(short, 0.1);
  loadAtHome(long, 60);
  assert.deepEqual(short, long);
  assert.ok(magsLevel(long) >= 1, 'a level was gained on the way');
  assert.ok(long.loading > 0, 'and a round was under way');
});

/** A random home with all kinds of magazines, guns, bags, and a loadout or not. Often both guns use the same ammo. */
function anyHome(src) {
  const pickOf = (slot, ammo) => pick(src, Object.values(GUNS).filter((gun) => gun.slot === slot && (!ammo || gun.ammo === ammo))).id;
  const guns = chance(src, 0.4) ? [pickOf('primary', 'pistol'), pickOf('sidearm', 'pistol')]
    : [chance(src, 0.8) && pickOf('primary'), chance(src, 0.6) && pickOf('sidearm')];
  const worn = [...guns, chance(src, 0.5) && pick(src, ['rig1', 'rig2', 'rig3'])].filter(Boolean);
  const state = home({ worn, seed: int(src, 1, 1e6) });
  for (const gun of [state.equipped.primary, state.equipped.sidearm]) {
    const extended = gun && ITEMS[`m_${GUNS[gun.id].ammo}_x`];
    if (extended && chance(src, 0.5)) gun.loaded.size = extended.rounds;
  }
  for (const gun of [state.equipped.primary, state.equipped.sidearm]) {
    if (!gun) continue;
    if (chance(src, 0.2) && !GUNS[gun.id].tube && GUNS[gun.id].ammo !== 'cell') gun.loaded = null;
    else gun.loaded.rounds = int(src, 0, gun.loaded.size);
  }
  for (const [id, { type, ammo }] of Object.entries(ITEMS)) {
    if (type === 'ammo' && chance(src, 0.7)) state.items[id] = int(src, 1, chance(src, 0.5) ? 40 : 150);
    if (type === 'mag') {
      for (let n = int(src, 0, 3); n > 0; n--) {
        if (ammo === 'cell') state.items.cell = (state.items.cell ?? 0) + 1;
        else storeMag(state, id, chance(src, 0.5) ? 0 : int(src, 1, ITEMS[id].rounds));
      }
    }
  }
  if (chance(src, 0.3)) state.cells.push(int(src, 1, 100));
  if (chance(src, 0.3)) state.items.medkit = 2;
  if (chance(src, 0.5)) {
    const some = Object.keys(ITEMS).filter((id) => ['ammo', 'mag', 'med'].includes(ITEMS[id].type) && chance(src, 0.3));
    state.loadout = { gear: {}, rig: some.map((id) => ({ id, n: int(src, 1, 40) })), pack: [] };
  }
  state.skills.mags = int(src, 0, 400);
  return state;
}

test('that is so from any start, and never loses a round', () => {
  const src = { rng: 5 };
  for (let i = 0; i < 300; i++) {
    const [short, long, all] = Array.from({ length: 3 }, ((state) => () => structuredClone(state))(anyHome(src)));
    const before = census(long);
    const seconds = int(src, 1, 1200) / 10;
    const steps = int(src, 2, 1200);
    for (let n = 0; n < steps; n++) loadAtHome(short, (Math.round(((n + 1) * seconds * 1000) / steps) - Math.round((n * seconds * 1000) / steps)) / 1000);
    loadAtHome(long, seconds);
    assert.deepEqual(short, long, `start ${i}`);
    assert.deepEqual(census(long), before);

    // All at once comes to the same as waiting for it.
    loadAtHome(long, LONG);
    loadAll(all);
    assert.deepEqual([all.items, all.filled, all.equipped], [long.items, long.filled, long.equipped], `start ${i}`);
    assert.equal(loadingLeft(long), 0);
    assert.deepEqual(census(long), before);
  }
});

test('open and closed give the same', () => {
  const start = () => home({ worn: ['arifle'], rounds: { arifle: 3 }, items: { m_light: 4, r_light: 200 }, rig: { m_light: 2, r_light: 20 } });
  const [open, closed] = [start(), start()];
  for (let now = 0; now <= 50_000; now += 250) advance(open, now, true);
  advance(closed, 50_000, false);
  for (const key of ['items', 'filled', 'loading', 'equipped', 'skills']) assert.deepEqual(open[key], closed[key], key);
  assert.ok(magsLevel(closed) >= 1 && closed.items.r_light > 0);
});

// --- In what order ---

test('guns first, then the loadout, then the rest', () => {
  const state = home({
    worn: ['arifle', 'pistol'], rounds: { arifle: 28, pistol: 16 }, rig: { m_pistol: 2, m_light: 1, r_light: 10 },
    items: { m_pistol: 3, m_light: 2, m_heavy: 1, r_pistol: 200, r_light: 100, r_heavy: 3 },
  });
  const order = [];
  for (let next = nextToLoad(state); next; next = nextToLoad(state)) {
    const before = structuredClone([state.equipped, state.filled]);
    next.load();
    const [equipped, filled] = before;
    const where = equipped.primary.loaded.rounds !== state.equipped.primary.loaded.rounds ? 'primary'
      : equipped.sidearm.loaded.rounds !== state.equipped.sidearm.loaded.rounds ? 'sidearm'
        : Object.keys(state.filled).find((id) => String(state.filled[id]) !== String(filled[id]));
    if (order.at(-1)?.where === where) order.at(-1).n += 1;
    else order.push({ where, n: 1 });
  }
  assert.deepEqual(order, [
    { where: 'primary', n: 2 }, { where: 'sidearm', n: 2 },
    { where: 'm_pistol', n: 36 }, { where: 'm_light', n: 30 }, // as the loadout lists them
    { where: 'm_pistol', n: 18 }, { where: 'm_light', n: 30 }, { where: 'm_heavy', n: 3 },
  ]);
  assert.deepEqual(state.filled, { m_pistol: [18, 18, 18], m_light: [30, 30], m_heavy: [3] });
});

test('the rest leaves the loose rounds that the loadout packs', () => {
  const state = home({ worn: ['arifle'], rig: { m_light: 1, r_light: 60 }, items: { m_light: 4, r_light: 100 } });
  loadAtHome(state, LONG);
  assert.deepEqual([state.filled.m_light, state.items.r_light], [[30, 10], 60]);
  assert.deepEqual(checkGo(state, 'blocks').missing, []);
});

test('without a saved loadout the default one counts, and stays the same while its magazines fill', () => {
  const state = home({ worn: ['arifle'], items: { m_light: 5, m_light_x: 1, r_light: 170 } });
  const wanted = defaultLoadout(state);
  assert.deepEqual(wanted.rig, [{ id: 'm_light_x', n: 1 }, { id: 'm_light', n: 1 }, { id: 'r_light', n: 60 }]);
  for (let i = 0; i < 40; i++) {
    loadAtHome(state, 0.5);
    assert.deepEqual(defaultLoadout(state), wanted);
  }
  loadAtHome(state, LONG);
  assert.deepEqual([state.filled, state.items.r_light], [{ m_light_x: [60], m_light: [30, 20] }, 60]);
});

test('a worn gun gets a fuller magazine from storage, but none of another size that the loadout packs', () => {
  const fresh = (rig) => home({ worn: ['arifle'], rounds: { arifle: 4 }, items: { m_light: 1, m_light_x: 1, r_light: 0 }, filled: { m_light_x: [50], m_light: [20] }, rig });
  const state = fresh({ m_light: 1 });
  loadAtHome(state, 0);
  assert.deepEqual([state.equipped.primary.loaded, state.items.m_light, state.filled], [{ size: 60, rounds: 50 }, 2, { m_light: [20, 4] }]);
  const packed = fresh({ m_light_x: 1 });
  loadAtHome(packed, 0);
  assert.deepEqual([packed.equipped.primary.loaded, packed.filled], [{ size: 30, rounds: 20 }, { m_light_x: [50], m_light: [4] }]);
});

test('kit guns are never loaded from storage, and the free kit needs no loading', () => {
  const state = newState(1, 0);
  state.equipped.sidearm.loaded.rounds = 2;
  Object.assign(state.items, { m_pistol: 1, r_pistol: 30 });
  assert.equal(loadingLeft(state), 0);
  assert.equal(checkGo(state, 'blocks').loadingLeft, undefined);
  loadAtHome(state, LONG);
  assert.equal(state.equipped.sidearm.loaded.rounds, 2);
  assert.deepEqual([state.filled, state.items.r_pistol], [{ m_pistol: [18] }, 12]);
  assert.ok(go(state, 'blocks').ok);
  assert.equal(state.equipped.sidearm.loaded.rounds, 18);
});

test('healing and loading go on side by side', () => {
  const [both, healing, loading] = [0, 1, 2].map(() => home({ worn: ['arifle'], rounds: { arifle: 0 }, items: { m_light: 1, r_light: 50 } }));
  for (const state of [both, healing]) state.body.parts.chest.hp = 40;
  healing.items = {};
  for (const state of [both, healing, loading]) recoverHome(state, 9);
  assert.ok(total(both.body) > 0 && both.body.parts.chest.hp > 40);
  assert.deepEqual(both.body, healing.body);
  assert.deepEqual([both.items, both.filled, both.equipped, both.loading], [loading.items, loading.filled, loading.equipped, loading.loading]);
  assert.equal(both.equipped.primary.loaded.rounds, 25);
});

// --- Time left, and trials ---

test('loadingLeft is when the guns and the loadout are full, with levels gained on the way', () => {
  const start = () => home({ worn: ['arifle'], rounds: { arifle: 0 }, items: { m_light: 6, r_light: 500 }, rig: { m_light: 3 } });
  const state = start();
  state.skills.mags = 39;
  near(checkGo(state, 'blocks').loadingLeft, loadingLeft(state));
  assert.ok(loadingLeft(state) < 120 * 0.35);
  loadAtHome(state, loadingLeft(state) - 0.01);
  assert.deepEqual(state.filled.m_light, [30, 30, 29]);
  near(loadingLeft(state), 0.01);
  loadAtHome(state, 0.01);
  assert.deepEqual(state.filled.m_light, [30, 30, 30]);
  assert.equal(loadingLeft(state), 0); // the rest is not waited for
  assert.ok(nextToLoad(state));
  assert.equal(checkGo(state, 'blocks').loadingLeft, undefined);
});

test('where only shells are left to load, that is told apart, also by run again', () => {
  const told = (state) => [checkGo(state, 'blocks').onlyShells, waitingFor(returned(state))];
  const shells = { worn: ['pump'], rounds: { pump: 0 }, items: { r_shell: 30 }, rig: { r_shell: 10 } };
  assert.deepEqual(told(home(shells)), [true, 'shells']);
  const both = home({ ...shells, worn: ['pump', 'pistol'], items: { r_shell: 30, m_pistol: 1, r_pistol: 18 }, rig: { m_pistol: 1, r_shell: 10 } });
  assert.deepEqual(told(both), [undefined, 'loading']);
  const mags = home({ worn: ['arifle'], items: { m_light: 1, r_light: 30 }, rig: { m_light: 1 } });
  assert.deepEqual(told(mags), [undefined, 'loading']);
  loadAtHome(mags, LONG);
  assert.deepEqual(told(mags), [undefined, null]);
});

test('asking and trying out change nothing', () => {
  const src = { rng: 9 };
  for (let i = 0; i < 60; i++) {
    const state = deepFreeze(returned(anyHome(src)));
    const { supplies } = checkGo(state, 'blocks');
    kitOffered(state);
    loadingLeft(state);
    waitingFor(state);
    previewLoadout(state, [{ id: 'm_light', n: 2 }], []);
    if (state.equipped.primary) turnsBack(state, 'blocks', supplies);
  }
});

// --- Going ---

test('go before it is done takes part-full magazines and loose rounds', () => {
  const state = home({ worn: ['arifle', 'rig2'], rounds: { arifle: 30 }, items: { m_light: 3, r_light: 100 }, rig: { m_light: 2 } });
  loadAtHome(state, 0.35 * 40);
  assert.deepEqual(state.filled.m_light, [30, 10]);
  const before = census(state);
  const { ok, missing, supplies } = checkGo(state, 'blocks');
  assert.deepEqual([ok, missing], [true, []]);
  assert.deepEqual(go(state, 'blocks'), { ok: true, missing: [] });
  assert.deepEqual(state.run.rig.stacks, supplies.rig);
  assert.deepEqual(state.run.rig.stacks.map(({ id, n, rounds }) => ({ id, n, rounds })), [
    { id: 'm_light', n: 2, rounds: [30, 10] }, { id: 'r_light', n: 20, rounds: undefined }, // what was still to be loaded
  ]);
  assert.deepEqual([state.items, state.filled], [{ m_light: 1, r_light: 40 }, {}]);
  assert.deepEqual(census(state), before);
});

test('go makes no rounds when a gun would get another magazine once all is loaded', () => {
  const state = home({
    worn: ['smg', 'pistol'], rounds: { smg: 0, pistol: 2 }, items: { r_pistol: 30, m_pistol: 1 }, filled: { m_pistol: [16] }, rig: { r_pistol: 30 },
  });
  state.equipped.primary.loaded.size = state.equipped.sidearm.loaded.size = 36;
  const before = census(state);
  assert.equal(before.r_pistol, 48);
  assert.ok(go(state, 'blocks').ok);
  assert.deepEqual(census(state), before);
});

test('go makes and loses no rounds from any start, at any time while loading', () => {
  const src = { rng: 11 };
  let went = 0;
  for (let i = 0; i < 1500; i++) {
    const state = anyHome(src);
    const before = census(state);
    loadAtHome(state, chance(src, 0.4) ? 0 : int(src, 1, 300) / 10);
    if (!go(state, 'blocks').ok) continue;
    went += 1;
    assert.deepEqual(census(state), before, `start ${i}`);
  }
  assert.ok(went > 800, `${went}`);
});

test('rounds still to be loaded stay at home if the rig has no room, and an empty gun can go with them', () => {
  const full = home({ worn: ['arifle'], items: { m_light: 6, r_light: 300, bandage: 12 }, rig: { m_light: 6, bandage: 12 } });
  const before = census(full);
  assert.ok(go(full, 'blocks').ok);
  assert.ok(full.run.rig.stacks.every(({ id }) => id !== 'r_light'));
  assert.deepEqual(census(full), before);

  const empty = home({ worn: ['arifle'], rounds: { arifle: 0 }, items: { r_light: 50 }, rig: {} });
  assert.equal(checkGo(empty, 'blocks').warning, undefined);
  assert.ok(go(empty, 'blocks').ok);
  assert.deepEqual([empty.equipped.primary.loaded.rounds, empty.run.rig.stacks[0].n, empty.items.r_light], [0, 30, 20]);
  while (empty.run.phase === 'walk') stepRun(empty);
  assert.equal(empty.run.phase, 'refill');
});

test('a gun that only has to wait for its rounds is told so', () => {
  const state = home({ worn: ['arifle'], rounds: { arifle: 0 }, items: { r_light: 50, bandage: 24 }, rig: { bandage: 24 } });
  assert.equal(checkGo(state, 'blocks').warning, "Too few rounds loaded: they'll turn straight back. Wait for the rest.");
  loadAtHome(state, LONG);
  assert.equal(checkGo(state, 'blocks').warning, undefined);
});

test('short means the same before and after loading', () => {
  const state = home({ worn: ['arifle'], rounds: { arifle: 10 }, items: { m_light: 2, r_light: 50 }, rig: { m_light: 2, r_light: 10 } });
  const missing = [{ id: 'r_light', n: 40 }];
  for (const seconds of [0, 5, 5, LONG]) {
    loadAtHome(state, seconds);
    const said = checkGo(state, 'blocks');
    assert.deepEqual([said.missing, said.note], [missing, 'Short of light rounds ×40.']);
    assert.deepEqual(refill(structuredClone(state)).missing, missing);
  }
});

// --- Buying and selling ---

test('selling a full magazine leaves its rounds', () => {
  const state = home({ items: { m_light: 3, r_light: 5 }, filled: { m_light: [30, 12] } });
  assert.ok(sellItem(state, 'm_light', 1).ok); // the empty one
  assert.deepEqual([state.items, state.filled], [{ m_light: 2, r_light: 5 }, { m_light: [30, 12] }]);
  assert.ok(sellItem(state, 'm_light', 1).ok);
  assert.deepEqual([state.items, state.filled], [{ m_light: 1, r_light: 17 }, { m_light: [30] }]);
  assert.ok(sellItem(state, 'm_light', 1).ok);
  assert.deepEqual([state.items, state.filled], [{ r_light: 47 }, {}]);
});

test('a sold gun leaves its magazine as full as it is, and bought rounds are loaded', () => {
  const state = home({ worn: ['smg'] });
  const gun = makeGun(state, state, 'arifle', 0);
  gun.loaded.rounds = 7;
  state.equipment.push(gun);
  assert.ok(sellEquipment(state, gun.uid).ok);
  assert.deepEqual([state.items, state.filled], [{ m_light: 1 }, { m_light: [7] }]);
  state.cash = 100;
  assert.ok(buy(state, 'r_light', 10).ok);
  loadAtHome(state, LONG);
  assert.deepEqual([state.items, state.filled], [{ m_light: 1 }, { m_light: [17] }]);
});

test('takeMags gives the fullest first, and empty ones last', () => {
  const state = home({ items: { m_light: 4 }, filled: { m_light: [30, 12] } });
  assert.deepEqual(takeMags(state, 'm_light', 1), [30]);
  assert.deepEqual(state.filled, { m_light: [12] });
  assert.deepEqual(takeMags(state, 'm_light', 9), [12, 0, 0]);
  assert.deepEqual([state.items, state.filled], [{}, {}]);
});

// --- Run again ---

test('run again waits for loading, and not for rounds that are not there', () => {
  const state = returned(home({ worn: ['arifle'], rounds: { arifle: 0 }, items: { m_light: 2, r_light: 90 }, rig: { m_light: 2 } }));
  let seconds = 0;
  while (!tryAgain(state)) {
    assert.deepEqual([waitingFor(state), state.again, state.againOff], ['loading', true, null]);
    recoverHome(state, 1);
    seconds += 1;
  }
  assert.ok(seconds > 25 && seconds <= Math.ceil(90 * 0.35), `${seconds}`);
  assert.deepEqual(state.run.rig.stacks.map(({ rounds }) => rounds), [[30, 30]]);
  assert.equal(state.equipped.primary.loaded.rounds, 30);

  const short = returned(home({ worn: ['arifle'], items: { m_light: 2, r_light: 40 }, rig: { m_light: 2 } }));
  assert.equal(waitingFor(short), null);
  assert.equal(tryAgain(short), false);
  assert.deepEqual([short.again, short.againOff], [false, 'Run again is off. Short of light rounds ×20.']);
});

// --- On a run ---

/** On a run, in the refill phase, with an empty magazine and loose rounds. */
function refilling(level = 0) {
  const state = home({ worn: ['pistol'], items: { m_pistol: 1, r_pistol: 40 }, rig: { m_pistol: 1, r_pistol: 20 } });
  state.skills.mags = level;
  assert.ok(go(state, 'blocks').ok);
  while (state.run.phase !== 'refill') stepRun(state);
  return state;
}

const magIn = ({ run }) => run.rig.stacks.find(({ id }) => id === 'm_pistol').rounds[0];

test('on a run rounds are loaded one at a time, and train the skill', () => {
  const state = refilling();
  const loose = () => state.run.rig.stacks.find(({ id }) => id === 'r_pistol')?.n ?? 0;
  const start = loose();
  const events = [];
  for (let from = state.run.t; state.run.phase === 'refill'; near(state.run.t - from, events.length * 0.3)) {
    const seen = events.length;
    while (state.run.phase === 'refill' && events.length === seen) events.push(...stepRun(state));
  }
  assert.deepEqual(events, Array.from({ length: 18 }, (_, i) => ({ type: 'loaded', ammo: 'pistol', rounds: i + 1, size: 18 })));
  assert.deepEqual([magIn(state), start - loose(), state.skills.mags], [18, 18, 18]);
});

test('the skill makes loading on a run faster by as much as at home', () => {
  const state = refilling(1e9);
  const from = state.run.t;
  while (state.run.phase === 'refill') stepRun(state);
  assert.ok(Math.abs(state.run.t - from - 18 * 0.18) < 0.11, `${state.run.t - from} seconds`);
});

/** Out with a gun that holds `rounds`, one empty magazine if it takes any, loose rounds, and a body like this. */
function wounded(id, rounds, hurt, more = {}) {
  const { ammo } = GUNS[id];
  const mag = ITEMS[`m_${ammo}`] ? { [`m_${ammo}`]: 1 } : {};
  const state = home({ worn: [id], rounds: { [id]: rounds }, items: { ...mag, [`r_${ammo}`]: 40, ...more }, rig: { ...mag, [`r_${ammo}`]: 20, ...more } });
  assert.ok(go(state, 'blocks').ok);
  Object.assign(state.run, { containers: [], groups: [] });
  hurt(state.body.parts);
  return state;
}

/** How many rounds they load before they walk on, once they have started to decide. */
function loadsBeforeWalking(state) {
  let loaded = 0;
  for (let ticks = 0; state.run && (ticks < 12 || state.run.phase !== 'walk'); ticks++) loaded += stepRun(state).filter(({ type }) => type === 'loaded').length;
  return loaded;
}

const bleeds = ({ armL }) => { armL.bleed = 1; };
const badlyHurt = ({ chest }) => { chest.hp = chest.max * 0.2; };

test('bleeding with nothing for it, or badly hurt, the runner only loads until a gun can fight', () => {
  for (const hurt of [bleeds, badlyHurt]) {
    assert.equal(loadsBeforeWalking(wounded('pistol', 0, hurt)), 1);
    assert.equal(loadsBeforeWalking(wounded('pistol', 5, hurt)), 0);
    assert.equal(loadsBeforeWalking(wounded('pump', 0, hurt)), 1);
    assert.equal(loadsBeforeWalking(wounded('pump', 3, hurt)), 0);
  }
  assert.equal(loadsBeforeWalking(wounded('pistol', 5, () => {})), 13 + 18);
  assert.equal(loadsBeforeWalking(wounded('pistol', 5, bleeds, { bandage: 1 })), 13 + 18, 'a bandage first, then everything');
});

test('a full spare magazine or another gun that is ready will do for a wounded runner', () => {
  const spare = wounded('pistol', 0, bleeds);
  spare.run.rig.stacks.find(({ id }) => id === 'm_pistol').rounds = [18];
  assert.equal(loadsBeforeWalking(spare), 0);

  const two = home({ worn: ['arifle', 'pistol'], rounds: { arifle: 0 }, items: { r_light: 40 }, rig: { r_light: 20 } });
  assert.ok(go(two, 'blocks').ok);
  Object.assign(two.run, { containers: [], groups: [] });
  bleeds(two.body.parts);
  assert.equal(loadsBeforeWalking(two), 0);
});

test('a runner who starts to bleed while loading stops after that round', () => {
  const state = refilling();
  while (magIn(state) < 5) stepRun(state);
  bleeds(state.body.parts);
  assert.equal(loadsBeforeWalking(state), 1);
  assert.equal(magIn(state), 6);
});

test('guards who come close on the way out stop loading', () => {
  const state = refilling();
  Object.assign(state.run, { leaving: 'pack', leftFrom: [...state.run.pos], leftAt: state.run.t });
  while (magIn(state) < 5) stepRun(state);
  const before = census(state);
  const [x, y] = state.run.pos;
  state.run.groups = [{ id: 99, area: 0, x: x - B.run.notice - 1, y, done: false, guards: [{ kind: 'drone', hp: 15 }] }];
  state.run.skipped = {};
  assert.deepEqual(stepRun(state), []);
  assert.deepEqual([state.run.phase, magIn(state), census(state)], ['walk', 5, before]);
});

test('on a run an attack stops loading and keeps what is loaded', () => {
  const state = refilling();
  while (magIn(state) < 5) stepRun(state);
  const before = census(state);
  const [group] = state.run.groups;
  state.run.pos = [group.x, group.y]; // they notice the runner at once
  state.run.skipped = {};
  const events = stepRun(state);
  assert.ok(events.some(({ type }) => type === 'fight'), 'no attack');
  assert.equal(state.run.phase, 'fight');
  assert.equal(magIn(state), 5);
  assert.deepEqual(census(state), before);
});

test('magazines come home as full as they are, and those of a lost run are gone', () => {
  const start = () => {
    const state = home({ worn: ['arifle'], items: { m_light: 3, r_light: 90 }, rig: { m_light: 2, r_light: 10 } });
    loadAll(state);
    assert.deepEqual([state.filled.m_light, state.items.r_light], [[30, 30, 20], 10]);
    assert.ok(go(state, 'blocks').ok);
    state.run.rig.stacks[0].rounds = [30, 4];
    return state;
  };
  const out = start();
  finishRun(out, 'out');
  assert.deepEqual([out.items, out.filled], [{ m_light: 3, r_light: 10 }, { m_light: [30, 20, 4] }]);
  const dead = start();
  finishRun(dead, 'dead');
  assert.deepEqual([dead.items, dead.filled], [{ m_light: 1 }, { m_light: [20] }]);
});

test('time at home during a run loads nothing', () => {
  const state = home({ worn: ['arifle'], items: { m_light: 9, r_light: 300 }, rig: { m_light: 1 } });
  assert.ok(go(state, 'blocks').ok);
  const before = structuredClone(state);
  recoverHome(state, LONG);
  loadAtHome(state, LONG);
  assert.deepEqual(state, before);
});

// --- The swap between fights ---

/** Out alone with these guns, holding `rounds`, and exactly these magazines and loose rounds in the rig. */
function outWith(worn, rounds, stacks, seed = 1) {
  const state = home({ worn, rounds, items: { r_pistol: 1, r_light: 1, r_shell: 1 }, seed });
  Object.assign(state, { loadout: { gear: {}, rig: [], pack: [] } });
  beginRun(state, 'blocks', { rig: stacks, pack: [] });
  Object.assign(state.run, { containers: [{ id: 1, area: 0, type: 'crate', x: 1000, y: 20, open: false }], groups: [], pos: [20, 20] });
  return state;
}

/** Everything up to the first steps of walking on: the phases in order with the seconds each took. */
function phasesOf(state) {
  const seen = [];
  for (let walked = 0; walked < 25; walked = state.run.phase === 'walk' ? walked + 1 : 0) { // 2.5 s, so that they look again
    stepRun(state);
    const { phase, now } = state.run;
    if (phase === 'walk') continue;
    if (seen.at(-1)?.phase !== phase) seen.push({ phase, now, ticks: 0 });
    seen.at(-1).ticks += 1;
  }
  return seen;
}

const magsOf = ({ run }, id) => rigStacks(run.rig).filter((stack) => stack.id === id).flatMap(({ rounds }) => rounds).sort((a, b) => b - a);

test('between fights a fuller magazine goes into the gun before rounds are loaded', () => {
  for (const [rounds, factor] of [[5, 1], [0, B.fight.emptyReload]]) {
    const state = outWith(['arifle'], { arifle: rounds }, [{ id: 'm_light', n: 2, rounds: [12, 28] }, { id: 'r_light', n: 3 }]);
    const before = census(state);
    const [swap, refill, ...more] = phasesOf(state);
    assert.deepEqual([swap.phase, swap.now, refill.phase, more], ['swap', 'Swapping in a fuller magazine', 'refill', []]);
    assert.ok(Math.abs(swap.ticks * B.tick - GUNS.arifle.reload * factor) <= B.tick, `${swap.ticks} ticks from ${rounds}`);
    assert.equal(state.equipped.primary.loaded.rounds, 30);
    assert.deepEqual(magsOf(state, 'm_light'), [13, rounds]); // the third round went into the fullest that is left
    assert.deepEqual(census(state), before);
    assert.equal(state.masteries.rifle, GUNS.arifle.reload, 'a finished reload, however fast it was');
  }
});

test('a swap takes the time of a reload in a fight: gear, arms and mastery count', () => {
  const ticks = (change) => {
    const state = outWith(['arifle'], { arifle: 5 }, [{ id: 'm_light', n: 1, rounds: [30] }]);
    change(state);
    return phasesOf(state)[0].ticks * B.tick;
  };
  const { reload } = GUNS.arifle;
  for (const [change, seconds] of [
    [({ run }) => { run.stats.reload = 1.2; }, reload * 1.2],
    [({ body }) => { Object.assign(body.parts.armL, { hp: 0, zero: true }); }, reload / 0.75],
    [({ masteries }) => { masteries.rifle = 1e9; }, reload * 0.8],
    [({ masteries }) => { masteries.smg = 1e9; }, reload],
  ]) assert.ok(Math.abs(ticks(change) - seconds) <= B.tick, `${ticks(change)}, not ${seconds}`);
});

test('a wounded runner who stops loading early still swaps', () => {
  for (const hurt of [bleeds, badlyHurt]) {
    const state = outWith(['arifle'], { arifle: 8 }, [{ id: 'm_light', n: 1, rounds: [30] }, { id: 'r_light', n: 60 }]);
    hurt(state.body.parts);
    assert.deepEqual(phasesOf(state).map(({ phase }) => phase), ['swap']);
    assert.equal(state.equipped.primary.loaded.rounds, 30);
  }
});

test('each gun gets the fullest magazine or cell that is left, and shotguns none', () => {
  const both = outWith(['smg', 'pistol'], { smg: 2, pistol: 1 }, [{ id: 'm_pistol', n: 2, rounds: [9, 15] }]);
  assert.deepEqual(phasesOf(both).map(({ phase }) => phase), ['swap']);
  assert.deepEqual([both.equipped.primary.loaded.rounds, both.equipped.sidearm.loaded.rounds, magsOf(both, 'm_pistol')], [15, 9, [2, 1]]);

  const cell = outWith(['rail'], { rail: 0 }, [{ id: 'cell', n: 2, rounds: [1, 1] }]);
  assert.deepEqual(phasesOf(cell), [], 'one charge is no use to a railgun');
  cell.run.rig.stacks[0].rounds = [1, 6];
  assert.equal(phasesOf(cell)[0].now, 'Swapping in a fuller cell');
  assert.equal(cell.equipped.primary.loaded.rounds, 6);

  const pump = outWith(['pump'], { pump: 0 }, [{ id: 'r_shell', n: 9 }]);
  assert.deepEqual(phasesOf(pump).map(({ phase }) => phase), ['refill']);
});

test('swapping ends, and loses nothing, whatever is in the rig', () => {
  const src = { rng: 5 };
  let swaps = 0;
  for (let n = 0; n < 400; n++) {
    const mags = (id, most) => {
      const rounds = Array.from({ length: int(src, 1, most) }, () => int(src, 0, ITEMS[id].rounds));
      return { id, n: rounds.length, rounds };
    };
    const primary = pick(src, ['smg', 'arifle', 'rail']);
    const ammo = GUNS[primary].ammo;
    const stacks = ammo === 'cell' ? [mags('cell', 3), mags('m_pistol', 2)] : [mags(`m_${ammo}`, 3), mags(`m_${ammo}_x`, 2), mags('m_pistol', 2)];
    if (chance(src, 0.7)) stacks.push({ id: 'r_pistol', n: int(src, 1, 40) });
    const state = outWith([primary, 'pistol'], { [primary]: int(src, 0, 18), pistol: int(src, 0, 18) }, stacks, n + 1);
    if (chance(src, 0.3)) bleeds(state.body.parts);
    const before = census(state);
    const guns = [state.equipped.primary, state.equipped.sidearm];
    const inside = () => guns.map(({ loaded }) => loaded.rounds);
    let last = inside();
    let own = 0;
    const steps = []; // swaps and loading, in turn
    for (let ticks = 0, walked = 0; walked < 25; ticks++) {
      assert.ok(ticks < 3000, `start ${n} never walks on`);
      const { phase } = state.run;
      stepRun(state);
      walked = state.run.phase === 'walk' ? walked + 1 : 0;
      const now = inside();
      assert.ok(now.every((rounds, i) => rounds >= last[i]), `start ${n}: a gun got an emptier magazine`);
      if (phase === 'swap' && String(now) !== String(last)) own += 1;
      if (['swap', 'refill'].includes(phase) && steps.at(-1) !== phase) steps.push(phase);
      last = now;
    }
    assert.ok(own <= 4 && steps.length <= 3, `start ${n}: ${own} swaps, ${steps}`);
    swaps += own;
    assert.deepEqual(census(state), before, `start ${n}`);
    for (const gun of guns) {
      const spares = rigStacks(state.run.rig).filter(({ id }) => ITEMS[id].type === 'mag' && ITEMS[id].ammo === GUNS[gun.id].ammo).flatMap(({ rounds }) => rounds);
      assert.ok(spares.every((rounds) => rounds <= gun.loaded.rounds || rounds < GUNS[gun.id].use), `start ${n}: a fuller one is left`);
    }
  }
  assert.ok(swaps > 300, `only ${swaps} swaps`);
});

test('an attack stops a swap, and no swap starts with guards close by on the way out', () => {
  const start = () => outWith(['arifle'], { arifle: 5 }, [{ id: 'm_light', n: 1, rounds: [30] }]);
  const drone = (x) => ({ id: 99, area: 0, x, y: 20, done: false, guards: [{ kind: 'drone', hp: 15 }] });
  const state = start();
  while (state.run.phase !== 'swap') stepRun(state);
  state.run.groups = [drone(20)];
  stepRun(state);
  assert.deepEqual([state.run.phase, state.equipped.primary.loaded.rounds, state.masteries.rifle], ['fight', 5, 0]);

  const leaving = start();
  Object.assign(leaving.run, { leaving: 'pack', leftFrom: [20, 20], leftAt: 0, groups: [drone(20 - B.run.notice - 1)] });
  for (let i = 0; i < 5; i++) stepRun(leaving);
  assert.deepEqual([leaving.run.phase, leaving.equipped.primary.loaded.rounds], ['walk', 5]);
});

test('trying out a run swaps and trains nothing at home', () => {
  const state = home({ worn: ['arifle'], rounds: { arifle: 5 }, items: { m_light: 1 }, filled: { m_light: [30] }, rig: { m_light: 1 } });
  deepFreeze(state.equipped);
  deepFreeze(state.masteries);
  const supplies = { rig: [{ id: 'm_light', n: 1, rounds: [30] }], pack: [] };
  const before = structuredClone(state);
  assert.equal(turnsBack(state, 'blocks', supplies), null);
  assert.deepEqual(state.equipped, before.equipped);
  assert.deepEqual(state.masteries, before.masteries);

  const out = outWith(['arifle'], { arifle: 5 }, supplies.rig);
  const set = structuredClone(out);
  willFindDanger(out);
  assert.deepEqual(out, set);
});

/** Ends the run after some steps, as if the runner had got out, and gives what the summary lists as found. */
function foundAfter(state, change = () => {}) {
  for (let i = 0; i < 60; i++) stepRun(state);
  change(state);
  finishRun(state, 'out');
  return state.last.items;
}

test('a magazine or cell swapped out of a gun is not found, and what is found counts wherever it is', () => {
  // The gun's own magazine is an extended one, and a standard one comes along.
  const start = () => {
    const state = outWith(['arifle'], { arifle: 5 }, [{ id: 'm_light', n: 1, rounds: [30] }]);
    state.run = null;
    state.equipped.primary.loaded.size = ITEMS.m_light_x.rounds;
    beginRun(state, 'blocks', { rig: [{ id: 'm_light', n: 1, rounds: [30] }], pack: [] });
    state.run.groups = [];
    return state;
  };
  const swapped = start();
  assert.deepEqual(foundAfter(swapped), {});
  assert.equal(swapped.last.value, 0);
  assert.deepEqual(swapped.items, { r_pistol: 1, r_light: 1, r_shell: 1, m_light_x: 1 }, 'it is in storage all the same');

  // Found before the swap, and in the gun by the end.
  const find = (id, rounds) => (state) => {
    addToRig(state.run.rig, id, 1, [state.equipped.primary], [rounds]);
    swapMag(state.run.rig, state.equipped.primary);
  };
  assert.deepEqual(foundAfter(start(), find('m_light', 30)), { m_light: 1, r_light: 30 });
  assert.deepEqual(foundAfter(start(), find('m_light_x', 60)), { m_light_x: 1, r_light: 60 });
  assert.deepEqual(foundAfter(outWith(['lrifle'], { lrifle: 3 }, [{ id: 'cell', n: 1, rounds: [20] }])), {});
  assert.deepEqual(foundAfter(outWith(['pump'], { pump: 0 }, [{ id: 'r_shell', n: 2 }]), ({ equipped }) => { equipped.primary.loaded.rounds += 3; }), { r_shell: 3 });

  const dead = start();
  for (let i = 0; i < 60; i++) stepRun(dead);
  finishRun(dead, 'dead');
  assert.deepEqual(dead.last.items, {});
});

test('a run saved before it was noted what the guns held ends with a sound summary and everything brought home', () => {
  const start = () => outWith(['arifle'], { arifle: 5 }, [{ id: 'm_light', n: 2, rounds: [30, 0] }]);
  const add = (id, rounds) => ({ run, equipped }) => addToRig(run.rig, id, 1, [equipped.primary], [rounds]);
  for (const change of [undefined, add('m_light_x', 0), add('m_pistol', 9)]) {
    const [old, noted] = [start(), start()];
    delete old.run.inGuns;
    const found = foundAfter(old, change);
    foundAfter(noted, change);
    assert.ok(Object.values(found).every((n) => Number.isInteger(n) && n > 0), JSON.stringify(found));
    assert.ok(old.last.value >= 0);
    for (const key of ['items', 'filled', 'cells', 'equipped']) assert.deepEqual(old[key], noted[key], key);
  }
  const plain = start();
  delete plain.run.inGuns;
  const loaded = plain.equipped.primary.loaded.rounds;
  foundAfter(plain);
  assert.equal(plain.items.m_light, 2);
  assert.equal(plain.filled.m_light.reduce((sum, n) => sum + n, 0) + plain.equipped.primary.loaded.rounds + plain.items.r_light, 30 + loaded + 1);
});

/** Just set out with an empty SMG, empty magazines and loose rounds. */
function emptyHanded(seed) {
  const state = home({ worn: ['smg', 'rig1'], rounds: { smg: 0 }, items: { m_pistol: 2, r_pistol: 90 }, rig: { m_pistol: 2, r_pistol: 60 }, seed });
  assert.ok(go(state, 'blocks').ok);
  return state;
}
const dangers = ({ run }) => Object.values(run.skipped).filter((why) => why !== 'level');

test('with the first round in, nobody is judged as bare-handed any more', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const state = emptyHanded(seed);
    assert.ok(dangers(state).length, 'bare hands are too weak');
    while (!stepRun(state).some(({ type }) => type === 'loaded')) assert.ok(dangers(state).length);
    assert.equal(state.run.area, null, 'still loading at the exit');
    assert.deepEqual(dangers(state), [], `seed ${seed}`);
  }
});

test('that goes the same through a save at every tick', () => {
  const state = emptyHanded(3);
  let other = structuredClone(state);
  for (let ticks = 0; state.run && ticks < 3000; ticks++) {
    other = JSON.parse(JSON.stringify(other));
    assert.deepEqual(stepRun(other), stepRun(state));
  }
  assert.deepEqual(JSON.parse(JSON.stringify(other)), JSON.parse(JSON.stringify(state)));
});

test('loading further on leaves the areas as they were judged, however hurt the runner is by now', () => {
  const state = emptyHanded(1);
  while (state.run.area === null) stepRun(state);
  const { run, equipped, body } = state;
  equipped.primary.loaded.rounds = 0;
  for (const stack of rigStacks(run.rig)) if (stack.rounds) stack.rounds = stack.rounds.map(() => 0);
  addToRig(run.rig, 'r_pistol', 30);
  body.parts.chest.hp = 35;
  Object.assign(run, { phase: 'refill', timer: 0 });
  const before = structuredClone(run.skipped);
  assert.ok(stepRun(state).some(({ type }) => type === 'loaded'));
  assert.deepEqual(run.skipped, before);
});
