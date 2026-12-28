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
          beans: 70, bread: 70, ramen: 50, phone: 2, scrapm: 14, cloth: 14, water: 35, juice: 5,
        },
        guards: [6, 7, 1, 1, { contractor: 5, drone: 6 }],
      },
      {
        id: 'gallery', name: 'Shuttered gallery', place: 'the gallery', side: 'valu', level: 2,
        rect: [84, 7.5, 60, 30],
        containers: { case: 7, crate: 3, cabinet: 1, register: 1 },
        loot: {
          cloth: 25, gparts: 25, kevf: 30, sketch: 8, poster: 6, photo: 6, zine: 4, coin: 3, cassette: 3, oil: 14, woodcut: 12,
          vase: 10, vinyl: 10, camera: 8, radio: 8, typew: 7, globe: 7, walkie: 7, bust: 8, glass: 7, icon: 7, sculpt: 6,
          watch: 7, gramo: 6, mbox: 5, film: 5, laptop: 5, gpu: 5, jammer: 4, satphone: 5, tele: 5, ballot: 5, tapestry: 5,
          master: 4, moonrock: 0.8, sunflower: 0.8, mural: 0.8,
        },
        guards: [5, 6, 2, 2, { contractor: 3, drone: 2.5, hound: 3, shieldc: 0.6 }],
      },
      {
        id: 'depot', name: 'Ration Depot 7', place: 'Depot 7', side: 'directorate', level: 4,
        rect: [6, 54, 54, 27],
        containers: { crate: 8, locker: 3, shelf: 3, safe: 1 },
        loot: {
          rice: 25, coffee: 15, spam: 14, mre: 14, tea: 10, tomato: 6, water: 10, paper: 4,
          kevf: 20, gparts: 10, powder: 8, chems: 10, berryr: 6, news: 8, poetry: 8, chem: 7, manual: 6, cookbook: 4, tseed: 4,
          choc: 9, honey: 8, spices: 7, cheese: 7, wine: 6, history: 7, encyc: 6, samizdat: 6, shakes: 5, origin: 5, gel: 3,
          herbs: 6, orange: 6, seeds: 6, saffron: 6, firsted: 6, gray: 6, press: 3, whisky: 1, diary: 1, gutenberg: 1,
        },
        guards: [5, 6, 3, 3, { enforcer: 3, riot: 1.5 }],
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

// search: time multiplier. bias: loot weight multiplier by item type. items: finds per search.
// luck: added loot luck. gear: gear chance multiplier. gun: gun chance. cash, coins: [min, max].
export const CONTAINERS = {
  shelf: { name: 'Shelf', search: 0.8, bias: { food: 1.6, book: 1.6, seed: 1.3 }, items: 1, gear: 1, gun: 0 },
  crate: { name: 'Crate', search: 1, bias: { food: 1.5, mat: 2, seed: 1.5 }, items: 1, gear: 1, gun: 0 },
  register: { name: 'Register', search: 0.8, bias: { relic: 1.5, tech: 1.3 }, items: 1, gear: 1, gun: 0, cash: [90, 200] },
  locker: { name: 'Locker', search: 1.1, bias: { tech: 1.6, mat: 1.6 }, items: 1, gear: 3, gun: 0.06 },
  cabinet: { name: 'File cabinet', search: 1, bias: { book: 2, tech: 1.3 }, items: 1, gear: 1, gun: 0 },
  case: { name: 'Display case', search: 0.9, bias: { art: 2, relic: 2 }, items: 1, luck: 0.3, gear: 1, gun: 0 },
  safe: { name: 'Safe', search: 1.8, bias: {}, items: 2, luck: 0.8, gear: 4, gun: 0.15, cash: [100, 300], coins: [1, 3] },
  cache: { name: 'Hidden cache', search: 1.4, bias: {}, items: 2, luck: 0.5, gear: 2, gun: 0 },
};
