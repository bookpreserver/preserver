# Grid looting

Status: approved and built 2026-12-29, except that 16 balance targets are missed (section 7) and the last line of section 10 is open. How section 10 was checked is in `CHANGELOG.md`. Changes step 1, [the run](2026-12-28-the-run-design.md). Where the two differ, this one wins. **(call)** marks a choice made for you.

## 1. Why

After playing step 1: "Looting is too slow, make the looting tarkov style where there's a grid box and you need to identify the items, make the backpack and rig look like that as well."

In 300 simulated free-kit runs, 70% of the time went on searching. A basic container takes 22 to 30 seconds and usually holds one item.

**Goals**
- Something is revealed every second or two while the runner searches.
- Space matters: small and valuable is exciting, big is a choice.
- Container, backpack and rig look and work like one system.

**Not goals:** dragging items by hand, or any choice during a run. The runner still decides everything.

**It has failed if** searching still means watching a bar, or the squares are too small to read on a phone.

## 2. Approaches

| | For | Against |
|---|---|---|
| **A: real sizes (chosen)** | Feels like Tarkov, backpacks matter, small valuables stand out | New packing rules, balance has to be redone |
| B: one square each | Quick, packing stays as it is | Only looks like a grid |

## 3. Searching a container

1. The runner opens the container. Its grid appears with every item as a dark shape of its real size, marked "?".
2. They identify one item at a time, from the top left. Each lights up in its rarity colour with its name.
3. As soon as an item is known, it moves to the backpack or rig, or stays behind and is dimmed.
4. When everything is known, they move on.

**Times (call)**, before tools, gear and arm injuries, which still change them (changed on 2027-01-02 with skills and locks; in brackets what it was. Since then tools no longer change them, and the Loot speed skill does):

| Step | Seconds |
|---|---|
| Opening | 1.5 |
| Common, Uncommon | 0.75 (0.8) |
| Rare | 1.1 (1.2) |
| Epic | 1.7 (1.8) |
| Legendary | 2.4 (2.5) |

- Containers hold 3 to 6 items, safes and lockers the best of them. Now and then one is nearly empty. A typical container takes 5 to 10 seconds. **(call)**
- The longer wait for something rare is part of the fun: a dark shape that takes a while is a good sign.
- Cash and ghost coins show up as they do now and take no squares.
- **Guards' drops** open as a small grid too, searched the same way. **(call)**
- If guards attack, searching stops and carries on afterwards. Items already identified stay known.
- The contents are decided when the container is opened and kept in the save, so reloading can't change them.

## 4. Sizes

Width × height. Items can be turned.

| Size | Items |
|---|---|
| 1×1 | Cans, chocolate, seeds, coins, chips, small parts, loose rounds, cells, bandages, tourniquets, painkillers |
| 1×2 | Bottles, books, magazines, splints, small art |
| 2×1 | Sidearms, pry bars, lockpicks |
| 2×2 | Sacks, medkits, surgery kits, busts, larger tech, helmets, boots, small rigs and backpacks |
| 2×3 | Paintings, armor, larger rigs and backpacks |
| 3×2 | SMGs and other short guns |
| 4×2 | Rifles, shotguns |
| 5×2 | Snipers, railguns |

The builder gives every item one of these sizes by what it is. **(call)**

- Like items still stack to today's limits. A stack takes the space of one item.
- **Guns and gear you find now take backpack space.** What the runner is wearing doesn't.

## 5. Backpack and rig

| | None | Small | Medium | Large |
|---|---|---|---|---|
| Backpack | 4×2 | 4×4 | 5×5 | 6×6 |
| Rig | 4×2 | 4×3 | 4×4 | 4×5 |

All sizes are **(call)** and may move while balancing.

- Ammo, magazines and meds still go only in the rig. Everything else goes only in the backpack.
- **The runner packs for you.** They turn and rearrange things to make room, which takes no time. **(call)**
- **Swapping up:** if a find doesn't fit, the runner drops less rare things to make room: as few as possible, the least rare first, then the least valuable. Everything dropped must be less rare than the find. If that can't free enough space, the find stays behind.
- The keep list and packed food and drink are still never dropped.
- **Heading out:** the backpack counts as full when no 1×2 space is left, even after rearranging. It also counts as full when a find of 2 squares or fewer is left behind or forces something else out, even if there is room for a 1×2 afterwards. A rifle that doesn't fit in a half-empty backpack no longer sends the runner home. **(call)**
- The rig follows its current rule: a useful find replaces something that isn't useful, and a full rig never sends the runner home.

## 6. Screens

*Changed on 2026-12-29 at the user's request: the screen is split, the camera shows the whole room, a container opens on the map, and worn gear is on the run screen.*

On a phone held upright the map is on top and what the runner has is below it. Things move from the map into the backpack:

```
┌──────────────────────────────────┐
│  ┌─LOCKER 2/3──┐          ▫      │
│  │ ┌──┬──┬────┐│    ▫            │
│  │ │? │▒▒│ ?  ││──────(o)        │
│  │ └──┴──┴────┘│          ▫      │
│  └─────────────┘   map           │
├──────────────────────────────────┤
│ Searching a locker               │
├──────────────────┬───────────────┤
│ BACKPACK  14/25  │ RIG  10/20    │
│ ┌──┬──┬──┬──┬──┐ │ ┌──┬──┬──┬──┐ │
│ │▓▓│▓▓│▓▓▓▓▓│  │ │ │▓▓│▓▓│▓▓▓▓▓│ │
│ │▓▓├──┤▓▓▓▓▓│  │ │ │▓▓├──┤▓▓▓▓▓│ │
│ └──┴──┴──┴──┴──┘ │ └──┴──┴──┴──┘ │
├──────────────────┴───────────────┤
│ Vinyl record, Uncommon           │
├──────────────────────────────────┤
│ worn gear · gun · health         │
└──────────────────────────────────┘
```

**The split**

- From 700 px wide the map is on the left with the Now line under it, and everything else is on the right. A phone held sideways has this from 560 px.
- Map, backpack, rig and find line are on screen together without scrolling on a phone held upright. Gear, gun and health can take scrolling. The map stays in view while the rest scrolls.
- On phones the head line has the time, overall health, loaded rounds and the money, and stays in view. Badly hurt or empty has a mark and a filled box. The map's name is there for screen readers only, and shown on larger screens.
- Sizes follow the smallest height a phone's browser leaves, so nothing moves when its bars go or come back.
- Squares are at least 26 px and the same size in backpack and rig. In the window on the map they can be smaller than in the backpack, also at least 26 px, so that it covers less.
- Nothing moves when a container opens, a find comes or a fight starts.

**The camera**

- While the runner is in a room, all of that room is in view, also in a fight. There is no zooming in.
- Where the whole map fits at a readable size, all of it is shown and the camera stands still.
- Guards are drawn where the rules have them at that moment, also between two steps, so they glide at every speed. Those of one group are drawn far enough apart to be counted, and within the walls.
- Between rooms the camera shows where the runner left and the room they head for. It glides there once; with reduced motion it cuts.
- While the camera shows only part of the map, a small map and the room's name have a strip of their own beside or below it, so they cover nothing.
- Figures, containers and effects have a smallest size on screen. Names of areas lie under them. Names of finds stay on the map.

**The window of a container**

- A container that is searched, or what guards dropped, opens in a window on the map with a line to it. It shows the name, the money, "Opening", and the items one by one.
- Where the whole map shows, the window is close to its container before anything else, and its line crosses as few others as it can.
- It never covers the runner, the container or the Now line, and as little of the room as it can. It picks its place when it opens and stays there.
- It closes about a second after the last item, or at once when the runner comes near it or a fight breaks the search off. Between searches the map is free.

**The rest**

- Icons only inside the squares, with the count on stacks. The line under the grids names the latest find. Tapping an item names it: over that line on a phone held upright, over the Now line on one held sideways, and on a line of its own elsewhere.
- Worn gear is a row of eight tiles under the backpack. Tapping one names it with its main stats. The gun in hand is marked.
- Rarity shows as colour and also in words, never colour alone.
- Rare and better finds keep their bigger moment. Reduced motion turns the movement off.
- **At home,** the loadout shows your backpack and rig as the same grids, and warns when something won't fit. Packing stays automatic. **Storage stays a list with no size limit. (call)**
- Guns are drawn as their silhouettes across their squares.

## 7. Balance

Retuned with the simulator, so faster looting doesn't break the rest:
- The aim was that all step 1 targets still pass, such as survival and every gun being useful somewhere, except run length. Some don't: see below.
- **Runs take 2.5 to 4 minutes, on a map sized for that** (changed on 2026-12-29). Keeping 4 to 10 minutes with quick looting left 64% of a run as walking.
- Walking is at most 46% of a typical run, and a typical run's longest stretch of only walking is at most 21 seconds (45% and 20 seconds until 2026-12-29; the difference is within the noise). Waiting at the exit isn't walking.
- Money and XP per hour at each level stay within 15% of what they were before this change, per hour of running and per hour the game is open, which counts resting at home. Each run pays less, because it is shorter.
- Rare and better finds per hour of running stay within 25% of what they were, and so do guns and gear. At levels 1-3 "The first Rare comes early", below, replaces this for Rare and better finds.
- **Walking is faster:** 4.5 units per second instead of 3.2 (changed on 2026-12-29 at the user's request: "Walking could be faster"). Walking went from 29 to 46% of a run down to 24 to 38%, and runs got 12 to 16% shorter, the next rule included.
- **Leaving when worn down** (added on 2026-12-29): a runner below 85% health who has used up every medkit they packed takes on less danger, 0.7 instead of 1 (0.6 until 2027-01-02). They don't choose an area above that. If they get worn down in the middle of one they go home, even if a safer area is open. Fights and searches are finished first. It doesn't apply to a runner who packed no medkit, such as with the free kit, or with "head out when hurt" off. The game says "Heading out: hurt and out of medkits", and the map labels an area they stay out of only for this "Too dangerous while hurt".
- **The first Rare comes early:** in run 3 or 4 for the median career, and at most 12% of careers reach level 4 without one (added on 2026-12-29 at the user's request: "I'm level 4 and have only ran into uncommons no rares yet"). About half had none before. ValuMart and the gallery hold more Rares, mostly fancy food and wine. Measured: run 3, and 10.7%. This outranks the baseline at levels 1-3, where Rare and better finds are now 3.4 times as frequent per hour.
- An upgrade is no trap: with the medium backpack, survival is at most 5 points below the small one and a run brings at least as much (added on 2026-12-29).
- Backpacks keep the sizes in section 5.
- XP is rebalanced to match, since a container now holds several things: 1 for a common find (was 2), 3 for an opened container, an item's XP once more the first time it is found (was 10 times), and 17 for getting out (was 20). Faster walking took the last three down from 4, 2 times and 23.

**Missed (2026-12-29).** 16 targets are not met, and are taken up with the balance of [skills and locks](2026-12-29-skills-and-locks-design.md):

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
| Guns per hour of running, levels 7-10 | within 25% | 31.7% fewer |
| XP per open hour, levels 4-6 | within 15% | 16.3% lower |
| Guns that are the best choice somewhere | all 16 | 14, not the SMG and the machine pistol |

**The medium backpack is much less of a risk, but still misses its target.** Before this rule the runner judged an area only when choosing it. The medium backpack kept them out for more fights, and by the fifth the medkits were used up: 64.5% got out against 85.4% with the small one, and a run brought 7% less. Now it is 87.3% against 93.4%, which is 6.1 points where at most 5 are wanted, and a run brings 9% more. The rule takes survival with shop gear further above its 75 to 85%. That target stays as it is, and whether to set it again is decided with skills and locks. Over whole careers survival rises by 0 to 3 points.

Most deaths at level 4 with shop gear are by bleeding now, since the rule prevents more of the others. Both have become rarer.

Run length is missed by more since walking is faster. More containers don't win it back: a full backpack, wounds or low ammo end most runs first.

Too close to call: money per hour of running at levels 11-12 is 13.1% higher and XP per hour of running at levels 13-16 is 14.5% higher. Both were over the limit on other seeds. Rare and better finds per hour of running at levels 4-6 are 19.6% more frequent, but about 26% on average over 16 other seeds, 10 of them over the limit of 25%. The user asked for more Rares, so this isn't tuned down.

## 8. Saves

Progress carries over. A run in progress when the update arrives ends safely: the runner is home with everything found.

## 9. Later steps

Blueprints (step 2) and keys (step 3) are 1×1. Attachments get their sizes when we revisit step 2.

## 10. Done when

- A typical container takes 5 to 10 seconds, and nothing is ever longer than 3 seconds without a reveal for a healthy runner while searching.
- Searching is no more than 45% of a typical run, and walking no more than 46%.
- Nothing ever overlaps, sticks out of a grid, or is lost or doubled when moved, in thousands of simulated runs.
- No find is left behind if it could fit after rearranging, checked against an exhaustive search.
- The runner never drops anything from the backpack as rare as, or rarer than, the find it makes room for. The rig follows section 5.
- Closing and reopening mid-search gives the same result.
- Squares are readable and nothing jumps at 360 px, 375 px and 1280 px wide.
- You say looting is no longer too slow.
