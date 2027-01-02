# Preserver 2.0: inner rooms

Status: approved 2026-12-29. Built after [grid looting](2026-12-28-grid-looting-design.md) and before [step 2](2026-12-28-the-chase-design.md). It brings forward part of [step 3](2026-12-28-the-map-opens-up-design.md).

Items marked **(call)** were filled in by the designer, not asked for. Every number is a starting point to tune.

## 1. What this is and why

The player asked for "light raid like mechanics like gathering keys or parts to move to better rooms inside the same map with harder enemies and better loot".

We take the reason to be that a run should build up to something, instead of feeling the same from start to finish. **(call)**

**Goals:** something to hope for in every run; a risk worth watching; a reason to be stronger.
**Not in this step:** keys you bring from home, key blueprints, clashes, new weapons, Mythic items.
**It fails if** runs become a chore of collecting, the runner walks past an open door for no clear reason, or good preparation doesn't matter.

## 2. Approaches considered

| Pieces when the run ends | Trade-off |
|---|---|
| **Lost (chosen)** | Every run starts fresh, and the last piece is a real moment |
| Saved | Steady progress, but the door becomes something you wait for |

| All pieces in hand, backpack full | Trade-off |
|---|---|
| **Door first (chosen)** | The runner swaps up inside; the full backpack rule gets one exception |
| Backpack first | Simpler, but you watch the runner leave an open door |

| Depth | Trade-off |
|---|---|
| One room per area | Fits short runs |
| A chain in every area | Closest to a raid, but long, and the last room is rarely seen |
| **One room each, and a second in the Ministry (chosen)** | Short runs stay short; the endgame gets its deep room |

## 3. The rooms

| Area | Inner room | Opened by | Inside |
|---|---|---|---|
| ValuMart | Manager's office | 2 keycard halves | A safe, cash, ghost coins |
| Gallery | Private collection | 2 keycard halves | Rare art and artifacts |
| Depot 7 | Armory | 3 fuses | Guns, ammo, gear |
| Ministry vaults | Evidence room | 3 seals | Seized guns and gear, up to Epic |
| Ministry vaults, deeper | Black archive | The archive key, always somewhere in the Evidence room | The best loot on the map |

- The rooms and names come from step 3's list. **(call)**
- Rooms are drawn on the map inside their area as closed doors from the start.
- Each room has 2 to 4 containers, richer than any outside. Every room holds at least one find better than its area usually gives. **(call)**
- One guard group per room, harder than any in the area outside. The Black archive is guarded by the Warden mech, brought forward from step 3. **(call)**

## 4. Gathering pieces

- Pieces lie in the area's containers and drop from its guards. Each run hides one or two more than are needed. **(call)**
- They only open the door of their own area.
- They show up as a 1×1 shape to identify like anything else, then go to their own place on screen. They take no space in the backpack or rig.
- While the runner holds a piece, they finish that area before going to another. **(call)**
- Pieces are lost when the run ends, however it ends.

## 5. Going in

A setting at home, "Go deeper": **Always**, **When healthy** (default) or **Never**. It locks when the run starts, like the others.

| Situation | What the runner does |
|---|---|
| All pieces, and the setting allows it | Goes to the door, opens it, fights, loots, then heads out |
| All pieces, backpack full | Same, and swaps up inside |
| Pieces missing, backpack full | Heads home, as now |
| Last piece found on the way out | Turns back for the door, unless they are leaving because they are badly hurt, hurt and out of medkits, or low on ammo **(call)** |
| Badly hurt, by your "head out when hurt" setting | Goes home, whatever the setting |
| Never | Ignores pieces |

- **When healthy** means: no open wounds, health above half, not hurt with all packed medkits used up (below 85% health, see [grid looting](2026-12-28-grid-looting-design.md) §7), a full reload for every gun, and a fight inside that isn't rated too dangerous. **(call)**
- **Always** skips those checks, except for being badly hurt. **(call)**
- **Out of food or water** (added while building, 2027-01-02): with "When healthy", a runner whose food or water is at 0, so that it costs them health, and who has nothing in the backpack for it, stays out: "Skipping the Armory: out of water" or "out of food". Running low alone keeps nobody out. "Always" ignores it.
- With all the pieces but not healthy enough, the runner treats and reloads first, then decides. **(call)**
- After the Evidence room, the same rules decide about the Black archive.
- The "Now" line always gives the reason: "Heading for the Armory", "Skipping the Armory: too hurt".

## 6. On screen

- A small line by the map shows progress: "Armory: 2 of 3 fuses". It keeps its space, so nothing moves.
- Finding a piece, opening a door and entering each get a short effect, and a spoken line for screen readers.
- Inside, the map shows the room lit and the rest dimmed.
- The summary says which doors opened and what came out of them.

## 7. Balance

- A runner suited to an area opens its room in about 1 run in 3. **(call)**
- A room adds about 1 minute. The 2.5 to 4 minute target is for runs without one; with one, runs last up to about 5 minutes, and with the Black archive up to about 6.
- On "When healthy", 75 to 90% of runners who enter get out alive. In the Black archive, 60 to 80% at the level it is meant for.
- Going in pays off: on average, more value per hour than "Never", including what is lost by dying. "Always" pays more per success and loses more runs.
- Money and XP per hour overall stay within 15% of what grid looting ends with. Outside containers may give slightly less to make room for this. **(call)**

## 8. Later

- **Step 2** adds Legendary and Mythic guns and blueprints to these rooms.
- **Step 3's keys** open an inner room at once, without pieces. The other three rooms (Stockroom, Storage room, Medical store) stay key-only.

## 9. Done when

- Rules tests cover pieces, doors, both rooms in the Ministry, all three settings, a full backpack, and leaving or dying with pieces.
- In thousands of simulated runs no runner gets stuck, no door stays unreachable, and closing and reopening at any moment gives the same result.
- The balance figures above hold on seeds never used for tuning.
- Older saves load, including ones made during a run. [Skills and locks](2026-12-29-skills-and-locks-design.md) comes first and brings save version 3. Inner rooms build on that version, and get one of their own only if version 3 has been released by then.
- You say runs feel like they build up to something.

## 10. Left to the builder

Room layouts, how many pieces are hidden where, guard groups, loot tables, effects, and how the Warden mech attacks.
