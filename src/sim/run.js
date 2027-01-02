// The run, tick by tick. Everything lives in state.run as plain JSON, so it can be saved at any
// moment. The runner does one thing at a time (`phase`), and decides what is next when it is done.

import B from '../data/balance.js';
import { GUARDS } from '../data/guards.js';
import { GUNS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { CONTAINERS, DROPS, MAPS } from '../data/maps.js';
import { HEAVY_PACK } from '../data/skills.js';
import { applyTreatment, consume, deathCause, nextMeal, penalties, shouldLeave, tickBody } from './body.js';
import { carriedGuns, runnerStats } from './equipment.js';
import { startFight, stepFight } from './fight.js';
import { countKitRounds, finishRun, gunLoads } from './finish.js';
import { reloadTimeNow } from './firepower.js';
import { dueTreatment, isWorn, onceTreated, refillsFor } from './fitness.js';
import { areaOf, bagWith, freeSquares, isFull } from './grid.js';
import { roundTime } from './loading.js';
import { isToOpen } from './locks.js';
import * as text from './nowText.js';
import { movePatrols, stopPatrol } from './patrol.js';
import { addToPack, packItems, rarityOf, takeFromPack } from './pack.js';
import { addToRig, hasShare, loadRound, lowAmmo, nextRefill, nextSwap, RIG_TYPES, swapMag, useMed } from './rig.js';
import { next } from './rng.js';
import { doorAhead, doorstep, isOutside, isPiece, judgeRooms, nextRoom, piecesIn, roomBefore, roomData, takePiece, wallsOf, wayWithin, wouldGoDeeper } from './rooms.js';
import { identifyingTime, isUnderWay, newSearch, openingTime, searchTime } from './search.js';
import { boost, handlingOf, liftedSlow, train } from './skills.js';
import { buildWorld, danger, hasRounds, pathLength, pathOffset, pathPoint, rollContainer, rollDrops } from './world.js';
import { findWay, follow, isAtExit, isQuiet, lengthOf, metOn, nearOf, staysFree, watching } from './wayOut.js';
import { gainXp, levelOf } from './xp.js';

export { finishRun };

const { run: RULES, xp: XP } = B;
const LOOK_TICKS = Math.round(RULES.look / B.tick);

// Rounding slack for timers.
const EPSILON = 1e-6;

const areasOf = (run) => MAPS[run.map].areas;
const spot = ({ x, y }) => [x, y];
const targetContainer = (run) => run.containers.find(({ id }) => id === run.target);

/**
 * Starts a run with the equipped gear. Does nothing if one is active. `supplies` is { pack, rig, kit? }, lists
 * of stacks that have to fit.
 */
export function beginRun(state, mapId, supplies) {
  if (!state.run) setOut(state, mapId, supplies, buildWorld);
}

/** Puts the runner at the exit of the world that `build(run, mapId)` makes. */
function setOut(state, mapId, supplies, build) {
  const stats = runnerStats(state.equipped); // gear cannot change during a run
  const brought = structuredClone(supplies);
  const { pack, rig } = structuredClone(supplies);
  const run = {
    map: mapId,
    rng: Math.floor(next(state) * 2 ** 32),
    t: 0,
    phase: 'walk', // walk open identify fight treat swap refill eat
    pos: [...MAPS[mapId].exit],
    target: null, // a container's id, an inner room's, for its door, or 'exit'
    area: null, // the area being searched, as an index
    search: null, // the latest container or drops opened, from newSearch; kept until the next
    skipped: {}, // area index: 'level', 'danger', or 'worn' if it is only too dangerous for someone worn
    leaving: null, // the reason to head out
    leftFrom: null, // where the way out starts
    leftAt: null, // and when
    way: null, // on the way out, to a door and in a room: { to: the target, points, meets, round } as from findWay
    pieces: {}, // how many for each inner room
    room: null, // the inner room they are in
    cleared: null, // the inner room they opened last
    turnedBack: null, // the reason they will leave for after the rooms: they turned back, or the pack is full
    skipping: [], // the doors that the Now line has to say are skipped: { room, why, left: seconds }
    pack: bagWith(stats.packGrid, pack), // with the guns and gear found
    rig: { ...bagWith(stats.rigGrid, rig), held: [] },
    found: { cash: 0, coins: 0 },
    brought,
    inGuns: gunLoads(state.equipped),
    startXp: state.xp,
    // What the kit gun set off with. The rounds it has `fired` are added after each fight.
    kitLoad: { ...carriedGuns(state).find(({ kit }) => kit)?.loaded },
    stats,
    fight: null,
    timer: 0, // seconds left of what the runner is doing
    doing: null, // the treatment { med, part } or meal { id } under way
    now: 'Setting off',
    tally: { kills: 0, xp: 0, hurtBy: null }, // hurtBy: the guard kind that last did damage
  };
  Object.assign(run, build(run, mapId));
  state.run = run;
  updateSkipped(state);
}

/** A world with one thing to walk to, in the first area to open, much too far away to reach. */
function farAway(run, mapId) {
  const { areas, exit: [x, y] } = MAPS[mapId];
  const levels = areas.map(({ level }) => level);
  const area = levels.indexOf(Math.min(...levels));
  return { containers: [{ id: 1, area, type: 'crate', x: x + 1e6, y, open: false }], groups: [], rooms: [] };
}

/**
 * Why a runner who set out with these supplies would turn straight back: 'hurt', 'ammo', 'food', 'water',
 * 'supplies' for both of those, or null. Plays the first steps on a copy, where they treat themselves,
 * reload and eat as on any run. No layout is needed, since nothing can be reached that soon.
 */
export function turnsBack(state, mapId, supplies) {
  const { body, equipped, skills, masteries } = state;
  const trial = { ...state, run: null, ...structuredClone({ body, equipped, skills, masteries }) };
  setOut(trial, mapId, supplies, farAway);
  for (let left = RULES.straightBack / B.tick; left > 0 && trial.run && !trial.run.leaving;) {
    stepRun(trial);
    if (trial.run?.phase === 'walk') left -= 1;
  }
  const reason = trial.run?.leaving ?? null;
  if (reason !== 'supplies') return reason;
  const out = ['food', 'water'].filter((meter) => isOut(trial, meter));
  return out.length === 1 ? out[0] : reason;
}

/** Whether a run that is about to start is sure to turn back at once, with every open area too dangerous. */
export function willFindDanger(state) {
  const trial = structuredClone(state); // the run's randomness is in it, so this is what will happen
  while (trial.run && !trial.run.leaving && !trial.run.target) stepRun(trial);
  return Boolean(trial.run) && (trial.run.leaving === 'worn' || text.whatIsLeft(trial.run).tooDangerous);
}

/** Advances the run by one tick and returns what happened, for the screen. */
export function stepRun(state) {
  const { run, body } = state;
  if (!run) return [];
  const events = [];
  run.t = (Math.round(run.t / B.tick) + 1) * B.tick; // counted in ticks, so rounding never adds up
  tickBody(body, B.tick, { ...run.stats, drain: run.stats.drain * (1 - boost(state, 'endurance', 'drain')) });
  movePatrols(run);
  if (run.leaving) run.leftAt ??= run.t; // not in saves from before runners avoided guards
  if (deathCause(body)) end(state, 'dead', events);
  else if (!meetGuards(state, events)) PHASES[run.phase](state, events);
  return events;
}

function end(state, how, events) {
  const before = levelOf(state.xp).level;
  const { out } = finishRun(state, how);
  const { level } = levelOf(state.xp);
  if (level > before) events.push({ type: 'level', level });
  events.push({ type: 'finished', out });
}

// --- What each phase does in a tick ---

export const PHASES = {
  walk,
  open: timed(openContainer, searchOn),
  identify: timed(identify, searchOn),
  fight,
  treat: timed(finishTreatment),
  swap: timed(finishSwap),
  refill: timed(finishRefill),
  eat: timed(finishMeal),
};

function startPhase(run, phase, now, timer = 0, doing = null) {
  Object.assign(run, { phase, now, timer, doing });
}

/** Counts down the timer and returns whether it has run out. */
function timeUp(run) {
  run.timer -= B.tick;
  return run.timer <= EPSILON;
}

/**
 * What the last phase took less than its whole ticks, as 0 or less, if it was one of `phases`. Added to the next of a row
 * of short ones, or a little more speed would do nothing for them.
 */
const timeOver = ({ phase, timer }, ...phases) => (phases.includes(phase) ? Math.min(0, timer) : 0);

/** A phase that takes a while, does something and moves on to what `then` says. */
function timed(finish, then = decide) {
  return (state, events) => {
    if (!timeUp(state.run)) return;
    finish(state, events);
    then(state, events);
  };
}

function walk(state, events) {
  const { run, body } = state;
  if (isAtExit(run)) {
    if (timeUp(run)) end(state, 'out', events);
    return;
  }

  const isLost = needsWay(run) && run.way?.to !== run.target; // in saves from before runners avoided guards
  if (!run.target || isLost || Math.round(run.t / B.tick) % LOOK_TICKS === 0) decide(state, events);
  if (run.phase !== 'walk') return;
  if (run.skipping.length && (run.skipping[0].left -= B.tick) <= EPSILON) run.skipping.shift();

  const from = run.pos;
  const door = doorAhead(run);
  const goal = door ? roomData(run, door).door : goalOf(run);
  const step = speedOf(state) * B.tick;
  if (needsWay(run)) {
    run.pos = follow(run.way.points, run.pos, step);
  } else {
    run.pos = pathLength(run.pos, goal) <= step ? [...goal] : pathPoint(run.pos, goal, step);
  }
  if (pathLength(from, run.pos) > 0) trainWalking(state, events);
  if (pathLength(run.pos, goal) > 0) return;
  if (door) goThrough(state, door, events);
  else if (run.target !== 'exit') startOpening(state);
}

const goalOf = (run) => (run.target === 'exit' ? MAPS[run.map].exit : spot(targetContainer(run)));

/** Whether the runner follows a way, and does not just walk across and then down. */
const needsWay = (run) => Boolean(run.leaving || run.room || doorAhead(run));

/** Steps through the door of a room, in or out, and opens it if it is closed. The way out starts at the last door. */
function goThrough(state, id, events) {
  const { run } = state;
  run.way = null;
  if (run.room === id) {
    run.room = roomBefore(run, id);
    if (!run.room) Object.assign(run, { target: null, leftFrom: [...run.pos], leftAt: run.t });
  } else {
    run.room = id;
    if (run.target === id) openDoor(run, id, events);
  }
  decide(state, events);
}

function openDoor(run, id, events) {
  Object.assign(roomHere(run), { open: true, finds: { items: {}, equipment: [], cash: 0, coins: 0 } });
  Object.assign(run, { target: null, cleared: id });
  events.push({ type: 'door', room: id });
}

/** The entry of the room the runner is in, or undefined. */
const roomHere = (run) => run.rooms.find(({ id }) => id === run.room);

/** Units per second. Strength makes up for part of what gear slows the runner down. */
function speedOf(state) {
  const { stats } = state.run;
  const slow = stats.slow ?? 1; // not in runs saved before skills
  const lifted = liftedSlow(state, slow) / slow;
  return RULES.walk * stats.walk * (1 + boost(state, 'endurance', 'walk')) * lifted * penalties(state.body).walk;
}

/** Whether what is worn or in the backpack is heavy enough to make the runner stronger. */
const isLoaded = ({ stats, pack }) => stats.slow < 1 || freeSquares(pack) <= pack.w * pack.h * (1 - HEAVY_PACK);

function trainWalking(state, events) {
  trainOn(state, 'endurance', B.tick, events);
  if (isLoaded(state.run)) trainOn(state, 'strength', B.tick, events);
}

// --- Meeting guards ---

/**
 * Guards that notice the runner start a fight, whatever they are doing, but for waiting at the exit. On the
 * way out the runner drops what they are doing if guards come close. Returns whether either happened.
 */
function meetGuards(state, events) {
  const { run } = state;
  if (run.phase === 'fight' || isAtExit(run)) return false;
  const [x, y] = run.pos;
  const isClose = (other) => !run.skipped[other.area] && (other.x - x) ** 2 + (other.y - y) ** 2 <= RULES.notice ** 2;
  const group = run.groups.find((other) => (
    !other.done && (run.room ? other.room === run.room : isOutside(other) && isClose(other)))); // in a room they watch the door
  if (group) {
    stopPatrol(run, group);
    run.fight = startFight(group);
    startPhase(run, 'fight', text.fightingText(group));
    events.push({ type: 'fight', group: group.id, guards: group.guards.map(({ kind }) => kind) });
    return true;
  }
  if (run.phase === 'walk' || !isWary(run)) return false;
  if (run.phase === 'open') run.target = null;
  decide(state, events);
  return true;
}

/**
 * Whether the runner still goes round guards on the way out. After a while they stop, so that every run ends. In a room
 * nobody outside notices them.
 */
const avoidsGuards = (run) => run.leaving !== null && run.room === null && run.t - run.leftAt < RULES.wayOut.limit;

/** Whether guards are so close on the way out that walking on comes first. */
const isWary = (run) => avoidsGuards(run) && Boolean(nearOf(run.pos, watching(run)));

// --- Searching ---

function startOpening(state) {
  const { run } = state;
  startPhase(run, 'open', text.searchingText(run.map, targetContainer(run)), openingTime(state));
}

/** Settles what is in the container. Money is taken at once, and the rest has to be identified. */
function openContainer(state, events) {
  const { run } = state;
  const container = targetContainer(run);
  const { id, type, area } = container;
  container.open = true;
  run.target = null;
  const found = rollContainer(run, state, container, areasOf(run)[area], run.stats.luck, run.stats.extra);
  found.items.push(...piecesIn(state, container));
  run.search = newSearch({ from: id, group: null }, found, CONTAINERS[type].grid);
  events.push({ type: 'opened', container: id, kind: type, stacks: run.search.stacks.length, ...takeMoney(run, found) });
  award(state, XP.richContainer[type] ?? XP.container, events);
}

/** Adds money to what was found, on the run and in the room. */
function takeMoney(run, { cash, coins }) {
  for (const purse of [run.found, roomHere(run)?.finds ?? {}]) {
    purse.cash += cash;
    purse.coins += coins;
  }
  return { cash, coins };
}

/** Lays out what the guards dropped. If their attack interrupted a search, that one carries on afterwards. */
function searchDrops(state, group, downed, events) {
  const { run } = state;
  const found = rollDrops(run, state, downed);
  found.items.push(...piecesIn(state, group));
  const search = newSearch({ from: null, group: group.id }, found, DROPS.grid);
  if (isUnderWay(run.search)) search.interrupted = run.search;
  if (search.stacks.length) run.search = search;
  events.push({ type: 'looted', group: group.id, ...takeMoney(run, found) });
}

/** Turns to the next unknown stack, if there is one and the runner is not too hurt for it. */
function startIdentifying(state) {
  const { run } = state;
  if (!isUnderWay(run.search)) return false;
  if (breaksOff(state)) {
    endSearch(run.search);
    return false;
  }
  const container = run.containers.find(({ id }) => id === run.search.from);
  const time = identifyingTime(state) + timeOver(run, 'open', 'identify');
  startPhase(run, 'identify', container ? text.searchingText(run.map, container) : text.SEARCHING_DROPS, time);
  return true;
}

/** Straight on to the next stack: nothing else is done halfway through a container. */
function searchOn(state, events) {
  if (!startIdentifying(state)) decide(state, events);
}

/** The next stack is known, and moved or left at once. */
function identify(state, events) {
  const { run } = state;
  const { search } = run;
  const stack = search.stacks[search.next];
  const { id, n, inst } = stack;
  const put = isPiece(stack) ? () => ({ kept: 1, left: 0, dropped: [] }) : isForRig(stack) ? putInRig : putInPack;
  const { kept, left, started, dropped } = put(state, stack);
  stack.known = true;
  stack.fate = !kept ? 'left' : left ? 'part' : 'kept';
  events.push({
    type: 'identified', from: search.from, id, n, rarity: rarityOf(stack), ...(inst && { inst }), kept, left,
    dropped: dropped.map((other) => ({ id: other.id, n: other.n, ...(other.inst && { inst: other.inst }) })),
  });
  if (isPiece(stack)) takePiece(run, stack, events);
  else if (kept && run.room) noteRoomFind(run, stack, kept);
  if (!isPiece(stack) && !isForRig(stack)) {
    if (!inst && kept) awardFind(state, id, started, events);
    // Large things can fail to fit a pack with plenty of room for others.
    const isOver = isFull(run.pack) || (areaOf(id) <= 2 && (left || dropped.length));
    if (isOver && !run.room && !run.leaving) {
      if (wouldGoDeeper(state)) run.turnedBack = 'pack'; // the room comes first
      else leave(run, 'pack', events);
    }
  }

  trainOn(state, 'loot', B.search.identify[rarityOf(stack)], events); // the same however fast they are

  search.next = search.next + 1 < search.stacks.length ? search.next + 1 : null;
  if (search.next === null && search.interrupted) run.search = search.interrupted;
}

/** Adds the `n` that were kept of a find to what was taken in the room, and the rounds in magazines as loose ones. */
function noteRoomFind(run, { id, inst, rounds }, n) {
  const { items, equipment } = roomHere(run).finds;
  if (inst) {
    equipment.push(inst.uid);
    return;
  }
  items[id] = (items[id] ?? 0) + n;
  if (!rounds || id === 'cell') return;
  const loose = `r_${ITEMS[id].ammo}`;
  items[loose] = (items[loose] ?? 0) + rounds.slice(0, n).reduce((sum, count) => sum + count, 0);
}

/** Leaves everything not identified yet behind, also in a container that guards interrupted. */
function endSearch(search) {
  search.next = null;
  delete search.interrupted;
}

/**
 * Whether the runner drops a search to get out, which only wounds make them do: anything else they are
 * short of may be right there. Who is leaving because of their wounds already finishes what they stop for. What they
 * have a med for does not count.
 */
const breaksOff = (state) => state.run.leaving !== 'hurt' && isHurt(state) && isHurt({ ...state, body: onceTreated(state).body });

/** Whether wounds are as bad as "head out when hurt" says. */
const isHurt = ({ body, orders }) => shouldLeave(body, orders.leaveAt);

// --- Fighting ---

function fight(state, events) {
  const { run, body, equipped: { primary, sidearm } } = state;
  const group = run.groups.find(({ id }) => id === run.fight.group);
  const { rig, stats } = run;
  const ctx = { rng: run, fight: run.fight, group, body, guns: { primary, sidearm }, rig, stats, handling: handlingOf(state) };
  for (const event of stepFight(ctx, B.tick)) {
    if (event.type === 'practice') {
      trainOn(state, event.id, event.points, events);
      continue;
    }
    events.push(event);
    if (event.type === 'shot' && event.to === 'runner' && event.dmg > 0) run.tally.hurtBy = group.guards[event.from].kind;
    if (event.type === 'down') guardDown(state, group, group.guards[event.guard].kind, events);
  }

  if (deathCause(body)) return end(state, 'dead', events);
  if (!run.fight.over) return;
  const downed = run.fight.downed.map((kind) => ({ kind }));
  countKitRounds(run);
  group.done = true;
  run.fight = null;
  searchDrops(state, group, downed, events);
  decide(state, events);
}

function guardDown(state, group, kind, events) {
  state.run.tally.kills += 1;
  award(state, GUARDS[kind].xp, events);
  if (group.guards.some(({ hp }) => hp > 0)) state.run.now = text.fightingText(group);
}

// --- Deciding what is next ---

/**
 * In order: judge the doors they have every piece for, treat, swap in fuller magazines, load rounds, eat or drink, search
 * what is open, go on to what is left of the room they are in or to the next one, check reasons to leave, then walk on.
 * With guards near on the way out, they drop the search and go straight to where to walk. Doors are judged first so that
 * nobody treats or loads before saying that they stay out, but not during a search, which can still change that: then
 * they are judged when it ends.
 */
function decide(state, events) {
  const { run } = state;
  const wary = isWary(run);
  if (wary && isUnderWay(run.search)) endSearch(run.search);
  const isSearching = isUnderWay(run.search);
  if (!isSearching) judgeRooms(state, events);
  if (!wary && (startTreatment(state) || startReloading(state) || startMeal(state) || startIdentifying(state))) return;
  if (isSearching) judgeRooms(state, events); // wounds have ended it
  const deeper = nextDeeper(state);
  if (deeper !== null) {
    if (run.leaving) turnBack(run);
    run.target = deeper;
  } else {
    if (roomData(run, run.target)) run.target = null; // a door they no longer go for
    const reason = reasonToLeave(state);
    if (reason) leave(run, reason, events);
  }
  // Wounded on the way out for another reason: straight to the exit, with no more stops.
  if (run.leaving && run.leaving !== 'hurt' && isHurt(state)) run.target = 'exit';
  run.target ??= run.leaving ? nextOnWayOut(state) : nextContainer(state);
  if (!run.target) {
    leave(run, Object.values(run.skipped).includes('worn') ? 'worn' : 'clear', events);
    run.target = 'exit';
  }
  if (needsWay(run)) planWay(state);
  else run.way = null;
  startPhase(run, 'walk', walkText(state), run.target === 'exit' ? RULES.exfil : 0);
}

function walkText({ run, body }) {
  if (run.skipping.length) return text.skippingText(run.map, run.skipping[0], body);
  if (run.leaving) return wayOutText(run);
  return roomData(run, run.target) ? text.headingText(run.map, run.target) : text.walkingText(run.map, targetContainer(run));
}

function startTreatment(state) {
  const { run } = state;
  const treatment = dueTreatment(state);
  if (!treatment) return false;
  const { med, part, time } = treatment;
  startPhase(run, 'treat', text.treatingText(med, part), time * run.stats.treat, { med, part });
  return true;
}

function finishTreatment({ run, body }, events) {
  const { med, part } = run.doing;
  useMed(run.rig, med);
  applyTreatment(body, med, part);
  events.push({ type: 'treated', med, part });
}

const dueSwap = (state) => nextSwap(state.run.rig, carriedGuns(state));

/** Seconds it takes to put a fuller magazine in a gun, or null if there is none. */
export function swapTime(state) {
  const gun = dueSwap(state);
  return gun ? reloadTimeNow(gun, { stats: state.run.stats, body: state.body, handling: handlingOf(state) }) : null;
}

/** Whoever is wounded does this too: it is soon done, and what is in the gun decides how the next fight starts. */
function startSwap(state) {
  const time = swapTime(state);
  if (time === null) return false;
  startPhase(state.run, 'swap', text.swappingText(dueSwap(state)), time);
  return true;
}

function finishSwap(state, events) {
  const gun = dueSwap(state);
  if (!gun) return; // a save can lose a magazine that this version does not know
  swapMag(state.run.rig, gun);
  trainOn(state, GUNS[gun.id].type, GUNS[gun.id].reload, events);
}

/**
 * Swaps fuller magazines in and then loads rounds. Loading that has begun comes first, and leaves at most one more swap
 * for each gun: else two magazines that are filled in turn would go in and out of it.
 */
function startReloading(state) {
  const steps = [startSwap, startRefill];
  if (state.run.phase === 'refill') steps.reverse();
  return steps.some((start) => start(state));
}

/** Seconds it takes to load the next round, or null if there is none to load. */
export function refillTime(state) {
  const mag = nextRefill(state.run.rig, carriedGuns(state));
  return mag ? roundTime(state, mag.ammo) : null;
}

/** Whether wounds leave no time to load everything. Only asked once all that can be treated is. */
const isPressed = (state) => (
  state.run.leaving === 'hurt' || isHurt(state) || Object.values(state.body.parts).some(({ bleed }) => bleed));

/** Loads one round, and after it the next for as long as nothing more urgent comes up. */
function startRefill(state) {
  const { run } = state;
  const time = refillTime(state);
  if (time === null || (isPressed(state) && carriedGuns(state).some((gun) => hasShare(run.rig, gun, RULES.woundedLoad)))) return false;
  startPhase(run, 'refill', text.REFILLING, time + timeOver(run, 'refill'));
  return true;
}

/**
 * Loads a round. Whoever set out with nothing to fire was judged as bare-handed, so if that changes before they have
 * chosen an area, the areas are judged again. After that it would change who notices them in the middle of an area.
 */
function finishRefill(state, events) {
  const { run } = state;
  const guns = carriedGuns(state);
  const ready = () => guns.filter((gun) => hasRounds(run.rig, gun)).length;
  const before = ready();
  const loaded = loadRound(run.rig, guns);
  if (!loaded) return; // in older saves, from when magazines for other guns were filled too
  if (run.area === null && !run.leaving && ready() > before) updateSkipped(state);
  events.push({ type: 'loaded', ...loaded });
  trainOn(state, 'mags', 1, events);
}

function startMeal(state) {
  const id = nextMeal(state.body, packItems(state.run.pack).map((stack) => stack.id));
  if (!id) return false;
  startPhase(state.run, 'eat', text.eatingText(id), RULES.eat, { id });
  return true;
}

function finishMeal({ run, body }, events) {
  const { id } = run.doing;
  takeFromPack(run.pack, id);
  consume(body, ITEMS[id]);
  events.push({ type: 'ate', id });
}

// --- Leaving ---

/** Whether food or water is too low, with nothing in the pack that raises it. */
const isOut = ({ run, body }, meter) => body[meter] < RULES.leaveBelow && !refillsFor(run, meter).length;

/**
 * Only asked once there is no room to go on to. Who has cleared one is done, and who turned back for one still has the
 * reason they had before.
 */
function reasonToLeave(state) {
  const { run } = state;
  if (run.leaving) return null;
  if (isHurt(state)) return 'hurt';
  if (run.cleared) return isFull(run.pack) ? 'pack' : run.turnedBack ?? 'room';
  if (lowAmmo(run.rig, carriedGuns(state))) return 'ammo';
  if (isOut(state, 'food') || isOut(state, 'water')) return 'supplies';
  const hasMoreHere = run.area !== null && closedIn(run, run.area).length > 0; // or else they choose an area next
  return hasMoreHere && isWorn(state) && areaDanger(state, run.area) > dangerLimit(state) ? 'worn' : run.turnedBack;
}

/** The most danger the runner takes on. */
const dangerLimit = (state) => (isWorn(state) ? RULES.worn.limit : RULES.dangerLimit);

/** Heads for the exit. Only the first reason counts. */
function leave(run, reason, events) {
  if (run.leaving) return;
  run.leaving = reason;
  run.leftFrom = [...run.pos];
  run.leftAt = run.t;
  run.target = null;
  run.turnedBack = null;
  events.push({ type: 'leaving', reason });
}

/** Goes back for a room, and heads out for the same reason afterwards. */
function turnBack(run) {
  Object.assign(run, { turnedBack: run.leaving, leaving: null, leftFrom: null, leftAt: null, way: null });
}

const wayTo = (state, from, to) => {
  const { run, body, equipped } = state;
  const groups = avoidsGuards(run) ? watching(run) : [];
  const handling = handlingOf(state);
  // Who stands in a door steps away from it first.
  const behind = run.rooms.find(({ id }) => pathLength(roomData(run, id).door, from) === 0);
  const start = behind ? doorstep(run, behind.id) : from;
  const way = findWay(run.map, start, to, groups, (group) => danger(equipped, body, run.rig, group, handling), wallsOf(run));
  return behind ? { ...way, points: [start, ...way.points] } : way;
};

/** The way to a door or something in a room. It is kept until they are there. */
function planDoorway(state) {
  const { run } = state;
  if (run.way?.to === run.target && run.way.points.length) return;
  const door = doorAhead(run);
  const goal = door ? roomData(run, door).door : goalOf(run);
  const points = run.room ? wayWithin(run, goal) : [...wayTo(state, run.pos, doorstep(run, door)).points, [...goal]];
  run.way = { to: run.target, points, meets: 0, round: null };
}

/**
 * Settles the way to the target on the way out, to a door and in a room. On the way out one that is still free of guards
 * is kept.
 */
function planWay(state) {
  const { run } = state;
  if (run.room || doorAhead(run)) {
    planDoorway(state);
    return;
  }
  const isKept = run.way?.to === run.target && avoidsGuards(run)
    && !run.way.meets && !metOn(run.pos, run.way.points, watching(run)).length;
  if (isKept) return;
  run.way = { to: run.target, ...wayTo(state, run.pos, goalOf(run)) };
  if (run.target === 'exit' || !run.way.meets) return;
  run.target = nextOnWayOut(state) ?? 'exit'; // guards have come between the runner and the container
  run.way = { to: run.target, ...wayTo(state, run.pos, goalOf(run)) };
}

function wayOutText(run) {
  const { points, round, meets } = run.way;
  const near = !meets && avoidsGuards(run) && nearOf(run.pos, watching(run));
  if (near) return text.backingAwayText(near);
  const group = points.length > 1 && run.groups.find(({ id, done }) => id === round && !done);
  return group ? text.goingRoundText(group) : text.leavingText(run.leaving, text.whatIsLeft(run));
}

/**
 * The next container to open near the way out that is not behind the runner, or null. Only one that can be
 * reached, searched and left again without meeting guards.
 */
function nextOnWayOut(state) {
  const { run } = state;
  if (!avoidsGuards(run)) return null;
  const { exit } = MAPS[run.map];
  const groups = watching(run);
  const isSafe = ({ at, box }) => {
    const there = wayTo(state, run.pos, at);
    if (there.meets || !staysFree(run, run.pos, there.points, groups, speedOf(state))) return false;
    const arrives = run.t + lengthOf(run.pos, there.points) / speedOf(state);
    return isQuiet(run, at, groups, arrives, arrives + searchTime(state, box)) && !wayTo(state, at, exit).meets;
  };
  const offset = (point) => pathOffset(point, run.leftFrom, exit);
  const passed = offset(run.pos).along;
  const first = run.containers
    .filter((box) => isOutside(box) && isToOpen(run, box) && !run.skipped[box.area])
    .map((box) => ({ box, at: spot(box), ...offset(spot(box)) }))
    .filter(({ along, off }) => along > 0 && along >= passed && off <= RULES.detour)
    .sort((a, b) => a.along - b.along || a.off - b.off)
    .find(isSafe);
  return first?.box.id ?? null;
}

// --- Inner rooms ---

/** The container to open next in the room they are in, the room whose door to go to, or null. Nobody who is hurt goes on. */
function nextDeeper(state) {
  const { run } = state;
  if (isHurt(state)) return null;
  if (run.room && !run.leaving) {
    const here = run.containers.filter((box) => box.room === run.room && isToOpen(run, box));
    const [nearest] = here.toSorted((a, b) => pathLength(run.pos, spot(a)) - pathLength(run.pos, spot(b)));
    if (nearest) return nearest.id;
  }
  return nextRoom(run);
}

// --- Choosing an area ---

/** The containers of an area that are left to open, without its inner rooms. */
const closedIn = (run, area) => run.containers.filter((box) => isOutside(box) && box.area === area && isToOpen(run, box));

/** The average danger of the groups still standing in an area, without its inner rooms. */
function areaDanger(state, area) {
  const { run, body, equipped } = state;
  const groups = run.groups.filter((group) => isOutside(group) && group.area === area && !group.done);
  if (!groups.length) return 0;
  const handling = handlingOf(state);
  return groups.reduce((sum, group) => sum + danger(equipped, body, run.rig, group, handling), 0) / groups.length;
}

/** The level that opens areas on this run. XP earned at home meanwhile does not count. */
export const runLevel = ({ startXp, tally }) => levelOf(startXp + tally.xp).level;

/** Marks the areas to stay out of. One with nothing left to open is not being skipped. */
function updateSkipped(state) {
  const { run } = state;
  const level = runLevel(run);
  run.skipped = {};
  areasOf(run).forEach((area, index) => {
    if (area.level > level) run.skipped[index] = 'level';
    else if (closedIn(run, index).length) {
      const risk = areaDanger(state, index);
      if (risk > RULES.dangerLimit) run.skipped[index] = 'danger';
      else if (risk > dangerLimit(state)) run.skipped[index] = 'worn';
    }
  });
}

/** The hardest area with something to open that is not being skipped, or null. */
function chooseArea(state) {
  const { run } = state;
  const areas = areasOf(run);
  updateSkipped(state);
  const [hardest] = areas.map((_, index) => index)
    .filter((index) => !run.skipped[index] && closedIn(run, index).length)
    .sort((a, b) => areas[b].level - areas[a].level);
  return hardest ?? null;
}

/** The nearest container to open in the current area, or in the next one once it is finished. */
function nextContainer(state) {
  const { run } = state;
  if (run.area === null || !closedIn(run, run.area).length) run.area = chooseArea(state);
  const [nearest] = closedIn(run, run.area)
    .map((container) => ({ id: container.id, distance: pathLength(run.pos, spot(container)) }))
    .sort((a, b) => a.distance - b.distance);
  return nearest?.id ?? null;
}

// --- Finds, XP and skills ---

function award(state, n, events) {
  state.run.tally.xp += n;
  const level = gainXp(state, n);
  if (level) events.push({ type: 'level', level });
}

function trainOn(state, skill, points, events) {
  const level = train(state, skill, points);
  if (!level) return;
  (state.run.tally.skills ??= {})[skill] = level; // the levels reached, for the summary
  events.push({ type: 'skill', id: skill, level });
}

const isForRig = ({ id, inst }) => !inst && RIG_TYPES.includes(ITEMS[id].type);

/** Puts a stack in the rig. Returns how many were `kept` and `left`, and what was `dropped` for them. */
function putInRig(state, { id, n, rounds }) {
  const { rig } = state.run;
  const before = [...rig.stacks];
  const kept = addToRig(rig, id, n, carriedGuns(state), rounds);
  return { kept, left: n - kept, dropped: before.filter((stack) => !rig.stacks.includes(stack)) };
}

/** The same for the pack, where less rare things are dropped if need be. `started` is how many new stacks it took. */
function putInPack({ run, orders }, { id, n, inst }) {
  const stacks = () => run.pack.stacks.filter((stack) => stack.id === id).length;
  const before = stacks();
  const result = addToPack(run.pack, { id, n, inst }, { keep: orders.keep, loadoutIds: run.brought.pack.map((stack) => stack.id) });
  return { ...result, started: stacks() - before };
}

/** The XP for a kept item: for each stack it started in the pack, and more the first time ever. */
function awardFind(state, id, started, events) {
  const xp = XP.item[ITEMS[id].rarity] * (started + (state.seen[id] ? 0 : XP.firstFind));
  state.seen[id] = true;
  if (xp) award(state, xp, events);
}
