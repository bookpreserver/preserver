// Every balance target in the spec, for `npm run simulate` and `npm run test:balance`.

import { GUNS } from '../src/data/guns.js';
import { change, OPEN_SLACK, SLACK } from './baseline.js';
import { winsByGun } from './guns.js';
import { inThread } from './parallel.js';
import { SCENARIOS } from './simulate.js';

const SEEDS = 3; // sets of careers, averaged like the baseline
export const CAREERS = 200; // in each set
export const FIGHTS = 5000; // for each gun and situation

export const percent = (share) => `${(share * 100).toFixed(1)}%`;
export const minutes = (value) => `${value.toFixed(2)} min`;
export const hours = (value) => `${value.toFixed(2)} h`;
export const dollars = (value) => `$${value.toFixed(0)}`;
export const seconds = (value) => `${value.toFixed(1)} s`;
export const signed = (value) => `${value < 0 ? '' : '+'}${(value * 100).toFixed(1)}%`;

const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;

/** Averages figures of the same shape. A share that one of them lacks is 0, and of the longest waits the longest counts. */
export function average(all, key) {
  const [first] = all;
  if (typeof first === 'number') return key === 'longestWait' ? Math.max(...all) : mean(all);
  if (Array.isArray(first)) return first.map((_, i) => average(all.map((list) => list[i])));
  if (typeof first !== 'object') return first;
  const keys = [...new Set(all.flatMap(Object.keys))];
  return Object.fromEntries(keys.map((name) => [name, average(all.map((one) => one[name] ?? 0), name)]));
}

/** Plays everything there is to measure: the careers of three seeds, the scenarios and the guns. */
export async function measureAll(seed, runs) {
  const names = Object.keys(SCENARIOS);
  const [compared, ...played] = await Promise.all([
    inThread('compareGuns', FIGHTS, seed),
    ...Array.from({ length: SEEDS }, (_, n) => inThread('careers', CAREERS, seed + n)),
    ...names.map((name, n) => inThread('simulate', name, runs, seed + n)),
  ]);
  return {
    pace: average(played.slice(0, SEEDS)),
    results: Object.fromEntries(names.map((name, n) => [name, played[SEEDS + n]])),
    wins: winsByGun(compared),
  };
}

/** Everyone a run is measured for, as [name, figures, key in the baseline]. */
export const everyone = ({ results, pace }) => [
  ['kit', results.kit, 'kit'], ['mid', results.mid, 'mid'], ['midMedium', results.midMedium, 'midMedium'],
  ...pace.bands.map((band) => [`levels ${band.levels}`, band, band.levels]),
];

/** The targets as { name, wanted, measured, met }. */
export function targets(measured) {
  const { pace, results: { kit, mid, midMedium, midNoMeds, midOneMag }, wins } = measured;
  const list = [];
  const target = (name, wanted, value, met) => list.push({ name, wanted, measured: value, met });
  const between = (name, value, low, high, show) => target(name, `${show(low)} to ${show(high)}`, show(value), value >= low && value <= high);
  const atMost = (name, value, high, show) => target(name, `at most ${show(high)}`, show(value), value <= high);
  const atLeast = (name, value, low, show) => target(name, `at least ${show(low)}`, show(value), value >= low);
  const forAll = (check) => everyone(measured).forEach(([name, r]) => check(name, r));
  const opened = (levels, area) => pace.bands.find((band) => band.levels === levels).areas[area];

  between('kit survival', kit.survival, 0.80, 0.90, percent);
  between('mid survival', mid.survival, 0.75, 0.85, percent);
  atLeast('mid survival lost without meds', mid.survival - midNoMeds.survival, 0.15, percent);
  target('value with one magazine', `under ${dollars(mid.value * 0.75)}`, dollars(midOneMag.value), midOneMag.value < mid.value * 0.75);
  target('length with one magazine', `under ${minutes(mid.minutes)}`, minutes(midOneMag.minutes), midOneMag.minutes < mid.minutes);
  between('mid runs ended by low ammo', mid.leaving.ammo, 0.05, 0.20, percent);
  forAll((name, r) => between(`run length, ${name}`, r.minutes, 2.5, 4, minutes));
  forAll((name, r) => atMost(`share of a run spent walking, ${name}`, r.walkShare, 0.46, percent));
  forAll((name, r) => atMost(`longest walk, ${name}`, r.longestWalk, 21, seconds));
  forAll((name, r) => atMost(`share of a run spent searching, ${name}`, r.searchShare, 0.45, percent));
  forAll((name, r) => between(`typical container, ${name}`, r.containerSeconds, 5, 10, seconds));
  // For who is unhurt and without heavy gear.
  forAll((name, r) => target(`longest wait while searching, ${name}`, 'at most 3.0 s', seconds(r.longestWait), r.longestWait > 0 && r.longestWait <= 3 + 1e-6));
  forAll((name, r) => atLeast(`containers with 3 to 6 things, ${name}`, r.full, 0.85, percent));
  forAll((name, r) => between(`nearly empty containers, ${name}`, r.sparse, 0.02, 0.15, percent));
  atMost('runs to level 2, median career', pace.level2Runs, 2, (value) => value.toFixed(1));
  between('level 4, median career', pace.level4Minutes, 20, 40, minutes);
  between('level 12, median career', pace.level12Hours, 4, 6, hours);
  atLeast('Depot opened, levels 7-10', opened('7-10', 'depot'), 0.25, percent);
  atLeast('Ministry opened, levels 13-16', opened('13-16', 'culture'), 0.25, percent);
  between('medium backpack, ended by a full pack', midMedium.leaving.pack, 0.20, 0.60, percent);
  atLeast('medium backpack, found guns left', midMedium.gunsLeft, 0.10, percent);
  for (const [name, { deaths }] of Object.entries({ kit, mid })) {
    const [cause] = Object.entries(deaths).sort((a, b) => b[1] - a[1])[0];
    target(`largest cause of death, ${name}`, 'shot', `${cause}, ${percent(deaths[cause])}`, cause === 'shot');
  }
  for (const [rate, slack] of Object.entries(SLACK)) {
    for (const band of pace.bands) {
      between(`${rate} per hour of running, levels ${band.levels}`, change(band.levels, rate, band), -slack, slack, signed);
    }
  }
  for (const [rate, slack] of Object.entries(OPEN_SLACK)) {
    for (const band of pace.bands) {
      between(`${rate} per open hour, levels ${band.levels}`, change(band.levels, rate, band, true), -slack, slack, signed);
    }
  }
  const winners = Object.values(wins).filter((rows) => rows.length).length;
  target('guns that are the cheapest somewhere', `all ${Object.keys(GUNS).length}`, `${winners}`, winners === Object.keys(GUNS).length);
  return list;
}
