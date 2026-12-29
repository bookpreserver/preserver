// The runner using things at home by themselves, and the record of it.
//
// state.healedWith counts what was used since the last run, as { id: n }: meds, food and drink. On setting out it
// moves to run.usedBefore, and from there to the summary. Each is only there once something was used.

import { ITEMS } from '../data/items.js';
import { applyTreatment, nextTreatment, recover } from './body.js';
import { add, take } from './storage.js';

const isMed = (id) => ITEMS[id].type === 'med';

/** What is in storage beyond what the saved loadout packs, by id. */
export function spare({ items, loadout }) {
  const packed = {};
  for (const { id, n } of [...loadout?.rig ?? [], ...loadout?.pack ?? []]) add(packed, id, n);
  const left = Object.entries(items).map(([id, n]) => [id, n - (packed[id] ?? 0)]);
  return Object.fromEntries(left.filter(([, n]) => n > 0));
}

const spareMeds = (state) => Object.fromEntries(Object.entries(spare(state)).filter(([id]) => isMed(id)));

/** Being home stops bleeds and undoes the limit surgery sets, however short the rest so far. */
export const atHome = (body) => recover(body, 0);

export function useUp(state, id) {
  take(state.items, id, 1);
  state.healedWith ??= {};
  add(state.healedWith, id, 1);
}

export function apply(state, { med, part }) {
  applyTreatment(state.body, med, part);
  useUp(state, med);
}

/**
 * The runner treats themselves at home with the spare meds in storage, most urgent first, as on a run: no
 * medkit goes on a scratch. Rest heals everything, so what the loadout packs can wait. Painkillers wear off,
 * so they are only for just before setting out, see withPainkiller.
 */
export function treatAtHome(state) {
  if (state.run) return;
  for (;;) {
    const { painkiller, ...meds } = spareMeds(state);
    if (!Object.keys(meds).length) return;
    atHome(state.body);
    const treatment = nextTreatment(state.body, meds);
    if (!treatment) return;
    apply(state, treatment);
  }
}

/** The state as it is on setting out: a copy where a runner in pain has taken a spare painkiller, or else the same. */
export function withPainkiller(state) {
  const { painkiller } = spareMeds(state);
  if (!painkiller) return state;
  const { body, items, healedWith } = state;
  const ready = { ...state, body: structuredClone(body), items: { ...items }, healedWith: { ...healedWith } };
  atHome(ready.body);
  const treatment = nextTreatment(ready.body, { painkiller });
  if (!treatment) return state;
  apply(ready, treatment);
  return ready;
}

const namesOf = (counts) => Object.entries(counts).map(([id, n]) => `${ITEMS[id].name.toLowerCase()}${n > 1 ? ` ×${n}` : ''}`);

const listNames = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);

/** Says what the runner has used at home since the last run, or null. */
export function healedText({ healedWith = {} }) {
  const only = (wanted) => namesOf(Object.fromEntries(Object.entries(healedWith).filter(([id]) => isMed(id) === wanted)));
  const [meds, meals] = [only(true), only(false)];
  const texts = [meds.length && `Used for healing: ${listNames(meds)}.`, meals.length && `Eaten or drunk: ${listNames(meals)}.`];
  return texts.filter(Boolean).join(' ') || null;
}

/** Says what was used at home before the run of this summary, or null. */
export const usedBeforeText = ({ usedBefore }) => (usedBefore ? `Used at home before this run: ${namesOf(usedBefore).join(', ')}.` : null);
