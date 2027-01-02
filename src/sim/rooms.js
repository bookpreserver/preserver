// Inner rooms: closed parts of an area with a door that the area's pieces open. What the runner still lacks, whether
// they would go in and why not, and where the walls and doors are.
//
// run.rooms lists them as { id, area, open }. Once judged, `why` is the reason to skip its door, or null. An open one
// has `finds`, what was taken there: { items: { id: n }, equipment: [uid], cash, coins }. Runs saved before rooms have
// none. run.pieces counts the pieces found, by room, and run.room is the one the runner is in, or null. run.cleared is the
// one they opened last, which is cleared unless they are in it or left it hurt. run.skipping lists the doors that the Now
// line still has to say are skipped, as { room, why, left: seconds }.

import B from '../data/balance.js';
import { GUNS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { MAPS } from '../data/maps.js';
import { shouldLeave, total } from './body.js';
import { carriedGuns } from './equipment.js';
import { isStarving, isWorn, onceTreated } from './fitness.js';
import { loadRound, reloadSize, usableRounds } from './rig.js';
import { handlingOf } from './skills.js';
import { danger, hasRounds } from './world.js';

const { deeper: DEEPER, doors: DOORS, run: RULES } = B;

/** What "Go deeper" can be set to. */
export const DEEPER_CHOICES = ['always', 'healthy', 'never'];

/** A room's entry in the map data, by its id, or undefined if the run's map has no such room. */
export const roomData = ({ map }, wanted) => MAPS[map].areas.flatMap(({ rooms }) => rooms).find(({ id }) => id === wanted);

/** How many pieces the runner still has to find for a room. Runs saved before rooms have no `pieces`. */
export const missing = (run, id) => Math.max(0, roomData(run, id).need - (run.pieces?.[id] ?? 0));

/** Whether a container or guard group is on the area's floor and not in an inner room. */
export const isOutside = ({ room }) => room === undefined;

const roomIn = ({ rooms }, wanted) => rooms.find(({ id }) => id === wanted);

// --- Pieces ---

export const isPiece = ({ id }) => ITEMS[id]?.type === 'piece';

/** The pieces that lie in a container or are carried by a guard group, as stacks. Who never goes deeper leaves them. */
export function piecesIn({ run, orders }, { area, room = 'area', pieces = 0 }) {
  const opens = MAPS[run.map].areas[area].rooms.find(({ from }) => from === room);
  if (!pieces || orders.deeper === 'never' || !roomIn(run, opens?.id)) return [];
  return Array.from({ length: pieces }, () => ({ id: opens.piece, n: 1 }));
}

/** Puts a piece with the others. Always fits. One more than the door needs is no news. */
export function takePiece(run, { id: piece }, events) {
  const { id, need } = run.rooms.map((room) => roomData(run, room.id)).find((room) => room.piece === piece);
  const have = (run.pieces[id] ?? 0) + 1;
  run.pieces[id] = have;
  if (have <= need) events.push({ type: 'piece', room: id, have, need });
}

// --- Whether to go in ---

/** Who leaves for these does not turn back for a door, and this is why. */
const NO_WAY_BACK = { hurt: 'hurt', worn: 'hurt', ammo: 'ammo' };

/** The state as it will be once the runner has treated themselves and loaded what they can fire with. */
function onceReady(state) {
  const { body, rig } = onceTreated(state);
  const equipped = structuredClone(state.equipped);
  const guns = carriedGuns({ equipped });
  while (guns.some((gun) => !hasRounds(rig, gun)) && loadRound(rig, guns));
  return { ...state, body, equipped, run: { ...state.run, rig } };
}

/** Whether every gun has a full reload of its own, counting the loose rounds that can be loaded: that is done first. */
function hasFullReloads({ equipped, run: { rig } }) {
  const guns = carriedGuns({ equipped });
  const need = {};
  for (const gun of guns) need[GUNS[gun.id].ammo] = (need[GUNS[gun.id].ammo] ?? 0) + reloadSize(gun);
  return guns.length > 0 && Object.entries(need).every(([ammo, n]) => usableRounds(rig, guns, ammo) >= n);
}

/**
 * Whether the runner goes into a room: 'go', or why not: 'done', 'never', 'missing' pieces, 'hurt', 'supplies', 'ammo' or
 * 'danger'. Judged as they will be after treating, loading and eating, so that nobody does those first only to find they
 * can't go in.
 */
export function verdict(state, id) {
  const { run, orders } = state;
  if (roomIn(run, id).open) return 'done';
  if (orders.deeper === 'never') return 'never';
  if (missing(run, id)) return 'missing';
  const reason = run.leaving ?? run.turnedBack;
  if (reason in NO_WAY_BACK) return NO_WAY_BACK[reason];
  const ready = onceReady(state);
  const { body, equipped } = ready;
  if (shouldLeave(body, orders.leaveAt)) return 'hurt';
  if (orders.deeper === 'always') return 'go';
  const isBleeding = Object.values(body.parts).some(({ bleed }) => bleed);
  if (isBleeding || total(body) < DEEPER.health || isWorn(ready)) return 'hurt';
  if (isStarving(state)) return 'supplies';
  if (!hasFullReloads(ready)) return 'ammo';
  const group = run.groups.find(({ room, done }) => room === id && !done);
  const risk = group ? danger(equipped, body, ready.run.rig, group, handlingOf(state)) : 0;
  return risk > RULES.dangerLimit ? 'danger' : 'go';
}

const isReady = (run, { id, open }) => !open && !missing(run, id);

/** Judges every door the runner has the pieces for. Says so when one is skipped, or for another reason than before. */
export function judgeRooms(state, events) {
  const { run } = state;
  for (const room of run.rooms.filter((each) => isReady(run, each))) {
    const found = verdict(state, room.id);
    const why = found === 'go' ? null : found;
    const before = room.why ?? null;
    room.why = why;
    if (why === before) continue;
    run.skipping = run.skipping.filter((each) => each.room !== room.id);
    if (!why) continue;
    run.skipping.push({ room: room.id, why, left: DEEPER.tell });
    events.push({ type: 'skippedRoom', room: room.id, why });
  }
}

/** Whether the runner would go into some room now. */
export const wouldGoDeeper = (state) => state.run.rooms.some(({ id }) => verdict(state, id) === 'go');

/** The closed room to go to now, as judged last, or null. One behind the room the runner is in comes first. */
export function nextRoom(run) {
  const open = run.rooms.filter((room) => isReady(run, room) && !room.why).map(({ id }) => id);
  return open.find((id) => roomData(run, id).from === run.room) ?? open[0] ?? null;
}

// --- Walls and doors ---

/** The ground that all rooms of a run take up. Nobody walks over it from outside, as their only way in is the door. */
export const wallsOf = (run) => run.rooms.map(({ id }) => roomData(run, id).rect);

/** The room that a room's door leads to on its other side, or null for the area's floor. */
export const roomBefore = (run, id) => {
  const { from } = roomData(run, id);
  return from === 'area' ? null : from;
};

/** The room whose door the runner goes through next on the way to their target, in or out, or null if there is none. */
export function doorAhead(run) {
  const { room, target, containers } = run;
  const isDoor = Boolean(roomData(run, target));
  const side = isDoor ? roomBefore(run, target) : containers.find(({ id }) => id === target)?.room ?? null;
  if (room !== side) return room ?? side;
  return isDoor ? target : null;
}

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

/** The nearest spot that is a step away from the walls. */
const offTheWalls = ([left, top, width, height], [x, y]) => [
  clamp(x, left + DOORS.step, left + width - DOORS.step), clamp(y, top + DOORS.step, top + height - DOORS.step),
];

/** The spot on the area's floor right in front of a room's door. */
export function doorstep(run, id) {
  const { door, rect } = roomData(run, id);
  return offTheWalls(rect, door).map((n, i) => 2 * door[i] - n);
}

/** The points of a walk inside the room the runner is in: straight off a door, across, then up or down, and straight to one. */
export function wayWithin(run, to) {
  const { rect } = roomData(run, run.room);
  const [start, end] = [offTheWalls(rect, run.pos), offTheWalls(rect, to)];
  return [start, [end[0], start[1]], end, to];
}
