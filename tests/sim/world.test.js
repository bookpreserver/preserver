import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWorld, danger, pathLength, pathPoint, rollContainer, rollDrops, wayPoints } from '../../src/sim/world.js';
import { newBody } from '../../src/sim/body.js';
import { runnerStats } from '../../src/sim/equipment.js';
import { startFight, stepFight } from '../../src/sim/fight.js';
import { isOutside } from '../../src/sim/rooms.js';
import { handlingOf, newSkills } from '../../src/sim/skills.js';
import B from '../../src/data/balance.js';
import { CONTAINERS, MAPS } from '../../src/data/maps.js';
import { GUARDS } from '../../src/data/guards.js';
import { GUNS } from '../../src/data/guns.js';
import { GEAR } from '../../src/data/gear.js';
import { ITEMS } from '../../src/data/items.js';
import { CURVE, MASTERIES } from '../../src/data/skills.js';

const AREAS = MAPS.blocks.areas;
const [VALU, GALLERY, DEPOT, CULTURE] = AREAS;
const filled = 1 - CONTAINERS.crate.sparse; // the share of containers that are not nearly empty; safes always are not

const inst = (id, extra = {}) => ({ uid: 1, id, rarity: 0, perks: [], bonus: null, kit: false, ...extra });
const gun = (id, rounds, size = GUNS[id].tube ?? ITEMS[GUNS[id].ammo === 'cell' ? 'cell' : `m_${GUNS[id].ammo}`].rounds) => (
  inst(id, { loaded: { size, rounds } })
);
const newish = (equipped = {}) => ({ uid: 1, equipped });

/** Rolls one container of a type many times. */
function rolls(type, area, { n = 4000, luck = 0, equipped = {}, seed = 1 } = {}) {
  const src = { rng: seed };
  const state = newish(equipped);
  return Array.from({ length: n }, () => rollContainer(src, state, { type }, area, luck));
}

const itemsOf = (results) => results.flatMap((result) => result.items);
const share = (list, test) => list.filter(test).length / list.length;
const isDrink = ({ id }) => ITEMS[id].type === 'drink';
const near = (actual, expected, slack) => (
  assert.ok(Math.abs(actual - expected) <= slack, `${actual} is not within ${slack} of ${expected}`)
);
/** The containers and groups outside inner rooms, which have tests of their own in rooms.test.js. */
const outside = ({ containers, groups }) => ({ containers: containers.filter(isOutside), groups: groups.filter(isOutside) });
const worlds = (n) => Array.from({ length: n }, (_, seed) => outside(buildWorld({ rng: seed }, 'blocks')));
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const closest = (points) => Math.min(...points.flatMap((a, i) => points.slice(i + 1).map((b) => gap(a, b))));

// --- The world ---

test('same seed, same world; different seed, different world', () => {
  assert.deepEqual(buildWorld({ rng: 7 }, 'blocks'), buildWorld({ rng: 7 }, 'blocks'));
  assert.notDeepEqual(buildWorld({ rng: 7 }, 'blocks'), buildWorld({ rng: 8 }, 'blocks'));
});

test('containers and guard groups sit inside their area, each kind at a distance from its own', () => {
  const inside = ({ x, y, area }, edge) => {
    const [left, top, width, height] = AREAS[area].rect;
    return x >= left + edge && x <= left + width - edge && y >= top + edge && y <= top + height - edge;
  };
  for (const { containers, groups } of worlds(500)) {
    assert.ok(containers.every((c) => inside(c, 2)), 'container at the edge');
    assert.ok(groups.every((g) => inside(g, 4)), 'group at the edge');
    AREAS.forEach((_, area) => {
      assert.ok(closest(containers.filter((c) => c.area === area)) >= 4, 'containers overlap');
      assert.ok(closest(groups.filter((g) => g.area === area)) >= 6, 'groups overlap');
    });
  }
});

test('containers and groups start closed and unbeaten, with unique ids, and are plain JSON', () => {
  const world = buildWorld({ rng: 3 }, 'blocks');
  const all = [...world.containers, ...world.groups];
  assert.equal(new Set(all.map(({ id }) => id)).size, all.length);
  assert.ok(world.containers.every((c) => c.open === false));
  assert.ok(world.groups.every((g) => g.done === false));
  assert.deepEqual(JSON.parse(JSON.stringify(world)), world);
});

test('container counts are 14, 10, 12, 13', () => {
  const { containers } = outside(buildWorld({ rng: 1 }, 'blocks'));
  assert.deepEqual(AREAS.map((_, i) => containers.filter((c) => c.area === i).length), [14, 10, 12, 13]);
  AREAS.forEach((area, i) => {
    for (const [type, n] of Object.entries(area.containers)) {
      assert.equal(containers.filter((c) => c.area === i && c.type === type).length, n);
    }
  });
});

test('guard groups follow their area: number, size, kinds and full HP', () => {
  for (const { groups } of worlds(200)) {
    AREAS.forEach((area, i) => {
      const [minGroups, maxGroups, minSize, maxSize, weights] = area.guards;
      const here = groups.filter((g) => g.area === i);
      assert.ok(here.length >= minGroups && here.length <= maxGroups);
      for (const { guards } of here) {
        assert.ok(guards.length >= minSize && guards.length <= maxSize);
        assert.ok(guards.every(({ kind, hp }) => kind in weights && hp === GUARDS[kind].hp));
      }
    });
  }
});

// --- Containers ---

test('ValuMart always holds a drink', () => {
  for (let seed = 0; seed < 200; seed++) {
    const src = { rng: seed };
    const state = newish();
    const { containers } = buildWorld(src, 'blocks');
    const found = containers.filter((c) => c.area === 0)
      .flatMap((c) => rollContainer(src, state, c, VALU, 0).items);
    assert.ok(found.some(isDrink), `no drink with seed ${seed}`);
  }
});

test('guns and gear stop at Epic', () => {
  const state = newish();
  const src = { rng: 5 };
  const found = [];
  AREAS.forEach((area) => {
    for (let n = 0; n < 5000; n++) {
      for (const piece of rollContainer(src, state, { type: 'safe' }, area, 3).equipment) found.push({ piece, area });
    }
  });
  assert.ok(found.some(({ piece }) => piece.rarity === 3));
  assert.ok(found.some(({ piece }) => GUNS[piece.id]) && found.some(({ piece }) => GEAR[piece.id]));
  for (const { piece, area } of found) {
    assert.ok(piece.rarity >= 0 && piece.rarity <= 3);
    assert.ok((GUNS[piece.id] ?? GEAR[piece.id]).level <= area.level + 4, `${piece.id} in ${area.id}`);
  }
  assert.equal(new Set(found.map(({ piece }) => piece.uid)).size, found.length);
});

test('gun and gear chances follow the container', () => {
  const found = (type, table) => share(rolls(type, DEPOT, { n: 20000 }), ({ equipment }) => equipment.some((e) => table[e.id]));
  near(found('locker', GEAR), 3 * B.loot.gearChance * filled, 0.004);
  near(found('safe', GEAR), 4 * B.loot.gearChance, 0.005);
  near(found('locker', GUNS), CONTAINERS.locker.gun * filled, 0.005);
  near(found('safe', GUNS), CONTAINERS.safe.gun, 0.008);
  assert.equal(found('shelf', GUNS), 0);
});

test('rarer equipment deeper in and with luck', () => {
  const rare = (area, luck) => {
    const pieces = rolls('safe', area, { n: 30000, luck }).flatMap((r) => r.equipment);
    return share(pieces, (e) => e.rarity >= 2);
  };
  assert.ok(rare(CULTURE, 0) > rare(VALU, 0) + 0.04);
  assert.ok(rare(VALU, 1) > rare(VALU, 0) + 0.04);
});

test('looted guns come part-loaded', () => {
  const guns = rolls('safe', CULTURE, { n: 30000 }).flatMap((r) => r.equipment).filter((e) => GUNS[e.id]);
  assert.ok(guns.some((g) => GUNS[g.id].tube) && guns.some((g) => GUNS[g.id].ammo === 'cell'));
  for (const { id, loaded } of guns) {
    const { tube, ammo } = GUNS[id];
    assert.equal(loaded.size, tube ?? ITEMS[ammo === 'cell' ? 'cell' : `m_${ammo}`].rounds);
    assert.ok(loaded.rounds > 0 && loaded.rounds < loaded.size, `${id} has ${loaded.rounds} of ${loaded.size}`);
  }
});

test('containers hold 3 to 6 things, and now and then one is nearly empty; safes never are', () => {
  const things = ({ items, equipment }) => items.length + equipment.length;
  for (const [type, { items: [fewest, most], sparse }] of Object.entries(CONTAINERS)) {
    const all = rolls(type, DEPOT, { n: 10000 }).map(things);
    const [full, few] = [all.filter((n) => n >= 3), all.filter((n) => n < 3)];
    near(few.length / all.length, sparse, 0.012);
    assert.deepEqual([...new Set(full)].sort(), Array.from({ length: most - fewest + 1 }, (_, i) => fewest + i), type);
    if (sparse) assert.deepEqual([...new Set(few)].sort(), [0, 1, 2], type);
  }
});

test('a nearly empty container has no cash either; cash and coins stay in range', () => {
  const [low, high] = CONTAINERS.register.cash;
  const [least, most] = CONTAINERS.safe.cash;
  const registers = rolls('register', VALU);
  assert.ok(registers.every((r) => (r.items.length + r.equipment.length > 2 ? r.cash >= low && r.cash <= high : r.cash === 0)));
  assert.ok(registers.every((r) => r.coins === 0));
  const safes = rolls('safe', VALU);
  assert.ok(safes.every((r) => r.cash >= least && r.cash <= most));
  assert.deepEqual([...new Set(safes.map((r) => r.coins))].sort(), [1, 2, 3]);
  assert.equal(rolls('shelf', VALU)[0].cash, 0);
});

test('loot comes from the area table, shifted by the container bias and by luck', () => {
  const loot = (type, area, luck = 0) => itemsOf(rolls(type, area, { luck }))
    .filter(({ id }) => !['ammo', 'mag', 'med'].includes(ITEMS[id].type));
  assert.ok(loot('cabinet', GALLERY).every(({ id }) => id in GALLERY.loot));
  const art = (list) => share(list, ({ id }) => ITEMS[id].type === 'art');
  assert.ok(art(loot('case', GALLERY)) > art(loot('crate', GALLERY)));
  const rare = (list) => share(list, ({ id }) => ITEMS[id].rarity >= 2);
  assert.ok(rare(loot('crate', CULTURE, 1)) > rare(loot('crate', CULTURE, 0)) + 0.05);
});

test('supplies turn up at the odds of the container', () => {
  const has = (results, type) => share(results, (r) => r.items.some(({ id }) => ITEMS[id].type === type));
  const lockers = rolls('locker', DEPOT, { n: 20000 });
  const crates = rolls('crate', DEPOT, { n: 20000 });
  near(has(crates, 'mag'), 0.025 * filled, 0.006);
  near(has(crates, 'med'), 0.05 * filled, 0.008);
  near(has(rolls('shelf', GALLERY, { n: 20000 }), 'med'), 0.02 * filled, 0.005);
  near(has(lockers, 'med'), 0.06 * filled, 0.008);
  near(has(crates, 'ammo'), B.loot.supplies.crate.ammo * filled, 0.01);
  near(has(lockers, 'ammo'), B.loot.supplies.locker.ammo * filled, 0.01);
  assert.ok(!itemsOf(rolls('case', GALLERY)).some(({ id }) => ['ammo', 'mag', 'med'].includes(ITEMS[id].type)));
});

test('loose rounds follow the carried gun half the time, otherwise the side; stacks are sized by kind', () => {
  const ammo = (area, equipped) => itemsOf(rolls('locker', area, { n: 20000, equipped }))
    .filter(({ id }) => ITEMS[id].type === 'ammo');
  const unarmed = ammo(DEPOT, {});
  assert.deepEqual([...new Set(unarmed.map(({ id }) => id))].sort(), ['r_heavy', 'r_light', 'r_shell']);
  assert.ok(ammo(VALU, {}).every(({ id }) => id === 'r_pistol'));
  const armed = ammo(DEPOT, { primary: gun('smg', 30), sidearm: null });
  near(share(armed, ({ id }) => id === 'r_pistol'), 0.5, 0.03);
  for (const { id, n } of [...unarmed, ...armed]) {
    const [least, most] = B.loot.rounds[ITEMS[id].ammo];
    assert.ok(n >= least && n <= most, `${id} x${n}`);
  }
});

test('half the container magazines fit the carried gun; a shotgun alone gets the side\'s', () => {
  const mags = (area, equipped) => itemsOf(rolls('locker', area, { n: 40000, equipped }))
    .filter(({ id }) => ITEMS[id].type === 'mag');
  const ammoShare = (list, ammo) => share(list, ({ id }) => ITEMS[id].ammo === ammo);
  // In the Depot only a carried SMG calls for pistol magazines.
  const armed = mags(DEPOT, { primary: gun('smg', 30), sidearm: null });
  near(ammoShare(armed, 'pistol'), 0.5, 0.03);
  const shotgun = mags(DEPOT, { primary: gun('pump', 6), sidearm: null });
  assert.deepEqual([...new Set(shotgun.map(({ id }) => ITEMS[id].ammo))].sort(), ['heavy', 'light']);
  near(ammoShare(shotgun, 'light'), 0.75, 0.03);
});

test('magazines are part-loaded, one in eight extended; cells only come whole', () => {
  const found = itemsOf(rolls('locker', VALU, { n: 40000 }));
  assert.ok(!found.some(({ id }) => id === 'r_cell'));
  const cells = found.filter(({ id }) => id === 'cell');
  assert.ok(cells.length > 0);
  const mags = found.filter(({ id }) => ITEMS[id].type === 'mag');
  for (const { id, n, rounds } of mags) {
    assert.equal(rounds.length, n);
    assert.ok(rounds.every((r) => r > 0 && r <= ITEMS[id].rounds));
  }
  assert.ok(cells.some(({ rounds }) => rounds[0] < 20) && cells.some(({ rounds }) => rounds[0] === 20));
  const light = itemsOf(rolls('locker', DEPOT, { n: 40000 })).filter(({ id }) => ITEMS[id].type === 'mag');
  assert.ok(light.every(({ id }) => ITEMS[id].ammo !== 'shell'));
  near(share(light, ({ id }) => id.endsWith('_x')), 1 / 8, 0.02);
});

// --- Guards ---

test('guard drops match their side', () => {
  const allowed = { valu: ['pistol', 'cell'], directorate: ['light', 'heavy', 'shell'] };
  for (const guard of Object.values(GUARDS)) {
    const src = { rng: 9 };
    const results = Array.from({ length: 2000 }, () => rollDrops(src, newish({ primary: gun('arifle', 30) }), [{ kind: guard.id }]));
    for (const { id, rounds } of itemsOf(results)) {
      const { type, ammo } = ITEMS[id];
      if (type === 'ammo' || type === 'mag') assert.ok(allowed[guard.side].includes(ammo), `${guard.id} dropped ${id}`);
      else assert.equal(id, guard.drop.id);
      if (id === 'cell') assert.ok(rounds[0] > 0 && rounds[0] <= 20);
    }
    near(share(results, (r) => r.items.some(({ id }) => id === guard.drop.id)), guard.drop.chance, 0.04);
    near(share(results, (r) => r.coins === 1), guard.coins, 0.03);
    assert.ok(results.every((r) => r.cash === 0 && !r.equipment.length));
  }
});

test('guards with magazine ammo sometimes drop a part-loaded standard magazine', () => {
  for (const guard of Object.values(GUARDS)) {
    const src = { rng: 11 };
    const results = Array.from({ length: 5000 }, () => rollDrops(src, newish(), [{ kind: guard.id }]));
    const mags = itemsOf(results).filter(({ id }) => id.startsWith('m_'));
    const type = guard.ammo?.type;
    if (!['pistol', 'light', 'heavy'].includes(type)) {
      assert.equal(mags.length, 0, `${guard.id} dropped a magazine`);
      continue;
    }
    near(mags.length / results.length, 0.1, 0.015);
    for (const { id, n, rounds } of mags) {
      assert.equal(id, `m_${type}`);
      assert.equal(n, 1);
      assert.equal(rounds.length, 1);
      assert.ok(rounds[0] > 0 && rounds[0] < ITEMS[id].rounds, `${id} has ${rounds[0]}`);
    }
  }
});

test('every guard in the list rolls its own drops', () => {
  const src = { rng: 2 };
  const squad = [{ kind: 'riot' }, { kind: 'riot' }, { kind: 'riot' }, { kind: 'riot' }];
  const most = Math.max(...Array.from({ length: 200 }, () => rollDrops(src, newish(), squad).coins));
  assert.ok(most >= 2);
});

// --- Danger ---

const freeKit = () => ({
  primary: null,
  sidearm: gun('pistol', 18),
  helmet: null,
  armor: null,
  rig: null,
  backpack: inst('backpack1'),
  boots: inst('boots1'),
  tool: null,
});
const freeRig = () => ({ stacks: [{ id: 'bandage', n: 1 }, { id: 'r_pistol', n: 36 }], held: [] });
const untrained = handlingOf(newSkills());
/** How a runner handles guns who has every mastery at level 20. */
const master = handlingOf({ masteries: Object.fromEntries(Object.keys(MASTERIES).map((id) => [id, 1e9])) });
const halfway = handlingOf({ masteries: Object.fromEntries(Object.entries(MASTERIES).map(([id, { first }]) => [id, first * 10 ** CURVE + 1e-6])) });
const squad = (...kinds) => ({ guards: kinds.map((kind) => ({ kind, hp: GUARDS[kind].hp })) });

test('danger falls with better gear and rises with injuries and bigger groups', () => {
  const group = squad('enforcer', 'enforcer', 'riot');
  const measure = (equipped, body = newBody(), rig = freeRig(), against = group) => danger(equipped, body, rig, against, untrained);
  const base = measure(freeKit());

  assert.ok(measure({ ...freeKit(), armor: inst('armor2') }) < base);
  assert.ok(measure({ ...freeKit(), helmet: inst('helmet2') }) < base);
  assert.ok(measure({ ...freeKit(), primary: gun('arifle', 30) }) < base);

  const hurt = newBody();
  hurt.parts.chest.hp = 30;
  assert.ok(measure(freeKit(), hurt) > base);
  const armless = newBody();
  armless.parts.armL.zero = true;
  armless.parts.armL.hp = 0;
  assert.ok(measure(freeKit(), armless) > base);

  assert.ok(measure(freeKit(), newBody(), freeRig(), squad('enforcer', 'enforcer', 'riot', 'marksman')) > base);
});

test('danger counts only guns with something to fire, and uses fists otherwise', () => {
  const group = squad('contractor', 'contractor');
  const measure = (equipped, stacks = []) => danger(equipped, newBody(), { stacks, held: [] }, group, untrained);
  const fists = measure({});
  const dry = { primary: gun('arifle', 0), sidearm: null };
  assert.equal(measure(dry), fists);
  // Loose rounds are no use without a magazine to swap in.
  assert.equal(measure(dry, [{ id: 'r_light', n: 60 }]), fists);
  assert.ok(measure(dry, [{ id: 'm_light', n: 1, rounds: [30] }]) < fists);
  assert.ok(measure({ primary: gun('pump', 0) }, [{ id: 'r_shell', n: 5 }]) < fists);
});

test('a piercing shot is worth more against a group', () => {
  const measure = (id, group) => danger({ primary: gun(id, 20) }, newBody(), { stacks: [], held: [] }, group, untrained);
  const growth = (id) => measure(id, squad('riot', 'riot', 'riot')) / measure(id, squad('riot'));
  assert.ok(growth('rail') < growth('lrifle') / 2);
});

test('only living guards count, at their current HP', () => {
  const measure = (guards) => danger(freeKit(), newBody(), freeRig(), { guards }, untrained);
  const whole = measure([{ kind: 'riot', hp: 90 }]);
  assert.equal(measure([{ kind: 'riot', hp: 90 }, { kind: 'riot', hp: 0 }]), whole);
  assert.ok(measure([{ kind: 'riot', hp: 45 }]) < whole);
});

test('danger is finite and above 0 for any input', () => {
  const dead = newBody();
  for (const part of Object.values(dead.parts)) Object.assign(part, { hp: 0, zero: true, broken: true });
  const armor = { primary: gun('rail', 20), helmet: inst('helmet3', { rarity: 3 }), armor: inst('armor3', { rarity: 3, bonus: 'block' }) };
  const cases = [
    danger({}, dead, freeRig(), squad('marksman', 'marksman', 'marksman', 'marksman'), untrained),
    danger(armor, newBody(), freeRig(), squad('drone'), untrained),
    danger(freeKit(), newBody(), freeRig(), { guards: [] }, untrained),
    danger(freeKit(), dead, freeRig(), { guards: [{ kind: 'drone', hp: 0 }] }, untrained),
  ];
  for (const value of cases) assert.ok(Number.isFinite(value) && value > 0, String(value));
});

test('a free kit runner finds ValuMart safe and the Depot too dangerous', () => {
  const at = (...kinds) => danger(freeKit(), newBody(), freeRig(), squad(...kinds), untrained);
  for (const kind of Object.keys(VALU.guards[4])) assert.ok(at(kind) < 1, `${kind}: ${at(kind)}`);
  const [, , smallest] = DEPOT.guards;
  for (const kind of Object.keys(DEPOT.guards[4])) {
    const group = Array(smallest).fill(kind);
    assert.ok(at(...group) > 1, `${group}: ${at(...group)}`);
  }
});

test('danger falls with mastery of the gun that is carried, and not of another', () => {
  const group = squad('enforcer', 'riot');
  const pistols = handlingOf({ masteries: { ...newSkills().masteries, pistol: 1e9 } });
  const measure = (id, handling) => danger({ [GUNS[id].slot]: gun(id, 9) }, newBody(), freeRig(), group, handling);
  for (const id of Object.keys(GUNS)) assert.ok(measure(id, master) < measure(id, untrained), id);
  assert.ok(measure('pistol', pistols) < measure('pistol', untrained));
  assert.equal(measure('smg', pistols), measure('smg', untrained));
  assert.equal(danger({}, newBody(), freeRig(), group, master), danger({}, newBody(), freeRig(), group, untrained), 'bare hands');
});

/** Has a gun with full magazines fight guards like these many times, and gives the average seconds and damage. */
function fought(id, guards, handling, fights, dt) {
  const mag = GUNS[id].ammo === 'cell' ? 'cell' : `m_${GUNS[id].ammo}`;
  const { rounds } = ITEMS[mag];
  const stats = { ...runnerStats({}), block: Object.fromEntries(Object.keys(newBody().parts).map((part) => [part, 9])) };
  const health = (list) => list.reduce((sum, { hp }) => sum + hp, 0);
  const sum = { seconds: 0, damage: 0 };
  for (let seed = 1; seed <= fights; seed++) {
    const group = { id: 1, guards: structuredClone(guards) };
    const rig = { w: 1, h: 1, stacks: [{ id: mag, n: 99, rounds: Array(99).fill(rounds) }], held: [] };
    const guns = { primary: null, sidearm: null, [GUNS[id].slot]: gun(id, rounds) };
    const ctx = { rng: { rng: seed * 7919 }, fight: startFight(group), group, body: newBody(), guns, rig, stats, handling };
    while (!ctx.fight.over) stepFight(ctx, dt);
    sum.seconds += ctx.fight.t - B.fight.firstShot;
    sum.damage += health(guards) - health(group.guards);
  }
  return { seconds: sum.seconds / fights, damage: sum.damage / fights };
}

const expectedDanger = (id, guards, handling) => danger({ [GUNS[id].slot]: gun(id, 9) }, newBody(), freeRig(), { guards }, handling);

test('danger expects of each gun what it does in a long fight: with recoil, the climb of a beam, empty reloads and mastery', () => {
  const tank = [{ kind: 'drone', hp: 20000 }]; // more than any gun does before the fight ends
  // Not the sniper's first shot, which danger leaves out, nor shotguns, which fire part-loaded.
  const ids = ['pistol', 'mpistol', 'smg', 'hsmg', 'arifle', 'burst', 'lmg', 'hcannon', 'brifle', 'lpistol', 'lrifle', 'beam'];
  const both = (id, handling) => expectedDanger(id, tank, handling) * fought(id, tank, handling, 12, B.tick).damage;
  const same = both('pistol', untrained);
  for (const id of ids) {
    for (const [name, handling] of Object.entries({ untrained, halfway, master })) {
      const share = both(id, handling) / same;
      assert.ok(Math.abs(share - 1) < 0.04, `${id}, ${name}: ${share}`);
    }
  }
});

test('danger expects no longer fights of a beam than of a laser rifle, for how long they really are', () => {
  for (const kinds of [['enforcer'], ['contractor', 'contractor'], ['riot', 'riot', 'riot'], ['enforcer', 'enforcer', 'riot']]) {
    const { guards } = squad(...kinds);
    const ratio = (id) => expectedDanger(id, guards, untrained) / fought(id, guards, untrained, 300, 0.01).seconds;
    const share = ratio('beam') / ratio('lrifle');
    assert.ok(share > 0.8 && share < 1.25, `${kinds}: ${share}`);
  }
});

// --- Paths ---

test('paths go across first, then down, and stop at the ends', () => {
  const from = [10, 20];
  const to = [4, 28];
  assert.equal(pathLength(from, to), 14);
  assert.deepEqual(pathPoint(from, to, 0), from);
  assert.deepEqual(pathPoint(from, to, 2), [8, 20]);
  assert.deepEqual(pathPoint(from, to, 6), [4, 20]);
  assert.deepEqual(pathPoint(from, to, 9), [4, 23]);
  assert.deepEqual(pathPoint(from, to, 99), to);
  assert.deepEqual(pathPoint(from, to, -1), from);
  assert.equal(pathLength(from, from), 0);
  assert.deepEqual(pathPoint(from, from, 3), from);
});

test('the way ahead turns once, or follows the way round guards while heading out', () => {
  const run = { map: 'blocks', containers: [{ id: 3, x: 4, y: 28 }], target: 3, leaving: null };
  const { exit } = MAPS.blocks;
  const from = [10, 20];
  assert.deepEqual(wayPoints(run, from), [[4, 20], [4, 28]]);
  assert.deepEqual(wayPoints(run, from)[0], pathPoint(from, [4, 28], 6), 'where the path turns');
  assert.deepEqual(wayPoints({ ...run, target: 'exit' }, from), [[exit[0], 20], exit]);
  assert.deepEqual(wayPoints({ ...run, target: null }, from), [], 'going nowhere');
  const round = [[12, 24], [4, 28]];
  const out = { ...run, leaving: 'pack', way: { to: 3, points: round } };
  assert.deepEqual(wayPoints(out, from), round);
  assert.deepEqual(wayPoints({ ...out, target: 'exit' }, from), [[exit[0], 20], exit], 'a way to somewhere else');
  assert.deepEqual(wayPoints({ ...out, way: undefined }, from), [[4, 20], [4, 28]], 'in saves without a way');
});
