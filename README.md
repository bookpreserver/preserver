# Preserver

An idle extraction game for the browser. You get a runner ready at home: guns, armor, ammo, meds, food and water. Then you press Go and watch. The runner decides everything after that: where to walk, what to open and keep, when to shoot, treat a wound, eat or head for the exit. If they get out, you keep what they found. If they die, everything they carried and wore is gone.

This branch is **Preserver 2.0**, a rebuild from scratch. Step 1, the run, is built, and so is grid looting: containers, backpack and rig are grids, and the runner identifies what they find one item at a time. See [CHANGELOG.md](CHANGELOG.md) for what is in it, how it was checked and which balance targets are missed.

**The live site still runs 1.0.** [preservergame.com](https://preservergame.com) is served from `main`, which 2.0 has not touched. 1.0 is also kept on the branch `v1.0`. 2.0 saves under its own key, `preserver.v2`, and never reads or changes a 1.0 save.

## Run it

There is nothing to install or build, but the page has to come from a web server, not from a file. From this folder:

```
python3 -m http.server 8000
```

Then open <http://localhost:8000>. On your own machine, `http://localhost:8000/?speed=20` plays 20 times as fast.

## Scripts

They need Node 22 and no packages, except that `npm run e2e` needs Playwright with its Chromium installed where Node can find it.

| Command | What it does | Takes about |
|---|---|---|
| `npm test` | Tests the rules, saving and passing time | 1 to 2 minutes |
| `npm run e2e` | Plays the real page in a browser, at phone and desktop size | 15 minutes |
| `npm run test:balance` | Checks the balance targets with thousands of simulated runs. Known misses are listed there and count as still to do | 15 minutes |
| `npm run simulate` | Prints every target with its measured value. `npm run simulate 7 1000` uses seed 7 and 1,000 runs per case | 14 minutes, or up to 40 on a busy machine |

## Where things are

| Folder | What is in it |
|---|---|
| `index.html`, `css/`, `assets/` | The page, its styles and its font |
| `src/data/` | Items, guns, gear, guards and maps. Every tuning number is in `balance.js` |
| `src/sim/` | The rules. They never touch the page, the clock or `Math.random`, so a run can be replayed and simulated |
| `src/state/` | A new game, saving and loading, and passing time |
| `src/ui/` | What you see: the Runner, Storage and Shop tabs, the run screen and its map |
| `tests/sim/`, `tests/e2e/` | Tests of the rules, and tests in a browser |
| `tools/` | The simulator behind the balance figures |

## Designs

In the order they are built:

1. [The run](docs/superpowers/specs/2026-12-28-the-run-design.md): built
2. [Grid looting](docs/superpowers/specs/2026-12-28-grid-looting-design.md): built. Changes the run
3. [Skills and locks](docs/superpowers/specs/2026-12-29-skills-and-locks-design.md): next. Skills that grow with use, weapon masteries, hand-loaded magazines, locked containers
4. [Inner rooms](docs/superpowers/specs/2026-12-29-inner-rooms-design.md): a better room in each area, opened with parts found on the same run
5. [The chase](docs/superpowers/specs/2026-12-28-the-chase-design.md): crates, blueprints, Legendary and Mythic items
6. [The map opens up](docs/superpowers/specs/2026-12-28-the-map-opens-up-design.md): keys, special rooms, bosses

[PLAN-2.0.md](PLAN-2.0.md) is the first plan for 2.0. Where it and the designs disagree, the designs win.
