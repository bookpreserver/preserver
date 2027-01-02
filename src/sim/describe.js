// What guns, gear and items do, in plain words, and how two pieces compare.

import B, { PARTS } from '../data/balance.js';
import { GEAR_PERKS } from '../data/gear.js';
import { GUNS, GUN_PERKS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { CONTAINERS } from '../data/maps.js';
import { MASTERIES, MAX_LEVEL, SKILLS } from '../data/skills.js';
import { cancelsSlowdown, gearStats, gunStats, runnerStats } from './equipment.js';
import { averageKick } from './firepower.js';
import { learnXp } from './home.js';
import { lower } from './nowText.js';
import { reloadSize } from './rig.js';
import { boost, liftedSlow, newSkills, skillLevel } from './skills.js';

// Someone with no gear and no skills, for telling what a piece does by itself. Any state will do in its place.
const NOBODY = { equipped: {}, ...newSkills() };

const round = (n) => (n < 20 ? Math.round(n * 10) / 10 : Math.round(n));
const percent = (n) => `${Math.round(n * 100)}%`;
const count = (n, one) => `${round(n)} ${one}${round(n) === 1 ? '' : 's'}`;

function listOf(names) {
  const [last, ...others] = [...names].reverse();
  return others.length ? `${others.reverse().join(', ')} and ${last}` : last;
}

// A stat line is { key, label, text, value }. A higher value is always better, and 0 is no effect.
const line = (key, label, text, value) => ({ key, label, text, value });

// --- Guns ---

function damageText({ dmg, pellets, burst }) {
  if (pellets > 1) return `${round(dmg)} × ${pellets} pellets`;
  return burst > 1 ? `${round(dmg)} × ${burst} shots` : `${round(dmg)} a shot`;
}

function holdsText(ammo, size, use) {
  if (ammo === 'shell') return `${size} shells`;
  if (ammo !== 'cell') return `${size} rounds`;
  return use > 1 ? `${size} charges, ${use} a shot` : `${size} charges`;
}

function gunLines(inst) {
  const stats = gunStats(inst);
  const { dmg, rate, ap, crit, reload, pellets, burst, use, tube, ammo } = stats;
  const acc = Math.min(stats.acc, B.fight.acc.max); // no more counts in a fight
  const size = reloadSize(inst);
  const kick = averageKick(stats, size);
  return [
    line('dmg', 'Damage', damageText(stats), dmg * pellets * burst),
    line('rate', 'Fire rate', `${count(1 / rate, burst > 1 ? 'burst' : 'shot')} a second`, 1 / rate),
    line('dps', 'Damage a second', String(round((dmg * pellets * burst) / rate)), (dmg * pellets * burst) / rate),
    line('acc', 'Accuracy', percent(acc), acc),
    line('ap', 'Armor ignored', percent(ap), ap),
    line('crit', 'Critical hits', percent(crit), crit),
    line('reload', 'Reload', `${count(reload, 'second')}${tube ? ' a shell' : ''}`, -reload * (tube ?? 1)),
    line('recoil', 'Recoil', kick ? `−${percent(kick)} accuracy in long bursts` : 'None', -kick),
    line('holds', 'Holds', holdsText(ammo, size, use), size / use),
  ];
}

// --- Gear ---

const PLACES = [['head', 'head'], ['chest', 'chest'], ['stomach', 'stomach'], ['armL', 'arms'], ['legL', 'legs']];

const change = (factor, more, less) => (factor >= 1 ? `${percent(factor - 1)} ${more}` : `${percent(1 - factor)} ${less}`);

const kindsOf = (opens) => opens.map((type) => `${lower(CONTAINERS[type].name)}s`).join(', ');

const placesOf = (block) => PLACES.filter(([part]) => block[part]).map(([, name]) => name);

function blockLine(block) {
  const places = placesOf(block);
  const worth = PARTS.reduce((sum, part) => sum + (block[part] ?? 0) * B.body.hitShare[part], 0);
  return line('block', `Protects ${listOf(places)}`, `Stops ${percent(Math.max(...Object.values(block)))}`, worth);
}

const gridLine = (key, label, [w, h]) => line(key, label, `${w * h} squares, ${w}×${h}`, w * h);

const GEAR_LINES = {
  block: blockLine,
  acc: (n) => line('acc', 'Accuracy', `+${percent(n)}`, n),
  walk: (n) => line('walk', 'Walking', change(n, 'faster', 'slower'), n - 1),
  reload: (n) => line('reload', 'Reloading', change(n, 'slower', 'faster'), 1 - n),
  searchAll: (n) => line('searchAll', 'Searching', change(n, 'slower', 'faster'), 1 - n),
  opens: (types) => line('opens', 'Opens', kindsOf(types), 1),
  extra: (n) => line('extra', 'Extra Rare from locks', `${percent(n)} chance`, n),
  rigGrid: (grid) => gridLine('rigGrid', 'Rig space', grid),
  packGrid: (grid) => gridLine('packGrid', 'Backpack space', grid),
  fractureLeg: (n) => line('fractureLeg', 'Leg fractures', change(n, 'more', 'fewer'), 1 - n),
  noSlow: () => line('noSlow', 'Heavy gear', 'No slowdown', 1),
};

/** What the runner's strength makes of a piece's stats. */
function statsFor(inst, runner) {
  const stats = gearStats(inst);
  return stats.walk < 1 ? { ...stats, walk: liftedSlow(runner, stats.walk) } : stats;
}

function gearLines(inst, runner) {
  const stats = statsFor(inst, runner);
  return Object.keys(GEAR_LINES)
    .filter((key) => key in stats && !(key === 'walk' && stats.walk === 1) && !(key === 'extra' && !stats.extra))
    .map((key) => GEAR_LINES[key](stats[key]));
}

const isCancelled = ({ key, value }, equipped) => key === 'walk' && value < 0 && cancelsSlowdown(equipped);

/** All stat lines of a piece for this runner: boots that are worn can cancel what others do, and strength lessens it. */
export function statLines(inst, runner = NOBODY) {
  const { equipped } = runner;
  if (GUNS[inst.id]) return gunLines(inst);
  return gearLines(inst, runner).map((stat) => (
    isCancelled(stat, equipped) ? { ...stat, text: `${stat.text}, but your boots cancel it`, value: 0 } : stat));
}

// --- At a glance ---

const GLANCE = ['dmg', 'rate', 'acc']; // of a gun

/** Short [label, text] rows for the main stat lines, by key. Others are short already. */
const SHORT = {
  dmg: ({ dmg, pellets, burst }) => [['Damage', pellets * burst > 1 ? `${round(dmg)} × ${pellets * burst}` : `${round(dmg)}`]],
  rate: ({ rate }) => [['Fire rate', `${round(1 / rate)}/s`]],
  block: ({ block }, { text }) => {
    const places = placesOf(block);
    const covers = block.head || places.length < PLACES.length - 1 ? places.join(', ') : 'all but head';
    return [['Damage stopped', text.replace('Stops ', '')], ['Covers', covers]];
  },
  rigGrid: ({ rigGrid }) => [['Space', rigGrid.join('×')]],
  packGrid: ({ packGrid }) => [['Space', packGrid.join('×')]],
  opens: (_, { label, text }) => [[label, text]],
};

/**
 * The main stats of a piece for this runner: short `rows` of [label, text], and all of it in full words, as `said`.
 * Leaves out a slowdown that something they wear cancels.
 */
export function glance(inst, runner = NOBODY) {
  const gun = GUNS[inst.id];
  const stats = gun ? gunStats(inst) : gearStats(inst);
  const lines = statLines(inst, { ...runner, equipped: {} }).filter((stat) => (gun ? GLANCE.includes(stat.key) : !isCancelled(stat, runner.equipped)))
    .sort((a, b) => (b.key in SHORT) - (a.key in SHORT)); // what the piece is for goes first
  const rows = lines.flatMap((stat) => SHORT[stat.key]?.(stats, stat) ?? [[stat.label, stat.text]]);
  const words = lines.map(({ key, label, text }) => `${label}: ${text.replace(/ ?× ?/g, key === 'dmg' ? ' times ' : ' by ')}.`);
  return { rows, said: words.join(' ') };
}

/** How all worn gear together changes walking for this runner. Endurance and injuries come on top of it. */
export function outfitText(runner) {
  const { walk: all, slow } = runnerStats(runner.equipped);
  const walk = (all / slow) * liftedSlow(runner, slow);
  if (Math.round(walk * 100) === 100) return 'Your gear does not slow you down.';
  return `With this gear you walk ${change(walk, 'faster', 'slower')}.`;
}

// --- Comparing ---

/** What a piece without the stat gives. */
const without = (key) => (key === 'extra' ? 'None' : 'Normal');

/** Whether the stat is 'better' or 'worse' than what was, just of an 'other' kind, or null if it is the same. */
function changeFrom(was, { key, text, value }) {
  const gain = value - (was?.value ?? 0);
  if (Math.abs(gain) >= 1e-9) return gain > 0 ? 'better' : 'worse';
  return key === 'opens' && was.text !== text ? 'other' : null;
}

/** The stat lines of `inst`, each with what `worn` has (`was`) and the `change`, as from changeFrom. */
export function compare(inst, worn, runner = NOBODY) {
  const after = statLines(inst, runner);
  const before = statLines(worn, runner);
  const lost = before.filter(({ key }) => !after.some((other) => other.key === key))
    .map(({ key, label }) => line(key, label, without(key), 0));
  return [...after, ...lost].map((stat) => {
    const was = before.find(({ key }) => key === stat.key);
    return { ...stat, was: was?.text ?? without(stat.key), change: changeFrom(was, stat) };
  });
}

// --- Perks and quirks ---

const BONUSES = {
  dmg: 'More damage', rate: 'Fires faster', acc: 'More accurate', ap: 'Ignores more armor', crit: 'More critical hits',
  reload: 'Reloads faster', block: 'Stops more damage', walk: 'Walks faster', searchAll: 'Searches faster',
  extra: 'Finds an extra Rare in locks more often', rigGrid: 'More rig space', packGrid: 'More backpack space', fractureLeg: 'Fewer leg fractures',
};

const QUIRKS = {
  opening: { name: 'Opening shot', text: 'First shot of each fight deals double damage' },
  ramp: { name: 'Ramps up', text: 'Gets stronger the longer it stays on one target' },
  pierce: { name: 'Piercing beam', text: 'Hits everyone in a line' },
};

/** What sets this piece apart, as { name, text }: the gun's own quirks, its perks and its bonus. */
export function traits({ id, perks, bonus }) {
  const quirks = Object.keys(QUIRKS).filter((key) => GUNS[id]?.[key]).map((key) => QUIRKS[key]);
  const table = GUNS[id] ? GUN_PERKS : GEAR_PERKS;
  const extra = bonus in BONUSES ? [{ name: 'Bonus', text: BONUSES[bonus] }] : []; // older tools have one that is gone
  return [...quirks, ...perks.map((perk) => table[perk]), ...extra];
}

// --- Items ---

/** What using an item does, such as "+20 food", or null if it cannot be used. */
export function effectOf(id) {
  const { type, food, water } = ITEMS[id];
  if (type === 'med') return id === 'medkit' ? `Up to ${B.body.medkit} health` : null;
  const xp = learnXp(id);
  if (xp) return `+${xp} XP`;
  return [water && `+${water} water`, food && `+${food} food`].filter(Boolean).join(', ') || null;
}

// --- Skills ---

const ALL_SKILLS = { ...SKILLS, ...MASTERIES };

/** A share as a percentage, with one decimal where it needs one. Rounds halves up, whatever is lost in the sums. */
const points = (n) => `${Math.round(n * 1000 + 1e-6) / 10}%`;

const share = (words) => (n) => `${points(n)} ${words}`;

/** Each boost in words, by its name in the data. */
const BOOSTS = {
  search: share('faster searching'),
  load: share('faster loading'),
  slow: share('less walking slowdown from gear'),
  walk: share('faster walking'),
  drain: share('less food and water used'),
  reload: share('faster reloads'),
  acc: (n) => `+${points(n)} accuracy`,
  recoil: share('less recoil'),
};

const boostsText = (boosts) => listOf(boosts.map(([key, n]) => BOOSTS[key](n)));

function skillRow(state, id) {
  const { name, text, first, max } = ALL_SKILLS[id];
  const isSkill = id in SKILLS;
  const { level, into, need } = skillLevel((isSkill ? state.skills : state.masteries)[id], first);
  const guns = Object.values(GUNS).filter(({ type }) => type === id);
  const boosts = Object.keys(max).filter((key) => key !== 'recoil' || guns.some(({ recoil }) => recoil > 0));
  return {
    id, kind: isSkill ? 'skill' : 'mastery', name, level,
    share: need ? into / need : 1,
    now: level ? boostsText(boosts.map((key) => [key, boost(state, id, key)])) : `Up to ${boostsText(boosts.map((key) => [key, max[key]]))}`,
    text: `Trained by ${lower(text)}${isSkill ? '' : ` with: ${guns.map((gun) => gun.name).join(', ')}`}`,
  };
}

/**
 * The skills and then the masteries, as the Skills tab shows them: { id, kind, name, level, share, now, text }. `kind`
 * is 'skill' or 'mastery', `share` how much of the way to the next level is done, `now` what it does now, or at level 0
 * what it can come to, and `text` what trains it.
 */
export const skillRows = (state) => Object.keys(ALL_SKILLS).map((id) => skillRow(state, id));

/** What the bar of a row shows, in words. */
export const progressText = ({ level, share }) => (
  level < MAX_LEVEL ? `${Math.floor(share * 100)}% of the way to level ${level + 1}` : 'Highest level');

/** "Loot speed 3", for a level that was reached. */
export const skillText = ({ id, level }) => `${ALL_SKILLS[id].name} ${level}`;

/** The same for every skill and mastery that rose on a run, from its summary. */
export const gainedSkills = ({ skills = {} }) => (
  Object.keys(ALL_SKILLS).filter((id) => id in skills).map((id) => skillText({ id, level: skills[id] })));

export const SKILLS_KEPT = 'Skills grow with use and are kept on death.';

// --- Loading at home ---

/** How full the loadout is shown: as it is packed now, and in its editor. */
export const LOADOUT_NOW = 'as full as it is now';
export const LOADOUT_LATER = 'As it will be once everything is loaded: your guns first, then the spare magazines.';

/** How long magazines are still being loaded, with the time in words. */
export const loadingText = (time) => `Loading: ${time} left`;
export const stillLoadingText = (time, onlyShells = false) => (
  onlyShells ? `Still loading shells: ${time}. Go takes what is loaded.` : `Magazines still loading: ${time}. Go takes them as they are.`);
