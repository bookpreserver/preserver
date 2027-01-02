import { test } from 'node:test';
import assert from 'node:assert/strict';
import B from '../../src/data/balance.js';
import { GUARDS } from '../../src/data/guards.js';
import { ITEMS } from '../../src/data/items.js';
import { CONTAINERS, MAPS } from '../../src/data/maps.js';
import { SHAPES } from '../../src/data/shapes.js';
import { buy, go, KEEP_TYPES, saveLoadout, setKeep } from '../../src/sim/home.js';
import { heldBackBy } from '../../src/sim/nowText.js';
import { movePatrols } from '../../src/sim/patrol.js';
import { isOutside, missing, roomData } from '../../src/sim/rooms.js';
import { beginRun, stepRun } from '../../src/sim/run.js';
import { shopStock } from '../../src/sim/shop.js';
import { areaStatus } from '../../src/sim/watch.js';
import { watching } from '../../src/sim/wayOut.js';
import { buildWorld, danger } from '../../src/sim/world.js';
import { kitSupplies, newState } from '../../src/state/state.js';
import { load, save } from '../../src/state/save.js';
import { handlingOf } from '../../src/sim/skills.js';
import { prepare, SCENARIOS } from '../../tools/simulate.js';

const { areas, w: WIDTH, h: HEIGHT } = MAPS.blocks;
const ROOMS = areas.flatMap(({ rooms }, area) => rooms.map((room) => ({ ...room, area })));
const PIECES = ['halfcard', 'artcard', 'fuse', 'seal', 'akey'];
const copy = (value) => JSON.parse(JSON.stringify(value));
const worlds = (n) => Array.from({ length: n }, (_, seed) => buildWorld({ rng: seed }, 'blocks'));
const inside = ([x, y], [left, top, width, height], edge = 0) => (
  x >= left + edge && x <= left + width - edge && y >= top + edge && y <= top + height - edge);
const overlap = ([ax, ay, aw, ah], [bx, by, bw, bh]) => ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah;
const sum = (list) => list.reduce((total, n) => total + n, 0);

/** Takes everything of the rooms out of a world or run. */
function withoutRooms(world) {
  delete world.rooms;
  for (const key of ['containers', 'groups']) {
    world[key] = world[key].filter(isOutside);
    for (const each of world[key]) delete each.pieces;
  }
  return world;
}

// --- The map ---

test('every area has its rooms, inside the area, with doors that can be reached', () => {
  assert.deepEqual(areas.map(({ rooms }) => rooms.map(({ id }) => id)), [['office'], ['collection'], ['armory'], ['evidence', 'archive']]);
  assert.deepEqual(ROOMS.map(({ name }) => name), ['Manager\'s office', 'Private collection', 'Armory', 'Evidence room', 'Black archive']);
  areas.forEach(({ outer, rect, rooms }, index) => {
    const [left, top, width, height] = rect;
    assert.ok(inside([left, top], outer) && inside([left + width, top + height], outer), 'the floor is inside the area');
    assert.ok(inside(outer.slice(0, 2), [0, 0, WIDTH, HEIGHT]) && inside([outer[0] + outer[2], outer[1] + outer[3]], [0, 0, WIDTH, HEIGHT]), 'on the map');
    for (const other of areas.slice(index + 1)) assert.ok(!overlap(outer, other.outer), 'areas overlap');
    for (const room of rooms) {
      const [x, y, w, h] = room.rect;
      assert.ok(inside([x, y], outer) && inside([x + w, y + h], outer), `${room.id} is inside`);
      assert.ok(w >= 20 && h >= 5, `${room.id} has the size of a room`);
      for (const other of rooms) if (other !== room) assert.ok(!overlap(room.rect, other.rect), `${room.id} overlaps ${other.id}`);

      // The door is in a wall, and on its other side is the floor or the room that its pieces are in.
      const [dx, dy] = room.door;
      const before = room.from === 'area' ? rect : rooms.find(({ id }) => id === room.from).rect;
      const steps = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([ax, ay]) => [dx + ax, dy + ay]);
      assert.ok(inside(room.door, room.rect) && !inside(room.door, room.rect, 0.1), `${room.id} has its door in a wall`);
      assert.ok(steps.some((step) => inside(step, room.rect, 0.1)), 'from inside');
      assert.ok(steps.some((step) => inside(step, before, 0.1) && !rooms.some(({ id, rect: walls }) => id !== room.from && inside(step, walls))), 'from outside');
    }
  });
});

test('nothing outside stands or walks in a closed room, or right against its wall', () => {
  const walls = ROOMS.map(({ rect }) => rect);
  for (const { containers, groups } of worlds(300)) {
    const run = { map: 'blocks', t: 0, fight: null, containers, groups };
    for (const box of containers.filter(isOutside)) assert.ok(!walls.some((rect) => inside([box.x, box.y], rect, -1.9)), `${box.type} at ${box.y}`);
    for (run.t = 0; run.t < 150; run.t += 5) {
      movePatrols(run);
      for (const { x, y } of groups.filter(isOutside)) assert.ok(!walls.some((rect) => inside([x, y], rect, -0.9)), `guards at ${y}`);
    }
  }
});

test('each room needs its pieces, and they lie in its area, or in the room before it', () => {
  assert.deepEqual(ROOMS.map(({ id, piece, need, spare, from }) => [id, piece, need, ...spare, from]), [
    ['office', 'halfcard', 2, 1, 2, 'area'], ['collection', 'artcard', 2, 1, 2, 'area'], ['armory', 'fuse', 3, 1, 2, 'area'],
    ['evidence', 'seal', 3, 1, 2, 'area'], ['archive', 'akey', 1, 0, 0, 'evidence'],
  ]);
  for (const { rooms } of areas) assert.equal(new Set(rooms.map(({ from }) => from)).size, rooms.length, 'one kind of piece per place');
});

// --- The world ---

test('a world has its rooms, all closed, and lists what is in them last', () => {
  for (const { rooms, containers, groups } of worlds(50)) {
    assert.deepEqual(rooms, ROOMS.map(({ id, area }) => ({ id, area, open: false })));
    const ids = [...containers, ...groups].map(({ id }) => id);
    assert.equal(new Set(ids).size, ids.length);
    for (const list of [containers, groups]) assert.ok(list.findIndex((each) => !isOutside(each)) === list.filter(isOutside).length);
  }
});

test('need + spare pieces are hidden in the area, never in a room, except the Archive key', () => {
  const seen = Object.fromEntries(ROOMS.map(({ id }) => [id, new Set()]));
  const onGuards = Object.fromEntries(ROOMS.map(({ id }) => [id, 0]));
  for (const { containers, groups } of worlds(2000)) {
    for (const { id, area, need, spare, from } of ROOMS) {
      const here = [...containers, ...groups].filter((each) => each.area === area && each.room === (from === 'area' ? undefined : from));
      const total = sum(here.map(({ pieces }) => pieces ?? 0));
      assert.ok(total >= need + spare[0] && total <= need + spare[1], `${id}: ${total}`);
      assert.ok(here.every(({ pieces, locked }) => pieces === undefined || (pieces === 1 && !locked)), 'one at a time, and never behind a lock');
      seen[id].add(total);
      onGuards[id] += here.filter(({ guards, pieces }) => guards && pieces).length;
    }
    assert.ok([...containers, ...groups].every(({ room, pieces }) => !pieces || room === undefined || room === 'evidence'));
  }
  assert.deepEqual(Object.values(seen).map(({ size }) => size), [2, 2, 2, 2, 1]);
  for (const [id, n] of Object.entries(onGuards)) assert.ok(n > 200, `${id}: ${n} on guards`);
});

test('a room has 2 to 4 containers and one group, harder than any group outside in its area', () => {
  const ready = ['kit', 'mid', 'late'].map((name) => prepare(SCENARIOS[name]));
  const dangerOf = ({ equipped, body, skills, masteries }, group) => (
    danger(equipped, body, { stacks: [], held: [] }, group, handlingOf({ skills, masteries })));
  const easiest = {};
  const hardest = {};
  const note = (record, key, values, choose) => { record[key] = values.map((value, i) => choose(value, record[key]?.[i] ?? value)); };
  for (const { containers, groups } of worlds(1000)) {
    for (const { id, rect, containers: counts } of ROOMS) {
      const boxes = containers.filter(({ room }) => room === id);
      const [group, ...others] = groups.filter(({ room }) => room === id);
      assert.ok(boxes.length >= 2 && boxes.length <= 4 && group && !others.length, id);
      for (const [type, n] of Object.entries(counts)) assert.equal(boxes.filter((box) => box.type === type).length, n);
      assert.ok(boxes.every(({ locked, open, x, y }) => !locked && !open && inside([x, y], rect, 1.75)), `containers of the ${id}`);
      for (const a of boxes) for (const b of boxes) assert.ok(a === b || Math.hypot(a.x - b.x, a.y - b.y) >= 3, 'containers overlap');
      assert.ok(inside([group.x, group.y], rect, 2.6) && !group.done);
      note(easiest, id, ready.map((state) => dangerOf(state, group)), Math.min);
    }
    for (const group of groups.filter(isOutside)) note(hardest, group.area, ready.map((state) => dangerOf(state, group)), Math.max);
  }
  for (const { id, area } of ROOMS) {
    easiest[id].forEach((least, i) => assert.ok(least > hardest[area][i], `${id}: ${least} against ${hardest[area][i]}`));
  }
});

test('guards in a room stay in it', () => {
  for (const { groups } of worlds(20)) {
    const run = { map: 'blocks', t: 0, fight: null, groups };
    const posts = copy(groups);
    for (run.t = 0; run.t < 200; run.t += 1) {
      movePatrols(run);
      for (const group of groups) if (group.room) assert.ok(inside([group.x, group.y], roomData(run, group.room).rect, 2.6), group.room);
    }
    assert.ok(groups.some(({ room, x }, i) => room && x !== posts[i].x), 'they do walk');
  }
});

test('the Warden mech stands alone in the Black archive and nowhere else', () => {
  for (const { groups } of worlds(200)) {
    const withIt = groups.filter(({ guards }) => guards.some(({ kind }) => kind === 'warden'));
    assert.deepEqual(withIt.map(({ room, guards }) => [room, guards]), [['archive', [{ kind: 'warden', hp: GUARDS.warden.hp }]]]);
  }
  const { name, side, xp, coins, rate, dmg } = GUARDS.warden;
  assert.deepEqual([name, side, xp, coins], ['Warden mech', 'directorate', 200, 1]);
  const others = Object.values(GUARDS).filter(({ id }) => id !== 'warden');
  assert.ok(others.every((guard) => guard.hp < GUARDS.warden.hp && guard.dmg < dmg));
  assert.ok(others.filter((guard) => guard.rate >= rate).every(({ id }) => id === 'marksman'), 'slow');
});

test('without rooms the layout of containers and guards is as before', () => {
  const build = (seed) => {
    const src = { rng: seed };
    return { world: withoutRooms(buildWorld(src, 'blocks')), src };
  };
  const seeds = Array.from({ length: 200 }, (_, i) => i);
  const withRooms = seeds.map(build);
  const rooms = areas.map((area) => area.rooms);
  areas.forEach((area) => { area.rooms = []; });
  try {
    assert.deepEqual(withRooms, seeds.map(build));
  } finally {
    areas.forEach((area, i) => { area.rooms = rooms[i]; });
  }
});

test('roomData finds a room of the run\'s map, and missing counts the pieces still to find', () => {
  const run = { map: 'blocks' };
  for (const { id, need } of ROOMS) {
    assert.ok(areas.some(({ rooms }) => rooms.includes(roomData(run, id))));
    assert.equal(missing(run, id), need, 'also in runs from before rooms');
    assert.equal(missing({ ...run, pieces: { [id]: 1 } }, id), need - 1);
    assert.equal(missing({ ...run, pieces: { [id]: need + 1 } }, id), 0);
  }
  assert.equal(roomData(run, 'attic'), undefined);
});

// --- Pieces ---

test('pieces are 1x1, Rare and worth nothing', () => {
  assert.deepEqual(Object.keys(ITEMS).filter((id) => ITEMS[id].type === 'piece'), PIECES);
  assert.deepEqual(PIECES.map((id) => ITEMS[id].name), ['Manager\'s keycard half', 'Collection keycard half', 'Armory fuse', 'Evidence seal', 'Archive key']);
  for (const id of PIECES) assert.deepEqual([ITEMS[id].rarity, ITEMS[id].value, SHAPES[id]], [2, 0, [1, 1]], id);
});

test('pieces never appear in the shop, storage, keep list or loadout', () => {
  const state = newState(1, 0);
  state.cash = 1e6;
  assert.ok(!KEEP_TYPES.includes('piece'));
  assert.ok(!setKeep(state, 'type', 'piece', true).ok);
  for (const id of PIECES) {
    assert.ok(!shopStock(state).some((entry) => entry.id === id));
    for (const act of [
      () => buy(state, id, 1), () => setKeep(state, 'id', id, true),
      () => saveLoadout(state, [{ id, n: 1 }], []), () => saveLoadout(state, [], [{ id, n: 1 }]),
    ]) assert.ok(!act().ok, id);
  }
  assert.deepEqual([state.cash, state.orders.keep, state.loadout], [1e6, { ids: [], types: [] }, null]);
});

test('no loot table, guard or supply gives a piece', () => {
  const tables = [...areas.map(({ loot }) => loot), ...ROOMS.map(({ loot }) => loot), B.loot.meds, B.kit.rig, B.kit.pack];
  const ids = [...tables.flatMap(Object.keys), ...Object.values(GUARDS).map(({ drop }) => drop.id), ...B.shop.items];
  assert.ok(ids.every((id) => ITEMS[id].type !== 'piece'));
});

test('what lies in a room is worth more than what its area has', () => {
  const worth = (loot, types) => { // in containers of these types, without luck
    const each = Object.entries(types).map(([type, n]) => {
      const { bias } = CONTAINERS[type];
      const weights = Object.entries(loot).map(([id, weight]) => [weight * (bias[ITEMS[id].type] ?? 1), ITEMS[id].value]);
      return [n, sum(weights.map(([weight, value]) => weight * value)) / sum(weights.map(([weight]) => weight))];
    });
    return sum(each.map(([n, value]) => n * value)) / sum(each.map(([n]) => n));
  };
  for (const { id, area, loot, containers } of ROOMS) assert.ok(worth(loot, containers) > 2 * worth(areas[area].loot, areas[area].containers), id);
});

// --- Runs, until the runner can go in ---

test('a run goes exactly as it would without rooms', () => {
  let rooms = 0;
  for (const name of ['kit', 'mid', 'late', 'lateTool']) {
    const ready = prepare(SCENARIOS[name]);
    for (let seed = 1; seed <= 12; seed++) {
      const [state, plain] = [0, 1].map(() => {
        const each = { ...copy(ready), rng: seed * 7919 };
        assert.ok(go(each, 'blocks').ok);
        return each;
      });
      withoutRooms(plain.run);
      rooms += state.run.rooms.length;
      while (state.run) {
        assert.deepEqual(stepRun(state), stepRun(plain));
        if (!state.run || Math.round(state.run.t * 10) % 50) continue;
        assert.deepEqual(withoutRooms(copy(state.run)), copy(plain.run), `${name}, seed ${seed}, at ${state.run.t}`);
      }
      assert.deepEqual(copy(state), copy(plain), `${name}, seed ${seed}`);
    }
  }
  assert.equal(rooms, 4 * 12 * ROOMS.length);
});

test('nothing of a room counts for the areas, for what is left or for guards to go round', () => {
  const state = newState(4, 0);
  beginRun(state, 'blocks', kitSupplies());
  const { run } = state;
  run.skipped = {};
  const before = areaStatus(state);
  assert.deepEqual(before.map(({ total }) => total), areas.map(({ containers }) => sum(Object.values(containers))));
  assert.ok(watching(run).length && watching(run).every(isOutside));
  for (const each of run.containers) if (isOutside(each)) each.open = true;
  for (const each of run.groups) if (isOutside(each)) each.done = true;
  assert.deepEqual(areaStatus(state).map(({ text, groups }) => [text, groups]), areas.map(() => ['Everything opened', 0]));
  assert.equal(heldBackBy(run), null);
});

// --- Saves ---

/** localStorage in memory. */
const memory = () => {
  const data = {};
  return { getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = value; } };
};

/** What a state is after saving and loading it, with the note. */
function reloaded(state) {
  const store = memory();
  save(store, state);
  return load(store, 0);
}

test('a run with rooms goes on after loading, and so does one from before them', () => {
  for (const change of [(run) => run, withoutRooms]) {
    for (const seconds of [0, 10, 30, 60]) {
      const state = newState(6, 0);
      beginRun(state, 'blocks', kitSupplies());
      change(state.run);
      for (let n = 0; n < seconds * 10 && state.run; n++) stepRun(state);
      assert.ok(state.run);
      const { state: again, note } = reloaded(state);
      assert.equal(note, null);
      assert.deepEqual(again, copy(state));
      while (state.run) assert.deepEqual(stepRun(again), stepRun(state));
      assert.deepEqual(copy(again), copy(state));
    }
  }
});

test('a run whose rooms have changed comes home', () => {
  const cases = {
    'a container outside its room': ({ containers }) => { containers.at(-1).x -= 40; },
    'guards outside their room': ({ groups }) => { groups.at(-1).y -= 10; },
    'a container of a room that is gone': ({ containers }) => { containers.at(-1).room = 'attic'; },
    'a container of another area\'s room': ({ containers }) => { containers.at(-1).area = 0; },
    'a room that is gone': ({ rooms }) => { rooms[0].id = 'attic'; },
  };
  for (const [name, change] of Object.entries(cases)) {
    const state = newState(5, 0);
    beginRun(state, 'blocks', kitSupplies());
    change(state.run);
    assert.deepEqual([reloaded(state).note, reloaded(state).state.run], ['home', null], name);
  }
});
