# Skills, Weapon Masteries, Gun Handling and Locks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The runner gets a little better at what they do, loads magazines round by round on runs and at home, handles guns more like real ones, and opens locked containers with the right tool.

**Architecture:** One new data file (`src/data/skills.js`) and one new rules file (`src/sim/skills.js`) hold points, levels and boosts. Boosts are worked out from the state when they are needed, never stored in `run.stats`, so a level counts at once and old runs need nothing filled in. Loading magazines is one rule in `src/sim/loading.js`, used by the run, by an open tab and by time away.

**Tech Stack:** Plain JS modules, `node --test`, the preinstalled Playwright.

**Spec:** `docs/superpowers/specs/2026-12-29-skills-and-locks-design.md`. It builds on `2026-12-28-grid-looting-design.md` and `2026-12-28-the-run-design.md`.

## Global Constraints

- `src/sim`, `src/data` and `src/state` are pure: no `window`, `document`, `localStorage`, `Date.now` or `Math.random`. Randomness comes from the seeded RNG in the state. Views hold no rules.
- Every tuning number is in `src/data/`. No dependencies, no build, no requests to other hosts.
- Save key `preserver.v2`; `contraband.v1` is never touched. This step brings save version 3. It is not released until the preview after Task 6, so later tasks may still extend `fromVersion2`. Saves of 528064f, 801a9ee, f55ed9a (version 2) and version 1 must load, also in the middle of a run.
- The result is the same with the game open or closed, and however often `advance` is called.
- The runner makes all decisions. No new manual controls during a run.
- 20 levels per skill and mastery, from 0. Kept on death. A level counts at once.
- A boost grows evenly per level: `level / 20` of the figure at level 20.
- Numbers at level 20: Loot speed 25% faster opening and identifying; Mag loading 40% faster per round; Strength 30% less walking slowdown from gear; Endurance 10% faster walking and food and water drain 15% slower; a mastery, for its type only, 20% faster reloads, 5 points better aim, 50% less recoil.
- An empty reload takes 25% longer. About 1 in 5 crates, lockers, registers, cabinets, safes and cases is locked.
- Plain names. All text is readable and nothing jumps at 360, 375 and 1280 px.
- No approved balance target or limit changes. A miss is listed in `MISSED` or `TOO_CLOSE` with its figure.

## Review Focus

1. **Trying out a run must not train anyone.** `turnsBack` plays on `{ ...state }`, which shares nested objects: opening the Runner tab again and again must leave skills, masteries and magazines as they are. (Task 1, 2)
2. **No round is ever lost or doubled** when magazines move between storage, gun, rig, sale and an ended run, or when loading is interrupted by Go, by closing the game or by an attack. (Task 2)
3. **An old save in the middle of a fight, a refill or a search** goes on, with tools still quicker for that run and nothing locked. (Tasks 1 to 4)
4. **Nothing left but locks** must not leave the runner standing or walking back and forth, in an area, on the way out or on the whole map. (Task 4)
5. **Run again with rounds missing or cells charging** still switches off or waits for the true reason, and never waits for magazines that cannot be filled. (Task 2)

---

### Task 1: Skills, and save version 3

**Files:**
- Create: `src/data/skills.js`, `src/sim/skills.js`, `src/state/version2.js`, `tests/sim/skills.test.js`
- Modify: `src/state/state.js`, `src/state/save.js`, `src/state/checks.js`, `src/state/version1.js`, `src/sim/run.js`, `src/sim/search.js`, `src/sim/equipment.js`, `src/sim/xp.js` (drop `skillPoints`), `src/ui/runnerView.js` (drop "Skills coming later")
- Test: also `tests/sim/save.test.js`, `tests/sim/run.test.js`, `tests/sim/clock.test.js`

**Interfaces:**
- Consumes: `penalties(body)`, `runnerStats(equipped)`, `stepRun(state)`, `MIGRATIONS`.
- Produces:
  - `SKILLS = { loot, mags, strength, endurance }` and `MASTERIES = { pistol, smg, rifle, marksman, shotgun, lmg, energy }` in `src/data/skills.js`, each `{ name, text, first, max }`: `first` is the points for level 1, `max` the boosts at level 20. Also `CURVE = 2.32` and `MAX_LEVEL = 20`.
  - `skillLevel(points, first): { level, into, need }`, with `need` null at level 20.
  - `boost(state, skill, key): number`, from 0 to `max[key]`, such as `boost(state, 'loot', 'search')`.
  - `train(state, skill, points): number | null`, the new level if it rose. Points stop counting at level 20.
  - `state.skills = { loot: 0, mags: 0, strength: 0, endurance: 0 }`, `state.masteries = { pistol: 0, ... }` (points), `state.version === 3`.
  - The run event `{ type: 'skill', id, level }`.
  - `runnerStats` gains `slow`, the product of the walk penalties alone.

The points for level L in all are `first * L ** CURVE`. That gives level 1 in about 3 minutes, level 10 in about 10 hours and level 20 in about 50 hours of open play, once `first` is what 3 minutes of open play earn. Task 6 settles `first`.

What a skill earns: Loot speed the unboosted seconds of each stack identified; Endurance the seconds walked; Strength the seconds walked while `stats.slow < 1` or at least three quarters of the backpack's squares are taken. Waiting at the exit is not walking.

- [ ] **Step 1: Write the failing tests** in `tests/sim/skills.test.js`

```js
test('levels grow with the curve and stop at 20', () => {
  assert.deepEqual(skillLevel(0, 100), { level: 0, into: 0, need: 100 });
  assert.equal(skillLevel(100, 100).level, 1);
  assert.equal(skillLevel(100 * 10 ** 2.32, 100).level, 10);
  assert.deepEqual(skillLevel(1e9, 100).level, 20);
  assert.equal(skillLevel(1e9, 100).need, null);
});
test('a boost is even per level', () => {
  const state = withLevel('loot', 10);
  assert.ok(Math.abs(boost(state, 'loot', 'search') - 0.125) < 1e-9);
});
test('identifying trains loot speed by its unboosted seconds', ...); // two states, level 0 and 20, earn the same
test('walking trains endurance, and strength only under a load', ...); // light kit: strength stays 0
test('a level reached in the middle of a run counts from the next step', ...);
test('death keeps skills', ...);
test('checkGo and turnsBack train nobody', () => {
  const state = home();
  const before = structuredClone(state);
  for (let i = 0; i < 20; i++) checkGo(state, 'blocks');
  assert.deepEqual(state, before);
});
```

- [ ] **Step 2:** Run `node --test tests/sim/skills.test.js`. Expected: FAIL, no such module.
- [ ] **Step 3: Write `src/data/skills.js` and `src/sim/skills.js`** to the interfaces above.
- [ ] **Step 4: Wire the boosts in.** `openingTime`, `searchTime` and `identifyingTime` are multiplied by `1 - boost(state, 'loot', 'search')`. `speedOf` becomes `walk * (1 + endurance walk) * lifted`, where `lifted = (1 - (1 - slow) * (1 - strength slow)) / slow` and `slow = stats.slow ?? 1`. The drain passed to `tickBody` is multiplied by `1 - boost(state, 'endurance', 'drain')`. `turnsBack` copies `skills` and `masteries` for its trial.
- [ ] **Step 5: Write the failing save tests:** each fixture of version 1 and 2 loads as version 3 with all skills at 0; a version 3 save with a missing or non-number skill is refused like any bad save; an unknown skill id is dropped; a run saved in version 2 in every phase goes on to its end with no `NaN` in the state.
- [ ] **Step 6: Write `fromVersion2(old, now)`** in `src/state/version2.js`, add it to `MIGRATIONS`, and let `isState` ask for the new fields only from version 3 on.
- [ ] **Step 7:** Run `npm test`. Expected: PASS. Remove "Skills coming later" with its points and its e2e line, and run `node --test tests/e2e/home.test.js`. Expected: PASS.
- [ ] **Step 8: Commit** "Train skills by doing, and save them in version 3".

---

### Task 2: Magazines loaded by hand, on runs and at home

**Files:**
- Create: `src/sim/loading.js`, `tests/sim/loading.test.js`
- Modify: `src/data/balance.js` (`run.refill` goes, `loadRound` comes), `src/sim/rig.js`, `src/sim/run.js`, `src/sim/storage.js`, `src/sim/loadout.js`, `src/sim/home.js`, `src/sim/finish.js`, `src/sim/shop.js`, `src/state/version2.js`, `src/state/checks.js`, `src/state/comeHome.js`
- Test: also `tests/sim/rig.test.js`, `home.test.js`, `homeProperty.test.js`, `clock.test.js`, `turnBack.test.js`

**Interfaces:**
- Consumes: `boost(state, 'mags', 'load')`, `train(state, 'mags', 1)`.
- Produces:
  - `B.loadRound = { pistol: 0.3, light: 0.35, heavy: 0.5, shell: 0.5 }`, seconds per round, the same on runs and at home.
  - `state.filled = { [magId]: number[] }`: the rounds in stored magazines that hold any, fullest first. `state.items[magId]` still counts all magazines; those not in `filled` are empty. `state.items.r_*` counts loose rounds only.
  - `state.loading`: seconds already spent on the next round.
  - `takeMags(home, id, n): number[]`, the fullest first; `storeMag(home, id, rounds)`; `sellMags` takes the emptiest first and puts its rounds back as loose ones.
  - `nextToLoad(state)`: `{ ammo, load() }` or null; first the worn guns, then the loadout's magazines, then the rest.
  - `loadingLeft(state): number`, the seconds until the worn guns and the loadout's magazines are as full as the rounds allow.
  - `loadAtHome(state, seconds)`, called by `recoverHome`.
  - `waitingFor(state)` may return `'loading'`.
  - The run event `{ type: 'loaded', ammo, rounds, size }` for each round.

Rules:
- Worn shotguns are filled the same way at home, shell by shell. Cells only charge. The free kit's gun is still full for free.
- `go` packs magazines as full as they are, with the rest of the rounds loose, and no longer fills any. `checkGo` returns `loadingLeft` when it is above 0.
- Being short is judged as if everything were loaded, so that "Short of light rounds ×20" means the same as before. Too few rounds to fill the magazines never makes run again wait: it switches off with that reason.
- On a run the phase `refill` loads one round at a time and goes on while there is something to load; guards coming close on the way out, or an attack, stop it. In a version 2 save its timer simply ends in one round.
- Between fights the runner first swaps in a fuller magazine, which takes one reload with a round in the chamber.
- `fromVersion2` fills stored magazines from the loose rounds in storage, in the order of `nextToLoad`, without taking time, since that is what `go` did until now.

- [ ] **Step 1: Write the failing tests** in `tests/sim/loading.test.js`

```js
test('a round takes its time, less with the skill', () => {
  const state = home({ items: { m_pistol: 1, r_pistol: 18 } });
  loadAtHome(state, 0.3 * 5);
  assert.deepEqual(state.filled.m_pistol, [5]);
  assert.equal(state.items.r_pistol, 13);
});
test('many small steps give the same as one big one', ...);      // 600 x 0.1 s against 60 s, deepEqual
test('open and closed give the same', ...);                      // advance in ticks against one gap
test('guns first, then the loadout, then the rest', ...);
test('healing and loading go on side by side', ...);
test('go before it is done takes part-full magazines and loose rounds', ...);
test('selling a full magazine leaves its rounds', ...);
test('run again waits for loading, and not for rounds that are not there', ...);
test('on a run an attack stops loading and keeps what is loaded', ...);
```

- [ ] **Step 2: Write the failing property test** in `tests/sim/homeProperty.test.js`: over 2,000 random sequences of buying, selling, equipping, loading for a while, saving a loadout, going, running to the end or dying, the rounds of each kind (loose, in magazines, in guns) only change by what was bought, sold, found, fired, or lost on death, and `filled[id].length <= items[id]` always.
- [ ] **Step 3:** Run both files. Expected: FAIL.
- [ ] **Step 4: Write `src/sim/loading.js`** and change the files above to it.
- [ ] **Step 5: Old saves:** version 2 saves at home and in the phase `refill` load, and their rounds add up to the same as before. Run `node --test tests/sim/save.test.js`. Expected: PASS.
- [ ] **Step 6:** Run `npm test`. Expected: PASS.
- [ ] **Step 7: Commit** "Load magazines round by round, at home too".

---

### Task 3: Masteries and gun handling in fights

**Files:**
- Modify: `src/data/guns.js` (`type` and `recoil` per gun), `src/data/skills.js`, `src/data/balance.js` (`fight.emptyReload: 1.25`, `fight.recoil`), `src/sim/fight.js`, `src/sim/world.js` (`danger`), `src/sim/run.js`, `src/sim/describe.js`
- Test: `tests/sim/fight.test.js`, `tests/sim/world.test.js`, `tests/sim/data.test.js`

**Interfaces:**
- Consumes: `boost(state, type, key)` with the keys `reload`, `acc` and `recoil`; `train`.
- Produces:
  - `GUNS[id].type`, one of the `MASTERIES` ids: pistol (pistol, mpistol, hcannon), smg (smg, hsmg), rifle (arifle, burst), marksman (brifle, sniper), shotgun (pump, ashotgun), lmg (lmg), energy (lpistol, lrifle, beam, rail).
  - `GUNS[id].recoil`: aim lost per trigger pull. Fast guns have it; pump, sniper and energy weapons have 0.
  - `ctx.handling(gun): { reload, acc, recoil }` for `stepFight`, and `gun.type` training through the events, so that `fight.js` never sees the state.
  - `reloadTime(gun, stats, body, handling, isEmpty): number`, used by the fight and by the swap between fights.
  - `fight.runner.kick`, the aim lost now; `?? 0` in older saves.

Rules:
- A mastery earns the gun's `rate` in points for a trigger pull that hits at least once, and the unboosted reload seconds for a finished reload, so that fast and slow guns learn alike. Misses earn nothing. Fists earn nothing.
- Recoil adds up per pull to at most `fight.recoil.max` and wears off at `fight.recoil.recover` per second.
- An empty reload is one where the gun cannot fire. Tubes have none.
- The runner draws a loaded sidearm when the primary runs dry and `fight.switch` is shorter than its reload. When the sidearm runs dry too, the primary is reloaded first if it can be.
- `danger` counts mastery, recoil at a steady rate of fire, and empty reloads, so that the runner's choices fit how they really fight.
- Shorter bursts are only built if the simulator shows that they win more fights at far or armored guards; report the figures either way. Build nothing for it otherwise.

- [ ] **Step 1: Write the failing tests**

```js
test('every gun has a mastery, and energy weapons no recoil', ...);
test('running dry makes the reload 25% longer', ...);            // same gun, 0 against 1 round left
test('mastery helps its own type only', ...);                    // rifle level 20: smg reload unchanged
test('a burst loses aim and a pause gives it back', ...);
test('a dry rifle is dropped for a loaded pistol, then reloaded', ...);
test('misses and fists train nothing', ...);
test('a fight saved before recoil goes on', ...);                // runner without kick
test('danger falls with mastery', ...);
```

- [ ] **Step 2:** Run `node --test tests/sim/fight.test.js tests/sim/world.test.js tests/sim/data.test.js`. Expected: the new ones FAIL.
- [ ] **Step 3: Implement** in the files above.
- [ ] **Step 4:** Add to the balance suite: a gun with level 20 mastery is no better choice than one two tiers up with none, by the cost and win rate `tools/guns.js` measures. Run `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** "Learn weapon types, and handle guns more like real ones".

---

### Task 4: Locks and tools

**Files:**
- Create: `src/sim/locks.js`, `tests/sim/locks.test.js`
- Modify: `src/data/gear.js` (tools get `opens` in place of `search`), `src/data/maps.js` (`CONTAINERS[type].lock: true` for six kinds, `LOCKED = { share: 0.2, more: 2, extra: [0, 0.15, 0.3, 0.5] }`), `src/sim/world.js`, `src/sim/equipment.js`, `src/sim/run.js`, `src/sim/watch.js`, `src/sim/wayOut.js` callers, `src/sim/describe.js`
- Test: also `tests/sim/world.test.js`, `watch.test.js`, `wayOut.test.js`

**Interfaces:**
- Produces:
  - `container.locked: true`, absent when it is not. Containers of older runs have none.
  - `stats.opens: string[]`, the container types the worn tool opens; `?? []` in older saves.
  - `canOpen(run, container): boolean`.
  - `areaStatus` gives `locked`, how many are still locked and closed, and the state `'locks'` with the text "Only locked ones left".

Rules:
- `buildWorld` rolls locks after everything else, so that places and guards of a seed stay the same.
- `closedIn`, `nextContainer`, `nextOnWayOut`, `updateSkipped`, `chooseArea`, `achieved` and the "more here" check in `reasonToLeave` count only what the runner can open.
- A locked container holds `more` things on top of its kind's range and at least one Uncommon or better: if none was rolled, the least valuable stack is rolled again among those.
- A tool of rarity r gives one extra item with the chance `extra[r]`. A tool's bonus and perks: `search` leaves `GEAR_BONUS`; a tool with the old bonus keeps it without effect, and Uncommon tools now roll `extra`.
- Tools no longer change searching time. Runs saved in version 2 keep the times in their `stats`.

- [ ] **Step 1: Write the failing tests**

```js
test('about 1 in 5 of the six kinds is locked, shelves never', ...);   // 2,000 worlds, 0.18 to 0.22
test('a locked container holds an Uncommon or better, and more', ...);  // every one of 2,000
test('the pry bar opens crates and lockers only', ...);
test('without the tool the runner walks past', ...);
test('an area with only locks left is done, and the run goes on or ends', ...);
test('a map with nothing but locks sends the runner home, and run again says why', ...);
test('on the way out locked containers are no stop', ...);
test('a version 2 run has no locks and its tool is still quicker', ...);
```

- [ ] **Step 2:** Run `node --test tests/sim/locks.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Play 3,000 runs over all levels and tools: every one ends, and none walks to a container it cannot open. Run `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** "Lock some containers, and let tools open them".

---

### Task 5: The screens

**Files:**
- Create: `src/ui/skillsView.js`, `css/skills.css`, `tests/e2e/skills.test.js`
- Modify: `index.html`, `src/ui/app.js` (tabs Runner, Storage, Skills, Shop), `src/ui/icons.js`, `src/ui/loadoutPanel.js`, `src/ui/runnerView.js`, `src/ui/againButton.js`, `src/ui/runPanels.js`, `src/ui/mapSprites.js`, `src/ui/mapLabels.js`, `src/ui/summary.js`, `src/ui/gearPanel.js`, `src/ui/storageView.js`, `src/ui/announcer.js`
- Test: also `tests/e2e/home.test.js`, `gear.test.js`, `run.test.js`

**Interfaces:**
- Consumes: `skillLevel`, `boost`, `SKILLS`, `MASTERIES`, `loadingLeft`, `state.filled`, `areaStatus().locked`, the events `skill` and `loaded`.
- Produces: `skillRows(state)` in `src/sim/describe.js`: `[{ id, kind: 'skill' | 'mastery', name, level, share, now, text }]`, all the text the tab shows.

What it shows:
- **Skills tab:** the four skills, then the seven masteries. Each row has the name, the level, a bar to the next level, the boost now in plain numbers ("12% faster searching") and what trains it. At level 0 it says what comes ("Up to 25% faster searching").
- **Loadout:** magazines fill on the grid as at home they are loaded, with "Loading: 0:21 left". Beside Go: "Magazines still loading: 0:21. Go takes them as they are." Run again says "Waiting for magazines".
- **Run:** the count climbs round by round in the rig and on the gun card. The Now line says "Loading magazines".
- **Map:** a padlock on locked containers, which stays when the runner walks past. No padlock once open.
- **Summary:** "Loot speed 3" and the like for each level gained.
- **Gear tile and storage:** "Opens: crates, lockers". Nothing says that a tool speeds up searching.

- [ ] **Step 1: Write the failing browser tests** at 360, 375 and 1280 px: the four tabs fit on one line; each row's text; a level gained on a run shows in the tab and the summary; loading counts down and Go works before it is done; a padlock is drawn on a locked container and gone when it opens; nothing is wider than the page; the tab bar and rows can be used by keyboard.
- [ ] **Step 2:** Run `node --test tests/e2e/skills.test.js`. Expected: FAIL.
- [ ] **Step 3: Build the screens** in the look of the Shop and Storage tabs.
- [ ] **Step 4:** Run all e2e files side by side, at most 4 at once. Expected: PASS. Take screenshots of the tab, loading at home, loading on a run and a padlock at 390x844 and 1280x800, and look at them.
- [ ] **Step 5: Commit** "Show skills, loading magazines and locks".

---

### Task 6: Balance, whole check and handover

**Files:**
- Modify: `src/data/*.js`, `tools/*.js`, `tests/sim/balance.test.js`, `CHANGELOG.md`, `README.md`, `PLAN-2.0.md`, the skills design, the run and grid designs where a rule changed

- [ ] **Step 1: Make the suite quick to use.** `tests/sim/balance.test.js` measures a group only when a test that needs it is run, so that `npm run test:balance -- --test-name-pattern="run length"` takes under 3 minutes. The whole suite keeps its samples. `npm run simulate` also reports the share of runs that end as `worn`.
- [ ] **Step 2: Teach `tools/careers.js`** to wait for magazines and to choose a tool, and give the scenarios the average skill levels that careers have at their level. The free kit scenario stays at 0.
- [ ] **Step 3: Settle `first`** for each skill and mastery: level 1 after 1 to 2 runs, level 10 after 8 to 12 hours, level 20 after 40 to 60 hours of open play, for a mastery with one type used throughout. Add these as targets.
- [ ] **Step 4: Tune.** In this order: searching time, so that looting is as quick as before without a tool; `worn.health` 0.85 against `againHealth` 0.7, which now ends 46% of run again runs early (from full health a run brings $297, from 70% $220); run length towards 2.5 to 4 minutes; the SMG and machine pistol, which are never the cheapest gun; the Depot at levels 7 to 10. Keep the first Rare at run 3 or 4.
- [ ] **Step 5: Add the design's own targets:** a normal loadout (two spare magazines per gun) is loaded within a third of the time the runner needs to heal from an average run; maxed skills raise survival by at most 8 points against none; a mastery never lifts a gun over one two tiers up.
- [ ] **Step 6: Check on seeds that were not tuned on.** Run the whole balance suite, `npm test` and all e2e files. Expected: no failure; misses listed with figures.
- [ ] **Step 7: Play it:** four runs each at 390x844 and 1280x800, starting from a save of f55ed9a in the middle of a run, with no page error.
- [ ] **Step 8: Write the documents** with the real figures, and **commit** "Finish skills, masteries, gun handling and locks".

Whether "level 4 gear survives 75 to 85%" should change (it is 93.4%) is the player's decision: report it with the new figure, and leave the target as it is.
