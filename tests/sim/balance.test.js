// The balance targets from the spec, measured by playing the real rules. Slow: `npm run test:balance`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measureAll, targets, wrongFigures, wrongMisses } from '../../tools/targets.js';

/** What was measured where a target is missed. These are still to do; the rest has to hold. */
const MISSED = {
  'mid survival': 0.865,
  'mid runs ended by low ammo': 0.031,
  'run length, kit': 1.98,
  'run length, mid': 2.13,
  'level 4, median career': 18.38,
  'level 12, median career': 6.12,
  'Depot opened, levels 7-10': 0.173,
  'medium backpack, ended by a full pack': 0.095,
  'medium backpack, found guns left': 0.035,
  'money per open hour, levels 4-6': -0.153,
  'XP per open hour, levels 4-6': -0.180,
  'guns that are the cheapest somewhere': 14,
};
/** Met here by less than the sample can tell, and missed on other seeds: 15.5% to 16.7%. Counted as still to do. */
const TOO_CLOSE = { 'money per open hour, levels 1-3': 0.149 };
const todo = { ...MISSED, ...TOO_CLOSE };

const list = targets(await measureAll(1, 5000));

for (const { name, wanted, measured, met, show } of list) {
  test(name, { todo: name in todo && `measured ${show(todo[name])}` }, () => assert.ok(met, `${measured}, wanted ${wanted}`));
}

test('every target listed as missed is missed by about as much as listed', () => {
  assert.deepEqual([...wrongMisses(MISSED, list), ...wrongFigures(TOO_CLOSE, list)], []);
});
