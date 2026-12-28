// The runner: a figure that fills with their health, each part's HP and injuries, wounds to treat,
// and food and water.

import B, { PARTS } from '../data/balance.js';
import { ITEMS } from '../data/items.js';
import { MAPS } from '../data/maps.js';
import { restNeeded, total, treatments } from '../sim/body.js';
import { use } from '../sim/home.js';
import { el, keyed, setAttr, setText, show, svg } from './dom.js';
import { duration, timeLeft } from './format.js';
import { icon } from './icons.js';
import { bar, button, PART_NAMES } from './parts.js';
import { BODY } from './silhouettes.js';

const LEFT = ['head', 'armR', 'legR'];
const RIGHT = ['chest', 'stomach', 'armL', 'legL'];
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

function readout(name) {
  const hp = el('b');
  const level = bar();
  const wounds = el('span', { class: 'wounds' });
  const node = el('li', { class: 'readout' }, el('span', {}, PART_NAMES[name]), hp, level, wounds);
  node.update = (part) => {
    setText(hp, `${Math.ceil(part.hp)}/${part.max}`);
    level.update(part.hp / part.max);
    const list = injuries(part);
    if (show(wounds, list.length)) setText(wounds, list.join(', '));
    node.classList.toggle('hurt', part.zero || part.hp / part.max < HURT_BELOW);
  };
  return node;
}

function meter(name, art) {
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

/** A wound that can be treated at home. `update({ med, part })`. */
function woundRow(ctx, { med, part }) {
  const { name } = ITEMS[med];
  const text = el('span');
  const treat = button(text, () => ctx.act(use, med, part ?? undefined));
  const shop = button(`Buy ${name.toLowerCase()}`, () => ctx.go('shop'));
  const node = el('li', {}, icon(ITEMS[med].icon), el('span', {}, WOUNDS[med](part)), treat, shop);
  node.update = () => {
    const have = ctx.state.items[med] ?? 0;
    show(shop, !have);
    if (show(treat, have)) setText(text, `Use ${name.toLowerCase()} (${have})`);
  };
  return node;
}

export function bodyPanel(ctx) {
  const readouts = Object.fromEntries(PARTS.map((name) => [name, readout(name)]));
  const drawing = figure();
  const overall = el('b');
  const rest = el('span');
  const food = meter('Food', 'bowl');
  const water = meter('Water', 'drop');
  const wounds = el('ul', { class: 'wound-list' });
  const now = el('b');
  const where = el('span');
  const running = el('div', { class: 'running' }, where, now);

  const node = el('div', { class: 'stage' },
    el('p', { class: 'overall' }, el('span', {}, 'Health '), overall, rest),
    el('div', { class: 'body' },
      el('ul', {}, LEFT.map((name) => readouts[name])),
      drawing,
      el('ul', {}, RIGHT.map((name) => readouts[name]))),
    running,
    el('div', { class: 'meters' }, food, water),
    wounds);

  node.update = () => {
    const { body, run, items } = ctx.state;
    drawing.update(body);
    for (const name of PARTS) readouts[name].update(body.parts[name]);
    setText(overall, `${Math.floor(total(body) * 100)}%`);
    const { heal, mend } = restNeeded(body);
    const longest = Math.max(heal, mend);
    if (show(rest, longest && !run)) setText(rest, `Healed by rest in ${timeLeft(longest)}`);
    food.update(body.food);
    water.update(body.water);

    // Medkits and painkillers are only worth a line if there is one to use.
    const list = run ? [] : treatments(body).filter(({ med, part }) => part || items[med]);
    show(wounds, list.length);
    keyed(wounds, list, ({ med, part }) => `${med} ${part}`, (wound) => woundRow(ctx, wound), (row) => row.update());

    if (show(running, run)) {
      setText(where, `${MAPS[run.map].name}, ${duration(run.t)}`);
      setText(now, run.now);
    }
  };
  return node;
}
