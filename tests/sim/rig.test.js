import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addToRig, canReload, hasShare, swapMag, loadRound, loadShell, useMed, countRounds, lowAmmo, canLoad } from '../../src/sim/rig.js';
import { isValid, place } from '../../src/sim/grid.js';
import { chance, int, pick } from '../../src/sim/rng.js';
import { GUNS } from '../../src/data/guns.js';
import { ITEMS } from '../../src/data/items.js';

/** A rig with these stacks in it. */
function rigIn(w, h, ...stacks) {
  const rig = { w, h, stacks: [], held: [] };
  for (const stack of stacks) assert.ok(place(rig, structuredClone(stack)), 'the test rig is too small');
  return rig;
}
const rigOf = (...stacks) => rigIn(6, 4, ...stacks);
/** The stacks without their places, which have to be valid. */
function inside(rig) {
  assert.ok(isValid(rig));
  return rig.stacks.map(({ x, y, turned, ...stack }) => stack);
}
const gunOf = (id, rounds, size) => ({ id, loaded: rounds === null ? null : { size, rounds } });
const mags = (id, ...rounds) => ({ id, n: rounds.length, rounds });
const loose = (id, n) => ({ id, n });
/** Loads rounds until the one that fills a magazine or is the last. Returns how many. */
function fillOne(rig, gun = gunOf('arifle', 30, 30)) {
  for (let n = 0; ; n++) {
    const loaded = loadRound(rig, [gun]);
    if (!loaded) return n;
    if (loaded.rounds === loaded.size) return n + 1;
  }
}

test('magazines fit every gun with that ammo', () => {
  for (const id of ['arifle', 'burst', 'lmg']) {
    const gun = gunOf(id, 0, 30);
    const rig = rigOf(mags('m_light', 25));
    assert.equal(swapMag(rig, gun), true, id);
    assert.deepEqual(gun.loaded, { size: 30, rounds: 25 });
  }
  const gun = gunOf('smg', 0, 18);
  assert.equal(swapMag(rigOf(mags('m_light', 25)), gun), false);
  assert.deepEqual(gun.loaded, { size: 18, rounds: 0 });
});

test('swapMag takes the fullest spare and keeps the old one', () => {
  const gun = gunOf('arifle', 0, 30);
  const rig = rigOf(mags('m_light', 11, 30));
  assert.ok(swapMag(rig, gun));
  assert.equal(gun.loaded.rounds, 30);
  assert.equal(rig.stacks[0].n, 2);
  assert.deepEqual([...rig.stacks[0].rounds].sort((a, b) => a - b), [0, 11]);
});

test('extended and standard magazines keep their own size when swapped', () => {
  const gun = gunOf('arifle', 4, 30);
  const rig = rigOf(mags('m_light', 20), mags('m_light_x', 50));
  assert.ok(swapMag(rig, gun));
  assert.deepEqual(gun.loaded, { size: 60, rounds: 50 });
  assert.deepEqual(inside(rig), [mags('m_light', 20, 4)]);

  gun.loaded.rounds = 1;
  assert.ok(swapMag(rig, gun));
  assert.deepEqual(gun.loaded, { size: 30, rounds: 20 });
  assert.deepEqual(inside(rig), [mags('m_light', 4), mags('m_light_x', 1)]);
});

test('a magazine from a gun is held when the rig is full, and goes in when there is room', () => {
  // The old extended magazine needs a stack of its own, and there are no two squares for it.
  const gun = gunOf('arifle', 7, 60);
  const rig = rigIn(3, 1, mags('m_light', 30, 12), loose('bandage', 1));
  assert.ok(swapMag(rig, gun));
  assert.deepEqual(gun.loaded, { size: 30, rounds: 30 });
  assert.deepEqual(inside(rig), [mags('m_light', 12), loose('bandage', 1)]);
  assert.deepEqual(rig.held, [mags('m_light_x', 7)]);

  // It counts like anything in the rig, and takes no room from it.
  assert.equal(countRounds(rig, [gun]).light, 30 + 12 + 7);
  assert.equal(addToRig(rig, 'splint', 1, [gun]), 0);
  gun.loaded.rounds = 0;
  assert.equal(canReload(rigIn(1, 1), gun), false);
  assert.equal(canReload({ ...rigIn(1, 1), held: rig.held }, gun), true);

  // One free square is not enough. Swapping the light magazine out makes two more, and they are used.
  assert.ok(useMed(rig, 'bandage'));
  assert.equal(rig.held.length, 1);
  assert.ok(swapMag(rig, gun)); // the 12, with the empty one going back in its place
  assert.deepEqual([gun.loaded, inside(rig), rig.held], [{ size: 30, rounds: 12 }, [mags('m_light', 0)], [mags('m_light_x', 7)]]);
  gun.loaded.rounds = 0;
  assert.ok(swapMag(rig, gun)); // the held one, straight from where it is
  assert.deepEqual([gun.loaded, inside(rig), rig.held], [{ size: 60, rounds: 7 }, [mags('m_light', 0, 0)], []]);
});

test('held magazines go in once a med, loose rounds or a useless stack has made room', () => {
  const med = { ...rigIn(3, 1, loose('splint', 1), loose('bandage', 1)), held: [mags('m_light', 4, 5)] };
  assert.ok(useMed(med, 'splint'));
  assert.deepEqual([inside(med), med.held], [[loose('bandage', 1), mags('m_light', 4, 5)], []]);

  // Held ones are filled up like any other.
  const refilled = { ...rigIn(2, 1, loose('r_light', 5), loose('r_light', 21)), held: [mags('m_light', 4)] };
  assert.equal(fillOne(refilled), 26);
  assert.deepEqual([inside(refilled), refilled.held], [[mags('m_light', 30)], []]);

  const swapped = { ...rigIn(2, 1, mags('m_heavy', 10)), held: [mags('cell', 9)] };
  assert.equal(addToRig(swapped, 'bandage', 1, [gunOf('lpistol', 20, 20)]), 1);
  assert.deepEqual([inside(swapped), swapped.held], [[loose('bandage', 1), mags('cell', 9)], []]);
});

test('a swapped out magazine starts a new stack when the open one holds three', () => {
  const gun = gunOf('arifle', 2, 30);
  const rig = rigOf(mags('m_light', 5, 6, 7), mags('m_light_x', 40));
  assert.ok(swapMag(rig, gun));
  assert.deepEqual(inside(rig), [mags('m_light', 5, 6, 7), mags('m_light', 2)]);
});

test('swapMag changes nothing unless a spare has more rounds than the loaded one', () => {
  for (const [loadedRounds, spare] of [[0, 0], [10, 10], [10, 3], [null, 0]]) {
    const gun = gunOf('arifle', loadedRounds, 30);
    const rig = rigOf(mags('m_light', spare));
    assert.equal(swapMag(rig, gun), false);
    assert.deepEqual(gun, gunOf('arifle', loadedRounds, 30));
    assert.deepEqual(inside(rig), [mags('m_light', spare)]);
  }
});

test('swapMag puts a spare in an empty gun', () => {
  const gun = gunOf('lpistol', null);
  const rig = rigOf(mags('cell', 14));
  assert.ok(swapMag(rig, gun));
  assert.deepEqual(gun.loaded, { size: 20, rounds: 14 });
  assert.deepEqual(inside(rig), []);
});

test('loadShell moves one shell into a shotgun until the tube is full', () => {
  const gun = gunOf('pump', 4, 6);
  const rig = rigOf(loose('r_shell', 3));
  assert.ok(loadShell(rig, gun));
  assert.ok(loadShell(rig, gun));
  assert.equal(loadShell(rig, gun), false);
  assert.equal(gun.loaded.rounds, 6);
  assert.deepEqual(inside(rig), [loose('r_shell', 1)]);
  gun.loaded.rounds = 0;
  assert.ok(loadShell(rig, gun));
  assert.deepEqual(inside(rig), []);
  assert.equal(loadShell(rig, gun), false);
});

test('loadShell does nothing for a magazine gun', () => {
  const rig = rigOf(loose('r_shell', 3));
  assert.equal(loadShell(rig, gunOf('arifle', 0, 30)), false);
  assert.deepEqual(inside(rig), [loose('r_shell', 3)]);
});

test('loadRound puts one round in the fullest magazine that is not full, and goes on with it', () => {
  const rig = rigOf(mags('m_light', 30, 8, 21), loose('r_light', 15));
  assert.deepEqual(loadRound(rig, [gunOf('arifle', 30, 30)]), { ammo: 'light', rounds: 22, size: 30 });
  assert.deepEqual(inside(rig), [mags('m_light', 30, 8, 22), loose('r_light', 14)]);
  assert.equal(fillOne(rig), 8);
  assert.deepEqual(inside(rig), [mags('m_light', 30, 8, 30), loose('r_light', 6)]);
  assert.equal(fillOne(rig), 6);
  assert.deepEqual(inside(rig), [mags('m_light', 30, 14, 30)]);
  assert.equal(fillOne(rig), 0);
});

test('loadRound includes the magazine in the gun', () => {
  const gun = gunOf('arifle', 25, 30);
  const rig = rigOf(mags('m_light', 8), loose('r_light', 40));
  assert.equal(fillOne(rig, gun), 5);
  assert.equal(gun.loaded.rounds, 30);
  assert.equal(fillOne(rig, gun), 22);
  assert.deepEqual(inside(rig), [mags('m_light', 30), loose('r_light', 13)]);
});

test('loadRound passes over magazines with no loose rounds, and those for guns that are not carried', () => {
  const rig = rigOf(mags('m_heavy', 9), mags('m_pistol_x', 3), loose('r_pistol', 60));
  const [rifle, pistol, laser] = [gunOf('arifle', 30, 30), gunOf('pistol', 18, 18), gunOf('lrifle', 3, 20)];
  assert.equal(loadRound(rig, [rifle, laser]), null);
  assert.equal(fillOne(rig, pistol), 33);
  assert.deepEqual(inside(rig), [mags('m_heavy', 9), mags('m_pistol_x', 36), loose('r_pistol', 27)]);
});

test('rounds are conserved', () => {
  const src = { rng: 7 };
  const guns = [gunOf('arifle', 30, 30), gunOf('pistol', null), gunOf('pump', 6, 6), gunOf('lrifle', 20, 20)];
  const rig = rigOf(
    mags('m_light', 30, 11), mags('m_light_x', 44), mags('m_pistol', 18, 3), mags('cell', 20, 5),
    loose('r_light', 60), loose('r_light', 60), loose('r_pistol', 60), loose('r_shell', 20));
  // How many magazines of each id there are, in the rig and in the guns.
  const magCounts = () => {
    const counts = {};
    const count = (id, n) => { counts[id] = (counts[id] ?? 0) + n; };
    for (const { id, rounds } of rig.stacks) if (rounds) count(id, rounds.length);
    for (const gun of guns) {
      if (gun.id === 'pump' || !gun.loaded) continue;
      const { ammo } = GUNS[gun.id];
      const extended = ammo !== 'cell' && gun.loaded.size !== ITEMS[`m_${ammo}`].rounds;
      count(ammo === 'cell' ? 'cell' : `m_${ammo}${extended ? '_x' : ''}`, 1);
    }
    return counts;
  };
  const total = magCounts();
  const calls = [
    (gun) => swapMag(rig, gun),
    (gun) => loadShell(rig, gun),
    (gun) => loadRound(rig, chance(src, 0.5) ? guns : [gun]),
  ];
  const worked = [0, 0, 0];

  for (let i = 0; i < 2000; i++) {
    const gun = pick(src, guns);
    // Shooting between calls keeps them busy.
    if (gun.loaded && chance(src, 0.5)) gun.loaded.rounds = int(src, 0, gun.loaded.rounds);
    const before = countRounds(rig, guns);
    const which = int(src, 0, 2);
    if (calls[which](gun)) worked[which] += 1;
    assert.deepEqual(countRounds(rig, guns), before);
    assert.deepEqual(magCounts(), total);
  }
  assert.ok(worked.every((n) => n > 5), `calls that did something: ${worked}`);
});

test('cells are never refilled from loose rounds', () => {
  const gun = gunOf('lrifle', 2, 20);
  const rig = rigOf(mags('cell', 0, 9), loose('r_light', 60));
  assert.equal(fillOne(rig, gun), 0);
  assert.equal(gun.loaded.rounds, 2);
  assert.deepEqual(inside(rig), [mags('cell', 0, 9), loose('r_light', 60)]);
});

test('hasShare looks at the gun and its fullest spare magazine, and asks for at least one shot', () => {
  const rig = rigOf(mags('m_light', 4, 15), mags('m_pistol', 18), loose('r_light', 60), loose('r_shell', 20));
  assert.equal(hasShare(rig, gunOf('arifle', 0, 30), 0.5), true);
  assert.equal(hasShare(rig, gunOf('arifle', 14, 30), 0.6), false);
  assert.equal(hasShare(rig, gunOf('arifle', 18, 30), 0.6), true);
  assert.deepEqual([2, 3].map((n) => hasShare(rig, gunOf('pump', n, 6), 0.5)), [false, true]);
  assert.deepEqual([0, 1].map((n) => hasShare(rig, gunOf('pump', n, 6), 0)), [false, true]);
  assert.deepEqual([1, 2].map((n) => hasShare(rig, gunOf('rail', n, 20), 0)), [false, true]); // it uses 2 per shot
});

test('loadRound fills a tube shell by shell, and the first gun before the second', () => {
  const guns = [gunOf('pump', 4, 6), gunOf('pistol', 17, 18)];
  const rig = rigOf(loose('r_shell', 20), loose('r_pistol', 5));
  const all = [];
  for (let one = loadRound(rig, guns); one; one = loadRound(rig, guns)) all.push(one);
  assert.deepEqual(all, [
    { ammo: 'shell', rounds: 5, size: 6 }, { ammo: 'shell', rounds: 6, size: 6 }, { ammo: 'pistol', rounds: 18, size: 18 },
  ]);
  assert.deepEqual(inside(rig), [loose('r_shell', 18), loose('r_pistol', 4)]);
});

test('addToRig fills open stacks, then free squares', () => {
  const rig = rigIn(3, 1, loose('r_light', 50));
  assert.equal(addToRig(rig, 'r_light', 80, []), 80);
  assert.deepEqual(inside(rig), [loose('r_light', 60), loose('r_light', 60), loose('r_light', 10)]);
});

test('addToRig keeps the rounds of each magazine, full by default', () => {
  const rig = rigOf(mags('m_light', 1, 2));
  const found = [7, 8];
  assert.equal(addToRig(rig, 'm_light', 2, [], found), 2);
  assert.equal(addToRig(rig, 'cell', 1, []), 1);
  assert.deepEqual(inside(rig), [mags('m_light', 1, 2, 7), mags('m_light', 8), mags('cell', 20)]);
  assert.deepEqual(found, [7, 8]);
});

test('a find that only partly fits leaves the rest', () => {
  const rig = rigIn(1, 1, loose('r_heavy', 25));
  assert.equal(addToRig(rig, 'r_heavy', 12, []), 5);
  assert.deepEqual(inside(rig), [loose('r_heavy', 30)]);
});

test('a useful find replaces rounds for a gun not carried', () => {
  const rig = rigIn(3, 1, loose('r_shell', 20), mags('m_light', 30));
  assert.equal(addToRig(rig, 'r_light', 45, [gunOf('arifle', 30, 30)]), 45);
  assert.deepEqual(inside(rig), [mags('m_light', 30), loose('r_light', 45)]);
});

test('the useless stack with the lowest total value is replaced first', () => {
  const rig = rigIn(4, 1, loose('r_heavy', 30), loose('r_pistol', 40), mags('m_pistol', 18, 18)); // $150, $40, $24
  assert.equal(addToRig(rig, 'bandage', 1, []), 1);
  assert.deepEqual(inside(rig), [loose('r_heavy', 30), loose('r_pistol', 40), loose('bandage', 1)]);
});

test('as few useless stacks as possible are replaced, and only if that makes room', () => {
  // Two magazines make room for a medkit. So would one with both kinds of rounds, for less money.
  const gun = gunOf('smg', 18, 18);
  const rig = rigIn(4, 2, loose('r_shell', 1), loose('r_light', 1), mags('m_heavy', 10), mags('m_light', 30), loose('bandage', 1), loose('tourniquet', 1));
  assert.equal(addToRig(rig, 'medkit', 1, [gun]), 1);
  assert.deepEqual(inside(rig).map(({ id }) => id), ['r_shell', 'r_light', 'bandage', 'tourniquet', 'medkit']);

  const tight = rigIn(3, 1, loose('r_shell', 20), loose('bandage', 3), loose('tourniquet', 1));
  assert.equal(addToRig(tight, 'medkit', 1, [gun]), 0);
  assert.deepEqual(inside(tight), [loose('r_shell', 20), loose('bandage', 3), loose('tourniquet', 1)]);
});

test('a find that is not useful takes a free square but replaces nothing', () => {
  const rig = rigIn(2, 1, loose('r_pistol', 1));
  assert.equal(addToRig(rig, 'r_shell', 20, []), 20);
  assert.equal(addToRig(rig, 'r_heavy', 10, []), 0);
  assert.deepEqual(inside(rig), [loose('r_pistol', 1), loose('r_shell', 20)]);
});

test('a full rig of useful things leaves the find', () => {
  const rig = rigIn(3, 1, loose('bandage', 3), mags('m_light', 30, 30, 30));
  assert.equal(addToRig(rig, 'r_light', 30, [gunOf('arifle', 30, 30)]), 0);
  assert.deepEqual(rig, rigIn(3, 1, loose('bandage', 3), mags('m_light', 30, 30, 30)));
});

test('useMed takes one med and reports when there is none', () => {
  const rig = rigOf(loose('bandage', 2), loose('r_light', 10));
  assert.ok(useMed(rig, 'bandage'));
  assert.deepEqual(inside(rig), [loose('bandage', 1), loose('r_light', 10)]);
  assert.ok(useMed(rig, 'bandage'));
  assert.deepEqual(inside(rig), [loose('r_light', 10)]);
  assert.equal(useMed(rig, 'bandage'), false);
  assert.equal(useMed(rig, 'r_light'), false);
  assert.deepEqual(inside(rig), [loose('r_light', 10)]);
});

test('countRounds adds up guns, spares and loose rounds', () => {
  const rig = rigOf(mags('m_light', 11, 30), mags('cell', 7), loose('r_light', 5), loose('r_shell', 4), loose('bandage', 1));
  const guns = [gunOf('arifle', 12, 30), gunOf('pump', 2, 6), gunOf('pistol', null)];
  assert.deepEqual(countRounds(rig, guns), { pistol: 0, light: 58, heavy: 0, shell: 6, cell: 7 });
});

test('lowAmmo is true only when every carried gun has under one full reload left', () => {
  const low = gunOf('arifle', 9, 30);
  const shotgun = gunOf('pump', 2, 6);
  assert.equal(lowAmmo(rigOf(loose('r_light', 20)), [low]), true); // 29 of 30
  assert.equal(lowAmmo(rigOf(loose('r_light', 21)), [low]), false);
  assert.equal(lowAmmo(rigOf(mags('m_light', 21)), [low]), false);
  assert.equal(lowAmmo(rigOf(loose('r_shell', 3)), [low, shotgun]), true); // 9 of 30, 5 of 6
  assert.equal(lowAmmo(rigOf(loose('r_shell', 4)), [low, shotgun]), false);
  // The size is that of the magazine in the gun, or a standard one if there is none.
  assert.equal(lowAmmo(rigOf(loose('r_light', 40)), [gunOf('arifle', 0, 60)]), true);
  assert.equal(lowAmmo(rigOf(loose('r_light', 30)), [gunOf('arifle', null)]), false);
  // Rounds loaded in one gun cannot reload another.
  assert.equal(lowAmmo(rigOf(), [gunOf('arifle', 15, 30), gunOf('lmg', 15, 30)]), true);
  // Spares and loose rounds count for every gun that can use them.
  assert.equal(lowAmmo(rigOf(loose('r_light', 15)), [gunOf('arifle', 15, 30), gunOf('lmg', 0, 30)]), false);
  assert.equal(lowAmmo(rigOf(loose('r_light', 60)), []), true);
});

const stored = (items, filled = {}) => ({ items, filled });

test('canLoad says whether home storage can arm a gun', () => {
  const empty = gunOf('arifle', null);
  assert.equal(canLoad(gunOf('arifle', 1, 30), stored({})), true);
  assert.equal(canLoad(empty, stored({ r_light: 5 })), false);
  assert.equal(canLoad(empty, stored({ m_light: 1 })), false);
  assert.equal(canLoad(empty, stored({ r_light: 5, m_light: 1 })), true);
  assert.equal(canLoad(empty, stored({ r_light: 5, m_light_x: 1 })), true);
  assert.equal(canLoad(gunOf('arifle', 0, 30), stored({ r_light: 5 })), true);
  assert.equal(canLoad(empty, stored({ m_light_x: 2 }, { m_light_x: [4] })), true);
  assert.equal(canLoad(empty, stored({ m_pistol: 2 }, { m_pistol: [4] })), false);
  assert.equal(canLoad(gunOf('pump', 0, 6), stored({})), false);
  assert.equal(canLoad(gunOf('pump', 0, 6), stored({ r_shell: 1 })), true);
  assert.equal(canLoad(gunOf('lrifle', 0, 20), stored({})), false);
  assert.equal(canLoad(gunOf('lrifle', null), stored({ cell: 1 })), true);
  assert.equal(canLoad(gunOf('rail', 1, 20), stored({})), false); // it uses 2 per shot
});

test('canReload needs a spare that lets the gun fire, or a shell and room for it', () => {
  assert.equal(canReload(rigOf(mags('m_light', 0, 3)), gunOf('arifle', 0, 30)), true);
  assert.equal(canReload(rigOf(mags('m_light', 0, 3)), gunOf('arifle', null)), true);
  assert.equal(canReload(rigOf(mags('m_light', 0)), gunOf('arifle', 0, 30)), false);
  assert.equal(canReload(rigOf(mags('m_pistol', 9), loose('r_light', 9)), gunOf('arifle', 0, 30)), false);
  assert.equal(canReload(rigOf(mags('cell', 1)), gunOf('rail', 0, 20)), false); // it uses 2 per shot
  assert.equal(canReload(rigOf(loose('r_shell', 1)), gunOf('pump', 5, 6)), true);
  assert.equal(canReload(rigOf(loose('r_shell', 1)), gunOf('pump', 6, 6)), false);
  assert.equal(canReload(rigOf(), gunOf('pump', 0, 6)), false);
});
