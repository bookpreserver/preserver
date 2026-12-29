// The balance targets from the spec, measured by playing the real rules. Slow: `npm run test:balance`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measureAll, targets, wrongFigures, wrongMisses } from '../../tools/targets.js';

/** What was measured where a target is missed. These are still to do; the rest has to hold. */
const MISSED = {
  'mid survival': 0.854,
  'mid survival lost without meds': 0.144,
  'mid runs ended by low ammo': 0.039,
  'run length, kit': 1.69,
  'run length, mid': 1.95,
  'run length, midMedium': 2.37,
  'run length, levels 1-3': 2.32,
  'run length, levels 4-6': 2.34,
  'level 4, median career': 18.26,
  'level 12, median career': 6.21,
  'Depot opened, levels 7-10': 0.133,
  'medium backpack, ended by a full pack': 0.089,
  'medium backpack, found guns left': 0.032,
  'medium backpack, survival lost against a small one': 0.209,
  'medium backpack, money a run against a small one': -0.070,
  'Rare or better finds per hour of running, levels 4-6': 0.364,
  'money per open hour, levels 13-16': -0.155,
  'XP per open hour, levels 4-6': -0.192,
  'guns that are the cheapest somewhere': 14,
};
/** Met here by less than the sample can tell, and missed on other seeds. Counted as still to do. */
const TOO_CLOSE = {
  'guns per hour of running, levels 7-10': -0.246,
  'money per open hour, levels 4-6': -0.144,
};
const todo = { ...MISSED, ...TOO_CLOSE };

const list = targets(await measureAll(1, 5000));

for (const { name, wanted, measured, met, show } of list) {
  test(name, { todo: name in todo && `measured ${show(todo[name])}` }, () => assert.ok(met, `${measured}, wanted ${wanted}`));
}

test('every target listed as missed is missed by about as much as listed', () => {
  assert.deepEqual([...wrongMisses(MISSED, list), ...wrongFigures(TOO_CLOSE, list)], []);
});
