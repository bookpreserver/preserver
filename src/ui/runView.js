// The run screen: the map in the middle and what the runner has around it. There is nothing to press
// here but run again, since the runner decides everything.

import { MAPS } from '../data/maps.js';
import { isTooDangerous, leavingText } from '../sim/nowText.js';
import { titleOf } from '../sim/search.js';
import { areaStatus } from '../sim/watch.js';
import { againButton } from './againButton.js';
import { el, setText, show } from './dom.js';
import { duration, number, shortMoney } from './format.js';
import { isGood, pickedLine } from './gridView.js';
import { icon } from './icons.js';
import { showLoot } from './lootbox.js';
import { drawMap, fitCanvas } from './mapCanvas.js';
import { createFx, playEvents, trackRunner } from './mapFx.js';
import { boxPanel, gunPanel, LARGEST, packPanel, rigPanel, vitals } from './runPanels.js';
import { summaryLine } from './summary.js';

const BEHIND = 220; // ms the map is behind the game, so that there is always a next step to move to
const MOST_FINDS = 3; // the latest of a batch that are seen moving
const STAYS = 2000; // ms a good find stays named, whatever else is found
const LINGER = 1000; // ms that drops stay on screen after the last one, when a container comes back
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');

/** The map and the same facts in words. */
function mapPanel(ctx) {
  const facts = el('ul', { class: 'hidden-text', id: 'map-facts' });
  const canvas = el('canvas', { class: 'map', role: 'img', 'aria-describedby': facts.id });
  const node = el('div', { class: 'map-frame' }, canvas, facts);
  const clock = () => ctx.time() - BEHIND * ctx.speed;
  let fx = createFx({ reduced: REDUCED.matches, clock });
  REDUCED.addEventListener('change', () => { fx = createFx({ reduced: REDUCED.matches, clock }); });
  const isWatched = () => Boolean(ctx.state.run) && !document.hidden && !canvas.closest('[hidden]');
  fitCanvas(canvas, () => { if (isWatched()) drawMap(canvas, ctx.state, fx); });

  let isDrawing = false;
  function frame() {
    isDrawing = isWatched();
    if (!isDrawing) return;
    drawMap(canvas, ctx.state, fx);
    requestAnimationFrame(frame);
  }

  node.play = (events) => {
    playEvents(fx, ctx.state, events);
    if (ctx.state.run) trackRunner(fx, ctx.state.at, ctx.state.run.pos);
  };
  node.update = () => {
    const { run } = ctx.state;
    if (!fx.samples.length) node.play([]);
    canvas.setAttribute('aria-label', `Map of ${MAPS[run.map].name}`);
    const lines = areaStatus(ctx.state).map(({ name, text, groups }) => `${name}: ${text}. Guard groups left: ${groups}.`);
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
  const map = mapPanel(ctx);
  const now = el('p', { class: 'now', 'data-testid': 'now' });
  const why = el('p', { class: 'why-leaving', 'data-testid': 'why' });
  const loot = el('div', { class: 'loot', role: 'group', 'aria-label': 'Latest find' });
  const body = vitals();
  const gun = gunPanel();
  const box = boxPanel();
  const pack = packPanel();
  const rig = rigPanel();
  const picked = pickedLine([box.grid, pack.grid, rig.grid, rig.heldGrid], [box.grid, pack.grid], 'Tap an item to see what it is.');
  const again = againButton(ctx, 'again-reason-run');
  let shown = null; // the run on screen
  let finds = []; // the latest to show moving
  let pickFind;
  let search = null; // the one last seen
  let lingering = null; // { search, until }: drops that are all identified, still on screen

  const node = el('div', { class: 'run', role: 'group', 'aria-label': 'Run in progress' },
    el('div', { class: 'run-head' },
      title, time,
      el('span', { class: 'found' }, el('span', { class: 'dim' }, 'Found '), cash, ' ',
        el('span', { class: 'coins' }, icon('ghost'), el('span', { class: 'hidden-text' }, 'Ghost coins '), coins))),
    map,
    el('div', { class: 'now-box' }, now, why),
    body,
    el('div', { class: 'run-side' },
      el('div', { class: 'grids' }, box, pack), loot, picked, gun, rig, el('div', { class: 'run-again' }, again.button, again.reason)));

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
      const sizes = { 'box-w': LARGEST[0], 'box-h': LARGEST[1], 'pack-w': run.pack.w, 'pack-h': run.pack.h, 'rig-w': run.rig.w };
      for (const [name, size] of Object.entries(sizes)) node.style.setProperty(`--${name}`, size);
      loot.replaceChildren(el('p', { class: 'loot-none' }, last ? `Last run: ${summaryLine(last)}.` : 'What the runner finds shows up here.'));
    }
    const current = events.slice(events.findLastIndex(({ type }) => type === 'finished') + 1);
    const news = current.findLast(({ type }) => type === 'identified' || type === 'opened' || type === 'looted');
    if (news || run.phase === 'open') lingering = null;
    // With the last of the drops, the container that the guards interrupted is back at once.
    if (search?.interrupted && search.interrupted === run.search && news?.type === 'identified' && news.from === search.from) {
      lingering = { search, until: performance.now() + LINGER };
    }
    search = run.search;
    finds = findsAt(lingering?.search ?? search, current).slice(-MOST_FINDS);
    const find = pickFind(current);
    if (find) showLoot(loot, find, sourceOf(run, find));
  };

  /** Draws the container, backpack and rig, with the latest finds on their way from one to the other. */
  function updateGrids(state) {
    const { pack: { stacks }, rig: { stacks: rigged, held } } = state.run;
    const bags = [[pack.grid, stacks], [rig.grid, rigged], [rig.heldGrid, held]];
    const before = new Set(bags.flatMap(([grid, list]) => list.filter((stack) => grid.itemOf(stack))));
    if (performance.now() >= lingering?.until) lingering = null;
    // Drops that linger look like any container that is done with, when the runner has walked on.
    box.update(lingering ? { ...state, run: { ...state.run, search: lingering.search, phase: 'walk' } } : state);
    pack.update(state);
    rig.update(state);
    for (const { index, id, inst, kept } of finds) {
      box.grid.light(index);
      if (!kept) continue;
      const [grid, stack] = bags.map(([where, list]) => [where, list.findLast((each) => each.id === id && each.inst?.uid === inst?.uid)])
        .find(([, found]) => found) ?? [];
      // At high speed the next container can be on screen already.
      grid?.bringIn(stack, box.grid.itemOf(index) ?? box.grid, before.has(stack));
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
    const reason = run.leaving && leavingText(run.leaving, isTooDangerous(run));
    node.classList.toggle('leaving', Boolean(reason));
    if (show(why, reason && run.now !== reason)) setText(why, reason);
    body.update(state);
    gun.update(state);
    updateGrids(state);
    again.update();
  };
  return node;
}
