// The way out: round every guard group that would notice the runner, if there is a way round, and always round inner rooms.

import B from '../data/balance.js';
import { MAPS } from '../data/maps.js';
import { spotAt } from './patrol.js';
import { isOutside } from './rooms.js';

const { notice: NOTICE, wayOut: WAY } = B.run;
const { corner: CORNER } = B.doors;
const CORNERS = 8; // points round a group where the way can turn
const EPSILON = 1e-6;

const distance = ([ax, ay], [bx, by]) => Math.hypot(bx - ax, by - ay);
const spot = ({ x, y }) => [x, y];

/** Whether the runner stands at the exit and is about to be out. */
export const isAtExit = ({ map, target, pos }) => target === 'exit' && distance(pos, MAPS[map].exit) <= EPSILON;

/** The groups that can still notice the runner. Those in an inner room are behind its walls. */
export const watching = ({ groups, skipped }) => groups.filter((group) => isOutside(group) && !group.done && !skipped[group.area]);

/** Whether the straight line from a to b comes within `margin` of the group's reach. Walking away from it never does. */
function meets([ax, ay], [bx, by], { x, y }, margin) {
  const [dx, dy] = [bx - ax, by - ay];
  const along = (x - ax) * dx + (y - ay) * dy;
  if (along <= 0) return false;
  const share = Math.min(1, along / (dx * dx + dy * dy));
  return Math.hypot(ax + dx * share - x, ay + dy * share - y) < NOTICE + margin - EPSILON;
}

const legsOf = (from, points) => points.map((to, i) => [i ? points[i - 1] : from, to]);

/** The groups that a way comes too close to. */
export const metOn = (from, points, groups, margin = WAY.margin) => (
  groups.filter((group) => legsOf(from, points).some(([a, b]) => meets(a, b, group, margin)))
);

const isInside = ([x, y], [left, top, width, height]) => x > left && y > top && x < left + width && y < top + height;

/** Whether the straight line from a to b goes through a rectangle. Along its edge does not count. */
function crosses(a, b, [left, top, width, height]) {
  let [since, until] = [0, 1]; // the part of the line that is between the edges, both ways
  for (const [i, low, high] of [[0, left + EPSILON, left + width - EPSILON], [1, top + EPSILON, top + height - EPSILON]]) {
    const change = b[i] - a[i];
    if (!change && (a[i] <= low || a[i] >= high)) return false;
    if (!change) continue;
    const ends = [(low - a[i]) / change, (high - a[i]) / change];
    since = Math.max(since, Math.min(...ends));
    until = Math.min(until, Math.max(...ends));
  }
  return since < until;
}

/** The walls that a way goes through. */
const crossedOn = (from, points, walls) => walls.filter((wall) => legsOf(from, points).some(([a, b]) => crosses(a, b, wall)));

/** Points just off the corners of a room, on the ground. */
const cornersOf = ([left, top, width, height], { ground }) => [left - CORNER, left + width + CORNER]
  .flatMap((x) => [[x, top - CORNER], [x, top + height + CORNER]]).filter((point) => isInside(point, ground));

/** Points just outside a group's reach, on the ground. */
function pointsRound({ x, y }, { ground: [left, top, width, height] }, margin) {
  const far = (NOTICE + margin) / Math.cos(Math.PI / CORNERS) + 0.1;
  return Array.from({ length: CORNERS }, (_, i) => {
    const angle = ((2 * i + 1) * Math.PI) / CORNERS;
    return [x + Math.cos(angle) * far, y + Math.sin(angle) * far];
  }).filter(([px, py]) => px >= left && py >= top && px <= left + width && py <= top + height);
}

/** The cheapest way over these points that goes through no wall, where meeting a group costs far more than any walk. */
function cheapest(from, to, between, { groups, walls, costOf, margin }) {
  const nodes = [from, ...between, to].map((at) => ({ at, cost: Infinity, before: null, done: false }));
  nodes[0].cost = 0;
  for (;;) {
    const node = nodes.reduce((best, other) => (!other.done && other.cost < (best?.cost ?? Infinity) ? other : best), null);
    node.done = true;
    if (node === nodes.at(-1)) break;
    for (const other of nodes) {
      const cost = node.cost + distance(node.at, other.at);
      if (other.done || cost >= other.cost || crossedOn(node.at, [other.at], walls).length) continue;
      const whole = groups.reduce((sum, group) => (sum < other.cost && meets(node.at, other.at, group, margin) ? sum + costOf(group) : sum), cost);
      if (whole < other.cost) Object.assign(other, { cost: whole, before: node });
    }
  }
  const points = [];
  for (let node = nodes.at(-1); node.before; node = node.before) points.unshift(node.at);
  return points;
}

/**
 * A way from one point to another past these groups: { points, meets, round }. `points` ends at `to`, `meets`
 * counts the groups it cannot avoid, and `round` is the id of the first group it goes round, or null. The
 * usual way, across first and then down, is taken if it is free, or else down first. `dangerOf(group)`
 * decides which group to pass if there is no way round them all. Where there is room for it, the way keeps
 * more distance than it needs to stay free, so that a group on the move does not make the runner turn back. It never
 * goes through `walls`, a list of rectangles, but for one that it starts or ends in.
 */
export function findWay(mapId, from, to, groups, dangerOf, walls = []) {
  const closed = walls.filter((wall) => !isInside(from, wall) && !isInside(to, wall));
  const wide = findWayAt(WAY.margin + WAY.spare, mapId, from, to, groups, dangerOf, closed);
  return wide.meets ? findWayAt(WAY.margin, mapId, from, to, groups, dangerOf, closed) : wide;
}

function findWayAt(margin, mapId, from, to, groups, dangerOf, walls) {
  const meetsOn = (points) => metOn(from, points, groups, margin);
  const isOpen = (points) => !crossedOn(from, points, walls).length;
  const straight = [[to[0], from[1]], [from[0], to[1]]].map((corner) => (
    [from, to].some((end) => distance(corner, end) <= EPSILON) ? [to] : [corner, to]
  ));
  const inWay = meetsOn(straight[0]);
  if (!inWay.length && isOpen(straight[0])) return { points: straight[0], meets: 0, round: null };
  const firstOf = (list) => list.toSorted((a, b) => distance(from, spot(a)) - distance(from, spot(b)))[0]?.id ?? null;
  if (!meetsOn(straight[1]).length && isOpen(straight[1])) return { points: straight[1], meets: 0, round: firstOf(inWay) };

  const costs = new Map();
  const costOf = (group) => {
    if (!costs.has(group.id)) costs.set(group.id, WAY.meeting * (1 + dangerOf(group)));
    return costs.get(group.id);
  };
  // Only the groups and walls that turn out to be in the way matter, so the search starts with few points.
  const near = new Set([...inWay, ...meetsOn(straight[1])]);
  const nearWalls = new Set();
  for (;;) {
    const map = MAPS[mapId];
    const between = [...[...near].flatMap((group) => pointsRound(group, map, margin)), ...[...nearWalls].flatMap((wall) => cornersOf(wall, map))];
    const points = cheapest(from, to, between, { groups, walls: [...nearWalls], costOf, margin });
    const crossed = crossedOn(from, points, walls);
    const met = meetsOn(points);
    const more = met.filter((group) => !near.has(group));
    if (!more.length && !crossed.length) return { points, meets: met.length, round: firstOf(inWay.filter((group) => !met.includes(group))) };
    for (const group of more) near.add(group);
    for (const wall of crossed) nearWalls.add(wall);
  }
}

/** Whether no group comes near a place between two run times. */
export const isQuiet = (run, place, groups, from, until) => groups.every((group) => {
  if (distance(place, spot(group.post)) >= NOTICE + WAY.alarm + B.patrol.roam) return true;
  for (let t = from; t < until + 1; t += 1) if (distance(place, spot(spotAt(run, group, t))) < NOTICE + WAY.margin) return false;
  return true;
});

/** Whether no group comes near someone who sets off along a way now, at this speed. */
export function staysFree(run, from, points, groups, speed) {
  const left = [...points];
  let at = from;
  for (let t = run.t; left.length; t += 1) {
    if (groups.some((group) => distance(at, spot(spotAt(run, group, t))) < NOTICE + WAY.alarm)) return false;
    at = follow(left, at, speed);
  }
  return true;
}

export const lengthOf = (from, points) => legsOf(from, points).reduce((sum, [a, b]) => sum + distance(a, b), 0);

/** A group that is about to notice the runner, or undefined. */
export const nearOf = (place, groups) => groups.find((group) => distance(place, spot(group)) < NOTICE + WAY.alarm);

/** Moves along the way, using up its points. Returns the new place. */
export function follow(points, from, dist) {
  let at = from;
  let left = dist;
  while (points.length) {
    const length = distance(at, points[0]);
    if (length > left) return at.map((n, i) => n + ((points[0][i] - n) * left) / length);
    left -= length;
    at = points.shift();
  }
  return [...at];
}
