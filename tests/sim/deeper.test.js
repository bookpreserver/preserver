// Runs that gather pieces and go into inner rooms. What rooms are and where things lie is in rooms.test.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import B from '../../src/data/balance.js';
import { ITEMS } from '../../src/data/items.js';
import { MAPS } from '../../src/data/maps.js';
import { bagWith, isFull, place } from '../../src/sim/grid.js';
import { go, setDeeper } from '../../src/sim/home.js';
import { leftText, skippedText } from '../../src/sim/nowText.js';
import { chance, int, next, pick } from '../../src/sim/rng.js';
import { isOutside, isPiece, missing, verdict } from '../../src/sim/rooms.js';
import { stepRun } from '../../src/sim/run.js';
import { newSearch } from '../../src/sim/search.js';
import { roomsView } from '../../src/sim/watch.js';
import { load, save } from '../../src/state/save.js';
import { prepare, SCENARIOS } from '../../tools/simulate.js';

const { areas, exit } = MAPS.blocks;
const ROOMS = Object.fromEntries(areas.flatMap(({ rooms }, area) => rooms.map((room) => [room.id, { ...room, area }])));
const LIMIT = 60 * 15; // seconds no run comes near
const copy = (value) => JSON.parse(JSON.stringify(value));
const ofType = (events, type) => events.filter((event) => event.type === type);
const READY = Object.fromEntries(['kit', 'mid', 'late', 'midMastered', 'lateTool'].map((name) => [name, prepare(SCENARIOS[name])]));
const PUSHOVER = { kind: 'contractor', hp: 1 };

/**
 * A strong runner on a run with only these `containers` and `groups` outside, in the Depot if they don't say, and one weak
 * guard in each room. `pieces` are in hand already. `change` gets the state before it goes on.
 */
function out({ deeper = 'healthy', containers = [], groups = [], pieces = {}, pos = [20, 70], area = 2, change = () => {}, scenario = 'late' } = {}) {
  const state = copy(READY[scenario]);
  assert.ok(setDeeper(state, deeper).ok);
  assert.ok(go(state, 'blocks').ok);
  const { run } = state;
  const inRooms = { containers: run.containers.filter(({ room }) => room), groups: run.groups.filter(({ room }) => room) };
  for (const group of inRooms.groups) group.guards = [{ ...PUSHOVER }];
  run.containers = [...containers.map((box, i) => ({ id: 900 + i, area, type: 'shelf', open: false, ...box })), ...inRooms.containers];
  run.groups = [...groups.map((group, i) => ({ id: 950 + i, area, done: false, guards: [{ ...PUSHOVER }], ...group })), ...inRooms.groups];
  Object.assign(run, { pos: [...pos], area, pieces: { ...pieces } });
  change(state);
  return state;
}

/** Steps until the run ends or `until` holds, and returns every event. */
function play(state, until = () => false, onTick = () => {}) {
  const events = [];
  while (state.run && !until(state, events)) {
    assert.ok(state.run.t < LIMIT, 'the run never ended');
    events.push(...stepRun(state));
    if (state.run) onTick(state, events);
  }
  return events;
}

const doors = (events) => ofType(events, 'door').map(({ room }) => room);
const skips = (events) => ofType(events, 'skippedRoom').map(({ room, why }) => `${room} ${why}`);
const leaving = (events) => ofType(events, 'leaving').map(({ reason }) => reason);
const takeMeds = ({ run }) => { run.rig.stacks = run.rig.stacks.filter(({ id }) => ITEMS[id].type !== 'med'); };
const setHealth = ({ body }, share) => { for (const part of Object.values(body.parts)) part.hp = part.max * share; };
/** Takes every loose round and spare magazine, and leaves a share of a load in each gun. */
function setAmmo({ run, equipped }, share) {
  run.rig.stacks = run.rig.stacks.filter(({ id }) => ITEMS[id].type === 'med');
  for (const gun of [equipped.primary, equipped.sidearm]) gun.loaded.rounds = Math.floor(gun.loaded.size * share);
}
/** Fills the pack with things worth next to nothing, a full stack in every square. */
const fillPack = ({ run: { pack } }) => {
  pack.stacks = [];
  while (place(pack, { id: 'cloth', n: ITEMS.cloth.stack }));
};

// --- Pieces ---

test('a piece goes to its room\'s count, takes no space and is gone when the run ends', () => {
  const state = out({ containers: [{ x: 21, y: 70, pieces: 2 }, { x: 25, y: 70, pieces: 1, type: 'crate' }], deeper: 'always', change: takeMeds });
  const points = state.skills.loot;
  const views = [];
  const events = play(state, () => false, ({ run }) => {
    for (const { stacks } of [run.pack, run.rig]) assert.ok(!stacks.some(isPiece));
    views.push(roomsView(state).find(({ id }) => id === 'armory').have);
  });
  assert.deepEqual(ofType(events, 'piece'), [1, 2, 3].map((have) => ({ type: 'piece', room: 'armory', have, need: 3 })));
  const found = ofType(events, 'identified').filter(isPiece);
  assert.deepEqual(found.map(({ id, kept, left, dropped }) => [id, kept, left, dropped]), Array(3).fill(['fuse', 1, 0, []]));
  assert.deepEqual([...new Set(views)], [0, 1, 2, 3]);
  assert.ok(state.skills.loot > points);
  const { fuse } = { ...state.items, ...state.seen, ...state.last.items, ...state.last.rooms[0].finds.items };
  assert.equal(fuse, undefined);
  assert.equal(state.run, null);
});

test('guards drop the pieces they carry, and one more than needed is taken without news', () => {
  const state = out({ groups: [{ x: 22, y: 70, pieces: 1 }], containers: [{ x: 21, y: 60 }], pieces: { armory: 2 } });
  assert.deepEqual(ofType(play(state), 'piece'), [{ type: 'piece', room: 'armory', have: 3, need: 3 }]);
  const spare = out({ containers: [{ x: 21, y: 70, pieces: 1 }], pieces: { armory: 3 }, change: ({ body }) => { body.parts.armL.bleed = 1; } });
  const { run } = spare;
  takeMeds(spare);
  assert.deepEqual(ofType(play(spare), 'piece'), []);
  assert.equal(run.pieces.armory, 4);
  assert.equal(missing(run, 'armory'), 0);
});

test('a container too full for all it holds never leaves out a piece', () => {
  const items = [...Array.from({ length: 30 }, () => ({ id: 'cloth', n: 1 })), { id: 'fuse', n: 1 }, { id: 'fuse', n: 1 }];
  for (const size of [[3, 2], [4, 2], [5, 4]]) {
    const { stacks } = newSearch({ from: 1, group: null }, { items, equipment: [] }, size);
    assert.equal(stacks.filter(isPiece).length, 2);
    assert.ok(stacks.length < items.length);
  }
});

test('a piece does not send a runner home for a full backpack', () => {
  const state = out({ containers: [{ x: 21, y: 70 }], pieces: { armory: 1 }, change: fillPack });
  const { run } = state;
  const at = (id) => ({ id, n: 1, known: false, fate: null });
  const search = { from: 900, group: null, w: 2, h: 1, stacks: [{ ...at('fuse'), x: 0, y: 0 }], next: 0 };
  run.containers[0].open = true;
  Object.assign(run, { search, phase: 'identify', timer: 0 });
  const events = stepRun(state);
  assert.ok(isFull(run.pack));
  assert.deepEqual([leaving(events), events[0].type, run.search.stacks[0].fate], [['clear'], 'identified', 'kept'], 'there is only nothing left to open');
});

test('with "Never" pieces stay where they are, unseen', () => {
  const state = out({ containers: [{ x: 21, y: 70, pieces: 3 }], deeper: 'never' });
  const { run } = state;
  const events = play(state, ({ run: now }) => now.leaving);
  assert.ok(ofType(events, 'opened').length && !ofType(events, 'identified').some(isPiece) && !ofType(events, 'piece').length);
  assert.deepEqual([run.pieces, run.containers[0].pieces], [{}, 3]);
  for (const { status, why } of roomsView(state)) assert.deepEqual([status, why], ['skipped', 'never']);
});

test('with a piece in hand the runner finishes the area first', () => {
  const containers = [
    { x: 21, y: 70, pieces: 1 }, { x: 62, y: 84, pieces: 1 }, { x: 8, y: 56, pieces: 1 },
    { x: 78, y: 60, area: 3 }, { x: 62, y: 35, area: 0 }, // in a harder area and an easier one, near the way
  ];
  const state = out({ containers });
  const { run } = state;
  state.xp = 50000; // opens every area
  run.startXp = state.xp;
  const order = [];
  play(state, () => false, (_, events) => {
    const { container } = events.findLast(({ type }) => type === 'opened') ?? {};
    if (container && order.at(-1) !== container) order.push(container);
  });
  assert.deepEqual(order.slice(0, 3).sort(), [900, 901, 902]);
  const armory = run.containers.filter(({ room }) => room === 'armory').map(({ id }) => id);
  assert.ok(armory.includes(order[3]), 'and then the room');

  // One short: on to another area, as without rooms.
  const short = out({ containers: [{ x: 21, y: 70, pieces: 1 }, { x: 78, y: 60, area: 3 }] });
  Object.assign(short, { xp: 50000 });
  short.run.startXp = short.xp;
  assert.deepEqual(ofType(play(short), 'opened').map(({ container }) => container), [900, 901]);
});

// --- The door ---

test('with the last piece the runner goes to the door, opens it, fights, loots everything and heads out', () => {
  const state = out({ containers: [{ x: 21, y: 70, pieces: 1 }, { x: 50, y: 60 }], pieces: { armory: 2 } });
  const { run } = state;
  const texts = [];
  const statuses = [];
  const note = (list, value) => { if (list.at(-1) !== value) list.push(value); };
  const events = play(state, () => false, () => {
    note(texts, run.now);
    note(statuses, roomsView(state).find(({ id }) => id === 'armory').status);
  });
  assert.deepEqual(doors(events), ['armory']);
  const after = events.slice(events.findIndex(({ type }) => type === 'door'));
  const { guards, id } = run.groups.find(({ room }) => room === 'armory');
  assert.deepEqual(after[1], { type: 'fight', group: id, guards: guards.map(({ kind }) => kind) });
  assert.ok(run.containers.filter(({ room }) => room === 'armory').every(({ open }) => open));
  assert.ok(run.containers.filter(({ room }) => room && room !== 'armory').every(({ open }) => !open));
  assert.deepEqual(statuses, ['closed', 'ready', 'open', 'cleared']);
  assert.ok(texts.includes('Heading for the Armory') && texts.some((text) => /^Searching a .* in the Armory$/.test(text)));
  const reason = isFull(run.pack) ? 'pack' : 'room';
  assert.deepEqual([leaving(events), state.last.leaving], [[reason], reason]);
  assert.equal(state.last.out, true);
  assert.deepEqual(state.last.rooms.map(({ id: room }) => room), ['armory']);
});

test('who leaves after a room says which one they cleared, also in the summary', () => {
  const state = out({
    pieces: { armory: 3 },
    change: ({ run }) => { run.containers = run.containers.filter(({ room }) => room !== 'armory'); run.pack.stacks = []; },
  });
  const texts = new Set();
  const events = play(state, () => false, ({ run }) => texts.add(run.now));
  assert.deepEqual([doors(events), leaving(events)], [['armory'], ['room']]);
  assert.ok(texts.has('Heading out: cleared the Armory'));
  assert.equal(leftText(state.last.leaving, state.last), 'Headed out: cleared the Armory');
});

test('the summary says what came out of each room, and only what the runner still has', () => {
  const state = out({ pieces: { office: 2 }, area: 0, pos: [32, 20], scenario: 'mid' });
  const { run } = state;
  const got = {};
  const money = { cash: 0, coins: 0 };
  const events = play(state, ({ run: now }) => now.leaving, () => {});
  for (const event of events) {
    if (event.type === 'identified' && !event.inst) got[event.id] = (got[event.id] ?? 0) + event.kept;
    if (event.type === 'opened' || event.type === 'looted') for (const key of ['cash', 'coins']) money[key] += event[key];
  }
  assert.ok(money.cash > 0);
  const dropped = run.pack.stacks.find(({ id, inst }) => !inst && got[id] && !run.brought.pack.some((each) => each.id === id));
  run.pack.stacks.splice(run.pack.stacks.indexOf(dropped), 1);
  play(state);
  const [{ id, finds }, ...others] = state.last.rooms;
  assert.deepEqual([id, others, finds.cash, finds.coins], ['office', [], money.cash, money.coins]);
  assert.equal(finds.items[dropped.id] ?? 0, got[dropped.id] - dropped.n);
  for (const [item, n] of Object.entries(finds.items)) assert.ok(n > 0 && n <= got[item] && n <= state.last.items[item], item);
});

test('the door opens with the last piece, also with a full backpack', () => {
  const state = out({ containers: [{ x: 21, y: 70, pieces: 1, type: 'crate' }, { x: 50, y: 60 }], pieces: { armory: 2 }, change: fillPack });
  const { run } = state;
  const events = play(state);
  assert.deepEqual(doors(events), ['armory']);
  assert.ok(run.containers.filter(({ room }) => room === 'armory').every(({ open }) => open), 'a full backpack does not end the search');
  assert.ok(!run.containers.find(({ id }) => id === 901).open);
  assert.deepEqual([state.last.leaving, state.last.out], ['pack', true]);

  // Without the last piece they go home, as ever.
  const without = out({ containers: [{ x: 21, y: 70, type: 'crate' }, { x: 8, y: 56, pieces: 1 }], pieces: { armory: 2 }, change: fillPack });
  play(without);
  assert.deepEqual([without.last.leaving, without.last.rooms], ['pack', []]);
});

test('found on the way out, the last piece turns the runner back unless hurt, worn or low on ammo', () => {
  const expected = { pack: true, supplies: true, clear: true, hurt: false, worn: false, ammo: false };
  for (const deeper of ['healthy', 'always']) {
    for (const [reason, turns] of Object.entries(expected)) {
      const state = out({
        deeper, containers: [{ x: 30, y: 70, pieces: 1 }], pieces: { armory: 2 },
        change: ({ run }) => Object.assign(run, { leaving: reason, leftFrom: [...run.pos], leftAt: 0 }),
      });
      const { run } = state;
      const events = play(state);
      assert.ok(ofType(events, 'piece').length, reason);
      assert.deepEqual(doors(events), turns ? ['armory'] : [], `${deeper}, ${reason}`);
      assert.deepEqual(skips(events), turns ? [] : [`armory ${reason === 'ammo' ? 'ammo' : 'hurt'}`], reason);
      assert.equal(state.last.leaving, isFull(run.pack) && turns ? 'pack' : reason);
      assert.equal(state.last.out, true);
    }
  }
});

test('who turned back and can no longer go in heads out for the reason they had', () => {
  const state = out({
    containers: [{ x: 30, y: 70, pieces: 1 }, { x: 45, y: 60 }], pieces: { armory: 2 },
    change: ({ run }) => Object.assign(run, { leaving: 'supplies', leftFrom: [...run.pos], leftAt: 0 }),
  });
  play(state, ({ run }) => run.turnedBack && run.phase === 'walk');
  assert.equal(state.run.target, 'armory');
  takeMeds(state);
  state.body.parts.armL.bleed = 1;
  const events = play(state);
  assert.deepEqual([doors(events), skips(events), leaving(events)], [[], ['armory hurt'], ['supplies']]);
});

/** What may keep a runner out, each on its own. */
const CONDITIONS = {
  fit: () => {},
  hurt: (state) => { takeMeds(state); state.body.parts.chest.hp = state.body.parts.chest.max * 0.34; },
  bleeding: (state) => { takeMeds(state); state.body.parts.armL.bleed = 1; },
  weak: (state) => { takeMeds(state); state.run.brought.rig = []; setHealth(state, B.deeper.health - 0.01); },
  worn: (state) => { takeMeds(state); setHealth(state, B.run.worn.health - 0.01); },
  dry: ({ run, body }) => { run.pack.stacks = []; body.water = 0; },
  starved: ({ run, body }) => { run.pack.stacks = []; body.food = 0; },
  ammo: (state) => setAmmo(state, 0.9),
  shortInOne: (state) => { setAmmo(state, 1); state.equipped.sidearm.loaded.rounds -= 1; },
  danger: ({ run }) => { run.groups.find(({ room }) => room === 'armory').guards = Array(4).fill({ kind: 'warden', hp: 950 }); },
};
const WHY = { hurt: 'hurt', bleeding: 'hurt', weak: 'hurt', worn: 'hurt', dry: 'supplies', starved: 'supplies', ammo: 'ammo', shortInOne: 'ammo', danger: 'danger' };

test('each setting goes in, or stays out, for the stated reason', () => {
  for (const deeper of ['always', 'healthy', 'never']) {
    for (const [name, change] of Object.entries(CONDITIONS)) {
      const expected = deeper === 'never' ? 'never' : name === 'fit' || (deeper === 'always' && name !== 'hurt') ? 'go' : WHY[name];
      const state = out({ deeper, pieces: { armory: 3 }, change });
      assert.equal(verdict(state, 'armory'), expected, `${deeper}, ${name}`);
      const events = play(state, ({ run }, all) => run.target === 'exit' || doors(all).length);
      const isOut = expected !== 'go';
      assert.deepEqual(doors(events), isOut ? [] : ['armory'], `${deeper}, ${name}`);
      if (deeper === 'never') continue;
      assert.deepEqual(skips(events), isOut ? [`armory ${expected}`] : [], `${deeper}, ${name}`);
      const { status, why } = roomsView(state).find(({ id }) => id === 'armory');
      assert.deepEqual([status, why], isOut ? ['skipped', expected] : ['open', null], `${deeper}, ${name}`);
    }
  }
});

test('food and water only keep a runner out once one is at 0 with nothing to take for it, and they say which', () => {
  for (const [meter, item] of [['water', 'water'], ['food', 'beans']]) {
    const at = (value, stacks = []) => out({
      pieces: { armory: 3 },
      change: ({ run, body }) => { run.pack.stacks = []; for (const stack of stacks) place(run.pack, stack); body[meter] = value; },
    });
    assert.equal(verdict(at(5), 'armory'), 'go', 'low');
    const supplied = at(0, [{ id: item, n: 1 }]);
    assert.equal(verdict(supplied, 'armory'), 'go', 'they eat or drink first');
    assert.deepEqual(doors(play(supplied, (_, all) => doors(all).length)), ['armory']);
    const state = at(0);
    const texts = new Set();
    const events = play(state, () => false, ({ run }) => texts.add(run.now));
    assert.deepEqual([doors(events), skips(events), leaving(events)], [[], ['armory supplies'], ['supplies']]);
    assert.ok(texts.has(`Skipping the Armory: out of ${meter}`), [...texts].join(', '));
  }
});

test('a full reload for every gun: two with the same ammo need two, and loose rounds need a place in a magazine', () => {
  const { rounds } = ITEMS.m_pistol;
  const armed = (primary, sidearm, rig) => {
    const state = out({ pieces: { armory: 3 }, change: (each) => setAmmo(each, 1) });
    Object.assign(state.equipped.primary, { id: 'smg', loaded: primary });
    Object.assign(state.equipped.sidearm, { id: 'pistol', loaded: sidearm });
    for (const stack of rig) assert.ok(place(state.run.rig, stack));
    return verdict(state, 'armory');
  };
  const part = () => ({ size: rounds, rounds: 5 });
  assert.equal(armed(part(), part(), [{ id: 'm_pistol', n: 1, rounds: [rounds] }]), 'ammo', 'one spare for both');
  assert.equal(armed(part(), part(), [{ id: 'm_pistol', n: 2, rounds: [rounds, rounds] }]), 'go');
  assert.equal(armed(part(), part(), [{ id: 'r_pistol', n: 2 * rounds }]), 'go', 'loaded into the magazines they have');
  assert.equal(armed(part(), null, [{ id: 'r_pistol', n: 2 * rounds }]), 'ammo', 'no magazine for the second');
  assert.equal(armed(null, null, [{ id: 'r_pistol', n: 2 * rounds }]), 'ammo');
});

test('verdict: missing pieces and rooms that are done', () => {
  const state = out({ pieces: { armory: 2 } });
  assert.deepEqual([verdict(state, 'armory'), verdict(state, 'archive')], ['missing', 'missing']);
  Object.assign(state.run.rooms.find(({ id }) => id === 'armory'), { open: true });
  assert.equal(verdict(state, 'armory'), 'done');
});

test('treating and loading come before the decision, and make the runner fit if they can', () => {
  const state = out({
    pieces: { armory: 3 },
    change: (each) => {
      setHealth(each, 0.45);
      each.body.parts.armL.bleed = 1;
      each.equipped.primary.loaded.rounds = 0;
      const { rig } = each.run;
      for (const stack of rig.stacks) if (ITEMS[stack.id].type === 'mag') stack.rounds.fill(0);
    },
  });
  assert.equal(verdict(state, 'armory'), 'go', 'as they will be');
  const phases = [];
  const events = play(state, (_, all) => doors(all).length, ({ run }) => { if (phases.at(-1) !== run.phase) phases.push(run.phase); });
  assert.deepEqual([doors(events), skips(events)], [['armory'], []]);
  assert.ok(phases.includes('treat') && phases.includes('refill'));
  const { primary } = state.equipped;
  assert.ok(primary.loaded.rounds === primary.loaded.size && Object.values(state.body.parts).every(({ bleed }) => !bleed));
});

test('who cannot be made fit says so at once, not after loading', () => {
  const state = out({
    pieces: { armory: 3 }, containers: [{ x: 50, y: 60 }],
    change: (each) => {
      takeMeds(each);
      setHealth(each, 0.4);
      for (const stack of each.run.rig.stacks) if (ITEMS[stack.id].type === 'mag') stack.rounds.fill(0);
    },
  });
  const events = play(state, ({ run }) => run.phase !== 'walk');
  assert.deepEqual([state.run.phase, skips(events)], ['refill', ['armory hurt']]);
  play(state, ({ run }) => run.phase === 'walk');
  assert.equal(state.run.now, 'Skipping the Armory: too hurt');
});

test('the Now line says why a door is skipped for a while, then goes on, and says it again only for another reason', () => {
  const state = out({ pieces: { armory: 3 }, containers: [{ x: 58, y: 56 }, { x: 8, y: 56 }], change: (each) => { CONDITIONS.danger(each); takeMeds(each); } });
  const seconds = {};
  const events = play(state, ({ run }) => run.leaving, ({ run }) => {
    seconds[run.now] = (seconds[run.now] ?? 0) + B.tick;
    if (run.t > 12) state.body.parts.armL.bleed = 1;
  });
  assert.deepEqual(skips(events), ['armory danger', 'armory hurt']);
  for (const why of ['too dangerous inside', 'too hurt']) {
    const shown = seconds[`Skipping the Armory: ${why}`];
    assert.ok(shown >= B.deeper.tell - 0.2 && shown <= B.deeper.tell + 1.2, `${why}: ${shown}`);
  }
  for (const why of ['hurt', 'supplies', 'ammo', 'danger', 'never']) assert.equal(typeof skippedText(why, state.body), 'string');
});

test('a door that was skipped is opened once the reason is gone', () => {
  const state = out({
    pieces: { armory: 3 }, containers: [{ x: 21, y: 70 }, { x: 50, y: 60 }],
    change: (each) => { takeMeds(each); each.body.parts.armL.bleed = 1; },
  });
  const events = play(state, ({ run }) => run.phase === 'open');
  state.run.rig.stacks = bagWith([state.run.rig.w, state.run.rig.h], [...state.run.rig.stacks.map(({ x, y, turned, ...stack }) => stack), { id: 'bandage', n: 1 }]).stacks;
  events.push(...play(state));
  assert.deepEqual([skips(events), doors(events)], [['armory hurt'], ['armory']]);
});

// --- Inside ---

test('hurt inside: the runner leaves at once', () => {
  const state = out({ pieces: { armory: 3 }, deeper: 'always' });
  const { run } = state;
  play(state, () => run.room && run.search && run.phase === 'identify');
  takeMeds(state);
  state.body.parts.chest.hp = 5;
  const events = play(state);
  const inside = run.containers.filter(({ room }) => room === 'armory');
  assert.deepEqual(leaving(events), ['hurt']);
  assert.ok(ofType(events, 'identified').length <= 1 && ofType(events, 'opened').length === 0 && inside.some(({ open }) => !open));
  assert.deepEqual([state.last.out, state.last.leaving], [true, 'hurt']);
});

test('the Evidence room leads to the Black archive, by the same rules', () => {
  const visit = (deeper, change = () => {}) => {
    const state = out({ deeper, pieces: { evidence: 3 }, area: 3, pos: [100, 70], change: ({ run }) => {
      const key = [...run.containers, ...run.groups].find(({ room, pieces }) => room === 'evidence' && pieces);
      delete key.pieces;
      run.containers.find(({ room }) => room === 'evidence').pieces = 1;
    } });
    const { run } = state;
    const events = play(state, (_, all) => doors(all).length);
    change(state);
    events.push(...play(state));
    return { state, run, events };
  };
  for (const deeper of ['healthy', 'always']) {
    const { state, run, events } = visit(deeper);
    assert.deepEqual([doors(events), skips(events)], [['evidence', 'archive'], []]);
    assert.ok(run.containers.filter(({ room }) => ['evidence', 'archive'].includes(room)).every(({ open }) => open));
    assert.ok(state.last.out);
    assert.deepEqual(state.last.rooms.map(({ id }) => id), ['evidence', 'archive']);
    const total = { ...state.last.items };
    for (const { finds } of state.last.rooms) for (const [id, n] of Object.entries(finds.items)) total[id] -= n;
    assert.ok(Object.values(total).every((n) => n >= 0), 'nothing counts for both');
  }
  const wardens = ({ run }) => { run.groups.find(({ room }) => room === 'archive').guards = Array(3).fill({ kind: 'warden', hp: 950 }); };
  const skipped = visit('healthy', wardens);
  assert.deepEqual([doors(skipped.events), skips(skipped.events)], [['evidence'], ['archive danger']]);
  assert.ok(skipped.run.containers.filter(({ room }) => room === 'evidence').every(({ open }) => open), 'the rest of the room comes first');
  assert.ok(skipped.state.last.out);
  // With a full backpack the key is kept, and the runner goes on.
  const full = visit('healthy', fillPack);
  assert.deepEqual([doors(full.events), full.state.last.leaving], [['evidence', 'archive'], 'pack']);
});

test('guards in a room notice only who is inside, and those outside nobody who is', () => {
  const [x, y] = ROOMS.office.door;
  const state = out({ pos: [x, y + 1.5], area: 0, containers: [{ x: 50, y: 35, area: 0 }] });
  stepRun(state);
  assert.equal(state.run.fight, null, 'right behind the door');
  const inside = out({ pieces: { office: 2 }, pos: [x, y + 2], area: 0, change: ({ run }) => { run.groups = run.groups.filter(({ room }) => room !== 'office'); } });
  const events = play(inside, ({ run }) => run.room);
  inside.run.groups.push({ id: 990, area: 0, x, y: y + 2, done: false, guards: [{ ...PUSHOVER }] });
  events.push(...play(inside, ({ run }) => run.leaving));
  assert.deepEqual(ofType(events, 'fight'), []);
});

// --- Turning back, turning down and what the runner says ---

/** Leaves nothing and nobody in a room. */
const clearRoom = (run, id) => { for (const key of ['containers', 'groups']) run[key] = run[key].filter(({ room }) => room !== id); };
const group = (run, x, y, extra = {}) => run.groups.push({ id: 980 + run.groups.length, area: 2, x, y, post: { x, y, from: 0 }, done: false, guards: [{ ...PUSHOVER }], ...extra });
/** A container being searched, with these things in it, each in a place of its own. */
function searching(state, ids) {
  const { run } = state;
  Object.assign(run.containers[0], { open: true, pieces: 0 });
  const stacks = ids.map((item, x) => ({ n: 1, known: false, fate: null, x, y: 0, ...(typeof item === 'string' ? { id: item } : item) }));
  run.search = { from: run.containers[0].id, group: null, w: ids.length, h: 1, stacks, next: 0 };
  Object.assign(run, { phase: 'identify', timer: 0, pos: [run.containers[0].x, run.containers[0].y] });
}

test('who turned back after clearing a room and is wounded again still heads out for that room, saved or not', () => {
  const data = {};
  const store = { getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = value; } };
  let state = out({ area: 3, pos: [100, 70], pieces: { evidence: 3, archive: 1 }, containers: [{ x: 88, y: 86 }, { x: 110, y: 60 }], change: ({ run }) => clearRoom(run, 'evidence') });
  const events = [];
  const texts = new Set();
  const on = (until) => {
    for (let n = 0; state.run && !until(state.run); n++) {
      assert.ok(n < LIMIT * 10);
      events.push(...stepRun(state));
      if (state.run) texts.add(state.run.now);
      save(store, state);
      const back = load(store, 0);
      assert.equal(back.note, null);
      state = back.state;
    }
  };
  on((run) => run.room === 'evidence');
  takeMeds(state);
  state.body.parts.armL.bleed = 1;
  on((run) => run.leaving && !run.room);
  assert.ok(place(state.run.rig, { id: 'bandage', n: 1 }));
  on((run) => run.turnedBack && run.phase === 'walk');
  assert.deepEqual([state.run.turnedBack, state.run.target], ['room', 'archive']);
  state.body.parts.armR.bleed = 1;
  on(() => false);
  assert.deepEqual([doors(events), leaving(events), skips(events)], [['evidence'], ['room', 'room'], ['archive hurt', 'archive hurt']]);
  assert.ok(texts.has('Heading out: cleared the Evidence room'));
  assert.equal(state.last.out, true);
  assert.equal(leftText(state.last.leaving, state.last), 'Headed out: cleared the Evidence room');
});

test('guards near during a search on the way out do not send anyone to a door they would not go through', () => {
  for (const deeper of ['healthy', 'always']) {
    for (const why of ['ammo', 'worn']) {
      const state = out({
        deeper, containers: [{ x: 30, y: 70 }], pieces: { armory: 2 },
        change: ({ run }) => Object.assign(run, { leaving: why, leftFrom: [30, 70], leftAt: 0 }),
      });
      const { run } = state;
      searching(state, ['fuse', 'cloth', 'cloth']);
      stepRun(state);
      assert.deepEqual([run.phase, run.pieces.armory], ['identify', 3]);
      group(run, 39.8, 70);
      const events = stepRun(state);
      assert.deepEqual([run.leaving, run.turnedBack, run.target], [why, null, 'exit'], `${deeper}, ${why}`);
      events.push(...play(state));
      assert.deepEqual([doors(events), skips(events), state.last.leaving], [[], [`armory ${why === 'ammo' ? 'ammo' : 'hurt'}`], why]);
    }
  }
  const state = out({ deeper: 'always', pieces: { armory: 3 } });
  state.run.turnedBack = 'ammo';
  assert.equal(verdict(state, 'armory'), 'ammo', 'also once they have turned back');
});

test('wounds that end a search are weighed for the door at once', () => {
  const state = out({ containers: [{ x: 30, y: 70 }], pieces: { armory: 2 } });
  searching(state, ['fuse', 'cloth', 'cloth']);
  stepRun(state);
  takeMeds(state);
  group(state.run, 35, 70);
  play(state, ({ run }) => run.fight);
  state.body.parts.chest.hp = 5;
  play(state, ({ run }) => run.phase === 'walk');
  const { status, why } = roomsView(state).find(({ id }) => id === 'armory');
  assert.deepEqual([state.run.leaving, status, why], ['hurt', 'skipped', 'hurt']);
});

test('doors are only judged once the search is over: what is needed may be right there', () => {
  const state = out({ containers: [{ x: 30, y: 70 }], pieces: { armory: 2 }, change: takeMeds });
  state.body.parts.armL.bleed = 1;
  searching(state, ['fuse', 'cloth', { id: 'bandage', n: 3 }]);
  const events = stepRun(state);
  group(state.run, 35, 70);
  events.push(...play(state, (_, all) => doors(all).length));
  assert.equal(ofType(events, 'fight').length, 1);
  assert.deepEqual([skips(events), doors(events)], [[], ['armory']]);
});

test('a filling backpack is no reason to head out while the runner will go into a room', () => {
  const state = out({ containers: [{ x: 21, y: 70 }, { x: 50, y: 60 }], pieces: { armory: 2 }, change: fillPack });
  searching(state, ['fuse', 'oil', 'gel']);
  const events = play(state);
  assert.deepEqual([doors(events), leaving(events)], [['armory'], ['pack']]);

  // Turned down after all, they still leave for it.
  const wounded = out({ containers: [{ x: 21, y: 70 }, { x: 50, y: 60 }], pieces: { armory: 2 }, change: fillPack });
  searching(wounded, ['fuse', 'sunflower']); // too large for what is left, though the pack may not be full
  const first = play(wounded, ({ run }) => run.target === 'armory');
  assert.deepEqual(leaving(first), []);
  takeMeds(wounded);
  wounded.body.parts.armL.bleed = 1;
  const rest = play(wounded);
  assert.deepEqual([doors(rest), leaving(rest), ofType(rest, 'opened')], [[], ['pack'], []]);
});

test('after a cleared room the runner heads out, also when a second one is then turned down', () => {
  for (const change of [({ run }) => { run.pack.stacks = []; }, fillPack]) {
    const state = out({ containers: [{ x: 21, y: 70 }, { x: 50, y: 60 }], pieces: { armory: 3, evidence: 3 }, change });
    clearRoom(state.run, 'armory');
    const reason = isFull(state.run.pack) ? 'pack' : 'room';
    const events = play(state, ({ run }) => run.target === 'evidence' && !run.room);
    assert.deepEqual([doors(events), leaving(events)], [['armory'], []]);
    takeMeds(state);
    state.body.parts.armL.bleed = 1;
    events.push(...play(state));
    assert.deepEqual([doors(events), skips(events), leaving(events), ofType(events, 'opened')], [['armory'], ['evidence hurt'], [reason], []]);
    assert.equal(leftText(state.last.leaving, state.last), reason === 'pack' ? 'Headed out: backpack full' : 'Headed out: cleared the Armory');
  }
});

test('rounds in magazines found in a room count for that room, like in the summary', () => {
  const state = out({ pieces: { armory: 3 } });
  const { run } = state;
  play(state, () => run.room);
  run.rig.stacks = run.rig.stacks.filter(({ id }) => ITEMS[id].type === 'med');
  const box = run.containers.find(({ room }) => room === 'armory');
  run.containers = [box, ...run.containers.filter(({ room }) => room !== 'armory')];
  searching(state, [{ id: 'm_heavy', n: 2, rounds: [12, 7] }]);
  play(state);
  const [{ finds }] = state.last.rooms;
  assert.deepEqual([finds.items.m_heavy, finds.items.r_heavy], [2, 19]);
  assert.ok(state.last.items.r_heavy >= 19);
});

test('of two doors skipped at the same moment the Now line names both, in turn', () => {
  const tough = ({ run }) => { for (const each of run.groups) if (each.room) each.guards = Array(4).fill({ kind: 'warden', hp: 950 }); };
  const state = out({ pieces: { armory: 3, evidence: 3 }, containers: [{ x: 58, y: 56 }, { x: 8, y: 56 }], change: tough });
  const shown = [];
  const seconds = {};
  play(state, () => false, ({ run }) => {
    seconds[run.now] = (seconds[run.now] ?? 0) + B.tick;
    if (run.now.startsWith('Skipping') && shown.at(-1) !== run.now) shown.push(run.now);
  });
  assert.deepEqual(shown.sort(), ['Skipping the Armory: too dangerous inside', 'Skipping the Evidence room: too dangerous inside']);
  for (const text of shown) assert.ok(seconds[text] >= B.deeper.tell - 1.2 && seconds[text] <= B.deeper.tell + 1.2, `${text}: ${seconds[text]}`);
});

test('of two rooms to go to, the one behind the room they are in comes first', () => {
  const state = out({ area: 3, pos: [100, 70], pieces: { evidence: 3, archive: 1 } });
  const events = play(state, (_, all) => doors(all).length);
  state.run.pieces.armory = 3;
  events.push(...play(state));
  assert.deepEqual(doors(events), ['evidence', 'archive', 'armory']);
});

test('guards in a room notice whoever comes in from anywhere in it', () => {
  const { door, spots } = ROOMS.armory;
  const [x, y] = spots.toSorted((a, b) => Math.hypot(b[0] - door[0], b[1] - door[1]) - Math.hypot(a[0] - door[0], a[1] - door[1]))[0];
  assert.ok(Math.hypot(x - door[0], y - door[1]) > B.run.notice);
  const state = out({ pieces: { armory: 3 }, change: ({ run }) => Object.assign(run.groups.find(({ room }) => room === 'armory'), { x, y }) });
  const events = play(state, (_, all) => doors(all).length);
  assert.equal(events.at(-1).type, 'door');
  assert.equal(stepRun(state)[0].type, 'fight');
});

test('guards on the other side of the wall do not keep a runner in a room from treating wounds', () => {
  const state = out({ pieces: { armory: 3 }, change: ({ run }) => clearRoom(run, 'armory') });
  play(state, ({ run }) => run.room && run.leaving);
  const { run } = state;
  group(run, run.pos[0], 79);
  state.body.parts.armL.bleed = 1;
  const phases = new Set();
  play(state, () => !run.room, () => { if (run.room) phases.add(run.phase); });
  assert.ok(phases.has('treat'));
});

test('the way out starts at the door, however long it took inside', () => {
  const state = out({ pieces: { armory: 3 }, change: ({ run }) => clearRoom(run, 'armory') });
  play(state, ({ run }) => run.room && run.leaving);
  const { run } = state;
  run.leftAt = run.t - B.run.wayOut.limit - 1; // as if they had been loading magazines
  group(run, 50, 84);
  const events = play(state);
  assert.deepEqual(ofType(events, 'fight'), [], 'they still go round guards');
});

test('who comes out of a door steps away from the wall before turning', () => {
  const state = out({ pieces: { armory: 3 }, change: ({ run }) => clearRoom(run, 'armory') });
  const { run } = state;
  play(state, () => run.leaving && !run.room);
  const { door } = ROOMS.armory;
  play(state, () => run.pos[0] !== door[0]);
  assert.ok(door[1] - run.pos[1] >= B.doors.step - 0.01, `turned at ${run.pos}`);
});

test('on the way out of a room the runner opens what is near the way from its door', () => {
  const state = out({ area: 3, pos: [100, 70], pieces: { evidence: 3 }, containers: [{ x: 88, y: 86, area: 3 }], change: ({ run }) => clearRoom(run, 'evidence') });
  const { run } = state;
  play(state, () => run.room && run.leaving);
  run.leftFrom = [89, 99]; // where they searched last, from where it is too far off the way
  assert.deepEqual(ofType(play(state), 'opened').map(({ container }) => container), [900]);
});

// --- Whole runs ---

const inRoom = ([x, y], { rect: [left, top, width, height] }) => (
  x > left + 1e-6 && y > top + 1e-6 && x < left + width - 1e-6 && y < top + height - 1e-6);

/** Fails if the last step went through a wall. */
function assertNoWall(from, to, room, name) {
  for (const each of Object.values(ROOMS)) {
    if (each.id === room) continue;
    for (const share of [0.25, 0.5, 0.75, 1]) assert.ok(!inRoom(from.map((n, i) => n + (to[i] - n) * share), each), `${name}: through the wall of the ${each.id} at ${to}`);
  }
  if (!room) return;
  const { rect: [left, top, width, height] } = ROOMS[room];
  const [x, y] = to;
  assert.ok(x >= left - 1e-6 && y >= top - 1e-6 && x <= left + width + 1e-6 && y <= top + height + 1e-6, `${name}: outside the ${room} at ${to}`);
}

/** A runner at home in one of many states, all of which can set out. */
function anyone(src) {
  const state = copy(READY[pick(src, Object.keys(READY))]);
  state.rng = int(src, 1, 1e9);
  setDeeper(state, pick(src, ['always', 'always', 'healthy', 'healthy', 'healthy', 'never']));
  state.orders.leaveAt = pick(src, [0, 20, 35, 35, 60, 90]);
  if (chance(src, 0.3)) state.xp += 50000; // opens every area
  if (chance(src, 0.3)) for (const part of Object.values(state.body.parts)) part.hp *= 0.5 + next(src) / 2;
  for (const meter of ['food', 'water']) if (chance(src, 0.2)) state.body[meter] = 21 + next(src) * 40;
  if (chance(src, 0.2)) state.loadout = { ...state.loadout, rig: (state.loadout?.rig ?? []).filter(() => chance(src, 0.6)), pack: [] };
  return state;
}

test('no run gets stuck or circles, in 3,000 varied runs', () => {
  const src = { rng: 20261229 };
  const seen = { runs: 0, doors: 0, both: 0, skipped: 0, turned: 0, outAfter: 0 };
  while (seen.runs < 3000) {
    const state = anyone(src);
    const name = `run ${seen.runs}`;
    if (!go(state, 'blocks').ok) continue;
    seen.runs += 1;
    const { run } = state;
    // In half of them the guards of rooms are weak, so that many get further than they do by now.
    if (seen.runs % 2) for (const group of run.groups) if (group.room) for (const guard of group.guards) guard.hp *= 0.2;
    let turns = 0;
    let [pos, room, turnedBack] = [run.pos, null, null];
    const events = play(state, () => false, () => {
      if (run.room === room) assertNoWall(pos, run.pos, room, name);
      else assert.ok([run.room, room].some((id) => id && Math.hypot(ROOMS[id].door[0] - run.pos[0], ROOMS[id].door[1] - run.pos[1]) < 1e-6), `${name}: not through a door`);
      if (run.turnedBack && !turnedBack) turns += 1;
      [pos, room, turnedBack] = [run.pos, run.room, run.turnedBack];
    });
    assert.ok(turns <= 4 && run.t < 60 * 10, `${name}: ${turns} times back, ${run.t} s`);
    const opened = doors(events);
    assert.equal(new Set(opened).size, opened.length);
    for (const each of run.rooms) {
      const isLeft = !each.open && !missing(run, each.id);
      if (isLeft && state.last.out) assert.ok(each.why, `${name}: walked past the ${each.id} without a reason`);
      const given = ofType(events, 'skippedRoom').filter((event) => event.room === each.id);
      if (isLeft && state.last.out) assert.equal(given.at(-1).why, each.why);
      given.forEach(({ why }) => assert.ok(Object.values(WHY).includes(why), why));
    }
    const pieces = ofType(events, 'piece').map(({ room: id, have }) => `${id} ${have}`);
    assert.equal(new Set(pieces).size, pieces.length);
    seen.doors += opened.length;
    seen.both += opened.length > 1;
    seen.skipped += ofType(events, 'skippedRoom').length;
    seen.turned += turns;
    seen.outAfter += opened.length > 0 && state.last.out;
    if (state.last.out) assert.deepEqual(Math.round(Math.hypot(pos[0] - exit[0], pos[1] - exit[1])), 0);
  }
  assert.ok(seen.doors > 300 && seen.both > 40 && seen.skipped > 300 && seen.turned > 30 && seen.outAfter > 150, JSON.stringify(seen));
});

test('saving and reloading at every step gives the same result', () => {
  const data = {};
  const store = { getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = value; } };
  const phases = new Set();
  const seen = { room: 0, turnedBack: 0, skipping: 0, archive: 0 };
  const states = [1, 2, 3, 4, 5, 6].map((seed) => {
    const state = { ...copy(READY[seed % 2 ? 'late' : 'mid']), rng: seed * 7919 };
    setDeeper(state, seed % 3 ? 'always' : 'healthy');
    assert.ok(go(state, 'blocks').ok);
    for (const group of state.run.groups) if (group.room) for (const guard of group.guards) guard.hp *= 0.1;
    for (const box of state.run.containers) if (box.pieces) box.pieces = 3;
    return state;
  });
  states.push(out({
    containers: [{ x: 30, y: 70, pieces: 1 }], pieces: { armory: 2 },
    change: ({ run }) => Object.assign(run, { leaving: 'supplies', leftFrom: [...run.pos], leftAt: 0 }),
  }));
  for (const [seed, state] of states.entries()) {
    let other = copy(state);
    while (state.run) {
      save(store, other);
      const back = load(store, 0);
      assert.equal(back.note, null, `seed ${seed} at ${state.run.t}`);
      other = back.state;
      assert.deepEqual(stepRun(other), stepRun(state));
      const { run } = state;
      if (!run) break;
      if (run.room) phases.add(run.phase);
      seen.room += Boolean(run.room);
      seen.turnedBack += Boolean(run.turnedBack);
      seen.skipping += run.skipping.length > 0;
      seen.archive += run.room === 'archive';
    }
    assert.deepEqual(copy(other), copy(state), `seed ${seed}`);
  }
  assert.ok(Object.values(seen).every((n) => n > 20), JSON.stringify(seen));
  for (const phase of ['walk', 'open', 'identify', 'fight', 'treat', 'refill']) assert.ok(phases.has(phase), phase);
});
