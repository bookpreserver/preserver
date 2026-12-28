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
    minShells: 2, // loaded before firing a shotgun that ran dry, with no other gun ready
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
};
