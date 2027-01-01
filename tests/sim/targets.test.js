import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GROUPS, hours, measurer, percent, signed, sizes, TARGETS, wrongFigures, wrongMisses } from '../../tools/targets.js';

const target = (name, value, met, show = String) => ({ name, value, met, show, measured: show(value) });
const MISSED = { survival: 0.865, 'level 12': 6.12, money: -0.153, guns: 14 };
const measured = ({ survival = 0.865, level = 6.12, money = -0.153, guns = 14 } = {}, met = false) => [
  target('survival', survival, met, percent), target('level 12', level, met, hours),
  target('money', money, met, signed), target('guns', guns, met), target('pace', 1, true),
];

test('a list of misses that all still hold has nothing wrong', () => {
  assert.deepEqual(wrongMisses(MISSED, measured()), []);
  assert.deepEqual(wrongMisses(MISSED, measured({ survival: 0.883, level: 5.9, money: -0.17 })), [], 'figures that moved a little');
});

test('a listed miss that is met by now is wrong, and so is one that never was a target', () => {
  assert.deepEqual(wrongMisses(MISSED, measured({}, true)).map((text) => text.split(':')[0]), Object.keys(MISSED));
  assert.deepEqual(wrongMisses({ survival: 0.865 }, measured({ survival: 0.85 }, true)), ['survival: met by now, at 85.0%']);
  assert.deepEqual(wrongMisses({ luck: 1 }, measured()), ['luck: no such target']);
});

test('a listed miss that grew or shrank is wrong', () => {
  assert.deepEqual(wrongMisses(MISSED, measured({ survival: 0.89 })), ['survival: 89.0% by now, not 86.5%']);
  assert.deepEqual(wrongMisses(MISSED, measured({ level: 6.5 })), ['level 12: 6.50 h by now, not 6.12 h']);
  assert.deepEqual(wrongMisses(MISSED, measured({ level: 5.7 })), ['level 12: 5.70 h by now, not 6.12 h']);
  assert.deepEqual(wrongMisses(MISSED, measured({ money: -0.18 })), ['money: -18.0% by now, not -15.3%']);
  assert.deepEqual(wrongMisses(MISSED, measured({ guns: 13 })), ['guns: 13 by now, not 14']);
  const small = (value) => wrongMisses({ ammo: 0.031 }, [target('ammo', value, false, percent)]);
  assert.deepEqual([small(0.028), small(0.02)], [[], ['ammo: 2.0% by now, not 3.1%']], 'a small share may move less');
});

test('a figure written down for a target that is just met is only wrong once it moves', () => {
  assert.deepEqual(wrongFigures({ money: 0.149 }, [target('money', 0.14, true, signed)]), []);
  assert.deepEqual(wrongFigures({ money: 0.149 }, [target('money', 0.12, true, signed)]), ['money: +12.0% by now, not +14.9%']);
  assert.deepEqual(wrongFigures({ luck: 1 }, measured()), ['luck: no such target']);
});

test('each target has its own name, and only needs what can be measured', () => {
  assert.equal(new Set(TARGETS.map(({ name }) => name)).size, TARGETS.length);
  for (const { name, needs } of TARGETS) assert.ok(needs.length && needs.every((group) => GROUPS.includes(group)), name);
});

test('only what is asked for is measured, once, and every sample grows with the runs', async () => {
  const jobs = [];
  const measure = measurer(7, sizes(5000), async (...job) => {
    jobs.push(job);
    return { minutes: job.at(-1) };
  });
  const [one] = TARGETS.filter(({ name }) => name === 'run length, kit');
  const figures = await measure(one.needs);
  assert.deepEqual(jobs, [['simulate', 'kit', 5000, 7]]);
  assert.deepEqual(one.judge(figures), { name: 'run length, kit', wanted: '2.50 min to 4.00 min', measured: '7.00 min', value: 7, show: one.judge(figures).show, met: false });

  await Promise.all([measure(['kit', 'careers']), measure(['careers'])]);
  assert.deepEqual(jobs.slice(1), [['careers', 200, 7], ['careers', 200, 8], ['careers', 200, 9]], 'each set of careers once');
  assert.deepEqual(await measure(['careers']), { careers: { minutes: 8 } }, 'the average of the sets');

  const [all, fifth] = [sizes(5000), sizes(1000)];
  for (const [key, count] of Object.entries(all)) assert.ok(Math.abs(fifth[key] - count / 5) < 1 && fifth[key] >= 1, key);
});
