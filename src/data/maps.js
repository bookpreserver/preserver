// Maps and containers.
// Area `rect` is [x, y, width, height] in map units.
// Area `guards` is [minGroups, maxGroups, minSize, maxSize, weights].
// Area `place` is its short name in "a locker in ValuMart".
// Area `stocks` is an item type that at least one of its containers always holds.

// The streets are wide enough that no container across them is within `run.detour` of the way to the exit.

export const MAPS = {
  blocks: {
    id: 'blocks',
    name: 'Market blocks',
    w: 144,
    h: 94,
    exit: [72, 47],
    areas: [
      {
        id: 'valu', name: 'ValuMart ruins', place: 'ValuMart', side: 'valu', level: 1,
        rect: [4, 5, 58, 36],
        stocks: 'drink',
        containers: { shelf: 7, crate: 5, register: 1, locker: 1 },
        loot: {
          cloth: 130, wire: 40, beans: 50, bread: 68, scrapm: 4, water: 8, ramen: 0.6, juice: 0.4, phone: 0.1, spam: 1.2, walkie: 2.2, choc: 0.084, jammer: 0.189,
        },
        guards: [5, 5, 1, 1, { contractor: 8, drone: 3 }],
      },
      {
        id: 'gallery', name: 'Shuttered gallery', place: 'the gallery', side: 'valu', level: 2,
        rect: [82, 5, 58, 36],
        containers: { case: 5, crate: 3, locker: 1, register: 1 },
        loot: {
          cloth: 560, wire: 240, scrapm: 60, coin: 3, sketch: 1, poster: 1, photo: 1, zine: 1, cassette: 3, gparts: 14.7, walkie: 1.47, camera: 0.218, woodcut: 0.218, vase: 0.218,
          vinyl: 0.147, radio: 0.147, typew: 0.11, globe: 0.11, oil: 0.11, kevf: 0.423, watch: 0.1, mbox: 0.1, jammer: 0.15, bust: 0.0188, glass: 0.0188, icon: 0.0188, sculpt: 0.0374, gramo: 0.0124,
          film: 0.0188, laptop: 0.0251, gpu: 0.0251, satphone: 0.0251, tele: 0.0226, ballot: 0.0125, tapestry: 0.00754, master: 0.0063, moonrock: 0.00435, sunflower: 0.00145, mural: 0.00291,
        },
        guards: [3, 3, 1, 1, { drone: 7, contractor: 3, hound: 1.5, shieldc: 0.5 }],
      },
      {
        id: 'depot', name: 'Ration Depot 7', place: 'Depot 7', side: 'directorate', level: 4,
        rect: [4, 53, 58, 36],
        containers: { crate: 4, locker: 2, shelf: 4, cabinet: 1, safe: 1 },
        loot: {
          cloth: 513, sardines: 170, wire: 140, beans: 65, cseed: 54, scrapm: 20, spud: 11.2, water: 8, fuel: 3, rice: 1.79, oats: 9, paper: 3, gparts: 20.2, powder: 17.8,
          tseed: 7.55, tea: 5.07, coffee: 5.07, spam: 7.55, tomato: 5.07, mre: 5.07, chems: 2.53, news: 1.01, poetry: 1.01, chem: 1.01, manual: 1.01, cookbook: 1.01, choc: 20.8, honey: 20.8,
          spices: 18.2, kevf: 7.42, berryr: 5.96, herbs: 5.96, wine: 2.32, cheese: 1.39, gel: 3.25, history: 1.39, encyc: 1.39, samizdat: 1.39, shakes: 1.39, origin: 1.39, press: 0.691, orange: 1.28,
          seeds: 2.26, saffron: 2.56, firsted: 1.28, gray: 1.28, whisky: 0.429, diary: 0.247, gutenberg: 0.247,
        },
        guards: [7, 7, 2, 2, { enforcer: 6, riot: 0.3 }],
      },
      {
        id: 'culture', name: 'Ministry of Culture vaults', place: 'the Ministry vaults', side: 'directorate', level: 12,
        rect: [82, 53, 58, 36],
        containers: { case: 4, safe: 2, crate: 3, locker: 2, cabinet: 2 },
        loot: {
          cloth: 545, wire: 218, scrapm: 158, paper: 30, coin: 13, scope: 1.54, oil: 11, bust: 8.26, glass: 7.53, mbox: 7.16, master: 4.06, mural: 0.641, icon: 6.43, sculpt: 8.26,
          tapestry: 3.3, vase: 7.88, globe: 4.56, tele: 2.55, sunflower: 0.367, whisky: 0.42, kevf: 2.33, crocus: 1.11,
        },
        guards: [4, 4, 2, 3, { enforcer: 5, riot: 1.5, marksman: 0.8, medic: 0.6 }],
      },
    ],
  },
};

// grid: [width, height] in squares, which can get more rows. bias: loot weight multiplier by item type.
// items: [fewest, most] things inside. sparse: chance that it is nearly empty instead, with `loot.sparseItems` things.
// luck: added loot luck. gear: gear chance multiplier. gun: gun chance. cash, coins: [min, max].
export const CONTAINERS = {
  shelf: { name: 'Shelf', grid: [5, 2], bias: { food: 1.6, book: 1.6, seed: 1.3 }, items: [4, 6], sparse: 0.08, gear: 1, gun: 0 },
  crate: { name: 'Crate', grid: [5, 4], bias: { food: 1.5, mat: 2, seed: 1.5 }, items: [5, 6], sparse: 0.08, gear: 1, gun: 0 },
  register: { name: 'Register', grid: [3, 2], bias: { relic: 1.5, tech: 1.3 }, items: [3, 6], sparse: 0.08, gear: 1, gun: 0, cash: [50, 110] },
  locker: { name: 'Locker', grid: [5, 4], bias: { tech: 1.6, mat: 1.6 }, items: [4, 6], sparse: 0.08, gear: 3, gun: 0.022 },
  cabinet: { name: 'File cabinet', grid: [4, 3], bias: { book: 2, tech: 1.3 }, items: [4, 6], sparse: 0.08, gear: 1, gun: 0 },
  case: { name: 'Display case', grid: [5, 3], bias: { art: 2, relic: 2 }, items: [4, 6], sparse: 0.08, luck: 0.3, gear: 1, gun: 0 },
  safe: { name: 'Safe', grid: [5, 3], bias: {}, items: [4, 6], sparse: 0, luck: 0.8, gear: 4, gun: 0.085, cash: [130, 320], coins: [1, 3] },
  // For a later step: no area has one yet.
  cache: { name: 'Hidden cache', grid: [5, 3], bias: {}, items: [4, 6], sparse: 0, luck: 0.5, gear: 2, gun: 0 },
};

// What guards drop is searched like a container.
export const DROPS = { name: 'Dropped by guards', grid: [4, 2] };
