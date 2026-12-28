// The run screen: the map in the middle and what the runner has around it. There is nothing to press
// here but run again, since the runner decides everything.

import { MAPS } from '../data/maps.js';
import { isTooDangerous, leavingText } from '../sim/nowText.js';
import { areaStatus } from '../sim/watch.js';
import { againButton } from './againButton.js';
import { el, setText, show } from './dom.js';
import { duration, number, shortMoney } from './format.js';
import { icon } from './icons.js';
import { showLoot } from './lootbox.js';
import { drawMap, fitCanvas } from './mapCanvas.js';
import { createFx, playEvents, trackRunner } from './mapFx.js';
import { gunPanel, haulPanel, vitals } from './runPanels.js';
import { summaryLine } from './summary.js';

const BEHIND = 220; // ms the map is behind the game, so that there is always a next step to move to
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

/** The latest event that found something or opened something, with the swaps it led to. */
function latestFind(events) {
  const isFind = ({ type, items, equipment, cash, coins }) => (
    type === 'opened' || (type === 'looted' && Boolean(items.length || equipment.length || cash || coins))
  );
  const at = events.findLastIndex(isFind);
  if (at === -1) return null;
  const after = events.slice(at + 1);
  const end = after.findIndex(({ type }) => type === 'opened' || type === 'looted');
  return { ...events[at], dropped: after.slice(0, end === -1 ? undefined : end).filter(({ type }) => type === 'dropped') };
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
  const haul = haulPanel();
  const again = againButton(ctx, 'again-reason-run');
  let shown = null; // the run on screen

  const node = el('div', { class: 'run', role: 'group', 'aria-label': 'Run in progress' },
    el('div', { class: 'run-head' },
      title, time,
      el('span', { class: 'found' }, el('span', { class: 'dim' }, 'Found '), cash, ' ',
        el('span', { class: 'coins' }, icon('ghost'), el('span', { class: 'hidden-text' }, 'Ghost coins '), coins))),
    map,
    el('div', { class: 'now-box' }, now, why),
    body,
    el('div', { class: 'run-side' }, loot, gun, haul, el('div', { class: 'run-again' }, again.button, again.reason)));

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
      loot.replaceChildren(el('p', { class: 'loot-none' }, last ? `Last run: ${summaryLine(last)}.` : 'What the runner finds shows up here.'));
    }
    const current = events.slice(events.findLastIndex(({ type }) => type === 'finished') + 1);
    const find = latestFind(current);
    if (find) showLoot(loot, find);
  };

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
    haul.update(state);
    again.update();
  };
  return node;
}
