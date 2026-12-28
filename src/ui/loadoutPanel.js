// What will be packed, what is missing, and the editor for the saved loadout.

import { ITEMS } from '../data/items.js';
import { definition, label, runnerStats } from '../sim/equipment.js';
import { defaultLoadout, refill, saveLoadout, slotsFor } from '../sim/home.js';
import { PACK_TYPES } from '../sim/loadout.js';
import { RIG_TYPES } from '../sim/rig.js';
import { LOCKED } from '../sim/storage.js';
import { el, keyed, setText, show } from './dom.js';
import { icon } from './icons.js';
import { button, lockedLine, panel, warning } from './parts.js';
import { equipmentArt } from './silhouettes.js';

const ROUNDS_STEP = 10; // how many rounds one press adds or removes

/** Stacks as one { id, n } per item. */
function merged(stacks) {
  const counts = new Map();
  for (const { id, n } of stacks) counts.set(id, (counts.get(id) ?? 0) + n);
  return [...counts].map(([id, n]) => ({ id, n }));
}

const chip = ({ id, rarity }) => {
  const text = el('span');
  const node = el('li', { class: 'chip' }, ITEMS[id] ? icon(ITEMS[id].icon) : equipmentArt(id), text);
  node.update = ({ n }) => setText(text, ITEMS[id] ? `${ITEMS[id].name} ×${n}` : label({ id, rarity }));
  return node;
};

/** One of the two containers: its slots and what is in it. */
function supplyList(name) {
  const slots = el('span', { class: 'dim' });
  const chips = el('ul', { class: 'chips' });
  const none = el('p', { class: 'dim' }, 'Nothing packed.');
  const node = el('div', { class: 'supplies' }, el('h3', {}, name, ' ', slots), chips, none);
  node.update = (stacks, total) => {
    setText(slots, `${stacks.length}/${total} slots`);
    const items = merged(stacks);
    show(none, !items.length);
    keyed(chips, items, ({ id }) => id, chip, (row, item) => row.update(item));
  };
  return node;
}

/** The view of what goes along. `update(check)` takes what checkGo said. */
function summary(ctx, onedit) {
  const about = el('p', { class: 'dim' });
  const rig = supplyList('Rig');
  const pack = supplyList('Backpack');
  const missing = el('ul', { class: 'chips missing' });
  const short = el('div', { class: 'supplies' }, el('h3', { class: 'warning' }, icon('alert'), 'Missing'), missing);
  const note = warning();
  const locked = lockedLine();
  const edit = button('Edit loadout', onedit);
  const fill = button('Refill', () => {
    const { ok, note: said } = ctx.act(refill);
    if (ok && !said) ctx.note('Loadout is complete.');
  });
  const node = el('div', {}, about, rig, pack, short, note, locked, el('div', { class: 'actions' }, edit, fill));

  node.update = (check) => {
    const { loadout, run, equipped } = ctx.state;
    const gear = Object.values(loadout?.gear ?? {}).map(({ id }) => definition(id).name).join(', ');
    setText(about, run ? 'Carried now.' : loadout ? `Your saved loadout${gear ? `, with ${gear}` : ''}.` : 'Picked for you. Edit it to save your own.');
    const { rigSlots, packSlots } = runnerStats(equipped);
    rig.update(run?.rig.stacks ?? check.supplies?.rig ?? [], run?.rig.slots ?? rigSlots);
    pack.update(run?.pack.stacks ?? check.supplies?.pack ?? [], run?.pack.slots ?? packSlots);
    const lacks = run || check.note ? [] : check.missing; // the note lists them too
    show(short, lacks.length);
    keyed(missing, lacks, ({ id, slot }) => slot ?? id, chip, (row, item) => row.update(item));
    note.update(run ? null : check.note);
    locked.update(run && LOCKED);
    edit.disabled = Boolean(run);
    fill.disabled = Boolean(run);
    show(fill, loadout);
  };
  return node;
}

/** The amounts to pack in one container. `counts` is the draft, which it changes. */
function amounts(ctx, name, types, counts, slotsOf) {
  const slots = el('span', { class: 'dim' });
  const list = el('ul', { class: 'amounts' });
  const none = el('p', { class: 'dim' }, 'You have none. The shop sells them.');
  const node = el('div', { class: 'supplies' }, el('h3', {}, name, ' ', slots), list, none);
  const used = () => slotsFor(Object.entries(counts).map(([id, n]) => ({ id, n })));

  const make = (id) => {
    const { name: title, type, icon: art } = ITEMS[id];
    const step = type === 'ammo' ? ROUNDS_STEP : 1;
    const change = (by) => () => {
      counts[id] = Math.max(0, counts[id] + by);
      ctx.redraw();
    };
    const have = el('span', { class: 'dim' });
    const n = el('output');
    const less = el('button', { type: 'button', class: 'button step', 'aria-label': `Less ${title}`, onclick: change(-step) }, '−');
    const more = el('button', { type: 'button', class: 'button step', 'aria-label': `More ${title}`, onclick: change(step) }, '+');
    const row = el('li', {}, icon(art), el('span', { class: 'amount-name' }, title, ' ', have), less, n, more);
    row.update = () => {
      setText(have, `have ${ctx.state.items[id] ?? 0}`);
      setText(n, counts[id]);
      less.disabled = !counts[id];
      const after = { ...counts, [id]: counts[id] + step };
      more.disabled = slotsFor(Object.entries(after).map(([other, m]) => ({ id: other, n: m }))) > slotsOf();
    };
    return row;
  };

  node.update = () => {
    for (const id of Object.keys(ctx.state.items)) if (types.includes(ITEMS[id].type)) counts[id] ??= 0;
    setText(slots, `${used()}/${slotsOf()} slots`);
    const ids = Object.keys(counts).sort((a, b) => types.indexOf(ITEMS[a].type) - types.indexOf(ITEMS[b].type));
    show(none, !ids.length);
    keyed(list, ids, (id) => id, make, (row) => row.update());
  };
  return node;
}

function editor(ctx, onclose) {
  const draft = ctx.state.loadout ?? defaultLoadout(ctx.state);
  const toCounts = (list) => Object.fromEntries(list.map(({ id, n }) => [id, n]));
  const toList = (counts) => Object.entries(counts).filter(([, n]) => n).map(([id, n]) => ({ id, n }));
  const rig = toCounts(draft.rig);
  const pack = toCounts(draft.pack);
  const lists = [
    amounts(ctx, 'Rig', RIG_TYPES, rig, () => runnerStats(ctx.state.equipped).rigSlots),
    amounts(ctx, 'Backpack', PACK_TYPES, pack, () => runnerStats(ctx.state.equipped).packSlots),
  ];
  const save = button('Save loadout', () => {
    if (!ctx.act(saveLoadout, toList(rig), toList(pack)).ok) return;
    ctx.note('Loadout saved, with the gear you are wearing.');
    onclose();
  }, 'main');
  const node = el('div', {},
    el('p', { class: 'dim' }, 'Your guns are loaded first, and spare magazines are filled. The gear you wear is saved too.'),
    lists, el('div', { class: 'actions' }, save, button('Cancel', onclose)));
  node.update = () => { for (const list of lists) list.update(); };
  return node;
}

export function loadoutPanel(ctx) {
  let editing = null;
  const edit = () => {
    editing = editor(ctx, close);
    node.append(editing);
    ctx.redraw();
    editing.querySelector('button')?.focus({ preventScroll: true });
  };
  const view = summary(ctx, edit);
  const node = panel('Loadout', 'loadout', null, view);

  function close() {
    editing.remove();
    editing = null;
    ctx.redraw();
    view.querySelector('button').focus({ preventScroll: true });
  }
  node.update = (check) => {
    if (editing && ctx.state.run) {
      editing.remove(); // a run has started, so it can no longer be saved
      editing = null;
    }
    show(view, !editing);
    if (editing) editing.update();
    else view.update(check);
  };
  return node;
}
