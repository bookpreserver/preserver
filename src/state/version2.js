// Saves of version 2, from before skills and before magazines were loaded by hand. Their runs go on: what is newer in
// a run's `stats` is not filled in, and counts as doing nothing.

import { loadAll } from '../sim/loading.js';
import { newSkills } from '../sim/skills.js';
import { dropUnknown, isState } from './checks.js';

/** Brings a version 2 save up to version 3. Magazines were filled on setting out, so those in storage are at once. */
export function fromVersion2(old) {
  if (!isState(old)) throw new Error('Not a version 2 save');
  dropUnknown(old);
  const state = { ...old, filled: old.filled ?? {}, loading: 0, ...newSkills() };
  loadAll(state);
  return state;
}
