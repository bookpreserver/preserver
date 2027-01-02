// Saves of version 3, from before inner rooms. Their runs go on without any: the map has none, and no pieces are hidden.

import B from '../data/balance.js';
import { dropUnknown, isState } from './checks.js';

/** Brings a version 3 save up to version 4. */
export function fromVersion3(old) {
  if (!isState(old)) throw new Error('Not a version 3 save');
  dropUnknown(old);
  const run = old.run && { ...old.run, rooms: [], pieces: {}, room: null, cleared: null, turnedBack: null, skipping: [] };
  return { ...old, orders: { ...old.orders, deeper: B.start.deeper }, run };
}
