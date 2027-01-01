// The balance targets from the spec, measured by playing the real rules. Slow: `npm run test:balance`. With
// --test-name-pattern only what those targets need is measured, and less of it, so that it takes under 3 minutes: for a
// look while tuning. Only the whole suite says whether a target is met.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { FULL, judgeAll, measurer, QUICK, TARGETS, wrongFigures, wrongMisses } from '../../tools/targets.js';

/** What was measured where a target is missed. These are still to do; the rest has to hold. */
const MISSED = {
  'mid survival': 0.934,
  'mid runs ended by low ammo': 0.029,
  'run length, kit': 1.69,
  'run length, mid': 1.87,
  'run length, midMedium': 2.17,
  'run length, levels 1-3': 2.31,
  'run length, levels 4-6': 2.26,
  'level 4, median career': 18.17,
  'Depot opened, levels 7-10': 0.141,
  'medium backpack, ended by a full pack': 0.049,
  'medium backpack, found guns left': 0.023,
  'medium backpack, survival lost against a small one': 0.061,
  'deaths by being shot, mid': 0.398,
  'guns per hour of running, levels 7-10': -0.317,
  'XP per open hour, levels 4-6': -0.163,
  'guns that are the cheapest somewhere': 14,
};
/** Met here by less than the sample can tell, and missed on other seeds. Counted as still to do. */
const TOO_CLOSE = {
  'Rare or better finds per hour of running, levels 4-6': 0.196, // about 0.26 on average over 16 other seeds, 10 of them over the limit
  'money per hour of running, levels 11-12': 0.131,
  'XP per hour of running, levels 13-16': 0.145,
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
