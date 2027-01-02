# Skills, weapon masteries, gun handling and locks

Status: built; what was decided while building is in section 10. Skills and locks approved on 2026-12-29. The user then asked for weapon masteries, hand-loaded magazines and "combine, reduce or add things that make sense towards real life gun handling"; what follows from that is marked **(call)**. Built after the grid looting preview and before inner rooms, whose balance rests on it.

## 1. Why

Using something makes you a little better at it, as in Tarkov. Boosts are small: gear and choices still matter most. Tools become a choice of which locks to go after, not a speed boost.

**It fails if** a new player feels weak without skills, one gun is used forever only for its level, or loading magazines becomes a long wait: a normal loadout should be loaded well before the runner has healed.

## 2. Approaches

| Reload and handling | Trade-off |
|---|---|
| General skills only | Simple, but every gun feels the same to learn |
| General skills and masteries | Two boosts for the same thing, hard to read |
| **Masteries only (chosen, call)** | One place per effect. The general Reload speed and Weapon handling skills are dropped |

| Loading magazines at home | Trade-off |
|---|---|
| **Takes time (chosen by the user on 2026-12-29)** | Real, and the Mag loading skill counts at home too |
| Done when you head out | No wait, but the mechanic would only show on runs |

## 3. Skills

20 levels each. They level by doing, are kept on death, and count at once.

| Skill | Trained by | At level 20 |
|---|---|---|
| Loot speed | Identifying items | 25% faster opening and identifying |
| Mag loading | Rounds loaded into magazines, on runs and at home | 40% faster per round **(call)** |
| Strength | Walking slowed by gear, or with a backpack at least three quarters full | 30% less walking slowdown from gear |
| Endurance | Walking | 10% faster walking, food and water drain 15% slower |

- The boost grows evenly per level. The first levels take a run or two, level 10 about 10 hours, level 20 about 50. **(call)**
- "Skills coming later" and its banked points go.

## 4. Weapon masteries

| Type **(call)** | Guns |
|---|---|
| Pistols | Pistol, Machine pistol, Hand cannon |
| SMGs | SMG, Heavy SMG |
| Assault rifles | Assault rifle, Burst rifle |
| Marksman rifles | Battle rifle, Sniper rifle |
| Shotguns | Pump shotgun, Auto shotgun |
| LMGs | LMG |
| Energy weapons | Laser pistol, Laser rifle, Beam rifle, Railgun |

- One level per type, 20 at most, trained by hits and reloads with that type. Misses train nothing.
- At level 20, for that type only: 20% faster reloads; 5 points better aim; 50% less recoil. **(call)**

## 5. Gun handling

- **Hand-loaded magazines.** Loose rounds go into magazines one at a time, between fights, with the count climbing on screen. Bigger rounds take longer. Being attacked stops it, and what is loaded stays loaded. **(call)** This replaces the flat 2 seconds per magazine.
- **Loading at home.** Buying or finding rounds gives loose rounds; they have to go into magazines at home too, one at a time, at the same speed as on a run.
  - The runner does it by themselves while at home, starting with what the loadout needs. It runs alongside healing, also while the game is closed. **(call)**
  - The loadout shows the magazines filling, with the time left. **(call)**
  - Go works before it is done: magazines go along as full as they are and the rest of the rounds loose. A line beside Go says so. Run again waits until the loadout's magazines are full. **(call)**
  - Magazines keep their rounds in storage. Taking rounds out again is not needed. **(call)**
- **Empty reloads are slower.** Running a gun dry takes about 25% longer to reload than swapping with a round still in the chamber. **(call)** So the runner swaps in a fuller magazine between fights.
- **Drawing the sidearm.** If the gun runs dry mid-fight, the runner draws a loaded sidearm if what is in it should finish the guards sooner than the reload takes, drawing included, or if the gun cannot be reloaded. Otherwise they reload. **(call)**
- **Recoil.** Fast-firing guns lose some aim over a long burst and get it back in a pause. The runner fires in shorter bursts at far or well-armored guards only if that proves better in testing. **(call)**
- **Shotguns** still load shell by shell; the runner can stop loading to shoot. **Cells** still charge only at home.
- The runner decides all of this by themselves.

## 6. Locks and tools

About 1 in 5 containers of the six kinds below is locked, with a padlock on the map.

| Tool | Opens locked |
|---|---|
| Pry bar | Crates, lockers |
| Lockpicks | Registers, file cabinets |
| Cutter | Safes, display cases |

- A locked container holds what an unlocked one of its kind does, and on top of that one find that is Uncommon or better, three in the Depot. A find is loot, never a med or a magazine. (Changed while building; it was at least one Uncommon or better among more things.) Its grid can leave out a small share of what it is worth: at most 1.5% of each kind in each area on average, and 5% with an Epic tool and the most luck there is. **(call)**
- Without the right tool the runner walks past; the map keeps the padlock. Everything unlocked opens without a tool.
- Tools no longer change searching time. A rarer tool has a better chance of one extra item from a lock, a Rare one: 22% with an Uncommon tool, 60% with a Rare one, 97% with an Epic one. (Corrected on 2027-01-02; it said 20, 60 and 90%, without the 8% that the bonus of every new Uncommon and Epic tool adds.)
- An area where all that is left is locked counts as done.
- Searching is rebalanced so that looting stays as quick as before without the tool boost.

## 7. The Skills tab

A fourth tab: Runner, Storage, Skills, Shop. The skills first, then the masteries. Each row: name, level, a bar to the next level, the boost now in plain numbers, and what trains it. The run summary lists levels gained. The Runner tab's gear tiles show tools by what they open.

## 8. Saves

Save version 3. Versions 1 and 2 load: skills start at 0; magazines in storage are filled from the loose rounds there at once, as heading out did until now; containers of a run in progress are unlocked, and tools keep working for that run's containers as unlocked ones.

## 9. Balance

- The step 1 and grid looting targets hold at average skill levels for each player level; a new player is where they are today, within the targets.
- Masteries never turn a gun of a lower tier into a better choice than one two tiers up. **(call)**
- Maxed skills raise survival by no more than about 8 points against none. **(call)**

## 10. Decided while building

- **Wounded runners load less.** With a wound they cannot treat, or while leaving because they are hurt, they load only until a gun can fire. Loading more did not raise survival.
- **The sidearm** is drawn only when it ends the fight sooner than the reload does.
- **No shorter bursts.** In testing they never won more fights, so the runner does not use them.
- **The container with ValuMart's sure drink is never locked,** or a thirsty runner without a tool could not get at it.
- **On a run only magazines of carried guns are loaded.** At home every magazine is, those of the loadout first.
- **Time left over carries on.** A skill level that takes less than a tenth of a second off one item still counts, as the rest goes to the next one.
- **Fewer bleeds.** With rounds loaded by hand, slower empty reloads and recoil, fewer runners without meds got out: 66% against 72% before. Faster loading did not help, nor did weaker guards, as the runner then goes further. What kills them is bleeding. Enforcers and riot troopers now cause 40% fewer bleeds, and it is 70% again. Hounds and shield contractors cause fewer too, so that the Directorate still causes at least twice as many.
- **A hurt runner out of medkits** now takes on areas up to 0.7 of the danger limit, from 0.6. Someone sent out again at 70% health had turned back as worn in two runs out of three.
- **Tools, as measured:** without one a run brings 9% less than before locks at level 4, and 13 to 14% less at level 12. The right tool brings 12 to 13% more at level 4 and 13 to 14% at level 12. A Rare tool adds 5% to that at level 4 and 2% at level 12.
- **Fewer Rares in the Depot.** Its locked containers hold three sure finds, so what it holds of Rare and better loot otherwise was cut by a fifth. Income and Rare finds at levels 7 to 16 had gone far past their limits.
- **The SMG stays as it was,** though it is the best choice nowhere. Strong enough for that, one with mastery at level 20 would beat an assault rifle without any.
