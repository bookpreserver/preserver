// One fight, tick by tick. The fight is plain JSON, so it can be saved at any moment.
// Guard HP lives only in the group: ctx is { rng, fight, group, body, guns, rig, stats }.
// Each actor has the time of its next action, and actions happen in that order.

import B from '../data/balance.js';
import { GUNS } from '../data/guns.js';
import { GUARDS } from '../data/guards.js';
import { chance, next } from './rng.js';
import { gunStats } from './equipment.js';
import { canReload, loadShell, swapMag } from './rig.js';
import { deathCause, hit, penalties } from './body.js';

const { fight: RULES, perk: PERK } = B;
const FISTS = { ...RULES.fists, ap: 0, crit: 0, pellets: 1, burst: 1, use: 0, perks: new Set() };

/** The fight's own state. The caller marks the group done when it is over. */
export function startFight(group) {
  return {
    group: group.id, // so the caller can find the group after a save
    t: 0,
    over: null,
    withdrew: false, // the guards gave up at the time limit
    downed: [], // kinds killed
    opened: false, // the first trigger pull is spent
    // active: 'primary', 'sidearm' or 'fists'. target: a guard's index, aimed at since `since`.
    runner: { next: RULES.firstShot, active: null, reloading: false, target: null, since: 0 },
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

/** Passes dt seconds. Returns what happened, for the screen. */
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
    fight.t = action.at;
    if (action.type === 'runner') runnerActs(ctx, events);
    else if (action.type === 'heal') guardHeals(ctx, action.guard);
    else guardShoots(ctx, action.guard, events);
  }

  fight.t = end;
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

/**
 * Which gun to use now, and whether it has to be reloaded first. The primary comes first when it
 * can fire. Otherwise the active gun is kept until it can neither fire nor reload.
 */
function chooseGun({ guns, rig, fight }) {
  if (canFire(guns.primary)) return { slot: 'primary', reload: false };
  const slot = [fight.runner.active, 'primary', 'sidearm']
    .find((name) => canFire(guns[name]) || (guns[name] && canReload(rig, guns[name])));
  return slot ? { slot, reload: !canFire(guns[slot]) } : { slot: 'fists', reload: false };
}

/** Whether a shotgun that ran dry should take another shell before firing. */
function wantsShell({ guns, rig, fight }) {
  const gun = guns[fight.runner.active];
  return Boolean(GUNS[gun.id].tube) && gun.loaded.rounds < RULES.minShells && canReload(rig, gun);
}

function runnerActs(ctx, events) {
  const { runner } = ctx.fight;
  if (runner.reloading) {
    finishReload(ctx);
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

function startReload({ fight: { runner }, guns, body, stats }, events) {
  const gun = gunStats(guns[runner.active]);
  runner.reloading = true;
  runner.next += gun.reload * stats.reload * penalties(body, gun.perks.has('steady')).reload;
  events.push({ type: 'reload' });
}

function finishReload({ fight: { runner }, guns, rig }) {
  const gun = guns[runner.active];
  runner.reloading = false;
  if (GUNS[gun.id].tube) loadShell(rig, gun);
  else swapMag(rig, gun);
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
  const inst = guns[fight.runner.active];
  const gun = inst ? gunStats(inst) : FISTS;
  const { min, max } = RULES.acc;
  const acc = Math.min(max, Math.max(min, gun.acc + stats.acc + penalties(body, gun.perks.has('steady')).acc));

  const living = livingGuards(guards);
  const target = pickTarget(guards, living);
  aimAt(fight, target);
  const mult = pullMultiplier(fight, gun, living.length);
  fight.opened = true;

  // The rest of a burst is held back once its target is down.
  for (let n = 0; n < gun.burst && guards[target].hp > 0; n++) {
    if (inst) {
      if (!canFire(inst)) break;
      if (!gun.perks.has('saver') || !chance(rng, PERK.saver)) {
        inst.loaded.rounds -= gun.use;
        if (inst.kit) fight.kitFired = (fight.kitFired ?? 0) + gun.use; // finishRun has to know
      }
    }
    for (const i of gun.pierce ? living : [target]) shootGuard(ctx, gun, i, acc, mult, events);
  }

  fight.runner.next += gun.rate;
  if (guards.every(({ hp }) => hp <= 0)) fight.over = 'won';
}

/** One round at one guard. All pellets of a shell count as one shot. */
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
