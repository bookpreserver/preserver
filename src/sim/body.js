// The runner's body: part HP, injuries, treatment, food and water.

import B, { PARTS } from '../data/balance.js';
import { ITEMS } from '../data/items.js';
import { chance, weighted } from './rng.js';

const { body: RULES } = B;
const VITAL = ['head', 'chest'];
const ARMS = ['armL', 'armR'];
const LEGS = ['legL', 'legR'];
const LIMBS = [...ARMS, ...LEGS];

// Rounding slack, so that many small steps add up the same as one big one.
const EPSILON = 1e-6;

export function newBody() {
  const parts = Object.fromEntries(PARTS.map((name) => [
    name, { hp: RULES.hp[name], max: RULES.hp[name], bleed: 0, broken: false, zero: false },
  ]));
  return { parts, food: RULES.meter, water: RULES.meter, painkiller: 0, mend: 0 };
}

/** The share of all HP the body has, from 0 to 1. */
export function total(body) {
  const sum = (values) => values.reduce((a, b) => a + b, 0);
  return sum(PARTS.map((name) => body.parts[name].hp)) / sum(Object.values(RULES.hp));
}

/** Takes HP from one part and remembers why, for deathCause. */
function wound(part, amount, cause) {
  if (part.hp <= 0) return;
  part.hp -= amount;
  part.last = cause;
  if (part.hp < EPSILON) {
    part.hp = 0;
    part.zero = true;
  }
}

/** Damage to a part; if it has no HP left, spread evenly over the parts that do. */
function damage(body, name, amount, cause) {
  if (body.parts[name].hp > 0) return wound(body.parts[name], amount, cause);
  const live = Object.values(body.parts).filter((part) => part.hp > 0);
  for (const part of live) wound(part, amount / live.length, cause);
}

/** One shot that connects: picks a part, applies armor, damage and injuries. */
export function hit(body, src, dmg, { ap, bleed, fracture }, stats) {
  const name = weighted(src, RULES.hitShare);
  const part = body.parts[name];
  const dealt = dmg * (1 - Math.max(0, stats.block[name] - ap));
  const injuries = [];
  if (dealt <= 0) return { part: name, dealt, injuries };

  damage(body, name, dealt, 'shot');

  const [light, heavy] = bleed;
  const level = chance(src, heavy * stats.bleed) ? 2 : chance(src, light * stats.bleed) ? 1 : 0;
  if (level > part.bleed) {
    part.bleed = level;
    injuries.push(level === 2 ? 'heavyBleed' : 'lightBleed');
  }

  const legs = LEGS.includes(name) ? stats.fractureLeg : 1;
  if (LIMBS.includes(name) && chance(src, fracture * stats.fracture * legs) && !part.broken) {
    part.broken = true;
    injuries.push('fracture');
  }
  return { part: name, dealt, injuries };
}

/** Passes time during a run: bleeding, food and water, starvation and the painkiller. */
export function tickBody(body, dt, stats) {
  body.mend = 0; // a run interrupts mending at home
  for (const name of PARTS) {
    const rate = RULES.bleedRate[body.parts[name].bleed];
    if (rate) damage(body, name, rate * dt, 'bleed');
  }

  const drain = stats.drain * (body.parts.stomach.zero ? RULES.stomachDrain : 1) * (dt / 60);
  let empty = 0;
  for (const meter of ['food', 'water']) {
    body[meter] = Math.max(0, body[meter] - RULES.drain[meter] * drain);
    if (body[meter] < EPSILON) empty++;
  }
  // Starvation already reaches every part, so it is not spread from zeroed ones.
  if (empty) {
    for (const part of Object.values(body.parts)) wound(part, RULES.starve * empty * dt, 'starved');
  }

  body.painkiller = Math.max(0, body.painkiller - dt);
}

/** Eats or drinks one item. */
export function consume(body, { food = 0, water = 0 }) {
  body.food = Math.min(RULES.meter, body.food + food);
  body.water = Math.min(RULES.meter, body.water + water);
}

/**
 * The next of these items to eat or drink, or null: the smallest that raises a low meter, or to `fill` up,
 * the plainest and then cheapest that fits in the meters.
 */
export function nextMeal(body, ids, fill = false) {
  const items = ids.map((id) => ITEMS[id]);
  for (const [meter, type] of [['water', 'drink'], ['food', 'food']]) {
    const fits = (item) => item.type === type
      && ['water', 'food'].every((each) => !item[each] || body[each] + item[each] <= RULES.meter + EPSILON);
    if (!fill && body[meter] >= B.run.eatBelow) continue;
    const [first] = items.filter(fill ? fits : (item) => item[meter])
      .sort((a, b) => (fill ? a.rarity - b.rarity : a[meter] - b[meter]) || a.value - b.value);
    if (first) return first.id;
  }
  return null;
}

/** Null while alive, otherwise the fatal part and what last damaged it. */
export function deathCause(body) {
  const part = VITAL.find((name) => body.parts[name].hp <= 0);
  return part ? { part, cause: body.parts[part].last } : null;
}

function inPain(body) {
  if (body.painkiller > 0) return false;
  return PARTS.some((name) => {
    const part = body.parts[name];
    return part.broken || part.zero || part.max < RULES.hp[name];
  });
}

/**
 * What injuries do to the runner: multipliers for walk speed and for search and reload
 * time, and added accuracy. `steady` removes the arm and pain accuracy penalties.
 */
export function penalties(body, steady = false) {
  const { speed, acc, broken, pain } = RULES.penalty;
  const result = { walk: 1, search: 1, reload: 1, acc: 0 };
  // How much of a zeroed limb's penalty applies: all, part (fracture) or none.
  const severity = (name) => {
    const part = body.parts[name];
    if (part.zero) return 1;
    return part.broken && body.painkiller <= 0 ? broken : 0;
  };
  const slowed = (name) => 1 - (1 - speed) * severity(name);

  for (const name of LEGS) result.walk *= slowed(name);
  for (const name of ARMS) {
    result.search /= slowed(name);
    result.reload /= slowed(name);
    if (!steady) result.acc -= acc * severity(name);
  }
  if (!steady && inPain(body)) result.acc -= pain;
  return result;
}

// In order of urgency. `find` returns the part to treat, null for the whole body,
// or undefined when the treatment isn't needed.
const TREATMENTS = [
  { med: 'tourniquet', find: (body) => PARTS.find((name) => body.parts[name].bleed === 2) },
  { med: 'medkit', find: (body) => VITAL.find((name) => isCritical(body, name)) },
  { med: 'bandage', find: (body) => PARTS.find((name) => body.parts[name].bleed === 1) },
  { med: 'surgery', find: (body) => PARTS.find((name) => body.parts[name].zero) },
  { med: 'splint', find: (body) => LIMBS.find((name) => body.parts[name].broken && !body.parts[name].zero) },
  {
    med: 'medkit',
    find: (body) => {
      const hurt = healable(body);
      const missing = hurt.reduce((sum, name) => sum + body.parts[name].max - body.parts[name].hp, 0);
      return missing >= RULES.otherHp - EPSILON ? hurt[0] : undefined;
    },
  },
  { med: 'painkiller', find: (body) => (inPain(body) ? null : undefined) },
];

const share = (part) => part.hp / part.max;

function isCritical(body, name) {
  const part = body.parts[name];
  return VITAL.includes(name) && !part.zero && share(part) < RULES.critical;
}

/** Parts that healed at the same rate are equally hurt, whatever rounding made of it. The first is then next. */
const rank = (part) => Math.round(share(part) / EPSILON);

/** The parts a medkit can restore, in the order it does: critical head or chest, then worst first. */
function healable(body) {
  return PARTS
    .filter((name) => !body.parts[name].zero && body.parts[name].hp < body.parts[name].max - EPSILON)
    .sort((a, b) => isCritical(body, b) - isCritical(body, a) || rank(body.parts[a]) - rank(body.parts[b]));
}

/** The most urgent treatment there is a med for, or null. */
export function nextTreatment(body, meds) {
  for (const { med, find } of TREATMENTS) {
    if (!(meds[med] > 0)) continue;
    const part = find(body);
    if (part !== undefined) return { med, part, time: RULES.treatTime[med] };
  }
  return null;
}

// The injury each med for a single part is for.
const TREATS = {
  tourniquet: (part) => part.bleed === 2,
  bandage: (part) => part.bleed === 1,
  surgery: (part) => part.zero,
  splint: (part) => part.broken,
};

/**
 * What a med would treat if used now: a part, null for the whole body, or undefined if it would do
 * nothing. `chosen` limits it to one part. Medkits and painkillers always work on the whole body.
 */
export function treatable(body, med, chosen) {
  if (med === 'medkit') return healable(body).length ? null : undefined;
  if (med === 'painkiller') return inPain(body) ? null : undefined;
  return PARTS.find((name) => (chosen ?? name) === name && TREATS[med](body.parts[name]));
}

/** Every med that would help now, as { med, part }, most serious injury first. Part is null for the whole body. */
export function treatments(body) {
  const forParts = Object.keys(TREATS).flatMap((med) => (
    PARTS.filter((name) => TREATS[med](body.parts[name])).map((part) => ({ med, part }))
  ));
  const forBody = ['medkit', 'painkiller'].filter((med) => treatable(body, med) === null).map((med) => ({ med, part: null }));
  return [...forParts, ...forBody];
}

const EFFECTS = {
  tourniquet: (body, name) => {
    if (body.parts[name].bleed === 2) body.parts[name].bleed = 0;
  },
  bandage: (body, name) => {
    if (body.parts[name].bleed === 1) body.parts[name].bleed = 0;
  },
  splint: (body, name) => {
    body.parts[name].broken = false;
  },
  surgery: (body, name) => {
    const part = body.parts[name];
    if (!part.zero) return;
    part.zero = false;
    part.hp = Math.max(RULES.surgeryHp, part.hp);
    part.max = Math.max(RULES.hp[name] * RULES.surgeryMax, part.hp); // never loses HP healed at home
  },
  medkit: (body) => {
    let left = RULES.medkit;
    for (const name of healable(body)) {
      const part = body.parts[name];
      const restored = Math.min(left, part.max - part.hp);
      part.hp += restored;
      left -= restored;
    }
  },
  painkiller: (body) => {
    body.painkiller = RULES.painkiller;
  },
};

/** The parts with a fracture or at zero, which rest at home mends. */
const unmended = (body) => Object.values(body.parts).filter((part) => part.broken || part.zero);

/** Applies one med to the body. The caller takes it from wherever it was. */
export function applyTreatment(body, med, part) {
  EFFECTS[med](body, part);
  // With nothing left to mend, the time already rested must not count towards a later injury.
  if (!unmended(body).length) body.mend = 0;
}

/** Whether health is so low at home that it should be put right: the head or chest is critical, or the whole well down. */
export const isWellDown = (body) => VITAL.some((name) => isCritical(body, name)) || total(body) < RULES.wellDown - EPSILON;

/** Whether "head out when hurt" says to go. leaveAt is a percentage; 0 turns it off. */
export function shouldLeave(body, leaveAt) {
  if (!leaveAt) return false;
  return VITAL.some((name) => share(body.parts[name]) < leaveAt / 100)
    || PARTS.some((name) => body.parts[name].bleed === 2);
}

/** HP per second that a part gets back by rest at home as it is now: 0 when it is full. */
export function regenOf(body, name) {
  const full = RULES.hp[name];
  return body.parts[name].hp < full ? full / RULES.home.refill : 0;
}

/** Rest at home. Only HP, meters, the painkiller and the mend timer depend on how long. */
export function recover(body, seconds) {
  const { refill, mend, supplies } = RULES.home;
  for (const name of PARTS) {
    const part = body.parts[name];
    part.max = RULES.hp[name];
    part.bleed = 0;
    const rate = regenOf(body, name);
    if (rate) part.hp = Math.min(part.max, part.hp + rate * seconds);
  }
  for (const meter of ['food', 'water']) {
    const raised = Math.min(supplies, body[meter] + (supplies * seconds) / refill);
    body[meter] = Math.max(body[meter], raised);
  }
  body.painkiller = Math.max(0, body.painkiller - seconds);

  const injured = unmended(body);
  body.mend = injured.length ? body.mend + seconds : 0;
  if (body.mend >= mend - EPSILON) {
    for (const part of injured) Object.assign(part, { broken: false, zero: false });
    body.mend = 0;
  }
}

/** Seconds of rest at home until HP is full, and until fractures and zeroed parts are mended. */
export function restNeeded(body) {
  const times = PARTS.map((name) => {
    const rate = regenOf(body, name);
    return rate && (RULES.hp[name] - body.parts[name].hp) / rate;
  });
  return {
    heal: Math.max(...times),
    mend: unmended(body).length ? Math.max(0, RULES.home.mend - body.mend) : 0, // an old save can hold more
  };
}
