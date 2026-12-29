// What moves on the map between two states: where the runner and guards are drawn, and short effects made from a
// run's events. Only for show: nothing here changes the game or waits for anything.

import B from '../data/balance.js';
import { GUNS } from '../data/guns.js';
import { GUARDS } from '../data/guards.js';
import { ITEMS } from '../data/items.js';
import { MAPS } from '../data/maps.js';
import { label } from '../sim/equipment.js';
import { patrolAt } from '../sim/patrol.js';
import { attackKind, gunInHand } from '../sim/watch.js';
import { pathLength, pathPoint } from '../sim/world.js';
import { money } from './format.js';

const { patrol: PATROL } = B;
const MAX_EVENTS = 16; // the latest of a batch that get an effect
const MAX_EFFECTS = 40;
const LIFE = { tracer: 170, beam: 220, spread: 190, bite: 240, number: 900, miss: 550, down: 700, burst: 1000, pop: 1700 }; // ms
const APART = 45; // ms between shots that came at the same moment
const MERGE = 300; // ms after a hit within which the next on the same target adds to its number
const SHAKE = 260; // ms
const STAND = 2.6; // map units the runner is drawn from the container they search
const BODY = 2; // map units from the middle of a guard to the outside, without a long gun
const SAMPLES = 6;

/** `clock` gives the game time to draw, in ms, a little behind the latest state so that steps blend. */
export function createFx({ reduced, clock = () => Infinity }) {
  return {
    reduced,
    clock,
    run: null, // the run these effects belong to
    list: [], // each { kind, at, ... } with `at` when it starts, in page time
    group: null, // id of the guard group last fought
    downs: {}, // when each guard went down, by `group:index`
    shake: 0, // strength from 0 to 1
    shakeAt: 0,
    samples: [], // the latest places, as { at, pos, t } with the game time in ms, the runner's place and the run time in s
    places: {}, // where each group is drawn, by id
    guards: {}, // { spot, facing } of each guard as drawn, by `group:index`
    place: null, // on their path, before `offset`
    heading: [0, -1],
    container: null, // the last one the runner went to
    offset: [0, 0],
    facing: -Math.PI / 2,
    camera: null, // this and the next two are set by mapCamera.js
    frame: null,
    view: null,
    window: null, // { box, spot } of the window of a container, in pixels and map units
    larger: 1, // how much larger than the ground figures are drawn
    drawnAt: 0,
  };
}

/** Where a guard is by the rules, at the latest state. */
export function guardSpot(run, group, index) {
  const { x, y } = patrolAt(run, group, run.t).guards[index];
  return [x, y];
}

/** Where a guard is drawn, which is a little behind the state. */
const spotOf = (fx, run, group, index) => fx.guards[`${group.id}:${index}`]?.spot ?? guardSpot(run, group, index);

// --- Events into effects ---

function add(fx, kind, more, delay = 0) {
  fx.list.push({ kind, at: performance.now() + delay, life: LIFE[kind], ...more });
  if (fx.list.length > MAX_EFFECTS) fx.list.shift();
}

const pop = (fx, place, text, colour, line = 0, more = {}) => add(fx, 'pop', { place, text, colour, line, ...more }, line * 120);

/** Shows damage, added to the number already over the same target if that is fresh. */
function addNumber(fx, { to, place, dmg, crit, colour }) {
  const now = performance.now();
  const last = fx.list.findLast(({ kind, target }) => kind === 'number' && target === to);
  if (last && now - last.at < MERGE) {
    last.dmg += dmg;
    last.crit ||= crit;
    last.at = now;
  } else {
    add(fx, 'number', { target: to, place, dmg, crit, colour, aside: Math.random() - 0.5 });
  }
}

/** Says a shot did nothing, unless it just did. */
function addMiss(fx, target, place, text) {
  const isFresh = fx.list.some((other) => other.kind === 'miss' && other.target === target && performance.now() - other.at < MERGE);
  if (!isFresh) add(fx, 'miss', { target, place, text, aside: (Math.random() < 0.5 ? -1 : 1) * 1.6 });
}

const SHAPES = { shell: 'spread', cell: 'beam' };

function playShot(fx, state, group, { from, to, hit, crit, dmg }, delay) {
  const byRunner = from === 'runner';
  const index = byRunner ? to : from;
  const spot = spotOf(fx, state.run, group, index);
  const { side } = GUARDS[group.guards[index].kind];
  const gun = gunInHand(state);
  const ammo = byRunner ? gun && GUNS[gun.id].ammo : attackKind(group.guards[index].kind);
  const ends = byRunner ? { from: 'runner', to: spot } : { from: spot, to: 'runner' };
  const colour = byRunner ? 'lime' : side;
  add(fx, ammo ? SHAPES[ammo] ?? 'tracer' : 'bite', {
    ...ends, colour, hit, heavy: ammo === 'heavy' || (byRunner && Boolean(gun && GUNS[gun.id].pierce)), side: Math.random() - 0.5,
  }, delay);

  const target = byRunner ? `${group.id}:${to}` : 'runner';
  if (hit && dmg > 0) addNumber(fx, { to: target, place: ends.to, dmg, crit, colour: byRunner ? 'white' : side });
  else addMiss(fx, target, ends.to, hit ? 'Blocked' : 'Miss');
  if (!byRunner && dmg > 0 && !fx.reduced) {
    fx.shake = Math.min(1, 0.25 + dmg / 30);
    fx.shakeAt = performance.now();
  }
}

/** What an event found and the runner has, as { text, rarity }. Cash and coins have no rarity. */
function findsOf({ type, id, inst, rarity, kept, cash, coins }) {
  if (type === 'identified') {
    const name = inst ? label(inst) : ITEMS[id].name;
    return kept ? [{ text: kept > 1 ? `${name} ×${kept}` : name, rarity }] : [];
  }
  return [cash && { text: `+${money(cash)}` }, coins && { text: `+${coins} ghost coin${coins > 1 ? 's' : ''}` }].filter(Boolean);
}

function playFinds(fx, place, event) {
  const finds = findsOf(event);
  // The next find comes before the last has faded, and at the same place.
  if (finds.length) fx.list = fx.list.filter(({ isFind }) => !isFind);
  finds.forEach(({ text, rarity }, line) => (
    pop(fx, place, text, rarity === undefined ? 'white' : `rarity-${rarity}`, line, { isFind: true })));
  const empty = event.stacks === 0 && !finds.length;
  if (!fx.reduced && (finds.length || empty)) add(fx, 'burst', { place, rarity: finds[0]?.rarity ?? null, empty });
}

function playEvent(fx, state, event, delay) {
  const { run } = state;
  const group = run.groups.find(({ id }) => id === fx.group);
  if (event.type === 'shot' && group) playShot(fx, state, group, event, delay);
  if (event.type === 'down' && group) {
    fx.downs[`${group.id}:${event.guard}`] = performance.now() + delay;
    add(fx, 'down', { place: spotOf(fx, run, group, event.guard), colour: GUARDS[group.guards[event.guard].kind].side }, delay);
  }
  if (event.type === 'opened') {
    const { x, y } = run.containers.find(({ id }) => id === event.container);
    playFinds(fx, [x, y], event);
  }
  if (event.type === 'looted' && group && findsOf(event).length) playFinds(fx, [group.x, group.y], event);
  if (event.type === 'identified' && event.kept) playFinds(fx, 'runner', event);
  if (event.type === 'treated') pop(fx, 'runner', ITEMS[event.med].name, 'cyan');
  if (event.type === 'ate') pop(fx, 'runner', ITEMS[event.id].name, 'cyan');
  if (event.type === 'level') pop(fx, 'runner', `Level ${event.level}`, 'lime', 1);
}

/** Starts effects for the latest events of the run that is on now. Older ones are left out, never queued. */
export function playEvents(fx, state, events) {
  const { run } = state;
  if (fx.run !== run) Object.assign(fx, createFx(fx), { run });
  if (!run) return;
  const current = events.slice(events.findLastIndex(({ type }) => type === 'finished') + 1);
  fx.group ??= run.fight?.group ?? null;
  let shots = 0;
  current.forEach((event, i) => {
    if (event.type === 'fight') fx.group = event.group;
    if (current.length - i > MAX_EVENTS) return;
    playEvent(fx, state, event, event.type === 'shot' ? APART * shots++ : 0);
  });
}

/** Drops what is over. */
export function expire(fx, now) {
  fx.list = fx.list.filter(({ at, life }) => now < at + life);
  if (now - fx.shakeAt > SHAKE) fx.shake = 0;
}

/** How far to push the picture this moment, in pixels. */
export function shakeAt({ shake, shakeAt: at }, now) {
  if (!shake) return [0, 0];
  const strength = 5 * shake * Math.max(0, 1 - (now - at) / SHAKE);
  return [Math.sin(now / 11) * strength, Math.cos(now / 8) * strength];
}

// --- Where the runner and guards are drawn ---

/** Notes where the runner is at a game time, and at which time `t` of the run, which guards move by. */
export function trackRunner(fx, at, pos, t = null) {
  if (fx.samples.at(-1)?.at === at) return;
  fx.samples.push({ at, pos: [...pos], t });
  if (fx.samples.length > SAMPLES) fx.samples.shift();
}

/** The two samples around this moment, with how far it is from the first to the second. */
function around({ samples, clock }) {
  const at = clock();
  const next = samples.findIndex((sample) => sample.at > at);
  if (next === -1) return [samples.at(-1), samples.at(-1), 0];
  if (next === 0) return [samples[0], samples[0], 0];
  const [a, b] = [samples[next - 1], samples[next]];
  return [a, b, (at - a.at) / (b.at - a.at)];
}

function blendedPlace(fx) {
  const [a, b, share] = around(fx);
  return pathPoint(a.pos, b.pos, pathLength(a.pos, b.pos) * share);
}

const turnTo = (from, to, share) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * share;

/** Where the runner will stand to search what is at this point, which they can still be on their way to. */
export function standsAt({ samples, heading, larger }, [x, y]) {
  const { pos } = samples.at(-1);
  const before = samples.findLast((sample) => sample.pos[0] !== pos[0] || sample.pos[1] !== pos[1])?.pos;
  // They go across first and then up or down.
  const [hx, hy] = !before ? heading : before[1] !== pos[1] ? [0, Math.sign(pos[1] - before[1])] : [Math.sign(pos[0] - before[0]), 0];
  const left = STAND * larger - Math.hypot(x - pos[0], y - pos[1]);
  return left > 0 ? [pos[0] - hx * left, pos[1] - hy * left] : pos;
}

/** Moves the drawn runner on by `dt` ms: smoothly along their path, stopping beside what they search. */
export function moveRunner(fx, { run }, dt) {
  const place = blendedPlace(fx);
  const before = fx.place ?? place;
  const gone = Math.hypot(place[0] - before[0], place[1] - before[1]);
  if (gone > 0.001) fx.heading = [(place[0] - before[0]) / gone, (place[1] - before[1]) / gone];
  fx.place = place;
  fx.moving = gone > 0.001;

  const target = run.containers.find(({ id }) => id === run.target);
  if (target) fx.container = target;
  const near = run.phase === 'walk' ? target : fx.container;
  const left = near ? STAND * fx.larger - Math.hypot(near.x - place[0], near.y - place[1]) : 0;
  const wanted = left > 0 ? fx.heading.map((n) => -n * left) : [0, 0];
  const share = 1 - Math.exp(-dt / 110);
  fx.offset = fx.offset.map((n, i) => n + (wanted[i] - n) * share);
  fx.runner = place.map((n, i) => n + fx.offset[i]);

  const group = run.fight && run.groups.find(({ id }) => id === run.fight.group);
  const aim = group && spotOf(fx, run, group, run.fight.runner.target ?? 0);
  const look = aim ? [aim[0] - fx.runner[0], aim[1] - fx.runner[1]] : fx.heading;
  fx.facing = turnTo(fx.facing, Math.atan2(look[1], look[0]), 1 - Math.exp(-dt / 90));
}

/**
 * Where to draw the guards of a group so that they can be counted: on a ring that is wide enough for figures drawn
 * `larger`, and all of it within the walls. `still` is the group standing, which has each of them in their direction.
 */
function spread(guards, still, larger, [left, top, width, height]) {
  const { length } = guards;
  const body = BODY * larger;
  if (length < 2) return guards.map(({ x, y }) => [x, y]);
  const closer = (length - 1) * PATROL.lag * PATROL.speed; // than on the ring, since some walk behind
  const ring = (2 * body + closer) / (2 * Math.sin(Math.PI / length));
  const spots = guards.map(({ x, y }, i) => {
    const [dx, dy] = [still.guards[i].x - still.x, still.guards[i].y - still.y];
    const more = ring / Math.hypot(dx, dy) - 1;
    return [x + dx * more, y + dy * more];
  });
  const [byX, byY] = [[left, width], [top, height]].map(([start, size], axis) => {
    const all = spots.map((spot) => spot[axis]);
    return Math.max(0, start + body - Math.min(...all)) - Math.max(0, Math.max(...all) + body - start - size);
  });
  return spots.map(([x, y]) => [x + byX, y + byY]);
}

/**
 * Moves the drawn guards on by `dt` ms, to where the rules have them at the moment that is drawn, which is
 * mostly between two states. They look where they go, and at the runner in a fight.
 */
export function moveGuards(fx, { run }, dt, now) {
  const [a, b, share] = around(fx);
  const t = a.t === null || b.t === null ? run.t : a.t + (b.t - a.t) * share;
  for (const group of run.groups) {
    const { id } = group;
    const { x, y, guards } = patrolAt(run, group, t);
    fx.places[id] = [x, y];
    const spots = spread(guards, patrolAt(run, group, -Infinity), fx.larger, MAPS[run.map].areas[group.area].rect);
    guards.forEach((guard, i) => {
      const [gx, gy] = spots[i];
      const last = fx.guards[`${id}:${i}`];
      const idle = fx.reduced || guard.walks ? 0 : Math.sin(now / 1900 + id + i) * 0.5;
      const isFighting = run.fight?.group === id;
      const wanted = isFighting ? Math.atan2(fx.runner[1] - gy, fx.runner[0] - gx) : guard.angle + idle;
      fx.guards[`${id}:${i}`] = { spot: [gx, gy], facing: last ? turnTo(last.facing, wanted, 1 - Math.exp(-dt / 130)) : wanted };
    });
  }
}

/** An effect's place on the map: a point, or wherever the runner is. */
export const placeOf = (fx, place) => (place === 'runner' ? fx.runner : place);
