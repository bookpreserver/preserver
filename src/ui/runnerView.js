// The Runner tab: the runner and Go in the middle, with gear, loadout and standing orders around them.

import { MAPS } from '../data/maps.js';
import { checkGo, go, kitOffered, setAgain, takeKit, waitingFor } from '../sim/home.js';
import { skillPoints } from '../sim/xp.js';
import { bodyPanel } from './bodyPanel.js';
import { el, setAttr, setText, show } from './dom.js';
import { gearPanel } from './gearPanel.js';
import { loadoutPanel } from './loadoutPanel.js';
import { ordersPanel } from './ordersPanel.js';
import { button, warning } from './parts.js';

const MAP = MAPS.blocks; // the only one so far

const WAITING = {
  go: 'Starts with your next run.',
  health: 'Waiting until they have healed enough.',
  cells: 'Waiting for cells to charge.',
};

function againText(state) {
  const { again, againOff, run } = state;
  if (!again && againOff) return againOff.startsWith('Run again') ? againOff : `Run again is off. ${againOff}`;
  if (!again) return 'Goes out again after every safe return.';
  return run ? 'Goes out again after this run.' : WAITING[waitingFor(state)] ?? 'Setting off.';
}

/** Go, or the free kit when there is nothing to go with, and run again. */
function dock(ctx) {
  const why = warning('why');
  const goButton = el('button', { type: 'button', class: 'go', onclick: () => ctx.act(go, MAP.id) },
    el('b', {}, 'Go'), ' ', el('span', {}, MAP.name));
  const kit = button('Take the free kit', () => ctx.act(takeKit), 'go kit');
  const onOff = el('b');
  const reason = el('span', { class: 'again-reason', id: 'again-reason' });
  const again = el('button', {
    type: 'button', class: 'again', 'aria-describedby': 'again-reason', onclick: () => ctx.act(setAgain, !ctx.state.again),
  }, 'Run again ', onOff);
  const node = el('div', { class: 'dock' }, why, el('div', { class: 'dock-row' }, again, goButton, kit), reason);

  node.update = (check) => {
    const { again: isOn, againOff, run } = ctx.state;
    const offered = kitOffered(ctx.state);
    why.update(run ? null : check.why);
    show(goButton, !run && !offered);
    goButton.classList.toggle('blocked', !check.ok);
    show(kit, offered);
    setText(onOff, isOn ? 'On' : 'Off');
    setAttr(again, 'aria-pressed', String(isOn));
    setText(reason, againText(ctx.state));
    reason.classList.toggle('stopped', !isOn && Boolean(againOff));
  };
  return node;
}

let refresh;

export function mount(root, ctx) {
  const stage = bodyPanel(ctx);
  const skills = el('b');
  const gear = gearPanel(ctx);
  const loadout = loadoutPanel(ctx);
  const orders = ordersPanel(ctx);
  const controls = dock(ctx);
  root.append(
    stage,
    gear,
    el('div', { class: 'plans' }, loadout, orders, el('p', { class: 'skills' }, el('span', {}, 'Skills coming later'), skills)),
    controls,
  );
  // Notes are shown above the controls, whatever their height. It is 0 while the tab is hidden.
  new ResizeObserver(() => {
    document.documentElement.style.setProperty('--dock-height', `${controls.offsetHeight}px`);
  }).observe(controls);

  refresh = () => {
    const check = checkGo(ctx.state, MAP.id);
    stage.update();
    gear.update();
    loadout.update(check);
    orders.update();
    controls.update(check);
    const points = skillPoints(ctx.state.xp);
    setText(skills, `${points} ${points === 1 ? 'point' : 'points'} banked`);
  };
}

export const update = () => refresh();
