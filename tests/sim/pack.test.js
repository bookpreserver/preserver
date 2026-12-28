import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addToPack, takeFromPack, packValue } from '../../src/sim/pack.js';

const none = { keep: { ids: [], types: [] }, loadoutIds: [] };
const guardWith = ({ ids = [], types = [], loadoutIds = [] }) => ({ keep: { ids, types }, loadoutIds });
const pack = (slots, ...stacks) => ({ slots, stacks: stacks.map(([id, n]) => ({ id, n })) });
const left = { kept: false, full: true, dropped: null };

test('stacks up to the limit, then opens a new slot', () => {
  const p = pack(2);
  for (let i = 0; i < 6; i++) assert.deepEqual(addToPack(p, 'beans', none), { kept: true, full: false, dropped: null });
  assert.deepEqual(p, pack(2, ['beans', 5], ['beans', 1]));
});

test('a stack with room accepts an item even when all slots are used', () => {
  const p = pack(1, ['beans', 4]);
  assert.deepEqual(addToPack(p, 'beans', none), { kept: true, full: false, dropped: null });
  assert.deepEqual(p, pack(1, ['beans', 5]));
});

test('rarer find replaces the whole lowest slot', () => {
  const p = pack(2, ['scrapm', 10], ['poetry', 2]);
  const r = addToPack(p, 'bust', none); // Rare
  assert.deepEqual(r, { kept: true, full: true, dropped: { id: 'scrapm', n: 10 } });
  assert.deepEqual(p, pack(2, ['bust', 1], ['poetry', 2]));
});

test('ties drop the slot with the lowest total value', () => {
  const p = pack(2, ['scrapm', 10], ['beans', 1]); // $20 and $2
  assert.deepEqual(addToPack(p, 'poetry', none).dropped, { id: 'beans', n: 1 });
});

test('slots tied on rarity and value drop the earliest', () => {
  const p = pack(2, ['cloth', 1], ['scrapm', 1]);
  assert.deepEqual(addToPack(p, 'poetry', none).dropped, { id: 'cloth', n: 1 });
});

test('equal rarity is left behind', () => {
  const p = pack(1, ['scrapm', 1]);
  assert.deepEqual(addToPack(p, 'beans', none), left);
  assert.deepEqual(p, pack(1, ['scrapm', 1]));
});

test('keep list by id, by type, and loadout food are never dropped', () => {
  const guard = guardWith({ ids: ['scrapm'], types: ['art'], loadoutIds: ['bread', 'water'] });
  const p = pack(5, ['scrapm', 1], ['sketch', 1], ['bread', 1], ['water', 1], ['poetry', 1]);
  assert.deepEqual(addToPack(p, 'bust', guard), { kept: true, full: true, dropped: { id: 'poetry', n: 1 } });
  assert.deepEqual(p, pack(5, ['scrapm', 1], ['sketch', 1], ['bread', 1], ['water', 1], ['bust', 1]));
});

test('the loadout protects only food and drink', () => {
  const p = pack(1, ['scrapm', 1]);
  assert.deepEqual(addToPack(p, 'poetry', guardWith({ loadoutIds: ['scrapm'] })).dropped, { id: 'scrapm', n: 1 });
});

test('everything protected: the find is left', () => {
  const p = pack(1, ['scrapm', 1]);
  assert.deepEqual(addToPack(p, 'bust', guardWith({ types: ['mat'] })), left);
  assert.deepEqual(p, pack(1, ['scrapm', 1]));
});

test('taking uses the smallest stack first and removes emptied stacks', () => {
  const p = pack(3, ['beans', 5], ['scrapm', 1], ['beans', 2]);
  assert.equal(takeFromPack(p, 'beans'), 1);
  assert.deepEqual(p, pack(3, ['beans', 5], ['scrapm', 1], ['beans', 1]));
  assert.equal(takeFromPack(p, 'beans', 3), 3);
  assert.deepEqual(p, pack(3, ['beans', 3], ['scrapm', 1]));
});

test('taking returns how many were actually there', () => {
  const p = pack(1, ['beans', 2]);
  assert.equal(takeFromPack(p, 'beans', 4), 2);
  assert.equal(takeFromPack(p, 'beans'), 0);
  assert.deepEqual(p, pack(1));
});

test('pack value counts every item in every stack', () => {
  assert.equal(packValue(pack(2)), 0);
  assert.equal(packValue(pack(2, ['scrapm', 10], ['poetry', 2])), 60);
});
