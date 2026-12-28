import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gainXp, levelOf, skillPoints, xpToNext } from '../../src/sim/xp.js';

test('xpToNext', () => assert.deepEqual([1, 2, 3].map(xpToNext), [100, 264, 466]));

test('levelOf splits XP into the level, what is into it and what it needs', () => {
  assert.deepEqual(levelOf(0), { level: 1, into: 0, need: 100 });
  assert.deepEqual(levelOf(99), { level: 1, into: 99, need: 100 });
  assert.deepEqual(levelOf(100), { level: 2, into: 0, need: 264 });
  assert.deepEqual(levelOf(370), { level: 3, into: 6, need: 466 });
});

test('levels never fall and have no cap', () => {
  let last = 0;
  for (let xp = 0; xp < 1e6; xp += 997) {
    const { level } = levelOf(xp);
    assert.ok(level >= last, `level fell at ${xp}`);
    last = level;
  }
  assert.ok(levelOf(1e8).level > 200);
  assert.ok(levelOf(1e9).level > levelOf(1e8).level);
});

test('gainXp adds XP and returns the new level only when it rises', () => {
  const state = { xp: 90 };
  assert.equal(gainXp(state, 9), null);
  assert.equal(gainXp(state, 1), 2);
  assert.equal(state.xp, 100);
  assert.equal(gainXp(state, 264 + 466), 4); // two levels at once
});

test('each level gained banks one skill point', () => {
  assert.equal(skillPoints(0), 0);
  assert.equal(skillPoints(xpToNext(1)), 1);
  assert.equal(skillPoints(xpToNext(1) + xpToNext(2)), 2);
});
