# Skills, weapon masteries, gun handling and locks

Status: skills and locks approved on 2026-12-29. The user then asked for weapon masteries, hand-loaded magazines and "combine, reduce or add things that make sense towards real life gun handling"; what follows from that is marked **(call)**. Built after the grid looting preview and before inner rooms, whose balance rests on it.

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
| Strength | Walking slowed by gear, or with a backpack at least three quarters full | 30% less slowdown from gear |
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

- A locked container holds at least one Uncommon or better, and more things than an unlocked one of its kind.
- Without the right tool the runner walks past; the map keeps the padlock. Everything unlocked opens without a tool.
- Tools no longer change searching time. A rarer tool has a better chance of one extra item from a lock.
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
