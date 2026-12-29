// The balance targets from the spec, measured by playing the real rules. Slow: `npm run test:balance`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changeFrom, COMPARED, SLACK } from '../../tools/baseline.js';
import { winsByGun } from '../../tools/guns.js';
import { inThread } from '../../tools/parallel.js';

const RUNS = 5000;
const [pace, guns, kit, mid, midMedium, midNoMeds, midOneMag] = await Promise.all([
  inThread('careers', 200, 1),
  inThread('compareGuns', 5000, 1),
  ...['kit', 'mid', 'midMedium', 'midNoMeds', 'midOneMag'].map((name, n) => inThread('simulate', name, RUNS, n + 1)),
]);

test('the free kit survives 80 to 90% of runs', () => {
  assert.ok(kit.survival >= .80 && kit.survival <= .90, `${kit.survival}`);
});

test('level 1 gear at level 4 survives 75 to 85% of runs', () => {
  assert.ok(mid.survival >= .75 && mid.survival <= .85, `${mid.survival}`);
});

test('going without meds costs at least 15 points of survival', () => {
  assert.ok(mid.survival - midNoMeds.survival >= .15, `${mid.survival} and ${midNoMeds.survival}`);
});

test('one magazine brings home less, sooner', () => {
  assert.ok(midOneMag.value < mid.value * .75 && midOneMag.minutes < mid.minutes, `$${midOneMag.value} and $${mid.value}`);
});

test('running low on ammo ends 5 to 20% of runs', () => {
  assert.ok(mid.leaving.ammo >= .05 && mid.leaving.ammo <= .20, `${mid.leaving.ammo}`);
});

test('careers reach levels 2, 4 and 12 on time', () => {
  assert.ok(pace.level2Runs <= 2, `level 2 after ${pace.level2Runs} runs`);
  assert.ok(pace.level4Minutes >= 20 && pace.level4Minutes <= 40, `level 4 at ${pace.level4Minutes} minutes`);
  assert.ok(pace.level12Hours >= 4 && pace.level12Hours <= 6, `level 12 at ${pace.level12Hours} hours`);
});

test('levels open the map: the Depot by levels 7 to 10 and the Ministry by 13 to 16', () => {
  const opened = (levels, area) => pace.bands.find((band) => band.levels === levels).areas[area];
  assert.ok(opened('7-10', 'depot') >= .25, `Depot in ${opened('7-10', 'depot')} of runs`);
  assert.ok(opened('13-16', 'culture') >= .25, `Ministry in ${opened('13-16', 'culture')} of runs`);
});

const everyone = [
  ['the kit', kit], ['level 1 gear', mid], ['a medium backpack', midMedium], ...pace.bands.map((band) => [`levels ${band.levels}`, band]),
];

/** Fails with everyone whose measured value is not within the limits. */
function within(key, low, high) {
  const off = everyone.filter(([, r]) => !(r[key] >= low && r[key] <= high));
  assert.deepEqual(off.map(([name, r]) => `${r[key].toFixed(2)} with ${name}`), []);
}

test('a run takes 2.5 to 4 minutes at every level', () => within('minutes', 2.5, 4));

test('walking is at most 46% of a run', () => within('walkShare', 0, .46));

test('the longest stretch of only walking is at most 21 seconds in the median run', () => within('longestWalk', 0, 21));

test('a typical container takes 5 to 10 seconds at every level', () => within('containerSeconds', 5, 10));

test('containers hold 3 to 6 things, and now and then one is nearly empty', () => {
  within('full', .85, 1);
  within('sparse', .02, .15);
});

test('searching is at most 45% of a run', () => within('searchShare', 0, .45));

test('nothing takes more than 3 seconds to be revealed while searching unhurt and without heavy gear', () => {
  for (const [name, { longestWait }] of everyone) {
    assert.ok(longestWait > 0 && longestWait <= 3 + 1e-6, `${longestWait} s with ${name}`);
  }
});

test('with a medium backpack at level 4, a full pack ends 20 to 60% of runs and at least 10% of found guns stay behind', () => {
  assert.ok(midMedium.leaving.pack >= .20 && midMedium.leaving.pack <= .60, `${midMedium.leaving.pack} end full`);
  assert.ok(midMedium.gunsLeft >= .10, `${midMedium.gunsLeft} of guns left`);
});

for (const [key, name] of Object.entries(COMPARED)) {
  test(`${name} stays within 15% of what it was, at every level`, () => {
    const off = pace.bands.map((band) => [band.levels, changeFrom(band.levels, key, band)]).filter(([, change]) => Math.abs(change) > SLACK);
    assert.deepEqual(off.map(([levels, change]) => `${(change * 100).toFixed(1)}% at levels ${levels}`), []);
  });
}

test('gunfire is the largest cause of death with the free kit and with level 1 gear', () => {
  for (const { deaths } of [kit, mid]) assert.equal(Object.keys(deaths)[0], 'shot', JSON.stringify(deaths));
});

test('every gun is the cheapest choice somewhere its level can go', () => {
  const wins = winsByGun(guns);
  assert.deepEqual(Object.keys(wins).filter((id) => !wins[id].length), []);
});
