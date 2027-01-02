// The run screen: the map, where containers open, and beside or below it what the runner has. There is nothing to press
// here but run again, since the runner decides everything.

import { MAPS } from '../data/maps.js';
import { leavingText, whatIsLeft } from '../sim/nowText.js';
import { isOutside } from '../sim/rooms.js';
import { titleOf } from '../sim/search.js';
import { areaStatus } from '../sim/watch.js';
import { againButton } from './againButton.js';
import { el, setText, show } from './dom.js';
import { duration, number, shortMoney } from './format.js';
import { isGood, pickedLine } from './gridView.js';
import { icon } from './icons.js';
import { showLoot } from './lootbox.js';
import { drawMap, fitCanvas } from './mapCanvas.js';
import { largerAt, projection, settledOn } from './mapCamera.js';
import { createFx, playEvents, standsAt, trackRunner } from './mapFx.js';
import { nearest, placeWindow } from './mapWindow.js';
import { boxWindow, conditionLine, gunPanel, LARGEST, packPanel, rigPanel, vitals, wornPanel } from './runPanels.js';
import { summaryLine } from './summary.js';

const BEHIND = 220; // ms the map is behind the game, so that there is always a next step to move to
const MOST_FINDS = 3; // the latest of a batch that are seen moving
const STAYS = 2000; // ms a good find stays named, whatever else is found
const LINGER = 1000; // ms that a container stays open after the last item, for that to be seen going
const CLEAR = 4; // map units, as large as figures are drawn, that a window that is done with keeps from the runner
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');

/** Where on the map something is searched: a container, or the place where guards were. */
function spotOf(run, { from, group }) {
  const { x, y } = from === null ? run.groups.find(({ id }) => id === group) : run.containers.find(({ id }) => id === from);
  return [x, y];
}

/** The map, the same facts in words, and `box`, the window of what is searched. */
function mapPanel(ctx, box) {
  const facts = el('ul', { class: 'hidden-text', id: 'map-facts' });
  const canvas = el('canvas', { class: 'map', role: 'img', 'aria-describedby': facts.id });
  const node = el('div', { class: 'map-frame' }, canvas, facts, box);
  const clock = () => ctx.time() - BEHIND * ctx.speed;
  let fx = createFx({ reduced: REDUCED.matches, clock });
  REDUCED.addEventListener('change', () => { fx = createFx({ reduced: REDUCED.matches, clock }); });
  const isWatched = () => Boolean(ctx.state.run) && !document.hidden && !canvas.closest('[hidden]');
  let tied = null; // { key, run, spot } of what the window belongs to
  let isPlaced = false;
  let places = { run: null }; // where the windows of this run were, by key, for a search that goes on after a fight
  fitCanvas(canvas, () => {
    isPlaced = false;
    places = { run: null };
    if (!isWatched()) return;
    settle();
    drawMap(canvas, ctx.state, fx);
  });

  /** Finds the window its place on the map, once: it stays there while the search lasts. */
  function settle() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!tied || !width || !fx.samples.length) return;
    const { run } = ctx.state;
    const { grid } = box;
    if (places.run !== run) places = { run };
    if (!isPlaced && !places[tied.key]) {
      const { camera, frame, rect } = settledOn(run, tied.spot, width, height);
      const project = projection(camera, frame);
      const unit = camera.scale * largerAt(camera.scale);
      const around = (point, size) => project(point).flatMap((n) => [n - size * unit, n + size * unit]);
      const boxAt = (point, size) => { const [left, right, top, bottom] = around(point, size); return [left, top, right, bottom]; };
      const boxOf = ([x, y, w, h]) => [...project([x, y]), ...project([x + w, y + h])];
      const { areas, exit } = MAPS[run.map];
      const isHere = (thing) => isOutside(thing) && areas[thing.area].rect === rect;
      const square = grid.offsetWidth / Number(grid.style.getPropertyValue('--w'));
      // What is inside is not known before it is open, and can need more rows.
      const rows = run.phase === 'open' ? LARGEST[1] - Number(grid.style.getPropertyValue('--h')) : 0;
      const size = [box.offsetWidth, box.offsetHeight];
      places[tied.key] = placeWindow({
        canvas: [width, height], size, most: [size[0], size[1] + rows * square],
        keep: [boxAt(tied.spot, 2), boxAt(standsAt({ ...fx, larger: largerAt(camera.scale) }, tied.spot), 2)],
        room: boxOf(rect),
        guards: run.groups.filter((group) => isHere(group) && !group.done).map(({ x, y, guards }) => boxAt([x, y], guards.length > 1 ? 4.5 : 3)),
        others: [...run.containers.filter((container) => isHere(container) && !container.open).map(({ x, y }) => boxAt([x, y], 1.7)), boxAt(exit, 3)],
        rest: areas.filter((area) => area.rect !== rect).map((area) => boxOf(area.rect)),
        isNear: frame.isWhole,
      });
    }
    if (!isPlaced) {
      const [left, top] = places[tied.key];
      box.style.left = `${left}px`;
      box.style.top = `${top}px`;
      isPlaced = true;
    }
    const [left, top] = [box.offsetLeft, box.offsetTop];
    fx.window = { box: [left, top, left + box.offsetWidth, top + box.offsetHeight], spot: tied.spot };
  }

  /** Ties the window to what is searched, a `search` or the like, or to nothing if it is closed. */
  node.tie = (search) => {
    const key = search && `${search.from} ${search.group}`;
    const { run } = ctx.state;
    // Two runs in a row can search something with the same number.
    if (key !== (tied?.key ?? null) || (tied && tied.run !== run)) {
      tied = key && { key, run, spot: spotOf(run, search) };
      isPlaced = false;
      fx.window = null;
    }
    settle();
    box.classList.toggle('unplaced', !isPlaced);
  };

  /** Whether the runner is on the way to the window that lingers, and nearly there. To be asked after every step. */
  node.isMet = (lingering) => {
    if (!lingering || !fx.window || !fx.runner || !fx.camera) return false;
    const [x, y] = projection(fx.camera, fx.frame)(fx.runner);
    const [toX, toY] = nearest(fx.window.box, [x, y]);
    const away = Math.hypot(toX - x, toY - y);
    lingering.away ??= away;
    return away < lingering.away - 1 && away < CLEAR * fx.camera.scale * fx.larger + 8;
  };

  let isDrawing = false;
  function frame() {
    isDrawing = isWatched();
    if (!isDrawing) return;
    drawMap(canvas, ctx.state, fx);
    requestAnimationFrame(frame);
  }

  node.play = (events) => {
    playEvents(fx, ctx.state, events);
    if (ctx.state.run) trackRunner(fx, ctx.state.at, ctx.state.run.pos, ctx.state.run.t);
  };
  node.update = () => {
    const { run } = ctx.state;
    if (!fx.samples.length) node.play([]);
    canvas.setAttribute('aria-label', `Map of ${MAPS[run.map].name}`);
    const lines = areaStatus(ctx.state).map(({ name, text, locked, groups }) => `${name}: ${text}. Locked: ${locked}. Guard groups left: ${groups}.`);
    lines.push('The exit is in the middle, between the four areas.');
    if (facts.childElementCount !== lines.length) facts.replaceChildren(...lines.map(() => el('li')));
    lines.forEach((line, i) => setText(facts.children[i], line));
    if (!isDrawing) requestAnimationFrame(frame);
    isDrawing = true;
  };
  return node;
}

/** The events that found something, or opened something with nothing in it. */
const findsIn = (events) => events.filter(({ type, cash, coins, stacks }) => (
  type === 'identified' || cash || coins || stacks === 0));

/** Whether something was dropped for a find. */
const isSwap = ({ dropped }) => dropped?.length > 0;

/** Whether a find stays named for a while. */
const isSpecial = (event) => isGood(event.rarity) || isSwap(event);

/** Whether a find may take the place of the one that is named, before its time is over. */
const replaces = (event, named) => (isSwap(named)
  ? event.rarity > named.rarity || (isSwap(event) && event.rarity === named.rarity)
  : event.rarity >= (named.rarity ?? 0));

/** The higher, the more it matters which find is named. */
const rank = (event) => (isSpecial(event) ? 10 : 0) + (event.rarity ?? -1);

/**
 * Chooses which find to name. A good one stays for a while unless one at least as rare comes, and one that
 * something was dropped for unless a rarer one comes, or another such that is as rare. Of what is found
 * meanwhile one is kept, to be named after it: the latest of the best.
 */
function findPicker() {
  let named = null;
  let until = 0;
  let waiting = null;
  /** Returns the event to name from now on, or null if that stays as it is. */
  return (events) => {
    const time = performance.now();
    const before = named;
    const name = (event) => {
      named = event;
      until = isSpecial(event) ? time + STAYS : 0;
      if (event === waiting || (waiting && !isSpecial(waiting))) waiting = null;
    };
    if (waiting && time >= until) name(waiting);
    for (const event of findsIn(events)) {
      if (time >= until || replaces(event, named)) name(event);
      else if (!waiting || rank(event) >= rank(waiting)) waiting = event;
    }
    return named === before ? null : named;
  };
}

/** Where an event found it, in a word or two. Guards' drops have no container. */
const sourceOf = (run, { container, from = container ?? null }) => titleOf(run, { from });

/** The stacks of the search on screen that these events identified, as events with the `index` in it. */
function findsAt(search, events) {
  if (!search) return [];
  const latest = events.slice(events.findLastIndex(({ type }) => type === 'opened' || type === 'looted') + 1);
  const found = latest.filter(({ type, from }) => type === 'identified' && from === search.from);
  // They are identified in order, so these are the last of the known ones.
  const known = search.stacks.filter((stack) => stack.known).length;
  return found.map((event, i) => ({ ...event, index: known - found.length + i }));
}

export function runView(ctx) {
  const title = el('h2', { tabIndex: -1 });
  const time = el('span', { class: 'time' });
  const cash = el('b');
  const coins = el('b');
  const condition = conditionLine();
  const box = boxWindow();
  const map = mapPanel(ctx, box);
  const now = el('p', { class: 'now', 'data-testid': 'now' });
  const why = el('p', { class: 'why-leaving', 'data-testid': 'why' });
  const loot = el('div', { class: 'loot', role: 'group', 'aria-label': 'Latest find' });
  const body = vitals();
  const gun = gunPanel();
  const sky = el('div', { class: 'flights', 'aria-hidden': 'true' });
  const pack = packPanel(sky);
  const rig = rigPanel(sky);
  const worn = wornPanel();
  const picked = pickedLine([box.grid, pack.grid, rig.grid, worn.grid, rig.heldGrid], [box.grid, pack.grid, rig.grid, worn.grid], 'Tap an item to see what it is.');
  const again = againButton(ctx, 'again-reason-run');
  let shown = null; // the run on screen
  let finds = []; // the latest to show moving
  let pickFind;
  let search = null; // the one last seen
  let lingering = null; // { search, until, away }: what is all identified, still on screen, and how far the runner was from it
  let money = null; // the latest found, as { from, cash, coins }

  const node = el('div', { class: 'run', role: 'group', 'aria-label': 'Run in progress' },
    el('div', { class: 'run-head' },
      title, time, condition,
      el('span', { class: 'found' }, el('span', { class: 'dim' }, 'Found '), cash, ' ',
        el('span', { class: 'coins' }, icon('ghost'), el('span', { class: 'hidden-text' }, 'Ghost coins '), coins))),
    map,
    el('div', { class: 'now-box' }, now, why),
    el('div', { class: 'run-side' },
      pack, rig, worn, loot, picked, gun, body, rig.held, el('div', { class: 'run-again' }, again.button, again.reason)),
    sky);
  box.onclose = pack.grid.takeFocus;

  // Anything that is tapped beside the items lets go of the one that is named.
  node.addEventListener('click', ({ target }) => { if (!target.closest('.grid-item')) picked.unpick(); });

  /**
   * Shows what just happened. Called after every step, also while another tab is open. `last` is the
   * summary of the run before, if its place on screen has just been taken by this one.
   */
  node.play = (events, last = null) => {
    const { run } = ctx.state;
    map.play(events);
    if (!run) return;
    if (run !== shown) {
      shown = run;
      pickFind = findPicker();
      search = null;
      lingering = null;
      money = null;
      const sizes = { 'box-w': LARGEST[0], 'box-h': LARGEST[1], 'pack-w': run.pack.w, 'pack-h': run.pack.h, 'rig-w': run.rig.w, 'rig-h': run.rig.h };
      for (const [name, size] of Object.entries(sizes)) node.style.setProperty(`--${name}`, size);
      loot.replaceChildren(el('p', { class: 'loot-none' }, last ? `Last run: ${summaryLine(last)}.` : 'What the runner finds shows up here.'));
    }
    const current = events.slice(events.findLastIndex(({ type }) => type === 'finished') + 1);
    const news = current.findLast(({ type }) => type === 'identified' || type === 'opened' || type === 'looted');
    if (news || run.phase === 'open' || run.fight) lingering = null;
    const paid = current.findLast(({ type }) => type === 'opened' || type === 'looted');
    if (paid) money = { from: paid.container ?? null, cash: paid.cash, coins: paid.coins };
    // With the last of the drops, the container that the guards interrupted is back at once.
    const done = search?.interrupted && search.interrupted === run.search ? search : run.search;
    const isLast = news?.type === 'identified' ? news.from === done?.from && done.next === null : news?.type === 'opened' && !news.stacks;
    if (isLast && !run.fight) lingering = { search: done, until: performance.now() + LINGER };
    search = run.search;
    finds = findsAt(lingering?.search ?? search, current).slice(-MOST_FINDS);
    const find = pickFind(current);
    if (find) showLoot(loot, find, sourceOf(run, find));
  };

  /** The money that was in what is searched, if that is known: it is not in the save. */
  const moneyIn = ({ from }) => (money?.from === from ? money : null);

  /** Draws the container, backpack and rig, with the latest finds on their way from one to the other. */
  function updateGrids(state) {
    const { pack: { stacks }, rig: { stacks: rigged, held } } = state.run;
    const bags = [[pack.grid, stacks], [rig.grid, rigged], [rig.heldGrid, held]];
    const before = new Set(bags.flatMap(([grid, list]) => list.filter((stack) => grid.itemOf(stack))));
    const isMet = map.isMet(lingering);
    if (performance.now() >= lingering?.until || isMet) lingering = null;
    const { phase, target } = state.run;
    const isSearching = phase === 'open' || phase === 'identify';
    // What lingers looks done with, whatever the runner does next.
    const searched = lingering?.search ?? (phase === 'open' ? { from: target, group: null } : state.run.search);
    if (lingering) box.update({ ...state, run: { ...state.run, search: searched, phase: 'walk' } }, moneyIn(searched));
    else box.update(isSearching ? state : null, isSearching && moneyIn(searched));
    map.tie(lingering || isSearching ? searched : null);
    pack.update(state);
    rig.update(state);
    worn.update(state);
    for (const { index, id, inst, kept } of finds) {
      box.grid.light(index);
      if (!kept) continue;
      const [grid, stack] = bags.map(([where, list]) => [where, list.findLast((each) => each.id === id && each.inst?.uid === inst?.uid)])
        .find(([, found]) => found) ?? [];
      // At high speed what it came from can be gone already.
      const from = box.grid.itemOf(index);
      if (from) grid?.bringIn(stack, from, before.has(stack));
    }
    finds = [];
    picked.update();
  }

  node.update = () => {
    const { state } = ctx;
    const { run } = state;
    if (run !== shown) node.play([]);
    setText(title, MAPS[run.map].name);
    setText(time, duration(run.t));
    setText(cash, shortMoney(run.found.cash));
    setText(coins, number(run.found.coins));
    map.update();
    setText(now, run.now);
    const reason = run.leaving && leavingText(run.leaving, whatIsLeft(run));
    node.classList.toggle('leaving', Boolean(reason));
    if (show(why, reason && run.now !== reason)) setText(why, reason);
    body.update(state);
    gun.update(state);
    condition.update(state);
    updateGrids(state);
    again.update();
  };
  return node;
}
