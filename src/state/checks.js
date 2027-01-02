// What a save has to have before the game can use it, and taking out what this version does not know.

import { PARTS } from '../data/balance.js';
import { GEAR } from '../data/gear.js';
import { GUNS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { MAPS } from '../data/maps.js';
import { MASTERIES, SKILLS } from '../data/skills.js';
import { isValid } from '../sim/grid.js';
import { rigStacks } from '../sim/rig.js';
import { DEEPER_CHOICES, isPiece, roomData } from '../sim/rooms.js';
import { PHASES } from '../sim/run.js';
import { isUnderWay } from '../sim/search.js';
import { isCount, MAG_IDS } from '../sim/storage.js';

export const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
export const isObjectOrNull = (value) => value === null || isObject(value);
export const isSpot = (value) => Array.isArray(value) && value.length === 2 && value.every((n) => typeof n === 'number');
export const areNumbers = (object, keys) => keys.every((key) => typeof object[key] === 'number');
export const isWhole = (n) => Number.isSafeInteger(n) && n >= 0;
export const areCounts = (object, keys) => keys.every((key) => isWhole(object[key]));

const hasId = (list, wanted) => list.some(({ id }) => id === wanted);
const isItem = (id) => Object.hasOwn(ITEMS, id);

/** Whether a run has what the runner is busy with: the container, the room, the guards, the med or the meal. */
export function isBusyWith({ phase, target, search, fight, doing, containers, groups, rooms = [] }) {
  if (target !== null && target !== 'exit' && !hasId(containers, target) && !hasId(rooms, target)) return false;
  if (phase === 'open') return hasId(containers, target);
  if (phase === 'identify') return isUnderWay(search);
  if (phase === 'fight') return fight !== null && hasId(groups, fight.group);
  if (phase === 'treat') return doing !== null && isItem(doing.med);
  if (phase === 'eat') return doing !== null && isItem(doing.id);
  return true;
}

// The largest bag is far smaller. Anything huge would take forever to look through.
const isSide = (n) => Number.isInteger(n) && n > 0 && n <= 16;

/** Whether a search is of something on the map, and the next stack in it is there and not known yet. */
function isSearch({ from, group, w, h, stacks, next, interrupted }, run) {
  return (from === null ? hasId(run.groups, group) : hasId(run.containers, from))
    && [w, h].every(isSide)
    && Array.isArray(stacks) && stacks.every(({ known }) => typeof known === 'boolean')
    && (next === null || (Number.isInteger(next) && stacks[next]?.known === false))
    && (interrupted === undefined || isSearch(interrupted, run));
}

/** Whether the way out can be followed, and the guards have a post to walk from. Older saves have neither. */
function isWay({ leftAt, way, groups }) {
  return ((leftAt ?? null) === null || typeof leftAt === 'number')
    && ((way ?? null) === null || (isObject(way) && Array.isArray(way.points) && way.points.every(isSpot)))
    && Array.isArray(groups) && groups.every(({ post }) => post === undefined || (isObject(post) && areNumbers(post, ['x', 'y', 'from'])));
}

/** Whether a run has everything it is played from. What is in its lists, stats and fight is mostly not checked. */
function isRun(run) {
  const { map, phase, now, pos, leaving, pack, rig, found, brought, tally } = run;
  return areNumbers(run, ['rng', 't', 'timer', 'startXp'])
    && Object.hasOwn(MAPS, map)
    && Object.hasOwn(PHASES, phase) && typeof now === 'string'
    && isSpot(pos) && (run.leftFrom === null || isSpot(run.leftFrom))
    && (run.area === null || typeof run.area === 'number')
    && (leaving === null || typeof leaving === 'string')
    && isWay(run)
    && ['skipped', 'kitLoad', 'stats'].every((key) => isObject(run[key]))
    && ['fight', 'doing', 'search'].every((key) => isObjectOrNull(run[key]))
    && ['containers', 'groups'].every((key) => Array.isArray(run[key]))
    && (run.rooms === undefined || Array.isArray(run.rooms)) // not in older saves
    && isBusyWith(run)
    && (run.search === null || isSearch(run.search, run))
    && [pack, rig].every((bag) => isObject(bag) && [bag.w, bag.h].every(isSide) && Array.isArray(bag.stacks))
    && Array.isArray(rig.held)
    && isObject(found) && areCounts(found, ['cash', 'coins'])
    && isObject(brought) && Array.isArray(brought.pack) && Array.isArray(brought.rig)
    && (run.inGuns === undefined || Array.isArray(run.inGuns)) // not in older saves
    && isObject(tally) && areNumbers(tally, ['kills', 'xp']);
}

const isPart = (part) => isObject(part) && areNumbers(part, ['hp', 'max', 'bleed'])
  && typeof part.broken === 'boolean' && typeof part.zero === 'boolean';

/** Whether there are points for every skill and mastery, and none below 0. */
const hasSkills = ({ skills, masteries }) => [[skills, SKILLS], [masteries, MASTERIES]]
  .every(([points, table]) => isObject(points) && Object.keys(table).every((id) => typeof points[id] === 'number' && points[id] >= 0));

/** Whether there is a list of rounds for magazines in storage. What is in it is checked by isFilledSoundly. */
const hasFilled = ({ filled, loading }) => isObject(filled) && Object.values(filled).every(Array.isArray)
  && typeof loading === 'number' && loading >= 0;

const isNameOrNull = (value) => value === null || typeof value === 'string';

/** What was taken in a room, as in rooms.js. */
const areFinds = (finds) => isObject(finds) && isObject(finds.items) && Array.isArray(finds.equipment) && areCounts(finds, ['cash', 'coins']);

/** Whether a run says what the runner has of every inner room, and which one they are in. */
const hasRooms = ({ rooms, pieces, room, turnedBack, skipping, leaving, cleared }) => Array.isArray(rooms)
  && rooms.every((each) => isObject(each) && typeof each.open === 'boolean' && (!each.open || areFinds(each.finds)))
  && isObject(pieces) && areCounts(pieces, Object.keys(pieces))
  && (room === null || hasId(rooms, room)) && isNameOrNull(turnedBack)
  && (cleared === null ? ![leaving, turnedBack].includes('room') : hasId(rooms, cleared))
  && Array.isArray(skipping) && skipping.every((each) => isObject(each) && hasId(rooms, each.room) && areNumbers(each, ['left']));

/** Whether the fields the game cannot do without are there. Items inside them are not checked. */
export function isState(state, isRunOk = isRun) {
  const { body, orders } = state;
  return areNumbers(state, ['uid', 'rng', 'at', 'cash', 'coins', 'xp', 'streak'])
    && ['seen', 'equipped', 'items'].every((key) => isObject(state[key]))
    && ['equipment', 'cells'].every((key) => Array.isArray(state[key]))
    && ['loadout', 'run', 'last'].every((key) => isObjectOrNull(state[key]))
    && (state.run === null || isRunOk(state.run))
    && (state.version < 3 || (hasSkills(state) && hasFilled(state)))
    && (state.version < 4 || (DEEPER_CHOICES.includes(orders?.deeper) && (state.run === null || hasRooms(state.run))))
    && typeof state.again === 'boolean'
    && (state.againOff === null || typeof state.againOff === 'string')
    && isObject(body) && areNumbers(body, ['food', 'water', 'painkiller', 'mend'])
    && isObject(body.parts)
    && PARTS.every((name) => isPart(body.parts[name]))
    && isObject(orders) && areNumbers(orders, ['leaveAt'])
    && Array.isArray(orders.keep?.ids) && Array.isArray(orders.keep?.types);
}

// --- What this version does not know ---

const isEquipment = (id) => Object.hasOwn(GUNS, id) || Object.hasOwn(GEAR, id);

function dropKeys(object, isWanted) {
  for (const [key, value] of Object.entries(object ?? {})) if (!isWanted(key, value)) delete object[key];
}

function dropFrom(list, isWanted) {
  for (let i = (list ?? []).length - 1; i >= 0; i--) if (!isWanted(list[i])) list.splice(i, 1);
}

/** The container or drops of a run, and what was interrupted for them. Version 1 has none. */
function searchesOf(run) {
  const searches = [];
  for (let search = run?.search; search; search = search.interrupted) searches.push(search);
  return searches;
}

function firstUnknown({ stacks }) {
  const index = stacks.findIndex(({ known }) => !known);
  return index === -1 ? null : index;
}

/** Whether a piece is for a room that the run has. */
const opensRoom = ({ map, rooms = [] }, { id: piece }) => rooms.some(({ id }) => roomData({ map }, id)?.piece === piece);

/** Takes out every item, gun, piece of gear and skill with an unknown id, which the screens cannot show. */
export function dropUnknown({ items, filled, seen, equipped, equipment, loadout, orders, last, run, skills, masteries }) {
  const isInst = ({ id }) => isEquipment(id);
  const isStack = ({ id, inst }) => (inst ? inst.id === id && isInst(inst) : isItem(id));
  if (last && 'rooms' in last && !Array.isArray(last.rooms)) last.rooms = [];
  for (const counts of [items, seen, last?.items, run?.brought.kit]) dropKeys(counts, isItem);
  dropKeys(filled, (id) => MAG_IDS.includes(id));
  dropKeys(skills, (id) => Object.hasOwn(SKILLS, id));
  dropKeys(masteries, (id) => Object.hasOwn(MASTERIES, id));
  for (const levels of [last?.skills, run?.tally.skills]) dropKeys(levels, (id) => Object.hasOwn(SKILLS, id) || Object.hasOwn(MASTERIES, id));
  dropFrom(last?.rooms, (room) => isObject(room) && areFinds(room.finds) && Object.hasOwn(MAPS, last.map) && roomData(last, room.id));
  for (const { finds } of last?.rooms ?? []) {
    dropKeys(finds.items, (id, n) => isItem(id) && isCount(n));
    dropFrom(finds.equipment, (inst) => isObject(inst) && isInst(inst));
  }
  const stacks = [
    loadout?.rig, loadout?.pack, run?.pack.stacks, run?.rig.stacks, run?.rig.held, run?.brought.pack, run?.brought.rig, run?.inGuns,
  ];
  for (const list of stacks) dropFrom(list, isStack);
  for (const list of [equipment, last?.equipment, last?.lost]) dropFrom(list, isInst);
  for (const search of searchesOf(run)) {
    dropFrom(search.stacks, (stack) => isStack(stack) && (!isPiece(stack) || opensRoom(run, stack)));
    if (search.next !== null) search.next = firstUnknown(search);
  }
  dropFrom(orders.keep.ids, isItem);
  dropKeys(loadout?.gear, (slot, gear) => isInst(gear));
  for (const [slot, inst] of Object.entries(equipped)) if (inst && !isInst(inst)) equipped[slot] = null;
}

/** Counts of used items without what is unknown, or null. They were a list of ids until 2026-12-29. */
function soundUses(uses) {
  const entries = Array.isArray(uses) ? uses.map((id) => [id, 1]) : isObject(uses) ? Object.entries(uses) : [];
  const sound = entries.filter(([id, n]) => typeof id === 'string' && isItem(id) && isCount(n));
  return sound.length ? Object.fromEntries(sound) : null;
}

/** Puts right the records of what was used at home. They are only for telling, so none makes a save bad. */
export function mendUses(state) {
  for (const [holder, key] of [[state, 'healedWith'], [state.run, 'usedBefore'], [state.last, 'usedBefore']]) {
    if (!holder || !(key in holder)) continue;
    const uses = soundUses(holder[key]);
    if (uses) holder[key] = uses;
    else delete holder[key];
  }
}

/** Whether a stack says how many it holds and, for magazines and cells, how many rounds are in each. */
function isSoundStack({ id, n, inst, rounds }) {
  if (!isCount(n)) return false;
  if (inst || ITEMS[id].type !== 'mag') return true;
  return rounds.length === n && rounds.every((count) => isWhole(count) && count <= ITEMS[id].rounds);
}

/** Whether the rounds in stored magazines can be: none in more magazines than there are, nor more than fit, fullest first. */
export const isFilledSoundly = ({ items, filled }) => Object.entries(filled).every(([id, list]) => (
  list.length <= (items[id] ?? 0)
  && list.every((rounds, i) => isCount(rounds) && rounds <= (i ? list[i - 1] : ITEMS[id].rounds))));

/** Whether every stack of a run is one that can be counted, also those still lying in a container. */
export const hasSoundStacks = (run) => (
  [...run.pack.stacks, ...rigStacks(run.rig), ...searchesOf(run).flatMap(({ stacks }) => stacks)].every(isSoundStack)
);

/** Whether the bags of a run, and what is being searched, hold what is in them, and there is still something to identify. */
export const isPacked = (run) => [run.pack, run.rig, ...searchesOf(run)].every(isValid)
  && (run.phase !== 'identify' || isUnderWay(run.search));

const EDGE = 0.01; // map units
const inset = ([left, top, width, height]) => [left + EDGE, top + EDGE, width - 2 * EDGE, height - 2 * EDGE];
const isWithin = ([x, y], [left, top, width, height]) => x >= left && x <= left + width && y >= top && y <= top + height;

/**
 * Whether the runner is on the map, and in the room they are in, and every container and guard group in its area or
 * inner room. A map can change between versions. Who is in no room is not behind the walls of one, give or take a door.
 */
export function isOnMap({ map, pos, containers, groups, rooms = [], room: inside = null }) {
  const { bounds, areas } = MAPS[map];
  return isWithin(pos, bounds)
    && rooms.every(({ id }) => roomData({ map }, id))
    && (inside === null
      ? !rooms.some(({ id }) => isWithin(pos, inset(roomData({ map }, id).rect)))
      : rooms.find(({ id }) => id === inside).open && isWithin(pos, roomData({ map }, inside).rect))
    && [...containers, ...groups].every(({ x, y, area, room }) => {
      const place = room === undefined ? areas[area] : areas[area]?.rooms.find(({ id }) => id === room);
      return place && isWithin([x, y], place.rect);
    });
}

/** Whether the run can go on with the guns that are left: in a fight, with the one in hand. */
export function canGoOn(state) {
  const { run, equipped } = state;
  return run?.phase !== 'fight' || [null, 'fists'].includes(run.fight.runner.active) || Boolean(equipped[run.fight.runner.active]);
}
