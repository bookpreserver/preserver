import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS } from '../../src/data/items.js';
import { SHAPES } from '../../src/data/shapes.js';
import { sellPrice } from '../../src/sim/equipment.js';
import { canPlace, isValid, place } from '../../src/sim/grid.js';
import { addToPack, takeFromPack, packValue } from '../../src/sim/pack.js';
import { int, pick } from '../../src/sim/rng.js';

const none = { keep: { ids: [], types: [] }, loadoutIds: [] };
const guardWith = ({ ids = [], types = [], loadoutIds = [] }) => ({ keep: { ids, types }, loadoutIds });
let uid = 1;
const inst = (id, rarity = 0) => ({ uid: uid++, id, rarity, perks: [], bonus: null, kit: false });
const stackOf = (id, n = 1) => ({ id, n });
const found = (id, rarity) => ({ id, n: 1, inst: inst(id, rarity) });

/** A pack with these stacks in it: [id, n], or what `found` makes. */
function pack(w, h, ...stacks) {
  const bag = { w, h, stacks: [] };
  for (const stack of stacks) assert.ok(place(bag, Array.isArray(stack) ? stackOf(...stack) : { ...stack }), 'the test pack is too small');
  return bag;
}
const contents = ({ stacks }) => stacks.map(({ id, n }) => [id, n]);
const without = ({ x, y, turned, ...stack }) => stack;

/** Adds to a pack, checks the squares, and returns the result with what was dropped as [id, n]. */
function add(bag, stack, guard = none) {
  const { dropped, ...rest } = addToPack(bag, stack, guard);
  assert.ok(isValid(bag));
  return { ...rest, dropped: contents({ stacks: dropped }) };
}

test('stacks up to the limit, then opens a new one', () => {
  const p = pack(2, 1);
  for (let i = 0; i < 6; i++) assert.deepEqual(add(p, stackOf('beans')), { kept: 1, left: 0, dropped: [] });
  assert.deepEqual(contents(p), [['beans', 5], ['beans', 1]]);
});

test('several at once fill open stacks first, then new ones, and the rest is left', () => {
  const p = pack(2, 1, ['beans', 3], ['wire', 10]);
  assert.deepEqual(add(p, stackOf('beans', 9), guardWith({ types: ['mat'] })), { kept: 2, left: 7, dropped: [] });
  assert.deepEqual(contents(p), [['beans', 5], ['wire', 10]]);

  const wide = pack(4, 1, ['beans', 3], ['beans', 4]);
  assert.deepEqual(add(wide, stackOf('beans', 9)), { kept: 9, left: 0, dropped: [] });
  assert.deepEqual(contents(wide), [['beans', 5], ['beans', 5], ['beans', 5], ['beans', 1]]);
});

test('a stack with room accepts an item even when the pack is full', () => {
  const p = pack(1, 1, ['beans', 4]);
  assert.deepEqual(add(p, stackOf('beans')), { kept: 1, left: 0, dropped: [] });
  assert.deepEqual(contents(p), [['beans', 5]]);
});

test('guns never merge, and the stack passed in is not changed', () => {
  const p = pack(4, 2);
  const [one, two] = [found('pistol'), found('pistol')];
  const before = structuredClone(one);
  add(p, one);
  add(p, two);
  assert.deepEqual(p.stacks.map(without), [one, two]);
  assert.deepEqual(one, before);
});

test('things are rearranged before anything is dropped', () => {
  // Two singles in opposite corners leave no 2x2 as they lie.
  const p = { w: 3, h: 2, stacks: [{ id: 'beans', n: 1, x: 0, y: 0 }, { id: 'honey', n: 1, x: 2, y: 1 }] };
  assert.deepEqual(add(p, stackOf('bust')), { kept: 1, left: 0, dropped: [] });
  assert.equal(p.stacks.length, 3);
});

test('swapping drops the fewest, least rare, least valuable stacks', () => {
  // A 2x2 Rare bust. The fewest: one Uncommon sack goes, not four Common singles that are worth less.
  const fewest = pack(4, 2, ['rice', 1], ['beans', 1], ['bread', 1], ['cloth', 1], ['coin', 1]);
  assert.deepEqual(add(fewest, stackOf('bust')).dropped, [['rice', 1]]);

  // Then the least rare: a Common stack worth $30 goes before an Uncommon one worth less.
  assert.deepEqual([ITEMS.wire.rarity, ITEMS.coffee.rarity], [0, 1]);
  assert.deepEqual(add(pack(2, 1, ['coffee', 1], ['wire', 10]), stackOf('honey')).dropped, [['wire', 10]]);

  // Then the least valuable, by the whole stack.
  assert.deepEqual(add(pack(2, 1, ['wire', 10], ['beans', 1]), stackOf('honey')).dropped, [['beans', 1]]);
  // And the earliest if even that is the same.
  assert.deepEqual(add(pack(2, 1, ['cloth', 1], ['beans', 1]), stackOf('honey')).dropped, [['cloth', 1]]);
});

test('a found gun goes by its own rarity and its sell price', () => {
  const [common, rare] = [found('smg', 0), found('smg', 2)];
  assert.deepEqual(add(pack(3, 2, common), stackOf('bust')), { kept: 1, left: 0, dropped: [['smg', 1]] });
  assert.deepEqual(add(pack(3, 2, rare), stackOf('bust')), { kept: 0, left: 1, dropped: [] });
  assert.deepEqual(add(pack(3, 2, common), rare).dropped, [['smg', 1]]);
  const p = pack(4, 4, ...[found('burst', 0), found('pump', 0)]);
  assert.ok(sellPrice(p.stacks[1].inst) < sellPrice(p.stacks[0].inst));
  assert.deepEqual(add(p, found('arifle', 1)).dropped, [['pump', 1]]);
});

test('nothing as rare as the find is ever dropped, and protected stacks never are', () => {
  const equal = pack(1, 1, ['wire', 1]);
  assert.deepEqual(add(equal, stackOf('beans')), { kept: 0, left: 1, dropped: [] });
  assert.deepEqual(contents(equal), [['wire', 1]]);

  // Dropping the Common one alone would not make room, so nothing is dropped.
  const mixed = pack(2, 1, ['wire', 1], ['coffee', 1]);
  assert.deepEqual(add(mixed, stackOf('chems')), { kept: 0, left: 1, dropped: [] });
  assert.deepEqual(contents(mixed), [['wire', 1], ['coffee', 1]]);

  const guard = guardWith({ ids: ['wire'], types: ['seed'], loadoutIds: ['bread', 'beans'] });
  const p = pack(5, 1, ['wire', 1], ['spud', 1], ['bread', 1], ['beans', 1], ['coin', 1]);
  assert.deepEqual(add(p, stackOf('honey'), guard).dropped, [['coin', 1]]);
  assert.deepEqual(add(p, stackOf('honey'), guard), { kept: 1, left: 0, dropped: [] }, 'onto the first');
  assert.deepEqual(add(pack(2, 1, ['bread', 1], ['beans', 1]), stackOf('honey'), guard), { kept: 0, left: 1, dropped: [] });
});

test('the loadout protects only food and drink, and the keep list no guns or gear', () => {
  assert.deepEqual(add(pack(1, 1, ['wire', 1]), stackOf('honey'), guardWith({ loadoutIds: ['wire'] })).dropped, [['wire', 1]]);
  assert.deepEqual(add(pack(2, 1, found('pistol')), stackOf('honey'), guardWith({ types: Object.values(ITEMS).map(({ type }) => type) })).dropped, [['pistol', 1]]);
});

test('a find larger than the whole pack stays behind', () => {
  const p = pack(4, 2, ['beans', 1]);
  assert.deepEqual(add(p, found('sniper', 3)), { kept: 0, left: 1, dropped: [] });
  assert.deepEqual(contents(p), [['beans', 1]]);
});

test('every swap is the best there is, checked against all of them', () => {
  const src = { rng: 11 };
  const ids = Object.keys(SHAPES).filter((id) => ITEMS[id] && !['ammo', 'mag', 'med'].includes(ITEMS[id].type));
  const guns = ['pistol', 'smg', 'arifle', 'sniper', 'armor1', 'boots1'];
  const random = () => (int(src, 0, 3) ? stackOf(pick(src, ids)) : found(pick(src, guns), int(src, 0, 3)));
  const rarity = ({ id, inst: gun }) => gun?.rarity ?? ITEMS[id].rarity;
  const worth = ({ id, n, inst: gun }) => (gun ? sellPrice(gun) : ITEMS[id].value * n);
  const guard = guardWith({ types: ['book'] });
  const costOf = (stacks) => [stacks.length, Math.max(...stacks.map(rarity)), stacks.reduce((sum, stack) => sum + worth(stack), 0)];
  const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  let swaps = 0;
  let refusals = 0;
  for (let round = 0; round < 400; round++) {
    const p = pack(int(src, 3, 4), int(src, 3, 4));
    for (let i = 0; i < 40; i++) place(p, random());
    const find = random();
    if (p.stacks.some((stack) => stack.id === find.id) || canPlace(p, [find.id])) continue;
    const allowed = p.stacks.filter((stack) => rarity(stack) < rarity(find) && ITEMS[stack.id]?.type !== 'book');
    let best = null;
    for (let set = 1; set < 2 ** allowed.length; set++) {
      const out = allowed.filter((_, i) => set & (1 << i));
      const cost = costOf(out);
      if (best && compare(cost, best) >= 0) continue;
      if (canPlace({ ...p, stacks: p.stacks.filter((stack) => !out.includes(stack)) }, [find.id])) best = cost;
    }
    const before = [...p.stacks];
    const { kept, dropped } = addToPack(p, find, guard);
    assert.ok(isValid(p));
    assert.equal(kept, best ? 1 : 0);
    assert.deepEqual(dropped.length ? costOf(dropped) : null, best);
    assert.equal(p.stacks.length + dropped.length, before.length + kept);
    if (best) swaps += 1;
    else refusals += 1;
  }
  assert.ok(swaps > 100 && refusals > 50, `${swaps} swaps, ${refusals} refusals`);
});

test('taking uses the smallest stack first and removes emptied stacks', () => {
  const p = pack(3, 1, ['beans', 5], ['wire', 1], ['beans', 2]);
  assert.equal(takeFromPack(p, 'beans'), 1);
  assert.deepEqual(contents(p), [['beans', 5], ['wire', 1], ['beans', 1]]);
  assert.equal(takeFromPack(p, 'beans', 3), 3);
  assert.deepEqual(contents(p), [['beans', 3], ['wire', 1]]);
});

test('taking returns how many were actually there', () => {
  const p = pack(1, 1, ['beans', 2]);
  assert.equal(takeFromPack(p, 'beans', 4), 2);
  assert.equal(takeFromPack(p, 'beans'), 0);
  assert.deepEqual(contents(p), []);
});

test('pack value counts every item in every stack, and guns at their sell price', () => {
  assert.equal(packValue(pack(2, 1)), 0);
  assert.equal(packValue(pack(3, 1, ['wire', 10], ['poetry', 2])), 10 + 40);
  assert.equal(packValue(pack(4, 2, ['wire', 10], found('smg', 0))), 10 + 40);
});
