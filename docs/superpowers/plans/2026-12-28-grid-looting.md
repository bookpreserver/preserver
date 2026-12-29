# Grid Looting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** built 2026-12-29. Twelve balance targets are missed, listed in section 7 of the spec. Whether looting is quick enough is for the user to say. What was added on the way is in `CHANGELOG.md`.

**Goal:** Containers open as grids of unknown items that the runner identifies one by one, and the backpack and rig become grids where size matters.

**Architecture:** A new pure module, `src/sim/grid.js`, owns shapes and packing. The backpack, rig, container and home packing all use it. Searching becomes a phase that opens a container, then identifies its stored contents one item at a time. The screens draw one shared grid component.

**Tech Stack:** Plain JavaScript ES modules, `node --test`, preinstalled Playwright.

**Spec:** `docs/superpowers/specs/2026-12-28-grid-looting-design.md`. It overrides `docs/superpowers/specs/2026-12-28-the-run-design.md` where they differ.

## Global Constraints

- No framework, build step, npm dependency or request to other sites.
- `src/sim/`, `src/data/` and `src/state/` never reference `window`, `document`, `localStorage`, `Date.now()` or `Math.random()`. Randomness comes from the seeded generator in the state.
- Tuning numbers live in `src/data/`. Views hold no rules or tuning numbers and never replace their HTML on a timer.
- The save key stays `preserver.v2`. Existing saves must load with all progress. Never touch `contraband.v1`.
- The player never has to act during a run, and nothing they do then changes its outcome.
- Rounds, magazines, items and equipment are never created or lost by moving, turning, packing or reloading.
- Ammo, magazines and meds go only in the rig; everything else goes only in the backpack.
- Player text is plain and short. No gore. Rarity is never shown by colour alone.
- `npm test`, `npm run e2e` and `npm run test:balance` pass at the end of every task, except where a task says otherwise.

## Review Focus

- A large item arrives when there is enough free space, but split up: the runner rearranges and takes it.
- A save made mid-run by the version before this one: the runner comes home with everything found, and nothing else changes.
- A magazine comes out of a gun while the rig is full: it is kept, shown and never lost.
- A fight breaks out halfway through a container: known items stay known, and searching resumes.
- A narrow phone with the largest backpack and a full container: everything readable, nothing jumping.

---

### Task 1: Shapes and packing

**Files:** Create `src/data/shapes.js`, `src/sim/grid.js`, `tests/sim/grid.test.js`. Modify `tests/sim/data.test.js`.

**Interfaces (produces):**
- `SHAPES: { [id]: [w, h] }` for every id in `ITEMS`, `GUNS` and `GEAR`; `shapeOf(id): [w, h]`.
- A bag is `{ w, h, stacks }`. A placed stack has `x`, `y` (whole numbers from 0) and `turned` (boolean, only when true). Extra fields are left alone.
- `areaOf(id): number`, `freeSquares(bag): number`, `cellsOf(stack): [x, y][]`
- `isValid(bag): boolean`: everything inside and nothing overlapping.
- `place(bag, stack): boolean`: puts it in the first free spot, upright before turned, top row first. If there is none, rearranges the whole bag. Changes nothing and returns false if it cannot fit.
- `canPlace(bag, ids: string[]): boolean`: the same question for several new items, without changes.
- `isFull(bag): boolean`: no 1×2 space left in either direction, even after rearranging.

- [ ] **Step 1: Write the failing tests**

```js
test('every item, gun and piece of gear has a size from the spec', ...);   // 1x1 1x2 2x1 2x2 2x3 3x2 4x2 5x2 only
test('place takes the first free spot, upright before turned', ...);
test('place turns an item that only fits sideways', ...);
test('place rearranges when the free space is split up', ...);             // 4x2 bag, two 1x1 apart, then a 2x2
test('a failed place changes nothing', ...);                               // deepEqual before and after
test('isFull is false while a rearranged bag has room for a 1x2', ...);
test('random packing: always valid, and never refuses what an exhaustive search can fit', ...);
// 2,000 seeded bags up to 4x4 compared with a plain exhaustive solver written in the test
test('packing a 6x6 bag stays fast', ...);                                 // 95% of 2,000 random calls under 2 ms, none over 50 ms
```

- [ ] **Step 2: Run** `node --test tests/sim/grid.test.js`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** Search exactly with backtracking, largest items first, on bitmasks, skipping identical shapes in the same spot. A cap on steps, in `src/data/balance.js`, guards against slow cases; the exhaustive test must show no misses with it. Sizes follow the spec's table by what each thing is.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** "Add item sizes and grid packing".

### Task 2: Backpack, rig and home packing on grids

**Files:** Modify `src/sim/{pack,rig,equipment,loadout,run,finish,watch}.js`, `src/data/{balance,gear}.js`, `src/state/{save,state}.js`, `tools/*.js`, the existing views only as far as they need to keep working, and the matching tests.

**Interfaces (produces):**
- `runnerStats(equipped)` returns `packGrid: [w, h]` and `rigGrid: [w, h]` in place of `packSlots` and `rigSlots`. No backpack 4×2, small 4×4, medium 5×5, large 6×6; no rig 4×2, small 4×3, medium 4×4, large 4×5.
- `run.pack: { w, h, stacks }`; `run.rig: { w, h, stacks, held }`. `held` lists stacks from guns that had no room, without a place; they go in as soon as there is room.
- Found guns and gear are backpack stacks `{ id, n: 1, inst, x, y }`. `run.found` keeps only `cash` and `coins`.
- `addToPack(pack, stack, guard): { kept: number, left: number, dropped: stack[] }`. Merges into open stacks first.
- `addToRig(rig, id, n, guns, rounds)` keeps its signature and rules.
- `packPlan(list, [w, h]): { stacks, noRoom }`, used by the loadout and the default loadout in place of `slotsFor`.
- `fitsLoadout(state, rig, pack): { rig: boolean, pack: boolean }` for the home editor.
- Save version 2, with `MIGRATIONS[0]`.

**Rules:**
- Swapping up: every dropped stack is less rare than the find and not protected. Choose the fewest stacks, then the lowest highest rarity, then the lowest total value. If no such set makes room, the find stays behind. An instance's value is its sell price.
- Leaving for `'pack'` happens when `isFull(pack)` after a find, or when a 1×1 or 1×2 find does not fit. A larger find that does not fit is not a reason.
- A saved loadout that no longer fits is packed as far as it fits, with the existing "too small for" note.
- The free kit's supplies always fit the kit's own backpack and an empty rig slot.
- Migration: a home save keeps everything. A save with a run ends it safely: pack, rig, found equipment, cash and coins are banked as on a normal extraction, with no extraction XP or streak step, `run` null, and `againOff` "The game was updated, so your runner came home." if Run again was on.

- [ ] **Step 1: Write the failing tests**

```js
test('found guns take space and come home', ...);
test('swapping drops the fewest, least rare, least valuable stacks', ...);
test('nothing as rare as the find is ever dropped, and protected stacks never are', ...);
test('a rifle that does not fit a half-empty backpack does not send the runner home', ...);
test('the runner heads out when no 1x2 is left', ...);
test('a magazine from a gun is held when the rig is full, and goes in when there is room', ...);
test('100 whole runs: bags are valid at every step and rounds, items and equipment are conserved', ...);
test('version 1 saves: home progress is unchanged', ...);
test('version 1 saves in every run phase come home with everything found', ...);
// Fixtures written by the code at commit 2d08a82, kept in tests/sim/fixtures/
test('the kit and every default loadout fit', ...);
```

- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement.** Balance targets may fail until Task 4; say which.
- [ ] **Step 4: Run** `npm test` and `npm run e2e`. Expected: PASS.
- [ ] **Step 5: Commit** "Pack the backpack and rig as grids".

### Task 3: Opening and identifying

**Files:** Create `src/sim/search.js`, `tests/sim/search.test.js`. Modify `src/sim/{run,world,nowText,watch}.js`, `src/data/{balance,maps}.js`, `src/state/save.js`, tests.

**Interfaces (produces):**
- `run.search: null | { from: containerId | null, group: groupId | null, w, h, stacks, next: index | null }`. Each stack is `{ id, n, x, y, turned?, rounds?, inst?, known: boolean, fate: null | 'kept' | 'part' | 'left' }`.
- Phases: `open` (1.5 s) rolls the contents once, then `identify` handles one stack at a time. Times by rarity in `B.search`: 0.8, 0.8, 1.2, 1.8, 2.5. Existing tool, gear and arm multipliers apply to both.
- Events: `{ type: 'opened', container, kind, cash, coins }` or `{ type: 'looted', group, cash, coins }` when the grid appears; `{ type: 'identified', id, n, rarity, inst?, kept, left, dropped }` for each stack. `run.now` reads "Searching a locker in ValuMart ruins" throughout.
- `watch.js`: `searchView(state): null | { title, w, h, stacks: [{ x, y, w, h, known, id?, n?, rarity?, fate, active }], known, total, progress }`. An unknown stack exposes only its place and size.

**Rules:**
- Contents are placed with `grid.js` in a container grid whose size comes from its type in `src/data/maps.js`, at most 5 wide and 4 high.
- Identify from the top left, row by row. An item is moved or left the moment it is known. Finding XP is paid then.
- Guards' drops use the same phase, in a small grid, without the opening time.
- A fight interrupts and the search resumes after it. Leaving never abandons an open container halfway: it is finished first, except when hurt, out of ammo or out of supplies.
- The container's `open` flag is set when it opens. An empty one shows an empty grid for the opening time only.

- [ ] **Step 1: Write the failing tests**

```js
test('each stack takes its rarity\'s time, times tool, gear and arm multipliers', ...);
test('contents are rolled once, when the container opens', ...);
test('items are identified row by row and moved at once', ...);
test('a fight interrupts a search, which then carries on with what was known', ...);
test('unknown stacks reveal only place and size', ...);
test('saving and reloading at every step of a search gives the same result', ...);
test('guards\' drops are searched the same way', ...);
test('hurt runners abandon a search; a full backpack does not cut one short', ...);
```

- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement.** Keep the existing reveal working from the new events until Task 5.
- [ ] **Step 4: Run** `npm test` and `npm run e2e`. Expected: PASS.
- [ ] **Step 5: Commit** "Open containers and identify what is in them".

### Task 4: Contents and balance

**Files:** Modify `src/data/{balance,maps,items,guards}.js`, `src/sim/world.js`, `tools/{simulate,careers,guns,report}.js`, `tests/sim/balance.test.js`.

**Targets**, all measured by `npm run simulate`:
- Every section 12 target of the run spec. Runs take 2.5 to 4 minutes at every level.
- Walking is at most 45% of a typical run, and the median run's longest stretch of only walking is at most 20 seconds.
- A typical container takes 5 to 10 seconds; searching is at most 45% of a typical run; a healthy runner without heavy gear never waits more than 3 seconds between reveals while searching.
- Containers hold 3 to 6 items, with an occasional nearly empty one.
- Money and XP per hour, by level, stay within 15% of the baseline measured at commit `2d08a82` with the same simulator.
- The backpack is a real choice: at level 4 with a medium backpack, 20 to 60% of runs end because it is full, and at least 10% of found guns are left behind.
- Every area still opens as the run spec says.

- [ ] **Step 1:** Record the baseline from `2d08a82` in the report. Add the new targets to `tools/report.js` and `balance.test.js`. Run: the new targets FAIL.
- [ ] **Step 2:** Tune contents, value and weights in the data. Do not change a target; report one that cannot be met.
- [ ] **Step 3: Run** `npm run simulate` on two seeds, `npm run test:balance`, `npm test`, `npm run e2e`. Expected: PASS.
- [ ] **Step 4: Commit** "Fill containers and rebalance".

### Task 5: The grids on the run screen

**Files:** Create `src/ui/gridView.js`, `css/grid.css`. Modify `src/ui/{runView,runPanels,lootbox,announcer,icons,silhouettes}.js`, `css/run.css`, `index.html`, `tests/e2e/*`. Delete what the old reveal and tiles leave unused.

**Interfaces (produces):** `gridView({ label }): Node` with `update({ w, h, stacks, dim })`, keyed by stack, moving elements instead of redrawing them.

**Requirements:** spec section 6, plus:
- Container left and backpack right on phones, sharing one square size of at least 26 px at 360 px wide. Space is reserved for the largest container and the worn backpack, so nothing moves during a run.
- Unknown shapes are dark with "?". The one being identified shows its progress. A known item lights up in its rarity colour, then travels to its place in the backpack or rig, or dims if left behind. Dropped items leave visibly.
- A line under the grids names the latest find with its rarity in words, and anything dropped for it.
- Tapping or focusing an item names it. The live region announces Rare and better finds and stays quiet for the rest.
- The rig shows magazines with how full they are, meds and loose rounds, and any `held` magazine.
- Effects never affect state or timing, and at high speed no backlog builds up. Reduced motion shows items in place at once.
- Run again keeps its fixed place, and the map keeps its new zoom.

- [ ] **Step 1: Write the failing browser tests**

```js
test('an opened container shows dark shapes that light up one by one', ...);
test('a known item ends up in the backpack at the place the rules gave it', ...);
test('squares are at least 26 px and nothing overlaps at 360, 375, 812x375 and 1280', ...);
test('nothing on the run screen moves while searching', ...);
test('tapping an item names it with its rarity', ...);
test('reduced motion places items at once', ...);
test('the page never shows what an unknown item is, also not in its text or attributes', ...);
```

- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement.** Take screenshots at 375×812 and 1280×800 of searching, a rare find, a full backpack and a left-behind rifle, and look at them.
- [ ] **Step 4: Run** `npm run e2e` and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** "Show containers, backpack and rig as grids".

### Task 6: Loadout grids, whole check and handover

**Files:** Modify `src/ui/{loadoutPanel,summary,storageView}.js`, `css/runner.css`, `tests/e2e/{home,loop}.test.js`, `CHANGELOG.md`, `README.md`, both specs' status lines.

- [ ] **Step 1: Write the failing browser tests**

```js
test('the loadout shows the rig and backpack as grids and refuses what does not fit', ...);
test('a version 1 save with a run on opens at home with everything found and a plain message', ...);
test('go, search, identify, extract, sell, go again', ...);
```

- [ ] **Step 2:** Implement, with the shared `gridView`. Show each item's size in Storage and Shop as "2×2".
- [ ] **Step 3:** Check every line of the spec's section 10 and record its proof in `CHANGELOG.md`, with the simulator's figures.
- [ ] **Step 4: Run** `npm test`, `npm run e2e`, `npm run test:balance`, `npm run simulate`. Expected: PASS.
- [ ] **Step 5: Commit** "Finish grid looting".
