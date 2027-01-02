// The simulated runs and players behind the balance figures. Few and short: only whether they do what the figures rest on.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import B from '../../src/data/balance.js';
import { GEAR } from '../../src/data/gear.js';
import { ITEMS } from '../../src/data/items.js';
import { total } from '../../src/sim/body.js';
import { skillLevel } from '../../src/sim/skills.js';
import { SKILLS } from '../../src/data/skills.js';
import { paceOf, playCareer, practice } from '../../tools/careers.js';
import { contents, loadingTime, prepare, SCENARIOS, simulate } from '../../tools/simulate.js';

test('a scenario starts with its skills and health', () => {
  const state = prepare({ ...SCENARIOS.mid, levels: { loot: 3, pistol: 2 }, health: 0.7 });
  assert.equal(skillLevel(state.skills.loot, SKILLS.loot.first).level, 3);
  assert.ok(state.masteries.pistol > 0 && state.masteries.smg === 0);
  assert.ok(Math.abs(total(state.body) - 0.7) < 1e-9);
});

test('a scenario can have a better tool, and loading takes as long as its rounds do', () => {
  assert.equal(prepare(SCENARIOS.midRareTool).equipped.tool.rarity, 2);
  assert.equal(prepare(SCENARIOS.midTool).equipped.tool.rarity, 0);
  // Two magazines and the gun's own, for an assault rifle and a pistol.
  const byHand = 3 * (ITEMS.m_light.rounds * B.loadRound.light + ITEMS.m_pistol.rounds * B.loadRound.pistol);
  const [untrained, mastered] = ['midUntrained', 'midMastered'].map((name) => loadingTime(SCENARIOS[name]));
  assert.ok(untrained <= byHand + 1e-6 && untrained > byHand * 0.9, `${untrained} of ${byHand}`);
  assert.ok(Math.abs(mastered - byHand * 0.6) < 0.1, `${mastered} of ${byHand}`);
  assert.ok(simulate('mid', 5, 1).restSeconds > 0);
});

test('who is sent out hurt leaves as worn more often, and the share is measured', () => {
  const [fresh, again] = ['mid', 'midAgain'].map((name) => simulate(name, 60, 1).leaving.worn ?? 0);
  assert.ok(again > fresh && fresh >= 0 && again < 1, `${fresh} and ${again}`);
});

test('the contents of locked containers are measured beside those of the others', () => {
  const rows = contents(50, 1);
  assert.equal(rows.length, 8);
  for (let n = 0; n < rows.length; n += 2) {
    assert.equal(rows[n + 1].name, `${rows[n].name}, locked`);
    assert.ok(rows[n + 1].things > rows[n].things && rows[n + 1].rarities[0] < rows[n].rarities[0], rows[n].name);
  }
});

test('the player of a career waits until every magazine is full, and wears a tool for where they go', () => {
  const tools = new Set();
  let trips = 0;
  for (const seed of [1, 2, 3, 4]) playCareer(seed, 9, ({ run, equipped }) => {
    if (equipped.tool) tools.add(equipped.tool.id);
    if (!run) return;
    for (const { id, rounds } of run.brought.rig) {
      if (ITEMS[id].type !== 'mag' || !run.brought.rig.some((other) => other.id === `r_${ITEMS[id].ammo}`)) continue;
      assert.ok(rounds.every((n) => n === ITEMS[id].rounds), `${id} with ${rounds}`);
      trips += 1;
    }
  });
  assert.ok(trips > 5);
  assert.ok([...tools].every((id) => GEAR[id].opens) && tools.has('tool1'), [...tools].join());
});

test('how long a find takes is measured apart for runs with and without a tool', () => {
  const run = (hasTool, ...containers) => ({ hasTool, notes: { containers } });
  const log = [
    run(false, { stacks: 4, seconds: 6 }, { stacks: 2, seconds: 3 }),
    run(true, { stacks: 5, seconds: 5 }),
    run(true, { stacks: 5, seconds: 7 }), run(true),
  ];
  assert.deepEqual(paceOf(log), { noTool: 1.5, tool: 1.2 });
  const played = playCareer(3, 7).log;
  assert.ok(played.some(({ hasTool }) => hasTool) && played.some(({ hasTool }) => !hasTool));
});

test('a mastery is practised with one type of gun, to all its levels', () => {
  const { firstRun, level10, level20 } = practice('pistol', 1, 1);
  assert.ok(firstRun >= 1 && level10 > 1 && level20 > level10 * 3 && level20 < Infinity);
});
