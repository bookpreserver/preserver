// The run screen in two halves, and the camera that keeps the whole room in view.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MAPS } from '../../src/data/maps.js';
import { startFight } from '../../src/sim/fight.js';
import { bagWith } from '../../src/sim/grid.js';
import { fightingText } from '../../src/sim/nowText.js';
import { stepRun } from '../../src/sim/run.js';
import { newSearch } from '../../src/sim/search.js';
import { anyRunning, equipped, running } from './games.js';
import { atBothSizes, open, runScreen, seen } from './helpers.js';

const UPRIGHT = [[375, 812], [375, 660], [360, 640], [390, 844]];
const SIDEWAYS = [[568, 320], [667, 375], [812, 375], [844, 390]];
const WIDE = [[700, 900], [768, 1024], [900, 700], [1024, 700], [1100, 650], [1280, 800], [1920, 1080]];
const AREAS = MAPS.blocks.areas;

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

/** A runner in this area, who is walking, searching or fighting. */
function inArea(area, phase = 'walk', packGrid = [5, 5]) {
  const state = anyRunning(({ run }) => run.t > 5 && run.phase === 'walk' && !run.leaving, equipped());
  const { run } = state;
  const box = run.containers.find((each) => each.area === area);
  run.containers.forEach((each) => { each.open = each.area !== area; });
  Object.assign(run, { pos: [box.x, box.y], target: box.id, area, phase, timer: 9, left: 9, skipped: {}, search: null, fight: null });
  run.pack = bagWith(packGrid, [{ id: 'beans', n: 2 }]);
  if (phase === 'identify') {
    box.open = true;
    run.search = newSearch({ from: box.id, group: null }, { items: ['oil', 'vinyl', 'beans'].map((id) => ({ id, n: 1 })), equipment: [] }, [5, 4]);
    run.target = null;
  }
  if (phase === 'fight') {
    const group = run.groups.find((each) => each.area === area);
    Object.assign(group, { x: box.x + (box.x < 72 ? 5 : -5), y: box.y, done: false, post: undefined }); // their post would have them elsewhere
    Object.assign(run, { fight: startFight(group), now: fightingText(group) });
  }
  return state;
}

const boxOf = (page, selector) => page.evaluate((wanted) => {
  const { left, top, right, bottom, width, height } = document.querySelector(wanted).getBoundingClientRect();
  return { left, top, right, bottom, width, height };
}, selector);

/** What there is to see between the header and the bars at the bottom. */
const viewOf = (page) => page.evaluate(() => {
  const isFixed = (node) => getComputedStyle(node).position === 'fixed';
  const bars = [...document.querySelectorAll('#tabs, .run-again')].filter((node) => isFixed(node) && node.getBoundingClientRect().top > innerHeight / 2);
  return {
    top: document.querySelector('#status').getBoundingClientRect().bottom,
    bottom: Math.min(innerHeight, ...bars.map((node) => node.getBoundingClientRect().top)),
  };
});

for (const [width, height] of UPRIGHT) {
  test(`map, backpack and rig are on screen together (${width}×${height})`, async () => {
    for (const packGrid of [[4, 4], [5, 5], [6, 6]]) {
      await onPage({ width, height, state: inArea(1, 'identify', packGrid) }, async (page) => {
        const { top, bottom } = await viewOf(page);
        for (const part of ['.map-frame', '.pack .grid', '.rig .grid', '.loot']) {
          const box = await boxOf(page, part);
          assert.ok(box.top >= top && box.bottom <= bottom, `${part} from ${box.top} to ${box.bottom}, in ${top} to ${bottom}`);
        }
        const [map, pack, rig] = [await boxOf(page, '.map-frame'), await boxOf(page, '.pack .grid'), await boxOf(page, '.rig .grid')];
        assert.ok(map.bottom <= pack.top && pack.right < rig.left && Math.abs(rig.top - pack.top) < 1);
        assert.ok(map.height >= 134, `the map is ${map.height} px high`);
      });
    }
  });
}

for (const [width, height] of [...UPRIGHT, ...SIDEWAYS, [1024, 500]]) {
  test(`the map stays in view while the rest scrolls, and nothing at the end is covered (${width}×${height})`, async () => {
    const state = inArea(0, 'identify', [6, 7]);
    state.run.rig.held = [{ id: 'm_light', n: 1, rounds: [7] }];
    await onPage({ width, height, state }, async (page) => {
      const before = await boxOf(page, '.map-frame');
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      assert.ok(await page.evaluate(() => scrollY > 20), 'it scrolls');
      const { top, bottom } = await viewOf(page);
      const map = await boxOf(page, '.map-frame');
      assert.ok(map.top >= top - 1 && map.bottom <= bottom + 1, `the map is from ${map.top} to ${map.bottom}, in ${top} to ${bottom}`);
      assert.equal(map.height, before.height);
      const { last, scrollers, onTop } = await page.evaluate(() => {
        const { left, top: up, width: wide } = document.querySelector('.map-frame').getBoundingClientRect();
        return {
          last: Math.max(...[...document.querySelectorAll('.run-side > :not(.run-again)')].filter((node) => getComputedStyle(node).visibility === 'visible').map((node) => node.getBoundingClientRect().bottom)),
          scrollers: [...document.querySelectorAll('.run, .run *')].filter((node) => /auto|scroll/.test(getComputedStyle(node).overflowY)).length,
          onTop: [0.1, 0.5, 0.9].every((share) => document.elementFromPoint(left + wide * share, up + 20).closest('.map-frame')),
        };
      });
      assert.ok(last <= bottom, `the end is at ${last}, the bar at ${bottom}`);
      assert.equal(scrollers, 0);
      assert.ok(onTop, 'the rest goes under the map');
    });
  });
}

for (const [width, height] of [...SIDEWAYS, ...WIDE]) {
  test(`the map is on the left and the grids are beside it (${width}×${height})`, async () => {
    for (const packGrid of [[4, 4], [6, 6]]) {
      await onPage({ width, height, state: inArea(3, 'identify', packGrid) }, async (page) => {
        const { top, bottom } = await viewOf(page);
        const [map, now] = [await boxOf(page, '.map-frame'), await boxOf(page, '.now-box')];
        for (const part of ['.pack .grid', '.rig .grid', '.loot', '.gun', '.vitals']) {
          assert.ok((await boxOf(page, part)).left >= map.right, `${part} is beside the map`);
        }
        const [pack, rig] = [await boxOf(page, '.pack .grid'), await boxOf(page, '.rig .grid')];
        assert.ok(pack.right < rig.left || width < 600, 'backpack and rig are side by side');
        assert.ok(now.left === map.left && now.top >= map.bottom && now.bottom <= (height > 480 ? bottom : height - 60), 'Now is under the map');
        assert.ok(map.top >= top && map.width >= 220, `the map is ${map.width} px wide`);
        if (height > 480 && height < width) assert.ok(map.height > (height - top) * 0.6, `the map is ${map.height} px high`);
        if (height > 480) assert.ok(pack.bottom <= bottom, `the backpack ends at ${pack.bottom}`);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      });
    }
  });
}

test('the split starts at 700 px', async () => {
  for (const [width, isSplit] of [[699, false], [700, true]]) {
    await onPage({ width, height: 900, state: inArea(0) }, async (page) => {
      const [map, pack] = [await boxOf(page, '.map-frame'), await boxOf(page, '.pack .grid')];
      assert.equal(pack.left >= map.right, isSplit, `${width}`);
    });
  }
});

for (const [width, height] of [[375, 812], [844, 390], [1280, 800]]) {
  test(`nothing moves when a magazine finds no room in the rig (${width}×${height})`, async () => {
    const at = [];
    for (const held of [[], [{ id: 'm_light', n: 1, rounds: [7] }]]) {
      const state = inArea(0, 'identify');
      state.run.rig.held = held;
      await onPage({ width, height, state }, async (page) => {
        at.push(await page.evaluate(() => ['.map-frame', '.now-box', '.pack', '.loot', '.run-side .picked', '.gun', '.rig .grid', '.vitals'].map((part) => {
          const { x, y } = document.querySelector(part).getBoundingClientRect();
          return `${part} ${Math.round(x)},${Math.round(y)}`;
        })));
      });
    }
    assert.deepEqual(at[0], at[1]);
  });
}

// --- The camera ---

/**
 * Draws the map as large as it is on screen and gives, in pixels, where the camera puts the areas and all that
 * is on the ground, the part of the canvas that shows the map (`port`) and the small map with its text (`hud`).
 */
const look = (page, spots) => page.evaluate(async (places) => {
  const { drawMap } = await import('/src/ui/mapCanvas.js');
  const { createFx, trackRunner } = await import('/src/ui/mapFx.js');
  const { MAPS: maps } = await import('/src/data/maps.js');
  const state = JSON.parse(localStorage.getItem('preserver.v2'));
  const { run } = state;
  const { clientWidth: width, clientHeight: height } = document.querySelector('canvas.map');
  const canvas = Object.assign(document.createElement('canvas'), { width, height, ratio: 1 });
  const { areas, exit } = maps[run.map];
  return (places ?? [run.pos]).map((pos) => {
    run.pos = pos;
    const fx = createFx({ reduced: false, clock: () => state.at });
    trackRunner(fx, state.at, pos);
    drawMap(canvas, state, fx);
    const { x, y, scale } = fx.camera;
    const { port, hud, isWhole } = fx.frame;
    const [cx, cy] = [(port[0] + port[2]) / 2, (port[1] + port[3]) / 2];
    const at = ([px, py]) => [(px - x) * scale + cx, (py - y) * scale + cy];
    return {
      port, hud, isWhole, scale, size: [width, height],
      areas: areas.map(({ rect: [left, top, w, h] }) => [...at([left, top]), ...at([left + w, top + h])]),
      runner: at(fx.runner), exit: at(exit), containers: run.containers.filter(({ room }) => !room).map((box) => at([box.x, box.y])),
    };
  });
}, spots);

const isApart = (a, b) => a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];

for (const [width, height] of [...UPRIGHT, ...SIDEWAYS, ...WIDE]) {
  test(`the whole room is in view, and nothing lies over it (${width}×${height})`, async () => {
    for (const [index, { rect: [left, top, w, h] }] of AREAS.entries()) {
      for (const phase of ['walk', 'identify', 'fight']) {
        await onPage({ width, height, state: inArea(index, phase) }, async (page) => {
          const spots = [0.02, 0.5, 0.98].flatMap((x) => [0.02, 0.5, 0.98].map((y) => [left + w * x, top + h * y]));
          for (const { port, hud, isWhole, areas, runner, size, scale } of [...await look(page), ...await look(page, phase === 'fight' ? null : spots)]) {
            const [l, t, r, b] = areas[index];
            const at = `${phase} in ${AREAS[index].id}: ${[l, t, r, b].map(Math.round)} in ${port.map(Math.round)}`;
            assert.ok(l >= port[0] + 5 && t >= port[1] + 5 && r <= port[2] - 5 && b <= port[3] - 5, at); // 5 px of shaking
            assert.ok(port[0] >= 0 && port[1] >= 0 && port[2] <= size[0] && port[3] <= size[1]);
            if (hud) assert.ok(isApart(hud, port), `the small map is beside it: ${hud}`);
            assert.ok(isWhole || (r - l) / (port[2] - port[0]) > 0.55 || (b - t) / (port[3] - port[1]) > 0.55, `not smaller than needed: ${at}`);
            assert.ok(runner[0] > port[0] && runner[0] < port[2] && runner[1] > port[1] && runner[1] < port[3]);
            assert.ok(scale >= 2.9, `${scale} px per unit`);
          }
        });
      }
    }
  });
}

test('nothing depends on the height that changes with the bars of a phone browser, and no width is left out', async () => {
  for (const file of ['app', 'run', 'runner', 'grid']) {
    const css = (await readFile(new URL(`../../css/${file}.css`, import.meta.url), 'utf8')).replace(/\/\*[^]*?\*\//g, '');
    assert.doesNotMatch(css, /\d(dvh|dvb|lvh)\b/, `${file}.css`);
    // `vh` only as what older browsers fall back on.
    for (const [line] of css.matchAll(/^.*\d(?<!s)vh\b.*$/gm)) assert.match(line, /--tall: 100vh;/, line);
  }
  const css = await readFile(new URL('../../css/run.css', import.meta.url), 'utf8');
  for (const [query] of css.matchAll(/@media [^{]*/g)) {
    assert.doesNotMatch(query, /[<>]/, 'older Safari drops these queries whole');
    assert.doesNotMatch(query, /\((max-width|min-height): \d+px\)/, 'a width between two whole numbers would match neither side');
  }
});

test('at a fraction of a pixel under the split everything is stacked', async () => {
  await onPage({ width: 1280, height: 900, state: inArea(0) }, async (page) => {
    const results = await page.evaluate(async () => {
      const list = [];
      for (const width of [699, 699.4, 699.6, 700]) {
        const frame = document.createElement('iframe');
        frame.style.cssText = `position:fixed;inset:0 auto auto 0;width:${width}px;height:800px;border:0;z-index:99`;
        const loaded = new Promise((resolve) => { frame.onload = resolve; });
        frame.src = location.href;
        document.body.append(frame);
        await loaded;
        while (!frame.contentDocument.querySelector('.pack li')) await new Promise(requestAnimationFrame);
        const at = (part) => frame.contentDocument.querySelector(part).getBoundingClientRect();
        const run = frame.contentWindow.getComputedStyle(frame.contentDocument.querySelector('.run')).display;
        const isBeside = at('.pack').left >= at('.map-frame').right;
        const isUnder = at('.pack').top >= at('.now-box').bottom - 1;
        const rows = frame.contentWindow.getComputedStyle(frame.contentDocument.querySelector('.worn')).gridRowStart;
        list.push({ width, isWhole: (run === 'grid' && isBeside) || (run === 'flex' && isUnder && rows === '3') });
        frame.remove();
      }
      return list;
    });
    assert.deepEqual(results.filter(({ isWhole }) => !isWhole), []);
  });
});

test('a wide screen shows the whole map, with a margin', async () => {
  for (const [width, height] of [[1280, 800], [1366, 768], [1920, 1080]]) {
    await onPage({ width, height, state: inArea(3, 'fight') }, async (page) => {
      const [{ areas, size: [wide, tall], hud }] = await look(page);
      assert.equal(hud, null);
      for (const [l, t, r, b] of areas) assert.ok(l >= 20 && t >= 20 && r <= wide - 20 && b <= tall - 20, `${[l, t, r, b]} in ${wide}×${tall}`);
    });
  }
});

/** Plays a whole run frame by frame, and returns what the camera did wrong and how it moved. */
const film = (page, reduced) => page.evaluate(async (still) => {
  const { drawMap } = await import('/src/ui/mapCanvas.js');
  const { createFx, trackRunner } = await import('/src/ui/mapFx.js');
  const { MAPS: maps } = await import('/src/data/maps.js');
  const { stepRun } = await import('/src/sim/run.js');
  const state = JSON.parse(localStorage.getItem('preserver.v2'));
  const { clientWidth: width, clientHeight: height } = document.querySelector('canvas.map');
  const canvas = Object.assign(document.createElement('canvas'), { width, height, ratio: 1 });
  const { areas } = maps[state.run.map];
  const real = performance.now;
  let time = 1000;
  performance.now = () => time;
  const fx = createFx({ reduced: still, clock: () => time });
  const report = { cut: [], lost: 0, fastest: 0, cuts: 0, crossings: 0, frames: 0 };
  let [before, wasIn] = [null, null];
  while (state.run && report.frames < 9000) {
    const { run } = state;
    trackRunner(fx, time + 100, run.pos);
    for (let n = 0; n < 2; n++) {
      time += 50;
      drawMap(canvas, state, fx);
      report.frames += 1;
      const { x, y, scale } = fx.camera;
      const { port } = fx.frame;
      const half = [(port[2] - port[0]) / 2 / scale, (port[3] - port[1]) / 2 / scale];
      const [px, py] = fx.place;
      const room = areas.findIndex(({ rect: [l, t, w, h] }) => px >= l && px <= l + w && py >= t && py <= t + h);
      if (room !== wasIn) report.crossings += 1;
      wasIn = room;
      if (room >= 0) {
        const [l, t, w, h] = areas[room].rect;
        if (l < x - half[0] || l + w > x + half[0] || t < y - half[1] || t + h > y + half[1]) report.cut.push([report.frames, room]);
      }
      if (Math.abs(px - x) > half[0] || Math.abs(py - y) > half[1]) report.lost += 1;
      if (before) {
        const moved = Math.max(Math.hypot(x - before.x, y - before.y) * scale, Math.abs(scale / before.scale - 1) * width);
        report.fastest = Math.max(report.fastest, moved);
        if (moved > 0.01) report.cuts += 1;
      }
      before = { x, y, scale };
    }
    stepRun(state);
  }
  performance.now = real;
  return report;
}, reduced);

/** A whole run as the rooms the runner is in, one after the other: { room, ticks }, with -1 for the streets. */
function visitsOf(state) {
  const { areas } = MAPS.blocks;
  const copy = structuredClone(state);
  const visits = [];
  while (copy.run) {
    const [x, y] = copy.run.pos;
    const room = areas.findIndex(({ rect: [l, t, w, h] }) => x >= l && x <= l + w && y >= t && y <= t + h);
    if (visits.at(-1)?.room !== room) visits.push({ room, ticks: 0 });
    visits.at(-1).ticks += 1;
    stepRun(copy);
  }
  return visits;
}

/** A game whose run goes through two rooms, for a while in each. */
function throughTwoRooms() {
  for (let seed = 1; seed < 300; seed++) {
    const state = running(({ run }) => run.t > 0, equipped('sniper'), seed); // gets further than the rifle
    if (new Set(visitsOf(state).filter(({ room, ticks }) => room >= 0 && ticks > 100).map(({ room }) => room)).size > 1) return state;
  }
  throw new Error('no run is like that');
}

/** A game whose only two containers are in rooms across from each other. Walking goes across, then down, over a third one's corner. */
function acrossACorner() {
  const state = running(({ run }) => run.t > 0, equipped());
  const { run } = state;
  run.groups.forEach((group) => { group.done = true; });
  run.containers.forEach((box) => { box.open = true; });
  const [from, to] = [0, 3].map((area) => run.containers.find((box) => box.area === area));
  Object.assign(from, { x: 50, y: 40, open: false });
  Object.assign(to, { x: 83, y: 60, open: false });
  Object.assign(run, { pos: [from.x, from.y], target: null, area: null });
  const visits = visitsOf(state);
  assert.deepEqual(visits.slice(0, 5).map(({ room }) => room), [0, -1, 1, -1, 3]);
  assert.ok(visits[2].ticks <= 5, 'the way cuts the corner');
  return state;
}

const RUNS = { 'through two rooms': throughTwoRooms, 'across the corner of a room': acrossACorner };
const found = {}; // the game for each, since looking for it takes a while

for (const [width, height] of [[375, 660], [360, 640], [844, 390], [1024, 700]]) {
  test(`through a whole run the camera keeps room and runner in view, and glides (${width}×${height})`, async () => {
    for (const [name, findGame] of Object.entries(RUNS)) {
      found[name] ??= findGame();
      const state = found[name];
      await onPage({ width, height, state }, async (page) => {
        const { cut, lost, fastest, crossings, frames } = await film(page, false);
        assert.ok(frames > 500 && crossings > 1, `${frames} frames, ${crossings} crossings`);
        assert.deepEqual(cut, [], `${name}: the room is whole in every frame`);
        assert.equal(lost, 0, 'the runner is in every frame');
        assert.ok(fastest < width * 0.16, `at most ${fastest} px in 50 ms`);
        const calm = await film(page, true);
        assert.deepEqual([calm.cut, calm.lost], [[], 0]);
        assert.ok(calm.cuts <= calm.crossings + 2, `${calm.cuts} cuts for ${calm.crossings} crossings`);
      });
    }
  });
}

for (const [width, height] of [[360, 640], [375, 812], [568, 320], [1280, 800]]) {
  test(`names, damage and figures stay on the map and readable (${width}×${height})`, async () => {
    await onPage({ width, height, state: inArea(1, 'fight') }, async (page) => {
      const result = await page.evaluate(async () => {
        const { drawMap } = await import('/src/ui/mapCanvas.js');
        const { createFx, guardSpot, playEvents, trackRunner } = await import('/src/ui/mapFx.js');
        const { MAPS: maps } = await import('/src/data/maps.js');
        const state = JSON.parse(localStorage.getItem('preserver.v2'));
        const { run } = state;
        const { clientWidth, clientHeight } = document.querySelector('canvas.map');
        const canvas = Object.assign(document.createElement('canvas'), { width: clientWidth, height: clientHeight, ratio: 1 });
        const x = canvas.getContext('2d');
        const { strokeText, translate } = x;
        const sizes = {};
        x.translate = (...at) => { translate.apply(x, at); sizes.next = at.join(); };
        const { ellipse, rect } = x;
        const note = (kind) => { const { a, b } = x.getTransform(); sizes[kind] = Math.min(sizes[kind] ?? 99, Math.hypot(a, b)); };
        x.ellipse = (...args) => { note('people'); ellipse.apply(x, args); };
        x.rect = (...args) => { if (args[2] < 5) note('boxes'); rect.apply(x, args); };
        const out = [];
        let port;
        x.strokeText = (text, left, top) => {
          const half = x.measureText(text).width / 2;
          if (left - half < port[0] || left + half > port[2] || top < port[1] + 5 || top > port[3] - 5) out.push([text, left, top]);
          strokeText.call(x, text, left, top);
        };
        const real = performance.now;
        let count = 0;
        const [left, top, w, h] = maps[run.map].areas[1].rect;
        const group = run.groups.find(({ id }) => id === run.fight.group);
        for (const pos of [[left + 1, top + 1], [left + w - 1, top + 1], [left + 1, top + h - 1], [left + w - 1, top + h - 1]]) {
          run.pos = pos;
          Object.assign(group, { x: pos[0], y: pos[1], post: undefined });
          const fx = createFx({ reduced: true, clock: () => state.at });
          trackRunner(fx, state.at, pos);
          port = [0, 0, 9999, 9999];
          drawMap(canvas, state, fx);
          ({ port } = fx.frame);
          playEvents(fx, state, [
            { type: 'fight', group: group.id },
            { type: 'shot', from: 0, to: 'runner', hit: true, crit: true, dmg: 14 },
            { type: 'shot', from: 'runner', to: 0, hit: false, dmg: 0 },
            { type: 'identified', from: 1, id: 'shakes', n: 3, rarity: 2, kept: 3, left: 0, dropped: [] },
          ]);
          const start = real.call(performance);
          for (const later of [60, 400, 800, 1600]) {
            performance.now = () => start + later;
            count += fx.list.length;
            drawMap(canvas, state, fx);
          }
          performance.now = real;
        }
        return { out, count, sizes, spots: guardSpot(run, group, 0) };
      });
      assert.ok(result.count > 8);
      assert.deepEqual(result.out, []);
      assert.ok(result.sizes.people >= 5 && result.sizes.boxes >= 5, JSON.stringify(result.sizes));
    });
  });
}

atBothSizes('no name of an area covers a container, a guard or the exit', () => ({ state: inArea(0) }), async (page) => {
  const { covered, names } = await page.evaluate(async () => {
    const { drawMap } = await import('/src/ui/mapCanvas.js');
    const { createFx, trackRunner } = await import('/src/ui/mapFx.js');
    const { MAPS: maps } = await import('/src/data/maps.js');
    const state = JSON.parse(localStorage.getItem('preserver.v2'));
    const { run } = state;
    const { ground: [, , w, h], exit } = maps[run.map];
    const { clientWidth: width, clientHeight: height } = document.querySelector('canvas.map');
    const canvas = Object.assign(document.createElement('canvas'), { width, height, ratio: 1 });
    const x = canvas.getContext('2d');
    const { fillRect, translate } = x;
    let steps = [];
    x.fillRect = (...box) => { if (x.fillStyle === 'rgba(7, 9, 10, 0.78)') steps.push({ box }); fillRect.apply(x, box); };
    x.translate = (...at) => { steps.push({ at: at.join() }); translate.apply(x, at); };
    const things = [[...exit], ...run.containers.filter(({ room }) => !room).map((box) => [box.x, box.y])]; // inner rooms are not drawn yet
    const report = { covered: [], names: 0 };
    for (let px = 2; px < w; px += 10) {
      for (let py = 2; py < h; py += 9) {
        const fx = createFx({ reduced: true, clock: () => state.at });
        run.pos = [px, py];
        trackRunner(fx, state.at, run.pos);
        steps = [];
        drawMap(canvas, state, fx);
        const { camera: { x: cx, y: cy, scale }, frame: { port } } = fx;
        const [mx, my] = [(port[0] + port[2]) / 2, (port[1] + port[3]) / 2];
        steps.forEach(({ box }, i) => {
          if (!box) return;
          report.names += 1;
          for (const [tx, ty] of [...things, ...Object.values(fx.guards).map(({ spot }) => spot)]) {
            const [sx, sy] = [(tx - cx) * scale + mx, (ty - cy) * scale + my];
            const isUnder = sx > box[0] && sx < box[0] + box[2] && sy > box[1] && sy < box[1] + box[3];
            // Drawn after the name, it is on top of it.
            if (isUnder && !steps.slice(i).some(({ at }) => at === `${tx},${ty}`)) report.covered.push([px, py, tx, ty]);
          }
        });
      }
    }
    return report;
  });
  assert.ok(names > 20, `${names} names`);
  assert.deepEqual(covered, []);
});

test('the strip with the small map keeps to itself, whatever its shape', async () => {
  await onPage({ width: 375, height: 660, state: inArea(3) }, async (page) => {
    const { strips, out } = await page.evaluate(async () => {
      const { drawMap } = await import('/src/ui/mapCanvas.js');
      const { createFx, trackRunner } = await import('/src/ui/mapFx.js');
      const state = JSON.parse(localStorage.getItem('preserver.v2'));
      const result = { strips: 0, out: [] };
      for (let width = 300; width <= 700; width += 25) {
        for (let height = 130; height <= 560; height += 15) {
          const canvas = Object.assign(document.createElement('canvas'), { width, height, ratio: 1 });
          const x = canvas.getContext('2d');
          const marks = [];
          const { fillText, fillRect } = x;
          const at = (px, py) => { const { a, d, e, f } = x.getTransform(); return [px * a + e, py * d + f]; };
          x.fillText = (text, px, py) => { marks.push([text, ...at(px, py - 6), ...at(px + x.measureText(text).width, py + 6)]); fillText.call(x, text, px, py); };
          x.fillRect = (px, py, w, h) => { marks.push(['box', ...at(px, py), ...at(px + w, py + h)]); fillRect.call(x, px, py, w, h); };
          const fx = createFx({ reduced: true, clock: () => state.at });
          trackRunner(fx, state.at, state.run.pos);
          drawMap(canvas, state, fx);
          const { hud } = fx.frame;
          if (!hud) continue;
          result.strips += 1;
          // The strip is drawn last, from its own background on.
          const from = marks.findLastIndex(([, l, t, r, b]) => [l, t, r, b].every((n, i) => Math.abs(n - hud[i]) < 0.1));
          for (const [text, l, t, r, b] of marks.slice(from)) {
            if (l < hud[0] - 0.1 || t < hud[1] - 0.1 || r > hud[2] + 0.1 || b > hud[3] + 0.1) result.out.push([width, height, text, l, t, r, b].join());
          }
        }
      }
      return result;
    });
    assert.ok(strips > 50, `${strips} strips`);
    assert.deepEqual(out, []);
  });
});
