# Changelog

## 2.0.0, skills and locks (2027-01-02)

The runner gets better at what they do, handles guns more like real ones, and some containers are locked. Saves carry over, also in the middle of a run: skills start at 0, and nothing in that run is locked.

### Skills and weapon masteries

- **A Skills tab** with four skills and seven weapon masteries, 20 levels each. They grow with use, are kept on death, and a level counts at once. The run summary lists the levels gained.
- **Skills at level 20:** Loot speed searches 25% faster, Mag loading loads 40% faster, Strength takes away 30% of the walking slowdown from gear, and Endurance walks 10% faster and uses 15% less food and water.
- **Masteries at level 20,** for one type of gun: 20% faster reloads, 5 points better aim, half the recoil.
- **Pace:** the first level takes 1 to 3 runs, level 10 about 8 to 11 hours of open play, level 20 about 41 to 55.
- **They help a little, not a lot.** With everything at level 20, a level 4 runner survives 1 to 2 points more often than with nothing.

### Guns

- **Magazines are loaded round by round,** on runs between fights and at home while resting, also while the game is closed. Go works before it is done. Two spare magazines for each gun and the ones in them take about a seventh of the time it takes to heal from a run.
- **Running dry costs time:** an empty gun reloads 25% slower, so the runner changes magazines between fights, and draws the sidearm when that ends the fight sooner.
- **Recoil:** fast guns lose some aim in a long burst.
- **The machine pistol and assault rifle are stronger,** as neither was ever the best choice. The machine pistol does 14 damage instead of 12, and the assault rifle ignores 38% of armor instead of 25%.

### Locks and tools

- **About 1 in 5** crates, lockers, registers, file cabinets, safes and display cases has a padlock. Without the right tool the runner walks past.
- **Tools open locks** and no longer speed up searching. The pry bar opens crates and lockers, lockpicks open registers and file cabinets, the cutter opens safes and display cases.
- **A lock is always worth it:** at least one find that is Uncommon or better on top of the usual, three in the Depot. A better tool often finds a Rare thing more: 22% of the time with an Uncommon tool, 60% with a Rare one, 97% with an Epic one.
- **What a tool is worth:** the right one brings 12 to 13% more money a run at level 4 and 13 to 14% more at level 12.

### Other changes

- **Looting is quicker again.** In simulated careers each thing takes 1.12 seconds on average, where it was 1.16 before this step. Without a tool it is 1.07 instead of 1.19. With one it is 1.16 instead of 1.12, as tools no longer speed up searching and rarer things take longer.
- **Enforcers and riot troopers cause 40% fewer bleeds,** hounds and shield contractors somewhat fewer. The new gun rules had made runs without meds deadlier. Now 70% get out again, where it was 72% before this step and 66% in between.
- **The Ministry vaults** have guards in threes, and less scrap among the loot.
- **The Depot** has fewer Rare and rarer things lying about, as its locked containers now hold several sure finds. ValuMart has slightly more Rares: 10% of careers reach level 4 without one.
- **Run again** still turns back a little more often than before this step: a level 4 runner sent out at 70% health turns back as worn in 60% of runs, where it was 56%. The new gun rules had made it 67%, so a hurt runner who used up their medkits now takes on a little more danger.

### Balance targets that are missed

There are 172 targets. 26 are missed and 2 more are too close to call. The balance tests list them, and fail if one of them moves. Measured with 5,000 runs of each set runner and 600 careers, and checked with as many others. Figures for levels 11 to 16 vary most.

| Target | Wanted | Measured |
|---|---|---|
| Level 4 runner with shop gear gets out alive | 75 to 85% | 93.3% |
| Run length, free kit | 2.5 to 4 min | 1.66 min |
| Run length, level 4 runner with shop gear | 2.5 to 4 min | 2.32 min |
| Run length, levels 1-3 and 4-6 | 2.5 to 4 min | 2.19 and 2.30 min |
| Level 4 reached | 20 to 40 min | 18.2 min |
| Runs that open something in the Depot, levels 7-10 | at least 25% | 17.4% |
| Runs ended by a full medium backpack | 20 to 60% | 2.7% |
| Found guns left behind, medium backpack | at least 10% | 1.6% |
| Money per hour of running, levels 11-12 | within 15% of before | 47% more |
| XP per hour of running, levels 7-10, 11-12 and 13-16 | within 15% of before | just over 15%, 30% and 16% more |
| Rare or better finds per hour of running, levels 4-6, 7-10 and 11-12 | within 25% of before | 40%, 51% and 79% more |
| Guns found per hour of running, levels 7-10 | within 25% of before | 26% fewer, 21% with the other careers |
| Money and XP per open hour, levels 11-12 | within 15% of before | 30% and 15.5% more |
| Seconds for each thing found, with a tool | no more than before, 1.12 | 1.16 |
| Run again turned back as worn | no more than before, 56% | 60% |
| Money a run without a tool, level 12, against before locks | within 10% | 13% less |
| What a Rare tool adds to a Common one, level 12 | at least 3% | 2.3% |
| Guns that are the best choice somewhere | all 16 | 15, never the SMG |
| First level of Strength, and of Assault rifles | in 1 to 2 runs | 3 runs |

**Too close to call:** at levels 13-16, 25.8% of runs open something in the Ministry vaults, where at least 25% is wanted. XP per open hour at levels 4-6 is 15.0% lower, against a limit of 15%. Within its limit on both sets, but not by much: without a tool a run at level 4 brings 9% less than before locks, where at most 10% is wanted.

**Met now,** and missed before the tuning: run length with the medium backpack, runs ended by low ammo, and being shot as the main cause of death.

**Why the SMG is never the best choice:** strong enough for that, one with mastery at level 20 would beat an assault rifle without any, and a mastered gun may not beat one two steps up.

**Why levels 11-12 earn more:** mostly the sure finds in locked containers and the extra Rare from better tools. After that, enforcers and riot troopers cause fewer bleeds, so runners get into the Ministry vaults more often, where one run is worth several elsewhere. At levels 11-12 an hour of running brings 47% more money, 30% more XP and 79% more Rare finds than before, and 59%, 35% and 92% with the other runs. Setting all of this step's tuning back still left money 16 to 29% up. To limit it, the Depot's other Rare and rarer loot was cut by a fifth. Before that cut it was 73%, 40% and 118%.

## 2.0.0, grid looting (2026-12-29)

After playing step 1 you said looting was too slow. Containers now open as grids whose items are identified one by one, the backpack and rig are grids too, and runs are shorter on a smaller map. Healing, the run screen and the way out changed along the way. Saves carry over. A run in progress when the update arrives ends safely, with everything found brought home.

### Looting

- **Containers hold several things.** Opening one shows 3 to 6 dark shapes of their real sizes. The runner identifies them one at a time, and each lights up with its name and goes in the backpack or rig, or stays behind. Rarer things take longer. What guards drop is searched the same way.
- **Size matters.** Everything takes from one square to 5×2, and things can be turned. The runner rearranges by themselves, and drops less rare things from the backpack for a rarer find. Found guns and gear take space as well.
- **Backpacks** are 4×4, 5×5 and 6×6, and **rigs** 4×3, 4×4 and 4×5. Without one it is 4×2.
- **The backpack is full** when no 1×2 is left. One thing that doesn't fit no longer sends the runner home.
- **The loadout** at home shows the same grids and says what won't fit. Storage and Shop show sizes, such as 2×2.
- **Shorter runs on a smaller map:** 2 to 3 minutes on average instead of 5 to 8, and a bit under 2 with the free kit or with shop gear at level 4. A run pays less, and an hour about the same.
- **Walking is 40% faster,** which takes it from 29 to 46% of a run down to 24 to 38%.
- **The first Rare comes early:** in your third run at the median. ValuMart and the gallery hold more of them. About 1 in 10 careers reaches level 4 without one, where it was half.

### The run screen

- **Split in two.** The map is on the left and the rest on the right. On a phone held upright the map is on top, with the backpack and rig below.
- **The whole room is in view** at all times, also in a fight. Large screens show the whole map.
- **A container opens on the map,** in a window beside it, and finds fly from there to the backpack.
- **Worn gear** is on the run screen, with stats when you tap a piece. On phones, health and loaded rounds stay in view at the top.

### Guards and the way out

- **Guards walk about** near their posts instead of standing still.
- **On the way out the runner avoids fights.** They go round guards where they can, open only containers that guards don't come near, and drop a search if guards get close. After 90 seconds they walk straight out. Out of 100 runners who head out, fewer than 1 gets into a fight on the way, where there were 18 to 57 fights.

- **They know when to stop.** A runner who is hurt and has used up the medkits they packed leaves an area whose guards are too much for them now: "Heading out: hurt and out of medkits". They don't choose such an area either, and the map then says "Too dangerous while hurt". This doesn't apply to runners who packed no medkit, or with "head out when hurt" off.

### At home

- **Healing takes about 10 minutes** from empty, not 45. Fractures and parts that gave out mend in about 7 minutes, not 30. Each body part shows how much it heals per second.
- **Meds are used by themselves** at home, but not those the saved loadout packs. A painkiller is taken just before setting out. The game says what was used and how many.
- **Heal all** uses every med that helps, also those for the loadout. **Eat and drink** fills both meters without waste, and leaves what is on the keep list.
- **Run again** eats and drinks first, and rests when there is nothing for hunger or thirst.
- **Gear tiles** show each piece's main stats at a glance.

### Balance targets that are missed

This is how it stood at that step. There were 118 targets, and 16 of them were not met. The figures of today are under skills and locks, above.

| Target | Wanted | Measured |
|---|---|---|
| Level 4 runner with shop gear gets out alive | 75 to 85% | 93.4% |
| Their runs ended by low ammo | 5 to 20% | 2.9% |
| What kills them most | being shot | bleeding: 39.8% are shot |
| Run length, free kit | 2.5 to 4 min | 1.69 min |
| Run length, level 4 runner with shop gear | 2.5 to 4 min | 1.87 min |
| Run length, the same with a medium backpack | 2.5 to 4 min | 2.17 min |
| Run length, levels 1-3 | 2.5 to 4 min | 2.31 min |
| Run length, levels 4-6 | 2.5 to 4 min | 2.26 min |
| Level 4 reached | 20 to 40 min | 18.2 min |
| Runs that open something in the Depot, levels 7-10 | at least 25% | 14.1% |
| Runs ended by a full medium backpack | 20 to 60% | 4.9% |
| Found guns left behind, medium backpack | at least 10% | 2.3% |
| Survival lost with a medium backpack against a small one | at most 5 points | 6.1 points |
| Guns per hour of running, levels 7-10 | within 25% of before | 31.7% fewer |
| XP per open hour, levels 4-6 | within 15% of before | 16.3% lower |
| Guns that are the best choice somewhere | all 16 | 14, not the SMG and the machine pistol |

**Too close to call:** money per hour of running at levels 11-12 is 13.1% higher than before, and XP per hour of running at levels 13-16 is 14.5% higher, against a limit of 15%. On other seeds they were over. Rare and better finds per hour of running at levels 4-6 are 19.6% more frequent, against a limit of 25%, but about 26% on average over 16 other seeds, 10 of them over the limit. You asked for more of them, so that stays.

**The medium backpack is much less of a risk.** Before this rule the runner judged an area only when choosing it. The medium backpack kept them out for more fights, and by the fifth the medkits were used up: 64.5% got out against 85.4% with the small one, and a run brought 7% less. Now it is 87.3% against 93.4%, and a run brings 9% more. That is still 6.1 points below the small one, where at most 5 are wanted. The new rule makes runs with good gear safer than the target of 75 to 85%. Whether to change that target is up to you, with skills and locks.

### How it was checked

These are the lines of section 10, "Done when", of [the design](docs/superpowers/specs/2026-12-28-grid-looting-design.md). The figures are from `npm run simulate` on this version: 5,000 runs each of three set runners, and careers from three seeds.

| Done when | Proof |
|---|---|
| A typical container takes 5 to 10 seconds | 5.5 to 5.9 s, the median for each set runner and level band |
| Never longer than 3 seconds without a reveal for a healthy runner while searching | At most 2.5 s, which is one Legendary being identified. The container opening counts as a reveal, as its shapes appear. Hurt arms or a heavy helmet can make it longer: up to 3.8 s in 5,250 other runs |
| Searching is at most 45% of a typical run, and walking 46% | Searching 26.9 to 36.4%, walking 24.4 to 37.9% |
| Nothing overlaps, sticks out, or is lost or doubled when moved, in thousands of runs | 5,250 runs with five kinds of loadout, checked at each of 7.3 million steps by separate code: no fault. In the tests, `run.test.js`: `100 whole runs: bags are valid at every step and rounds, items and equipment are conserved` |
| No find is left behind if it could fit after rearranging | `grid.test.js`: `random packing: always valid, and never refuses what an exhaustive search can fit`. In the same 5,250 runs, none of the 1,349 finds that a backpack left behind could have fitted, by a separate exhaustive search |
| Nothing as rare as the find, or rarer, is dropped for it | `pack.test.js`: `nothing as rare as the find is ever dropped, and protected stacks never are` and `every swap is the best there is, checked against all of them`. No exception in 1,424 swaps in those runs. **This holds for the backpack.** The rig goes by use, as section 5 says: a useful find can replace rounds for a gun the runner doesn't carry, whatever their rarity. That happened 135 times, 80 of them with something as rare or rarer |
| Closing and reopening mid-search gives the same result | `search.test.js`: `saving and reloading at every step of a search gives the same result`. `clock.test.js`: `closing and reopening mid-run gives the same result as never closing` |
| Squares are readable and nothing jumps at 360, 375 and 1280 px | `grid.test.js` (browser): `squares are at least 26 px and nothing overlaps at 360, 375, 812x375 and 1280`, `nothing on the run screen moves while searching`, `the grids stay where they are when the longest fight begins`. `window.test.js`: `the window stays put, closes soon after the last item, and nothing else moves` |

**Checked by you**

- [ ] You say looting is no longer too slow. **Open.**

**The whole suites:** `npm test` 522 pass. `npm run test:balance` 100 pass and 19 are still to do: the 16 misses and the three too close to call. `npm run e2e` 468 pass.

## 2.0.0, step 1: the run (2026-12-28)

This is how step 1 was when it was finished. The figures and some of the rules and test names have changed since, see above.

Preserver starts over. 2.0 is a new game built from scratch, and this first step is the run itself, with enough of a home to keep you going. It is on a branch: the live site still runs 1.0, and 1.0 saves are not touched.

### What the game is now

- **You prepare, the runner does the rest.** Pick guns, gear, ammo, meds, food and water, then press Go. The runner walks, searches, fights, reloads, treats wounds, eats and decides when to leave. There is nothing to press during a run that changes it.
- **Everything they carry is at stake.** If they get out, you keep it all. If they die, you lose the backpack, the rig and everything they wore. You keep your XP, your level and what is stored at home.
- **You always see why.** The Now line says what the runner is doing and why. The summary says why they left, or what killed them and what would have helped.
- **You are never stuck.** With no gun you can load, or none you can afford to fill, you get a free kit: a pistol, ammo, a small backpack, boots, a bandage, water and bread. The guns you wore go to storage.
- **One map, four areas.** ValuMart ruins from the start, the Shuttered gallery at level 2, Ration Depot 7 at level 4 and the Ministry vaults at level 12. The runner takes the hardest area they can handle first and stays out of areas that are too dangerous for them.
- **16 guns and 18 pieces of gear,** from Common to Epic, with perks on Rare and Epic ones. Ammo is real: magazines, loose rounds, shells and charge cells all run out.
- **Seven body parts,** with bleeds, fractures and pain, each with its own cure.
- **At home** you can sell, buy, eat, heal, read and study. You can save a loadout, set what the runner must keep and when they head out hurt, and switch on Run again to send them out over and over while the game is open.
- **Closing the game pauses a run** exactly where it was. At home, health and charge cells recover while you are away.

Not here yet: crates, blueprints, Legendary and Mythic guns and gear, attachments, keys, bosses, the hideout and cloud saves.

### Fixed in the last check

- The Run again button moved up and down during a run when the runner was hurt, found something or headed out, so a tap could miss it. On phones it is now in a bar of its own above the tabs, and on wide screens at the top of the right column, where nothing that changes during a run can move it. The line above the map also stays on one line, so the map no longer shifts.
- A runner who found every open area too dangerous came home saying "nothing left to open". The Now line and the summary now give the real reason, and Go warns when that is certain from the start.
- Your own rounds in a free pistol that was refilled during a run disappeared with it. They now go back to storage.
- A save with a damaged run or body could load and break the game later. It is now kept aside and a new game starts, like any other save that cannot be read.
- An area whose level you reached by reading at home during a run said "Unlocked", though the runner only goes there from the next run on. It now says so.
- Area names on the map are drawn over guards and containers, not under them.
- A runner sent out too hurt, or with too few rounds, no food or no water, turned straight back with nothing, and the game hardly said so. A line beside Go now says it before you press, with what fixes it. Go still works.
- Lost health is now listed on the Runner tab with a button that buys or uses a medkit, whenever the runner is too hurt to go or well down. Food and drink are there too when they are what is missing.
- The free kit is now also offered when none of your guns could be filled with all you own and can pay for. Taking it puts the guns you wear in storage with their rounds.
- When Run again uses up a medkit from the loadout and then switches off for want of it, it says the medkit was used for healing.
- Items, guns and gear that this version does not know are dropped when a save is loaded, instead of breaking the screens. Everything else in the save is kept.
- The map's name is shown in full during a run however much cash is found: from $100,000 it is shortened, as in $123k.
- On wide screens the Run again button no longer moves when the text beside it wraps, and the header keeps clear of a notch at the top.
- Filter chips in Storage scroll into view when you reach them with the keyboard.

### How it was checked

These are the lines of section 12, "Done when", of [the design](docs/superpowers/specs/2026-12-28-the-run-design.md). Everything passes except the last line, which is open because it is yours.

**Simulated runs**

| Done when | Measured |
|---|---|
| Level 1, free kit: 80 to 90% get out alive | 85.8% of 5,000 runs |
| Level 4, shop gear and full supplies: 75 to 85% | 79.5% of 5,000 runs |
| The same runner with no meds: at least 15 points lower | 54.1%, which is 25.4 points lower |
| One magazine and no spare rounds: earns clearly less and heads out early | $57 a run instead of $504, over after 1.1 minutes instead of 6.0. 94.7% leave because of ammo. Same guns and gear, with only the magazine in each gun |
| Ammo is the reason to leave in 5 to 20% of runs | 12.9% |
| Every gun is the best choice somewhere realistic, counting ammo cost | All 16, over 5,000 fights per gun and situation, counting only areas open at that level. Narrowest: the SMG and the assault rifle win in 1 case each, the machine pistol in 2 |
| A typical run lasts 4 to 10 minutes | 4.8 minutes with the free kit, 6.0 at level 4, 5.4 to 7.6 on average at every level of a career |
| No sequence of deaths leaves a player unable to start again | 200 careers with 15,121 runs, about one in eight ending in death: none got stuck. Also `random careers never create or lose magazines or rounds, go negative, or reach a dead end` and `no dead ends: after any death a player with nothing can take the kit and go` |

**Rules tests** (`npm test`, in `tests/sim/`)

| Done when | Test |
|---|---|
| Stacking, swapping, keep list and loadout protection | `pack.test.js`: `stacks up to the limit, then opens a new slot`, `rarer find replaces the whole lowest slot`, `keep list by id, by type, and loadout food are never dropped`, `the loadout protects only food and drink` |
| Ammo, magazines and meds never enter the backpack; nothing else enters the rig | `run.test.js`: `ammo, magazines and meds never enter the pack; nothing else enters the rig`, checked at every step of 100 runs |
| Rounds are never created or lost | `rig.test.js`: `rounds are conserved`. `homeProperty.test.js`: `random careers never create or lose magazines or rounds...`. For saving: `run.test.js`: `saving and reloading every 50 ticks gives the same result as never saving` |
| Every injury, its treatment and the order | `body.test.js`: `each injury is fixed only by its own med`, `treatment order`, `penalties for zeroed and broken limbs, and pain` |
| Each reason to head out triggers | `run.test.js`: `each reason to leave triggers: pack, hurt, ammo, supplies, clear` |
| Nothing the player does mid-run changes the outcome | `homeProperty.test.js`: `nothing the player does during a run changes how it goes or what it brings home`. 24 runs are played twice, once with constant buying, selling, reading and switching of Run again, and compared at every step. What is in storage afterwards is compared too |
| Death removes exactly what section 8 says | `run.test.js`: `death removes the pack, rig, found cash and coins and all equipped items, and nothing else`, `death leaves every part at half HP with no injuries and resets the streak` |
| Closing and reopening gives the same result as never closing | `clock.test.js`: `closing and reopening mid-run gives the same result as never closing` |

**Browser tests** (`npm run e2e`, in `tests/e2e/`, each at 375 and 1280 pixels wide)

| Done when | Test |
|---|---|
| Go, then with no input loot, fight, reload and extract. Then sell, buy, equip and go again | `loop.test.js`: `go, loot, extract, sell, buy, equip, go again`, from a new game |
| Die, see why, take the free kit and go again | `loop.test.js`: `die, read why, take the kit, go again`, from a new game |
| No scroll jumps or lost taps while a run updates | `run.test.js`: `nothing jumps while a run updates, on any tab`, `no tap is lost while a run updates`, `nothing on the run screen can move run again or lose a tap on it`, which puts the longest content on the screen during a press, at 320, 360, 375 and 1280 pixels wide and on a phone held sideways |

**Checked by you**

- [ ] You watch a few runs and want to press Go again. **Open.**

The simulator's final figures, from `npm run simulate`. "Kit" is the free kit at level 1 and "mid" the level 4 runner:

```
5000 runs of each scenario, 200 careers, 5000 fights per gun and situation, seed 1

Target                                Wanted                Measured
kit survival                          80.0% to 90.0%        85.8%        pass
mid survival                          75.0% to 85.0%        79.5%        pass
mid survival lost without meds        at least 15 points    25.4 points  pass
value with one magazine               under $378            $57          pass
minutes with one magazine             under 6.0 min         1.1 min      pass
mid runs ended by low ammo            5.0% to 20.0%         12.9%        pass
kit run length                        4.0 min to 10.0 min   4.8 min      pass
mid run length                        4.0 min to 10.0 min   6.0 min      pass
level 2, median career                within 2 runs         1 runs       pass
level 4, median career                20.0 min to 40.0 min  23.5 min     pass
level 12, median career               4.00 h to 6.00 h      5.51 h       pass
career run length, levels 1-3         4.0 min to 10.0 min   5.4 min      pass
career run length, levels 4-6         4.0 min to 10.0 min   6.7 min      pass
career run length, levels 7-10        4.0 min to 10.0 min   7.3 min      pass
career run length, levels 11-12       4.0 min to 10.0 min   7.6 min      pass
career run length, levels 13-16       4.0 min to 10.0 min   7.1 min      pass
Depot opened, levels 7-10             at least 25%          32.7%        pass
Ministry opened, levels 13-16         at least 25%          30.0%        pass
guns that are the cheapest somewhere  all 16                16           pass

Scenario   Survival  Mean     Median   Fight  Kills  XP   Value  Coins
kit        85.8%     4.8 min  4.7 min  4.5 s  4.8    239  $222   0.00
mid        79.5%     6.0 min  6.0 min  5.5 s  9.9    764  $504   0.55
midNoMeds  54.1%     3.6 min  3.6 min  5.4 s  7.0    503  $226   0.25
midOneMag  89.0%     1.1 min  0.9 min  7.0 s  2.5    134  $57    0.14
```
