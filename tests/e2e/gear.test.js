// What the runner wears, on the run screen, and guards that move on the map.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGear } from '../../src/sim/equipment.js';
import { anyRunning, equipped } from './games.js';
import { atBothSizes, open, runScreen, seen } from './helpers.js';

const worn = (page) => page.getByRole('group', { name: 'Worn gear', exact: true });
const line = (page) => page.locator('.run .picked');

/** A run in which these slots are changed. */
function wearing(change = () => {}) {
  const state = anyRunning(({ run }) => run.t > 5 && run.phase === 'walk' && !run.leaving, equipped());
  change(state, state.equipped);
  return state;
}

atBothSizes('worn gear is shown in eight places with its rarity in words, and what is missing', () => ({
  state: wearing((state, slots) => {
    slots.helmet = makeGear(state, state, 'helmet1', 3);
    slots.tool = null;
  }),
}), async (page) => {
  await seen(worn(page));
  const names = await worn(page).getByRole('button').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
  assert.equal(names.length, 8);
  assert.match(names[0], /^\w+ .+, Primary, in hand\. Damage /);
  assert.match(names[2], /^Epic .+, Helmet\. Protects head: Stops \d+%/);
  assert.match(names[7], /^Tool: nothing/);
  assert.equal(await worn(page).locator('.in-hand').count(), 1);
  assert.equal(await worn(page).locator('.vacant').count(), names.filter((name) => /: nothing/.test(name)).length);
  const colours = await worn(page).locator('button').evaluateAll((nodes) => [nodes[2], nodes[7]].map((node) => getComputedStyle(node).borderColor));
  assert.notEqual(colours[0], colours[1]);
});

atBothSizes('tapping a worn piece names it with its stats, and lets go of what was named', () => ({ state: wearing() }), async (page, { width }) => {
  const tile = worn(page).getByRole('button').first();
  await tile.scrollIntoViewIfNeeded();
  const scroll = await page.evaluate(() => scrollY);
  await (width < 500 ? tile.tap() : tile.click());
  assert.match(await line(page).textContent(), /, Primary, in hand\. Damage .+ a shot.*, fire rate .+ a second, accuracy \d+%/);
  assert.equal(await page.evaluate(() => scrollY), scroll);
  await page.keyboard.press('ArrowRight');
  assert.match(await line(page).textContent(), /Sidearm/);
  await page.keyboard.press('Escape');
  assert.match(await line(page).textContent(), /^Tap an item/);
});

atBothSizes('the tiles follow what is worn and in hand', () => ({ state: wearing() }), async (page) => {
  const result = await page.evaluate(async () => {
    const { runView } = await import('/src/ui/runView.js');
    const { startFight } = await import('/src/sim/fight.js');
    const { makeGear: gear, makeGun: gun } = await import('/src/sim/equipment.js');
    const state = JSON.parse(localStorage.getItem('preserver.v2'));
    const view = runView({ state, time: () => 0, speed: 1 });
    document.body.append(view);
    const look = () => { view.update(); return [...view.querySelectorAll('.worn button')].map((node) => node.getAttribute('aria-label')); };
    const before = look();
    state.equipped.boots = gear(state, state, 'boots1', 4);
    state.equipped.sidearm ??= gun(state, state, 'pistol', 0);
    Object.assign(state.run, { phase: 'fight', fight: startFight(state.run.groups[0]) });
    state.run.fight.runner.active = 'sidearm';
    const after = look();
    view.remove();
    return [before, after];
  });
  assert.match(result[1][6], /^Legendary .+, Boots/);
  assert.notEqual(result[0][6], result[1][6]);
  assert.doesNotMatch(result[1][0], /in hand/);
  assert.match(result[1][1], /, Sidearm, in hand\./);
});

test('the longest words about any piece fit their line, and the worn gear is beside or under the backpack', async () => {
  for (const [width, height] of [[320, 640], [360, 640], [375, 660], [390, 844], [568, 320], [667, 375], [844, 390], [700, 900], [1000, 700], [1280, 800], [1920, 1080]]) {
    const { page, close, problems } = await open({ width, height, state: wearing() });
    try {
      await seen(runScreen(page));
      const { worst, tiles, pack, isWide, moved } = await page.evaluate(async () => {
        const { GEAR } = await import('/src/data/gear.js');
        const { GUNS } = await import('/src/data/guns.js');
        const { makeGear: gear, makeGun: gun } = await import('/src/sim/equipment.js');
        const { runView } = await import('/src/ui/runView.js');
        const state = JSON.parse(localStorage.getItem('preserver.v2'));
        const view = runView({ state, time: () => 0, speed: 1 });
        document.querySelector('.run').replaceWith(view);
        const picked = view.querySelector('.picked');
        const at = () => ['.pack', '.rig', '.loot', '.gun', '.vitals', '.map-frame', '.worn'].map((part) => JSON.stringify(view.querySelector(part).getBoundingClientRect())).join();
        view.update();
        const before = at();
        let [most, isSame] = [{ over: -99 }, true];
        for (const [table, make] of [[GEAR, gear], [GUNS, gun]]) {
          for (const [id, { slot }] of Object.entries(table)) {
            for (const rarity of [1, 4, 4, 4]) {
              const place = slot ?? 'primary';
              state.equipped[place] = make(state, state, id, rarity);
              view.update();
              const button = view.querySelectorAll('.worn button')[['primary', 'sidearm', 'helmet', 'armor', 'rig', 'backpack', 'boots', 'tool'].indexOf(place)];
              button.click();
              const range = document.createRange();
              range.selectNodeContents(picked);
              const over = range.getBoundingClientRect().bottom - picked.getBoundingClientRect().bottom;
              if (over > most.over) most = { over, text: picked.textContent };
              isSame &&= at() === before;
              button.click();
            }
          }
        }
        const box = (part) => { const { left, top, right, bottom, width: w } = view.querySelector(part).getBoundingClientRect(); return { left, top, right, bottom, width: w }; };
        return { worst: most, tiles: box('.worn'), pack: box('.pack .grid'), isWide: matchMedia('(min-width: 700px)').matches, moved: !isSame };
      });
      const at = `${width}×${height}`;
      assert.ok(worst.over <= 1, `${at}: ${worst.over} px too long: ${worst.text}`);
      assert.equal(moved, false, at);
      assert.ok(tiles.top >= pack.bottom && tiles.left <= pack.left + 1, at);
      assert.ok(tiles.width / 8 >= 26, at);
      if (isWide && height > 480) assert.ok(tiles.bottom <= height, `${at}: in view`);
      assert.deepEqual(problems, []);
    } finally {
      await close();
    }
  }
});

atBothSizes('guards who move glide, face where they go, take their circle along, and do not jump for a fight', () => ({ state: wearing() }), async (page) => {
  const frames = await page.evaluate(async () => {
    const { drawMap } = await import('/src/ui/mapCanvas.js');
    const { createFx, trackRunner } = await import('/src/ui/mapFx.js');
    const { startFight } = await import('/src/sim/fight.js');
    const { default: B } = await import('/src/data/balance.js');
    const state = JSON.parse(localStorage.getItem('preserver.v2'));
    const { run } = state;
    const [group] = run.groups;
    Object.assign(group, { done: false, guards: [group.guards[0]] });
    run.groups = [group];
    run.skipped = {};
    run.containers = [];
    const [sx, sy] = [30, 30];
    Object.assign(group, { x: sx, y: sy, area: 0 });
    Object.assign(run, { pos: [60, 44], area: 0, target: null });
    const canvas = Object.assign(document.createElement('canvas'), { width: 700, height: 600, ratio: 1 });
    const x = canvas.getContext('2d');
    const real = performance.now;
    let time = 5000;
    performance.now = () => time;
    const fx = createFx({ reduced: false, clock: () => time - 220 });
    let circle;
    const { arc } = x;
    x.arc = (...args) => { if (args[2] === B.run.notice) circle = args.slice(0, 2); arc.apply(x, args); };
    const out = [];
    for (let step = 0; step < 24; step++) {
      if (step < 12) group.x += 0.6;
      if (step === 14) Object.assign(run, { phase: 'fight', fight: startFight(group) });
      if (step === 19) Object.assign(run, { phase: 'walk', fight: null });
      trackRunner(fx, time, run.pos, run.groups);
      for (let n = 0; n < 6; n++) {
        time += 100 / 6;
        circle = null;
        drawMap(canvas, state, fx);
        const { spot, facing } = fx.guards[`${group.id}:0`];
        out.push({ step, spot: [...spot], facing, circle });
      }
    }
    performance.now = real;
    return out;
  });
  const [first, last] = [frames[0], frames.at(-1)];
  assert.ok(last.spot[0] - first.spot[0] > 6.5, 'they get there');
  let turned = 0;
  frames.slice(1).forEach(({ spot, facing, circle, step }, i) => {
    const before = frames[i];
    assert.ok(Math.hypot(spot[0] - before.spot[0], spot[1] - before.spot[1]) < 0.2, `a jump in step ${step}`);
    const turn = Math.abs(Math.atan2(Math.sin(facing - before.facing), Math.cos(facing - before.facing)));
    turned = Math.max(turned, turn);
    if (circle) assert.ok(Math.hypot(circle[0] - spot[0], circle[1] - spot[1]) < 0.01, 'the circle is around them');
  });
  assert.ok(turned < 0.9, `they turn ${turned} at once`);
  assert.ok(frames.some(({ circle }) => circle));
  const walking = frames.filter(({ step }) => step === 11);
  assert.ok(walking.every(({ facing }) => Math.abs(Math.sin(facing)) < 0.3 && Math.cos(facing) > 0.9), 'they look ahead');
  const fighting = frames.filter(({ step }) => step === 18).at(-1);
  const wanted = Math.atan2(44 - fighting.spot[1], 60 - fighting.spot[0]);
  assert.ok(Math.cos(fighting.facing - wanted) > 0.94, `and at the runner in a fight: ${fighting.facing}, not ${wanted}, from ${fighting.spot}`);
});

test('names of areas stay where they are while guards and runner move', async () => {
  const { page, close } = await open({ width: 375, height: 812, state: wearing() });
  try {
    const places = await page.evaluate(async () => {
      const { drawMap } = await import('/src/ui/mapCanvas.js');
      const { createFx, trackRunner } = await import('/src/ui/mapFx.js');
      const state = JSON.parse(localStorage.getItem('preserver.v2'));
      const { run } = state;
      run.target = null;
      const canvas = Object.assign(document.createElement('canvas'), { width: 700, height: 600, ratio: 1 });
      const x = canvas.getContext('2d');
      const { fillRect } = x;
      const list = new Set();
      let now = [];
      x.fillRect = (...box) => { if (x.fillStyle === 'rgba(7, 9, 10, 0.78)') now.push(box.map(Math.round).join()); fillRect.apply(x, box); };
      for (let step = 0; step < 60; step++) {
        const fx = createFx({ reduced: true, clock: () => state.at });
        run.groups.forEach((group, i) => { group.x += Math.sin(step + i) * 2; group.y -= Math.cos(step + i) * 2; });
        run.pos = [10 + step * 2, 47];
        trackRunner(fx, state.at, run.pos, run.groups);
        now = [];
        drawMap(canvas, state, fx);
        list.add(now.join(' '));
      }
      return [...list];
    });
    assert.equal(places.length, 1, places.join('\n'));
    assert.ok(places[0].length > 10);
  } finally {
    await close();
  }
});

for (const [width, height] of [[568, 320], [667, 375], [812, 375], [844, 390]]) {
  test(`held sideways, the Now line stays and the name of a tapped item is in sight (${width}×${height})`, async () => {
    const { page, close, problems } = await open({ width, height, state: wearing() });
    try {
      await seen(runScreen(page));
      const isInSight = (selector) => page.evaluate((wanted) => {
        const node = document.querySelector(wanted);
        const range = document.createRange();
        range.selectNodeContents(node);
        return [...range.getClientRects()].every(({ left, right, top, bottom }) => (
          [[left + 2, top + 3], [right - 2, bottom - 3]].every(([x, y]) => node.contains(document.elementFromPoint(x, y)))));
      }, selector);
      const map = () => page.evaluate(() => document.querySelector('.map-frame').getBoundingClientRect().top);
      const before = await map();
      for (const grid of ['Backpack', 'Rig', 'Worn gear']) {
        const button = page.getByRole('group', { name: grid, exact: true }).getByRole('button').first();
        if (!await button.count()) continue;
        await button.tap();
        assert.ok(await isInSight('.run .picked'), `what is tapped in ${grid}`);
        assert.ok(await isInSight(`.${{ Backpack: 'pack', Rig: 'rig', 'Worn gear': 'worn' }[grid]} .picked-item`), 'and it is not covered');
        await button.tap();
      }
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      assert.ok(Math.abs(await map() - before) < 1, 'the map stays where it is');
      assert.ok(await isInSight('.now'), 'so does the Now line');
      assert.deepEqual(problems, []);
    } finally {
      await close();
    }
  });
}
