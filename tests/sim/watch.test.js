import { test } from 'node:test';
import assert from 'node:assert/strict';
import B from '../../src/data/balance.js';
import { GUNS } from '../../src/data/guns.js';
import { MAPS } from '../../src/data/maps.js';
import { makeGun } from '../../src/sim/equipment.js';
import { startFight } from '../../src/sim/fight.js';
import { deathText } from '../../src/sim/nowText.js';
import { isOutside } from '../../src/sim/rooms.js';
import { beginRun, stepRun } from '../../src/sim/run.js';
import { areaStatus, attackKind, gunInHand, progress, spareAmmo, squares } from '../../src/sim/watch.js';
import { xpToNext } from '../../src/sim/xp.js';
import { kitSupplies, newState } from '../../src/state/state.js';

function kitRun() {
  const state = newState(1, 0);
  beginRun(state, 'blocks', kitSupplies());
  return state;
}

test('areaStatus says what is locked, too dangerous, finished and still to open', () => {
  const state = kitRun();
  const { run } = state;
  run.skipped = { 1: 'danger', 3: 'level' };
  const [opened, ...rest] = run.containers.filter((box) => isOutside(box) && box.area === 0);
  opened.open = true;
  for (const box of run.containers) if (box.area === 2) box.open = true;
  run.groups.find(({ area }) => area === 0).done = true;

  const areas = areaStatus(state);
  assert.deepEqual(areas.map((area) => area.state), ['open', 'danger', 'done', 'level']);
  assert.deepEqual(areas.map(({ isOut }) => isOut), [false, true, false, true]);
  assert.deepEqual(areas.map(({ text }) => text), [
    `1 of ${rest.length + 1} opened`, 'Too dangerous with this gear', 'Everything opened', 'Opens at level 12',
  ]);
  run.skipped[1] = 'worn';
  const { state: why, text, isOut } = areaStatus(state)[1];
  assert.deepEqual([why, text, isOut], ['worn', 'Too dangerous while hurt', true]);
  assert.deepEqual(areas.map(({ name }) => name), MAPS.blocks.areas.map(({ name }) => name));
  assert.equal(areas[0].groups, run.groups.filter((group) => isOutside(group) && group.area === 0).length - 1);
});

test('areaStatus says why a worn runner leaves an area halfway, and does not mark it as one they stay out of', () => {
  const state = kitRun();
  const { run } = state;
  const here = () => areaStatus(state)[0];
  const [first, ...rest] = run.containers.filter(({ area }) => area === 0);
  first.open = true;
  run.area = 0;
  Object.assign(run, { skipped: {}, leaving: 'worn' });
  assert.deepEqual([here().state, here().text, here().isOut], ['worn', 'Too dangerous while hurt', false]);
  assert.equal(areaStatus(state)[1].state, 'open', 'only the area they were in');
  assert.deepEqual(run.skipped, {}, 'its guards still notice the runner');

  run.leaving = 'hurt';
  assert.equal(here().state, 'open');
  run.leaving = 'worn';
  for (const box of rest) box.open = true;
  assert.equal(here().state, 'done');
});

test('areaStatus says Unlocked once the level is reached, though the run has not chosen again yet', () => {
  const state = kitRun();
  state.run.skipped = { 1: 'level', 2: 'danger', 3: 'level' };
  state.xp = xpToNext(1) - 1;
  assert.equal(areaStatus(state)[1].text, 'Opens at level 2');
  state.xp += 1;
  state.run.tally.xp = state.xp;
  const [, gallery, depot, vaults] = areaStatus(state);
  assert.deepEqual([gallery.state, gallery.text, gallery.isOut], ['unlocked', 'Unlocked', false]);
  assert.deepEqual([depot.text, depot.isOut], ['Too dangerous with this gear', true]);
  assert.deepEqual([vaults.text, vaults.isOut], ['Opens at level 12', true]);
  assert.deepEqual(state.run.skipped, { 1: 'level', 2: 'danger', 3: 'level' }, 'the run is not touched');
});

test('areaStatus says Unlocked for the next run when the level came from XP earned at home', () => {
  const state = kitRun();
  state.xp = xpToNext(1); // from a book: the run itself has earned nothing
  const [, gallery] = areaStatus(state);
  assert.deepEqual([gallery.state, gallery.text, gallery.isOut], ['next', 'Unlocked for the next run', true]);
  assert.equal(areaStatus(state)[2].text, 'Opens at level 4');

  // Once the run has earned the level itself, the runner does go there.
  state.run.tally.xp = xpToNext(1);
  assert.equal(areaStatus(state)[1].text, 'Unlocked');
});

test('gunInHand is the primary, or the sidearm without one, and the active gun in a fight', () => {
  const state = kitRun();
  const { sidearm } = state.equipped;
  assert.equal(gunInHand(state), sidearm);
  state.equipped.primary = makeGun(state, state, 'smg', 0);
  assert.equal(gunInHand(state), state.equipped.primary);
  state.run.fight = startFight(state.run.groups[0]);
  assert.equal(gunInHand(state), state.equipped.primary, 'before the first shot');
  state.run.fight.runner.active = 'sidearm';
  assert.equal(gunInHand(state), sidearm);
  state.run.fight.runner.active = 'fists';
  assert.equal(gunInHand(state), null);
});

test('spareAmmo counts full, part-full and empty magazines, the rounds in them and loose ones for the gun', () => {
  const state = newState(1, 0);
  const rig = {
    stacks: [
      { id: 'm_light', n: 3, rounds: [30, 11, 0] }, { id: 'm_light_x', n: 1, rounds: [60] }, { id: 'm_heavy', n: 1, rounds: [10] },
      { id: 'r_light', n: 60 }, { id: 'r_light', n: 5 }, { id: 'r_shell', n: 7 }, { id: 'bandage', n: 2 },
    ],
    held: [{ id: 'm_light_x', n: 1, rounds: [30] }],
  };
  const spares = (id) => spareAmmo(rig, makeGun(state, state, id, 0));
  assert.deepEqual(spares('arifle'), { full: 2, part: 2, empty: 1, rounds: 131, size: 210, loose: 65 });
  assert.deepEqual(spares('pump'), { full: 0, part: 0, empty: 0, rounds: 0, size: 0, loose: 7 });
  assert.deepEqual(spares('lrifle'), { full: 0, part: 0, empty: 0, rounds: 0, size: 0, loose: 0 });
});

test('progress runs from 0 to 1 over a search, and is null while walking', () => {
  const state = kitRun();
  assert.equal(progress(state), null);
  let filled = 0;
  for (let opened = 0; opened < 5; opened++) {
    while (state.run.phase !== 'open') stepRun(state);
    assert.equal(progress(state), 0);
    let last = 0;
    for (;;) {
      stepRun(state);
      if (!['open', 'identify'].includes(state.run.phase)) break;
      assert.ok(progress(state) > last && progress(state) <= 1, `${progress(state)} after ${last}`);
      last = progress(state);
    }
    // One tick before the end, which is an eighth of the last stack's share.
    const { length } = state.run.search.stacks;
    if (length) assert.ok(last > 1 - 0.13 / length, `${last} with ${length} stacks`);
    filled += length;
  }
  assert.ok(filled > 0);
});

test('progress covers treating, refilling, swapping, eating and waiting at the exit', () => {
  const state = kitRun();
  const { run } = state;
  Object.assign(run, { phase: 'treat', doing: { med: 'medkit', part: 'chest' }, timer: (B.body.treatTime.medkit * run.stats.treat) / 2 });
  assert.equal(progress(state), 0.5);
  state.equipped.sidearm.loaded.rounds = 3;
  Object.assign(run, { phase: 'refill', timer: B.loadRound.pistol / 2 });
  assert.equal(progress(state), 0.5);
  run.rig.stacks.push({ id: 'm_pistol', n: 1, rounds: [18] });
  Object.assign(run, { phase: 'swap', timer: GUNS.pistol.reload / 2 });
  assert.equal(progress(state), 0.5);
  Object.assign(run, { phase: 'eat', timer: B.run.eat / 4 });
  assert.equal(progress(state), 0.75);
  Object.assign(run, { phase: 'walk', target: 'exit', timer: B.run.exfil / 2 });
  assert.equal(progress(state), 0.5);
  run.pos = [20, 20];
  assert.equal(progress(state), null);
});

test('squares counts what is taken out of the whole bag', () => {
  assert.deepEqual(squares({ w: 5, h: 5, stacks: [] }), { used: 0, total: 25 });
  assert.deepEqual(squares({ w: 5, h: 5, stacks: [{ id: 'arifle', n: 1 }, { id: 'beans', n: 5 }] }), { used: 9, total: 25 });
});

test('attackKind follows what a guard fires', () => {
  assert.deepEqual(['enforcer', 'riot', 'drone', 'hound'].map(attackKind), ['light', 'shell', 'cell', null]);
});

test('deathText says what did it, and where', () => {
  assert.equal(deathText({ cause: 'shot', part: 'chest', by: 'enforcer' }), 'Shot in the chest by an enforcer');
  assert.equal(deathText({ cause: 'shot', part: 'head', by: 'hound' }), 'Mauled by a hound');
  assert.equal(deathText({ cause: 'bleed', part: 'chest', by: null }), 'Bled out from a chest wound');
  assert.equal(deathText({ cause: 'starved', part: 'head', by: null }), 'Died of hunger or thirst');
});
