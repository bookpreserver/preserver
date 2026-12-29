// `npm run simulate [seed] [runs]` prints every balance target with its measured value.

import B from '../src/data/balance.js';
import { GUNS } from '../src/data/guns.js';
import { BASELINE, changeFrom, COMPARED, SLACK } from './baseline.js';
import { winsByGun } from './guns.js';
import { inThread } from './parallel.js';
import { AREAS, contents, SCENARIOS } from './simulate.js';

const CAREERS = 200;
const FIGHTS = 5000; // for each gun and situation
const CONTENTS = 5000; // of each container type in each area

const seed = Number(process.argv[2] ?? 1);
const runs = Number(process.argv[3] ?? 5000);

const percent = (share) => `${(share * 100).toFixed(1)}%`;
const names = Object.fromEntries(AREAS.map(({ id, place }) => [id, place]));
const minutes = (value) => `${value.toFixed(1)} min`;
const hours = (value) => `${value.toFixed(2)} h`;
const dollars = (value) => `$${value.toFixed(0)}`;
const seconds = (value) => `${value.toFixed(1)} s`;
const change = (value) => `${value < 0 ? '' : '+'}${(value * 100).toFixed(0)}%`;
const list = (shares) => Object.entries(shares).map(([name, share]) => `${name} ${percent(share)}`).join(', ') || 'none';

function table(rows) {
  const widths = rows[0].map((_, column) => Math.max(...rows.map((row) => row[column].length)));
  for (const row of rows) console.log(row.map((cell, column) => cell.padEnd(widths[column])).join('  ').trimEnd());
  console.log();
}

const [pace, compared, ...played] = await Promise.all([
  inThread('careers', CAREERS, seed),
  inThread('compareGuns', FIGHTS, seed),
  ...Object.keys(SCENARIOS).map((name, n) => inThread('simulate', name, runs, seed + n)),
]);
const results = Object.fromEntries(Object.keys(SCENARIOS).map((name, n) => [name, played[n]]));
const { kit, mid, midMedium, midNoMeds, midOneMag } = results;
const wins = winsByGun(compared);
const winners = Object.values(wins).filter((rows) => rows.length).length;
const guns = Object.keys(GUNS).length;
const bandAt = (levels) => pace.bands.find((band) => band.levels === levels);
const gap = mid.survival - midNoMeds.survival;

const target = (name, wanted, measured, met) => [name, wanted, measured, met ? 'pass' : 'MISS'];
const between = (name, value, low, high, show) => (
  target(name, `${show(low)} to ${show(high)}`, show(value), value >= low && value <= high)
);

const everyone = [
  ...['kit', 'mid', 'midMedium'].map((name) => [name, results[name]]), ...pace.bands.map((band) => [`levels ${band.levels}`, band, band.levels]),
];
const most = (of) => Math.max(...everyone.map(([, r]) => of(r)));
const least = (of) => Math.min(...everyone.map(([, r]) => of(r)));
const rare = (finds) => finds.slice(2).reduce((a, b) => a + b, 0);
const NEAR = 0.25; // how close to the baseline to aim for with rare finds, guns and gear. An aim, not a target

/** Everything compared with the baseline, by the level a career's run started at. */
const comparisons = pace.bands.flatMap((band) => Object.entries(COMPARED).map(([key, name]) => (
  between(`${name}, levels ${band.levels}`, changeFrom(band.levels, key, band), -SLACK, SLACK, change)
)));

console.log(`${runs} runs of each scenario, ${CAREERS} careers, ${FIGHTS} fights per gun and situation, seed ${seed}\n`);
table([
  ['Target', 'Wanted', 'Measured', ''],
  between('kit survival', kit.survival, 0.80, 0.90, percent),
  between('mid survival', mid.survival, 0.75, 0.85, percent),
  target('mid survival lost without meds', 'at least 15 points', `${(gap * 100).toFixed(1)} points`, gap >= 0.15),
  target('value with one magazine', `under ${dollars(mid.value * 0.75)}`, dollars(midOneMag.value), midOneMag.value < mid.value * 0.75),
  target('minutes with one magazine', `under ${minutes(mid.minutes)}`, minutes(midOneMag.minutes), midOneMag.minutes < mid.minutes),
  between('mid runs ended by low ammo', mid.leaving.ammo, 0.05, 0.20, percent),
  ...everyone.map(([name, r]) => between(`run length, ${name}`, r.minutes, 2.5, 4, minutes)),
  ...everyone.map(([name, r]) => target(`share spent walking, ${name}`, 'at most 46%', percent(r.walkShare), r.walkShare <= 0.46)),
  ...everyone.map(([name, r]) => target(`longest walk, ${name}`, 'at most 21.0 s', seconds(r.longestWalk), r.longestWalk <= 21)),
  target('level 2, median career', 'within 2 runs', `${pace.level2Runs} runs`, pace.level2Runs <= 2),
  between('level 4, median career', pace.level4Minutes, 20, 40, minutes),
  between('level 12, median career', pace.level12Hours, 4, 6, hours),
  target('Depot opened, levels 7-10', 'at least 25%', percent(bandAt('7-10').areas.depot), bandAt('7-10').areas.depot >= 0.25),
  target('Ministry opened, levels 13-16', 'at least 25%', percent(bandAt('13-16').areas.culture), bandAt('13-16').areas.culture >= 0.25),
  ...everyone.map(([name, r]) => between(`typical container, ${name}`, r.containerSeconds, 5, 10, seconds)),
  target('share of a run spent searching', 'at most 45%', percent(most((r) => r.searchShare)), most((r) => r.searchShare) <= 0.45),
  target('longest wait while searching', 'at most 3.0 s', seconds(most((r) => r.longestWait)), most((r) => r.longestWait) <= 3),
  ...everyone.map(([name, r]) => target(`containers with 3 to 6 things, ${name}`, 'at least 85%', percent(r.full), r.full >= 0.85)),
  target('nearly empty containers', '2.0% to 15.0%', `${percent(least((r) => r.sparse))} to ${percent(most((r) => r.sparse))}`,
    least((r) => r.sparse) >= 0.02 && most((r) => r.sparse) <= 0.15),
  between('medium backpack, ended by a full pack', midMedium.leaving.pack, 0.20, 0.60, percent),
  target('medium backpack, found guns left', 'at least 10%', percent(midMedium.gunsLeft), midMedium.gunsLeft >= 0.10),
  ...comparisons,
  target('guns that are the cheapest somewhere', `all ${guns}`, `${winners}`, winners === guns),
]);

const aim = (name, measured, before) => between(name, measured / before - 1, -NEAR, NEAR, change);
table([
  ['Aim, per hour', 'Wanted', 'Measured', ''],
  ...pace.bands.flatMap((band) => {
    const before = BASELINE[band.levels];
    return [
      aim(`rare or better finds, levels ${band.levels}`, rare(band.finds), rare(before.finds)),
      aim(`guns, levels ${band.levels}`, band.guns, before.guns),
      aim(`gear, levels ${band.levels}`, band.gear, before.gear),
    ];
  }),
]);

table([
  ['Scenario', 'Survival', 'Mean', 'Median', 'Fight', 'Kills', 'XP', 'Value', 'Coins'],
  ...Object.entries(results).map(([name, r]) => [
    name, percent(r.survival), minutes(r.minutes), minutes(r.medianMinutes), `${r.fightSeconds.toFixed(1)} s`,
    r.kills.toFixed(1), r.xp.toFixed(0), dollars(r.value), r.coins.toFixed(2),
  ]),
]);

console.log('Against the baseline, in brackets. Finds are per hour of running and count what was left behind or lost.\n');
const against = (id, r, key, show) => `${show(r[key])} (${change(changeFrom(id, key, r))})`;
const plain = (value) => value.toFixed(0);
table([
  ['', 'Length', 'Money/run', 'XP/run', 'Money/hour', 'XP/hour'],
  ...everyone.map(([name, r, id = name]) => [
    name, against(id, r, 'minutes', minutes), against(id, r, 'value', dollars), against(id, r, 'xp', plain),
    against(id, r, 'valuePerHour', dollars), against(id, r, 'xpPerHour', plain),
  ]),
]);
table([
  ['Runs for one find', ...B.rarity.names.slice(1, 5), 'Gun', 'Gear'],
  ...everyone.map(([name, r]) => [
    name, ...[...r.finds.slice(1), r.guns, r.gear].map((perHour) => (perHour ? (60 / (perHour * r.minutes)).toFixed(1) : 'never')),
  ]),
]);
const beside = (value, before) => `${value.toFixed(2)} (${before ? change(value / before - 1) : 'none'})`;
table([
  ['Finds per hour', ...B.rarity.names.slice(0, 5), 'Rare or better', 'Guns', 'Gear', 'Guns left'],
  ...everyone.map(([name, r, id = name]) => [
    name, ...r.finds.map((n, rarity) => beside(n, BASELINE[id].finds[rarity])), beside(rare(r.finds), rare(BASELINE[id].finds)),
    beside(r.guns, BASELINE[id].guns), beside(r.gear, BASELINE[id].gear), percent(r.gunsLeft),
  ]),
]);
table([
  ['Time', 'Containers', 'Typical', 'Searching', 'Walking', 'Longest wait', 'Longest walk', '3 to 6 things', 'Fewer'],
  ...everyone.map(([name, r]) => [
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
