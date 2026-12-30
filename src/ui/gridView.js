// A container, backpack or rig as a grid of squares, with every stack at its real size. The line that names
// what was tapped goes with it.

import { ITEMS } from '../data/items.js';
import { shapeOf } from '../data/shapes.js';
import { definition, label, rarityName } from '../sim/equipment.js';
import { placedShape } from '../sim/grid.js';
import { rarityOf } from '../sim/pack.js';
import { el, keyed, setAttr, setText } from './dom.js';
import { number } from './format.js';
import { icon } from './icons.js';
import { cropped, equipmentArt } from './silhouettes.js';

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
const GOOD = 2; // rarity from which a find gets a bigger moment
const LIT = 280; // ms a find is lit where it lay before it moves
const LIT_GOOD = 620; // the same for a good one
const MOVE = 380; // ms
const LEAVE = 420; // ms a dropped item takes to go
const MOST_EFFECTS = 12; // in one grid at a time

export const isGood = (rarity) => rarity >= GOOD;

/** The stacks of a backpack or rig as `gridView` takes them. The stack itself is the key, so it has to stay the same object. */
export const stacksIn = (bag) => bag.stacks.map((stack) => {
  const [w, h] = placedShape(stack);
  const { x, y, id, n, inst, rounds } = stack;
  return { key: stack, x, y, w, h, known: true, id, n, inst, rounds, rarity: rarityOf(stack) };
});

const FATES = { left: 'no room', part: 'no room for all', kept: 'taken' };

const roundsIn = (rounds) => rounds.reduce((sum, count) => sum + count, 0);

/** What a stack is, as its `name` and the `rest`: its rarity, rounds, size and what became of it. */
function wordsFor({ words, known, id, n, inst, rounds, rarity, w, h, fate }) {
  if (words) return words;
  const size = `${w}×${h}`;
  if (!known) return { name: 'Not identified yet', rest: `, ${size}` };
  const { name, rounds: holds } = ITEMS[id] ?? definition(id);
  const isItem = Boolean(ITEMS[id]);
  const total = rounds && `${roundsIn(rounds)} of ${holds * n} rounds`;
  return {
    name: isItem ? `${name}${n > 1 ? ` ×${number(n)}` : ''}` : inst ? label(inst) : `${rarityName(rarity)} ${name}`,
    rest: [isItem && rarityName(rarity), total, size, FATES[fate]].filter(Boolean).map((part) => `, ${part}`).join(''),
  };
}

/** Every magazine of a stack, filled as far as it is. */
const magazines = ({ id, rounds }) => el('span', { class: 'mags' }, rounds.map((count) => {
  const fill = el('i');
  fill.style.height = `${(count / ITEMS[id].rounds) * 100}%`;
  return el('span', { class: 'mag' }, fill);
}));

/** The picture of a stack across its squares, turned if the stack lies on its side. */
function pictureOf(stack) {
  const { id, rounds, w, h, isTile } = stack;
  if (isTile) return el('span', { class: 'tile-art' }, equipmentArt(id));
  const isTurned = shapeOf(id)[0] !== w;
  const art = rounds ? magazines(stack) : cropped(id, ITEMS[id] ? icon(ITEMS[id].icon) : equipmentArt(id));
  const node = el('span', { class: `art ${isTurned ? 'turned' : ''}` }, art);
  node.style.setProperty('--art-w', isTurned ? h : w);
  node.style.setProperty('--art-h', isTurned ? w : h);
  return node;
}

function setSpot(node, { x, y, w, h }) {
  for (const [name, value] of Object.entries({ x, y, w, h })) {
    if (node.style.getPropertyValue(`--${name}`) !== String(value)) node.style.setProperty(`--${name}`, value);
  }
}

/** One stack. Of an unknown one it has only what it is given: where it is and how big. */
function makeItem(stack) {
  const button = el('button', { type: 'button', class: 'grid-item', tabIndex: -1 });
  const node = el('li', {}, button);
  let drawn = null; // what the button shows, as text
  let look = 'unknown'; // the class that goes with it
  let count;
  let scan;
  node.update = (next) => {
    const { known, active, progress, id, n, rarity, rounds, fate } = next;
    setSpot(node, next);
    const wanted = known ? `${id} ${rounds} ${next.w}` : 'unknown';
    if (drawn !== wanted) {
      drawn = wanted;
      count = known && el('span', { class: 'count' });
      scan = null;
      button.replaceChildren(...(known ? [pictureOf(next), count] : [el('span', { class: 'mark' }, '?')]).filter(Boolean));
      button.classList.remove(look); // and no other, since the picked one stays marked
      look = next.isVacant ? 'vacant' : known ? `edge-${rarity}` : 'unknown';
      button.classList.add(look);
    }
    button.classList.toggle('in-hand', Boolean(next.isInHand));
    if (count) setText(count, rounds ? roundsIn(rounds) : n > 1 ? number(n) : '');
    for (const name of Object.keys(FATES)) button.classList.toggle(name, fate === name);
    button.classList.toggle('active', Boolean(active));
    if (active && !scan) {
      scan = el('i', { class: 'scan' });
      button.prepend(scan);
    } else if (!active && scan) {
      scan.remove();
      scan = null;
    }
    if (scan) scan.style.transform = `scaleY(${progress.toFixed(3)})`;
    const { name, rest } = wordsFor(next);
    setAttr(button, 'aria-label', name + rest);
  };
  node.update(stack);
  return node;
}

const ARROWS = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };

/** The nearest stack that way: straight on before off to the side. */
function neighbour(stacks, from, [dx, dy]) {
  const middle = ({ x, y, w, h }) => [x + w / 2, y + h / 2];
  const [fromX, fromY] = middle(from);
  const ahead = stacks.filter((stack) => stack.key !== from.key).map((stack) => {
    const [x, y] = middle(stack);
    const along = (x - fromX) * dx + (y - fromY) * dy;
    const aside = Math.abs((x - fromX) * dy) + Math.abs((y - fromY) * dx);
    return { stack, along, cost: along + aside * 2 };
  }).filter(({ along }) => along > 0);
  return ahead.sort((a, b) => a.cost - b.cost)[0]?.stack ?? null;
}

/**
 * A grid. `update({ of, w, h, stacks, dim })` draws { key, x, y, w, h, known } with, once known, { id, n, rarity }
 * and, if it has them, { inst, rounds, fate }. One that `isTile` is shown whole in its square, whatever its shape,
 * can be `isVacant` or `isInHand`, and has its own `words`. An unknown one can be `active`, with its `progress`. Elements
 * stay with their key and move; a stack that goes is seen leaving. When `of` changes, it is another container
 * or bag, and everything is replaced at once.
 *
 * Tapping a stack, or moving to it with the keyboard, sets `picked`, for `pickedLine`. It is let go when the
 * focus leaves the grid. A stack that is only handed the focus, since the one that had it went, is not picked.
 *
 * `sky` is an element over the whole screen that stacks fly across on their way here, by default the grid itself.
 */
export function gridView({ label: name, sky: given }) {
  const list = el('ul', { class: 'grid-items' });
  const effects = el('div', { class: 'fx', 'aria-hidden': 'true' });
  const node = el('div', { class: 'grid', role: 'group', 'aria-label': name, tabIndex: -1 }, list, effects);
  const sky = given ?? effects;
  const rows = new Map(); // key to element
  let stacks = [];
  let shown; // what `of` was
  let picked = null; // the key of the stack to name
  let isUpdating = false; // the focus is handed on, which is not the player moving to something
  let isAway = false; // the browser itself has lost the focus, and will give it back

  /** Shows something that is only there while it moves. The oldest make way. */
  function addEffect(thing, frames, options, layer = effects) {
    layer.append(thing);
    while (layer.childElementCount > MOST_EFFECTS) layer.firstChild.remove();
    thing.animate(frames, options).finished.then(() => thing.remove(), () => {});
  }

  function leave(row) {
    if (REDUCED.matches || !node.getClientRects().length) return;
    row.classList.add('going');
    row.firstChild.tabIndex = -1;
    addEffect(row, [
      { opacity: 1, transform: 'none' },
      { opacity: 1, transform: 'translateY(-4px) scale(0.94)', offset: 0.3 },
      { opacity: 0, transform: 'translateY(26px) scale(0.8)' },
    ], { duration: LEAVE, easing: 'ease-in', fill: 'forwards' });
  }

  function pick(key) {
    picked = key;
    for (const [other, row] of rows) {
      row.firstChild.classList.toggle('picked-item', other === key);
    }
    if (rows.has(key)) for (const [other, row] of rows) row.firstChild.tabIndex = other === key ? 0 : -1;
    node.onpick?.();
  }

  const keyAt = (target) => [...rows].find(([, row]) => row.contains(target))?.[0];

  list.addEventListener('click', ({ target, detail }) => {
    const key = keyAt(target);
    // A second tap lets go of it. The keyboard, which has picked it on the way there, uses Escape.
    if (key !== undefined) pick(key === picked && detail > 0 ? null : key);
  });
  list.addEventListener('focusin', ({ target }) => {
    if (!isUpdating && !isAway && target.matches(':focus-visible')) pick(keyAt(target));
    isAway = false;
  });
  node.addEventListener('focusout', ({ relatedTarget }) => {
    isAway = !document.hasFocus();
    if (!isUpdating && !isAway && !node.contains(relatedTarget)) node.unpick();
  });
  list.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') pick(null);
    if (!ARROWS[event.key]) return;
    event.preventDefault();
    const from = stacks.find(({ key }) => key === keyAt(event.target));
    const next = from && neighbour(stacks, from, ARROWS[event.key]);
    if (next) rows.get(next.key).firstChild.focus();
  });

  function draw({ of, w, h, stacks: next, dim = false }) {
    const isOther = of !== shown;
    const hadFocus = isOther && node.contains(document.activeElement);
    if (isOther) {
      list.replaceChildren();
      effects.replaceChildren();
      rows.clear();
      picked = null;
    }
    shown = of;
    stacks = next;
    setSpot(node, { w, h });
    node.classList.toggle('dim', dim);

    const wanted = new Set(stacks.map(({ key }) => key));
    const gone = [...rows].filter(([key]) => !wanted.has(key));
    for (const [key] of gone) rows.delete(key);
    if (gone.some(([key]) => key === picked)) picked = null;
    keyed(list, stacks, ({ key }) => key, (stack) => {
      const row = makeItem(stack);
      rows.set(stack.key, row);
      return row;
    }, (row, stack) => row.update(stack));
    for (const [, row] of gone) leave(row);
    // Tab stops once at every grid, and the arrow keys go on from there.
    if (stacks.length && !list.querySelector('[tabindex="0"]')) list.querySelector('button').tabIndex = 0;
    if (hadFocus) (list.querySelector('button') ?? node).focus({ preventScroll: true });
  }

  node.update = (content) => {
    isUpdating = true;
    draw(content);
    isUpdating = false;
  };

  /** The stack that was tapped, or null. */
  node.picked = () => stacks.find(({ key }) => key === picked) ?? null;
  node.unpick = () => { if (picked !== null) pick(null); };

  /** The element of a stack, if it is here. */
  node.itemOf = (key) => rows.get(key);

  /** Lights up a stack that has just become known, brighter if it is good. */
  node.light = (key) => {
    const row = rows.get(key);
    if (REDUCED.matches || !row) return;
    const { rarity, x, y, w, h } = stacks.find((stack) => stack.key === key);
    row.firstChild.animate([{ filter: 'brightness(2.6)' }, { filter: 'none' }], isGood(rarity) ? LIT_GOOD : LIT);
    if (!isGood(rarity)) return;
    const rays = el('div', { class: `rays edge-${rarity}` });
    setSpot(rays, { x, y, w, h });
    addEffect(rays, [
      { opacity: 0, transform: 'scale(0.3) rotate(-40deg)' },
      { opacity: 0.9, transform: 'scale(1) rotate(0deg)', offset: 0.35 },
      { opacity: 0, transform: 'scale(1.15) rotate(25deg)' },
    ], { duration: LIT_GOOD + MOVE, easing: 'ease-out' });
  };

  /**
   * Brings a stack in from where it lay, `from` an element of another grid, whose squares can have another size.
   * It is in its place already, and hidden there until what flies over the `sky` arrives. If it went onto a stack
   * that `wasHere`, that one stays visible.
   */
  node.bringIn = (key, from, wasHere) => {
    const stack = stacks.find((other) => other.key === key);
    const start = from.getBoundingClientRect();
    if (REDUCED.matches || !stack || !start.width) return;
    const flyer = makeItem({ ...stack, n: wasHere ? 1 : stack.n });
    flyer.classList.add('moving');
    flyer.firstChild.tabIndex = -1;
    // Its own element can still move within the grid, so its place is worked out from the grid's.
    const [all, base] = [node, sky].map((at) => at.getBoundingClientRect());
    const square = all.width / Number(node.style.getPropertyValue('--w'));
    const [wide, tall] = [stack.w * square, stack.h * square];
    const [x, y] = [all.x + stack.x * square, all.y + stack.y * square];
    flyer.style.left = `${x - base.x}px`;
    flyer.style.top = `${y - base.y}px`;
    const dx = start.x + start.width / 2 - x - wide / 2;
    const dy = start.y + start.height / 2 - y - tall / 2;
    // It lay the other way round if its sides have changed places.
    const isTurned = (start.width > start.height) !== (stack.w > stack.h) && stack.w !== stack.h;
    const there = `translate(${dx}px, ${dy}px) rotate(${isTurned ? 90 : 0}deg)`;
    const size = Math.sqrt((start.width * start.height) / (wide * tall));
    const lit = isGood(stack.rarity) ? LIT_GOOD : LIT;
    const time = lit + MOVE;
    addEffect(flyer, [
      { transform: `${there} scale(${size})` },
      { transform: `${there} scale(${size * (isGood(stack.rarity) ? 1.2 : 1.08)})`, offset: (lit * 0.6) / time },
      { transform: `${there} scale(${size})`, offset: lit / time, easing: 'cubic-bezier(0.5, 0, 0.2, 1)' },
      { transform: 'none' },
    ], { duration: time }, sky);
    flyer.firstChild.animate([{ filter: 'brightness(2.4)' }, { filter: 'none' }], lit);
    if (!wasHere) rows.get(key).animate([{ opacity: 0 }, { opacity: 0 }], time);
  };

  /** Takes over the focus from something that goes. That is not the player moving here, so nothing is picked. */
  node.takeFocus = () => {
    isUpdating = true;
    (list.querySelector('[tabindex="0"]') ?? node).focus({ preventScroll: true });
    isUpdating = false;
  };
  return node;
}

/**
 * The line that names what was tapped in any of these grids. Call `update` after theirs. It has a place of its
 * own, but for a stack in one of the `upper` grids it is `over` the line above it where that is all there is in view.
 */
export function pickedLine(grids, upper, hint) {
  const name = el('b');
  const rest = el('span');
  const node = el('p', { class: 'picked' }, el('span', { class: 'picked-text' }, name, rest));
  node.update = () => {
    const stack = grids.map((grid) => grid.picked()).find(Boolean);
    const words = stack ? wordsFor(stack) : { name: '', rest: hint };
    node.classList.toggle('none', !stack);
    node.classList.toggle('over', upper.some((grid) => grid.picked()));
    setText(name, words.name);
    setText(rest, words.rest);
    setAttr(name, 'class', stack?.known && !stack.isVacant && `rarity-${stack.rarity}`);
  };
  for (const grid of grids) {
    grid.onpick = () => {
      if (grid.picked()) for (const other of grids) if (other !== grid) other.unpick();
      node.update();
    };
  }
  node.unpick = () => { for (const grid of grids) grid.unpick(); };
  return node;
}
