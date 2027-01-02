// Random careers: thousands of home actions and runs in random order.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GEAR } from '../../src/data/gear.js';
import { GUNS } from '../../src/data/guns.js';
import { ITEMS } from '../../src/data/items.js';
import {
  buy, equip, go, kitOffered, recoverHome, refill, saveLoadout, sellEquipment, sellItem, setAgain, setDeeper, setKeep,
  setLeaveAt, shopStock, takeKit, tryAgain, unequip, use,
} from '../../src/sim/home.js';
import { isValid } from '../../src/sim/grid.js';
import { finishRun, stepRun } from '../../src/sim/run.js';
import { chance, int, pick } from '../../src/sim/rng.js';
import { storeMag } from '../../src/sim/storage.js';
import { newState } from '../../src/state/state.js';
import { addLoaded, census, change } from './census.js';

const ACTIONS_PER_CAREER = 400;
const CAREERS = 10;
const SUPPLIES = Object.keys(ITEMS).filter((id) => ['ammo', 'mag', 'med'].includes(ITEMS[id].type));
const MEALS = Object.keys(ITEMS).filter((id) => ['food', 'drink'].includes(ITEMS[id].type));

const pickAny = (src, list) => (list.length ? pick(src, list) : undefined);
const wornGuns = ({ equipped }) => [equipped.primary, equipped.sidearm].filter(Boolean);

function assertSound(value, path = 'state') {
  if (typeof value === 'number') assert.ok(Number.isFinite(value) && value >= 0, `${path} is ${value}`);
  else if (value && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) assertSound(inner, `${path}.${key}`);
  }
}

/** Rounds are only in magazines there are, no more than fit, and the fullest come first. */
function assertFilled({ items, filled }) {
  for (const [id, list] of Object.entries(filled)) {
    assert.ok(list.length > 0 && list.length <= (items[id] ?? 0), `${list.length} of ${items[id]} ${id} hold rounds`);
    assert.ok(list.every((rounds, i) => rounds > 0 && rounds <= (i ? list[i - 1] : ITEMS[id].rounds)), `${id}: ${list}`);
  }
}

const someStacks = (src, ids) => Array.from({ length: int(src, 0, 4) }, () => ({ id: pick(src, ids), n: int(src, 1, 40) }));

/** Random home actions by name. Each returns the action's result and the census change it should make. */
const ACTIONS = {
  buy(state, src) {
    const { id, rarity } = pick(src, shopStock(state));
    const n = int(src, -1, 30);
    const result = buy(state, id, GUNS[id] || GEAR[id] ? 1 : n, rarity);
    if (!result.ok) return [result];
    const delta = {};
    if (GUNS[id]) addLoaded(state.equipment.at(-1), (item, m) => { delta[item] = m; });
    else if (['ammo', 'mag'].includes(ITEMS[id]?.type)) delta[id] = n;
    return [result, delta];
  },
  sellItem(state, src) {
    const id = pick(src, [...Object.keys(state.items), 'oil']);
    const n = int(src, 0, (state.items[id] ?? 0) + 1);
    return [sellItem(state, id, n), ['ammo', 'mag'].includes(ITEMS[id].type) ? { [id]: -n } : {}];
  },
  sellEquipment: (state, src) => [sellEquipment(state, int(src, 1, state.uid))],
  equip: (state, src) => [equip(state, pickAny(src, state.equipment)?.uid)],
  unequip: (state, src) => [unequip(state, pick(src, Object.keys(state.equipped)))],
  use: (state, src) => [use(state, pickAny(src, Object.keys(state.items)))],
  setKeep: (state, src) => [setKeep(state, 'id', pick(src, MEALS), chance(src, 0.5))],
  setLeaveAt: (state, src) => [setLeaveAt(state, int(src, -10, 100))],
  setDeeper: (state, src) => [setDeeper(state, pick(src, ['always', 'healthy', 'never', 'often']))],
  setAgain: (state, src) => [setAgain(state, chance(src, 0.5))],
  saveLoadout: (state, src) => [saveLoadout(state, someStacks(src, SUPPLIES), someStacks(src, MEALS))],
  refill: (state) => [refill(state)],
  takeKit: (state) => [takeKit(state)],
};

/** Plays a run to its end, checking that only finds and firing change what is carried. */
function playRun(state, src) {
  while (state.run) {
    const kit = state.run.brought.kit ?? {};
    const before = census(state, { kitGuns: true });
    const events = stepRun(state);
    const delta = change(before, census(state, { kitGuns: true }));
    if (!state.run) {
      // Getting out keeps everything but the unused kit.
      if (state.last.out) for (const [id, n] of Object.entries(delta)) assert.ok(n < 0 && -n <= (kit[id] ?? 0), `${id} ${n}`);
      return;
    }
    assert.ok(isValid(state.run.pack) && isValid(state.run.rig));
    const found = events.some(({ type }) => type === 'identified');
    if (events.some(({ type }) => type === 'loaded') && !found) assert.deepEqual(delta, {});
    if (!found) for (const [id, n] of Object.entries(delta)) assert.ok(n < 0, `${id} appeared: ${n}`);
    // Meddling mid-run
    if (chance(src, 0.001)) act(state, src);
  }
}

/** Does one action, a random one if it is not named, and checks what it did to magazines and rounds. */
function act(state, src, name = pick(src, Object.keys(ACTIONS))) {
  const before = structuredClone(state);
  const [result, expected = {}] = ACTIONS[name](state, src);
  if (!result.ok) {
    assert.equal(typeof result.why, 'string');
    assert.deepEqual(state, before, `${name} was refused but changed something`);
    return;
  }
  assert.deepEqual(change(census(before), census(state)), change({}, expected), name);
  assertFilled(state);
  if (name === 'refill') assertRefilled(before, state, result);
}

/** Every piece of loadout gear is worn, reported as not owned, or a gun left out so that the kit gun stays. */
function assertRefilled(before, state, { missing, note = '' }) {
  for (const [slot, { id, rarity }] of Object.entries(state.loadout.gear)) {
    const was = before.equipped[slot];
    const worn = state.equipped[slot];
    const reported = missing.some((entry) => entry.slot === slot && entry.id === id && entry.rarity === rarity);
    const owned = before.equipment.filter((inst) => inst.id === id);
    if (was && !was.kit) assert.equal(worn.uid, was.uid, `${slot} was replaced`);
    else if (!owned.length) assert.ok(reported && worn?.uid === was?.uid, `${slot} is not reported`);
    else if (worn?.kit) assert.ok(GUNS[worn.id] && !reported && /Kept the free kit gun/.test(note), `${slot} still has the kit`);
    else {
      assert.ok(worn?.id === id && !reported, `${slot} was not restored`);
      const lowest = Math.min(...owned.map((inst) => inst.rarity));
      assert.equal(worn.rarity, owned.some((inst) => inst.rarity === rarity) ? rarity : lowest);
    }
  }
  const starts = (home) => go(structuredClone(home), 'blocks').ok;
  if (starts(before)) assert.ok(starts(state), 'refill took away the last usable gun');
}

/** Refills after losing everything worn and taking the kit, with spares of some of it. */
function tryRefillAfterDeath(original, src) {
  if (!original.loadout) return;
  const state = structuredClone(original);
  const lost = Object.values(state.equipped).filter((inst) => inst && !inst.kit);
  const { items, filled } = state;
  Object.assign(state, { items: {}, filled: {}, equipment: [] });
  for (const slot of Object.keys(state.equipped)) state.equipped[slot] = null;
  assert.ok(takeKit(state).ok);
  if (chance(src, 0.5)) Object.assign(state, { items, filled });
  for (const inst of lost.filter(() => chance(src, 0.7))) {
    if (inst.loaded && chance(src, 0.5)) inst.loaded.rounds = 0;
    state.equipment.push(inst);
  }
  const before = structuredClone(state);
  const result = refill(state);
  assert.deepEqual(change(census(before), census(state)), {});
  assertRefilled(before, state, result);
}

/** A player can always start a run: at once, with the kit, or with a gun from storage. Nothing has to come off first. */
function assertCanStart(original) {
  const state = structuredClone(original);
  if (go(state, 'blocks').ok) return;
  if (kitOffered(state)) {
    assert.ok(takeKit(state).ok);
    assert.ok(go(state, 'blocks').ok, 'could not go after taking the kit');
    return;
  }
  const canGo = state.equipment.filter(({ id }) => GUNS[id]).some(({ uid }) => {
    const copy = structuredClone(state);
    return equip(copy, uid).ok && go(copy, 'blocks').ok;
  });
  assert.ok(canGo, 'a dead end');
}

/** Time at home moves rounds, but makes and loses none. */
function rest(state, seconds) {
  const before = census(state);
  recoverHome(state, seconds);
  assert.deepEqual(change(before, census(state)), {});
  assertFilled(state);
}

/** Sets off, and checks that supplies only moved from storage to the runner. */
function setOff(state, start) {
  const before = census(state);
  if (!start()) return false;
  const delta = change(before, census(state));
  if (state.run.brought.kit) assert.deepEqual(delta, { r_pistol: 36 });
  else assert.deepEqual(delta, {});
  return true;
}

test('random careers never create or lose magazines or rounds, go negative, or reach a dead end', () => {
  let runs = 0;
  let deaths = 0;
  for (let seed = 1; seed <= CAREERS; seed++) {
    const state = newState(seed, 0);
    const src = { rng: seed * 1000 };
    if (seed % 2) Object.assign(state, { xp: 20000, cash: 20000 });
    for (let i = 0; i < ACTIONS_PER_CAREER; i++) {
      act(state, src);
      if (chance(src, 0.1)) rest(state, int(src, 0, 2000));
      if (chance(src, 0.05)) {
        assertCanStart(state);
        // The same with every worn gun empty and nothing in storage.
        const dry = Object.assign(structuredClone(state), { items: {}, filled: {}, equipment: [] });
        for (const gun of wornGuns(dry)) if (gun.loaded) gun.loaded.rounds = 0;
        assertCanStart(dry);
        tryRefillAfterDeath(state, src);
      }
      if (chance(src, 0.08)) {
        if (!wornGuns(state).length) takeKit(state);
        const started = setOff(state, () => (chance(src, 0.5) ? tryAgain(state) : go(state, 'blocks').ok));
        if (started) {
          runs += 1;
          if (chance(src, 0.2)) Object.assign(state.body.parts.chest, { hp: 1, bleed: 2 }); // help death along
          if (chance(src, 0.5)) playRun(state, src);
          else {
            const { items, equipment } = structuredClone(state);
            while (state.run) stepRun(state);
            if (!state.last.out) assert.deepEqual([state.items, state.equipment], [items, equipment]);
          }
          if (!state.last.out) {
            deaths += 1;
            assert.ok(Object.values(state.equipped).every((inst) => inst === null));
          }
          assertCanStart(state);
        }
      }
      assertSound(state);
    }
    assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
  }
  assert.ok(runs > 50, `only ${runs} runs`);
  assert.ok(deaths > 5, `only ${deaths} deaths`);
});

/** Puts on two guns for the same ammo, with magazines of both sizes that are partly full. */
function wearTwoOfAKind(state, src) {
  for (const id of ['smg', 'pistol']) {
    assert.ok(buy(state, id, 1).ok);
    const { uid, loaded } = state.equipment.at(-1);
    loaded.size = chance(src, 0.6) ? ITEMS.m_pistol_x.rounds : loaded.size;
    loaded.rounds = int(src, 0, loaded.size);
    assert.ok(equip(state, uid).ok);
  }
  for (const id of ['m_pistol', 'm_pistol_x']) for (let n = int(src, 0, 2); n > 0; n--) storeMag(state, id, int(src, 0, ITEMS[id].rounds));
  if (chance(src, 0.6)) sellItem(state, 'r_pistol', state.items.r_pistol - int(src, 0, 40));
}

test('in short random lives, rounds only change by what is bought, sold, found, fired or lost', () => {
  const all = (state) => census(state, { kitGuns: true }); // on a run the kit gun may take one of the player's magazines
  const started = { played: 0, out: 0, dead: 0 };
  for (let seed = 1; seed <= 2000; seed++) {
    const state = Object.assign(newState(seed, 0), { xp: 20000, cash: 3000 });
    const src = { rng: seed * 77 };
    for (const id of ['r_light', 'r_pistol', 'm_light', 'm_pistol_x']) buy(state, id, int(src, 1, 90) % 40 + 1);
    if (chance(src, 0.5)) wearTwoOfAKind(state, src);
    else if (chance(src, 0.7)) buy(state, 'arifle', 1);
    for (let i = 0; i < 14; i++) {
      const what = pick(src, ['buy', 'sellItem', 'sellEquipment', 'equip', 'saveLoadout', 'refill', 'rest', 'go']);
      if (what === 'rest') rest(state, int(src, 0, 600) / 10);
      else if (what !== 'go') act(state, src, what);
      else if (setOff(state, () => go(state, 'blocks').ok)) {
        const home = census({ ...state, run: null, equipped: {} });
        for (let n = int(src, 0, 60); n > 0 && state.run; n--) {
          const before = all(state);
          const events = stepRun(state);
          if (state.run && !events.some(({ type }) => type === 'identified' || type === 'shot')) assert.deepEqual(change(before, all(state)), {});
        }
        const isPlayed = seed % 40 === 0;
        if (isPlayed) playRun(state, src);
        else if (state.run) {
          const { kit } = state.run.brought;
          const before = all(state);
          finishRun(state, chance(src, 0.8) ? 'out' : 'dead');
          if (state.last.out && !kit) assert.deepEqual(change(before, all(state)), {});
        }
        if (!state.last.out && !isPlayed) assert.deepEqual(census(state), home);
        started[isPlayed ? 'played' : state.last.out ? 'out' : 'dead'] += 1;
      }
      assertFilled(state);
      assertSound(state);
    }
  }
  assert.ok(started.played > 30 && started.out > 500 && started.dead > 100, JSON.stringify(started));
});

/** A runner with a stocked storage, out on a run. */
function outAndStocked(seed) {
  const state = newState(seed, 0);
  Object.assign(state, { xp: 1000, cash: 20000 });
  for (const id of Object.keys(ITEMS)) state.items[id] = 60;
  for (const id of ['smg', 'arifle', 'armor1', 'helmet1', 'smg', 'armor1']) assert.ok(buy(state, id, 1).ok, id);
  for (const { uid, id } of state.equipment.slice(1, 4)) if (seed % 3 || id !== 'armor1') assert.ok(equip(state, uid).ok);
  assert.ok(go(state, 'blocks').ok);
  return state;
}

// Buying a gun takes a uid, so the guns found later have others. That is all that may differ.
const withoutUids = (value) => JSON.parse(JSON.stringify(value, (key, inner) => (key === 'uid' ? undefined : inner)));

/** How much there is of everything at home: cash, items, and guns, gear and cells by what they are like. */
function stock({ cash, items, filled, cells, equipment }) {
  const count = { cash, ...items };
  const add = (key) => { count[key] = (count[key] ?? 0) + 1; };
  for (const [id, list] of Object.entries(filled)) for (const rounds of list) add(`${id} with ${rounds}`);
  for (const cell of cells) add(`cell ${JSON.stringify(cell)}`);
  for (const inst of equipment) add(JSON.stringify(withoutUids(inst)));
  return count;
}

test('nothing the player does during a run changes how it goes or what it brings home', () => {
  const done = {};
  const endings = new Set();
  for (let seed = 1; seed <= 24; seed++) {
    const left = outAndStocked(seed); // left alone
    const busy = structuredClone(left);
    const src = { rng: seed };
    const own = {}; // what the busy player added at home, or took if negative
    for (let tick = 0; left.run || busy.run; tick++) {
      if (busy.run && tick % 7 === 0) {
        const name = pick(src, Object.keys(ACTIONS));
        const before = stock(busy);
        const [{ ok }] = ACTIONS[name](busy, src);
        const added = change(before, stock(busy));
        for (const [key, n] of Object.entries(added)) own[key] = (own[key] ?? 0) + n;
        if (ok) done[name] = (done[name] ?? 0) + 1;
      }
      // The finds, wounds, fights and choices are the same, tick for tick.
      const events = stepRun(left).filter(({ type }) => type !== 'level');
      assert.deepEqual(withoutUids(stepRun(busy).filter(({ type }) => type !== 'level')), withoutUids(events));
      if (tick % 100 === 0) assert.deepEqual(withoutUids([busy.run, busy.body]), withoutUids([left.run, left.body]));
    }
    // XP from books adds to the level reached, but not to the run's own.
    const result = ({ last: { level, ...last }, body, equipped, streak, coins }) => withoutUids({ last, body, equipped, streak, coins });
    assert.deepEqual(result(busy), result(left), `seed ${seed}`);
    // Apart from that, the same is in storage: what was there, and what the runner brought back.
    assert.deepEqual(change(own, stock(busy)), change({}, stock(left)), `seed ${seed}`);
    endings.add(left.last.out);
  }
  // Only what Storage and Shop allow during a run was done, and all of it was.
  assert.deepEqual(Object.keys(done).sort(), ['buy', 'sellEquipment', 'sellItem', 'setAgain', 'use']);
  assert.equal(endings.size, 2, 'some got out and some died');
});
