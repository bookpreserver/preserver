import { test } from 'node:test';
import assert from 'node:assert/strict';
import B from '../../src/data/balance.js';
import { GEAR } from '../../src/data/gear.js';
import { GUNS } from '../../src/data/guns.js';
import { ITEMS } from '../../src/data/items.js';
import { compare, effectOf, glance, outfitText, statLines, traits } from '../../src/sim/describe.js';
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
    Recoil: '−4% accuracy in long bursts',
    Holds: '30 rounds',
  });
  const pump = texts(item('pump'));
  assert.deepEqual([pump.Damage, pump['Fire rate'], pump.Reload, pump.Holds], ['7 × 8 pellets', '1 shot a second', '0.7 seconds a shell', '6 shells']);
  const burst = texts(item('burst'));
  assert.deepEqual([burst.Damage, burst['Fire rate']], ['15 × 3 shots', '1.5 bursts a second']);
  // What is lost on average over a full magazine, so one that kicks hard but slowly loses less than one that never pauses.
  const recoil = (id) => texts(item(id)).Recoil;
  assert.deepEqual(['burst', 'lmg', 'brifle', 'pistol'].map(recoil), ['−3% accuracy in long bursts', '−6% accuracy in long bursts', '−1% accuracy in long bursts', 'None']);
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
  assert.deepEqual(texts(item('tool1')), { 'Crates and lockers': 'Opens locked ones' });
  assert.deepEqual(texts(item('tool3', { rarity: 2 })), { 'Safes and display cases': 'Opens locked ones', 'Extra item': '30% chance' });
});

test('every gun and piece of gear has at least one stat, and rarity shows in them', () => {
  for (const id of [...Object.keys(GUNS), ...Object.keys(GEAR)]) assert.ok(statLines(item(id)).length, id);
  assert.equal(texts(item('hcannon', { rarity: 3 })).Damage, '51 a shot');
});

test('glance picks two or three short stats, with the full words beside them', () => {
  const rows = (id, extra) => glance(item(id, extra)).rows;
  assert.deepEqual(rows('arifle'), [['Damage', '7'], ['Fire rate', '12.5/s'], ['Accuracy', '84%']]);
  assert.deepEqual(rows('pump')[0], ['Damage', '7 × 8']);
  assert.deepEqual(rows('burst').slice(0, 2), [['Damage', '15 × 3'], ['Fire rate', '1.5/s']]);
  assert.deepEqual(rows('helmet2'), [['Damage stopped', '62%'], ['Covers', 'head'], ['Accuracy', '+3%']]);
  assert.deepEqual(rows('armor2'), [['Damage stopped', '62%'], ['Covers', 'chest, stomach']]);
  assert.deepEqual(rows('armor3'), [['Damage stopped', '75%'], ['Covers', 'all but head'], ['Walking', '20% slower']]);
  assert.deepEqual(rows('rig3'), [['Space', '4×5'], ['Reloading', '20% slower']]);
  assert.deepEqual(rows('boots2'), [['Leg fractures', '50% fewer']]);
  assert.deepEqual(rows('tool2', { rarity: 1 }), [['Unlocks', 'registers, file cabinets'], ['Extra item', '15% chance']]);

  assert.equal(glance(item('pump')).said, 'Damage: 7 times 8 pellets. Fire rate: 1 shot a second. Accuracy: 58%.');
  assert.equal(glance(item('rig3')).said, 'Rig space: 20 squares, 4 by 5. Reloading: 20% slower.');
});

test('glance takes every stat from the piece itself, in the same order for its kind', () => {
  for (const [id, { slot }] of Object.entries({ ...GUNS, ...GEAR })) {
    const { rows, said } = glance(item(id, { rarity: 3 }));
    assert.ok(rows.length >= 1 && rows.length <= 3, id);
    assert.ok(rows.every(([, text]) => !/NaN|undefined/.test(text)) && !/[×]/.test(said), id);
    const first = { helmet: 'Damage stopped', armor: 'Damage stopped', rig: 'Space', backpack: 'Space', tool: 'Unlocks' }[slot];
    if (first) assert.equal(rows[0][0], first);
    if (GUNS[id]) assert.deepEqual(rows.map(([label]) => label), ['Damage', 'Fire rate', 'Accuracy']);
  }
  assert.notDeepEqual(glance(item('hcannon', { rarity: 3 })).rows, glance(item('hcannon')).rows);
});

test('outfitText says how all that is worn changes walking, as the rules add it up', () => {
  const wearing = (...ids) => outfitText(Object.fromEntries(ids.map((id) => [id, item(id)])));
  assert.equal(wearing('helmet1'), 'Your gear does not slow you down.');
  assert.equal(wearing('armor3', 'backpack3'), 'With this gear you walk 30% slower.');
  assert.equal(wearing('armor3', 'backpack3', 'boots3'), 'Your gear does not slow you down.');
  assert.equal(wearing('boots1'), 'With this gear you walk 15% faster.');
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

test('accuracy is never shown above what a fight allows', () => {
  const sure = item('beam', { bonus: 'acc', rarity: 1 });
  const most = `${Math.round(B.fight.acc.max * 100)}%`;
  assert.equal(texts(sure).Accuracy, most);
  assert.deepEqual(glance(sure).rows[2], ['Accuracy', most]);
  assert.equal(compare(sure, item('beam')).find(({ key }) => key === 'acc').change, null);
});

test('with boots that cancel slowdown, no other piece is shown as slowing the runner down', () => {
  const equipped = { armor: item('armor3'), boots: item('boots3') };
  const walking = (lines) => lines.find(({ key }) => key === 'walk');
  assert.equal(walking(statLines(item('armor3'), equipped)).text, '20% slower, but your boots cancel it');
  assert.equal(walking(statLines(item('armor3'), { armor: item('armor3') })).text, '20% slower');
  assert.deepEqual(glance(item('armor3'), equipped).rows, [['Damage stopped', '75%'], ['Covers', 'all but head']]);
  assert.doesNotMatch(glance(item('armor3'), equipped).said, /Walking/);
  assert.equal(walking(compare(item('armor3'), item('armor2'), equipped)).change, null);
  // Boots that are not worn cancel nothing, and faster boots stay faster.
  assert.equal(glance(item('armor3'), { boots: item('boots1') }).rows.length, 3);
  assert.equal(glance(item('boots1'), equipped).rows[0][1], '15% faster');
});
