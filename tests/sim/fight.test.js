import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startFight, stepFight } from '../../src/sim/fight.js';
import { newBody } from '../../src/sim/body.js';
import { runnerStats } from '../../src/sim/equipment.js';
import { place } from '../../src/sim/grid.js';
import { countRounds } from '../../src/sim/rig.js';
import { GUNS } from '../../src/data/guns.js';
import { GUARDS } from '../../src/data/guards.js';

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

/** A fight with an unhurt runner nobody can hurt, unless told otherwise. */
function setUp({ guards, primary = null, sidearm = null, stacks = [], seed = 1, body = newBody(), stats = UNTOUCHABLE }) {
  const group = groupOf(...guards);
  return {
    group,
    ctx: { rng: { rng: seed }, fight: startFight(group), group, body, guns: { primary, sidearm }, rig: rigWith(stacks), stats },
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

test('an empty gun swaps magazine, then switches gun, then falls back to fists', () => {
  const { ctx } = setUp({
    guards: [guard('riot', TANK)],
    primary: gunOf('arifle', 1),
    sidearm: gunOf('pistol', 1),
    stacks: [mags('m_light', 1), mags('m_pistol', 1)],
  });
  const seen = [];
  play(ctx, (events) => {
    for (const type of runnerActions(events).slice(seen.length)) {
      seen.push({ type, active: ctx.fight.runner.active, t: ctx.fight.t, sidearm: ctx.guns.sidearm.loaded.rounds });
    }
    return seen.length === 9;
  }, 0.01);
  assert.deepEqual(seen.map(({ type, active }) => `${active} ${type}`), [
    'primary shot', 'primary reload', 'primary shot',
    'sidearm switch', 'sidearm shot', 'sidearm reload', 'sidearm shot',
    'fists shot', 'fists shot',
  ]);
  assert.ok(seen.slice(0, 4).every(({ sidearm }) => sidearm === 1), 'the sidearm waits while there is a spare');
  const { arifle, pistol } = GUNS;
  // Aim, then: a shot's own time, a reload, a second shot's time, 0.35 s to switch, and punches 0.7 s apart.
  const waits = [0.3, arifle.rate, arifle.reload, arifle.rate, 0.35, pistol.rate, pistol.reload, pistol.rate, 0.7];
  const times = waits.map((_, i) => waits.slice(0, i + 1).reduce((a, b) => a + b, 0));
  seen.forEach(({ t }, i) => near(t, times[i], 0.011, `action ${i}`));
  assert.deepEqual([ctx.guns.primary.loaded.rounds, ctx.guns.sidearm.loaded.rounds], [0, 0]);
});

test('the runner switches to a sidearm that first needs a reload', () => {
  const { ctx } = setUp({
    guards: [guard('riot', TANK)], primary: gunOf('arifle', 1), sidearm: gunOf('pistol', 0), stacks: [mags('m_pistol', 1)],
  });
  const events = play(ctx, (seen) => byRunner(seen).length === 2);
  assert.deepEqual(runnerActions(events), ['shot', 'switch', 'reload', 'shot']);
  assert.equal(ctx.fight.runner.active, 'sidearm');
});

test('the runner keeps a working sidearm even if the primary could be reloaded', () => {
  const { ctx } = setUp({ guards: [guard('riot', TANK)], primary: gunOf('arifle', 0), sidearm: gunOf('pistol', 99) });
  play(ctx, (seen) => byRunner(seen).length);
  assert.ok(place(ctx.rig, mags('m_light', 30)));
  const events = play(ctx, (seen) => byRunner(seen).length === 5);
  assert.deepEqual(runnerActions(events), Array(5).fill('shot'));
  assert.equal(ctx.fight.runner.active, 'sidearm');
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
  near(byRunner(events)[0].t - ofType(events, 'reload')[0].t, (GUNS.arifle.reload * 1.2) / 0.75, 0.011);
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
  const fresh = () => setUp({
    guards: [guard('riot'), guard('medic'), guard('marksman'), guard('enforcer')],
    primary: gunOf('pump', 3, ['saver', 'crowd']),
    sidearm: gunOf('pistol', 6),
    stacks: [shells(3), mags('m_pistol', 18, 4)],
    stats: { ...runnerStats({}), block: { ...UNTOUCHABLE.block, chest: 0.6, head: 0.9 } },
    seed: 11,
  });
  const straight = fresh();
  const events = play(straight.ctx);
  const ticks = Math.round(straight.ctx.fight.t / DT);
  assert.ok(ticks > 60 && ofType(events, 'reload').length && ofType(events, 'switch').length, 'the fight covers enough');

  for (let tick = 0; tick <= ticks; tick++) {
    const before = fresh();
    const seen = [];
    for (let i = 0; i < tick; i++) seen.push(...stepFight(before.ctx, DT));
    const after = JSON.parse(JSON.stringify(before.ctx));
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
