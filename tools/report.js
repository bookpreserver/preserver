// `npm run simulate [seed] [runs]` prints every balance target with its measured value.

import { GUNS } from '../src/data/guns.js';
import { careers } from './careers.js';
import { compareGuns, winsByGun } from './guns.js';
import { AREAS, SCENARIOS, simulate } from './simulate.js';

const CAREERS = 200;
const FIGHTS = 3000; // for each gun and situation

const seed = Number(process.argv[2] ?? 1);
const runs = Number(process.argv[3] ?? 5000);

const percent = (share) => `${(share * 100).toFixed(1)}%`;
const names = Object.fromEntries(AREAS.map(({ id, place }) => [id, place]));
const minutes = (value) => `${value.toFixed(1)} min`;
const hours = (value) => `${value.toFixed(2)} h`;
const dollars = (value) => `$${value.toFixed(0)}`;
const list = (shares) => Object.entries(shares).map(([name, share]) => `${name} ${percent(share)}`).join(', ') || 'none';

function table(rows) {
  const widths = rows[0].map((_, column) => Math.max(...rows.map((row) => row[column].length)));
  for (const row of rows) console.log(row.map((cell, column) => cell.padEnd(widths[column])).join('  ').trimEnd());
  console.log();
}

const results = Object.fromEntries(Object.keys(SCENARIOS).map((name, n) => [name, simulate(name, runs, seed + n)]));
const { kit, mid, midNoMeds, midOneMag } = results;
const pace = careers(CAREERS, seed);
const wins = winsByGun(compareGuns(FIGHTS, seed));
const winners = Object.values(wins).filter((rows) => rows.length).length;
const guns = Object.keys(GUNS).length;
const bandAt = (levels) => pace.bands.find((band) => band.levels === levels);
const gap = mid.survival - midNoMeds.survival;

const target = (name, wanted, measured, met) => [name, wanted, measured, met ? 'pass' : 'MISS'];
const between = (name, value, low, high, show) => (
  target(name, `${show(low)} to ${show(high)}`, show(value), value >= low && value <= high)
);

console.log(`${runs} runs of each scenario, ${CAREERS} careers, ${FIGHTS} fights per gun and situation, seed ${seed}\n`);
table([
  ['Target', 'Wanted', 'Measured', ''],
  between('kit survival', kit.survival, 0.80, 0.90, percent),
  between('mid survival', mid.survival, 0.75, 0.85, percent),
  target('mid survival lost without meds', 'at least 15 points', `${(gap * 100).toFixed(1)} points`, gap >= 0.15),
  target('value with one magazine', `under ${dollars(mid.value * 0.75)}`, dollars(midOneMag.value), midOneMag.value < mid.value * 0.75),
  target('minutes with one magazine', `under ${minutes(mid.minutes)}`, minutes(midOneMag.minutes), midOneMag.minutes < mid.minutes),
  between('mid runs ended by low ammo', mid.leaving.ammo, 0.05, 0.20, percent),
  between('kit run length', kit.minutes, 4, 10, minutes),
  between('mid run length', mid.minutes, 4, 10, minutes),
  target('level 2, median career', 'within 2 runs', `${pace.level2Runs} runs`, pace.level2Runs <= 2),
  between('level 4, median career', pace.level4Minutes, 20, 40, minutes),
  between('level 12, median career', pace.level12Hours, 4, 6, hours),
  ...pace.bands.map((band) => between(`career run length, levels ${band.levels}`, band.minutes, 4, 10, minutes)),
  target('Depot opened, levels 7-10', 'at least 25%', percent(bandAt('7-10').areas.depot), bandAt('7-10').areas.depot >= 0.25),
  target('Ministry opened, levels 13-16', 'at least 25%', percent(bandAt('13-16').areas.culture), bandAt('13-16').areas.culture >= 0.25),
  target('guns that are the cheapest somewhere', `all ${guns}`, `${winners}`, winners === guns),
]);

table([
  ['Scenario', 'Survival', 'Mean', 'Median', 'Fight', 'Kills', 'XP', 'Value', 'Coins'],
  ...Object.entries(results).map(([name, r]) => [
    name, percent(r.survival), minutes(r.minutes), minutes(r.medianMinutes), `${r.fightSeconds.toFixed(1)} s`,
    r.kills.toFixed(1), r.xp.toFixed(0), dollars(r.value), r.coins.toFixed(2),
  ]),
]);

for (const [name, r] of Object.entries(results)) {
  table([
    [name, 'areas', list(r.areas)],
    ['', 'leaving', list(r.leaving)],
    ['', 'deaths', list(r.deaths)],
    ['', 'killers', list(r.killers)],
  ]);
}

console.log(`Careers to level 16: ${pace.runs} runs in ${hours(pace.lastHours)}, ${percent(pace.survival)} survived, ${pace.stalled} stalled`);
console.log(`${pace.turnedBack} of all their runs came home without opening or beating anything.`);
console.log('Below, by the level each run started at. Areas are the share of runs that opened something there.\n');
table([
  ['Levels', 'Runs', 'Mean', 'Survival', ...Object.values(names), 'Deaths'],
  ...pace.bands.map((band) => [
    band.levels, `${band.runs}`, minutes(band.minutes), percent(band.survival), ...Object.values(band.areas).map(percent), list(band.deaths),
  ]),
]);

const lead = ({ ranked: [first, second] }) => second.mean / first.mean;
table([
  ['Gun', 'Cheapest', 'Widest lead', 'Cost', 'Next best'],
  ...Object.entries(wins).map(([id, rows]) => {
    if (!rows.length) return [GUNS[id].name, '0 times', '', '', ''];
    const [best] = [...rows].sort((a, b) => lead(b) - lead(a));
    const [first, second] = best.ranked;
    return [
      GUNS[id].name, `${rows.length} times`, `${best.situation}, level ${best.level}`,
      `$${first.mean.toFixed(2)}`, `$${second.mean.toFixed(2)} ${GUNS[second.id].name}`,
    ];
  }),
]);
