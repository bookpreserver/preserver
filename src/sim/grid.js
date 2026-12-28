// Grids of squares: what fits in a bag { w, h, stacks }, and where. Each stack has `x`, `y` and, if it lies
// on its side, `turned`. Taken squares are kept as one number per row, a bit per square.

import B from '../data/balance.js';
import { shapeOf } from '../data/shapes.js';

/** How many squares an item takes. A stack takes the space of one item. */
export function areaOf(id) {
  const [w, h] = shapeOf(id);
  return w * h;
}

const turnedShape = ([w, h]) => [h, w];

/** The [width, height] a stack takes as it lies. */
export const placedShape = ({ id, turned }) => (turned ? turnedShape(shapeOf(id)) : shapeOf(id));

/** How many squares of the bag are not taken. */
export const freeSquares = ({ w, h, stacks }) => stacks.reduce((free, { id }) => free - areaOf(id), w * h);

/** The squares a placed stack takes, as [x, y]. */
export function cellsOf(stack) {
  const [w, h] = placedShape(stack);
  return Array.from({ length: w * h }, (_, i) => [stack.x + (i % w), stack.y + Math.floor(i / w)]);
}

const bits = (x, w) => ((1 << w) - 1) << x;

function isFree(rows, x, y, [w, h]) {
  if (y + h > rows.length) return false;
  const mask = bits(x, w);
  for (let row = y; row < y + h; row++) if (rows[row] & mask) return false;
  return true;
}

// Takes free squares, or frees taken ones.
function flip(rows, x, y, [w, h]) {
  const mask = bits(x, w);
  for (let row = y; row < y + h; row++) rows[row] ^= mask;
}

/** Whether everything is on whole squares inside the bag, with nothing overlapping. */
export function isValid({ w, h, stacks }) {
  const rows = new Array(h).fill(0);
  return stacks.every((stack) => {
    const { x, y } = stack;
    const shape = placedShape(stack);
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x + shape[0] > w) return false;
    if (!isFree(rows, x, y, shape)) return false;
    flip(rows, x, y, shape);
    return true;
  });
}

// The first free spot as things lie now: upright anywhere before turned, top row first.
function firstSpot(rows, width, upright) {
  for (const shape of upright[0] === upright[1] ? [upright] : [upright, turnedShape(upright)]) {
    for (let y = 0; y + shape[1] <= rows.length; y++) {
      for (let x = 0; x + shape[0] <= width; x++) if (isFree(rows, x, y, shape)) return { x, y, shape };
    }
  }
  return null;
}

// Spots for the shapes around what is in the bag already, or null if one doesn't fit.
function fitAround({ w, h, stacks }, shapes) {
  const rows = new Array(h).fill(0);
  for (const stack of stacks) flip(rows, stack.x, stack.y, placedShape(stack));
  const spots = [];
  for (const shape of shapes) {
    const spot = firstSpot(rows, w, shape);
    if (!spot) return null;
    flip(rows, spot.x, spot.y, spot.shape);
    spots.push(spot);
  }
  return spots;
}

const kindOf = ([w, h]) => `${Math.min(w, h)}x${Math.max(w, h)}`;

// Shapes grouped by size, whichever way they lie, largest first.
function kindsOf(shapes) {
  const kinds = new Map();
  for (const shape of shapes) {
    const kind = kindOf(shape);
    if (!kinds.has(kind)) {
      const ways = shape[0] === shape[1] ? [shape] : [shape, turnedShape(shape)];
      kinds.set(kind, { ways, area: shape[0] * shape[1], left: 0, spots: [] });
    }
    kinds.get(kind).left += 1;
  }
  return [...kinds.values()].sort((a, b) => b.area - a.area);
}

/**
 * Finds room for every kind in an empty grid. It goes square by square from the top left: each becomes the
 * corner of one of the kinds left, or stays empty while there are squares to spare. That covers every
 * arrangement once, and never swaps like shapes with each other. True if all fit: `rows` is then what they
 * take, and each kind has its spots.
 */
function search(rows, width, kinds, spares) {
  const full = bits(0, width);
  const deadEnds = new Set(); // starts of rows that didn't work: what was taken below, and what was left
  let steps = 0;

  function fillFrom(y, spare) {
    if (kinds.every((kind) => !kind.left)) return true;
    if (y === rows.length || ++steps > B.packSteps) return false;
    if (rows[y] === full) return fillRow(y + 1, spare);
    const x = 31 - Math.clz32(~rows[y] & (rows[y] + 1)); // the first free square
    for (const kind of kinds) {
      for (const shape of kind.left ? kind.ways : []) {
        if (x + shape[0] > width || !isFree(rows, x, y, shape)) continue;
        flip(rows, x, y, shape);
        kind.left -= 1;
        kind.spots.push({ x, y, shape });
        if (fillFrom(y, spare)) return true;
        kind.spots.pop();
        kind.left += 1;
        flip(rows, x, y, shape);
      }
    }
    if (!spare) return false;
    rows[y] |= 1 << x; // passed over, not taken, so it is freed again either way
    const isFilled = fillFrom(y, spare - 1);
    rows[y] ^= 1 << x;
    return isFilled;
  }

  function fillRow(y, spare) {
    const key = `${rows.slice(y)}|${kinds.map((kind) => kind.left)}`;
    if (deadEnds.has(key)) return false;
    if (fillFrom(y, spare)) return true;
    deadEnds.add(key);
    return false;
  }

  return fillRow(0, spares);
}

// Spots for the shapes in an empty grid, or null if they can't all fit.
function arrange(width, height, shapes) {
  // Single squares fit wherever there is room left, so only the rest has to be searched for.
  const isSingle = ([w, h]) => w * h === 1;
  const large = shapes.filter((shape) => !isSingle(shape));
  const kinds = kindsOf(large);
  const spare = large.reduce((free, [w, h]) => free - w * h, width * height);
  if (spare < shapes.length - large.length) return null;
  const rows = new Array(height).fill(0);
  if (!search(rows, width, kinds, spare)) return null;

  const spots = new Map(kinds.map((kind) => [kindOf(kind.ways[0]), kind.spots]));
  return shapes.map((shape) => {
    if (isSingle(shape)) {
      const spot = firstSpot(rows, width, shape);
      flip(rows, spot.x, spot.y, shape);
      return spot;
    }
    // Upright if there is such a spot left.
    const left = spots.get(kindOf(shape));
    const upright = left.findIndex((spot) => spot.shape[0] === shape[0]);
    return left.splice(Math.max(upright, 0), 1)[0];
  });
}

function put(stack, { x, y, shape }) {
  Object.assign(stack, { x, y });
  if (shape[0] === shapeOf(stack.id)[0]) delete stack.turned;
  else stack.turned = true;
}

// Spots for everything in the bag and then the new shapes.
const rearrange = ({ w, h, stacks }, shapes) => arrange(w, h, [...stacks.map(({ id }) => shapeOf(id)), ...shapes]);

/**
 * Puts a stack in the first free spot, upright before turned, top row first. If there is none, the whole bag
 * is rearranged to make one. Returns false, with nothing changed, if it cannot fit. Every stack that is in
 * the bag already must have its spot.
 */
export function place(bag, stack) {
  const shapes = [shapeOf(stack.id)];
  const around = fitAround(bag, shapes);
  const spots = around ?? rearrange(bag, shapes);
  if (!spots) return false;
  const moved = around ? [stack] : [...bag.stacks, stack];
  moved.forEach((each, i) => put(each, spots[i]));
  bag.stacks.push(stack);
  return true;
}

const hasRoom = (bag, shapes) => Boolean(fitAround(bag, shapes) ?? rearrange(bag, shapes));

/** Whether new items with these ids would all fit together. */
export const canPlace = (bag, ids) => hasRoom(bag, ids.map(shapeOf));

/** Whether no 1x2 space is left in either direction, even after rearranging. */
export const isFull = (bag) => !hasRoom(bag, [[1, 2]]);

/** A bag of this size with these stacks put in, in this order. They have to fit. */
export function bagWith([w, h], stacks) {
  const bag = { w, h, stacks: [] };
  for (const stack of stacks) if (!place(bag, stack)) throw new Error(`No room for ${stack.id}`);
  return bag;
}

/** Every way to take `count` things out of groups of these sizes, as how many to take from each. */
function waysToTake([size, ...sizes], count) {
  if (size === undefined) return count ? [] : [[]];
  return Array.from({ length: Math.min(size, count) + 1 }, (_, n) => n)
    .flatMap((n) => waysToTake(sizes, count - n).map((rest) => [n, ...rest]));
}

/**
 * What to take out so that a new item fits: as few stacks as possible, then those with the lowest highest
 * `rank`, then with the lowest total `value`. Candidates are { stack, rank, value }. Null if nothing helps.
 */
export function leastToDrop(bag, id, candidates) {
  const fitsWithout = (out) => canPlace({ ...bag, stacks: bag.stacks.filter((stack) => !out.has(stack)) }, [id]);
  if (!candidates.length || !fitsWithout(new Set(candidates.map(({ stack }) => stack)))) return null;

  // Whether it fits depends only on how many of each size go, so of each size the cheapest go first.
  const cheapestFirst = [...candidates].sort((a, b) => a.value - b.value);
  const sizeOf = ({ stack }) => kindOf(shapeOf(stack.id));
  const bySize = [...new Set(cheapestFirst.map(sizeOf))].map((size) => cheapestFirst.filter((each) => sizeOf(each) === size));
  const ranks = [...new Set(candidates.map(({ rank }) => rank))].sort((a, b) => a - b);
  const needed = areaOf(id) - freeSquares(bag);
  const failed = new Set();
  for (let count = 1; ; count++) {
    for (const highest of ranks) {
      const sizes = bySize.map((list) => list.filter(({ rank }) => rank <= highest));
      const ways = waysToTake(sizes.map((list) => list.length), count).filter((way) => !failed.has(String(way))).map((way) => {
        const out = sizes.flatMap((list, i) => list.slice(0, way[i]));
        const sum = (of) => out.reduce((total, each) => total + of(each), 0);
        return { way, out: out.map(({ stack }) => stack), value: sum(({ value }) => value), area: sum(({ stack }) => areaOf(stack.id)) };
      });
      for (const { way, out, area } of ways.sort((a, b) => a.value - b.value)) {
        if (area >= needed && fitsWithout(new Set(out))) return out;
        failed.add(String(way));
      }
    }
  }
}
