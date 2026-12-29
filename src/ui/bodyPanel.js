// The runner: a figure that fills with their health, each part's HP and injuries, and food and water.
// Apart from it, the list of what to put right before the next run.

import B, { PARTS } from '../data/balance.js';
import { ITEMS } from '../data/items.js';
import { regenOf, restNeeded, total } from '../sim/body.js';
import { buy, eatAndDrink, eatRefusal, healAll, healedText, healRefusal, itemPrice, remedies, use } from '../sim/home.js';
import { lower } from '../sim/nowText.js';
import { el, keyed, setAttr, setText, show, svg } from './dom.js';
import { money, timeLeft } from './format.js';
import { icon } from './icons.js';
import { bar, button, PART_NAMES } from './parts.js';
import { BODY } from './silhouettes.js';

const LEFT = ['head', 'armR', 'legR'];
const RIGHT = ['chest', 'stomach', 'armL', 'legL'];
const METER_ICONS = { food: 'bowl', water: 'drop' };
const HURT_BELOW = B.body.critical; // share of HP drawn as badly hurt

/** The injuries of a part, in words. */
function injuries({ bleed, broken, zero }) {
  return [zero && 'Not working', bleed === 2 && 'Heavy bleed', bleed === 1 && 'Light bleed', broken && 'Fracture'].filter(Boolean);
}

/** The figure. Each part is an outline and a fill, cut off at its share of HP. */
function figure() {
  const parts = Object.entries(BODY.parts);
  const markup = parts.map(([name, d]) => `
    <clipPath id="level-${name}"><rect width="120" height="224"/></clipPath>
    <path class="part-base" d="${d}"/><path class="part-fill" d="${d}" clip-path="url(#level-${name})"/>`).join('');
  const node = svg(BODY.viewBox, markup, 'figure');
  node.removeAttribute('aria-hidden');
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', 'Your runner');
  const nodes = parts.map(([name], i) => ({
    name,
    level: node.querySelector(`#level-${name} rect`),
    base: node.querySelectorAll('.part-base')[i],
    fill: node.querySelectorAll('.part-fill')[i],
  }));
  let boxes = null;

  node.update = (body) => {
    if (!node.getClientRects().length) return; // no sizes while the tab is hidden
    boxes ??= nodes.map(({ base }) => base.getBBox());
    nodes.forEach(({ name, level, base, fill }, i) => {
      const { hp, max, zero, broken } = body.parts[name];
      const state = zero ? 'zero' : hp / max < HURT_BELOW ? 'hurt' : broken ? 'broken' : 'well';
      setAttr(level, 'y', (boxes[i].y + boxes[i].height * (1 - hp / max)).toFixed(1));
      setAttr(base, 'data-state', state);
      setAttr(fill, 'data-state', state);
    });
  };
  return node;
}

/** What a part heals a second. It keeps its place when there is nothing to show. */
function healRate() {
  const seen = el('span', { 'aria-hidden': 'true' });
  const spoken = el('span', { class: 'hidden-text' });
  const node = el('span', { class: 'rate' }, seen, spoken);
  node.update = (rate) => {
    const text = Math.max(0.01, rate).toFixed(2); // never 0.00 while it heals
    setText(seen, rate ? `+${text}/s` : '');
    setText(spoken, rate ? `heals ${text} HP a second` : '');
  };
  return node;
}

/** A part's HP and injuries, with `rate`, if given, beside the bar. */
export function readout(name, rate = null) {
  const hp = el('b');
  const level = bar();
  const wounds = el('span', { class: 'wounds' });
  const node = el('li', { class: 'readout' }, el('span', {}, PART_NAMES[name]), hp, rate ? el('div', { class: 'healing' }, level, rate) : level, wounds);
  node.update = (part) => {
    setText(hp, `${Math.ceil(part.hp)}/${part.max}`);
    level.update(part.hp / part.max);
    const list = injuries(part);
    if (show(wounds, list.length)) setText(wounds, list.join(', ').replace(/, [A-Z]/g, (start) => start.toLowerCase()));
    node.classList.toggle('hurt', part.zero || part.hp / part.max < HURT_BELOW);
  };
  return node;
}

/** Food or water. */
export function meter(name, art) {
  const value = el('b');
  const level = bar(name.toLowerCase());
  const node = el('div', { class: 'meter' }, icon(art), el('span', {}, name), value, level);
  node.update = (n) => {
    setText(value, Math.ceil(n));
    level.update(n / B.body.meter);
    node.classList.toggle('hurt', n < B.run.eatBelow);
  };
  return node;
}

const WOUNDS = {
  surgery: (part) => `${PART_NAMES[part]} not working`,
  splint: (part) => `${PART_NAMES[part]} fractured`,
  medkit: () => 'Lost health',
  painkiller: () => 'In pain',
};
const LACKS = { food: 'Hungry', water: 'Thirsty' };
const USE = { food: 'Eat', drink: 'Drink', med: 'Use' };

/** Something to put right, with one button that uses the item for it, or buys it first. `update(remedy)`. */
function remedyRow(ctx, { id: first, part, meter }) {
  let id = first;
  const have = () => ctx.state.items[id] ?? 0;
  const text = el('span');
  const act = button(text, () => (have() ? ctx.act(use, id, part ?? undefined) : ctx.act(buy, id, 1)));
  const art = icon(meter ? METER_ICONS[meter] : ITEMS[id].icon);
  const node = el('li', {}, art, el('span', {}, meter ? LACKS[meter] : WOUNDS[id](part)), act);
  node.update = (remedy) => {
    id = remedy.id;
    const { name, type } = ITEMS[id];
    setText(text, have() ? `${USE[type]} ${lower(name)} (${have()})` : `Buy ${lower(name)} for ${money(itemPrice(id))}`);
  };
  return node;
}

/** What to put right before the next run. `update(turnsBack)` takes what checkGo said. */
export function remedyList(ctx) {
  const node = el('ul', { class: 'wound-list' });
  node.update = (turnsBack) => {
    const list = remedies(ctx.state, turnsBack);
    show(node, list.length);
    keyed(node, list, ({ id, part, meter }) => `${meter ?? id} ${part}`, (remedy) => remedyRow(ctx, remedy), (row, remedy) => row.update(remedy));
  };
  return node;
}

/** A button that does all of one kind at once, with why it would do nothing under it. */
function careButton(ctx, id, name, action, refusal) {
  const why = el('p', { class: 'care-why', id });
  // Never disabled, so that it keeps the focus and can say why.
  const act = button(name, () => ctx.act(action));
  const node = el('div', {}, act, why);
  node.update = () => {
    const reason = refusal(ctx.state);
    setAttr(act, 'aria-disabled', reason && 'true');
    setAttr(act, 'aria-describedby', reason && id);
    setText(why, reason ?? '');
  };
  return node;
}

export function bodyPanel(ctx) {
  const rates = Object.fromEntries(PARTS.map((name) => [name, healRate()]));
  const readouts = Object.fromEntries(PARTS.map((name) => [name, readout(name, rates[name])]));
  const drawing = figure();
  const overall = el('b');
  const rest = el('span');
  const healed = el('p', { class: 'healed' });
  const heal = careButton(ctx, 'heal-why', 'Heal all', healAll, healRefusal);
  const eat = careButton(ctx, 'eat-why', 'Eat and drink', eatAndDrink, eatRefusal);
  const food = meter('Food', METER_ICONS.food);
  const water = meter('Water', METER_ICONS.water);

  const node = el('div', { class: 'stage' },
    el('p', { class: 'overall' }, el('span', {}, 'Health '), overall, rest),
    el('div', { class: 'body' },
      el('ul', {}, LEFT.map((name) => readouts[name])),
      drawing,
      el('ul', {}, RIGHT.map((name) => readouts[name]))),
    el('div', { class: 'meters' }, food, water),
    el('div', { class: 'care' }, heal, eat),
    healed);

  node.update = () => {
    const { body } = ctx.state;
    drawing.update(body);
    for (const name of PARTS) {
      readouts[name].update(body.parts[name]);
      rates[name].update(regenOf(body, name));
    }
    setText(overall, `${Math.floor(total(body) * 100)}%`);
    const longest = Math.max(...Object.values(restNeeded(body)));
    if (show(rest, longest)) setText(rest, `Healed by rest in ${timeLeft(longest)}`);
    setText(healed, healedText(ctx.state) ?? '');
    heal.update();
    eat.update();
    food.update(body.food);
    water.update(body.water);
  };
  return node;
}
