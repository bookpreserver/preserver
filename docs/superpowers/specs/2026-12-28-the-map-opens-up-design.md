# Preserver 2.0, step 3: the map opens up

Status: design recorded 2026-12-28. Revisit and approve after step 2 is playable.

Steps: [1. The run](2026-12-28-the-run-design.md) → [2. The chase](2026-12-28-the-chase-design.md) → **3. The map opens up (this document)**

Items marked **(call)** were filled in by the designer, not asked for. Every number is a starting point to tune.

## 1. What this is and why

Keys give you something to plan before a run and a reason to return to areas you've outgrown. Bosses and clashes make some runs memorable to watch.

## 2. Approaches considered

| How long a key lasts | Trade-off |
|---|---|
| **More uses the rarer it is (chosen)** | Fits the rarity ladder; rare keys are exciting and risky to carry. |
| One use | Every key is an event, but rarity means nothing. |
| Forever, until death | Special rooms become part of every run. |

| Do the two sides fight? | Trade-off |
|---|---|
| **Sometimes (chosen)** | Great to watch; more to balance. |
| Never | Simpler, less alive. |

## 3. Special rooms

| Area | Room | Inside |
|---|---|---|
| ValuMart (Valu) | Stockroom | Lots of food, water and meds |
| | Manager's office | Safe, cash, ghost coins |
| Gallery (Valu) | Storage room | Art and artifacts |
| | Private collection | Rare art, guarded by machines, sometimes the Repo unit |
| Ration Depot 7 (Directorate) | Medical store | Meds, surgery kits |
| | Armory | Guns, ammo, attachments |
| Ministry vaults (Directorate) | Evidence room | Seized guns and gear |
| | Black archive | The best loot on the map, and a Warden mech |

Rooms are visible on the map as locked doors. Special rooms can hold blueprints of every kind.

## 4. Keys

- Valu's doors use keycards; the Directorate's use metal keys. Each side drops its own.
- **Any door's key can come in any rarity.** Rarity sets its uses. Keys for better rooms drop less often.

| Rarity | Common | Uncommon | Rare | Epic | Legendary | Mythic |
|---|---|---|---|---|---|---|
| Uses | 1 | 2 | 3 | 5 | 8 | 12 |

- **Key ring:** three slots, separate from the backpack and rig. You choose what to bring.
- The runner goes to those doors if the area is open to them and not too dangerous. A use is spent only when the door opens. **(call)**
- **Keys found on a run** come home and aren't used on the spot. They don't need a free ring slot. **(call)**
- Dying loses every key carried, with its remaining uses.
- Sources: guards, registers and cabinets. Never crates. **(call)**
- Keys keep plain names at every rarity: "Epic Armory key". **(call)**

### Key blueprints
- One per rarity of each door's key: 8 doors × 6 rarities = 48.
- Found only on runs, very rarely: on bosses and in special rooms.
- Build a key for cash and parts. Duplicates raise its Mark, as in step 2.
- Carried and lost like any other blueprint.

## 5. Bosses

| Boss | Side | Found |
|---|---|---|
| Warden mech | Directorate | Always in the Black archive **(call)** |
| Repo unit (new) | Valu | Sometimes in the Private collection **(call)** |

Bosses drop ghost coins, their 1.0-style parts, and have the best blueprint chance in the game. Killing one gives about 200 XP.

## 6. Clashes

- In about 1 in 8 runs **(call)**, a Valu group and a Directorate group fight where their areas meet.
- Clashes only happen once the player has opened areas held by both sides. **(call)**
- The runner waits nearby, fights whoever is left, then loots both sides.
- The "Now" line says so: "Waiting: Valu and the Directorate are fighting".

## 7. Done when

- Rules tests cover key uses, the key ring, loss on death and every door.
- Simulated runs show that bringing a key is worth its risk on average, for every room.
- A boss is beatable by a well-prepared runner of the right level most of the time, and dangerous to anyone else.
- Clashes never leave the runner stuck waiting.

## 8. Left to the builder

Room layouts, key drop rates, build costs, Repo unit attacks and look.
