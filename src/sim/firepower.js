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

/** The chance that a shot hits, with `kick` lost to recoil. */
export function aimOf(gun, stats, body, handling, kick) {
  const acc = gun.acc + stats.acc + handling.acc + penalties(body, gun.perks.has('steady')).acc - kick;
  return Math.min(RULES.acc.max, Math.max(RULES.acc.min, acc));
}

/** The aim lost to recoil on average over this many pulls in a row, as it climbs evenly to its limit. */
function averageKick({ recoil, rate }, handling, pulls) {
  const { max, recover } = RULES.recoil;
  const climb = recoil * (1 - handling.recoil) - recover * rate; // from one pull to the next
  const most = max - recover * rate;
  if (climb <= 0 || pulls <= 1) return 0;
  const last = climb * (pulls - 1);
  return last <= most ? last / 2 : most * (1 - most / last / 2);
}

/** How many pulls of the trigger this many rounds are good for, on average. */
const pullsFrom = (gun, rounds) => rounds / (gun.use * gun.burst * (gun.perks.has('saver') ? 1 - PERK.saver : 1));

/** Average damage of a pull before guard armor, over this many in a row. */
function damageOf(gun, stats, body, handling, pulls) {
  const acc = aimOf(gun, stats, body, handling, averageKick(gun, handling, pulls));
  return gun.dmg * gun.pellets * gun.burst * acc * (1 + gun.crit * (RULES.crit - 1));
}

/** Average damage per second before guard armor, over a full magazine and the reload once it is empty. */
export function firepower(inst, body, stats, handlingFor) {
  const gun = inst ? gunStats(inst) : FISTS;
  const handling = handlingFor(gun);
  const size = inst ? reloadSize(inst) : 1;
  const pulls = inst ? pullsFrom(gun, size) : 1;
  const reload = inst ? reloadTime(gun, stats, body, handling, true) * (gun.tube ? size : 1) : 0;
  const dps = damageOf(gun, stats, body, handling, pulls) / (gun.rate + reload / pulls);
  return { dps, ap: gun.ap, pierce: Boolean(gun.pierce) };
}

/** The share of damage that gets through armor. */
export const through = (arm, ap) => 1 - Math.max(0, arm - ap);

/** Seconds to bring the guards down. A piercing gun works on all of them at once. */
export function killTime({ dps, ap, pierce }, guards) {
  const times = guards.map(({ kind, hp }) => hp / (dps * through(GUARDS[kind].arm, ap)));
  return pierce ? Math.max(0, ...times) : times.reduce((sum, time) => sum + time, 0);
}

/** Seconds to bring the guards down on average with what is loaded, or Infinity if that is not enough. */
export function finishTime(inst, guards, { stats, body, handling: handlingFor }) {
  const gun = gunStats(inst);
  const pulls = pullsFrom(gun, inst.loaded.rounds);
  const dps = damageOf(gun, stats, body, handlingFor(gun), pulls) / gun.rate;
  const time = killTime({ dps, ap: gun.ap, pierce: Boolean(gun.pierce) }, guards);
  return time <= pulls * gun.rate ? time : Infinity;
}
