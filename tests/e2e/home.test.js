import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGear, makeGun } from '../../src/sim/equipment.js';
import { xpToNext } from '../../src/sim/xp.js';
import { newState } from '../../src/state/state.js';
import { atBothSizes, button, eventually, KEY, open, saved, seen, SIZES, tab } from './helpers.js';

const ELSEWHERE = 'Preserver is open in another tab. Tap to play here.';
const NOT_SAVING = "This browser isn't saving your progress.";
const UNREADABLE = "Your save couldn't be read, so we kept a copy and started a new game.";

/** A saved game that was last open just now. */
function game(change = () => {}) {
  const state = newState(1, Date.now());
  change(state);
  return state;
}

const row = (page, name) => page.getByRole('listitem').filter({ has: page.getByRole('button', { name }) });
const cash = (page) => page.getByTestId('cash').textContent();

atBothSizes('new game shows Go, the runner and the free kit', () => ({}), async (page, { height }) => {
  await seen(page.getByRole('img', { name: 'Your runner' }));
  const go = button(page, /^Go/);
  const box = await go.boundingBox();
  assert.ok(box.y >= 0 && box.y + box.height <= height, 'Go is on the first screen');
  assert.match(await go.textContent(), /Market blocks/);

  for (const text of ['Head', 'Chest', 'Stomach', 'Left arm', 'Right arm', 'Left leg', 'Right leg', '85/85', 'Food', 'Water']) {
    await seen(page.getByText(text, { exact: true }).first());
  }
  await seen(page.getByText('Level 1', { exact: true }));
  await seen(page.getByText('Skills coming later'));
  assert.equal(await cash(page), '$50');
  const pistol = button(page, /Sidearm.*Common Pistol/);
  assert.match(await pistol.textContent(), /Free kit/);
  for (const text of [/Pistol rounds ×36/, /Water bottle ×1/]) await seen(page.getByText(text).first());

  await go.click();
  await seen(page.getByText(/^(Walking to|Searching)/));
  assert.equal(await go.count(), 0);
});

atBothSizes('the free kit is offered with no gun that can be loaded, and can be taken', () => ({
  state: game((state) => { for (const slot of Object.keys(state.equipped)) state.equipped[slot] = null; }),
}), async (page) => {
  await seen(page.getByText('You have no gun equipped.').first());
  await button(page, 'Take the free kit').click();
  await seen(button(page, /Sidearm.*Common Pistol/));
  assert.equal(await button(page, 'Take the free kit').isVisible(), false);
});

atBothSizes('buy a bandage, pack it, save and refill the loadout', () => ({
  state: game((state) => {
    state.cash = 100;
    state.equipment.push(makeGun(state, state, 'smg', 0));
  }),
}), async (page) => {
  await tab(page, 'Shop');
  await button(page, /^Buy 1 Bandage/).click();
  assert.equal(await cash(page), '$95');

  await tab(page, 'Storage');
  await button(page, /^Common SMG/).click();
  await button(page, 'Equip').click();
  await tab(page, 'Runner');
  await button(page, 'Edit loadout').click();
  while (await button(page, 'Less Bandage').isEnabled()) await button(page, 'Less Bandage').click();
  await button(page, 'More Bandage').click();
  await button(page, 'Save loadout').click();
  await seen(page.getByText('Bandage ×1').first());
  const { loadout } = await saved(page);
  assert.equal(loadout.gear.primary.id, 'smg');
  assert.deepEqual(loadout.rig.filter(({ id }) => id === 'bandage'), [{ id: 'bandage', n: 1 }]);

  await button(page, /Primary.*Common SMG/).click();
  await button(page, 'Take off').click();
  await button(page, 'Refill').click();
  await seen(button(page, /Primary.*Common SMG/));
  assert.equal((await saved(page)).equipped.primary.id, 'smg');
});

atBothSizes('equip, unequip and sell a gun', () => ({
  state: game((state) => { state.equipment.push(makeGun(state, state, 'smg', 2), makeGun(state, state, 'arifle', 0)); }),
}), async (page) => {
  await tab(page, 'Storage');
  await button(page, /^Rare SMG/).click();
  await seen(page.getByText('10.8 a shot'));
  await button(page, 'Equip').click();
  assert.equal(await button(page, /^Rare SMG/).count(), 0);

  // The rifle is now compared with what is worn.
  await button(page, /^Common Assault rifle/).click();
  await seen(page.getByText(/Compared with Rare SMG/));

  await tab(page, 'Runner');
  await button(page, /Primary.*Rare SMG/).click();
  await button(page, 'Take off').click();
  await seen(button(page, /Primary.*Empty/));

  await tab(page, 'Storage');
  await button(page, /^Rare SMG/).click();
  await button(page, /^Sell for \$120/).click();
  assert.equal(await cash(page), '$50');
  await page.waitForTimeout(350); // a quicker second tap does not count
  await button(page, /^Tap again to sell/).click();
  assert.equal(await cash(page), '$170');
  assert.equal(await button(page, /^Rare SMG/).count(), 0);
});

atBothSizes('add and remove a keep rule for one item and for all materials', () => ({
  state: game((state) => { Object.assign(state.items, { scrapm: 4, coin: 1 }); }),
}), async (page) => {
  const keep = async () => (await saved(page)).orders.keep;
  await tab(page, 'Storage');
  await button(page, /^Silver dollar/).click();
  const one = button(page, 'Keep on runs');
  assert.equal(await one.getAttribute('aria-pressed'), 'false');
  await one.click();
  assert.equal(await one.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await keep(), { ids: ['coin'], types: [] });

  await tab(page, 'Runner');
  const materials = button(page, 'Materials');
  await materials.click();
  assert.equal(await materials.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await keep(), { ids: ['coin'], types: ['mat'] });
  await materials.click();
  await button(page, 'Stop keeping Silver dollar').click();
  assert.equal(await materials.getAttribute('aria-pressed'), 'false');
  assert.deepEqual(await keep(), { ids: [], types: [] });
});

atBothSizes('eat, treat, read and sell from storage', () => ({
  state: game((state) => {
    Object.assign(state.items, { beans: 2, splint: 1, poetry: 1 });
    state.body.food = 60;
    state.body.parts.legL.broken = true;
  }),
}), async (page) => {
  await tab(page, 'Storage');
  await button(page, /^Canned beans/).click();
  await button(page, 'Eat').click();
  await seen(row(page, /^Canned beans/).getByText('×1'));
  await button(page, /^Sell for \$1/).click();
  assert.equal(await cash(page), '$51');
  await button(page, /^Splint/).click();
  await button(page, 'Treat').click();
  await button(page, /^Banned poetry/).click();
  await button(page, 'Read').click();
  await seen(page.getByRole('status').getByText('+15 XP'));
  const { items, body, xp } = await saved(page);
  assert.deepEqual([items, xp], [{}, 15]);
  assert.ok(body.food >= 80 && !body.parts.legL.broken);
});

atBothSizes('a refused action says why', () => ({}), async (page, { height }) => {
  await tab(page, 'Shop');
  await button(page, /^Buy 1 Surgery kit/).click();
  const note = page.getByRole('status').getByText('You need $10 more.');
  await seen(note);
  const box = await note.boundingBox();
  assert.ok(box.y > height / 2 && box.y + box.height <= height, 'the note is near the bottom');
  await seen(page.getByRole('listitem').filter({ hasText: 'Railgun' }).getByText('Level 15').first());
});

atBothSizes('a run locks what the rules lock, with the reason', () => ({
  state: game((state) => {
    Object.assign(state.items, { beans: 1, poetry: 1 });
    state.equipment.push(makeGun(state, state, 'smg', 0));
    state.body.food = 10;
  }),
}), async (page) => {
  await button(page, /^Go/).click();
  await tab(page, 'Storage');
  await button(page, /^Canned beans/).click();
  await seen(page.getByText('You cannot change that during a run.').first());
  assert.ok(await button(page, 'Eat').isDisabled());
  assert.ok(await button(page, 'Keep on runs').isDisabled());
  assert.ok(await button(page, /^Sell for/).isEnabled());
  await button(page, /^Banned poetry/).click();
  assert.ok(await button(page, 'Read').isEnabled());
  await button(page, /^Common SMG/).click();
  assert.ok(await button(page, 'Equip').isDisabled());
});

atBothSizes('a tapped button still works while the screen updates', () => ({
  state: game((state) => { state.items.cell = 5; state.cells = [4]; }),
}), async (page) => {
  await tab(page, 'Storage');
  await button(page, /^Charge cell/).click();
  const all = button(page, /^Sell all 5/);
  await all.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await all.boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  // The last cell finishes charging under the finger, which changes this very button.
  await page.getByText(/^Sell all 6/).waitFor({ timeout: 8000 });
  await page.waitForTimeout(300);
  await page.mouse.up();
  await eventually(async () => await cash(page) === '$140', 'six cells sold');
  await page.waitForTimeout(300);
  assert.equal(await cash(page), '$140');
  assert.deepEqual((await saved(page)).items, {});
});

atBothSizes('scroll position stays put for 5 seconds of updates', () => ({
  state: game((state) => {
    for (const id of ['beans', 'rice', 'water', 'paper', 'oil', 'bust', 'radio', 'phone', 'scrapm', 'seeds', 'coin', 'vase']) state.items[id] = 3;
    state.cells = [1, 2, 3, 600];
    state.body.parts.chest.hp = 20;
  }),
}), async (page) => {
  for (const name of ['Storage', 'Runner']) {
    await tab(page, name);
    if (name === 'Runner') await button(page, 'Edit loadout').click(); // long enough to scroll on a desktop
    await page.evaluate(() => scrollTo(0, 240));
    // A cell that finishes charging adds a row above, so what must not move is what is in view.
    const top = () => page.evaluate(() => window.inView.getBoundingClientRect().top);
    await page.evaluate(() => {
      window.kept = [...document.querySelectorAll('main section:not([hidden]) li')];
      window.inView = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    });
    const before = await top();
    assert.ok(await page.evaluate(() => scrollY) > 0, `${name} scrolls`);
    await page.waitForTimeout(5000);
    assert.equal(await top(), before);
    assert.ok(await page.evaluate(() => window.kept.every((node) => node.isConnected)), `${name} kept its rows`);
  }
});

atBothSizes('second tab takes over; the first says so and stops saving', () => ({
  state: game((state) => { state.cash = 500; }),
}), async (first) => {
  await seen(button(first, /^Go/));
  await first.evaluate(() => {
    window.saves = 0;
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = function (...args) { window.saves += 1; return setItem.apply(this, args); };
  });
  const second = await first.context().newPage();
  await second.goto(first.url());
  await seen(first.getByText(ELSEWHERE));
  assert.equal(await first.evaluate(() => document.activeElement.textContent), ELSEWHERE);
  const before = await first.evaluate(() => window.saves);

  await tab(second, 'Shop');
  await button(second, /^Buy 1 Bandage/).click();
  await first.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide')));
  await first.waitForTimeout(5500);
  assert.equal(await first.evaluate(() => window.saves), before);
  assert.equal((await saved(second)).cash, 495);

  await button(first, ELSEWHERE).click();
  await seen(second.getByText(ELSEWHERE));
  assert.equal(await cash(first), '$495');
  assert.equal(await first.getByText(ELSEWHERE).isVisible(), false);
  await seen(button(first, /^Go/));
});

/** Makes every later save in this page fail, as when storage is full. */
function failSaves() {
  Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
}

/** Buys a bandage in one tab, lets a second one take over, and returns both. */
async function buyThenLeave(first) {
  await tab(first, 'Shop');
  await button(first, /^Buy 1 Bandage/).click();
  assert.equal(await cash(first), '$495');
  const second = await first.context().newPage();
  await second.goto(first.url());
  await seen(first.getByText(ELSEWHERE));
  assert.equal(await cash(second), '$500');
  return second;
}

atBothSizes('taking back over keeps play that could not be saved', () => ({
  state: game((state) => { state.cash = 500; }), init: failSaves,
}), async (first) => {
  await buyThenLeave(first);
  await button(first, ELSEWHERE).click();
  assert.equal(await cash(first), '$495');
});

atBothSizes('taking back over prefers a newer save to play that could not be saved', () => ({
  state: game((state) => { state.cash = 500; }),
}), async (first) => {
  await seen(button(first, /^Go/));
  await first.evaluate(failSaves);
  const second = await buyThenLeave(first);
  await tab(second, 'Shop');
  await button(second, /^Buy 3 Bandage/).click();
  await button(first, ELSEWHERE).click();
  assert.equal(await cash(first), '$485');
});

atBothSizes('a double-click does not confirm a sale', () => ({
  state: game((state) => { state.equipment.push(makeGun(state, state, 'smg', 3)); }),
}), async (page) => {
  await tab(page, 'Storage');
  await button(page, /^Epic SMG/).click();
  await button(page, /^Sell for/).dblclick();
  assert.equal(await cash(page), '$50');
  await page.waitForTimeout(350);
  await button(page, /^Tap again to sell/).click();
  assert.equal(await cash(page), '$290');
});

atBothSizes('without BroadcastChannel the game still works', () => ({ init: () => { delete window.BroadcastChannel; } }), async (page) => {
  await tab(page, 'Shop');
  await button(page, /^Buy 1 Bandage/).click();
  assert.equal((await saved(page)).cash, 45);
});

atBothSizes('?speed=N speeds up time on this machine', () => ({ state: game(), query: '?speed=60' }), async (page) => {
  await button(page, /^Go/).click();
  await seen(page.getByText(/^[1-9]:\d\d$/)); // a minute or more, within seconds
});

atBothSizes('an unreadable save is kept and the player is told', () => ({ state: '{broken' }), async (page) => {
  await seen(page.getByText(UNREADABLE));
  assert.equal(await page.evaluate((key) => localStorage.getItem(`${key}.bad`), KEY), '{broken');
  await seen(button(page, /^Go/));
});

atBothSizes('a browser that blocks storage plays on, and says so once', () => ({
  init: () => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } }); },
}), async (page) => {
  await seen(page.getByText(NOT_SAVING));
  await button(page, 'Dismiss').click();
  await tab(page, 'Shop');
  await button(page, /^Buy 1 Bandage/).click();
  assert.equal(await cash(page), '$45');
  await page.waitForTimeout(5500);
  assert.equal(await page.getByText(NOT_SAVING).count(), 0);
});

/** A little of everything, to see that it all fits. */
function crowded(state) {
  state.xp = [1, 2, 3, 4, 5, 6, 7].reduce((sum, level) => sum + xpToNext(level), 0);
  state.cash = 123456;
  for (const id of ['paper', 'encyc', 'whisky', 'm_light_x', 'r_light', 'bandage', 'gpu', 'seeds']) state.items[id] = 999;
  state.equipped.primary = makeGun(state, state, 'ashotgun', 3);
  state.equipped.armor = makeGear(state, state, 'armor3', 3);
  state.equipment.push(makeGun(state, state, 'hsmg', 3), makeGear(state, state, 'backpack3', 3));
  state.body.parts.armL.broken = true;
  Object.assign(state.body.parts.legR, { hp: 0, zero: true });
  state.againOff = 'Run again is off. Short of extended light magazine ×2, light rounds ×120 and tourniquet ×1.';
}

for (const width of [320, 768, 1000, 1024, ...SIZES.map((size) => size.width)]) {
  test(`no sideways scrolling and no console errors (${width} wide)`, async () => {
    const { page, close, problems } = await open({ width, height: 800, state: game(crowded) });
    const check = async (where) => {
      const { wide, small } = await page.evaluate(() => ({
        wide: document.documentElement.scrollWidth - innerWidth,
        small: [...document.querySelectorAll('button, input')].filter((node) => {
          const { width: w, height: h } = node.getBoundingClientRect();
          return w && (w < 43.9 || h < 43.9);
        }).map((node) => node.textContent || node.type),
      }));
      assert.ok(wide <= 0, `${where} is ${wide} px too wide`);
      assert.deepEqual(small, [], `${where} has buttons that are too small`);
    };
    try {
      await check('Runner');
      await button(page, /Primary.*Epic Auto shotgun/).click();
      await button(page, 'Edit loadout').click();
      await check('Runner, opened');
      await tab(page, 'Storage');
      await button(page, /^Epic Heavy SMG/).click();
      await check('Storage');
      await tab(page, 'Shop');
      await button(page, /^Common LMG/).click();
      await check('Shop');
      assert.deepEqual(problems, []);
    } finally {
      await close();
    }
  });
}

/** A runner with three wounds to treat and a saved loadout they cannot fill. */
function hurtAndShort(state) {
  crowded(state);
  state.body.parts.legL.broken = true;
  state.loadout = { gear: {}, rig: [{ id: 'surgery', n: 3 }, { id: 'r_heavy', n: 30 }], pack: [{ id: 'canteen', n: 3 }] };
}

const NOTE_SIZES = [[375, 812], [768, 1024], [999, 1500], [1000, 700], [1024, 768], [1280, 720], [1920, 1080]];
for (const [width, height] of NOTE_SIZES) {
  test(`a note covers neither Go nor the tabs (${width}×${height})`, async () => {
    const { page, close, problems } = await open({ width, height, state: game(hurtAndShort) });
    try {
      assert.equal(await page.locator('.wound-list > li').count(), 3);
      await button(page, 'Refill').click();
      const note = page.locator('#note p');
      await seen(note);
      for (const scroll of [0, 1e6]) {
        await page.evaluate((y) => scrollTo(0, y), scroll);
        const a = await note.boundingBox();
        assert.ok(a.y >= 0 && a.x >= 0 && a.x + a.width <= width && a.y + a.height <= height, 'the note is on the screen');
        for (const other of [button(page, /^Go/), page.getByRole('navigation')]) {
          const b = await other.boundingBox();
          const apart = a.x >= b.x + b.width || b.x >= a.x + a.width || a.y >= b.y + b.height || b.y >= a.y + a.height;
          assert.ok(apart, `note ${JSON.stringify(a)} covers ${JSON.stringify(b)}`);
        }
      }
      assert.deepEqual(problems, []);
    } finally {
      await close();
    }
  });
}

/** What has the focus, and whether any of it can be seen. Null when nothing has. */
const focused = (page) => page.evaluate(() => {
  const node = document.activeElement;
  if (node === document.body) return null;
  const { left, top, width, height } = node.getBoundingClientRect();
  const shares = [0.1, 0.3, 0.5, 0.7, 0.9];
  const visible = shares.some((x) => shares.some((y) => node.contains(document.elementFromPoint(left + width * x, top + height * y))));
  return { name: node.getAttribute('aria-label') ?? node.textContent ?? node.type, visible };
});

atBothSizes('tabbing never leaves the focus behind a bar', () => ({
  state: game((state) => {
    hurtAndShort(state);
    for (const id of ['beans', 'rice', 'oil', 'bust', 'radio', 'phone', 'scrapm', 'coin', 'vase', 'cloth']) state.items[id] = 3;
  }),
}), async (page) => {
  for (const name of ['Runner', 'Storage', 'Shop']) {
    for (const key of ['Tab', 'Shift+Tab']) {
      await tab(page, name);
      await page.evaluate((toEnd) => {
        document.activeElement.blur();
        getSelection().removeAllRanges();
        scrollTo(0, toEnd ? 1e6 : 0);
      }, key !== 'Tab');
      const hidden = [];
      const names = new Set();
      for (let i = 0; i < 150; i++) {
        await page.keyboard.press(key);
        const at = await focused(page);
        if (!at && names.size > 15) break; // past the end; before that it only wrapped round from the tabs
        if (!at) continue;
        names.add(at.name);
        if (!at.visible) hidden.push(at.name);
      }
      assert.ok(names.size > 15, `${name} has only ${names.size} controls`);
      assert.deepEqual(hidden, [], `${name}, ${key}`);
    }
  }
});

atBothSizes('a filter chip scrolls into view when the keyboard gets to it', () => ({
  state: game((state) => {
    for (const id of ['beans', 'r_light', 'bandage', 'paper', 'oil', 'radio', 'phone', 'scrapm', 'seeds']) state.items[id] = 3;
    state.equipment.push(makeGun(state, state, 'smg', 0));
  }),
}), async (page, { width }) => {
  await tab(page, 'Storage');
  const chips = page.locator('#storage .filter');
  const count = await chips.count();
  assert.ok(count >= 11);
  const inView = (at) => chips.nth(at).evaluate((node) => {
    const chip = node.getBoundingClientRect();
    const list = node.parentElement.getBoundingClientRect();
    return chip.left >= Math.max(0, list.left) && chip.right <= Math.min(innerWidth, list.right);
  });
  if (width < 600) assert.equal(await inView(count - 1), false);
  await chips.first().focus();
  for (let i = 1; i < count; i++) {
    await page.keyboard.press('Tab');
    assert.ok(await chips.nth(i).evaluate((node) => node === document.activeElement));
    assert.ok(await inView(i), `chip ${i} going on`);
  }
  for (let i = count - 2; i >= 0; i--) {
    await page.keyboard.press('Shift+Tab');
    assert.ok(await inView(i), `chip ${i} going back`);
  }
});

atBothSizes('the header leaves room for the safe area at the top', () => ({}), async (page) => {
  const title = page.getByRole('heading', { name: 'Preserver' });
  const before = await title.boundingBox();
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 40 } });
  await eventually(async () => Math.abs((await title.boundingBox()).y - before.y - 40) < 1, 'the title is 40 px lower', 20);
});
