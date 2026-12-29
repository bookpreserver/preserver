// What the runner wears, on the run screen, and guards that move on the map.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startFight } from '../../src/sim/fight.js';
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

atBothSizes('guards who move about glide at every speed, face where they go, and do not jump for a fight', () => ({ state: wearing() }), async (page) => {
  for (const speed of [1, 8]) {
    const frames = await page.evaluate(async (fast) => {
      const { drawMap } = await import('/src/ui/mapCanvas.js');
      const { createFx, trackRunner } = await import('/src/ui/mapFx.js');
      const { startFight } = await import('/src/sim/fight.js');
      const { movePatrols, patrolAt, stopPatrol } = await import('/src/sim/patrol.js');
      const { default: B } = await import('/src/data/balance.js');
      const state = JSON.parse(localStorage.getItem('preserver.v2'));
      const { run } = state;
      const [group] = run.groups;
      run.groups = [group];
      Object.assign(group, { done: false, area: 0, x: 30, y: 30, guards: [group.guards[0], { ...group.guards[0] }] });
      delete group.post; // as in a save from before they moved
      Object.assign(run, { pos: [60, 44], area: 0, target: null, skipped: {}, containers: [], fight: null, phase: 'walk' });
      const canvas = Object.assign(document.createElement('canvas'), { width: 700, height: 600, ratio: 1 });
      const x = canvas.getContext('2d');
      const real = performance.now;
      let time = 5000;
      performance.now = () => time;
      const { at: begin } = state;
      const start = 5000;
      const fx = createFx({ reduced: false, clock: () => begin + (time - start) * fast - 220 * fast });
      let circle;
      const { arc } = x;
      x.arc = (...args) => { if (args[2] === B.run.notice) circle = args.slice(0, 2); arc.apply(x, args); };
      const out = [];
      const steps = Math.round(42 / (B.tick * fast)); // 42 seconds of the run
      const fightAt = Math.round(steps * 0.7);
      for (let step = 0; step < steps; step++) {
        for (let n = 0; n < fast; n++) {
          run.t += B.tick;
          state.at += B.tick * 1000;
          movePatrols(run);
        }
        if (step === fightAt) {
          stopPatrol(run, group);
          Object.assign(run, { phase: 'fight', fight: startFight(group) });
        }
        if (step === fightAt + 12) Object.assign(run, { phase: 'walk', fight: null });
        trackRunner(fx, state.at, run.pos, run.t);
        for (let n = 0; n < 6; n++) {
          time += (B.tick * 1000) / 6;
          circle = null;
          drawMap(canvas, state, fx);
          const [first, second] = [0, 1].map((i) => fx.guards[`${group.id}:${i}`]);
          const late = patrolAt(run, group, run.t);
          out.push({ step, spots: [[...first.spot], [...second.spot]], facing: first.facing, circle, isFight: Boolean(run.fight), now: late.guards[0], middle: fx.places[group.id] });
        }
      }
      performance.now = real;
      return { out, pace: B.patrol.speed, tick: B.tick };
    }, speed);
    const { out, pace, tick } = frames;
    const most = (pace * tick * speed) / 6;
    let [gone, wrong, turned] = [0, 0, 0];
    out.slice(1).forEach(({ spots, facing, circle, middle }, i) => {
      const before = out[i];
      spots.forEach(([x, y], n) => {
        const step = [x - before.spots[n][0], y - before.spots[n][1]];
        const length = Math.hypot(...step);
        assert.ok(length < most * 1.6 + 0.001, `a jump of ${length} in step ${before.step}, at ${speed}×`);
        if (n) return;
        gone += length;
        if (length > most * 0.5 && !before.isFight) wrong += Math.cos(facing - Math.atan2(step[1], step[0])) < 0.7 ? 1 : 0;
      });
      turned = Math.max(turned, Math.abs(Math.atan2(Math.sin(facing - before.facing), Math.cos(facing - before.facing))));
      if (circle) assert.ok(Math.hypot(circle[0] - middle[0], circle[1] - middle[1]) < 0.01, 'the circle is around them');
    });
    assert.ok(gone > 2, `they walk ${gone}`);
    assert.ok(turned < 0.9, `they turn ${turned} at once`);
    if (speed === 1) assert.ok(wrong < out.length * 0.05, `${wrong} of ${out.length} frames look elsewhere`);
    assert.ok(out.some(({ circle }) => circle));
    const fighting = out.filter(({ isFight }) => isFight).at(-1);
    const wanted = Math.atan2(44 - fighting.spots[0][1], 60 - fighting.spots[0][0]);
    assert.ok(Math.cos(fighting.facing - wanted) > 0.94, 'and at the runner in a fight');
  }
});

test('guards of a group can be counted: they never overlap or leave the room, on any size of map', async () => {
  const { page, close } = await open({ width: 390, height: 844, state: wearing() });
  try {
    const results = await page.evaluate(async () => {
      const { drawMap } = await import('/src/ui/mapCanvas.js');
      const { createFx, trackRunner } = await import('/src/ui/mapFx.js');
      const { movePatrols, stopPatrol } = await import('/src/sim/patrol.js');
      const { startFight } = await import('/src/sim/fight.js');
      const { MAPS } = await import('/src/data/maps.js');
      const saved = localStorage.getItem('preserver.v2');
      const list = [];
      for (const [width, height] of [[390, 330], [375, 150], [320, 135], [620, 640], [706, 640]]) {
        for (const count of [2, 3, 4]) {
          for (const [atX, atY] of [[0.5, 0.5], [0, 0], [1, 1]]) {
            const state = JSON.parse(saved);
            const { run } = state;
            const [group] = run.groups;
            const [left, top, wide, tall] = MAPS[run.map].areas[0].rect;
            run.groups = [group];
            Object.assign(group, { done: false, area: 0, x: left + 2 + (wide - 4) * atX, y: top + 2 + (tall - 4) * atY });
            group.guards = Array.from({ length: count }, () => ({ ...group.guards[0], kind: 'hound' }));
            delete group.post;
            Object.assign(run, { pos: [left + wide / 2, top + tall / 2 + 6], area: 0, target: null, fight: null, phase: 'walk' });
            const canvas = Object.assign(document.createElement('canvas'), { width, height, ratio: 1 });
            const fx = createFx({ reduced: true, clock: () => state.at });
            let [nearest, out] = [Infinity, 0];
            for (let step = 0; step < 90; step++) {
              run.t += 0.7;
              state.at += 700;
              movePatrols(run);
              if (step === 80) {
                stopPatrol(run, group);
                Object.assign(run, { phase: 'fight', fight: startFight(group) });
              }
              trackRunner(fx, state.at, run.pos, run.t);
              drawMap(canvas, state, fx);
              const spots = group.guards.map((_, n) => fx.guards[`${group.id}:${n}`].spot);
              spots.forEach(([x, y], n) => {
                for (const [ox, oy] of spots.slice(n + 1)) nearest = Math.min(nearest, Math.hypot(x - ox, y - oy) / fx.larger);
                const edge = 1.9 * fx.larger;
                out = Math.max(out, left + edge - x, x + edge - left - wide, top + edge - y, y + edge - top - tall);
              });
            }
            list.push({ size: `${width}x${height}`, count, at: [atX, atY], nearest, out });
          }
        }
      }
      return list;
    });
    // Shoulders are 3.1 across and a hound is 4.2 long, before they are drawn larger.
    assert.deepEqual(results.filter(({ nearest, out }) => nearest < 3.9 || out > 0), []);
  } finally {
    await close();
  }
});

test('health is marked low on a phone when the head or chest is, also with leaving when hurt turned off', async () => {
  for (const [part, share, isLow] of [['head', 0.45, true], ['chest', 0.45, true], ['legL', 0.45, false], ['chest', 0.55, false]]) {
    const state = wearing((each) => {
      each.orders.leaveAt = 0;
      for (const every of Object.values(each.body.parts)) Object.assign(every, { hp: every.max, bleed: 0 });
      each.body.parts[part].hp = each.body.parts[part].max * share;
    });
    const { page, close } = await open({ width: 390, height: 844, state, query: '?speed=0.001' });
    try {
      await seen(runScreen(page));
      assert.equal(await page.locator('.hp').evaluate((node) => node.classList.contains('bad') && !node.firstChild.hidden), isLow, `${part} at ${share}`);
      assert.equal(await page.locator('.run .rate').count(), 0, 'nothing heals by rest on a run');
    } finally {
      await close();
    }
  }
});

test('names of areas stay where they are while guards and runner move', async () => {
  const { page, close } = await open({ width: 375, height: 812, state: wearing() });
  try {
    const places = await page.evaluate(async () => {
      const { drawMap } = await import('/src/ui/mapCanvas.js');
      const { createFx, trackRunner } = await import('/src/ui/mapFx.js');
      const { movePatrols } = await import('/src/sim/patrol.js');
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
        run.t += 3;
        movePatrols(run);
        run.pos = [10 + step * 2, 47];
        trackRunner(fx, state.at, run.pos, run.t);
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

for (const [width, height] of [[320, 640], [360, 640], [375, 660], [390, 844], [568, 320], [667, 375], [844, 390]]) {
  test(`rounds and overall health are in the head line, also in a fight and at the end of the page (${width}×${height})`, async () => {
    for (const isBad of [false, true]) {
      const state = wearing((each, slots) => {
        each.run.t = 3599;
        Object.assign(each.run.found, { cash: 999999, coins: 128 });
        slots.primary.loaded = { ...slots.primary.loaded, size: 100, rounds: isBad ? 0 : 100 };
        if (isBad) for (const part of Object.values(each.body.parts)) part.hp = Math.min(part.hp, 9);
        const group = each.run.groups.find(({ area }) => area === each.run.area) ?? each.run.groups[0];
        Object.assign(group, { done: false });
        group.guards.forEach((guard) => { guard.hp ||= 50; });
        Object.assign(each.run, { phase: 'fight', fight: startFight(group) });
      });
      const { page, close, problems } = await open({ width, height, state, query: '?speed=0.001' });
      try {
        await seen(runScreen(page));
        const head = await page.evaluate(() => {
          const line = document.querySelector('.run-head');
          const { right } = line.getBoundingClientRect();
          const parts = [...line.children].filter((node) => getComputedStyle(node).position !== 'absolute' && node.getClientRects().length);
          const boxes = parts.map((node) => node.getBoundingClientRect());
          const look = (part) => { const node = line.querySelector(part); const { backgroundColor } = getComputedStyle(node); return { text: node.innerText.replace(/\s+/g, ' ').trim(), backgroundColor }; };
          return {
            tall: Math.max(...boxes.map((box) => box.height)), fits: boxes.every((box, i) => box.right <= right + 0.5 && (!i || box.left >= boxes[i - 1].right)) && parts.every((node) => node.scrollWidth <= node.clientWidth + 1),
            hp: look('.hp'), rounds: look('.rounds'), top: line.getBoundingClientRect().top, focus: line.querySelector('h2').tabIndex,
          };
        });
        assert.ok(head.fits, `everything fits, ${isBad}: ${JSON.stringify(head)}`);
        assert.ok(head.tall < 30, 'on one line');
        assert.equal(head.focus, -1, 'the heading can still get the focus');
        if (isBad) {
          assert.match(head.hp.text, /^! ?HP 63\/440/);
          assert.match(head.rounds.text, /^! ?0\/100/);
        } else {
          assert.match(head.hp.text, /^HP \d+\/440/);
          assert.match(head.rounds.text, /^100\/100/);
        }
        for (const { backgroundColor } of [head.hp, head.rounds]) assert.equal(backgroundColor !== 'rgba(0, 0, 0, 0)', isBad);
        await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
        const isInView = await page.evaluate(() => {
          const { left, top, width: w, height: h } = document.querySelector('.hp').getBoundingClientRect();
          return Boolean(document.elementFromPoint(left + w / 2, top + h / 2)?.closest('.hp'));
        });
        assert.ok(isInView, 'always in view');
        assert.deepEqual(problems, []);
      } finally {
        await close();
      }
    }
  });
}
