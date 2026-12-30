// A gun or piece of gear in a list: what it is, how it compares with what is worn, and what to do with it.

import { GUNS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { shapeOf } from '../data/shapes.js';
import { compare, statLines, traits } from '../sim/describe.js';
import { definition, gridInside, label, sellPrice } from '../sim/equipment.js';
import { confirmsSale, equip, sellEquipment } from '../sim/home.js';
import { cellTimeLeft, reloadSize } from '../sim/rig.js';
import { LOCKED } from '../sim/storage.js';
import { el, keyed, setText, show } from './dom.js';
import { money, outOf, timeLeft } from './format.js';
import { button, confirmButton, entry, lockedLine, SLOT_NAMES } from './parts.js';
import { equipmentArt } from './silhouettes.js';

const CHANGES = { better: '▲ better', worse: '▼ worse', other: '◆ other locks' };

/** What a gun takes and has in it: "Light rounds, 22/30 loaded". Gear gives null. */
export function loadText(inst) {
  const gun = GUNS[inst.id];
  if (!gun) return null;
  const isCell = gun.ammo === 'cell';
  const ammo = isCell ? 'Charge cells' : ITEMS[`r_${gun.ammo}`].name;
  if (!inst.loaded) return `${ammo}, ${isCell ? 'no cell' : 'no magazine'} in it`;
  const { rounds } = inst.loaded;
  const charging = isCell && rounds < inst.loaded.size ? `, full in ${timeLeft(cellTimeLeft(inst.loaded))}` : '';
  return `${ammo}, ${outOf(rounds, reloadSize(inst))} loaded${charging}`;
}

/**
 * The stats and perks, for the runner of this `state`. `update(inst, worn, state)` compares with the piece that is
 * `worn`, unless that is the same one or nothing.
 */
export function equipmentDetails(inst) {
  const heading = el('p', { class: 'compare-with' });
  const stats = el('dl', { class: 'stats' });
  const perks = traits(inst).map(({ name, text }) => el('li', {}, el('b', {}, name), ` ${text}`));
  const load = el('p', { class: 'dim' });
  const node = el('div', { class: 'details' }, heading, stats, perks.length > 0 && el('ul', { class: 'traits' }, perks), load);

  const makeStat = ({ label: name }) => {
    const title = el('dt', {}, name);
    const now = el('dd', { class: 'stat-now' });
    const was = el('dd', { class: 'stat-was' });
    const line = el('div', { class: 'stat' }, title, now, was);
    line.update = (stat) => {
      setText(title, stat.label);
      setText(now, stat.text);
      setText(was, stat.change ? `${CHANGES[stat.change]}, worn: ${stat.was}` : '');
      line.dataset.change = stat.change ?? 'same';
    };
    return line;
  };

  node.update = (current, worn, state) => {
    const compared = worn && worn.uid !== current.uid;
    if (show(heading, compared)) setText(heading, `Compared with ${label(worn)}, which is worn`);
    const lines = compared ? compare(current, worn, state) : statLines(current, state);
    keyed(stats, lines, ({ key }) => key, makeStat, (line, stat) => line.update(stat));
    const loaded = current.loaded && loadText(current);
    if (show(load, loaded)) setText(load, loaded);
  };
  return node;
}

/** A row for something in storage. `update(inst, open)`. */
export function equipmentRow(ctx, inst, ontoggle) {
  const { uid, id, rarity } = inst;
  const { slot } = definition(id);

  const more = () => {
    const details = equipmentDetails(inst);
    const wear = button('Equip', () => ctx.act(equip, uid), 'main');
    const locked = lockedLine();
    const sell = confirmButton({
      asks: confirmsSale(id),
      question: () => `Tap again to sell for ${money(sellPrice(inst))}`,
      onclick: () => ctx.act(sellEquipment, uid),
    });
    const node = el('div', {}, details, locked, el('div', { class: 'actions' }, wear, sell));
    node.update = (current) => {
      details.update(current, ctx.state.equipped[slot], ctx.state);
      locked.update(ctx.state.run && LOCKED);
      wear.disabled = Boolean(ctx.state.run);
      sell.update(`Sell for ${money(sellPrice(current))}`);
    };
    return node;
  };

  const row = entry({
    art: equipmentArt(id), title: label(inst), rarity, tinted: 'title', size: shapeOf(id), inside: gridInside(inst), ontoggle, more,
  });
  const { update } = row;
  row.update = (current, open) => {
    const load = current.loaded ? `, ${outOf(current.loaded.rounds, reloadSize(current))}` : GUNS[id] ? ', empty' : '';
    update({ sub: `${SLOT_NAMES[slot]}${load}`, value: money(sellPrice(current)) }, open, current);
  };
  return row;
}
