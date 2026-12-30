// One fight, tick by tick. The fight is plain JSON, so it can be saved at any moment.
// Guard HP lives only in the group: ctx is
// { rng, fight, group, body, guns, rig, stats, handling }, with `handling` from skills.js.
// Each actor has the time of its next action, and actions happen in that order.

import B from '../data/balance.js';
import { GUNS } from '../data/guns.js';
import { GUARDS } from '../data/guards.js';
import { chance, next } from './rng.js';
import { gunStats } from './equipment.js';
import { canReload, loadShell, swapMag } from './rig.js';
import { deathCause, hit, penalties } from './body.js';

const { fight: RULES, perk: PERK } = B;
export const FISTS = { ...RULES.fists, ap: 0, crit: 0, recoil: 0, pellets: 1, burst: 1, use: 0, perks: new Set() };

/** The fight's own state. The caller marks the group done when it is over. */
export function startFight(group) {
  return {
    group: group.id, // so the caller can find the group after a save
    t: 0,
    over: null,
    withdrew: false, // the guards gave up at the time limit
    downed: [], // kinds killed
    opened: false, // the first trigger pull is spent
    // active: 'primary', 'sidearm' or 'fists'. target: a guard's index, aimed at since `since`. kick: aim lost to
    // recoil now, not in older saves.
    runner: { next: RULES.firstShot, active: null, reloading: false, target: null, since: 0, kick: 0 },
    timers: null, // per guard, the time of its next shot and heal; rolled on the first step
  };
}

function rollTimers({ rng, group }) {
  return group.guards.map(({ kind }) => {
    const { rate, heal } = GUARDS[kind];
    const shot = RULES.guardFirst + next(rng) * (rate - RULES.guardFirst);
    return { shot, heal: heal ? heal.every : null };
  });
}

/** Moves the clock on, while recoil wears off. */
function passTo(fight, t) {
  const { runner } = fight;
  runner.kick = Math.max(0, (runner.kick ?? 0) - RULES.recoil.recover * (t - fight.t));
  fight.t = t;
}

/** Passes dt seconds. Returns what happened, for the screen, and as `practice` what trained a mastery. */
export function stepFight(ctx, dt) {
  const { fight, group } = ctx;
  const events = [];
  if (fight.over) return events;
  if (!livingGuards(group.guards).length) {
    fight.over = 'won';
    return events;
  }
  fight.timers ??= rollTimers(ctx);
  const end = Math.min(fight.t + dt, RULES.limit);

  while (!fight.over) {
    const action = nextAction(fight, group);
    if (action.at > end) break;
    passTo(fight, action.at);
    if (action.type === 'runner') runnerActs(ctx, events);
    else if (action.type === 'heal') guardHeals(ctx, action.guard);
    else guardShoots(ctx, action.guard, events);
  }

  passTo(fight, end);
  if (!fight.over && end >= RULES.limit) {
    fight.over = 'won';
    fight.withdrew = true;
  }
  return events;
}

/** The earliest action due. On a tie the runner goes first, then guards in order. */
function nextAction({ runner, timers }, { guards }) {
  const action = { type: 'runner', at: runner.next, guard: null };
  for (let i = 0; i < guards.length; i++) {
    if (guards[i].hp <= 0) continue;
    for (const type of ['heal', 'shot']) {
      const at = timers[i][type];
      if (at !== null && at < action.at) Object.assign(action, { type, at, guard: i });
    }
  }
  return action;
}

// --- The runner ---

const canFire = (gun) => Boolean(gun) && (gun.loaded?.rounds ?? 0) >= GUNS[gun.id].use;

/** Seconds to reload a gun with these stats, from gunStats. `isEmpty`: it cannot fire. For a tube, seconds per shell. */
export function reloadTime(gun, stats, body, handling, isEmpty) {
  const slower = isEmpty && !gun.tube ? RULES.emptyReload : 1;
  return gun.reload * slower * stats.reload * (1 - handling.reload) * penalties(body, gun.perks.has('steady')).reload;
}

/** The same for one of the runner's guns as it is now. */
export function reloadTimeNow(inst, { stats, body, handling }) {
  const gun = gunStats(inst);
  return reloadTime(gun, stats, body, handling(gun), !canFire(inst));
}

/** The chance that a shot hits, with `kick` lost to recoil. */
export function aimOf(gun, stats, body, handling, kick) {
  const acc = gun.acc + stats.acc + handling.acc + penalties(body, gun.perks.has('steady')).acc - kick;
  return Math.min(RULES.acc.max, Math.max(RULES.acc.min, acc));
}

/**
 * Which gun to use now, and whether it has to be reloaded first. The primary comes first when it can fire. If it
 * ran dry, a loaded sidearm that is drawn faster than the primary is reloaded takes over until it is dry too.
 */
function chooseGun(ctx) {
  const { guns, rig, fight } = ctx;
  if (canFire(guns.primary)) return { slot: 'primary', reload: false };
  const canLoad = (slot) => Boolean(guns[slot]) && canReload(rig, guns[slot]);
  const isSidearmNext = () => fight.runner.active === 'sidearm' || !canLoad('primary')
    || RULES.switch < reloadTimeNow(guns.primary, ctx);
  if (canFire(guns.sidearm) && isSidearmNext()) return { slot: 'sidearm', reload: false };
  const slot = ['primary', 'sidearm'].find(canLoad);
  return slot ? { slot, reload: true } : { slot: 'fists', reload: false };
}

/** Whether a shotgun that ran dry should take another shell before firing. */
function wantsShell({ guns, rig, fight }) {
  const gun = guns[fight.runner.active];
  return Boolean(GUNS[gun.id].tube) && gun.loaded.rounds < RULES.minShells && canReload(rig, gun);
}

function runnerActs(ctx, events) {
  const { runner } = ctx.fight;
  if (runner.reloading) {
    finishReload(ctx, events);
    if (wantsShell(ctx)) return startReload(ctx, events);
  }

  const { slot, reload } = chooseGun(ctx);
  const drawn = runner.active;
  runner.active = slot;
  // The first gun is already in hand, and bare hands need no drawing.
  if (drawn && drawn !== slot && slot !== 'fists') {
    runner.target = null;
    runner.next += RULES.switch;
    events.push({ type: 'switch' });
  } else if (reload) {
    startReload(ctx, events);
  } else {
    shoot(ctx, events);
  }
}

function startReload(ctx, events) {
  const { runner } = ctx.fight;
  runner.reloading = true;
  runner.next += reloadTimeNow(ctx.guns[runner.active], ctx);
  events.push({ type: 'reload' });
}

function finishReload({ fight: { runner }, guns, rig }, events) {
  const gun = guns[runner.active];
  const { type, tube, reload } = GUNS[gun.id];
  runner.reloading = false;
  if (tube) loadShell(rig, gun);
  else swapMag(rig, gun);
  events.push({ type: 'practice', id: type, points: reload });
}

const livingGuards = (guards) => guards.flatMap(({ hp }, i) => (hp > 0 ? [i] : []));

/** Medics first, then marksmen, then the guard with the least HP. */
function pickTarget(guards, living) {
  return living.find((i) => guards[i].kind === 'medic')
    ?? living.find((i) => guards[i].kind === 'marksman')
    ?? living.reduce((a, b) => (guards[b].hp < guards[a].hp ? b : a));
}

function aimAt(fight, target) {
  if (fight.runner.target === target) return;
  fight.runner.target = target;
  fight.runner.since = fight.t;
}

/** The damage multiplier for a whole trigger pull. */
function pullMultiplier(fight, gun, guardCount) {
  let mult = 1;
  if (!fight.opened) mult *= (gun.opening ?? 1) + (gun.perks.has('opening') ? PERK.opening - 1 : 0);
  if (gun.perks.has('crowd') && guardCount >= PERK.crowd.guards) mult *= PERK.crowd.mult;
  if (gun.ramp) mult *= 1 + (gun.ramp.to - 1) * Math.min(1, (fight.t - fight.runner.since) / gun.ramp.over);
  return mult;
}

/** One pull of the trigger, or one punch. */
function shoot(ctx, events) {
  const { fight, group: { guards }, guns, body, stats, rng } = ctx;
  const { runner } = fight;
  const inst = guns[runner.active];
  const gun = inst ? gunStats(inst) : FISTS;
  const handling = ctx.handling(gun);
  const acc = aimOf(gun, stats, body, handling, runner.kick);

  const living = livingGuards(guards);
  const target = pickTarget(guards, living);
  aimAt(fight, target);
  const mult = pullMultiplier(fight, gun, living.length);
  fight.opened = true;

  let isHit = false;
  // The rest of a burst is held back once its target is down.
  for (let n = 0; n < gun.burst && guards[target].hp > 0; n++) {
    if (inst) {
      if (!canFire(inst)) break;
      if (!gun.perks.has('saver') || !chance(rng, PERK.saver)) {
        inst.loaded.rounds -= gun.use;
        if (inst.kit) fight.kitFired = (fight.kitFired ?? 0) + gun.use; // finishRun has to know
      }
    }
    for (const i of gun.pierce ? living : [target]) isHit = shootGuard(ctx, gun, i, acc, mult, events) || isHit;
  }

  runner.kick = Math.min(RULES.recoil.max, runner.kick + gun.recoil * (1 - handling.recoil));
  runner.next += gun.rate;
  // By the seconds of every gun of its kind, so that a bonus or perk changes nothing.
  if (inst && isHit) events.push({ type: 'practice', id: gun.type, points: GUNS[inst.id].rate });
  if (guards.every(({ hp }) => hp <= 0)) fight.over = 'won';
}

/** One round at one guard, and whether it hit. All pellets of a shell count as one shot. */
function shootGuard({ fight, group, rng }, gun, index, acc, mult, events) {
  const guard = group.guards[index];
  const { hp: fullHp, arm } = GUARDS[guard.kind];
  const shot = { type: 'shot', from: 'runner', to: index, hit: false, crit: false, dmg: 0 };
  for (let n = 0; n < gun.pellets && guard.hp > 0; n++) {
    if (!chance(rng, acc)) continue;
    let dmg = gun.dmg * mult * (1 - Math.max(0, arm - gun.ap));
    if (gun.perks.has('finisher') && guard.hp < fullHp * PERK.finisher.below) dmg *= PERK.finisher.mult;
    if (chance(rng, gun.crit)) {
      dmg *= RULES.crit;
      shot.crit = true;
    }
    shot.hit = true;
    shot.dmg += dmg;
    guard.hp = Math.max(0, guard.hp - dmg);
  }
  events.push(shot);
  if (guard.hp <= 0) {
    fight.downed.push(guard.kind);
    events.push({ type: 'down', guard: index });
  }
  return shot.hit;
}

// --- The guards ---

function guardShoots({ fight, group, rng, body, stats }, index, events) {
  const guard = GUARDS[group.guards[index].kind];
  fight.timers[index].shot += guard.rate;
  const shot = { type: 'shot', from: index, to: 'runner', hit: chance(rng, guard.acc), crit: false, dmg: 0 };
  events.push(shot);
  if (!shot.hit) return;
  const { part, dealt, injuries } = hit(body, rng, guard.dmg, guard, stats);
  if (dealt <= 0) return; // stopped by armor
  shot.dmg = dealt;
  events.push({ type: 'hurt', part, injuries });
  if (deathCause(body)) fight.over = 'lost';
}

/** Heals the other living guard with the smallest share of its HP left. */
function guardHeals({ fight, group: { guards } }, index) {
  const { heal } = GUARDS[guards[index].kind];
  fight.timers[index].heal += heal.every;
  const share = ({ kind, hp }) => hp / GUARDS[kind].hp;
  const hurt = guards.filter((guard, i) => i !== index && guard.hp > 0 && share(guard) < 1);
  if (!hurt.length) return;
  const patient = hurt.reduce((a, b) => (share(b) < share(a) ? b : a));
  patient.hp = Math.min(GUARDS[patient.kind].hp, patient.hp + heal.hp);
}
