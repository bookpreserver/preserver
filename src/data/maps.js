// Maps and containers.
// Area `rect` is [x, y, width, height] in map units.
// Area `guards` is [minGroups, maxGroups, minSize, maxSize, weights].
// Area `place` is its short name in "a locker in ValuMart".
// Area `stocks` is an item type that at least one of its containers always holds.

export const MAPS = {
  blocks: {
    id: 'blocks',
    name: 'Market blocks',
    w: 400,
    h: 240,
    exit: [191, 122],
    areas: [
      {
        id: 'valu', name: 'ValuMart ruins', place: 'ValuMart', side: 'valu', level: 1,
        rect: [13, 15, 163, 96],
        stocks: 'drink',
        containers: { shelf: 11, crate: 7, register: 2, locker: 2 },
        loot: {
          cloth: 52, scrapm: 21, wire: 20, beans: 22, bread: 27, ramen: 15, water: 11, oats: 3.5, phone: 0.5, juice: 0.8, spam: 2.3, coffee: 1.1, walkie: 0.6,
        },
        guards: [6, 7, 1, 1, { contractor: 5, drone: 6 }],
      },
      {
        id: 'gallery', name: 'Shuttered gallery', place: 'the gallery', side: 'valu', level: 2,
        rect: [216, 15, 171, 87],
        containers: { case: 8, crate: 3, cabinet: 1, register: 1 },
        loot: {
          cloth: 580, wire: 210, scrapm: 50, paper: 7, coin: 4, sketch: 1.8, poster: 1.8, photo: 1.8, zine: 1.8, cassette: 4.5,
          gparts: 38, walkie: 6, camera: 1.8, woodcut: 1.8, vase: 1.8, vinyl: 1.4, radio: 1.6, typew: 0.9, globe: 0.9, oil: 0.9,
          kevf: 2.3, bust: 0.55, glass: 0.5, icon: 0.5, sculpt: 0.65, watch: 1.1, gramo: 0.32, mbox: 1, film: 0.47, laptop: 0.65, gpu: 0.65, jammer: 1,
          satphone: 0.33, tele: 0.28, ballot: 0.24, tapestry: 0.17, master: 0.13, moonrock: 0.04, sunflower: 0.03, mural: 0.03,
        },
        guards: [6, 6, 2, 2, { contractor: 3, drone: 2.5, hound: 3, shieldc: 0.6 }],
      },
      {
        id: 'depot', name: 'Ration Depot 7', place: 'Depot 7', side: 'directorate', level: 4,
        rect: [13, 141, 163, 84],
        containers: { crate: 10, locker: 3, shelf: 3, safe: 1 },
        loot: {
          cloth: 270, wire: 180, scrapm: 110, beans: 90, sardines: 80, spud: 60, cseed: 60, water: 30, oats: 24, fuel: 24, paper: 16,
          gparts: 17, powder: 15, tseed: 10, tea: 7, coffee: 7, spam: 9, tomato: 7, mre: 6, chems: 5, rice: 5,
          news: 1.6, poetry: 1.6, chem: 1.6, manual: 1.6, cookbook: 1.6,
          kevf: 2.6, choc: 4.2, honey: 4.2, spices: 4.2, cheese: 1, wine: 1.2, berryr: 2.4, herbs: 2.4, history: 1, encyc: 1, samizdat: 1,
          shakes: 0.8, origin: 0.8, gel: 1.9, press: 0.5, orange: 0.4, seeds: 0.6, saffron: 0.7, firsted: 0.4, gray: 0.4,
          whisky: 0.1, diary: 0.08, gutenberg: 0.08,
        },
        guards: [4, 5, 2, 3, { enforcer: 3, riot: 1.5 }],
      },
      {
        id: 'culture', name: 'Ministry of Culture vaults', place: 'the Ministry vaults', side: 'directorate', level: 12,
        rect: [223, 135, 164, 90],
        containers: { case: 9, safe: 2, crate: 3, locker: 1 },
        loot: {
          cloth: 545, wire: 218, scrapm: 158, paper: 30, coin: 13, scope: 2, oil: 8.5, bust: 10.7, glass: 9.7, mbox: 9.3, master: 5.75, mural: 0.98, icon: 8.3, sculpt: 10.7,
          tapestry: 4.7, vase: 6, globe: 3.5, tele: 3.6, sunflower: 0.56, whisky: 0.64, kevf: 3, crocus: 1.6,
        },
        guards: [4, 4, 3, 4, { enforcer: 3, riot: 2, marksman: 1.5, medic: 1 }],
      },
    ],
  },
};

// grid: [width, height] in squares, which can get more rows. bias: loot weight multiplier by item type.
// items: [fewest, most] things inside. sparse: chance that it is nearly empty instead, with `loot.sparseItems` things.
// luck: added loot luck. gear: gear chance multiplier. gun: gun chance. cash, coins: [min, max].
export const CONTAINERS = {
  shelf: { name: 'Shelf', grid: [5, 2], bias: { food: 1.6, book: 1.6, seed: 1.3 }, items: [3, 6], sparse: 0.08, gear: 1, gun: 0 },
  crate: { name: 'Crate', grid: [5, 4], bias: { food: 1.5, mat: 2, seed: 1.5 }, items: [4, 6], sparse: 0.08, gear: 1, gun: 0 },
  register: { name: 'Register', grid: [3, 2], bias: { relic: 1.5, tech: 1.3 }, items: [3, 6], sparse: 0.08, gear: 1, gun: 0, cash: [50, 110] },
  locker: { name: 'Locker', grid: [5, 4], bias: { tech: 1.6, mat: 1.6 }, items: [4, 6], sparse: 0.08, gear: 3, gun: 0.03 },
  cabinet: { name: 'File cabinet', grid: [4, 3], bias: { book: 2, tech: 1.3 }, items: [4, 6], sparse: 0.08, gear: 1, gun: 0 },
  case: { name: 'Display case', grid: [5, 3], bias: { art: 2, relic: 2 }, items: [4, 6], sparse: 0.08, luck: 0.3, gear: 1, gun: 0 },
  safe: { name: 'Safe', grid: [5, 3], bias: {}, items: [4, 6], sparse: 0, luck: 0.8, gear: 4, gun: 0.09, cash: [190, 450], coins: [1, 3] },
  // For a later step: no area has one yet.
  cache: { name: 'Hidden cache', grid: [5, 3], bias: {}, items: [4, 6], sparse: 0, luck: 0.5, gear: 2, gun: 0 },
};

// What guards drop is searched like a container.
export const DROPS = { name: 'Dropped by guards', grid: [4, 2] };
