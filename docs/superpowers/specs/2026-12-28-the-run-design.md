# Preserver 2.0, piece 1: the run

Status: approved 2026-12-28. Nothing is built yet. Guns, gear and the Armorer are being designed next and may refine §5.

Where this document and `PLAN-2.0.md` disagree, this document wins.
Items marked **(call)** were filled in by the designer, not asked for. Every number is a starting point to tune.

## 1. What this is and why

Preserver 2.0 is a mostly idle looter with extraction-shooter stakes. You prepare the runner, and the runner makes the decisions: where to walk, what to open, when to fight, how to treat wounds, what to swap and when to leave. You feel it because everything the runner carries and wears is on the line.

This first piece is the run, plus just enough home screen to support it. If the run isn't fun by itself, no later system will fix it.

### Goals
- Watching a run is interesting with no input.
- Preparing matters: gear, ammo, meds, food and water visibly change how runs go.
- Once a run starts, every decision is the runner's. The player's choices are all made at home.
- Losing hurts, but never leaves you stuck.
- Levels steadily open more of the map.

### Non-goals for this piece
Each of these gets its own design later: hideout stations (including the water collector and garden), the other two maps, the Armorer, attachments, skill trees, crafting, gadgets, the codex screen, the tutorial, cloud save and any handling of 1.0 saves.

### Removed from 2.0
Crew and supporters, knowledge, heat, noise, stealth, turning areas on and off, offline runs, and the separate battle screen.

### Anti-goals
- Runs that need constant tapping.
- Losing gear for a reason the player can't see afterwards.
- A dead end with no gear, money or health.

## 2. Approaches considered

| Approach | Trade-off |
|---|---|
| **Fresh build, rules separate from the screen (chosen)** | Slower to first playable. Rules can be tested by simulating thousands of runs, which matters when death costs gear. |
| Rework 1.0's `index.html` | Fastest start, but rules and screen are tangled and nearly all of it would change. |
| Fresh build on a game engine (Phaser) | Better for flashy action, but a large download for a game that is mostly inventory and one top-down map. |

## 3. The run

1. You pick a map and press **Go**.
2. The runner walks the areas and opens containers.
3. Guards who spot the runner start a fight on the map.
4. Loot goes into the pack. Loot and kills give XP straight away.
5. The runner heads for the exit when any of the reasons below applies.
6. On the way out, they open containers near their path and swap up.
7. At the exit, everything carried goes to storage and you see a summary.

**Reasons to head out**
- A find doesn't fit in the pack.
- Health falls below your "head out when hurt" setting (§6).
- Ammo runs low: less than one full reload left for every gun carried. **(call)**
- No food or water left and either meter is below 20. **(call)**
- Every reachable container is open. **(call)**

There is no manual extract. The keep list and the "head out when hurt" setting are standing orders: you set them at home and they lock when the run starts, so neither can be used as a hidden extract button. **(call)**

### Map: Market blocks
The same four areas as 1.0, with about 1.5 times the walking distance and container count. The whole map stays visible. **(call)**

| Area | Opens at level | Guards |
|---|---|---|
| ValuMart ruins | 1 | Single enforcers and drones |
| Shuttered gallery | 2 | Pairs of enforcers and drones |
| Ration Depot 7 | 4 | Groups of 2-3, adding hounds and riot troopers |
| Ministry of Culture vaults | 12 | Groups of 3-4, adding marksmen and medics; sometimes a Warden mech |

- Locked areas are visible and labelled "Opens at level N".
- The runner visits areas from easiest to hardest, nearest container first within an area. **(call)**
- **The runner skips an area whose guards badly outmatch their current gear and health.** The map labels it "Too dangerous with this gear". Without this, reaching level 4 would send a runner with the free pistol into the Depot, and there are no area switches to prevent it. **(call)**
- Containers and guards are placed afresh every run.
- The eight 1.0 container types stay, with their item biases, cash and gear odds. Their noise values go.
- The lootbox reveal stays and never pauses the run.

### Run screen

```
MARKET BLOCKS                       Level 5 ▓▓▓▓░░
┌──────────────────────────────────────────────┐
│  ValuMart ▪▪▫▪        Gallery ▪▫▪            │
│                 ● runner                     │
│  Depot 7 ▪▪▪  ☠      Ministry 🔒 Level 12    │
└──────────────────────────────────────────────┘
Head 35  Chest 52/85  Stomach 70
Arms 60 | 12 🩸       Legs 65 | 0 ✖
Food ██████░░░░   Water ███░░░░░░░
AK-47 22/30   Mags 2 full, 1 empty   Rounds 45
Pack 9/12   Rig 5/6   Carrying $1,840
Now: searching a locker in ValuMart
```

The "Now" line always says what the runner is doing and why ("Heading out: pack full"), since you can't steer them. **(call)**

The look carries over from 1.0: near-black, lime, pink and cyan, angled panels, Archivo Expanded. Designed for phones first.

## 4. The pack

Pack size works as in 1.0: 6 slots plus what your bag and clothes add. Similar items now stack.

| Item | Stack limit |
|---|---|
| Materials, seeds | 10 |
| Food, drinks | 5 |
| Meds | 3 **(call)** |
| Magazines | 3 of the same kind **(call)** |
| Loose rounds | 60; shotgun shells 20; .50 BMG 10 **(call)** |
| Books, tech | 3 |
| Art, artifacts | 1 |
| Any Epic or Legendary item | 1 |
| Guns, gear, cash | Use no slots |

### The rig
Ammo, magazines and meds have their own storage, completely separate from the backpack. They never take pack slots, and loot never takes rig slots. Food and drink stay in the pack.

The details below are **(call)**:
- Everyone has 6 rig slots. Better rigs from the shop or loot add more.
- A full rig never sends the runner home. Only a full pack does.
- If a useful find doesn't fit, it replaces something in the rig that isn't useful, such as rounds for a gun the runner isn't carrying. If everything in the rig is useful, the find is left behind.
- "Useful" means meds, and ammo or magazines that fit a carried gun.
- A rig is equipped gear, so dying loses it and everything in it. The basic 6 slots always remain.

### Swapping up
When a find doesn't fit:
1. Look at every slot that isn't protected.
2. Take the lowest rarity. If tied, take the slot with the lowest total value.
3. If the find is rarer, drop that whole slot and take the find. Otherwise leave the find.
4. Either way, start heading out if not already doing so.

### Protected slots
- Items on the **keep list**, by single item or whole type.
- Items that are part of your packed loadout, so an Uncommon vase never pushes out your last water bottle. **(call)**

Protection only affects swapping. Dying still loses everything. "Keep what I need for my next station" arrives with the hideout.

## 5. Fights

- A guard group notices the runner at close range. The runner stops and both sides shoot automatically on the map until one side is down.
- Fights should last roughly 3-10 seconds; the Warden can take longer. **(call)**
- 1.0's guns and enemies carry over: damage, fire rate, magazine, reload, accuracy, armor piercing, primary and sidearm.
- When every gun is empty, the runner fights with bare hands, which is weak.
- The runner targets medics first, then marksmen, then the weakest guard, as in 1.0.
- Guards can drop their 1.0 items (badges, drone cores and so on).
- Lockers and safes can hold guns with rolled rarity and manufacturer, as in 1.0. Elemental guns wait for the Armorer. **(call)**
- Guards never chase or arrive as reinforcements. Uncleared groups near the exit route can still fight.

### Ammo and magazines
Ammo is limited. Every shot uses a round you brought or found. The details below are **(call)**.

| Ammo | Guns from 1.0 |
|---|---|
| Light pistol | .22 revolver, .38 snub-nose, Block 19, C96, Micro Uzzi, MB5 |
| Heavy pistol | M1911, Desert Hawk, Tomson |
| 12 gauge | Sawed-off, Wellington 870, Sparta-12 |
| Rifle | SKS, AK-47, M4, M249 |
| Heavy rifle | Mosin, Winston 1873, Garand |
| .50 BMG | Garrett M82 |

**Magazine-fed guns:** Block 19, Micro Uzzi, MB5, M1911, Desert Hawk, Tomson, AK-47, M4, M249, Garrett M82.
- Each uses its own magazine, holding that gun's 1.0 magazine size.
- Reloading in a fight swaps in the fullest spare magazine. With no loaded spare, the runner switches guns.
- Between fights, the runner refills magazines from loose rounds. This takes time and happens after treating injuries.
- Empty magazines are kept, never thrown away.

**All other guns** load loose rounds directly, even mid-fight, and need no magazine.

- Guards drop ammo for the guns they carry and sometimes magazines. Lockers and crates can hold both, and the shop sells both.
- A bought or looted magazine-fed gun comes with one magazine. Looted ones are partly loaded.
- Found ammo and magazines always go in the rig (§4).
- Refilling your loadout at home loads every magazine at once from stored rounds.
- One quality of each ammo type for now. Special rounds and extended magazines wait for the Armorer.

## 6. Health

| Part | HP | Share of hits **(call)** | At zero |
|---|---|---|---|
| Head | 35 | 8% | Dead |
| Chest | 85 | 35% | Dead |
| Stomach | 70 | 15% | Food and water drain 3 times faster |
| Arms | 60 each | 10% each | Worse aim, slower reloading and searching |
| Legs | 65 each | 11% each | Slower walking |

Damage to a part already at zero spreads evenly across the parts that aren't. Bleeding and starvation can kill.

| Injury | Effect | Treated with |
|---|---|---|
| Lost HP | Stays until treated | Medkit: restores up to 100 HP, worst part first |
| Light bleed | Slow HP loss on that part | Bandage |
| Heavy bleed | Fast HP loss on that part | Tourniquet |
| Fracture (limbs) | Milder version of that limb's penalty | Splint |
| Part at zero | See above | Surgery kit: works again at 60% max HP until home |
| Pain (from fractures and zeroed parts) | Worse aim | Painkillers: also mask fractures, 4 minutes |

Medkits don't work on a part at zero. Each med is used up in one use. **(call)**

### Who treats
The runner does, automatically, between fights, using the meds in the rig. Each treatment takes 2-8 seconds. Order: heavy bleed, critical head or chest HP, light bleed, part at zero, fracture, other HP, pain. **(call)**

### Head out when hurt
A setting: off, or a percentage of head or chest HP (default 35%). When on, an untreated heavy bleed also triggers it. It is checked after treatment, so a wound the runner can fix doesn't end the run.

### Armor
Armor protects only what it covers. 1.0 has no helmets, so this piece adds three. Vests cover the chest; riot gear and the bomb suit also cover stomach, arms and legs. The 1.0 armor's bonus health becomes stronger protection instead. **(call)**

### Food and water
- Both run 0-100 and drain only during runs. Water drops faster: about 8 a minute against 5 for food.
- The runner eats or drinks from the pack below 40. **(call)**
- At zero, HP drains slowly from all parts.
- New drinks: water bottle, juice carton, canteen. Tea and coffee also count as drinks. ValuMart always stocks some.

## 7. Death

You lose the pack, the rig and its contents, cash found on the run, and **all equipped guns and gear**. You keep XP, your level, and everything stored at home.

- The runner returns home with every part at half HP and no injuries. **(call)**
- The death summary shows what killed you, which part failed, and any item that would have helped ("Heavy bleed, no tourniquet" or "Ran out of rifle rounds"). **(call)**
- **Free basic kit:** .22 revolver with 30 rounds, canvas tote, worn sneakers, one bandage, one water, one stale bread. Always offered when you have no gun you can load. It can't be sold or stored. **(call)**

## 8. XP and levels

| Source | XP |
|---|---|
| Container | 3; safes and caches 10 |
| Item by rarity | 2 / 5 / 12 / 30 / 80 |
| First time finding an item | 10 times its item XP |
| Kills | Drone 10, enforcer 15, hound or medic 25, riot or marksman 30, Warden 200 |
| Extracting | 20, plus 10% per streak step, up to double |
| Reading a book at home | 3 times its item XP, uses up the book |
| Studying an artifact at home | 4.5 times its item XP, uses it up |

- XP counts immediately and is never lost.
- Level N to N+1 costs about `100 × N^1.4`.
- Pace target: level 2 within two runs, level 4 in about 30 minutes, level 12 in about 5 hours.
- Levels open map areas and shop gear. There is no level cap.
- One skill point is banked per level, shown as "Skills coming later", so nobody loses out when the trees arrive. **(call)**

## 9. Home screen

- **Runner:** body diagram, food and water, equipped gear, rig and packed supplies.
- **Loadout:** save one loadout of gear, ammo, magazines and supplies, and refill it from storage in one tap.
- **Storage:** everything you own, unlimited. Sell, eat, drink, treat, read or study.
- **Standing orders:** keep list and "head out when hurt".
- **Shop:** buy ammo, magazines, meds, food, water and level-gated gear. Prices start from 1.0. Everything sells, including materials.
- **Go**, and the **Run again** toggle.

Gear whose only 1.0 stat was stealth is left out of this piece; mixed gear loses only its stealth. **(call)**

### While the game is closed
- HP refills in about 45 minutes from empty. Bleeds stop on arrival; fractures and zeroed parts heal in about 30 minutes. The right item fixes either at once. **(call)**
- Food and water don't drain, and slowly recover to 50 so a broke player can always go again. **(call)**
- **Runs never progress.** Closing mid-run pauses it, and it resumes exactly where it was. A tab in the background still counts as open. **(call)**

### Run again
While the game is open, the runner treats themselves from storage, refills the loadout and goes again after each successful run.
- They wait until overall health is at least 70%. **(call)**
- It switches off if the loadout can't be refilled, or after a death. It never re-equips replacement gear by itself.

## 10. How it's made

- Plain JavaScript modules, no framework and no build step, laid out as in `PLAN-2.0.md` §2.
- Game rules never touch the page. All tuning numbers live in one balance file.
- Randomness is seeded and saved with the run, so reloading can't change an outcome and bugs can be replayed.
- Only the part of the screen that changed gets redrawn.
- Saves use the new key `preserver.v2` with a version number. 1.0 saves are never touched.
- Work stays off `main`, so the live 1.0 site is unaffected. 1.0 is also kept on the `v1.0` branch.

## 11. Done when

**Checked by simulated runs (at least 5,000 per case)**
- Level 1, free kit: 80-90% of runs get out alive.
- Level 4, sensible shop gear and full supplies: 75-85%.
- The same level 4 runner with no meds: at least 15 points lower.
- The same runner with one magazine and no spare rounds: earns clearly less per run and heads out early.
- With a sensible loadout, ammo is the reason for heading out in 5-20% of runs.
- A typical run lasts 4-10 minutes.
- No sequence of deaths leaves a player unable to start another run.

**Checked by rules tests**
- Stacking, swapping, keep list and loadout protection.
- Ammo, magazines and meds never enter the pack; nothing else enters the rig.
- Every injury, its treatment and the treatment order.
- Rounds are never created or lost through reloading, refilling magazines, or saving and reopening.
- Each reason to head out triggers, and nothing the player does mid-run changes the outcome.
- Death removes exactly what §7 says.
- Closing and reopening mid-run gives the same result as never closing.

**Checked in a browser, phone and desktop sizes**
- Go, then with no input: loot, fight, reload and extract. Then sell, buy, equip and go again.
- Die, see why, take the free kit and go again.
- No scroll jumps or lost taps while a run updates.

**Checked by you**
- You watch a few runs and want to press Go again.

## 12. Left to the builder

Exact numbers within the targets above, helmet and drink details, map geometry, enemy placement, animation, wording, and the danger estimate behind "Too dangerous with this gear".
