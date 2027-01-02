import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GUARDS } from '../../src/data/guards.js';
import { ITEMS } from '../../src/data/items.js';
import { CONTAINERS, LOCKED, MAPS } from '../../src/data/maps.js';
import { glance, statLines, traits } from '../../src/sim/describe.js';
import { gearStats, makeGear, makeGun, runnerStats, sellPrice } from '../../src/sim/equipment.js';
import { setAgain } from '../../src/sim/home.js';
import { canOpen } from '../../src/sim/locks.js';
import { valueOf } from '../../src/sim/pack.js';
import { RIG_TYPES } from '../../src/sim/rig.js';
import { isOutside } from '../../src/sim/rooms.js';
import { leftText } from '../../src/sim/nowText.js';
import { beginRun, stepRun, willFindDanger } from '../../src/sim/run.js';
import { newSearch, openingTime, searchTime } from '../../src/sim/search.js';
import { areaStatus } from '../../src/sim/watch.js';
import { buildWorld, rollContainer } from '../../src/sim/world.js';
import { load } from '../../src/state/save.js';
import { kitSupplies, newState } from '../../src/state/state.js';

const { areas } = MAPS.blocks;
const LOCKABLE = ['crate', 'locker', 'register', 'cabinet', 'safe', 'case'];
const OPENS = { tool1: ['crate', 'locker'], tool2: ['register', 'cabinet'], tool3: ['safe', 'case'] };
const seeds = (n) => Array.from({ length: n }, (_, i) => i + 1);
const ofType = (events, type) => events.filter((event) => event.type === type);
const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;
const near = (actual, expected, slack = 1e-9) => assert.ok(Math.abs(actual - expected) <= slack, `${actual} is not within ${slack} of ${expected}`);
const tool = (id, extra = {}) => ({ uid: 1, id, rarity: 0, perks: [], bonus: null, kit: false, ...extra });

/** A kit runner alone on the map with only these containers and groups. `worn` is their tool. */
function crafted({ containers, groups = [], worn = null, pos = [20, 20], change = () => {} }) {
  const state = newState(1, 0);
  state.equipped.tool = worn;
  change(state);
  beginRun(state, 'blocks', kitSupplies());
  Object.assign(state.run, {
    containers: containers.map((box, i) => ({ id: i + 1, area: 0, type: 'crate', x: 25, y: 20, open: false, ...box })), groups, pos: [...pos],
  });
  return state;
}

/** Steps until the run ends or `until` holds, and returns every event. No tick may head for a container that stays shut. */
function play(state, until = () => false) {
  const events = [];
  for (let n = 0; state.run && !until(state); n++) {
    assert.ok(n < 60 * 60 * 10, 'the run never ended');
    events.push(...stepRun(state));
    const target = state.run?.containers.find(({ id }) => id === state.run.target);
    assert.ok(!target || canOpen(state.run, target), `heads for a locked ${target?.type}`);
  }
  return events;
}

const opened = (events) => ofType(events, 'opened').map(({ container }) => container);

// --- The world ---

test('about 1 in 5 of the six kinds is locked, shelves never', () => {
  const boxes = seeds(2000).flatMap((seed) => buildWorld({ rng: seed }, 'blocks').containers.filter(isOutside));
  assert.deepEqual(Object.keys(CONTAINERS).filter((type) => CONTAINERS[type].lock).sort(), [...LOCKABLE].sort());
  for (const kind of LOCKABLE) {
    const all = boxes.filter(({ type }) => type === kind);
    const share = all.filter(({ locked }) => locked).length / all.length;
    assert.ok(share >= 0.18 && share <= 0.22, `${kind}: ${share}`);
  }
  assert.ok(boxes.every(({ type, locked }) => locked === undefined || (locked === true && LOCKABLE.includes(type))));
});

test('a seed gives the same world and the same randomness after it as without any locks', () => {
  const build = (seed) => {
    const src = { rng: seed };
    const world = buildWorld(src, 'blocks');
    for (const box of world.containers) delete box.locked;
    for (const each of [...world.containers, ...world.groups]) delete each.pieces; // never behind a lock, so they lie elsewhere
    return { world, src };
  };
  const withLocks = seeds(50).map(build);
  for (const type of LOCKABLE) CONTAINERS[type].lock = false;
  try {
    assert.deepEqual(withLocks, seeds(50).map(build));
  } finally {
    for (const type of LOCKABLE) CONTAINERS[type].lock = true;
  }
});

test('the drink that ValuMart always holds is never behind a lock', () => {
  const stocked = seeds(2000).flatMap((seed) => buildWorld({ rng: seed }, 'blocks').containers.filter(({ stocks }) => stocks));
  assert.ok(stocked.some(({ type }) => type === 'crate'));
  assert.ok(stocked.every(({ locked }) => !locked));
});

// --- What is inside ---

/** What `n` containers of a type hold, as stacks laid out in it. */
function rolls(type, area, { n = 2000, locked = true, extra = 0 } = {}) {
  const src = { rng: 1 };
  const state = { uid: 1, equipped: {} };
  return Array.from({ length: n }, () => {
    const { items, equipment, ...money } = rollContainer(src, state, { type, ...(locked && { locked }) }, area, 0, extra);
    const { stacks } = newSearch({ from: 1, group: null }, { items, equipment }, CONTAINERS[type].grid);
    return { rolled: items.length + equipment.length, stacks, ...money };
  });
}

/** What makes opening a lock worth it: loot that is Uncommon or better, not meds or magazines. */
const finds = ({ stacks }) => stacks.filter(({ id, inst }) => !inst && !RIG_TYPES.includes(ITEMS[id].type) && ITEMS[id].rarity > 0);

test('a locked container holds real finds on top of the usual, and more than an unlocked one', () => {
  for (const area of areas) {
    for (const type of LOCKABLE.filter((kind) => area.containers[kind])) {
      const [least] = CONTAINERS[type].items;
      const sure = area.finds ?? LOCKED.finds;
      const name = `${type} in ${area.id}`;
      const all = rolls(type, area, { n: 2000 });
      for (const one of all) {
        assert.ok(one.rolled >= least + sure, `${one.rolled} in a ${name}`);
        assert.ok(finds(one).length, `nothing worth it in a ${name}`);
      }
      assert.ok(mean(all.map((one) => finds(one).length)) > sure - 0.05, name);
      const things = (locked) => mean(rolls(type, area, { locked }).map(({ stacks }) => stacks.length));
      assert.ok(things(true) > things(false) + 0.75, `${name}: ${things(true)} and ${things(false)}`);
    }
  }
});

test('a locked container has room for what makes it worth opening', () => {
  const worth = (stacks) => stacks.reduce((sum, stack) => sum + valueOf(stack), 0);
  // The share of its worth that is left out, at most: as it is, and with an Epic tool and as much luck as there can be.
  for (const [luck, extra, most] of [[0, 0, 0.015], [0.2, LOCKED.extra[3], 0.05]]) {
    for (const area of areas) {
      for (const type of LOCKABLE.filter((kind) => area.containers[kind])) {
        const src = { rng: 1 };
        let [all, laidOut] = [0, 0];
        for (let n = 0; n < 2000; n++) {
          const found = rollContainer(src, { uid: 1, equipped: {} }, { type, locked: true }, area, luck, extra);
          all += worth([...found.items, ...found.equipment.map((inst) => ({ id: inst.id, n: 1, inst }))]);
          laidOut += worth(newSearch({ from: 1, group: null }, found, CONTAINERS[type].grid).stacks);
        }
        assert.ok(1 - laidOut / all < most, `${type} in ${area.id}: ${1 - laidOut / all}`);
      }
    }
  }
});

test('a rarer tool finds one more thing more often, and only behind a lock', () => {
  const chanceOf = (extra) => runnerStats({ tool: tool('tool1', extra) }).extra;
  assert.deepEqual([0, 1, 2, 3].map((rarity) => chanceOf({ rarity })), LOCKED.extra);
  assert.ok(LOCKED.extra.every((share, rarity) => !rarity || share > LOCKED.extra[rarity - 1]));
  near(chanceOf({ rarity: 1, bonus: 'extra' }), LOCKED.extra[1] * 1.08);
  assert.ok(chanceOf({ rarity: 3, bonus: 'extra' }) <= 1, 'never more than certain');
  assert.equal(runnerStats({}).extra, 0);

  const things = (options) => mean(rolls('crate', areas[0], { n: 20000, ...options }).map(({ rolled }) => rolled));
  const good = (options) => mean(rolls('crate', areas[0], { n: 20000, ...options }).map((one) => finds(one).length));
  for (const extra of LOCKED.extra.slice(1)) {
    near(things({ extra }) - things({}), extra, 0.03);
    near(good({ extra }) - good({}), extra, 0.05); // and it is a find, not more of the usual
  }
  assert.equal(things({ extra: 0.5, locked: false }), things({ locked: false }));
});

test('on a run, an Epic tool brings the extra items', () => {
  const found = (rarity) => mean(seeds(300).map((seed) => {
    const state = crafted({ containers: [{ locked: true }], worn: tool('tool1', { rarity }) });
    state.run.rng = seed;
    return ofType(play(state, ({ run }) => run.search), 'opened')[0].stacks;
  }));
  assert.ok(found(3) > found(0) + 0.25, `${found(3)} and ${found(0)}`);
});

// --- Tools ---

test('the pry bar opens crates and lockers only', () => {
  const containers = Object.keys(CONTAINERS).filter((type) => type !== 'cache').flatMap((type, i) => [{ type, x: 12 + 6 * i, locked: type !== 'shelf' }]);
  for (const [id, kinds] of [[null, []], ...Object.entries(OPENS)]) {
    const state = crafted({ containers, worn: id && tool(id), change: (s) => { s.equipped.backpack = tool('backpack3'); } });
    const types = ofType(play(state), 'opened').map(({ kind }) => kind);
    assert.deepEqual(types.sort(), ['shelf', ...kinds].sort(), id ?? 'no tool');
  }
});

test('a tool takes no time off searching any more, locked or not', () => {
  const times = (worn, box) => {
    const state = crafted({ containers: [box], worn });
    play(state, ({ run }) => run.phase === 'open');
    return [openingTime(state), searchTime(state, { type: 'crate' })];
  };
  assert.deepEqual(times(tool('tool1'), {}), times(null, {}));
  assert.deepEqual(times(tool('tool1'), { locked: true }), times(null, {}));
  const { run, ...rest } = crafted({ containers: [{}] });
  assert.ok(searchTime({ run, ...rest }, { type: 'crate', locked: true }) > searchTime({ run, ...rest }, { type: 'crate' }), 'there is more in it');
});

test('an Uncommon tool gets the extra bonus, and one with the old search bonus just loses it', () => {
  const made = makeGear({ uid: 1 }, { rng: 1 }, 'tool2', 1);
  assert.equal(made.bonus, 'extra');
  assert.deepEqual(traits(made).map(({ name }) => name), ['Bonus']);

  for (const id of Object.keys(OPENS)) {
    const plain = tool(id, { rarity: 1 });
    const old = { ...plain, bonus: 'search' };
    assert.deepEqual(gearStats(old), gearStats(plain));
    assert.deepEqual(runnerStats({ tool: old }), runnerStats({ tool: plain }));
    assert.deepEqual([statLines(old), glance(old), traits(old)], [statLines(plain), glance(plain), []]);
    assert.equal(sellPrice(old), sellPrice(plain));
  }
});

// --- Choosing where to go ---

test('without the tool the runner walks past', () => {
  const containers = [{ locked: true }, { x: 35 }, { x: 40, type: 'locker', locked: true }];
  const events = (worn) => play(crafted({ containers, worn }));
  assert.deepEqual(opened(events(null)), [2]);
  assert.deepEqual(opened(events(tool('tool3'))), [2], 'nor with a tool for others');
  assert.deepEqual(opened(events(tool('tool1'))), [1, 2, 3]);
});

test('an area with only locks left is done, and the run goes on or ends', () => {
  const containers = [{}, { x: 35, locked: true }, { area: 1, x: 90 }];
  const change = (s) => { s.xp = 100; };
  const state = crafted({ containers, change });
  state.run.area = 0;
  play(state, ({ run }) => run.area === 1);
  assert.deepEqual(state.run.containers.map(({ open }) => open), [true, false, false]);
  assert.deepEqual(opened(play(state)), [3]);
  assert.deepEqual([state.last.out, state.last.leaving, state.last.tooDangerous], [true, 'clear', false]);
});

test('areaStatus tells locks from everything opened', () => {
  const boxes = [{}, { x: 35, locked: true }, { x: 40, type: 'safe', locked: true }];
  const status = (worn, open) => {
    const state = crafted({ containers: boxes, worn });
    for (const i of open) state.run.containers[i].open = true;
    const { state: name, text, isOut, locked } = areaStatus(state)[0];
    return [name, text, isOut, locked];
  };
  assert.deepEqual(status(null, []), ['open', '0 of 3 opened', false, 2]);
  assert.deepEqual(status(null, [0]), ['locks', 'Only locked ones left', false, 2]);
  assert.deepEqual(status(tool('tool1'), [0]), ['open', '1 of 3 opened', false, 2]);
  assert.deepEqual(status(tool('tool1'), [0, 1]), ['locks', 'Only locked ones left', false, 1]);
  assert.deepEqual(status(tool('tool1'), [0, 1, 2]), ['done', 'Everything opened', false, 0]);
});

test('a map with nothing but locks sends the runner home, and run again says why', () => {
  const locks = LOCKABLE.map((type, i) => ({ type, x: 10 + 8 * i, locked: true }));
  const home = (containers, worn = null, change = () => {}) => {
    const state = crafted({ containers, worn, change });
    setAgain(state, true);
    const events = play(state);
    return { state, events };
  };
  const { state, events } = home(locks);
  assert.deepEqual([opened(events), state.last.out, state.last.leaving, state.last.tooDangerous], [[], true, 'clear', false]);
  assert.deepEqual([state.again, state.againOff], [false, 'The last run found only locked containers, and had no tool for them.']);
  assert.ok(state.last.seconds < 60, 'straight home');

  assert.equal(home(locks, tool('tool3')).state.again, true, 'with a tool for some of them it was worth going');
  assert.equal(home([]).state.againOff, 'The last run found nothing to open.');
});

test('on the way out with only locks left the runner says so, then and afterwards', () => {
  const leaving = (containers, worn = null) => {
    const state = crafted({ containers, worn });
    play(state, ({ run }) => run.leaving && run.target === 'exit');
    const { now } = state.run;
    play(state);
    return [now, leftText(state.last.leaving, state.last)];
  };
  const [open, locked] = [{}, { x: 35, locked: true }];
  const locks = ['Heading out: only locked ones left', 'Headed out: only locked ones left'];
  assert.deepEqual(leaving([open, locked]), locks);
  assert.deepEqual(leaving([locked]), locks);
  const nothing = ['Heading out: nothing left to open', 'Headed out: nothing left to open'];
  assert.deepEqual(leaving([open, locked], tool('tool1')), nothing);
  assert.deepEqual(leaving([open, { area: 3, x: 90, y: 60, locked: true }]), nothing, 'what is in an area that is not open yet does not count');
});

const brutes = (area, x) => ({ id: 90, area, x, y: 38, done: false, guards: ['riot', 'riot'].map((kind) => ({ kind, hp: GUARDS[kind].hp })) });

test('guards round nothing but locks do not make an area too dangerous', () => {
  const containers = [{ area: 1, x: 90, locked: true }];
  const change = (s) => { s.xp = 100; };
  const danger = (worn) => willFindDanger(crafted({ containers, groups: [brutes(1, 136)], worn, change }));
  assert.equal(danger(null), false);
  assert.equal(danger(tool('tool1')), true);

  const state = crafted({ containers: [{}, ...containers], groups: [brutes(1, 136)], change });
  play(state);
  assert.deepEqual([state.last.leaving, state.last.tooDangerous], ['clear', false]);
});

test('with locks and danger left, the summary and run again name the same reason', () => {
  const containers = [{ locked: true }, { area: 1, x: 90 }];
  const state = crafted({ containers, groups: [brutes(1, 136)], change: (s) => { s.xp = 100; } });
  setAgain(state, true);
  play(state);
  assert.equal(leftText(state.last.leaving, state.last), 'Headed out: every open area left was too dangerous');
  assert.deepEqual([state.again, state.againOff], [false, 'Every open area is too dangerous with this gear.']);
});

test('a worn runner does not leave an area because of what is locked in it', () => {
  const leaving = (worn) => {
    const state = crafted({
      containers: [{ area: 1, x: 90, locked: true }, { area: 0, x: 60 }], pos: [80, 20], worn, change: (s) => { s.xp = 100; },
      groups: [{ ...brutes(1, 136), guards: ['drone', 'drone'].map((kind) => ({ kind, hp: GUARDS[kind].hp })) }],
    });
    state.run.area = 1;
    state.run.brought.rig.push({ id: 'medkit', n: 1 });
    for (const part of Object.values(state.body.parts)) part.hp = part.max * 0.8;
    play(state);
    return state.last.leaving;
  };
  assert.equal(leaving(tool('tool1')), 'worn');
  assert.equal(leaving(null), 'clear');
});

test('on the way out locked containers are no stop', () => {
  const stops = (worn) => {
    const state = crafted({ containers: [{ x: 35, locked: true }, { x: 50 }], worn });
    Object.assign(state.run, { leaving: 'pack', leftFrom: [20, 20], leftAt: 0 });
    return opened(play(state));
  };
  assert.deepEqual(stops(null), [2]);
  assert.deepEqual(stops(tool('tool2')), [2]);
  assert.deepEqual(stops(tool('tool1')), [1, 2]);
});

test('every run ends, on real maps with any tool, and none heads for what stays shut', () => {
  let passed = 0;
  let forced = 0;
  for (const seed of seeds(200)) {
    const state = newState(seed, 0);
    state.xp = [0, 100, 3000, 30000][seed % 4];
    state.equipped.primary = makeGun(state, state, 'arifle', 2);
    state.equipped.tool = [null, 'tool1', 'tool2', 'tool3'].map((id) => id && makeGear(state, state, id, seed % 3))[(seed >> 2) % 4];
    beginRun(state, 'blocks', { ...kitSupplies(), rig: [{ id: 'm_light', n: 2, rounds: [30, 30] }, { id: 'medkit', n: 1 }] });
    const { run } = state;
    play(state); // looks at every target
    const locks = run.containers.filter(({ locked }) => locked);
    forced += locks.filter(({ open }) => open).length;
    passed += locks.filter(({ open, area }) => !open && run.containers.some((other) => other.open && other.area === area)).length;
  }
  assert.ok(passed > 50 && forced > 20, `${passed} passed, ${forced} opened`);
});

// --- Older saves ---

test('a version 2 run has no locks and its tool is still quicker', () => {
  const saves = JSON.parse(readFileSync(new URL('./fixtures/version2.json', import.meta.url), 'utf8'));
  const [{ save: old }] = saves.filter(({ save: { equipped, run } }) => run?.phase === 'open' && equipped.tool);
  const { state } = load({ getItem: () => JSON.stringify(old), setItem() {} }, old.at);
  const { run } = state;
  assert.equal(state.equipped.tool.bonus, 'search');
  assert.ok(run.containers.every((box) => canOpen(run, box) && !box.locked));
  const { type } = run.containers.find(({ id }) => id === run.target);
  near(run.stats.search[type], 0.5 * 0.92);
  const slower = structuredClone(state);
  slower.run.stats.search[type] = 1;
  near(openingTime(state), openingTime(slower) * 0.5 * 0.92);
  assert.ok(areaStatus(state).every(({ locked, state: name }) => locked === 0 && name !== 'locks'));
  assert.ok(play(state).some(({ type: event }) => event === 'finished'));
});
