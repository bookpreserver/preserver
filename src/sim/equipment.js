// Gun and gear instances: rarity, perks, bonuses and the stats they add up to.

import B, { PARTS } from '../data/balance.js';
import { GUNS, GUN_PERKS } from '../data/guns.js';
import { GEAR, GEAR_PERKS } from '../data/gear.js';
import { ITEMS } from '../data/items.js';
import { CONTAINERS, LOCKED } from '../data/maps.js';
import { pick } from './rng.js';

// Which way each stat improves: 1 means higher is better, -1 lower.
const GUN_BONUS = { dmg: 1, rate: -1, acc: 1, ap: 1, reload: -1, crit: 1 };
const GEAR_BONUS = {
  block: 1, acc: 1, walk: 1, reload: -1, searchAll: -1, extra: 1,
  rigGrid: 1, packGrid: 1, fractureLeg: -1,
};

// The stats that can slow the runner down, and when they do.
const PENALTIES = { walk: (n) => n < 1, reload: (n) => n > 1, searchAll: (n) => n > 1 };

const penalties = (stats) => Object.keys(PENALTIES).filter((key) => key in stats && PENALTIES[key](stats[key]));

export const definition = (id) => GUNS[id] ?? GEAR[id];

export const carriedGuns = ({ equipped }) => [equipped.primary, equipped.sidearm].filter(Boolean);

function rollPerks(src, offered, count) {
  const left = [...offered];
  const perks = [];
  while (perks.length < count && left.length) {
    const perk = pick(src, left);
    left.splice(left.indexOf(perk), 1);
    perks.push(perk);
  }
  return perks;
}

/** Uncommon items get a bonus, and so does an item with too few perks to offer. */
function make(state, src, id, rarity, offered, bonusStats) {
  const count = B.rarity.perks[rarity];
  const perks = rollPerks(src, offered, count);
  const earnsBonus = rarity === 1 || perks.length < count;
  const bonus = earnsBonus && bonusStats.length ? pick(src, bonusStats) : null;
  return { uid: state.uid++, id, rarity, perks, bonus, kit: false };
}

function fullLoad(gun) {
  const size = gun.tube ?? ITEMS[gun.ammo === 'cell' ? 'cell' : `m_${gun.ammo}`].rounds;
  return { size, rounds: size };
}

export function makeGun(state, src, id, rarity) {
  const gun = GUNS[id];
  const stats = Object.keys(GUN_BONUS).filter((key) => gun[key]); // no bonus on a stat of 0
  const inst = make(state, src, id, rarity, Object.keys(GUN_PERKS), stats);
  return { ...inst, loaded: fullLoad(gun) };
}

export function makeGear(state, src, id, rarity) {
  const gear = GEAR[id];
  const offered = Object.keys(GEAR_PERKS).filter((key) => {
    const perk = GEAR_PERKS[key];
    if (perk.needsPenalty && !penalties(gear).length) return false;
    return perk.fits.includes(gear.slot) && (!perk.size || perk.size === gear.size);
  });
  const stats = Object.keys(GEAR_BONUS).filter((key) => key in gear);
  return make(state, src, id, rarity, offered, stats);
}

function improve(key, value, direction) {
  if (key === 'rigGrid' || key === 'packGrid') return [value[0], value[1] + B.rarity.bonusRows];
  const factor = 1 + direction * B.rarity.bonus;
  const scale = (n) => n * factor;
  return typeof value === 'object' ? mapValues(value, scale) : scale(value);
}

function mapValues(object, fn) {
  return Object.fromEntries(Object.entries(object).map(([key, value]) => [key, fn(value)]));
}

/** The gun's table entry with rarity, bonus and stat perks applied. Other perks are left to the fight. */
export function gunStats(inst) {
  const stats = { ...GUNS[inst.id], perks: new Set(inst.perks) };
  stats.dmg *= B.rarity.mult[inst.rarity];
  if (inst.bonus) stats[inst.bonus] = improve(inst.bonus, stats[inst.bonus], GUN_BONUS[inst.bonus]);
  if (stats.perks.has('fast')) stats.reload *= B.perk.fast;
  if (stats.perks.has('ap')) stats.ap += B.perk.ap;
  stats.ap = Math.min(1, stats.ap);
  return stats;
}

/** One piece of gear's stats with rarity, bonus and the light perk applied. */
export function gearStats(inst) {
  const stats = { ...GEAR[inst.id] };
  if (stats.block) stats.block = mapValues(stats.block, (n) => n * B.rarity.mult[inst.rarity]);
  if (stats.extra) stats.extra *= LOCKED.extra[inst.rarity];
  // Older tools can have the bonus `search`, which does nothing any more.
  if (inst.bonus in GEAR_BONUS) stats[inst.bonus] = improve(inst.bonus, stats[inst.bonus], GEAR_BONUS[inst.bonus]);
  if (inst.perks.includes('light')) {
    for (const key of penalties(stats)) stats[key] = 1 + (stats[key] - 1) * B.perk.light;
  }
  return stats;
}

/** The squares a backpack or rig gives, as [width, height], or null for anything else. */
export function gridInside(inst) {
  if (!GEAR[inst.id]) return null;
  const { packGrid, rigGrid } = gearStats(inst);
  return packGrid ?? rigGrid ?? null;
}

/** Whether something worn cancels every slowdown from gear. */
export const cancelsSlowdown = (equipped) => Object.values(equipped).some((inst) => inst && GEAR[inst.id]?.noSlow);

/**
 * What all worn gear adds up to, with the squares of the backpack and rig. `slow` is the part of `walk` that slows
 * the runner down. `search` is by container type because runs saved in version 2 have a tool's speed in it. Guns and
 * empty slots are ignored.
 */
export function runnerStats(equipped) {
  const worn = Object.values(equipped).filter((inst) => inst && GEAR[inst.id]);
  const pieces = worn.map(gearStats);
  const noSlow = cancelsSlowdown(equipped);
  const total = {
    walk: 1, slow: 1, search: { ...mapValues(CONTAINERS, () => 1), drops: 1 }, reload: 1, acc: 0, // drops: what guards leave
    block: Object.fromEntries(PARTS.map((part) => [part, 0])),
    packGrid: B.grid.pack, rigGrid: B.grid.rig,
    fractureLeg: 1, bleed: 1, fracture: 1, treat: 1, drain: 1, luck: 0,
    opens: [], extra: 0,
  };

  for (const piece of pieces) {
    const walk = piece.walk ?? 1;
    total.walk *= noSlow ? Math.max(1, walk) : walk;
    if (!noSlow) total.slow *= Math.min(1, walk);
    total.reload *= piece.reload ?? 1;
    total.acc += piece.acc ?? 0;
    total.packGrid = piece.packGrid ?? total.packGrid;
    total.rigGrid = piece.rigGrid ?? total.rigGrid;
    total.fractureLeg *= piece.fractureLeg ?? 1;
    for (const [part, n] of Object.entries(piece.block ?? {})) total.block[part] += n;
    for (const type of Object.keys(total.search)) total.search[type] *= piece.searchAll ?? 1;
    total.opens = piece.opens ?? total.opens;
    total.extra = piece.extra ?? total.extra;
  }

  for (const perk of worn.flatMap((inst) => inst.perks)) {
    if (perk === 'padded') total.bleed *= B.perk.padded;
    if (perk === 'braced') total.fracture *= B.perk.braced;
    if (perk === 'medic') total.treat *= B.perk.medic;
    if (perk === 'insulated') total.drain *= B.perk.insulated;
    if (perk === 'lucky') total.luck += B.perk.lucky;
  }
  return total;
}

export const rarityName = (rarity) => B.rarity.names[rarity];

/** "<Rarity> <plain name>", such as "Epic Railgun". */
export function label(inst) {
  return `${rarityName(inst.rarity)} ${definition(inst.id).name}`;
}

/** What the shop pays. Free kit is worth nothing. */
export function sellPrice(inst) {
  if (inst.kit) return 0;
  return Math.round(definition(inst.id).price * B.rarity.price[inst.rarity] * B.sell);
}
