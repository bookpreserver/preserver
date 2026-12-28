// The eight equipment slots. A slot opens in place to show what is worn and what could be.

import { definition, label } from '../sim/equipment.js';
import { unequip } from '../sim/home.js';
import { LOCKED } from '../sim/storage.js';
import { el, keyed, setAttr, setText, show } from './dom.js';
import { equipmentDetails, equipmentRow, loadText } from './equipmentRow.js';
import { button, confirmButton, lockedLine, panel, SLOT_NAMES } from './parts.js';
import { equipmentArt } from './silhouettes.js';

const EMPTY = {
  primary: 'smg', sidearm: 'pistol', helmet: 'helmet1', armor: 'armor1', rig: 'rig1', backpack: 'backpack1', boots: 'boots1', tool: 'tool1',
};

/** The worn piece and the button to take it off. Made anew for each piece. */
function wornDetails(ctx, slot, inst) {
  const details = equipmentDetails(inst);
  const off = confirmButton({
    asks: inst.kit,
    question: () => 'Tap again: free kit is thrown away',
    onclick: () => ctx.act(unequip, slot),
  });
  const node = el('div', {}, details, el('div', { class: 'actions' }, off));
  node.update = (current) => {
    details.update(current, null);
    off.update('Take off');
    off.disabled = Boolean(ctx.state.run);
  };
  return node;
}

/** What opens under a slot. */
function slotDetails(ctx, slot) {
  let open = null; // the uid of the open row
  const worn = el('div');
  const heading = el('h3', {}, 'In storage');
  const spares = el('ul', { class: 'entries' });
  const none = el('p', { class: 'dim' }, 'Nothing in storage for this slot.');
  const shop = button('Go to the shop', () => ctx.go('shop'));
  const locked = lockedLine();
  const node = el('div', { class: 'slot-details' }, locked, worn, heading, spares, none, shop);

  node.update = () => {
    const { equipped, equipment, run } = ctx.state;
    locked.update(run && LOCKED);
    const current = equipped[slot];
    keyed(worn, current ? [current] : [], ({ uid }) => uid, (inst) => wornDetails(ctx, slot, inst), (row, inst) => row.update(inst));
    const fitting = equipment.filter(({ id }) => definition(id).slot === slot).sort((a, b) => b.rarity - a.rarity || a.uid - b.uid);
    show(heading, fitting.length);
    show(none, !fitting.length);
    show(shop, !fitting.length);
    const make = (inst) => equipmentRow(ctx, inst, () => {
      open = open === inst.uid ? null : inst.uid;
      ctx.redraw();
    });
    keyed(spares, fitting, ({ uid }) => uid, make, (row, inst) => row.update(inst, open === inst.uid));
  };
  return node;
}

function slotTile(slot, ontoggle) {
  const art = el('span', { class: 'slot-art' });
  const name = el('b');
  const sub = el('span', { class: 'slot-sub' });
  const node = el('button', { type: 'button', class: 'slot', onclick: ontoggle }, el('span', { class: 'slot-name' }, SLOT_NAMES[slot]), ' ', art, name, ' ', sub);
  let shown;
  node.update = (inst, open) => {
    const picture = inst?.id ?? EMPTY[slot];
    if (shown !== picture) {
      art.replaceChildren(equipmentArt(picture));
      shown = picture;
    }
    setText(name, inst ? label(inst) : 'Empty');
    setAttr(name, 'class', inst ? `rarity-${inst.rarity}` : null);
    const about = inst ? [inst.kit && 'Free kit', loadText(inst)] : [];
    setText(sub, about.filter(Boolean).join('. '));
    setAttr(node, 'class', `slot ${inst ? `edge-${inst.rarity}` : 'vacant'} ${open ? 'open' : ''}`);
    setAttr(node, 'aria-expanded', String(open));
  };
  return node;
}

export function gearPanel(ctx) {
  let open = null; // the open slot
  const slots = Object.keys(SLOT_NAMES).map((slot) => ({
    slot,
    tile: slotTile(slot, () => {
      open = open === slot ? null : slot;
      ctx.redraw();
    }),
    details: slotDetails(ctx, slot),
  }));
  const node = panel('Gear', 'gear', null, el('div', { class: 'slots' }, slots.flatMap(({ tile, details }) => [tile, details])));
  node.update = () => {
    for (const { slot, tile, details } of slots) {
      tile.update(ctx.state.equipped[slot], open === slot);
      if (show(details, open === slot)) details.update();
    }
  };
  return node;
}
