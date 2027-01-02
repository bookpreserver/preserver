import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gridInside, makeGun, makeGear, gunStats, runnerStats, label, sellPrice } from '../../src/sim/equipment.js';
import { GUNS } from '../../src/data/guns.js';
import { GEAR, GEAR_PERKS } from '../../src/data/gear.js';
import { LOCKED } from '../../src/data/maps.js';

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
  const { dmg, reload, ap } = GUNS.arifle;
  near(gunStats(item('arifle', { rarity: 1 })).dmg, dmg);
  near(gunStats(item('arifle', { rarity: 2 })).dmg, dmg * 1.08);
  near(gunStats(item('arifle', { rarity: 3 })).dmg, dmg * 1.16);
  const s = gunStats(item('arifle', { perks: ['fast', 'ap'] }));
  near(s.reload, reload * 0.75);
  near(s.ap, ap + 0.2);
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
  assert.equal(rig.bonus, 'rigGrid');
  const tool = makeGear(newish(), { rng: 3 }, 'tool1', 3);
  assert.deepEqual(tool.perks, ['lucky']);
  assert.equal(tool.bonus, 'extra');
});

test('light is only offered on gear with a penalty', () => {
  assert.deepEqual(makeGear(newish(), { rng: 3 }, 'rig3', 3).perks.sort(), ['light', 'medic']);
  for (const [id, perk, bonus] of [['boots3', 'braced', 'walk'], ['tool3', 'lucky', 'extra']]) {
    const made = makeGear(newish(), { rng: 3 }, id, 3);
    assert.deepEqual([made.perks, made.bonus], [[perk], bonus]);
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

// Every perk each piece of gear can roll.
const ROLLABLE = {
  helmet1: ['padded'], helmet2: ['padded'], helmet3: ['light', 'padded'],
  armor1: ['braced', 'padded'], armor2: ['braced', 'padded'], armor3: ['braced', 'light', 'padded'],
  rig1: ['medic'], rig2: ['medic'], rig3: ['light', 'medic'],
  backpack1: ['insulated', 'lucky'], backpack2: ['insulated', 'lucky'], backpack3: ['insulated', 'light', 'lucky'],
  boots1: ['braced'], boots2: ['braced'], boots3: ['braced'],
  tool1: ['lucky'], tool2: ['lucky'], tool3: ['lucky'],
};
const PERKS_BY_RARITY = { 1: 0, 2: 1, 3: 2 };

/** Makes many instances, checks their perk and bonus counts, and returns everything that was rolled. */
function rollMany(make, src, id, rarity, offered) {
  const perks = new Set(), bonuses = new Set();
  const count = Math.min(PERKS_BY_RARITY[rarity], offered);
  const hasBonus = rarity === 1 || count < PERKS_BY_RARITY[rarity];
  for (let i = 0; i < 200; i++) {
    const made = make(newish(), src, id, rarity);
    assert.equal(new Set(made.perks).size, count, `${id} rarity ${rarity} perks`);
    assert.equal(made.perks.length, count, `${id} rarity ${rarity} perks`);
    assert.equal(made.bonus !== null, hasBonus, `${id} rarity ${rarity} bonus`);
    made.perks.forEach(perk => perks.add(perk));
    if (made.bonus) bonuses.add(made.bonus);
  }
  return { perks: [...perks].sort(), bonuses: [...bonuses] };
}

test('every gear piece rolls only perks and bonuses that do something for it', () => {
  const src = { rng: 17 };
  assert.deepEqual(Object.keys(ROLLABLE).sort(), Object.keys(GEAR).sort());
  for (const [id, gear] of Object.entries(GEAR)) {
    const stats = (extra) => runnerStats({ [gear.slot]: item(id, extra) });
    for (const rarity of [1, 2, 3]) {
      const rolled = rollMany(makeGear, src, id, rarity, ROLLABLE[id].length);
      assert.deepEqual(rolled.perks, rarity === 1 ? [] : ROLLABLE[id], id);
      for (const perk of rolled.perks) {
        assert.notDeepEqual(stats({ rarity, perks: [perk] }), stats({ rarity }), `${id} ${perk}`);
      }
      for (const bonus of rolled.bonuses) {
        assert.notDeepEqual(stats({ rarity, bonus }), stats({ rarity }), `${id} ${bonus}`);
      }
    }
    const uncommon = makeGear(newish(), src, id, 1);
    assert.notDeepEqual(runnerStats({ [gear.slot]: uncommon }), stats(), `Uncommon ${id}`);
  }
});

test('every gun rolls only perks and bonuses that do something for it', () => {
  const conditional = ['opening', 'finisher', 'crowd', 'saver', 'steady'];
  const statOf = { fast: 'reload', ap: 'ap' };
  const src = { rng: 19 };
  for (const id of Object.keys(GUNS)) {
    const stats = (extra) => gunStats(item(id, extra));
    for (const rarity of [1, 2, 3]) {
      const rolled = rollMany(makeGun, src, id, rarity, conditional.length + Object.keys(statOf).length);
      for (const perk of rolled.perks) {
        const made = stats({ rarity, perks: [perk] });
        if (conditional.includes(perk)) assert.ok(made.perks.has(perk), `${id} ${perk}`);
        else assert.notEqual(made[statOf[perk]], stats({ rarity })[statOf[perk]], `${id} ${perk}`);
      }
      for (const bonus of rolled.bonuses) {
        assert.notEqual(stats({ rarity, bonus })[bonus], stats({ rarity })[bonus], `${id} ${bonus}`);
      }
    }
    assert.notDeepEqual(gunStats(makeGun(newish(), src, id, 1)), stats(), `Uncommon ${id}`);
  }
});

test("the opening perk leaves the sniper's own opening multiplier readable", () => {
  const sniper = gunStats(item('sniper', { rarity: 2, perks: ['opening'] }));
  assert.equal(sniper.opening, 2);
  assert.ok(sniper.perks.has('opening'));
});

test("Uncommon heavy boots are faster, even while cancelling other gear's penalties", () => {
  const boots = makeGear(newish(), { rng: 3 }, 'boots3', 1);
  near(runnerStats({ boots }).walk, 1.08);
  near(runnerStats({ boots, armor: item('armor3'), backpack: item('backpack3') }).walk, 1.08);
});

test('gear bonuses move the helpful way, and rigs and backpacks gain a row', () => {
  const stats = (slot, id, bonus) => runnerStats({ [slot]: item(id, { rarity: 1, bonus }) });
  assert.deepEqual(stats('rig', 'rig1', 'rigGrid').rigGrid, [4, 4]);
  assert.deepEqual(stats('backpack', 'backpack3', 'packGrid').packGrid, [6, 7]);
  near(stats('armor', 'armor3', 'walk').walk, GEAR.armor3.walk * 1.08);
  near(stats('rig', 'rig3', 'reload').reload, 1.2 * 0.92);
  near(stats('helmet', 'helmet3', 'searchAll').search.safe, 1.15 * 0.92);
  near(stats('helmet', 'helmet2', 'acc').acc, 0.03 * 1.08);
  near(stats('helmet', 'helmet3', 'searchAll').search.drops, 1.15 * 0.92);
  near(stats('tool', 'tool3', 'extra').extra, LOCKED.extra[1] * 1.08);
  near(stats('boots', 'boots2', 'fractureLeg').fractureLeg, 0.5 * 0.92);
});

test('backpacks and rigs have the squares of their size, and 4x2 without one', () => {
  const grids = (slot, key) => [null, 1, 2, 3].map((size) => runnerStats({ ...none, [slot]: size && item(`${slot}${size}`) })[key]);
  assert.deepEqual(grids('backpack', 'packGrid'), [[4, 2], [4, 4], [5, 5], [6, 6]]);
  assert.deepEqual(grids('rig', 'rigGrid'), [[4, 2], [4, 3], [4, 4], [4, 5]]);
});

test('no gear is neutral', () => {
  const r = runnerStats(none);
  for (const key of ['walk', 'reload', 'fractureLeg', 'bleed', 'fracture', 'treat', 'drain']) assert.equal(r[key], 1, key);
  assert.equal(r.acc, 0);
  assert.equal(r.luck, 0);
  assert.deepEqual(r.block, { head: 0, chest: 0, stomach: 0, armL: 0, armR: 0, legL: 0, legR: 0 });
  assert.deepEqual(r.search, { shelf: 1, crate: 1, register: 1, locker: 1, cabinet: 1, case: 1, safe: 1, cache: 1, drops: 1 });
});

test('a large backpack slows walking', () => {
  const r = runnerStats({ ...none, backpack: item('backpack3') });
  near(r.walk, 0.88);
});

test('heavy boots cancel the walk penalty of level 3 armor and a large backpack', () => {
  const heavy = { ...none, armor: item('armor3'), backpack: item('backpack3') };
  near(runnerStats(heavy).walk, GEAR.armor3.walk * 0.88);
  assert.equal(runnerStats({ ...heavy, boots: item('boots3') }).walk, 1);
});

test('rarity raises gear block', () => {
  const { armor1: { block: { chest } }, helmet1: { block: { head } } } = GEAR;
  near(runnerStats({ armor: item('armor1', { rarity: 1 }) }).block.chest, chest);
  near(runnerStats({ armor: item('armor1', { rarity: 2 }) }).block.chest, chest * 1.08);
  near(runnerStats({ helmet: item('helmet1', { rarity: 3 }) }).block.head, head * 1.16);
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
  const armor = (1 + GEAR.armor3.walk) / 2;
  near(light('armor', 'armor3').walk, armor);
  near(light('rig', 'rig3').reload, 1.1);
  near(light('helmet', 'helmet3').search.crate, 1.075);
  near(runnerStats({ armor: item('armor3', { perks: ['light'] }), backpack: item('backpack3') }).walk, armor * 0.88);
});

test('label', () => {
  assert.equal(label({ id: 'rail', rarity: 3 }), 'Epic Railgun');
  assert.equal(label({ id: 'helmet2', rarity: 2 }), 'Rare Level 2 helmet');
});

test('sellPrice is half the rarity price, and nothing for kit', () => {
  assert.deepEqual([0, 1, 2, 3].map(rarity => sellPrice(item('smg', { rarity }))), [40, 64, 120, 240]);
  assert.equal(sellPrice(item('tool1', { rarity: 1 })), 16);
  assert.equal(sellPrice(item('smg', { rarity: 3, kit: true })), 0);
});

test('gridInside gives the squares of a backpack or rig with its bonus, and nothing for the rest', () => {
  const { packGrid: [w, h] } = GEAR.backpack2;
  assert.deepEqual(gridInside(item('backpack2')), [w, h]);
  assert.deepEqual(gridInside(item('backpack2', { bonus: 'packGrid' })), runnerStats({ backpack: item('backpack2', { bonus: 'packGrid' }) }).packGrid);
  assert.deepEqual(gridInside(item('rig1')), GEAR.rig1.rigGrid);
  for (const id of ['boots1', 'smg']) assert.equal(gridInside(item(id, { bonus: id === 'smg' ? 'dmg' : null })), null);
});
