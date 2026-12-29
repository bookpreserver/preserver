// The saved loadout, the free kit, and packing for a run.
// Supplies stay in storage until go, which plans on a copy first, so a refusal changes nothing.

import B from '../data/balance.js';
import { GUNS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { MAPS } from '../data/maps.js';
import { kitEquipment, kitSupplies } from '../state/state.js';
import { carriedGuns, label, runnerStats } from './equipment.js';
import { canPlace, place } from './grid.js';
import { lower } from './nowText.js';
import { canLoad, reloadSize, RIG_TYPES } from './rig.js';
import { beginRun, turnsBack, willFindDanger } from './run.js';
import { itemPrice } from './shop.js';
import { add, isCount, loadGun, LOCKED, refuse, stow, take } from './storage.js';
import { healedText, withPainkiller } from './treat.js';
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

/** Stacks as large as they can be. */
function inStacks(id, n) {
  const { stack: limit } = ITEMS[id];
  return Array.from({ length: Math.ceil(n / limit) }, (_, i) => ({ id, n: Math.min(limit, n - i * limit) }));
}

const isMag = ({ id }) => ITEMS[id].type === 'mag';

/**
 * Packs a list of { id, n } into a grid of [width, height]: `stacks` with their places, and in `noRoom` what
 * doesn't fit. Magazines go first, so that they are filled before rounds are packed loose, and the rest in
 * the order of the list. `supply` makes the stacks of what fits; it may give fewer than it is asked for.
 */
export function packPlan(list, [w, h], supply = inStacks) {
  const bag = { w, h, stacks: [] };
  const noRoom = [];
  for (const { id, n } of [...list].sort((a, b) => isMag(b) - isMag(a))) {
    const { stack: limit } = ITEMS[id];
    let fits = 0;
    while (fits < n && canPlace(bag, Array(fits / limit + 1).fill(id))) fits += limit;
    fits = Math.min(fits, n);
    if (fits < n) noRoom.push({ id, n: n - fits });
    for (const stack of supply(id, fits)) place(bag, stack);
  }
  return { stacks: bag.stacks, noRoom };
}

/** Whether lists of { id, n }, one entry per item, fit in the rig and backpack that are worn. */
export function fitsLoadout({ equipped }, rig, pack) {
  const { rigGrid, packGrid } = runnerStats(equipped);
  return { rig: !packPlan(rig, rigGrid).noRoom.length, pack: !packPlan(pack, packGrid).noRoom.length };
}

/** The list with repeats merged, or the reason it cannot be packed. */
function checkList(list, types, wrongType) {
  const counts = {};
  for (const { id, n } of list) {
    if (!Object.hasOwn(ITEMS, id)) return { why: 'There is no such item.' };
    if (!types.includes(ITEMS[id].type)) return { why: wrongType };
    if (!isCount(n)) return { why: 'Choose how many of each to pack.' };
    add(counts, id, n);
  }
  return { list: asList(counts) };
}

/** Saves what is worn, apart from the kit, and what to pack: lists of { id, n }. */
export function saveLoadout(state, rig, pack) {
  if (state.run) return refuse(LOCKED);
  const checkedRig = checkList(rig, RIG_TYPES, 'Only ammo, magazines and meds go in the rig.');
  if (checkedRig.why) return refuse(checkedRig.why);
  const checkedPack = checkList(pack, PACK_TYPES, 'Only food and drink go in the backpack.');
  if (checkedPack.why) return refuse(checkedPack.why);
  const fits = fitsLoadout(state, checkedRig.list, checkedPack.list);
  if (!fits.rig || !fits.pack) {
    const { needs } = previewLoadout(state, checkedRig.list, checkedPack.list)[fits.rig ? 'pack' : 'rig'];
    return refuse(`That does not fit in your ${fits.rig ? 'backpack' : 'rig'}.${needsText(needs)}`);
  }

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
 * Takes a list of supplies out of storage and packs it. Adds to `missing` what storage lacks, and returns
 * the stacks and `noRoom`, as packPlan does, and in `short` what has room but is not there, with whether it
 * comes `after` the 'mags' or only the 'guns' have taken theirs.
 */
function packList(items, list, grid, missing) {
  const short = [];
  const filled = new Set(); // the ammo that went into magazines
  const plan = packPlan(list, grid, (id, n) => {
    const { type, ammo, rounds: size } = ITEMS[id];
    const taken = take(items, id, n);
    if (taken < n) {
      add(missing, id, n - taken);
      short.push({ id, n: n - taken, after: type === 'ammo' && filled.has(ammo) ? 'mags' : 'guns' });
    }
    const stacks = inStacks(id, taken);
    if (type !== 'mag') return stacks;
    return stacks.map((stack) => {
      const rounds = fillMags(items, id, stack.n);
      if (rounds[0]) filled.add(ammo);
      const unfilled = rounds.reduce((sum, count) => sum + size - count, 0);
      if (unfilled) add(missing, `r_${ammo}`, unfilled);
      return { ...stack, rounds };
    });
  });
  return { ...plan, short };
}

/** What is short of a list, as { id, n }, and would take up more squares than what was packed of it. */
function needsRoom(list, { stacks, short }) {
  return list.filter(({ id }) => short.some((entry) => entry.id === id)).flatMap(({ id, n }) => {
    const { stack: limit } = ITEMS[id];
    const there = stacks.reduce((sum, stack) => sum + (stack.id === id ? stack.n : 0), 0);
    return Math.ceil(there / limit) < Math.ceil(n / limit) ? [{ id, n: n - there }] : [];
  });
}

/** Says what needs room though it is short, to follow a refusal, or nothing. Takes `needs` of previewLoadout. */
export const needsText = (needs) => (needs.length ? ` It needs room for ${listText(needs)}, which you are short of.` : '');

/** Packs both lists, as { rig, pack }, each as from packList. */
function packBoth({ items, equipped }, { rig, pack }, missing) {
  const { rigGrid, packGrid } = runnerStats(equipped);
  return { rig: packList(items, rig, rigGrid, missing), pack: packList(items, pack, packGrid, missing) };
}

/** The `supplies` packed from both lists, and `notes` on what has no room. */
function packSupplies(home, lists, missing) {
  const { rig, pack } = packBoth(home, lists, missing);
  const notes = [];
  if (rig.noRoom.length) notes.push(`Your rig is too small for ${listText(rig.noRoom)}.`);
  if (pack.noRoom.length) notes.push(`Your backpack is too small for ${listText(pack.noRoom)}.`);
  return { supplies: { rig: rig.stacks, pack: pack.stacks }, notes };
}

/**
 * How lists of { id, n } would be packed now, with the guns loaded first, as { rig, pack }, each with its
 * `stacks`, `noRoom` and `short`, as from packList. A loadout is only saved if all of it fits, also what is
 * short, so `needs` lists what needs squares that look free. Changes nothing.
 */
export function previewLoadout(state, rig, pack) {
  const home = draftOf(state);
  loadGuns(home);
  const packed = packBoth(home, { rig, pack }, {});
  packed.rig.needs = needsRoom(rig, packed.rig);
  packed.pack.needs = needsRoom(pack, packed.pack);
  return packed;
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
  const { rigGrid, packGrid } = runnerStats(equipped);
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
  return { rig: trim(asList(rig), rigGrid), pack: trim(pack, packGrid) };
}

/** The list cut to what fits in the grid. */
function trim(list, grid) {
  const counts = {};
  for (const { id, n } of packPlan(list, grid).stacks) add(counts, id, n);
  return asList(counts);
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

const withNote = (notes) => (notes.length ? { note: notes.join(' ') } : {});

function success(missing, notes) {
  return { ok: true, missing, ...withNote(missing.length ? [...notes, `Short of ${listText(missing)}.`] : notes) };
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

const STRAIGHT_BACK = "they'll turn straight back.";
const TURNS_BACK = {
  hurt: () => `Too hurt: ${STRAIGHT_BACK} Use a medkit or rest.`,
  food: () => `No food: ${STRAIGHT_BACK} Eat first or pack some.`,
  water: () => `No water: ${STRAIGHT_BACK} Drink first or pack some.`,
  supplies: () => `No food or water: ${STRAIGHT_BACK} Eat and drink first.`,
  ammo: tooFew,
};
const ALL_DANGER = 'Every open area looks too dangerous right now.';

const canFire = (gun) => gun.loaded?.rounds >= GUNS[gun.id].use;

/** What a runner lacks who turns back for ammo, and the way out: buying more, or the kit if they cannot. */
function tooFew(state) {
  const { ammo } = GUNS[carriedGuns(state).find(({ kit }) => !kit).id];
  const what = { shell: 'shells', cell: 'charged cells' }[ammo] ?? 'rounds';
  const fix = kitOffered(state) ? 'Take the free kit.' : ammo === 'cell' ? 'Buy one or wait.' : 'Buy more.';
  return `Too few ${what}: ${STRAIGHT_BACK} ${fix}`;
}

function whyEmpty(gun, items) {
  const { name, ammo } = GUNS[gun.id];
  const lacks = (what) => `Your ${name} has no ${what}.`;
  if (ammo === 'cell') return lacks('charged cells');
  const noMag = !gun.loaded && items[`r_${ammo}`];
  return lacks(lower(ITEMS[noMag ? `m_${ammo}` : `r_${ammo}`].name));
}

/** Says which of the things that are short were used up at home, or null. */
function usedToHeal({ healedWith = {} }, short) {
  const used = short.map(({ id }) => id).filter((id) => healedWith[id]);
  const say = (ids, how) => {
    const names = ids.map((id) => lower(ITEMS[id].name));
    const were = names.length > 1 || names[0]?.endsWith('s') ? 'were' : 'was';
    return names.length ? `The ${names.join(' and ')} ${were} ${how}.` : null;
  };
  const isMed = (id) => ITEMS[id].type === 'med';
  const texts = [say(used.filter(isMed), 'used for healing'), say(used.filter((id) => !isMed(id)), 'eaten or drunk')];
  return texts.filter(Boolean).join(' ') || null;
}

/**
 * Loads and packs on a copy. Returns { ok, missing, note?, home, supplies }, or the same with why not, where
 * the note only says what has no room.
 * `complete` is for run again: it refuses to leave with anything missing, or to take an own gun that
 * cannot be loaded on a kit run.
 */
function planRun(state, complete) {
  const home = draftOf(state);
  const guns = carriedGuns(home);
  const supplyList = () => state.loadout ?? chooseSupplies(home);
  if (!guns.length) {
    const { supplies, notes } = packSupplies(home, supplyList(), {});
    return { ...refuse('You have no gun equipped.'), ...withNote(notes), supplies };
  }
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
  if (empty.length === own.length) return { ...refuse(empty[0]), ...withNote(notes), missing: short, home, supplies };
  if (complete && short.length) {
    const why = [`Short of ${listText(short)}.`, usedToHeal(state, short)].filter(Boolean).join(' ');
    return { ...refuse(why), missing: short, home };
  }
  return { ...success(short, [...empty, ...notes]), home, supplies };
}

/** The reason the map cannot be entered, or null. A map opens with its first area. */
function whyClosed(state, mapId) {
  if (!Object.hasOwn(MAPS, mapId)) return 'There is no such map.';
  const { name, areas } = MAPS[mapId];
  const opens = Math.min(...areas.map(({ level }) => level));
  return levelOf(state.xp).level < opens ? `${name} opens at level ${opens}.` : null;
}

/**
 * planRun for this map: refuses a closed one. If the runner would turn straight back, `turnsBack` is why, as
 * in run.js, and `warning` says so. `ready` is the state they would set out from.
 */
function planFor(before, mapId, complete) {
  if (before.run) return refuse('Already on a run.');
  const state = withPainkiller(before);
  const plan = { ...planRun(state, complete), ready: state };
  const closed = whyClosed(state, mapId);
  if (closed) return { ...plan, ...refuse(closed) };
  const why = plan.ok && turnsBack({ ...state, ...plan.home }, mapId, plan.supplies);
  return why ? { ...plan, turnsBack: why, warning: TURNS_BACK[why](state) } : plan;
}

/**
 * What go would say now, and the `supplies` it would pack, as { rig, pack } stacks. Changes nothing.
 * `turnsBack` and `warning` are there if the runner would turn straight back; the note leaves that out.
 * It cannot tell whether every area will be too dangerous, since the guards are not placed yet.
 */
export function checkGo(state, mapId) {
  const { ok, why, note, missing = [], supplies, turnsBack: reason, warning } = planFor(state, mapId, false);
  return {
    ok, ...(why && { why }), ...(note && { note }), missing, ...(supplies && { supplies }), ...(reason && { turnsBack: reason, warning }),
  };
}

/** Loads the guns, packs and starts a run. Never puts on gear. For `complete`, see planRun. */
export function go(state, mapId, { complete = false } = {}) {
  const { home, ready, supplies, ok, why, note, warning, missing } = planFor(state, mapId, complete);
  if (!ok) return refuse(why);
  const { body, healedWith } = ready;
  const relief = ready !== state && healedText({ healedWith: { painkiller: 1 } });
  Object.assign(state, home, { body });
  delete state.healedWith;
  beginRun(state, mapId, supplies);
  if (healedWith) state.run.usedBefore = healedWith;
  const notes = [relief, note, warning, willFindDanger(state) && ALL_DANGER].filter(Boolean);
  return { ok, missing, ...(notes.length && { note: notes.join(' ') }) };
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

const isOwnGun = (inst) => Boolean(inst && GUNS[inst.id]) && !inst.kit;

/** Whether the gun can get a full load out of everything in storage and what `cash` buys. Else it sends the runner back. */
function canFill(gun, { items, cash }) {
  const home = { items: { ...items }, cells: [] };
  const trial = { ...gun, loaded: gun.loaded && { ...gun.loaded } };
  let left = cash;
  for (;;) {
    const missing = Object.entries(loadGun(home, trial));
    if (!missing.length) return true;
    for (const [id, n] of missing) {
      left -= n * itemPrice(id);
      add(home.items, id, n);
    }
    if (left < 0) return false;
  }
}

/** Whether the worn kit gun has a full load left, with what is still in storage after loading the others. */
function hasFullKitGun(state) {
  if (!carriedGuns(state).some(({ kit }) => kit)) return false;
  const home = draftOf(state);
  loadGuns(home);
  const { id, loaded } = carriedGuns(home).find(({ kit }) => kit);
  return loaded.rounds + (home.items[`r_${GUNS[id].ammo}`] ?? 0) >= loaded.size;
}

/**
 * Whether the player has no gun, worn or stored, to stay out with: none that is loaded or could be, or only
 * ones that would turn the runner straight back for ammo, with too little cash for what is missing. A worn
 * kit gun will do if it is filled up on the way out, or still has a full load.
 */
export function kitOffered(state) {
  if (state.run || isKitRun(state)) return false;
  if (hasFullKitGun(state)) return false;
  const own = [...carriedGuns(state), ...state.equipment].filter(isOwnGun);
  return !own.some((gun) => canLoad(gun, state.items)) || !own.some((gun) => canFill(gun, state));
}

/** Puts worn guns in storage as they are, and fills empty slots with the kit. */
export function takeKit(state) {
  if (state.run) return refuse(LOCKED);
  if (!kitOffered(state)) return refuse('You already have a gun you can load.');
  for (const slot of ['primary', 'sidearm']) stow(state, slot);
  for (const [slot, inst] of Object.entries(kitEquipment(state))) state.equipped[slot] ??= inst;
  return { ok: true };
}
