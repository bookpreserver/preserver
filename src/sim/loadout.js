// The saved loadout, the free kit, and packing for a run.
// Supplies stay in storage until go, which plans on a copy first, so a refusal changes nothing.

import B from '../data/balance.js';
import { GUNS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { MAPS } from '../data/maps.js';
import { kitEquipment, kitSupplies } from '../state/state.js';
import { shouldLeave } from './body.js';
import { carriedGuns, label, runnerStats } from './equipment.js';
import { lower } from './nowText.js';
import { canLoad, reloadSize, RIG_TYPES } from './rig.js';
import { beginRun, willFindDanger } from './run.js';
import { add, isCount, loadGun, LOCKED, refuse, stow, take } from './storage.js';
import { levelOf } from './xp.js';

/** The item types a loadout can pack in the backpack. */
export const PACK_TYPES = ['food', 'drink'];

const draftOf = ({ equipped, items, cells }) => structuredClone({ equipped, items, cells });
const asList = (counts) => Object.entries(counts).map(([id, n]) => ({ id, n }));

/** The kit gun is topped up and supplied for free, but only while no other worn gun can be loaded. */
function isKitRun({ equipped, items }) {
  const guns = carriedGuns({ equipped });
  return guns.some(({ kit }) => kit) && !guns.some((gun) => !gun.kit && canLoad(gun, items));
}

// --- Saving ---

/** How many slots a list of { id, n } takes up. */
export const slotsFor = (list) => list.reduce((sum, { id, n }) => sum + Math.ceil(n / ITEMS[id].stack), 0);

/** The list with repeats merged, or the reason it cannot be packed. */
function checkList(list, types, slots, wrongType, tooMany) {
  const counts = {};
  for (const { id, n } of list) {
    if (!Object.hasOwn(ITEMS, id)) return { why: 'There is no such item.' };
    if (!types.includes(ITEMS[id].type)) return { why: wrongType };
    if (!isCount(n)) return { why: 'Choose how many of each to pack.' };
    add(counts, id, n);
  }
  const merged = asList(counts);
  return slotsFor(merged) > slots ? { why: tooMany } : { list: merged };
}

/** Saves what is worn, apart from the kit, and what to pack: lists of { id, n }. */
export function saveLoadout(state, rig, pack) {
  if (state.run) return refuse(LOCKED);
  const { rigSlots, packSlots } = runnerStats(state.equipped);
  const checkedRig = checkList(rig, RIG_TYPES, rigSlots,
    'Only ammo, magazines and meds go in the rig.', 'That does not fit in your rig.');
  if (checkedRig.why) return refuse(checkedRig.why);
  const checkedPack = checkList(pack, PACK_TYPES, packSlots,
    'Only food and drink go in the backpack.', 'That does not fit in your backpack.');
  if (checkedPack.why) return refuse(checkedPack.why);

  const owned = Object.entries(state.equipped).filter(([, inst]) => inst && !inst.kit);
  const gear = Object.fromEntries(owned.map(([slot, { id, rarity }]) => [slot, { id, rarity }]));
  state.loadout = { gear, rig: checkedRig.list, pack: checkedPack.list };
  return { ok: true };
}

// --- Packing ---

/**
 * Loads the equipped guns, primary first. Returns what they are short of, as item counts. A kit gun
 * is never loaded from storage, since what is in it disappears with it.
 */
function loadGuns(home) {
  const missing = {};
  for (const gun of carriedGuns(home).filter(({ kit }) => !kit)) {
    for (const [id, n] of Object.entries(loadGun(home, gun))) add(missing, id, n);
  }
  return missing;
}

/** The rounds put in each of n magazines or cells. Cells in storage are always charged. */
function fillMags(items, id, n) {
  const { ammo, rounds: size } = ITEMS[id];
  return Array.from({ length: n }, () => (ammo === 'cell' ? size : take(items, `r_${ammo}`, size)));
}

/**
 * Takes a list of supplies out of storage and into stacks. Adds to `missing` what storage lacks,
 * and returns `noRoom`, what the slots cannot hold.
 */
function packList(items, list, slots, missing) {
  const stacks = [];
  const noRoom = [];
  for (const { id, n } of list) {
    const { type, ammo, stack: limit, rounds: size } = ITEMS[id];
    const fits = Math.min(n, (slots - stacks.length) * limit);
    if (fits < n) noRoom.push({ id, n: n - fits });
    let left = take(items, id, fits);
    if (left < fits) add(missing, id, fits - left);
    while (left > 0) {
      const stack = { id, n: Math.min(left, limit) };
      if (type === 'mag') {
        stack.rounds = fillMags(items, id, stack.n);
        const unfilled = stack.rounds.reduce((sum, rounds) => sum + size - rounds, 0);
        if (unfilled) add(missing, `r_${ammo}`, unfilled);
      }
      stacks.push(stack);
      left -= stack.n;
    }
  }
  return { stacks, noRoom };
}

/** Packs both lists. Magazines go first, so that they are filled before rounds are packed loose. */
function packSupplies({ items, equipped }, { rig, pack }, missing) {
  const { rigSlots, packSlots } = runnerStats(equipped);
  const isMag = ({ id }) => ITEMS[id].type === 'mag';
  const magsFirst = [...rig].sort((a, b) => isMag(b) - isMag(a));
  const packedRig = packList(items, magsFirst, rigSlots, missing);
  const packedPack = packList(items, pack, packSlots, missing);
  const notes = [];
  if (packedRig.noRoom.length) notes.push(`Your rig is too small for ${listText(packedRig.noRoom)}.`);
  if (packedPack.noRoom.length) notes.push(`Your backpack is too small for ${listText(packedPack.noRoom)}.`);
  return { supplies: { rig: packedRig.stacks, pack: packedPack.stacks }, notes };
}

/** What to pack with no saved loadout, as { rig, pack } lists of { id, n }. Never more than there is. */
export function defaultLoadout(state) {
  const draft = draftOf(state);
  loadGuns(draft);
  return chooseSupplies(draft);
}

/** Picks from what is left after loading the guns. */
function chooseSupplies({ equipped, items: stored }) {
  const { spareMags, roundStacks, meds } = B.defaultLoadout;
  const items = { ...stored };
  const { rigSlots, packSlots } = runnerStats(equipped);
  const kinds = carriedGuns({ equipped }).map(({ id }) => GUNS[id].ammo);
  const rig = {};

  for (const ammo of kinds) {
    const mags = ammo === 'cell' ? ['cell'] : [`m_${ammo}_x`, `m_${ammo}`].filter((id) => ITEMS[id]);
    for (let i = 0; i < spareMags; i++) {
      const mag = mags.find((id) => items[id] && (id === 'cell' || items[`r_${ammo}`]));
      if (!mag) break;
      take(items, mag, 1);
      fillMags(items, mag, 1);
      add(rig, mag, 1);
    }
  }
  for (const id of new Set(kinds.map((ammo) => `r_${ammo}`))) {
    if (items[id]) rig[id] = Math.min(items[id], ITEMS[id].stack * roundStacks);
  }
  for (const id of meds) if (items[id]) rig[id] = 1;

  const cheapest = (type) => Object.keys(items)
    .filter((id) => ITEMS[id].type === type).sort((a, b) => ITEMS[a].value - ITEMS[b].value).slice(0, 1);
  const pack = [...cheapest('drink'), ...cheapest('food')].map((id) => ({ id, n: 1 }));
  return { rig: trim(asList(rig), rigSlots), pack: trim(pack, packSlots) };
}

/** The list cut to what the slots hold. */
function trim(list, slots) {
  let free = slots;
  return list.flatMap(({ id, n }) => {
    const { stack } = ITEMS[id];
    const fits = Math.min(n, free * stack);
    free -= Math.ceil(fits / stack);
    return fits ? [{ id, n: fits }] : [];
  });
}

// --- What is short ---

/** Loadout gear whose slot is empty or, with `kitToo`, holds a kit item. */
function lackingGear({ loadout, equipped }, { kitToo = false } = {}) {
  return Object.entries(loadout?.gear ?? {})
    .filter(([slot]) => !equipped[slot] || (kitToo && equipped[slot].kit))
    .map(([slot, { id, rarity }]) => ({ slot, id, rarity }));
}

const nameOf = (entry) => (entry.slot ? label(entry) : `${lower(ITEMS[entry.id].name)} ×${entry.n}`);

/** "bandage ×2, medkit ×1 and light rounds ×20". */
function listText(entries) {
  const names = entries.map(nameOf);
  const last = names.pop();
  return names.length ? `${names.join(', ')} and ${last}` : last;
}

function success(missing, notes) {
  const all = missing.length ? [...notes, `Short of ${listText(missing)}.`] : notes;
  return all.length ? { ok: true, missing, note: all.join(' ') } : { ok: true, missing };
}

/** The stored item to put on for a piece of loadout gear: the same rarity, else the lowest. */
function bestSpare({ equipment, items }, { id, rarity }) {
  const loadable = (inst) => Boolean(GUNS[id]) && canLoad(inst, items);
  const [best] = equipment.filter((inst) => inst.id === id).sort((a, b) => (
    (b.rarity === rarity) - (a.rarity === rarity) || a.rarity - b.rarity || loadable(b) - loadable(a)
  ));
  return best;
}

/**
 * Puts loadout gear on in empty slots and in place of kit items, and returns notes on it. The kit
 * gun stays if nothing usable would be left without it; `missing` then gets what its replacement lacks.
 */
function putOnGear(state, missing) {
  const notes = [];
  const isKitGun = ({ slot }) => Boolean(state.equipped[slot] && GUNS[state.equipped[slot].id]);
  // The kit gun goes last, when the other gun is known.
  const wanted = lackingGear(state, { kitToo: true }).sort((a, b) => isKitGun(a) - isKitGun(b));
  for (const gear of wanted) {
    const best = bestSpare(state, gear);
    if (!best) continue;
    const others = carriedGuns(state).filter(({ kit }) => !kit);
    if (isKitGun(gear) && ![...others, best].some((gun) => canLoad(gun, state.items))) {
      notes.push(`Kept the free kit gun. ${whyEmpty(best, state.items)}`);
      for (const [id, n] of Object.entries(loadGun(draftOf(state), structuredClone(best)))) add(missing, id, n);
      continue;
    }
    state.equipment.splice(state.equipment.indexOf(best), 1);
    stow(state, gear.slot);
    state.equipped[gear.slot] = best;
    if (best.rarity !== gear.rarity) notes.push(`Put on ${label(best)} instead of ${B.rarity.names[gear.rarity]}.`);
  }
  return notes;
}

/** Puts on lost loadout gear, loads the guns, and says what the loadout is short of. */
export function refill(state) {
  if (state.run) return refuse(LOCKED);
  if (!state.loadout) return refuse('Save a loadout first.');
  const unused = {}; // what a gun left in storage lacks
  const notes = putOnGear(state, unused);
  const notOwned = lackingGear(state, { kitToo: true }).filter((gear) => !bestSpare(state, gear));
  const missing = loadGuns(state);
  for (const [id, n] of Object.entries(unused)) add(missing, id, n);
  const { notes: noRoom } = packSupplies(draftOf(state), state.loadout, missing);
  return success([...notOwned, ...asList(missing)], [...notes, ...noRoom]);
}

// --- Setting off ---

const TURNS_BACK = "You're badly hurt and may head straight home.";
const ALL_DANGER = 'Every open area looks too dangerous right now.';

const canFire = (gun) => gun.loaded?.rounds >= GUNS[gun.id].use;

function whyEmpty(gun, items) {
  const { name, ammo } = GUNS[gun.id];
  const lacks = (what) => `Your ${name} has no ${what}.`;
  if (ammo === 'cell') return lacks('charged cells');
  const noMag = !gun.loaded && items[`r_${ammo}`];
  return lacks(lower(ITEMS[noMag ? `m_${ammo}` : `r_${ammo}`].name));
}

/**
 * Loads and packs on a copy. Returns { ok, missing, note?, home, supplies }, or the same with why not.
 * `complete` is for run again: it refuses to leave with anything missing, or to take an own gun that
 * cannot be loaded on a kit run.
 */
function planRun(state, complete) {
  const home = draftOf(state);
  const guns = carriedGuns(home);
  const supplyList = () => state.loadout ?? chooseSupplies(home);
  if (!guns.length) return { ...refuse('You have no gun equipped.'), ...packSupplies(home, supplyList(), {}) };
  const own = guns.filter(({ kit }) => !kit);
  const kitRun = isKitRun(home);
  const missing = loadGuns(home);

  if (kitRun) {
    if (complete && own.length) return { ...refuse(whyEmpty(own[0], home.items)), missing: asList(missing), home };
    const notes = own.map(({ id }) => `Your ${GUNS[id].name} is empty and would be lost on death.`);
    if (state.loadout) notes.push('The free kit brings its own supplies. Your loadout stays in storage.');
    for (const gun of guns) if (gun.kit) gun.loaded = { size: reloadSize(gun), rounds: reloadSize(gun) };
    return { ...success([], notes), home, supplies: kitSupplies() };
  }

  const empty = own.filter((gun) => !canFire(gun)).map((gun) => whyEmpty(gun, home.items));
  // The default is only what there is, so it cannot be short.
  const { supplies, notes } = packSupplies(home, supplyList(), state.loadout ? missing : {});
  const short = [...lackingGear(state), ...asList(missing)];
  if (empty.length === own.length) return { ...refuse(empty[0]), missing: short, home, supplies };
  if (complete && short.length) return { ...refuse(`Short of ${listText(short)}.`), missing: short, home };
  return { ...success(short, [...empty, ...notes]), home, supplies };
}

/** The reason the map cannot be entered, or null. A map opens with its first area. */
function whyClosed(state, mapId) {
  if (!Object.hasOwn(MAPS, mapId)) return 'There is no such map.';
  const { name, areas } = MAPS[mapId];
  const opens = Math.min(...areas.map(({ level }) => level));
  return levelOf(state.xp).level < opens ? `${name} opens at level ${opens}.` : null;
}

/** planRun for this map: refuses a closed one, and warns about a runner who may turn back. */
function planFor(state, mapId, complete) {
  if (state.run) return refuse('Already on a run.');
  const plan = planRun(state, complete);
  const closed = whyClosed(state, mapId);
  if (closed) return { ...plan, ...refuse(closed) };
  if (plan.ok && shouldLeave(state.body, state.orders.leaveAt)) plan.note = [plan.note, TURNS_BACK].filter(Boolean).join(' ');
  return plan;
}

/**
 * What go would say now, and the `supplies` it would pack, as { rig, pack } stacks. Changes nothing.
 * It cannot tell whether every area will be too dangerous, since the guards are not placed yet.
 */
export function checkGo(state, mapId) {
  const { ok, why, note, missing = [], supplies } = planFor(state, mapId, false);
  return { ok, ...(why && { why }), ...(note && { note }), missing, ...(supplies && { supplies }) };
}

/** Loads the guns, packs and starts a run. Never puts on gear. For `complete`, see planRun. */
export function go(state, mapId, { complete = false } = {}) {
  const { home, supplies, ...result } = planFor(state, mapId, complete);
  if (!result.ok) return refuse(result.why);
  Object.assign(state, home);
  beginRun(state, mapId, supplies);
  if (willFindDanger(state)) result.note = [result.note, ALL_DANGER].filter(Boolean).join(' ');
  return result;
}

/** Whether charged cells are all that run again is short of, and enough are charging. */
export function waitingForCells(state) {
  const { missing = [], home } = planRun(state, true);
  if (missing.length !== 1 || missing[0].id !== 'cell') return false;
  const inGuns = carriedGuns(home).filter(({ id, loaded }) => (
    GUNS[id].ammo === 'cell' && loaded && loaded.rounds < loaded.size
  ));
  return home.cells.length + inGuns.length >= missing[0].n;
}

// --- The free kit ---

/** Whether there is no gun, worn or stored, that is loaded or could be. A worn kit gun always could. */
export function kitOffered(state) {
  if (state.run) return false;
  const guns = [...carriedGuns(state), ...state.equipment.filter(({ id }) => GUNS[id])];
  return !guns.some((gun) => gun.kit || canLoad(gun, state.items));
}

/** Fills empty slots with the kit. Its gun also takes the place of one that cannot be loaded. */
export function takeKit(state) {
  if (state.run) return refuse(LOCKED);
  if (!kitOffered(state)) return refuse('You already have a gun you can load.');
  const kit = Object.entries(kitEquipment(state)).filter(([, inst]) => inst);
  for (const [slot, inst] of kit) {
    if (GUNS[inst.id]) stow(state, slot);
    state.equipped[slot] ??= inst;
  }
  return { ok: true };
}
