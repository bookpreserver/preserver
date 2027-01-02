// A run's map: where containers and guards are, what they hold, and how dangerous a fight would be.

import B from '../data/balance.js';
import { CONTAINERS, LOCKED, MAPS } from '../data/maps.js';
import { GUARDS } from '../data/guards.js';
import { GUNS } from '../data/guns.js';
import { GEAR } from '../data/gear.js';
import { ITEMS } from '../data/items.js';
import { chance, int, next, pick, weighted } from './rng.js';
import { carriedGuns, makeGear, makeGun, runnerStats } from './equipment.js';
import { firepower, killTime, through } from './firepower.js';
import { canReload } from './rig.js';

const [UNCOMMON, RARE] = [1, 2];
const { loot: LOOT, world: PLACE, danger: DANGER, body: BODY } = B;

const [LOCK_SEED, ROOM_SEED] = [0x5bf03635, 0x3c6ef372]; // any numbers will do

// --- Layout ---

/** How far a spot is from the nearest one taken, or 0 once it is no more than `least`, which nobody asks about. */
function clearance({ x, y }, taken, least) {
  let room = Infinity;
  for (const other of taken) {
    const away = Math.hypot(x - other.x, y - other.y);
    if (away <= least) return 0;
    if (away < room) room = away;
  }
  return room;
}

/** A random spot in the area that keeps its distance from the others, or the best one tried. */
function findSpot(src, [left, top, width, height], taken, { edge, gap, tries }) {
  const along = (start, length) => Math.round((start + edge + next(src) * (length - 2 * edge)) * 10) / 10;
  let best = null;
  let bestRoom = -1;
  for (let n = 0; n < tries && bestRoom < gap; n++) {
    const spot = { x: along(left, width), y: along(top, height) };
    const room = clearance(spot, taken, bestRoom);
    if (room > bestRoom) [best, bestRoom] = [spot, room];
  }
  return best;
}

/**
 * Locks some containers, but never one that is sure to hold something. This has its own randomness, so that locks change
 * nothing else on the map or in what is found there.
 */
function lockSome({ rng }, containers) {
  const src = { rng: (rng ^ LOCK_SEED) >>> 0 };
  for (const box of containers) if (CONTAINERS[box.type].lock && chance(src, LOCKED.share) && !box.stocks) box.locked = true;
}

/** The guards of one group, at full health. */
const rollGuards = (src, minSize, maxSize, weights) => Array.from({ length: int(src, minSize, maxSize) }, () => {
  const kind = weighted(src, weights);
  return { kind, hp: GUARDS[kind].hp };
});

/** Hides a room's pieces among what may hold one: each in a place of its own, if there are enough that are not locked. */
function hidePieces(src, { need, spare }, holders) {
  const open = holders.filter(({ locked }) => !locked);
  for (let n = need + int(src, ...spare); n > 0; n--) {
    const empty = open.filter(({ pieces }) => !pieces);
    const holder = pick(src, empty.length ? empty : open);
    holder.pieces = (holder.pieces ?? 0) + 1;
  }
}

/**
 * Adds the inner rooms to a world, with what is in them, and hides their pieces. Like locks, this has its own
 * randomness, so that rooms change nothing else. Returns the rooms, all closed.
 */
function addRooms({ rng }, mapId, { containers, groups }, newId) {
  const src = { rng: (rng ^ ROOM_SEED) >>> 0 };
  const rooms = MAPS[mapId].areas.flatMap((area, index) => area.rooms.map((room) => ({ ...room, area: index })));
  for (const { id, area, rect: [left, top, width, height], spots, containers: types, guards: [, , ...squad] } of rooms) {
    const free = [...spots];
    for (const type of Object.entries(types).flatMap(([kind, count]) => Array(count).fill(kind))) {
      const [[x, y]] = free.splice(int(src, 0, free.length - 1), 1);
      containers.push({ id: newId(), area, room: id, type, x, y, open: false });
    }
    const middle = { x: left + width / 2, y: top + height / 2 };
    groups.push({ id: newId(), area, room: id, ...middle, guards: rollGuards(src, ...squad), done: false });
  }
  for (const room of rooms) {
    const from = room.from === 'area' ? undefined : room.from;
    hidePieces(src, room, [...containers, ...groups].filter((each) => each.area === room.area && each.room === from));
  }
  return rooms.map(({ id, area }) => ({ id, area, open: false }));
}

/**
 * Lays out every area of the map afresh. `area` is the index into the map's areas. Containers and groups in an inner
 * room have its id as `room`, and those that hide some of a room's pieces say how many in `pieces`.
 */
export function buildWorld(src, mapId) {
  const containers = [];
  const groups = [];
  let id = 0;
  MAPS[mapId].areas.forEach((area, index) => {
    const boxes = [];
    for (const [type, count] of Object.entries(area.containers)) {
      for (let n = 0; n < count; n++) {
        const spot = findSpot(src, area.rect, boxes, PLACE.containers);
        boxes.push({ id: ++id, area: index, type, ...spot, open: false });
      }
    }
    if (area.stocks) pick(src, boxes).stocks = area.stocks;
    containers.push(...boxes);

    const [minGroups, maxGroups, minSize, maxSize, weights] = area.guards;
    const squads = [];
    for (let n = int(src, minGroups, maxGroups); n > 0; n--) {
      const spot = findSpot(src, area.rect, squads, PLACE.groups);
      squads.push({ id: ++id, area: index, ...spot, guards: rollGuards(src, minSize, maxSize, weights), done: false });
    }
    groups.push(...squads);
  });
  lockSome(src, containers);
  const rooms = addRooms(src, mapId, { containers, groups }, () => ++id);
  return { containers, groups, rooms };
}

// --- Loot ---

const nothing = () => ({ items: [], equipment: [], cash: 0, coins: 0 });

const partLoad = (src, size, max) => int(src, Math.ceil(size * LOOT.minLoad), max);

/** A cell or magazine as found, with some rounds in it. */
function foundMag(src, id) {
  const { rounds } = ITEMS[id];
  return { id, n: 1, rounds: [partLoad(src, rounds, rounds)] };
}

/** The ammo kind of an ammo or magazine find: a carried gun's, or one the side uses. */
function supplyAmmo(src, state, side, mag) {
  const fits = (ammo) => !(mag && ammo === 'shell');
  const carried = carriedGuns(state).map(({ id }) => GUNS[id].ammo).filter(fits);
  if (carried.length && chance(src, LOOT.matchGun)) return pick(src, carried);
  const weights = Object.entries(LOOT.sideAmmo[side]).filter(([ammo]) => fits(ammo));
  return weighted(src, Object.fromEntries(weights));
}

/** Loose rounds. Cells are never loose: they come as one cell. */
function foundRounds(src, ammo) {
  if (ammo === 'cell') return foundMag(src, 'cell');
  return { id: `r_${ammo}`, n: int(src, ...LOOT.rounds[ammo]) };
}

function foundSpare(src, ammo) {
  if (ammo === 'cell') return foundMag(src, 'cell');
  return foundMag(src, chance(src, LOOT.extendedMag) ? `m_${ammo}_x` : `m_${ammo}`);
}

function rollSupplies(src, state, type, side) {
  const odds = LOOT.supplies[type] ?? {};
  const items = [];
  if (chance(src, odds.ammo ?? 0)) items.push(foundRounds(src, supplyAmmo(src, state, side, false)));
  if (chance(src, odds.mag ?? 0)) items.push(foundSpare(src, supplyAmmo(src, state, side, true)));
  if (chance(src, odds.med ?? 0)) items.push({ id: weighted(src, LOOT.meds), n: 1 });
  return items;
}

const luckyWeight = (weight, rarity, luck) => weight * (1 + luck * rarity * LOOT.luckPerRarity);

/** One item from a loot table. `bias` multiplies weights by item type. */
function rollItem(src, table, bias, luck) {
  const weights = Object.entries(table).map(([id, weight]) => {
    const { rarity, type } = ITEMS[id];
    return [id, luckyWeight(weight, rarity, luck) * (bias[type] ?? 1)];
  });
  return { id: weighted(src, Object.fromEntries(weights)), n: 1 };
}

const areaIndex = (area) => Object.values(MAPS)
  .map(({ areas }) => areas.indexOf(area))
  .find((index) => index >= 0) ?? 0;

function equipmentRarity(src, area, luck) {
  const deeper = 1 + areaIndex(area) * LOOT.areaRarity;
  const weights = LOOT.equipmentRarity.map((weight, rarity) => (
    luckyWeight(weight, rarity, luck) * (rarity >= 2 ? deeper : 1)
  ));
  return Number(weighted(src, { ...weights }));
}

const withinReach = (table, area) => Object.keys(table).filter((id) => table[id].level <= area.level + LOOT.levelReach);

/** A gun as a container in this area holds it. */
export function foundGun(state, src, area, luck) {
  const id = pick(src, withinReach(GUNS, area));
  const gun = makeGun(state, src, id, equipmentRarity(src, area, luck));
  const { size } = gun.loaded;
  gun.loaded.rounds = partLoad(src, size, size - 1);
  return gun;
}

/** How many finds a locked container of an area has on top of the usual. */
export const findsIn = (area) => area?.finds ?? LOCKED.finds;

/** Something from a loot table with a rarity for which `isRight` holds. */
const rollFind = (src, loot, bias, luck, isRight) => (
  rollItem(src, Object.fromEntries(Object.entries(loot).filter(([id]) => isRight(ITEMS[id].rarity))), bias, luck));

/**
 * What a container holds. `area` is its entry in the map data and `luck` the runner's own. One in an inner room has the
 * loot of the room, and otherwise what its area gives. A locked one has finds on top of the usual, and `extra` is the
 * chance of one more, a Rare one.
 * Loose rounds are `{ id, n }`; magazines and cells also list the `rounds` in each.
 */
export function rollContainer(src, state, container, area, luck, extra = 0) {
  const type = CONTAINERS[container.type];
  const { loot } = area.rooms.find(({ id }) => id === container.room) ?? area;
  const total = luck + (type.luck ?? 0);
  const found = nothing();
  const isSparse = !container.locked && chance(src, type.sparse);
  const count = int(src, ...(isSparse ? LOOT.sparseItems : type.items));
  // The guaranteed item is there even in a nearly empty container.
  if (container.stocks) {
    const table = Object.entries(loot).filter(([id]) => ITEMS[id].type === container.stocks);
    found.items.push(rollItem(src, Object.fromEntries(table), type.bias, total));
  }
  if (!isSparse) {
    found.items.push(...rollSupplies(src, state, container.type, area.side));
    if (chance(src, type.gear * LOOT.gearChance)) {
      const id = pick(src, withinReach(GEAR, area));
      found.equipment.push(makeGear(state, src, id, equipmentRarity(src, area, total)));
    }
    if (chance(src, type.gun)) found.equipment.push(foundGun(state, src, area, total));
    if (type.cash) found.cash = int(src, ...type.cash);
    if (type.coins) found.coins = int(src, ...type.coins);
  }
  // Loot makes up the rest.
  while (found.items.length + found.equipment.length < count) {
    found.items.push(rollItem(src, loot, type.bias, total));
  }
  if (container.locked) {
    const addFind = (isRight) => found.items.push(rollFind(src, loot, type.bias, total, isRight));
    for (let n = 0; n < findsIn(area); n++) addFind((rarity) => rarity >= UNCOMMON);
    if (chance(src, extra)) addFind((rarity) => rarity === RARE);
  }
  return found;
}

// Cells are their own magazine and shells have none.
const MAG_FED = ['pistol', 'light', 'heavy'];

/** A guard's magazine, never full. */
function droppedMag(src, id) {
  const { rounds } = ITEMS[id];
  return { id, n: 1, rounds: [partLoad(src, rounds, rounds - 1)] };
}

/** What downed guards leave behind. `guards` lists them as `{ kind }`, as in a group. */
export function rollDrops(src, state, guards) {
  const found = nothing();
  for (const { kind } of guards) {
    const { drop, ammo, coins } = GUARDS[kind];
    if (chance(src, drop.chance)) found.items.push({ id: drop.id, n: 1 });
    if (ammo && chance(src, ammo.chance)) found.items.push(foundRounds(src, ammo.type));
    if (MAG_FED.includes(ammo?.type) && chance(src, LOOT.guardMag)) found.items.push(droppedMag(src, `m_${ammo.type}`));
    if (chance(src, coins)) found.coins += 1;
  }
  return found;
}

// --- Danger ---

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

/** Whether there is something to fire, in the gun or ready to go into it. */
export const hasRounds = (rig, gun) => (gun.loaded?.rounds ?? 0) >= GUNS[gun.id].use || canReload(rig, gun);

/** Seconds until the head or the chest gives out, whichever is sooner. */
function survivalTime(body, stats, guards) {
  const shares = Object.values(BODY.hitShare).reduce((sum, share) => sum + share, 0);
  return Math.min(...['head', 'chest'].map((part) => {
    let incoming = 0;
    for (const { kind } of guards) {
      const { dmg, rate, acc, ap } = GUARDS[kind];
      incoming += (dmg * acc / rate) * Math.max(DANGER.minThrough, through(stats.block[part], ap));
    }
    const perSecond = incoming * DANGER.guardDamage * (BODY.hitShare[part] / shares);
    return Math.max(1, body.parts[part].hp) / perSecond;
  }));
}

/**
 * How a fight with the group would go: 1 is the limit, and higher is worse. Always finite and above 0. `handling` is
 * from skills.js.
 */
export function danger(equipped, body, rig, group, handling) {
  const stats = runnerStats(equipped);
  const guards = group.guards.filter(({ hp }) => hp > 0);
  const guns = carriedGuns({ equipped }).filter((gun) => hasRounds(rig, gun));
  const options = guns.length ? guns : [null]; // null is bare hands
  const toKill = Math.min(...options.map((gun) => killTime(firepower(gun, body, stats, handling), guards)));
  return clamp(DANGER.scale * toKill / survivalTime(body, stats, guards), DANGER.min, DANGER.max);
}

// --- Paths: across first, then down ---

export function pathLength([ax, ay], [bx, by]) {
  return Math.abs(bx - ax) + Math.abs(by - ay);
}

/** The point `dist` along the path, stopping at either end. */
export function pathPoint([ax, ay], [bx, by], dist) {
  const across = Math.abs(bx - ax);
  const gone = clamp(dist, 0, pathLength([ax, ay], [bx, by]));
  if (gone <= across) return [ax + Math.sign(bx - ax) * gone, ay];
  return [bx, ay + Math.sign(by - ay) * (gone - across)];
}

/**
 * The points a runner at `from` still walks by, straight from one to the next, ending where they are going. On the
 * way out those lead round guards, otherwise along the path. To a door, in a room or out of one they end at the next
 * door, or at what is searched. Empty if they are not going anywhere.
 */
export function wayPoints({ map, containers, target, way }, from) {
  if (way?.to === target && way.points.length) return way.points;
  const box = containers.find(({ id }) => id === target);
  if (!box && target !== 'exit') return [];
  const [x, y] = box ? [box.x, box.y] : MAPS[map].exit;
  return [[x, from[1]], [x, y]];
}

/** The point's nearest spot on the path: how far `along` it that is, and how far `off` it the point is. */
export function pathOffset([x, y], [ax, ay], [bx, by]) {
  const across = Math.abs(bx - ax);
  const nearX = clamp(x, Math.min(ax, bx), Math.max(ax, bx));
  const nearY = clamp(y, Math.min(ay, by), Math.max(ay, by));
  const flat = { along: Math.abs(nearX - ax), off: Math.hypot(x - nearX, y - ay) };
  const upright = { along: across + Math.abs(nearY - ay), off: Math.hypot(x - bx, y - nearY) };
  return upright.off < flat.off ? upright : flat;
}
