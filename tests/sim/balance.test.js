// The balance targets from the spec, measured by playing the real rules. Slow: `npm run test:balance`. With
// --test-name-pattern only what those targets need is measured, and less of it, so that it takes under 3 minutes: for a
// look while tuning. Only the whole suite says whether a target is met.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { FULL, judgeAll, measurer, QUICK, TARGETS, wrongFigures, wrongMisses } from '../../tools/targets.js';

/** What was measured where a target is missed. These are still to do; the rest has to hold. */
const MISSED = {
  'mid survival': 0.933,
  'run length, kit': 1.66,
  'run length, mid': 2.32,
  'run length, levels 1-3': 2.19,
  'run length, levels 4-6': 2.3,
  'level 4, median career': 18.2,
  'Depot opened, levels 7-10': 0.174,
  'medium backpack, ended by a full pack': 0.027,
  'medium backpack, found guns left': 0.016,
  'money per hour of running, levels 11-12': 0.468,
  'XP per hour of running, levels 7-10': 0.15,
  'XP per hour of running, levels 11-12': 0.3,
  'XP per hour of running, levels 13-16': 0.156,
  'Rare or better finds per hour of running, levels 4-6': 0.399,
  'Rare or better finds per hour of running, levels 7-10': 0.508,
  'Rare or better finds per hour of running, levels 11-12': 0.788,
  'guns per hour of running, levels 7-10': -0.261, // 21.0% below on seed 101, within the limit
  'money per open hour, levels 11-12': 0.304,
  'XP per open hour, levels 11-12': 0.155,
  'money a run without a tool, against before locks, level 12': -0.132,
  'money a run with a Rare tool against a Common one, level 12': 0.023,
  'seconds for each thing found, with a tool': 1.161,
  'run again ended as worn': 0.597,
  'guns that are the cheapest somewhere': 15,
  'Strength, run of level 1': 3,
  'Assault rifles, run of level 1': 3,
};
/** Met here by less than the sample can tell, and missed on other seeds. Counted as still to do. */
const TOO_CLOSE = {
  'Ministry opened, levels 13-16': 0.258, // 27.9% on seed 101, and 23% in one smaller set of careers
  'XP per open hour, levels 4-6': -0.15, // 15.3% below on seed 101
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
