// A runner who would turn straight back: what the Runner tab says before Go, and how to put it right there.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGun } from '../../src/sim/equipment.js';
import { buy, checkGo, go, treatAtHome } from '../../src/sim/home.js';
import { stepRun } from '../../src/sim/run.js';
import { newState } from '../../src/state/state.js';
import { game } from './games.js';
import { button, eventually, open, runScreen, saved, seen, SIZES, snapshot, summary } from './helpers.js';

const ALL_SIZES = [...SIZES, { width: 360, height: 640 }];
const LONG = 40000; // ms, for a whole run at high speed

function atAllSizes(name, options, body) {
  for (const size of ALL_SIZES) {
    test(`${name} (${size.width}×${size.height})`, async () => {
      const { page, close, problems } = await open({ ...size, ...options() });
      try {
        await body(page, size);
        assert.deepEqual(problems, []);
      } finally {
        await close();
      }
    });
  }
}

const HURT = "Too hurt: they'll turn straight back. Use a medkit or rest.";

/** An own SMG instead of the kit, with nothing else. */
function armed(state, rounds = 18) {
  for (const slot of Object.keys(state.equipped)) state.equipped[slot] = null;
  state.equipped.primary = makeGun(state, state, 'smg', 0);
  state.equipped.primary.loaded.rounds = rounds;
}

const WARNINGS = {
  hurt: [HURT, (state) => { state.body.parts.chest.hp = 18; }],
  ammo: ["Too few rounds: they'll turn straight back. Buy more.", (state) => armed(state, 15)],
  kit: ["Too few rounds: they'll turn straight back. Take the free kit.", (state) => { armed(state, 15); state.cash = 0; }],
  water: ["No water: they'll turn straight back. Drink first or pack some.", (state) => { armed(state); state.body.water = 10; }],
  food: ["No food: they'll turn straight back. Eat first or pack some.", (state) => { armed(state); state.body.food = 10; }],
  both: ["No food or water: they'll turn straight back. Eat and drink first.", (state) => { armed(state); Object.assign(state.body, { food: 5, water: 5 }); }],
};

/** Whether all of an element can be seen, with nothing over it. */
const isInSight = (locator) => locator.evaluate((node) => {
  const { left, top, right, bottom } = node.getBoundingClientRect();
  if (top < 0 || left < 0 || right > innerWidth || bottom > innerHeight) return false;
  return [[left + 2, top + 2], [right - 2, bottom - 2], [(left + right) / 2, (top + bottom) / 2]]
    .every(([x, y]) => document.elementFromPoint(x, y)?.closest('.dock') === node.closest('.dock'));
});

for (const [name, [text, change]] of Object.entries(WARNINGS)) {
  atAllSizes(`the ${name} warning is beside Go without scrolling, and said once`, () => ({ state: game(change) }), async (page) => {
    const warning = page.locator('.dock').getByText(text, { exact: true });
    await seen(warning);
    const goButton = button(page, /^Go/);
    assert.ok(await isInSight(warning), 'the warning is in sight');
    assert.ok(await isInSight(goButton), 'Go is in sight');
    assert.equal(await page.getByText('straight back').filter({ visible: true }).count(), 1);
    assert.ok(await goButton.evaluate((node) => node.classList.contains('risky') && !node.classList.contains('blocked')));
    assert.equal(await goButton.evaluate((node) => document.getElementById(node.getAttribute('aria-describedby'))?.textContent), text);
    // The bar hides nothing for good.
    await page.evaluate(() => scrollTo(0, 1e6));
    const [last, dock] = await page.evaluate(() => ['.orders', '.dock'].map((selector) => {
      const { left, right, top, bottom } = document.querySelector(selector).getBoundingClientRect();
      return { left, right, top, bottom };
    }));
    assert.ok(last.bottom <= dock.top + 1 || last.left >= dock.right, 'the end of the page is clear of the bar');

    await goButton.click();
    await seen(page.getByRole('status').getByText(text));
  });
}

atAllSizes('a runner who is fine has a plain Go and no warning', () => ({ state: game() }), async (page) => {
  await seen(button(page, /^Go/));
  assert.equal(await page.locator('.dock .warning').isVisible(), false);
  assert.ok(await button(page, /^Go/).evaluate((node) => !node.classList.contains('risky') && !node.hasAttribute('aria-describedby')));
});

for (const atEnd of [false, true]) {
  atAllSizes(`Go stays put under a press while the warning goes away${atEnd ? ', at the end of the page' : ''}`, () => ({
    // Healed past the setting within a few seconds.
    state: game((state) => { state.body.parts.chest.hp = 85 * 0.342; }),
  }), async (page) => {
    if (atEnd) await page.evaluate(() => scrollTo(0, 1e6));
    const warning = page.locator('.dock .warning');
    await seen(warning);
    assert.ok(await page.getByText('Lost health').isVisible());
    const goButton = button(page, /^Go/);
    const before = await goButton.boundingBox();
    await page.mouse.move(before.x + 20, before.y + 3);
    await page.mouse.down();
    await warning.waitFor({ state: 'hidden', timeout: 10000 });
    const after = await goButton.boundingBox();
    for (const key of Object.keys(before)) assert.ok(Math.abs(after[key] - before[key]) < 0.5, `${key}: ${before[key]}, then ${after[key]}`);
    await page.mouse.up();
    await seen(runScreen(page));
  });
}

/** A new game whose runner gets home too hurt to go on, but with cash for a medkit that lets the next run last. */
function hurtReturn() {
  for (let seed = 1; seed < 500; seed++) {
    const state = newState(seed, 0);
    go(state, 'blocks');
    while (state.run) stepRun(state);
    if (!state.last.out || checkGo(state, 'blocks').turnsBack !== 'hurt') continue;
    if (state.body.parts.chest.hp > 85 * 0.25) continue; // or rest heals them past the setting while the page is fast
    if (!buy(state, 'medkit', 1).ok) continue;
    treatAtHome(state);
    if (state.items.medkit || checkGo(state, 'blocks').turnsBack) continue;
    return { seed, last: { ...state.last } };
  }
  throw new Error('no such game');
}

const FIRST = hurtReturn();

atAllSizes('first hour: home hurt, warned, healed from the Runner tab, and out for a real run', () => ({
  state: game(() => {}, FIRST.seed), query: '?speed=60',
}), async (page) => {
  await button(page, /^Go/).click();
  await seen(page.getByRole('heading', { name: 'Back safe' }), LONG);
  await page.goto(page.url().split('?')[0]); // back to normal speed, so that rest heals next to nothing
  await summary(page).getByRole('button', { name: 'Back home' }).click();
  assert.deepEqual((await saved(page)).last, FIRST.last);

  const warning = page.locator('.dock').getByText(HURT);
  await seen(warning);
  assert.ok(await isInSight(warning));
  const { cash } = await saved(page);
  await button(page, 'Buy medkit for $20').click();
  assert.equal((await saved(page)).cash, cash - 20);
  await warning.waitFor({ state: 'hidden' }); // the runner uses it by themselves
  await seen(page.getByText('Used for healing: medkit.'));

  await button(page, /^Go/).click();
  await seen(runScreen(page));
  await page.goto(`${page.url()}?speed=20`);
  await eventually(async () => {
    const { run } = await snapshot(page);
    assert.ok(run, 'the run is still going');
    return run.containers.some(({ open: isOpen }) => isOpen) || run.groups.some(({ done }) => done);
  }, 'the runner gets somewhere', 400);
});

atAllSizes('thirst and hunger can be put right from the Runner tab', () => ({
  state: game((state) => {
    armed(state);
    Object.assign(state.body, { food: 5, water: 5 });
    state.items.beans = 1;
    state.loadout = { gear: {}, rig: [], pack: [] };
  }),
}), async (page) => {
  await button(page, 'Eat canned beans (1)').click();
  await button(page, 'Buy water bottle for $4').click();
  await button(page, 'Drink water bottle (1)').click();
  await page.locator('.dock .warning').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('.wound-list li').count(), 0);
  const { items, cash } = await saved(page);
  assert.deepEqual([items, cash], [{}, 46]);
});

atAllSizes('with too few rounds and no cash the free kit is offered as well as Go', () => ({ state: game(WARNINGS.kit[1]) }), async (page) => {
  const kit = button(page, 'Take the free kit');
  assert.ok(await isInSight(kit) && await isInSight(button(page, /^Go/)));
  await kit.click();
  await seen(button(page, /Sidearm.*Common Pistol/));
  assert.equal(await kit.isVisible(), false);
  assert.equal(await page.locator('.dock .warning').isVisible(), false);
  const { equipment } = await saved(page);
  assert.deepEqual(equipment.map(({ id, loaded }) => [id, loaded.rounds]), [['smg', 15]]);
});
