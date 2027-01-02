// The container, backpack and rig on the run screen.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS } from '../../src/data/items.js';
import { makeGear, makeGun } from '../../src/sim/equipment.js';
import { startFight } from '../../src/sim/fight.js';
import { bagWith, placedShape } from '../../src/sim/grid.js';
import { fightingText } from '../../src/sim/nowText.js';
import { beginRun, stepRun } from '../../src/sim/run.js';
import { newSearch } from '../../src/sim/search.js';
import { kitSupplies } from '../../src/state/state.js';
import { equipped, game } from './games.js';
import { atBothSizes, eventually, holdableTime, open, runScreen, seen, snapshot } from './helpers.js';

const stacksOf = (list) => list.map((item) => (typeof item === 'string' ? { id: item, n: 1 } : item));

/**
 * A runner alone on the map with a crate just opened, about to identify the first of these `items`. The next
 * container is far away. `pack` and `rig` are what is carried, in grids of `packGrid` and `rigGrid`.
 */
function searching(items, { equipment = () => [], pack = [], packGrid = [5, 5], rig, rigGrid = [4, 4], grid = [5, 4], change } = {}) {
  const state = game(change);
  beginRun(state, 'blocks', kitSupplies());
  const { run } = state;
  Object.assign(run, {
    pos: [20, 20], groups: [], area: 0, t: 30,
    containers: [{ id: 1, area: 0, type: 'crate', x: 20, y: 20, open: true }, { id: 2, area: 0, type: 'shelf', x: 61, y: 40, open: false }],
    pack: bagWith(packGrid, stacksOf(pack)),
  });
  if (rig) run.rig = { ...bagWith(rigGrid, rig), held: [] };
  run.search = newSearch({ from: 1, group: null }, { items: stacksOf(items), equipment: equipment(state) }, grid);
  stepRun(state); // the runner turns to it
  assert.equal(run.phase, 'identify');
  return state;
}

/** On the way to the first container. */
function walking() {
  const state = searching(['beans']);
  Object.assign(state.run, { phase: 'walk', target: 2, search: null, now: 'Walking to a shelf in ValuMart' });
  state.run.containers[0].open = false;
  return state;
}

const grid = (page, name) => page.getByRole('group', { name, exact: true });
const itemsIn = (page, name) => grid(page, name).getByRole('button');
const labels = (page, name) => itemsIn(page, name).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
const findLine = (page) => page.getByRole('group', { name: 'Latest find' });
const isUnknown = (text) => text.startsWith('Not identified yet');
const allKnown = async (page) => !(await labels(page, 'Container')).some(isUnknown);
const settled = (page) => page.waitForFunction(() => !document.querySelector('.run').getAnimations({ subtree: true }).length);

/** Where everything in a grid is, in squares, and how big a square is in px. */
const layout = (page, name) => grid(page, name).evaluate((node) => {
  const box = node.getBoundingClientRect();
  const square = box.height / Number(node.style.getPropertyValue('--h'));
  const squares = (px) => Math.round((px / square) * 100) / 100;
  const items = [...node.querySelectorAll('li')].map((item) => {
    const { left, top, width, height } = item.getBoundingClientRect();
    return [left - box.left, top - box.top, width, height].map(squares);
  });
  return { x: box.x, y: box.y, width: box.width, height: box.height, square, wide: box.width / square, items };
});

const byPlace = (a, b) => a[1] - b[1] || a[0] - b[0];

async function onPage(options, body) {
  const { page, close, problems } = await open(options);
  try {
    await seen(runScreen(page));
    await body(page);
    assert.deepEqual(problems, []);
  } finally {
    await close();
  }
}

atBothSizes('an opened container shows dark shapes that light up one by one', () => ({
  state: searching(['bust', 'beans', 'vinyl', 'paper']),
}), async (page) => {
  const first = await labels(page, 'Container');
  assert.equal(first.length, 4);
  assert.ok(first.every(isUnknown), first.join(' | '));
  assert.equal(await itemsIn(page, 'Container').getByText('?').count(), 4);
  assert.deepEqual((await layout(page, 'Container')).items[0], [0, 0, 2, 2], 'of its real size');
  assert.equal(await grid(page, 'Container').locator('.scan').count(), 1, 'one shows how far along it is');

  const steps = [];
  await eventually(async () => {
    const known = (await labels(page, 'Container')).map((text) => !isUnknown(text));
    if (String(known) !== String(steps.at(-1))) steps.push(known);
    return known.every(Boolean);
  }, 'everything is known', 200);
  assert.deepEqual(steps, [0, 1, 2, 3, 4].map((n) => [0, 1, 2, 3].map((i) => i < n)));
  assert.match((await labels(page, 'Container')).join(' | '), /^Bronze bust, Rare.*Canned beans, Common/);
});

atBothSizes('a known item ends up in the backpack at the place the rules gave it', () => ({
  state: searching(['bust', 'bandage', 'vinyl'], {
    equipment: (state) => [makeGun(state, state, 'arifle', 2)],
    pack: ['beans', 'paper', 'water'], packGrid: [4, 6],
  }),
}), async (page) => {
  await eventually(() => allKnown(page), 'everything is known', 200);
  await settled(page);
  const { run: { pack, rig } } = await snapshot(page);
  assert.deepEqual(pack.stacks.map(({ id }) => id).sort(), ['arifle', 'beans', 'bust', 'paper', 'vinyl', 'water']);
  for (const [name, { stacks }] of [['Backpack', pack], ['Rig', rig]]) {
    const { items } = await layout(page, name);
    assert.deepEqual(items.sort(byPlace), stacks.map((stack) => [stack.x, stack.y, ...placedShape(stack)]).sort(byPlace));
  }
  assert.ok((await labels(page, 'Backpack')).some((text) => /^Rare Assault rifle/.test(text)));
});

test('a gun lies on its side where the rules turned it', async () => {
  const state = searching(['beans'], { packGrid: [2, 5] });
  const { run } = state;
  run.pack = bagWith([2, 5], [{ id: 'arifle', n: 1, inst: makeGun(state, state, 'arifle', 2) }]);
  assert.equal(run.pack.stacks[0].turned, true);
  await onPage({ width: 375, height: 812, state }, async (page) => {
    const art = await itemsIn(page, 'Backpack').first().locator('svg').boundingBox();
    assert.ok(art.height > art.width * 1.5, `the rifle is ${art.width} by ${art.height}`);
  });
});

const SCREENS = [[320, 640], [360, 740], [375, 812], [568, 320], [667, 375], [812, 375], [768, 1024], [1000, 700], [1280, 800]];
const BAGS = [[[4, 2], [4, 2]], [[5, 6], [4, 4]], [[6, 6], [4, 5]], [[6, 8], [4, 6]]];

test('squares are at least 26 px and nothing overlaps at 360, 375, 812x375 and 1280', async () => {
  const full = ([w, h], id) => Array.from({ length: w * h }, () => ({ id, n: 1 }));
  for (const [width, height] of SCREENS) {
    for (const [packGrid, rigGrid] of BAGS) {
      const state = searching(['bust', 'oil', 'beans', 'fuel', 'wire'], {
        packGrid, rigGrid, pack: full(packGrid, 'moonrock'), rig: full(rigGrid, 'r_light'),
      });
      await onPage({ width, height, state }, async (page) => {
        const at = `${width}×${height}, backpack ${packGrid.join('×')}`;
        const grids = [];
        for (const name of ['Container', 'Backpack', 'Rig']) grids.push(await layout(page, name));
        const [box, pack, rig] = grids;
        assert.ok(Math.abs(pack.square - rig.square) < 0.1, `${at}: the same size in backpack and rig`);
        for (const { square, x, width: wide } of grids) {
          assert.ok(square >= 26, `${at}: squares of ${square} px`);
          assert.ok(square < pack.square + 0.1, `${at}: none larger than in the backpack`); // the window can have less room
          assert.ok(x >= 0 && x + wide <= width, `${at}: from ${x} to ${x + wide}`);
        }
        assert.deepEqual([box, pack, rig].map(({ wide }) => Math.round(wide)), [5, packGrid[0], rigGrid[0]], at);
        assert.equal(pack.items.length, packGrid[0] * packGrid[1]);
        for (const { items } of grids) {
          const clash = ([ax, ay, aw, ah], [bx, by, bw, bh]) => ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah;
          assert.ok(!items.some((a, i) => items.slice(i + 1).some((b) => clash(a, b))), `${at}: items overlap`);
        }
        const covered = await page.evaluate(() => {
          const parts = [...document.querySelectorAll('.run > :not(.run-side, .flights), .run-side > :not(.run-again)')].filter((node) => node.getClientRects().length && getComputedStyle(node).visibility === 'visible');
          const boxes = parts.map((node) => [node.className, node.getBoundingClientRect()]);
          const isOver = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
          return boxes.flatMap(([name, a], i) => boxes.slice(i + 1).filter(([, b]) => isOver(a, b)).map(([other]) => `${name} and ${other}`));
        });
        assert.deepEqual(covered, [], at);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${at}: no scrolling sideways`);
      });
    }
  }
});

for (const [width, height] of [[360, 740], [375, 812], [1280, 800]]) {
  test(`backpack and rig are side by side, with the largest of both (${width}×${height})`, async () => {
    await onPage({ width, height, state: searching(['bust'], { packGrid: [6, 7], rig: [], rigGrid: [4, 6] }) }, async (page) => {
      const [pack, rig] = [await layout(page, 'Backpack'), await layout(page, 'Rig')];
      assert.ok(pack.x + pack.width < rig.x);
      assert.ok(Math.abs(pack.y - rig.y) < 1);
    });
  });
}

/** Notes every place that a part of the run screen has been in. */
const watchPlaces = (page) => page.evaluate(() => {
  const parts = ['.map-frame', '.now-box', '.gun', '.pack .grid', '.rig .grid', '.loot', '.run .picked', '.vitals', '.run-again .again'];
  window.places = new Set();
  const look = () => {
    window.places.add(parts.map((part) => {
      const { x, y } = document.querySelector(part).getBoundingClientRect();
      return `${part} ${Math.round(x)},${Math.round(y)}`;
    }).join(' '));
    requestAnimationFrame(look);
  };
  look();
});

atBothSizes('nothing on the run screen moves while searching', () => ({
  state: (() => {
    // A full backpack, so that things are dropped and left behind, and a second container of another size.
    const state = searching(['sunflower', 'cloth', { id: 'm_heavy_x', n: 2, rounds: [20, 20] }, 'bandage', 'rice'], {
      pack: ['beans', 'wire', 'photo', 'phone', 'scrapm', 'poster', 'cloth'].map((id) => ({ id, n: ITEMS[id].stack })), packGrid: [4, 3],
    });
    Object.assign(state.run.containers[1], { x: 28, y: 25 }); // on the way out
    return state;
  })(),
  query: '?speed=2',
}), async (page) => {
  await watchPlaces(page);
  await eventually(async () => (await snapshot(page)).run.containers[1].open, 'the next container is opened', 300);
  await eventually(() => allKnown(page), 'and searched', 300);
  const places = await page.evaluate(() => [...window.places]);
  assert.equal(places.length, 1, places.join('\n'));
});

atBothSizes('tapping an item names it with its rarity', () => ({
  state: searching(['oil', 'bust', 'beans'], {
    pack: [{ id: 'paper', n: 3 }, 'master'],
    rig: [{ id: 'm_light', n: 2, rounds: [30, 12] }, { id: 'r_heavy', n: 25 }],
  }),
}), async (page, { width }) => {
  const said = page.locator('.run .picked');
  const tap = (locator) => (width < 500 ? locator.tap() : locator.click());
  const item = (name, text) => grid(page, name).getByRole('button', { name: text });
  const height = () => page.evaluate(() => document.documentElement.scrollHeight);
  const before = await height();
  await item('Backpack', /^Water-stained/).scrollIntoViewIfNeeded();
  const scroll = await page.evaluate(() => scrollY);
  await tap(item('Backpack', /^Water-stained/));
  assert.match(await said.textContent(), /^Water-stained paperback ×3, Common, 1×2/);
  await tap(item('Backpack', /^Lost master/));
  assert.match(await said.textContent(), /^Lost master portrait, Epic, 2×3/);
  assert.equal(await page.evaluate(() => scrollY), scroll);
  await tap(itemsIn(page, 'Container').last());
  assert.match(await said.textContent(), /^Not identified yet/);
  await tap(item('Rig', /^Light magazine/));
  assert.match(await said.textContent(), /^Light magazine ×2, Common, 42 of 60 rounds, 1×2/);
  await tap(item('Rig', /^Heavy rounds/));
  assert.match(await said.textContent(), /^Heavy rounds ×25, Common, 1×1/);
  assert.equal(await height(), before, 'the page is as long as it was');
});

atBothSizes('items can be named with the keyboard', () => ({
  state: searching(['oil', 'bust'], { pack: ['paper', 'master', 'beans'] }),
}), async (page) => {
  const said = page.locator('.run .picked');
  const stops = await grid(page, 'Backpack').locator('button:not([tabindex="-1"])').count();
  assert.equal(stops, 1, 'one stop for the whole grid');
  await grid(page, 'Backpack').locator('button:not([tabindex="-1"])').focus();
  await page.keyboard.press('ArrowRight');
  const focused = () => page.evaluate(() => document.activeElement.getAttribute('aria-label'));
  assert.match(await focused(), /^Lost master portrait, Epic/);
  assert.match(await said.textContent(), /^Lost master portrait, Epic/);
  await page.keyboard.press('ArrowLeft');
  assert.match(await said.textContent(), /^Water-stained paperback, Common/);
  await page.keyboard.press('Escape');
  assert.match(await said.textContent(), /^Tap an item/);
});

test('reduced motion places items at once', async () => {
  for (const [width, height] of [[375, 812], [1280, 800]]) {
    await onPage({ width, height, state: searching(['bust', 'vinyl']), reducedMotion: 'reduce' }, async (page) => {
      // In the frame in which it becomes known, it is where it belongs, and nothing moves.
      const { places, moving } = await page.evaluate(async () => {
        const pack = document.querySelector('.pack .grid');
        while (!pack.querySelector('li')) await new Promise(requestAnimationFrame);
        const [item, box] = [pack.querySelector('li').getBoundingClientRect(), pack.getBoundingClientRect()];
        return { places: [item.x - box.x, item.y - box.y], moving: document.querySelector('.run').getAnimations({ subtree: true }).length };
      });
      assert.deepEqual(places.map(Math.round), [0, 0]);
      assert.equal(moving, 0);
    });
  }
});

atBothSizes('a find lights up where it lay, then moves to its place', () => ({
  state: searching(['bust', 'vinyl', 'beans']),
}), async (page) => {
  const { start, end } = await page.evaluate(async () => {
    const pack = document.querySelector('.pack .grid');
    while (!pack.querySelector('li')) await new Promise(requestAnimationFrame);
    const node = document.querySelector('.flights li');
    const lay = document.querySelector('.box .grid li').getBoundingClientRect();
    const middle = (rect) => [rect.x + rect.width / 2, rect.y + rect.height / 2];
    const away = (from) => Math.hypot(...middle(node.getBoundingClientRect()).map((n, i) => n - middle(from)[i]));
    const begun = away(lay);
    const last = () => node.isConnected && node.getAnimations()[0]?.currentTime < node.getAnimations()[0]?.effect.getTiming().duration - 40;
    let end = 0;
    while (last()) {
      end = away(lay);
      await new Promise(requestAnimationFrame);
    }
    return { start: begun, end };
  });
  assert.ok(start < 3, `it starts ${start} px from where it lay`);
  assert.ok(end > 100, `it ends ${end} px from there`);
});

atBothSizes('the page never shows what an unknown item is, also not in its text or attributes', () => ({}), async (page) => {
  const result = await page.evaluate(async () => {
    const { runView } = await import('/src/ui/runView.js');
    const { newSearch } = await import('/src/sim/search.js');
    const { newState } = await import('/src/state/state.js');
    const { go } = await import('/src/sim/home.js');
    const { stepRun } = await import('/src/sim/run.js');
    const { makeGun } = await import('/src/sim/equipment.js');
    // What each screen is made of, with the same shapes and the same first item.
    const screen = (ids, gun, rarity) => {
      const state = newState(1, 0);
      go(state, 'blocks');
      Object.assign(state.run, { groups: [], pos: [20, 20] });
      Object.assign(state.run.containers[0], { type: 'crate', open: true });
      const found = { items: ids.map((id) => ({ id, n: 1 })), equipment: [makeGun(state, state, gun, rarity)] };
      state.run.search = newSearch({ from: state.run.containers[0].id, group: null }, found, [5, 4]);
      Object.assign(state.run, { target: null });
      while (state.run.phase !== 'identify') stepRun(state);
      const view = runView({ state, time: () => 0, speed: 1 });
      document.body.append(view);
      const parts = [];
      const look = () => {
        view.update();
        parts.push(view.outerHTML);
      };
      look();
      while (!state.run.search.stacks[0].known) {
        view.play(stepRun(state));
        look();
      }
      const places = [...view.querySelectorAll('.box li')].map((node) => JSON.stringify(getComputedStyle(node.firstChild).backgroundColor));
      view.remove();
      return { parts, order: state.run.search.stacks.map(({ id }) => id), places: places.slice(1) };
    };
    const dull = screen(['oil', 'beans', 'water'], 'smg', 0);
    const rich = screen(['oil', 'moonrock', 'gutenberg'], 'hsmg', 3);
    return { dull, rich };
  });
  const { dull, rich } = result;
  assert.notDeepEqual(dull.order, rich.order);
  assert.equal(dull.order[0], rich.order[0], 'only the first is the same');
  assert.ok(dull.parts.length > 5);
  // How fast a shape lights up does depend on its rarity: one that takes a while is a good sign. By the last of these the
  // second has just begun, so only there its bar is left out.
  const noBar = (html) => html.replace(/(class="scan" style="transform: scaleY\()[\d.]+/g, '$1');
  assert.deepEqual(dull.parts.slice(0, -1), rich.parts.slice(0, -1));
  assert.equal(noBar(dull.parts.at(-1)), noBar(rich.parts.at(-1)));
  assert.deepEqual(dull.places, rich.places);
});

atBothSizes('what is left behind is dimmed and said, and what is dropped leaves visibly', () => ({
  state: searching(['cloth', 'sunflower'], {
    pack: ['beans', 'wire', 'photo', 'phone', 'scrapm', 'poster'].map((id) => ({ id, n: 1 })), packGrid: [3, 3],
    equipment: (state) => [makeGun(state, state, 'arifle', 0)],
  }),
}), async (page) => {
  await page.evaluate(() => {
    window.texts = new Set();
    window.gone = 0;
    const look = () => {
      window.texts.add(document.querySelector('.loot').textContent);
      window.gone = Math.max(window.gone, document.querySelectorAll('.pack .going').length);
      requestAnimationFrame(look);
    };
    look();
  });
  await eventually(() => allKnown(page), 'everything is known', 200);
  const inside = (await labels(page, 'Container')).join(' | '); // before it closes
  await seen(findLine(page).getByText(/left behind/)); // the painting stays named for a while first
  await settled(page);
  const { texts, gone } = await page.evaluate(() => ({ texts: [...window.texts].join(' | '), gone: window.gone }));
  assert.match(texts, /Van Gogh sunflower study, LegendarySwapped .+ for it/);
  assert.match(texts, /Common Assault rifle, left behind, no room/);
  assert.ok(gone > 0, 'the dropped ones are seen to go');
  assert.equal(await page.locator('.going').count(), 0, 'and are gone');
  assert.match(inside, /Common Assault rifle, 2×4, no room/);
});

atBothSizes('a container that is done with stays for a moment, dimmed', () => ({
  state: searching(['beans', 'cloth']),
}), async (page) => {
  const isDim = () => grid(page, 'Container').evaluate((node) => node.classList.contains('dim'));
  assert.equal(await isDim(), false);
  await eventually(async () => /^Walking/.test(await page.getByTestId('now').textContent()), 'the runner moves on', 200);
  assert.equal(await isDim(), true);
  assert.equal((await labels(page, 'Container')).length, 2);
});

atBothSizes('the rig shows how full magazines are, and those that had no room', () => ({
  state: (() => {
    const state = searching(['oil'], { rig: [{ id: 'm_pistol', n: 3, rounds: [18, 9, 0] }, { id: 'bandage', n: 2 }], rigGrid: [4, 2] });
    state.run.rig.held = [{ id: 'm_light', n: 1, rounds: [7] }];
    return state;
  })(),
}), async (page) => {
  const fills = await grid(page, 'Rig').locator('.mag i').evaluateAll((nodes) => (
    nodes.map((node) => node.getBoundingClientRect().height / node.parentElement.clientHeight)));
  assert.deepEqual(fills.map((share) => Math.round(share * 10) / 10), [1, 0.5, 0]);
  await seen(page.getByText('No room in the rig'));
  assert.deepEqual(await labels(page, 'No room in the rig'), ['Light magazine, Common, 7 of 30 rounds, 1×2']);
});

atBothSizes('the live region announces rare and better finds, and stays quiet for the rest', () => ({
  state: searching(['beans', 'bust', 'cloth', 'paper']),
}), async (page) => {
  await page.evaluate(() => {
    window.said = [];
    const region = document.querySelector('#runner > [role=status]');
    new MutationObserver(() => window.said.push(region.textContent.trim())).observe(region, { subtree: true, childList: true, characterData: true });
  });
  await eventually(() => allKnown(page), 'everything is known', 200);
  assert.deepEqual(await page.evaluate(() => window.said), ['Rare find: Bronze bust']);
});

atBothSizes('at high speed no backlog of movement builds up', () => ({
  state: game(() => {}, 3), query: '?speed=60',
}), async (page) => {
  await page.getByRole('button', { name: /^Go/ }).click();
  await seen(runScreen(page));
  const most = await page.evaluate(async () => {
    let [count, stray, seenAny] = [0, 0, 0];
    for (let n = 0; n < 120 && !document.querySelector('.run').hidden; n++) {
      const running = [...document.querySelectorAll('.run .moving')];
      count = Math.max(count, running.length);
      stray = Math.max(stray, document.querySelectorAll('.run .fx > *').length);
      seenAny += document.querySelectorAll('.pack li').length;
      await new Promise(requestAnimationFrame);
    }
    return { count, stray, seenAny };
  });
  assert.ok(most.seenAny > 0);
  assert.ok(most.count <= 24, `${most.count} items on the move`);
  assert.ok(most.stray <= 24, `${most.stray} effects`);
});

/** In a fight with these guards, and on the way out. */
function fighting(kinds) {
  const state = searching(['beans'], { change: equipped() });
  const group = { id: 1, area: 0, x: 22, y: 22, done: false, guards: kinds.map((kind) => ({ kind, hp: 50 })) };
  Object.assign(state.run, {
    groups: [group], phase: 'fight', fight: startFight(group), now: fightingText(group), leaving: 'supplies', target: 'exit',
  });
  return state;
}

for (const [width, height] of [[568, 320], [667, 375]]) {
  test(`run again covers none of the gun in a fight with a mixed group (${width}×${height})`, async () => {
    await onPage({ width, height, state: fighting(['riot', 'enforcer', 'enforcer']) }, async (page) => {
      assert.match(await page.getByTestId('now').textContent(), /^Fighting a riot trooper and 2 enforcers/);
      await seen(page.getByTestId('why'));
      // It is below the grids now, so it can take scrolling to get to.
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      const [gun, bar, tabs] = [await page.locator('.gun').boundingBox(), await page.locator('.run-again').boundingBox(), await page.locator('#tabs').boundingBox()];
      assert.ok(gun.y + gun.height <= bar.y || gun.x + gun.width <= bar.x, `the gun is ${JSON.stringify(gun)}, run again ${JSON.stringify(bar)}`);
      assert.ok(gun.y + gun.height <= tabs.y, 'nor do the tabs');
    });
  });
}

for (const [width, height] of [[320, 640], [360, 640], [375, 635], [360, 740], [375, 812], [568, 320], [812, 375], [1280, 800]]) {
  test(`the grids stay where they are when the longest fight begins (${width}×${height})`, async () => {
    const places = [];
    for (const state of [searching(['beans'], { change: equipped() }), fighting(['enforcer', 'riot', 'marksman', 'medic'])]) {
      const at = [];
      places.push(at);
      await onPage({ width, height, state }, async (page) => {
        for (const name of ['Backpack', 'Rig']) at.push(Math.round((await layout(page, name)).y));
      });
    }
    assert.deepEqual(places[0], places[1]);
  });
}

atBothSizes('a find whose container is no longer on screen still gets to its place', () => ({}), async (page) => {
  const moved = await page.evaluate(async () => {
    const { gridView } = await import('/src/ui/gridView.js');
    const [box, pack] = [gridView({ label: 'From' }), gridView({ label: 'To' })];
    document.body.append(box, pack);
    box.update({ w: 5, h: 4, stacks: [] });
    pack.update({ w: 5, h: 5, stacks: [{ key: 1, x: 2, y: 3, w: 1, h: 1, known: true, id: 'beans', n: 1, rarity: 0 }] });
    pack.bringIn(1, box.itemOf(0) ?? box, false);
    await Promise.all(pack.getAnimations({ subtree: true }).map(({ finished }) => finished));
    const { style, className } = pack.itemOf(1);
    return [style.getPropertyValue('--x'), style.getPropertyValue('--y'), className];
  });
  assert.deepEqual(moved, ['2', '3', '']);
});

atBothSizes('every find starts where it lay, also more of the same while one is still on its way', () => ({
  state: searching(['cloth', 'cloth', 'cloth'].map((id) => ({ id, n: 1 })), { change: equipped() }),
}), async (page) => {
  const { starts, sideways } = await page.evaluate(async () => {
    const lay = () => [...document.querySelectorAll('.box .grid li')].map((node) => node.getBoundingClientRect());
    const middle = ({ x, y, width, height }) => [x + width / 2, y + height / 2];
    const seenOnes = new Set();
    const found = [];
    let wide = 0;
    const until = performance.now() + 4000;
    while (found.length < 3 && performance.now() < until) {
      wide = Math.max(wide, document.documentElement.scrollWidth - innerWidth);
      for (const animation of document.querySelector('.run').getAnimations({ subtree: true })) {
        const { target } = animation.effect;
        if (!target.matches('.flights li') || seenOnes.has(animation) || animation instanceof CSSTransition) continue;
        seenOnes.add(animation);
        const time = animation.currentTime;
        animation.currentTime = 0;
        const [x, y] = middle(target.getBoundingClientRect());
        animation.currentTime = time;
        const [atX, atY] = middle(lay()[found.length]);
        found.push(Math.round(Math.hypot(x - atX, y - atY)));
      }
      await new Promise(requestAnimationFrame);
    }
    return { starts: found, sideways: wide };
  });
  assert.equal(starts.length, 3);
  assert.ok(starts.every((away) => away <= 2), `they start ${starts} px from where they lay`);
  assert.equal(sideways, 0);
});

const SHORT = [[360, 640], [375, 635], [390, 664]];

for (const [width, height] of SHORT) {
  for (const packGrid of [[5, 5], [6, 6]]) {
    test(`backpack, rig and find are in view without scrolling (${width}×${height}, backpack ${packGrid.join('×')})`, async () => {
      const state = fighting(['enforcer', 'riot', 'marksman', 'medic']);
      state.run.pack = bagWith(packGrid, []);
      state.run.containers.forEach((container) => { container.open = false; });
      Object.assign(state.run, { leaving: 'clear', skipped: { 0: 'danger' } }); // the longest reason
      await onPage({ width, height, state }, async (page) => {
        const { bar, parts, map, now } = await page.evaluate(() => {
          const bottom = (selector) => [selector, document.querySelector(selector).getBoundingClientRect().bottom];
          const box = document.querySelector('.now-box');
          return {
            bar: document.querySelector('.run-again').getBoundingClientRect().top,
            parts: ['.pack .grid', '.rig .grid', '.loot'].map(bottom),
            map: document.querySelector('.map-frame').offsetHeight,
            now: [box.scrollHeight, box.clientHeight],
          };
        });
        for (const [name, bottom] of parts) assert.ok(bottom <= bar, `${name} ends at ${bottom}, run again starts at ${bar}`);
        assert.ok((await layout(page, 'Backpack')).square >= 26);
        assert.ok(map >= 134, `the map is ${map} px high`);
        assert.ok(now[0] <= now[1], `the Now line needs ${now[0]} px and has ${now[1]}`);
        assert.match(await page.getByTestId('why').textContent(), /too dangerous/);
      });
    });
  }
}

/** Shows finds one after the other on a run screen, and gives what the line names, by the ms since the start. */
const named = (page, finds) => page.evaluate(async (list) => {
  const { runView } = await import('/src/ui/runView.js');
  const state = JSON.parse(localStorage.getItem('preserver.v2'));
  const view = runView({ state, time: () => 0, speed: 1 });
  const { now } = performance;
  let time = 1000;
  performance.now = () => time;
  const texts = [];
  for (const [at, ...events] of list) {
    time = 1000 + at;
    view.play(events.map((event) => ({ type: 'identified', from: 1, n: 1, kept: 1, left: 0, dropped: [], ...event })));
    texts.push(view.querySelector('.hero b')?.textContent);
  }
  performance.now = now;
  return texts;
}, finds);

atBothSizes('a good find, or one that something was swapped for, stays named for a while', () => ({ state: searching(['beans']) }), async (page) => {
  const [bust, beans, cloth, mbox, vinyl] = [['bust', 2], ['beans', 0], ['cloth', 0], ['mbox', 2], ['vinyl', 1]].map(([id, rarity]) => ({ id, rarity }));
  assert.deepEqual(await named(page, [[0, bust], [800, beans], [1600, cloth], [1900], [2100]]),
    ['Bronze bust', 'Bronze bust', 'Bronze bust', 'Bronze bust', 'Cloth scraps'], 'then the latest, and only that');
  assert.deepEqual(await named(page, [[0, bust], [800, mbox], [2100, beans], [2900]]),
    ['Bronze bust', 'Music box', 'Music box', 'Canned beans'], 'one as rare takes over');
  assert.deepEqual(await named(page, [[0, { ...vinyl, dropped: [{ id: 'beans', n: 1 }] }], [800, beans], [2100]]),
    ['Vinyl record', 'Vinyl record', 'Canned beans'], 'and so with a swap');
  assert.deepEqual(await named(page, [[0, beans], [800, cloth]]), ['Canned beans', 'Cloth scraps']);
  const [oil, sunflower, tele] = [['master', 3], ['sunflower', 4], ['bust', 2]].map(([id, rarity]) => ({ id, rarity }));
  assert.deepEqual(await named(page, [[0, oil], [800, bust], [1600, cloth], [2100], [4200]]),
    ['Lost master portrait', 'Lost master portrait', 'Lost master portrait', 'Bronze bust', 'Bronze bust'], 'a better one that waits is not lost');
  assert.deepEqual(await named(page, [[0, oil], [800, tele], [1600, sunflower], [3700]]).then((names) => names.slice(2)),
    ['Van Gogh sunflower study', 'Bronze bust'], 'also when a still better one takes over');
  assert.deepEqual(await named(page, [[0, oil], [800, { ...beans, dropped: [{ id: 'cloth', n: 1 }] }], [1600, vinyl], [2100]]).then((names) => names[3]),
    'Canned beans', 'nor one that something was swapped for');
  assert.deepEqual(await named(page, [[0, oil], [400, bust], [800, mbox], [2100], [4200]]).then((names) => names.slice(3)),
    ['Music box', 'Music box'], 'and only one waits');
  assert.deepEqual(await named(page, [[0, bust, beans, cloth], [2100]]), ['Bronze bust', 'Cloth scraps'], 'also when they come at once');
});

atBothSizes('a swap keeps its time against a plain find that is no rarer', () => ({ state: searching(['beans']) }), async (page) => {
  const swap = (id, rarity) => ({ id, rarity, dropped: [{ id: 'beans', n: 1 }] });
  const [radio, bust, mbox] = [['radio', 1], ['bust', 2], ['mbox', 2]].map(([id, rarity]) => ({ id, rarity }));
  const name = Object.fromEntries(['vinyl', 'radio', 'bust', 'mbox'].map((id) => [id, ITEMS[id].name]));
  assert.deepEqual(await named(page, [[0, swap('vinyl', 1)], [800, radio], [1900], [2100]]), [name.vinyl, name.vinyl, name.vinyl, name.radio], 'as rare');
  assert.deepEqual(await named(page, [[0, swap('bust', 2)], [800, mbox], [2100]]), [name.bust, name.bust, name.mbox], 'also when both are rare');
  assert.deepEqual(await named(page, [[0, swap('vinyl', 1), radio], [2100]]), [name.vinyl, name.radio], 'also when they come at once');
  assert.deepEqual(await named(page, [[0, swap('vinyl', 1)], [800, bust]]), [name.vinyl, name.bust], 'a rarer one takes over');
  assert.deepEqual(await named(page, [[0, swap('vinyl', 1)], [800, swap('radio', 1)], [2700], [2900]]), [name.vinyl, name.radio, name.radio, name.radio], 'and so does a swap as rare');
  assert.deepEqual(await named(page, [[0, swap('bust', 2)], [800, swap('vinyl', 1)], [1900], [2100]]), [name.bust, name.bust, name.bust, name.vinyl], 'but a less rare swap waits');
});

atBothSizes('the last thing guards dropped is revealed before an interrupted container comes back', () => ({
  state: (() => {
    const state = searching(['beans', 'cloth', 'paper']);
    const { run } = state;
    run.groups = [{ id: 1, area: 0, x: 22, y: 22, done: true, guards: [{ kind: 'enforcer', hp: 0 }] }];
    const drops = newSearch({ from: null, group: 1 }, { items: stacksOf(['badge', 'vinyl']), equipment: [] }, [4, 2]);
    run.search = { ...drops, interrupted: run.search };
    return state;
  })(),
}), async (page) => {
  const { lit, start } = await page.evaluate(async () => {
    const pack = document.querySelector('.pack .grid');
    const vinyl = () => pack.querySelector('[aria-label^="Vinyl"]');
    while (!vinyl()) await new Promise(requestAnimationFrame);
    const known = document.querySelector('.box .grid [aria-label^="Vinyl"]');
    const middle = ({ x, y, width, height }) => [x + width / 2, y + height / 2];
    if (!known) return { lit: false };
    const [a, b] = [known, document.querySelector('.flights li:last-child')].map((node) => middle(node.getBoundingClientRect()));
    return { lit: true, start: Math.hypot(a[0] - b[0], a[1] - b[1]) };
  });
  assert.ok(lit, 'it is seen among the drops');
  assert.ok(start < 4, `it starts ${start} px from where it lay`);
  await seen(page.locator('.box').getByText('Crate'));
  assert.equal((await labels(page, 'Container')).length, 3, 'then the container is back');
});

atBothSizes('the focus is seen on the grid while the next container opens', () => ({
  state: (() => {
    const state = searching(['beans']);
    Object.assign(state.run.containers[1], { x: 21, y: 20 });
    return state;
  })(),
}), async (page) => {
  await grid(page, 'Container').locator('button').first().focus();
  await page.keyboard.press('ArrowRight');
  await seen(page.locator('.box').getByText('Opening', { exact: true }));
  const { isGrid, style, width } = await page.evaluate(() => {
    const { outlineStyle, outlineWidth } = getComputedStyle(document.activeElement);
    return { isGrid: document.activeElement.matches('.box .grid'), style: outlineStyle, width: outlineWidth };
  });
  assert.deepEqual([isGrid, style, width], [true, 'solid', '2px']);
});

test('the find line never covers what is below it', async () => {
  for (const [width, height] of [[320, 640], [360, 640], [375, 812], [568, 320], [1000, 700], [1280, 800]]) {
    await onPage({ width, height, state: searching(['beans']) }, async (page) => {
      const { text, needs, has } = await page.evaluate(async () => {
        const { showLoot } = await import('/src/ui/lootbox.js');
        const node = document.querySelector('.loot');
        showLoot(node, {
          type: 'identified', id: 'shakes', n: 3, rarity: 2, kept: 1, left: 2,
          dropped: ['photo', 'scrapm', 'paper', 'phone'].map((id) => ({ id, n: 3 })),
        }, 'Dropped by guards');
        return { text: node.textContent, needs: node.firstChild.offsetHeight, has: node.clientHeight };
      });
      assert.match(text, /Swapped Darkroom photographs ×3, Scrap metal ×3 and 2 more for it/);
      assert.ok(needs <= has, `${width}×${height}: it takes ${needs} px and has ${has}`);
    });
  }
});

test('the longest finds and swaps there can be fit the find line', async () => {
  for (const [width, height] of [[320, 640], [360, 640], [375, 812], [568, 320], [667, 375], [812, 375], [1000, 700], [1280, 800]]) {
    await onPage({ width, height, state: searching(['beans']) }, async (page) => {
      const { has, needs, text } = await page.evaluate(async () => {
        const { showLoot } = await import('/src/ui/lootbox.js');
        const { ITEMS } = await import('/src/data/items.js');
        const { GEAR } = await import('/src/data/gear.js');
        const { GUNS } = await import('/src/data/guns.js');
        const { label } = await import('/src/sim/equipment.js');
        const node = document.querySelector('.loot');
        const items = Object.values(ITEMS).map(({ id, name, rarity, stack }) => ({ id, n: stack, rarity, name }));
        const equipment = [...Object.keys(GEAR), ...Object.keys(GUNS)].flatMap((id) => [0, 1, 2, 3, 4].map((rarity) => {
          const inst = { id, rarity };
          return { id, n: 1, rarity, inst, name: label(inst) };
        }));
        const all = [...items, ...equipment];
        const droppable = [...items, ...equipment.toSorted((a, b) => b.name.length - a.name.length).slice(0, 14)];
        const show = (event) => {
          showLoot(node, { type: 'identified', left: 0, dropped: [], ...event }, 'Dropped by guards');
          return node.querySelector('.loot-card');
        };
        let hero = { height: 0 };
        for (const item of all) {
          for (const left of new Set([0, item.n - 1])) {
            const { offsetHeight } = show({ ...item, kept: item.n - left, left });
            if (offsetHeight > hero.height) hero = { height: offsetHeight, event: { ...item, kept: item.n - left, left } };
          }
        }
        let most = { height: 0 };
        for (const [i, a] of droppable.entries()) for (const b of droppable.slice(i)) {
          const dropped = [a, b, ...Array(12).fill(a)];
          const { offsetHeight, textContent } = show({ ...hero.event, dropped });
          if (offsetHeight > most.height) most = { height: offsetHeight, text: textContent };
        }
        return { has: node.clientHeight, needs: most.height, text: most.text };
      });
      assert.ok(needs <= has, `${width}×${height}: it takes ${needs} px and has ${has}: ${text}`);
    });
  }
});

/** What there is at the middle of the first line of an element, and whether it is that element. */
const isInSight = (page, selector) => page.evaluate((wanted) => {
  const node = document.querySelector(wanted);
  const [first, ...rest] = node.getClientRects();
  const last = rest.at(-1) ?? first;
  const isAt = (x, y) => node.contains(document.elementFromPoint(x, y));
  return isAt(first.x + 3, first.y + 2) && isAt(last.right - 3, last.bottom - 3);
}, selector);

for (const [width, height] of [...SHORT, [375, 812]]) {
  test(`the name of a tapped item is in sight (${width}×${height})`, async () => {
    for (const packGrid of [[6, 6], [5, 5], [4, 4]]) {
      const state = searching(['paper', 'phone'], { packGrid, pack: [{ id: 'cloth', n: 7 }, 'shakes'] });
      const { search } = state.run;
      Object.assign(search.stacks[0], { known: true, fate: 'left', n: 3 });
      search.next = 1;
      // The container closes soon after its last item, so time stops in the page itself the moment that is found.
      const stopAtFind = () => new MutationObserver((_, observer) => {
        if (!document.querySelector('[aria-label="Latest find"]')?.textContent.includes('smartphone')) return;
        window.holdTime();
        observer.disconnect();
      }).observe(document, { childList: true, subtree: true, characterData: true });
      await onPage({ width, height, state, init: [holdableTime, stopAtFind] }, async (page) => {
        await seen(findLine(page).getByText(/smartphone/));
        const places = () => page.evaluate(() => JSON.stringify([...document.querySelectorAll('.run *:not(.picked, .picked *, .grid-item *, .rays)')]
          .filter((node) => !node.closest('.map-frame, .fx')).map((node) => { const { x, y, width: w, height: h } = node.getBoundingClientRect(); return [x, y, w, h].map(Math.round); })));
        await settled(page);
        const before = await places();
        const at = `backpack ${packGrid.join('×')}`;
        const line = page.locator('.run .picked');
        const last = grid(page, 'Backpack').getByRole('button', { name: /^Complete works/ });
        for (const [item, text] of [
          [itemsIn(page, 'Container').first(), 'Water-stained paperback ×3, Common, 1×2, no room'],
          [grid(page, 'Backpack').getByRole('button', { name: /^Cloth/ }), 'Cloth scraps ×7, Common, 1×1'],
          [last, 'Complete works of Shakespeare, Rare, 1×2'],
        ]) {
          await item.tap();
          assert.equal(await line.textContent(), text);
          assert.ok(await isInSight(page, '.run .picked b'), `${text} is in sight, ${at}`);
          assert.ok(await isInSight(page, '.run .picked b + span'), `the rest of ${text} is in sight, ${at}`);
          assert.equal(await page.evaluate(() => scrollY), 0);
          assert.equal(await places(), before, 'nothing moves');
        }
        await last.tap();
        assert.ok(await isInSight(page, '.hero b'), 'tapped again, the find is back');
        await last.tap();
        assert.ok(!await isInSight(page, '.hero b'));
        await page.locator('.now-box').tap();
        assert.ok(await isInSight(page, '.hero b'), 'and so when something else is tapped');
      });
    }
  });
}

atBothSizes('what is said about a container of two rows stays inside it', () => ({
  state: (() => {
    const state = walking();
    Object.assign(state.run.containers[1], { x: 21, y: 20 });
    return state;
  })(),
}), async (page) => {
  const said = page.locator('.box').getByText('Opening', { exact: true });
  await seen(said);
  const { box, parts } = await page.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.querySelector('.box-text'));
    const edges = ({ top, bottom }) => [top, bottom];
    return {
      box: edges(document.querySelector('.box .grid').getBoundingClientRect()),
      parts: [range, document.querySelector('.box .lid')].map((part) => edges(part.getBoundingClientRect())),
    };
  });
  for (const [top, bottom] of parts) assert.ok(top >= box[0] && bottom <= box[1], `${top} to ${bottom} in ${box}`);
});

/** What has the focus in a grid, whether that is seen, and whether an item is named. */
const focusIn = (page, name) => grid(page, name).evaluate((node) => {
  const { activeElement } = document;
  return {
    isHere: node.contains(activeElement), outline: getComputedStyle(activeElement).outlineStyle, isNamed: !document.querySelector('.run .picked').matches('.none'),
  };
});

for (const [width, height] of [[360, 640], [375, 812]]) {
  test(`the find line stays in sight when the item with the focus is swapped out (${width}×${height})`, async () => {
    // Everything in the backpack is dropped for the painting, which gets the focus.
    const state = searching(['sunflower', 'cloth'], { pack: Array(6).fill('beans'), packGrid: [2, 3] });
    await onPage({ width, height, state }, async (page) => {
      await itemsIn(page, 'Backpack').first().focus();
      await page.keyboard.press('ArrowRight');
      assert.match(await page.locator('.run .picked').textContent(), /^Canned beans/);
      await seen(findLine(page).getByText(/Swapped/));
      await settled(page);
      assert.deepEqual(await focusIn(page, 'Backpack'), { isHere: true, outline: 'solid', isNamed: false });
      assert.ok(await isInSight(page, '.hero b'));
      await page.keyboard.press('Enter');
      assert.match(await page.locator('.run .picked').textContent(), /^Van Gogh/, 'the keyboard can still name it');
      await page.keyboard.press('Escape');
      assert.ok(await isInSight(page, '.hero b'));
    });
  });

  test(`the find line stays in sight when another container takes the place of the one with the focus (${width}×${height})`, async () => {
    const state = searching(['beans']);
    Object.assign(state.run.containers[1], { x: 21, y: 20 });
    await onPage({ width, height, state }, async (page) => {
      await itemsIn(page, 'Container').first().focus();
      await page.keyboard.press('ArrowRight');
      await eventually(async () => {
        const { run } = await snapshot(page);
        return run.search.from === 2 && run.search.stacks.length;
      }, 'the next container is open', 200);
      await page.waitForTimeout(200);
      assert.deepEqual(await focusIn(page, 'Container'), { isHere: true, outline: 'solid', isNamed: false });
      assert.ok(await isInSight(page, '.hero b'));
    });
  });

  test(`the find line is back in sight after tabbing past the grids (${width}×${height})`, async () => {
    await onPage({ width, height, state: searching(['paper', 'phone'], { pack: ['cloth', 'shakes'] }) }, async (page) => {
      await seen(findLine(page).getByText(/paperback/));
      await itemsIn(page, 'Container').first().focus();
      await page.keyboard.press('Tab');
      assert.equal((await focusIn(page, 'Backpack')).isHere, true);
      assert.match(await page.locator('.run .picked').textContent(), /^Cloth scraps/, 'named while the focus is on it');
      for (let i = 0; i < 3; i++) await page.keyboard.press('Tab'); // the rig, the worn gear, then on
      assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('.grid'))), false);
      assert.match(await page.locator('.run .picked').textContent(), /^Tap an item/);
      assert.ok(await isInSight(page, '.hero b'));
    });
  });
}
