import { test } from 'node:test';
import assert from 'node:assert/strict';
import B from '../../src/data/balance.js';
import { MAPS } from '../../src/data/maps.js';
import { go } from '../../src/sim/home.js';
import { goingRoundText } from '../../src/sim/nowText.js';
import { beginRun, stepRun } from '../../src/sim/run.js';
import { findWay } from '../../src/sim/wayOut.js';
import { load, save } from '../../src/state/save.js';
import { kitSupplies, newState } from '../../src/state/state.js';
import { prepare, SCENARIOS } from '../../tools/simulate.js';

const { exit } = MAPS.blocks;
const { notice: NOTICE, wayOut: WAY } = B.run;
const copy = (value) => JSON.parse(JSON.stringify(value));
const ofType = (events, type) => events.filter((event) => event.type === type);
let ids = 50;
const group = (x, y, kinds = ['drone'], changes = {}) => ({
  id: ++ids, area: 0, x, y, done: false, guards: kinds.map((kind) => ({ kind, hp: 100 })), ...changes,
});

/** The least distance between a way and a group. */
function gap(from, points, { x, y }) {
  let least = Infinity;
  points.forEach((to, i) => {
    const [ax, ay] = i ? points[i - 1] : from;
    for (let share = 0; share <= 1; share += 0.01) least = Math.min(least, Math.hypot(ax + (to[0] - ax) * share - x, ay + (to[1] - ay) * share - y));
  });
  return least;
}

test('the way is across and then down while it is free, or else down first', () => {
  const from = [20, 20];
  assert.deepEqual(findWay('blocks', from, exit, [], () => 1), { points: [[72, 20], [72, 47]], meets: 0, round: null });
  const guards = group(45, 20);
  assert.deepEqual(findWay('blocks', from, exit, [guards], () => 1), { points: [[20, 47], [72, 47]], meets: 0, round: guards.id });
});

test('the way goes round every group there is a way round, with some room to spare', () => {
  const from = [15, 20];
  const groups = [group(35, 20), group(15, 36), group(40, 40)];
  const { points, meets, round } = findWay('blocks', from, exit, groups, () => 1);
  assert.deepEqual(points.at(-1), exit);
  assert.deepEqual([meets, round], [0, groups[0].id]);
  for (const guards of groups) assert.ok(gap(from, points, guards) >= NOTICE + WAY.margin - 0.05);
});

test('with no way round, the way passes the least dangerous group', () => {
  const from = [15, 20];
  const ring = [[28, 20], [15, 7], [2, 20], [15, 33]].map(([x, y]) => group(x, y));
  const weak = ring[3];
  const { points, meets } = findWay('blocks', from, exit, ring, ({ id }) => (id === weak.id ? 0.1 : 5));
  assert.ok(meets === 1 && gap(from, points, weak) < NOTICE);
  assert.deepEqual(points.at(-1), exit);
});

/** A kit runner alone on the map with only these containers and groups, already leaving. */
function leaving({ containers = [], groups = [], pos = [20, 20] }) {
  const state = newState(1, 0);
  beginRun(state, 'blocks', kitSupplies());
  Object.assign(state.run, {
    containers: containers.map((box, i) => ({ id: i + 1, area: 0, type: 'crate', open: false, ...box })), groups, pos: [...pos],
    leaving: 'pack', leftFrom: [...pos], leftAt: 0,
  });
  return state;
}

function play(state, onTick = () => {}) {
  const events = [];
  for (let n = 0; state.run; n++) {
    assert.ok(n < 10000, 'the run never ended');
    events.push(...stepRun(state));
    if (state.run) onTick(state.run);
  }
  return events;
}

test('on the way out the runner goes round guards, says so, and fights nobody', () => {
  const state = leaving({ groups: [group(40, 20, ['enforcer', 'enforcer']), group(20, 36, ['enforcer', 'enforcer'])] });
  const texts = new Set();
  const events = play(state, ({ now }) => texts.add(now));
  assert.deepEqual(ofType(events, 'fight'), []);
  assert.equal(state.last.out, true);
  assert.deepEqual([...texts], ['Going round the enforcers', 'Heading out: backpack full']);
  assert.equal(goingRoundText(group(0, 0, ['riot'])), 'Going round the riot trooper');
  assert.equal(goingRoundText(group(0, 0, ['riot', 'marksman'])), 'Going round the guards');
  assert.equal(goingRoundText(group(0, 0, ['marksman', 'marksman'])), 'Going round the marksmen');
});

test('on the way out only containers that guards cannot come near are opened', () => {
  const boxes = [{ x: 30, y: 28 }, { x: 45, y: 14 }];
  const free = play(leaving({ containers: boxes }));
  assert.deepEqual(ofType(free, 'opened').map(({ container }) => container), [1, 2]);
  const events = play(leaving({ containers: boxes, groups: [group(50, 8)] }));
  assert.deepEqual(ofType(events, 'opened').map(({ container }) => container), [1]);
  assert.deepEqual(ofType(events, 'fight'), []);
});

test('while looting the runner walks into guards as ever', () => {
  const state = leaving({ containers: [{ x: 50, y: 20 }], groups: [group(35, 20)] });
  Object.assign(state.run, { leaving: null, leftFrom: null, leftAt: null });
  assert.equal(ofType(play(state), 'fight').length, 1);
});

test('guards who come close on the way out make the runner drop the search and walk away', () => {
  for (const phase of ['open', 'identify']) {
    const state = leaving({ containers: [{ x: 21, y: 20 }] });
    while (state.run.phase !== phase) stepRun(state);
    const [x, y] = state.run.pos;
    const near = group(x - NOTICE - 1, y);
    state.run.groups.push(near);
    stepRun(state);
    assert.equal(state.run.phase, 'walk', phase);
    assert.equal(state.run.target, 'exit');
    if (phase === 'identify') assert.equal(state.run.search.next, null);
    let before = 0;
    for (let n = 0; n < 20; n++) {
      stepRun(state);
      const away = Math.hypot(state.run.pos[0] - near.x, state.run.pos[1] - near.y);
      assert.ok(away > before);
      before = away;
    }
    assert.deepEqual(ofType(play(state), 'fight'), []);
  }
});

test('a runner who is not out after a while stops going round guards, so every run ends', () => {
  const state = leaving({ groups: [group(40, 20)] });
  state.run.t = WAY.limit + 1;
  assert.equal(ofType(play(state), 'fight').length, 1);
});

test('no run takes long to get out, and hardly any meets guards on the way', () => {
  let fights = 0;
  let runs = 0;
  for (const scenario of [SCENARIOS.kit, SCENARIOS.mid, SCENARIOS.midMedium]) {
    for (let seed = 1; seed <= 60; seed++) {
      const state = Object.assign(prepare(scenario), { rng: seed * 7919 });
      assert.ok(go(state, 'blocks').ok);
      runs += 1;
      let left = null;
      let still = 0;
      let at = [];
      play(state, (run) => {
        if (run.leaving && run.phase === 'walk' && run.target !== 'exit') {
          still = String(at) === String(run.pos) ? still + 1 : 0;
          assert.ok(still < 20, 'the runner stands still');
        }
        at = run.pos;
        if (run.leaving && run.fight && left === null) fights += 1;
        left = run.leaving ? run.fight : 0;
        if (run.leaving) assert.ok(run.t - run.leftAt < 180, `seed ${seed}`);
      });
    }
  }
  assert.ok(fights <= runs * 0.1, `${fights} fights in ${runs} runs`);
});

test('the way out is the same after closing and reopening the game at any moment', () => {
  let rounds = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const state = Object.assign(prepare(SCENARIOS.mid), { rng: seed * 7919 });
    go(state, 'blocks');
    while (state.run && !state.run.way?.round) stepRun(state);
    if (!state.run) continue;
    rounds += 1;
    let twin = copy(state);
    for (let n = 0; state.run; n++) {
      if (n % 7 === 0) {
        let raw;
        assert.ok(save({ getItem: () => null, setItem: (_, value) => { raw = value; } }, twin));
        twin = load({ getItem: () => raw, setItem() {} }, twin.at).state;
      }
      stepRun(state);
      stepRun(twin);
    }
    assert.deepEqual(copy(twin.last), copy(state.last));
    assert.equal(twin.rng, state.rng);
  }
  assert.ok(rounds > 3, `${rounds}`);
});
