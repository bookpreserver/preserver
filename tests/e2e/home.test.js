import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import B, { PARTS } from '../../src/data/balance.js';
import { ITEMS } from '../../src/data/items.js';
import { regenOf } from '../../src/sim/body.js';
import { glance, outfitText } from '../../src/sim/describe.js';
import { gridInside, makeGear, makeGun } from '../../src/sim/equipment.js';
import { placedShape } from '../../src/sim/grid.js';
import { checkGo } from '../../src/sim/home.js';
import { loadAll } from '../../src/sim/loading.js';
import { xpToNext } from '../../src/sim/xp.js';
import { load } from '../../src/state/save.js';
import { newState } from '../../src/state/state.js';
import { running } from './games.js';
import { atBothSizes, button, eventually, holdableTime, KEY, open, runScreen, saved, seen, SIZES, snapshot, summary, tab } from './helpers.js';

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
/** An item in the rig or backpack of the loadout. */
const inBag = (page, bag, name) => page.getByRole('group', { name: bag, exact: true }).getByRole('button', { name });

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
  assert.equal(await cash(page), '$50');
  const pistol = button(page, /Sidearm.*Common Pistol/);
  assert.match(await pistol.textContent(), /Free kit/);
  await seen(inBag(page, 'Rig', /^Pistol rounds ×36, Common/));
  await seen(inBag(page, 'Backpack', /^Water bottle, Common/));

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

atBothSizes('a hurt runner uses the meds in storage by themselves, and the tab says which', () => ({
  state: game((state) => {
    state.again = false;
    Object.assign(state.items, { medkit: 1, splint: 1 });
    state.body.parts.chest.hp = 10;
    state.body.parts.armL.broken = true;
  }),
}), async (page) => {
  await seen(page.getByText('Used for healing: medkit and splint.'));
  const { items, body } = await snapshot(page);
  assert.deepEqual([items, body.parts.armL.broken], [{}, false]);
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
  await seen(inBag(page, 'Rig', /^Bandage, Common/));
  const { loadout } = await saved(page);
  assert.equal(loadout.gear.primary.id, 'smg');
  assert.deepEqual(loadout.rig.filter(({ id }) => id === 'bandage'), [{ id: 'bandage', n: 1 }]);

  await button(page, /Primary.*Common SMG/).click();
  await button(page, 'Take off').click();
  await button(page, 'Refill').click();
  await seen(button(page, /Primary.*Common SMG/));
  assert.equal((await saved(page)).equipped.primary.id, 'smg');
});

// --- The loadout as grids ---

const PHONES = [[320, 640], [360, 640], [375, 812]];

/** Gives gear in the page these squares, since what it has in the data can change. */
const setSizes = (page, sizes) => page.evaluate(async (wanted) => {
  const { GEAR } = await import('/src/data/gear.js');
  for (const [id, grid] of Object.entries(wanted)) GEAR[id][id.startsWith('rig') ? 'rigGrid' : 'packGrid'] = grid;
}, sizes);

/** Where everything in a grid of the loadout is, in squares, and how large a square is in px. */
const layout = (page, bag) => page.getByRole('group', { name: bag, exact: true }).evaluate((node) => {
  const box = node.getBoundingClientRect();
  const square = box.height / Number(node.style.getPropertyValue('--h'));
  const items = [...node.querySelectorAll('.grid-items > li')].map((item) => {
    const at = item.getBoundingClientRect();
    return [at.left - box.left, at.top - box.top, at.width, at.height].map((px) => Math.round((px / square) * 10) / 10);
  });
  return { square, wide: box.width / square, high: box.height / square, left: box.left, right: box.right, items };
});
const byPlace = (a, b) => a[1] - b[1] || a[0] - b[0];
const settled = (page) => page.waitForFunction(() => !document.querySelector('.loadout').getAnimations({ subtree: true }).length);

async function loadoutPage({ width, height, sizes = {}, ...options }, body) {
  const { page, close, problems } = await open({ width, height, ...options });
  try {
    await setSizes(page, sizes);
    await body(page);
    assert.deepEqual(problems, []);
  } finally {
    await close();
  }
}

/** A runner with an own rifle, wearing these, with things for the rig and backpack at home and `loadout` saved. */
const owner = (wears = {}, loadout = null) => (state) => {
  for (const slot of Object.keys(state.equipped)) state.equipped[slot] = null;
  state.equipped.primary = makeGun(state, state, 'arifle', 1);
  for (const [slot, id] of Object.entries(wears)) state.equipped[slot] = makeGear(state, state, id, 0);
  Object.assign(state.items, {
    m_light: 3, r_light: 45, m_pistol: 2, r_pistol: 60, bandage: 9, medkit: 9, tourniquet: 2, splint: 2, water: 9, beans: 9, rice: 4,
  });
  if (loadout) state.loadout = { gear: {}, rig: [], pack: [], ...loadout };
};

atBothSizes('the loadout shows the rig and backpack as grids and refuses what does not fit', () => ({
  state: game(owner({}, { rig: [{ id: 'medkit', n: 1 }, { id: 'm_light', n: 1 }], pack: [{ id: 'water', n: 3 }, { id: 'rice', n: 1 }] })),
}), async (page) => {
  const { supplies } = checkGo(await saved(page), 'blocks');
  for (const [bag, stacks] of [['Rig', supplies.rig], ['Backpack', supplies.pack]]) {
    const { items } = await layout(page, bag);
    assert.ok(items.length > 1);
    assert.deepEqual(items.sort(byPlace), stacks.map((stack) => [stack.x, stack.y, ...placedShape(stack)]).sort(byPlace), `${bag}, as the rules place it`);
  }

  await button(page, 'Edit loadout').click();
  const before = (await layout(page, 'Rig')).items.length;
  await button(page, 'More Bandage').click();
  await seen(inBag(page, 'Rig', /^Bandage, Common/));
  await settled(page);
  assert.equal((await layout(page, 'Rig')).items.length, before + 1, 'the grid follows at once');

  for (const [bag, name] of [['Rig', 'Medkit'], ['Backpack', 'Rice sack']]) {
    const more = button(page, `More ${name}`);
    for (let n = 0; n < 40 && await more.isEnabled(); n++) await more.click();
    assert.equal(await more.isEnabled(), false);
    const amount = () => page.getByRole('listitem').filter({ has: more }).locator('output').textContent();
    const [had, { items }] = [await amount(), await layout(page, bag)];
    await more.click({ force: true }); // it says why, instead of doing nothing
    await seen(page.getByRole('status').getByText(`No room in the ${bag.toLowerCase()}`));
    assert.deepEqual([await amount(), (await layout(page, bag)).items.length], [had, items.length]);
  }
  await button(page, 'Save loadout').click();
  await seen(button(page, 'Edit loadout'));
});

atBothSizes('magazines in the loadout show how full they will be, and a tapped item is named', () => ({
  state: game((state) => {
    owner({ rig: 'rig2' }, { rig: [{ id: 'm_light', n: 3 }, { id: 'bandage', n: 2 }] })(state);
    loadAll(state);
  }),
}), async (page, { width }) => {
  // The rifle is full, so 45 rounds fill one magazine and half of the next.
  const shares = () => page.getByRole('group', { name: 'Rig', exact: true }).locator('.mag i').evaluateAll((nodes) => (
    nodes.map((node) => Math.round((node.getBoundingClientRect().height / node.parentElement.clientHeight) * 10) / 10)));
  const line = () => page.locator('.loadout .picked').filter({ visible: true }).first();
  const tap = (locator) => (width < 500 ? locator.tap() : locator.click());
  for (const isEditing of [false, true]) {
    if (isEditing) await button(page, 'Edit loadout').click();
    assert.deepEqual(await shares(), [1, 0.5, 0]);
    await seen(line());
    assert.match(await line().textContent(), /^Tap an item/);
    const height = () => page.evaluate(() => document.documentElement.scrollHeight);
    const before = await height();
    await tap(inBag(page, 'Rig', /^Light magazine/));
    assert.equal(await line().textContent(), 'Light magazine ×3, Common, 45 of 90 rounds, 1×2');
    await page.waitForTimeout(250); // the screen has been drawn again since
    assert.equal(await line().textContent(), 'Light magazine ×3, Common, 45 of 90 rounds, 1×2');
    await tap(inBag(page, 'Rig', /^Bandage/));
    assert.equal(await line().textContent(), 'Bandage ×2, Common, 1×1');
    assert.equal(await height(), before);
    await tap(inBag(page, 'Rig', /^Bandage/));
    assert.match(await line().textContent(), /^Tap an item/);
  }
});

atBothSizes('with a smaller rig on, what does not come along is listed', () => ({
  state: game((state) => {
    owner({ rig: 'rig3' }, { rig: [{ id: 'bandage', n: 1 }, { id: 'medkit', n: 9 }] })(state);
    state.equipment.push(makeGear(state, state, 'rig1', 0));
  }),
}), async (page) => {
  await setSizes(page, { rig1: [4, 2], rig3: [4, 5] });
  const medkits = async () => ((await inBag(page, 'Rig', /^Medkit/).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')))));
  assert.equal((await medkits()).length, 3);
  await button(page, 'Edit loadout').click();
  await button(page, /^Rig .*Large rig/).click();
  await button(page, /^Common Small rig/).click();
  await button(page, 'Equip').click();
  const row = page.getByRole('listitem').filter({ has: button(page, 'More Medkit') });
  await seen(row.getByText('room for 3'));
  await settled(page);
  assert.equal((await medkits()).length, 1);
  await button(page, 'Save loadout').click();
  await seen(page.getByRole('status').getByText('That does not fit in your rig.'));
  await button(page, 'Cancel').click();
  await seen(page.locator('.loadout').getByText('Your rig is too small for medkit ×6.'));

  // Also when Go is refused for another reason.
  await button(page, /^Primary /).click();
  await button(page, 'Take off').click();
  await seen(page.getByText('You have no gun equipped.').first());
  await seen(page.locator('.loadout').getByText('Your rig is too small for medkit ×6.'));
});

atBothSizes('more than there is at home is said, and only what there is comes along', () => ({
  state: game(owner({}, { rig: [{ id: 'splint', n: 2 }] })),
}), async (page) => {
  await button(page, 'Edit loadout').click();
  await button(page, 'More Splint').click();
  const row = page.getByRole('listitem').filter({ has: button(page, 'More Splint') });
  assert.equal(await row.locator('output').textContent(), '3');
  assert.ok(await row.getByText('have 2').evaluate((node) => node.classList.contains('short')));
  await seen(inBag(page, 'Rig', /^Splint ×2/));
});

atBothSizes('rounds that the magazines use up are not shown as coming along', () => ({
  state: game((state) => {
    owner({}, { rig: [{ id: 'm_light', n: 2 }] })(state);
    Object.assign(state.items, { m_light: 2, r_light: 70 });
  }),
}), async (page) => {
  await button(page, 'Edit loadout').click();
  const row = page.getByRole('listitem').filter({ has: button(page, 'More Light rounds') });
  await button(page, 'More Light rounds').click();
  await seen(inBag(page, 'Rig', /^Light rounds ×10/));
  await seen(row.getByText('have 70'));
  await button(page, 'More Light rounds').click();
  await seen(row.getByText('10 after mags'));
  await seen(inBag(page, 'Rig', /^Light rounds ×10/));
});

atBothSizes('a refusal names what is short and needs room, and marks it', () => ({
  state: game((state) => {
    owner({ rig: 'rig1' }, { rig: [{ id: 'medkit', n: 6 }, { id: 'm_light', n: 6 }, { id: 'bandage', n: 1 }] })(state);
    Object.assign(state.items, { m_light: 6, medkit: 1 });
  }),
}), async (page) => {
  await setSizes(page, { rig1: [4, 3] });
  await button(page, 'Edit loadout').click();
  const row = (name) => page.getByRole('listitem').filter({ has: button(page, `More ${name}`) });
  await seen(row('Medkit').getByText('needs room'));
  assert.deepEqual(await page.locator('.needs-room .amount-name').allTextContents(), ['Medkit']);
  const why = 'It needs room for medkit ×5, which you are short of.';
  await button(page, 'Save loadout').click();
  await seen(page.getByRole('status').getByText(`That does not fit in your rig. ${why}`));
  await button(page, 'More Splint').click({ force: true });
  await seen(page.getByRole('status').getByText(`No room in the rig. ${why}`));
});

test('what a row says of an amount never reaches its buttons or makes it higher', async () => {
  for (const [width, height] of [...PHONES, [1000, 700], [1280, 800]]) {
    for (const wide of [4, 5, 6]) {
      const state = game(owner({ rig: 'rig3', backpack: 'backpack3' }));
      await loadoutPage({ width, height, state, sizes: { rig3: [4, 5], backpack3: [wide, wide] } }, async (page) => {
        await button(page, 'Edit loadout').click();
        await eventually(async () => Math.round((await layout(page, 'Backpack')).wide) === wide, 'the new size is shown');
        const wrong = await page.evaluate(() => [...document.querySelectorAll('.amounts li')].flatMap((row) => {
          const [amount, about] = [row.querySelector('output'), row.querySelector('.have')];
          const had = row.offsetHeight;
          const loose = /rounds|Shells/.test(row.textContent) ? [['120', '100 after mags']] : [];
          return [...loose, ['12', 'room for 6'], ['100', 'room for 12'], ['30', 'needs room'], ['100', 'have 999']].flatMap(([n, text]) => {
            [amount.textContent, about.textContent] = [n, text];
            const [less, more] = [...row.querySelectorAll('.step')].map((node) => node.getBoundingClientRect());
            const over = [amount, about].filter((node) => {
              const range = document.createRange();
              range.selectNodeContents(node);
              const { left, right } = range.getBoundingClientRect();
              return left < less.right || right > more.left;
            });
            return over.length || row.offsetHeight !== had ? `${row.textContent}: ${over.length} over, ${row.offsetHeight} of ${had} px` : [];
          });
        }));
        assert.deepEqual(wrong, [], `${width} wide, backpack ${wide} wide`);
      });
    }
  }
});

test('squares of the loadout are at least 26 px, and nothing scrolls sideways', async () => {
  for (const [width, height] of [...PHONES, [768, 1024], [1000, 700], [1280, 800]]) {
    for (const [pack, rig] of [[[4, 4], [4, 3]], [[5, 5], [4, 4]], [[6, 6], [4, 5]], [[6, 7], [4, 6]]]) {
      const state = game(owner({ rig: 'rig3', backpack: 'backpack3' }));
      await loadoutPage({ width, height, state, sizes: { rig3: rig, backpack3: pack } }, async (page) => {
        for (const isEditing of [false, true]) {
          if (isEditing) await button(page, 'Edit loadout').click();
          await eventually(async () => {
            const { wide, high } = await layout(page, 'Backpack');
            return String([wide, high].map(Math.round)) === String(pack);
          }, 'the new size is shown');
          const at = `${width} wide, backpack ${pack.join('×')}${isEditing ? ', editing' : ''}`;
          const inner = await page.locator('.loadout').evaluate((node) => {
            const [{ left, right }, style] = [node.getBoundingClientRect(), getComputedStyle(node)];
            return [left + parseFloat(style.paddingLeft), right - parseFloat(style.paddingRight)];
          });
          const [a, b] = [await layout(page, 'Rig'), await layout(page, 'Backpack')];
          assert.deepEqual([a.wide, a.high, b.high].map(Math.round), [...rig, pack[1]], at);
          assert.ok(a.square >= 26 && Math.abs(a.square - b.square) < 0.1, `${at}: ${a.square} and ${b.square} px`);
          for (const { left, right } of [a, b]) assert.ok(left >= inner[0] - 1 && right <= inner[1] + 2, `${at}: ${left} to ${right} in ${inner}`);
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), at);
          const small = await page.locator('.loadout .step').evaluateAll((nodes) => nodes.filter((node) => {
            const { width: w, height: h, right } = node.getBoundingClientRect();
            return w < 43.9 || h < 43.9 || right > node.closest('.loadout').getBoundingClientRect().right;
          }).length);
          assert.equal(small, 0, `${at}: buttons are large enough and inside`);
        }
      });
    }
  }
});

test('the longest name of an item in the loadout fits the room kept for it', async () => {
  for (const [width, height] of [...PHONES, [1000, 700], [1280, 800]]) {
    for (const wide of [4, 5, 6]) {
      const state = game((it) => {
        owner({ rig: 'rig3', backpack: 'backpack3' }, {
          rig: [{ id: 'm_light_x', n: 3 }, { id: 'm_heavy_x', n: 3 }, { id: 'm_pistol_x', n: 3 }, { id: 'r_pistol', n: 60 }],
          pack: Object.values(ITEMS).filter(({ type }) => ['food', 'drink'].includes(type)).map(({ id }) => ({ id, n: 2 })),
        })(it);
        for (const { id } of Object.values(ITEMS)) it.items[id] = 999;
      });
      await loadoutPage({ width, height, state, sizes: { rig3: [4, 5], backpack3: [wide, wide] } }, async (page) => {
        for (const isEditing of [false, true]) {
          if (isEditing) await button(page, 'Edit loadout').click();
          await eventually(async () => Math.round((await layout(page, 'Backpack')).wide) === wide, 'the new size is shown');
          const over = await page.evaluate(() => {
            const shown = [...document.querySelectorAll('.loadout .grid-item')].filter((node) => node.getClientRects().length);
            return shown.flatMap((node) => {
              node.click();
              const line = [...document.querySelectorAll('.loadout .picked:not(.none)')].find((other) => other.getClientRects().length);
              const { height: needs } = line.firstChild.getBoundingClientRect();
              return needs > line.clientHeight ? `${line.textContent} takes ${needs} of ${line.clientHeight} px` : [];
            });
          });
          assert.deepEqual(over, [], `${width} wide, backpack ${wide} wide${isEditing ? ', editing' : ''}`);
        }
      });
    }
  }
});

test('nothing in the loadout moves while amounts change', async () => {
  for (const [width, height] of [...PHONES, [1000, 700], [1280, 800]]) {
    const state = game(owner({ rig: 'rig1', backpack: 'backpack2' }, { rig: [], pack: [] }));
    await loadoutPage({ width, height, state, sizes: { rig1: [4, 3], backpack2: [5, 5] } }, async (page) => {
      await button(page, 'Edit loadout').click();
      // The grid stays in view while the page scrolls to a button, so it has no fixed height on the page.
      const places = () => page.evaluate(() => JSON.stringify([...document.querySelectorAll('.loadout .step, .loadout output, .loadout .grid, .loadout .picked, .loadout .actions, .loadout')]
        .filter((node) => node.getClientRects().length).map((node) => { const { x, y, height: h } = node.getBoundingClientRect(); return [x, node.matches('output, .bag-now *') ? 0 : y + scrollY, h].map(Math.round); })));
      await page.waitForTimeout(250);
      const before = await places();
      for (const [name, times] of [['Light magazine', 4], ['Medkit', 5], ['Splint', 4], ['Canned beans', 12], ['Rice sack', 6]]) {
        for (let i = 0; i < times; i++) await button(page, `More ${name}`).click({ force: true });
        assert.equal(await places(), before, `${width} wide, after more ${name}`);
      }
      await button(page, 'Less Medkit').click();
      assert.equal(await places(), before, `${width} wide, after less`);
    });
  }
});

atBothSizes('the loadout can be edited with the keyboard', () => ({
  state: game(owner({}, { rig: [{ id: 'medkit', n: 1 }, { id: 'bandage', n: 1 }] })),
}), async (page) => {
  const focused = () => page.evaluate(() => document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent);
  await button(page, 'Edit loadout').focus();
  await page.keyboard.press('Enter');
  assert.match(await focused(), /^(Less|More) /, 'on an amount');
  await button(page, 'More Medkit').focus();
  for (let i = 0; i < 40 && await button(page, 'More Medkit').isEnabled(); i++) await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await seen(page.getByRole('status').getByText('No room in the rig'));
  assert.equal(await focused(), 'More Medkit', 'a refusal leaves the focus where it is');
  await button(page, 'Cancel').focus();
  await page.keyboard.press('Enter');
  assert.equal(await focused(), 'Edit loadout');
});

test('tabbing through the amounts never leaves the focus out of sight', async () => {
  for (const [width, height] of [[320, 640], [360, 640], [1280, 800]]) {
    const state = game(owner({ rig: 'rig3', backpack: 'backpack3' }));
    await loadoutPage({ width, height, state, sizes: { rig3: [4, 5], backpack3: [6, 6] } }, async (page) => {
      await button(page, 'Edit loadout').click();
      for (const key of ['Tab', 'Shift+Tab']) {
        await (key === 'Tab' ? button(page, 'More Light rounds') : button(page, 'Cancel')).focus();
        for (let i = 0; i < 24; i++) {
          await page.keyboard.press(key);
          const at = await focused(page);
          assert.ok(!at || at.visible, `${width} wide, ${key}: ${at?.name} is hidden`);
        }
      }
    });
  }
});

atBothSizes('storage and shop show what size things are', () => ({
  state: game((state) => {
    Object.assign(state.items, { rice: 2, oil: 1 });
    state.equipment.push(makeGun(state, state, 'arifle', 0), makeGear(state, state, 'backpack2', 0), { ...makeGear(state, state, 'rig1', 1), bonus: 'rigGrid' });
  }),
}), async (page) => {
  const { equipment } = await saved(page);
  const check = async (name, seenText, spoken) => {
    const line = page.locator('main section:not([hidden])').getByRole('button', { name }).first();
    const shown = line.locator('.entry-size');
    assert.equal(await shown.evaluate((node) => [...node.childNodes].filter((part) => !part.matches?.('.hidden-text')).map((part) => part.textContent).join('')), seenText);
    assert.match(await line.ariaSnapshot(), new RegExp(spoken.replace(',', ' ?,')));
    assert.doesNotMatch(await line.ariaSnapshot(), /\d×\d/, 'never read as a sign');
  };
  await tab(page, 'Storage');
  await check(/^Rice sack/, '2×2', '2 by 2');
  await check(/^Common Assault rifle/, '4×2', '4 by 2');
  const [pack, rig] = equipment.slice(1).map(gridInside);
  await check(/^Common Medium backpack/, `2×3, ${pack.join('×')} inside`, `2 by 3, ${pack.join(' by ')} inside`);
  await check(/^Uncommon Small rig/, `2×2, ${rig.join('×')} inside`, `2 by 2, ${rig.join(' by ')} inside`);
  await tab(page, 'Shop');
  await check(/^Bandage/, '1×1', '1 by 1');
  await check(/^Common SMG/, '3×2', '3 by 2');
  await check(/^Common Medium backpack/, `2×3, ${pack.join('×')} inside`, `2 by 3, ${pack.join(' by ')} inside`);
});

// --- A save from before the grids ---

const VERSION_1 = JSON.parse(readFileSync(new URL('../sim/fixtures/version1.json', import.meta.url), 'utf8'));

for (const wanted of ['walk, free kit', 'open, full pack']) {
  atBothSizes(`a version 1 save with a run on opens at home with everything found and a plain message (${wanted})`, () => ({
    state: { ...VERSION_1.find(({ name }) => name.startsWith(wanted)).save, at: Date.now() },
  }), async (page) => {
    const { save: { run, ...old }, home } = VERSION_1.find(({ name }) => name.startsWith(wanted));
    await seen(button(page, /^Go/));
    const message = page.getByText('The game was updated, so your runner came home with everything they found.');
    await seen(message);
    // Said once, also when run again was on, which it then says too.
    assert.equal(await page.getByText('The game was updated').filter({ visible: true }).count(), 1);
    assert.equal(await page.locator('.notice').getByText('Run again is off.').count(), old.again ? 1 : 0);
    const now = await snapshot(page);
    // The magazines that came home are filled, by the same rules as in tests/sim/save.test.js.
    const { state: { items, filled } } = load({ getItem: () => JSON.stringify({ ...old, run }), setItem() {} }, old.at);
    assert.deepEqual([now.run, now.version, now.cash, now.items, now.filled], [null, 3, old.cash + run.found.cash, items, filled]);
    assert.deepEqual(now.equipment.map(({ uid }) => uid), home.equipment);
    await tab(page, 'Storage');
    for (const id of Object.keys(home.items).slice(0, 3)) await seen(page.locator('#storage').getByText(ITEMS[id].name, { exact: true }));

    await button(page, 'Dismiss').click();
    await page.reload();
    await seen(button(page, /^Go/));
    assert.equal(await message.count(), 0, 'it is said once');
  });
}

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
    Object.assign(state.items, { beans: 2, medkit: 1, poetry: 1 });
    state.body.food = 60;
    state.body.parts.legL.hp -= 30; // too little for the runner to use a medkit by themselves
  }),
}), async (page) => {
  await tab(page, 'Storage');
  await button(page, /^Canned beans/).click();
  await button(page, 'Eat').click();
  await seen(row(page, /^Canned beans/).getByText('×1', { exact: true }));
  await button(page, /^Sell for \$1/).click();
  assert.equal(await cash(page), '$51');
  await button(page, /^Medkit/).click();
  await button(page, 'Treat').click();
  await button(page, /^Banned poetry/).click();
  await button(page, 'Read').click();
  await seen(page.getByRole('status').getByText('+15 XP'));
  const { items, body, xp } = await saved(page);
  assert.deepEqual([items, xp], [{}, 15]);
  assert.ok(body.food >= 80 && body.parts.legL.hp === 65);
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

/** Keeps the game that the page saves as window.game. */
function keepGame() {
  const { stringify } = JSON;
  JSON.stringify = (value, ...rest) => {
    if (value?.body) window.game ??= value;
    return stringify(value, ...rest);
  };
}

/** The part of the runner's body with this name. */
const readout = (page, name) => page.locator('.stage .readout').filter({ has: page.getByText(name, { exact: true }) });

/** Every part hurt; the parts with two injuries have the longest list there is at home. */
function battered({ body }) {
  for (const name of PARTS) body.parts[name].hp /= 2;
  for (const name of ['armL', 'armR', 'legL', 'legR']) Object.assign(body.parts[name], { hp: 0, zero: true, broken: true });
}

atBothSizes('each hurt part shows what it heals a second at home, until it is full', () => ({
  init: keepGame,
  state: game(({ body }) => {
    body.parts.chest.hp -= 10; // too little for a medkit to be offered
    Object.assign(body.parts.legL, { hp: 0, zero: true });
  }),
}), async (page) => {
  const { body } = await saved(page);
  const rates = page.locator('.stage .rate');
  for (const [name, text] of [['chest', 'Chest'], ['legL', 'Left leg']]) {
    const rate = regenOf(body, name).toFixed(2);
    await seen(readout(page, text).getByText(`+${rate}/s`, { exact: true }));
    assert.equal(await readout(page, text).getByText(`heals ${rate} HP a second`, { exact: true }).count(), 1);
  }
  assert.equal(await readout(page, 'Head').locator('.rate').textContent(), '');
  assert.equal((await rates.allTextContents()).filter(Boolean).length, 2);
  assert.equal(await page.locator('.stage').locator('[aria-live], [role=status]').count(), 0);

  const places = () => page.locator('.stage, .stage .readout, .stage .readout .bar, .stage .readout b, .home > *').evaluateAll((nodes) => (
    nodes.map((node) => { const { x, y, width, height } = node.getBoundingClientRect(); return [x, y, width, height]; })));
  await snapshot(page);
  const before = await places();
  await page.evaluate(() => { const { chest } = window.game.body.parts; chest.hp = chest.max; });
  await eventually(async () => (await rates.allTextContents()).filter(Boolean).length === 1, 'the full chest shows no rate');
  assert.deepEqual(await places(), before);
});

for (const width of [320, 360, 375, 390, 1000, 1280]) {
  test(`the healing rates fit beside the longest lists of injuries (${width} wide)`, async () => {
    const { page, close, problems } = await open({ width, height: 800, state: game(battered) });
    try {
      for (const minutes of [7, 15, 45, 600]) {
        await page.evaluate(async (refill) => {
          const { default: rules } = await import('/src/data/balance.js');
          rules.body.home.refill = refill;
        }, minutes * 60);
        const order = ['head', 'armR', 'legR', 'chest', 'stomach', 'armL', 'legL'];
        const expected = order.map((name) => `+${Math.max(0.01, B.body.hp[name] / (minutes * 60)).toFixed(2)}/s`);
        const texts = () => page.locator('.stage .rate > span:first-child').allTextContents();
        await eventually(async () => (await texts()).join() === expected.join(), `every part's rate at ${minutes} minutes`);
        const wrong = await page.evaluate(() => {
          const boxOf = (node) => {
            const range = document.createRange();
            range.selectNodeContents(node);
            return range.getBoundingClientRect();
          };
          const parts = [...document.querySelectorAll('.stage .readout')];
          return parts.flatMap((part) => {
            const { left, right, top, bottom } = part.getBoundingClientRect();
            const [name, hp, rate, wounds] = [':scope > span', 'b', '.rate > span', '.wounds'].map((what) => part.querySelector(what));
            const texts = [name, hp, rate, wounds].filter((node) => node.getClientRects().length).map((node) => [node.textContent, boxOf(node)]);
            const bar = part.querySelector('.bar').getBoundingClientRect();
            const problemsHere = texts.filter(([, box]) => box.left < left - 0.6 || box.right > right + 0.6 || box.top < top - 2 || box.bottom > bottom + 2).map(([text]) => `${text} sticks out`);
            if (boxOf(name).right > boxOf(hp).left) problemsHere.push(`${name.textContent} meets its HP`);
            if (bar.right > boxOf(rate).left || bar.width < 25) problemsHere.push(`${name.textContent}: a bar of ${bar.width}`);
            return problemsHere;
          });
        });
        assert.deepEqual(wrong, [], `${minutes} minutes`);
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(problems, []);
    } finally {
      await close();
    }
  });
}

/** Small wounds, which the runner leaves alone, and thirst, with something in storage for each. */
function scratched(state) {
  state.body.parts.chest.hp -= 20;
  Object.assign(state.body, { food: 60, water: 60 });
  Object.assign(state.items, { medkit: 1, beans: 1, water: 1 });
}

/** The heal all and the eat and drink button. */
const cares = (page) => [button(page, 'Heal all'), button(page, 'Eat and drink')];
const describedAs = (node) => node.evaluate((el) => document.getElementById(el.getAttribute('aria-describedby'))?.textContent ?? null);

atBothSizes('heal all and eat and drink do so, say what was used, and then why they are dimmed', () => ({ state: game(scratched) }), async (page) => {
  const [heal, eat] = cares(page);
  await seen(heal);
  for (const node of [heal, eat]) assert.deepEqual([await node.getAttribute('aria-disabled'), await describedAs(node)], [null, null]);
  const places = () => page.locator('.care button, .go, .stage').evaluateAll((nodes) => nodes.map((node) => JSON.stringify(node.getBoundingClientRect())));
  const before = await places();

  await heal.focus();
  await page.keyboard.press('Enter');
  await seen(page.getByRole('status').getByText('Used for healing: medkit.'));
  await seen(page.locator('.stage').getByText('Used for healing: medkit.'));
  await seen(page.getByText('Nothing to heal.', { exact: true }));
  assert.deepEqual([await heal.getAttribute('aria-disabled'), await describedAs(heal)], ['true', 'Nothing to heal.']);
  assert.ok(await heal.evaluate((node) => node === document.activeElement), 'the focus stays');

  await eat.click();
  await seen(page.getByRole('status').getByText(/^Eaten or drunk: .*canned beans/));
  assert.equal(await eat.getAttribute('aria-disabled'), 'true');
  assert.deepEqual(await places(), before);
  const { items, body } = await snapshot(page);
  assert.equal(items.medkit ?? 0, 0);
  assert.equal(body.parts.chest.hp, body.parts.chest.max);

  // Dimmed, it can still be pressed to hear why.
  await heal.click({ force: true });
  await seen(page.getByRole('status').getByText('Nothing to heal.'));
});

atBothSizes('hurt with nothing in storage, the two buttons say what is lacking', () => ({
  state: game(({ body }) => {
    body.parts.legL.broken = true;
    Object.assign(body, { food: 60, water: 60 });
  }),
}), async (page) => {
  const [heal, eat] = cares(page);
  await seen(page.locator('.care').getByText('No meds in storage that help.'));
  await seen(page.locator('.care').getByText('Nothing in storage to eat or drink without waste.'));
  for (const node of [heal, eat]) assert.equal(await node.getAttribute('aria-disabled'), 'true');
  await seen(button(page, /^Buy splint/)); // the single remedies stay
});

for (const [width, height] of [[320, 640], [360, 640], [375, 812], [1000, 700], [1280, 800]]) {
  test(`the two buttons are on the first screen, and their reasons fit (${width}×${height})`, async () => {
    const { page, close, problems } = await open({ width, height, state: game((state) => { battered(state); Object.assign(state.body, { food: 60, water: 60 }); }) });
    try {
      await page.evaluate(() => document.fonts.ready);
      const dock = await page.locator('.dock').boundingBox();
      for (const node of cares(page)) {
        await seen(node);
        const box = await node.boundingBox();
        assert.ok(box.height >= 44 && box.y >= 0 && box.y + box.height <= (width < 1000 ? dock.y : height) + 0.5, `at ${box.y}, Go at ${dock.y}`);
      }
      const reasons = await page.locator('.care-why').evaluateAll((nodes) => nodes.map((node) => [node.scrollHeight - node.clientHeight, node.scrollWidth - node.clientWidth, node.clientHeight]));
      for (const [tall, wide, room] of reasons) assert.ok(tall <= 0 && wide <= 0 && room === reasons[0][2] && room <= 34, String([tall, wide, room]));
      assert.deepEqual(problems, []);
    } finally {
      await close();
    }
  });
}

for (const where of ['Runner', 'Storage']) {
  atBothSizes(`with run again on, a note says what was used before setting out (${where})`, () => ({
    // The runner sets out after a second, so time only starts once the tab is open.
    init: [holdableTime, () => {
      window.holdTime();
      window.notes = [];
      new MutationObserver(() => {
        const text = document.querySelector('#note')?.textContent;
        if (text) window.notes.push(text);
      }).observe(document, { childList: true, subtree: true });
    }],
    state: game((state) => {
      state.again = true;
      state.last = { out: true, map: 'blocks' };
      state.items = { medkit: 1, painkiller: 1 };
      state.body.parts.legL.broken = true;
    }),
  }), async (page) => {
    if (where === 'Storage') await tab(page, 'Storage');
    assert.deepEqual((await page.evaluate(() => window.notes)).filter((text) => text.includes('painkillers')), []);
    await page.evaluate(() => window.letTimeGo());
    await eventually(async () => (await page.evaluate(() => window.notes)).some((text) => text.includes('painkillers')), 'the note is shown');
    const { run } = await snapshot(page);
    assert.deepEqual(run.usedBefore, { painkiller: 1 });
  });
}

atBothSizes('the summary says what was used at home before the run', () => {
  const state = running(({ run }) => run);
  state.run.usedBefore = { medkit: 2, painkiller: 1 };
  Object.assign(state.body.parts.chest, { hp: 0.001, bleed: 2 });
  return { state };
}, async (page) => {
  await seen(summary(page).getByText('Used at home before this run: medkit ×2, painkillers.'));
});

/** What is worn, as { slot: [id, rarity] }. */
const wearing = (worn) => (state) => {
  for (const slot of Object.keys(state.equipped)) {
    const [id, rarity] = worn[slot] ?? [];
    const make = ['primary', 'sidearm'].includes(slot) ? makeGun : makeGear;
    state.equipped[slot] = id ? make(state, state, id, rarity) : null;
  }
};

atBothSizes('each worn piece shows its main stats on its tile, and an empty slot none', () => ({
  state: game(wearing({ primary: ['arifle', 0], armor: ['armor3', 0], backpack: ['backpack3', 0] })),
}), async (page) => {
  const state = await saved(page);
  await seen(page.getByText(outfitText(state)));
  for (const [slot, name] of [['primary', /^Primary/], ['armor', /^Armor/], ['backpack', /^Backpack/]]) {
    const tile = page.locator('button.slot').filter({ hasText: name });
    const { rows, said } = glance(state.equipped[slot], state);
    assert.deepEqual(await tile.locator('.slot-stat').evaluateAll((nodes) => nodes.map((node) => [...node.children].map((part) => part.textContent))), rows);
    await seen(page.getByRole('button', { name: said, includeHidden: false }));
  }
  assert.equal(await page.locator('.slot.vacant').count(), 5);
  assert.equal(await page.locator('.slot.vacant .slot-stat').count(), 0);
  // It still opens to show everything.
  await button(page, /^Armor/).click();
  await seen(page.getByText('Protects chest, stomach, arms and legs', { exact: true }));
});

const OUTFITS = [
  { primary: ['ashotgun', 3], sidearm: ['mpistol', 1], helmet: ['helmet3', 1], armor: ['armor3', 1], rig: ['rig3', 1], backpack: ['backpack3', 1], boots: ['boots2', 1], tool: ['tool2', 1] },
  { primary: ['burst', 1], sidearm: ['hcannon', 1], helmet: ['helmet2', 1], armor: ['armor2', 1], rig: ['rig2', 1], backpack: ['backpack2', 1], boots: ['boots3', 1], tool: ['tool3', 1] },
  { primary: ['pump', 1], sidearm: ['lpistol', 1], helmet: ['helmet1', 1], armor: ['armor1', 1], rig: ['rig1', 1], backpack: ['backpack1', 1], boots: ['boots1', 1], tool: ['tool1', 1] },
];
for (const width of [320, 360, 375, 700, 1000, 1280]) {
  test(`no text on a gear tile is cut off or runs into another (${width} wide)`, async () => {
    for (const outfit of OUTFITS) {
      const { page, close, problems } = await open({ width, height: 800, state: game(wearing(outfit)) });
      try {
        await page.evaluate(() => document.fonts.ready);
        await seen(page.locator('.slot-stat').first());
        const wrong = await page.evaluate(() => [...document.querySelectorAll('button.slot')].flatMap((tile) => {
          const box = tile.getBoundingClientRect();
          const lines = [...tile.querySelectorAll('.slot-name, b, .slot-sub, .slot-stat > *')].filter((node) => node.textContent).flatMap((node) => {
            const range = document.createRange();
            range.selectNodeContents(node);
            return [...range.getClientRects()].map((rect) => ({ text: node.textContent, node, rect }));
          });
          const out = lines.filter(({ rect }) => rect.left < box.left || rect.right > box.right - 4 || rect.bottom > box.bottom);
          const met = lines.filter((a) => lines.some((b) => a.node !== b.node
            && a.rect.left < b.rect.right - 0.5 && b.rect.left < a.rect.right - 0.5 && a.rect.top < b.rect.bottom - 3 && b.rect.top < a.rect.bottom - 3));
          return [...out.map(({ text }) => `${text} sticks out`), ...met.map(({ text }) => `${text} runs into another`)];
        }));
        assert.deepEqual(wrong, []);
        assert.deepEqual(problems, []);
      } finally {
        await close();
      }
    }
  });
}

atBothSizes('no healing rate shows during a run', () => ({ state: running(({ run }) => run, ({ body }) => { body.parts.legL.hp = 30; }) }), async (page) => {
  await seen(runScreen(page).getByText('Left leg', { exact: true }));
  assert.equal(await page.locator('.rate').filter({ visible: true }).count(), 0);
  assert.equal(await runScreen(page).getByText('a second').count(), 0);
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
        small: [...document.querySelectorAll('button:not(.grid-item), input')].filter((node) => {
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
