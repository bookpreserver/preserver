// Every tuning number, grouped by topic.

const PART_HP = { head: 35, chest: 85, stomach: 70, armL: 60, armR: 60, legL: 65, legR: 65 };

/** The body parts, in the order they are listed everywhere. */
export const PARTS = Object.keys(PART_HP);

export default {
  tick: 0.1, // seconds per step of a run
  // Lists are indexed by rarity. Guns and gear stop at Epic.
  rarity: {
    names: ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic'],
    mult: [1, 1, 1.08, 1.16], // gun damage and gear block
    perks: [0, 0, 1, 2],
    price: [1, 1.6, 3, 6],
    bonus: 0.08, // how much a bonus improves its one stat; a rig or backpack gains rows instead
    bonusRows: 1,
  },
  // Share of the price paid when selling items and equipment. Loot sells for its full value.
  sell: 0.5,
  confirmSale: 2, // items this rare or rarer ask before they are sold
  // Squares without a backpack or rig, as [width, height]. GEAR has the rest.
  grid: { pack: [4, 2], rig: [4, 2] },
  packSteps: 10000, // the most squares tried when rearranging a bag; 6x7, the largest, needs up to about 882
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
    emptyReload: 1.25, // reload time multiplier when the gun cannot fire, but for tubes
    // The most aim that recoil takes, and how much of it comes back every second. Each gun has its own per pull.
    recoil: { max: 0.1, recover: 0.1 },
    limit: 120, // guards still standing then withdraw
  },
  body: {
    hp: PART_HP,
    hitShare: { head: 8, chest: 35, stomach: 15, armL: 10, armR: 10, legL: 11, legR: 11 },
    bleedRate: [0, 1, 2.5], // HP per second: none, light, heavy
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
    wellDown: 0.75, // share of all HP below which home offers a medkit, even one still to be bought
    medkit: 100, // HP restored
    surgeryMax: 0.6, // share of the original max HP a repaired part has
    surgeryHp: 1,
    painkiller: 240,
    treatTime: { tourniquet: 3, bandage: 2, medkit: 5, surgery: 8, splint: 5, painkiller: 2 },
    home: {
      refill: 10 * 60, // empty to full HP
      mend: 7 * 60, // fractures and zeroed parts
      supplies: 50, // food and water rise to this
    },
  },
  // Placing containers and guard groups, in map units. `edge` is the margin inside an area, `gap` the
  // distance aimed for between centres; if `tries` spots all miss it, the roomiest one is used.
  world: {
    containers: { edge: 3, gap: 16, tries: 100 },
    groups: { edge: 6, gap: 23, tries: 100 },
  },
  loot: {
    sparseItems: [0, 2], // how many things are in a nearly empty container
    luckPerRarity: 1.5, // weight x (1 + luck x rarity x this)
    // Chances per container type of each kind of supply, on top of its loot.
    supplies: {
      locker: { ammo: 0.16, mag: 0.05, med: 0.06 },
      crate: { ammo: 0.06, mag: 0.025, med: 0.05 },
      shelf: { med: 0.02 },
    },
    matchGun: 0.5, // share of ammo and magazine rolls that fit a carried gun
    // The rest follow the side holding the area. Shells have no magazines.
    sideAmmo: {
      valu: { pistol: 3, cell: 1 },
      directorate: { light: 3, heavy: 1, shell: 2 },
    },
    rounds: { pistol: [4, 12], light: [6, 16], heavy: [3, 8], shell: [3, 8] }, // loose stacks
    extendedMag: 1 / 8,
    guardMag: 0.1, // chance a guard with pistol, light or heavy ammo also drops a magazine
    minLoad: 0.25, // least share of its size in a found gun, magazine or cell
    meds: { bandage: 5, splint: 2, painkiller: 2, tourniquet: 2, medkit: 1.5, surgery: 0.3 },
    gearChance: 0.0049, // times the container's `gear`
    equipmentRarity: [62, 26, 9, 3],
    areaRarity: 0.25, // Rare and Epic weight grows by this per area
    levelReach: 4, // guns and gear may be this many levels above the area
  },
  danger: {
    // At 0.9 to 1.1, a healthy runner with the free kit, which has no armor, loses more than half the fights, and one
    // with an assault rifle and level 1 gear about 1 in 28. Measured by fighting every group within that range that
    // `buildWorld` placed, on 48,000 maps for the kit and 6,000 for the other, without meds. An area is several fights
    // in a row.
    scale: 1.6,
    guardDamage: 1, // share of the guards' full damage expected over the whole fight
    minThrough: 0.05, // least share of a guard's damage that armor lets through
    min: 0.001,
    max: 1000,
  },
  // Seconds to load one round into a magazine or a shotgun's tube by hand, on runs and at home, before Mag loading.
  loadRound: { pistol: 0.3, light: 0.35, heavy: 0.5, shell: 0.5 },
  // Times are in seconds, distances in map units.
  run: {
    walk: 4.5, // units per second
    notice: 9, // how close a guard group notices the runner
    eat: 1, // per item
    // With wounds they cannot treat, a runner stops loading once a gun or a spare magazine for it holds this share of
    // a full load, and at least one shot. Up to a whole load, survival was the same, so it is the lowest: one shot.
    woundedLoad: 0,
    exfil: 5,
    look: 1, // how often a walking runner checks for wounds, hunger and reasons to leave
    detour: 12, // how far from the way out a container may be
    eatBelow: 40, // food or water
    leaveBelow: 20, // food or water, with nothing left that refills it
    dangerLimit: 1, // areas above this are skipped
    // Below this share of all health, with every medkit they packed used up, the runner takes on less danger:
    // `limit` is used in place of `dangerLimit`, also for the area they are in.
    worn: { health: 0.85, limit: 0.7 },
    // On the way out the runner goes round guards. Someone who is not out by then walks straight to the exit.
    wayOut: {
      margin: 2, // kept beyond `notice`
      spare: 0.75, // more of it when choosing a way, so that it stays free for longer
      alarm: 1.5, // guards this close beyond `notice` make them drop what they are doing
      limit: 90, // seconds
      meeting: 1000, // units of walking that meeting guards of no danger is worth avoiding
    },
    // Turning back within this much walking is straight back: nothing can be reached sooner. That is with 0.1 s to
    // spare at the last level of Endurance, so a faster `walk` in SKILLS means less here.
    straightBack: 2.8,
  },
  // Guards walk about near their post, but not in inner rooms. The walk is always shorter than `every`, and a pause makes up the rest.
  patrol: {
    roam: 3.5, // how far from the post
    speed: 0.8, // units per second
    every: 14, // seconds from one pause to the next
    edge: 2, // kept from the edge of the area
    apart: 1.4, // guards from the middle of their group
    lag: 0.4, // seconds each guard is behind the one before
  },
  // Inner rooms. Who goes deeper "when healthy" has at least the share `health` of all health. Why a door is skipped is
  // the Now line for `tell` seconds of walking.
  deeper: { health: 0.5, tell: 4 },
  // Distances at their walls: how far the runner steps off a door before turning, and how wide they go round a corner.
  doors: { step: 1.5, corner: 1 },
  // Searching: seconds before gear, arm injuries and the Loot speed skill.
  search: {
    open: 1.5,
    identify: [0.75, 0.75, 1.1, 1.7, 2.4], // by rarity
    maxHeight: 4, // rows a container's grid may grow to
    openShare: 0.2, // how much of the ring on the map opening fills
  },
  xp: {
    level: { base: 100, power: 1.4 }, // level N costs base x N^power
    container: 3,
    richContainer: { safe: 10, cache: 10 },
    item: [1, 5, 12, 30, 80], // by rarity
    firstFind: 1, // times the item's XP, on top of it
    extract: 17,
    streak: 0.1, // added share of the extraction XP per run in a row
    streakMax: 2, // most the streak can multiply it by
    read: 3, // times a book's XP for reading it at home
    study: 4.5, // the same for art and relics
  },
  streakCoins: { every: 3, coins: 1 }, // ghost coins paid each time the streak reaches a multiple of `every`
  cellCharge: 600, // seconds to charge an empty cell
  deathHp: 0.5, // share of full HP the runner comes home with
  start: { cash: 50, leaveAt: 35, deeper: 'healthy' },
  leaveAtMax: 90, // highest "head out when hurt" setting, a percentage
  againHealth: 0.7, // share of all HP needed before running again
  shop: {
    equipmentDelay: [0, 3], // levels after an item's own that each rarity opens at, from Common
    items: [
      'r_pistol', 'r_light', 'r_heavy', 'r_shell',
      'm_pistol', 'm_light', 'm_heavy', 'm_pistol_x', 'm_light_x', 'm_heavy_x', 'cell',
      'bandage', 'tourniquet', 'splint', 'medkit', 'painkiller', 'surgery',
      'water', 'juice', 'canteen', 'bread', 'beans', 'sardines',
    ],
  },
  // Passing real time. Times are in seconds.
  clock: {
    maxOpenGap: 90, // a longer gap in an open tab means the device was asleep
    maxAway: 7 * 24 * 3600, // the most rest one gap gives
    againEvery: 1, // how often run again is tried at home
  },
  badSaves: 5, // unreadable saves kept before the last is replaced
  // What is packed when no loadout is saved.
  defaultLoadout: {
    spareMags: 2, // per gun
    roundStacks: 1, // of loose rounds, per kind
    meds: ['tourniquet', 'medkit', 'bandage', 'splint', 'painkiller', 'surgery'], // one of each, in this order
  },
  // The free kit: Common equipment by slot, and how many of each supply.
  kit: {
    guns: { sidearm: 'pistol' },
    gear: { backpack: 'backpack1', boots: 'boots1' },
    rig: { r_pistol: 36, bandage: 1 },
    pack: { water: 1, bread: 1 },
  },
};
