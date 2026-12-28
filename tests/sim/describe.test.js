import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GEAR } from '../../src/data/gear.js';
import { GUNS } from '../../src/data/guns.js';
import { ITEMS } from '../../src/data/items.js';
import { compare, effectOf, statLines, traits } from '../../src/sim/describe.js';
import { rarityName } from '../../src/sim/equipment.js';

const item = (id, extra = {}) => ({ uid: 1, id, rarity: 0, perks: [], bonus: null, kit: false, ...extra });
const texts = (inst) => Object.fromEntries(statLines(inst).map(({ label, text }) => [label, text]));
const changes = (inst, worn) => Object.fromEntries(compare(inst, worn).map(({ label, change }) => [label, change]));

test('gun stats read as plain words', () => {
  assert.deepEqual(texts(item('arifle')), {
    Damage: '7 a shot',
    'Fire rate': '12.5 shots a second',
    'Damage a second': '88',
    Accuracy: '84%',
    'Armor ignored': '25%',
    'Critical hits': '6%',
    Reload: '1.5 seconds',
    Holds: '30 rounds',
  });
  const pump = texts(item('pump'));
  assert.deepEqual([pump.Damage, pump['Fire rate'], pump.Reload, pump.Holds], ['7 × 8 pellets', '1 shot a second', '0.7 seconds a shell', '6 shells']);
  const burst = texts(item('burst'));
  assert.deepEqual([burst.Damage, burst['Fire rate']], ['15 × 3 shots', '1.5 bursts a second']);
  assert.equal(texts(item('rail')).Holds, '20 charges, 2 a shot');
});

test('gun stats use the magazine that is in the gun', () => {
  assert.equal(texts(item('arifle', { loaded: { size: 60, rounds: 3 } })).Holds, '60 rounds');
});

test('gear stats read as plain words', () => {
  assert.deepEqual(texts(item('helmet2')), { 'Protects head': 'Stops 62%', Accuracy: '+3%' });
  assert.deepEqual(texts(item('armor3')), { 'Protects chest, stomach, arms and legs': 'Stops 75%', Walking: '20% slower' });
  assert.deepEqual(texts(item('rig3')), { 'Rig space': '20 squares, 4×5', Reloading: '20% slower' });
  assert.deepEqual(texts(item('boots1')), { Walking: '15% faster' });
  assert.deepEqual(texts(item('boots2')), { 'Leg fractures': '50% fewer' });
  assert.deepEqual(texts(item('boots3')), { 'Heavy gear': 'No slowdown' });
  assert.deepEqual(texts(item('tool1')), { 'Crates and lockers': 'Searches 50% faster' });
  assert.deepEqual(texts(item('tool3')), { 'Safes and display cases': 'Searches 60% faster' });
});

test('every gun and piece of gear has at least one stat, and rarity shows in them', () => {
  for (const id of [...Object.keys(GUNS), ...Object.keys(GEAR)]) assert.ok(statLines(item(id)).length, id);
  assert.equal(texts(item('hcannon', { rarity: 3 })).Damage, '51 a shot');
});

test('compare says which way each stat moves', () => {
  assert.deepEqual(changes(item('smg'), item('smg')), Object.fromEntries(statLines(item('smg')).map(({ label }) => [label, null])));
  const sniper = changes(item('sniper'), item('smg'));
  assert.deepEqual([sniper.Damage, sniper['Fire rate'], sniper.Reload], ['better', 'worse', 'worse']);
  assert.deepEqual(changes(item('armor3'), item('armor2')), {
    'Protects chest, stomach, arms and legs': 'better', Walking: 'worse',
  });
  // A stat only the worn piece has is lost.
  const lost = compare(item('boots2'), item('boots1')).find(({ label }) => label === 'Walking');
  assert.deepEqual([lost.text, lost.was, lost.change], ['Normal', '15% faster', 'worse']);
});

test('traits are the gun\'s own quirks, its perks and its bonus', () => {
  const names = (inst) => traits(inst).map(({ name }) => name);
  assert.deepEqual(names(item('smg')), []);
  assert.deepEqual(names(item('sniper', { perks: ['saver'], bonus: 'acc' })), ['Opening shot', 'Saver', 'Bonus']);
  assert.deepEqual(names(item('beam')), ['Ramps up']);
  assert.deepEqual(names(item('rail')), ['Piercing beam']);
  assert.deepEqual(names(item('helmet1', { perks: ['padded'] })), ['Padded']);
  for (const [id, bonus] of [['smg', 'reload'], ['rig1', 'rigGrid'], ['boots2', 'fractureLeg']]) {
    assert.match(traits(item(id, { bonus }))[0].text, /^[A-Z][a-z ]+$/);
  }
});

test('effectOf says what using an item does', () => {
  assert.equal(effectOf('beans'), '+20 food');
  assert.equal(effectOf('juice'), '+30 water, +10 food');
  assert.equal(effectOf('medkit'), 'Up to 100 health');
  assert.equal(effectOf('poetry'), '+15 XP');
  assert.equal(effectOf('scrapm'), null);
});

test('every rarity in the game has a name', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(rarityName), ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic']);
  for (const { rarity } of Object.values(ITEMS)) assert.ok(rarityName(rarity));
});
