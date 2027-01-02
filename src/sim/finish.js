// The end of a run: banking what was carried or losing it, and the summary.

import B from '../data/balance.js';
import { GUNS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { deathCause, newBody, recover } from './body.js';
import { carriedGuns, sellPrice } from './equipment.js';
import { heldBackBy, whatIsLeft } from './nowText.js';
import { foundEquipment, packItems } from './pack.js';
import { chargeTime, countRounds, magId, rigStacks } from './rig.js';
import { add, MAG_IDS, roundsInMags, sellMags, storeMag, take, takeMags, takeRounds, unloadGun } from './storage.js';
import { gainXp, levelOf } from './xp.js';

/** What is in these stacks as it would be in storage, but with all cells charged. Those that are not go in `used`, by their rounds. */
function unpack(stacks) {
  const home = { items: {}, filled: {}, cells: [] };
  const used = [];
  for (const { id, n, rounds } of stacks) {
    if (rounds && id !== 'cell') for (const count of rounds) storeMag(home, id, count);
    else add(home.items, id, n);
    if (id === 'cell') used.push(...rounds.filter((count) => count < ITEMS.cell.rounds));
  }
  return { ...home, used };
}

/** What is loaded in a gun, as a stack. */
function loadStack({ id }, { size, rounds }) {
  const { ammo, tube } = GUNS[id];
  return tube ? { id: 'r_shell', n: rounds } : { id: magId(ammo, size), n: 1, rounds: [rounds] };
}

/** What is loaded in the worn guns, as stacks. */
export const gunLoads = (equipped) => carriedGuns({ equipped }).filter(({ loaded }) => loaded).map((gun) => loadStack(gun, gun.loaded));

const carried = ({ pack, rig }) => unpack([...packItems(pack), ...rigStacks(rig)]);

/** Item counts with the rounds in magazines counted as loose ones. */
function countAll({ items, filled }) {
  const all = { ...items };
  for (const ammo of new Set(Object.keys(filled).map((id) => ITEMS[id].ammo))) add(all, `r_${ammo}`, roundsInMags({ filled }, ammo));
  return all;
}

/**
 * What the runner has beyond what they set out with, also in their guns, since magazines go in and out of those. A run
 * saved without what the guns held at the start leaves the guns out, so it may list a magazine that came out of one.
 */
function gained({ run, equipped }) {
  const { brought, inGuns } = run;
  const before = countAll(unpack([...brought.pack, ...brought.rig, ...inGuns ?? []]));
  const after = countAll(unpack([...packItems(run.pack), ...rigStacks(run.rig), ...inGuns ? gunLoads(equipped) : []]));
  return Object.fromEntries(Object.entries(after).map(([id, n]) => [id, n - (before[id] ?? 0)]).filter(([, n]) => n > 0));
}

/** Takes kit rounds that are no longer loose out of the player's own gun, which started the run empty. */
function takeBack({ equipped }, id, n) {
  let left = n;
  for (const { id: gunId, kit, loaded } of carriedGuns({ equipped })) {
    if (kit || !loaded || ITEMS[id].type !== 'ammo' || GUNS[gunId].ammo !== ITEMS[id].ammo) continue;
    const taken = Math.min(left, loaded.rounds);
    loaded.rounds -= taken;
    left -= taken;
  }
}

/**
 * Gives the kit gun back its own magazine, with the free rounds it set off with and has not fired.
 * Anything else in it is the player's and goes in `bag`, since it would disappear with the gun. On a
 * run with the kit's own supplies those refilled it, so what it fired does not matter.
 */
function restoreKitGun({ run, equipped }, bag) {
  const gun = carriedGuns({ equipped }).find(({ kit }) => kit);
  if (!gun) return;
  const { size, rounds, fired = 0 } = run.kitLoad;
  const { ammo } = GUNS[gun.id];
  const free = run.brought.kit ? rounds : Math.max(0, rounds - fired);
  const kept = Math.min(free, gun.loaded.rounds);
  unloadGun(bag, gun);
  sellMags(bag, magId(ammo, size), 1);
  takeRounds(bag, ammo, kept);
  gun.loaded = { size, rounds: kept };
}

/** Adds what the fight fired from the kit gun to what is known of its load. For when the fight is over. */
export function countKitRounds({ fight, kitLoad }) {
  if (fight.kitFired) kitLoad.fired = (kitLoad.fired ?? 0) + fight.kitFired;
}

/** Puts away everything the runner carries, and stops their bleeding. */
export function bringHome(state) {
  const { pack, brought, found } = state.run;
  const bag = carried(state.run);
  const { items, used } = bag;
  restoreKitGun(state, bag);
  for (const [id, n] of Object.entries(brought.kit ?? {})) {
    const { type, ammo } = ITEMS[id];
    takeBack(state, id, n - (type === 'ammo' ? takeRounds(bag, ammo, n) : take(items, id, n)));
  }

  state.cells.push(...bag.cells, ...used.map(chargeTime));
  take(items, 'cell', used.length);

  for (const id of MAG_IDS) takeMags(bag, id, Infinity).forEach((rounds) => storeMag(state, id, rounds));
  for (const [id, n] of Object.entries(items)) add(state.items, id, n);
  state.equipment.push(...foundEquipment(pack));
  state.cash += found.cash;
  state.coins += found.coins;
  recover(state.body, 0);
}

function loseEverything(state) {
  for (const slot of Object.keys(state.equipped)) state.equipped[slot] = null;
  const { food, water } = state.body;
  const { supplies } = B.body.home;
  state.body = { ...newBody(), food: Math.max(supplies, food), water: Math.max(supplies, water) };
  for (const part of Object.values(state.body.parts)) part.hp = part.max * B.deathHp;
}

const AMMO_NAMES = {
  pistol: 'pistol rounds', light: 'light rounds', heavy: 'heavy rounds', shell: 'shells', cell: 'charge cells',
};

/** The one thing that would have helped most, or null. */
function hintFor({ body, run, equipped }, { cause, part }) {
  if (cause === 'starved') return body.water <= 0 ? 'No water left' : 'No food left';

  if (cause === 'bleed') {
    const worst = Math.max(...Object.values(body.parts).map(({ bleed }) => bleed));
    const has = (med) => rigStacks(run.rig).some(({ id }) => id === med);
    if (worst === 2 && !has('tourniquet')) return 'Heavy bleed, no tourniquet';
    if (worst === 1 && !has('bandage')) return 'Bleeding, no bandage';
  }

  const guns = carriedGuns({ equipped });
  const isDry = (gun) => countRounds(run.rig, [gun])[GUNS[gun.id].ammo] < GUNS[gun.id].use;
  if (guns.length && guns.every(isDry)) return `Ran out of ${AMMO_NAMES[GUNS[guns[0].id].ammo]}`;

  if (cause === 'shot' && !run.stats.block[part]) return part === 'head' ? 'No helmet' : 'No armor';
  return null;
}

/** What killed the runner. `cause` is 'shot', 'bleed' or 'starved'; `by` is the guard kind that fired. */
function describeDeath(state) {
  const { cause, part } = deathCause(state.body) ?? { cause: null, part: null };
  const by = cause === 'shot' ? state.run.tally.hurtBy : null;
  return { cause, part, by, hint: hintFor(state, { cause, part }) };
}

/** Whether the runner opened or beat anything. An empty trip earns no extraction reward. */
const achieved = ({ containers, groups }) => containers.some(({ open }) => open) || groups.some(({ done }) => done);

const TURNED_BACK = {
  hurt: 'Your runner was too hurt to go on.',
  worn: 'Your runner was hurt and out of medkits.',
  ammo: 'Your runner was low on ammo.',
  supplies: 'Your runner ran out of food or water.',
};

const HELD_BACK = {
  danger: 'Every open area is too dangerous with this gear.',
  locks: 'The last run found only locked containers, and had no tool for them.',
};

/** Why run again stops after a run that achieved nothing: the same reason that the summary gives. */
const whyEmpty = (run) => TURNED_BACK[run.leaving] ?? HELD_BACK[heldBackBy(run)] ?? 'The last run found nothing to open.';

/** Raises the streak and pays the XP and ghost coins for getting out. Returns what was paid. */
function rewardExtraction(state) {
  state.streak += 1;
  const xp = Math.round(B.xp.extract * Math.min(B.xp.streakMax, 1 + B.xp.streak * state.streak));
  const streakCoins = state.streak % B.streakCoins.every === 0 ? B.streakCoins.coins : 0;
  gainXp(state, xp);
  state.coins += streakCoins;
  return { xp, streakCoins };
}

/**
 * What came out of each room that was opened, as far as the runner still had it at the end: { id, finds }, where `finds`
 * has { items, equipment, cash, coins } like the summary, from whose items and equipment it takes its own.
 */
function findsByRoom({ rooms }, items, equipment) {
  const left = { ...items };
  return rooms.filter(({ open }) => open).map(({ id, finds }) => {
    const own = {};
    for (const [item, n] of Object.entries(finds.items)) {
      const count = Math.min(n, left[item] ?? 0);
      if (!count) continue;
      own[item] = count;
      left[item] -= count;
    }
    return { id, finds: { ...finds, items: own, equipment: structuredClone(equipment.filter(({ uid }) => finds.equipment.includes(uid))) } };
  });
}

/**
 * Ends the run and returns its summary, also kept in state.last. `items`, `equipment`, `cash` and
 * `coins` are what the runner gained and still had, which is lost if `out` is false. `value` covers the first two.
 * `streakCoins` were paid on top of `coins`. `level` is the one reached, or null if it did not rise.
 * `usedBefore`, if there, counts what was used at home before the run.
 * `tooDangerous` is whether they left because every open area left was, and `onlyLocks` because all that was left was
 * locked. `rooms` says what came out of those that were opened. `lost` is what was worn on death. `skills`, if there,
 * has the level that each skill or mastery rose to.
 */
export function finishRun(state, how) {
  const { run } = state;
  if (!run) return null;
  const out = how === 'out';
  const items = gained(state);
  const { cash, coins } = run.found;
  const equipment = structuredClone(foundEquipment(run.pack));
  const value = Object.entries(items).reduce((sum, [id, n]) => sum + ITEMS[id].value * n, 0)
    + equipment.reduce((sum, inst) => sum + sellPrice(inst), 0);
  // Both need the body and equipment as they were.
  const death = out ? null : describeDeath(state);
  const lost = out ? [] : Object.values(state.equipped).filter(Boolean).map(({ id, rarity }) => ({ id, rarity }));

  let reward = { xp: 0, streakCoins: 0 };
  if (out) {
    bringHome(state);
    if (achieved(run)) reward = rewardExtraction(state);
    else if (state.again) Object.assign(state, { again: false, againOff: whyEmpty(run) });
  } else {
    loseEverything(state);
    state.streak = 0;
    if (state.again) Object.assign(state, { again: false, againOff: 'Run again is off because you died.' });
  }

  const { level } = levelOf(state.xp);
  state.run = null;
  state.last = {
    map: run.map, out, items, equipment, cash, coins, streakCoins: reward.streakCoins, value, xp: run.tally.xp + reward.xp,
    kills: run.tally.kills, seconds: run.t, leaving: run.leaving, ...whatIsLeft(run), rooms: findsByRoom(run, items, equipment), death,
    level: level > levelOf(run.startXp).level ? level : null, streak: state.streak, lost,
    ...(run.usedBefore && { usedBefore: run.usedBefore }),
    ...(run.tally.skills && { skills: run.tally.skills }),
  };
  return state.last;
}
