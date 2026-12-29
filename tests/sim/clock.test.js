import { test } from 'node:test';
import assert from 'node:assert/strict';
import B from '../../src/data/balance.js';
import { MAPS } from '../../src/data/maps.js';
import { makeGun } from '../../src/sim/equipment.js';
import { go, healedText } from '../../src/sim/home.js';
import { stepRun } from '../../src/sim/run.js';
import { advance } from '../../src/state/clock.js';
import { load, save } from '../../src/state/save.js';
import { chance, int, next } from '../../src/sim/rng.js';
import { newState } from '../../src/state/state.js';

const NOW = 1_800_000_000_000;
const SECOND = 1000;
const HOUR = 3600 * SECOND;
const DAY = 24 * HOUR;

function onRun(seed = 1) {
  const state = newState(seed, NOW);
  assert.ok(go(state, 'blocks').ok);
  return state;
}

/** Home after a successful run, hurt, with run again on. */
function resting(hp = 0.69) {
  const state = newState(1, NOW);
  state.again = true;
  state.last = { map: 'blocks', out: true };
  for (const part of Object.values(state.body.parts)) part.hp = part.max * hp;
  return state;
}

/** Advances in an open tab, in calls of the given sizes, repeated until `ms` has passed. */
function play(state, ms, sizes) {
  const end = state.at + ms;
  const events = [];
  let now = state.at;
  for (let i = 0; now < end; i++) {
    now = Math.min(end, now + sizes[i % sizes.length]);
    events.push(...advance(state, now, true));
  }
  return events;
}

const withoutTime = ({ at, ...state }) => JSON.parse(JSON.stringify(state));

test('open tab: a 60 second gap plays 60 seconds of run', () => {
  const state = onRun();
  const twin = structuredClone(state);
  const events = advance(state, NOW + 60 * SECOND, true);
  const expected = [];
  for (let i = 0; i < 600; i++) expected.push(...stepRun(twin));
  assert.ok(state.run, 'the run should outlast the gap');
  assert.ok(Math.abs(state.run.t - 60) < 1e-6);
  assert.equal(state.at, NOW + 60 * SECOND);
  assert.deepEqual(events, expected);
  assert.deepEqual(withoutTime(state), withoutTime(twin));
});

test('open tab: what is left over from a tick carries to the next call', () => {
  const state = onRun();
  advance(state, NOW + 99, true);
  assert.deepEqual([state.at, state.run.t], [NOW, 0]);
  advance(state, NOW + 250, true);
  assert.equal(state.at, NOW + 200);
  assert.ok(Math.abs(state.run.t - 0.2) < 1e-9);
});

test('a gap of 90 seconds is still played, and a longer one is not', () => {
  const awake = onRun();
  advance(awake, NOW + 90 * SECOND, true);
  assert.ok((awake.run?.t ?? awake.last.seconds) > 60, 'the run should have gone on');

  const asleep = onRun();
  advance(asleep, NOW + 90 * SECOND + 1, true);
  assert.equal(asleep.run.t, 0);
  assert.equal(asleep.at, NOW + 90 * SECOND + 1);
});

test('phone locked for an hour mid-run: the run has not moved', () => {
  for (const open of [true, false]) {
    const state = onRun();
    advance(state, NOW + 30 * SECOND, true);
    const before = structuredClone(state);
    assert.deepEqual(advance(state, NOW + HOUR, open), []);
    assert.deepEqual(state, { ...before, at: NOW + HOUR });
  }
});

test('closed for a day at home: healed, cells charged, food and water at 50', () => {
  const state = newState(1, NOW);
  const { parts } = state.body;
  Object.assign(parts.head, { hp: 1, bleed: 2 });
  Object.assign(parts.legL, { hp: 0, zero: true, broken: true });
  Object.assign(state.body, { food: 0, water: 10 });
  state.cells = [B.cellCharge, 30];
  state.equipped.primary = makeGun(state, state, 'lrifle', 0);
  state.equipped.primary.loaded = { size: 20, rounds: 0 };

  advance(state, NOW + DAY, false);

  for (const part of Object.values(state.body.parts)) {
    assert.deepEqual([part.hp, part.bleed, part.zero, part.broken], [part.max, 0, false, false]);
  }
  assert.deepEqual([state.body.food, state.body.water], [50, 50]);
  assert.deepEqual([state.cells, state.items.cell, state.equipped.primary.loaded.rounds], [[], 2, 20]);
  assert.deepEqual([state.run, state.at], [null, NOW + DAY]);
});

/** Plays a run in an open tab with these meds in storage, to the tick that ends it. */
function comeBack(seed, items, isWanted) {
  for (let from = seed; from < seed + 300; from++) {
    const state = onRun(from);
    Object.assign(state.items, items);
    while (state.run) advance(state, state.at + B.tick * SECOND, true);
    if (isWanted(state)) return state;
  }
  return assert.fail('no such run');
}

test('a hurt runner treats themselves the moment they are home, after getting out and after a death', () => {
  const meds = { medkit: 9, splint: 9, surgery: 9, painkiller: 9 };
  for (const out of [true, false]) {
    const state = comeBack(1, meds, ({ last, healedWith }) => last.out === out && healedWith);
    assert.equal(state.again, false);
    assert.ok(state.items.medkit < 9 && state.items.painkiller >= 9);
    assert.ok(Object.values(state.body.parts).reduce((sum, { hp, max }) => sum + max - hp, 0) < B.body.otherHp);
  }
});

test('closing and reopening the game changes nothing about what is used at home', () => {
  const make = () => {
    const state = Object.assign(resting(0.4), { again: false });
    Object.assign(state.body.parts.legL, { hp: 0, zero: true });
    state.body.parts.armR.broken = true;
    Object.assign(state.items, { medkit: 4, surgery: 1, splint: 1, painkiller: 1 });
    state.loadout = { gear: {}, rig: [{ id: 'medkit', n: 1 }], pack: [] };
    return state;
  };
  const open = make();
  advance(open, NOW + 60 * SECOND, true);
  assert.deepEqual([open.healedWith, open.items.surgery, open.items.splint], [{ medkit: 3, surgery: 1, splint: 1 }, undefined, undefined]);
  assert.ok(open.items.medkit >= 1);

  const data = new Map();
  const store = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  save(store, make());
  const { state: closed } = load(store, NOW + 60 * SECOND);
  advance(closed, NOW + 60 * SECOND, false);
  assert.deepEqual([closed.items, closed.healedWith], [open.items, open.healedWith]);
  for (const [name, { hp }] of Object.entries(open.body.parts)) assert.ok(Math.abs(hp - closed.body.parts[name].hp) < 1e-6, name);

  // Neither does closing it halfway, when all that helps is used already.
  save(store, open);
  const { state: later } = load(store, NOW + HOUR);
  advance(later, NOW + HOUR, false);
  assert.deepEqual([later.items, later.healedWith], [open.items, open.healedWith]);
});

/** A runner at home with random wounds, part-way mending, and few meds, some of them held back for the loadout. */
function battered(src) {
  const state = newState(1, NOW);
  for (const [name, part] of Object.entries(state.body.parts)) {
    if (chance(src, 0.6)) part.hp = part.max * (0.05 + 0.9 * next(src));
    if (name === 'head' || name === 'chest') continue;
    if (chance(src, 0.3)) Object.assign(part, { zero: true, hp: chance(src, 0.5) ? 0 : part.max * 0.7 * next(src) });
    if (/^(arm|leg)/.test(name) && chance(src, 0.2)) part.broken = true;
  }
  if (Object.values(state.body.parts).some(({ zero, broken }) => zero || broken)) state.body.mend = next(src) * B.body.home.mend;
  for (const med of ['medkit', 'surgery', 'splint', 'painkiller']) if (chance(src, 0.4)) state.items[med] = int(src, 1, 2);
  if (chance(src, 0.3)) state.loadout = { gear: {}, rig: [{ id: 'medkit', n: 1 }], pack: [] };
  return state;
}

test('closed for a while or open all the time, the same meds go on the same wounds', () => {
  const src = { rng: 5 };
  let afterMending = 0;
  for (let i = 0; i < 300; i++) {
    const closed = battered(src);
    const open = structuredClone(closed);
    const before = structuredClone(closed);
    const ms = int(src, 10, 9000) * B.tick * SECOND;
    for (let left = ms; left > 0; left -= 80 * SECOND) advance(open, open.at + Math.min(left, 80 * SECOND), true);
    advance(closed, NOW + ms, false);
    const first = structuredClone(before);
    advance(first, NOW, true);
    advance(first, NOW + B.tick * SECOND, true);
    if (JSON.stringify(first.items) !== JSON.stringify(open.items)) afterMending += 1;
    assert.deepEqual([closed.items, closed.healedWith], [open.items, open.healedWith], `case ${i}`);
    for (const [name, part] of Object.entries(open.body.parts)) {
      const { hp, ...rest } = closed.body.parts[name];
      assert.ok(Math.abs(hp - part.hp) < 1e-6, `case ${i}, ${name}: ${hp} or ${part.hp}`);
      assert.deepEqual(rest, { max: part.max, bleed: part.bleed, broken: part.broken, zero: part.zero });
    }
  }
  assert.ok(afterMending > 10, `${afterMending} cases with meds used later on`);
});

test('what is used at home is an event with how many, also when the runner sets out at once', () => {
  const used = (events) => events.filter(({ type }) => type === 'used').map(({ items }) => items);
  const state = resting(0.05);
  state.items.medkit = 2;
  assert.deepEqual(used(advance(state, NOW + B.tick * SECOND, true)), [{ medkit: 2 }]);
  state.items.medkit = 1;
  state.body.parts.chest.hp = 5;
  assert.deepEqual(used(advance(state, state.at + B.tick * SECOND, true)), [{ medkit: 1 }]);
  assert.equal(healedText(state), 'Used for healing: medkit ×3.');

  // Setting out takes a painkiller in the same step.
  const inPain = resting(1);
  inPain.items = { painkiller: 2 };
  inPain.body.parts.legL.broken = true;
  const events = play(inPain, 2 * SECOND, [100]);
  assert.ok(inPain.run);
  assert.deepEqual([used(events), inPain.items], [[{ painkiller: 1 }], { painkiller: 1 }]);

  const away = resting(0.05);
  away.items.medkit = 1;
  assert.deepEqual(used(advance(away, NOW + HOUR, false)), [{ medkit: 1 }]);
});

test('a runner brought home by an update treats themselves too', () => {
  const state = onRun();
  state.run.pos = [999, 0];
  state.body.parts.chest.hp = 5;
  state.items.medkit = 1;
  const { state: home, note } = load({ getItem: () => JSON.stringify(state), setItem() {} }, NOW);
  assert.equal(note, 'home');
  advance(home, NOW, false);
  advance(home, NOW + SECOND, true);
  assert.deepEqual([home.items.medkit, home.healedWith], [undefined, { medkit: 1 }]);
});

test('closed: run again does not start a run', () => {
  const state = resting(1);
  advance(state, NOW + DAY, false);
  assert.equal(state.run, null);
});

test('an open tab asleep at home only rests', () => {
  const state = resting(1);
  advance(state, NOW + HOUR, true);
  assert.deepEqual([state.run, state.at], [null, NOW + HOUR]);
});

test('open tab at home: rests, then run again starts and the rest of the gap is played', () => {
  const state = resting();
  advance(state, NOW + 60 * SECOND, true);
  assert.ok(state.run, 'a run should have started');
  // 1% of HP rests in 6 s, and the run takes the rest of the minute.
  assert.ok(state.run.t > 45 && state.run.t < 60, `played ${state.run.t}`);
});

test('a run that ends in the middle of a gap leaves the rest of it as time at home', () => {
  const state = onRun();
  play(state, 30 * SECOND, [100]);
  const { exit } = MAPS[state.run.map];
  Object.assign(state.run, { phase: 'walk', target: 'exit', pos: [...exit], timer: 20, groups: [] });
  state.cells = [500];
  const twin = structuredClone(state);
  let ticks = 0;
  while (twin.run) {
    stepRun(twin);
    ticks += 1;
    assert.ok(ticks < 900, 'the run should end within the gap');
  }
  const events = advance(state, state.at + 90 * SECOND, true);
  assert.equal(state.run, null);
  assert.equal(events.at(-1).type, 'finished');
  assert.ok(Math.abs(state.cells[0] - (500 - (90 - ticks * B.tick))) < 1e-6, `${state.cells[0]}`);
});

test('however open time is split into calls, the result is the same', () => {
  const starts = [onRun(2), resting(), Object.assign(resting(), { cells: [3, 40] })];
  for (const start of starts) {
    const [once, ...others] = [[90 * SECOND], [100], [37], [999, 1, 2500]].map((sizes) => {
      const state = structuredClone(start);
      const events = [];
      for (let i = 0; i < 4; i++) events.push(...play(state, 90 * SECOND, sizes));
      return { state, events };
    });
    for (const other of others) assert.deepEqual(other, once);
  }
});

test('clock goes back a week: nothing changes and time restarts from there', () => {
  for (const state of [onRun(), resting()]) {
    const before = structuredClone(state);
    for (const open of [true, false]) {
      assert.deepEqual(advance(state, NOW - 7 * DAY, open), []);
      assert.deepEqual(state, { ...before, at: NOW - 7 * DAY });
    }
    advance(state, state.at + SECOND, true);
    assert.equal(state.at, NOW - 7 * DAY + SECOND);
  }
});

test('a time that is not a number changes nothing', () => {
  const state = resting();
  const before = structuredClone(state);
  for (const now of [NaN, Infinity, -Infinity, undefined]) {
    for (const open of [true, false]) assert.deepEqual(advance(state, now, open), []);
  }
  assert.deepEqual(state, before);
});

test('clock jumps ten years: finishes in under 50 ms', () => {
  for (const open of [true, false]) {
    for (const state of [onRun(), resting()]) {
      const later = NOW + 3650 * DAY;
      const start = performance.now();
      advance(state, later, open);
      assert.ok(performance.now() - start < 50);
      assert.equal(state.at, later);
      assert.ok(Object.values(state.body.parts).every(({ hp, max }) => hp >= 0 && hp <= max));
    }
  }
});

test('closing and reopening mid-run gives the same result as never closing', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const stayed = onRun(seed);
    const closed = structuredClone(stayed);
    play(stayed, 25 * SECOND, [100]);
    play(closed, 25 * SECOND, [100]);

    const data = new Map();
    const store = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
    assert.ok(closed.run, 'closed in the middle of a run');
    assert.ok(save(store, closed));
    const { state: reopened } = load(store, NOW + DAY);
    advance(reopened, NOW + DAY, false);

    for (let i = 0; i < 20 && stayed.run; i++) play(stayed, 60 * SECOND, [100]);
    for (let i = 0; i < 20 && reopened.run; i++) play(reopened, 60 * SECOND, [100]);
    assert.equal(stayed.run, null, 'the run should have ended');
    // Time at home after the run is the same in both.
    assert.deepEqual(withoutTime(reopened), withoutTime(stayed));
  }
});
