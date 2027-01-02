# Preserver 2.0 — plan

Status: **step 1, the run, is built** on this branch, with [grid looting](docs/superpowers/specs/2026-12-28-grid-looting-design.md) and [skills and locks](docs/superpowers/specs/2026-12-29-skills-and-locks-design.md) on top. What it is and how it was checked: [CHANGELOG.md](CHANGELOG.md).

| Step | Design | Status |
|---|---|---|
| 1 | [The run](docs/superpowers/specs/2026-12-28-the-run-design.md) | Built 2026-12-28 |
| | [Grid looting](docs/superpowers/specs/2026-12-28-grid-looting-design.md) | Built 2026-12-29 |
| | [Skills and locks](docs/superpowers/specs/2026-12-29-skills-and-locks-design.md) | Built 2027-01-02 |
| | [Inner rooms](docs/superpowers/specs/2026-12-29-inner-rooms-design.md) | Designed, next |
| 2 | [The chase](docs/superpowers/specs/2026-12-28-the-chase-design.md) | Designed, not built |
| 3 | [The map opens up](docs/superpowers/specs/2026-12-28-the-map-opens-up-design.md) | Designed, not built |

**Newer designs in `docs/superpowers/specs/` replace the parts of this plan they cover: the run, the Armorer (now crates and blueprints), keys and the first build steps.**
1.0 stays live at preservergame.com until 2.0 is ready to replace it.

---

## 1. What 1.0 taught us

### Keep (these worked)

| System | Why it's worth keeping |
|---|---|
| **Map runs** with sectors, a chosen route and an automated runner | It's the heart of the game: interactive to watch, zero input needed |
| **Lootbox container opening** (shake, lid pop, rarity burst, cards) | The best "feel" moment in the game |
| **Container types** (shelf, crate, register, locker, cabinet, case, safe, cache) | Each type has its own search time, item bias, cash and gear/gun odds, which gives every run texture |
| **Layouts reshuffled after every extract** | Runs never look the same |
| **Auto-extract and auto-restart, offline catch-up up to 30 days** | True idle play |
| **Hideout room** with buildable stations, a power/fuel loop and real-time builds | A strong long-term progression spine |
| **Rarity system** (5 tiers, colours, luck) and Borderlands-style looted guns | Collecting stays exciting |
| **Item tooltips** with uses, where to find the item (with odds) and which stations need it | Answers "what is this for?" everywhere |
| **Codex** | A completion goal |
| **Look and feel** | Archivo Expanded, Marathon-style lime/pink/cyan on near-black, angled panels |
| **Phone layout** | Bottom nav, long-press tooltips, no text selection |
| **Cloud save** plus local save, and a **tutorial tour** | Saves follow you across devices, and new players get a guided start |
| **Hosting** | GitHub Pages, one static site, no server |

### Rethink

- **Heat, raids and ambushes**: switched off in 1.0. Needs a new risk idea (see §3).
- **Combat**: a full battle system that nothing triggers right now. Either give it a clear place or cut it.
- **Crew**: separate gatherers on old zone tables. They overlap with the runner and the hideout.
- **Activities vs hideout**: Read, Study and Exhibit overlap with hideout stations (reading corner, radio).
- **Contacts**: only Courier and Forger are left. They could fold into the hideout.
- **Too many screens**: 11 nav tabs, and the Market alone has 5 tabs.
- **Dead stats**: Stealth does nothing while heat is off.
- **Balance**: numbers grew feature by feature with no overall economy pass (dollars, knowledge, materials).

### Technical debt in 1.0 (don't repeat)

- **One 250 KB `index.html`** (~1,700 lines), changed by one-off patch scripts.
- **Full page re-renders** rebuild the whole screen on every change, which caused the scroll jumps and lost taps. Each needed a workaround.
- **Globals everywhere**; game rules and UI are mixed together.
- **Save migrations** are ad hoc inside `load()`.
- **No tests in the repo**; the Playwright scripts lived in a temporary folder.

---

## 2. 2.0 technical approach

**Recommendation: plain JavaScript ES modules, no framework, no build step.**
GitHub Pages serves ES modules directly, so hosting stays as simple as today.
Switching to TypeScript + Vite later is an option, but it isn't needed.

```
/index.html            page shell only
/css/                  tokens.css (colours, type), layout.css, components.css
/src/data/             items.js, maps.js, containers.js, stations.js, gear.js, balance.js
/src/sim/              rng.js (seeded), run.js, hideout.js, garden.js, economy.js, step.js
/src/state/            schema.js, save.js (local + cloud), migrate.js
/src/ui/               router.js, views/*.js, components (tooltip, lootbox, toast, map canvas, room svg)
/tests/                sim/*.test.js (node --test), e2e/*.spec.js (Playwright)
/docs/                 PLAN-2.0.md, DESIGN.md, CHANGELOG.md
```

**Principles**

1. **Game rules separate from the screen.** `sim/` never touches the page, so it runs the same in the browser, offline catch-up and tests.
2. **Seeded randomness.** Bugs can be replayed exactly and layouts are stable.
3. **All balance numbers in `data/balance.js`.** Tuning means editing one file.
4. **Targeted screen updates.** Update only the part of the page that changed, never the whole screen on a timer.
5. **Versioned saves.** New key `preserver.v2` with a `version` field and an explicit migration list.
6. **Every feature ships with tests**, at least one rules test and one browser smoke check.
7. **Deploy 2.0 from a branch to a preview location** until it's ready to replace 1.0.

---

## 3. Design decisions to make first (yours)

Answer these before any code. They shape everything else.

1. **Main focus.** Is the run map the core with the hideout as progression, or the reverse? Or equal?
2. **Risk.** What replaces heat?
   - a) a per-run **alert meter**, where noisy containers raise it and a full meter ends the run early but you keep the loot
   - b) **patrol events** you pick a response to (hide, run, fight)
   - c) **no risk**, pure collection
3. **Combat.** Keep the battle system, triggered by a risk event or a boss area? Or cut it and keep guns as gear that boosts runs?
4. **Crew.** Keep them as extra runners on your maps, turn them into hideout workers, or cut them?
5. **Knowledge.** Is it still the unlock currency for maps and stations? Do books, artifacts and art keep separate uses?
6. **Win condition.** Keep "broadcast the free signal", turn it into a chapter or season structure, or make it endless?
7. **1.0 saves.** Import them into 2.0 with a conversion, or start everyone fresh?
8. **Platform.** Phone-first, or desktop-first with phone support?
9. **Scope of maps.** Three maps again, or fewer and deeper?
10. **Gacha.** See §3b for its own questions: currency, attachment swapping, crate-exclusive guns and banner rotation.

---

## 3b. New in 2.0: the Armorer (gacha for guns and attachments)

A black-market armorer sells sealed weapon crates. It reuses the 1.0 lootbox reveal and the Borderlands-style gun generator, and adds **attachments** as a new loot type.

**Ground rules (recommended)**
- **In-game currency only. No real money, ever.** That keeps it a fun loop, not a monetization trap.
- **Odds published in the game**, with a **pity counter** shown on screen.
- **Duplicates are never wasted.** They salvage into parts or tokens.

**Currency.** Two options; pick one in M0:
- a) **Ghost coin** from the hideout miner. This ties the gacha straight into hideout progression (recommended).
- b) A new **"armory token"**, found in safes and lockers and earned from streaks and codex milestones.

**What drops**
- **Guns:** the existing generator (base gun + manufacturer + prefix parts + element + rarity), boosted for crates.
- **Attachments:** new gear that slots onto a gun.

| Slot | Examples | Effect |
|---|---|---|
| Optic | red dot, 4x scope, thermal | accuracy, crit |
| Muzzle | suppressor, compensator, brake | noise or recoil, damage |
| Magazine | extended, drum, quick-release | ammo, reload |
| Stock / grip | folding stock, angled grip | handling, fire rate |
| Underbarrel / rail | laser, light, bipod | special effects |

Each attachment rolls a rarity and 1–3 stat lines. Legendaries get a unique named effect.

**Crate types**

| Crate | Contents | Price (sketch) |
|---|---|---|
| Parts crate | attachments only | cheap |
| Weapon crate | guns, with a small attachment chance | mid |
| Featured crate | a rotating banner with one featured legendary gun or set, boosted odds for it, rotates weekly | high |

There's also a **10-pull** at a discount with a guaranteed Rare or better.

**Pity (sketch, tune in `balance.js`)**
- Epic or better guaranteed within 10 pulls.
- Legendary guaranteed by pull 60. The legendary rate rises after pull 45, like a soft pity.
- If the featured banner gives a legendary that isn't the featured item, the next legendary is guaranteed to be the featured one.

**Duplicates.** Salvage into **gun parts** plus **armory scrap**. Scrap buys a chosen attachment or a featured gun from an exchange shop, so bad luck still makes progress.

**Where guns matter.** Gacha only works if guns are worth having, so this depends on the M0 combat and risk decisions. If combat is cut, guns and attachments need to feed the run instead: for example faster searches, opening locked containers, or protection from risk events.

**Design questions to add to M0**
- Which currency: ghost coin or armory token?
- Do attachments stay with the gun, or can they be swapped between guns?
- How strong should crate guns be compared with looted guns (same pool, or exclusive designs)?
- Featured banners: weekly rotation by date, so everyone sees the same, or per player?

---

## 4. Milestones

Each milestone is one or a few focused sessions, ending with a clear "done when".

| # | Milestone | Done when |
|---|---|---|
| **M0** | Design doc: answers to §3, the core loop on one page, the screen list, an economy sketch | DESIGN.md agreed |
| **M1** | Skeleton: module layout, design tokens, router and nav, versioned save, seeded RNG, sim tick + offline catch-up, test setup | Empty game boots, saves, reloads; `node --test` and one Playwright check pass |
| **M2** | Runs: maps, sectors, route picking, container layouts and types, runner walk, auto-extract | A run plays end to end on desktop and phone; offline catch-up matches live play in tests |
| **M3** | Lootbox and loot: item data, rarity, container biases, the lootbox reveal, pack and vault | Opening feels as good as 1.0; tooltips show use and sources |
| **M4** | Economy: Market sell/buy, Trader, cash, balance pass #1 | First 30 minutes of play feel right |
| **M5** | Hideout: room, stations, power and fuel, builds, miner | Every station buildable from loot that can be found; tooltips link materials to stations |
| **M6** | Secondary systems as decided in M0: garden, workshop, crew, guns and combat, risk | Each one is either in with tests or cut |
| **M6b** | The Armorer: attachments, crate types, odds and pity, duplicate salvage, exchange shop, featured banner | Odds and pity verified by a test over 100,000 simulated pulls; the reveal reuses the lootbox |
| **M7** | Onboarding and polish: tutorial, codex, goals, sound (optional), accessibility pass | A new player understands the loop without help |
| **M8** | Launch: 1.0 save import (if chosen), final balance, swap preservergame.com to 2.0 | 2.0 is live; 1.0 is archived on a branch |

---

## 5. How we work next time

- **One topic per session**, started from the milestone list. For example: "M2: runs".
- **Start each feature with a short spec** of what it does, its rules and its "done when". Then build, test, ship.
- **Keep a running `CHANGELOG.md` and a short bug list** in the repo, so any session can pick up where the last left off.
- **Tuning requests** ("make X faster") go into `balance.js` only.
- **Commit often on a `v2` branch.** Merge to `main` only at M8.

---

## 6. Housekeeping for 1.0

- 1.0 lives at `bookpreserver/preserver` `main`. Tag it `v1.0` before 2.0 work starts.
- GitHub Pages and the DNS for preservergame.com have to be switched on in GitHub and at the domain provider. Do that if it's not done yet.
- The `HEAT` switch in 1.0 turns raids, drones and ambushes back on if you ever want to compare.
