import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaOf, canPlace, cellsOf, freeSquares, isFull, isValid, place } from '../../src/sim/grid.js';
import { SHAPES } from '../../src/data/shapes.js';
import { int, pick } from '../../src/sim/rng.js';

// Something of each size, whatever the real sizes are.
const idOf = (w, h) => Object.keys(SHAPES).find((id) => SHAPES[id][0] === w && SHAPES[id][1] === h);
const DOT = idOf(1, 1);
const TALL = idOf(1, 2);
const FLAT = idOf(2, 1);
const SQUARE = idOf(2, 2);
const PANEL = idOf(2, 3);
const RIFLE = idOf(4, 2);
const SNIPER = idOf(5, 2);
// One id per size, so that every size is as likely as any other.
const SAMPLES = [DOT, TALL, FLAT, SQUARE, PANEL, idOf(3, 2), RIFLE, SNIPER];

const bagOf = (w, h, ...stacks) => ({ w, h, stacks: stacks.map(([id, x, y, turned]) => ({ id, n: 1, x, y, ...(turned && { turned }) })) });
const spotOf = ({ x, y, turned }) => [x, y, turned];

/** Tries every spot for every item in turn, with nothing clever about it but refusing too large an area. */
function exhaustivelyFits(w, h, ids) {
  if (ids.reduce((sum, id) => sum + areaOf(id), 0) > w * h) return false;
  const taken = new Set();
  const fits = ([id, ...rest]) => {
    if (!id) return true;
    const [iw, ih] = SHAPES[id];
    for (const [sw, sh] of [[iw, ih], [ih, iw]]) {
      for (let y = 0; y + sh <= h; y++) {
        for (let x = 0; x + sw <= w; x++) {
          const cells = [];
          for (let i = 0; i < sw * sh; i++) cells.push((y + Math.floor(i / sw)) * w + x + (i % sw));
          if (cells.some((cell) => taken.has(cell))) continue;
          for (const cell of cells) taken.add(cell);
          if (fits(rest)) return true;
          for (const cell of cells) taken.delete(cell);
        }
      }
    }
    return false;
  };
  return fits([...ids].sort((a, b) => areaOf(b) - areaOf(a)));
}

/** A bag filled by placing random things until several in a row are refused. */
function randomBag(random, w, h, ids = SAMPLES) {
  const bag = { w, h, stacks: [] };
  for (let refused = 0; refused < 3;) if (!place(bag, { id: pick(random, ids), n: 1 })) refused += 1;
  return bag;
}

test('area, free squares and cells follow size and turning', () => {
  assert.equal(areaOf(PANEL), 6);
  assert.equal(freeSquares(bagOf(4, 4, [PANEL, 0, 0], [DOT, 3, 3])), 9);
  assert.deepEqual(cellsOf({ id: TALL, x: 1, y: 2 }), [[1, 2], [1, 3]]);
  assert.deepEqual(cellsOf({ id: TALL, x: 1, y: 2, turned: true }), [[1, 2], [2, 2]]);
});

test('a stack takes the space of one item, whatever its count', () => {
  const bag = bagOf(2, 2, [DOT, 0, 0]);
  bag.stacks[0].n = 5;
  assert.equal(freeSquares(bag), 3);
});

test('a bag is valid when everything is inside, on whole squares and apart', () => {
  assert.ok(isValid(bagOf(4, 2)));
  assert.ok(isValid(bagOf(4, 2, [SQUARE, 0, 0], [SQUARE, 2, 0])));
  assert.ok(!isValid(bagOf(4, 2, [SQUARE, 0, 0], [SQUARE, 1, 0])), 'overlapping');
  assert.ok(!isValid(bagOf(4, 2, [SQUARE, 3, 0])), 'over the right edge');
  assert.ok(!isValid(bagOf(4, 2, [SQUARE, 0, 1])), 'over the bottom edge');
  assert.ok(!isValid(bagOf(4, 2, [DOT, -1, 0])), 'over the left edge');
  assert.ok(!isValid(bagOf(4, 2, [DOT, 0, -1])), 'over the top edge');
  assert.ok(!isValid(bagOf(4, 2, [DOT, 0.5, 0])), 'between squares');
  assert.ok(!isValid(bagOf(4, 2, [DOT])), 'without a spot');
  assert.ok(isValid(bagOf(2, 1, [TALL, 0, 0, true])));
  assert.ok(!isValid(bagOf(2, 1, [TALL, 0, 0])), 'only fits turned');
});

test('place takes the first free spot, upright before turned', () => {
  const bag = bagOf(3, 3, [DOT, 0, 0], [DOT, 2, 1]);
  const stack = { id: TALL, n: 1 };
  assert.ok(place(bag, stack));
  assert.deepEqual(stack, { id: TALL, n: 1, x: 1, y: 0 });

  // Turned would fit in the top row, but there is an upright spot further down.
  const lower = bagOf(3, 3, [DOT, 0, 1], [DOT, 1, 1], [DOT, 2, 0]);
  assert.ok(place(lower, { id: TALL, n: 1 }));
  assert.deepEqual(spotOf(lower.stacks.at(-1)), [2, 1, undefined]);
});

test('place turns an item that only fits sideways', () => {
  const bag = bagOf(4, 1, [DOT, 0, 0]);
  assert.ok(place(bag, { id: TALL, n: 1 }));
  assert.deepEqual(spotOf(bag.stacks[1]), [1, 0, true]);
});

test('an old spot on the stack being placed is forgotten', () => {
  const stack = { id: TALL, n: 1, x: 3, y: 3, turned: true };
  assert.ok(place(bagOf(2, 2), stack));
  assert.deepEqual(stack, { id: TALL, n: 1, x: 0, y: 0 });
});

test('nothing moves when there is already a spot', () => {
  const bag = bagOf(4, 4, [DOT, 3, 3], [TALL, 2, 1, true]);
  const before = structuredClone(bag.stacks);
  assert.ok(place(bag, { id: SQUARE, n: 1 }));
  assert.deepEqual(bag.stacks.slice(0, 2), before);
});

test('place rearranges when the free space is split up', () => {
  const bag = bagOf(4, 2, [DOT, 1, 0], [DOT, 2, 1]);
  assert.ok(place(bag, { id: SQUARE, n: 1 }));
  assert.equal(bag.stacks.length, 3);
  assert.ok(isValid(bag));
});

test('rearranging keeps the same stacks, their order and all their other fields', () => {
  const bag = bagOf(4, 2, [TALL, 1, 0], [DOT, 3, 0]);
  Object.assign(bag.stacks[0], { n: 2, rounds: [30, 7] });
  bag.stacks[1].seen = true;
  const [magazines, dot] = bag.stacks;
  const rounds = magazines.rounds;
  const find = { id: SQUARE, n: 1, isNew: true };
  assert.ok(place(bag, find));
  assert.deepEqual(bag.stacks.map((stack) => stack.id), [TALL, DOT, SQUARE]);
  assert.ok(bag.stacks[0] === magazines && bag.stacks[1] === dot && bag.stacks[2] === find);
  assert.ok(magazines.rounds === rounds);
  assert.deepEqual([magazines.n, magazines.rounds, dot.seen, find.isNew], [2, [30, 7], true, true]);
});

test('turned is only there when true', () => {
  const random = { rng: 5 };
  for (let i = 0; i < 200; i++) {
    for (const stack of randomBag(random, 5, 5).stacks) assert.ok(!('turned' in stack) || stack.turned === true);
  }
});

test('a failed place changes nothing', () => {
  const bag = bagOf(4, 2, [SQUARE, 1, 0], [DOT, 0, 0]);
  const stack = { id: SQUARE, n: 1, x: 9, y: 9, turned: true };
  const before = structuredClone({ bag, stack });
  assert.equal(place(bag, stack), false);
  assert.deepEqual({ bag, stack }, before);
});

test('something larger than the bag never fits, even in an empty one', () => {
  assert.equal(place(bagOf(4, 2), { id: SNIPER, n: 1 }), false);
  assert.ok(!canPlace(bagOf(4, 4), [SNIPER]));
  assert.ok(canPlace(bagOf(2, 5), [SNIPER]), 'turned');
});

test('the same bag and stack give the same result, whatever the order of their fields', () => {
  const random = { rng: 11 };
  const reversed = (stack) => Object.fromEntries(Object.entries(stack).reverse());
  let moved = 0;
  for (let i = 0; i < 300; i++) {
    const bag = randomBag(random, 5, 4);
    bag.stacks.splice(int(random, 0, bag.stacks.length - 1), 1);
    bag.stacks.splice(int(random, 0, bag.stacks.length - 1), 1);
    const find = { id: pick(random, SAMPLES), n: 1 };
    const twin = { stacks: bag.stacks.map(reversed), h: bag.h, w: bag.w };
    const before = structuredClone(bag.stacks);
    assert.equal(place(bag, find), place(twin, reversed(find)));
    assert.deepEqual(twin, bag);
    if (JSON.stringify(bag.stacks.slice(0, before.length)) !== JSON.stringify(before)) moved += 1;
  }
  assert.ok(moved > 10, `only ${moved} bags were rearranged`);
});

test('canPlace asks for all of them together and changes nothing', () => {
  const bag = bagOf(4, 2, [DOT, 1, 0], [DOT, 2, 1]);
  const before = structuredClone(bag);
  assert.ok(canPlace(bag, []));
  assert.ok(canPlace(bag, [SQUARE]));
  assert.ok(canPlace(bag, [SQUARE, TALL]));
  assert.ok(canPlace(bag, [SQUARE, DOT, DOT]));
  assert.ok(!canPlace(bag, [SQUARE, TALL, DOT]));
  assert.ok(!canPlace(bag, [SQUARE, SQUARE]));
  assert.deepEqual(bag, before);
});

test('isFull is false while a rearranged bag has room for a 1x2', () => {
  // Two free squares in opposite corners.
  const split = bagOf(3, 2, [DOT, 1, 0], [DOT, 2, 0], [DOT, 0, 1], [DOT, 1, 1]);
  const before = structuredClone(split);
  assert.equal(isFull(split), false);
  assert.deepEqual(split, before);
  assert.equal(isFull(bagOf(2, 1)), false);
  assert.equal(isFull(bagOf(1, 2)), false);
});

test('isFull is true with only one square left, and not when two can meet', () => {
  assert.equal(isFull(bagOf(2, 2, [TALL, 0, 0], [DOT, 1, 0])), true);
  // Two 2x3s fill a 5x3 but for one column, which the 1x1 shares with two free squares: they can meet.
  assert.equal(isFull(bagOf(5, 3, [PANEL, 0, 0], [PANEL, 2, 0], [DOT, 4, 1])), false);
  // Four 1x2s around the middle of a 3x3 leave one square, wherever they go.
  assert.equal(isFull(bagOf(3, 3, [FLAT, 0, 0], [TALL, 2, 0], [FLAT, 1, 2], [TALL, 0, 1])), true);
});

test('random packing: always valid, and never refuses what an exhaustive search can fit', () => {
  const random = { rng: 2024 };
  const seen = { kept: 0, refused: 0, moved: 0, full: 0 };
  for (let i = 0; i < 2000; i++) {
    const bag = { w: int(random, 1, 4), h: int(random, 1, 4), stacks: [] };
    const ids = () => bag.stacks.map((stack) => stack.id);
    const name = () => `bag ${i}, ${bag.w}x${bag.h}: ${ids()}`;
    for (let tries = int(random, 1, 8); tries > 0; tries--) {
      const before = structuredClone(bag);
      const id = pick(random, SAMPLES);
      const kept = place(bag, { id, n: 1 });
      assert.equal(kept, exhaustivelyFits(bag.w, bag.h, [...before.stacks.map((stack) => stack.id), id]), `${name()} and ${id}`);
      assert.ok(isValid(bag), name());
      if (!kept) assert.deepEqual(bag, before);
      else if (before.stacks.some((stack, s) => cellsOf(stack).join() !== cellsOf(bag.stacks[s]).join())) seen.moved += 1;
      seen[kept ? 'kept' : 'refused'] += 1;
    }
    const pair = [pick(random, SAMPLES), pick(random, SAMPLES)];
    assert.equal(canPlace(bag, pair), exhaustivelyFits(bag.w, bag.h, [...ids(), ...pair]), `${name()} and ${pair}`);
    assert.equal(isFull(bag), !exhaustivelyFits(bag.w, bag.h, [...ids(), TALL]), `${name()} full`);
    if (isFull(bag)) seen.full += 1;
  }
  for (const [what, times] of Object.entries(seen)) assert.ok(times > 50, `${what} only ${times} times`);
});

test('a large bag cut into pieces with nothing to spare always goes back together', () => {
  const random = { rng: 77 };
  const sizes = SAMPLES.map((id) => [id, ...SHAPES[id]]);
  // Cuts a rectangle in two until each piece is the size of something.
  const cut = (w, h) => {
    const match = sizes.find(([, sw, sh]) => (sw === w && sh === h) || (sw === h && sh === w));
    if (match && (w * h === 1 || int(random, 0, 3))) return [match[0]];
    const across = h === 1 || (w > 1 && int(random, 0, 1));
    const at = int(random, 1, (across ? w : h) - 1);
    return across ? [...cut(at, h), ...cut(w - at, h)] : [...cut(w, at), ...cut(w, h - at)];
  };
  for (let i = 0; i < 1000; i++) {
    const [w, h] = pick(random, [[4, 5], [5, 5], [6, 6]]);
    const pieces = cut(w, h);
    const bag = { w, h, stacks: [] };
    assert.ok(canPlace(bag, pieces), `${w}x${h}: ${pieces}`);
    for (const id of pieces) assert.ok(place(bag, { id, n: 1 }), `${w}x${h}: ${id} of ${pieces}`);
    assert.ok(isValid(bag) && freeSquares(bag) === 0, `${w}x${h}: ${pieces}`);
  }
});

test('packing a 6x6 bag stays fast', () => {
  const random = { rng: 606 };
  // The fastest of three goes, so that a pause of the machine is not counted as packing.
  const timed = (makeCall) => Math.min(...[1, 2, 3].map(() => {
    const call = makeCall();
    const start = performance.now();
    call();
    return performance.now() - start;
  }));
  const times = [];
  while (times.length < 2000) {
    const bag = randomBag(random, 6, 6);
    for (let gone = int(random, 0, 3); gone > 0; gone--) bag.stacks.splice(int(random, 0, bag.stacks.length - 1), 1);
    const id = pick(random, SAMPLES);
    times.push(timed(() => {
      const copy = structuredClone(bag);
      return () => place(copy, { id, n: 1 });
    }));
    times.push(timed(() => () => canPlace(bag, [id, TALL])));
    times.push(timed(() => () => isFull(bag)));
  }
  times.sort((a, b) => a - b);
  const p95 = times[Math.floor(times.length * 0.95)];
  assert.ok(p95 < 2, `95% took up to ${p95.toFixed(2)} ms`);
  assert.ok(times.at(-1) < 50, `the slowest took ${times.at(-1).toFixed(2)} ms`);
});
