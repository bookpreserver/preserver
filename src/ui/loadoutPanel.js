// What will be packed, what is missing, and the editor for the saved loadout.

import { ITEMS } from '../data/items.js';
import { loadingText, LOADOUT_LATER, LOADOUT_NOW } from '../sim/describe.js';
import { definition, label, runnerStats } from '../sim/equipment.js';
import { isFull } from '../sim/grid.js';
import { defaultLoadout, fitsLoadout, needsText, previewLoadout, refill, saveLoadout } from '../sim/home.js';
import { PACK_TYPES } from '../sim/loadout.js';
import { RIG_TYPES } from '../sim/rig.js';
import { roundsStored } from '../sim/storage.js';
import { squares } from '../sim/watch.js';
import { el, keyed, setAttr, setText, show } from './dom.js';
import { timeLeft } from './format.js';
import { gridView, pickedLine, stacksIn } from './gridView.js';
import { icon } from './icons.js';
import { button, panel, ROUNDS_STEP, warning } from './parts.js';
import { equipmentArt } from './silhouettes.js';

const chip = ({ id, rarity }) => {
  const text = el('span');
  const node = el('li', { class: 'chip' }, ITEMS[id] ? icon(ITEMS[id].icon) : equipmentArt(id), text);
  node.update = ({ n }) => setText(text, ITEMS[id] ? `${ITEMS[id].name} ×${n}` : label({ id, rarity }));
  return node;
};

const asList = (counts) => Object.entries(counts).filter(([, n]) => n).map(([id, n]) => ({ id, n }));

/** Stacks for a grid. They are packed anew for every update, so the first of an item stays the first, and so on. */
function numbered(stacks) {
  const counts = {};
  return stacksIn({ stacks }).map((stack) => {
    counts[stack.id] = (counts[stack.id] ?? 0) + 1;
    return { ...stack, key: `${stack.id} ${counts[stack.id]}` };
  });
}

/** The rig or backpack as it will be packed. `of` for update is as in gridView. */
function bagView(name) {
  const space = el('b');
  const grid = gridView({ label: name });
  const node = el('div', { class: 'bag' },
    el('h3', { class: 'grid-head' }, el('span', { class: 'grid-title' }, name), ' ', space, el('span', { class: 'hidden-text' }, ' squares')), grid);
  node.grid = grid;
  node.update = (stacks, [w, h], of) => {
    const { used, total } = squares({ w, h, stacks });
    setText(space, `${used}/${total}`);
    space.classList.toggle('full', isFull({ w, h, stacks }));
    grid.update({ of, w, h, stacks: numbered(stacks) });
  };
  return node;
}

const HINT = 'Tap an item to see what it is.';

/** The view of what goes along. `update(check)` takes what checkGo said. */
function summary(ctx, onedit) {
  const about = el('p', { class: 'dim' });
  const rig = bagView('Rig');
  const pack = bagView('Backpack');
  const picked = pickedLine([rig.grid, pack.grid], [], HINT);
  const missing = el('ul', { class: 'chips missing' });
  const short = el('div', { class: 'supplies' }, el('h3', { class: 'warning' }, icon('alert'), 'Missing'), missing);
  const note = warning();
  const edit = button('Edit loadout', onedit);
  const fill = button('Refill', () => {
    const { ok, note: said } = ctx.act(refill);
    if (ok && !said) ctx.note('Loadout is complete.');
  });
  const node = el('div', {}, about, el('div', { class: 'bags' }, rig, pack), picked, short, note, el('div', { class: 'actions' }, edit, fill));
  node.takeFocus = () => edit.focus({ preventScroll: true });

  node.update = (check) => {
    const { loadout, equipped, last } = ctx.state;
    const gear = Object.values(loadout?.gear ?? {}).map(({ id }) => definition(id).name).join(', ');
    setText(about, `${loadout ? `Your saved loadout${gear ? `, with ${gear}` : ''}` : 'Picked for you'}, ${LOADOUT_NOW}.${loadout ? '' : ' Edit it to save your own.'}`);
    const { rigGrid, packGrid } = runnerStats(equipped);
    // After another run it is packed anew, so nothing is seen moving.
    rig.update(check.supplies?.rig ?? [], rigGrid, last);
    pack.update(check.supplies?.pack ?? [], packGrid, last);
    picked.update();
    const lacks = check.ok ? [] : check.missing; // else the note lists them
    show(short, lacks.length);
    keyed(missing, lacks, ({ id, slot }) => slot ?? id, chip, (row, item) => row.update(item));
    note.update(check.note);
    show(fill, loadout);
  };
  return node;
}

/**
 * What to know about an amount, as `text`, and whether that `isShort` of it: how many come along if not all do,
 * whether it needs room that there is not, or how many there are.
 */
function aboutAmount({ n, have, noRoom, short, needsRoom }) {
  const fitting = n - noRoom;
  const coming = fitting - (short?.n ?? 0);
  const isShort = coming < n;
  if (coming < Math.min(fitting, have)) return { isShort, text: `${coming} after ${short.after}` };
  if (noRoom) return { isShort, text: fitting ? `room for ${fitting}` : 'no room' };
  return { isShort, text: needsRoom ? 'needs room' : `have ${have}` };
}

/** How many of an item to pack, with a button on either side. For update see `aboutAmount`, and `fits`. */
function amountRow(ctx, id, onchange, onrefuse) {
  const { name, type, ammo } = ITEMS[id];
  const have = () => (type === 'ammo' ? roundsStored(ctx.state, ammo) : ctx.state.items[id] ?? 0);
  const step = type === 'ammo' ? ROUNDS_STEP : 1;
  let canAdd = true;
  const stepper = (sign, does, onclick) => (
    el('button', { type: 'button', class: 'button step', 'aria-label': `${does} ${name}`, onclick }, sign));
  const less = stepper('−', 'Less', () => onchange(-step));
  // Never disabled, so that it can say why there is no more.
  const more = stepper('+', 'More', () => (canAdd ? onchange(step) : onrefuse()));
  const amount = el('output');
  const about = el('span', { class: 'have' });
  const row = el('li', {}, less, el('span', { class: 'amount' }, el('span', { class: 'amount-name' }, name), ' ', amount, ' ', about), more);
  row.update = ({ n, fits, ...packed }) => {
    const { text, isShort } = aboutAmount({ n, have: have(), ...packed });
    setText(amount, n);
    setText(about, text);
    about.classList.toggle('short', isShort);
    row.classList.toggle('needs-room', packed.needsRoom);
    less.disabled = !n;
    canAdd = fits(step);
    setAttr(more, 'aria-disabled', !canAdd && 'true');
  };
  return row;
}

/**
 * The rig or backpack with the amounts to pack in it. `counts` is the draft, which it changes. `gridOf` gives
 * its size, and `fits` says whether a list does. `update` takes how the draft would be packed.
 */
function bagEditor(ctx, name, types, counts, gridOf, fits) {
  const bag = bagView(name);
  const picked = pickedLine([bag.grid], [], HINT);
  const list = el('ul', { class: 'amounts' });
  const none = el('p', { class: 'dim' }, 'You have none. The shop sells them.');
  const node = el('div', { class: 'bag-editor' }, el('div', { class: 'bag-now' }, bag, picked), list, none);

  let needs = [];
  const make = (id) => amountRow(ctx, id, (by) => {
    counts[id] = Math.max(0, counts[id] + by);
    ctx.redraw();
  }, () => ctx.note(`No room in the ${name.toLowerCase()}.${needsText(needs)}`));

  node.update = ({ stacks, noRoom, short, ...packed }) => {
    needs = packed.needs;
    const entry = (entries, id) => entries.find((item) => item.id === id);
    for (const id of Object.keys(ctx.state.items)) if (types.includes(ITEMS[id].type)) counts[id] ??= 0;
    bag.update(stacks, gridOf());
    picked.update();
    const ids = Object.keys(counts).sort((a, b) => types.indexOf(ITEMS[a].type) - types.indexOf(ITEMS[b].type));
    show(none, !ids.length);
    const fitsNow = fits(asList(counts));
    keyed(list, ids, (id) => id, make, (row, id) => row.update({
      n: counts[id],
      noRoom: entry(noRoom, id)?.n ?? 0,
      short: entry(short, id),
      needsRoom: !fitsNow && Boolean(entry(needs, id)),
      fits: (step) => fits(asList({ ...counts, [id]: counts[id] + step })),
    }));
  };
  return node;
}

function editor(ctx, onclose) {
  const draft = ctx.state.loadout ?? defaultLoadout(ctx.state);
  const toCounts = (list) => Object.fromEntries(list.map(({ id, n }) => [id, n]));
  const rig = toCounts(draft.rig);
  const pack = toCounts(draft.pack);
  const rigEditor = bagEditor(ctx, 'Rig', RIG_TYPES, rig, () => runnerStats(ctx.state.equipped).rigGrid,
    (list) => fitsLoadout(ctx.state, list, []).rig);
  const packEditor = bagEditor(ctx, 'Backpack', PACK_TYPES, pack, () => runnerStats(ctx.state.equipped).packGrid,
    (list) => fitsLoadout(ctx.state, [], list).pack);
  const save = button('Save loadout', () => {
    if (!ctx.act(saveLoadout, asList(rig), asList(pack)).ok) return;
    ctx.note('Loadout saved, with the gear you are wearing.');
    onclose();
  }, 'main');
  const node = el('div', {},
    el('p', { class: 'dim' }, `${LOADOUT_LATER} The gear you wear is saved too.`),
    rigEditor, packEditor, el('div', { class: 'actions' }, save, button('Cancel', onclose)));
  node.takeFocus = () => (node.querySelector('.step:enabled') ?? save).focus({ preventScroll: true });
  node.update = () => {
    const packed = previewLoadout(ctx.state, asList(rig), asList(pack));
    rigEditor.update(packed.rig);
    packEditor.update(packed.pack);
  };
  return node;
}

export function loadoutPanel(ctx) {
  let editing = null;
  const edit = () => {
    editing = editor(ctx, close);
    node.append(editing);
    ctx.redraw();
    editing.takeFocus();
  };
  const view = summary(ctx, edit);
  const loading = el('p', { class: 'loading' });
  const node = panel('Loadout', 'loadout', loading, view);

  function close() {
    editing.remove();
    editing = null;
    ctx.redraw();
    view.takeFocus();
  }
  node.update = (check) => {
    const { rigGrid, packGrid } = runnerStats(ctx.state.equipped);
    node.style.setProperty('--rig-w', rigGrid[0]); // for the size of the squares
    node.style.setProperty('--pack-w', packGrid[0]);
    setText(loading, check.loadingLeft ? loadingText(timeLeft(check.loadingLeft)) : '');
    show(view, !editing);
    if (editing) editing.update();
    else view.update(check);
  };
  return node;
}
