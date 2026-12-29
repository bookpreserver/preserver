// Passing time. state.at is the time in ms up to which play has been simulated.

import B from '../data/balance.js';
import { recoverHome, treatAtHome, tryAgain } from '../sim/home.js';
import { stepRun } from '../sim/run.js';

const TICK = Math.round(B.tick * 1000);
const MAX_OPEN_GAP = B.clock.maxOpenGap * 1000;
const AGAIN_EVERY = B.clock.againEvery * 1000;

/**
 * Brings the state up to `now` and returns what happened on runs. In an open tab, whole ticks are
 * played and what is left of one carries over. While closed or asleep, a run stays as it is and a
 * runner at home rests.
 */
export function advance(state, now, open) {
  if (!Number.isFinite(now)) return [];
  const gap = now - state.at;
  if (gap < 0 || !open || gap > MAX_OPEN_GAP) {
    if (gap > 0) recoverHome(state, Math.min(gap / 1000, B.clock.maxAway));
    state.at = now;
    return [];
  }

  const events = [];
  // Everything goes tick by tick, so that the result does not depend on how often this is called.
  for (let ticks = Math.floor(gap / TICK); ticks > 0; ticks--) {
    const period = Math.floor(state.at / AGAIN_EVERY);
    state.at += TICK;
    if (state.run) {
      events.push(...stepRun(state));
      treatAtHome(state); // at once if that was the end of the run
    } else {
      recoverHome(state, B.tick);
      if (Math.floor(state.at / AGAIN_EVERY) > period) tryAgain(state);
    }
  }
  return events;
}
