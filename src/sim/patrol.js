// Guards move about near their post: short walks and pauses. Where they are follows from the post and the time
// alone, so there is no randomness to draw or save. `group.post` is { x, y, from, until? }: where the group
// stands, since when it walks about, and when it stopped for a fight, in run time. Guards of an inner room stay at
// their post and watch its door.

import B from '../data/balance.js';
import { MAPS } from '../data/maps.js';
import { roomData } from './rooms.js';

const { patrol: PATROL } = B;

/** An even spread from 0 to 1 that is always the same for the same post and number. */
function chanceOf({ x, y }, n) {
  let bits = Math.imul(Math.round(x * 10) + 1, 0x9e3779b1) ^ Math.imul(Math.round(y * 10) + 1, 0x85ebca6b) ^ Math.imul(n + 1, 0xc2b2ae35);
  bits = Math.imul(bits ^ (bits >>> 15), 0x2c1b3c6d);
  bits = Math.imul(bits ^ (bits >>> 12), 0x297a2d39);
  return ((bits ^ (bits >>> 15)) >>> 0) / 2 ** 32;
}

const between = (n, min, max) => Math.min(max, Math.max(min, n));

/** The group's `n`th stop, from 0 for its post. */
function stopOf({ post }, [left, top, width, height], n) {
  if (n <= 0) return post;
  const angle = chanceOf(post, 2 * n) * 2 * Math.PI;
  const far = Math.sqrt(chanceOf(post, 2 * n + 1)) * PATROL.roam;
  const inside = (value, at, start, length) => between(value, Math.min(at, start + PATROL.edge), Math.max(at, start + length - PATROL.edge));
  return {
    x: inside(post.x + Math.cos(angle) * far, post.x, left, width),
    y: inside(post.y + Math.sin(angle) * far, post.y, top, height),
  };
}

const legs = new WeakMap(); // the latest leg of each post, only to save working it out every tick

/**
 * What the group does at a time: wait at stop `a`, from `since`, then walk to `b`, from `sets` until `ends`.
 * It faces `waits` and then `angle`.
 */
function legAt(group, mapId, t) {
  const { post } = group;
  const known = legs.get(post);
  if (known && t >= known.since && t < known.ends) return known;
  const { rect } = MAPS[mapId].areas[group.area];
  const from = post.from + chanceOf(post, 0) * PATROL.every; // they do not all set off at once
  const n = Math.max(0, Math.floor((t - from) / PATROL.every));
  const [before, a, b] = [n - 1, n, n + 1].map((stop) => stopOf(group, rect, stop));
  const ends = from + (n + 1) * PATROL.every;
  const leg = {
    a, b, ends,
    since: n ? ends - PATROL.every : -Infinity,
    sets: ends - Math.hypot(b.x - a.x, b.y - a.y) / PATROL.speed,
    angle: Math.atan2(b.y - a.y, b.x - a.x),
    waits: n ? Math.atan2(a.y - before.y, a.x - before.x) : chanceOf(post, 1) * 2 * Math.PI,
  };
  legs.set(post, leg);
  return leg;
}

/** Where the group is at a time: { x, y, angle, walks }, with the angle it faces in radians. */
function placeAt(group, mapId, time) {
  if (group.room) {
    const { post: { x, y } } = group;
    const [doorX, doorY] = roomData({ map: mapId }, group.room).door;
    return { x, y, angle: Math.atan2(doorY - y, doorX - x), walks: false };
  }
  const t = Math.min(time, group.post.until ?? time);
  const { a, b, sets, ends, angle, waits } = legAt(group, mapId, t);
  if (t <= sets) return { x: a.x, y: a.y, angle: waits, walks: false };
  const share = Math.min(1, (t - sets) / (ends - sets));
  return { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share, angle, walks: true };
}

/** The post of a group, also of one in a run saved before guards moved, which starts from where it stands. */
const postOf = ({ x, y, post }, t) => post ?? { x, y, from: t };

/** Moves every group to where it is now. One that fights or is done stays where it was. */
export function movePatrols(run) {
  for (const group of run.groups) {
    if (group.done || run.fight?.group === group.id) continue;
    group.post ??= postOf(group, run.t);
    const leg = legs.get(group.post);
    if (leg && run.t >= leg.since && run.t <= leg.sets && group.x === leg.a.x && group.y === leg.a.y) continue; // still there
    const { x, y } = placeAt(group, run.map, run.t);
    group.x = x;
    group.y = y;
  }
}

/** Where a group is at a run time, also a later one. */
export const spotAt = (run, group, t) => placeAt(group.post ? group : { ...group, post: postOf(group, run.t) }, run.map, t);

/** The group stops where it is, for a fight. */
export function stopPatrol(run, group) {
  group.post = { ...postOf(group, run.t), until: run.t };
}

/**
 * Where a group and each of its guards are at a run time `t`, which may lie between two ticks, for drawing:
 * { x, y, angle, walks, guards: [{ x, y, angle, walks }] }. Guards follow each other loosely round the middle.
 */
export function patrolAt(run, group, t) {
  const placed = { ...group, post: postOf(group, run.t) };
  const middle = placeAt(placed, run.map, t);
  const { length } = group.guards;
  const guards = group.guards.map((_, i) => {
    const own = i ? placeAt(placed, run.map, Math.min(t, placed.post.until ?? t) - i * PATROL.lag) : middle;
    const angle = chanceOf(placed.post, 1) * 7 + (i / length) * 2 * Math.PI;
    const far = length > 1 ? PATROL.apart : 0;
    return { ...own, x: own.x + Math.cos(angle) * far, y: own.y + Math.sin(angle) * far };
  });
  return { ...middle, guards };
}
