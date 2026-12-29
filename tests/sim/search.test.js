import { test } from 'node:test';
import assert from 'node:assert/strict';
import B from '../../src/data/balance.js';
import { GEAR } from '../../src/data/gear.js';
import { ITEMS } from '../../src/data/items.js';
import { CONTAINERS } from '../../src/data/maps.js';
import { shapeOf } from '../../src/data/shapes.js';
import { penalties } from '../../src/sim/body.js';
import { makeGear, makeGun } from '../../src/sim/equipment.js';
import { startFight } from '../../src/sim/fight.js';
import { bagWith, isFull, isValid } from '../../src/sim/grid.js';
import { beginRun, stepRun } from '../../src/sim/run.js';
import { layOut, newSearch } from '../../src/sim/search.js';
import { progress, searchView } from '../../src/sim/watch.js';
import { kitSupplies, newState } from '../../src/state/state.js';

const TICK = B.tick;
const { open: OPENING, identify: TIMES } = B.search;
const copy = (value) => JSON.parse(JSON.stringify(value));
const seeds = (n) => Array.from({ length: n }, (_, i) => i + 1);
const ofType = (events, type) => events.filter((event) => event.type === type);
const known = ({ run }) => run.search.stacks.map((stack) => stack.known);
const found = (...items) => ({ items: items.map((item) => (typeof item === 'string' ? { id: item, n: 1 } : item)), equipment: [], cash: 0, coins: 0 });
const isSearching = ({ run }) => Boolean(run?.search) && run.search.next !== null;

/** A kit runner alone on the map, standing at a closed container, with another one to go to after it. */
function atContainer({ type = 'crate', seed = 1, change = () => {} } = {}) {
  const state = newState(seed, 0);
  change(state);
  beginRun(state, 'blocks', kitSupplies());
  Object.assign(state.run, {
    pos: [20, 20], groups: [],
    containers: [{ id: 1, area: 0, type, x: 20, y: 20, open: false }, { id: 2, area: 0, type: 'crate', x: 50, y: 20, open: false }],
  });
  return state;
}

/** The same with the first container just opened and holding these things. */
function searching(items, options = {}) {
  const { equipment = [] } = options;
  const state = atContainer(options);
  state.run.containers[0].open = true;
  state.run.search = newSearch({ from: 1, group: null }, { ...found(...items), equipment }, [5, 4]);
  step(state); // the runner turns to it
  assert.equal(state.run.phase, 'identify');
  return state;
}

const step = (state, ticks = 1) => Array.from({ length: ticks }, () => stepRun(state)).flat();

/** Steps until `until` holds after a tick, and returns every event. */
function play(state, until) {
  const events = [];
  for (let n = 0; !until(state, events); n++) {
    assert.ok(state.run && n < 20000, 'it never came to that');
    events.push(...stepRun(state));
  }
  return events;
}

/** How long what the runner has just begun takes, in seconds. */
function secondsUntil(state, type) {
  const start = state.run.t;
  play(state, (_, events) => ofType(events, type).length);
  return state.run.t - start;
}

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < TICK + 1e-6, `${actual} is not ${expected}`);

// --- Laying out ---

test('contents are laid out without overlap, in the order they are read: row by row, then left to right', () => {
  const { w, h, stacks, next } = newSearch({ from: 1, group: null }, found('beans', 'oil', 'medkit', 'wine', 'coin', 'fuel'), [5, 4]);
  assert.deepEqual([w, h, next, stacks.length], [5, 4, 0, 6]);
  assert.ok(isValid({ w, h, stacks }));
  const places = stacks.map(({ x, y }) => y * 10 + x);
  assert.deepEqual(places, [...places].sort((a, b) => a - b));
  assert.ok(stacks.every((stack) => stack.known === false && stack.fate === null));
  assert.equal(newSearch({ from: 1, group: null }, found(), [5, 4]).next, null);
});

test('what is found keeps its rounds and its instance', () => {
  const inst = makeGun({ uid: 5 }, { rng: 1 }, 'smg', 1);
  const { stacks } = newSearch({ from: 1, group: null }, { ...found({ id: 'm_light', n: 1, rounds: [12] }), equipment: [inst] }, [5, 4]);
  assert.deepEqual(stacks.find(({ id }) => id === 'm_light').rounds, [12]);
  assert.deepEqual(stacks.find(({ id }) => id === 'smg').inst, inst);
});

test('a grid that is too small grows to four rows, and then the least valuable things are left out', () => {
  const stacks = (...ids) => ids.map((id) => ({ id, n: 1 }));
  assert.equal(layOut([3, 2], stacks('beans')).h, 2);
  assert.equal(layOut([3, 2], stacks('oil', 'coin')).h, 3);

  const full = layOut([3, 2], stacks('fuel', 'oil', 'glass', 'beans', 'coin'));
  assert.deepEqual([full.w, full.h], [3, 4]);
  assert.ok(isValid(full));
  assert.deepEqual(full.stacks.map(({ id }) => id).sort(), ['glass', 'oil'], 'the two paintings are worth the most');
  // A stack counts with all of it, and a gun at what it sells for.
  const [cheap, dear] = [0, 3].map((rarity) => ({ id: 'arifle', n: 1, inst: makeGun({ uid: 1 }, { rng: 1 }, 'arifle', rarity) }));
  const fuel = Array.from({ length: 5 }, () => ({ id: 'fuel', n: 1 }));
  assert.ok(layOut([4, 4], [dear, ...fuel]).stacks.some(({ id }) => id === 'arifle'));
  assert.equal(layOut([4, 4], [cheap, { ...cheap }, dear]).stacks.filter(({ inst }) => inst.rarity === 3).length, 1);
});

// --- Time ---

test('each stack takes its rarity\'s time, times tool, gear and arm multipliers', () => {
  assert.deepEqual([OPENING, TIMES.slice(0, 5)], [1.5, [0.8, 0.8, 1.2, 1.8, 2.5]]);
  for (const rarity of [0, 1, 2, 3, 4]) {
    const { id } = Object.values(ITEMS).find((item) => item.rarity === rarity);
    near(secondsUntil(searching([id]), 'identified'), TIMES[rarity]);
  }
  const epic = makeGun({ uid: 1 }, { rng: 1 }, 'pistol', 3);
  near(secondsUntil(searching([], { equipment: [epic] }), 'identified'), TIMES[3]);

  const wearing = (...ids) => ({ change: (s) => { for (const id of ids) s.equipped[id.slice(0, -1)] = makeGear(s, s, id, 0); } });
  const opening = (options) => {
    const at = atContainer(options);
    play(at, ({ run }) => run.phase === 'open');
    return secondsUntil(at, 'opened');
  };
  near(opening(), OPENING);
  near(opening({ type: 'safe' }), OPENING);
  near(opening(wearing('tool1')), OPENING * GEAR.tool1.search.crate);
  near(opening({ ...wearing('tool1'), type: 'safe' }), OPENING);
  near(opening(wearing('helmet3')), OPENING * GEAR.helmet3.searchAll);
  near(opening({ change: (s) => { s.body.parts.armL.broken = true; } }), OPENING / 0.875);

  const legendary = (options) => secondsUntil(searching(['whisky'], options), 'identified');
  near(legendary(wearing('tool1')), TIMES[4] * GEAR.tool1.search.crate);
  near(legendary({ ...wearing('tool1'), type: 'safe' }), TIMES[4]);
  near(legendary(wearing('helmet3', 'tool1')), TIMES[4] * GEAR.helmet3.searchAll * GEAR.tool1.search.crate);
  near(legendary({ change: (s) => { for (const arm of ['armL', 'armR']) Object.assign(s.body.parts[arm], { hp: 0, zero: true }); } }), TIMES[4] / 0.75 / 0.75);
});

// --- Opening ---

test('contents are rolled once, when the container opens', () => {
  for (const seed of seeds(30)) {
    const state = atContainer({ type: 'safe', seed });
    play(state, ({ run }) => run.phase === 'open');
    const { rng } = state.run;
    assert.deepEqual([state.run.search, state.run.containers[0].open], [null, false]);
    const [opened] = ofType(play(state, (_, events) => ofType(events, 'opened').length), 'opened');
    assert.notEqual(state.run.rng, rng);
    assert.equal(state.run.containers[0].open, true);
    assert.deepEqual(Object.keys(opened).sort(), ['cash', 'coins', 'container', 'kind', 'stacks', 'type']);
    assert.equal(opened.stacks, state.run.search.stacks.length);
    assert.deepEqual([opened.container, opened.kind], [1, 'safe']);
    assert.deepEqual(state.run.found, { cash: opened.cash, coins: opened.coins }, 'money is taken at once');
    assert.ok(opened.cash >= CONTAINERS.safe.cash[0] && opened.coins >= 1);

    const { search, rng: after } = state.run;
    assert.deepEqual([search.from, search.group, search.next], [1, null, 0]);
    const contents = search.stacks.map(({ id, n, x, y }) => ({ id, n, x, y }));
    play(state, ({ run }) => run.search.next === null);
    assert.equal(state.run.rng, after, 'nothing more is rolled');
    assert.deepEqual(state.run.search.stacks.map(({ id, n, x, y }) => ({ id, n, x, y })), contents);
  }
});

test('an empty container shows an empty grid for the opening time only', () => {
  for (const seed of seeds(200)) {
    const state = atContainer({ seed });
    play(state, ({ run }) => run.phase === 'open');
    assert.deepEqual(searchView(state), { title: 'Crate', w: 5, h: 4, stacks: [], known: 0, total: 0, progress: 0 });
    const events = play(state, (_, all) => ofType(all, 'opened').length);
    if (state.run.search.stacks.length) continue;
    assert.equal(state.run.phase, 'walk');
    assert.equal(state.run.target, 2);
    assert.deepEqual(ofType(events, 'identified'), []);
    return;
  }
  assert.fail('no crate was empty');
});

// --- Identifying ---

test('items are identified row by row and moved at once', () => {
  const state = searching(['beans', 'medkit', { id: 'r_pistol', n: 9 }, 'coin', 'bust', 'wine']);
  const { run } = state;
  const order = run.search.stacks.map(({ id }) => id);
  const texts = new Set([run.now]);
  for (const [i, id] of order.entries()) {
    assert.deepEqual([run.search.next, run.phase], [i, 'identify']);
    const has = () => [...run.pack.stacks, ...run.rig.stacks].filter((stack) => stack.id === id).reduce((sum, { n }) => sum + n, 0);
    const [before, xp] = [has(), state.xp];
    const [event, ...more] = ofType(play(state, (_, events) => ofType(events, 'identified').length), 'identified');
    const { n, fate } = run.search.stacks[i];
    assert.deepEqual(event, { type: 'identified', from: 1, id, n, rarity: ITEMS[id].rarity, kept: n, left: 0, dropped: [] });
    assert.deepEqual([more.length, fate, has() - before], [0, 'kept', n]);
    assert.deepEqual(known(state), order.map((_, at) => at <= i));
    const isForRig = ['ammo', 'mag', 'med'].includes(ITEMS[id].type);
    assert.equal(state.xp - xp, isForRig ? 0 : B.xp.item[ITEMS[id].rarity] * (1 + B.xp.firstFind));
    if (i < order.length - 1) texts.add(run.now);
  }
  assert.deepEqual([...texts], ['Searching a crate in ValuMart']);
  assert.deepEqual([run.search.next, run.phase, run.target], [null, 'walk', 2]);
});

test('an item says what became of it: kept, part of it, or left behind, and what was dropped for it', () => {
  const state = searching([{ id: 'r_pistol', n: 9 }, 'oil', 'beans']);
  const { run } = state;
  run.rig = { ...bagWith([1, 1], [{ id: 'r_pistol', n: 55 }]), held: [] };
  run.pack = bagWith([2, 3], [{ id: 'paper', n: 2 }, { id: 'wire', n: 3 }]);
  const events = play(state, () => run.search.next === null);
  const of = (id) => [ofType(events, 'identified').find((event) => event.id === id), run.search.stacks.find((stack) => stack.id === id).fate];
  const [rounds, roundsFate] = of('r_pistol');
  assert.deepEqual([rounds.kept, rounds.left, roundsFate], [5, 4, 'part']);
  const [oil, oilFate] = of('oil');
  assert.deepEqual([oil.kept, oil.left, oilFate], [1, 0, 'kept']);
  assert.deepEqual(oil.dropped.map(({ id, n }) => [id, n]).sort(), [['paper', 2], ['wire', 3]]);
  const [beans, beansFate] = of('beans');
  assert.deepEqual([beans.kept, beans.left, beansFate], [0, 1, 'left']);
  assert.ok(run.search.stacks.every((stack) => ITEMS[stack.id]), 'nothing dropped goes in the container');
  assert.equal(run.search.stacks.length, 3);
});

test('useless rounds given up for a useful find in the rig are in its event', () => {
  const state = searching(['medkit']);
  state.run.rig = { ...bagWith([2, 2], [{ id: 'r_heavy', n: 8 }, { id: 'r_pistol', n: 36 }]), held: [] };
  const [event] = ofType(play(state, ({ run }) => run.search.next === null), 'identified');
  assert.deepEqual([event.kept, event.dropped], [0, []], 'two squares are not enough');

  const roomy = searching(['medkit']);
  roomy.run.rig = { ...bagWith([2, 2], [{ id: 'r_heavy', n: 8 }]), held: [] };
  const [second] = ofType(play(roomy, ({ run }) => run.search.next === null), 'identified');
  assert.deepEqual([second.kept, second.dropped], [1, [{ id: 'r_heavy', n: 8 }]]);
});

// --- Interruptions ---

const drone = { id: 90, area: 0, x: 20, y: 20, done: false, guards: [{ kind: 'drone', hp: 1 }] };

/** Has a group attack at once. */
function attack(state, group = copy(drone)) {
  state.run.groups.push(group);
  Object.assign(state.run, { phase: 'fight', fight: startFight(group), now: 'Fighting' });
}

test('a fight interrupts a search, which then carries on with what was known', () => {
  let withDrops = 0;
  for (const seed of seeds(60)) {
    const state = searching(['beans', 'spam', 'vinyl', 'coin'], { seed });
    play(state, ({ run }) => run.search.next === 2);
    step(state, 3);
    const before = copy(state.run.search);
    attack(state);
    const events = play(state, (_, all) => ofType(all, 'looted').length);
    const { search } = state.run;
    const container = search.from === 1 ? search : search.interrupted;
    assert.deepEqual(container, before, 'nothing is lost or learned in the fight');
    if (search.from === null) {
      withDrops += 1;
      assert.equal(search.group, 90);
      events.push(...play(state, ({ run }) => run.search.from === 1));
      assert.ok(ofType(events, 'identified').length > 0);
    }
    assert.deepEqual(known(state), [true, true, false, false]);
    const rest = play(state, ({ run }) => run.search.next === null);
    assert.deepEqual(ofType(rest, 'identified').map(({ id }) => id), before.stacks.slice(2).map(({ id }) => id));
    assert.deepEqual(ofType(rest, 'opened'), [], 'it is not opened again');
    assert.equal('interrupted' in state.run.search, false);
  }
  assert.ok(withDrops > 0, 'the guard never dropped anything');
});

test('a fight while a container is being opened only delays it', () => {
  const state = atContainer({ type: 'safe' });
  play(state, ({ run }) => run.phase === 'open');
  step(state, 5);
  attack(state);
  const events = play(state, (_, all) => ofType(all, 'opened').length);
  assert.equal(ofType(events, 'opened')[0].container, 1);
});

test('guards who walk up to a runner who is opening or identifying start a fight, and the search goes on after it', () => {
  for (const phase of ['open', 'identify']) {
    const state = phase === 'open' ? atContainer() : searching(['beans', 'coin']);
    play(state, ({ run }) => run.phase === phase);
    state.run.groups.push(copy(drone));
    assert.equal(ofType(stepRun(state), 'fight').length, 1);
    const events = play(state, ({ run }) => !run || run.search?.next === null);
    assert.ok(state.run && ofType(events, phase === 'open' ? 'opened' : 'identified').length > 0, phase);
  }
});

const hurtRunner = (state) => { state.body.parts.chest.hp = 20; };

test('hurt runners abandon a search; a full backpack does not cut one short', () => {
  const items = ['beans', 'spam', 'vinyl', 'coin'];
  const hurt = searching(items);
  hurt.run.containers.pop(); // nothing else to open on the way out
  play(hurt, ({ run }) => run.search.next === 1);
  hurtRunner(hurt);
  const events = play(hurt, ({ run }) => run.search.next === null);
  assert.deepEqual(known(hurt), [true, true, false, false], 'the one under way is finished');
  assert.deepEqual(ofType(events, 'leaving'), [{ type: 'leaving', reason: 'hurt' }]);
  assert.deepEqual(hurt.run.search.stacks.map(({ fate }) => fate), ['kept', 'kept', null, null]);
  assert.equal(hurt.run.containers[0].open, true, 'it counts as opened');
  const rest = play(hurt, ({ run }) => !run);
  assert.deepEqual(ofType(rest, 'identified'), []);
  assert.deepEqual(Object.keys(hurt.last.items).sort(), hurt.last.out ? ['beans', 'spam'] : []);

  const full = searching(items);
  full.run.pack = bagWith([1, 1], [{ id: 'coin', n: 1 }]);
  const all = play(full, ({ run }) => run.search.next === null);
  assert.ok(isFull(full.run.pack));
  assert.equal(full.run.leaving, 'pack');
  assert.equal(ofType(all, 'identified').length, 4);
  assert.ok(ofType(all, 'leaving').length === 1 && all.findIndex(({ type }) => type === 'leaving') < 3, 'they decide at once, but finish');
});

test('a runner leaving with a full backpack or low on ammo breaks off when hurt, and opens nothing more', () => {
  for (const reason of ['pack', 'ammo']) {
    const state = searching(['beans', 'spam', 'vinyl', 'coin']);
    // Another container straight ahead, which only a runner in good health stops for.
    Object.assign(state.run, { leaving: reason, leftFrom: [15, 20] });
    play(state, ({ run }) => run.search.next === 1);
    hurtRunner(state);
    const events = play(state, ({ run }) => run.search.next === null);
    assert.deepEqual(known(state), [true, true, false, false], reason);
    assert.deepEqual([state.run.leaving, state.run.target], [reason, 'exit']);
    events.push(...play(state, ({ run }) => !run));
    assert.deepEqual(ofType(events, 'opened'), []);
    assert.deepEqual(ofType(events, 'leaving'), []);
    assert.equal(state.last.leaving, reason);
  }

  const filled = searching(['beans', 'spam', 'vinyl', 'coin']);
  filled.run.pack = bagWith([1, 1], [{ id: 'coin', n: 1 }]);
  play(filled, ({ run }) => run.search.next === 1);
  hurtRunner(filled);
  play(filled, ({ run }) => run.search.next === null);
  assert.deepEqual([filled.run.leaving, filled.run.target, known(filled).filter(Boolean).length], ['pack', 'exit', 2]);
});

test('a runner leaving for another reason who is hurt on the way to a container passes it by', () => {
  const state = atContainer();
  Object.assign(state.run, { leaving: 'pack', leftFrom: [15, 20], pos: [30, 20], target: 2 });
  attack(state);
  state.orders.leaveAt = 90;
  state.body.parts.chest.hp = 40;
  const events = play(state, ({ run }) => !run);
  assert.deepEqual(ofType(events, 'opened'), []);
});

test('hurt is checked before an item is started, too', () => {
  const opening = atContainer({ type: 'safe' });
  play(opening, ({ run }) => run.phase === 'open');
  hurtRunner(opening);
  const events = play(opening, (_, all) => ofType(all, 'opened').length);
  assert.ok(known(opening).length >= 2 && known(opening).every((is) => !is));
  assert.equal(opening.run.search.next, null);
  assert.deepEqual(ofType(events, 'leaving'), [{ type: 'leaving', reason: 'hurt' }]);

  // The same for what guards dropped, and for the container they interrupted.
  const state = searching(['beans', 'coin']);
  state.run.search = { ...newSearch({ from: null, group: 90 }, found('badge'), [4, 2]), interrupted: state.run.search };
  Object.assign(state.run, { phase: 'walk', target: null });
  hurtRunner(state);
  play(state, ({ run }) => run.leaving);
  assert.deepEqual([state.run.search.next, known(state)], [null, [false]]);
  assert.equal('interrupted' in state.run.search, false);
  assert.notEqual(state.run.phase, 'identify');
});

/** Low on ammo, with nothing in the rig. */
const spendRounds = (state) => {
  state.equipped.sidearm.loaded.rounds = 3;
  state.run.rig.stacks = [];
};

test('ammo or a drink found late in a search keeps the runner from leaving, and without it they finish first', () => {
  const lastOf = (state) => state.run.search.stacks.at(-1).id;
  const dry = searching(['beans', 'spam', { id: 'r_pistol', n: 40 }]);
  spendRounds(dry);
  assert.equal(lastOf(dry), 'r_pistol');
  play(dry, ({ run }) => run.search.next === null);
  play(dry, ({ run }) => run.phase === 'walk');
  assert.deepEqual([dry.run.leaving, known(dry)], [null, [true, true, true]]);

  const thirsty = searching(['beans', 'spam', 'water']);
  thirsty.body.water = 10;
  thirsty.run.pack.stacks = [];
  assert.equal(lastOf(thirsty), 'water');
  const events = play(thirsty, ({ run }) => run.phase === 'walk');
  assert.deepEqual([thirsty.run.leaving, known(thirsty), ofType(events, 'ate').length], [null, [true, true, true], 1]);

  for (const [reason, change] of [['ammo', spendRounds], ['supplies', (state) => { state.body.water = 10; state.run.pack.stacks = []; }]]) {
    const state = searching(['beans', 'spam', 'coin']);
    change(state);
    play(state, ({ run }) => run.leaving);
    assert.deepEqual([state.run.leaving, known(state)], [reason, [true, true, true]]);
  }
});

test('a runner low on ammo searches guards\' drops to the end, and stays if there is ammo in them', () => {
  for (const [last, leaving] of [[{ id: 'r_pistol', n: 40 }, null], ['coin', 'ammo']]) {
    const state = atContainer();
    spendRounds(state);
    state.run.search = newSearch({ from: null, group: 90 }, found('badge', 'gel', last), [4, 2]);
    const events = play(state, ({ run }) => run.search.next === null && run.phase === 'walk');
    assert.equal(ofType(events, 'identified').length, 3);
    assert.equal(state.run.leaving, leaving);
  }
});

test('a wound the runner has the med for does not end a search, and is treated after it', () => {
  const state = searching(['beans', 'medkit', 'vinyl', 'coin']);
  hurtRunner(state);
  state.run.rig = { ...bagWith([4, 2], [{ id: 'medkit', n: 1 }, { id: 'r_pistol', n: 36 }]), held: [] };
  const events = play(state, ({ run }) => run.search.next === null);
  assert.equal(ofType(events, 'identified').length, 4);
  assert.deepEqual([ofType(events, 'treated').length, state.run.phase, state.run.leaving], [0, 'treat', null]);
});

test('a hurt runner on the way out still searches what is beside it to the end', () => {
  const state = atContainer({ type: 'safe' });
  hurtRunner(state);
  state.run.pos = [15, 20];
  const events = play(state, ({ run }) => run?.search?.next === null);
  assert.equal(state.run.leaving, 'hurt');
  assert.equal(ofType(events, 'opened')[0].container, 1);
  assert.ok(known(state).length >= 2 && known(state).every(Boolean));
});

// --- Guards' drops ---

test('guards\' drops are searched the same way', () => {
  let [searched, nothing] = [0, 0];
  for (const seed of seeds(200)) {
    const state = atContainer({ seed, change: (s) => { s.orders.leaveAt = 0; } });
    const group = { ...copy(drone), guards: ['riot', 'enforcer'].map((kind) => ({ kind, hp: 0.1 })) };
    Object.assign(state.run, { groups: [group], pos: [21, 20] });
    const events = play(state, (_, all) => ofType(all, 'looted').length);
    const [looted] = ofType(events, 'looted');
    assert.deepEqual(looted, { type: 'looted', group: 90, cash: 0, coins: state.run.found.coins });
    if (!state.run.search) {
      nothing += 1;
      assert.notEqual(state.run.phase, 'identify');
      continue;
    }
    const { search } = state.run;
    assert.deepEqual([search.from, search.group, search.next, search.w], [null, 90, 0, 4]);
    assert.ok(search.stacks.every((stack) => ['badge', 'r_light', 'r_shell', 'm_light'].includes(stack.id)));
    play(state, ({ run }) => run.phase === 'identify'); // after any treatment, with no time for opening
    assert.equal(state.run.now, 'Searching what guards dropped');
    assert.equal(searchView(state).title, 'Dropped by guards');
    assert.equal(progress(state), 0);
    const { search: slower } = penalties(state.body);
    const start = state.run.t;
    const [first] = ofType(play(state, (_, all) => ofType(all, 'identified').length), 'identified');
    near(state.run.t - start, TIMES[ITEMS[search.stacks[0].id].rarity] * slower);
    assert.equal(first.from, null);
    searched += 1;
  }
  assert.ok(searched > 50 && nothing > 5, `${searched} with drops, ${nothing} without`);
});

test('a helmet that slows searching slows it for guards\' drops too, and tools do not matter there', () => {
  const change = (s) => { for (const id of ['helmet3', 'tool1']) s.equipped[id.slice(0, -1)] = makeGear(s, s, id, 0); };
  const state = atContainer({ change });
  state.run.search = newSearch({ from: null, group: 90 }, found('whisky'), [4, 2]);
  step(state);
  near(secondsUntil(state, 'identified'), TIMES[4] * GEAR.helmet3.searchAll);
});

// --- What the screen may know ---

test('unknown stacks reveal only place and size', () => {
  const state = searching(['beans', { id: 'cloth', n: 7 }, 'oil']);
  play(state, ({ run }) => run.search.next === 1);
  const { title, w, h, stacks, known: count, total, progress: share } = searchView(state);
  assert.deepEqual([title, w, h, count, total, share], ['Crate', 5, 4, 1, 3, 0]);
  const [first, ...rest] = stacks;
  const [stack] = state.run.search.stacks;
  assert.deepEqual(first, { x: stack.x, y: stack.y, w: 1, h: 1, known: true, fate: 'kept', active: false, id: stack.id, n: stack.n, rarity: ITEMS[stack.id].rarity });
  rest.forEach((shown, i) => {
    const { id, x, y } = state.run.search.stacks[i + 1];
    const [sw, sh] = shapeOf(id);
    assert.deepEqual(shown, { x, y, w: sw, h: sh, known: false, fate: null, active: i === 0 });
  });

  // Whatever lies there, the same picture: two containers that differ in all but the sizes.
  const dull = searching(['beans', { id: 'cloth', n: 9 }, 'oil']);
  const rich = searching(['beans', 'moonrock', 'sunflower']);
  assert.deepEqual(['moonrock', 'sunflower'].map((id) => shapeOf(id).join()), ['cloth', 'oil'].map((id) => shapeOf(id).join()));
  for (const each of [dull, rich]) play(each, ({ run }) => run.search.next === 1);
  assert.deepEqual(searchView(dull), searchView(rich));
  assert.equal(progress(dull), progress(rich), 'the ring on the map does not tell either');
});

test('a turned stack is shown as it lies, and a found gun with its rarity', () => {
  const state = searching(['beans']);
  const inst = makeGun({ uid: 1 }, { rng: 1 }, 'smg', 2);
  state.run.search = newSearch({ from: 1, group: null }, { ...found(), equipment: [inst] }, [2, 3]);
  assert.deepEqual(searchView(state).stacks[0], { x: 0, y: 0, w: 2, h: 3, known: false, fate: null, active: true });
  state.run.search.stacks[0].known = true;
  const { id, rarity } = searchView(state).stacks[0];
  assert.deepEqual([id, rarity], ['smg', 2]);
});

test('searchView is null before anything is searched, and keeps the last container until the next', () => {
  const state = atContainer();
  assert.equal(searchView(state), null);
  assert.equal(searchView(newState(1, 0)), null);
  const done = searching(['beans', 'coin']);
  play(done, ({ run }) => run.phase === 'walk');
  const { known: count, total, progress: share, stacks } = searchView(done);
  assert.deepEqual([count, total, share, stacks.some(({ active }) => active)], [2, 2, 1, false]);
});

// --- Saving ---

test('saving and reloading at every step of a search gives the same result', () => {
  const start = (seed) => {
    const state = atContainer({ type: 'safe', seed });
    state.run.groups = [{ ...copy(drone), x: 35, guards: [{ kind: 'contractor', hp: 20 }, { kind: 'shieldc', hp: 20 }] }];
    return state;
  };
  let steps = 0;
  for (const seed of seeds(25)) {
    const kept = start(seed);
    let saved = start(seed);
    while (kept.run) {
      const events = stepRun(kept);
      assert.deepEqual(stepRun(saved), events);
      if (saved.run && (saved.run.phase === 'open' || isSearching(saved))) steps += 1;
      saved = copy(saved);
    }
    assert.deepEqual(saved, copy(kept));
  }
  assert.ok(steps > 1000, `${steps} steps`);
});

test('a find pays XP when it starts a stack, and not when it joins one', () => {
  const state = searching(['cloth', 'cloth', 'wire', 'cloth', 'wire', 'ramen']);
  Object.assign(state.seen, { cloth: true, wire: true });
  const before = state.xp;
  play(state, () => state.run.search.next === null);
  const [common] = B.xp.item;
  assert.equal(state.xp - before, common * (1 + 1 + 1 + B.xp.firstFind)); // cloth, wire, and ramen for the first time
});
