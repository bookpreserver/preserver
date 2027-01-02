// What the Runner tab says aloud about a run: only what is worth interrupting for.

import { ITEMS } from '../data/items.js';
import { skillText } from '../sim/describe.js';
import { definition, rarityName } from '../sim/equipment.js';
import { deathText, leavingText, whatIsLeft } from '../sim/nowText.js';
import { isPiece } from '../sim/rooms.js';
import { el } from './dom.js';
import { isGood } from './gridView.js';
import { PART_NAMES } from './parts.js';

const INJURIES = { heavyBleed: 'heavy bleed', lightBleed: 'light bleed', fracture: 'fracture' };
const AGAIN = '\u00a0'; // not heard, but makes the same words count as new

/** The one thing among these events worth saying as { text, repeats }, or null. `repeats`: also right after the same words. */
function newsOf(events, { run, last }) {
  const latest = (type) => events.findLast((event) => event.type === type);
  const end = latest('finished');
  if (end) return { text: end.out ? 'Back safe.' : `Your runner died. ${deathText(last.death)}.`, repeats: true };
  if (latest('leaving')) return { text: leavingText(latest('leaving').reason, whatIsLeft(run)), repeats: true };
  if (latest('fight') && run.fight) return { text: run.now, repeats: true };
  const wound = events.findLast(({ type, injuries }) => type === 'hurt' && injuries.length);
  if (wound) {
    const names = wound.injuries.map((name) => INJURIES[name]).join(' and ');
    return { text: `Hurt: ${names}, ${PART_NAMES[wound.part].toLowerCase()}`, repeats: false };
  }
  const find = events.findLast((event) => event.type === 'identified' && isGood(event.rarity) && !isPiece(event));
  if (!find) {
    const risen = latest('skill');
    return risen ? { text: skillText(risen), repeats: false } : null;
  }
  const { name } = ITEMS[find.id] ?? definition(find.id);
  return { text: `${rarityName(find.rarity)} find: ${name}${find.kept ? '' : ', left behind, no room'}`, repeats: true };
}

/** Returns the live `region`, and `say(events, state)` to call after every step. */
export function announcer() {
  const region = el('p', { class: 'hidden-text', role: 'status' });
  let said = null;
  function say(events, state) {
    const news = newsOf(events, state);
    if (!news || (news.text === said && !news.repeats)) return;
    region.textContent = region.textContent === news.text ? news.text + AGAIN : news.text;
    said = news.text;
  }
  return { region, say };
}
