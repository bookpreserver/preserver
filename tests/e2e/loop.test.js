// The whole game from a new save, played through its own buttons with a real clock, only faster.
// A run is settled by its seed, so the same rules played here say beforehand what the page must show.

import assert from 'node:assert/strict';
import { checkGo, itemSellPrice, go, setAgain } from '../../src/sim/home.js';
import { deathText } from '../../src/sim/nowText.js';
import { stepRun } from '../../src/sim/run.js';
import { advance } from '../../src/state/clock.js';
import { newState } from '../../src/state/state.js';
import { ITEMS } from '../../src/data/items.js';
import { game } from './games.js';
import {
  atBothSizes, button, eventually, KEY, runScreen, saved, seen, snapshot, summary, tab,
} from './helpers.js';

const LONG = 40000; // ms, for what takes a whole run or more at high speed

/** How the first run of a new game goes: its last summary, the state after it, and the types of what happened. */
function firstRun(seed) {
  const state = newState(seed, 0);
  assert.ok(go(state, 'blocks').ok);
  const events = new Set();
  while (state.run) for (const { type } of stepRun(state)) events.add(type);
  return { seed, state, last: state.last, events };
}

/** The first seed of a new game that `check` accepts. */
function findSeed(check) {
  for (let seed = 1; seed < 3000; seed++) if (check(seed)) return seed;
  throw new Error('no such game');
}

const FOOD = 'beans'; // to sell

// A new game whose first run opens, fights, reloads in a fight, gets out fit for another, and pays for an SMG.
const GOOD = firstRun(findSeed((seed) => {
  const { last, events, state } = firstRun(seed);
  return last.out && ['opened', 'fight', 'reload'].every((type) => events.has(type)) && state.cash >= 80 && state.items[FOOD] > 1
    && !checkGo(state, 'blocks').turnsBack;
}));

// And one whose first run ends in a death that something would have helped against.
const BAD = firstRun(findSeed((seed) => firstRun(seed).last.death?.hint));

/** Plays a copy of the run on the page up to the same moment, which must then be the same run. */
function assertSameRun(start, now) {
  const copy = structuredClone(start);
  while (copy.run && copy.run.t < now.run.t - 0.01) stepRun(copy);
  assert.deepEqual(now.run, copy.run);
}

atBothSizes('go, search, identify, extract, sell, go again', () => ({
  state: game(() => {}, GOOD.seed), query: '?speed=30',
}), async (page) => {
  const lines = new Set();
  const identified = new Set(); // what an item in a container turned out to be, on the element that was unknown before
  await page.exposeFunction('sawLine', (line) => lines.add(line));
  await page.exposeFunction('sawItem', (name) => identified.add(name));
  await page.evaluate(() => {
    const now = document.querySelector('[data-testid=now]');
    new MutationObserver(() => window.sawLine(now.textContent)).observe(now, { childList: true, characterData: true, subtree: true });
    new MutationObserver((changes) => {
      for (const { target, oldValue } of changes) if (oldValue?.startsWith('Not identified yet')) window.sawItem(target.getAttribute('aria-label'));
    }).observe(document.querySelector('.box .grid'), { attributeFilter: ['aria-label'], attributeOldValue: true, subtree: true });
  });
  await button(page, /^Go/).click();
  await seen(runScreen(page));

  // From here to the summary, nothing is touched.
  await seen(page.getByRole('heading', { name: 'Back safe' }), LONG);
  assert.deepEqual((await saved(page)).last, GOOD.last, 'the run that loots, fights, reloads and gets out');
  for (const start of ['Walking to', 'Searching', 'Fighting', 'Heading out']) {
    assert.ok([...lines].some((line) => line.startsWith(start)), `never saw "${start}" among ${[...lines].join(', ')}`);
  }
  assert.ok(identified.size > 0 && [...identified].every((name) => /, (Common|Uncommon|Rare|Epic)|^(Common|Uncommon|Rare|Epic) /.test(name)), `identified: ${[...identified].join(' | ')}`);
  await summary(page).getByRole('button', { name: 'Back home' }).click();

  await tab(page, 'Storage');
  const { cash, items } = GOOD.state;
  const price = itemSellPrice(FOOD, items[FOOD]);
  await button(page, new RegExp(`^${ITEMS[FOOD].name}`)).click();
  await button(page, `Sell all ${items[FOOD]} for $${price}`).click();
  const sold = await saved(page);
  assert.deepEqual([sold.cash, sold.items[FOOD]], [cash + price, undefined]);

  await tab(page, 'Shop');
  await button(page, 'Buy 1 Common SMG for $80').click();
  assert.equal((await saved(page)).cash, cash + price - 80);

  await tab(page, 'Storage');
  await button(page, /^Common SMG/).click();
  await button(page, 'Equip').click();
  await tab(page, 'Runner');
  await seen(button(page, /Primary.*Common SMG/));

  await button(page, /^Go/).click();
  await seen(runScreen(page).getByText('Common SMG', { exact: true }));
  await eventually(async () => (await snapshot(page)).run?.t > 1, 'the second run is under way');
});

atBothSizes('die, read why, take the kit, go again', () => ({
  state: game(() => {}, BAD.seed), query: '?speed=60',
}), async (page) => {
  await button(page, /^Go/).click();
  await seen(page.getByRole('heading', { name: 'Your runner died' }), LONG);
  const { death } = BAD.last;
  await seen(summary(page).getByText(deathText(death), { exact: true }));
  await seen(summary(page).getByText(death.hint, { exact: true }));
  const dead = await saved(page);
  assert.deepEqual(dead.last, BAD.last);
  assert.ok(Object.values(dead.equipped).every((inst) => inst === null));

  await summary(page).getByRole('button', { name: 'Take the free kit' }).click();
  await seen(button(page, /Sidearm.*Common Pistol/));
  await button(page, /^Go/).click();
  await seen(runScreen(page));
  await eventually(async () => (await snapshot(page)).run?.t > 1, 'the next run is under way');
});

atBothSizes('double tapping Go starts one run', () => ({
  state: game(() => {}, GOOD.seed),
}), async (page, { width }) => {
  const start = await saved(page);
  assert.ok(go(start, 'blocks').ok);
  const { x, y, width: wide, height } = await button(page, /^Go/).boundingBox();
  const middle = [x + wide / 2, y + height / 2];
  if (width < 600) {
    await page.touchscreen.tap(...middle);
    await page.touchscreen.tap(...middle);
  } else {
    await page.mouse.dblclick(...middle);
  }
  await seen(runScreen(page));
  const now = await snapshot(page);
  assert.equal(now.rng, start.rng, 'the game set off once');
  assertSameRun(start, now);
  assert.equal(now.again, false, 'the second tap hit nothing else');
});

atBothSizes('close mid-run and reopen: same place, and it finishes', () => ({
  state: game(() => {}, GOOD.seed), query: '?speed=20',
}), async (page) => {
  const context = page.context();
  const [url] = page.url().split('?');
  await button(page, /^Go/).click();
  await eventually(async () => (await runScreen(page).getByRole('group', { name: 'Latest find' }).locator('.hero').count()) > 0, 'something is found', 400);
  // The first find can be what guards dropped.
  await eventually(async () => (await snapshot(page)).run.containers.some(({ open }) => open), 'a container is opened', 400);
  await Promise.all([page.waitForEvent('close'), page.close({ runBeforeUnload: true })]);

  // An hour goes by with the game closed.
  const outside = await context.newPage();
  await outside.goto(`${url}css/tokens.css`);
  const closed = await saved(outside);
  assert.ok(closed.run.t > 0 && closed.run.containers.some(({ open }) => open));
  await outside.evaluate(([key, text]) => localStorage.setItem(key, text), [KEY, JSON.stringify({ ...closed, at: Date.now() - 3600_000 })]);

  const reopened = await context.newPage();
  await reopened.goto(url);
  await seen(runScreen(reopened));
  const now = await snapshot(reopened);
  assert.ok(now.run.t - closed.run.t < 5, `${now.run.t - closed.run.t} s went by`);
  assertSameRun(closed, now);

  await reopened.goto(`${url}?speed=60`);
  await seen(reopened.getByRole('heading', { name: 'Back safe' }), LONG);
  assert.deepEqual((await saved(reopened)).last, GOOD.last, 'the same as if it had never been closed');
});

/** Whether three runs in a row get out, whenever in the second between two tries run again is waiting. */
function getsOutThrice(seed) {
  return Array.from({ length: 10 }, (_, n) => n * 100).every((at) => {
    const state = newState(seed, at);
    setAgain(state, true);
    go(state, 'blocks');
    while (state.again && state.streak < 3) advance(state, state.at + 100, true);
    return state.streak === 3;
  });
}

atBothSizes('Run again plays three runs unattended', () => ({
  state: game(() => {}, findSeed(getsOutThrice)), query: '?speed=240',
}), async (page) => {
  await button(page, /^Run again/).click();
  await button(page, /^Go/).click();
  // Nothing is touched from here on.
  await eventually(async () => (await saved(page)).streak >= 3, 'three runs got out', LONG / 50);
  const { again, last } = await saved(page);
  assert.deepEqual([again, last.out], [true, true]);
});
