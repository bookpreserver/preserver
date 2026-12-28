// The Runner tab. At home: the runner and Go in the middle, with gear, loadout and standing orders around
// them. During a run its screen takes over, and afterwards the summary, until it is closed.

import { MAPS } from '../data/maps.js';
import { checkGo, go, kitOffered, refill, takeKit } from '../sim/home.js';
import { deathText, leavingText } from '../sim/nowText.js';
import { skillPoints } from '../sim/xp.js';
import { againButton, whyOff } from './againButton.js';
import { bodyPanel } from './bodyPanel.js';
import { el, setText, show } from './dom.js';
import { gearPanel } from './gearPanel.js';
import { loadoutPanel } from './loadoutPanel.js';
import { ordersPanel } from './ordersPanel.js';
import { button, PART_NAMES, warning } from './parts.js';
import { runView } from './runView.js';
import { showShortSummary, showSummary } from './summary.js';

const MAP = MAPS.blocks; // the only one so far

/** Go, or the free kit when there is nothing to go with, and run again. */
function dock(ctx) {
  const why = warning('why');
  const goButton = el('button', { type: 'button', class: 'go', onclick: () => ctx.act(go, MAP.id) },
    el('b', {}, 'Go'), ' ', el('span', {}, MAP.name));
  const kit = button('Take the free kit', () => ctx.act(takeKit), 'go kit');
  const again = againButton(ctx, 'again-reason');
  const node = el('div', { class: 'dock' }, why, el('div', { class: 'dock-row' }, again.button, goButton, kit), again.reason);

  node.update = (check) => {
    const offered = kitOffered(ctx.state);
    why.update(check.why);
    show(goButton, !offered);
    goButton.classList.toggle('blocked', !check.ok);
    show(kit, offered);
    again.update();
  };
  return node;
}

function homeView(ctx) {
  const stage = bodyPanel(ctx);
  const skills = el('b');
  const gear = gearPanel(ctx);
  const loadout = loadoutPanel(ctx);
  const orders = ordersPanel(ctx);
  const controls = dock(ctx);
  const node = el('div', { class: 'home' },
    stage,
    gear,
    el('div', { class: 'plans' }, loadout, orders, el('p', { class: 'skills' }, el('span', {}, 'Skills coming later'), skills)),
    controls);

  node.update = () => {
    const check = checkGo(ctx.state, MAP.id);
    stage.update();
    gear.update();
    loadout.update(check);
    orders.update();
    controls.update(check);
    const points = skillPoints(ctx.state.xp);
    setText(skills, `${points} ${points === 1 ? 'point' : 'points'} banked`);
  };
  return node;
}

// --- The summary that is still to be closed ---

// Marks that this browser tab has one open, so that a reload shows it once more.
const MARK = 'preserver.summary';

function mark(on) {
  try {
    if (on) sessionStorage.setItem(MARK, '1');
    else sessionStorage.removeItem(MARK);
  } catch { /* without storage it is not shown again */ }
}

function isMarked() {
  try {
    return sessionStorage.getItem(MARK) !== null;
  } catch {
    return false;
  }
}

/** A summary with what to do next: the free kit or a refill after a death. */
function withOffer(ctx, summary) {
  const { state } = ctx;
  const does = (action) => () => ctx.act(action).ok;
  const offer = summary.out ? null
    : kitOffered(state) ? { label: 'Take the free kit', act: does(takeKit) }
      : state.loadout ? { label: 'Refill', act: does(refill) } : null;
  return { ...summary, offer, note: !state.again && state.againOff ? whyOff(state.againOff) : null };
}

// --- What is said aloud ---

const INJURIES = { heavyBleed: 'heavy bleed', lightBleed: 'light bleed', fracture: 'fracture' };

/** The one thing among these events worth interrupting for, or null. */
function newsOf(events, { run, last }) {
  const latest = (type) => events.findLast((event) => event.type === type);
  const end = latest('finished');
  if (end) return end.out ? 'Back safe.' : `Your runner died. ${deathText(last.death)}.`;
  if (latest('leaving')) return leavingText(latest('leaving').reason);
  if (latest('fight') && run.fight) return run.now;
  const wound = events.findLast(({ type, injuries }) => type === 'hurt' && injuries.length);
  return wound ? `Hurt: ${wound.injuries.map((name) => INJURIES[name]).join(' and ')}, ${PART_NAMES[wound.part].toLowerCase()}` : null;
}

// --- The tab ---

let refresh;
let playAll;

export function mount(root, ctx) {
  const news = el('p', { class: 'hidden-text', role: 'status' });
  const home = homeView(ctx);
  const run = runView(ctx);
  const ending = el('div', { role: 'group', 'aria-label': 'Run summary' });
  const brief = el('div');
  root.append(news, brief, home, run, ending);

  let ended = null; // the summary to show: a run that ended while this page was open
  let isBrief = false; // run again is on, so home stays usable below it
  let drawn = null; // the summary now in `ending` or `brief`
  let screen = null;
  let isFirst = true;

  function close() {
    ended = null;
    mark(false);
    ctx.redraw();
  }

  function open(summary) {
    ended = summary;
    isBrief = summary.out && ctx.state.again;
    drawn = null;
  }

  // Where the focus goes when what had it makes way for another screen.
  const FOCUS = {
    run: () => run.querySelector('h2'),
    summary: () => ending.querySelector('h2'),
    home: () => home.querySelector('.go:not([hidden])'),
  };

  /** Shows the summary from before a reload, once. */
  function restore() {
    const { run: isOut, last } = ctx.state;
    if (isMarked() && last && !isOut) open(last);
    mark(false);
  }

  playAll = (events) => {
    if (isFirst) restore();
    isFirst = false;
    const { state } = ctx;
    if (events.some(({ type }) => type === 'finished')) {
      open(state.last);
      mark(true);
    }
    run.play(events, ended?.out ? ended : null);
    if (state.run && ended) {
      ended = null;
      mark(false);
    }
    const text = newsOf(events, state);
    if (text) setText(news, text);
  };

  function draw() {
    if (drawn === ended) return;
    drawn = ended;
    const expand = () => {
      isBrief = false;
      drawn = null;
      ctx.redraw();
    };
    if (isBrief) showShortSummary(brief, ended, expand, close);
    else showSummary(ending, withOffer(ctx, ended), close);
  }

  refresh = () => {
    const { state } = ctx;
    if (ended !== state.last) ended = null; // another tab has played since
    const next = state.run ? 'run' : ended && !isBrief ? 'summary' : 'home';
    if (ended) draw();
    const hadFocus = root.contains(document.activeElement);
    show(run, next === 'run');
    show(ending, next === 'summary');
    show(home, next === 'home');
    show(brief, next === 'home' && ended);
    if (screen !== null && next !== screen) {
      scrollTo(0, 0);
      if (hadFocus) FOCUS[next]().focus({ preventScroll: true });
    }
    screen = next;
    if (next === 'run') run.update();
    if (next === 'home') home.update();
  };
}

export const update = () => refresh();

/** Takes what happened since the last call, whichever tab is open. */
export const play = (events) => playAll(events);
