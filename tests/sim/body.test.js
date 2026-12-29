import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newBody, total, hit, tickBody, deathCause, penalties, nextTreatment, applyTreatment, shouldLeave, recover, regenOf, restNeeded,
  treatments,
} from '../../src/sim/body.js';
import { runnerStats } from '../../src/sim/equipment.js';
import { weighted } from '../../src/sim/rng.js';
import B, { PARTS } from '../../src/data/balance.js';
import { GEAR } from '../../src/data/gear.js';

const stats = runnerStats({});
const [, LIGHT, HEAVY] = B.body.bleedRate; // HP per second
const plain = { ap: 0, bleed: [0, 0], fracture: 0 };
const MEDS = { tourniquet: 9, bandage: 9, medkit: 9, surgery: 9, splint: 9, painkiller: 9 };

/** A source whose next hit lands on the part. */
function aim(part) {
  for (let seed = 1; ; seed++) {
    if (weighted({ rng: seed }, B.body.hitShare) === part) return { rng: seed };
  }
}

const shoot = (body, part, dmg, ammo = {}, worn = stats) => hit(body, aim(part), dmg, { ...plain, ...ammo }, worn);

function zeroed(...parts) {
  const body = newBody();
  for (const part of parts) Object.assign(body.parts[part], { hp: 0, zero: true });
  return body;
}

const close = (actual, expected, message) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${message ?? ''} ${actual} != ${expected}`);

test('part HP', () => {
  const body = newBody();
  assert.deepEqual(PARTS.map((part) => body.parts[part].hp), [35, 85, 70, 60, 60, 65, 65]);
  assert.deepEqual(PARTS.map((part) => body.parts[part].max), [35, 85, 70, 60, 60, 65, 65]);
  assert.equal(total(body), 1);
  assert.deepEqual([body.food, body.water, body.painkiller], [100, 100, 0]);
});

test('head or chest at zero is death; other parts are not', () => {
  for (const part of PARTS) {
    const body = newBody();
    shoot(body, part, 500);
    assert.equal(body.parts[part].hp, 0, part);
    assert.equal(body.parts[part].zero, true, part);
    const death = ['head', 'chest'].includes(part) ? { part, cause: 'shot' } : null;
    assert.deepEqual(deathCause(body), death, part);
  }
});

test('deathCause reports what did the last damage', () => {
  const bled = newBody();
  shoot(bled, 'chest', 84, { bleed: [1, 0] });
  tickBody(bled, 10, stats);
  assert.deepEqual(deathCause(bled), { part: 'chest', cause: 'bleed' });

  const starved = newBody();
  starved.food = 0;
  tickBody(starved, 600, stats);
  assert.deepEqual(deathCause(starved), { part: 'head', cause: 'starved' });

  const shot = newBody();
  shot.parts.head.bleed = 1;
  tickBody(shot, 1, stats);
  shoot(shot, 'head', 100);
  assert.deepEqual(deathCause(shot), { part: 'head', cause: 'shot' });
});

test('damage past a zeroed arm spreads evenly over parts above zero', () => {
  const body = zeroed('armL', 'legL');
  const result = shoot(body, 'armL', 25);
  assert.deepEqual(result, { part: 'armL', dealt: 25, injuries: [] });
  for (const part of ['head', 'chest', 'stomach', 'armR', 'legR']) {
    close(body.parts[part].max - body.parts[part].hp, 5, part);
  }
  assert.equal(body.parts.legL.hp, 0);
});

test('spread damage can kill, and a bleed on a zeroed part spreads too', () => {
  const body = zeroed('armL');
  body.parts.head.hp = 1;
  body.parts.armL.bleed = 2;
  tickBody(body, 10, stats);
  assert.equal(body.parts.head.zero, true);
  close(body.parts.chest.hp, 85 - (10 * HEAVY) / 6);
  assert.deepEqual(deathCause(body), { part: 'head', cause: 'bleed' });
});

test('armor only reduces hits to covered parts', () => {
  const worn = runnerStats({ armor: { id: 'armor1', rarity: 0, perks: [], bonus: null } });
  const { chest } = GEAR.armor1.block;
  close(shoot(newBody(), 'chest', 20, {}, worn).dealt, 20 * (1 - chest));
  assert.equal(shoot(newBody(), 'stomach', 20, {}, worn).dealt, 20);
  close(shoot(newBody(), 'chest', 20, { ap: 0.1 }, worn).dealt, 20 * (1 - chest + 0.1));
  assert.equal(shoot(newBody(), 'chest', 20, { ap: 0.9 }, worn).dealt, 20);
});

test('a hit can bleed or fracture, only if damage got through', () => {
  const body = newBody();
  assert.deepEqual(shoot(body, 'armL', 5, { bleed: [1, 0], fracture: 1 }).injuries, ['lightBleed', 'fracture']);
  assert.deepEqual(shoot(body, 'armL', 5, { bleed: [0, 1], fracture: 1 }).injuries, ['heavyBleed']);
  assert.deepEqual(shoot(body, 'armL', 5, { bleed: [1, 0] }).injuries, []);
  assert.equal(body.parts.armL.bleed, 2);
  assert.equal(body.parts.armL.broken, true);

  assert.deepEqual(shoot(newBody(), 'chest', 5, { fracture: 1 }).injuries, []);
  const blocked = { ...stats, block: { ...stats.block, legL: 1 } };
  assert.deepEqual(shoot(newBody(), 'legL', 5, { bleed: [1, 1], fracture: 1 }, blocked).injuries, []);
});

test('perks scale bleed and fracture chances', () => {
  const none = { ...stats, bleed: 0, fracture: 0 };
  assert.deepEqual(shoot(newBody(), 'legL', 5, { bleed: [1, 1], fracture: 1 }, none).injuries, []);
  const boots = { ...stats, fractureLeg: 0 };
  assert.deepEqual(shoot(newBody(), 'legR', 5, { fracture: 1 }, boots).injuries, []);
  assert.deepEqual(shoot(newBody(), 'armR', 5, { fracture: 1 }, boots).injuries, ['fracture']);
});

test('bleeds drain HP at the light and heavy rates', () => {
  const body = newBody();
  body.parts.chest.bleed = 1;
  body.parts.stomach.bleed = 2;
  tickBody(body, 10, stats);
  close(body.parts.chest.hp, 85 - 10 * LIGHT);
  close(body.parts.stomach.hp, 70 - 10 * HEAVY);
});

test('treatment order', () => {
  const body = newBody();
  body.parts.chest.hp = 30;
  body.parts.head.bleed = 1;
  body.parts.stomach.hp = 5;
  body.parts.armL.broken = true;
  body.parts.armL.bleed = 2;
  Object.assign(body.parts.legL, { hp: 0, zero: true });

  const order = [];
  for (let step; (step = nextTreatment(body, MEDS)) && order.length < 20;) {
    order.push(step.med);
    applyTreatment(body, step.med, step.part);
  }
  assert.deepEqual(order, ['tourniquet', 'medkit', 'bandage', 'surgery', 'splint', 'medkit', 'painkiller']);
});

test('each treatment names its part and time', () => {
  const body = zeroed('legR');
  assert.deepEqual(nextTreatment(body, MEDS), { med: 'surgery', part: 'legR', time: 8 });
  assert.deepEqual(Object.values(B.body.treatTime), [3, 2, 5, 8, 5, 2]);
});

test('nextTreatment skips meds that are not carried and stops when nothing helps', () => {
  const body = newBody();
  assert.equal(nextTreatment(body, MEDS), null);
  body.parts.armL.bleed = 2;
  body.parts.legL.bleed = 1;
  assert.equal(nextTreatment(body, { tourniquet: 0, bandage: 1 }).med, 'bandage');
  assert.equal(nextTreatment(body, { medkit: 1 }), null);

  assert.equal(nextTreatment(zeroed('armL', 'legL'), { medkit: 1, splint: 1 }), null);
  const both = zeroed('armL');
  both.parts.armL.broken = true;
  assert.equal(nextTreatment(both, { splint: 1 }), null);
});

test('other HP is treated once 40 is missing', () => {
  const body = newBody();
  body.parts.stomach.hp -= 20;
  body.parts.legL.hp -= 19;
  assert.equal(nextTreatment(body, MEDS), null);
  body.parts.legL.hp -= 1;
  assert.equal(nextTreatment(body, MEDS).med, 'medkit');
});

test('each injury is fixed only by its own med', () => {
  const injuries = {
    tourniquet: [(part) => { part.bleed = 2; }, (part) => part.bleed === 0],
    bandage: [(part) => { part.bleed = 1; }, (part) => part.bleed === 0],
    splint: [(part) => { part.broken = true; }, (part) => !part.broken],
    surgery: [(part) => { part.hp = 0; part.zero = true; }, (part) => !part.zero],
  };
  for (const [own, [injure, fixed]] of Object.entries(injuries)) {
    for (const med of Object.keys(MEDS)) {
      const body = newBody();
      injure(body.parts.armL);
      applyTreatment(body, med, 'armL');
      assert.equal(fixed(body.parts.armL), med === own, `${med} on ${own} injury`);
    }
  }
});

test('medkit restores 100 HP across parts, worst first, skipping zeroed parts', () => {
  const body = zeroed('legL');
  body.parts.chest.hp = 45; // 40 missing, 53% left
  body.parts.armL.hp = 10; // 50 missing, 17% left
  body.parts.stomach.hp = 20; // 50 missing, 29% left
  body.parts.head.hp = 30; // 5 missing, 86% left
  applyTreatment(body, 'medkit', 'armL');
  assert.deepEqual(PARTS.map((part) => body.parts[part].hp), [30, 45, 70, 60, 60, 0, 65]);
});

test('medkit treats a critical head or chest before worse limbs', () => {
  const body = newBody();
  body.parts.chest.hp = 40; // 47% left
  body.parts.armL.hp = 1;
  body.parts.legL.hp = 1;
  applyTreatment(body, 'medkit', 'chest');
  assert.equal(body.parts.chest.hp, 85);
  close(body.parts.armL.hp + body.parts.legL.hp, 57);
});

test('painkillers mask pain and fractures for 4 minutes, but not zeroed parts', () => {
  const body = zeroed('legL');
  body.parts.legR.broken = true;
  body.parts.armL.broken = true;
  applyTreatment(body, 'painkiller', null);
  assert.equal(body.painkiller, 240);
  assert.deepEqual(penalties(body), { walk: 0.75, search: 1, reload: 1, acc: 0 });
  assert.equal(nextTreatment(body, { painkiller: 1 }), null);
  tickBody(body, 240, stats);
  assert.equal(body.painkiller, 0);
  assert.equal(nextTreatment(body, { painkiller: 1 }).med, 'painkiller');
});

test('penalties for zeroed and broken limbs, and pain', () => {
  assert.deepEqual(penalties(newBody()), { walk: 1, search: 1, reload: 1, acc: 0 });

  const legs = penalties(zeroed('legL', 'legR'));
  close(legs.walk, 0.75 * 0.75);
  close(legs.acc, -0.06);

  const arms = penalties(zeroed('armL', 'armR'));
  close(arms.search, 1 / 0.75 / 0.75);
  close(arms.reload, 1 / 0.75 / 0.75);
  close(arms.acc, -0.26);
  assert.equal(arms.walk, 1);

  const body = newBody();
  body.parts.armL.broken = true;
  body.parts.legL.broken = true;
  const broken = penalties(body);
  close(broken.walk, 0.875);
  close(broken.search, 1 / 0.875);
  close(broken.reload, 1 / 0.875);
  close(broken.acc, -0.11);
});

test('steady removes pain and arm accuracy penalties', () => {
  const steady = penalties(zeroed('armL', 'legL'), true);
  assert.equal(steady.acc, 0);
  close(steady.reload, 1 / 0.75);
  close(steady.walk, 0.75);
});

test('surgery brings a part back at 60% max; recover restores full max', () => {
  const body = zeroed('armL');
  applyTreatment(body, 'surgery', 'armL');
  assert.deepEqual(
    [body.parts.armL.zero, body.parts.armL.max, body.parts.armL.hp], [false, 36, 1]);
  close(penalties(body).acc, -0.06, 'a reduced max still hurts');
  close(total(body), 381 / 440);

  Object.assign(body.parts.armL, { hp: 0, zero: true });
  applyTreatment(body, 'surgery', 'armL');
  assert.equal(body.parts.armL.max, 36);

  recover(body, 1);
  assert.equal(body.parts.armL.max, 60);
  assert.equal(penalties(body).acc, 0);
});

test('food and water drain per minute, scaled by perks', () => {
  const body = newBody();
  tickBody(body, 60, stats);
  close(body.food, 95);
  close(body.water, 92);
  tickBody(body, 60, { ...stats, drain: 0.5 });
  close(body.food, 92.5);
  close(body.water, 88);
});

test('zeroed stomach triples food and water drain', () => {
  const body = zeroed('stomach');
  tickBody(body, 60, stats);
  close(body.food, 85);
  close(body.water, 76);
});

test('starvation can kill', () => {
  const body = newBody();
  body.food = 0;
  tickBody(body, 10, stats);
  close(body.parts.chest.hp, 83.5);
  body.water = 0;
  tickBody(body, 10, stats);
  close(body.parts.chest.hp, 80.5);
  assert.equal(body.food, 0);
  for (let i = 0; i < 600 && !deathCause(body); i++) tickBody(body, 1, stats);
  assert.equal(deathCause(body).cause, 'starved');
});

test('shouldLeave: head or chest below 35%, or an untreated heavy bleed; never when off', () => {
  assert.equal(shouldLeave(newBody(), 35), false);
  for (const part of ['head', 'chest']) {
    const body = newBody();
    body.parts[part].hp = body.parts[part].max * 0.35;
    assert.equal(shouldLeave(body, 35), false, part);
    body.parts[part].hp -= 0.1;
    assert.equal(shouldLeave(body, 35), true, part);
    assert.equal(shouldLeave(body, 0), false, part);
  }
  const limb = zeroed('armL');
  assert.equal(shouldLeave(limb, 35), false);
  limb.parts.legL.bleed = 1;
  assert.equal(shouldLeave(limb, 35), false);
  limb.parts.legL.bleed = 2;
  assert.equal(shouldLeave(limb, 35), true);
  assert.equal(shouldLeave(limb, 0), false);
});

function wreck() {
  const body = zeroed(...PARTS);
  body.parts.armL.bleed = 2;
  body.parts.armR.broken = true;
  body.parts.legL.max = 39;
  Object.assign(body, { food: 0, water: 80 });
  return body;
}

test('recover: empty to full in 10 minutes, bleeds stop, fractures and zeroed parts mend in 7, food and water rise to 50 only', () => {
  const body = wreck();
  recover(body, 200);
  assert.equal(body.parts.armL.bleed, 0);
  assert.equal(body.parts.legL.max, 65);
  close(body.parts.chest.hp, 85 / 3);
  close(body.food, 50 / 3);
  assert.equal(body.water, 80);

  recover(body, 219);
  assert.equal(body.parts.armR.broken, true);
  assert.ok(PARTS.every((part) => body.parts[part].zero));
  recover(body, 1);
  assert.equal(body.parts.armR.broken, false);
  assert.ok(PARTS.every((part) => !body.parts[part].zero));
  assert.equal(body.mend, 0);

  recover(body, 180);
  assert.equal(total(body), 1);
  close(body.food, 50);
  assert.equal(body.water, 80);
});

test('recover for ever fills every part, also one that is full already', () => {
  const body = newBody();
  body.parts.armL.hp = 5;
  recover(body, Infinity);
  for (const name of PARTS) assert.equal(body.parts[name].hp, B.body.hp[name], name);
});

test('recover: one long call matches many short ones', () => {
  const long = wreck();
  const short = wreck();
  recover(long, 450);
  for (let i = 0; i < 4500; i++) recover(short, 0.1);
  for (const part of PARTS) {
    close(short.parts[part].hp, long.parts[part].hp, part);
    assert.equal(short.parts[part].zero, long.parts[part].zero, part);
    assert.equal(short.parts[part].broken, long.parts[part].broken, part);
  }
  close(short.food, long.food);
  assert.equal(short.mend, long.mend);
});

test('regenOf is what recover heals each second, and nothing for a full part', () => {
  for (const seconds of [1, 10]) {
    for (const name of PARTS) {
      const body = wreck();
      const { hp } = body.parts[name];
      const rate = regenOf(body, name);
      assert.ok(rate > 0, name);
      recover(body, seconds);
      close(body.parts[name].hp - hp, rate * seconds, `${name}, ${seconds} s`);
      assert.equal(regenOf(body, name), rate, 'the same all the way');

      body.parts[name].hp = body.parts[name].max - rate / 2;
      recover(body, seconds);
      assert.equal(body.parts[name].hp, body.parts[name].max);
      assert.equal(regenOf(body, name), 0, `${name} is full`);
    }
  }
  // Rest also restores the max HP that surgery lowered.
  const body = zeroed('armL');
  applyTreatment(body, 'surgery', 'armL');
  body.parts.armL.hp = body.parts.armL.max;
  close(regenOf(body, 'armL'), regenOf(zeroed('armL'), 'armL'));
});

test('time at home only counts towards mending while something needs it', () => {
  const body = newBody();
  recover(body, 400);
  body.parts.armL.broken = true;
  recover(body, 50);
  assert.equal(body.parts.armL.broken, true);
});

test('of parts equally hurt but for rounding, the medkit goes on the first', () => {
  const body = newBody();
  body.parts.stomach.hp = body.parts.stomach.max * (0.3 + 1e-12);
  body.parts.legL.hp = body.parts.legL.max * 0.3;
  assert.equal(nextTreatment(body, { medkit: 1 }).part, 'stomach');
});

test('surgery never lowers the HP a part recovered at home', () => {
  for (const [seconds, expected] of [[200, 65 / 3], [400, (65 * 400) / 600]]) {
    const body = zeroed('legL');
    recover(body, seconds);
    applyTreatment(body, 'surgery', 'legL');
    close(body.parts.legL.hp, expected, `after ${seconds} s`);
    assert.equal(body.parts.legL.zero, false);
    recover(body, 1);
    assert.equal(body.parts.legL.max, 65);
  }
});

/** An arm broken, then all but 20 s of the mending done at home. */
function nearlyMended() {
  const body = newBody();
  body.parts.armL.broken = true;
  recover(body, 400);
  return body;
}

function assertLegNeedsFullMend(body) {
  recover(body, 20);
  assert.equal(body.parts.legL.broken, true);
  recover(body, 399);
  assert.equal(body.parts.legL.broken, true);
  recover(body, 1);
  assert.equal(body.parts.legL.broken, false);
}

test('time on a run interrupts mending', () => {
  const body = nearlyMended();
  tickBody(body, 1, stats);
  body.parts.legL.broken = true;
  applyTreatment(body, 'splint', 'armL'); // the leg is still broken, so only the run resets the timer
  assertLegNeedsFullMend(body);
});

test('treating the last injury at home does not speed up a later one', () => {
  const body = nearlyMended();
  applyTreatment(body, 'splint', 'armL');
  body.parts.legL.broken = true;
  assertLegNeedsFullMend(body);
});

test('treatments lists every med that would help, part by part', () => {
  const body = newBody();
  assert.deepEqual(treatments(body), []);
  body.parts.legL.broken = true;
  body.parts.legR.broken = true;
  Object.assign(body.parts.stomach, { hp: 0, zero: true });
  body.parts.armL.hp -= 1;
  assert.deepEqual(treatments(body), [
    { med: 'surgery', part: 'stomach' },
    { med: 'splint', part: 'legL' },
    { med: 'splint', part: 'legR' },
    { med: 'medkit', part: null },
    { med: 'painkiller', part: null },
  ]);
});

test('restNeeded is how long recover takes to heal and to mend', () => {
  const body = newBody();
  assert.deepEqual(restNeeded(body), { heal: 0, mend: 0 });
  body.parts.chest.hp /= 2;
  body.parts.legL.broken = true;
  recover(body, 60);
  const { heal, mend } = restNeeded(body);
  assert.ok(Math.abs(heal - (B.body.home.refill / 2 - 60)) < 1e-6);
  assert.equal(mend, B.body.home.mend - 60);
  recover(body, Math.max(heal, mend));
  assert.deepEqual(restNeeded(body), { heal: 0, mend: 0 });
});
