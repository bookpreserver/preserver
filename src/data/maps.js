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
          cloth: 130, wire: 40, beans: 50, bread: 68, scrapm: 4, water: 8, ramen: 0.6, juice: 0.4, phone: 0.1, spam: 1.2, walkie: 2.2, choc: 0.2, jammer: 0.45,
        },
        guards: [4, 4, 1, 1, { contractor: 8, drone: 3 }],
      },
      {
        id: 'gallery', name: 'Shuttered gallery', place: 'the gallery', side: 'valu', level: 2,
        rect: [82, 5, 58, 36],
        containers: { case: 5, crate: 3, cabinet: 1, register: 1 },
        loot: {
          cloth: 560, wire: 240, scrapm: 60, coin: 3, sketch: 1, poster: 1, photo: 1, zine: 1, cassette: 3, gparts: 75, walkie: 7.5, camera: 1.12, woodcut: 1.12, vase: 1.12,
          vinyl: 0.75, radio: 0.75, typew: 0.562, globe: 0.562, oil: 0.562, kevf: 5.1, watch: 1.2, mbox: 1.2, jammer: 1.8, bust: 0.225, glass: 0.225, icon: 0.225, sculpt: 0.45, gramo: 0.15,
          film: 0.225, laptop: 0.3, gpu: 0.3, satphone: 0.24, tele: 0.216, ballot: 0.12, tapestry: 0.072, master: 0.06, moonrock: 0.03, sunflower: 0.01, mural: 0.02,
        },
        guards: [4, 4, 2, 3, { contractor: 5, drone: 2, hound: 2, shieldc: 0.6 }],
      },
      {
        id: 'depot', name: 'Ration Depot 7', place: 'Depot 7', side: 'directorate', level: 4,
        rect: [4, 53, 58, 36],
        containers: { crate: 4, locker: 2, shelf: 4, cabinet: 1, safe: 1 },
        loot: {
          cloth: 513, sardines: 170, wire: 140, beans: 65, cseed: 54, scrapm: 20, spud: 11.2, water: 8, fuel: 3, rice: 1.18, oats: 9, paper: 3, gparts: 13.3, powder: 11.7,
          tseed: 4.99, tea: 3.33, coffee: 3.33, spam: 4.99, tomato: 3.33, mre: 3.33, chems: 1.67, news: 0.665, poetry: 0.665, chem: 0.665, manual: 0.665, cookbook: 0.665, choc: 8.87, honey: 8.87,
          spices: 7.87, kevf: 3.16, berryr: 2.55, herbs: 2.55, wine: 0.983, cheese: 0.594, gel: 1.39, history: 0.594, encyc: 0.594, samizdat: 0.594, shakes: 0.594, origin: 0.594, press: 0.296, orange: 0.578,
          seeds: 1.01, saffron: 1.15, firsted: 0.578, gray: 0.578, whisky: 0.219, diary: 0.125, gutenberg: 0.125,
        },
        guards: [7, 7, 2, 2, { enforcer: 6, riot: 0.3 }],
      },
      {
        id: 'culture', name: 'Ministry of Culture vaults', place: 'the Ministry vaults', side: 'directorate', level: 12,
        rect: [82, 53, 58, 36],
        containers: { case: 4, safe: 2, crate: 3, locker: 2, cabinet: 2 },
        loot: {
          cloth: 545, wire: 218, scrapm: 158, paper: 30, coin: 13, scope: 1.43, oil: 11.9, bust: 7.6, glass: 6.94, mbox: 6.58, master: 3.95, mural: 0.616, icon: 5.91, sculpt: 7.6,
          tapestry: 3.22, vase: 8.48, globe: 4.92, tele: 2.46, sunflower: 0.353, whisky: 0.403, kevf: 2.14, crocus: 1.09,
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
  register: { name: 'Register', grid: [3, 2], bias: { relic: 1.5, tech: 1.3 }, items: [3, 6], sparse: 0.08, gear: 1, gun: 0, cash: [60, 130] },
  locker: { name: 'Locker', grid: [5, 4], bias: { tech: 1.6, mat: 1.6 }, items: [4, 6], sparse: 0.08, gear: 3, gun: 0.025 },
  cabinet: { name: 'File cabinet', grid: [4, 3], bias: { book: 2, tech: 1.3 }, items: [4, 6], sparse: 0.08, gear: 1, gun: 0 },
  case: { name: 'Display case', grid: [5, 3], bias: { art: 2, relic: 2 }, items: [4, 6], sparse: 0.08, luck: 0.3, gear: 1, gun: 0 },
  safe: { name: 'Safe', grid: [5, 3], bias: {}, items: [4, 6], sparse: 0, luck: 0.8, gear: 4, gun: 0.11, cash: [130, 320], coins: [1, 3] },
  // For a later step: no area has one yet.
  cache: { name: 'Hidden cache', grid: [5, 3], bias: {}, items: [4, 6], sparse: 0, luck: 0.5, gear: 2, gun: 0 },
};

// What guards drop is searched like a container.
export const DROPS = { name: 'Dropped by guards', grid: [4, 2] };
