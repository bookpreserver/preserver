// Standing orders: when to head out, and what is never dropped.

import B from '../data/balance.js';
import { ITEMS } from '../data/items.js';
import { KEEP_TYPES, setKeep, setLeaveAt } from '../sim/home.js';
import { LOCKED } from '../sim/storage.js';
import { el, keyed, setAttr, setText, show } from './dom.js';
import { icon } from './icons.js';
import { button, lockedLine, panel } from './parts.js';

const TYPE_NAMES = {
  food: 'Food', drink: 'Drinks', book: 'Books', art: 'Art', relic: 'Artifacts', tech: 'Tech', seed: 'Seeds', mat: 'Materials',
};
const LEAVE_STEP = 5;

export function ordersPanel(ctx) {
  const locked = lockedLine();
  const level = el('b');
  const slider = el('input', {
    type: 'range', min: 0, max: B.leaveAtMax, step: LEAVE_STEP, 'aria-label': 'Head out when hurt',
    oninput: () => ctx.act(setLeaveAt, Number(slider.value)),
  });
  const types = KEEP_TYPES.map((type) => ({
    type,
    node: button(TYPE_NAMES[type], () => ctx.act(setKeep, 'type', type, !ctx.state.orders.keep.types.includes(type)), 'toggle'),
  }));
  const kept = el('ul', { class: 'chips' });

  const makeKept = (id) => {
    const node = el('li', {}, el('button', {
      type: 'button', class: 'button kept', 'aria-label': `Stop keeping ${ITEMS[id].name}`, onclick: () => ctx.act(setKeep, 'id', id, false),
    }, icon(ITEMS[id].icon), ITEMS[id].name, el('span', { 'aria-hidden': 'true' }, '×')));
    node.update = (run) => { node.firstChild.disabled = Boolean(run); };
    return node;
  };

  const node = panel('Standing orders', 'orders', null,
    locked,
    el('div', { class: 'leave' }, el('p', {}, 'Head out when hurt: ', level), slider),
    el('h3', {}, 'Never swap out'),
    el('p', { class: 'dim' }, 'A full backpack makes room for rarer finds, but not by dropping these. Add single items in Storage.'),
    el('div', { class: 'toggles' }, types.map((type) => type.node)),
    kept);

  node.update = () => {
    const { orders, run } = ctx.state;
    locked.update(run && LOCKED);
    const text = orders.leaveAt ? `head or chest below ${orders.leaveAt}%` : 'off';
    setText(level, text);
    setAttr(slider, 'aria-valuetext', text);
    if (slider.valueAsNumber !== orders.leaveAt) slider.value = orders.leaveAt;
    slider.style.setProperty('--at', `${(orders.leaveAt / B.leaveAtMax) * 100}%`);
    slider.disabled = Boolean(run);
    for (const { type, node: toggle } of types) {
      setAttr(toggle, 'aria-pressed', String(orders.keep.types.includes(type)));
      toggle.disabled = Boolean(run);
    }
    show(kept, orders.keep.ids.length);
    keyed(kept, orders.keep.ids, (id) => id, makeKept, (row) => row.update(run));
  };
  return node;
}
