import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import B from '../../src/data/balance.js';
import { GUNS } from '../../src/data/guns.js';
import { checkGo, go, tryAgain } from '../../src/sim/home.js';
import { finishRun, stepRun } from '../../src/sim/run.js';
import { progress, roomsView } from '../../src/sim/watch.js';
import { advance } from '../../src/state/clock.js';
import { load, MIGRATIONS, save } from '../../src/state/save.js';
import { newSkills } from '../../src/sim/skills.js';
import { loadAtHome, nextToLoad } from '../../src/sim/loading.js';
import { newState } from '../../src/state/state.js';
import { ITEMS } from '../../src/data/items.js';
import { playCareer } from '../../tools/careers.js';
import { prepare, SCENARIOS } from '../../tools/simulate.js';
import { census } from './census.js';

const KEY = 'preserver.v2';
const BAD = 'preserver.v2.bad';
const NOW = 1_800_000_000_000;

/** localStorage in memory. It records every key touched, and `full` makes writes throw. */
function memory(entries = {}) {
  const data = new Map(Object.entries(entries));
  return {
    data,
    touched: new Set(),
    full: false,
    getItem(key) {
      this.touched.add(key);
      return data.get(key) ?? null;
    },
    setItem(key, value) {
      this.touched.add(key);
      if (this.full) throw new Error('QuotaExceededError');
      data.set(key, String(value));
    },
  };
}

const saved = (changes = {}) => JSON.stringify({ ...newState(7, NOW), ...changes });

function midRun() {
  const state = newState(3, NOW);
  assert.ok(go(state, 'blocks').ok);
  for (let i = 0; i < 300; i++) stepRun(state);
  assert.ok(state.run);
  return state;
}

/** A bad save is copied aside and a new game starts in its place. */
function assertBad(raw) {
  const store = memory({ [KEY]: raw });
  const { state, note } = load(store, NOW);
  assert.equal(note, 'bad', raw);
  assert.equal(store.data.get(BAD), raw);
  assert.deepEqual(state, newState(NOW, NOW));
  assert.ok(save(store, state));
  assert.equal(store.data.get(BAD), raw);
}

test('save and load round trip', () => {
  const store = memory();
  const state = midRun();
  state.extra = { kept: true };
  assert.equal(save(store, state), true);
  const back = load(store, NOW + 5000);
  assert.equal(back.note, null);
  assert.deepEqual(back.state, JSON.parse(JSON.stringify(state)));
});

test('a missing save gives a new game', () => {
  assert.deepEqual(load(memory(), NOW), { state: newState(NOW, NOW), note: 'new' });
});

test('unreadable save is moved to preserver.v2.bad and a new game starts', () => {
  assertBad('{"version":1,');
  assertBad('');
});

test('a save of the wrong shape is bad', () => {
  const { body } = newState(7, NOW);
  for (const raw of ['null', '[]', '12', '{}']) assertBad(raw);
  for (const changes of [
    { cash: '50' }, { cash: null }, { again: 1 }, { equipment: {} }, { items: [] }, { run: 3 }, { version: 0 },
    { version: 1.5 }, { body: {} }, { body: { ...body, parts: {} } }, { body: { ...body, food: null } },
    { orders: { leaveAt: 35 } },
  ]) assertBad(saved(changes));
  assertBad(saved().replace('"cash":50', '"cash":1e999'));
  const { streak, ...missing } = newState(7, NOW);
  assertBad(JSON.stringify(missing));
});

test('a save with a malformed run or body is bad', () => {
  const state = JSON.parse(JSON.stringify(midRun()));
  const { run, body } = state;
  const SEARCH = { from: run.containers[0].id, group: null, w: 5, h: 4, stacks: [{ id: 'beans', n: 1, x: 0, y: 0, known: false, fate: null }], next: 0 };
  assert.ok(reloaded({ ...state, run: { ...run, search: SEARCH } }), 'this one is fine');
  const badRuns = [
    {}, { map: 'nowhere' }, { rng: null }, { t: '3' }, { phase: undefined }, { pos: [1] }, { pos: null }, { target: undefined },
    { skipped: null }, { leaving: 3 }, { pack: { slots: 6 } }, { pack: { ...run.pack, w: 0 } }, { pack: { ...run.pack, h: 1e9 } }, { rig: {} }, { rig: { ...run.rig, held: undefined } }, { found: {} }, { brought: null }, { kitLoad: null }, { inGuns: 3 },
    { stats: null }, { fight: 1 }, { fight: undefined }, { doing: 1 }, { tally: {} }, { containers: {} }, { groups: null },
    { phase: 'dance' }, { phase: 'toString' }, { target: 9999 }, { phase: 'walk', target: -1 }, { phase: 'open', target: null },
    { phase: 'open', target: 'exit' }, { phase: 'fight', fight: null }, { phase: 'fight', fight: { group: 9999 } },
    { found: { cash: -5, coins: 0 } }, { found: { cash: 5, coins: 0.5 } }, { rig: { ...run.rig, held: [{ id: 'm_light', n: 1, rounds: [31] }] } },
    { search: undefined }, { search: {} }, { search: { ...SEARCH, w: 0 } }, { search: { ...SEARCH, stacks: null } }, { search: { ...SEARCH, from: 9999 } },
    { search: { ...SEARCH, from: null, group: 9999 } }, { search: { ...SEARCH, next: 2 } }, { search: { ...SEARCH, next: '0' } },
    { search: { ...SEARCH, stacks: [{ ...SEARCH.stacks[0], known: 1 }] } }, { search: { ...SEARCH, stacks: [{ ...SEARCH.stacks[0], n: 0 }] } },
    { search: { ...SEARCH, interrupted: {} } }, { phase: 'identify', search: null }, { phase: 'identify', search: { ...SEARCH, next: null } },
    { pack: { ...run.pack, stacks: [{ id: 'beans', n: '1', x: 0, y: 0 }] } }, { rig: { ...run.rig, held: [{ id: 'm_light', n: 2, rounds: [3] }] } },
    { phase: 'treat', doing: null }, { phase: 'treat', doing: { id: 'beans' } }, { phase: 'eat', doing: null }, { phase: 'eat', doing: { id: 'nothing' } },
  ];
  assertBad(JSON.stringify({ ...state, run: {} }));
  for (const change of badRuns.slice(1)) assertBad(JSON.stringify({ ...state, run: { ...run, ...change } }));

  const withChest = (change) => ({ ...body, parts: { ...body.parts, chest: { ...body.parts.chest, ...change } } });
  for (const change of [{ bleed: undefined }, { bleed: 'light' }, { broken: 0 }, { zero: undefined }, { hp: null }]) {
    assertBad(JSON.stringify({ ...state, body: withChest(change) }));
  }
});

test('a run can be saved and loaded at any moment, whatever the runner is doing', () => {
  const store = memory();
  const seen = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    // Half with the free kit, half with more to carry, hungry and with every kind of med.
    const state = seed % 2 ? newState(seed, NOW) : prepare(SCENARIOS.mid);
    if (!(seed % 2)) Object.assign(state, { rng: seed, body: { ...state.body, food: 35, water: 35 } });
    assert.ok(go(state, 'blocks').ok);
    let phase = null;
    for (let n = 0; state.run; n++) {
      // At the start of whatever comes next, and now and then on the way.
      if (state.run.phase !== phase || n % 50 === 0) {
        phase = state.run.phase;
        seen.add(phase);
        assert.ok(save(store, state));
        const back = load(store, NOW);
        assert.equal(back.note, null, `seed ${seed}, ${phase}, tick ${n}`);
        assert.deepEqual(back.state, JSON.parse(JSON.stringify(state)));
      }
      stepRun(state);
    }
  }
  assert.deepEqual([...seen].sort(), ['eat', 'fight', 'identify', 'open', 'refill', 'swap', 'treat', 'walk']);
});

/** A state as it comes out of a save, or null if the save is bad. */
function reloaded(state) {
  const { state: back, note } = load(memory({ [KEY]: JSON.stringify(state) }), NOW);
  return note === 'bad' ? null : back;
}

const UNKNOWN = 'toString'; // on every object, but no item, gun or gear

test('unknown items, guns and gear are dropped wherever they are kept, and the rest of the save stays', () => {
  const inst = { uid: 99, id: UNKNOWN, rarity: 1, perks: [], bonus: null, kit: false };
  const clean = JSON.parse(JSON.stringify(prepare(SCENARIOS.mid)));
  clean.equipped.tool = null;
  clean.equipment = [{ ...clean.equipped.primary, uid: 90 }];
  clean.orders.keep = { ids: ['oil'], types: ['book'] };
  clean.seen = { beans: true };
  clean.last = {
    map: 'blocks', out: false, items: { beans: 2 }, equipment: [{ ...clean.equipped.rig, uid: 91 }], cash: 5, coins: 0, streakCoins: 0,
    value: 9, xp: 3, kills: 0, seconds: 9, leaving: null, tooDangerous: false, death: null, level: null, streak: 0, lost: [{ id: 'smg', rarity: 0 }],
  };
  const dirty = structuredClone(clean);
  dirty.items[UNKNOWN] = 3;
  dirty.seen[UNKNOWN] = true;
  dirty.equipped.tool = inst;
  dirty.equipment.unshift(inst);
  dirty.loadout.gear.tool = { id: UNKNOWN, rarity: 0 };
  dirty.loadout.rig.unshift({ id: UNKNOWN, n: 2 });
  dirty.loadout.pack.push({ id: UNKNOWN, n: 2 });
  dirty.orders.keep.ids.push(UNKNOWN);
  dirty.last.items[UNKNOWN] = 1;
  dirty.last.equipment.push(inst);
  dirty.last.lost.push({ id: UNKNOWN, rarity: 0 });
  assert.deepEqual(reloaded(dirty), clean);
  assert.ok(checkGo(reloaded(dirty), 'blocks').ok);

  // An item in place of a gun is no gun, and a gun is no item.
  assert.equal(reloaded({ ...clean, equipped: { ...clean.equipped, primary: { ...inst, id: 'beans' } } }).equipped.primary, null);
  assert.equal(reloaded({ ...clean, items: { ...clean.items, smg: 1 } }).items.smg, undefined);
});

/** A run under way in this phase, as saved. */
function during(phase) {
  for (let seed = 1; seed < 50; seed++) {
    const state = Object.assign(prepare(SCENARIOS.mid), { rng: seed });
    assert.ok(go(state, 'blocks').ok);
    for (let n = 0; state.run && n < 5000; n++) {
      if (state.run.phase === phase && state.run.t > 1) return JSON.parse(JSON.stringify(state));
      stepRun(state);
    }
  }
  return assert.fail(`no run gets to ${phase}`);
}

test('unknown items on a run are dropped too, and the run goes on to its end', () => {
  const clean = during('walk');
  const dirty = structuredClone(clean);
  dirty.run.pack.stacks.unshift({ id: UNKNOWN, n: 1, x: 0, y: 0 });
  dirty.run.pack.stacks.push({ id: UNKNOWN, n: 1, x: 1, y: 0, inst: { uid: 99, id: UNKNOWN, rarity: 0, perks: [], bonus: null, kit: false } });
  dirty.run.rig.stacks.push({ id: UNKNOWN, n: 1, x: 0, y: 0, rounds: [3] });
  dirty.run.rig.held.push({ id: UNKNOWN, n: 1, rounds: [3] });
  dirty.run.brought.pack.push({ id: UNKNOWN, n: 1 });
  dirty.run.brought.rig.push({ id: UNKNOWN, n: 1 });
  dirty.run.inGuns.push({ id: UNKNOWN, n: 1 });
  dirty.run.brought.kit = { [UNKNOWN]: 1 };
  clean.run.brought.kit = {};
  const back = reloaded(dirty);
  assert.deepEqual(back, clean);
  while (back.run) stepRun(back);
  assert.ok(back.last);
});

test('a run that makes no sense without what was unknown is unreadable', () => {
  const fight = during('fight');
  while (!fight.run.fight.runner.active) stepRun(fight);
  const { active } = fight.run.fight.runner;
  const other = active === 'primary' ? 'sidearm' : 'primary';
  fight.equipped[other].id = UNKNOWN;
  assert.equal(reloaded(fight).equipped[other], null); // not the one in hand
  fight.equipped[active].id = UNKNOWN;
  assert.equal(reloaded(fight), null);

  const refill = during('refill');
  assert.ok(reloaded(refill));
  refill.run.rig.stacks = refill.run.rig.stacks.map((stack) => (stack.id.startsWith('r_') ? { ...stack, id: UNKNOWN } : stack));
  assertStopsLoading(reloaded(refill)); // with no rounds left

  const treat = during('treat');
  treat.run.doing.med = UNKNOWN;
  assert.equal(reloaded(treat), null);
});

test('an unknown item in a container is dropped, and the search goes on with the rest', () => {
  const clean = during('identify');
  const { search } = clean.run;
  search.stacks = [
    { id: 'beans', n: 1, x: 0, y: 0, known: true, fate: 'kept' }, { id: 'coin', n: 1, x: 2, y: 0, known: false, fate: null },
  ];
  search.next = 1;
  const dirty = structuredClone(clean);
  dirty.run.search.stacks.splice(1, 0, { id: UNKNOWN, n: 1, x: 1, y: 0, known: false, fate: null });
  dirty.run.search.stacks.unshift({ id: UNKNOWN, n: 1, x: 9, y: 0, known: true, fate: 'left' });
  dirty.run.search.next = 2;
  assert.deepEqual(reloaded(dirty), clean);

  // With nothing else in there, the runner has nothing to go on with and comes home.
  const alone = structuredClone(clean);
  alone.run.search.stacks = [{ id: UNKNOWN, n: 1, x: 0, y: 0, known: false, fate: null }];
  alone.run.search.next = 0;
  assert.deepEqual([reloaded(alone).run, reloaded(alone).last], [null, clean.last]);
});

test('a run whose bags or container do not pack any more comes home with everything found', () => {
  const overlap = [{ id: 'beans', n: 1, x: 0, y: 0 }, { id: 'bread', n: 2, x: 0, y: 0 }];
  const unknown = { known: false, fate: null };
  const cases = {
    'a bigger item in the backpack': (run) => { run.pack.stacks = [...overlap, { id: 'oil', n: 1, x: 3, y: 3 }]; },
    'one with no place': (run) => { run.pack.stacks = [{ id: 'beans', n: 1 }]; },
    'one outside the rig': (run) => { run.rig.stacks.push({ id: 'medkit', n: 1, x: 9, y: 0 }); },
    'things on top of each other in the container': (run) => {
      Object.assign(run.search, { stacks: overlap.map((stack) => ({ ...stack, ...unknown })), next: 0 });
    },
  };
  for (const phase of ['identify', 'fight']) {
    for (const [name, change] of Object.entries(cases)) {
      const old = during(phase);
      if (phase === 'fight') old.run.search ??= { from: old.run.containers[0].id, group: null, w: 5, h: 4, stacks: [], next: null };
      Object.assign(old, { again: true, cash: 40 });
      Object.assign(old.run.found, { cash: 30, coins: 2 });
      change(old.run);
      const { state, note } = load(memory({ [KEY]: JSON.stringify(old) }), LATER);
      assert.equal(note, 'homeOff', name);
      assert.deepEqual([state.run, state.cash, state.coins, state.at], [null, 70, old.coins + 2, LATER], name);
      assert.deepEqual([state.again, state.againOff], [false, null], name);
      const extracted = structuredClone(old);
      finishRun(extracted, 'out');
      for (const key of ['items', 'equipment', 'cells', 'equipped']) assert.deepEqual(state[key], extracted[key], `${name}: ${key}`);
      for (const key of ['xp', 'streak', 'last', 'seen', 'loadout', 'orders']) assert.deepEqual(state[key], old[key], `${name}: ${key}`);
      assert.deepEqual(reloaded(state), state, name);
    }
  }
});

test('a run on a map that has changed comes home with everything found', () => {
  const cases = {
    'the runner beyond the edge': ({ run }) => { run.pos = [170, 40]; },
    'the runner off the other edge': ({ run }) => { run.pos = [40, -5]; },
    'a container outside its area': ({ run }) => { run.containers[0].x += 100; },
    'a container of an area that is gone': ({ run }) => { run.containers.at(-1).area = 9; },
    'guards outside their area': ({ run }) => { run.groups[0].y += 50; },
    'the runner outside the room they are in': ({ run }) => { Object.assign(run, { room: 'office', pos: [50, 20] }); },
  };
  for (const phase of ['walk', 'identify', 'fight']) {
    for (const [name, change] of Object.entries(cases)) {
      const old = Object.assign(during(phase), { again: true, cash: 40 });
      Object.assign(old.run.found, { cash: 30, coins: 2 });
      change(old);
      const { state, note } = load(memory({ [KEY]: JSON.stringify(old) }), LATER);
      assert.deepEqual([note, state.run, state.cash, state.coins], ['homeOff', null, 70, old.coins + 2], `${phase}: ${name}`);
      const extracted = structuredClone(old);
      finishRun(extracted, 'out');
      for (const key of ['items', 'equipment', 'cells', 'equipped']) assert.deepEqual(state[key], extracted[key], `${phase}: ${name}: ${key}`);
    }
  }
});

test('a run saved at any time goes on where it was', () => {
  let saves = 0;
  for (const scenario of ['kit', 'mid', 'midOneMag']) {
    for (let seed = 1; seed <= 15; seed++) {
      const state = prepare(SCENARIOS[scenario]);
      state.rng = seed * 7919;
      state.xp += seed % 2 ? 0 : 50000; // opens every area
      assert.ok(go(state, 'blocks').ok);
      for (let tick = 0; state.run; tick++) {
        if (tick % 15 === 0) {
          saves += 1;
          assert.deepEqual(reloaded(state), state, `${scenario} ${seed} at ${state.run.t}`);
        }
        stepRun(state);
      }
    }
  }
  assert.ok(saves > 1000, `${saves} saves`);
});

test('a run that does not pack and cannot be counted either is bad', () => {
  const old = during('walk');
  old.run.pack.stacks = [{ id: 'beans', n: 1, x: 99, y: 0 }];
  assert.equal(reloaded(old).run, null);
  for (const change of [{ found: { cash: 1.5, coins: 0 } }, { pack: { ...old.run.pack, stacks: [{ id: 'beans', n: 0.5, x: 99, y: 0 }] } }]) {
    assert.equal(reloaded({ ...old, run: { ...old.run, ...change } }), null);
  }
});

test('loading changes no save the game writes, over whole careers', () => {
  let saves = 0;
  const check = (state) => {
    saves += 1;
    const raw = JSON.stringify(state);
    assert.equal(JSON.stringify(reloaded(state)), raw);
  };
  for (const seed of [1, 2, 3, 4]) playCareer(seed, 9, check);
  assert.ok(saves > 100, `${saves} saves`);

  const healed = Object.assign(prepare(SCENARIOS.mid), { again: true, last: { out: true, map: 'blocks' } });
  healed.body.parts.chest.hp = 5;
  tryAgain(healed);
  check(healed);
});

test('what was used at home loads in every shape it has had, and any other is dropped, never the save', () => {
  const cases = [
    [['medkit', 'splint'], { medkit: 1, splint: 1 }], [{ medkit: 2, water: 1 }, { medkit: 2, water: 1 }],
    [['nope', 3, null, 'medkit'], { medkit: 1 }], [{ medkit: -1, nope: 2, splint: 1.5, beans: 'x', water: 3 }, { water: 3 }],
    [undefined, undefined], [null, undefined], ['medkit', undefined], [7, undefined], [[], undefined], [{}, undefined],
  ];
  for (const [value, expected] of cases) {
    const state = prepare(SCENARIOS.mid);
    state.healedWith = value;
    state.last = { out: true, map: 'blocks', usedBefore: value };
    const loaded = reloaded(state);
    assert.deepEqual([loaded.healedWith, loaded.last.usedBefore], [expected, expected], JSON.stringify(value));
    const away = prepare(SCENARIOS.mid);
    assert.ok(go(away, 'blocks').ok);
    away.run.usedBefore = value;
    assert.deepEqual(reloaded(away).run.usedBefore, expected, JSON.stringify(value));
  }
});

// --- Version 1 ---

// Saves written by the code of commit 32f55d9, the last with version 1, as [{ name, save, home? }]. The runs
// have most of their containers and groups left out. `home` is what finishRun of that code then brought home,
// after counting what a fight under way had fired from the kit gun, which it did at the end of a fight.
const VERSION_1 = JSON.parse(readFileSync(new URL('./fixtures/version1.json', import.meta.url), 'utf8'));
const LATER = NOW + 3600_000;
const loadOld = (old, now = LATER) => load(memory({ [KEY]: JSON.stringify(old) }), now);
/** The names of the two bonuses that changed. */
const renamed = (old) => JSON.parse(JSON.stringify(old).replaceAll('"bonus":"rigSlots"', '"bonus":"rigGrid"').replaceAll('"bonus":"packSlots"', '"bonus":"packGrid"'));
/** A save without the rounds and magazines in storage and in guns, which `census` counts. */
function withoutRounds({ items, filled, loading, ...rest }) {
  const others = Object.fromEntries(Object.entries(items).filter(([id]) => !['ammo', 'mag'].includes(ITEMS[id].type)));
  return JSON.parse(JSON.stringify({ items: others, ...rest }, (key, value) => (key === 'loaded' ? undefined : value)));
}
/** What a run from before there were rooms gets. */
const NO_ROOMS = { rooms: [], pieces: {}, room: null, cleared: null, turnedBack: null, skipping: [] };
/** A save goes on as it was, but for new skills and the magazines, which are filled from the rounds there were. */
function assertUpgraded(state, old, name = '') {
  const { orders, run, ...rest } = renamed(old);
  const upgraded = { ...rest, version: 4, ...newSkills(), orders: { ...orders, deeper: 'healthy' }, run: run && { ...run, ...NO_ROOMS } };
  assert.deepEqual(withoutRounds(state), withoutRounds(upgraded), name);
  assert.deepEqual(census(state, { kitGuns: true }), census(old, { kitGuns: true }), name);
  assertAllLoaded(state, name);
}
/** The runner is loading, but there is nothing to load: they do something else once the time is up. */
function assertStopsLoading(state) {
  assert.equal(state.run.phase, 'refill');
  const before = census(state);
  const share = progress(state);
  assert.ok(share >= 0 && share <= 1, `${share}`);
  for (let left = 2 / B.tick + 1; left > 0 && state.run.phase === 'refill'; left--) assert.deepEqual(stepRun(state).filter(({ type }) => type === 'loaded'), []);
  assert.notEqual(state.run.phase, 'refill');
  assert.deepEqual(census(state), before);
}
function assertAllLoaded(state, name) {
  assert.equal(state.loading, 0, name);
  assert.equal(nextToLoad(state), null, name);
}

test('version 1 saves: home progress is unchanged', () => {
  const homes = VERSION_1.filter(({ save: { run } }) => !run);
  for (const { name, save: old } of homes) {
    const { state, note } = loadOld(old);
    assert.equal(note, null, name);
    assertUpgraded(state, old, name);
  }
  const all = homes.map(({ save: old }) => old);
  assert.ok(all.some(({ loadout }) => loadout) && all.some(({ cells }) => cells.length) && all.some(({ again }) => again));
  assert.ok(all.some(({ equipment }) => equipment.some(({ bonus }) => /Slots/.test(bonus))), 'a bonus is renamed in storage');
  assert.ok(all.some(({ equipped }) => Object.values(equipped).some((inst) => /Slots/.test(inst?.bonus))), 'and on the runner');
});

test('version 1 saves in every run phase come home with everything found', () => {
  const runs = VERSION_1.filter(({ save: { run } }) => run);
  assert.deepEqual([...new Set(runs.map(({ save: { run } }) => run.phase))].sort(), ['eat', 'fight', 'open', 'refill', 'treat', 'walk']);
  for (const { name, save: old, home } of runs) {
    const { state, note } = loadOld(old);
    assert.equal(note, old.again ? 'homeOff' : 'home', name);
    const { items, equipment, cells, equipped, body, cash, coins, run, at, version, again, againOff, skills, masteries, filled, loading, ...rest } = state;
    assert.deepEqual([run, version, at, { skills, masteries }], [null, 4, LATER, newSkills()], name);
    assert.deepEqual(cells, home.cells, name);
    // `home` has all rounds loose, and those in the worn guns apart.
    const worn = [...home.worn];
    const before = Object.values(old.equipped).filter((inst) => inst?.loaded).map((inst) => ({ ...inst, loaded: worn.shift() }));
    const [primary, sidearm] = before;
    assert.deepEqual(census(state, { kitGuns: true }), census({ ...home, equipped: { primary, sidearm }, equipment }, { kitGuns: true }), name);
    assert.deepEqual(withoutRounds({ items }), withoutRounds({ items: home.items }), name);
    assertAllLoaded(state, name);
    assert.deepEqual(equipment, [...renamed(old).equipment, ...renamed(old).run.found.equipment], name);
    assert.deepEqual(equipment.map(({ uid }) => uid), home.equipment, name);
    assert.deepEqual([cash, coins], [old.cash + old.run.found.cash, old.coins + old.run.found.coins], name);
    assert.deepEqual(Object.values(equipped).map((inst) => inst?.uid), Object.values(old.equipped).map((inst) => inst?.uid), name);
    assert.deepEqual([again, againOff], [false, old.againOff], name);

    // Bleeding stops, as on any way home, but nothing has healed yet.
    for (const [part, { hp }] of Object.entries(old.body.parts)) assert.equal(body.parts[part].hp, hp, name);
    assert.ok(Object.values(body.parts).every(({ bleed }) => bleed === 0), name);
    // No XP, streak or summary, and nothing else is touched.
    const before1 = { ...renamed(old), orders: { ...old.orders, deeper: 'healthy' } };
    for (const key of Object.keys(rest)) assert.deepEqual(rest[key], before1[key], `${name}: ${key}`);
    assert.deepEqual(Object.keys(state).sort(), [...Object.keys(old), 'filled', 'loading', 'masteries', 'skills'].sort());
    // It is a save like any other from now on.
    assert.deepEqual(reloaded(state), state);
  }
  const some = (check) => assert.ok(runs.some(({ save: old }) => check(old.run, old)), String(check));
  some((run) => run.pack.stacks.length >= run.pack.slots);
  some((run) => run.found.equipment.some(({ loaded }) => loaded));
  some((run) => run.brought.kit);
  some((run, { equipped: { primary, sidearm } }) => run.fight?.kitFired && primary && !primary.kit && sidearm.kit);
  some((run, { again }) => again);
});

test('time at home counts from when an ended version 1 run is loaded', () => {
  const { save: old } = VERSION_1.find(({ save: { run } }) => run);
  const { state } = loadOld(old, LATER);
  const before = JSON.stringify(state.body);
  advance(state, LATER, false);
  assert.equal(JSON.stringify(state.body), before);
  advance(state, LATER + 600_000, false);
  assert.notEqual(JSON.stringify(state.body), before);
});

test('older version 1 saves load too', () => {
  const saves = JSON.parse(readFileSync(new URL('./oldSaves.json', import.meta.url), 'utf8'));
  assert.ok(saves.some(({ run }) => run) && saves.some(({ run, last }) => !run && last));
  for (const old of saves) {
    const back = reloaded(old);
    if (old.run) assert.deepEqual([back.run, back.xp, back.cash], [null, old.xp, old.cash + old.run.found.cash]);
    else assertUpgraded(back, old);
  }
});

test('a malformed version 1 run is bad, and is not half banked', () => {
  const { save: old } = VERSION_1.find(({ name }) => name.startsWith('fight, firing the kit gun'));
  const { run, equipped } = old;
  const withRig = (...stacks) => ({ rig: { ...run.rig, stacks } });
  for (const change of [
    {}, { phase: 'dance' }, { phase: 'identify' }, { target: 9999 }, { fight: null }, { pack: { w: 4, h: 4, stacks: [] } }, { rig: { slots: 6 } },
    { found: { cash: 1, coins: 0 } }, { found: { cash: '1', coins: 0, equipment: [] } }, { found: { cash: 1, coins: 0, equipment: [null] } },
    { brought: { pack: [], rig: [], kit: { water: '1' } } }, { kitLoad: {} }, { kitLoad: { size: 18, rounds: null } }, { tally: {} },
    withRig({ id: 'bandage' }), withRig({ id: 'bandage', n: '3' }), withRig({ id: 'bandage', n: -3 }), withRig(null),
    { found: { cash: 1, coins: 0, equipment: [{ ...equipped.sidearm, kit: false, loaded: { size: 18, rounds: -500 } }] } },
    { found: { cash: -1, coins: 0, equipment: [] } }, { found: { cash: 0.5, coins: 0, equipment: [] } }, { found: { cash: 1, coins: -2, equipment: [] } },
    { brought: { pack: [], rig: [], kit: { water: -1 } } }, { kitLoad: { size: 18, rounds: -4 } }, { kitLoad: { size: 18, rounds: 18, fired: 0.5 } },
    { kitLoad: { size: 18, rounds: 19 } }, { fight: { ...run.fight, kitFired: -3 } },
    withRig({ id: 'bandage', n: 1.5 }), withRig({ id: 'm_pistol', n: 1, rounds: [-500] }), withRig({ id: 'm_pistol', n: 1, rounds: [2.5] }),
    withRig({ id: 'm_pistol', n: 1, rounds: [19] }), withRig({ id: 'cell', n: 1, rounds: [21] }),
    withRig({ id: 'm_pistol', n: 1 }), withRig({ id: 'm_pistol', n: 2, rounds: [3] }), withRig({ id: 'cell', n: 1, rounds: [null] }),
  ]) {
    const next = Object.keys(change).length ? { ...run, ...change } : {};
    assert.equal(loadOld({ ...old, run: next }).note, 'bad', JSON.stringify(change));
  }
  const withGun = (loaded) => ({ ...old, equipped: { ...equipped, sidearm: { ...equipped.sidearm, loaded } } });
  for (const loaded of [null, {}, { size: 18, rounds: '4' }, { size: 18, rounds: -1 }, { size: 18, rounds: 3.5 }, { size: 18, rounds: 19 }, { size: 17, rounds: 4 }]) assert.equal(loadOld(withGun(loaded)).note, 'bad');
  assert.equal(loadOld({ ...old, cash: '5' }).note, 'bad');
});

test('unknown items and equipment in a version 1 run are left out of what comes home', () => {
  for (const { name, save: old, home } of VERSION_1.filter(({ save: { run } }) => run)) {
    const dirty = structuredClone(old);
    dirty.items[UNKNOWN] = 1;
    dirty.run.pack.stacks.unshift({ id: UNKNOWN, n: 1 });
    dirty.run.rig.stacks.push({ id: UNKNOWN, n: 1, rounds: [3] });
    dirty.run.found.equipment.unshift({ uid: 99, id: UNKNOWN, rarity: 0, perks: [], bonus: null, kit: false });
    dirty.run.brought.kit = { ...dirty.run.brought.kit, [UNKNOWN]: 1 };
    const { state } = loadOld(dirty);
    const { state: clean } = loadOld(old);
    assert.deepEqual([state.items, state.filled, state.equipment.map(({ uid }) => uid)], [clean.items, clean.filled, home.equipment], name);
  }
});

// --- Version 2 ---

// Saves written by the code of the commits in their names, all with version 2, as [{ name, save }].
const VERSION_2 = JSON.parse(readFileSync(new URL('./fixtures/version2.json', import.meta.url), 'utf8'));
const STILL_GUARDS = JSON.parse(readFileSync(new URL('./fixtures/savesStillGuards.json', import.meta.url), 'utf8'));

test('version 2 saves load as they were, with every skill and mastery at 0 and their magazines filled', () => {
  const all = [...VERSION_2.map(({ save: old }) => old), ...Object.values(STILL_GUARDS)];
  for (const old of all) {
    const { state, note } = loadOld(old);
    assert.equal(note, null);
    assertUpgraded(state, old);
    if (old.run) assert.deepEqual([state.run, state.equipped], [{ ...old.run, ...NO_ROOMS }, old.equipped], 'nothing at home goes to a runner who is out');
  }
  assert.ok(all.some(({ run }) => !run) && all.every(({ version }) => version === 2));
});

/** Fails on any number in the state that JSON cannot hold. */
function assertFinite(state, name) {
  JSON.stringify(state, (key, value) => {
    assert.ok(typeof value !== 'number' || Number.isFinite(value), `${name}: ${key} is ${value}`);
    return value;
  });
}

test('a version 2 run goes on to its end from every phase, and trains', () => {
  const runs = VERSION_2.filter(({ save: { run } }) => run);
  assert.deepEqual([...new Set(runs.map(({ save: { run } }) => run.phase))].sort(), ['eat', 'fight', 'identify', 'open', 'refill', 'treat', 'walk']);
  assert.ok(runs.some(({ save: { equipped } }) => equipped.armor?.id === 'armor3'), 'one is slowed by gear');
  for (const { name, save: old } of runs) {
    const { state } = loadOld(old);
    for (let n = 0; state.run; n++) {
      assert.ok(n < 60 * 60 * 10, `${name}: the run never ended`);
      stepRun(state);
      assertFinite(state, name);
    }
    assert.ok(state.last && state.skills.endurance > 0, name);
    assert.deepEqual(reloaded(state), JSON.parse(JSON.stringify(state)), name);
  }
});

test('a fight saved before recoil goes on, also while reloading, and trains', () => {
  const fights = [];
  for (let seed = 1; seed <= 10; seed++) {
    const state = Object.assign(prepare(SCENARIOS.mid), { rng: seed });
    assert.ok(go(state, 'blocks').ok);
    for (; state.run; stepRun(state)) {
      const runner = state.run.fight?.runner;
      if (runner && (runner.reloading || fights.length < 3)) fights.push(JSON.parse(JSON.stringify(state)));
    }
  }
  assert.ok(fights.filter(({ run }) => run.fight.runner.reloading).length > 5);
  for (const old of fights) {
    delete old.run.fight.runner.kick;
    const state = reloaded(old);
    assert.ok(state);
    const points = state.masteries.rifle + state.masteries.pistol;
    while (state.run?.fight) {
      stepRun(state);
      assertFinite(state, 'a fight');
    }
    assert.ok(state.masteries.rifle + state.masteries.pistol > points || !state.run);
  }
});

test('from version 3 on, a save without its skills is bad, and unknown ones are dropped', () => {
  const state = newState(7, NOW);
  Object.assign(state.skills, { loot: 12.5 });
  assert.deepEqual(reloaded(state), state);
  for (const key of ['skills', 'masteries']) {
    const [id] = Object.keys(state[key]);
    const { [id]: dropped, ...fewer } = state[key];
    for (const value of [undefined, null, 3, [], {}, fewer, { ...state[key], [id]: '5' }, { ...state[key], [id]: -1 }, { ...state[key], [id]: null }]) {
      assertBad(JSON.stringify({ ...state, [key]: value }));
    }
    assert.deepEqual(reloaded({ ...state, [key]: { ...state[key], [UNKNOWN]: 5, juggling: 3 } }), state);
  }
});

test('stored magazines of version 2 are filled as go did until now: guns, then the loadout, then the rest', () => {
  const old = Object.assign(prepare(SCENARIOS.mid), { version: 2 });
  for (const key of ['filled', 'loading', 'skills', 'masteries']) delete old[key];
  old.equipped.primary.loaded.rounds = 12;
  old.items = { r_light: 200, m_light: 5, m_light_x: 1, r_pistol: 25, m_pistol: 2 };
  old.loadout.rig = [{ id: 'm_light', n: 3 }, { id: 'r_light', n: 60 }, { id: 'm_pistol', n: 1 }];
  const { state, note } = loadOld(old);
  assert.deepEqual([note, state.equipped.primary.loaded.rounds, state.loading], [null, 30, 0]);
  assert.deepEqual(state.filled, { m_light: [30, 30, 30, 30, 2], m_pistol: [18, 7] });
  assert.deepEqual(state.items, { r_light: 60, m_light: 5, m_light_x: 1, m_pistol: 2 });
});

test('a version 2 run that was filling a magazine for no carried gun goes on without it', () => {
  const { save: old } = VERSION_2.find(({ save: { run } }) => run?.phase === 'refill');
  const guns = [old.equipped.primary, old.equipped.sidearm].filter(Boolean).map(({ id }) => GUNS[id].ammo);
  assert.ok(!guns.includes('heavy'));
  const other = structuredClone(old);
  other.run.rig = { w: 3, h: 2, held: [], stacks: [{ id: 'm_heavy', n: 1, rounds: [2], x: 0, y: 0 }, { id: 'r_heavy', n: 9, x: 1, y: 0 }] };
  const { state, note } = loadOld(other);
  assert.equal(note, null);
  assertStopsLoading(state);
});

test('while a version 2 run goes on, stored magazines are filled but its guns are left alone', () => {
  const old = prepare(SCENARIOS.mid);
  assert.ok(go(old, 'blocks').ok);
  Object.assign(old, { version: 2, items: { r_light: 90, m_light: 2, r_pistol: 9 } });
  for (const key of ['filled', 'loading', 'skills', 'masteries']) delete old[key];
  old.equipped.primary.loaded.rounds = 3;
  old.equipped.sidearm.loaded = null;
  old.items.m_pistol = 1;
  const { state } = loadOld(old);
  assert.deepEqual([state.equipped, state.run], [old.equipped, { ...old.run, ...NO_ROOMS }]);
  assert.deepEqual(state.filled, { m_light: [30, 30], m_pistol: [9] });
  assert.equal(state.items.r_light, 30);
});

test('from version 3 on, what is in stored magazines has to be possible', () => {
  const state = newState(7, NOW);
  Object.assign(state, { items: { m_light: 2, m_pistol: 1, cell: 1 }, filled: { m_light: [30, 4], m_pistol: [1] }, loading: 0.2 });
  assert.deepEqual(reloaded(state), state);
  for (const filled of [
    undefined, null, [], 3, { m_light: 30 }, { m_light: [30, 30, 1] }, { m_light: [31] }, { m_light: [4, 30] }, { m_light: [0] },
    { m_light: [-1] }, { m_light: [2.5] }, { m_light: ['3'] }, { m_heavy: [3] },
  ]) assertBad(JSON.stringify({ ...state, filled }));
  for (const loading of [undefined, null, '1', -1]) assertBad(JSON.stringify({ ...state, loading }));
  assert.deepEqual(reloaded({ ...state, filled: { ...state.filled, [UNKNOWN]: [5], beans: [2], cell: [3] } }), state);
});

test('a save in the middle of loading goes on where it was', () => {
  const state = prepare(SCENARIOS.mid);
  state.items = { r_light: 50, m_light: 2 };
  state.filled = {};
  loadAtHome(state, 5);
  const back = reloaded(state);
  for (const one of [state, back]) loadAtHome(one, 5);
  assert.deepEqual(back, state);
  assert.ok(state.loading > 0);
});

// --- Version 3 ---

// Saves written by the code of commit aee4642, the last with version 3, as [{ name, save }].
const VERSION_3 = JSON.parse(readFileSync(new URL('./fixtures/version3.json', import.meta.url), 'utf8'));

test('version 3 saves load as they were, and go deeper when healthy from the next run on', () => {
  for (const { name, save: old } of VERSION_3) {
    const { state, note } = loadOld(old);
    assert.equal(note, null, name);
    const { orders, run, ...rest } = old;
    assert.deepEqual(state, { ...rest, version: 4, orders: { ...orders, deeper: 'healthy' }, run: run && { ...run, ...NO_ROOMS } }, name);
    assert.deepEqual(roomsView(state), [], name);
    assert.deepEqual(reloaded(state), state, name);
  }
  assert.ok(VERSION_3.every(({ save: { version } }) => version === 3) && VERSION_3.some(({ save: { run, last } }) => !run && last));
});

test('a version 3 run goes on from every phase without rooms, and the next one has them', () => {
  const runs = VERSION_3.filter(({ save: { run } }) => run);
  assert.deepEqual([...new Set(runs.map(({ save: { run } }) => run.phase))].sort(), ['eat', 'fight', 'identify', 'open', 'refill', 'swap', 'treat', 'walk']);
  assert.ok(runs.some(({ save: { run } }) => run.leaving && run.way.points.length > 1) && runs.some(({ save: { run } }) => run.leaving && run.phase === 'identify'));
  for (const { name, save: old } of runs) {
    const { state } = loadOld(old);
    for (let n = 0; state.run; n++) {
      assert.ok(n < 60 * 60 * 10, `${name}: the run never ended`);
      const events = stepRun(state);
      assert.ok(!events.some(({ type }) => ['piece', 'door', 'skippedRoom'].includes(type)), name);
      assertFinite(state, name);
    }
    assert.deepEqual(state.last.rooms, [], name);
    assert.deepEqual(reloaded(state), JSON.parse(JSON.stringify(state)), name);
  }
  const { state } = loadOld(VERSION_3.find(({ save: { run } }) => !run).save);
  assert.ok(go(state, 'blocks').ok);
  assert.equal(roomsView(state).length, 5);
});

test('from version 4 on, a save without "Go deeper" or with rooms that make no sense is bad', () => {
  const state = JSON.parse(JSON.stringify(midRun()));
  const { run, orders } = state;
  const [room, ...others] = run.rooms;
  for (const deeper of [undefined, null, 'sometimes', true]) assertBad(JSON.stringify({ ...state, orders: { ...orders, deeper } }));
  for (const change of [
    { rooms: undefined }, { rooms: [null] }, { rooms: [{ ...room, open: 1 }, ...others] }, { rooms: [{ ...room, open: true }, ...others] },
    { pieces: undefined }, { pieces: { office: '1' } }, { pieces: { office: -1 } }, { room: undefined }, { room: 'attic' }, { turnedBack: 3 },
    { skipping: undefined }, { skipping: null }, { skipping: [{ room: 'attic', why: 'hurt', left: 1 }] }, { skipping: [{ room: 'office', why: 'hurt' }] }, { cleared: 'attic' }, { turnedBack: 'room' }, { target: 'attic' }, { leaving: 'room' },
  ]) assertBad(JSON.stringify({ ...state, run: { ...run, ...change } }));
});

test('unknown items and rooms in the last summary are dropped', () => {
  const state = newState(7, NOW);
  const finds = { items: { beans: 1 }, equipment: [], cash: 3, coins: 0 };
  state.last = { map: 'blocks', out: true, items: {}, equipment: [], lost: [], rooms: [{ id: 'office', finds }] };
  const dirty = structuredClone(state);
  dirty.last.rooms[0].finds.items[UNKNOWN] = 2;
  dirty.last.rooms[0].finds.equipment.push({ uid: 9, id: UNKNOWN, rarity: 0 });
  dirty.last.rooms.push({ id: 'attic', finds });
  assert.deepEqual(reloaded(dirty), state);
});

/** A version 4 game with the runner in the Armory, as it is saved. */
function inArmory() {
  const state = prepare(SCENARIOS.late);
  state.orders.deeper = 'always';
  assert.ok(go(state, 'blocks').ok);
  Object.assign(state.run, { pos: [20, 80], area: 2, pieces: { armory: 3 } });
  for (const { room, guards } of state.run.groups) if (room) for (const guard of guards) guard.hp = 1;
  while (!state.run.room || state.run.phase !== 'walk') stepRun(state);
  return JSON.parse(JSON.stringify(state));
}

test('a damaged save from inside or before a room is refused, comes home, or goes on to the end', () => {
  const damage = {
    'in a room that is closed': ({ run }) => { Object.assign(run.rooms.find(({ id }) => id === 'armory'), { open: false }); },
    'a piece for a room the run lacks': ({ run }) => {
      run.rooms = run.rooms.filter(({ id }) => id !== 'office');
      const { id } = run.containers[0];
      Object.assign(run, { phase: 'identify', timer: 0, search: { from: id, group: null, w: 2, h: 1, next: 0, stacks: [{ id: 'halfcard', n: 1, x: 0, y: 0, known: false, fate: null }] } });
    },
    'the same with more to identify': ({ run }) => {
      run.rooms = run.rooms.filter(({ id }) => id !== 'office');
      const { id } = run.containers[0];
      Object.assign(run, { phase: 'identify', timer: 0, search: { from: id, group: null, w: 2, h: 1, next: 0, stacks: ['halfcard', 'beans'].map((item, x) => ({ id: item, n: 1, x, y: 0, known: false, fate: null })) } });
    },
    'a way without points to a door': ({ run }) => {
      Object.assign(run.rooms.find(({ id }) => id === 'armory'), { open: false });
      Object.assign(run, { room: null, pos: [20, 80], target: 'armory', way: { to: 'armory', points: [], meets: 0, round: null } });
    },
    'inside, but in no room': ({ run }) => { Object.assign(run, { room: null, pos: [28, 94] }); },
  };
  const notes = {};
  for (const [name, change] of Object.entries(damage)) {
    const old = inArmory();
    change(old);
    const { state, note } = load(memory({ [KEY]: JSON.stringify(old) }), LATER);
    notes[name] = note;
    for (let n = 0; state.run; n++) {
      assert.ok(n < 60 * 6 * 10, `${name}: the run never ended`);
      stepRun(state);
    }
  }
  assert.deepEqual(Object.values(notes), ['home', 'home', null, null, 'home']);
});

test('a bad record of rooms in the last summary costs only that record', () => {
  const finds = { items: { beans: 1 }, equipment: [], cash: 3, coins: 0 };
  const good = { id: 'office', finds };
  for (const [rooms, left] of [
    [null, []], [7, []], [{}, []], [[null, good], [good]], [[{ id: 'office' }, good], [good]], [[good, { id: 'armory', finds: { ...finds, items: null } }], [good]],
    [[{ id: 'office', finds: { ...finds, items: { beans: 'many' }, equipment: [null] } }], [{ id: 'office', finds: { ...finds, items: {} } }]],
  ]) {
    const state = Object.assign(newState(7, NOW), { cash: 99, last: { map: 'blocks', out: true, items: {}, equipment: [], lost: [], rooms } });
    const back = load(memory({ [KEY]: JSON.stringify(state) }), NOW);
    assert.deepEqual([back.note, back.state.cash, back.state.last.rooms], [null, 99, left], JSON.stringify(rooms));
  }
});

test('a save from a newer version is kept, not overwritten', () => {
  assertBad(saved({ version: MIGRATIONS.length + 2 }));
});

test('earlier bad copies are never overwritten, until all five are taken', () => {
  const store = memory();
  const keys = [BAD, `${BAD}.2`, `${BAD}.3`, `${BAD}.4`, `${BAD}.5`];
  for (const raw of ['a', 'b', 'c', 'd', 'e']) {
    store.data.set(KEY, raw);
    load(store, NOW);
  }
  assert.deepEqual(keys.map((key) => store.data.get(key)), ['a', 'b', 'c', 'd', 'e']);
  store.data.set(KEY, 'f');
  load(store, NOW);
  assert.deepEqual(keys.map((key) => store.data.get(key)), ['a', 'b', 'c', 'd', 'f']);
});

test('reloading before the first save does not copy the same bad save twice', () => {
  const store = memory({ [KEY]: 'junk' });
  load(store, NOW);
  load(store, NOW);
  assert.deepEqual([...store.data.keys()], [KEY, BAD]);
});

test('when the bad copy cannot be written, the original save is never overwritten', () => {
  const store = memory({ [KEY]: 'junk' });
  store.full = true;
  const { state, note } = load(store, NOW);
  assert.equal(note, 'bad');
  assert.ok(go(state, 'blocks').ok);
  store.full = false;
  assert.equal(save(store, state), false);
  assert.equal(store.data.get(KEY), 'junk');
});

test('storage that throws gives a playable game', () => {
  const stored = saved();
  const store = memory({ [KEY]: stored });
  const blocked = { getItem: () => { throw new Error('SecurityError'); }, setItem: store.setItem.bind(store) };
  const { state, note } = load(blocked, NOW);
  assert.equal(note, 'blocked');
  assert.ok(go(state, 'blocks').ok);
  assert.equal(save(blocked, state), false); // what could not be read is not overwritten
  assert.equal(store.data.get(KEY), stored);
});

test('a full storage keeps the earlier save', () => {
  const store = memory();
  const state = newState(3, NOW);
  assert.ok(save(store, state));
  const earlier = store.data.get(KEY);
  store.full = true;
  state.cash += 1;
  assert.equal(save(store, state), false);
  assert.equal(store.data.get(KEY), earlier);
});

test('1.0 save is never read or written', () => {
  for (const current of [null, saved(), 'junk']) {
    const store = memory({ 'contraband.v1': 'old', ...(current && { [KEY]: current }) });
    save(store, load(store, NOW).state);
    assert.ok(!store.touched.has('contraband.v1'));
    assert.equal(store.data.get('contraband.v1'), 'old');
  }
});

test('new games are at the latest version', () => {
  assert.equal(newState(1, 0).version, MIGRATIONS.length + 1);
});

test('migrations upgrade an old save one version at a time', () => {
  const migrations = [
    (old) => ({ ...old, cash: old.cash + 1 }),
    (old) => ({ ...old, cash: old.cash * 2 }),
  ];
  for (const [version, cash] of [[1, 102], [2, 100], [3, 50]]) {
    const { state, note } = load(memory({ [KEY]: saved({ version }) }), NOW, migrations);
    assert.equal(note, null);
    assert.deepEqual([state.version, state.cash], [3, cash]);
  }
});

test('a migration that fails leaves a bad save', () => {
  const old = saved({ version: 1 });
  const store = memory({ [KEY]: old });
  const { note } = load(store, NOW, [() => { throw new Error('broken'); }]);
  assert.equal(note, 'bad');
  assert.equal(store.data.get(BAD), old);
});
