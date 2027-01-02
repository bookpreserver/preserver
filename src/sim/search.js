// Searching: what lies where in a container, or among what guards dropped, and how long finding out takes.
// Everything is there from the moment it opens, but only counts once it has been identified.

import B from '../data/balance.js';
import { CONTAINERS, DROPS, MAPS } from '../data/maps.js';
import { penalties } from './body.js';
import { place } from './grid.js';
import { rarityOf, valueOf } from './pack.js';
import { isPiece } from './rooms.js';
import { boost } from './skills.js';
import { findsIn } from './world.js';

const { search: SEARCH } = B;

/**
 * Stacks placed in a grid of this size, in the order they are read: row by row, then left to right. If they
 * don't fit, the grid gets more rows, and at the most rows the least valuable stacks are left out, but never pieces.
 */
export function layOut([w, h], stacks) {
  const grid = { w, h, stacks: [] };
  if (stacks.every((stack) => place(grid, stack))) {
    grid.stacks.sort((a, b) => a.y - b.y || a.x - b.x);
    return grid;
  }
  if (h < SEARCH.maxHeight) return layOut([w, h + 1], stacks);
  const least = stacks.filter((stack) => !isPiece(stack)).reduce((a, b) => (valueOf(b) < valueOf(a) ? b : a));
  return layOut([w, h], stacks.filter((stack) => stack !== least));
}

/** A search of what was `found` in a container, by its id in `from`, or dropped by a guard `group`. */
export function newSearch({ from, group }, found, size) {
  const unknown = { known: false, fate: null }; // fate: 'kept', 'part' of the stack or 'left', once known
  const { w, h, stacks } = layOut(size, [
    ...found.items.map((item) => ({ ...item, ...unknown })),
    ...found.equipment.map((inst) => ({ id: inst.id, n: 1, inst, ...unknown })),
  ]);
  return { from, group, w, h, stacks, next: stacks.length ? 0 : null }; // next: the index of the one to identify
}

/** Whether there is still something to identify. */
export const isUnderWay = (search) => Boolean(search) && search.next !== null;

const containerOf = ({ containers }, wanted) => containers.find(({ id }) => id === wanted);

/** What is being searched, in a word or two. */
export const titleOf = (run, { from }) => (from === null ? DROPS : CONTAINERS[containerOf(run, from).type]).name;

/** How much longer searching this type takes with the runner's gear, arms and skill. */
function slowdown(state, type) {
  const { run, body } = state;
  return run.stats.search[type] * penalties(body).search * (1 - boost(state, 'loot', 'search'));
}

/** Seconds it takes to open the container the runner is at. */
export function openingTime(state) {
  const { run } = state;
  return SEARCH.open * slowdown(state, containerOf(run, run.target).type);
}

/** Seconds that a full container is likely to take, for someone who does not know what is in it. */
export function searchTime(state, { type, locked, area }) {
  const most = CONTAINERS[type].items[1] + (locked ? findsIn(MAPS[state.run.map].areas[area]) : 0);
  return (SEARCH.open + most * SEARCH.identify[1]) * slowdown(state, type);
}

/** Seconds it takes to identify the next stack. */
export function identifyingTime(state) {
  const { run } = state;
  const { from, stacks, next } = run.search;
  const type = from === null ? 'drops' : containerOf(run, from).type;
  return SEARCH.identify[rarityOf(stacks[next])] * slowdown(state, type);
}
