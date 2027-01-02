// Every balance target in the spec, for `npm run simulate` and `npm run test:balance`.

import { GUNS } from '../src/data/guns.js';
import { MASTERIES, SKILLS } from '../src/data/skills.js';
import { BEFORE_SKILLS, change, OPEN_SLACK, SLACK } from './baseline.js';
import { BANDS } from './careers.js';
import { winsByGun } from './guns.js';
import { inThread } from './parallel.js';
import { loadingTime, SCENARIOS } from './simulate.js';

const SEEDS = 3; // sets of careers, averaged like the baseline

/**
 * How much is measured for this many runs of each scenario. A career finds about one gun in eight before level 4, so
 * the 200 of a full set say little about guns there: 20 to 34. Hence `firstCareers`, for those levels alone: 2,000 of
 * them find about 250, which is right to about 4% over three sets.
 */
export const sizes = (runs) => {
  const share = (of) => Math.max(1, Math.round(runs * of));
  return { runs, careers: share(0.04), firstCareers: share(0.4), fights: runs, practice: share(0.002) };
};
export const FULL = sizes(5000); // what the balance tests measure as a whole
export const QUICK = sizes(1250); // all of it in under 3 minutes, and right to about twice the margin

export const percent = (share) => `${(share * 100).toFixed(1)}%`;
export const minutes = (value) => `${value.toFixed(2)} min`;
export const hours = (value) => `${value.toFixed(2)} h`;
export const dollars = (value) => `$${value.toFixed(0)}`;
export const seconds = (value) => `${value.toFixed(1)} s`;
export const pace = (value) => `${value.toFixed(3)} s`;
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

const isScenario = (group) => group in SCENARIOS;

/** What to play for a group of figures, as a list of jobs for parallel.js. Each list is averaged. */
function jobsFor(group, seed, { runs, careers, firstCareers, fights, practice }) {
  const sets = (job, count) => Array.from({ length: SEEDS }, (_, n) => [job, count, seed + n]);
  if (group === 'guns') return [['compareGuns', fights, seed]];
  if (group === 'careers') return sets('careers', careers);
  if (group === 'first') return sets('firstLevels', firstCareers);
  if (group in MASTERIES) return [['practice', group, practice, seed]];
  if (isScenario(group)) return [['simulate', group, runs, seed + Object.keys(SCENARIOS).indexOf(group)]];
  throw new Error(`Nothing to measure is called ${group}`);
}

/** The groups of figures there are: the scenarios, whole careers, first levels, guns and each mastery. */
export const GROUPS = [...Object.keys(SCENARIOS), 'careers', 'first', 'guns', ...Object.keys(MASTERIES)];

/**
 * Measures groups of figures when they are first asked for, and only once. The function returned takes their names and
 * promises { name: figures }. `play` does a job in the background.
 */
export function measurer(seed, size, play = inThread) {
  const known = {};
  const measure = async (group) => {
    const results = await Promise.all(jobsFor(group, seed, size).map((job) => play(...job)));
    return group === 'guns' ? winsByGun(results[0]) : average(results);
  };
  return async (groups) => {
    for (const group of groups) known[group] ??= measure(group);
    return Object.fromEntries(await Promise.all(groups.map(async (group) => [group, await known[group]])));
  };
}

const [FIRST_BAND, ...LATER_BANDS] = BANDS.map(([from, to]) => `${from}-${to}`);

/** The levels whose figures come from whole careers, as { levels, needs, of }. */
const LATER = LATER_BANDS.map((levels, n) => ({ levels, needs: ['careers'], of: ({ careers }) => careers.bands[n + 1] }));
const BY_LEVELS = [{ levels: FIRST_BAND, needs: ['first'], of: ({ first }) => first.band }, ...LATER];

/** Everyone a run is measured for, as { name, id, needs, of }: `id` is their key in the baseline, and `of(measured)` their figures. */
export const EVERYONE = [
  ...['kit', 'mid', 'midMedium'].map((name) => ({ name, id: name, needs: [name], of: (measured) => measured[name] })),
  ...BY_LEVELS.map(({ levels, needs, of }) => ({ name: `levels ${levels}`, id: levels, needs, of })),
];

/** How far a figure written down may move: a share by 2 points, but no more than a fifth of itself, and anything else by 5%. */
const roomFor = (figure, show) => (
  show === percent || show === signed ? Math.min(0.02, Math.abs(figure) / 5) : Math.abs(figure) * 0.05
);

/** What is wrong with figures written down as { name of a target: figure }, as texts: there is no such target, or it moved. */
export function wrongFigures(figures, list) {
  return Object.entries(figures).flatMap(([name, figure]) => {
    const target = list.find((each) => each.name === name);
    if (!target) return [`${name}: no such target`];
    const { value, measured, show } = target;
    return Math.abs(value - figure) <= roomFor(figure, show) ? [] : [`${name}: ${measured} by now, not ${show(figure)}`];
  });
}

/** The same for known misses, where a target that is met by now is wrong too. */
export function wrongMisses(missed, list) {
  const met = list.filter((target) => target.name in missed && target.met);
  return [...met.map(({ name, measured }) => `${name}: met by now, at ${measured}`), ...wrongFigures(missed, list)];
}

/**
 * The targets as { name, needs, judge }. `needs` are the groups of figures it is about, and `judge(measured)` gives
 * { name, wanted, measured, value, show, met } for them, where `measured` is the text that `show` makes of `value`.
 */
export const TARGETS = [];

/** Adds one. `value`, `wanted` and `isMet` are functions of the figures, and isMet gets the value first. */
function target(name, needs, value, wanted, isMet, show = String) {
  TARGETS.push({
    name, needs,
    judge(figures) {
      const now = value(figures);
      return { name, wanted: wanted(figures), measured: show(now), value: now, show, met: isMet(now, figures) };
    },
  });
}

const between = (name, needs, value, low, high, show) => (
  target(name, needs, value, () => `${show(low)} to ${show(high)}`, (now) => now >= low && now <= high, show));
const atMost = (name, needs, value, high, show) => target(name, needs, value, () => `at most ${show(high)}`, (now) => now <= high, show);
const atLeast = (name, needs, value, low, show) => target(name, needs, value, () => `at least ${show(low)}`, (now) => now >= low, show);
const one = (value) => value.toFixed(1);

/** The same target for everyone. */
const forAll = (kind, title, value, ...wanted) => {
  for (const { name, needs, of } of EVERYONE) kind(`${title}, ${name}`, needs, (measured) => value(of(measured)), ...wanted);
};

between('kit survival', ['kit'], ({ kit }) => kit.survival, 0.80, 0.90, percent);
between('mid survival', ['mid'], ({ mid }) => mid.survival, 0.75, 0.85, percent);
atLeast('mid survival lost without meds', ['mid', 'midNoMeds'], ({ mid, midNoMeds }) => mid.survival - midNoMeds.survival, 0.15, percent);
target(
  'value with one magazine', ['mid', 'midOneMag'], ({ midOneMag }) => midOneMag.value,
  ({ mid }) => `under ${dollars(mid.value * 0.75)}`, (value, { mid }) => value < mid.value * 0.75, dollars,
);
target(
  'length with one magazine', ['mid', 'midOneMag'], ({ midOneMag }) => midOneMag.minutes,
  ({ mid }) => `under ${minutes(mid.minutes)}`, (value, { mid }) => value < mid.minutes, minutes,
);
between('mid runs ended by low ammo', ['mid'], ({ mid }) => mid.leaving.ammo ?? 0, 0.05, 0.20, percent);
forAll(between, 'run length', (r) => r.minutes, 2.5, 4, minutes);
forAll(atMost, 'share of a run spent walking', (r) => r.walkShare, 0.46, percent);
forAll(atMost, 'longest walk', (r) => r.longestWalk, 21, seconds);
forAll(atMost, 'share of a run spent searching', (r) => r.searchShare, 0.45, percent);
forAll(between, 'typical container', (r) => r.containerSeconds, 5, 10, seconds);
// For who is unhurt and without heavy gear.
forAll(target, 'longest wait while searching', (r) => r.longestWait, () => 'at most 3.0 s', (wait) => wait > 0 && wait <= 3 + 1e-6, seconds);
forAll(atLeast, 'containers with 3 to 6 things', (r) => r.full, 0.85, percent);
forAll(between, 'nearly empty containers', (r) => r.sparse, 0.02, 0.15, percent);
atMost('runs to level 2, median career', ['careers'], ({ careers }) => careers.level2Runs, 2, one);
between('level 4, median career', ['careers'], ({ careers }) => careers.level4Minutes, 20, 40, minutes);
between('level 12, median career', ['careers'], ({ careers }) => careers.level12Hours, 4, 6, hours);
between('run of the first Rare find, median career', ['first'], ({ first }) => first.firstRare, 3, 4, one);
atMost('careers without a Rare find before level 4', ['first'], ({ first }) => first.noRare, 0.12, percent);
const opened = (levels, area) => ({ careers }) => careers.bands.find((band) => band.levels === levels).areas[area];
atLeast('Depot opened, levels 7-10', ['careers'], opened('7-10', 'depot'), 0.25, percent);
atLeast('Ministry opened, levels 13-16', ['careers'], opened('13-16', 'culture'), 0.25, percent);
between('medium backpack, ended by a full pack', ['midMedium'], ({ midMedium }) => midMedium.leaving.pack ?? 0, 0.20, 0.60, percent);
atLeast('medium backpack, found guns left', ['midMedium'], ({ midMedium }) => midMedium.gunsLeft, 0.10, percent);
// A larger backpack must not be a trap.
atMost('medium backpack, survival lost against a small one', ['mid', 'midMedium'], ({ mid, midMedium }) => mid.survival - midMedium.survival, 0.05, percent);
atLeast('medium backpack, money a run against a small one', ['mid', 'midMedium'], ({ mid, midMedium }) => midMedium.value / mid.value - 1, 0, signed);
for (const name of ['kit', 'mid']) {
  const shot = ({ deaths }) => deaths.shot ?? 0;
  target(
    `deaths by being shot, ${name}`, [name], (measured) => shot(measured[name]), () => 'more than by any other cause',
    (share, measured) => share > 0 && share === Math.max(...Object.values(measured[name].deaths)), percent,
  );
}
for (const [rate, slack] of Object.entries(SLACK)) {
  for (const { levels, needs, of } of BY_LEVELS) {
    if (rate === 'Rare or better finds' && levels === FIRST_BAND) continue; // the first Rare find is what counts there
    between(`${rate} per hour of running, levels ${levels}`, needs, (measured) => change(levels, rate, of(measured)), -slack, slack, signed);
  }
}
for (const [rate, slack] of Object.entries(OPEN_SLACK)) {
  for (const { levels, needs, of } of BY_LEVELS) {
    between(`${rate} per open hour, levels ${levels}`, needs, (measured) => change(levels, rate, of(measured), true), -slack, slack, signed);
  }
}
// Locks: who has no tool is where they were before there were any, and a tool is worth having.
// [level, without a tool, with the right one, with a Rare one, what a run brought at commit a467173, before locks]
// The task said $1,150 at level 12, but that is not from this scenario. Played at a467173 it brought $1,089 and $1,093.
for (const [level, none, common, rare, before] of [[4, 'mid', 'midTool', 'midRareTool', 264], [12, 'late', 'lateTool', 'lateRareTool', 1100]]) {
  const gain = (than, tool) => (measured) => measured[tool].value / measured[than].value - 1;
  between(`money a run without a tool, against before locks, level ${level}`, [none], (measured) => measured[none].value / before - 1, -0.1, 0.1, signed);
  atLeast(`money a run with the right tool, level ${level}`, [none, common], gain(none, common), 0.1, signed);
  atLeast(`money a run with a Rare tool against a Common one, level ${level}`, [common, rare], gain(common, rare), 0.03, signed);
}

// Looting is no slower than before skills and locks, when tools sped it up, and run again turns back no more often.
atMost('seconds for each thing found, without a tool', ['careers'], ({ careers }) => careers.pace.noTool, BEFORE_SKILLS.pace.noTool, pace);
atMost('seconds for each thing found, with a tool', ['careers'], ({ careers }) => careers.pace.tool, BEFORE_SKILLS.pace.tool, pace);
atMost('run again ended as worn', ['midAgain'], ({ midAgain }) => midAgain.leaving.worn ?? 0, BEFORE_SKILLS.worn, percent);

atMost(
  'loading two spare magazines per gun, as a share of healing from a run', ['mid'], ({ mid }) => loadingTime(SCENARIOS.mid) / mid.restSeconds, 1 / 3, percent,
);
atMost(
  'survival gained with every skill at its last level', ['midUntrained', 'midMastered'],
  ({ midUntrained, midMastered }) => midMastered.survival - midUntrained.survival, 0.08, percent,
);

const GUN_COUNT = Object.keys(GUNS).length;
target(
  'guns that are the cheapest somewhere', ['guns'], ({ guns }) => Object.values(guns).filter((rows) => rows.length).length,
  () => `all ${GUN_COUNT}`, (winners) => winners === GUN_COUNT,
);

// Skills: a level early on, and far from the last for a long time. For a mastery, with guns of its type only.
const LEARNING = [
  ...Object.entries(SKILLS).map(([id, { name }]) => ({ name, needs: ['careers'], of: ({ careers }) => careers.skills[id] })),
  ...Object.entries(MASTERIES).map(([id, { name }]) => ({ name, needs: [id], of: (measured) => measured[id] })),
];
for (const { name, needs, of } of LEARNING) {
  between(`${name}, run of level 1`, needs, (measured) => of(measured).firstRun, 1, 2, one);
  between(`${name}, level 10`, needs, (measured) => of(measured).level10, 8, 12, hours);
  between(`${name}, level 20`, needs, (measured) => of(measured).level20, 40, 60, hours);
}
// The scenarios are only as good as the skills they have.
for (const [name, { level, levels }] of Object.entries(SCENARIOS)) {
  if (!levels || name === 'midUntrained' || name === 'midMastered') continue;
  const gap = ({ careers }) => Math.max(...Object.entries(careers.skillsAt[level]).map(([id, average]) => Math.abs(average - (levels[id] ?? 0))));
  atMost(`skill levels off those of careers, ${name}`, ['careers'], gap, 1, one);
}

const everything = [...new Set(TARGETS.flatMap(({ needs }) => needs))];

/** Every target, judged. Measures all there is. */
export async function judgeAll(measure) {
  const measured = await measure(everything);
  return TARGETS.map(({ judge }) => judge(measured));
}
