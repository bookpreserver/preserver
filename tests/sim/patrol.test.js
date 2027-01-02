import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import B from '../../src/data/balance.js';
import { MAPS } from '../../src/data/maps.js';
import { movePatrols, patrolAt, stopPatrol } from '../../src/sim/patrol.js';
import { isOutside } from '../../src/sim/rooms.js';
import { stepRun } from '../../src/sim/run.js';
import { load } from '../../src/state/save.js';
import { buildWorld } from '../../src/sim/world.js';

const { patrol: PATROL, tick } = B;
const copy = (value) => JSON.parse(JSON.stringify(value));
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** A run with nothing but its world, without the guards of inner rooms. */
function world(seed) {
  const { containers, groups } = buildWorld({ rng: seed }, 'blocks');
  return { map: 'blocks', t: 0, fight: null, containers, groups: groups.filter(isOutside) };
}

function eachTick(run, seconds, check) {
  for (let n = 1; n <= seconds / tick; n++) {
    run.t = n * tick;
    movePatrols(run);
    check();
  }
}

test('guard groups walk about slowly near their post, with pauses, and stay in their area', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const run = world(seed);
    const posts = copy(run.groups);
    let before = posts;
    const moved = run.groups.map(() => 0);
    const furthest = run.groups.map(() => 0);
    eachTick(run, 240, () => {
      run.groups.forEach((group, i) => {
        const step = far(group, before[i]);
        assert.ok(step <= PATROL.speed * tick + 1e-9, `${step}`);
        if (step > 0) moved[i] += 1;
        furthest[i] = Math.max(furthest[i], far(group, posts[i]));
        const [left, top, width, height] = MAPS.blocks.areas[group.area].rect;
        assert.ok(group.x >= left && group.x <= left + width && group.y >= top && group.y <= top + height);
      });
      before = run.groups.map(({ x, y }) => ({ x, y }));
    });
    assert.ok(furthest.every((distance) => distance > 0.5 && distance <= PATROL.roam + 1e-9));
    const share = moved.reduce((sum, n) => sum + n, 0) / (moved.length * (240 / tick));
    assert.ok(share > 0.1 && share < 0.6, `they walk ${share} of the time`);
  }
});

test('every walk fits between two pauses', () => {
  assert.ok((2 * PATROL.roam) / PATROL.speed < PATROL.every);
});

test('no two groups stay close to each other for long', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const run = world(seed);
    const since = {};
    eachTick(run, 200, () => {
      run.groups.forEach((a, i) => run.groups.slice(i + 1).forEach((b) => {
        const pair = `${a.id} ${b.id}`;
        since[pair] = far(a, b) < 6 ? (since[pair] ?? 0) + tick : 0;
        assert.ok(since[pair] < 10, `seed ${seed}: ${pair}`);
      }));
    });
  }
});

test('where a group is depends on its post and the time alone', () => {
  const run = world(3);
  eachTick(run, 60, () => {});
  const later = copy(run);
  eachTick(run, 130, () => {});
  later.t = 130;
  movePatrols(later);
  assert.deepEqual(copy(later.groups), copy(run.groups));
});

test('a group stops where a fight starts, and stays there once done', () => {
  const run = world(4);
  eachTick(run, 40, () => {});
  const [group] = run.groups;
  stopPatrol(run, group);
  run.fight = { group: group.id };
  const { x, y } = group;
  for (const isOver of [false, true]) {
    if (isOver) Object.assign(group, { done: true }) && Object.assign(run, { fight: null });
    run.t += 50;
    movePatrols(run);
    assert.deepEqual([group.x, group.y], [x, y]);
    const { x: drawnX, y: drawnY, walks } = patrolAt(run, group, run.t);
    assert.ok(Math.hypot(drawnX - x, drawnY - y) < 1e-9);
    assert.deepEqual(patrolAt(run, group, run.t), patrolAt(run, group, run.t - 10));
    assert.equal(typeof walks, 'boolean');
  }
});

test('patrolAt gives the same middle as the run, and guards who keep loosely together and face the way they walk', () => {
  const run = world(5);
  const last = new Map();
  let turns = 0;
  eachTick(run, 90, () => {
    for (const group of run.groups) {
      const at = patrolAt(run, group, run.t);
      assert.ok(far(at, group) < 1e-9);
      assert.equal(at.guards.length, group.guards.length);
      for (const guard of at.guards) assert.ok(far(guard, group) <= PATROL.apart + PATROL.lag * PATROL.speed * group.guards.length + 1e-9);
      const before = last.get(group);
      if (before?.walks && at.walks && far(before, at) > 0.01 && before.angle === at.angle) {
        assert.ok(Math.abs(Math.sin(Math.atan2(at.y - before.y, at.x - before.x) - at.angle)) < 1e-3);
        turns += 1;
      }
      last.set(group, at);
    }
  });
  assert.ok(turns > 100);
});

const OLD = JSON.parse(readFileSync(new URL('./fixtures/savesStillGuards.json', import.meta.url), 'utf8'));

test('runs saved before guards moved go on where they were', () => {
  for (const [name, saved] of Object.entries(OLD)) {
    const store = { getItem: () => JSON.stringify(saved), setItem() {} };
    const { state, note } = load(store, saved.at);
    assert.equal(note ?? null, null, name);
    const { version, ...plain } = saved;
    assert.deepEqual([state.run.pos, state.run.groups, state.items], [plain.run.pos, plain.run.groups, plain.items], name);

    stepRun(state);
    state.run.groups.forEach((group, i) => assert.ok(far(group, saved.run.groups[i]) < 0.1, name));
    for (let n = 0; state.run; n++) {
      stepRun(state);
      assert.ok(n < 60 * 15 / tick, `${name}: the run never ended`);
    }
  }
});
