// What a gun does in someone's hands: how well they aim, how long a reload takes, and what to expect of it on average.
// `handling` is what a mastery gives for one gun, and `handlingFor` finds it, from skills.js.

import B from '../data/balance.js';
import { GUARDS } from '../data/guards.js';
import { GUNS } from '../data/guns.js';
import { penalties } from './body.js';
import { gunStats } from './equipment.js';
import { reloadSize } from './rig.js';

const { fight: RULES, perk: PERK } = B;

/** Bare hands, with the stats of a gun. */
export const FISTS = { ...RULES.fists, ap: 0, crit: 0, recoil: 0, pellets: 1, burst: 1, use: 0, perks: new Set() };

export const canFire = (gun) => Boolean(gun) && (gun.loaded?.rounds ?? 0) >= GUNS[gun.id].use;

/** Seconds to reload a gun with these stats, from gunStats. `isEmpty`: it cannot fire. For a tube, seconds per shell. */
export function reloadTime(gun, stats, body, handling, isEmpty) {
  const slower = isEmpty && !gun.tube ? RULES.emptyReload : 1;
  return gun.reload * slower * stats.reload * (1 - handling.reload) * penalties(body, gun.perks.has('steady')).reload;
}

/** The same for one of the runner's guns as it is now. */
export function reloadTimeNow(inst, { stats, body, handling: handlingFor }) {
  const gun = gunStats(inst);
  return reloadTime(gun, stats, body, handlingFor(gun), !canFire(inst));
}

/**
 * The chance that a shot hits, with `kick` built up by recoil. A mastery lowers what that costs, not how it builds up:
 * less would wear off between two pulls, and a small boost would do away with all of it.
 */
export function aimOf(gun, stats, body, handling, kick) {
  const acc = gun.acc + stats.acc + handling.acc + penalties(body, gun.perks.has('steady')).acc - kick * (1 - handling.recoil);
  return Math.min(RULES.acc.max, Math.max(RULES.acc.min, acc));
}

/** How many pulls of the trigger this many rounds are good for, on average. */
const pullsFrom = (gun, rounds) => rounds / (gun.use * gun.burst * (gun.perks.has('saver') ? 1 - PERK.saver : 1));

/** The aim lost to recoil without a mastery, on average over this many rounds in a row, as it climbs evenly to its limit. */
export function averageKick(gun, rounds) {
  const { max, recover } = RULES.recoil;
  const climb = gun.recoil - recover * gun.rate; // from one pull to the next
  const most = max - recover * gun.rate;
  const last = climb * (pullsFrom(gun, rounds) - 1);
  if (last <= 0) return 0;
  return last <= most ? last / 2 : most * (1 - most / last / 2);
}

/** Average damage of a pull before guard armor and the climb of a beam, over this many rounds in a row. */
function damageOf(gun, stats, body, handling, rounds) {
  const acc = aimOf(gun, stats, body, handling, averageKick(gun, rounds));
  return gun.dmg * gun.pellets * gun.burst * acc * (1 + gun.crit * (RULES.crit - 1));
}

/** What killTime needs to know of a gun that does this much damage a second. */
const poweredBy = ({ ap, pierce, ramp }, dps) => ({ dps, ap, pierce: Boolean(pierce), ramp });

/** Average damage per second before guard armor, over a full magazine and the reload once it is empty. */
export function firepower(inst, body, stats, handlingFor) {
  const gun = inst ? gunStats(inst) : FISTS;
  const handling = handlingFor(gun);
  const size = inst ? reloadSize(inst) : 1;
  const pulls = inst ? pullsFrom(gun, size) : 1;
  const reload = inst ? reloadTime(gun, stats, body, handling, true) * (gun.tube ? size : 1) : 0;
  return poweredBy(gun, damageOf(gun, stats, body, handling, size) / (gun.rate + reload / pulls));
}

/** The share of damage that gets through armor. */
export const through = (arm, ap) => 1 - Math.max(0, arm - ap);

/** Seconds on one guard until a beam that climbs has done what would take `time` seconds without the climb. */
function climbing(time, { to, over }) {
  const slope = (to - 1) / over;
  const done = over * (1 + to) / 2;
  if (time > done) return over + (time - done) / to;
  return (Math.sqrt(1 + 2 * slope * time) - 1) / slope;
}

/** Seconds to bring the guards down, with at least `least` for each. A piercing gun works on all of them at once. */
export function killTime({ dps, ap, pierce, ramp }, guards, least = 0) {
  const times = guards.filter(({ hp }) => hp > 0).map(({ kind, hp }) => {
    const time = hp / (dps * through(GUARDS[kind].arm, ap));
    return Math.max(least, ramp ? climbing(time, ramp) : time);
  });
  return pierce ? Math.max(0, ...times) : times.reduce((sum, time) => sum + time, 0);
}

/**
 * Seconds until the shot that brings the last guard down, on average with what is loaded, or Infinity if that is not
 * enough. Each guard takes a pull of the trigger at least, and the first pull is at once.
 */
export function finishTime(inst, guards, { stats, body, handling: handlingFor }) {
  const gun = gunStats(inst);
  const { rounds } = inst.loaded;
  const dps = damageOf(gun, stats, body, handlingFor(gun), rounds) / gun.rate;
  const time = killTime(poweredBy(gun, dps), guards, gun.rate);
  return time <= pullsFrom(gun, rounds) * gun.rate + 1e-9 ? Math.max(0, time - gun.rate) : Infinity;
}
