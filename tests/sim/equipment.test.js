import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGun, makeGear, gunStats, runnerStats, label, sellPrice } from '../../src/sim/equipment.js';
import { GUNS } from '../../src/data/guns.js';
import { GEAR, GEAR_PERKS } from '../../src/data/gear.js';

const newish = () => ({ uid: 1 });
const none = {
  primary: null, sidearm: null, helmet: null, armor: null,
  rig: null, backpack: null, boots: null, tool: null,
};
const item = (id, extra = {}) => ({ uid: 1, id, rarity: 0, perks: [], bonus: null, kit: false, ...extra });
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

test('perk count follows rarity', () => {
  const s = newish(), src = { rng: 3 };
  assert.deepEqual([0, 1, 2, 3].map(r => makeGun(s, src, 'smg', r).perks.length), [0, 0, 1, 2]);
  assert.ok(makeGun(s, src, 'smg', 1).bonus);
});

test('only Uncommon guns get a bonus, and Epic perks are distinct', () => {
  const s = newish(), src = { rng: 7 };
  for (const id of Object.keys(GUNS)) {
    for (const rarity of [0, 2, 3]) assert.equal(makeGun(s, src, id, rarity).bonus, null);
    for (let i = 0; i < 20; i++) assert.equal(new Set(makeGun(s, src, id, 3).perks).size, 2);
  }
});

test('instances take their uid from state and their randomness from src', () => {
  const s = newish(), src = { rng: 3 };
  assert.equal(makeGun(s, src, 'smg', 3).uid, 1);
  assert.equal(makeGear(s, src, 'rig1', 0).uid, 2);
  assert.equal(s.uid, 3);
  assert.notEqual(src.rng, 3);
  assert.deepEqual(makeGun(newish(), { rng: 9 }, 'smg', 3), makeGun(newish(), { rng: 9 }, 'smg', 3));
});

test('new guns are loaded with a standard magazine, cell or full tube', () => {
  const loaded = (id) => makeGun(newish(), { rng: 1 }, id, 0).loaded;
  assert.deepEqual(['pistol', 'arifle', 'brifle', 'rail', 'pump', 'ashotgun'].map(loaded),
    [18, 30, 10, 20, 6, 10].map(n => ({ size: n, rounds: n })));
});

test('an Uncommon gun bonus is one stat improved 8% in the helpful direction', () => {
  const better = { dmg: 1.08, rate: 0.92, acc: 1.08, ap: 1.08, reload: 0.92, crit: 1.08 };
  const seen = new Set(), src = { rng: 11 };
  for (let i = 0; i < 100; i++) {
    const gun = makeGun(newish(), src, 'arifle', 1);
    seen.add(gun.bonus);
    near(gunStats(gun)[gun.bonus], GUNS.arifle[gun.bonus] * better[gun.bonus]);
  }
  assert.deepEqual([...seen].sort(), Object.keys(better).sort());
});

test('a gun with no armor piercing never rolls it as a bonus', () => {
  const src = { rng: 5 };
  for (let i = 0; i < 100; i++) assert.notEqual(makeGun(newish(), src, 'pistol', 1).bonus, 'ap');
});

test('gunStats applies rarity damage and stat perks without touching the tables', () => {
  const before = structuredClone(GUNS);
  near(gunStats(item('arifle', { rarity: 1 })).dmg, 11);
  near(gunStats(item('arifle', { rarity: 2 })).dmg, 11 * 1.08);
  near(gunStats(item('arifle', { rarity: 3 })).dmg, 11 * 1.16);
  const s = gunStats(item('arifle', { perks: ['fast', 'ap'] }));
  near(s.reload, 2.1 * 0.75);
  near(s.ap, 0.35);
  assert.deepEqual([...s.perks], ['fast', 'ap']);
  assert.deepEqual(GUNS, before);
});

test('conditional perks are only reported', () => {
  const perks = ['opening', 'finisher', 'crowd', 'saver', 'steady'];
  const { perks: reported, ...stats } = gunStats(item('smg', { perks }));
  assert.deepEqual([...reported], perks);
  assert.deepEqual(stats, GUNS.smg);
});

test('epic rig has one perk plus a bonus', () => {
  const rig = makeGear(newish(), { rng: 3 }, 'rig1', 3);
  assert.deepEqual(rig.perks, ['medic']);
  assert.equal(rig.bonus, 'rigSlots');
  const tool = makeGear(newish(), { rng: 3 }, 'tool1', 3);
  assert.deepEqual(tool.perks, ['lucky']);
  assert.equal(tool.bonus, 'search');
});

test('size 3 gear can also roll light, smaller gear cannot', () => {
  assert.deepEqual(makeGear(newish(), { rng: 3 }, 'rig3', 3).perks.sort(), ['light', 'medic']);
  const src = { rng: 3 };
  for (const id of Object.keys(GEAR).filter(id => GEAR[id].size < 3)) {
    for (let i = 0; i < 20; i++) assert.ok(!makeGear(newish(), src, id, 3).perks.includes('light'));
  }
});

test('gear perks fit their slot and Common gear is plain', () => {
  const src = { rng: 13 };
  for (const [id, gear] of Object.entries(GEAR)) {
    const common = makeGear(newish(), src, id, 0);
    assert.deepEqual([common.perks, common.bonus], [[], null]);
    for (const perk of makeGear(newish(), src, id, 3).perks) assert.ok(GEAR_PERKS[perk].fits.includes(gear.slot));
  }
});

test('every gear bonus shows in runnerStats; heavy boots have no stat to improve', () => {
  const src = { rng: 17 };
  for (const [id, gear] of Object.entries(GEAR)) {
    const plain = runnerStats({ [gear.slot]: item(id) });
    for (let i = 0; i < 30; i++) {
      const made = makeGear(newish(), src, id, 1);
      if (id === 'boots3') assert.equal(made.bonus, null);
      else assert.notDeepEqual(runnerStats({ [gear.slot]: made }), plain, `${id} ${made.bonus}`);
    }
  }
});

test('gear bonuses move the helpful way, and slots gain at least 1', () => {
  const stats = (slot, id, bonus) => runnerStats({ [slot]: item(id, { rarity: 1, bonus }) });
  assert.equal(stats('rig', 'rig1', 'rigSlots').rigSlots, 9);
  assert.equal(stats('backpack', 'backpack3', 'packSlots').packSlots, 21);
  near(stats('armor', 'armor3', 'walk').walk, 0.75 * 1.08);
  near(stats('rig', 'rig3', 'reload').reload, 1.2 * 0.92);
  near(stats('helmet', 'helmet3', 'searchAll').search.safe, 1.15 * 0.92);
  near(stats('helmet', 'helmet2', 'acc').acc, 0.03 * 1.08);
  near(stats('tool', 'tool3', 'search').search.safe, 0.45 * 0.92);
  near(stats('boots', 'boots2', 'fractureLeg').fractureLeg, 0.5 * 0.92);
});

test('base slots', () => {
  const r = runnerStats(none);
  assert.equal(r.packSlots, 6);
  assert.equal(r.rigSlots, 6);
});

test('no gear is neutral', () => {
  const r = runnerStats(none);
  for (const key of ['walk', 'reload', 'fractureLeg', 'bleed', 'fracture', 'treat', 'drain']) assert.equal(r[key], 1, key);
  assert.equal(r.acc, 0);
  assert.equal(r.luck, 0);
  assert.deepEqual(r.block, { head: 0, chest: 0, stomach: 0, armL: 0, armR: 0, legL: 0, legR: 0 });
  assert.deepEqual(r.search, { shelf: 1, crate: 1, register: 1, locker: 1, cabinet: 1, case: 1, safe: 1, cache: 1 });
});

test('large backpack gives 20 slots and slows walking', () => {
  const r = runnerStats({ ...none, backpack: item('backpack3') });
  assert.equal(r.packSlots, 20);
  near(r.walk, 0.88);
});

test('heavy boots cancel the walk penalty of level 3 armor and a large backpack', () => {
  const heavy = { ...none, armor: item('armor3'), backpack: item('backpack3') };
  near(runnerStats(heavy).walk, 0.75 * 0.88);
  assert.equal(runnerStats({ ...heavy, boots: item('boots3') }).walk, 1);
});

test('rarity raises gear block', () => {
  near(runnerStats({ armor: item('armor1', { rarity: 1 }) }).block.chest, 0.20);
  near(runnerStats({ armor: item('armor1', { rarity: 2 }) }).block.chest, 0.20 * 1.08);
  near(runnerStats({ helmet: item('helmet1', { rarity: 3 }) }).block.head, 0.20 * 1.16);
});

test('gear perks change their stat', () => {
  const r = runnerStats({
    helmet: item('helmet1', { perks: ['padded'] }),
    armor: item('armor1', { perks: ['braced'] }),
    rig: item('rig1', { perks: ['medic'] }),
    backpack: item('backpack1', { perks: ['insulated', 'lucky'] }),
    tool: item('tool1', { perks: ['lucky'] }),
  });
  near(r.bleed, 0.6);
  near(r.fracture, 0.5);
  near(r.treat, 0.65);
  near(r.drain, 0.7);
  near(r.luck, 0.2);
});

test("light halves that item's penalty only", () => {
  const light = (slot, id) => runnerStats({ [slot]: item(id, { perks: ['light'] }) });
  near(light('armor', 'armor3').walk, 0.875);
  near(light('rig', 'rig3').reload, 1.1);
  near(light('helmet', 'helmet3').search.crate, 1.075);
  near(runnerStats({ armor: item('armor3', { perks: ['light'] }), backpack: item('backpack3') }).walk, 0.875 * 0.88);
});

test('label', () => {
  assert.equal(label({ id: 'rail', rarity: 3 }), 'Epic Railgun');
  assert.equal(label({ id: 'helmet2', rarity: 2 }), 'Rare Level 2 helmet');
});

test('sellPrice is half the rarity price, and nothing for kit', () => {
  assert.deepEqual([0, 1, 2, 3].map(rarity => sellPrice(item('smg', { rarity }))), [75, 120, 225, 450]);
  assert.equal(sellPrice(item('tool1', { rarity: 1 })), 32);
  assert.equal(sellPrice(item('smg', { rarity: 3, kit: true })), 0);
});
