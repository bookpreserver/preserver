# Inner Rooms Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every area gets a sealed inner room that the runner can open by finding its pieces in the same run, with harder guards and better loot, and the Ministry gets a second, deeper one.

**Architecture:** Rooms, pieces and their doors are data on the map's areas. A new pure module, `src/sim/rooms.js`, answers what is still missing, whether the runner would go in, and why not. `run.js` asks it when deciding where to walk. Room containers and guards use the same searching and fighting as everything else.

**Tech Stack:** Plain JavaScript ES modules, `node --test`, preinstalled Playwright.

**Spec:** `docs/superpowers/specs/2026-12-29-inner-rooms-design.md`. It overrides `2026-12-28-the-run-design.md` and `2026-12-28-grid-looting-design.md` where they differ.

**Starts after** skills and locks is finished and reviewed. That step brings save version 3.

## Global Constraints

- No framework, build step, npm dependency or request to other sites.
- `src/sim/`, `src/data/` and `src/state/` never reference `window`, `document`, `localStorage`, `Date.now()` or `Math.random()`. Randomness comes from the seeded generator in the state.
- Tuning numbers live in `src/data/`. Views hold no rules or tuning numbers and never replace their HTML on a timer.
- The save key stays `preserver.v2`. Saves of every earlier version must load with all progress. Never touch `contraband.v1`.
- The player never has to act during a run, and nothing they do then changes its outcome.
- Nothing is created or lost by moving, packing or reloading. Pieces take no space in the backpack or rig and never come home.
- Player text is plain and short. No gore. Rarity is never shown by colour alone.
- Without a room, runs take 2.5 to 4 minutes, and walking stays at most 46% of a typical run.
- `npm test`, `npm run e2e` and `npm run test:balance` pass at the end of every task, except where a task says otherwise.

## Review Focus

- The last piece turns up while the runner is already leaving because the backpack is full: they turn back, go in, and then really leave.
- The runner is hurt, short of ammo or out of water at the open door: they stay out or come out, and the reason is on screen.
- Every piece of a room lies in containers the runner has passed or guards they avoided: they still go home and never circle.
- The Archive key is identified with a full backpack: it is kept, and the runner goes on.
- A save from the version before this one, made in the middle of a run: the run carries on, without rooms.

---

### Task 1: Rooms and pieces on the map

**Files:** Modify `src/data/{maps,items,shapes,balance,guards}.js`, `src/sim/world.js`. Create `src/sim/rooms.js`. Test: `tests/sim/{data,world}.test.js`, create `tests/sim/rooms.test.js`.

**Interfaces (produces):**
- Map areas gain `rooms: [{ id, name, rect, door: [x, y], piece, need, spare: [min, max], containers, guards, loot, from }]`. `from` is `'area'`, or the id of the room its pieces lie in. Ids: `office`, `collection`, `armory`, `evidence`, `archive`.
- Items of type `piece`: `halfcard` "Manager's keycard half", `artcard` "Collection keycard half", `fuse` "Armory fuse", `seal` "Evidence seal", `akey` "Archive key". 1×1, Rare, no value. Never sold, bought, stored, packed or listed in the keep list.
- `buildWorld` adds `rooms: [{ id, area, open: false }]`, and room containers and groups with `room: id`. Containers and groups that hide a piece carry `pieces: n`.
- `rooms.js`: `roomData(run, id)`, `missing(run, id): number`.

| Room | Need | Spare | Pieces from |
|---|---|---|---|
| Manager's office | 2 | 1-2 | ValuMart |
| Private collection | 2 | 1-2 | Gallery |
| Armory | 3 | 1-2 | Depot 7 |
| Evidence room | 3 | 1-2 | Ministry |
| Black archive | 1 | 0 | Evidence room, in a container or on a guard |

- [ ] **Step 1: Write the failing tests**

```js
test('every area has its rooms, inside the area, with doors that can be reached', ...);
test('need + spare pieces are hidden in the area, never in a room, except the Archive key', ...); // 2,000 worlds
test('a room has 2 to 4 containers and one group, harder than any group outside in its area', ...);
test('pieces never appear in the shop, storage, keep list or loadout', ...);
test('without rooms the layout of containers and guards is as before', ...);
```

- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement.** The Warden mech is guard kind `warden`: one alone in the Black archive, 200 XP, ghost coins certain. It uses the existing attack and armor rules, with a slow heavy shot. Look at 1.0's Warden mech (`git show v1.0`) for its look and name.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** "Add inner rooms and their pieces to the map".

### Task 2: Gathering, going in, and saves

**Files:** Modify `src/sim/{run,rooms,nowText,watch,finish,home}.js`, `src/state/{state,save,checks}.js`, `src/data/balance.js`. Test: `tests/sim/{rooms,run,save,turnBack,homeProperty}.test.js`, `tests/sim/fixtures/`.

**Interfaces (produces):**
- `state.orders.deeper: 'always' | 'healthy' | 'never'`, default `'healthy'`; `setDeeper(state, value)` in `home.js`.
- `run.pieces: { [roomId]: count }`, `run.room: roomId | null` (where the runner is).
- `rooms.js`: `verdict(state, id): 'go' | 'missing' | 'hurt' | 'ammo' | 'danger' | 'never' | 'done'`.
- Events: `{ type: 'piece', room, have, need }`, `{ type: 'door', room }`, `{ type: 'skippedRoom', room, why }`, each at most once per piece, door or change of reason.
- `watch.js`: `roomsView(state): [{ id, name, area, have, need, piece, status: 'closed' | 'ready' | 'open' | 'cleared' | 'skipped', why }]`.
- The summary gets `rooms: [{ id, finds }]`.
- `DEEPER = { health: 0.5 }` in `B`: the share of all health that counts as healthy.

**Rules (spec section 5):**
- A piece is identified like any item, goes to `run.pieces` and always fits. With "Never", pieces are left where they are.
- While holding a piece for a room that isn't open, the runner finishes that area before going to another.
- With every piece in hand, treating and reloading come first, then `verdict`. "When healthy" needs no open wound, `DEEPER.health`, not being worn (`isWorn` in `run.js`: hurt, with every packed medkit used up), a full reload for every gun and a danger inside below the usual limit. "Always" only needs not being hurt by the "head out when hurt" setting.
- The door comes before a full backpack. Someone leaving because of `pack`, `supplies` or `clear` turns back when the last piece turns up; someone leaving because of `hurt`, `worn` or `ammo` doesn't. Inside, the full backpack does not end the search. After the last room, `leaving` is `'pack'` if the backpack is full, or the original reason; otherwise the runner heads out with the new reason `'room'`, "Heading out: cleared the Armory".
- Being hurt inside ends it at once, as anywhere else.
- Guards inside never notice anyone outside, and room containers and groups don't count for choosing areas, for danger or for containers on the way out.
- After the Evidence room, the same rules decide about the Black archive.
- Saves: skills and locks bring version 3, and this builds on it. If version 3 hasn't been released by then, `orders.deeper` becomes part of it; only if it has does this get version 4. Older saves get `orders.deeper`, and a run in progress carries on without rooms. Make the fixtures with the code this plan starts from.

- [ ] **Step 1: Write the failing tests**

```js
test('a piece goes to its room\'s count, takes no space and is gone when the run ends', ...);
test('with a piece in hand the runner finishes the area first', ...);
test('the door opens with the last piece, also with a full backpack', ...);
test('found on the way out, the last piece turns the runner back unless hurt, worn or low on ammo', ...);
test('each setting goes in, or stays out, for the stated reason', ...); // table: 3 settings x 5 conditions
test('hurt inside: the runner leaves at once', ...);
test('the Evidence room leads to the Black archive, by the same rules', ...);
test('no run gets stuck or circles, in 3,000 varied runs', ...);
test('saving and reloading at every step gives the same result', ...);
test('saves of every earlier version load, and a run from before rooms carries on without them', ...);
```

- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement.** Balance targets may fail until Task 3; say which.
- [ ] **Step 4: Run** `npm test` and `npm run e2e`. Expected: PASS.
- [ ] **Step 5: Commit** "Gather pieces and go into inner rooms".

### Task 3: Loot and balance

**Files:** Modify `src/data/{maps,balance,guards}.js`, `tools/{simulate,careers,report,baseline}.js`, `tests/sim/balance.test.js`.

**Targets**, measured by `npm run simulate`:
- Every target the grid looting plan ended with, for runs without a room. Record that baseline at this plan's first commit.
- A runner suited to an area, on "When healthy", opens its room in 25 to 45% of runs that go there.
- Runs with one room have a median of at most 5 minutes; with the Black archive, at most 6.
- 75 to 90% of those who enter a room on "When healthy" get out alive; 60 to 80% for the Black archive at levels 13 to 16.
- "When healthy" earns more value per hour than "Never" at every career level, lost equipment included. "Always" earns more per room opened and dies more often.
- Every room's containers hold at least one find better than its area's typical best, and none of the rooms is worth less than skipping it.
- Money and XP per hour, by level, stay within 15% of the baseline. Outside containers may give less to make room.

- [ ] **Step 1:** Add the targets to the report and the balance test. Run: the new ones FAIL.
- [ ] **Step 2:** Tune room loot, guards, spare pieces, then outside loot. Don't change a target; report one that can't be met.
- [ ] **Step 3: Run** `npm run simulate` on two seeds and one never tuned on, `npm run test:balance`, `npm test`. Expected: PASS.
- [ ] **Step 4: Commit** "Balance the inner rooms".

### Task 4: On screen

**Files:** Create `src/ui/roomLine.js`. Modify `src/ui/{mapCanvas,mapFx,mapLabels,mapSprites,runView,ordersPanel,summary,announcer,icons,silhouettes}.js`, `css/{run,runner,summary}.css`, `CHANGELOG.md`, `README.md`. Test: create `tests/e2e/rooms.test.js`.

**Requirements:** spec section 6, plus:
- Rooms are drawn inside their area as walls with a closed door from the start, and named without overlapping other labels.
- The progress line ("Armory: 2 of 3 fuses") keeps its space from the start of the run. It also gives the reason a ready door is skipped.
- Inside a room, it is lit and the rest is dimmed. The Warden mech looks bigger and different from other guards.
- "Go deeper" sits with the other orders at home: Always, When healthy, Never, each with one plain line on what it does.
- Reduced motion: no flashes or movement, the same information.

- [ ] **Step 1: Write the failing browser tests**

```js
test('rooms show as closed doors, and open on the map when the runner opens them', ...);
test('the progress line counts pieces and never moves the page', ...); // 360, 375, 812x375, 1280
test('a skipped door says why', ...);
test('"Go deeper" is saved, works by keyboard and is locked during a run', ...);
test('the summary lists the doors opened and what came out', ...);
test('a full run: gather, open, fight, loot, get out', ...);
```

- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement.** Take screenshots at 375×812 and 1280×800 of a closed door with pieces missing, a room being fought in, the Black archive and the summary, and look at them.
- [ ] **Step 4:** Check every line of the spec's section 9 and record its proof in `CHANGELOG.md`.
- [ ] **Step 5: Run** `npm test`, `npm run e2e`, `npm run test:balance`. Expected: PASS.
- [ ] **Step 6: Commit** "Show the inner rooms".
