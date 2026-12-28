// Maps and containers.
// Area `rect` is [x, y, width, height] in map units.
// Area `guards` is [minGroups, maxGroups, minSize, maxSize, weights].
// Area `place` is its short name in "a locker in ValuMart".
// Area `stocks` is an item type that at least one of its containers always holds.

export const MAPS = {
  blocks: {
    id: 'blocks',
    name: 'Market blocks',
    w: 150,
    h: 90,
    exit: [72, 46.5],
    areas: [
      {
        id: 'valu', name: 'ValuMart ruins', place: 'ValuMart', side: 'valu', level: 1,
        rect: [6, 7.5, 54, 33],
        stocks: 'drink',
        containers: { shelf: 7, crate: 4, register: 3, locker: 1 },
        loot: {
          beans: 65, bread: 65, ramen: 45, phone: 2, scrapm: 15, cloth: 15, water: 35, juice: 5, spam: 8, coffee: 5, walkie: 4,
        },
        guards: [6, 7, 1, 1, { contractor: 5, drone: 6 }],
      },
      {
        id: 'gallery', name: 'Shuttered gallery', place: 'the gallery', side: 'valu', level: 2,
        rect: [84, 7.5, 60, 30],
        containers: { case: 7, crate: 3, cabinet: 1, register: 1 },
        loot: {
          cloth: 90, scrapm: 70, gparts: 45, kevf: 12, sketch: 8, poster: 7, photo: 6, zine: 5, coin: 4, cassette: 4, oil: 9,
          woodcut: 8, vase: 7, vinyl: 6, camera: 5, radio: 6, typew: 5, globe: 5, walkie: 10, bust: 3, glass: 3, icon: 3,
          sculpt: 2, watch: 3, gramo: 2, mbox: 3, film: 2, laptop: 4, gpu: 3, jammer: 3, satphone: 1.2, tele: 1, ballot: 1,
          tapestry: 1, master: 0.8, moonrock: 0.2, sunflower: 0.2, mural: 0.2,
        },
        guards: [5, 6, 2, 2, { contractor: 3, drone: 2.5, hound: 3, shieldc: 0.6 }],
      },
      {
        id: 'depot', name: 'Ration Depot 7', place: 'Depot 7', side: 'directorate', level: 4,
        rect: [6, 54, 54, 27],
        containers: { crate: 8, locker: 3, shelf: 3, safe: 1 },
        loot: {
          beans: 25, oats: 20, sardines: 15, spud: 8, cseed: 8, fuel: 20, wire: 12, water: 15, paper: 10, cloth: 25, rice: 30, coffee: 14, spam: 18, mre: 14, tea: 10,
          tomato: 6, chems: 14, gparts: 12, powder: 10, tseed: 8, news: 6, poetry: 6, chem: 5, manual: 5, cookbook: 5,
          kevf: 18, choc: 8, honey: 8, spices: 8, cheese: 8, wine: 8, berryr: 6, herbs: 6, history: 6, encyc: 6, samizdat: 6,
          shakes: 5, origin: 5, gel: 5, press: 3, orange: 2, seeds: 2, saffron: 2, firsted: 1.5, gray: 1.5,
          whisky: 0.3, diary: 0.2, gutenberg: 0.2,
        },
        guards: [5, 6, 2, 3, { enforcer: 3, riot: 1.5 }],
      },
      {
        id: 'culture', name: 'Ministry of Culture vaults', place: 'the Ministry vaults', side: 'directorate', level: 12,
        rect: [87, 51, 57, 30],
        containers: { case: 7, safe: 3, crate: 3, locker: 1 },
        loot: {
          scope: 1, wire: 2, oil: 25, bust: 25, glass: 22, mbox: 8, master: 10, mural: 2, icon: 15, sculpt: 15,
          tapestry: 10, vase: 10, globe: 8, tele: 4, sunflower: 1, whisky: 1, kevf: 2, crocus: 0.5,
        },
        guards: [4, 5, 3, 4, { enforcer: 3, riot: 2, marksman: 1.5, medic: 1 }],
      },
    ],
  },
};

// grid: [width, height] in squares, which can get more rows. bias: loot weight multiplier by item type. items: finds per search.
// luck: added loot luck. gear: gear chance multiplier. gun: gun chance. cash, coins: [min, max].
export const CONTAINERS = {
  shelf: { name: 'Shelf', grid: [5, 2], bias: { food: 1.6, book: 1.6, seed: 1.3 }, items: 1, gear: 1, gun: 0 },
  crate: { name: 'Crate', grid: [5, 4], bias: { food: 1.5, mat: 2, seed: 1.5 }, items: 1, gear: 1, gun: 0 },
  register: { name: 'Register', grid: [3, 2], bias: { relic: 1.5, tech: 1.3 }, items: 1, gear: 1, gun: 0, cash: [90, 200] },
  locker: { name: 'Locker', grid: [5, 4], bias: { tech: 1.6, mat: 1.6 }, items: 1, gear: 3, gun: 0.06 },
  cabinet: { name: 'File cabinet', grid: [4, 3], bias: { book: 2, tech: 1.3 }, items: 1, gear: 1, gun: 0 },
  case: { name: 'Display case', grid: [5, 3], bias: { art: 2, relic: 2 }, items: 1, luck: 0.3, gear: 1, gun: 0 },
  safe: { name: 'Safe', grid: [5, 3], bias: {}, items: 2, luck: 0.8, gear: 4, gun: 0.15, cash: [200, 500], coins: [1, 3] },
  // For a later step: no area has one yet.
  cache: { name: 'Hidden cache', grid: [5, 3], bias: {}, items: 2, luck: 0.5, gear: 2, gun: 0 },
};

// What guards drop is searched like a container.
export const DROPS = { name: 'Dropped by guards', grid: [4, 2] };
