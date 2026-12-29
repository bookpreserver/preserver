// What runs brought before containers held several things, to compare with: averages over seeds 1, 2 and 3,
// each with 5,000 runs of a scenario and 200 careers, played by the game at commit 2d08a82.
//
// To measure it again, check out 2d08a82, leave its `src/` alone and change its tools:
// - tools/simulate.js: take the one of commit 1eec743. It has the level 4 runner go without a splint, which
//   the runner of 2d08a82 carried. Contents were not identified one by one then, so in `playRun` pass
//   `noteFind` everything in `items` and `equipment` of each 'opened' and 'looted' event, as kept, and count a
//   container's `stacks` as the length of both. Leave out `contents` and what only it imports, and write
//   [0, 0, 0, 0, 0] for `B.search.identify`, which did not exist.
// - tools/careers.js: keep it, but log the whole result of `playRun` and add `...measure(within)` to each band
//   in place of its `minutes`. It picks backpacks by price; today's careers go by room first.
// Then run `simulate(name, 5000, seed + n)`, with n the scenario's place in SCENARIOS, and `careers(200, seed)`.

/** Averages per run and rates per hour of running, by scenario and by the level a career's run started at. */
export const BASELINE = {
  kit: { minutes: 4.81, value: 222, xp: 240, valuePerHour: 2763, xpPerHour: 2991, finds: [101.4, 9.7, 0.1, 0.0, 0.0], guns: 0.33, gear: 1.16 },
  mid: { minutes: 6.04, value: 517, xp: 770, valuePerHour: 5135, xpPerHour: 7648, finds: [49.5, 40.3, 16.6, 2.2, 0.3], guns: 0.24, gear: 0.97 },
  midMedium: { minutes: 6.78, value: 530, xp: 828, valuePerHour: 4695, xpPerHour: 7332, finds: [52.8, 38.5, 15.7, 2.1, 0.3], guns: 0.25, gear: 0.99 },
  '1-3': { minutes: 5.38, value: 276, xp: 254, valuePerHour: 3081, xpPerHour: 2828, finds: [96.2, 13.5, 1.8, 0.3, 0.0], guns: 0.35, gear: 1.16 },
  '4-6': { minutes: 6.74, value: 408, xp: 390, valuePerHour: 3630, xpPerHour: 3476, finds: [83.1, 19.7, 7.4, 0.9, 0.1], guns: 0.53, gear: 1.13 },
  '7-10': { minutes: 7.31, value: 459, xp: 367, valuePerHour: 3766, xpPerHour: 3016, finds: [76.2, 20.7, 9.5, 1.0, 0.1], guns: 0.70, gear: 1.12 },
  '11-12': { minutes: 7.60, value: 601, xp: 379, valuePerHour: 4749, xpPerHour: 2992, finds: [74.9, 21.5, 11.7, 1.8, 0.3], guns: 0.75, gear: 1.13 },
  '13-16': { minutes: 7.26, value: 1873, xp: 515, valuePerHour: 15473, xpPerHour: 4257, finds: [70.0, 22.9, 32.8, 8.7, 1.6], guns: 1.64, gear: 1.48 },
};

/** How far off the baseline each of these may be, as a share of it. A run brings less than it did, as it is shorter. */
export const SLACK = 0.15;
export const COMPARED = { valuePerHour: 'money per hour', xpPerHour: 'XP per hour' };

/** How far a measurement is from the baseline: 0.1 is 10% above it. */
export const changeFrom = (name, key, measured) => measured[key] / BASELINE[name][key] - 1;
