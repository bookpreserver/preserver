// The balance targets from the spec, measured by playing the real rules. Slow: `npm run test:balance`. With
// --test-name-pattern only what those targets need is measured, and less of it, so that it takes under 3 minutes: for a
// look while tuning. Only the whole suite says whether a target is met.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { FULL, judgeAll, measurer, QUICK, TARGETS, wrongFigures, wrongMisses } from '../../tools/targets.js';

/** What was measured where a target is missed. These are still to do; the rest has to hold. */
const MISSED = {
  'mid survival': 0.935,
  'run length, kit': 1.66,
  'run length, mid': 2.3,
  'run length, levels 1-3': 2.19,
  'run length, levels 4-6': 2.29,
  'level 4, median career': 18.2,
  'Depot opened, levels 7-10': 0.196,
  'medium backpack, ended by a full pack': 0.035,
  'medium backpack, found guns left': 0.021,
  'money per hour of running, levels 7-10': 0.205,
  'money per hour of running, levels 11-12': 0.728,
  'money per hour of running, levels 13-16': 0.185,
  'XP per hour of running, levels 7-10': 0.197,
  'XP per hour of running, levels 11-12': 0.399,
  'XP per hour of running, levels 13-16': 0.28,
  'Rare or better finds per hour of running, levels 4-6': 0.517,
  'Rare or better finds per hour of running, levels 7-10': 0.787,
  'Rare or better finds per hour of running, levels 11-12': 1.176,
  'Rare or better finds per hour of running, levels 13-16': 0.334,
  'money per open hour, levels 11-12': 0.554,
  'XP per open hour, levels 11-12': 0.258,
  'XP per open hour, levels 13-16': 0.176,
  'money a run without a tool, against before locks, level 12': -0.132,
  'money a run with a Rare tool against a Common one, level 12': 0.023,
  'guns that are the cheapest somewhere': 15,
  'Strength, run of level 1': 3,
  'Assault rifles, run of level 1': 3,
};
/** Met here by less than the sample can tell, and missed on other seeds. Counted as still to do. */
const TOO_CLOSE = {
  'medium backpack, survival lost against a small one': 0.047, // at the limit on seed 101
  'XP per open hour, levels 4-6': -0.148, // 15.2% below on seed 101
  'money a run with a Rare tool against a Common one, level 4': 0.045, // 2.8% on seed 101
};
const todo = { ...MISSED, ...TOO_CLOSE };

const isPart = process.execArgv.some((arg) => arg.startsWith('--test-name-pattern'));
const measure = measurer(1, isPart ? QUICK : FULL);

// All at once, so that everything they need is measured side by side.
describe('the targets', { concurrency: true }, () => {
  for (const { name, needs, judge } of TARGETS) {
    test(name, { todo: name in todo && `listed with ${todo[name]}` }, async (t) => {
      const { wanted, measured, met } = judge(await measure(needs));
      if (isPart) t.diagnostic(`${name}: ${measured}, wanted ${wanted}`);
      assert.ok(met, `${measured}, wanted ${wanted}`);
    });
  }

  test('every target listed as missed is missed by about as much as listed', async () => {
    const list = await judgeAll(measure);
    assert.deepEqual([...wrongMisses(MISSED, list), ...wrongFigures(TOO_CLOSE, list)], []);
  });
});
