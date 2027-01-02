import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepRun } from '../../src/sim/run.js';
import { anyRunning, equipped, fillPack, game, levelXp, running, seedOf } from './games.js';
import {
  atBothSizes, button, eventually, KEY, open, runScreen, saved, seen, SIZES, snapshot, summary, tab,
} from './helpers.js';

const LONG = 20000; // ms, for what takes a whole run at high speed
// A free kit run that gets out, low on ammo, after a first container that takes a while, and one that does not.
const GOOD_SEED = seedOf(({ out, leaving }, events) => out && leaving === 'ammo' && events.find(({ type }) => type === 'opened').stacks > 3);
const BAD_SEED = seedOf(({ death, seconds }) => seconds > 60 && death?.cause === 'shot' && death.part === 'chest' && death.by === 'contractor');
// One that opens many more containers than a test waits for.
const LONG_SEED = seedOf(({ out, seconds }, events) => out && seconds > 200 && events.filter(({ type }) => type === 'opened').length > 12);

const reveal = (page) => page.getByRole('group', { name: 'Latest find' });
const nowLine = (page) => page.getByTestId('now').textContent();

/** Collects what the map draws: each text, each camera position and where each figure stands. */
function watchCanvas() {
  window.drawn = { texts: new Set(), cameras: new Set(), places: new Set() };
  const { fillText, setTransform, translate } = CanvasRenderingContext2D.prototype;
  Object.assign(CanvasRenderingContext2D.prototype, {
    fillText(text, ...rest) { window.drawn.texts.add(text); return fillText.call(this, text, ...rest); },
    setTransform(...matrix) { window.drawn.cameras.add(matrix.map((n) => n.toFixed(1)).join()); return setTransform.apply(this, matrix); },
    translate(x, y) { window.drawn.places.add(`${x.toFixed(1)},${y.toFixed(1)}`); return translate.call(this, x, y); },
  });
}
const drawn = (page, what) => page.evaluate((key) => [...window.drawn[key]], what);
const clearDrawn = (page) => page.evaluate(() => { for (const set of Object.values(window.drawn)) set.clear(); });

atBothSizes('a full run plays out with no input and ends in a summary', () => ({
  state: game(() => {}, GOOD_SEED), query: '?speed=60',
}), async (page) => {
  await button(page, /^Go/).click();
  await seen(runScreen(page));
  assert.equal(await button(page, /^Go/).count(), 0, 'the run screen takes the place of home');
  await seen(summary(page), LONG);
  await seen(page.getByRole('heading', { name: 'Back safe' }));
  assert.equal(await runScreen(page).isVisible(), false);

  await summary(page).getByRole('button', { name: 'Back home' }).click();
  await seen(page.getByRole('img', { name: 'Your runner' }));
  await button(page, /^Go/).click();
  await seen(runScreen(page));
});

atBothSizes('the run screen has no control that affects the run', () => ({
  state: running(({ run }) => run.phase === 'open'),
}), async (page) => {
  await seen(runScreen(page));
  // Items in the grids can be tapped to name them, which the taps below show to change nothing.
  const names = await page.locator('button:not(.grid-item), a, input, select, textarea, [tabindex]:not([tabindex="-1"], .grid-item), [contenteditable]')
    .evaluateAll((nodes) => nodes.filter((node) => node.getClientRects().length).map((node) => node.textContent.trim()));
  assert.deepEqual(names, ['Runner', 'Storage', 'Skills', 'Shop', 'Run again Off']);

  // Tapping everything there leaves the run exactly as if nobody had.
  const start = await saved(page);
  await page.getByRole('img', { name: /^Map/ }).click();
  // All at once, since they change with every find.
  await page.locator('.grid-item').evaluateAll((items) => items.forEach((item) => item.click()));
  await button(page, /^Run again/).click();
  const after = await snapshot(page);
  while (start.run.t < after.run.t - 0.01) stepRun(start);
  assert.deepEqual(after.run, start.run);
  assert.equal(after.again, true);
});

atBothSizes('nothing jumps while a run updates, on any tab', () => ({
  state: running(({ run }) => run.phase === 'open', (state) => {
    for (const id of ['beans', 'rice', 'water', 'paper', 'oil', 'bust', 'radio', 'phone', 'scrapm', 'seeds', 'coin', 'vase']) state.items[id] = 3;
  }, LONG_SEED),
  query: '?speed=15',
}), async (page, { width }) => {
  await page.setViewportSize({ width, height: 480 }); // short enough to scroll at both sizes
  for (const name of ['Runner', 'Storage', 'Skills', 'Shop']) {
    await tab(page, name);
    await page.evaluate(() => {
      scrollTo(0, 150);
      // The panels of the run screen, and the rows of Storage and Shop.
      const inView = [...document.querySelectorAll('.run > *, .run-side > *, .entries > li')].filter((node) => {
        const { top, bottom, height } = node.getBoundingClientRect();
        return height > 0 && bottom > 0 && top < innerHeight;
      });
      const places = () => [scrollY, ...inView.map((node) => Math.round(node.getBoundingClientRect().top))].join();
      window.watched = { from: scrollY, count: inView.length, places: new Set() };
      const look = () => {
        window.watched.places.add(places());
        window.watching = requestAnimationFrame(look);
      };
      look();
    });
    const before = await snapshot(page);
    const opened = ({ run }) => run.containers.filter(({ open: isOpen }) => isOpen).length;
    await eventually(async () => opened(await snapshot(page)) >= opened(before) + 2, `${name}: the run goes on`);
    const { from, count, places } = await page.evaluate(() => {
      cancelAnimationFrame(window.watching);
      return { ...window.watched, places: [...window.watched.places] };
    });
    assert.ok(from > 0 && count > 2, `${name} scrolls`);
    assert.equal(places.length, 1, `${name}: ${places.join(' | ')}`);
  }
  assert.ok(await snapshot(page).then(({ run }) => run), 'the run is still going');
});

/**
 * Presses at a point, does something, and lets go: with a finger on phone sizes, else with the mouse.
 * A finger that stays for half a second is a long press, not a tap, so `during` has to be quick.
 */
async function press(page, { x, y }, during) {
  if (!await page.evaluate(() => navigator.maxTouchPoints > 0)) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await during();
    return page.mouse.up();
  }
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await during();
  return session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** Lets a test change the game that is being played: the page's state is what it read from storage. */
function exposeGame() {
  const { parse } = JSON;
  JSON.parse = (...args) => {
    const value = parse(...args);
    if (value?.run) window.game ??= value;
    return value;
  };
}

/** Gives everything on the run screen its longest content, and waits until all of it shows. */
const crowd = (page) => page.evaluate(async () => {
  const { showLoot } = await import('/src/ui/lootbox.js');
  const { run, body: { parts } } = window.game;
  for (const part of Object.values(parts)) Object.assign(part, { bleed: 1, broken: true });
  for (const name of ['armR', 'armL', 'legR', 'legL']) Object.assign(parts[name], { hp: 0, zero: true, bleed: 2 });
  Object.assign(run.found, { cash: 123456, coins: 12 });
  run.t = 754;
  run.now = 'Fighting two shield contractors, a riot trooper, a scanner drone and an enforcer';
  run.leaving = 'supplies';
  showLoot(document.querySelector('.loot'), {
    type: 'identified', id: 'vinyl', n: 5, rarity: 1, kept: 2, left: 3,
    dropped: ['beans', 'scrapm', 'wire', 'photo'].map((id) => ({ id, n: 3 })),
  }, 'Crate');
  const shows = (selector, text) => document.querySelector(selector).textContent.includes(text);
  while (!(shows('.found', '12') && shows('.now', 'riot') && shows('.why-leaving', 'Heading') && shows('.vitals', 'Not working, heavy bleed, fracture'))) {
    await new Promise(requestAnimationFrame);
  }
});

const PLACES = ['.run-again .again', '.run-head', '.map-frame'];
const placesOf = (page) => page.evaluate((selectors) => selectors.map((selector) => {
  const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
  return { selector, x, y, width, height };
}), PLACES);

for (const [width, height] of [[320, 640], [360, 740], [375, 812], [812, 375], [1280, 800], [1280, 600]]) {
  for (const scrolled of [false, true]) {
    test(`nothing on the run screen can move run again or lose a tap on it (${width}×${height}${scrolled ? ', scrolled' : ''})`, async () => {
      const state = anyRunning(({ run }) => run.fight, equipped());
      const { page, close, problems } = await open({ width, height, state, init: exposeGame });
      try {
        await seen(runScreen(page));
        await page.evaluate(() => import('/src/ui/lootbox.js'));
        if (scrolled) await page.evaluate(() => scrollTo(0, 10));
        const heights = () => page.evaluate(() => ['.now-box', '.loot', '.vitals']
          .reduce((sum, selector) => sum + document.querySelector(selector).offsetHeight, 0));
        const [before, short] = [await placesOf(page), await heights()];
        const [{ x, y }] = before;
        await press(page, { x: x + 20, y: y + 2 }, () => crowd(page)); // at its very edge
        const after = await placesOf(page);
        assert.ok(await heights() > short + 20, 'the content did get longer');
        assert.deepEqual(after[0], before[0]);
        if (!scrolled) assert.deepEqual(after, before);
        assert.equal((await saved(page)).again, true, 'the tap counts');
        assert.deepEqual(problems, []);
      } finally {
        await close();
      }
    });
  }
}

atBothSizes('no tap is lost while a run updates', () => ({
  state: running(({ run }) => run.phase === 'open', (state) => { state.cash = 500; }, LONG_SEED),
  query: '?speed=20',
  init: exposeGame,
}), async (page) => {
  /** Presses a button and holds it until the runner has opened another container. */
  const slowTap = async (target) => {
    await target.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await target.boundingBox();
    await press(page, { x: x + width / 2, y: y + height / 2 }, () => page.evaluate(async () => {
      const opened = () => window.game.run.containers.filter(({ open: isOpen }) => isOpen).length;
      const before = opened();
      while (opened() === before) await new Promise(requestAnimationFrame);
    }));
  };
  await slowTap(button(page, /^Run again/));
  assert.equal((await saved(page)).again, true);
  await tab(page, 'Shop');
  await slowTap(button(page, /^Buy 1 Bandage/));
  const { items, cash } = await saved(page);
  assert.deepEqual([items.bandage, cash], [1, 495]);
});

atBothSizes('locked and dangerous areas are labelled', () => ({
  // Level 4 with the free kit: the gallery and the depot are open but too much for a pistol.
  state: running(({ run }) => run.phase === 'walk', (state) => { state.xp = 1200; }),
  init: watchCanvas,
}), async (page) => {
  await seen(runScreen(page));
  const { run: { skipped } } = await saved(page);
  assert.deepEqual([skipped[2], skipped[3]], ['danger', 'level']);
  const map = page.getByRole('img', { name: /^Map/ });
  const described = await map.evaluate((node) => document.getElementById(node.getAttribute('aria-describedby')).textContent);
  assert.match(described, /Ministry of Culture vaults: Opens at level 12/);
  assert.match(described, /Ration Depot 7: Too dangerous with this gear/);
  // On the map the words may be on more than one line.
  await eventually(async () => {
    const texts = (await drawn(page, 'texts')).join(' ');
    return /Opens at.* level 12/.test(texts) && /Too dangerous.* gear/.test(texts);
  }, 'both labels are drawn on the map');
});

atBothSizes('an area that a worn runner leaves halfway says that their wounds are why', () => ({
  state: anyRunning(({ run }) => run.leaving === 'worn' && run.phase === 'walk' && run.area !== null, (state) => {
    equipped()(state);
    state.items.medkit = 1;
  }),
  init: watchCanvas,
}), async (page) => {
  await seen(runScreen(page));
  await seen(runScreen(page).getByText('Heading out: hurt and out of medkits'));
  assert.match(await page.locator('#map-facts').textContent(), /: Too dangerous while hurt\./);
  await eventually(async () => /Too dangerous.* while.* hurt/.test((await drawn(page, 'texts')).join(' ')), 'the label is drawn');
});

atBothSizes('an area whose level was reached during the run says so', () => ({
  state: anyRunning(({ run, xp }) => run.skipped[1] === 'level' && run.phase === 'walk' && xp >= levelXp(2)),
  init: watchCanvas,
}), async (page) => {
  await seen(page.getByText('Level 2', { exact: true }));
  await seen(runScreen(page));
  const facts = await page.locator('#map-facts').textContent();
  assert.match(facts, /Shuttered gallery: Unlocked/);
  assert.match(facts, /Ration Depot 7: Opens at level 4/);
  assert.ok(!(await drawn(page, 'texts')).join(' ').includes('level 2'));
});

atBothSizes('the Now line changes and always says why the runner is leaving', () => ({
  state: running(({ run }) => run.phase === 'open', (state) => { state.again = false; }, GOOD_SEED), query: '?speed=20',
  // Collected from before the game starts, since at this speed a line is gone in a moment.
  init: () => {
    window.said = [];
    new MutationObserver(() => {
      const now = document.querySelector('[data-testid=now]');
      const why = document.querySelector('[data-testid=why]');
      if (!now?.textContent) return;
      const [text, reason] = [now.textContent, why.hidden ? '' : why.textContent];
      const last = window.said.at(-1);
      if (last?.[0] !== text || last[1] !== reason) window.said.push([text, reason]);
    }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  },
}), async (page) => {
  await seen(summary(page), LONG);
  const said = await page.evaluate(() => window.said);
  assert.match(said[0][0], /^Searching /);
  const lines = new Set(said.map(([now]) => now));
  const left = said.findIndex(([now]) => now.startsWith('Heading out'));
  const unexplained = said.slice(left).filter((line) => !line.join(' ').includes('Heading out: low on ammo'));
  assert.ok(lines.size > 5, `only ${[...lines]}`);
  assert.ok([...lines].some((line) => line.startsWith('Walking to')));
  assert.ok(lines.has('Heading out: low on ammo'));
  assert.deepEqual(unexplained, []);
  await seen(summary(page).getByText('Headed out: low on ammo'));
});

atBothSizes('a runner who finds every open area too dangerous says so, from Go to the summary', () => ({
  state: game((state) => { // hurt, but not enough to head home for it
    state.body.parts.chest.hp = 30;
    state.body.parts.head.hp = 13;
  }, 3),
}), async (page) => {
  await button(page, /^Go/).click();
  await seen(page.getByRole('status').getByText('Every open area looks too dangerous right now.'));
  await seen(runScreen(page).getByText('Heading out: every open area left is too dangerous'));
  await seen(page.getByRole('heading', { name: 'Back safe' }), LONG);
  await seen(summary(page).getByText('Headed out: every open area left was too dangerous'));
});

atBothSizes('while something else happens on the way out, the reason stays on screen', () => ({
  state: anyRunning(({ run }) => run.leaving && run.phase === 'open'),
}), async (page) => {
  assert.match(await nowLine(page), /^Searching /);
  assert.match(await page.getByTestId('why').textContent(), /^Heading out: /);
});

atBothSizes('death summary shows cause, part and hint, then offers the kit', () => ({
  state: running(({ run }) => run.t > 50, () => {}, BAD_SEED), query: '?speed=10',
}), async (page) => {
  await seen(page.getByRole('heading', { name: 'Your runner died' }), LONG);
  const { last } = await saved(page);
  assert.deepEqual(last.death, { cause: 'shot', part: 'chest', by: 'contractor', hint: 'No armor' });
  const card = summary(page);
  for (const text of ['Shot in the chest by a contractor', 'Chest', 'No armor']) await seen(card.getByText(text, { exact: true }));
  await seen(card.getByText(/^Lost: everything they carried and everything they wore/));
  await seen(card.getByText(/Common Pistol, Common Small backpack, Common Light boots/));
  await card.getByRole('button', { name: 'Take the free kit' }).click();
  assert.equal(await card.isVisible(), false);
  await seen(button(page, /^Go/));
  await seen(button(page, /Sidearm.*Common Pistol/));
});

atBothSizes('a death with no hint leaves it out, and offers Refill when a loadout is saved', () => {
  const state = anyRunning(({ run }) => run.fight && run.pack.stacks.length > 2, (home) => {
    equipped()(home);
    home.loadout = { gear: { primary: { id: 'arifle', rarity: 2 } }, rig: [{ id: 'm_light', n: 3 }, { id: 'bandage', n: 2 }], pack: [] }; // so that bleeding out has no hint either
    home.items.m_light = 9;
    home.equipment.push(structuredClone({ ...home.equipped.primary, uid: 900 }));
  });
  state.body.parts.chest.hp = 0.001; // the next hit there is the last
  return { state, query: '?speed=10' };
}, async (page) => {
  await seen(page.getByRole('heading', { name: 'Your runner died' }), LONG);
  assert.equal((await saved(page)).last.death.hint, null);
  assert.equal(await summary(page).getByText('What went wrong').count(), 0);
  assert.equal(await button(page, 'Take the free kit').isVisible(), false);
  await summary(page).getByRole('button', { name: 'Refill' }).click();
  await seen(button(page, /Primary.*Rare Assault rifle/));
});

/** About to identify the last thing in a container. */
const searching = ({ run }) => run.phase === 'identify' && run.search.next === run.search.stacks.length - 1;

atBothSizes('loot reveal never delays the run', () => ({
  state: running(searching, () => {}, 2),
}), async (page) => {
  const before = await snapshot(page);
  await seen(reveal(page).locator('.hero'));
  await eventually(async () => !/^Searching/.test(await nowLine(page)), 'the runner moves on', 10);
  const during = await snapshot(page);
  // Every tenth of a second that passed was played, and nothing else happened.
  assert.equal(Math.round((during.run.t - before.run.t) * 10), Math.round((during.at - before.at) / 100));
  while (before.run.t < during.run.t - 0.01) stepRun(before);
  assert.deepEqual(during.run, before.run);
  const box = await reveal(page).boundingBox();
  for (const other of [page.getByRole('img', { name: /^Map/ }), page.getByTestId('now')]) {
    const { x, y, width, height } = await other.boundingBox();
    assert.ok(x >= box.x + box.width || box.x >= x + width || y >= box.y + box.height || box.y >= y + height, 'the reveal covers nothing');
  }
});

/** Plays some ticks and returns the events. */
function play(state, ticks) {
  const events = [];
  for (let n = 0; n < ticks && state.run; n++) events.push(...stepRun(state));
  return events;
}

atBothSizes('a swap names what was dropped and what was kept', () => {
  const state = anyRunning((at) => {
    if (!searching(at)) return false;
    fillPack(at);
    return play(structuredClone(at), 30).some(({ dropped }) => dropped?.length);
  }, equipped()); // where there is something better than Common to swap for
  return { state };
}, async (page) => {
  await seen(reveal(page).getByText(/^Swapped .+ for .+/));
});

atBothSizes('the reveal names every item dropped and what was left of a stack', () => ({}), async (page) => {
  const text = await page.evaluate(async () => {
    const { showLoot } = await import('/src/ui/lootbox.js');
    const node = document.createElement('div');
    const texts = [
      { id: 'vinyl', n: 2, rarity: 1, kept: 2, left: 0, dropped: [{ id: 'beans', n: 1 }, { id: 'scrapm', n: 3 }] },
      { id: 'badge', n: 5, rarity: 0, kept: 2, left: 3, dropped: [] },
      { id: 'cloth', n: 1, rarity: 0, kept: 0, left: 1, dropped: [] },
    ].map((find) => {
      showLoot(node, { type: 'identified', ...find }, 'Crate');
      return node.textContent;
    });
    return texts.join(' | ');
  });
  assert.match(text, /Vinyl record ×2, UncommonSwapped Canned beans and Scrap metal ×3 for it/);
  assert.match(text, /Enforcer badge ×2, Common, 3 left behind, no room/);
  assert.match(text, /Cloth scraps, Common, left behind, no room/);
});

atBothSizes('after a long batch the reveal names the latest find and its container, or a good one for a while', () => ({}), async (page) => {
  const { wrong, count, held } = await page.evaluate(async () => {
    const { runView } = await import('/src/ui/runView.js');
    const { showLoot } = await import('/src/ui/lootbox.js');
    const { isGood } = await import('/src/ui/gridView.js');
    const { CONTAINERS } = await import('/src/data/maps.js');
    const { newState } = await import('/src/state/state.js');
    const { go } = await import('/src/sim/home.js');
    const { stepRun } = await import('/src/sim/run.js');
    const STAYS = 2000; // ms a good find stays
    let clock = 0;
    performance.now = () => clock;
    const line = document.createElement('div');
    const result = { wrong: [], count: 0, held: 0 };
    for (let seed = 1; seed <= 20; seed++) {
      const state = newState(seed, 0);
      go(state, 'blocks');
      const view = runView({ state, time: () => 0, speed: 1 });
      let source = null; // of the container or drops at hand
      const names = {}; // of the containers opened, since one goes on after a fight
      let shown = null; // the find in view, and `since` when
      let meanwhile = []; // what was found while a good one stayed
      let latest = null;
      while (state.run) {
        const events = [];
        const finds = [];
        for (let n = 0; n < 200 && state.run; n++) {
          for (const event of stepRun(state)) {
            events.push(event);
            const { type, kind, cash, coins, stacks, rarity, dropped } = event;
            if (type === 'opened') source = names[event.container] = CONTAINERS[kind].name;
            if (type === 'identified' && event.from !== null) source = names[event.from];
            if (type === 'looted') source = 'Dropped by guards';
            if (type !== 'identified' && !cash && !coins && stacks !== 0) continue;
            showLoot(line, event, source);
            finds.push({ text: line.textContent, stays: isGood(rarity) || dropped?.length > 0 });
          }
        }
        if (!state.run) break;
        clock += 700;
        view.play(events);
        latest = finds.at(-1) ?? latest;
        if (!latest) continue; // a hint is there until the first find
        const { textContent: text } = view.querySelector('.loot');
        const stayed = shown?.stays && clock - shown.since < STAYS;
        // When its time is up, one of what was found meanwhile takes its place.
        const allowed = [latest, ...finds.filter(({ stays }) => stays), ...(shown?.stays ? meanwhile : []), ...(stayed ? [shown] : [])];
        const named = allowed.find((find) => find.text === text);
        result.count += 1;
        if (!named) result.wrong.push(`${text} and not ${latest.text}`);
        else if (named !== latest) result.held += 1;
        if (text !== shown?.text) {
          shown = { ...named, text, since: clock };
          meanwhile = [];
        }
        meanwhile.push(...finds);
      }
    }
    return result;
  });
  assert.ok(count > 50, `${count} batches`);
  assert.ok(held > 0, 'no good find stayed');
  assert.deepEqual(wrong, []);
});

atBothSizes('the map shows a container as empty only if it is', () => ({
  state: running(({ run }) => run.phase === 'walk'),
}), async (page) => {
  const effects = await page.evaluate(async () => {
    const { createFx, playEvents } = await import('/src/ui/mapFx.js');
    const state = JSON.parse(localStorage.getItem('preserver.v2'));
    const [{ id }] = state.run.containers;
    return [[2, 0], [0, 0], [2, 90]].map(([stacks, cash]) => {
      const fx = createFx({ reduced: false });
      playEvents(fx, state, [{ type: 'opened', container: id, kind: 'crate', stacks, cash, coins: 0 }]);
      return fx.list.filter(({ kind }) => kind === 'burst').map(({ empty }) => empty);
    });
  });
  assert.deepEqual(effects, [[], [true], [false]]);
});

atBothSizes('names of areas are drawn under guards, containers and the runner, so that none is hidden', () => ({
  state: anyRunning(({ run }) => run.fight),
}), async (page) => {
  const order = await page.evaluate(async () => {
    const { drawMap } = await import('/src/ui/mapCanvas.js');
    const { createFx, trackRunner } = await import('/src/ui/mapFx.js');
    const state = JSON.parse(localStorage.getItem('preserver.v2'));
    const { run } = state;
    const canvas = Object.assign(document.createElement('canvas'), { width: 1000, height: 700, ratio: 1 }); // all of the map, with every name
    const x = canvas.getContext('2d');
    const steps = [];
    const { translate, fillText } = x;
    x.translate = (...at) => { steps.push(at.join()); translate.apply(x, at); };
    x.fillText = (...args) => { steps.push('name'); fillText.apply(x, args); };
    const fx = createFx({ reduced: false, clock: () => state.at });
    trackRunner(fx, state.at, run.pos);
    drawMap(canvas, state, fx);
    const places = (list) => list.map((at) => steps.indexOf(at.join()));
    const names = steps.flatMap((step, i) => (step === 'name' ? [i] : []));
    return {
      // Inner rooms are not drawn yet.
      containers: places(run.containers.filter(({ room }) => !room).map(({ x: left, y }) => [left, y])),
      guards: places(run.groups.filter(({ room }) => !room).flatMap((group) => group.guards.map((_, i) => fx.guards[`${group.id}:${i}`].spot))),
      names,
      runner: steps.lastIndexOf(run.pos.join()),
    };
  });
  assert.ok(order.names.length > 0 && order.guards.length > 0);
  assert.ok(![...order.containers, ...order.guards, order.runner].includes(-1), 'everything is drawn');
  assert.ok(Math.max(...order.names) < Math.min(...order.containers, ...order.guards, order.runner), JSON.stringify(order));
});

/** Where the dashed line on the map leads, and the way of the run it belongs to. */
const drawnWay = (page) => page.evaluate(async () => {
  const { drawMap } = await import('/src/ui/mapCanvas.js');
  const { createFx, trackRunner } = await import('/src/ui/mapFx.js');
  const { MAPS } = await import('/src/data/maps.js');
  const state = JSON.parse(localStorage.getItem('preserver.v2'));
  const { run } = state;
  const canvas = Object.assign(document.createElement('canvas'), { width: 1000, height: 700, ratio: 1 });
  const x = canvas.getContext('2d');
  const lines = [];
  let line = null;
  let isDashed = false;
  const { setLineDash, beginPath, moveTo, lineTo, stroke } = x;
  x.setLineDash = (dashes) => { isDashed = dashes.length > 0; setLineDash.call(x, dashes); };
  x.beginPath = () => { line = []; beginPath.call(x); };
  x.moveTo = (...at) => { line.push(at); moveTo.apply(x, at); };
  x.lineTo = (...at) => { line.push(at); lineTo.apply(x, at); };
  x.stroke = (...args) => { if (isDashed && line.length) lines.push(line); stroke.apply(x, args); };
  const fx = createFx({ reduced: true, clock: () => state.at });
  trackRunner(fx, state.at, run.pos);
  drawMap(canvas, state, fx);
  const target = run.containers.find(({ id }) => id === run.target);
  const isWay = ([from]) => from.join() === run.pos.join(); // roads are dashed too
  return { lines: lines.filter(isWay), pos: run.pos, goal: target ? [target.x, target.y] : MAPS[run.map].exit, way: run.way?.points };
});

atBothSizes('the dashed line goes across and then up or down to the next container', () => ({
  state: running(({ run }) => run.phase === 'walk' && run.target !== null && !run.leaving),
}), async (page) => {
  const { lines, pos, goal } = await drawnWay(page);
  assert.deepEqual(lines, [[pos, [goal[0], pos[1]], goal]]);
});

atBothSizes('the dashed line goes round guards where the runner will', () => ({
  state: anyRunning(({ run }) => run.phase === 'walk' && run.leaving && run.way?.points.length > 2),
}), async (page) => {
  const { lines, pos, goal, way } = await drawnWay(page);
  assert.deepEqual(lines, [[pos, ...way]]);
  assert.deepEqual(way.at(-1), goal);
  assert.notDeepEqual(way.at(-2), [goal[0], pos[1]], 'not the usual way');
});

atBothSizes('names of areas never overlap, wherever the runner is', () => ({ state: anyRunning(({ run }) => run.phase === 'walk') }), async (page) => {
  const { most, clashes } = await page.evaluate(async () => {
    const { drawMap } = await import('/src/ui/mapCanvas.js');
    const { createFx, trackRunner } = await import('/src/ui/mapFx.js');
    const { MAPS } = await import('/src/data/maps.js');
    const state = JSON.parse(localStorage.getItem('preserver.v2'));
    const { ground: [, , w, h] } = MAPS[state.run.map];
    const map = document.querySelector('canvas').getBoundingClientRect();
    const canvas = Object.assign(document.createElement('canvas'), { width: map.width, height: map.height, ratio: 1 });
    const x = canvas.getContext('2d');
    const { fillRect } = x;
    let boxes = [];
    x.fillRect = (...box) => { if (x.fillStyle === 'rgba(7, 9, 10, 0.78)') boxes.push(box); fillRect.apply(x, box); };
    const clash = ([ax, ay, aw, ah], [bx, by, bw, bh]) => ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah;
    let [count, found] = [0, 0];
    for (let px = 0; px <= w; px += 4) {
      for (let py = 0; py <= h; py += 4) {
        const fx = createFx({ reduced: true, clock: () => state.at });
        state.run.pos = [px, py];
        trackRunner(fx, state.at, state.run.pos);
        boxes = [];
        drawMap(canvas, state, fx);
        count = Math.max(count, boxes.length);
        found += boxes.some((a, i) => boxes.slice(i + 1).some((b) => clash(a, b))) ? 1 : 0;
      }
    }
    return { most: count, clashes: found };
  });
  assert.ok(most >= 3, `names are found: ${most}`);
  assert.equal(clashes, 0);
});

atBothSizes('reduced motion turns off shake and bursts', () => ({
  state: running(({ run }) => run.phase === 'walk' && run.t > 1), init: watchCanvas,
}), async (page) => {
  // What happens on the map, with motion and without.
  const kinds = (reduced) => page.evaluate(async (still) => {
    const { createFx, playEvents } = await import('/src/ui/mapFx.js');
    const state = JSON.parse(localStorage.getItem('preserver.v2'));
    const fx = createFx({ reduced: still });
    const [{ id }] = state.run.containers;
    playEvents(fx, state, [
      { type: 'opened', container: id, kind: 'crate', stacks: 1, cash: 0, coins: 0 },
      { type: 'identified', from: id, id: 'beans', n: 1, rarity: 0, kept: 1, left: 0, dropped: [] },
      { type: 'fight', group: state.run.groups[0].id },
      { type: 'shot', from: 0, to: 'runner', hit: true, crit: false, dmg: 14 },
    ]);
    return { kinds: [...new Set(fx.list.map(({ kind }) => kind))], shake: fx.shake };
  }, reduced);
  const lively = await kinds(false);
  const calm = await kinds(true);
  assert.ok(lively.shake > 0 && lively.kinds.includes('burst'));
  assert.ok(calm.shake === 0 && !calm.kinds.includes('burst'));
  assert.ok(calm.kinds.includes('number'), 'damage is still shown');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await clearDrawn(page);
  await page.waitForTimeout(800);
  assert.ok((await drawn(page, 'places')).length > 5, 'the runner still moves');
});

/** Whether a fight starts at once and hurts the runner while the test looks, from half a second on. */
function isHitSoon(state) {
  const copy = structuredClone(state);
  const now = play(copy, 6);
  return now.some(({ type }) => type === 'fight') && play(copy, 8).some(({ type, to, dmg }) => type === 'shot' && to === 'runner' && dmg > 0);
}

for (const reduced of [true, false]) {
  atBothSizes(`the map ${reduced ? 'holds still' : 'shakes'} in a fight ${reduced ? 'with reduced motion' : 'otherwise'}`, () => ({
    // Reduced: in a fight, where the runner stands still. Otherwise: about to walk into one.
    state: anyRunning((state) => (reduced
      ? state.run.fight?.t > 0.2
      : state.run.phase === 'walk' && isHitSoon(state))),
    init: watchCanvas,
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  }), async (page) => {
    await seen(runScreen(page));
    await clearDrawn(page);
    await page.waitForTimeout(1500);
    const { length } = await drawn(page, 'cameras');
    // One camera for the map and one for what is drawn over it.
    if (reduced) assert.ok(length <= 2, `${length} cameras`);
    else assert.ok(length > 8, `${length} cameras`);
  });
}

atBothSizes('a message says so when a run ends while another tab is open, and the summary waits', () => ({
  state: running(({ run }) => run.target === 'exit' && run.timer < 3, () => {}, GOOD_SEED),
}), async (page) => {
  await tab(page, 'Shop');
  await seen(page.getByRole('status').getByText(/^Your runner is back safe/));
  await tab(page, 'Runner');
  await seen(summary(page));
});

atBothSizes('a summary that came up while another tab was open starts at its top', () => ({
  state: running(({ run }) => run.target === 'exit' && run.timer < 3, () => {}, GOOD_SEED),
}), async (page, { width }) => {
  await seen(runScreen(page));
  await page.setViewportSize({ width, height: 480 }); // short enough to scroll at both sizes
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  assert.ok(await page.evaluate(() => scrollY) > 0, 'the run screen can scroll');
  await tab(page, 'Shop');
  await seen(page.getByRole('status').getByText(/^Your runner is back safe/));
  await tab(page, 'Runner');
  const { y } = await page.getByRole('heading', { name: 'Back safe' }).boundingBox();
  const header = await page.locator('#status').boundingBox();
  assert.ok(y >= header.y + header.height, `the heading is at ${y}, under the header`);
  assert.ok(y < 200, `the heading is at ${y}`);
});

atBothSizes('the offer after a death follows what was bought since', () => ({
  state: running(({ run }) => run.t > 50, (state) => {
    state.cash = 9000;
    state.items.r_pistol = 60;
  }, BAD_SEED),
  query: '?speed=10',
}), async (page) => {
  await seen(page.getByRole('heading', { name: 'Your runner died' }), LONG);
  await seen(button(page, 'Take the free kit').last());
  await tab(page, 'Shop');
  await button(page, /^Buy 1 Common Pistol for/).click();
  await tab(page, 'Runner');
  await seen(page.getByRole('heading', { name: 'Your runner died' }));
  assert.equal(await summary(page).getByRole('button', { name: 'Take the free kit' }).count(), 0);
  await summary(page).getByRole('button', { name: 'Back home' }).click();
  await seen(button(page, /^Go/));
});

/** Notes whether the map is blank whenever it was resized, just before the screen shows it. */
function watchBlanks() {
  window.blanks = [];
  document.addEventListener('DOMContentLoaded', () => setTimeout(() => {
    const canvas = document.querySelector('canvas.map');
    new ResizeObserver(() => { // made after the game's own, so it runs after it
      if (!canvas.clientWidth) return;
      const [, , , alpha] = canvas.getContext('2d').getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data;
      window.blanks.push(alpha === 0);
    }).observe(canvas);
  }, 300));
}

atBothSizes('the map is never blank after a resize or on coming back to the tab', () => ({
  state: running(({ run }) => run.phase === 'open'), init: watchBlanks,
}), async (page, { width, height }) => {
  await seen(runScreen(page));
  await eventually(() => page.evaluate(() => window.blanks.length > 0), 'the map is watched');
  await page.evaluate(() => { window.blanks = []; });
  for (const [w, h] of [[width + 40, height], [width, height - 60], [width, height]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(80);
  }
  await tab(page, 'Storage');
  await page.waitForTimeout(80);
  await tab(page, 'Runner');
  await page.waitForTimeout(80);
  const blanks = await page.evaluate(() => window.blanks);
  assert.ok(blanks.length >= 3, `${blanks.length} resizes`);
  assert.ok(!blanks.includes(true), blanks.join());
});

const MARK = 'preserver.summary';
const markOf = (page) => page.evaluate((key) => sessionStorage.getItem(key), MARK);

/** Opens the game in a second browser tab, which takes it over, and closes that again. */
async function playElsewhere(page) {
  const second = await page.context().newPage();
  await second.goto(page.url());
  await seen(second.getByRole('navigation'));
  await seen(page.locator('#elsewhere'));
  await second.close();
}

atBothSizes('a summary is still there after the game was open in another browser tab', () => ({
  state: running(({ run }) => run.target === 'exit' && run.timer < 1, () => {}, GOOD_SEED),
}), async (page) => {
  await seen(summary(page));
  await playElsewhere(page);
  await page.locator('#elsewhere').click();
  await page.waitForTimeout(250);
  assert.ok(await summary(page).isVisible());
  await summary(page).getByRole('button', { name: 'Back home' }).click();
  assert.equal(await markOf(page), null);
});

atBothSizes('a summary goes, for good, if another browser tab has played a run since', () => ({
  state: running(({ run }) => run.target === 'exit' && run.timer < 1, () => {}, GOOD_SEED),
}), async (page) => {
  await seen(summary(page));
  const mark = await markOf(page);
  assert.ok(mark);
  await playElsewhere(page);
  const playMore = () => page.evaluate((key) => {
    const state = JSON.parse(localStorage.getItem(key));
    state.last.seconds += 7;
    localStorage.setItem(key, JSON.stringify(state));
  }, KEY);
  await playMore();
  await page.locator('#elsewhere').click();
  await seen(button(page, /^Go/));
  assert.equal(await summary(page).isVisible(), false);
  assert.equal(await markOf(page), null, 'nothing is left to show');

  // A mark left for another run does not bring this one up.
  await page.evaluate(([key, value]) => sessionStorage.setItem(key, value), [MARK, mark]);
  await page.reload();
  await seen(button(page, /^Go/));
  assert.equal(await summary(page).isVisible(), false);
});

atBothSizes('a summary survives one reload, and an old one is not shown', () => ({
  state: running(({ run }) => run.target === 'exit' && run.timer < 1, () => {}, GOOD_SEED),
}), async (page) => {
  await seen(summary(page));
  await page.reload();
  await seen(summary(page));
  await summary(page).getByRole('button', { name: 'Back home' }).click();
  await page.reload();
  await seen(button(page, /^Go/));
  assert.equal(await summary(page).isVisible(), false);
});

atBothSizes('with run again on, the summary is short and the next run takes over', () => ({
  state: running(({ run }) => run.target === 'exit' && run.timer < 1, (state) => {
    state.again = true;
    state.orders.leaveAt = 0;
    Object.assign(state.items, { medkit: 9, bandage: 9, tourniquet: 9, splint: 9, surgery: 9, painkiller: 9 });
  }, GOOD_SEED),
}), async (page) => {
  await seen(page.getByText(/^Back safe/).first());
  assert.equal(await page.getByRole('heading', { name: 'Back safe' }).isVisible(), false, 'no full summary');
  await eventually(async () => (await snapshot(page)).run?.t > 0, 'the next run starts by itself');
  await seen(runScreen(page));
  await seen(reveal(page).getByText(/^Last run: back safe/));
});

atBothSizes('a run at very high speed leaves no backlog of effects', () => ({
  state: game(() => {}, GOOD_SEED), query: '?speed=300',
}), async (page) => {
  const most = await page.evaluate(async () => {
    const { createFx, playEvents } = await import('/src/ui/mapFx.js');
    const { newState } = await import('/src/state/state.js');
    const { go } = await import('/src/sim/home.js');
    const { stepRun } = await import('/src/sim/run.js');
    const state = newState(3, 0);
    go(state, 'blocks');
    const events = [];
    while (events.length < 400) events.push(...Array.from({ length: 50 }, () => stepRun(state)).flat(), { type: 'shot', from: 'runner', to: 0, hit: true, dmg: 1 });
    const fx = createFx({ reduced: false });
    playEvents(fx, state, events);
    return { count: fx.list.length, last: Math.max(...fx.list.map(({ at }) => at)) - performance.now() };
  });
  assert.ok(most.count <= 40, `${most.count} effects`);
  assert.ok(most.last < 1000, `the last starts in ${most.last} ms`);
  await button(page, /^Go/).click();
  await seen(summary(page), LONG);
});

atBothSizes('nothing is drawn while another tab is open', () => ({
  state: running(({ run }) => run.phase === 'open'), init: watchCanvas,
}), async (page) => {
  await seen(runScreen(page));
  await eventually(async () => (await drawn(page, 'cameras')).length > 0, 'the map is drawn');
  await tab(page, 'Storage');
  await page.waitForTimeout(100);
  await clearDrawn(page);
  await page.waitForTimeout(400);
  assert.deepEqual(await drawn(page, 'cameras'), []);
  await tab(page, 'Runner');
  await eventually(async () => (await drawn(page, 'cameras')).length > 0, 'it starts again');
});

atBothSizes('the live region speaks up for a fight and not for every step', () => ({
  state: running(({ run }) => run.t > 5, () => {}, GOOD_SEED), query: '?speed=20',
}), async (page) => {
  await page.evaluate(() => {
    window.said = [];
    const region = document.querySelector('#runner > [role=status]');
    new MutationObserver(() => window.said.push(region.textContent)).observe(region, { subtree: true, childList: true, characterData: true });
  });
  await seen(summary(page), LONG);
  const said = (await page.evaluate(() => window.said)).filter(Boolean);
  assert.ok(said.some((text) => text.startsWith('Fighting ')), said.join(' | '));
  assert.ok(said.includes('Heading out: low on ammo'), said.join(' | '));
  assert.match(said.at(-1), /^Back safe/);
  assert.ok(!said.some((text) => /^(Walking|Searching)/.test(text)));
});

atBothSizes('the live region speaks again when the next fight sounds the same', () => ({}), async (page) => {
  const said = await page.evaluate(async () => {
    const { announcer } = await import('/src/ui/announcer.js');
    const { region, say } = announcer();
    const changes = [];
    new MutationObserver(() => changes.push(region.textContent.trim())).observe(region, { subtree: true, childList: true, characterData: true });
    const state = { run: { now: 'Fighting a scanner drone', fight: {} }, last: null };
    const hurt = { type: 'hurt', part: 'chest', injuries: ['lightBleed'] };
    for (const events of [[{ type: 'fight' }], [], [{ type: 'fight' }], [hurt], [hurt], [{ type: 'hurt', part: 'chest', injuries: [] }], [{ type: 'fight' }]]) {
      say(events, state);
      await new Promise((resolve) => { setTimeout(resolve); });
    }
    return changes;
  });
  const fight = 'Fighting a scanner drone';
  assert.deepEqual(said, [fight, fight, 'Hurt: light bleed, chest', fight]);
});

/** The kinds of guards in the fight, in order. */
const guardsOf = ({ groups, fight }) => groups.find(({ id }) => id === fight.group).guards.map(({ kind }) => kind).sort();
const isOneKind = (kinds) => new Set(kinds).size === 1;

/** A runner with every kind of injury, a full backpack of long names and a long fight ahead. */
const crowded = (isWanted = () => true) => {
  const state = anyRunning(({ run }) => run.fight && isWanted(guardsOf(run)), equipped('ashotgun'));
  fillPack(state);
  const { parts } = state.body;
  Object.assign(parts.armR, { hp: 0, zero: true, bleed: 2, broken: true });
  Object.assign(parts.legL, { hp: 20, bleed: 1, broken: true });
  Object.assign(state.run.found, { cash: 123456, coins: 12 });
  state.run.leaving = 'supplies';
  return state;
};

for (const width of [320, 768, 1000, 1024, ...SIZES.map((size) => size.width)]) {
  test(`the run screen fits (${width} wide)`, async () => {
    const { page, close, problems } = await open({ width, height: 800, state: crowded() });
    try {
      await seen(runScreen(page));
      const { wide, cut } = await page.evaluate(() => ({
        wide: document.documentElement.scrollWidth - innerWidth,
        cut: [...document.querySelectorAll('.run *')]
          .filter((node) => node.childElementCount === 0 && node.scrollWidth > node.clientWidth + 1 && node.clientWidth > 1)
          .map((node) => node.textContent),
      }));
      assert.ok(wide <= 0, `${wide} px too wide`);
      assert.deepEqual(cut, []);
      assert.deepEqual(problems, []);
    } finally {
      await close();
    }
  });
}

for (const [width, height, isWanted, who = ''] of [
  [375, 812], [812, 375], [667, 375], [568, 320, isOneKind, ', guards of one kind'],
  [568, 320, (kinds) => `${kinds}` === 'enforcer,enforcer,riot', ', a riot trooper and two enforcers'],
]) {
  test(`the map and the Now line are in view, the gun can be scrolled to, and run again covers none of them (${width}×${height}${who})`, async () => {
    const { page, close, problems } = await open({ width, height, state: crowded(isWanted) });
    try {
      await seen(runScreen(page));
      const top = await page.locator('#status').evaluate((node) => node.getBoundingClientRect().bottom);
      const bottom = await page.locator('#tabs').evaluate((node) => node.getBoundingClientRect().top);
      const bar = await page.locator('.run-again').boundingBox();
      for (const part of ['.map-frame', '.now-box', '.gun']) {
        if (part === '.gun') await page.evaluate(() => document.querySelector('.gun').scrollIntoView({ block: 'center' }));
        const box = await page.locator(part).boundingBox();
        assert.ok(box.y >= top && box.y + box.height <= bottom, `${part} is from ${box.y} to ${box.y + box.height}, not within ${top} to ${bottom}`);
        assert.ok(box.x + box.width <= bar.x || box.y + box.height <= bar.y, `run again covers ${part}`);
      }
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(wide <= 0, `${wide} px too wide`);
      assert.deepEqual(problems, []);
    } finally {
      await close();
    }
  });
}

for (const [width, height] of [[320, 640], [360, 640], [375, 812], [1280, 800]]) {
  test(`the map's name is shown in full at very large finds (${width}×${height})`, async () => {
    const state = crowded();
    Object.assign(state.run, { t: 3599 });
    Object.assign(state.run.found, { cash: 999999, coins: 12 });
    const { page, close, problems } = await open({ width, height, state });
    try {
      await seen(runScreen(page));
      const { needs, has, isShown, text, found } = await page.evaluate(() => {
        const name = document.querySelector('.run-head h2');
        const isShown = name.getClientRects().length > 0 && getComputedStyle(name).position !== 'absolute';
        return { needs: isShown ? name.scrollWidth : 0, has: name.clientWidth, isShown, text: name.textContent, found: document.querySelector('.found').textContent };
      });
      assert.ok(needs <= has, `the name needs ${needs} px and has ${has}`);
      assert.equal(isShown, width >= 700, 'on a phone health and rounds are in its place');
      assert.ok(text.length > 3, 'it is still the heading');
      assert.match(found, /\$999k/);
      assert.deepEqual(problems, []);
    } finally {
      await close();
    }
  });
}

for (const width of [1000, 1024, 1280]) {
  test(`run again stays at the top while its own text wraps (${width} wide)`, async () => {
    const { page, close, problems } = await open({ width, height: 800, state: anyRunning(({ run }) => run.t > 5) });
    try {
      await seen(runScreen(page));
      const again = page.locator('.run-again .again');
      const reason = page.locator('.run-again .again-reason');
      const place = () => again.evaluate((node) => {
        const { x, y } = node.getBoundingClientRect();
        return [x, y];
      });
      const before = await place();
      const single = (await reason.boundingBox()).height;
      // Read before the next update puts the real text back.
      const [after, tall] = await page.evaluate(() => {
        const node = document.querySelector('.run-again .again-reason');
        node.textContent = 'Run again is off. Short of extended light magazine ×2, light rounds ×120 and tourniquet ×1.';
        const { x, y } = document.querySelector('.run-again .again').getBoundingClientRect();
        return [[x, y], node.getBoundingClientRect().height];
      });
      assert.ok(tall > single + 15, 'the text did wrap');
      assert.deepEqual(after, before);
      assert.deepEqual(problems, []);
    } finally {
      await close();
    }
  });
}
