// One fight, tick by tick. The fight is plain JSON, so it can be saved at any moment.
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

/** `guards` is shared with the group, so damage shows up there too. The caller marks the group done. */
export function startFight(group) {
  return {
    group: group.id,
    guards: group.guards,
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

/** Shares the guards with their group again after both were loaded from a save. */
export function resumeFight(fight, group) {
  fight.guards = group.guards;
}

function rollTimers(ctx) {
  return ctx.fight.guards.map(({ kind }) => {
    const { rate, heal } = GUARDS[kind];
    const shot = RULES.guardFirst + next(ctx.rng) * (rate - RULES.guardFirst);
    return { shot, heal: heal ? heal.every : null };
  });
}

/** Passes dt seconds. Returns what happened, for the screen. */
export function stepFight(ctx, dt) {
  const { fight } = ctx;
  const events = [];
  if (fight.over) return events;
  fight.timers ??= rollTimers(ctx);
  const end = Math.min(fight.t + dt, RULES.limit);

  while (!fight.over) {
    const action = nextAction(fight);
    if (action.at > end) break;
    fight.t = action.at;
    if (action.type === 'runner') runnerActs(ctx, events);
    else if (action.type === 'heal') guardHeals(fight, action.guard);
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
function nextAction({ runner, guards, timers }) {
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

/** Which gun to use now, and whether it has to be reloaded first. */
function chooseGun({ guns, rig }) {
  const slots = ['primary', 'sidearm'];
  const ready = slots.find((slot) => canFire(guns[slot]));
  if (ready) return { slot: ready, reload: false };
  const loadable = slots.find((slot) => guns[slot] && canReload(rig, guns[slot]));
  return loadable ? { slot: loadable, reload: true } : { slot: 'fists', reload: false };
}

/** Whether a shotgun should take another shell before firing. Loading only starts when no other gun can fire. */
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

const livingGuards = ({ guards }) => guards.flatMap(({ hp }, i) => (hp > 0 ? [i] : []));

/** Medics first, then marksmen, then the guard with the least HP. */
function pickTarget({ guards }, living) {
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
  const { fight, guns, body, stats, rng } = ctx;
  const inst = guns[fight.runner.active];
  const gun = inst ? gunStats(inst) : FISTS;
  const { min, max } = RULES.acc;
  const acc = Math.min(max, Math.max(min, gun.acc + stats.acc + penalties(body, gun.perks.has('steady')).acc));

  const living = livingGuards(fight);
  const target = pickTarget(fight, living);
  aimAt(fight, target);
  const mult = pullMultiplier(fight, gun, living.length);
  fight.opened = true;

  // The rest of a burst is held back once its target is down.
  for (let n = 0; n < gun.burst && fight.guards[target].hp > 0; n++) {
    if (inst) {
      if (!canFire(inst)) break;
      if (!gun.perks.has('saver') || !chance(rng, PERK.saver)) inst.loaded.rounds -= gun.use;
    }
    for (const i of gun.pierce ? living : [target]) shootGuard(ctx, gun, i, acc, mult, events);
  }

  fight.runner.next += gun.rate;
  if (fight.guards.every(({ hp }) => hp <= 0)) fight.over = 'won';
}

/** One round at one guard. All pellets of a shell count as one shot. */
function shootGuard({ fight, rng }, gun, index, acc, mult, events) {
  const guard = fight.guards[index];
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

function guardShoots({ fight, rng, body, stats }, index, events) {
  const guard = GUARDS[fight.guards[index].kind];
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
function guardHeals({ guards, timers }, index) {
  const { heal } = GUARDS[guards[index].kind];
  timers[index].heal += heal.every;
  const share = ({ kind, hp }) => hp / GUARDS[kind].hp;
  const hurt = guards.filter((guard, i) => i !== index && guard.hp > 0 && share(guard) < 1);
  if (!hurt.length) return;
  const patient = hurt.reduce((a, b) => (share(b) < share(a) ? b : a));
  patient.hp = Math.min(GUARDS[patient.kind].hp, patient.hp + heal.hp);
}
