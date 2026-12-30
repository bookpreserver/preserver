// What guns, gear and items do, in plain words, and how two pieces compare.

import B, { PARTS } from '../data/balance.js';
import { GEAR_PERKS } from '../data/gear.js';
import { GUNS, GUN_PERKS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { CONTAINERS } from '../data/maps.js';
import { cancelsSlowdown, gearStats, gunStats, runnerStats } from './equipment.js';
import { averageKick } from './firepower.js';
import { learnXp } from './home.js';
import { lower } from './nowText.js';
import { reloadSize } from './rig.js';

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

function searchLine(search) {
  const names = Object.keys(search).map((type) => `${lower(CONTAINERS[type].name)}s`);
  const places = listOf(names);
  const [time] = Object.values(search);
  return line(`search ${places}`, places[0].toUpperCase() + places.slice(1), `Searches ${percent(1 - time)} faster`, 1 - time);
}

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
  search: searchLine,
  rigGrid: (grid) => gridLine('rigGrid', 'Rig space', grid),
  packGrid: (grid) => gridLine('packGrid', 'Backpack space', grid),
  fractureLeg: (n) => line('fractureLeg', 'Leg fractures', change(n, 'more', 'fewer'), 1 - n),
  noSlow: () => line('noSlow', 'Heavy gear', 'No slowdown', 1),
};

function gearLines(inst) {
  const stats = gearStats(inst);
  return Object.keys(GEAR_LINES)
    .filter((key) => key in stats && !(key === 'walk' && stats.walk === 1))
    .map((key) => GEAR_LINES[key](stats[key]));
}

const isCancelled = ({ key, value }, equipped) => key === 'walk' && value < 0 && cancelsSlowdown(equipped);

/** All stat lines of a piece. `equipped` is what is worn, since boots can cancel what other pieces do. */
export function statLines(inst, equipped = {}) {
  if (GUNS[inst.id]) return gunLines(inst);
  return gearLines(inst).map((stat) => (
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
};

/** A tool's rows: how much faster it searches, and what. */
function searchRows(search) {
  const [time] = Object.values(search);
  const places = Object.keys(search).map((type) => `${lower(CONTAINERS[type].name)}s`);
  return [['Searching', `${percent(1 - time)} faster`], ['In', places.join(', ')]];
}

/**
 * The main stats of a piece: short `rows` of [label, text], and all of it in full words, as `said`. Leaves out a
 * slowdown that something in `equipped` cancels.
 */
export function glance(inst, equipped = {}) {
  const gun = GUNS[inst.id];
  const stats = gun ? gunStats(inst) : gearStats(inst);
  const lines = statLines(inst).filter((stat) => (gun ? GLANCE.includes(stat.key) : !isCancelled(stat, equipped)))
    .sort((a, b) => (b.key in SHORT) - (a.key in SHORT)); // what the piece is for goes first
  const rows = stats.search ? searchRows(stats.search)
    : lines.flatMap((stat) => SHORT[stat.key]?.(stats, stat) ?? [[stat.label, stat.text]]);
  const words = lines.map(({ key, label, text }) => `${label}: ${text.replace(/ ?× ?/g, key === 'dmg' ? ' times ' : ' by ')}.`);
  return { rows, said: words.join(' ') };
}

/** How all worn gear together changes walking. Injuries come on top of it. */
export function outfitText(equipped) {
  const { walk } = runnerStats(equipped);
  if (Math.round(walk * 100) === 100) return 'Your gear does not slow you down.';
  return `With this gear you walk ${change(walk, 'faster', 'slower')}.`;
}

// --- Comparing ---

const NORMAL = 'Normal'; // what a piece without the stat gives

/** The stat lines of `inst`, each with what `worn` has (`was`) and whether that makes it 'better', 'worse' or null. */
export function compare(inst, worn, equipped = {}) {
  const after = statLines(inst, equipped);
  const before = statLines(worn, equipped);
  const lost = before.filter(({ key }) => !after.some((other) => other.key === key))
    .map(({ key, label }) => line(key, label, NORMAL, 0));
  return [...after, ...lost].map((stat) => {
    const was = before.find(({ key }) => key === stat.key);
    const gain = stat.value - (was?.value ?? 0);
    const same = Math.abs(gain) < 1e-9;
    return { ...stat, was: was?.text ?? NORMAL, change: same ? null : gain > 0 ? 'better' : 'worse' };
  });
}

// --- Perks and quirks ---

const BONUSES = {
  dmg: 'More damage', rate: 'Fires faster', acc: 'More accurate', ap: 'Ignores more armor', crit: 'More critical hits',
  reload: 'Reloads faster', block: 'Stops more damage', walk: 'Walks faster', searchAll: 'Searches faster',
  search: 'Searches faster', rigGrid: 'More rig space', packGrid: 'More backpack space', fractureLeg: 'Fewer leg fractures',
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
  const extra = bonus ? [{ name: 'Bonus', text: BONUSES[bonus] }] : [];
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
