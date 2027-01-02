import { test } from 'node:test';
import assert from 'node:assert/strict';
import B from '../../src/data/balance.js';
import { GEAR } from '../../src/data/gear.js';
import { GUARDS } from '../../src/data/guards.js';
import { GUNS } from '../../src/data/guns.js';
import { ITEMS } from '../../src/data/items.js';
import { CONTAINERS, MAPS } from '../../src/data/maps.js';
import { SHAPES } from '../../src/data/shapes.js';
import { buy, go, KEEP_TYPES, saveLoadout, setDeeper, setKeep } from '../../src/sim/home.js';
import { heldBackBy } from '../../src/sim/nowText.js';
import { movePatrols, patrolAt } from '../../src/sim/patrol.js';
import { isOutside, missing, roomData } from '../../src/sim/rooms.js';
import { beginRun, stepRun } from '../../src/sim/run.js';
import { shopStock } from '../../src/sim/shop.js';
import { areaStatus } from '../../src/sim/watch.js';
import { watching } from '../../src/sim/wayOut.js';
import { buildWorld, danger, rollContainer } from '../../src/sim/world.js';
import { kitSupplies, newState } from '../../src/state/state.js';
import { load, save } from '../../src/state/save.js';
import { handlingOf } from '../../src/sim/skills.js';
import { prepare, SCENARIOS } from '../../tools/simulate.js';
import { BODY, spread } from '../../src/ui/mapSpread.js';

const { areas, ground, bounds } = MAPS.blocks;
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

test('every area has its rooms, built on to its floor, with doors that can be reached', () => {
  assert.deepEqual(areas.map(({ rooms }) => rooms.map(({ id }) => id)), [['office'], ['collection'], ['armory'], ['evidence', 'archive']]);
  assert.deepEqual(ROOMS.map(({ name }) => name), ['Manager\'s office', 'Private collection', 'Armory', 'Evidence room', 'Black archive']);
  for (const { rect, rooms } of areas) {
    const [left, top, width, height] = rect;
    for (const room of rooms) {
      const [x, y, w, h] = room.rect;
      assert.ok(w >= 16 && w <= 24 && h >= 9 && h <= 12, `${room.id} has the size of a room`);
      assert.ok(x >= left && x + w <= left + width, `${room.id} is behind its area`);
      assert.ok(y === top + 1 - h || y === top + height - 1, `${room.id} shares a wall with the floor`);
      assert.ok(inside([x, y], bounds) && inside([x + w, y + h], bounds), `${room.id} is on the map`);
      for (const other of ROOMS) if (other.id !== room.id) assert.ok(!overlap(room.rect, other.rect), `${room.id} overlaps ${other.id}`);
      for (const other of areas) if (other.rect !== rect) assert.ok(!overlap(room.rect, other.rect), `${room.id} overlaps ${other.id}`);

      // The door is in a wall, and on its other side is the floor or the room that its pieces are in.
      const [dx, dy] = room.door;
      const before = room.from === 'area' ? rect : rooms.find(({ id }) => id === room.from).rect;
      const steps = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([ax, ay]) => [dx + ax, dy + ay]);
      assert.ok(inside(room.door, room.rect) && !inside(room.door, room.rect, 0.1), `${room.id} has its door in a wall`);
      assert.ok(steps.some((step) => inside(step, room.rect, 0.1)), 'from inside');
      assert.ok(steps.some((step) => inside(step, before, 0.1) && !rooms.some(({ id, rect: walls }) => id !== room.from && inside(step, walls))), 'from outside');
    }
  }
  const sizes = ROOMS.map(({ id, rect: [, , w, h] }) => [w * h, id]).sort(([a], [b]) => b - a).map(([, id]) => id);
  assert.ok(sizes.indexOf('archive') <= 2, 'the archive is among the largest');
});

test('the map has its rooms within its bounds, and the ground keeps its place', () => {
  const [left, top, width, height] = ground;
  assert.deepEqual(ground, [0, 0, 144, 94]);
  assert.ok(inside([left, top], bounds) && inside([left + width, top + height], bounds));
  assert.ok(bounds[1] < 0 && bounds[1] + bounds[3] > height);
  assert.ok(areas.every(({ rect: [x, y, w, h] }) => inside([x, y], ground) && inside([x + w, y + h], ground)));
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

const CASE = [3.4, 2.9]; // as wide and as tall as any container is drawn
const BIG = 4; // how far a Warden mech may reach from where it stands

test('guards have room around them in the ring the map draws them in, and a Warden mech that is large', () => {
  const anywhere = [-1000, -1000, 3000, 3000]; // so that no wall pushes them together
  for (const { containers, groups } of worlds(1000)) {
    const run = { map: 'blocks', t: 0, containers, groups };
    for (const { id, rect } of ROOMS) {
      const group = groups.find(({ room }) => room === id);
      const placed = patrolAt(run, group, 50);
      const spots = spread(placed.guards, patrolAt(run, group, -Infinity), 1, anywhere);
      const reach = id === 'archive' ? BIG : BODY;
      assert.equal(spots.length, group.guards.length);
      for (const spot of spots) {
        assert.ok(inside(spot, rect, reach + 0.3), `${id}: ${spot}`);
        for (const { x, y } of containers.filter(({ room }) => room === id)) {
          const apart = Math.hypot(Math.max(0, Math.abs(spot[0] - x) - CASE[0] / 2), Math.max(0, Math.abs(spot[1] - y) - CASE[1] / 2));
          assert.ok(apart >= reach, `${id}: a guard at ${spot} and a container at ${x}, ${y}`);
        }
      }
    }
  }
});

test('containers of a room overlap neither each other nor its walls and doors', () => {
  const [w, h] = CASE;
  for (const { rect, spots, containers } of ROOMS) {
    assert.ok(spots.length >= sum(Object.values(containers)));
    const boxes = spots.map(([x, y]) => [x - w / 2, y - h / 2, w, h]);
    boxes.forEach((box, i) => {
      assert.ok(inside(box.slice(0, 2), rect) && inside([box[0] + w, box[1] + h], rect), `${spots[i]}`);
      assert.ok(!boxes.slice(i + 1).some((other) => overlap(box, other)), `${spots[i]}`);
      for (const { door: [x, y] } of ROOMS) assert.ok(!overlap(box, [x - 1, y - 1, 2, 2]), `${spots[i]} is in a door`);
    });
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
      assert.equal(new Set(boxes.map(({ x, y }) => `${x} ${y}`)).size, boxes.length, 'each in a spot of its own');
      assert.deepEqual([group.x, group.y, group.done], [rect[0] + rect[2] / 2, rect[1] + rect[3] / 2, false]);
      note(easiest, id, ready.map((state) => dangerOf(state, group)), Math.min);
    }
    for (const group of groups.filter(isOutside)) note(hardest, group.area, ready.map((state) => dangerOf(state, group)), Math.max);
  }
  for (const { id, area } of ROOMS) {
    easiest[id].forEach((least, i) => assert.ok(least > hardest[area][i], `${id}: ${least} against ${hardest[area][i]}`));
  }
});

test('guards in a room stay where they are and watch the door', () => {
  const [{ groups }] = worlds(1);
  const run = { map: 'blocks', t: 0, fight: null, groups };
  const posts = copy(groups);
  for (run.t = 0; run.t < 200; run.t += 1) {
    movePatrols(run);
    groups.forEach((group, i) => {
      if (isOutside(group)) return;
      const { door } = roomData(run, group.room);
      const { x, y, angle, walks } = patrolAt(run, group, run.t);
      assert.deepEqual([group.x, group.y, x, y, walks], [posts[i].x, posts[i].y, posts[i].x, posts[i].y, false]);
      const far = Math.hypot(door[0] - x, door[1] - y);
      assert.ok(Math.hypot(x + Math.cos(angle) * far - door[0], y + Math.sin(angle) * far - door[1]) < 1e-9);
    });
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

test('a container in a room has the loot of its room, with the supplies, level and odds of its area', () => {
  const ids = (loot, { ammo, mag, med } = {}) => new Set([...Object.keys(loot), ...(med ? Object.keys(B.loot.meds) : []), ...(ammo || mag ? Object.keys(ITEMS).filter((id) => ['ammo', 'mag'].includes(ITEMS[id].type)) : [])]);
  for (const { id, area, loot, containers } of ROOMS) {
    const src = { rng: 5 };
    for (const type of Object.keys(containers)) {
      const allowed = ids(loot, B.loot.supplies[type]);
      for (let n = 0; n < 300; n++) {
        for (const item of rollContainer(src, { uid: 1, equipped: {} }, { type, area, room: id }, areas[area], 0).items) assert.ok(allowed.has(item.id), `${item.id} in the ${id}`);
      }
    }
  }
  // The same type of container, in the same area, has the same equipment inside and outside a room.
  const equipment = (area, room) => {
    const src = { rng: 9 };
    return Array.from({ length: 20000 }, () => rollContainer(src, { uid: 1, equipped: {} }, { type: 'safe', area, room }, areas[area], 0).equipment).flat();
  };
  const rare = (list) => list.filter(({ rarity }) => rarity >= 2).length / list.length;
  const [first, last] = [equipment(0, 'office'), equipment(3, 'archive')];
  assert.ok(Math.abs(rare(last) - rare(equipment(3))) < 0.03 && rare(last) > rare(first) + 0.03, `${rare(first)} and ${rare(last)}`);
  assert.ok(first.every(({ id }) => (GUNS[id] ?? GEAR[id]).level <= 1 + B.loot.levelReach));
  assert.ok(last.some(({ id }) => (GUNS[id] ?? GEAR[id]).level > 4 + B.loot.levelReach));
});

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

// --- Runs that leave rooms alone ---

test('with "Never" a run goes exactly as it would without rooms, unless one is in its way', () => {
  let rooms = 0;
  for (const name of ['kit', 'mid', 'late', 'lateTool']) {
    const ready = prepare(SCENARIOS[name]);
    for (let seed = 1; seed <= 12; seed++) {
      const [state, plain] = [0, 1].map(() => {
        const each = { ...copy(ready), rng: seed * 7919 };
        assert.ok(setDeeper(each, 'never').ok);
        assert.ok(go(each, 'blocks').ok);
        return each;
      });
      withoutRooms(plain.run).rooms = [];
      rooms += state.run.rooms.length;
      while (state.run) {
        assert.deepEqual(stepRun(state), stepRun(plain));
        if (!state.run || Math.round(state.run.t * 10) % 50) continue;
        assert.deepEqual(withoutRooms(copy(state.run)), withoutRooms(copy(plain.run)), `${name}, seed ${seed}, at ${state.run.t}`);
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
  const [box] = run.containers;
  assert.deepEqual(areaStatus(state).map(({ text, groups }) => [text, groups]), areas.map(() => ['Everything opened', 0]));
  assert.equal(heldBackBy(run), null);
  Object.assign(box, { type: 'safe', locked: true, open: false });
  assert.equal(heldBackBy(run), 'locks', 'though everything in rooms is closed and not locked');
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
  for (const change of [(run) => run, (run) => { withoutRooms(run).rooms = []; }]) {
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
    'guards outside their room': ({ groups }) => { groups.at(-1).y -= 20; },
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
