// The parts of the run screen around the map: health, the gun in hand, the container, the backpack and the rig.

import B, { PARTS } from '../data/balance.js';
import { GUNS } from '../data/guns.js';
import { CONTAINERS, DROPS } from '../data/maps.js';
import { shapeOf } from '../data/shapes.js';
import { label } from '../sim/equipment.js';
import { isFull } from '../sim/grid.js';
import { packValue } from '../sim/pack.js';
import { gunInHand, searchView, spareAmmo, squares } from '../sim/watch.js';
import { meter, readout } from './bodyPanel.js';
import { el, setAttr, setText, show } from './dom.js';
import { number, shortMoney } from './format.js';
import { gridView, stacksIn } from './gridView.js';
import { bar } from './parts.js';
import { equipmentArt } from './silhouettes.js';

const [, HELD_HEIGHT] = shapeOf('m_light'); // squares, the tallest a magazine is
const FLASH = 1; // HP lost at once that makes a part flash, so that slow bleeding does not

/** HP and injuries of every part, with food and water. */
export function vitals() {
  const parts = Object.fromEntries(PARTS.map((name) => [name, readout(name)]));
  const food = el('li', { class: 'supply' }, meter('Food', 'bowl'));
  const water = el('li', { class: 'supply' }, meter('Water', 'drop'));
  const { head, chest, stomach, armR, armL, legR, legL } = parts;
  const node = el('ul', { class: 'vitals' }, head, chest, stomach, armR, armL, food, legR, legL, water);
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

// --- Container, backpack and rig ---

const spaceText = (bag) => {
  const { used, total } = squares(bag);
  return `${used}/${total}`;
};

const head = (...children) => el('p', { class: 'grid-head' }, ...children);

/** The [width, height] of the largest container there can be. There is always room for it. */
export const LARGEST = [Math.max(DROPS.grid[0], ...Object.values(CONTAINERS).map(({ grid }) => grid[0])), B.search.maxHeight];

/** What `box` shows when there are no stacks to show, or nothing. */
function emptyText(view, isOpening) {
  if (!view) return 'Nothing opened yet';
  if (isOpening) return 'Opening';
  return view.total ? '' : 'Empty';
}

/** The container being searched, or the last one. */
export function boxPanel() {
  const title = el('span', { class: 'grid-title' });
  const count = el('b');
  const grid = gridView({ label: 'Container' });
  const said = el('p', { class: 'box-text' });
  const lid = bar('lid');
  const over = el('div', { class: 'box-over' }, said, lid);
  const node = el('div', { class: 'box' }, head(title, ' ', count), el('div', { class: 'box-room' }, grid, over));
  node.grid = grid;

  node.update = (state) => {
    const { phase, search, target } = state.run;
    const view = searchView(state);
    const isOpening = phase === 'open';
    setText(title, view?.title ?? 'Container');
    setText(count, view?.total ? `${view.known}/${view.total}` : '');
    setText(said, emptyText(view, isOpening));
    if (show(lid, isOpening)) lid.update(view.progress);
    const stacks = (view?.stacks ?? []).map((stack, key) => ({ ...stack, key, progress: stack.active ? view.progress : 0 }));
    const [w, h] = view ? [view.w, view.h] : LARGEST;
    over.style.setProperty('--w', w);
    over.style.setProperty('--h', h);
    grid.update({
      of: isOpening ? target : search,
      w, h, stacks,
      dim: !isOpening && phase !== 'identify',
    });
  };
  return node;
}

export function packPanel() {
  const space = el('b');
  const worth = el('b');
  const grid = gridView({ label: 'Backpack' });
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

/** The rig. Magazines out of a gun that it has no room for are below it. */
export function rigPanel() {
  const space = el('b');
  const grid = gridView({ label: 'Rig' });
  const text = 'No room in the rig';
  const heldGrid = gridView({ label: text });
  const held = el('div', { class: 'held' }, head(text), heldGrid);
  const node = el('div', { class: 'rig' }, head(el('span', { class: 'grid-title' }, 'Rig'), ' ', space), grid, held);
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
