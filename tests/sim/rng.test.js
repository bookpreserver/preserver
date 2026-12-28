import { test } from 'node:test';
import assert from 'node:assert/strict';
import { next, int, chance, pick, weighted } from '../../src/sim/rng.js';

test('same seed gives the same sequence', () => {
  const a = { rng: 7 }, b = { rng: 7 };
  assert.deepEqual([next(a), next(a), next(a)], [next(b), next(b), next(b)]);
});

test('sequence survives a JSON round trip', () => {
  const a = { rng: 7 }; next(a);
  const b = JSON.parse(JSON.stringify(a));
  assert.equal(next(a), next(b));
});

test('next stays in [0,1) and advances an integer state', () => {
  const o = { rng: 7 };
  for (let i = 0; i < 1000; i++) {
    const before = o.rng, v = next(o);
    assert.ok(v >= 0 && v < 1);
    assert.ok(Number.isInteger(o.rng) && o.rng !== before);
  }
});

test('int covers both ends of its range and nothing outside', () => {
  const o = { rng: 1 }, seen = new Set();
  for (let i = 0; i < 1000; i++) seen.add(int(o, 2, 5));
  assert.deepEqual([...seen].sort(), [2, 3, 4, 5]);
});

test('chance never fires at 0, always at 1, and follows p between', () => {
  const o = { rng: 1 }; let hits = 0;
  for (let i = 0; i < 10000; i++) {
    assert.equal(chance(o, 0), false);
    assert.equal(chance(o, 1), true);
    if (chance(o, 0.25)) hits++;
  }
  assert.ok(hits > 2300 && hits < 2700);
});

test('pick returns every element of the array', () => {
  const o = { rng: 1 }, seen = new Set();
  for (let i = 0; i < 1000; i++) seen.add(pick(o, ['x', 'y', 'z']));
  assert.deepEqual([...seen].sort(), ['x', 'y', 'z']);
});

test('weighted follows its weights', () => {
  const o = { rng: 1 }; let hits = 0;
  for (let i = 0; i < 10000; i++) if (weighted(o, { a: 3, b: 1 }) === 'a') hits++;
  assert.ok(hits > 7300 && hits < 7700);
});

test('weighted never picks a zero weight', () => {
  const o = { rng: 1 };
  for (let i = 0; i < 1000; i++) assert.equal(weighted(o, { a: 0, b: 1, c: 0 }), 'b');
});

test('pick and weighted throw when there is nothing to choose from', () => {
  const o = { rng: 1 };
  assert.throws(() => pick(o, []), /Nothing to pick from/);
  for (const weights of [{}, { a: 0 }, { a: 0, b: -1 }]) assert.throws(() => weighted(o, weights), /No positive weight/);
});
