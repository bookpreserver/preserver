// Passing time. state.at is the time in ms up to which play has been simulated.

import B from '../data/balance.js';
import { recoverHome, treatAtHome, tryAgain } from '../sim/home.js';
import { stepRun } from '../sim/run.js';

const TICK = Math.round(B.tick * 1000);
const MAX_OPEN_GAP = B.clock.maxOpenGap * 1000;
const AGAIN_EVERY = B.clock.againEvery * 1000;

/** Takes a step with the runner at home, and returns what was used at home meanwhile, as an event, or nothing. */
function watchUse(state, step) {
  if (state.run) return []; // the game was closed during a run
  const before = { ...state.healedWith };
  step();
  // What was used before setting out is with the run by now.
  const after = Object.entries((state.run ? state.run.usedBefore : state.healedWith) ?? {});
  const items = Object.fromEntries(after.map(([id, n]) => [id, n - (before[id] ?? 0)]).filter(([, n]) => n > 0));
  return Object.keys(items).length ? [{ type: 'used', items }] : [];
}

/**
 * Brings the state up to `now` and returns what happened on runs, and what was `used` at home. In an open tab, whole ticks are
 * played and what is left of one carries over. While closed or asleep, a run stays as it is and a
 * runner at home rests. A `skill` that rose by loading at home is `atHome`, and only told in an open tab.
 */
export function advance(state, now, open) {
  if (!Number.isFinite(now)) return [];
  const gap = now - state.at;
  if (gap < 0 || !open || gap > MAX_OPEN_GAP) {
    const events = gap > 0 ? watchUse(state, () => recoverHome(state, Math.min(gap / 1000, B.clock.maxAway))) : [];
    state.at = now;
    return events;
  }

  const events = [];
  // Everything goes tick by tick, so that the result does not depend on how often this is called.
  for (let ticks = Math.floor(gap / TICK); ticks > 0; ticks--) {
    const period = Math.floor(state.at / AGAIN_EVERY);
    state.at += TICK;
    if (state.run) {
      events.push(...stepRun(state));
      if (!state.run) events.push(...watchUse(state, () => treatAtHome(state)));
    } else {
      events.push(...watchUse(state, () => {
        const level = recoverHome(state, B.tick);
        if (level) events.push({ type: 'skill', id: 'mags', level, atHome: true });
        if (Math.floor(state.at / AGAIN_EVERY) > period) tryAgain(state);
      }));
    }
  }
  return events;
}
