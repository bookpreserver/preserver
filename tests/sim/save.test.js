import { test } from 'node:test';
import assert from 'node:assert/strict';
import { go } from '../../src/sim/home.js';
import { stepRun } from '../../src/sim/run.js';
import { load, MIGRATIONS, save } from '../../src/state/save.js';
import { newState } from '../../src/state/state.js';
import { prepare, SCENARIOS } from '../../tools/simulate.js';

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
  const badRuns = [
    {}, { map: 'nowhere' }, { rng: null }, { t: '3' }, { phase: undefined }, { pos: [1] }, { pos: null }, { target: undefined },
    { skipped: null }, { leaving: 3 }, { pack: { slots: 6 } }, { rig: {} }, { found: {} }, { brought: null }, { kitLoad: null },
    { stats: null }, { fight: 1 }, { fight: undefined }, { doing: 1 }, { tally: {} }, { containers: {} }, { groups: null },
    { phase: 'dance' }, { phase: 'toString' }, { target: 9999 }, { phase: 'walk', target: -1 }, { phase: 'open', target: null },
    { phase: 'open', target: 'exit' }, { phase: 'fight', fight: null }, { phase: 'fight', fight: { group: 9999 } },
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
  assert.deepEqual([...seen].sort(), ['eat', 'fight', 'open', 'refill', 'treat', 'walk']);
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
  const store = memory({ [KEY]: saved() });
  const { note } = load(store, NOW, [() => { throw new Error('broken'); }]);
  assert.equal(note, 'bad');
  assert.equal(store.data.get(BAD), saved());
});
