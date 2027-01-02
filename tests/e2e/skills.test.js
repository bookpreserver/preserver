// The Skills tab, magazines that are being loaded, and locks.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CURVE, MASTERIES, SKILLS } from '../../src/data/skills.js';
import { gainedSkills, outfitText, progressText, skillRows } from '../../src/sim/describe.js';
import { makeGear, makeGun } from '../../src/sim/equipment.js';
import { isToOpen } from '../../src/sim/locks.js';
import { loadingLeft } from '../../src/sim/loading.js';
import { rigStacks } from '../../src/sim/rig.js';
import { anyRunning, equipped, game, levelXp, seedOf } from './games.js';
import { button, eventually, open, runScreen, saved, seen, snapshot, summary, tab } from './helpers.js';

const SIZES = [[360, 640], [375, 812], [1280, 800]];
const LONG = 20000; // ms, for what takes a whole run at high speed

/** Runs a test at every size, on a page that must end without problems and never be wider than the screen. */
function atAllSizes(name, options, body) {
  for (const [width, height] of SIZES) {
    test(`${name} (${width}×${height})`, async () => {
      const { page, close, problems } = await open({ width, height, ...options() });
      try {
        await page.evaluate(() => document.fonts.ready);
        await body(page, { width, height });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing is wider than the page');
        assert.deepEqual(problems, []);
      } finally {
        await close();
      }
    });
  }
}

/** Gives skills and masteries these levels, a part of the way to the next. */
function train(state, levels, more = 0) {
  for (const [id, level] of Object.entries(levels)) {
    const [holder, table] = id in SKILLS ? [state.skills, SKILLS] : [state.masteries, MASTERIES];
    holder[id] = table[id].first * (level ** CURVE + more * ((level + 1) ** CURVE - level ** CURVE));
  }
}
const mixed = (state) => {
  train(state, { loot: 10, endurance: 1, strength: 0, rifle: 7, pistol: 2 }, 0.405); // not on the edge of a percent
  train(state, { mags: 20 });
};

/** Every row of the tab, with the words that are heard for its bar, and how much of that is filled. */
const rowsOn = (page) => page.locator('#skills li').evaluateAll((nodes) => nodes.map((node) => ({
  text: node.innerText.split('\n').map((line) => line.trim()).filter(Boolean),
  heard: node.textContent,
  filled: node.querySelector('.bar i').getBoundingClientRect().width / node.querySelector('.bar').getBoundingClientRect().width,
})));

atAllSizes('the four tabs are in order and fit, each on one line', () => ({}), async (page, { width }) => {
  const tabs = await page.locator('#tabs button').evaluateAll((nodes) => nodes.map((node) => {
    const range = document.createRange();
    range.selectNodeContents(node.lastChild);
    const [{ left, right, top }, words] = [node.getBoundingClientRect(), range.getBoundingClientRect()];
    return { name: node.textContent, top, left, fits: range.getClientRects().length === 1 && words.left >= left && words.right <= right };
  }));
  assert.deepEqual(tabs.map(({ name }) => name), ['Runner', 'Storage', 'Skills', 'Shop']);
  assert.ok(tabs.every(({ fits }) => fits));
  assert.equal(new Set(tabs.map(({ top, left }) => (width < 1000 ? top : left))).size, 1, 'in one line, down the side on wide screens');
});

atAllSizes('every skill and mastery has its name, level, bar, boost and what trains it', () => ({ state: game(mixed) }), async (page) => {
  const expected = skillRows(await saved(page));
  await tab(page, 'Skills');
  await seen(page.getByRole('heading', { name: 'Skills', exact: true }));
  await seen(page.getByRole('heading', { name: 'Weapon masteries' }));
  const rows = await rowsOn(page);
  assert.equal(rows.length, 11);
  rows.forEach(({ text, heard, filled }, i) => {
    const { name, level, now, text: trains, share } = expected[i];
    const seenText = text.join(' ');
    for (const words of [name, `Level ${level}`, now, trains]) assert.ok(seenText.includes(words), `${words} in ${seenText}`);
    assert.ok(heard.includes(progressText(expected[i])), heard);
    assert.ok(Math.abs(filled - share) < 0.02, `${name}: ${filled} for ${share}`);
  });
});

atAllSizes('what trains a skill is smaller than what it does, and the first screen has all four skills', () => ({ state: game(mixed) }), async (page, { width, height }) => {
  await tab(page, 'Skills');
  const sizes = await page.locator('#skills li').first().evaluate((node) => ['.skill-now', '.skill-text'].map((part) => parseFloat(getComputedStyle(node.querySelector(part)).fontSize)));
  assert.ok(sizes[0] > sizes[1] && sizes[1] >= 12, String(sizes));
  const last = await page.locator('#skills li').nth(3).boundingBox();
  const bottom = width < 1000 ? (await page.getByRole('navigation').boundingBox()).y : height;
  assert.ok(last.y + last.height <= bottom, `ends at ${last.y + last.height} of ${bottom}`);
});

atAllSizes('the tab can be opened and read to its end with the keyboard alone', () => ({ state: game(mixed) }), async (page, { width, height }) => {
  await eventually(async () => {
    await page.keyboard.press('Tab');
    return await page.evaluate(() => document.activeElement.textContent) === 'Skills';
  }, 'the tab is reached', 40);
  await page.keyboard.press('Enter');
  await seen(page.locator('#skills'));
  assert.equal(await button(page, 'Skills').getAttribute('aria-current'), 'page');
  await page.keyboard.press('End');
  const bottom = width < 1000 ? (await page.getByRole('navigation').boundingBox()).y : height;
  await eventually(async () => {
    const box = await page.locator('#skills li').last().boundingBox();
    return box.y + box.height <= bottom;
  }, 'the last row is in view, clear of the tabs');
});

// --- A level on a run ---

const TRAINED = seedOf(({ out, skills }) => out && skills?.loot && skills.endurance);

atAllSizes('levels gained on a run show in the tab while it lasts and in the summary', () => ({
  state: game(() => {}, TRAINED), query: '?speed=60',
}), async (page) => {
  await tab(page, 'Skills');
  assert.ok((await rowsOn(page))[0].text.includes('Level 0'));
  await tab(page, 'Runner');
  await button(page, /^Go Market/).click();
  await tab(page, 'Skills');
  await eventually(async () => !(await rowsOn(page))[0].text.includes('Level 0'), 'the tab has the new level', 400);
  await tab(page, 'Runner');
  await seen(summary(page), LONG);
  const { last } = await snapshot(page);
  const names = gainedSkills(last);
  assert.ok(names.some((name) => /^Loot speed \d$/.test(name)));
  assert.deepEqual(await summary(page).locator('.gained li').allTextContents(), names);
});

atAllSizes('after a death too, and in the short summary while run again is on', () => {
  const state = game();
  state.last = {
    map: 'blocks', out: true, items: {}, equipment: [], cash: 0, coins: 0, streakCoins: 0, value: 0, xp: 5, kills: 0, seconds: 60,
    leaving: 'clear', tooDangerous: false, onlyLocks: true, death: null, level: null, streak: 1, lost: [], skills: { loot: 3, smg: 2 },
  };
  return { state };
}, async (page) => {
  const texts = await page.evaluate(async () => {
    const { showSummary, showShortSummary } = await import('/src/ui/summary.js');
    const { last } = JSON.parse(localStorage.getItem('preserver.v2'));
    const text = (show, summary) => {
      const root = document.createElement('div');
      document.querySelector('main').append(root);
      show(root, summary, () => {}, () => {});
      return root.innerText;
    };
    const dead = { ...last, out: false, death: { cause: 'starved', part: 'chest', by: null, hint: null } };
    return [text(showSummary, last), text(showSummary, dead), text(showShortSummary, last)];
  });
  for (const text of texts) assert.match(text, /Loot speed 3[^]*SMGs 2/);
  assert.match(texts[0], /Headed out: only locked ones left/);
});

// --- Loading at home ---

/** At home with a rifle and three magazines that are being loaded. */
const loading = (state) => {
  equipped()(state);
  Object.assign(state.items, { m_light: 3, r_light: 90, m_pistol: 0, r_pistol: 0 });
  delete state.items.m_pistol;
  delete state.items.r_pistol;
  state.loadout = { gear: {}, rig: [{ id: 'm_light', n: 3 }, { id: 'bandage', n: 2 }], pack: [{ id: 'water', n: 1 }] };
};
const seconds = (text) => Number(text.match(/0:(\d\d)/)[1]);
const magsInRig = (page) => page.locator('.loadout').getByRole('button', { name: /^Light magazine/ }).filter({ visible: true });

atAllSizes('magazines fill in the loadout with the time left, and go takes them as they are', () => ({ state: game(loading) }), async (page) => {
  const left = page.locator('.loadout').getByText(/^Loading: 0:\d\d left$/);
  await seen(left);
  const note = page.locator('.dock').getByText(/^Magazines still loading: 0:\d\d\. Go takes them as they are\.$/);
  await seen(note);
  const before = await snapshot(page);
  assert.ok(Math.abs(seconds(await left.textContent()) - loadingLeft(before)) <= 1.5);
  const first = seconds(await left.textContent());
  await eventually(async () => seconds(await left.textContent()) < first && seconds(await note.textContent()) < first, 'it counts down');
  assert.match(await magsInRig(page).getAttribute('aria-label'), /, [1-9]\d* of 90 rounds/);
  assert.match(await button(page, /^Go Market/).evaluate((node) => node.getAttribute('aria-describedby').split(' ').map((id) => document.getElementById(id).textContent).join(' ')), /still loading/);

  await button(page, /^Go Market/).click();
  await seen(runScreen(page));
  const { run } = await snapshot(page);
  const { rounds } = run.brought.rig.find(({ id }) => id === 'm_light');
  assert.ok(rounds[0] > 0 && rounds.at(-1) < 30, `left with ${rounds}`);
});

test('how long magazines still load fits on one line at 320 px', async () => {
  const { page, close, problems } = await open({ width: 320, height: 640, state: game(loading) });
  try {
    await page.evaluate(() => document.fonts.ready);
    const note = page.locator('.still-loading');
    for (const text of ['Magazines still loading: 1 h 12 min. Go takes them as they are.', 'Still loading shells: 12 min. Go takes what is loaded.']) {
      const [wide, room] = await note.evaluate((node, said) => {
        node.textContent = said;
        return [node.scrollWidth, node.clientWidth];
      }, text);
      assert.ok(wide <= room, `${text} needs ${wide} px of ${room}`);
    }
    assert.deepEqual(problems, []);
  } finally {
    await close();
  }
});

atAllSizes('the loadout says that it is as full as now, and its editor as full as it will be', () => ({ state: game(loading) }), async (page) => {
  await seen(page.locator('.loadout').getByText(/as full as it is now/));
  assert.doesNotMatch(await magsInRig(page).getAttribute('aria-label'), /90 of 90/);
  await button(page, 'Edit loadout').click();
  await seen(page.locator('.loadout').getByText(/once everything is loaded/));
  assert.match(await magsInRig(page).getAttribute('aria-label'), /90 of 90 rounds/);
});

atAllSizes('nothing moves while magazines fill, nor when they are full', () => ({ state: game((state) => {
  loading(state);
  state.items.r_light = 14; // so that the count goes from one digit to two, and it is soon done
}) }), async (page) => {
  await seen(page.locator('.loadout').getByText(/^Loading: /));
  await page.evaluate(() => {
    // Everything but the notes themselves, the counts in the corners and what leaves the grid because it is used up.
    const nodes = [...document.querySelectorAll('.home .panel, .home .slot, .stage, .loadout *, .go, .again, .again-reason, .wound-list')].filter((node) => node.getClientRects().length && !node.closest('.mag, .loading, .art, .count'));
    const places = () => nodes.map((node) => { const { left, top, width, height } = node.getBoundingClientRect(); return [left, top, width, height].map(Math.round).join(); });
    const start = places();
    window.moved = new Set();
    window.watching = setInterval(() => places().forEach((place, i) => { if (place !== start[i] && !nodes[i].closest('.going')) window.moved.add(`${nodes[i].className} ${nodes[i].textContent.slice(0, 40)}: ${start[i]} to ${place}`); }), 30);
  });
  await eventually(async () => !await page.locator('.loadout').getByText(/^Loading: /).isVisible(), 'it is done', 200);
  await page.waitForTimeout(300);
  assert.deepEqual(await page.evaluate(() => [...window.moved]), []);
  assert.equal(await page.locator('.dock').getByText(/still loading/).filter({ visible: true }).count(), 0);
});

/** The rifle and its magazines are full, and there are loose rounds for more. */
const loaded = (state) => {
  loading(state);
  state.filled = { m_light: [30, 30, 30] };
};

atAllSizes('at the end of the page nothing moves either when loading starts or is done', () => ({ state: game(loaded) }), async (page, { width }) => {
  await seen(page.locator('.loadout'));
  await page.evaluate(() => {
    const nodes = [...document.querySelectorAll('.home .panel, .orders *, .go, .again, .again-reason')].filter((node) => node.getClientRects().length);
    const places = () => [`page ${document.documentElement.scrollHeight}, at ${scrollY}`, ...nodes.map((node) => {
      const { top, height } = node.getBoundingClientRect();
      return `${node.className} ${Math.round(top)} ${Math.round(height)}`;
    })];
    let start;
    window.toEnd = () => {
      scrollTo(0, 1e6);
      start = places();
    };
    window.toEnd();
    window.moved = new Set();
    window.said = 0;
    window.covered = 0;
    window.watching = setInterval(() => {
      places().forEach((place, i) => { if (place !== start[i]) window.moved.add(`${start[i]} to ${place}`); });
      if (document.querySelector('.still-loading').textContent) window.said += 1;
      const { bottom, right } = document.querySelector('.orders').getBoundingClientRect();
      const dock = document.querySelector('.dock').getBoundingClientRect();
      if (bottom > dock.top + 0.5 && right > dock.left && dock.right > document.querySelector('.orders').getBoundingClientRect().left) window.covered += 1;
    }, 30);
  });
  const note = page.locator('.dock').getByText(/^Magazines still loading/);
  await page.waitForTimeout(200);
  assert.equal(await note.count(), 0);
  // Magazines that hold a little more are the one way to have something to load without touching the page.
  await page.evaluate(async () => { (await import('/src/data/items.js')).ITEMS.m_light.rounds = 33; });
  await seen(note);
  const box = await note.boundingBox();
  assert.ok(box.height < 25, 'the note is on one line');
  await page.evaluate(() => window.toEnd()); // the end can be further down now
  await eventually(async () => await note.count() === 0, 'it is done', 200);
  await page.waitForTimeout(200);
  assert.ok(await page.evaluate(() => window.said) > 5);
  assert.deepEqual(await page.evaluate(() => [...window.moved]), []);
  if (width < 1000) assert.equal(await page.evaluate(() => window.covered), 0, 'the note covers nothing');
});

atAllSizes('a magazine that was tapped stays marked while it fills', () => ({ state: game(loading) }), async (page) => {
  const mag = magsInRig(page);
  await mag.click();
  const looks = () => mag.evaluate((node) => [node.getAttribute('aria-label'), node.classList.contains('picked-item')]);
  const [first, isMarked] = await looks();
  assert.ok(isMarked);
  await eventually(async () => (await looks())[0] !== first, 'another round is in');
  assert.equal((await looks())[1], true);
});

atAllSizes('a shotgun that is being filled is told of shells, not of magazines', () => ({ state: game((state) => {
  equipped('pump')(state);
  state.equipped.primary.loaded.rounds = 0;
  state.equipped.sidearm = null;
  state.loadout = { gear: {}, rig: [{ id: 'r_shell', n: 10 }], pack: [{ id: 'water', n: 1 }] };
  state.again = true;
  state.last = { out: true, map: 'blocks' };
}) }), async (page) => {
  await seen(page.locator('.dock').getByText(/^Still loading shells: 0:\d\d\. Go takes what is loaded\.$/));
  await seen(page.locator('.dock').getByText('Waiting for shells.'));
  assert.doesNotMatch(await page.locator('.dock').textContent(), /magazine/i);
});

atAllSizes('run again waits for magazines and says so', () => ({ state: game((state) => {
  loading(state);
  state.again = true;
  state.last = { out: true, map: 'blocks' };
}) }), async (page) => {
  await seen(page.locator('.dock').getByText('Waiting for magazines'));
});

atAllSizes('a level of Mag loading gained at home is announced once', () => ({
  init: () => {
    window.notes = [];
    new MutationObserver(() => {
      const text = document.querySelector('#note')?.textContent;
      if (text && window.notes.at(-1) !== text) window.notes.push(text);
    }).observe(document, { childList: true, subtree: true });
  },
  state: game((state) => {
    loading(state);
    state.skills.mags = SKILLS.mags.first - 3;
  }),
}), async (page) => {
  await seen(page.locator('#note').getByText('Mag loading 1'));
  await page.waitForTimeout(1500); // some more rounds
  assert.equal((await page.evaluate(() => window.notes)).length, 1);
});

// --- Loading on a run ---

const isLoading = ({ run, equipped: { primary } }) => run.phase === 'refill' && !run.leaving
  && primary.loaded.rounds === 30 && rigStacks(run.rig).some(({ id, rounds }) => id === 'm_light' && rounds.some((n) => n > 0 && n < 9));

atAllSizes('on a run the count climbs round by round in the rig and on the gun card', () => ({
  state: anyRunning(isLoading, equipped()),
}), async (page) => {
  assert.equal(await page.getByTestId('now').textContent(), 'Loading magazines');
  const look = () => page.evaluate(() => ({
    rig: [...document.querySelectorAll('.rig .grid-item')].filter((node) => /^Light mag/.test(node.getAttribute('aria-label'))).reduce((sum, node) => sum + Number(node.querySelector('.count').textContent), 0),
    card: Number(document.querySelector('.spare').textContent.match(/Mags:\s*(\d+)\/\d+/)[1]),
    places: ['.gun', '.loaded', '.spare', '.spare span', '.spare span:last-child', '.rig .grid', '.now'].map((part) => { const { left, top, height } = document.querySelector(part).getBoundingClientRect(); return [left, top, height].map(Math.round).join(); }).join(' '),
  }));
  const seenCounts = [];
  await eventually(async () => {
    const now = await look();
    if (now.rig !== seenCounts.at(-1)?.rig) seenCounts.push(now);
    return seenCounts.length > 4;
  }, 'the count climbs');
  assert.ok(seenCounts.every(({ rig, card }) => rig === card), JSON.stringify(seenCounts));
  assert.ok(seenCounts.every(({ rig }, i) => !i || (rig > seenCounts[i - 1].rig && rig - seenCounts[i - 1].rig <= 2)), JSON.stringify(seenCounts));
  assert.equal(new Set(seenCounts.map(({ places }) => places)).size, 1, 'nothing moves');
});

atAllSizes('the count on the gun card is as wide whatever is loaded', () => ({ state: anyRunning(isLoading, equipped()) }), async (page) => {
  await seen(runScreen(page));
  const widths = await page.evaluate(async () => {
    const { outOf } = await import('/src/ui/format.js');
    const real = document.querySelector('.loaded');
    return [1, 11, 28, 30].map((n) => {
      const node = real.cloneNode();
      node.textContent = outOf(n, 30);
      node.style.position = 'absolute';
      real.parentNode.append(node);
      return node.getBoundingClientRect().width.toFixed(1);
    });
  });
  assert.ok(Math.max(...widths) - Math.min(...widths) < 0.5, String(widths));
});

// --- Locks ---

const withLock = anyRunning(({ run }) => run.phase === 'walk' && run.t > 1 && run.containers.some(({ locked, area }) => locked && area === 0));

atAllSizes('a locked container has a padlock on the map, which is gone once it is open', () => ({ state: withLock }), async (page) => {
  const same = await page.evaluate(async () => {
    const { drawMap } = await import('/src/ui/mapCanvas.js');
    const { createFx, trackRunner } = await import('/src/ui/mapFx.js');
    performance.now = () => 5000; // the same moment for every picture
    const start = JSON.parse(localStorage.getItem('preserver.v2'));
    const picture = (change) => {
      const state = structuredClone(start);
      change(state.run.containers.find(({ locked, area }) => locked && area === 0));
      const canvas = Object.assign(document.createElement('canvas'), { width: 700, height: 500, ratio: 1 });
      const fx = createFx({ reduced: true });
      trackRunner(fx, state.at, state.run.pos, state.run.t);
      drawMap(canvas, state, fx);
      return canvas.toDataURL();
    };
    const [locked, unlocked, opened, plain] = [
      () => {}, (box) => { box.locked = false; }, (box) => { box.open = true; }, (box) => { Object.assign(box, { open: true, locked: false }); },
    ].map(picture);
    return { closed: locked === unlocked, opened: opened === plain };
  });
  assert.deepEqual(same, { closed: false, opened: true });
});

atAllSizes('the map says in words how many are locked, and nothing says what is in them', () => ({ state: withLock }), async (page) => {
  const { run } = await saved(page);
  const count = run.containers.filter(({ locked, area, open: isOpen }) => locked && area === 0 && !isOpen).length;
  assert.match(await page.locator('#map-facts li').first().textContent(), new RegExp(`\\. Locked: ${count}\\.`));
  for (const box of run.containers.filter(({ locked }) => locked)) assert.deepEqual(Object.keys(box).sort(), ['area', 'id', 'locked', 'open', 'type', 'x', 'y']);
});

atAllSizes('on the way out with only locks left the run screen says so', () => ({
  state: anyRunning(({ run }) => run.leaving === 'clear' && run.phase === 'walk' && !run.containers.some((box) => !box.room && isToOpen(run, box) && !run.skipped[box.area])
    && run.containers.some(({ locked, open: isOpen, area }) => locked && !isOpen && !run.skipped[area]) && !Object.values(run.skipped).includes('danger'), (state) => {
    equipped('lmg')(state);
    state.xp = 0;
    state.orders.deeper = 'never'; // or the runner goes into the office, which the pieces in the rest open
    state.equipped.tool = null;
    Object.assign(state.items, { m_light: 6, r_light: 400, medkit: 5 });
  }),
}), async (page) => {
  await seen(runScreen(page).getByText('Heading out: only locked ones left').first());
});

// --- Tools and strength ---

atAllSizes('a tool is shown by what it opens, on its tile and in storage', () => ({ state: game((state) => {
  state.equipped.tool = makeGear(state, state, 'tool1', 0);
  state.equipment.push(makeGear(state, state, 'tool2', 1));
}) }), async (page) => {
  const tile = page.locator('button.slot').filter({ hasText: /^Tool/ });
  assert.deepEqual(await tile.locator('.slot-stat > *').allTextContents(), ['Opens', 'crates, lockers']);
  await seen(page.getByRole('button', { name: /Opens: crates, lockers\./ }));
  await tab(page, 'Storage');
  await button(page, /^Uncommon Lockpicks/).click();
  const details = page.locator('#storage .details');
  assert.deepEqual(await details.locator('.stat').evaluateAll((nodes) => nodes.map((node) => [...node.children].map((part) => part.textContent))), [
    ['Opens', 'registers, file cabinets', '◆ other locks, worn: crates, lockers'],
    ['Extra Rare from locks', '22% chance', '▲ better, worn: None'],
  ]);
  assert.doesNotMatch(await details.textContent(), /search/i);
});

for (const width of [320, 360, 1280]) {
  test(`the stats of a better tool fit its tile and its details (${width})`, async () => {
    const { page, close, problems } = await open({ width, height: 800, state: game((state) => {
      state.equipped.tool = makeGear(state, state, 'tool2', 3);
      state.equipment.push(makeGear(state, state, 'tool3', 3));
    }) });
    /** The texts of these nodes that stick out of them or run into the one beside them. */
    const spills = (nodes) => nodes.evaluateAll((rows) => rows.filter((row) => {
      const inside = row.getBoundingClientRect();
      const boxes = [...row.children].filter((part) => part.textContent).map((part) => {
        const range = document.createRange();
        range.selectNodeContents(part);
        return range.getBoundingClientRect();
      });
      const isOut = boxes.some(({ left, right }) => left < inside.left - 1 || right > inside.right + 1);
      const isOver = boxes.some((a, i) => boxes.slice(i + 1).some((b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 2 && b.bottom > a.top + 2));
      return isOut || isOver;
    }).map((row) => row.textContent));
    try {
      await page.evaluate(() => document.fonts.ready);
      const tile = page.locator('button.slot').filter({ hasText: /^Tool/ });
      assert.match(await tile.textContent(), /Extra Rare from locks.*97% chance/);
      assert.deepEqual(await spills(tile.locator('.slot-stat')), []);
      await tab(page, 'Storage');
      await button(page, /^Epic Cutter/).click();
      const stats = page.locator('#storage .details .stat');
      assert.equal(await stats.count(), 2);
      assert.deepEqual(await spills(stats), []);
      await seen(page.getByText('Finds an extra Rare in locks more often'));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(problems, []);
    } finally {
      await close();
    }
  });
}

atAllSizes('gear says how much it slows this runner down, with their strength', () => ({ state: game((state) => {
  state.xp = levelXp(12);
  state.equipped.armor = makeGear(state, state, 'armor3', 0);
  state.equipped.boots = null;
  state.equipped.primary = makeGun(state, state, 'arifle', 0);
  train(state, { strength: 20 });
}) }), async (page) => {
  assert.equal(outfitText(await saved(page)), 'With this gear you walk 14% slower.');
  await seen(page.getByText('With this gear you walk 14% slower.'));
  await seen(page.getByRole('button', { name: /^Armor.*Walking: 14% slower\./ }));
  await button(page, /^Armor/).click();
  await seen(page.locator('.gear .details').getByText('14% slower'));
  await button(page, /^Go Market/).click();
  await seen(page.locator('.worn').getByRole('button', { name: /Walking: 14% slower/ }));
});

atAllSizes('a magazine with a single round in it says so', () => ({ state: game((state) => {
  state.items = { m_light: 1 };
  state.filled = { m_light: [1] };
}) }), async (page) => {
  await tab(page, 'Storage');
  await seen(page.getByText('Common, 1 round inside'));
});
