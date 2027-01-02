import { test } from 'node:test';
import assert from 'node:assert/strict';
import B from '../../src/data/balance.js';
import { GEAR } from '../../src/data/gear.js';
import { GUNS } from '../../src/data/guns.js';
import { ITEMS } from '../../src/data/items.js';
import { CURVE, MASTERIES, SKILLS } from '../../src/data/skills.js';
import { compare, effectOf, gainedSkills, glance, outfitText, progressText, skillRows, statLines, stillLoadingText, traits } from '../../src/sim/describe.js';
import { rarityName } from '../../src/sim/equipment.js';
import { newSkills } from '../../src/sim/skills.js';

const item = (id, extra = {}) => ({ uid: 1, id, rarity: 0, perks: [], bonus: null, kit: false, ...extra });
/** Someone who wears these, with this level in Strength. */
const runner = (equipped, strength = 0) => {
  const state = { equipped, ...newSkills() };
  state.skills.strength = SKILLS.strength.first * strength ** CURVE;
  return state;
};
const texts = (inst) => Object.fromEntries(statLines(inst).map(({ label, text }) => [label, text]));
const changes = (inst, worn) => Object.fromEntries(compare(inst, worn).map(({ label, change }) => [label, change]));

test('gun stats read as plain words', () => {
  assert.deepEqual(texts(item('arifle')), {
    Damage: '7 a shot',
    'Fire rate': '12.5 shots a second',
    'Damage a second': '88',
    Accuracy: '84%',
    'Armor ignored': '38%',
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
  assert.deepEqual(texts(item('tool1')), { Opens: 'crates, lockers' });
  assert.deepEqual(texts(item('tool3', { rarity: 2 })), { Opens: 'safes, display cases', 'Extra Rare from locks': '60% chance' });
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
  assert.deepEqual(rows('tool2', { rarity: 1 }), [['Opens', 'registers, file cabinets'], ['Extra Rare from locks', '20% chance']]);

  assert.equal(glance(item('pump')).said, 'Damage: 7 times 8 pellets. Fire rate: 1 shot a second. Accuracy: 58%.');
  assert.equal(glance(item('rig3')).said, 'Rig space: 20 squares, 4 by 5. Reloading: 20% slower.');
});

test('glance takes every stat from the piece itself, in the same order for its kind', () => {
  for (const [id, { slot }] of Object.entries({ ...GUNS, ...GEAR })) {
    const { rows, said } = glance(item(id, { rarity: 3 }));
    assert.ok(rows.length >= 1 && rows.length <= 3, id);
    assert.ok(rows.every(([, text]) => !/NaN|undefined/.test(text)) && !/[×]/.test(said), id);
    const first = { helmet: 'Damage stopped', armor: 'Damage stopped', rig: 'Space', backpack: 'Space', tool: 'Opens' }[slot];
    if (first) assert.equal(rows[0][0], first);
    if (GUNS[id]) assert.deepEqual(rows.map(([label]) => label), ['Damage', 'Fire rate', 'Accuracy']);
  }
  assert.notDeepEqual(glance(item('hcannon', { rarity: 3 })).rows, glance(item('hcannon')).rows);
});

test('outfitText says how all that is worn changes walking, as the rules add it up', () => {
  const wearing = (...ids) => outfitText(runner(Object.fromEntries(ids.map((id) => [id, item(id)]))));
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

test('a stat that a piece can lack says so in its own way', () => {
  const extra = (inst, worn) => {
    const { text, was, change } = compare(inst, worn).find(({ key }) => key === 'extra');
    return [text, was, change];
  };
  assert.deepEqual(extra(item('tool1', { rarity: 2 }), item('tool1')), ['60% chance', 'None', 'better']);
  assert.deepEqual(extra(item('tool1'), item('tool1', { rarity: 2 })), ['None', '60% chance', 'worse']);
});

test('a tool for other locks is neither better nor worse', () => {
  const opens = (worn) => compare(item('tool3'), item(worn)).filter(({ label }) => label === 'Opens').map(({ text, was, change }) => [text, was, change]);
  assert.deepEqual(opens('tool1'), [['safes, display cases', 'crates, lockers', 'other']]);
  assert.deepEqual(opens('tool3'), [['safes, display cases', 'safes, display cases', null]]);
});

test('Strength takes its part of the slowdown off in every text, and nothing off what makes faster', () => {
  const armor = { armor: item('armor3') };
  const walking = (level, inst = item('armor3')) => statLines(inst, runner(armor, level)).find(({ key }) => key === 'walk').text;
  assert.deepEqual([0, 10, 20].map((level) => walking(level)), ['20% slower', '17% slower', '14% slower']);
  assert.equal(walking(20, item('boots1')), '15% faster');
  assert.equal(outfitText(runner(armor, 20)), 'With this gear you walk 14% slower.');
  assert.equal(outfitText(runner({ ...armor, boots: item('boots1') }, 20)), 'With this gear you walk 1% slower.'); // 1.15 × 0.86
  assert.deepEqual(glance(item('armor3'), runner(armor, 20)).rows.at(-1), ['Walking', '14% slower']);
  const compared = compare(item('armor3'), item('armor2'), runner(armor, 20)).find(({ key }) => key === 'walk');
  assert.deepEqual([compared.text, compared.change], ['14% slower', 'worse']);
});

// --- Skills ---

const withLevels = (levels) => {
  const state = newSkills();
  for (const [id, level] of Object.entries(levels)) {
    const [holder, table] = id in SKILLS ? [state.skills, SKILLS] : [state.masteries, MASTERIES];
    holder[id] = table[id].first * level ** CURVE;
  }
  return state;
};
const rowOf = (levels, id) => skillRows(withLevels(levels)).find((row) => row.id === id);

test('there is a row for every skill and then for every mastery', () => {
  const rows = skillRows(withLevels({ loot: 3 }));
  assert.deepEqual(rows.map(({ id, kind }) => [id, kind]), [
    ...Object.keys(SKILLS).map((id) => [id, 'skill']), ...Object.keys(MASTERIES).map((id) => [id, 'mastery']),
  ]);
  assert.deepEqual(rows[0], {
    id: 'loot', kind: 'skill', name: 'Loot speed', level: 3, share: 0, now: '3.8% faster searching', text: 'Trained by identifying items',
  });
});

test('a row says what comes at level 0, and what there is from then on', () => {
  const now = (id, level) => rowOf({ [id]: level }, id).now;
  assert.equal(now('loot', 0), 'Up to 25% faster searching');
  assert.equal(now('loot', 10), '12.5% faster searching');
  assert.equal(now('mags', 5), '10% faster loading');
  assert.equal(now('strength', 20), '30% less walking slowdown from gear');
  assert.equal(now('endurance', 20), '10% faster walking and 15% less food and water used');
  assert.equal(now('smg', 0), 'Up to 20% faster reloads, +5% accuracy and 50% less recoil');
  assert.deepEqual([1, 2, 4].map((level) => now('smg', level)), [
    '1% faster reloads, +0.3% accuracy and 2.5% less recoil', '2% faster reloads, +0.5% accuracy and 5% less recoil',
    '4% faster reloads, +1% accuracy and 10% less recoil',
  ]);
});

test('a boost has one decimal where it needs one, and none if it is whole', () => {
  const now = (id, level) => rowOf({ [id]: level }, id).now;
  assert.equal(now('smg', 9), '9% faster reloads, +2.3% accuracy and 22.5% less recoil');
  assert.equal(now('smg', 10), '10% faster reloads, +2.5% accuracy and 25% less recoil');
  assert.deepEqual([17, 18, 19].map((level) => now('loot', level)), ['21.3%', '22.5%', '23.8%'].map((n) => `${n} faster searching`));
  // Halves always go up, whatever is lost in the sums.
  const aims = Array.from({ length: 20 }, (_, i) => Number(now('rifle', i + 1).match(/\+([\d.]+)% accuracy/)[1]));
  assert.deepEqual(aims, aims.map((_, i) => Math.round((i + 1) * 2.5) / 10));
});

test('the bonus of a tool tells where the extra thing comes from', () => {
  assert.deepEqual(traits(item('tool1', { rarity: 1, bonus: 'extra' })), [{ name: 'Bonus', text: 'Finds an extra Rare in locks more often' }]);
});

test('less recoil is only promised where a gun of the type has any', () => {
  assert.equal(rowOf({}, 'energy').now, 'Up to 20% faster reloads and +5% accuracy');
  assert.equal(rowOf({ energy: 20 }, 'energy').now, '20% faster reloads and +5% accuracy');
  for (const { id, now } of skillRows(newSkills()).filter(({ kind }) => kind === 'mastery')) {
    assert.equal(now.includes('recoil'), Object.values(GUNS).some(({ type, recoil }) => type === id && recoil > 0), id);
  }
});

test('what is still loading are magazines, or shells if there is nothing else', () => {
  assert.equal(stillLoadingText('0:21', false), 'Magazines still loading: 0:21. Go takes them as they are.');
  assert.equal(stillLoadingText('0:03', true), 'Still loading shells: 0:03. Go takes what is loaded.');
});

test('every level can be seen to add something', () => {
  for (const id of [...Object.keys(SKILLS), ...Object.keys(MASTERIES)]) {
    const seen = Array.from({ length: 20 }, (_, i) => rowOf({ [id]: i + 1 }, id).now);
    assert.equal(new Set(seen).size, 20, id);
  }
});

test('a mastery names its guns, each in one row', () => {
  assert.equal(rowOf({}, 'marksman').text, 'Trained by hits and reloads with: Battle rifle, Sniper rifle');
  const all = skillRows(newSkills()).filter(({ kind }) => kind === 'mastery').flatMap(({ text }) => text.split(': ')[1].split(', '));
  assert.deepEqual(all.sort(), Object.values(GUNS).map(({ name }) => name).sort());
});

test('the bar goes from one level to the next, is full at the last, and is said in words', () => {
  const state = newSkills();
  const { first } = SKILLS.loot;
  const at = (points) => {
    state.skills.loot = points;
    const [{ level, share }] = skillRows(state);
    return [level, share, progressText({ level, share })];
  };
  assert.deepEqual(at(first / 4), [0, 0.25, '25% of the way to level 1']);
  assert.deepEqual(at(first * 0.999).slice(2), ['99% of the way to level 1']);
  assert.deepEqual(at(first * 20 ** CURVE), [20, 1, 'Highest level']);
});

test('gainedSkills names the levels a run brought, skills first', () => {
  assert.deepEqual(gainedSkills({ skills: { smg: 2, loot: 3 } }), ['Loot speed 3', 'SMGs 2']);
  assert.deepEqual(gainedSkills({}), []);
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
  const equipped = runner({ armor: item('armor3'), boots: item('boots3') });
  const walking = (lines) => lines.find(({ key }) => key === 'walk');
  assert.equal(walking(statLines(item('armor3'), equipped)).text, '20% slower, but your boots cancel it');
  assert.equal(walking(statLines(item('armor3'), runner({ armor: item('armor3') }))).text, '20% slower');
  assert.deepEqual(glance(item('armor3'), equipped).rows, [['Damage stopped', '75%'], ['Covers', 'all but head']]);
  assert.doesNotMatch(glance(item('armor3'), equipped).said, /Walking/);
  assert.equal(walking(compare(item('armor3'), item('armor2'), equipped)).change, null);
  // Boots that are not worn cancel nothing, and faster boots stay faster.
  assert.equal(glance(item('armor3'), runner({ boots: item('boots1') })).rows.length, 3);
  assert.equal(glance(item('boots1'), equipped).rows[0][1], '15% faster');
});
