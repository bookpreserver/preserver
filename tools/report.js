// `npm run simulate [seed] [runs]` prints every balance target with its measured value.

import B from '../src/data/balance.js';
import { GUNS } from '../src/data/guns.js';
import { BASELINE, change, PACE_BEFORE, rateOf } from './baseline.js';
import { AREAS, contents } from './simulate.js';
import {
  CAREERS, dollars, everyone, FIGHTS, FIRST_CAREERS, hours, measureAll, minutes, percent, seconds, signed, targets,
} from './targets.js';

const CONTENTS = 5000; // of each container type in each area

const seed = Number(process.argv[2] ?? 1);
const runs = Number(process.argv[3] ?? 5000);

const names = Object.fromEntries(AREAS.map(({ id, place }) => [id, place]));
const list = (shares) => Object.entries(shares).map(([name, share]) => `${name} ${percent(share)}`).join(', ') || 'none';

function table(rows) {
  const widths = rows[0].map((_, column) => Math.max(...rows.map((row) => row[column].length)));
  for (const row of rows) console.log(row.map((cell, column) => cell.padEnd(widths[column])).join('  ').trimEnd());
  console.log();
}

const measured = await measureAll(seed, runs);
const { pace, results, wins } = measured;
const all = everyone(measured);

console.log(`${runs} runs of each scenario, ${CAREERS} careers from each of seeds ${seed}, ${seed + 1} and ${seed + 2} and ${FIRST_CAREERS} more of levels 1-3 from each, ${FIGHTS} fights per gun and situation\n`);
table([
  ['Target', 'Wanted', 'Measured', ''],
  ...targets(measured).map(({ name, wanted, measured: value, met }) => [name, wanted, value, met ? 'pass' : 'MISS']),
]);

table([
  ['Scenario', 'Survival', 'Mean', 'Median', 'Fight', 'Kills', 'XP', 'Value', 'Coins'],
  ...Object.entries(results).map(([name, r]) => [
    name, percent(r.survival), minutes(r.minutes), minutes(r.medianMinutes), `${r.fightSeconds.toFixed(1)} s`,
    r.kills.toFixed(1), r.xp.toFixed(0), dollars(r.value), r.coins.toFixed(2),
  ]),
]);

console.log('Against the baseline, in brackets. Finds count what was left behind or lost.\n');
const beside = (value, before, show = (n) => n.toFixed(2)) => `${show(value)} (${before ? signed(value / before - 1) : 'none'})`;
const plain = (value) => value.toFixed(0);
table([
  ['', 'Length', 'Money/run', 'XP/run', 'Money/hour of running', 'XP/hour of running'],
  ...all.map(([name, r, id]) => {
    const before = BASELINE[id];
    return [
      name, beside(r.minutes, before.minutes, minutes), beside(r.value, before.value, dollars), beside(r.xp, before.xp, plain),
      beside(r.valuePerHour, before.valuePerHour, dollars), beside(r.xpPerHour, before.xpPerHour, plain),
    ];
  }),
]);
table([
  ['With resting', 'Open time at home', 'Before', 'Money/open hour', 'XP/open hour', 'Rare or better/open hour'],
  ...pace.bands.map((band) => [
    `levels ${band.levels}`, percent(band.waitShare), percent(BASELINE[band.levels].waitShare),
    ...['money', 'XP', 'Rare or better finds'].map((rate) => `${rateOf(rate, band, true).toFixed(rate === 'money' || rate === 'XP' ? 0 : 2)} (${signed(change(band.levels, rate, band, true))})`),
  ]),
]);
table([
  ['Runs for one find', ...B.rarity.names.slice(1, 5), 'Gun', 'Gear'],
  ...all.map(([name, r]) => [
    name, ...[...r.finds.slice(1), r.guns, r.gear].map((perHour) => (perHour ? (60 / (perHour * r.minutes)).toFixed(1) : 'never')),
  ]),
]);
table([
  ['Finds per hour of running', ...B.rarity.names.slice(0, 5), 'Rare or better', 'Guns', 'Gear', 'Guns left'],
  ...all.map(([name, r, id]) => [
    name, ...r.finds.map((n, rarity) => beside(n, BASELINE[id].finds[rarity])),
    beside(rateOf('Rare or better finds', r), rateOf('Rare or better finds', BASELINE[id])),
    beside(r.guns, BASELINE[id].guns), beside(r.gear, BASELINE[id].gear), percent(r.gunsLeft),
  ]),
]);
table([
  ['Time', 'Containers', 'Typical', 'Searching', 'Walking', 'Longest wait', 'Longest walk', '3 to 6 things', 'Fewer'],
  ...all.map(([name, r]) => [
    name, r.containers.toFixed(1), seconds(r.containerSeconds), percent(r.searchShare), percent(r.walkShare), seconds(r.longestWait), seconds(r.longestWalk), percent(r.full), percent(r.sparse),
  ]),
]);
table([
  ['Contents', 'Things', 'Too much to fit', ...B.rarity.names.slice(0, 5), 'Worth'],
  ...contents(CONTENTS, seed).map((row) => [
    row.name, row.things.toFixed(1), percent(row.cut), ...row.rarities.map(percent), dollars(row.value),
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

console.log(`Careers to level 16: ${pace.runs.toFixed(0)} runs in ${hours(pace.lastHours)}, ${percent(pace.survival)} survived, ${pace.stalled.toFixed(1)} of ${CAREERS} stalled`);
console.log(`${pace.turnedBack.toFixed(0)} of the runs in a set of careers came home without opening or beating anything.`);
console.log(`Open time, resting included: level 4 at ${minutes(pace.level4Minutes)} (was ${minutes(PACE_BEFORE.level4Minutes)}), level 12 at ${hours(pace.level12Hours)} (was ${hours(PACE_BEFORE.level12Hours)}).`);
console.log('Below, by the level each run started at. Areas are the share of runs that opened something there.\n');
table([
  ['Levels', 'Runs', 'Mean', 'Survival', ...Object.values(names), 'Deaths'],
  ...pace.bands.map((band) => [
    band.levels, band.runs.toFixed(0), minutes(band.minutes), percent(band.survival), ...Object.values(band.areas).map(percent), list(band.deaths),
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
