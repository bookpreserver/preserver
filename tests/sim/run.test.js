import { test } from 'node:test';
import assert from 'node:assert/strict';
import B from '../../src/data/balance.js';
import { GUARDS } from '../../src/data/guards.js';
import { ITEMS } from '../../src/data/items.js';
import { GEAR } from '../../src/data/gear.js';
import { GUNS } from '../../src/data/guns.js';
import { CONTAINERS, MAPS } from '../../src/data/maps.js';
import { beginRun, finishRun, stepRun, willFindDanger } from '../../src/sim/run.js';
import { areaStatus } from '../../src/sim/watch.js';
import { leavingText, leftText } from '../../src/sim/nowText.js';
import { makeGear, makeGun, sellPrice } from '../../src/sim/equipment.js';
import { bagWith, isFull, isValid, place } from '../../src/sim/grid.js';
import { pathOffset } from '../../src/sim/world.js';
import { xpToNext } from '../../src/sim/xp.js';
import { kitSupplies, newState } from '../../src/state/state.js';

const { exit, areas } = MAPS.blocks;
const RIG_TYPES = ['ammo', 'mag', 'med'];
const LEVEL_12 = 30000;
const AREAS_IN_ORDER = [0, 1, 2, 3]; // easiest first, as the map lists them
const seeds = (n) => Array.from({ length: n }, (_, i) => i + 1);
const copy = (value) => JSON.parse(JSON.stringify(value));
const ofType = (events, type) => events.filter((event) => event.type === type);
/** Everything dropped for a find, with the id and rarity of what it was dropped for. */
const allDropped = (events) => ofType(events, 'identified').flatMap(({ id: kept, rarity, dropped }) => dropped.map((stack) => ({ ...stack, kept, rarity })));
const searched = ({ run }) => run.search?.next === null;

/** A state with the free kit out on a run. */
function kitRun(seed = 1, change = () => {}) {
  const state = newState(seed, 0);
  change(state);
  beginRun(state, 'blocks', kitSupplies());
  return state;
}

/** A well equipped runner, with every area open. */
function strongRun(seed = 1, change = () => {}) {
  const state = newState(seed, 0);
  state.xp = LEVEL_12;
  state.equipped.primary = makeGun(state, state, 'arifle', 2);
  for (const id of ['helmet2', 'armor2', 'rig3', 'backpack3', 'boots3', 'tool3']) {
    state.equipped[id.slice(0, -1)] = makeGear(state, state, id, 2);
  }
  change(state);
  beginRun(state, 'blocks', {
    rig: [
      { id: 'm_light', n: 3, rounds: [30, 30, 30] }, { id: 'r_light', n: 60 }, { id: 'bandage', n: 3 },
      { id: 'tourniquet', n: 2 }, { id: 'medkit', n: 2 }, { id: 'splint', n: 1 },
    ],
    pack: [{ id: 'water', n: 3 }, { id: 'beans', n: 3 }],
  });
  return state;
}

/** A kit runner alone on the map with only these containers, standing at `pos`. */
function crafted({ containers = [], groups = [], pos = [20, 20], change = () => {} } = {}) {
  const state = kitRun(1, change);
  state.run.containers = containers.map((box, i) => ({ id: i + 1, area: 0, type: 'crate', open: false, ...box }));
  state.run.groups = groups;
  state.run.pos = [...pos];
  return state;
}

/** Steps until the run ends or `until` holds, and returns every event. */
function play(state, until = () => false, onTick = () => {}) {
  const events = [];
  for (let n = 0; state.run && !until(events); n++) {
    assert.ok(n < 60 * 60 * 10, 'the run never ended');
    events.push(...stepRun(state));
    onTick(state.run, events);
  }
  return events;
}

/** Stacks without their places in the bag. */
const withoutPlaces = (stacks) => stacks.map(({ x, y, turned, ...stack }) => stack);
/** A bag of this size with these stacks. */
const bag = (w, h, ...stacks) => bagWith([w, h], stacks);

const countItems = (stacks) => stacks.reduce((all, { id, n }) => ({ ...all, [id]: (all[id] ?? 0) + n }), {});

// --- Starting and finishing ---

test('beginRun sets off from the exit and takes its randomness from the state', () => {
  const state = newState(5, 0);
  const supplies = kitSupplies();
  beginRun(state, 'blocks', supplies);
  const { run } = state;
  assert.deepEqual(run.pos, exit);
  assert.equal(run.phase, 'walk');
  assert.notEqual(state.rng, 5);
  assert.notEqual(run.rng, state.rng);
  assert.deepEqual(run.pack, { w: 4, h: 4, stacks: supplies.pack });
  assert.deepEqual(run.rig, { w: 4, h: 2, stacks: supplies.rig, held: [] });
  assert.deepEqual(run.brought, supplies);
  assert.deepEqual(run.skipped, { 1: 'level', 2: 'level', 3: 'level' });
  run.rig.stacks[0].n = 1;
  assert.equal(supplies.rig[0].n, 36, 'the supplies passed in are not shared');
});

test('beginRun changes nothing while a run is active, and stepRun nothing without one', () => {
  const state = kitRun();
  stepRun(state);
  const before = copy(state);
  beginRun(state, 'blocks', kitSupplies());
  assert.deepEqual(state, before);

  const home = newState(1, 0);
  assert.deepEqual(stepRun(home), []);
  assert.deepEqual(home, newState(1, 0));
});

test('a run always finishes', () => {
  for (const seed of seeds(300)) {
    const state = seed % 2 ? kitRun(seed) : strongRun(seed);
    const events = play(state);
    assert.ok(state.last.seconds < 20 * 60, `seed ${seed} took ${state.last.seconds} s`);
    assert.deepEqual(events.at(-1), { type: 'finished', out: state.last.out });
    assert.equal(ofType(events, 'finished').length, 1);
  }
});

test('events and the whole state stay plain JSON', () => {
  for (const seed of [1, 2, 3]) {
    const state = strongRun(seed);
    while (state.run) {
      const events = stepRun(state);
      assert.deepEqual(copy(events), events);
      if (Math.round((state.run?.t ?? 0) * 10) % 20 === 0) assert.deepEqual(copy(state), state);
    }
  }
});

test('saving and reloading every 50 ticks gives the same result as never saving', () => {
  for (const seed of seeds(20)) {
    for (const start of [kitRun, strongRun]) {
      const kept = start(seed);
      let saved = start(seed);
      const events = [];
      const savedEvents = [];
      for (let n = 1; kept.run || saved.run; n++) {
        events.push(...stepRun(kept));
        savedEvents.push(...stepRun(saved));
        if (n % 50 === 0) saved = copy(saved);
      }
      assert.deepEqual(saved, kept);
      assert.deepEqual(savedEvents, events);
    }
  }
});

// --- Where to go ---

test('areas are visited hardest first, and locked ones not at all', () => {
  const containers = AREAS_IN_ORDER.map((area) => ({ area, x: 25 + area, y: 20 }));
  const visited = (xp) => {
    const state = crafted({ containers, change: (s) => { s.xp = xp; } });
    return ofType(play(state, (events) => ofType(events, 'leaving').length), 'opened').map(({ container }) => container - 1);
  };
  assert.deepEqual(visited(LEVEL_12), [3, 2, 1, 0]);
  assert.deepEqual(visited(1000), [2, 1, 0]);
  assert.deepEqual(visited(0), [0]);
});

test('a worn-down runner drops to an easier area', () => {
  const firstOpened = (health) => {
    const state = crafted({
      change: (s) => { Object.assign(s, { xp: 100 }); s.orders.leaveAt = 0; },
      containers: [{ area: 0, x: 25, y: 20 }, { area: 1, x: 90, y: 20 }],
      groups: [{ id: 9, area: 1, x: 140, y: 80, guards: [{ kind: 'contractor', hp: GUARDS.contractor.hp }], done: false }],
    });
    state.run.rig.stacks = [];
    for (const part of ['head', 'chest']) state.body.parts[part].hp *= health;
    return ofType(play(state, (events) => ofType(events, 'opened').length), 'opened')[0].container;
  };
  assert.equal(firstOpened(1), 2);
  assert.equal(firstOpened(0.1), 1);
});

test('locked and dangerous areas are skipped and labelled', () => {
  for (const seed of seeds(20)) {
    const state = kitRun(seed, (s) => { s.xp = 1000; }); // level 4: the Depot is open but too much for a pistol
    const areaOf = Object.fromEntries(state.run.containers.map(({ id, area }) => [id, area]));
    const visits = [];
    const labels = new Set();
    play(state, () => false, (run) => {
      if (!run || run.leaving) return;
      if (run.area !== null && run.area !== visits.at(-1)) visits.push(run.area);
      if (typeof run.target === 'number') assert.equal(run.skipped[areaOf[run.target]], undefined);
      labels.add(run.skipped[2]).add(run.skipped[3]);
    });
    assert.ok(visits.length && !visits.includes(3));
    assert.ok(labels.has('danger') && labels.has('level'));
  }
});

test('an area is finished, nearest container first, before the next one', () => {
  const state = crafted({
    change: (s) => { s.xp = 100; },
    containers: [
      { area: 1, x: 90, y: 20 }, { x: 40, y: 20 }, { x: 25, y: 20 }, { x: 10, y: 20 }, { area: 1, x: 100, y: 20 },
    ],
  });
  const opened = ofType(play(state), 'opened').map(({ container }) => container);
  assert.deepEqual(opened, [1, 5, 2, 3, 4]);
});

test('danger is the average over living groups and is rechecked when an area is chosen', () => {
  const group = (id, kinds, done = false) => (
    { id, area: 1, x: 140, y: 8, done, guards: kinds.map((kind) => ({ kind, hp: 90 })) }
  );
  const containers = [{ x: 20, y: 20 }, { area: 1, x: 90, y: 20 }];
  const change = (s) => { s.xp = 100; };
  const brutes = ['riot', 'riot', 'riot', 'riot'];
  const skip = (...groups) => {
    const state = crafted({ containers, groups, change });
    const labels = [];
    const events = play(state, () => false, (run) => { if (run?.area !== null) labels.push(run?.skipped[1]); });
    return { opened: ofType(events, 'opened').length, labels };
  };
  assert.equal(skip(group(90, brutes)).opened, 1);
  assert.ok(skip(group(90, brutes)).labels.includes('danger'));
  assert.equal(skip(group(90, brutes, true)).opened, 2, 'a beaten group is no danger');

  // Too dangerous at first; ValuMart's container is opened, the group is gone, and the area is reconsidered.
  const state = crafted({ containers, groups: [group(90, brutes)], change });
  const events = play(state, (all) => ofType(all, 'opened').length === 1, (run) => {
    if (run.phase === 'open') {
      assert.equal(run.skipped[1], 'danger');
      run.groups[0].done = true;
    }
  });
  events.push(...play(state));
  assert.equal(ofType(events, 'opened').length, 2);
});

test('a level gained mid-run opens the next area', () => {
  const state = crafted({
    change: (s) => { s.xp = 98; },
    containers: [{ x: 20, y: 20 }, { area: 1, x: 90, y: 20 }],
  });
  const events = play(state);
  assert.deepEqual(ofType(events, 'level')[0], { type: 'level', level: 2 });
  assert.equal(ofType(events, 'opened').length, 2);
});

test('a group notices within 9 units unless its area is skipped', () => {
  const group = (area, y) => ({ id: 90, area, x: 30, y, done: false, guards: [{ kind: 'drone', hp: 20 }] });
  const fights = (g) => ofType(play(crafted({ containers: [{ x: 40, y: 20 }], groups: [g] })), 'fight').length;
  assert.equal(fights(group(0, 28.9)), 1);
  assert.equal(fights(group(0, 29.1)), 0);
  assert.equal(fights(group(1, 20)), 0);
});

test('walking and opening take the time the brief gives', () => {
  const state = crafted({ containers: [{ x: 26.9, y: 20, type: 'safe' }] });
  const walk = 6.9 / (B.run.walk * GEAR.boots1.walk);
  play(state, () => state.run.phase === 'open');
  assert.ok(Math.abs(state.run.t - walk) < 0.15, `${state.run.t}`);
  play(state, (events) => ofType(events, 'opened').length);
  assert.ok(Math.abs(state.run.t - walk - B.search.open) < 0.15, `${state.run.t}`);
});

// --- Leaving ---

const reasonIn = (state) => {
  const events = play(state);
  const leaving = ofType(events, 'leaving');
  assert.equal(leaving.length, 1, 'the first reason sticks');
  assert.equal(state.last.leaving, leaving[0].reason);
  return leaving[0].reason;
};

test('each reason to leave triggers: pack, hurt, ammo, supplies, clear', () => {
  const box = { x: 25, y: 20, stocks: 'drink' };
  const full = crafted({ containers: [box] });
  full.run.pack = bag(1, 1);
  assert.equal(reasonIn(full), 'pack');

  const hurt = crafted({ containers: [box] });
  hurt.body.parts.chest.hp = 85 * 0.34;
  assert.equal(reasonIn(hurt), 'hurt');

  const ammo = crafted({ containers: [box] });
  ammo.equipped.sidearm.loaded.rounds = 17;
  ammo.run.rig.stacks = [];
  assert.equal(reasonIn(ammo), 'ammo');

  const thirsty = crafted({ containers: [box] });
  thirsty.body.water = 19;
  thirsty.run.pack = bag(4, 4, { id: 'bread', n: 1 });
  assert.equal(reasonIn(thirsty), 'supplies');

  assert.equal(reasonIn(crafted({ containers: [box] })), 'clear');
});

/**
 * A kit runner in the gallery who packed a medkit and has used it. Guards that are too much for the worn, but
 * not for the healthy, are far from the two containers.
 */
function wornRun({ packed = true, health = 0.8, kinds = ['drone', 'drone'], area = 1, change = () => {} } = {}) {
  const at = area ? { x: 90, y: 20 } : { x: 25, y: 20 };
  const state = crafted({
    containers: [{ area, ...at }, { area, x: at.x + 5, y: 20 }],
    groups: [{ id: 90, area, x: area ? 136 : 58, y: 38, done: false, guards: kinds.map((kind) => ({ kind, hp: GUARDS[kind].hp })) }],
    pos: [at.x - 5, 20],
    change: (s) => { s.xp = 100; change(s); },
  });
  state.run.area = area;
  if (packed) state.run.brought.rig.push({ id: 'medkit', n: 1 });
  for (const part of Object.values(state.body.parts)) part.hp = part.max * health;
  return state;
}

test('a runner who is hurt and has used up the medkits they packed leaves a dangerous area', () => {
  const state = wornRun();
  play(state, () => state.run.leaving);
  assert.deepEqual([state.run.leaving, state.run.now], ['worn', 'Heading out: hurt and out of medkits']);
  play(state);
  assert.deepEqual([state.last.out, state.last.leaving, leftText(state.last.leaving)], [true, 'worn', 'Headed out: hurt and out of medkits']);
});

test('being worn is no reason to leave with a medkit left, in a safe area, in good health, or without having packed one', () => {
  const stays = (options, prepare = () => {}) => {
    const state = wornRun(options);
    prepare(state);
    return reasonIn(state) === 'clear' && state.last.out;
  };
  assert.ok(stays({}, ({ run }) => assert.ok(place(run.rig, { id: 'medkit', n: 1 }))), 'a medkit left');
  assert.ok(stays({ kinds: ['drone'] }), 'a safe area');
  assert.ok(stays({}, ({ run }) => { run.groups[0].done = true; }), 'nobody left in it');
  assert.ok(stays({ health: 0.9 }), 'good health');
  assert.ok(stays({ packed: false }), 'no medkit packed, as with the free kit');
  assert.ok(stays({ change: (s) => { s.orders.leaveAt = 0; } }), '"head out when hurt" is off');
});

test('a worn runner finishes the fight and the search first', () => {
  const searching = wornRun({ health: 1 });
  play(searching, () => searching.run.phase === 'identify');
  const { stacks } = searching.run.search;
  for (const part of Object.values(searching.body.parts)) part.hp = part.max * 0.8;
  const events = play(searching, () => searching.run.leaving);
  assert.equal(searching.run.leaving, 'worn');
  assert.equal(ofType(events, 'identified').length, stacks.length);
  assert.equal(ofType(events, 'opened').length, 0, 'and opens nothing more');

  const fighting = wornRun({ health: 1 });
  fighting.run.groups.push({ id: 91, area: 1, x: 90, y: 20, done: false, guards: [{ kind: 'drone', hp: 20 }] });
  play(fighting, () => fighting.run.phase === 'fight');
  for (const part of Object.values(fighting.body.parts)) part.hp = part.max * 0.8;
  play(fighting, () => fighting.run.leaving, (run) => {
    if (run.fight) assert.equal(run.leaving, null);
  });
  assert.ok(fighting.run.groups[1].done);
  assert.equal(fighting.run.leaving, 'worn');
});

test('a worn runner chooses only among the safer areas', () => {
  const firstOpened = (packed) => {
    const state = wornRun({ packed });
    state.run.area = null;
    state.run.containers.push({ id: 3, area: 0, type: 'crate', open: false, x: 50, y: 20 });
    return ofType(play(state, (events) => ofType(events, 'opened').length), 'opened')[0].container;
  };
  assert.equal(firstOpened(false), 1);
  assert.equal(firstOpened(true), 3);
});

test('a worn runner with no safe area left to choose says they are hurt, not that their gear is too weak', () => {
  const choosing = (kinds) => {
    const state = wornRun({ kinds });
    state.run.area = null;
    play(state, () => state.run.leaving);
    const { skipped, leaving, now } = state.run;
    const label = areaStatus(state)[1].text;
    play(state);
    return [skipped[1], leaving, now, label, leftText(state.last.leaving, state.last)];
  };
  assert.deepEqual(choosing(['drone', 'drone']), [
    'worn', 'worn', 'Heading out: hurt and out of medkits', 'Too dangerous while hurt', 'Headed out: hurt and out of medkits',
  ]);
  // Too much for anyone with this gear.
  assert.deepEqual(choosing(['riot', 'riot']), [
    'danger', 'clear', 'Heading out: every open area left is too dangerous', 'Too dangerous with this gear',
    'Headed out: every open area left was too dangerous',
  ]);
});

test('go and run again give the reason of a runner who is worn at the start', () => {
  const state = wornRun();
  state.run.area = null;
  state.again = true;
  assert.ok(willFindDanger(state));
  play(state);
  assert.deepEqual([state.again, state.againOff], [false, 'Your runner was hurt and out of medkits.']);
});

test('hurt is checked after treatment and only when the order is on', () => {
  const treated = crafted();
  treated.body.parts.chest.hp = 20;
  assert.ok(place(treated.run.rig, { id: 'medkit', n: 1 }));
  assert.equal(reasonIn(treated), 'clear');

  const off = crafted({ change: (s) => { s.orders.leaveAt = 0; } });
  off.body.parts.chest.hp = 20;
  assert.equal(reasonIn(off), 'clear');
});

test('on the way out it opens containers within 12 units of the path and swaps up', () => {
  const state = crafted({
    pos: [20, 20],
    containers: [
      { x: 45, y: 8.1 }, // within reach, second along the way
      { x: 30, y: 31.9 }, // within reach, first along the way
      { x: 36, y: 32.1 }, // too far from the path
      { x: 18, y: 20 }, // behind
      { x: 55, y: 20, area: 1 }, // locked
      { x: 50, y: 20, open: true },
    ],
  });
  state.run.rig.stacks = [];
  state.equipped.sidearm.loaded.rounds = 0;
  const opened = ofType(play(state), 'opened').map(({ container }) => container);
  assert.deepEqual(opened, [2, 1]);

  let swaps = 0;
  for (const seed of seeds(60)) {
    const strong = strongRun(seed);
    strong.run.pack = bag(3, 3, ...withoutPlaces(strong.run.pack.stacks)); // fills up in the gallery, where rarer loot starts
    play(strong, () => {
      const before = strong.run.leaving ? copy(strong.run.pack.stacks) : null;
      const dropped = before ? allDropped(stepRun(strong)) : [];
      for (const { id, n, inst, rarity } of dropped) {
        if (RIG_TYPES.includes(ITEMS[id]?.type)) continue; // the rig goes by use, not by rarity
        swaps += 1;
        assert.ok(rarity > (inst ?? ITEMS[id]).rarity);
        assert.ok(n > 0);
      }
      return !strong.run;
    });
  }
  assert.ok(swaps > 0, 'nothing was swapped on the way out');
});

test('the exit walk never turns back into the map, but to go round guards', () => {
  let detours = 0;
  let straight = 0;
  for (const seed of seeds(100)) {
    const state = strongRun(seed);
    let from = null;
    let along = 0;
    let isRound = false;
    play(state, () => false, (run) => {
      isRound ||= Boolean(run?.way?.round || run?.way?.meets);
      if (!run?.leaving || isRound) return;
      from ??= [...run.pos];
      const now = pathOffset(run.pos, from, exit);
      assert.ok(now.off <= 12 + 1e-9, `seed ${seed}: ${now.off} from the route`);
      assert.ok(now.along >= along - 1e-9, `seed ${seed}: went back`);
      if (now.off > 0) detours += 1;
      along = now.along;
    });
    straight += !isRound;
  }
  assert.ok(detours > 0 && straight > 30, `${detours}, ${straight}`);
});

test('getting out takes 5 seconds at the exit', () => {
  const state = crafted({ pos: exit });
  play(state);
  assert.ok(Math.abs(state.last.seconds - 5.1) < 0.15, `${state.last.seconds}`);
});

// --- Between fights ---

test('between fights: treat, refill magazines, then eat or drink', () => {
  const state = crafted({ containers: [{ x: 40, y: 20 }] });
  state.body.parts.armL.bleed = 1;
  state.body.water = 30;
  state.equipped.sidearm.loaded.rounds = 10;
  const phases = [];
  const events = play(state, () => state.run.phase === 'open', (run) => {
    if (run.phase !== phases.at(-1)?.phase) phases.push({ phase: run.phase, now: run.now, t: run.t });
  });
  assert.deepEqual(phases.map(({ phase }) => phase), ['treat', 'refill', 'eat', 'walk', 'open']);
  assert.equal(phases[0].now, 'Bandaging left arm');
  assert.equal(phases[3].now, 'Walking to a crate in ValuMart');
  assert.equal(phases[4].now, 'Searching a crate in ValuMart');
  const gaps = [1, 2, 3].map((i) => Math.round((phases[i].t - phases[i - 1].t) * 10) / 10);
  assert.deepEqual(gaps, [2, 8 * B.loadRound.pistol, 1]);
  const rounds = [11, 12, 13, 14, 15, 16, 17, 18].map((n) => ({ type: 'loaded', ammo: 'pistol', rounds: n, size: 18 }));
  assert.deepEqual(events, [{ type: 'treated', med: 'bandage', part: 'armL' }, ...rounds, { type: 'ate', id: 'water' }]);
  assert.equal(state.body.parts.armL.bleed, 0);
  assert.equal(state.equipped.sidearm.loaded.rounds, 18);
  assert.deepEqual(withoutPlaces(state.run.rig.stacks), [{ id: 'r_pistol', n: 28 }]);
  assert.deepEqual(withoutPlaces(state.run.pack.stacks), [{ id: 'bread', n: 1 }]);
});

test('the smallest item that helps is eaten first', () => {
  const state = crafted();
  state.body.water = 39;
  state.run.pack = bag(4, 4, { id: 'canteen', n: 1 }, { id: 'juice', n: 1 }, { id: 'water', n: 1 });
  const events = play(state, (all) => ofType(all, 'ate').length);
  assert.deepEqual(ofType(events, 'ate'), [{ type: 'ate', id: 'juice' }]);
});

test('a shotgun tube is topped up between fights like a magazine', () => {
  const state = crafted({ change: (s) => { s.equipped.primary = makeGun(s, s, 'pump', 0); } });
  state.equipped.primary.loaded.rounds = 1;
  assert.ok(place(state.run.rig, { id: 'r_shell', n: 9 }));
  play(state, () => state.run.phase === 'walk' && state.run.t > 1);
  assert.equal(state.equipped.primary.loaded.rounds, 6);
  assert.equal(countItems(state.run.rig.stacks).r_shell, 4);
});

test('a wound that needs a med is treated in the middle of a walk', () => {
  const state = crafted({ containers: [{ x: 58, y: 20 }] });
  play(state, () => state.run.phase === 'walk' && state.run.target);
  state.body.parts.chest.bleed = 1;
  const events = play(state, () => state.run.phase === 'open');
  assert.equal(ofType(events, 'treated').length, 1);
});

test('the Now line says who is being fought and why the runner is leaving', () => {
  const group = { id: 90, area: 0, x: 20, y: 20, done: false, guards: [{ kind: 'enforcer', hp: 40 }, { kind: 'enforcer', hp: 40 }] };
  const fighting = crafted({ groups: [group], containers: [{ x: 40, y: 20 }] });
  play(fighting, () => fighting.run.phase === 'fight');
  assert.equal(fighting.run.now, 'Fighting 2 enforcers');
  play(fighting, (events) => ofType(events, 'down').length);
  assert.equal(fighting.run.now, 'Fighting an enforcer');

  const reasons = {
    pack: 'backpack full', hurt: 'badly hurt', worn: 'hurt and out of medkits', ammo: 'low on ammo', supplies: 'out of food or water', clear: 'nothing left to open',
  };
  for (const [reason, words] of Object.entries(reasons)) assert.equal(leavingText(reason), `Heading out: ${words}`);
  assert.equal(leavingText('clear', { tooDangerous: true }), 'Heading out: every open area left is too dangerous');
  assert.equal(leftText('pack'), 'Headed out: backpack full');
  assert.equal(leftText('clear', { tooDangerous: true }), 'Headed out: every open area left was too dangerous');
  const hurt = crafted();
  hurt.body.parts.chest.hp = 10;
  play(hurt, () => hurt.run.leaving);
  assert.equal(hurt.run.now, 'Heading out: badly hurt');
});

test('leaving open areas because of the danger is not called nothing left to open', () => {
  const brutes = { id: 90, area: 1, x: 140, y: 8, done: false, guards: [{ kind: 'riot', hp: 90 }, { kind: 'riot', hp: 90 }] };
  const leavingWith = (containers, groups, xp = 100) => {
    const state = crafted({ containers, groups, change: (s) => { s.xp = xp; } });
    play(state, () => state.run.leaving && state.run.target === 'exit');
    const { now } = state.run;
    play(state);
    return [state.last.leaving, now, state.last.tooDangerous];
  };
  const gallery = { area: 1, x: 90, y: 20 };
  const tooDangerous = ['clear', 'Heading out: every open area left is too dangerous', true];
  const cleared = ['clear', 'Heading out: nothing left to open', false];
  assert.deepEqual(leavingWith([gallery], [brutes]), tooDangerous);
  assert.deepEqual(leavingWith([{ x: 25, y: 20 }, gallery], [brutes]), tooDangerous, 'also after clearing the rest');
  assert.deepEqual(leavingWith([{ x: 25, y: 20 }, { ...gallery, open: true }], [brutes]), cleared, 'nothing was left there');
  assert.deepEqual(leavingWith([{ x: 25, y: 20 }, gallery], [brutes], 0), cleared, 'a locked area is not an open one');
});

// --- Finds ---

test('ammo, magazines and meds never enter the pack; nothing else enters the rig', () => {
  for (const seed of seeds(100)) {
    play(seed % 2 ? kitRun(seed) : strongRun(seed), () => false, (run) => {
      if (!run) return;
      for (const { id, inst } of run.pack.stacks) assert.ok(inst ? !ITEMS[id] : !RIG_TYPES.includes(ITEMS[id].type), id);
      for (const { id } of [...run.rig.stacks, ...run.rig.held]) assert.ok(RIG_TYPES.includes(ITEMS[id].type), id);
    });
  }
});

test('a find that does not fit the rig is left behind and does not send the runner home', () => {
  for (const seed of seeds(200)) {
    const state = crafted({ containers: [{ x: 21, y: 20, type: 'locker' }, { x: 40, y: 20 }] });
    state.run.rng = seed;
    state.run.rig = { ...bag(1, 1, { id: 'r_pistol', n: 58 }), held: [] };
    const events = play(state, () => searched(state));
    const rounds = ofType(events, 'identified').find(({ id }) => id === 'r_pistol');
    if (!rounds) continue;
    assert.equal(rounds.kept, 2);
    assert.ok(rounds.n > 2 && rounds.left === rounds.n - 2);
    assert.deepEqual(withoutPlaces(state.run.rig.stacks), [{ id: 'r_pistol', n: 60 }]);
    assert.equal(state.run.leaving, null);
    return;
  }
  assert.fail('no locker held pistol rounds');
});

test('XP counts at once and survives death', () => {
  const state = strongRun(2);
  const at = [];
  const events = play(state, (all) => ofType(all, 'opened').length === 5 && ofType(all, 'down').length, () => at.push(state.xp));
  const worth = [1, 5, 12, 30, 80];
  const seen = new Set();
  const carried = { water: 3, beans: 3 };
  let expected = LEVEL_12;
  for (const { type, kind, id, kept } of events) {
    if (type === 'opened') expected += kind === 'safe' ? 10 : B.xp.container;
    if (type !== 'identified' || !kept || !ITEMS[id] || ITEMS[id].type === 'piece' || RIG_TYPES.includes(ITEMS[id].type)) continue;
    const had = carried[id] ?? 0;
    carried[id] = had + kept;
    const started = Math.ceil(carried[id] / ITEMS[id].stack) - Math.ceil(had / ITEMS[id].stack);
    expected += worth[ITEMS[id].rarity] * (started + (seen.has(id) ? 0 : B.xp.firstFind));
    seen.add(id);
  }
  const kills = state.run.groups.flatMap(({ guards }) => guards).filter(({ hp }) => hp <= 0);
  for (const { kind } of kills) expected += GUARDS[kind].xp;
  assert.equal(state.xp, expected);
  assert.equal(state.run.tally.xp, expected - LEVEL_12);
  assert.deepEqual(Object.keys(state.seen).sort(), [...seen].sort());

  state.body.parts.chest.hp = 1e-9;
  state.body.parts.chest.bleed = 2;
  stepRun(state);
  assert.equal(state.last.out, false);
  assert.equal(state.xp, expected);
  assert.equal(state.last.xp, expected - LEVEL_12);
});

test('a find that is not kept gives no XP and is not marked as seen', () => {
  const state = crafted({ containers: [{ x: 21, y: 20, type: 'shelf', stocks: 'drink' }] });
  state.run.pack = bag(1, 1, { id: 'coin', n: 1 });
  state.orders.keep.types = ['book', 'art', 'relic', 'tech', 'mat', 'seed'];
  const events = play(state, () => searched(state));
  assert.ok(ofType(events, 'identified').some(({ id, left }) => ITEMS[id].type === 'drink' && left === 1));
  assert.equal(state.xp, B.xp.container);
  assert.deepEqual(state.seen, {});
});

/** Opens a container at once, with this seed, and searches it to the end. */
function openNow(seed, { type = 'crate', area = 0, stocks, pack, change = () => {} }) {
  const state = crafted({ containers: [{ x: 20, y: 20, type, area, ...(stocks && { stocks }) }, { x: 40, y: 20 }], change });
  Object.assign(state.run, { rng: seed, phase: 'open', target: 1, timer: 0, ...(pack && { pack }) });
  return { state, events: play(state, () => searched(state)) };
}

/** The first seed for which opening the container goes as `wanted(events, state)` says. */
function openUntil(options, wanted) {
  for (const seed of seeds(5000)) {
    const result = openNow(seed, options());
    if (wanted(result.events, result.state)) return result;
  }
  return assert.fail('no container has that');
}

const gunStack = (id, rarity) => ({ id, n: 1, inst: makeGun({ uid: 1000 }, { rng: 1 }, id, rarity) });
const atLevel12 = (s) => { s.xp = LEVEL_12; };

test('found guns take space and come home', () => {
  const { state, events } = openUntil(
    () => ({ type: 'safe', area: 3, change: atLevel12 }),
    (all, { run }) => run.pack.stacks.some(({ id }) => id === 'arifle'),
  );
  const { inst } = state.run.pack.stacks.find(({ id }) => id === 'arifle');
  const event = ofType(events, 'identified').find(({ id }) => id === 'arifle');
  assert.deepEqual(event, { type: 'identified', from: 1, id: 'arifle', n: 1, rarity: inst.rarity, inst, kept: 1, left: 0, dropped: event.dropped });
  assert.ok(isValid(state.run.pack));
  assert.deepEqual(state.run.found.equipment, undefined);
  finishRun(state, 'out');
  assert.deepEqual([state.equipment, state.last.equipment], [[inst], [inst]]);
  assert.notEqual(state.last.equipment[0], inst, 'the summary is a snapshot');
});

test('a gun dropped for something rarer is in the event, and in neither the summary nor storage', () => {
  const { state, events } = openUntil(
    () => ({ type: 'cabinet', area: 3, change: atLevel12, pack: bag(3, 2, gunStack('smg', 0)) }),
    (all) => allDropped(all).length,
  );
  const [{ inst, ...dropped }] = allDropped(events);
  assert.deepEqual([dropped.id, dropped.n, inst.id, inst.uid], ['smg', 1, 'smg', 1000]);
  assert.ok(ITEMS[dropped.kept].rarity > 0);
  finishRun(state, 'out');
  assert.deepEqual([state.equipment, state.last.equipment], [[], []]);
  assert.equal(state.last.value, Object.entries(state.last.items).reduce((sum, [id, n]) => sum + ITEMS[id].value * n, 0));
});

test('a found gun counts at its sell price, and is lost on death', () => {
  const state = crafted();
  const smg = gunStack('smg', 1);
  assert.ok(place(state.run.pack, smg));
  finishRun(state, 'dead');
  assert.deepEqual([state.equipment, state.last.equipment, state.last.value], [[], [smg.inst], sellPrice(smg.inst)]);
});

test('a rifle that does not fit a half-empty backpack does not send the runner home', () => {
  const { state, events } = openUntil(
    () => ({ type: 'safe', area: 3, change: atLevel12, pack: bag(4, 4, { id: 'bust', n: 1 }) }),
    (all, { run }) => ofType(all, 'identified').some(({ id }) => id === 'sniper') && run.pack.stacks.length === 2 && !allDropped(all).length,
  );
  assert.equal(ofType(events, 'identified').find(({ id }) => id === 'sniper').kept, 0);
  assert.equal(isFull(state.run.pack), false);
  assert.equal(state.run.leaving, null);
  assert.deepEqual(ofType(events, 'leaving'), []);
});

const onlyBeans = (events) => ofType(events, 'identified').map(({ id }) => id).join() === 'beans';

test('the runner heads out when no 1x2 is left', () => {
  const opened = (pack) => openUntil(
    () => ({ type: 'shelf', pack: pack() }),
    (all, { run }) => onlyBeans(all) && ofType(all, 'identified')[0].kept && run.pack.stacks.length > 1,
  ).state.run;
  // One square is left either way, but only next to another is it of use.
  assert.equal(opened(() => bag(3, 1, { id: 'bread', n: 5 })).leaving, 'pack');
  assert.equal(opened(() => bag(4, 1, { id: 'bread', n: 5 })).leaving, null);
});

test('a find that merges leaves a full pack no fuller, but the runner heads out all the same', () => {
  const { state, events } = openUntil(
    () => ({ type: 'shelf', pack: bag(1, 1, { id: 'beans', n: 1 }) }),
    onlyBeans,
  );
  assert.deepEqual([state.run.pack.stacks[0].n, state.run.leaving], [2, 'pack']);
  assert.equal(ofType(events, 'leaving').length, 1);
});

test('100 whole runs: bags are valid at every step and rounds, items and equipment are conserved', () => {
  const add = (counts, id, n) => { counts[id] = (counts[id] ?? 0) + n; };
  const clean = (counts) => Object.fromEntries(Object.entries(counts).filter(([, n]) => n).sort(([a], [b]) => (a < b ? -1 : 1)));
  const guns = ({ equipped }) => [equipped.primary, equipped.sidearm].filter(Boolean);
  /** What is carried: items, found equipment by uid, and each kind of round, magazine and cell with those in the guns. */
  const carried = (state) => {
    const { pack, rig } = state.run;
    const items = {};
    const supplies = {};
    for (const { id, n, inst } of pack.stacks) if (!inst) add(items, id, n);
    for (const { id, n, rounds } of [...rig.stacks, ...rig.held]) {
      add(supplies, id, n);
      for (const count of rounds ?? []) add(supplies, `rounds ${ITEMS[id].ammo}`, count);
      if (ITEMS[id].type === 'ammo') add(supplies, `rounds ${ITEMS[id].ammo}`, n);
    }
    for (const { id, loaded } of guns(state)) {
      const { ammo, tube } = GUNS[id];
      add(supplies, `rounds ${ammo}`, loaded.rounds);
      if (!tube) add(supplies, ammo === 'cell' ? 'cell' : `m_${ammo}${loaded.size === ITEMS[`m_${ammo}`].rounds ? '' : '_x'}`, 1);
    }
    return { items: clean(items), equipment: pack.stacks.flatMap(({ inst }) => inst?.uid ?? []).sort((a, b) => a - b), supplies: clean(supplies) };
  };

  const isForRig = (id) => RIG_TYPES.includes(ITEMS[id].type);
  const seen = { held: 0, guns: 0, dropped: 0, left: 0 };
  for (const seed of seeds(100)) {
    const state = seed % 2 ? strongRun(seed) : kitRun(seed, atLevel12);
    if (seed % 4 === 1) { // a full rig, with no place for the magazine in the gun
      state.equipped.primary.loaded = { size: 60, rounds: 60 };
      const stacks = [{ id: 'm_light', n: 3, rounds: [30, 30, 30] }, { id: 'medkit', n: 3 }, { id: 'bandage', n: 3 }, { id: 'tourniquet', n: 3 }];
      state.run.rig = { ...bag(4, 2, ...stacks), held: [] };
    }
    let before = carried(state);
    while (state.run) {
      const { run } = state;
      const events = stepRun(state);
      if (!state.run) break;
      assert.ok(isValid(run.pack) && isValid(run.rig), `seed ${seed}`);
      if (run.rig.held.length) seen.held += 1;
      const after = carried(state);

      const finds = ofType(events, 'identified').filter(({ id }) => ITEMS[id]?.type !== 'piece'); // those go in no bag
      const items = { ...before.items };
      const supplies = { ...before.supplies };
      let equipment = [...before.equipment];
      for (const { id, inst, kept, n, left } of finds) {
        assert.equal(kept + left, n);
        if (left) seen.left += 1;
        if (inst) {
          if (kept) equipment.push(inst.uid);
          seen.guns += kept;
        } else add(isForRig(id) ? supplies : items, id, kept);
      }
      for (const { id, n, inst } of allDropped(events)) {
        seen.dropped += 1;
        if (inst) equipment = equipment.filter((uid) => uid !== inst.uid);
        else add(isForRig(id) ? supplies : items, id, -n);
      }
      for (const { id } of ofType(events, 'ate')) add(items, id, -1);
      for (const { med } of ofType(events, 'treated')) add(supplies, med, -1);
      assert.deepEqual(after.items, clean(items), `seed ${seed}`);
      assert.deepEqual(after.equipment, equipment.sort((a, b) => a - b), `seed ${seed}`);

      for (const id of new Set([...Object.keys(supplies), ...Object.keys(after.supplies)])) {
        const [was, is] = [supplies[id] ?? 0, after.supplies[id] ?? 0];
        const { type } = ITEMS[id] ?? {};
        if (type === 'med' || type === 'mag') assert.equal(is, was, `seed ${seed}: ${id}`);
        else if (!type && !finds.length) assert.ok(run.fight || events.some(({ from }) => from === 'runner') ? is <= was : is === was, `seed ${seed}: ${id}`);
      }
      before = after;
    }
    if (!state.last.out) continue;
    assert.deepEqual(state.equipment.map(({ uid }) => uid).sort((a, b) => a - b), before.equipment);
    const kit = seed % 2 ? {} : { water: 1, bread: 1 };
    for (const [id, n] of Object.entries(before.items)) assert.equal(state.items[id] ?? 0, Math.max(0, n - (kit[id] ?? 0)), `seed ${seed}: ${id}`);
  }
  assert.ok(Object.values(seen).every((n) => n > 5), JSON.stringify(seen));
});

// --- Death ---

/** A run about to end: something of everything found, and things at home. */
function loaded() {
  const state = strongRun(4);
  Object.assign(state, { cash: 70, coins: 2, streak: 3, items: { beans: 2, r_light: 5 }, cells: [30] });
  state.equipment = [makeGear(state, state, 'boots1', 0)];
  state.run.found = { cash: 40, coins: 3 };
  assert.ok(place(state.run.pack, { id: 'oil', n: 1 }));
  assert.ok(place(state.run.pack, { id: 'smg', n: 1, inst: makeGun(state, state, 'smg', 1) }));
  return state;
}

test('death removes the pack, rig, found cash and coins and all equipped items, and nothing else', () => {
  const state = loaded();
  const before = copy(state);
  finishRun(state, 'dead');
  const { body, equipped, run, last, streak, ...rest } = state;
  assert.deepEqual(equipped, {
    primary: null, sidearm: null, helmet: null, armor: null, rig: null, backpack: null, boots: null, tool: null,
  });
  assert.equal(run, null);
  assert.equal(last.out, false);
  for (const [key, value] of Object.entries(rest)) assert.deepEqual(value, before[key], key);
});

test('death leaves every part at half HP with no injuries and resets the streak', () => {
  const state = loaded();
  Object.assign(state.body, { food: 3, water: 71, painkiller: 9 });
  Object.assign(state.body.parts.legL, { hp: 0, max: 39, bleed: 2, broken: true, zero: true });
  finishRun(state, 'dead');
  for (const [name, part] of Object.entries(state.body.parts)) {
    const max = B.body.hp[name];
    assert.deepEqual(part, { hp: max / 2, max, bleed: 0, broken: false, zero: false });
  }
  assert.deepEqual([state.body.food, state.body.water, state.body.painkiller], [50, 71, 0]);
  assert.equal(state.streak, 0);
});

/** Kills the runner by the given wound and returns the death part of the summary. */
function deathBy(change, groups = []) {
  const state = crafted({ groups });
  change(state);
  play(state);
  assert.equal(state.last.out, false);
  return state.last.death;
}
const shooters = () => [{
  id: 90, area: 0, x: 20, y: 20, done: false, guards: Array.from({ length: 6 }, () => ({ kind: 'marksman', hp: 1e6 })),
}];
const frail = (part) => (state) => {
  for (const other of Object.values(state.body.parts)) Object.assign(other, { hp: 1e6, max: 1e6 });
  Object.assign(state.body.parts[part], { hp: 1, max: 1 });
  state.orders.leaveAt = 0;
};

test('death hint names the missing item', () => {
  const bleeding = (level) => (state) => {
    state.run.rig.stacks = [];
    Object.assign(state.body.parts.chest, { hp: 0.5, bleed: level });
  };
  const bled = { cause: 'bleed', part: 'chest', by: null };
  assert.deepEqual(deathBy(bleeding(2)), { ...bled, hint: 'Heavy bleed, no tourniquet' });
  assert.deepEqual(deathBy(bleeding(1)), { ...bled, hint: 'Bleeding, no bandage' });

  const starving = (meter) => (state) => {
    state.run.pack.stacks = [];
    state.body[meter] = 0;
    state.body.parts.head.hp = 0.1;
  };
  const starved = { cause: 'starved', part: 'head', by: null };
  assert.deepEqual(deathBy(starving('water')), { ...starved, hint: 'No water left' });
  assert.deepEqual(deathBy(starving('food')), { ...starved, hint: 'No food left' });

  const shot = (part) => ({ cause: 'shot', part, by: 'marksman' });
  assert.deepEqual(deathBy(frail('head'), shooters()), { ...shot('head'), hint: 'No helmet' });
  assert.deepEqual(deathBy(frail('chest'), shooters()), { ...shot('chest'), hint: 'No armor' });
  const armored = (state) => {
    frail('chest')(state);
    state.run.stats.block.chest = 0.2;
  };
  assert.deepEqual(deathBy(armored, shooters()), { ...shot('chest'), hint: null });
});

test('running out of ammo is named for each type', () => {
  const names = {
    pistol: 'pistol rounds', arifle: 'light rounds', brifle: 'heavy rounds', pump: 'shells', lrifle: 'charge cells',
  };
  for (const [id, name] of Object.entries(names)) {
    const death = deathBy((state) => {
      frail('chest')(state);
      const gun = makeGun(state, state, id, 0);
      gun.loaded.rounds = 0;
      Object.assign(state.equipped, { primary: id === 'pistol' ? null : gun, sidearm: id === 'pistol' ? gun : null });
      state.run.rig.stacks = [];
    }, shooters());
    assert.equal(death.hint, `Ran out of ${name}`);
  }
});

test('a runner who bleeds out has lost even if the last guard just fell', () => {
  const group = { id: 90, area: 0, x: 20, y: 20, done: false, guards: [{ kind: 'drone', hp: 0.001 }] };
  const state = crafted({ groups: [group], containers: [{ x: 40, y: 20 }] });
  play(state, () => state.run.phase === 'fight');
  state.run.fight.over = 'won';
  Object.assign(state.body.parts.chest, { hp: 0.01, bleed: 2 });
  stepRun(state);
  assert.equal(state.last.out, false);
  assert.equal(state.last.death.cause, 'bleed');
});

// --- Getting out ---

test('getting out banks everything; magazines keep their rounds; part-used cells start charging', () => {
  const state = loaded();
  const { inst: found } = state.run.pack.stacks.find(({ inst }) => inst);
  state.run.pack.stacks = [{ id: 'beans', n: 4 }, { id: 'smg', n: 1, inst: found }, { id: 'oil', n: 1 }];
  state.run.rig.stacks = [
    { id: 'm_light', n: 2, rounds: [30, 11] }, { id: 'm_light_x', n: 1, rounds: [0] }, { id: 'r_light', n: 7 },
    { id: 'cell', n: 3, rounds: [20, 5, 0] }, { id: 'medkit', n: 1 },
  ];
  state.equipped.primary.loaded.rounds = 13;
  state.run.containers[0].open = true;
  const equipped = copy(state.equipped);
  const xp = state.xp;
  const summary = finishRun(state, 'out');

  assert.deepEqual(state.items, { beans: 6, r_light: 5 + 7, oil: 1, m_light: 2, m_light_x: 1, cell: 1, medkit: 1 });
  assert.deepEqual(state.filled, { m_light: [30, 11] });
  assert.deepEqual(state.cells, [30, 450, 600]);
  assert.deepEqual([state.cash, state.coins, state.streak], [110, 5, 4]);
  assert.equal(state.equipment.length, 2);
  assert.deepEqual(state.equipment[1], found);
  assert.deepEqual(state.equipped, equipped);
  assert.equal(state.run, null);

  const reward = Math.round(B.xp.extract * 1.4); // 10% more for each of 4 runs in a row
  assert.equal(state.xp - xp, reward);
  assert.equal(state.last, summary);
  // Only what the runner gained: three beans, three light magazines and 150 light rounds went in.
  assert.deepEqual(summary, {
    map: 'blocks', out: true, items: { beans: 1, oil: 1, m_light_x: 1, cell: 3 }, equipment: [found], cash: 40, coins: 3, streakCoins: 0,
    value: 1 + 40 + 30 + 3 * 30 + 64, xp: reward, kills: 0, seconds: 0, leaving: null, tooDangerous: false, onlyLocks: false, rooms: [], death: null,
    level: null, streak: 4, lost: [],
  });
  assert.notEqual(summary.equipment[0], state.equipment[1], 'the summary is a snapshot');
});

test('the extraction bonus stops at double', () => {
  const state = kitRun(1, (s) => { s.streak = 50; });
  state.run.containers[0].open = true;
  finishRun(state, 'out');
  assert.equal(state.xp, 2 * B.xp.extract);
});

test('an empty trip gives no extraction XP and leaves the streak alone, but still banks', () => {
  const state = kitRun(1, (s) => { s.streak = 2; });
  state.equipped.sidearm.loaded.rounds = 1;
  state.run.rig.stacks = [];
  state.run.pack.stacks.push({ id: 'oil', n: 1 });
  play(state); // low on ammo, so straight back out
  assert.equal(state.last.out, true);
  assert.equal(state.last.leaving, 'ammo');
  assert.deepEqual([state.xp, state.last.xp, state.streak, state.coins], [0, 0, 2, 0]);
  assert.deepEqual(state.items, { oil: 1 });
});

test('one opened container or one beaten group is enough for the extraction reward', () => {
  for (const change of [(run) => { run.containers[0].open = true; }, (run) => { run.groups[0].done = true; }]) {
    const state = kitRun();
    change(state.run);
    finishRun(state, 'out');
    const reward = Math.round(B.xp.extract * 1.1);
    assert.deepEqual([state.xp, state.last.xp, state.streak], [reward, reward, 1]);
  }
});

test('every third extraction in a row pays one ghost coin, kept apart from coins found', () => {
  const state = newState(1, 0);
  const trip = (how, opened = true) => {
    beginRun(state, 'blocks', kitSupplies());
    state.run.containers[0].open = opened;
    state.run.found.coins = 2;
    const before = state.coins;
    const { coins, streakCoins } = finishRun(state, how);
    assert.equal(coins, 2);
    assert.equal(state.coins - before, how === 'out' ? 2 + streakCoins : 0);
    return streakCoins;
  };
  assert.deepEqual([1, 2, 3].map(() => trip('out')), [0, 0, 1]);
  assert.equal(trip('out', false), 0, 'an empty trip must not pay again');
  assert.equal(state.streak, 3);
  assert.deepEqual([4, 5, 6].map(() => trip('out')), [0, 0, 1]);
  assert.equal(trip('dead'), 0);
  assert.deepEqual([1, 2, 3].map(() => trip('out')), [0, 0, 1]);
});

test('unused kit supplies are not banked, but anything beyond them is', () => {
  const state = kitRun();
  finishRun(state, 'out');
  assert.deepEqual(state.items, {});

  const lucky = kitRun();
  lucky.items = { bandage: 5 };
  lucky.run.rig.stacks = [{ id: 'r_pistol', n: 30 }, { id: 'm_pistol', n: 1, rounds: [10] }, { id: 'bandage', n: 3 }];
  lucky.run.pack.stacks = [{ id: 'water', n: 2 }];
  finishRun(lucky, 'out');
  assert.deepEqual([lucky.items, lucky.filled], [{ bandage: 7, m_pistol: 1, water: 1 }, { m_pistol: [4] }]);
});

test('every container type has a name for the Now line', () => {
  for (const { name } of Object.values(CONTAINERS)) assert.match(name, /^[^AEIOU]/);
  for (const { place } of areas) assert.ok(place);
});

test('the summary gives the level reached, the streak, and on death the equipment worn', () => {
  const state = kitRun(1, (home) => { home.streak = 4; });
  state.run.containers[0].open = true;
  state.xp = xpToNext(1);
  const { level, streak, lost } = finishRun(state, 'out');
  assert.deepEqual([level, streak, lost], [2, 5, []]);

  const dead = kitRun(1, (home) => { home.streak = 4; });
  dead.body.parts.chest.hp = 0;
  const summary = finishRun(dead, 'dead');
  assert.deepEqual([summary.level, summary.streak], [null, 0]);
  assert.deepEqual(summary.lost, [{ id: 'pistol', rarity: 0 }, { id: 'backpack1', rarity: 0 }, { id: 'boots1', rarity: 0 }]);
});
