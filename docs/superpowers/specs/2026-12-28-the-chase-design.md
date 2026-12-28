# Preserver 2.0, step 2: the chase

Status: design recorded 2026-12-28. Revisit and approve after step 1 is playable.

Steps: [1. The run](2026-12-28-the-run-design.md) → **2. The chase (this document)** → [3. The map opens up](2026-12-28-the-map-opens-up-design.md)

Items marked **(call)** were filled in by the designer, not asked for. Every number is a starting point to tune.

## 1. What this is and why

Dying costs you everything equipped. This step gives you something to chase and a way to rebuild: crates bought with ghost coins, rare blueprints, Legendary and Mythic items, and attachments.

### Goals
- Ghost coins carried home make the walk out tense.
- A blueprint is an event.
- A great pull is worth using even though it can be lost.

### Non-goals and anti-goals
- No real money, ever.
- No hidden odds.
- No collection anyone is expected to finish.

## 2. Approaches considered

| What happens to a crate gun on death | Trade-off |
|---|---|
| **Lost, but a blueprint can rebuild it (chosen)** | Death still hurts; the chase has lasting value. |
| Gone for good, no blueprints | Harshest; crates become mere restocking. |
| Insurance | Death stops mattering once you can afford it. |

| Crate style | Trade-off |
|---|---|
| **One mixed crate, one item each (chosen)** | Simple; you may pull a type you didn't want. |
| Separate weapon and gear crates | More control, more to manage. |

## 3. Crates

One crate, bought with ghost coins, holding **one item**. It reuses the lootbox reveal.

| Contents | Odds |
|---|---|
| Common item | 40% |
| Uncommon item | 28% |
| Rare item | 18% |
| Epic item | 7% |
| Legendary item | 1.7% |
| Mythic item | 0.3% |
| Blueprint | 5% |

- An item is a gun (35%), a piece of gear (35%) or an attachment (30%). **(call)** Mythic items are guns only.
- **Guarantees, with visible counters:** Epic or better within 10 crates, a blueprint within 30, a Legendary or better within 50, a Mythic within 250. A blueprint of that rarity counts. **(call)**
- **Price:** about what one successful run earns. Death takes any coins found on that run.
- Odds are shown in the game.
- No featured crate for now; it was discussed before crates became mixed. **(call)**

## 4. Blueprints

- **One per rarity of each gun and gear piece:** 16 guns × 5, plus 4 Mythic guns, plus 18 gear pieces × 5 = **174**. Attachments have none.
- A blueprint is permanent and builds that item at that rarity for cash and parts. Rarer costs much more.
- Found items roll random perks. Blueprint items have fixed, well-matched perks. **(call)**
- **On runs:** very rarely in safes. They take a backpack slot, are never swapped out, and are lost on death. Step 3 adds bosses and special rooms.

| Blueprint rarity | Odds when a blueprint drops |
|---|---|
| Common | 30% |
| Uncommon | 27% |
| Rare | 23% |
| Epic | 14% |
| Legendary | 5% |
| Mythic | 1% |

Counting the 30-crate guarantee, a blueprint comes about every 16 crates. That makes a Legendary blueprint about one per 310 crates (roughly 30 hours of runs) and a Mythic about one per 1,570 (roughly 160 hours). This replaces the slightly longer estimates given in conversation, which left the guarantee out.

### Duplicates and Marks
Each duplicate raises that blueprint a Mark, from I to V. Each Mark makes the build 10% cheaper and stats 2% better **(call)**. Past Mark V, a duplicate becomes scrap, which buys a chosen blueprint of the same rarity.

## 5. Legendaries

Two perks, a real name and a unique behaviour. Names are short, cold and aimed at corporations and government.

| Name | Gun | Behaviour |
|---|---|---|
| "Whistle" | Pistol | First hit on an unhurt guard is always critical |
| "Leak" | Machine pistol | Kills put rounds back in the magazine |
| "Veto" | Hand cannon | After a kill, the next shot deals triple damage |
| "Glitch" | Laser pistol | Hits briefly freeze drones and mechs |
| "Static" | SMG | Each hit worsens that guard's aim |
| "Strike" | Heavy SMG | Fires faster the longer it shoots |
| "Zero Day" | Assault rifle | First five shots of a fight can't miss |
| "Breach" | Burst rifle | Landing all three rounds strips the guard's armor |
| "Blackout" | LMG | Guards under fire shoot slower |
| "Default" | Battle rifle | Every third hit ignores armor |
| "Null" | Sniper rifle | Killing with the opening shot gives you another one |
| "Liquidate" | Pump shotgun | Leftover damage from a kill hits the next guard |
| "Buyout" | Auto shotgun | Each kill loads two shells |
| "Redline" | Laser rifle | Hits harder as the cell runs down |
| "Audit" | Beam rifle | Keeps its built-up power when it switches targets |
| "Severance" | Railgun | Gains damage for every guard it passes through |

**Legendary gear.** One name and behaviour per slot, shared by its three sizes. Names and four of the six behaviours are **(call)**:

| Name | Slot | Behaviour |
|---|---|---|
| "Denial" | Helmet | Survives one killing headshot per run |
| "Immunity" | Armor | Blocks the first heavy bleed or fracture of each run |
| "Overtime" | Rig | First reload of each fight is instant |
| "Kickback" | Backpack | 25% more cash and ghost coins |
| "Walkout" | Boots | Leg injuries don't slow you |
| "Subpoena" | Tool | Safes and cases give one extra item |

## 6. Mythics

Four guns, no gear. Each breaks a rule of combat.

| Name | Gun | Behaviour |
|---|---|---|
| "Overthrow" | Hand cannon | Instantly kills regular guards below a quarter health |
| "Uprising" | SMG | Every kill refills the whole magazine |
| "Collapse" | LMG | Every hit in a fight makes the next one stronger |
| "Exposure" | Beam rifle | The beam splits to a second guard |

Rounds from "Leak", "Buyout" and "Uprising" are created by the gun, a deliberate exception to step 1's rule. **(call)**

## 7. Attachments

| Slot | Improves |
|---|---|
| Optic | Accuracy, critical hits |
| Barrel | Damage, armor piercing |
| Magazine | Reload speed |
| Stock | Aim when hurt or in pain |
| Underbarrel | Fire rate, first-shot bonus |

- Primaries have all five slots; sidearms have optic, barrel and magazine.
- Stat lines: one for Common and Uncommon, two for Rare and Epic, three for Legendary and Mythic. **(call)**
- They keep plain names, since they have no unique behaviours. **(call)**
- They swap freely at home, are found on runs and in crates, use no backpack slots, and are lost with the gun.
- "Refill loadout" remembers them.

## 8. Done when

- A simulation of 100,000 crates matches the published odds, and no guarantee is ever missed.
- Every Legendary and Mythic behaviour has a rules test.
- Fully attached Legendary guns improve level-appropriate survival without passing 95%.
- Average income is close to one crate per successful run.
- Losing a blueprint gun and rebuilding it takes one tap when you can afford it.

## 9. Left to the builder

Build costs, perk pairings for blueprint items, attachment numbers, scrap prices, reveal animation.
