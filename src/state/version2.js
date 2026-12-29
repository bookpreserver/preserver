// Saves of version 2, from before skills. Their runs go on: what is newer in a run's `stats` is not filled in,
// and counts as doing nothing.

import { newSkills } from '../sim/skills.js';

/** Brings a version 2 save up to version 3. */
export const fromVersion2 = (old) => ({ ...old, ...newSkills() });
