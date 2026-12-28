// Random careers: thousands of home actions and runs in random order.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GEAR } from '../../src/data/gear.js';
import { GUNS } from '../../src/data/guns.js';
import { ITEMS } from '../../src/data/items.js';
import {
  buy, equip, go, kitOffered, recoverHome, refill, saveLoadout, sellEquipment, sellItem, setAgain, setKeep,
  setLeaveAt, shopStock, takeKit, tryAgain, unequip, use,
} from '../../src/sim/home.js';
import { stepRun } from '../../src/sim/run.js';
import { chance, int, pick } from '../../src/sim/rng.js';
import { newState } from '../../src/state/state.js';

const ACTIONS_PER_CAREER = 400;
const CAREERS = 10;
const SUPPLIES = Object.keys(ITEMS).filter((id) => ['ammo', 'mag', 'med'].includes(ITEMS[id].type));
const MEALS = Object.keys(ITEMS).filter((id) => ['food', 'drink'].includes(ITEMS[id].type));

const pickAny = (src, list) => (list.length ? pick(src, list) : undefined);
const wornGuns = ({ equipped }) => [equipped.primary, equipped.sidearm].filter(Boolean);

/** Every magazine, cell and round there is. Cells count whatever their charge. Kit guns count only if asked. */
function census(state, { kitGuns = false } = {}) {
  const count = {};
  const add = (id, n) => { if (n) count[id] = (count[id] ?? 0) + n; };
  for (const [id, n] of Object.entries(state.items)) if (['ammo', 'mag'].includes(ITEMS[id].type)) add(id, n);
  add('cell', state.cells.length);
  for (const gun of [...wornGuns(state), ...state.equipment].filter(({ id, kit }) => GUNS[id] && (kitGuns || !kit))) addLoaded(gun, add);
  for (const { id, n, rounds } of state.run?.rig.stacks ?? []) {
    if (!['ammo', 'mag'].includes(ITEMS[id].type)) continue;
    add(id, n);
    if (rounds && id !== 'cell') add(`r_${ITEMS[id].ammo}`, rounds.reduce((sum, r) => sum + r, 0));
  }
  for (const gun of state.run?.found.equipment ?? []) if (GUNS[gun.id]) addLoaded(gun, add);
  return count;
}

function addLoaded({ id, loaded }, add) {
  const { ammo } = GUNS[id];
  if (!loaded) return;
  if (ammo === 'cell') return add('cell', 1);
  if (ammo !== 'shell') add(loaded.size === ITEMS[`m_${ammo}`].rounds ? `m_${ammo}` : `m_${ammo}_x`, 1);
  add(`r_${ammo}`, loaded.rounds);
}

/** What an action added to the census, without zeros. */
function change(before, after) {
  const ids = new Set([...Object.keys(before), ...Object.keys(after)]);
  return Object.fromEntries([...ids].map((id) => [id, (after[id] ?? 0) - (before[id] ?? 0)]).filter(([, n]) => n));
}

function assertSound(value, path = 'state') {
  if (typeof value === 'number') assert.ok(Number.isFinite(value) && value >= 0, `${path} is ${value}`);
  else if (value && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) assertSound(inner, `${path}.${key}`);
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
    const found = events.some(({ type }) => type === 'opened' || type === 'looted');
    if (!found) for (const [id, n] of Object.entries(delta)) assert.ok(n < 0, `${id} appeared: ${n}`);
    // Meddling mid-run
    if (chance(src, 0.001)) act(state, src);
  }
}

/** Does one random action and checks what it did to magazines and rounds. */
function act(state, src) {
  const before = structuredClone(state);
  const name = pick(src, Object.keys(ACTIONS));
  const [result, expected = {}] = ACTIONS[name](state, src);
  if (!result.ok) {
    assert.equal(typeof result.why, 'string');
    assert.deepEqual(state, before, `${name} was refused but changed something`);
    return;
  }
  assert.deepEqual(change(census(before), census(state)), change({}, expected), name);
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
  const { items } = state;
  Object.assign(state, { items: {}, equipment: [] });
  for (const slot of Object.keys(state.equipped)) state.equipped[slot] = null;
  assert.ok(takeKit(state).ok);
  if (chance(src, 0.5)) state.items = items;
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
      if (chance(src, 0.1)) recoverHome(state, int(src, 0, 2000));
      if (chance(src, 0.05)) {
        assertCanStart(state);
        // The same with every worn gun empty and nothing in storage.
        const dry = Object.assign(structuredClone(state), { items: {}, equipment: [] });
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
