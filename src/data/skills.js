// Skills and weapon masteries: what trains them (`text`), the points for level 1 (`first`) and the boosts at
// level 20 (`max`). No id is both a skill and a mastery.
//
// The points for level L in all are first * L ** CURVE. With `first` set to what 3 minutes of open play earn, level
// 10 takes about 10 hours and level 20 about 50.

export const CURVE = 2.32;
export const MAX_LEVEL = 20;

/** The share of the backpack's squares taken from which walking trains strength without heavy gear too. */
export const HEAVY_PACK = 0.75;

// Points are seconds, except for mags, where they are rounds.
export const SKILLS = {
  // `search`: less time to open and identify.
  loot: { name: 'Loot speed', text: 'Identifying items', first: 40, max: { search: 0.25 } },
  // `load`: less time per round.
  mags: { name: 'Mag loading', text: 'Loading rounds into magazines', first: 40, max: { load: 0.4 } },
  // `slow`: less slowdown from gear.
  strength: { name: 'Strength', text: 'Walking slowed by gear or with a nearly full backpack', first: 20, max: { slow: 0.3 } },
  // `walk`: added walking speed. `drain`: less food and water used.
  endurance: { name: 'Endurance', text: 'Walking', first: 50, max: { walk: 0.1, drain: 0.15 } },
};

// For guns of its type only. `reload`: less time. `acc`: added aim. `recoil`: less of it. Points are the seconds of shots that
// hit and of reloads: 18 to 29 in 3 minutes of open play with one type.
const mastery = (name) => ({ name, text: 'Hits and reloads', first: 22, max: { reload: 0.2, acc: 0.05, recoil: 0.5 } });

export const MASTERIES = {
  pistol: mastery('Pistols'),
  smg: mastery('SMGs'),
  rifle: mastery('Assault rifles'),
  marksman: mastery('Marksman rifles'),
  shotgun: mastery('Shotguns'),
  lmg: mastery('LMGs'),
  energy: mastery('Energy weapons'),
};
