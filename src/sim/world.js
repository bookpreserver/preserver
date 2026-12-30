// A run's map: where containers and guards are, what they hold, and how dangerous a fight would be.

import B from '../data/balance.js';
import { CONTAINERS, MAPS } from '../data/maps.js';
import { GUARDS } from '../data/guards.js';
import { GUNS } from '../data/guns.js';
import { GEAR } from '../data/gear.js';
import { ITEMS } from '../data/items.js';
import { chance, int, next, pick, weighted } from './rng.js';
import { carriedGuns, gunStats, makeGear, makeGun, runnerStats } from './equipment.js';
import { aimOf, FISTS, reloadTime } from './fight.js';
import { canReload, reloadSize } from './rig.js';

const { loot: LOOT, world: PLACE, fight: FIGHT, danger: DANGER, perk: PERK, body: BODY } = B;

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

/** Lays out every area of the map afresh. `area` is the index into the map's areas. */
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
      const guards = Array.from({ length: int(src, minSize, maxSize) }, () => {
        const kind = weighted(src, weights);
        return { kind, hp: GUARDS[kind].hp };
      });
      squads.push({ id: ++id, area: index, ...spot, guards, done: false });
    }
    groups.push(...squads);
  });
  return { containers, groups };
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

/** One item from the area's table. `bias` multiplies weights by item type. */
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

/**
 * What a container holds. `area` is its entry in the map data and `luck` the runner's own.
 * Loose rounds are `{ id, n }`; magazines and cells also list the `rounds` in each.
 */
export function rollContainer(src, state, container, area, luck) {
  const type = CONTAINERS[container.type];
  const total = luck + (type.luck ?? 0);
  const found = nothing();
  const isSparse = chance(src, type.sparse);
  const count = int(src, ...(isSparse ? LOOT.sparseItems : type.items));
  // The guaranteed item is there even in a nearly empty container.
  if (container.stocks) {
    const table = Object.entries(area.loot).filter(([id]) => ITEMS[id].type === container.stocks);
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
    found.items.push(rollItem(src, area.loot, type.bias, total));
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
const through = (arm, ap) => 1 - Math.max(0, arm - ap);

const hasRounds = (rig, gun) => (gun.loaded?.rounds ?? 0) >= GUNS[gun.id].use || canReload(rig, gun);

/** The aim lost to recoil on average over this many pulls in a row, as it climbs evenly to its limit. */
function averageKick({ recoil, rate }, handling, pulls) {
  const { max, recover } = FIGHT.recoil;
  const climb = recoil * (1 - handling.recoil) - recover * rate; // from one pull to the next
  const most = max - recover * rate;
  if (climb <= 0) return 0;
  const last = climb * (pulls - 1);
  return last <= most ? last / 2 : most * (1 - most / last / 2);
}

/** Average damage per second before guard armor, over a full magazine and the reload once it is empty. */
function firepower(inst, body, stats, handlingFor) {
  const gun = inst ? gunStats(inst) : FISTS;
  const handling = handlingFor(gun);
  let seconds = gun.rate;
  let kick = 0;
  if (inst) {
    const size = reloadSize(inst);
    const pulls = size / (gun.use * gun.burst * (gun.perks.has('saver') ? 1 - PERK.saver : 1));
    seconds += (reloadTime(gun, stats, body, handling, true) * (gun.tube ? size : 1)) / pulls;
    kick = averageKick(gun, handling, pulls);
  }
  const acc = aimOf(gun, stats, body, handling, kick);
  const perPull = gun.dmg * gun.pellets * gun.burst * acc * (1 + gun.crit * (FIGHT.crit - 1));
  return { dps: perPull / seconds, ap: gun.ap, pierce: Boolean(gun.pierce) };
}

/** Seconds to bring the guards down. A piercing gun works on all of them at once. */
function killTime({ dps, ap, pierce }, guards) {
  const times = guards.map(({ kind, hp }) => hp / (dps * through(GUARDS[kind].arm, ap)));
  return pierce ? Math.max(0, ...times) : times.reduce((sum, time) => sum + time, 0);
}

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
 * way out those lead round guards, otherwise along the path. Empty if they are not going anywhere.
 */
export function wayPoints({ map, containers, target, leaving, way }, from) {
  if (leaving && way?.to === target && way.points.length) return way.points;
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
