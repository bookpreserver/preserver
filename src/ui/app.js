// Starts the game and keeps it going: owns the state, passes time, saves, and switches screens.

import { advance } from '../state/clock.js';
import { KEY, load, save } from '../state/save.js';
import { skillText } from '../sim/describe.js';
import { healedText } from '../sim/home.js';
import { levelOf } from '../sim/xp.js';
import { el, setAttr, setText, show } from './dom.js';
import { money, number } from './format.js';
import { icon } from './icons.js';
import { button } from './parts.js';
import * as runnerView from './runnerView.js';
import * as shopView from './shopView.js';
import * as skillsView from './skillsView.js';
import * as storageView from './storageView.js';

const LOOP_EVERY = 100; // ms
const SAVE_EVERY = 5000; // ms
const MAX_STEP = 30000; // ms of sped-up time played at once, well under the gap that counts as sleep

const VIEWS = {
  runner: { name: 'Runner', icon: 'runner', view: runnerView },
  storage: { name: 'Storage', icon: 'stash', view: storageView },
  skills: { name: 'Skills', icon: 'skills', view: skillsView },
  shop: { name: 'Shop', icon: 'cart', view: shopView },
};

const CAME_HOME = 'The game was updated, so your runner came home with everything they found.';

const WARNINGS = {
  home: CAME_HOME,
  homeOff: `${CAME_HOME} Run again is off.`,
  bad: "Your save couldn't be read, so we kept a copy and started a new game.",
  blocked: "This browser isn't saving your progress.",
};

const $ = (id) => document.getElementById(id);

// Just naming localStorage throws where storage is blocked, so it is only touched inside these.
const store = {
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
};

// --- Time ---

const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
const speed = (isLocal && Number(new URLSearchParams(location.search).get('speed'))) || 1;
const started = Date.now();
const now = () => started + (Date.now() - started) * speed;

// --- Messages ---

const warned = new Set();

/** Shows a message about the save until it is dismissed. Each is shown once. */
function warn(kind) {
  if (warned.has(kind)) return;
  warned.add(kind);
  const node = el('div', { class: 'notice' }, el('p', {}, WARNINGS[kind]), button('Dismiss', () => node.remove()));
  $('warnings').append(node);
}

let noteTimer;

/** Shows a short message near the bottom for as long as it takes to read. */
function note(text) {
  clearTimeout(noteTimer);
  $('note').replaceChildren(el('p', {}, text));
  noteTimer = setTimeout(() => $('note').replaceChildren(), 3000 + 50 * text.length);
}

// --- State ---

let state;
let playing = false; // false while another tab has the game
let savedAt = 0;
let saveFailed = false; // whether the latest save did
let known; // the save as this tab last read or wrote it
let current = 'runner';

const ctx = {
  /** The whole state. Always read it from here: it is another object after another tab has played. */
  get state() { return state; },
  /** Runs an action on the state, says why it was refused or what to know, saves, and redraws. */
  act(action, ...args) {
    const result = action(state, ...args);
    const text = result.ok ? result.note : result.why;
    if (text) note(text);
    if (result.ok) saveNow();
    redraw();
    return result;
  },
  note,
  redraw,
  /** The game time now in ms, which state.at follows, and how many times faster than real time it goes. */
  time: () => now(),
  speed,
  /** Scrolls the open tab to its top, for when it shows another screen, and forgets where it was. */
  toTop() {
    delete scrolls[current];
    scrollTo(0, 0);
  },
  /** Opens a tab by id. */
  go: openTab,
};

/** The save as it is stored, or undefined if storage cannot be read. */
function stored() {
  try {
    return store.getItem(KEY);
  } catch {
    return undefined;
  }
}

function saveNow() {
  savedAt = Date.now();
  saveFailed = !save(store, state);
  if (saveFailed) warn('blocked');
  else known = stored();
}

function passTime(open) {
  const to = now();
  const events = [];
  if (speed > 1 && open) while (to - state.at > MAX_STEP) events.push(...advance(state, state.at + MAX_STEP, true));
  events.push(...advance(state, to, open));
  const isAtHome = ({ type, atHome }) => type === 'used' || atHome;
  runnerView.play(events.filter((event) => !isAtHome(event)));
  const end = events.findLast(({ type }) => type === 'finished');
  if (end) saveNow();
  const used = {};
  for (const { items = {} } of events.filter(({ type }) => type === 'used')) for (const [id, n] of Object.entries(items)) used[id] = (used[id] ?? 0) + n;
  // The Runner tab says all this itself, but with run again on it soon makes way for the run.
  const isRunner = current === 'runner';
  const healed = (!isRunner || state.run || state.again) && healedText({ healedWith: used });
  const risen = events.findLast(({ atHome }) => atHome);
  const news = [!isRunner && end && (end.out ? 'Your runner is back safe.' : 'Your runner died. The Runner tab says why.'), healed, risen && `Your runner reached ${skillText(risen)}.`];
  if (news.some(Boolean)) note(news.filter(Boolean).join(' '));
}

/** Reads the save, unless the game in memory is newer and could not be saved, and starts playing. */
function start() {
  const onlyInMemory = state && saveFailed && stored() === known;
  if (!onlyInMemory) {
    const loaded = load(store, now());
    state = loaded.state;
    known = stored();
    saveFailed = loaded.note === 'blocked';
    if (WARNINGS[loaded.note]) warn(loaded.note);
  }
  passTime(false);
  playing = true;
  savedAt = Date.now();
}

function loop() {
  if (!playing) return;
  passTime(true);
  if (Date.now() - savedAt >= SAVE_EVERY) saveNow();
  if (!document.hidden) redraw();
}

// --- Screens ---

const scrolls = {}; // where each tab was scrolled to
const tabs = {};

function openTab(id) {
  scrolls[current] = scrollY;
  current = id;
  redraw();
  scrollTo(0, scrolls[id] ?? 0);
}

function redraw() {
  const { level, into, need } = levelOf(state.xp);
  setText($('level'), `Level ${level}`);
  setText($('xp'), `${number(into)}/${number(need)} XP`);
  $('xp-bar').style.width = `${(into / need) * 100}%`;
  setText($('cash'), money(state.cash));
  setText($('coins'), number(state.coins));

  for (const id of Object.keys(VIEWS)) {
    show($(id), id === current);
    setAttr(tabs[id], 'aria-current', id === current && 'page');
  }
  VIEWS[current].view.update(ctx);
}

// Bars above the tabs. Run again is only one on narrow screens.
const DOCKS = '.dock, .run-again';

/** Tells the styles how much of the screen the bars take, for notes and for scrolling to the focus. Hidden bars take none. */
function measureBars() {
  const height = (selector) => [...document.querySelectorAll(selector)]
    .filter((node) => getComputedStyle(node).position !== 'static').reduce((sum, node) => sum + node.offsetHeight, 0);
  const { style } = document.documentElement;
  style.setProperty('--header-height', `${height('#status')}px`);
  style.setProperty('--view-head-height', `${height('.view-head')}px`);
  style.setProperty('--dock-height', `${height(DOCKS)}px`);
}

// --- Other tabs ---

const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('preserver') : null;

function setPlaying(on) {
  playing = on;
  $('app').inert = !on;
  if (show($('elsewhere'), !on)) $('elsewhere').focus();
}

/** Takes the game from any other tab, and goes on from what it saved. */
function takeOver() {
  channel?.postMessage('playing here');
  start();
  setPlaying(true);
  redraw();
}

// --- Starting up ---

for (const [id, { name, icon: art, view }] of Object.entries(VIEWS)) {
  tabs[id] = el('button', { type: 'button', onclick: () => openTab(id) }, icon(art), name);
  $('tabs').append(tabs[id]);
  view.mount($(id), ctx);
}
$('coins').before(icon('ghost'));

const bars = new ResizeObserver(measureBars);
for (const node of document.querySelectorAll(`#status, .view-head, ${DOCKS}`)) bars.observe(node);

takeOver();
if (channel) channel.onmessage = () => setPlaying(false);
$('elsewhere').addEventListener('click', () => {
  takeOver();
  tabs[current].focus({ preventScroll: true });
});
setInterval(loop, LOOP_EVERY);
addEventListener('pagehide', () => { if (playing) saveNow(); });
// A page the browser kept may be behind what another tab has played since.
addEventListener('pageshow', ({ persisted }) => { if (persisted && playing) takeOver(); });
