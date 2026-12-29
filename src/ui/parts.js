// Pieces the views share. Each is an element with an `update` method that changes it in place.

import { el, setAttr, setText, show } from './dom.js';
import { icon } from './icons.js';

export const PART_NAMES = {
  head: 'Head', chest: 'Chest', stomach: 'Stomach',
  armR: 'Right arm', armL: 'Left arm', legR: 'Right leg', legL: 'Left leg',
};

export const SLOT_NAMES = {
  primary: 'Primary', sidearm: 'Sidearm', helmet: 'Helmet', armor: 'Armor',
  rig: 'Rig', backpack: 'Backpack', boots: 'Boots', tool: 'Tool',
};

export const button = (label, onclick, className = '') => (
  el('button', { type: 'button', class: `button ${className}`, onclick }, label)
);

/** A panel with a heading. `side` goes at the end of the heading's line. */
export const panel = (title, className, side, ...children) => (
  el('div', { class: `panel ${className}` }, el('div', { class: 'panel-head' }, el('h2', {}, title), side), ...children)
);

/** A bar that shows a share from 0 to 1. The number it stands for must be in the text beside it. */
export function bar(className = '') {
  const fill = el('i');
  const node = el('span', { class: `bar ${className}`, 'aria-hidden': 'true' }, fill);
  node.update = (share) => {
    const width = `${Math.round(Math.max(0, Math.min(1, share)) * 1000) / 10}%`;
    if (fill.style.width !== width) fill.style.width = width;
  };
  return node;
}

/** How many rounds one press buys, sells, packs or removes. */
export const ROUNDS_STEP = 10;

const CONFIRM_AFTER = 300; // ms before a second tap counts, so that a double-click does not confirm
const CONFIRM_FOR = 4000; // ms after which it no longer does

/** A button that asks for a second tap when `asks`. `update(label)` sets what it says before that. */
export function confirmButton({ asks, question, className = '', onclick }) {
  let label = '';
  let timer = null;
  let askedAt = 0;
  const text = el('span', { 'aria-live': 'polite' });
  const node = button(text, () => {
    if (timer && performance.now() - askedAt < CONFIRM_AFTER) return;
    if (asks && !timer) {
      askedAt = performance.now();
      timer = setTimeout(disarm, CONFIRM_FOR);
      draw();
      return;
    }
    disarm();
    onclick();
  }, className);

  const draw = () => {
    setText(text, timer ? question() : label);
    node.classList.toggle('asking', Boolean(timer));
  };
  function disarm() {
    clearTimeout(timer);
    timer = null;
    draw();
  }
  node.update = (next) => {
    label = next;
    draw();
  };
  return node;
}

/** A [width, height] as "2×2", and as "2 by 2" for screen readers. */
const sizeText = (size) => [el('span', { 'aria-hidden': 'true' }, size.join('×')), el('span', { class: 'hidden-text' }, size.join(' by '))];

/**
 * A row in a list: a line that opens to show more. `more()` makes what is inside when it is first
 * opened, and `side` stays visible beside the line. `size` is the [width, height] it takes, and `inside` what
 * it gives, if it is a bag. `tinted` is the text in the rarity's colour: 'title'
 * or 'sub', whichever names the rarity. `update` takes the changing texts, whether it is open, and what
 * to pass on to the inside.
 */
export function entry({ art, title, rarity, tinted, size, inside, ontoggle, more, side }) {
  const tint = (part) => (part === tinted ? `rarity-${rarity}` : '');
  const sub = el('span', { class: `entry-sub ${tint('sub')}` });
  const squares = el('span', { class: 'entry-size' }, sizeText(size), inside && [', ', ...sizeText(inside), ' inside']);
  const amount = el('span', { class: 'entry-amount' });
  const value = el('span', { class: 'entry-value' });
  const line = el('button', { type: 'button', class: 'entry-line', 'aria-expanded': 'false', onclick: ontoggle },
    el('span', { class: 'entry-art' }, art),
    el('span', { class: 'entry-name' }, el('b', { class: tint('title') }, title), ' ', sub, ' ', squares),
    ' ',
    el('span', { class: 'entry-numbers' }, amount, ' ', value));
  const body = el('div', { class: 'entry-more', hidden: true });
  const node = el('li', { class: `entry edge-${rarity}` }, el('div', { class: 'entry-top' }, line, side), body);

  let content = null;
  node.update = (texts, open, ...details) => {
    setText(sub, texts.sub);
    setText(amount, texts.amount ?? '');
    setText(value, texts.value ?? '');
    setAttr(line, 'aria-expanded', String(open));
    node.classList.toggle('open', open);
    if (!show(body, open)) return;
    if (!content) {
      content = more();
      body.append(content);
    }
    content.update(...details);
  };
  return node;
}

/** Buttons that choose one of several groups. `options` for update are { id, name, count? }. */
export function filters(label, onpick) {
  const list = el('div', { class: 'filters', role: 'group', 'aria-label': label });
  // Browsers leave a chip that is cut off where it is. Only sideways, so that the page stays put.
  list.addEventListener('focusin', ({ target }) => {
    if (!target.matches(':focus-visible')) return;
    const [chip, box] = [target.getBoundingClientRect(), list.getBoundingClientRect()];
    const margin = parseFloat(getComputedStyle(list).paddingLeft);
    if (chip.left < box.left + margin) list.scrollLeft += chip.left - box.left - margin;
    else if (chip.right > box.right - margin) list.scrollLeft += chip.right - box.right + margin;
  });
  const made = new Map();
  list.update = (options, chosen) => {
    for (const [id, node] of made) show(node, options.some((option) => option.id === id));
    for (const { id, name } of options) {
      if (!made.has(id)) {
        made.set(id, button(name, () => onpick(id), 'filter'));
        list.append(made.get(id));
      }
      setAttr(made.get(id), 'aria-pressed', String(id === chosen));
    }
  };
  return list;
}

/** A line with a warning sign, hidden while there is nothing to say. */
export function warning(className = '') {
  const text = el('span');
  const node = el('p', { class: `warning ${className}`, hidden: true }, icon('alert'), text);
  node.update = (message) => {
    if (show(node, message)) setText(text, message);
  };
  return node;
}

/** The reason something is locked, with a lock. */
export function lockedLine() {
  const text = el('span');
  const node = el('p', { class: 'locked-line', hidden: true }, icon('lock'), text);
  node.update = (reason) => {
    if (show(node, reason)) setText(text, reason);
  };
  return node;
}
