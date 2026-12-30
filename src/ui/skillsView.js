// The Skills tab: the four skills and then the weapon masteries, each with its level, what it does now and what trains it.

import { progressText, SKILLS_KEPT, skillRows } from '../sim/describe.js';
import { el, keyed, setText } from './dom.js';
import { bar } from './parts.js';

const GROUPS = [{ kind: 'skill', name: 'Skills' }, { kind: 'mastery', name: 'Weapon masteries' }];

/** One skill or mastery. `update` takes what skillRows says of it. */
function skillRow({ name, text }) {
  const level = el('b', { class: 'skill-level' });
  const progress = bar();
  const said = el('span', { class: 'hidden-text' });
  const now = el('p', { class: 'skill-now' });
  const node = el('li', { class: 'skill' },
    el('p', { class: 'skill-head' }, el('b', {}, name), ' ', level), progress, said, now, el('p', { class: 'skill-text' }, text));
  node.update = (row) => {
    setText(level, `Level ${row.level}`);
    progress.update(row.share);
    setText(said, progressText(row));
    setText(now, row.now);
  };
  return node;
}

let refresh;

export function mount(root, ctx) {
  const lists = GROUPS.map(({ kind, name }) => {
    const list = el('ul', { class: 'entries' });
    return { kind, list, node: el('div', { class: 'group' }, el('div', { class: 'group-head' }, el('h2', {}, name)), list) };
  });
  root.append(el('div', { class: 'view-head' }, el('p', {}, SKILLS_KEPT)), el('div', { class: 'groups' }, lists.map(({ node }) => node)));

  refresh = () => {
    const rows = skillRows(ctx.state);
    for (const { kind, list } of lists) {
      keyed(list, rows.filter((row) => row.kind === kind), ({ id }) => id, skillRow, (node, row) => node.update(row));
    }
  };
}

export const update = () => refresh();
