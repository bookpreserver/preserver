// The Runner tab. At home: the runner and Go in the middle, with gear, loadout and standing orders around
// them. During a run its screen takes over, and afterwards the summary, until it is closed.

import { MAPS } from '../data/maps.js';
import { stillLoadingText } from '../sim/describe.js';
import { checkGo, go, healedText, kitOffered, refill, takeKit, usedBeforeText } from '../sim/home.js';
import { againButton, whyOff } from './againButton.js';
import { announcer } from './announcer.js';
import { bodyPanel, remedyList } from './bodyPanel.js';
import { el, setAttr, setText, show } from './dom.js';
import { timeLeft } from './format.js';
import { gearPanel } from './gearPanel.js';
import { loadoutPanel } from './loadoutPanel.js';
import { ordersPanel } from './ordersPanel.js';
import { button, warning } from './parts.js';
import { runView } from './runView.js';
import { showShortSummary, showSummary } from './summary.js';

const MAP = MAPS.blocks; // the only one so far

/** Go, the free kit when it is offered, and run again, with why Go is refused, would come to nothing or takes half-full magazines. */
function dock(ctx) {
  const why = warning('why');
  why.id = 'go-why';
  const loading = el('p', { class: 'still-loading', id: 'go-loading' });
  const goButton = el('button', { type: 'button', class: 'go', onclick: () => ctx.act(go, MAP.id) },
    el('b', {}, 'Go'), ' ', el('span', {}, MAP.name));
  const kit = button('Take the free kit', () => ctx.act(takeKit), 'go kit');
  const again = againButton(ctx, 'again-reason');
  const node = el('div', { class: 'dock' }, why, loading, el('div', { class: 'dock-row' }, again.button, goButton, kit), again.reason);

  node.update = (check) => {
    const offered = kitOffered(ctx.state);
    const said = check.why ?? check.warning;
    const isLoading = check.ok && check.loadingLeft;
    why.update(said);
    setText(loading, isLoading ? stillLoadingText(timeLeft(check.loadingLeft), check.onlyShells) : '');
    node.classList.toggle('with-loading', Boolean(isLoading));
    // Without a gun to go with, the kit takes the place of Go.
    show(goButton, check.ok || !offered);
    goButton.classList.toggle('blocked', !check.ok);
    goButton.classList.toggle('risky', Boolean(check.warning));
    setAttr(goButton, 'aria-describedby', [said && why.id, isLoading && loading.id].filter(Boolean).join(' ') || null);
    show(kit, offered);
    node.classList.toggle('both', check.ok && offered);
    again.update();
  };
  return node;
}

function homeView(ctx) {
  const stage = bodyPanel(ctx);
  const cures = remedyList(ctx);
  const gear = gearPanel(ctx);
  const loadout = loadoutPanel(ctx);
  const orders = ordersPanel(ctx);
  const controls = dock(ctx);
  const node = el('div', { class: 'home' },
    stage,
    cures,
    gear,
    el('div', { class: 'plans' }, loadout, orders),
    controls);

  node.update = () => {
    const check = checkGo(ctx.state, MAP.id);
    stage.update();
    cures.update(check.turnsBack);
    gear.update();
    loadout.update(check);
    orders.update();
    controls.update(check);
  };
  return node;
}

// --- The summary that is still to be closed ---

// Holds the summary this browser tab has open, so that a reload shows that one once more.
const MARK = 'preserver.summary';

/** What tells one run's summary from another's, also after it was saved and loaded. */
const idOf = (summary) => JSON.stringify(summary);

/** Remembers the summary, or forgets it if there is none. */
function mark(summary) {
  try {
    if (summary) sessionStorage.setItem(MARK, idOf(summary));
    else sessionStorage.removeItem(MARK);
  } catch { /* without storage it is not shown again */ }
}

function isMarked(summary) {
  try {
    return sessionStorage.getItem(MARK) === idOf(summary);
  } catch {
    return false;
  }
}

/** A summary with what to do next, the free kit or a refill after a death, and what has happened at home since. */
function withOffer(ctx, summary) {
  const { state } = ctx;
  const does = (action) => () => ctx.act(action).ok;
  const offer = summary.out ? null
    : kitOffered(state) ? { label: 'Take the free kit', act: does(takeKit) }
      : state.loadout ? { label: 'Refill', act: does(refill) } : null;
  const note = [!state.again && state.againOff && whyOff(state.againOff), usedBeforeText(summary), healedText(state)].filter(Boolean).join(' ');
  return { ...summary, offer, note };
}

// --- The tab ---

let refresh;
let playAll;

export function mount(root, ctx) {
  const { region, say } = announcer();
  const home = homeView(ctx);
  const run = runView(ctx);
  const ending = el('div', { role: 'group', 'aria-label': 'Run summary' });
  const brief = el('div');
  root.append(region, brief, home, run, ending);

  let ended = null; // the summary to show: a run that ended while this page was open
  let isBrief = false; // run again is on, so home stays usable below it
  let drawn = null; // what `ending` or `brief` now shows, as text
  let screen = null;
  let isFirst = true;

  function forget() {
    ended = null;
    mark(null);
  }

  function close() {
    forget();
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
    if (last && !isOut && isMarked(last)) open(last);
    mark(null);
  }

  playAll = (events) => {
    if (isFirst) restore();
    isFirst = false;
    const { state } = ctx;
    if (events.some(({ type }) => type === 'finished')) {
      open(state.last);
      mark(state.last);
    }
    run.play(events, ended?.out ? ended : null);
    if (state.run && ended) forget();
    say(events, state);
  };

  /** Shows the summary, and again if what to do next has changed. */
  function draw() {
    const summary = withOffer(ctx, ended);
    const wanted = `${isBrief} ${summary.offer?.label} ${summary.note}`;
    if (drawn === wanted) return;
    drawn = wanted;
    const hadFocus = ending.contains(document.activeElement);
    const expand = () => {
      isBrief = false;
      ctx.redraw();
    };
    if (isBrief) showShortSummary(brief, ended, expand, close);
    else showSummary(ending, summary, close);
    if (hadFocus) FOCUS.summary()?.focus({ preventScroll: true });
  }

  refresh = () => {
    const { state } = ctx;
    if (ended && ended !== state.last) { // the game was open in another browser tab
      if (idOf(ended) === idOf(state.last)) ended = state.last;
      else forget();
    }
    const next = state.run ? 'run' : ended && !isBrief ? 'summary' : 'home';
    if (ended) draw();
    const hadFocus = root.contains(document.activeElement);
    show(run, next === 'run');
    show(ending, next === 'summary');
    show(home, next === 'home');
    show(brief, next === 'home' && ended);
    if (screen !== null && next !== screen) {
      ctx.toTop();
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
