// The run again switch, with what it will do or why it stopped.

import { setAgain, waitingFor } from '../sim/home.js';
import { el, setAttr, setText } from './dom.js';

const WAITING = {
  go: 'Starts with your next run.',
  health: 'Waiting until they have healed enough.',
  cells: 'Waiting for cells to charge.',
  loading: 'Waiting for magazines.',
  shells: 'Waiting for shells.',
  supplies: 'Resting until they are less hungry and thirsty.',
};

/** Why run again switched itself off, as a full sentence. */
export const whyOff = (againOff) => (againOff.startsWith('Run again') ? againOff : `Run again is off. ${againOff}`);

function againText(state) {
  const { again, againOff, run } = state;
  if (!again && againOff) return whyOff(againOff);
  if (!again) return run ? 'Comes home after this run.' : 'Goes out again after every safe return.';
  return run ? 'Goes out again after this run.' : WAITING[waitingFor(state)] ?? 'Setting off.';
}

/** Returns the `button` and its `reason` to place apart, and `update`. `id` is for the reason. */
export function againButton(ctx, id) {
  const onOff = el('b');
  const reason = el('span', { class: 'again-reason', id });
  const button = el('button', {
    type: 'button', class: 'again', 'aria-describedby': id, onclick: () => ctx.act(setAgain, !ctx.state.again),
  }, 'Run again ', onOff);
  const update = () => {
    const { again, againOff } = ctx.state;
    setText(onOff, again ? 'On' : 'Off');
    setAttr(button, 'aria-pressed', String(again));
    setText(reason, againText(ctx.state));
    reason.classList.toggle('stopped', !again && Boolean(againOff));
  };
  return { button, reason, update };
}
