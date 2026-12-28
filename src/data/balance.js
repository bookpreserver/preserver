// Every tuning number, grouped by topic.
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
};
