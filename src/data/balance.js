// Every tuning number, grouped by topic.

const PART_HP = { head: 35, chest: 85, stomach: 70, armL: 60, armR: 60, legL: 65, legR: 65 };

/** The body parts, in the order they are listed everywhere. */
export const PARTS = Object.keys(PART_HP);

export default {
  // Lists are indexed by rarity: 0 Common, 1 Uncommon, 2 Rare, 3 Epic.
  rarity: {
    names: ['Common', 'Uncommon', 'Rare', 'Epic'],
    mult: [1, 1, 1.08, 1.16], // gun damage and gear block
    perks: [0, 0, 1, 2],
    price: [1, 1.6, 3, 6],
    bonus: 0.08, // how much a bonus improves its one stat
  },
  // Share of the price paid when selling items and equipment. Loot sells for its full value.
  sell: 0.5,
  // Slots before any gear.
  slots: { pack: 6, rig: 6 },
  perk: {
    fast: 0.75, // reload time multiplier
    ap: 0.2, // added armor piercing
    opening: 2, // damage multiplier on the first shot of a fight
    finisher: { mult: 1.4, below: 0.35 }, // against guards below this share of HP
    saver: 0.2, // chance a shot uses no ammo
    crowd: { mult: 1.25, guards: 3 }, // when facing this many guards or more
    padded: 0.6, // bleed chance multiplier
    braced: 0.5, // fracture chance multiplier
    medic: 0.65, // treatment time multiplier
    insulated: 0.7, // food and water drain multiplier
    lucky: 0.1, // added loot luck
    light: 0.5, // share of the item's penalty that remains
  },
  // Times are in seconds.
  fight: {
    firstShot: 0.3, // the runner's
    guardFirst: 0.4, // a guard's first shot comes between this and its rate
    switch: 0.35, // time to change guns
    acc: { min: 0.15, max: 0.98 },
    crit: 2, // damage multiplier
    fists: { dmg: 4, rate: 0.7, acc: 0.8 },
    minShells: 2, // loaded before firing a shotgun that ran dry
    limit: 120, // guards still standing then withdraw
  },
  body: {
    hp: PART_HP,
    hitShare: { head: 8, chest: 35, stomach: 15, armL: 10, armR: 10, legL: 11, legR: 11 },
    bleedRate: [0, 0.35, 1.4], // HP per second: none, light, heavy
    meter: 100, // full food and water
    drain: { food: 5, water: 8 }, // per minute
    stomachDrain: 3, // drain multiplier with a zeroed stomach
    starve: 0.15, // HP per second to every part, per empty meter
    penalty: {
      speed: 0.75, // speed multiplier per zeroed leg (walking) or arm (searching, reloading)
      acc: 0.1, // accuracy lost per zeroed arm
      broken: 0.5, // share of the zeroed penalty that a fracture gives
      pain: 0.06, // accuracy lost to pain
    },
    critical: 0.5, // head or chest below this share of HP is treated early
    otherHp: 40, // missing HP, in total, before the rest is treated
    medkit: 100, // HP restored
    surgeryMax: 0.6, // share of the original max HP a repaired part has
    surgeryHp: 1,
    painkiller: 240,
    treatTime: { tourniquet: 3, bandage: 2, medkit: 5, surgery: 8, splint: 5, painkiller: 2 },
    home: {
      refill: 45 * 60, // empty to full HP
      mend: 30 * 60, // fractures and zeroed parts
      supplies: 50, // food and water rise to this
    },
  },
  // Placing containers and guard groups, in map units. `edge` is the margin inside an area, `gap` the
  // distance aimed for between centres; if `tries` spots all miss it, the roomiest one is used.
  world: {
    containers: { edge: 3, gap: 6, tries: 100 },
    groups: { edge: 6, gap: 12, tries: 100 },
  },
  loot: {
    empty: 0.08, // chance a one-item container has nothing
    extra: 0.25, // chance of one more item
    luckPerRarity: 1.5, // weight x (1 + luck x rarity x this)
    // Chances per container type of each kind of supply, on top of its loot.
    supplies: {
      locker: { ammo: 0.35, mag: 0.10, med: 0.12 },
      crate: { ammo: 0.20, mag: 0.05, med: 0.10 },
      shelf: { med: 0.04 },
    },
    matchGun: 0.5, // share of ammo and magazine rolls that fit a carried gun
    // The rest follow the side holding the area. Shells have no magazines.
    sideAmmo: {
      valu: { pistol: 3, cell: 1 },
      directorate: { light: 3, heavy: 1, shell: 2 },
    },
    rounds: { pistol: [8, 24], light: [8, 24], heavy: [3, 8], shell: [3, 8] }, // loose stacks
    extendedMag: 1 / 8,
    guardMag: 0.1, // chance a guard with pistol, light or heavy ammo also drops a magazine
    minLoad: 0.25, // least share of its size in a found gun, magazine or cell
    meds: { bandage: 5, splint: 2, painkiller: 2, tourniquet: 2, medkit: 1.5, surgery: 0.3 },
    gearChance: 0.012, // times the container's `gear`
    equipmentRarity: [62, 26, 9, 3],
    areaRarity: 0.25, // Rare and Epic weight grows by this per area
    levelReach: 4, // guns and gear may be this many levels above the area
  },
  danger: {
    scale: 22, // set so the free kit can take ValuMart but not the Depot
    guardDamage: 0.5, // guards die during the fight, so their damage is halved
    minThrough: 0.05, // least share of a guard's damage that armor lets through
    min: 0.001,
    max: 1000,
  },
};
