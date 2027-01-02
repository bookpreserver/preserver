// The "Now" line: what the runner is doing and why.

import { CONTAINERS, MAPS } from '../data/maps.js';
import { GUARDS } from '../data/guards.js';
import { GUNS } from '../data/guns.js';
import { ITEMS } from '../data/items.js';
import { isToOpen } from './locks.js';
import { isOutside, roomData } from './rooms.js';

const PART_NAMES = {
  head: 'head', chest: 'chest', stomach: 'stomach',
  armL: 'left arm', armR: 'right arm', legL: 'left leg', legR: 'right leg',
};

const TREATING = {
  tourniquet: (part) => `Tying off ${part}`,
  bandage: (part) => `Bandaging ${part}`,
  splint: (part) => `Splinting ${part}`,
  surgery: (part) => `Operating on ${part}`,
  medkit: () => 'Using a medkit',
  painkiller: () => 'Taking painkillers',
};

const LEAVING = {
  pack: 'backpack full',
  hurt: 'badly hurt',
  worn: 'hurt and out of medkits',
  ammo: 'low on ammo',
  supplies: 'out of food or water',
  clear: 'nothing left to open',
};

const SKIPPING = {
  hurt: 'too hurt', ammo: 'too few rounds', danger: 'too dangerous inside', never: 'you chose never to go deeper',
};

export const lower = (text) => text[0].toLowerCase() + text.slice(1);
const withArticle = (name) => `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}`;
const plural = (name) => (name.endsWith('man') ? name.replace(/man$/, 'men') : `${name}s`);

const theRoom = (mapId, id) => `the ${roomData({ map: mapId }, id).name}`;

function placeOf(mapId, { type, area, room }) {
  return `${withArticle(lower(CONTAINERS[type].name))} in ${room ? theRoom(mapId, room) : MAPS[mapId].areas[area].place}`;
}

/** Why a door stays closed that the runner has every piece for, from what verdict says and the runner's `body`: "too hurt". */
export const skippedText = (why, { water }) => (why === 'supplies' ? `out of ${water <= 0 ? 'water' : 'food'}` : SKIPPING[why]);
export const headingText = (mapId, room) => `Heading for ${theRoom(mapId, room)}`;
export const skippingText = (mapId, { room, why }, body) => `Skipping ${theRoom(mapId, room)}: ${skippedText(why, body)}`;

export const walkingText = (mapId, container) => `Walking to ${placeOf(mapId, container)}`;
export const searchingText = (mapId, container) => `Searching ${placeOf(mapId, container)}`;
export const SEARCHING_DROPS = 'Searching what guards dropped';

/**
 * What keeps the runner from everything that is still closed in the open areas: 'danger', if there is something they
 * could open where it is too dangerous, 'locks', or null if there is more to open or nothing left.
 */
export function heldBackBy(run) {
  const closed = run.containers.filter((box) => isOutside(box) && !box.open);
  const here = closed.filter(({ area }) => !run.skipped[area]);
  if (here.some((box) => isToOpen(run, box))) return null;
  if (closed.some((box) => run.skipped[box.area] === 'danger' && isToOpen(run, box))) return 'danger';
  return here.length ? 'locks' : null;
}

/**
 * What a runner with nothing more to do leaves behind, and the name of the last room they `cleared`, for leavingText and
 * leftText.
 */
export function whatIsLeft(run) {
  const by = run.leaving === 'clear' ? heldBackBy(run) : null;
  const left = { tooDangerous: by === 'danger', onlyLocks: by === 'locks' };
  return run.leaving === 'room' ? { ...left, cleared: roomData(run, run.cleared).name } : left;
}

const reasonText = (reason, { tooDangerous, onlyLocks, cleared }, is) => (
  cleared ? `cleared the ${cleared}` : tooDangerous ? `every open area left ${is} too dangerous` : onlyLocks ? 'only locked ones left' : LEAVING[reason]);

/** Why the runner is leaving. `left` is what whatIsLeft says of the run. */
export const leavingText = (reason, left = {}) => `Heading out: ${reasonText(reason, left, 'is')}`;
/** The same for a run that is over. `left` can be its summary. */
export const leftText = (reason, left = {}) => `Headed out: ${reasonText(reason, left, 'was')}`;

export const REFILLING = 'Loading magazines';
export const swappingText = ({ id }) => `Swapping in a fuller ${GUNS[id].ammo === 'cell' ? 'cell' : 'magazine'}`;
export const treatingText = (med, part) => TREATING[med](PART_NAMES[part]);
export const eatingText = (id) => `${ITEMS[id].type === 'drink' ? 'Drinking' : 'Eating'}: ${lower(ITEMS[id].name)}`;

/** Names the guards still standing: "Fighting 2 enforcers and a riot trooper". */
export function fightingText({ guards }) {
  const counts = {};
  for (const { kind, hp } of guards) if (hp > 0) counts[kind] = (counts[kind] ?? 0) + 1;
  const names = Object.entries(counts).map(([kind, n]) => {
    const name = lower(GUARDS[kind].name);
    return n > 1 ? `${n} ${plural(name)}` : withArticle(name);
  });
  const last = names.pop();
  return `Fighting ${names.length ? `${names.join(', ')} and ` : ''}${last}`;
}

function theGuards({ guards }) {
  const up = guards.filter(({ hp }) => hp > 0);
  const name = lower(GUARDS[up[0].kind].name);
  if (up.some(({ kind }) => kind !== up[0].kind)) return 'the guards';
  return `the ${up.length > 1 ? plural(name) : name}`;
}

/** What the runner does about guards on the way out. */
export const goingRoundText = (group) => `Going round ${theGuards(group)}`;
export const backingAwayText = (group) => `Backing away from ${theGuards(group)}`;

/** What killed the runner, from a summary's `death`: "Shot in the chest by an enforcer". */
export function deathText({ cause, part, by }) {
  if (cause === 'starved') return 'Died of hunger or thirst';
  if (cause === 'bleed') return `Bled out from a ${PART_NAMES[part]} wound`;
  const killer = withArticle(lower(GUARDS[by].name));
  return GUARDS[by].ammo ? `Shot in the ${PART_NAMES[part]} by ${killer}` : `Mauled by ${killer}`;
}
