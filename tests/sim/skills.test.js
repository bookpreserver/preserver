// Skills and masteries: levels, boosts, and training them by doing.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import B from '../../src/data/balance.js';
import { GUNS } from '../../src/data/guns.js';
import { CURVE, MASTERIES, MAX_LEVEL, SKILLS } from '../../src/data/skills.js';
import { makeGear, makeGun, runnerStats } from '../../src/sim/equipment.js';
import { place } from '../../src/sim/grid.js';
import { checkGo, go } from '../../src/sim/home.js';
import { rarityOf } from '../../src/sim/pack.js';
import { beginRun, finishRun, stepRun, turnsBack } from '../../src/sim/run.js';
import { identifyingTime, newSearch, openingTime, searchTime } from '../../src/sim/search.js';
import { load } from '../../src/state/save.js';
import { advance } from '../../src/state/clock.js';
import { boost, handlingOf, skillLevel, train } from '../../src/sim/skills.js';
import { progress } from '../../src/sim/watch.js';
import { kitSupplies, newState } from '../../src/state/state.js';

const TICK = B.tick;
const near = (actual, expected, slack = 1e-9) => assert.ok(Math.abs(actual - expected) < slack, `${actual} is not ${expected}`);
const pointsFor = (id, level) => ({ ...SKILLS, ...MASTERIES })[id].first * level ** CURVE;

/** Gives a skill or mastery the points for a level. */
function setLevel(state, id, level) {
  state[id in SKILLS ? 'skills' : 'masteries'][id] = pointsFor(id, level);
  return state;
}

const withLevel = (id, level) => setLevel(newState(1, 0), id, level);

/** A runner alone on the map, far from the only container, with this gear on top of the free kit. */
function walker({ gear = [], levels = {}, boots = true, pack } = {}) {
  const state = newState(1, 0);
  if (!boots) state.equipped.boots = null;
  for (const id of gear) state.equipped[id.slice(0, -1)] = makeGear(state, state, id, 0);
  for (const [id, level] of Object.entries(levels)) setLevel(state, id, level);
  beginRun(state, 'blocks', { ...kitSupplies(), ...(pack && { pack }) });
  Object.assign(state.run, { pos: [10, 20], groups: [], containers: [{ id: 1, area: 0, type: 'crate', x: 60, y: 20, open: false }] });
  return state;
}

/** The same, standing at the container, which holds these things and has just been opened. */
function searcher(items, levels = {}) {
  const state = walker({ levels });
  const { run } = state;
  run.pos = [60, 20];
  run.containers[0].open = true;
  run.containers.push({ id: 2, area: 0, type: 'crate', x: 10, y: 20, open: false });
  run.search = newSearch({ from: 1, group: null }, { items: items.map((id) => ({ id, n: 1 })), equipment: [] }, [5, 4]);
  return state;
}

const step = (state, ticks) => Array.from({ length: ticks }, () => stepRun(state)).flat();
const walked = (state, ticks) => {
  const [x] = state.run.pos;
  step(state, ticks);
  return state.run.pos[0] - x;
};

// --- Levels and boosts ---

test('levels grow with the curve and stop at 20', () => {
  assert.deepEqual(skillLevel(0, 100), { level: 0, into: 0, need: 100 });
  assert.deepEqual(skillLevel(40, 100), { level: 0, into: 40, need: 100 });
  assert.equal(skillLevel(100, 100).level, 1);
  assert.equal(skillLevel(100 * 10 ** 2.32 - 0.01, 100).level, 9);
  assert.equal(skillLevel(100 * 10 ** 2.32, 100).level, 10);
  near(skillLevel(150, 100).into, 50);
  near(skillLevel(150, 100).need, 100 * 2 ** 2.32 - 100);
  assert.deepEqual(skillLevel(100 * 20 ** 2.32, 100), { level: 20, into: 0, need: null });
  assert.deepEqual(skillLevel(1e9, 100), { level: 20, into: 0, need: null });
});

test('there are four skills and seven masteries, and no id is both', () => {
  assert.deepEqual(Object.keys(SKILLS), ['loot', 'mags', 'strength', 'endurance']);
  assert.deepEqual(Object.keys(MASTERIES), ['pistol', 'smg', 'rifle', 'marksman', 'shotgun', 'lmg', 'energy']);
  assert.ok(Object.keys(SKILLS).every((id) => !(id in MASTERIES)));
  for (const { name, text, first, max } of Object.values({ ...SKILLS, ...MASTERIES })) {
    assert.ok(name && text && first > 0);
    assert.ok(Object.values(max).every((most) => most > 0 && most < 1));
  }
});

test('the boosts at level 20 are the approved ones', () => {
  const most = Object.fromEntries(Object.entries({ ...SKILLS, ...MASTERIES }).map(([id, { max }]) => [id, max]));
  const mastery = { reload: 0.2, acc: 0.05, recoil: 0.5 };
  assert.deepEqual(most, {
    loot: { search: 0.25 }, mags: { load: 0.4 }, strength: { slow: 0.3 }, endurance: { walk: 0.1, drain: 0.15 },
    pistol: mastery, smg: mastery, rifle: mastery, marksman: mastery, shotgun: mastery, lmg: mastery, energy: mastery,
  });
});

test('a boost is even per level', () => {
  near(boost(withLevel('loot', 10), 'loot', 'search'), 0.125);
  assert.equal(boost(newState(1, 0), 'loot', 'search'), 0);
  for (let level = 0; level <= MAX_LEVEL; level++) {
    near(boost(withLevel('endurance', level), 'endurance', 'drain'), (0.15 * level) / 20);
    near(boost(withLevel('smg', level), 'smg', 'recoil'), (0.5 * level) / 20);
  }
  assert.equal(boost(withLevel('smg', 20), 'rifle', 'recoil'), 0, 'another type has none');
});

test('train adds points, tells a new level, and stops at level 20', () => {
  const state = newState(1, 0);
  const { first } = SKILLS.loot;
  assert.equal(train(state, 'loot', first - 1), null);
  assert.equal(train(state, 'loot', 1), 1);
  assert.equal(train(state, 'loot', 1), null);
  assert.equal(train(state, 'loot', pointsFor('loot', 3)), 3); // several at once
  assert.equal(train(state, 'loot', 1e9), 20);
  assert.equal(state.skills.loot, pointsFor('loot', 20));
  assert.equal(train(state, 'loot', 1e9), null);
  assert.equal(state.skills.loot, pointsFor('loot', 20));

  assert.equal(train(state, 'lmg', MASTERIES.lmg.first), 1);
  assert.deepEqual(state.masteries, { ...newState(1, 0).masteries, lmg: MASTERIES.lmg.first });
});

// --- What boosts do on a run ---

test('loot speed makes opening, identifying and what the runner expects 25% faster at level 20', () => {
  const [slow, fast] = [{}, { loot: 20 }].map((levels) => searcher(['beans', 'phone'], levels));
  for (const state of [slow, fast]) state.run.target = 2;
  for (const time of [openingTime, identifyingTime, (state) => searchTime(state, { type: 'safe' })]) near(time(fast), time(slow) * 0.75);
});

test('progress still runs from 0 to 1 when loot speed is trained', () => {
  const state = searcher(['beans', 'phone'], { loot: 20 });
  stepRun(state);
  assert.equal(state.run.phase, 'identify');
  const before = progress(state);
  const ticks = Math.round(identifyingTime(state) / TICK) - 1;
  step(state, ticks);
  assert.equal(state.run.search.next, 0, 'still the first one');
  assert.ok(before < 0.21 && progress(state) > 0.5, `${before} to ${progress(state)}`);
});

test('every level of loot speed counts, however little it takes off one item', () => {
  const ticks = (level) => {
    const state = searcher(Array.from({ length: 10 }, (_, i) => ['beans', 'cloth'][i % 2]), { loot: level });
    // Opened by the runner, so that its time counts too.
    state.run.containers[0].open = false;
    Object.assign(state.run, { search: null, target: 1, pos: [60, 20] });
    let n = 0;
    for (; !state.run.search || state.run.search.next !== null; n++) stepRun(state);
    const usual = state.run.search.stacks.reduce((sum, stack) => sum + B.search.identify[rarityOf(stack)], B.search.open);
    return { took: n * TICK, usual };
  };
  for (const level of [1, 3, 5, 9, 20]) {
    const { took, usual } = ticks(level);
    near(took, usual * (1 - (0.25 * level) / 20), 2.01 * TICK);
  }
});

test('endurance adds 10% walking speed and takes 15% off what food and water drain at level 20', () => {
  const [plain, trained] = [{}, { endurance: 20 }].map((levels) => walker({ levels }));
  const before = structuredClone(plain.body);
  near(walked(trained, 20), walked(plain, 20) * 1.1);
  for (const meter of ['food', 'water']) {
    near(before[meter] - trained.body[meter], (before[meter] - plain.body[meter]) * 0.85);
    assert.ok(plain.body[meter] < before[meter]);
  }
});

test('strength takes 30% off the slowdown from gear at level 20, and leaves the rest alone', () => {
  const units = (options) => walked(walker(options), 20) / (20 * TICK * B.run.walk);
  const heavy = { gear: ['armor3', 'backpack3'] };
  const slow = 0.8 * 0.88;
  near(units(heavy), slow * 1.15);
  near(units({ ...heavy, levels: { strength: 20 } }), (1 - (1 - slow) * 0.7) * 1.15);
  near(units({ ...heavy, levels: { strength: 10 } }), (1 - (1 - slow) * 0.85) * 1.15);
  near(units({ levels: { strength: 20 } }), 1.15); // light boots are no slowdown
  near(units({ gear: ['armor3', 'boots3'], levels: { strength: 20 } }), 1); // these cancel it
});

test('stats.slow is the slowdown from gear alone', () => {
  const state = newState(1, 0);
  const worn = (...ids) => runnerStats(Object.fromEntries(ids.map((id) => [id, makeGear(state, state, id, 0)]))).slow;
  assert.equal(worn('boots1', 'armor2'), 1);
  near(worn('boots1', 'armor3', 'backpack3'), 0.8 * 0.88);
  assert.equal(worn('boots3', 'armor3', 'backpack3'), 1);
});

test('a run from before stats.slow walks as fast as it did, also with strength', () => {
  const [now, old] = [0, 20].map((strength) => walker({ gear: ['armor3'], levels: { strength } }));
  delete old.run.stats.slow;
  near(walked(old, 10), walked(now, 10));
  assert.ok(Number.isFinite(old.skills.strength));
});

// --- Training ---

test('identifying trains loot speed by its unboosted seconds, whatever slows or speeds the runner', () => {
  const [common, , rare] = B.search.identify;
  const hurt = searcher(['beans', 'choc', 'cloth']);
  hurt.body.parts.armL.broken = true;
  for (const state of [searcher(['beans', 'choc', 'cloth']), searcher(['beans', 'choc', 'cloth'], { loot: 15 }), hurt]) {
    const before = state.skills.loot;
    while (state.run.search.next !== null) stepRun(state);
    near(state.skills.loot - before, 2 * common + rare);
  }
});

test('opening alone trains nothing', () => {
  const state = searcher([]);
  Object.assign(state.run, { search: null, containers: [{ id: 1, area: 0, type: 'crate', x: 60, y: 20, open: false }] });
  while (!state.run.search) stepRun(state);
  assert.equal(state.skills.loot, 0);
});

test('walking trains endurance, and strength only under a load', () => {
  const light = walker();
  step(light, 50);
  near(light.skills.endurance, 5);
  assert.equal(light.skills.strength, 0);

  const heavy = walker({ gear: ['armor3'] });
  step(heavy, 50);
  near(heavy.skills.endurance, 5);
  near(heavy.skills.strength, 5);

  const cancelled = walker({ gear: ['armor3', 'boots3'] });
  step(cancelled, 50);
  assert.equal(cancelled.skills.strength, 0, 'heavy boots cancel the load');
});

test('a backpack three quarters full trains strength, and one a square short of it does not', () => {
  for (const [squares, trains] of [[11, false], [12, true], [16, true]]) {
    const state = walker({ pack: [] }); // a small backpack: 4 by 4
    for (let i = 0; i < squares; i++) assert.ok(place(state.run.pack, { id: 'coin', n: 1 }));
    stepRun(state);
    assert.equal(state.skills.strength > 0, trains, `${squares} squares`);
  }
});

test('standing still trains neither: waiting at the exit, searching and treating', () => {
  const state = walker({ gear: ['armor3'] });
  Object.assign(state.run, { pos: [71, 47], containers: [] });
  while (state.run.pos[0] !== 72) stepRun(state);
  const { endurance, strength } = state.skills;
  assert.ok(endurance > 0);
  step(state, 20);
  assert.ok(state.run, 'still waiting');
  assert.deepEqual([state.skills.endurance, state.skills.strength], [endurance, strength]);

  const busy = searcher(['beans', 'cloth']);
  while (busy.run.search.next !== null) stepRun(busy);
  assert.equal(busy.skills.endurance, 0);
});

test('a level reached in the middle of a run counts from the next step, and is an event', () => {
  const state = walker();
  state.skills.endurance = pointsFor('endurance', 1) - TICK / 2;
  const [before] = state.run.pos;
  const events = stepRun(state);
  const [reached] = state.run.pos;
  stepRun(state);
  const [after] = state.run.pos;
  assert.deepEqual(events.filter(({ type }) => type === 'skill'), [{ type: 'skill', id: 'endurance', level: 1 }]);
  near((after - reached) / (reached - before), 1 + 0.1 / 20);

  const looter = searcher(['beans', 'cloth']);
  looter.skills.loot = pointsFor('loot', 1) - 0.1;
  const found = [];
  while (looter.run.search.next === 0) found.push(...stepRun(looter));
  assert.deepEqual(found.filter(({ type }) => type === 'skill'), [{ type: 'skill', id: 'loot', level: 1 }]);
  const time = B.search.identify[0];
  const over = Math.ceil(time / TICK) * TICK - time; // what the first took less than its whole ticks
  near(looter.run.timer, time * (1 - 0.25 / 20) - over);
});

test('a fight trains the mastery of the gun in hand, tells of a new level, and shows nothing else of it', () => {
  const state = newState(2, 0);
  beginRun(state, 'blocks', kitSupplies());
  const events = [];
  while (!events.some(({ type }) => type === 'looted') && state.run) events.push(...stepRun(state));
  const { pistol, ...others } = state.masteries;
  assert.ok(pistol > 0);
  assert.ok(Object.values(others).every((points) => points === 0));
  assert.ok(!events.some(({ type }) => type === 'practice'));

  setLevel(state, 'pistol', 1);
  state.masteries.pistol -= 0.1;
  while (state.run && !events.some(({ type }) => type === 'skill')) events.push(...stepRun(state));
  assert.ok(events.some(({ type, id, level }) => type === 'skill' && id === 'pistol' && level === 1));
});

test('the mastery counts in the fights of a run', () => {
  /** When the first reload of a fight is done. */
  const reloadAt = (level) => {
    const state = withLevel('smg', level);
    state.equipped.primary = makeGun(state, state, 'smg', 0);
    state.equipped.primary.loaded.rounds = 1;
    beginRun(state, 'blocks', { rig: [{ id: 'm_pistol', n: 1, rounds: [18] }], pack: [] });
    const { pos: [x, y] } = state.run;
    state.run.pos = [x, y - 20];
    state.run.groups = [{ id: 99, area: 0, x, y: y - 20, done: false, guards: [{ kind: 'riot', hp: 1e9 }] }];
    while (!state.run.fight?.runner.reloading) stepRun(state);
    return state.run.fight.runner.next;
  };
  near(reloadAt(0) - reloadAt(20), GUNS.smg.reload * B.fight.emptyReload * 0.2);
});

test('mastery makes the runner take on more danger', () => {
  /** Why the runner stays out of an area with this much guard health in it. */
  const skipped = (level, hp) => {
    const state = withLevel('pistol', level);
    beginRun(state, 'blocks', kitSupplies());
    const { pos: [x, y] } = state.run;
    Object.assign(state.run, {
      containers: [{ id: 1, area: 0, type: 'crate', x: x + 50, y, open: false }],
      groups: [{ id: 2, area: 0, x: x + 50, y, done: false, guards: [{ kind: 'contractor', hp }] }],
    });
    stepRun(state);
    return state.run.skipped[0] ?? null;
  };
  let hp = 10;
  while (!skipped(0, hp)) hp += 10;
  assert.equal(skipped(0, hp), 'danger');
  assert.equal(skipped(20, hp), null);
});

test('handling is what a mastery gives for its own guns, and nothing for bare hands', () => {
  const { reload, acc, recoil } = MASTERIES.rifle.max;
  const handling = handlingOf(withLevel('rifle', 10));
  assert.deepEqual(handling(GUNS.arifle), { reload: reload / 2, acc: acc / 2, recoil: recoil / 2 });
  assert.deepEqual(handling(GUNS.smg), { reload: 0, acc: 0, recoil: 0 });
  assert.deepEqual(handling({}), { reload: 0, acc: 0, recoil: 0 });
});

test('death keeps skills', () => {
  const state = walker({ gear: ['armor3'], levels: { loot: 3 } });
  step(state, 30);
  const { skills, masteries } = structuredClone(state);
  assert.ok(skills.endurance > 0 && skills.strength > 0);
  finishRun(state, 'dead');
  assert.equal(state.run, null);
  assert.deepEqual([state.skills, state.masteries], [skills, masteries]);
});

test('checkGo and turnsBack train nobody', () => {
  const state = newState(1, 0);
  state.equipped.armor = makeGear(state, state, 'armor3', 0);
  const before = structuredClone(state);
  for (let i = 0; i < 20; i++) checkGo(state, 'blocks');
  assert.equal(turnsBack(state, 'blocks', kitSupplies()), null);
  assert.deepEqual(state, before);

  // Setting out plays ahead too, to tell whether every area is too dangerous.
  assert.ok(go(state, 'blocks').ok);
  assert.deepEqual([state.skills, state.masteries], [before.skills, before.masteries]);
});

test('nothing on the map can be reached before turnsBack stops looking, even with endurance at 20', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const state = Object.assign(withLevel('endurance', 20), { rng: seed, xp: 50000 });
    Object.assign(state.equipped.boots, { rarity: 1, bonus: 'walk' });
    beginRun(state, 'blocks', kitSupplies());
    for (let left = B.run.straightBack; left > TICK / 2; left -= TICK) {
      stepRun(state);
      assert.equal(state.run.phase, 'walk', `seed ${seed}: ${state.run.phase} after ${state.run.t}`);
    }
  }
});

// --- What the player is told ---

test('the summary has the highest level each skill reached on the run, and nothing if there is none', () => {
  const state = searcher(['cloth', 'cloth']);
  state.skills.loot = pointsFor('loot', 1) - 0.01;
  while (state.run.search.next !== null) stepRun(state);
  assert.deepEqual(finishRun(state, 'dead').skills, { loot: 1 });
  assert.equal('skills' in finishRun(walker(), 'out'), false);
});

test('levels gained on a run are kept in a save, without those this version does not know', () => {
  const state = walker();
  state.run.tally.skills = { loot: 2, juggling: 4 };
  state.last = { ...finishRun(walker(), 'out'), skills: { smg: 1, juggling: 3 } };
  const loaded = load({ getItem: () => JSON.stringify(state), setItem() {} }, state.at).state;
  assert.deepEqual([loaded.run.tally.skills, loaded.last.skills], [{ loot: 2 }, { smg: 1 }]);
});

test('a level gained by loading at home is told once in an open tab, and only counted while closed', () => {
  const home = () => {
    const state = newState(1, 0);
    Object.assign(state.items, { m_pistol: 3, r_pistol: 300 }); // 40 rounds are level 1
    return state;
  };
  const [open, closed] = [home(), home()];
  const events = advance(open, 60_000, true);
  assert.deepEqual(events, [{ type: 'skill', id: 'mags', level: 1, atHome: true }]);
  assert.deepEqual(advance(closed, 60_000, false), []);
  assert.equal(closed.skills.mags, open.skills.mags);
  assert.equal(skillLevel(closed.skills.mags, SKILLS.mags.first).level, 1);
});
