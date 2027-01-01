// Compares guns by what a fight costs with each: HP lost, ammo used and the risk of dying.

import B from '../src/data/balance.js';
import { GEAR } from '../src/data/gear.js';
import { GUARDS } from '../src/data/guards.js';
import { GUNS } from '../src/data/guns.js';
import { ITEMS } from '../src/data/items.js';
import { MAPS } from '../src/data/maps.js';
import { MASTERIES } from '../src/data/skills.js';
import { applyTreatment, deathCause, newBody, nextTreatment, tickBody } from '../src/sim/body.js';
import { makeGear, makeGun, runnerStats } from '../src/sim/equipment.js';
import { startFight, stepFight } from '../src/sim/fight.js';
import { addToRig, countRounds } from '../src/sim/rig.js';
import { int, weighted } from '../src/sim/rng.js';
import { handlingOf, newSkills } from '../src/sim/skills.js';

const COST = { hp: 0.45, cellShot: 0.60, loss: 2000 };
const SPARES = 6; // magazines, cells or stacks of shells: more than any fight here uses
const NOISE = 3; // standard errors by which the cheapest gun must beat the next

const UNTRAINED = handlingOf(newSkills());
const MASTERED = handlingOf({ masteries: Object.fromEntries(Object.keys(MASTERIES).map((id) => [id, Infinity])) }); // the last level

const roundCost = (ammo) => (ammo === 'cell' ? COST.cellShot : ITEMS[`r_${ammo}`].value);

/** The largest helmet and armor the shop sells at a level. */
function gearAt(level) {
  const size = Math.max(...Object.values(GEAR).filter((gear) => gear.level <= level).map((gear) => gear.size));
  return ['helmet', 'armor'].map((slot) => `${slot}${size}`);
}

const AREAS = Object.values(MAPS).flatMap(({ areas }) => areas);

/**
 * Every guard kind alone, and each area's groups as the map would roll them, with the level at which a
 * runner first meets them.
 */
function situations() {
  const alone = Object.values(GUARDS).map(({ id, name }) => (
    { name, level: Math.min(...AREAS.filter(({ guards }) => id in guards[4]).map(({ level }) => level)), roll: () => [id] }
  ));
  const groups = AREAS.map(({ place, level, guards }) => {
    const [, , min, max, weights] = guards;
    return { name: `group in ${place}`, level, roll: (src) => Array.from({ length: int(src, min, max) }, () => weighted(src, weights)) };
  });
  return [...alone, ...groups];
}

const hpOf = (body) => Object.values(body.parts).reduce((total, { hp }) => total + hp, 0);

/** Treats every bleed after a fight, one at a time, while the others go on bleeding. */
function stopBleeding(body, stats) {
  for (;;) {
    const treatment = nextTreatment(body, { tourniquet: 1, bandage: 1 });
    if (!treatment) return;
    for (let t = 0; t < treatment.time * stats.treat && !deathCause(body); t += B.tick) tickBody(body, B.tick, stats);
    if (deathCause(body)) return;
    applyTreatment(body, treatment.med, treatment.part);
  }
}

/** Fights one group with one gun and full health, then stops the bleeding. Returns what it cost. */
function fightCost(src, gunId, stats, kinds, handling) {
  const { ammo, slot } = GUNS[gunId];
  const gun = makeGun(src, src, gunId, 0);
  const guns = { primary: null, sidearm: null, [slot]: gun };
  const rig = { w: SPARES, h: 2, stacks: [], held: [] };
  const spare = { shell: 'r_shell', cell: 'cell' }[ammo] ?? `m_${ammo}`;
  addToRig(rig, spare, SPARES * ITEMS[spare].stack, [gun]);
  const before = countRounds(rig, [gun])[ammo];
  const body = newBody();
  const hp = hpOf(body);
  const group = { id: 1, guards: kinds.map((kind) => ({ kind, hp: GUARDS[kind].hp })) };
  const fight = startFight(group);
  while (!fight.over) {
    stepFight({ rng: src, fight, group, body, guns, rig, stats, handling }, B.tick);
    if (!fight.over) tickBody(body, B.tick, stats);
    if (deathCause(body)) fight.over = 'lost';
  }
  const used = before - countRounds(rig, [gun])[ammo];
  if (fight.over !== 'lost') stopBleeding(body, stats);
  const lost = deathCause(body) ? COST.loss : 0;
  return { cost: (hp - hpOf(body)) * COST.hp + used * roundCost(ammo) + lost, lost: lost > 0, seconds: fight.t };
}

function measure(gunId, gear, roll, fights, seed, handling = UNTRAINED) {
  const src = { rng: seed >>> 0, uid: 1 };
  const worn = Object.fromEntries(gear.map((id) => [GEAR[id].slot, makeGear(src, src, id, 0)]));
  const stats = runnerStats(worn);
  let total = 0;
  let squares = 0;
  let lost = 0;
  let seconds = 0;
  for (let n = 0; n < fights; n++) {
    const result = fightCost(src, gunId, stats, roll(src), handling);
    total += result.cost;
    squares += result.cost ** 2;
    lost += result.lost;
    seconds += result.seconds;
  }
  const mean = total / fights;
  return { id: gunId, mean, error: Math.sqrt(Math.max(0, squares / fights - mean ** 2) / fights), lost: lost / fights, seconds: seconds / fights };
}

/**
 * The cheapest Common gun of each slot, for each shop level and each situation met by then, wearing
 * that level's helmet and armor. `clear` is false when the lead over the next gun is within the noise, or when
 * there is no other gun to choose.
 */
export function compareGuns(fights, seed) {
  const levels = [...new Set(Object.values(GUNS).map(({ level }) => level))].sort((a, b) => a - b);
  const known = {}; // a gun's results do not depend on the level, only on the gear it brings
  const rows = [];
  for (const [index, { name, level: opens, roll }] of situations().entries()) {
    for (const level of levels.filter((each) => each >= opens)) {
      const gear = gearAt(level);
      for (const slot of ['primary', 'sidearm']) {
        const ranked = Object.values(GUNS).filter((gun) => gun.slot === slot && gun.level <= level).map(({ id }) => {
          const key = [id, index, ...gear].join();
          known[key] ??= measure(id, gear, roll, fights, seed + index * 1000 + Object.keys(GUNS).indexOf(id));
          return known[key];
        }).sort((a, b) => a.mean - b.mean);
        const [first, second] = ranked;
        const clear = second !== undefined && second.mean - first.mean > NOISE * Math.hypot(first.error, second.error);
        rows.push({ situation: name, level, slot, best: first.id, clear, ranked });
      }
    }
  }
  return rows;
}

/** The average over these situations, with a standard error, of how a gun does: { cost, error, lost, lostError }. */
function overall(gunId, gear, met, fights, seed, handling) {
  const all = met.map(({ roll }, n) => measure(gunId, gear, roll, fights, seed + n * 1000, handling));
  const average = (of) => all.reduce((sum, one) => sum + of(one), 0) / all.length;
  const lost = average((one) => one.lost);
  return {
    cost: average(({ mean }) => mean),
    error: Math.sqrt(average(({ error }) => error ** 2) / all.length),
    lost,
    lostError: Math.sqrt((lost * (1 - lost)) / (fights * all.length)),
  };
}

/** Every gun with the one two further up in its slot's shop levels, as { id, above, level }, where `level` is the better one's. */
export const TWO_APART = ['primary', 'sidearm'].flatMap((slot) => {
  const guns = Object.values(GUNS).filter((gun) => gun.slot === slot).sort((a, b) => a.level - b.level);
  return guns.slice(2).map(({ id: above, level }, n) => ({ id: guns[n].id, above, level }));
});

/**
 * One of those guns with its mastery at the last level against the better one with none: over all that is met by the
 * better gun's level, in that level's gear. As { mastered, better, isCheaper, isSafer }, the last two for whether the
 * mastered gun costs less or loses fewer fights by more than the noise.
 */
export function masteryAgainstBetter({ id, above, level }, fights, seed) {
  const met = situations().filter((one) => one.level <= level);
  const mastered = overall(id, gearAt(level), met, fights, seed, MASTERED);
  const better = overall(above, gearAt(level), met, fights, seed, UNTRAINED);
  return {
    mastered, better,
    isCheaper: better.cost - mastered.cost > NOISE * Math.hypot(better.error, mastered.error),
    isSafer: better.lost - mastered.lost > NOISE * Math.hypot(better.lostError, mastered.lostError),
  };
}

/** Where each gun is clearly the cheapest, as { gun: rows }. */
export function winsByGun(rows) {
  return Object.fromEntries(Object.keys(GUNS).map((id) => [id, rows.filter(({ best, clear }) => clear && best === id)]));
}
