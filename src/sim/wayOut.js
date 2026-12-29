// The way out: round every guard group that would notice the runner, if there is a way round.

import B from '../data/balance.js';
import { MAPS } from '../data/maps.js';

const { notice: NOTICE, wayOut: WAY } = B.run;
const CORNERS = 8; // points round a group where the way can turn
const EPSILON = 1e-6;

const distance = ([ax, ay], [bx, by]) => Math.hypot(bx - ax, by - ay);
const spot = ({ x, y }) => [x, y];

/** The groups that can still notice the runner. */
export const watching = ({ groups, skipped }) => groups.filter((group) => !group.done && !skipped[group.area]);

/** Whether the straight line from a to b comes too close to the group. Walking away from it never does. */
function meets([ax, ay], [bx, by], { x, y }) {
  const [dx, dy] = [bx - ax, by - ay];
  const along = (x - ax) * dx + (y - ay) * dy;
  if (along <= 0) return false;
  const share = Math.min(1, along / (dx * dx + dy * dy));
  return Math.hypot(ax + dx * share - x, ay + dy * share - y) < NOTICE + WAY.margin - EPSILON;
}

const legsOf = (from, points) => points.map((to, i) => [i ? points[i - 1] : from, to]);

/** The groups that a way comes too close to. */
export const metOn = (from, points, groups) => groups.filter((group) => legsOf(from, points).some(([a, b]) => meets(a, b, group)));

/** Points just outside a group's reach, on the map. */
function pointsRound({ x, y }, { w, h }) {
  const far = (NOTICE + WAY.margin) / Math.cos(Math.PI / CORNERS) + 0.1;
  return Array.from({ length: CORNERS }, (_, i) => {
    const angle = ((2 * i + 1) * Math.PI) / CORNERS;
    return [x + Math.cos(angle) * far, y + Math.sin(angle) * far];
  }).filter(([px, py]) => px >= 0 && py >= 0 && px <= w && py <= h);
}

/** The cheapest way over these points, where meeting a group costs far more than any walk. */
function cheapest(from, to, between, groups, costOf) {
  const nodes = [from, ...between, to].map((at) => ({ at, cost: Infinity, before: null, done: false }));
  nodes[0].cost = 0;
  for (;;) {
    const node = nodes.reduce((best, other) => (!other.done && other.cost < (best?.cost ?? Infinity) ? other : best), null);
    node.done = true;
    if (node === nodes.at(-1)) break;
    for (const other of nodes) {
      const cost = node.cost + distance(node.at, other.at);
      if (other.done || cost >= other.cost) continue;
      const whole = groups.reduce((sum, group) => (sum < other.cost && meets(node.at, other.at, group) ? sum + costOf(group) : sum), cost);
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
 * decides which group to pass if there is no way round them all.
 */
export function findWay(mapId, from, to, groups, dangerOf) {
  const straight = [[[to[0], from[1]], to], [[from[0], to[1]], to]].map((points) => (
    points.filter((point, i) => distance(point, i ? points[i - 1] : from) > EPSILON)
  ));
  const inWay = metOn(from, straight[0], groups);
  if (!inWay.length) return { points: straight[0], meets: 0, round: null };
  const firstOf = (list) => list.toSorted((a, b) => distance(from, spot(a)) - distance(from, spot(b)))[0]?.id ?? null;
  if (!metOn(from, straight[1], groups).length) return { points: straight[1], meets: 0, round: firstOf(inWay) };

  const costs = new Map();
  const costOf = (group) => {
    if (!costs.has(group.id)) costs.set(group.id, WAY.meeting * (1 + dangerOf(group)));
    return costs.get(group.id);
  };
  // Only the groups that turn out to be in the way matter, so the search starts with few points.
  const near = new Set(metOn(from, straight[1], [...inWay, ...groups]));
  for (;;) {
    const points = cheapest(from, to, [...near].flatMap((group) => pointsRound(group, MAPS[mapId])), groups, costOf);
    const met = metOn(from, points, groups);
    const more = met.filter((group) => !near.has(group));
    if (!more.length) return { points, meets: met.length, round: firstOf(inWay.filter((group) => !met.includes(group))) };
    for (const group of more) near.add(group);
  }
}

/** Whether no group can come near a place, wherever they walk. */
export const isQuiet = (place, groups) => groups.every(({ x, y, post }) => (
  distance(place, post ? spot(post) : [x, y]) >= NOTICE + B.patrol.roam + WAY.alarm
));

/** Whether a group is about to notice the runner. */
export const isNear = (place, groups) => groups.some((group) => distance(place, spot(group)) < NOTICE + WAY.alarm);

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
