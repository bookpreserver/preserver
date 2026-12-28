// The parts of the run screen around the map: health, the gun in hand, and what is being carried.

import { PARTS } from '../data/balance.js';
import { GUNS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { label } from '../sim/equipment.js';
import { freeSquares, isFull } from '../sim/grid.js';
import { packValue } from '../sim/pack.js';
import { rigStacks } from '../sim/rig.js';
import { gunInHand, spareAmmo, squares } from '../sim/watch.js';
import { meter, readout } from './bodyPanel.js';
import { el, keyed, setAttr, setText, show } from './dom.js';
import { money, number } from './format.js';
import { icon } from './icons.js';
import { bar } from './parts.js';
import { equipmentArt } from './silhouettes.js';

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

// --- What is carried ---

function tile({ id, inst, rarity, isTaken }) {
  if (!id) return el('li', { class: `tile vacant ${isTaken ? 'taken' : ''}`, 'aria-hidden': 'true' });
  const n = el('span', { class: 'tile-n' });
  const name = inst ? label(inst) : ITEMS[id].name;
  const node = el('li', { class: `tile edge-${rarity} ${inst ? 'worn-find' : ''}`, title: name },
    inst ? equipmentArt(id) : icon(ITEMS[id].icon), el('span', { class: `tile-name rarity-${rarity}` }, name), ' ', n);
  node.update = (count) => setText(n, count > 1 ? `×${count}` : '');
  return node;
}

/**
 * Everything in the backpack, guns and gear first, then every free square. The squares that larger things
 * take besides their own tile come last, unseen, so that the list stays as long as it is.
 */
function tilesOf(pack) {
  const seen = {};
  const tiles = pack.stacks.map(({ id, n, inst }) => {
    if (inst) return { key: `gear ${inst.uid}`, id, inst, n, rarity: inst.rarity };
    seen[id] = (seen[id] ?? 0) + 1;
    return { key: `${id} ${seen[id]}`, id, n, rarity: ITEMS[id].rarity };
  });
  const free = freeSquares(pack);
  const empty = Array.from({ length: pack.w * pack.h - tiles.length }, (_, i) => (
    i < free ? { key: `empty ${i}` } : { key: `taken ${i}`, isTaken: true }));
  return [...tiles.sort((a, b) => Boolean(b.inst) - Boolean(a.inst)), ...empty];
}

function spaceText(bag) {
  const { used, total } = squares(bag);
  return `${used}/${total}`;
}

/** What is in the backpack, and the rig with the meds that are left. */
export function haulPanel() {
  const space = el('b');
  const worth = el('b');
  const tiles = el('ul', { class: 'tiles' });
  const rigSpace = el('b');
  const meds = el('ul', { class: 'meds' });
  const node = el('div', { class: 'haul' },
    el('p', { class: 'haul-head' }, el('span', {}, 'Backpack ', space), el('span', {}, 'worth ', worth)),
    tiles,
    el('div', { class: 'haul-head' }, el('span', {}, 'Rig ', rigSpace), meds));

  node.update = ({ run }) => {
    const { pack, rig } = run;
    setText(space, spaceText(pack));
    setText(worth, money(packValue(pack)));
    space.classList.toggle('full', isFull(pack));
    keyed(tiles, tilesOf(run.pack), ({ key }) => key, tile, (row, { id, n }) => { if (id) row.update(n); });

    setText(rigSpace, spaceText(rig));
    const counts = new Map();
    for (const { id, n } of rigStacks(rig)) if (ITEMS[id].type === 'med') counts.set(id, (counts.get(id) ?? 0) + n);
    const made = ([id]) => {
      const count = el('b');
      const row = el('li', { title: ITEMS[id].name }, icon(ITEMS[id].icon), el('span', { class: 'hidden-text' }, ITEMS[id].name), ' ', count);
      row.update = (n) => setText(count, n);
      return row;
    };
    const list = counts.size ? [...counts] : [['none']];
    keyed(meds, list, ([id]) => id, (item) => (item[0] === 'none' ? el('li', { class: 'dim' }, 'No meds left') : made(item)),
      (row, [, n]) => row.update?.(n));
  };
  return node;
}
