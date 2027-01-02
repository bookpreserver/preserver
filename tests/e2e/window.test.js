// The window on the map that a container opens in while it is searched.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../../src/data/maps.js';
import { startFight } from '../../src/sim/fight.js';
import { bagWith } from '../../src/sim/grid.js';
import { stepRun } from '../../src/sim/run.js';
import { newSearch } from '../../src/sim/search.js';
import { placeWindow } from '../../src/ui/mapWindow.js';
import { anyRunning, equipped } from './games.js';
import { atBothSizes, eventually, open, runScreen, seen, SIZES } from './helpers.js';

const SCREENS = [[375, 812], [375, 660], [360, 640], [390, 844], [320, 640], [568, 320], [667, 375], [844, 390], [700, 900], [1024, 700], [1280, 800], [1920, 1080]];
const AREAS = MAPS.blocks.areas;
const isApart = (a, b) => a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];

// --- Where it goes ---

const overlap = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
const spot = (x, y, size = 10) => [x - size, y - size, x + size, y + size];

test('the window is on the map and never over the runner or the container', () => {
  let count = 0;
  for (const [width, height, wide, tall, room] of [
    [360, 149, 139, 131, [141, 10, 350, 139]], [375, 280, 150, 145, [10, 10, 365, 226]], [324, 186, 139, 131, [40, 10, 314, 180]], [720, 560, 210, 190, [20, 60, 290, 230]],
  ]) {
    for (let x = room[0] + 12; x <= room[2] - 12; x += 9) {
      for (let y = room[1] + 12; y <= room[3] - 12; y += 9) {
        for (const [dx, dy] of [[14, 0], [-14, 0], [0, 14], [0, -14]]) {
          const keep = [spot(x, y), spot(x + dx, y + dy)];
          const [left, top] = placeWindow({ canvas: [width, height], size: [wide, tall], keep, room });
          const box = [left, top, left + wide, top + tall];
          assert.ok(left >= 0 && top >= 0 && box[2] <= width && box[3] <= height, `${box} in ${width}×${height}`);
          for (const thing of keep) assert.ok(isApart(box, thing), `${box} over ${thing} in ${width}×${height}`);
          count += 1;
        }
      }
    }
  }
  assert.ok(count > 1000);
});

test('the window covers as little of the room as it can, and leaves guards and other containers visible', () => {
  const canvas = [400, 300];
  const size = [120, 100];
  const room = [120, 10, 390, 200];
  const boxAt = ([left, top]) => [left, top, left + size[0], top + size[1]];
  for (let x = 140; x < 380; x += 20) {
    for (let y = 30; y < 190; y += 20) {
      const keep = [spot(x, y)];
      const covers = overlap(boxAt(placeWindow({ canvas, size, keep, room })), room);
      let least = Infinity;
      // Being close to the container is worth a sliver of it.
      for (let left = 3; left <= 277; left += 2) {
        for (let top = 3; top <= 197; top += 2) if (isApart(boxAt([left, top]), keep[0])) least = Math.min(least, overlap(boxAt([left, top]), room));
      }
      assert.ok(covers <= least + 250, `${covers} px² instead of ${least}, from ${x},${y}`);
    }
  }
  // The room is all there is, so it is about what stands in it.
  const all = [0, 0, 400, 300];
  const keep = [spot(200, 150)];
  const guards = [spot(60, 60), spot(60, 240), spot(340, 60)];
  const box = boxAt(placeWindow({ canvas, size, keep, room: all, guards }));
  assert.ok(guards.every((guard) => isApart(box, guard)), `${box}`);
  const others = [spot(60, 60), spot(340, 240), spot(340, 60)];
  assert.ok(others.every((other) => isApart(boxAt(placeWindow({ canvas, size, keep, room: all, others })), other)));
  assert.deepEqual(placeWindow({ canvas, size, keep, room: all, guards }), box.slice(0, 2), 'always the same');
});

test('of places as free, the window takes the closest', () => {
  const [left, top] = placeWindow({
    canvas: [700, 630], size: [220, 195], keep: [spot(545, 420)], room: [398, 343, 668, 511],
    rest: [[37, 121, 307, 289], [398, 121, 668, 289], [37, 343, 307, 511]],
  });
  assert.ok(Math.hypot(left + 110 - 545, top + 97 - 420) < 290, `${left},${top}`);
});

test('a window that may get more rows leaves room for them', () => {
  const place = { canvas: [360, 260], size: [140, 80], most: [140, 132], keep: [spot(180, 90)], room: [0, 0, 360, 260] };
  const [left, top] = placeWindow(place);
  assert.ok(top + 132 <= 260 && isApart([left, top, left + 140, top + 132], place.keep[0]));
});

// --- On screen ---

const items = (ids) => ids.map((id) => ({ id, n: 1 }));

/** A runner beside a container at a corner of an area, or among drops there, who is searching or opening it. */
function searchingAt(index, [atX, atY], { type = 'locker', what = ['oil', 'vinyl', 'beans', 'cloth'], phase = 'identify', drops = false, packGrid = [5, 5], change = () => {} } = {}) {
  const state = anyRunning(({ run }) => run.t > 5 && run.phase === 'walk' && !run.leaving, equipped());
  const { run } = state;
  const [left, top, w, h] = AREAS[index].rect;
  const [x, y] = [left + 3 + (w - 6) * atX, top + 3 + (h - 6) * atY];
  const box = run.containers.find(({ area }) => area === index);
  Object.assign(box, { x, y, type, open: phase === 'identify' });
  // The rest is out of the way, for a search that goes on.
  Object.assign(run, { pos: [x, y], target: box.id, area: index, phase, timer: phase === 'open' ? 1.5 : 0.8, skipped: {}, search: null, fight: null });
  run.groups.forEach((group) => { group.done = true; });
  run.pack = bagWith(packGrid, []);
  if (phase === 'identify') {
    let where = { from: box.id, group: null };
    if (drops) {
      box.open = false;
      Object.assign(box, { x: left + w / 2, y: top + h / 2 });
      const group = run.groups.find(({ area }) => area === index);
      Object.assign(group, { x, y, done: true, post: undefined });
      group.guards.forEach((guard) => { guard.hp = 0; });
      where = { from: null, group: group.id };
    }
    run.target = null;
    run.search = newSearch(where, { items: items(what), equipment: [] }, drops ? [4, 2] : [5, 4]);
  }
  change(state);
  return state;
}

/** A runner about to open a shelf that turns out to hold a few items, however the loot is balanced. */
function openingFull(index, corner) {
  for (let seed = 1; seed < 200; seed++) {
    const state = searchingAt(index, corner, { type: 'shelf', phase: 'open', change: ({ run }) => { run.rng = seed; } });
    const copy = structuredClone(state);
    const events = [];
    for (let ticks = 0; ticks < 40 && copy.run.phase === 'open'; ticks++) events.push(...stepRun(copy));
    const opened = events.find(({ type }) => type === 'opened');
    if (opened?.stacks >= 2 && opened.stacks <= 4) return state;
  }
  throw new Error('no shelf is like that');
}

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

/** Window, canvas, Now line, runner and what is searched, in pixels of the page. */
const placesOf = (page) => page.evaluate(async () => {
  const { drawMap } = await import('/src/ui/mapCanvas.js');
  const { createFx, trackRunner } = await import('/src/ui/mapFx.js');
  const state = JSON.parse(localStorage.getItem('preserver.v2'));
  const { run } = state;
  const real = document.querySelector('canvas.map');
  const canvas = Object.assign(document.createElement('canvas'), { width: real.clientWidth, height: real.clientHeight, ratio: 1 });
  const fx = createFx({ reduced: true, clock: () => state.at });
  trackRunner(fx, state.at, run.pos);
  drawMap(canvas, state, fx);
  const box = (node) => { const { left, top, right, bottom } = node.getBoundingClientRect(); return [left, top, right, bottom]; };
  const [left, top] = box(real);
  const { camera: { x, y, scale }, frame: { port } } = fx;
  const at = ([px, py]) => [(px - x) * scale + (port[0] + port[2]) / 2 + left, (py - y) * scale + (port[1] + port[3]) / 2 + top];
  const from = run.search ? run.search.from : run.target;
  const spot = from === null ? run.groups.find(({ id }) => id === run.search.group) : run.containers.find(({ id }) => id === from);
  const others = run.containers.filter((each) => !each.room && each !== spot && !each.open && each.area === spot.area).map((each) => at([each.x, each.y]));
  return { others, window: box(document.querySelector('.box')), map: box(real), now: box(document.querySelector('.now-box')), runner: at(fx.runner), spot: at([spot.x, spot.y]), size: scale * fx.larger };
});

const CORNERS = [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]];

for (const [width, height] of SCREENS) {
  test(`a container opens on the map, clear of runner, container and the Now line (${width}×${height})`, async () => {
    for (const [i, corner] of [...CORNERS, ...CORNERS].entries()) {
      const drops = i === 3;
      await onPage({ width, height, state: searchingAt(i % 4, corner, { drops, phase: i < CORNERS.length ? 'identify' : 'open', packGrid: i % 2 ? [5, 5] : [6, 6] }) }, async (page) => {
        await seen(page.locator('.box'));
        const { window: box, map, now, runner, spot: searched, size } = await placesOf(page);
        const at = `${corner}${drops ? ', drops' : ''}: ${box.map(Math.round)}`;
        assert.ok(box[0] >= map[0] && box[1] >= map[1] && box[2] <= map[2] && box[3] <= map[3], `${at} on the map ${map}`);
        assert.ok(isApart(box, now), at);
        for (const [name, [x, y]] of [['runner', runner], ['container', searched]]) assert.ok(isApart(box, spot(x, y, size * 1.1)), `${at} is over the ${name} at ${x},${y}`);
        const square = await page.locator('.box .grid').evaluate((node) => node.offsetWidth / Number(node.style.getPropertyValue('--w')));
        assert.ok(square >= 26, `${square} px`);
      });
    }
  });
}

/** Notes every place the window and the rest of the screen have, and when it is open. */
const watch = (page) => page.evaluate(() => {
  window.noted = { windows: new Set(), others: new Set(), openings: 0, isOpen: false, closed: null };
  const at = (node) => { const { x, y } = node.getBoundingClientRect(); return `${Math.round(x)},${Math.round(y)}`; };
  const look = () => {
    const { noted } = window;
    const box = document.querySelector('.box');
    const isOpen = box.getClientRects().length > 0 && getComputedStyle(box).visibility === 'visible';
    if (isOpen) noted.windows.add(at(box));
    if (isOpen && !noted.isOpen) noted.openings += 1;
    if (!isOpen && noted.isOpen) noted.closed = performance.now();
    noted.isOpen = isOpen;
    noted.others.add(['.map-frame', '.now-box', '.pack .grid', '.rig .grid', '.loot', '.gun', '.vitals', '.run-again .again'].map((part) => part + at(document.querySelector(part))).join(' '));
    if (!document.querySelector('.box .unknown')) noted.known ??= performance.now();
    requestAnimationFrame(look);
  };
  look();
});

for (const [width, height] of [[375, 660], [844, 390], [1280, 800]]) {
  test(`the window stays put, closes soon after the last item, and nothing else moves (${width}×${height})`, async () => {
    // Opened by the runner, so that the window is there before what is inside is known.
    await onPage({ width, height, state: openingFull(0, [0.6, 0.4]) }, async (page) => {
      await seen(page.locator('.box').getByText('Opening', { exact: true }));
      await watch(page);
      await seen(page.locator('.box .unknown').first());
      await page.evaluate(() => { delete window.noted.known; });
      await page.waitForFunction(() => window.noted.closed, null, { timeout: 15000 });
      const { windows, others, openings, stayed } = await page.evaluate(() => {
        const { noted } = window;
        return { windows: [...noted.windows], others: [...noted.others], openings: noted.openings, stayed: noted.closed - noted.known };
      });
      assert.equal(windows.length, 1, windows.join(' | '));
      assert.equal(openings, 1);
      assert.equal(others.length, 1, others.join(' | '));
      assert.ok(stayed > 500 && stayed < 1500, `it stays for ${stayed} ms`);
    });
  });
}

atBothSizes('the window closes at once when a fight breaks the search off', () => ({
  state: searchingAt(1, [0.5, 0.5], { change: ({ run }) => {
    const group = run.groups.find(({ area }) => area === 1);
    Object.assign(group, { x: 111, y: 14, done: false, post: undefined });
    Object.assign(run, { phase: 'fight', fight: startFight(group), now: 'Fighting' });
  } }),
}), async (page) => {
  assert.equal(await page.locator('.box').isVisible(), false);
});

atBothSizes('before anything is opened the map is free', () => ({
  state: anyRunning(({ run }) => run.phase === 'walk'),
}), async (page) => {
  await seen(runScreen(page));
  assert.equal(await page.locator('.box').isVisible(), false);
});

atBothSizes('the window names the container and shows its money, and is a group for screen readers', () => ({
  state: searchingAt(2, [0.4, 0.5], { type: 'safe', phase: 'open' }),
}), async (page) => {
  const box = page.getByRole('group', { name: 'Safe', exact: true });
  await seen(box.getByText('Opening', { exact: true }));
  await seen(box.getByText(/^\$\d+/));
  await seen(box.getByRole('group', { name: 'Container', exact: true }));
  const order = await page.evaluate(() => {
    const nodes = ['canvas.map', '.box', '.pack', '.rig'].map((part) => document.querySelector(part));
    return nodes.slice(1).every((node, i) => nodes[i].compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  assert.ok(order);
});

atBothSizes('an item in the window can be named, and the focus is not lost when it closes', () => ({
  state: searchingAt(0, [0.5, 0.5], { what: ['beans', 'cloth'], change: ({ run }) => {
    run.containers.forEach((each) => { each.open = true; }); // or a window for the next one opens right after
  } }),
}), async (page, { width }) => {
  const first = page.locator('.box button').first();
  if (width < 500) await first.tap(); else await first.click();
  assert.match(await page.locator('.run .picked').textContent(), /^(Not identified yet|Canned beans)/);
  await first.focus();
  await page.waitForFunction(() => !document.querySelector('.box').getClientRects().length, null, { timeout: 9000 });
  assert.ok(await page.evaluate(() => Boolean(document.activeElement.closest('.pack .grid'))), 'it goes to the backpack');
  assert.doesNotMatch(await page.locator('.run .picked').textContent(), /^(Not identified yet|Canned beans)/);
});

for (const [width, height] of [[375, 660], [360, 640], [844, 390], [1280, 800]]) {
  test(`finds fly from their square in the window to their square in the backpack, over everything (${width}×${height})`, async () => {
    const state = searchingAt(3, [0.3, 0.6], { what: ['vinyl', 'cloth', 'cloth', 'oil', 'cloth', 'water'] });
    await onPage({ width, height, state }, async (page) => {
      const flights = await page.evaluate(async () => {
        const middle = (node) => { const { x, y, width: w, height: h } = node.getBoundingClientRect(); return { x: x + w / 2, y: y + h / 2, w, h }; };
        const away = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
        const met = new Set();
        const list = [];
        const until = performance.now() + 14000;
        while (list.length < 6 && performance.now() < until) {
          for (const node of document.querySelectorAll('.flights > *')) {
            const [animation] = node.getAnimations();
            if (!animation || met.has(node)) continue;
            met.add(node);
            const nth = list.length;
            const time = animation.currentTime;
            const { duration } = animation.effect.getTiming();
            animation.currentTime = 0;
            const start = middle(node);
            animation.currentTime = duration - 1;
            const end = middle(node);
            animation.currentTime = duration * 0.8;
            const half = middle(node);
            node.style.pointerEvents = 'auto';
            node.querySelectorAll('*').forEach((each) => { each.style.pointerEvents = 'auto'; });
            const isOnTop = node.contains(document.elementFromPoint(half.x, half.y));
            node.style.pointerEvents = '';
            node.querySelectorAll('*').forEach((each) => { each.style.pointerEvents = ''; });
            animation.currentTime = time;
            const from = middle(document.querySelectorAll('.box li')[nth]);
            const ends = [...document.querySelectorAll('.pack li')].map(middle);
            list.push({ start: away(start, from), wide: Math.abs(start.w - from.w), end: Math.min(...ends.map((to) => away(end, to))), isOnTop });
          }
          await new Promise(requestAnimationFrame);
        }
        return list;
      });
      assert.equal(flights.length, 6);
      for (const { start, wide, end, isOnTop } of flights) {
        assert.ok(start < 2.5 && wide < 3 && end < 2.5 && isOnTop, JSON.stringify(flights));
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    });
  });
}

test('with reduced motion finds are in their place at once', async () => {
  for (const { width, height } of SIZES) {
    await onPage({ width, height, reducedMotion: 'reduce', state: searchingAt(0, [0.5, 0.5]) }, async (page) => {
      await eventually(async () => await page.locator('.pack li').count() > 0, 'something is found');
      assert.equal(await page.locator('.flights > *').count(), 0);
      assert.equal(await page.evaluate(() => document.querySelector('.run').getAnimations({ subtree: true }).length), 0);
    });
  }
});

for (const [width, height] of [[375, 660], [844, 390], [1280, 800]]) {
  test(`the name of a find is not under the window (${width}×${height})`, async () => {
    for (const corner of CORNERS) {
      await onPage({ width, height, state: searchingAt(3, corner) }, async (page) => {
        await seen(page.locator('.box'));
        const under = await page.evaluate(async () => {
          const { drawMap } = await import('/src/ui/mapCanvas.js');
          const { createFx, playEvents, trackRunner } = await import('/src/ui/mapFx.js');
          const state = JSON.parse(localStorage.getItem('preserver.v2'));
          const { run } = state;
          const real = document.querySelector('canvas.map');
          const canvas = Object.assign(document.createElement('canvas'), { width: real.clientWidth, height: real.clientHeight, ratio: 1 });
          const { offsetLeft: left, offsetTop: top, offsetWidth, offsetHeight } = document.querySelector('.box');
          const box = [left, top, left + offsetWidth, top + offsetHeight];
          const fx = createFx({ reduced: false, clock: () => state.at });
          trackRunner(fx, state.at, run.pos);
          drawMap(canvas, state, fx);
          fx.window = { box, spot: run.pos };
          const x = canvas.getContext('2d');
          const found = [];
          const { strokeText } = x;
          x.strokeText = (text, px, py) => {
            const half = x.measureText(text).width / 2;
            if (px - half < box[2] && px + half > box[0] && py - 6 < box[3] && py + 6 > box[1]) found.push([text, px, py, ...box].join());
            strokeText.call(x, text, px, py);
          };
          playEvents(fx, state, [{ type: 'identified', from: run.search.from, id: 'shakes', n: 3, rarity: 2, kept: 3, left: 0, dropped: [] }]);
          const start = performance.now();
          const now = performance.now.bind(performance);
          for (const later of [60, 400, 900]) { performance.now = () => start + later; drawMap(canvas, state, fx); }
          performance.now = now;
          return found;
        });
        assert.deepEqual(under, [], `${corner}`);
      });
    }
  });
}

test('a container with nothing in it says so for a moment, and guards who drop nothing open nothing', async () => {
  for (const { width, height } of SIZES) {
    await onPage({ width, height, state: searchingAt(0, [0.5, 0.5]) }, async (page) => {
      const texts = await page.evaluate(async () => {
        const { runView } = await import('/src/ui/runView.js');
        const state = JSON.parse(localStorage.getItem('preserver.v2'));
        const { run } = state;
        const view = runView({ state, time: () => 0, speed: 1 });
        document.body.append(view);
        const look = () => { view.update(); return view.querySelector('.box').hidden ? null : view.querySelector('.box').innerText; };
        const { from } = run.search;
        Object.assign(run, { phase: 'walk', search: { from, group: null, w: 5, h: 4, stacks: [], next: null } });
        view.play([{ type: 'opened', container: from, kind: 'locker', stacks: 0, cash: 0, coins: 0 }]);
        const list = [look()];
        await new Promise((resolve) => { setTimeout(resolve, 1100); });
        list.push(look());
        view.play([{ type: 'looted', group: 0, stacks: 0, cash: 12, coins: 0 }]);
        list.push(look());
        view.remove();
        return list;
      });
      assert.match(texts[0], /Locker[^]*Empty/);
      assert.deepEqual(texts.slice(1), [null, null]);
    });
  }
});

/** A run screen on the real page's state that can be stepped by hand, as `look` with `view`, `state` and helpers. */
const ownScreen = (page, body) => page.evaluate(async (source) => {
  const { runView } = await import('/src/ui/runView.js');
  const { newSearch } = await import('/src/sim/search.js');
  const state = JSON.parse(localStorage.getItem('preserver.v2'));
  const viewOf = (its) => runView({ state: its, time: () => its.at + 9999, speed: 1 });
  const view = viewOf(state);
  document.querySelector('.run').replaceWith(view);
  const box = view.querySelector('.box');
  const frames = (n) => new Promise((resolve) => { const next = () => (n-- > 0 ? requestAnimationFrame(next) : resolve()); next(); });
  const go = new Function('tools', `return (${source})(tools)`);
  return go({ view, viewOf, state, box, frames, newSearch });
}, body.toString());

atBothSizes('a window of the run before does not carry over to the next', () => ({ state: searchingAt(0, [0.2, 0.2]) }), async (page) => {
  const { first, second, wanted } = await ownScreen(page, async ({ view, state, box, frames, viewOf }) => {
    view.update();
    await frames(3);
    const at = (node) => [node.offsetLeft, node.offsetTop];
    const before = at(box);
    // The next run searches a container with the same number, elsewhere: where a new screen has the window elsewhere too.
    const { run } = state;
    const spots = run.containers.filter(({ area }) => area === 3).map(({ x, y }) => [x, y]);
    for (const [x, y] of spots) {
      const next = structuredClone(run);
      Object.assign(next.containers.find(({ id }) => id === next.search.from), { area: 3, x, y });
      Object.assign(next, { area: 3, pos: [x, y] });
      const fresh = viewOf({ ...state, run: next });
      view.after(fresh);
      fresh.play([]);
      fresh.update();
      await frames(3);
      const place = at(fresh.querySelector('.box'));
      fresh.remove();
      if (place.join() === before.join()) continue;
      state.run = next;
      state.at += 60000;
      view.play([]);
      view.update();
      await frames(3);
      return { first: before, second: at(box), wanted: place };
    }
    return { first: before };
  });
  assert.ok(second, 'a place where it shows');
  assert.notDeepEqual(first, second);
  assert.deepEqual(second, wanted);
});

for (const phase of ['open', 'identify']) {
  for (const [width, height] of [[375, 660], [390, 844], [844, 390], [1280, 800]]) {
    test(`after a fight breaks into a search, the window comes back where it was (${phase}, ${width}×${height})`, async () => {
      for (const corner of CORNERS) {
        const state = searchingAt(0, corner, { type: phase === 'open' ? 'shelf' : 'locker', phase, change: ({ run }) => {
          const box = run.containers.find(({ area }) => area === 0);
          const group = run.groups.find(({ area }) => area === 0);
          const [left, top, w, h] = AREAS[0].rect;
          const beside = (at, start, length) => at + (at < start + length / 2 ? 8 : -8);
          Object.assign(group, { x: beside(box.x, left, w), y: beside(box.y, top, h), done: false, post: undefined });
        } });
        await onPage({ width, height, state, query: '?speed=0.001' }, async (page) => {
          const places = await ownScreen(page, async ({ view, state: at, box, frames, newSearch: search }) => {
            const { run } = at;
            const look = async () => {
              at.at += 100;
              view.play([]);
              view.update();
              await frames(3);
              return box.getClientRects().length ? [box.offsetLeft, box.offsetTop].join() : 'closed';
            };
            const list = [await look()];
            if (run.phase === 'open') { // and then what is inside is laid out
              const spot = run.containers.find(({ id }) => id === run.target);
              spot.open = true;
              const inside = search({ from: spot.id, group: null }, { items: [{ id: 'oil', n: 1 }, { id: 'beans', n: 1 }], equipment: [] }, [5, 2]);
              Object.assign(run, { phase: 'identify', target: null, search: inside });
            }
            list.push(await look());
            const { search: whole } = run;
            const group = run.groups.find(({ done, area }) => !done && area === 0);
            Object.assign(run, { phase: 'fight', target: null, fight: { group: group.id, t: 0, runner: { target: 0 }, guards: group.guards.map(() => ({})) } });
            list.push(await look());
            Object.assign(group, { done: true });
            group.guards.forEach((guard) => { guard.hp = 0; });
            Object.assign(run, { phase: 'identify', fight: null, search: search({ from: null, group: group.id }, { items: [{ id: 'oil', n: 1 }], equipment: [] }, [4, 2]) });
            await look();
            run.search = whole;
            list.push(await look());
            return list;
          });
          assert.equal(places[2], 'closed', 'a fight closes it');
          assert.equal(places[1], places[0]);
          assert.equal(places[3], places[0], `${corner}`);
        });
      }
    });
  }
}

for (const [width, height] of [[375, 660], [390, 844], [844, 390], [1280, 800]]) {
  test(`a window that lingers closes before the runner walks under it, at the speed of the game (${width}×${height})`, async () => {
    // The runner's glow says where they are drawn.
    const init = () => {
      const { createRadialGradient } = CanvasRenderingContext2D.prototype;
      CanvasRenderingContext2D.prototype.createRadialGradient = function glow(...at) {
        const { a, d, e, f } = this.getTransform();
        const ratio = this.canvas.ratio || 1;
        window.runner = [(at[0] * a + e) / ratio, (at[1] * d + f) / ratio];
        return createRadialGradient.apply(this, at);
      };
    };
    await onPage({ width, height, init, state: searchingAt(0, [0.5, 0.5]) }, async (page) => {
      const { under, closed, before, first, last } = await ownScreen(page, async ({ view, state, box, frames }) => {
        const { default: B } = await import('/src/data/balance.js');
        const { run } = state;
        view.update();
        await frames(3);
        const lay = [box.offsetLeft, box.offsetTop, box.offsetLeft + box.offsetWidth, box.offsetTop + box.offsetHeight];
        const isOpen = () => box.getClientRects().length > 0;
        const away = () => {
          const [x, y] = window.runner;
          return Math.hypot(Math.max(lay[0] - x, 0, x - lay[2]), Math.max(lay[1] - y, 0, y - lay[3]));
        };
        // To just outside of what counts as near, which the walk from a container can take longer to than it lingers.
        const step = async (length) => {
          const way = [(lay[0] + lay[2]) / 2 - window.runner[0], (lay[1] + lay[3]) / 2 - window.runner[1]];
          run.pos = run.pos.map((n, i) => n + (way[i] / Math.hypot(...way)) * length);
          state.at += 50;
          view.play([]);
          view.update();
          await frames(1);
        };
        for (let i = 0; i < 200 && away() > 36; i++) await step(0.4);
        for (let i = 0; i < 12; i++) await step(0); // drawn there too
        run.search.stacks.forEach((stack) => { stack.known = true; });
        run.search.next = null;
        run.phase = 'walk';
        view.play([{ type: 'identified', from: run.search.from, id: 'oil', n: 1, rarity: 1, kept: 0, left: 1, dropped: [] }]);
        view.update();
        await frames(1);
        const result = { under: 0, closed: null, before: isOpen(), first: away(), last: 0 };
        const begun = performance.now();
        // As fast as in the game, and looked at twice a tick: less than a pixel at a time.
        while (performance.now() < begun + 1500) {
          const way = [(lay[0] + lay[2]) / 2 - window.runner[0], (lay[1] + lay[3]) / 2 - window.runner[1]];
          run.pos = run.pos.map((n, i) => n + (way[i] / Math.hypot(...way)) * B.run.walk * 0.05);
          state.at += 50;
          view.play([]);
          view.update();
          await new Promise((resolve) => { setTimeout(resolve, 50); });
          const [x, y] = window.runner;
          if (isOpen() && x > lay[0] && x < lay[2] && y > lay[1] && y < lay[3]) result.under += 1;
          if (!isOpen()) {
            result.closed = performance.now() - begun;
            result.last = away();
            break;
          }
        }
        return result;
      });
      assert.ok(before, 'it lingers at first');
      assert.equal(under, 0);
      assert.ok(closed < 900, `closed after ${closed} ms, from ${first} to ${last} px away`);
    });
  });
}

test('where the whole map shows, the window is near its container and its line crosses few others', async () => {
  const cross = ([ax, ay], [bx, by], [l, t, r, b]) => Array.from({ length: 41 }, (_, i) => i / 40)
    .some((share) => { const [x, y] = [ax + (bx - ax) * share, ay + (by - ay) * share]; return x > l && x < r && y > t && y < b; });
  const far = [];
  let crossings = 0;
  for (let index = 0; index < 4; index++) {
    for (const corner of CORNERS) {
      await onPage({ width: 1280, height: 800, state: searchingAt(index, corner) }, async (page) => {
        const { window: box, spot: from, size, others } = await placesOf(page);
        const [x, y] = from;
        const to = [Math.min(box[2], Math.max(box[0], x)), Math.min(box[3], Math.max(box[1], y))];
        far.push(Math.hypot(to[0] - x, to[1] - y));
        crossings += others.filter((other) => cross(from, to, spot(...other, size * 1.4))).length;
      });
    }
  }
  assert.ok(Math.max(...far) < 200, `${far.map(Math.round)} px away`);
  assert.ok(far.reduce((a, b) => a + b, 0) / far.length < 65, `${far.map(Math.round)} px away`);
  assert.ok(crossings <= 3, `${crossings} crossings`); // 9 when crossing one costs nothing
});

test('distance and what the line crosses count when asked for', () => {
  const place = { canvas: [700, 600], size: [200, 160], keep: [spot(350, 300)], room: [220, 220, 480, 380] };
  const near = ([left, top]) => Math.hypot(Math.max(left - 350, 0, 350 - left - 200), Math.max(top - 300, 0, 300 - top - 160));
  assert.ok(near(placeWindow({ ...place, isNear: true })) < near(placeWindow(place)));
  const [left, top] = placeWindow({ ...place, isNear: true });
  const middle = [left + 100, top + 80];
  // Something between them makes another side better.
  const between = spot((350 + Math.min(left + 200, Math.max(left, 350))) / 2, (300 + Math.min(top + 160, Math.max(top, 300))) / 2, 7);
  const other = placeWindow({ ...place, isNear: true, others: [between] });
  assert.notDeepEqual([other[0] + 100, other[1] + 80], middle);
});

test('nothing resizes or moves when the bars of a phone browser go and come back', async () => {
  await onPage({ width: 390, height: 664, state: searchingAt(0, [0.2, 0.2]) }, async (page) => {
    // Chromium without a window has no such bars, so the smallest height is held here as a phone would hold it.
    await page.evaluate(() => document.querySelector('.run').style.setProperty('--tall', '664px'));
    const lay = () => page.evaluate(async () => {
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
      return ['.run-head', '.map-frame', '.map', '.box', '.now-box', '.pack', '.rig', '.worn', '.gun', '.vitals'].map((part) => {
        const { left, top, width, height } = document.querySelector(part).getBoundingClientRect();
        return [part, left, top, width, height].join(' ');
      });
    });
    const before = await lay();
    for (const height of [720, 764, 664]) {
      await page.setViewportSize({ width: 390, height });
      assert.deepEqual(await lay(), before, `${height} high`);
    }
  });
});
