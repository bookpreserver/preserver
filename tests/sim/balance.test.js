// The balance targets from the spec, measured by playing the real rules. Slow: `npm run test:balance`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { careers } from '../../tools/careers.js';
import { compareGuns, winsByGun } from '../../tools/guns.js';
import { SCENARIOS, simulate } from '../../tools/simulate.js';

const RUNS = 5000;
const [kit, mid, midNoMeds, midOneMag] = ['kit', 'mid', 'midNoMeds', 'midOneMag']
  .map((name, n) => simulate(SCENARIOS[name], RUNS, n + 1));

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

test('a run takes 4 to 10 minutes', () => {
  for (const r of [kit, mid]) assert.ok(r.minutes >= 4 && r.minutes <= 10, `${r.minutes}`);
});

const pace = careers(200, 1);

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

test('career runs take 4 to 10 minutes at every level', () => {
  for (const { levels, minutes } of pace.bands) assert.ok(minutes >= 4 && minutes <= 10, `${minutes} at levels ${levels}`);
});

test('gunfire is the largest cause of death with the free kit and with level 1 gear', () => {
  for (const { deaths } of [kit, mid]) assert.equal(Object.keys(deaths)[0], 'shot', JSON.stringify(deaths));
});

test('every gun is the cheapest choice somewhere its level can go', () => {
  const wins = winsByGun(compareGuns(3000, 1));
  assert.deepEqual(Object.keys(wins).filter((id) => !wins[id].length), []);
});
