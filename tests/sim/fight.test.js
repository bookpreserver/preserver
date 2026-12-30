import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startFight, stepFight } from '../../src/sim/fight.js';
import { reloadTime } from '../../src/sim/firepower.js';
import { newBody } from '../../src/sim/body.js';
import { gunStats, runnerStats } from '../../src/sim/equipment.js';
import { place } from '../../src/sim/grid.js';
import { countRounds } from '../../src/sim/rig.js';
import { handlingOf, newSkills } from '../../src/sim/skills.js';
import { GUNS } from '../../src/data/guns.js';
import { GUARDS } from '../../src/data/guards.js';
import B from '../../src/data/balance.js';
import { CURVE, MASTERIES } from '../../src/data/skills.js';

const DT = 0.1;
const UNTOUCHABLE = { ...runnerStats({}), block: Object.fromEntries(Object.keys(newBody().parts).map((part) => [part, 9])) };
const TANK = 1e9; // guard HP that outlasts any fight

const mags = (id, ...rounds) => ({ id, n: rounds.length, rounds });
const shells = (n) => ({ id: 'r_shell', n });
const gunOf = (id, rounds, perks = [], size = GUNS[id].tube ?? 30) => (
  { uid: 1, id, rarity: 0, perks, bonus: null, kit: false, loaded: rounds === null ? null : { size, rounds } }
);
const guard = (kind, hp = GUARDS[kind].hp) => ({ kind, hp });
const groupOf = (...guards) => ({ id: 7, area: 0, x: 0, y: 0, guards, done: false });

function rigWith(stacks) {
  const rig = { w: 6, h: 6, stacks: [], held: [] };
  for (const stack of stacks) assert.ok(place(rig, stack));
  return rig;
}

/** How well someone handles guns who has these masteries at a level, and nothing else. */
function trainedTo(level, ...types) {
  const trained = newSkills();
  for (const type of types) trained.masteries[type] = MASTERIES[type].first * level ** CURVE + 1e-6;
  return handlingOf(trained);
}
const masterOf = (...types) => trainedTo(20, ...types);

/** A fight with an unhurt and untrained runner nobody can hurt, unless told otherwise. */
function setUp({ guards, primary = null, sidearm = null, stacks = [], seed = 1, body = newBody(), stats = UNTOUCHABLE, handling = masterOf() }) {
  const group = groupOf(...guards);
  return {
    group,
    ctx: { rng: { rng: seed }, fight: startFight(group), group, body, guns: { primary, sidearm }, rig: rigWith(stacks), stats, handling },
  };
}

/** Steps until the fight is over or `until` holds. Every event gets the time of its step. */
function play(ctx, until = () => false, dt = DT) {
  const events = [];
  while (!ctx.fight.over && !until(events)) {
    for (const event of stepFight(ctx, dt)) events.push({ ...event, t: ctx.fight.t });
  }
  return events;
}

const byRunner = (events) => events.filter((event) => event.type === 'shot' && event.from === 'runner');
/** What the runner did, in order: 'shot', 'reload' or 'switch'. */
const runnerActions = (events) => (
  events.filter(({ type, from }) => from === 'runner' || ['reload', 'switch'].includes(type)).map(({ type }) => type)
);
/** Fires everything there is, and returns the shots before the first punch. */
const fireAll = (ctx) => byRunner(play(ctx, () => ctx.fight.runner.active === 'fists')).slice(0, -1);
const ofType = (events, type) => events.filter((event) => event.type === type);
const near = (actual, expected, slack = 1e-9, message = undefined) => (
  assert.ok(Math.abs(actual - expected) <= slack, `${message ?? ''} ${actual} is not ${expected}`)
);
const armored = (kind, dmg, ap = 0) => dmg * (1 - Math.max(0, GUARDS[kind].arm - ap));

/** Checks the first hit that is not a crit, over as many seeds as it takes to see one. */
function firstShotDamage(options) {
  for (let seed = 1; seed < 100; seed++) {
    const { ctx } = setUp({ ...options(), seed });
    const [shot] = byRunner(play(ctx, (events) => byRunner(events).length));
    if (shot.hit && !shot.crit) return shot.dmg;
  }
  return assert.fail('never hit');
}

test('every shot uses a round', () => {
  const spare = { pistol: 'm_pistol', light: 'm_light', heavy: 'm_heavy', cell: 'cell' };
  const totalRounds = (ctx, gun) => countRounds(ctx.rig, [gun])[GUNS[gun.id].ammo];
  for (const id of Object.keys(GUNS)) {
    const { slot, ammo, use, pierce } = GUNS[id];
    for (let seed = 1; seed <= 5; seed++) {
      const gun = gunOf(id, 5);
      const stacks = [ammo === 'shell' ? shells(7) : mags(spare[ammo], 10, 7)];
      const guards = [guard('riot', TANK), guard('riot', TANK), guard('riot', TANK)];
      const { ctx } = setUp({ guards, [slot]: gun, stacks, seed });
      const before = totalRounds(ctx, gun);
      // The railgun reports one shot per guard for each pull of the trigger.
      const fired = fireAll(ctx).length / (pierce ? guards.length : 1);
      assert.equal(fired * use, before - totalRounds(ctx, gun), id);
      assert.ok(totalRounds(ctx, gun) <= (use - 1) * 3, `${id} left usable rounds`);
    }
  }
});

test('saver sometimes uses no ammo', () => {
  let shots = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const { ctx } = setUp({ guards: [guard('riot', TANK)], primary: gunOf('arifle', 30, ['saver']), seed });
    shots += fireAll(ctx).length;
  }
  near(shots / 100, 30 / 0.8, 1.5);
});

test('a burst fires what is left', () => {
  const { ctx } = setUp({ guards: [guard('riot', TANK)], primary: gunOf('burst', 5) });
  const shots = fireAll(ctx);
  assert.deepEqual(shots.map(({ t }) => t === shots[0].t), [true, true, true, false, false]);
});

/**
 * A fight whose first shot has just emptied the rifle, with a spare magazine for it, a pistol with these rounds, and one
 * guard with this much health left.
 */
function dryRifle({ hp, rounds = 9, seed = 1, spares = [mags('m_light', 30, 30)], ...more }) {
  const { ctx, group } = setUp({
    guards: [guard('drone', TANK)], primary: gunOf('arifle', 1), sidearm: gunOf('pistol', rounds), stacks: spares, seed, ...more,
  });
  play(ctx, (seen) => byRunner(seen).length, 0.01);
  group.guards[0].hp = hp;
  return ctx;
}

const PISTOL_PULL = GUNS.pistol.dmg * GUNS.pistol.acc * (1 + GUNS.pistol.crit); // what a shot does on average
/** The most health that the pistol takes on average before this many seconds are up. The first shot takes no time. */
const pistolTakes = (seconds) => (1 + seconds / GUNS.pistol.rate) * PISTOL_PULL;

test('a dry rifle is dropped for a loaded pistol when a guard is nearly beaten, then reloaded', () => {
  const orders = new Set();
  for (let seed = 1; seed <= 400; seed++) {
    const ctx = dryRifle({ hp: 2 * PISTOL_PULL - 1, rounds: 3, seed });
    const events = play(ctx, (seen) => byRunner(seen).length === 4, 0.01);
    orders.add(runnerActions(events).join(' '));
    assert.equal(runnerActions(events)[0], 'switch');
    if (!orders.has('switch shot shot switch reload shot shot')) continue;
    // Two misses left one round, which is not enough for what two do on average.
    assert.deepEqual([ctx.fight.runner.active, ctx.guns.sidearm.loaded.rounds], ['primary', 1]);
    const { arifle, pistol } = GUNS;
    const waits = [arifle.rate, 0.35, pistol.rate, pistol.rate, 0.35, arifle.reload * 1.25, arifle.rate];
    const times = waits.map((_, n) => B.fight.firstShot + waits.slice(0, n + 1).reduce((a, b) => a + b, 0));
    events.filter(({ type, from }) => from === 'runner' || ['reload', 'switch'].includes(type)).forEach(({ t }, n) => near(t, times[n], 0.011, `action ${n}`));
    return;
  }
  assert.fail([...orders].join(', '));
});

test('against a fresh group a dry rifle is reloaded, however full the pistol is', () => {
  const { ctx } = setUp({
    guards: [guard('enforcer'), guard('riot')], primary: gunOf('arifle', 1), sidearm: gunOf('pistol', 99), stacks: [mags('m_light', 30)],
  });
  assert.deepEqual(runnerActions(play(ctx, (seen) => byRunner(seen).length === 3)), ['shot', 'reload', 'shot', 'shot']);
});

test('the pistol is drawn if, with the draw, it should finish the guards sooner than the reload, with what is in it', () => {
  const first = (options) => runnerActions(play(dryRifle(options), (seen) => runnerActions(seen).length, 0.01))[0];
  const { reload } = GUNS.arifle;
  const most = (seconds) => pistolTakes(seconds - B.fight.switch);
  assert.deepEqual([0.99, 1.01].map((share) => first({ hp: most(reload * 1.25) * share })), ['switch', 'reload']);
  const slow = { ...UNTOUCHABLE, reload: 2 };
  assert.deepEqual([0.99, 1.01].map((share) => first({ hp: most(reload * 2.5) * share, stats: slow })), ['switch', 'reload']);
  assert.deepEqual([2, 1].map((rounds) => first({ hp: 2 * PISTOL_PULL * 0.99, rounds })), ['switch', 'reload']);
  assert.equal(first({ hp: TANK, spares: [] }), 'switch', 'nothing to reload the rifle with');
  // One round never finishes two guards, however weak they are. Those already down do not count.
  const weak = (rounds, ...more) => {
    const ctx = dryRifle({ hp: 5, rounds });
    ctx.group.guards.push(...more);
    ctx.fight.timers.push(...more.map(() => ({ shot: 999, heal: null })));
    return runnerActions(play(ctx, (seen) => runnerActions(seen).length, 0.01))[0];
  };
  assert.deepEqual([weak(1), weak(1, guard('drone', 5)), weak(2, guard('drone', 5)), weak(1, guard('drone', 0))], ['switch', 'reload', 'switch', 'switch']);
  // Each needs a shot, and the first is fired as soon as the pistol is out: three are done before the reload, five are not.
  const drones = (n) => Array.from({ length: n }, () => guard('drone', 5));
  assert.deepEqual([weak(9, ...drones(2)), weak(9, ...drones(4))], ['switch', 'reload']);
  assert.equal(weak(9, ...drones(1), guard('drone', 0)), 'switch');
  assert.deepEqual([1, 2].map((seed) => first({ hp: 30, seed })), ['switch', 'switch'], 'no dice');
});

test('a pump shotgun counts the shells it needs before it fires again, or those that are left', () => {
  const first = (hp, left = 9) => {
    const { ctx, group } = setUp({ guards: [guard('drone', TANK)], primary: gunOf('pump', 1), sidearm: gunOf('pistol', 9), stacks: [shells(left)] });
    play(ctx, (seen) => byRunner(seen).length, 0.01);
    group.guards[0].hp = hp;
    return runnerActions(play(ctx, (seen) => runnerActions(seen).length, 0.01))[0];
  };
  const most = (shellsNeeded) => pistolTakes(GUNS.pump.reload * shellsNeeded - B.fight.switch);
  const { minShells } = B.fight;
  assert.deepEqual([first(most(minShells) * 0.99), first(most(minShells) * 1.01)], ['switch', 'reload']);
  assert.equal(first(most(minShells) * 0.99, 1), 'reload', 'the only shell is in sooner');
});

test('the runner never draws one gun only to put it away again', () => {
  let switches = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const { ctx } = setUp({
      guards: [guard('enforcer'), guard('medic'), guard('riot')], seed, primary: gunOf(['arifle', 'pump', 'smg'][seed % 3], 5),
      sidearm: gunOf(seed % 2 ? 'pistol' : 'mpistol', 12), stacks: [mags('m_light', 30, 30, 30), mags('m_pistol', 18, 18, 9), shells(20)],
      stats: seed % 4 ? UNTOUCHABLE : runnerStats({}),
    });
    const order = runnerActions(play(ctx)).join(' ');
    assert.doesNotMatch(order, /switch switch/, `seed ${seed}`);
    switches += order.split('switch').length - 1;
  }
  assert.ok(switches > 100, `only ${switches}`);
});

test('the runner switches to a sidearm that first needs a reload', () => {
  const { ctx } = setUp({
    guards: [guard('riot', TANK)], primary: gunOf('arifle', 1), sidearm: gunOf('pistol', 0), stacks: [mags('m_pistol', 1)],
  });
  const events = play(ctx, (seen) => byRunner(seen).length === 2);
  assert.deepEqual(runnerActions(events), ['shot', 'switch', 'reload', 'shot']);
  assert.equal(ctx.fight.runner.active, 'sidearm');
});

test('with the sidearm out, the same question decides whether to go on with it', () => {
  const { reload } = GUNS.arifle;
  // The way back takes a draw too.
  const most = pistolTakes(B.fight.switch + reload * 1.25);
  const next = (hp) => {
    const { ctx, group } = setUp({ guards: [guard('drone', TANK)], primary: gunOf('arifle', 0), sidearm: gunOf('pistol', 99) });
    play(ctx, (seen) => byRunner(seen).length);
    assert.equal(ctx.fight.runner.active, 'sidearm');
    assert.ok(place(ctx.rig, mags('m_light', 30)));
    group.guards[0].hp = hp;
    return runnerActions(play(ctx, (seen) => byRunner(seen).length)).join(' ');
  };
  assert.deepEqual([next(most * 0.99), next(most * 1.01)], ['shot', 'switch reload shot']);
});

test('a shotgun loads its shells before the runner turns to a loaded sidearm', () => {
  const { ctx } = setUp({
    guards: [guard('riot', TANK)], primary: gunOf('pump', 0), sidearm: gunOf('pistol', 1), stacks: [shells(3)],
  });
  const events = play(ctx, () => ctx.fight.runner.active === 'fists');
  assert.deepEqual(runnerActions(events), [
    'reload', 'reload', 'shot', 'shot', 'reload', 'shot', 'switch', 'shot', 'shot',
  ]);
});

test('no guns, no magazine or too few rounds for one shot all mean fists', () => {
  const cases = [
    {},
    { primary: gunOf('arifle', null) },
    { primary: gunOf('rail', 1), stacks: [mags('cell', 1, 1)] },
  ];
  for (const guns of cases) {
    const { ctx } = setUp({ guards: [guard('riot', TANK)], ...guns });
    const events = play(ctx, (seen) => byRunner(seen).some(({ hit }) => hit));
    assert.equal(ctx.fight.runner.active, 'fists');
    assert.equal(ofType(events, 'reload').length, 0);
    near(byRunner(events).at(-1).dmg, armored('riot', 4));
  }
});

test('reloading is slowed by gear and hurt arms', () => {
  const body = newBody();
  body.parts.armL.zero = true;
  body.parts.armL.hp = 0;
  const { ctx } = setUp({
    guards: [guard('riot', TANK)], primary: gunOf('arifle', 0), stacks: [mags('m_light', 9)],
    body, stats: { ...UNTOUCHABLE, reload: 1.2 },
  });
  const events = play(ctx, (seen) => byRunner(seen).length, 0.01);
  near(byRunner(events)[0].t - ofType(events, 'reload')[0].t, (GUNS.arifle.reload * 1.25 * 1.2) / 0.75, 0.011);
});

test('shotgun loads shells one at a time and can fire part-loaded', () => {
  const pump = gunOf('pump', 0);
  const { ctx } = setUp({ guards: [guard('riot', TANK)], primary: pump, stacks: [shells(5)] });
  const order = runnerActions(play(ctx, () => ctx.fight.runner.active === 'fists'));
  assert.deepEqual(order, [
    'reload', 'reload', 'shot', 'shot', // two at a time
    'reload', 'reload', 'shot', 'shot',
    'reload', 'shot', // the last shell
    'shot', // a punch
  ]);
  assert.equal(pump.loaded.rounds, 0);
  assert.equal(ctx.rig.stacks.length, 0);

  const partLoaded = setUp({ guards: [guard('riot', TANK)], primary: gunOf('pump', 1), stacks: [shells(5)] });
  assert.equal(runnerActions(play(partLoaded.ctx, (seen) => runnerActions(seen).length))[0], 'shot');
});

test('each pellet rolls to hit', () => {
  const blasts = new Set();
  const { ctx } = setUp({ guards: [guard('drone', TANK)], primary: gunOf('pump', 100, [], 100) });
  // The first 60 blasts from one very long tube.
  for (const { dmg, crit } of byRunner(play(ctx, (seen) => byRunner(seen).length === 60))) {
    if (!crit) blasts.add(dmg);
    near(dmg % 7, 0);
    assert.ok(dmg <= 7 * 8 * 2);
  }
  assert.ok(blasts.size >= 4, 'blasts vary by pellet');
});

test('targets medic, then marksman, then lowest HP', () => {
  const guards = [guard('riot'), guard('enforcer', 30), guard('marksman'), guard('enforcer', 20), guard('medic')];
  const { ctx } = setUp({ guards, primary: gunOf('lrifle', 900) });
  const events = play(ctx);
  assert.deepEqual(ofType(events, 'down').map((event) => event.guard), [4, 2, 3, 1, 0]);
  assert.deepEqual(ctx.fight.downed, ['medic', 'marksman', 'enforcer', 'enforcer', 'riot']);
  assert.equal(ctx.fight.over, 'won');
  assert.equal(ctx.fight.withdrew, false);
});

test('railgun damages every guard; others only one', () => {
  for (const id of Object.keys(GUNS)) {
    const guards = [guard('riot', 5e5), guard('riot', 5e5), guard('riot', 0), guard('riot', 5e5)];
    const { group, ctx } = setUp({ guards, [GUNS[id].slot]: gunOf(id, 60) });
    const events = byRunner(play(ctx, () => ctx.fight.t > 12));
    const hurt = group.guards.flatMap(({ hp }, i) => (hp > 0 && hp < 5e5 ? [i] : []));
    assert.deepEqual(hurt, id === 'rail' ? [0, 1, 3] : [0], id);
    if (id !== 'rail') continue;
    const first = events.filter(({ t }) => t === events[0].t);
    assert.deepEqual(first.map(({ to }) => to), [0, 1, 3]);
  }
});

test('beam ramps on one target and resets on a new one', () => {
  const { ctx } = setUp({ guards: [guard('drone', 400), guard('drone', TANK)], primary: gunOf('beam', 900) });
  const shots = byRunner(play(ctx, () => ctx.fight.t > 30));
  let onTarget = 0; // seconds; the beam fires every half second
  const checked = { 0: 0, 1: 0 };
  shots.forEach(({ to, hit, crit, dmg }, i) => {
    onTarget = to === shots[i - 1]?.to ? onTarget + 0.5 : 0;
    if (!hit) return;
    const ramp = 1 + 1.5 * Math.min(1, onTarget / 3);
    near(dmg, GUNS.beam.dmg * ramp * (crit ? 2 : 1), 1e-6);
    checked[to] += 1;
  });
  assert.ok(checked[0] > 5 && checked[1] > 5);
});

test('the runner goes back to the primary once it can fire, and its beam starts over', () => {
  const { ctx } = setUp({ guards: [guard('drone', TANK)], primary: gunOf('beam', 1), sidearm: gunOf('pistol', 99) });
  play(ctx, () => ctx.fight.t > 4);
  assert.equal(ctx.fight.runner.active, 'sidearm');
  ctx.guns.primary.loaded.rounds = 9;
  const events = play(ctx, (seen) => byRunner(seen).some(({ hit }) => hit) && ctx.fight.runner.active === 'primary');
  assert.equal(ofType(events, 'switch').length, 1);
  const shot = byRunner(events).at(-1);
  near(shot.dmg, GUNS.beam.dmg * (shot.crit ? 2 : 1));
});

test('opening, finisher and crowd perks change damage as described', () => {
  const damage = (id, perks, guards) => firstShotDamage(() => (
    { guards: guards ?? [guard('drone', TANK)], [GUNS[id].slot]: gunOf(id, 9, perks) }
  ));
  const rifle = GUNS.arifle.dmg;
  const sniper = GUNS.sniper.dmg;
  near(damage('arifle', []), rifle);
  near(damage('arifle', ['opening']), rifle * 2);
  near(damage('sniper', []), sniper * 2);
  near(damage('sniper', ['opening']), sniper * 3);

  const weak = GUARDS.drone.hp * 0.35;
  const drones = (n, hp = GUARDS.drone.hp) => Array.from({ length: n }, () => guard('drone', hp));
  near(damage('arifle', ['finisher'], drones(1, weak - 0.1)), rifle * 1.4);
  near(damage('arifle', ['finisher'], drones(1, weak)), rifle);
  near(damage('arifle', ['crowd'], drones(3)), rifle * 1.25);
  near(damage('arifle', ['crowd'], drones(2)), rifle);
  near(damage('arifle', ['crowd'], [...drones(2), guard('drone', 0)]), rifle); // the fallen don't count
  near(damage('arifle', ['crowd', 'finisher', 'opening'], drones(3, 1)), rifle * 1.25 * 1.4 * 2);
});

test('the opening shot is the first trigger pull only', () => {
  const { dmg: full } = GUNS.burst;
  const { ctx } = setUp({ guards: [guard('drone', TANK)], primary: gunOf('burst', 900, ['opening']) });
  const shots = byRunner(play(ctx, (seen) => byRunner(seen).length === 30));
  assert.ok(shots.slice(3).every(({ crit, dmg }) => dmg <= full * (crit ? 2 : 1)));
  assert.ok(shots.slice(0, 3).filter(({ hit }) => hit).every(({ crit, dmg }) => dmg === full * (crit ? 4 : 2)));
  assert.ok(shots.slice(0, 3).some(({ hit }) => hit));
});

test('armor cuts damage, less what the gun pierces', () => {
  const damage = (id) => firstShotDamage(() => ({ guards: [guard('riot', TANK)], [GUNS[id].slot]: gunOf(id, 9) }));
  near(damage('pistol'), armored('riot', GUNS.pistol.dmg));
  near(damage('arifle'), armored('riot', GUNS.arifle.dmg, GUNS.arifle.ap));
  near(damage('lpistol'), GUNS.lpistol.dmg); // pierces it all
});

/** The share of pistol shots that hit, over 20 long fights. */
function hitRate({ perks = [], acc = 0, wound = () => {} }) {
  let shots = [];
  for (let seed = 1; seed <= 20; seed++) {
    const body = newBody();
    wound(body);
    const { ctx } = setUp({
      guards: [guard('drone', TANK)], sidearm: gunOf('pistol', 1e6, perks), body, stats: { ...UNTOUCHABLE, acc }, seed,
    });
    shots = shots.concat(byRunner(play(ctx)));
  }
  return shots.filter(({ hit }) => hit).length / shots.length;
}

test('steady removes pain and arm accuracy penalties', () => {
  const wound = (body) => { Object.assign(body.parts.armR, { hp: 0, zero: true }); };
  near(hitRate({}), 0.8, 0.015);
  near(hitRate({ wound }), 0.8 - 0.1 - 0.06, 0.015);
  near(hitRate({ wound, perks: ['steady'] }), 0.8, 0.015);
});

test('accuracy adds gear and stays between 15% and 98%', () => {
  near(hitRate({ acc: 0.1 }), 0.9, 0.015);
  near(hitRate({ acc: 5 }), 0.98, 0.01);
  near(hitRate({ acc: -5 }), 0.15, 0.015);
});

test('field medic heals the most hurt ally', () => {
  // Fists are too weak to hide a heal, and always go for the medic.
  const riot = GUARDS.riot.hp;
  const enforcer = GUARDS.enforcer.hp;
  const guards = [guard('riot', riot - 20), guard('enforcer', enforcer - 35), guard('medic', TANK), guard('enforcer', 0)];
  const { group, ctx } = setUp({ guards });
  const missing = () => [riot - group.guards[0].hp, enforcer - group.guards[1].hp, group.guards[3].hp];
  play(ctx, () => ctx.fight.t > 2.85);
  assert.deepEqual(missing(), [20, 35, 0]);
  play(ctx, () => ctx.fight.t > 3.05);
  assert.deepEqual(missing(), [20, 21, 0]);
  play(ctx, () => ctx.fight.t > 6.05);
  assert.deepEqual(missing(), [20, 7, 0]); // the enforcer had 86% left, the trooper 87.5%
  play(ctx, () => ctx.fight.t > 9.05);
  assert.deepEqual(missing(), [6, 7, 0]);
  play(ctx, () => ctx.fight.t > 30);
  assert.deepEqual(missing(), [0, 0, 0]);
});

test('a medic alone never heals itself', () => {
  const { group, ctx } = setUp({ guards: [guard('medic')] });
  let last = GUARDS.medic.hp;
  play(ctx, () => {
    assert.ok(group.guards[0].hp <= last);
    last = group.guards[0].hp;
    return false;
  });
  assert.ok(ctx.fight.t > GUARDS.medic.heal.every, 'it had a chance to heal');
});

test('guards start at a random moment and keep to their rate', () => {
  const firsts = [];
  for (let seed = 1; seed <= 200; seed++) {
    const { ctx } = setUp({ guards: [guard('marksman', TANK)], seed });
    const shots = play(ctx, (seen) => seen.filter(({ from }) => from === 0).length === 2, 0.01).filter(({ from }) => from === 0);
    firsts.push(shots[0].t);
    near(shots[1].t - shots[0].t, 3.2, 0.011);
  }
  assert.ok(Math.min(...firsts) >= 0.4 && Math.min(...firsts) < 0.6);
  assert.ok(Math.max(...firsts) <= 3.22 && Math.max(...firsts) > 3);
});

test('guards hurt the runner and can win', () => {
  const guards = Array.from({ length: 4 }, () => guard('marksman', TANK));
  const { ctx } = setUp({ guards, stats: runnerStats({}) });
  const events = play(ctx);
  assert.equal(ctx.fight.over, 'lost');
  assert.ok(ctx.body.parts.head.hp === 0 || ctx.body.parts.chest.hp === 0);
  const hits = events.filter(({ type, to, hit }) => type === 'shot' && to === 'runner' && hit);
  assert.ok(hits.every(({ dmg }) => dmg === GUARDS.marksman.dmg));
  const hurt = ofType(events, 'hurt');
  assert.equal(hurt.length, hits.length);
  assert.ok(hurt.every(({ part, injuries }) => ctx.body.parts[part] && Array.isArray(injuries)));
  assert.ok(hurt.some(({ injuries }) => injuries.length));
  assert.deepEqual(stepFight(ctx, DT), [], 'nothing happens after the end');
});

test('a hit stopped by armor hurts nobody', () => {
  const { ctx } = setUp({ guards: [guard('marksman', TANK)] });
  const events = play(ctx, () => ctx.fight.t > 30);
  const hits = events.filter(({ type, from, hit }) => type === 'shot' && from === 0 && hit);
  assert.ok(hits.length && hits.every(({ dmg }) => dmg === 0));
  assert.equal(ofType(events, 'hurt').length, 0);
  assert.deepEqual(ctx.body, newBody());
});

test('a fight always ends within 120 seconds', () => {
  const makeups = [
    { guards: () => [guard('riot'), guard('riot'), guard('riot')], stats: UNTOUCHABLE }, // fists
    { guards: () => [guard('riot'), guard('medic')], stats: UNTOUCHABLE },
    { guards: () => [guard('contractor'), guard('drone')], sidearm: () => gunOf('pistol', 18), stats: runnerStats({}) },
    { guards: () => [guard('riot', TANK)], stats: UNTOUCHABLE },
  ];
  for (let seed = 1; seed <= 500; seed++) {
    const { guards, sidearm, stats } = makeups[seed % makeups.length];
    const { group, ctx } = setUp({ guards: guards(), sidearm: sidearm?.(), stats, seed });
    for (let step = 0; step <= 1200 && !ctx.fight.over; step++) stepFight(ctx, DT);
    assert.ok(ctx.fight.over);
    assert.ok(ctx.fight.t <= 120);
    const alive = group.guards.filter(({ hp }) => hp > 0).length;
    assert.equal(ctx.fight.withdrew, ctx.fight.over === 'won' && alive > 0);
    assert.equal(ctx.fight.downed.length, group.guards.length - alive);
    if (ctx.fight.withdrew) assert.ok(ctx.fight.t === 120);
    if (group.guards[0].hp > 1e8) assert.ok(ctx.fight.withdrew);
  }
});

test('a fight saved and reloaded at any tick ends identically', () => {
  const SKILLED = masterOf('shotgun');
  const fresh = () => setUp({
    guards: [guard('riot'), guard('medic'), guard('marksman'), guard('enforcer')],
    primary: gunOf('pump', 3, ['saver', 'crowd']),
    sidearm: gunOf('pistol', 6),
    stacks: [shells(3), mags('m_pistol', 18, 4)],
    stats: { ...runnerStats({}), block: { ...UNTOUCHABLE.block, chest: 0.6, head: 0.9 } },
    seed: 11,
    handling: SKILLED,
  });
  const straight = fresh();
  const events = play(straight.ctx);
  const ticks = Math.round(straight.ctx.fight.t / DT);
  assert.ok(ticks > 60 && ofType(events, 'reload').length && ofType(events, 'switch').length, 'the fight covers enough');

  for (let tick = 0; tick <= ticks; tick++) {
    const before = fresh();
    const seen = [];
    for (let i = 0; i < tick; i++) seen.push(...stepFight(before.ctx, DT));
    const after = { ...JSON.parse(JSON.stringify(before.ctx)), handling: before.ctx.handling };
    while (!after.fight.over) seen.push(...stepFight(after, DT));
    assert.deepEqual(after, straight.ctx, `saved at tick ${tick}`);
    assert.deepEqual(seen, events.map(({ t, ...event }) => event));
  }
});

test('a fight with no living guards is won at once, without a shot', () => {
  for (const guards of [[], [guard('drone', 0), guard('medic', 0)]]) {
    const { ctx } = setUp({ guards, primary: gunOf('smg', 18) });
    assert.deepEqual(stepFight(ctx, DT), []);
    assert.equal(ctx.fight.over, 'won');
    assert.equal(ctx.guns.primary.loaded.rounds, 18);
  }
});

// --- Handling guns ---

const { recoil: RECOIL } = B.fight;

test('running dry makes the reload 25% longer, but not for a tube', () => {
  const seconds = (id, rounds, stacks, handling) => {
    const { ctx } = setUp({ guards: [guard('riot', TANK)], [GUNS[id].slot]: gunOf(id, rounds), stacks, handling });
    const events = play(ctx, (seen) => byRunner(seen).length, 0.01);
    return byRunner(events)[0].t - ofType(events, 'reload')[0].t;
  };
  near(seconds('arifle', 0, [mags('m_light', 9)]), GUNS.arifle.reload * 1.25, 0.011);
  // The railgun needs two charges for a shot, so with one left it is as good as dry.
  near(seconds('rail', 1, [mags('cell', 9)]), GUNS.rail.reload * 1.25, 0.011);
  near(seconds('pump', 0, [shells(1)]), GUNS.pump.reload, 0.011);

  const plain = gunStats(gunOf('arifle', 30));
  const none = masterOf()(plain);
  near(reloadTime(plain, UNTOUCHABLE, newBody(), none, true), reloadTime(plain, UNTOUCHABLE, newBody(), none, false) * 1.25);
  near(reloadTime(plain, UNTOUCHABLE, newBody(), none, false), GUNS.arifle.reload);
});

test('mastery helps its own type only: reloads and aim', () => {
  const rifles = masterOf('rifle');
  const time = (id) => {
    const gun = gunStats(gunOf(id, 9));
    return reloadTime(gun, UNTOUCHABLE, newBody(), rifles(gun), false);
  };
  near(time('arifle'), GUNS.arifle.reload * 0.8);
  near(time('burst'), GUNS.burst.reload * 0.8);
  near(time('smg'), GUNS.smg.reload);

  /** The share of single shots that hit. */
  const shooting = (id, handling) => {
    let hits = 0;
    for (let seed = 1; seed <= 4000; seed++) {
      const { ctx } = setUp({ guards: [guard('drone', TANK)], [GUNS[id].slot]: gunOf(id, 1), seed, handling });
      const [shot] = byRunner(stepFight(ctx, B.fight.firstShot));
      hits += shot.hit;
    }
    return hits / 4000;
  };
  near(shooting('arifle', masterOf()), GUNS.arifle.acc, 0.015);
  near(shooting('arifle', rifles), GUNS.arifle.acc + 0.05, 0.015);
  assert.equal(shooting('smg', rifles), shooting('smg', masterOf()));
});

test('over a whole magazine, mastery takes off a quarter of the aim lost at level 10 and half at level 20', () => {
  const FIGHTS = 2500;
  /** The aim lost on average, by how many shots miss that would hit without recoil. */
  const lost = (id, level) => {
    let [hits, shots] = [0, 0];
    for (let seed = 1; seed <= FIGHTS; seed++) {
      const { ctx } = setUp({
        guards: [guard('drone', TANK)], primary: gunOf(id, 60, [], 60), seed: seed * 7919, handling: trainedTo(level, GUNS[id].type),
      });
      const fired = byRunner(play(ctx, () => ctx.guns.primary.loaded.rounds === 0));
      hits += fired.filter(({ hit }) => hit).length;
      shots += fired.length;
    }
    return GUNS[id].acc + (0.05 * level) / 20 - hits / shots;
  };
  for (const id of ['lmg', 'arifle']) {
    const untrained = lost(id, 0);
    assert.ok(untrained > 0.05, `${id} loses ${untrained}`);
    near(lost(id, 10) / untrained, 0.75, 0.06, `${id} at level 10`);
    near(lost(id, 20) / untrained, 0.5, 0.06, `${id} at level 20`);
  }
});

test('a burst loses aim and a pause gives it back', () => {
  const rates = { first: [], late: [], after: [] };
  for (let seed = 1; seed <= 300; seed++) {
    const { ctx } = setUp({ guards: [guard('drone', TANK)], primary: gunOf('lmg', 60), stacks: [mags('m_light', 60)], seed });
    const shots = byRunner(play(ctx, (seen) => byRunner(seen).length >= 64)).map(({ hit }) => Number(hit));
    rates.first.push(...shots.slice(0, 3));
    rates.late.push(...shots.slice(40, 60));
    rates.after.push(...shots.slice(60, 63)); // after the reload
  }
  const share = (hits) => hits.reduce((a, b) => a + b, 0) / hits.length;
  near(share(rates.first), GUNS.lmg.acc - 0.01, 0.04);
  near(share(rates.after), GUNS.lmg.acc - 0.01, 0.04);
  near(share(rates.late), GUNS.lmg.acc - RECOIL.max + RECOIL.recover * GUNS.lmg.rate, 0.02);
});

test('recoil has a limit, wears off by the second, and is the same however time is split', () => {
  const kickAfter = (dt) => {
    const { ctx } = setUp({ guards: [guard('riot', TANK)], primary: gunOf('smg', 99) });
    let most = 0;
    play(ctx, () => {
      most = Math.max(most, ctx.fight.runner.kick);
      return ctx.fight.t > 5 - 1e-9;
    }, dt);
    assert.ok(most <= RECOIL.max);
    return ctx.fight.runner.kick;
  };
  near(kickAfter(0.1), kickAfter(5));

  const { ctx } = setUp({ guards: [guard('riot', TANK)], primary: gunOf('smg', 1) });
  stepFight(ctx, B.fight.firstShot);
  near(ctx.fight.runner.kick, GUNS.smg.recoil);
  stepFight(ctx, 0.05);
  near(ctx.fight.runner.kick, GUNS.smg.recoil - 0.05 * RECOIL.recover);
  stepFight(ctx, 0.05 + GUNS.smg.recoil / RECOIL.recover);
  assert.equal(ctx.fight.runner.kick, 0);
});

test('hits and finished reloads train the type of the gun, misses and fists nothing', () => {
  const played = (options, seconds) => {
    const { ctx } = setUp({ guards: [guard('drone', TANK), guard('drone', TANK)], ...options });
    const events = play(ctx, () => ctx.fight.t > seconds);
    return { events, practice: ofType(events, 'practice') };
  };
  const helped = { ...UNTOUCHABLE, reload: 0.5, acc: 9 }; // whatever helps or hinders changes no points
  for (const [id, spare] of [['pistol', () => mags('m_pistol', 18)], ['burst', () => mags('m_light', 60, 60)], ['rail', () => mags('cell', 20)], ['pump', () => shells(99)]]) {
    const { type, rate, reload, slot } = GUNS[id];
    for (const stats of [UNTOUCHABLE, helped]) {
      const { events, practice } = played({ [slot]: gunOf(id, 6, ['fast']), stacks: [spare()], stats }, 12);
      const pulls = new Set(byRunner(events).filter(({ hit }) => hit).map(({ t }) => t)).size; // one a step at most
      const isLoading = runnerActions(events).at(-1) === 'reload'; // the last one is not finished yet
      const reloads = ofType(events, 'reload').length - Number(isLoading);
      assert.ok(pulls && reloads, id);
      assert.ok(practice.every((event) => event.id === type), id);
      assert.deepEqual([practice.filter(({ points }) => points === rate).length, practice.filter(({ points }) => points === reload).length], [pulls, reloads], id);
      assert.equal(practice.length, pulls + reloads, id);
    }
  }
  const wild = played({ primary: gunOf('sniper', 30) }, 40);
  assert.ok(byRunner(wild.events).some(({ hit }) => !hit));
  assert.equal(wild.practice.length, new Set(byRunner(wild.events).filter(({ hit }) => hit).map(({ t }) => t)).size);
  const fists = played({}, 10);
  assert.ok(byRunner(fists.events).some(({ hit }) => hit));
  assert.deepEqual(fists.practice, []);
});

test('a fight saved before recoil goes on', () => {
  const { ctx } = setUp({ guards: [guard('riot')], primary: gunOf('arifle', 30), stacks: [mags('m_light', 30)] });
  play(ctx, () => ctx.fight.t > 1);
  delete ctx.fight.runner.kick;
  const old = JSON.parse(JSON.stringify(ctx));
  Object.assign(old, { handling: ctx.handling, stats: UNTOUCHABLE });
  const events = play(old);
  assert.equal(old.fight.over, 'won');
  assert.equal(old.fight.withdrew, false);
  assert.ok(byRunner(events).some(({ hit }) => hit));
  assert.ok(Number.isFinite(old.fight.runner.kick));
});
