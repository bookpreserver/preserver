# The run: decisions made while building

Choices made during step 1 where the spec or the plan was silent or in conflict, in order. Each gives the decision, the reason and, where noted, what it costs if wrong. T1 to T15 are the tasks of [the plan](../plans/2026-12-28-the-run.md).

## Decisions

- **R1**: purity regex targets `window.`, `document.`, `localStorage`, `Date.now`, `Math.random` — prose is not code — a bare `window` reference could slip through, tests in Node would crash on it.
- **R2**: Task 9 creates src/state/state.js with newState(seed, now) and the free kit; Task 10 extends it — T9 cannot be tested without it — none beyond file ownership.
- **R3**: scripts use quoted globs "tests/sim/*.test.js" and "tests/e2e/*.test.js" — works on Node 22 — none.
- **R4**: surgery leaves the part at 1 HP with max 60%; medkits then heal it — matches order test — trivially tunable.
- **R5**: ?speed=N works only when location.hostname is localhost or 127.0.0.1 — keeps it out of the live game — none.
- **R6**: each commit carries its own agent's attribution trailer — the implementer's session supplies it — none.
- **R7**: guard coin odds live in GUARDS.coins (.15 for hound, shieldc, riot, marksman) — values from Task 8 — none.
- **R8**: CONTAINERS keep 1.0's luck bonus as `luck` — preserves "gear odds" of 1.0 per spec §3 — tunable.
- **R9**: perk `light` is offered only on size-3 gear with an actual penalty (helmet3, armor3, rig3, backpack3) — spec §5 says "Any heavy gear: less slowdown"; a no-op perk breaks "Rare gets one perk" — boots3/tool3 have a smaller perk pool, so their Epics get one perk plus a bonus.
- **R10**: heavy boots carry walk: 1 so a bonus can improve it (x1.08) — every Uncommon must be better than Common — slightly faster heavy boots, tunable.
- **R11 (for T7)**: the opening perk adds +1 to the first-shot multiplier: normal guns x2, sniper x3 — perk must matter on the sniper — tunable in T12.
- **R12**: a magazine swapped out of a gun is always stowed, even if that puts the rig one slot over; addToRig accepts nothing new while over — spec "Empty magazines and spent cells are kept" and rounds are never lost — a rig can briefly show 7/6.
- **R13**: lowAmmo judges each gun by its own loaded rounds plus matching spares and loose — rounds in another gun can't reload this one — none.
- **R14**: state.cells holds only cells still charging; charged cells are counted in items.cell — so canLoad(gun, state.items) is right — T10 must move a cell to items when charged.
- **R15**: a part brought back by surgery (max reduced) still causes pain until home — the treatment-order test needs pain left after surgery and splint; fits spec "pain from zeroed parts" — slightly more use for painkillers.
- **R16**: body gains `mend` (seconds healed at home so far); fractures and zeroed parts clear together at 1800 s; HP refills in parallel — needed to save partial progress — none.
- **R17**: surgery sets hp to max(1, current), never lower — an item must not harm the player at home — none.
- **R18**: medkit heals critical head/chest first, then worst first — required by the spec's treatment order — none.
- **R19**: one shared mend timer per body is fine; a newer injury may clear early — favours the player, tiny effect.
- **R20 (replaces R19)**: any time spent on a run resets mend to 0 — going out interrupts recovery, so every injury carried or gained needs the full 30 minutes at home — a partly mended injury loses its progress if you head out.
- **R21**: overflow from the hit that zeroes a part is discarded; only damage to a part already at zero spreads — literal §7 wording — limbs absorb slightly more, tunable via HP targets.
- **R22**: the run loop calls tickBody every tick, fights included; stepFight only deals shots — one owner for bleeding and hunger — none.
- **R23**: reload when there is a loaded spare (or shells); switch guns only when there is none; then fists — spec §6 and the plan's test order; my dispatch contradicted it — sidearm used less, tunable.
- **R24**: ctx gains `group`; the fight holds no link to guards, so no resumeFight step after loading — a forgotten call would silently break saves — interface change for T9.
- **R25**: rollContainer reads carried guns from state.equipped for the "matches a carried gun" half — signature in plan has no guns — none.
- **R26**: other ammo rolls follow the area's side (Valu pistol/cell, Directorate light/heavy/shell); cells arrive as charged cells, never loose rounds — spec §6 sides table — none.
- **R27**: danger.scale 22 is a stopgap that hides guards being ~20x too weak; T12 must raise guard threat first, then bring scale back to about 1 so 1 means an even fight again — spec wants 75-90% survival, not certain wins — T12 owns it.
- **R28**: an area's danger is the average over its living guard groups — one unlucky group shouldn't close an area — tunable in T12.
- **R29**: guards whose ammo is pistol, light or heavy drop one part-loaded standard magazine of that type 10% of the time — spec §6 says "sometimes" — tunable.
- **R30**: guards of a skipped (locked or too dangerous) area never notice the runner — the runner can't avoid them and the player can't steer — slightly safer walks past them.
- **R31**: finishRun removes unused kit supplies on return (run.brought.kit) — belongs with banking — T10 only fills it.
- **R32**: after death food and water are set to at least 50 — spec promises a broke player can always go again — none.
- **R33**: extraction XP and a streak step need at least one container opened or one guard group beaten; an empty trip gives 0 and leaves the streak unchanged — closes a 5-second XP farm — none.
- **R34**: every 3rd extraction in a row pays 1 ghost coin — spec §3 promises streak coins, no amount given — tunable, tell the user.
- **R35**: ammo, mags and meds give no item XP — spec §5 separates loot from rig items — none.
- **R36**: a group that withdraws at 120 s counts as beaten for the extraction reward — none.
- **R37**: kit supplies and a topped-up kit magazine come with every go while a kit gun is the only gun equipped — no dead ends and no freebies for equipped players — none.
- **R38**: supplies leave storage only at go; refill puts on lost gear, reports what is short; go and tryAgain never put on gear — spec §10 "never puts on replacement gear by itself" — none.
- **R39**: with no saved loadout, go packs a sensible default (defaultLoadout) — idle players shouldn't have to build one first — extra beyond spec, small.
- **R40**: bought magazine/cell guns come with one full standard magazine or cell, shotguns full; loaded rounds return to storage when a gun is sold — none.
- **R41 (amends R37)**: the kit pistol works and brings its supplies whenever no other worn gun can be loaded, not only when it is the only gun — removes a dead end — none.
- **R42**: Run again waits, instead of switching off, when the only thing short is cells that are charging — idle play with lasers — waits up to 10 min.
- **R43**: refill replaces a worn kit item with the loadout's real one when owned, and reports it missing when not; go and tryAgain don't treat kit gear in a slot as a shortage by itself.
- **R44**: tryAgain never starts a kit run while an own unloadable gun is worn: it waits for a charging cell or switches off; with only kit guns worn it keeps going, saved loadout or not.
- **R45**: rounds the player's storage put into a kit gun return to storage when it is removed; only kit rounds vanish.
- **R46**: closing mid-run pauses it; body/cells only recover once home — spec §10. A gap over 90 s with the tab open counts as asleep, also pauses.
- **R47**: tryAgain also waits until shouldLeave is false (bug: head/chest under leaveAt sent the runner out to turn straight back). go adds a note in that state but still starts.
- **R48**: SMG, machine pistol, assault rifle, heavy SMG, hand cannon etc. win only in areas not yet open at that shop level — meets the brief, not spec §12 "realistic situation". FOLLOW-UP STEP after Task 14, before the final review: count a situation only when the area is open at that level (L >= area level), retune guns, tell the user — order chosen because the user wants playable first — guns may shift after the first preview.
- **R49**: visiting order becomes hardest safe area first, then down (spec §3 "easiest to hardest" was my (call); it defeats §1 goal "levels steadily open more of the map") — TELL THE USER, reversible in one place — controller updates the spec after the fix lands.
- **R50 (replaces R48)**: gun realism is done in this same balance round: a situation counts only when its area is open at that shop level.
- **R51**: Depot groups back to 2-3; container cash amounts are tuning, §3 fixes the odds — accepted; restore dropped loot (fuel, oats, spuds, cseed) and some Uncommon loot in ValuMart so swapping shows early.
- **R52**: Run again switches off after a run that opened nothing and beat nobody, with a reason — stops empty loops — none.
- **R53**: Archivo is self-hosted in assets/fonts (OFL) with its licence — no outside requests, works offline and in a preview — small download.
- **R54**: without BroadcastChannel only single-tab play must work; no takeover needed — every current browser has it — none.
- **R55**: an area whose level is reached but not yet visited is labelled "Unlocked" on the map; the unlock rule stays.
- **R56**: Run again gets a position that no run text can move, instead of reserving text heights - reserving already failed once - cost if wrong: a layout tweak.
- **R57**: Go stays allowed when the runner would turn straight back, but the bar beside Go must say so and say what fixes it, before it is pressed - spec: decisions only at home, never a silent trap - cost if wrong: extra text by Go.
- **R58**: the free kit is also offered when every own gun would turn the runner straight back for ammo and the player cannot pay for the missing rounds - spec "never leaves you stuck" - cost if wrong: a slightly more generous kit.
- **R59**: hidden cache and the ten unobtainable items are kept as data for step 3 with a comment, not placed - placing them changes approved balance - cost if wrong: small data edit.

## Known and left for later

- "Buy more." beside Go can be shown to a player who cannot pay but owns another gun that works (`tooFew` in `src/sim/loadout.js`).
- A runner who finds every open area too dangerous is only known after Go, since guards are placed then.
- A run saved mid-way keeps the stats it started with. Decide how it survives an update before step 2.
- Balance: Ministry vaults opened in 30% of runs at levels 13-16 (target 25%, was 39%). Size 3 block armor on an Epic reaches 94%. The SMG, assault rifle and machine pistol win narrowly. Bleeding is the main cause of death from level 11. The enforcer has the same HP as the contractor.
- At 360 px the map name is cut by 11 px with $99,999 found and 12 coins. At 360x640 the medkit button needs a small scroll.
- Two tabs opened at the same instant can both pause. A tap recovers.
- Run again spends meds on healing before it knows it can leave.
- Damage left over when a part drops to zero is lost. After a death with nothing known to blame, there is no hint.
- Tests still missing: one-per-slot limit for Epic loot, spreading damage with all parts at zero, separate railgun rolls, danger with perks.
- Long files: `css/run.css`, `tests/sim/home.test.js`.
- Smoothness on a real mid-range phone, Safari and screen readers are untested.
