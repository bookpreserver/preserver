// What moves on the map between two states: where the runner is drawn, and short effects made from a
// run's events. Only for show: nothing here changes the game or waits for anything.

import { GUNS } from '../data/guns.js';
import { GUARDS } from '../data/guards.js';
import { ITEMS } from '../data/items.js';
import { label } from '../sim/equipment.js';
import { attackKind, gunInHand } from '../sim/watch.js';
import { pathLength, pathPoint } from '../sim/world.js';
import { money } from './format.js';

const MAX_EVENTS = 16; // the latest of a batch that get an effect
const MAX_EFFECTS = 40;
const LIFE = { tracer: 170, beam: 220, spread: 190, bite: 240, number: 900, miss: 550, down: 700, burst: 1000, pop: 1700 }; // ms
const APART = 45; // ms between shots that came at the same moment
const MERGE = 300; // ms after a hit within which the next on the same target adds to its number
const SHAKE = 260; // ms
const STAND = 2.6; // map units the runner is drawn from the container they search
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
    samples: [], // the runner's latest places, as { at, pos }
    place: null, // on their path, before `offset`
    heading: [0, -1],
    container: null, // the last one the runner went to
    offset: [0, 0],
    facing: -Math.PI / 2,
    camera: null,
    drawnAt: 0,
  };
}

/** Where a guard stands: spread around their group's point. */
export function guardSpot({ id, x, y, guards }, index) {
  if (guards.length === 1) return [x, y];
  const angle = id * 1.7 + (index / guards.length) * Math.PI * 2;
  const radius = 1.5 + guards.length * 0.35;
  return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
}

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
  const spot = guardSpot(group, index);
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
    add(fx, 'down', { place: guardSpot(group, event.guard), colour: GUARDS[group.guards[event.guard].kind].side }, delay);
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

// --- Where the runner is drawn ---

/** Notes where the runner is at a game time. */
export function trackRunner(fx, at, pos) {
  if (fx.samples.at(-1)?.at === at) return;
  fx.samples.push({ at, pos: [...pos] });
  if (fx.samples.length > SAMPLES) fx.samples.shift();
}

function blendedPlace({ samples, clock }) {
  const at = clock();
  const next = samples.findIndex((sample) => sample.at > at);
  if (next === -1) return samples.at(-1).pos;
  if (next === 0) return samples[0].pos;
  const [a, b] = [samples[next - 1], samples[next]];
  return pathPoint(a.pos, b.pos, pathLength(a.pos, b.pos) * ((at - a.at) / (b.at - a.at)));
}

const turnTo = (from, to, share) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * share;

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
  const left = near ? STAND - Math.hypot(near.x - place[0], near.y - place[1]) : 0;
  const wanted = left > 0 ? fx.heading.map((n) => -n * left) : [0, 0];
  const share = 1 - Math.exp(-dt / 110);
  fx.offset = fx.offset.map((n, i) => n + (wanted[i] - n) * share);
  fx.runner = place.map((n, i) => n + fx.offset[i]);

  const group = run.fight && run.groups.find(({ id }) => id === run.fight.group);
  const aim = group && guardSpot(group, run.fight.runner.target ?? 0);
  const look = aim ? [aim[0] - fx.runner[0], aim[1] - fx.runner[1]] : fx.heading;
  fx.facing = turnTo(fx.facing, Math.atan2(look[1], look[0]), 1 - Math.exp(-dt / 90));
}

/** An effect's place on the map: a point, or wherever the runner is. */
export const placeOf = (fx, place) => (place === 'runner' ? fx.runner : place);
