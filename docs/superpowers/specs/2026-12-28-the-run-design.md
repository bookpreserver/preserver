# Preserver 2.0, step 1: the run

Status: approved and built 2026-12-28. How section 12 was checked is in `CHANGELOG.md`.

Steps: **1. The run (this document)** → [2. The chase](2026-12-28-the-chase-design.md) → [3. The map opens up](2026-12-28-the-map-opens-up-design.md)

Where these documents and `PLAN-2.0.md` disagree, these documents win.
Items marked **(call)** were filled in by the designer, not asked for. Every number is a starting point to tune.

## 1. What this is and why

Preserver 2.0 is a mostly idle looter with extraction-shooter stakes. You prepare the runner, and the runner makes every decision once the run starts: where to walk, what to open, how to fight, how to treat wounds, what to swap and when to leave. It matters because everything the runner carries and wears is on the line.

Step 1 is the run, plus just enough home screen to support it. Fights and death get balanced here, because crates, blueprints and keys all depend on them.

### Goals
- Watching a run is interesting with no input.
- Preparing matters: gear, ammo, meds, food and water visibly change how runs go.
- Losing hurts, but never leaves you stuck.
- Levels steadily open more of the map.

### Not in this step
- **Step 2:** crates, blueprints, Legendary and Mythic guns and gear, attachments.
- **Step 3:** keys, special rooms, bosses, clashes between the two sides.
- **Later, each with its own design:** hideout stations, the other two maps, skill trees, crafting, gadgets, the codex screen, the tutorial, cloud save, any handling of 1.0 saves.

### Removed from 2.0
Crew and supporters, knowledge, heat, noise, stealth, turning areas on and off, offline runs, manual extract, elemental guns, real-world guns, scrap guns, and the separate battle screen.

### Anti-goals
- Runs that need tapping.
- Losing gear for a reason the player can't see afterwards.
- A dead end with no gear, money or health.

## 2. Approaches considered

**How to build it**

| Approach | Trade-off |
|---|---|
| **Fresh build, rules separate from the screen (chosen)** | Slower to first playable. Rules can be tested by simulating thousands of runs, which matters when death costs gear. |
| Rework 1.0's `index.html` | Fastest start, but rules and screen are tangled and nearly all of it would change. |
| Fresh build on a game engine (Phaser) | Better for flashy action, but a large download for a game that is mostly inventory and one top-down map. |

**In what order**

| Order | Trade-off |
|---|---|
| **Run, chase, map (chosen)** | Death is balanced first; crates then give a way to replace losses. |
| Run, map, chase | More variety sooner, but special rooms are dull without Legendaries and blueprints in them. |
| Everything at once | Longest wait, and hard to tell which part is wrong if it feels off. |

## 3. The run

1. You pick a map and press **Go**.
2. The runner walks the areas and opens containers.
3. Guards who spot the runner start a fight on the map.
4. Loot goes into the backpack; ammo, magazines and meds go into the rig. Loot and kills give XP straight away.
5. The runner heads for the exit when any of the reasons below applies.
6. On the way out, they go round guards, open the containers near their path that guards can't come near, and swap up.
7. At the exit, everything carried goes to storage and you see a summary.

**Reasons to head out**
- The backpack is full: no 1×2 is left in it, even after rearranging, or a find of 2 squares or fewer was left behind or forced something else out (changed on 2026-12-29; it was any find that doesn't fit).
- Health falls below your "head out when hurt" setting (§7).
- They are below 85% health, the medkits they packed are used up, and the guards left in the area are too much for someone in that state (added on 2026-12-29, see [grid looting](2026-12-28-grid-looting-design.md) §7).
- Ammo runs low: less than one full reload left for every gun carried. **(call)**
- No food or water left and either meter is below 20. **(call)**
- Every reachable container is open. **(call)**

**Guards on the move** (changed on 2026-12-29 at the user's request)
- Guard groups stroll within a few steps of their post, with pauses, and stay in their area. They stop to fight.
- Guards who come close enough start a fight whatever the runner is doing, also while searching. Waiting at the exit is safe.

**The way out** (changed on 2026-12-29 at the user's request)
- The first aim is to get out without a fight. The runner takes a way round every group's notice circle, with some room to spare, and the Now line says "Going round the enforcers". If there is no way round them all, they pass the least dangerous.
- They only stop for a container that can be reached, searched and left again without being noticed.
- If guards come close anyway, they drop what they are doing and walk away ("Backing away from the enforcers").
- After 90 seconds they stop going round and walk straight out, so every run ends.
- While looting, they still fight as they come.

There is no manual extract. The keep list and "head out when hurt" are standing orders: you set them at home and they lock when the run starts. **(call)**

### Map: Market blocks
The same four areas as 1.0, with about 1.5 times the walking distance and container count. The whole map stays visible. **(call)**

| Area | Held by | Opens at level | Guards |
|---|---|---|---|
| ValuMart ruins | Valu | 1 | Single contractors and drones |
| Shuttered gallery | Valu | 2 | Single drones, contractors and hounds; now and then a shield contractor (were pairs until 2026-12-29, which nobody dared to go near) |
| Ration Depot 7 | Directorate | 4 | Groups of 2 enforcers, now and then a riot trooper (2-3 until 2026-12-29) |
| Ministry of Culture vaults | Directorate | 12 | Groups of 2-3, adding marksmen and field medics (3-4 until 2026-12-29) |

- Locked areas are visible and labelled "Opens at level N".
- The runner goes to the hardest area they can handle first, then works down, nearest container first within an area. **(call, changed from easiest first during balancing: packs filled up before the harder areas were ever reached)**
- **The runner skips an area whose guards badly outmatch their current gear and health.** The map labels it "Too dangerous with this gear", or "Too dangerous while hurt" if only their wounds are the reason. **(call)**
- Containers and guards are placed afresh every run.
- The eight 1.0 container types stay, with their item biases, cash and gear odds. Their noise values go. The hidden cache isn't placed until step 3.
- The lootbox reveal stays and never pauses the run.
- **Ghost coins** are found in safes, on tougher guards and as streak rewards. They use no slots, are lost on death, can't be sold, and are saved up for step 2.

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
Assault rifle 22/30   Mags 2 full, 1 empty   Rounds 45
Backpack 9/14   Rig 5/8   $1,840   ◈ 3
Now: searching a locker in ValuMart
```

The "Now" line always says what the runner is doing and why ("Heading out: backpack full"), since you can't steer them. **(call)**

The look carries over from 1.0: near-black, lime, pink and cyan, angled panels, Archivo Expanded. Designed for phones first.

## 4. Rarity

One ladder and one set of colours for everything in the game:

| Rarity | Colour | Guns and gear get |
|---|---|---|
| Common | Grey | The standard item |
| Uncommon | Green | One small stat bonus |
| Rare | Blue | Better numbers and one perk |
| Epic | Purple | Better numbers and two perks |
| Legendary | Gold | Step 2 |
| Mythic | Red | Step 2 |

- In step 1, guns and gear go up to Epic. Loot items such as art and books still go up to Legendary, as in 1.0.
- Found items roll their perks at random.
- Items are named rarity plus plain name: "Epic Railgun", "Rare Level 2 helmet". Only Legendaries and Mythics have real names.
- Interface accents must stay clearly different from rarity colours. **(call)**

## 5. What the runner carries

### Backpack
6 slots plus the backpack's size. Holds loot, food and drink.

| Item | Stack limit |
|---|---|
| Materials, seeds | 10 |
| Food, drinks | 5 |
| Books, tech | 3 |
| Art, artifacts | 1 |
| Any Epic or Legendary item | 1 |
| Guns, gear, cash, ghost coins | Use no slots |

### Rig
Completely separate from the backpack. Holds only ammo, magazines and meds, which never take backpack slots. Loot never takes rig slots. The details are **(call)**:
- 6 slots, plus the rig's size.
- Stacks: magazines and cells 3 of a kind, meds 3, pistol and light rounds 60, heavy rounds 30, shells 20.
- A full rig never sends the runner home.
- If a useful find doesn't fit, it replaces something that isn't useful, such as rounds for a gun not being carried. If everything is useful, the find is left. "Useful" means meds, and ammo or magazines that fit a carried gun.

### Swapping up
When a find doesn't fit in the backpack:
1. Look at every slot that isn't protected.
2. Take the lowest rarity. If tied, take the slot with the lowest total value.
3. If the find is rarer, drop that whole slot and take the find. Otherwise leave the find.
4. If the find takes 2 squares or fewer, start heading out either way, if not already doing so. A larger one that doesn't fit no longer ends the run. (Changed on 2026-12-29; it was any find.)

**Protected slots:** items on the keep list (single items or whole types), and food and drink that are part of your packed loadout **(call)**. Protection only affects swapping. Dying still loses everything.

### Gear slots

| Slot | 1 | 2 | 3 |
|---|---|---|---|
| Helmet | Level 1: some protection | Level 2: good protection, better accuracy | Level 3: best protection, slower searching |
| Armor | Level 1: chest | Level 2: chest and stomach | Level 3: arms and legs too, much slower |
| Rig | Small: +2 slots | Medium: +4 | Large: +6, slower reloads |
| Backpack | Small: +4 slots | Medium: +8 | Large: +14, slower walking |
| Boots | Light: fastest | Standard: fewer leg fractures | Heavy: cancel the slowdown from heavy gear |
| Tool | Pry bar: opens locked crates, lockers | Lockpicks: opens locked registers, cabinets | Cutter: opens locked safes, cases |

Tools changed on 2027-01-02: they made searching those faster, and now only open locks, see [skills and locks](2026-12-29-skills-and-locks-design.md).

| Gear perk | Fits | Effect |
|---|---|---|
| Padded | Helmet, armor | Fewer bleeds |
| Braced | Armor, boots | Fewer fractures |
| Medic | Rig | Treats injuries faster |
| Insulated | Backpack | Food and water drain slower |
| Lucky | Backpack, tool | Slightly rarer loot |
| Light | Any heavy gear | Less slowdown |

A slot has fewer than two perks to offer in some cases (Rig, Tool). Those Epics get one perk plus a second stat bonus. **(call)**

## 6. Fights

- A guard group notices the runner at close range. The runner stops and both sides shoot automatically on the map until one side is down.
- Fights should last roughly 3-10 seconds. **(call)**
- The runner carries one primary and one sidearm, and switches when one runs dry.
- They target field medics first, then marksmen, then the weakest guard, as in 1.0.
- Guards never chase or arrive as reinforcements. Uncleared groups near the exit route can still fight.
- With every gun empty, the runner fights with bare hands, which is weak.

### The two sides

| | The Directorate (government) | Valu (corporation) |
|---|---|---|
| Wants | To erase the past | To own it and sell it back |
| Guards | Enforcer, riot trooper, marksman, field medic | Scanner drone, hound, contractor, shield contractor |
| Fights with | Numbers, bullets, shields | Fewer, tougher, machines and lasers |
| Does to you | Bleeds and fractures | Cuts through armor, rarely causes bleeds |
| Ammo dropped | Light, heavy, shells | Pistol, charge cells |
| Loot around them | Banned books, papers, seized art | Tech, food, cash, private collections |
| Look | Pink and black, heavy, stencilled | Clean white and cyan, logos |

Contractor and shield contractor are new. The other six come from 1.0. 1.0's guard drops (badges, drone cores, servos, scopes) stay.

### Guns

| Ammo | Loads as | Feel | Sidearms | Primaries |
|---|---|---|---|---|
| Pistol rounds | Magazine | Cheap, weak against armor | Pistol, Machine pistol | SMG, Heavy SMG |
| Light rounds | Magazine | Accurate all-rounder | | Assault rifle, Burst rifle, LMG |
| Heavy rounds | Magazine | Slow, punches through armor | Hand cannon | Battle rifle, Sniper rifle |
| Shells | One at a time | Huge up close, poor against armor | | Pump shotgun, Auto shotgun |
| Charge cells | The cell is the magazine | Rarely misses, burns through armor, scarce | Laser pistol | Laser rifle, Beam rifle, Railgun |

- **Beam rifle:** gets stronger the longer it stays on one target.
- **Railgun:** hits everyone in a line.
- **Sniper rifle:** one large opening shot, then slow.
- All guns are futuristic original designs and need new silhouettes. Guns share a visual style, not a displayed maker.

| Gun perk | Effect |
|---|---|
| Fast reload | Reloads 25% faster |
| Armor piercing | Ignores more armor |
| Opening shot | First shot of each fight deals double damage |
| Finisher | More damage to badly hurt guards |
| Steady | Pain and arm injuries don't affect aim |
| Saver | 20% chance a shot uses no ammo |
| Crowd control | More damage when facing three or more guards |

### Ammo and magazines
Every shot uses a round you brought or found.
- **Magazines fit every gun using that ammo.** Sizes: pistol 18, light 30, heavy 10. Extended ones hold double and are found or bought. **(call)**
- Reloading in a fight swaps in the fullest spare. With no loaded spare, the runner switches guns. (Since 2027-01-02 they also draw a loaded sidearm when the gun runs dry and that should end the fight sooner than reloading, see [skills and locks](2026-12-29-skills-and-locks-design.md).)
- Between fights, after treating injuries, the runner swaps in a fuller magazine if there is one, and then loads magazines from loose rounds, one round at a time. (Changed on 2027-01-02; it was all magazines for a gun in one go.)
- Empty magazines and spent cells are kept.
- **Cells** hold 20 shots and can't be refilled on a run. They recharge at home, about 10 minutes each, including while the game is closed. **(call)**
- Shotguns load loose shells, even mid-fight.
- Ammo and magazines come from guards, lockers, crates and the shop.
- A bought or looted gun that needs a magazine or cell comes with one. Looted ones are partly loaded. **(call)**
- At home, magazines are loaded from stored rounds one at a time, also while the game is closed. Go works before that is done. (Changed on 2027-01-02; refilling the loadout loaded them at once.)

## 7. Health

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

**Treatment.** The runner treats themselves between fights with meds from the rig. Each takes 2-8 seconds. Order: heavy bleed, critical head or chest HP, light bleed, part at zero, fracture, other HP, pain. **(call)**

**Head out when hurt.** Off, or a percentage of head or chest HP (default 35%). When on, an untreated heavy bleed also triggers it. Checked after treatment, so a wound the runner can fix doesn't end the run.

**Armor** protects only the parts it covers.

**Food and water**
- Both run 0-100 and drain only during runs: about 8 a minute for water, 5 for food.
- The runner eats or drinks from the backpack below 40. **(call)**
- At zero, HP drains slowly from all parts.
- New drinks: water bottle, juice carton, canteen. Tea and coffee also count. ValuMart always stocks some.

## 8. Death

You lose the backpack, the rig and everything in it, cash and ghost coins found on the run, and **all equipped guns and gear**. You keep XP, your level, and everything stored at home.

- The runner returns home with every part at half HP and no injuries. **(call)**
- The death summary shows what killed you, which part failed, and what would have helped ("Heavy bleed, no tourniquet" or "Ran out of light rounds"). **(call)**
- **Free basic kit:** Common Pistol with one full magazine and 36 spare rounds, Small backpack, Light boots, one bandage, one water, one stale bread. Always offered when you have no gun you can load, and also when every gun you own would turn the runner straight back for ammo, even with everything you own, and your cash can't buy the missing rounds or magazine. Taking it puts the guns you wear in storage with their rounds. It can't be sold or stored. **(call)**

## 9. XP and levels

| Source | XP |
|---|---|
| Container | 3; safes and caches 10 |
| Loot item, Common to Legendary | 1 / 5 / 12 / 30 / 80 |
| First time finding an item | Its item XP once more |
| Kills | Drone 10, contractor 15, enforcer 24, hound or field medic 25, riot trooper 28, shield contractor or marksman 30 |
| Extracting | 17, plus 10% per streak step, up to double |
| Reading a book at home | 3 times its item XP, uses up the book |
| Studying an artifact at home | 4.5 times its item XP, uses it up |

- Common items, first finds, enforcers, riot troopers and extracting were changed on 2026-12-29, when containers came to hold more, guards to move and walking to be faster (were 2, 10 times, 15, 30 and 20).
- XP counts immediately and is never lost.
- Level N to N+1 costs about `100 × N^1.4`. No level cap.
- Pace target: level 2 within two runs, level 4 in about 30 minutes, level 12 in about 5 hours.
- Levels open map areas and shop stock.
- One skill point is banked per level, shown as "Skills coming later". **(call)** (Gone since 2026-12-29: skills grow with use, see [skills and locks](2026-12-29-skills-and-locks-design.md).)

## 10. Home screen

- **Runner:** body diagram, food and water, gear, rig, backpack supplies. Beside each part that is not full, the HP it heals per second at home. *(Added on 2026-12-29 at the user's request.)*
- **Gear tiles:** each worn piece shows its two or three main stats without being opened, and a line above them says how all of it changes walking. *(Added on 2026-12-29 at the user's request.)*
- **Loadout:** save one loadout of gear, ammo, magazines and supplies, and refill it from storage in one tap.
- **Standing orders:** keep list and "head out when hurt".
- **Storage:** everything you own, no limit. Sell, eat, drink, treat, read or study.
- **Shop:** ammo, magazines, meds, food, water, and Common guns and gear. Uncommon versions open a few levels later. Rare and Epic only come from runs in this step. **(call)**
- **Runner tab:** Heal all, and Eat and drink, beside what the runner has used by themselves (added on 2026-12-29 at the user's request).
- **Go**, and the **Run again** toggle. If the runner would turn straight back (too hurt, too few rounds, no food or no water), a line beside Go says so and what fixes it. Go still works. **(call)**

**Shop levels (call):** Pistol and SMG 1; Machine pistol and Pump shotgun 2; Assault rifle 3; Burst rifle and Laser pistol 4; Hand cannon and Heavy SMG 5; Battle rifle 7; Auto shotgun 8; Laser rifle 9; LMG 10; Sniper rifle 11; Beam rifle 13; Railgun 15. Gear size 1 at level 1, size 2 at 4, size 3 at 9.

### While the game is closed
- HP refills in about 10 minutes from empty (was 45). Bleeds stop on arrival; fractures and zeroed parts heal in about 7 minutes (was 30). The right item fixes either at once. (Changed on 2026-12-29 at the user's request.)
- The runner uses fitting meds from storage by themselves whenever they are home and hurt, with run again on or off and in the order of section 7 (changed on 2026-12-29 at the user's request). They keep back the meds the saved loadout packs and spend no medkit on a scratch. Painkillers wait until just before setting out, by hand or by run again. The Runner tab says what was used and how many, a note says it elsewhere, and the summary says what was used before the run.
- **Heal all** treats everything at once with every med that helps, also small wounds and also with the loadout's meds. **Eat and drink** fills both meters without waste, the plainest first, and leaves what is on the keep list. (Added on 2026-12-29 at the user's request.)
- Food and water don't drain, and slowly recover to 50. **(call)**
- **Runs never progress.** Closing mid-run pauses it, and it resumes exactly where it was. A tab in the background still counts as open. **(call)**

### Run again
While the game is open, the runner refills the loadout and goes again after each successful run.
- They wait until overall health is at least 70%. **(call)**
- When food or water is low they eat and drink from storage first, but not what is on the keep list or what the saved loadout packs. With nothing for it at home or in the pack, they rest until it is back at 40.
- It switches off if the loadout can't be refilled, after a death, or after a run that opened nothing and beat nobody, such as when every open area is too dangerous. It never puts on replacement gear by itself.

## 11. How it's made

- Plain JavaScript modules, no framework and no build step, laid out as in `PLAN-2.0.md` §2.
- Game rules never touch the page. All tuning numbers live in one balance file.
- Randomness is seeded and saved with the run, so reloading can't change an outcome and bugs can be replayed.
- Only the part of the screen that changed gets redrawn.
- Every gun and piece of gear is its own object with a rarity and perks, so you can own several of a kind. Leave room for attachments (step 2) and rules-changing behaviours.
- Saves use the new key `preserver.v2` with a version number. 1.0 saves are never touched.
- Work stays off `main`, so the live 1.0 site is unaffected. 1.0 is also kept on the `v1.0` branch.

## 12. Done when

**Checked by simulated runs (at least 5,000 per case)**
- Level 1, free kit: 80-90% of runs get out alive.
- Level 4, sensible shop gear and full supplies: 75-85%.
- The same level 4 runner with no meds: at least 15 points lower.
- The same runner with one magazine and no spare rounds: earns clearly less per run and heads out early.
- With a sensible loadout, ammo is the reason for heading out in 5-20% of runs.
- Every gun is the best choice in at least one realistic situation, counting ammo cost.
- A typical run lasts 2.5-4 minutes (was 4-10; changed with [grid looting](2026-12-28-grid-looting-design.md)).
- No sequence of deaths leaves a player unable to start another run.

**Checked by rules tests**
- Stacking, swapping, keep list and loadout protection.
- Ammo, magazines and meds never enter the backpack; nothing else enters the rig.
- Rounds are never created or lost through reloading, refilling magazines, or saving and reopening.
- Every injury, its treatment and the treatment order.
- Each reason to head out triggers, and nothing the player does mid-run changes the outcome.
- Death removes exactly what §8 says.
- Closing and reopening mid-run gives the same result as never closing.

**Checked in a browser, phone and desktop sizes**
- Go, then with no input: loot, fight, reload and extract. Then sell, buy, equip and go again.
- Die, see why, take the free kit and go again.
- No scroll jumps or lost taps while a run updates.

**Checked by you**
- You watch a few runs and want to press Go again.

## 13. Left to the builder

Exact numbers within the targets above, individual gun stats, drink details, map geometry, guard placement, silhouettes, animation, wording, and the danger estimate behind "Too dangerous with this gear".
