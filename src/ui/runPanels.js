// The parts of the run screen: health, the gun in hand, what is worn, the container, the backpack and the rig.

import B, { PARTS } from '../data/balance.js';
import { GUNS } from '../data/guns.js';
import { CONTAINERS, DROPS } from '../data/maps.js';
import { shapeOf } from '../data/shapes.js';
import { shouldLeave } from '../sim/body.js';
import { statLines, traits } from '../sim/describe.js';
import { label } from '../sim/equipment.js';
import { isFull } from '../sim/grid.js';
import { packValue } from '../sim/pack.js';
import { gunInHand, searchView, spareAmmo, squares } from '../sim/watch.js';
import { meter, readout } from './bodyPanel.js';
import { el, setAttr, setText, show } from './dom.js';
import { number, shortMoney } from './format.js';
import { EMPTY } from './gearPanel.js';
import { gridView, stacksIn } from './gridView.js';
import { icon } from './icons.js';
import { bar, SLOT_NAMES } from './parts.js';
import { equipmentArt } from './silhouettes.js';

const [, HELD_HEIGHT] = shapeOf('m_light'); // squares, the tallest a magazine is
const FLASH = 1; // HP lost at once that makes a part flash, so that slow bleeding does not

/** HP and injuries of every part, with food and water. */
export function vitals() {
  const parts = Object.fromEntries(PARTS.map((name) => [name, readout(name)]));
  const food = el('li', { class: 'supply' }, meter('Food', 'bowl'));
  const water = el('li', { class: 'supply' }, meter('Water', 'drop'));
  const { head, chest, stomach, armR, armL, legR, legL } = parts;
  const node = el('ul', { class: 'vitals' }, head, chest, stomach, armR, armL, food, legR, legL, water); // three rows of three
  const before = {};
  node.update = ({ body }) => {
    for (const name of PARTS) {
      parts[name].update(body.parts[name]);
      const { hp } = body.parts[name];
      if (before[name] - hp >= FLASH && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        parts[name].animate([{ background: 'rgb(255 47 125 / 55%)' }, { background: 'transparent' }], 450);
      }
      before[name] = hp;
    }
    food.firstChild.update(body.food);
    water.firstChild.update(body.water);
  };
  return node;
}

const MAG_WORDS = { full: 'full', part: 'part full', empty: 'empty' };

function spareText(rig, gun) {
  const spare = spareAmmo(rig, gun);
  const { ammo } = GUNS[gun.id];
  const holder = ammo === 'cell' ? 'Cells' : 'Mags';
  const mags = Object.keys(MAG_WORDS).filter((key) => spare[key]).map((key) => `${spare[key]} ${MAG_WORDS[key]}`);
  const loose = `${spare.loose ? number(spare.loose) : 'No'} loose ${ammo === 'shell' ? 'shells' : 'rounds'}`;
  return [ammo !== 'shell' && `${holder}: ${mags.join(', ') || 'none'}`, ammo !== 'cell' && loose].filter(Boolean);
}

/** The gun in use, what is loaded and what is left for it. */
export function gunPanel() {
  const art = el('span', { class: 'gun-pic' });
  const name = el('b');
  const loaded = el('b', { class: 'loaded' });
  const level = bar();
  const spare = el('span', { class: 'spare' });
  const node = el('div', { class: 'gun' }, art, name, loaded, level, spare);
  let drawn;
  node.update = (state) => {
    const gun = gunInHand(state);
    if (drawn !== gun?.id) {
      art.replaceChildren(gun ? equipmentArt(gun.id) : '');
      drawn = gun?.id;
    }
    setText(name, gun ? label(gun) : 'Bare hands');
    setAttr(name, 'class', gun && `rarity-${gun.rarity}`);
    const { size = 0, rounds = 0 } = gun?.loaded ?? {};
    const isReloading = state.run.fight?.runner.reloading;
    setText(loaded, isReloading ? 'Reloading' : gun ? `${rounds}/${size}` : '');
    show(level, gun);
    level.update(size ? rounds / size : 0);
    node.classList.toggle('low', Boolean(gun) && !rounds);
    const parts = gun ? spareText(state.run.rig, gun) : ['Out of ammo'];
    if (spare.dataset.text !== parts.join()) {
      spare.dataset.text = parts.join();
      spare.replaceChildren(...parts.map((text) => el('span', {}, text)));
    }
  };
  return node;
}

/** Hurt enough to leave for, or the head or chest as low as its bar shows it, whatever the orders. */
const isBadlyHurt = ({ body, orders }) => shouldLeave(body, orders.leaveAt)
  || ['head', 'chest'].some((name) => body.parts[name].hp / body.parts[name].max < B.body.critical);

/**
 * Overall health and loaded rounds, for the head line of a phone, where the panels for them can be out of view.
 * What is badly hurt or empty has a mark and stands out.
 */
export function conditionLine() {
  const part = (name, before, after) => {
    const [mark, value, words] = [el('span', { 'aria-hidden': 'true' }, '!'), el('b'), el('span', { class: 'hidden-text' })];
    const node = el('span', { class: name }, mark, before, value, words);
    node.update = (text, isBad, said) => {
      setText(value, text);
      show(mark, isBad);
      node.classList.toggle('bad', isBad);
      setText(words, isBad ? said : after);
    };
    return node;
  };
  const hp = part('hp', 'HP ', '');
  const loaded = part('rounds', '', ' rounds loaded');
  const node = el('div', { class: 'condition' }, hp, loaded);
  node.update = (state) => {
    const parts = Object.values(state.body.parts);
    const sum = (key) => Math.ceil(parts.reduce((all, each) => all + each[key], 0));
    hp.update(`${sum('hp')}/${sum('max')}`, isBadlyHurt(state), ', badly hurt');
    const gun = gunInHand(state);
    const { size = 0, rounds = 0 } = gun?.loaded ?? {};
    loaded.update(gun ? `${rounds}/${size}` : 'No gun', !rounds, gun ? ' rounds loaded, empty' : '');
  };
  return node;
}

// --- Worn gear ---

const MOST_STATS = 3;
const GUN_STATS = ['dmg', 'rate', 'acc'];

/** What a worn piece is and does, as `pickedLine` takes it. */
function wordsForWorn(slot, inst, isInHand) {
  if (!inst) return { name: '', rest: `${SLOT_NAMES[slot]}: nothing` };
  const lines = statLines(inst);
  const stats = GUNS[inst.id]
    ? GUN_STATS.map((key) => lines.find((line) => line.key === key)).map(({ label: name, text }, i) => `${i ? name.toLowerCase() : name} ${text}`)
    : lines.slice(0, MOST_STATS).map(({ label: name, text }) => `${name}: ${text}`);
  const names = traits(inst).map(({ name }) => name).filter((name) => name !== 'Bonus');
  const where = `, ${SLOT_NAMES[slot]}${isInHand ? ', in hand' : ''}`;
  return { name: label(inst), rest: [where, stats.join(', '), names.join(', ')].filter(Boolean).join('. ') };
}

/** Everything worn, as small tiles in a row that can be picked like items. */
export function wornPanel() {
  const slots = Object.keys(SLOT_NAMES);
  const grid = gridView({ label: 'Worn gear' });
  const node = el('div', { class: 'worn' }, grid);
  const drawn = {}; // the stack of each slot, made anew only when it changes, since this runs all the time
  node.grid = grid;
  node.update = (state) => {
    const hand = gunInHand(state);
    const stacks = slots.map((slot, x) => {
      const inst = state.equipped[slot] ?? null;
      const isInHand = Boolean(inst) && inst === hand;
      if (drawn[slot]?.inst !== inst || drawn[slot].isInHand !== isInHand) {
        drawn[slot] = {
          key: `${slot} ${inst?.uid}`, x, y: 0, w: 1, h: 1, n: 1, known: true, isTile: true, isVacant: !inst, isInHand, inst,
          id: inst?.id ?? EMPTY[slot], rarity: inst?.rarity, words: wordsForWorn(slot, inst, isInHand),
        };
      }
      return drawn[slot];
    });
    grid.update({ of: 'worn', w: slots.length, h: 1, stacks });
  };
  return node;
}

// --- Container, backpack and rig ---

const spaceText = (bag) => {
  const { used, total } = squares(bag);
  return `${used}/${total}`;
};

const head = (...children) => el('p', { class: 'grid-head' }, ...children);

/** The [width, height] of the largest container there can be. */
export const LARGEST = [Math.max(DROPS.grid[0], ...Object.values(CONTAINERS).map(({ grid }) => grid[0])), B.search.maxHeight];

/**
 * The window that a container opens in, or what guards dropped. `update` takes what is searched as a state with
 * that search, and `money` that was in it as { cash, coins }; or null to close the window.
 */
export function boxWindow() {
  const title = el('span', { class: 'grid-title' });
  const count = el('b');
  const cash = el('b');
  const coins = el('b');
  const ghosts = el('span', { class: 'coins' }, icon('ghost'), el('span', { class: 'hidden-text' }, 'Ghost coins '), coins);
  const money = el('span', { class: 'worth' }, cash, ' ', ghosts);
  const grid = gridView({ label: 'Container' });
  const said = el('p', { class: 'box-text' });
  const lid = bar('lid');
  const over = el('div', { class: 'box-over' }, said, lid);
  const node = el('div', { class: 'box', role: 'group' }, head(title, ' ', count, money), el('div', { class: 'box-room' }, grid, over));
  node.hidden = true;
  node.grid = grid;

  node.update = (state, found) => {
    if (!state) {
      if (node.hidden) return;
      if (node.contains(document.activeElement)) node.onclose?.(); // while it is still there to take the focus from
      node.hidden = true;
      grid.update({ of: null, w: LARGEST[0], h: LARGEST[1], stacks: [] });
      return;
    }
    const { phase, search, target } = state.run;
    const view = searchView(state);
    const isOpening = phase === 'open';
    setText(title, view.title);
    setAttr(node, 'aria-label', view.title);
    setText(count, view.total ? `${view.known}/${view.total}` : '');
    if (show(cash, found?.cash)) setText(cash, shortMoney(found.cash));
    if (show(ghosts, found?.coins)) setText(coins, number(found.coins));
    setText(said, isOpening ? 'Opening' : view.total ? '' : 'Empty');
    if (show(lid, isOpening)) lid.update(view.progress);
    const stacks = view.stacks.map((stack, key) => ({ ...stack, key, progress: stack.active ? view.progress : 0 }));
    const { w, h } = view;
    over.style.setProperty('--w', w);
    over.style.setProperty('--h', h);
    grid.update({ of: isOpening ? target : search, w, h, stacks, dim: !isOpening && phase !== 'identify' });
    node.hidden = false;
  };
  return node;
}

export function packPanel(sky) {
  const space = el('b');
  const worth = el('b');
  const grid = gridView({ label: 'Backpack', sky });
  const node = el('div', { class: 'pack' },
    head(el('span', { class: 'grid-title' }, 'Backpack'), ' ', space, el('span', { class: 'worth' }, el('span', { class: 'hidden-text' }, 'worth '), worth)),
    grid);
  node.grid = grid;
  node.update = ({ run }) => {
    const { pack } = run;
    setText(space, spaceText(pack));
    space.classList.toggle('full', isFull(pack));
    setText(worth, shortMoney(packValue(pack)));
    grid.update({ of: run, w: pack.w, h: pack.h, stacks: stacksIn(pack) });
  };
  return node;
}

/** The rig. Magazines out of a gun that it has no room for are in `held`, to place where nothing is below it. */
export function rigPanel(sky) {
  const space = el('b');
  const grid = gridView({ label: 'Rig', sky });
  const text = 'No room in the rig';
  const heldGrid = gridView({ label: text, sky });
  const held = el('div', { class: 'held' }, head(text), heldGrid);
  const node = el('div', { class: 'rig' }, head(el('span', { class: 'grid-title' }, 'Rig'), ' ', space), grid);
  node.held = held;
  node.grid = grid;
  node.heldGrid = heldGrid;
  node.update = ({ run }) => {
    const { rig } = run;
    setText(space, spaceText(rig));
    grid.update({ of: run, w: rig.w, h: rig.h, stacks: stacksIn(rig) });
    show(held, rig.held.length);
    // They have no place of their own, so they stand side by side.
    const [wide, tall] = [Math.min(rig.w, rig.held.length), Math.ceil(rig.held.length / rig.w) * HELD_HEIGHT];
    const stacks = stacksIn({ stacks: rig.held }).map((stack, i) => ({ ...stack, x: i % rig.w, y: Math.floor(i / rig.w) * HELD_HEIGHT }));
    heldGrid.update({ of: run, w: wide, h: tall, stacks });
  };
  return node;
}
