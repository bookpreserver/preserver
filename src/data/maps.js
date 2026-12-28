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
          fuel: 4, wire: 4, beans: 40, bread: 40, rice: 14, coffee: 5, choc: 1, ramen: 25, sardines: 18,
          oats: 20, spam: 5, coin: 3, phone: 4, scrapm: 8, cloth: 8, spud: 5, cseed: 5, water: 25, juice: 12,
        },
        guards: [3, 4, 1, 1, { contractor: 3, drone: 3 }],
      },
      {
        id: 'gallery', name: 'Shuttered gallery', place: 'the gallery', side: 'valu', level: 2,
        rect: [84, 7.5, 60, 30],
        containers: { case: 7, crate: 3, cabinet: 1, register: 1 },
        loot: {
          sketch: 40, poster: 30, oil: 20, bust: 6, glass: 4, photo: 30, woodcut: 18, vase: 12, zine: 15,
          icon: 4, sculpt: 3, cloth: 6, scrapm: 4,
        },
        guards: [3, 4, 2, 2, { contractor: 3, drone: 3, hound: 2, shieldc: 0.5 }],
      },
      {
        id: 'depot', name: 'Ration Depot 7', place: 'Depot 7', side: 'directorate', level: 4,
        rect: [6, 54, 54, 27],
        containers: { crate: 8, locker: 3, shelf: 3, safe: 1 },
        loot: {
          gparts: 2, gel: 1, badge: 2, fuel: 8, wire: 3, beans: 20, rice: 30, coffee: 25, choc: 12, honey: 10,
          orange: 3, spam: 18, mre: 15, tea: 12, spices: 6, cheese: 6, wine: 4, seeds: 2, saffron: 1, cloth: 8,
          chems: 5, tseed: 4, cseed: 4, herbs: 1, water: 10,
        },
        guards: [3, 4, 2, 3, { enforcer: 4, riot: 1.5 }],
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
  shelf: { name: 'Shelf', search: 0.6, bias: { food: 1.6, book: 1.6, seed: 1.3 }, items: 1, gear: 1, gun: 0 },
  crate: { name: 'Crate', search: 1, bias: { food: 1.5, mat: 2, seed: 1.5 }, items: 1, gear: 1, gun: 0 },
  register: { name: 'Register', search: 0.8, bias: { relic: 1.5, tech: 1.3 }, items: 1, gear: 1, gun: 0, cash: [6, 24] },
  locker: { name: 'Locker', search: 1.1, bias: { tech: 1.6, mat: 1.6 }, items: 1, gear: 3, gun: 0.06 },
  cabinet: { name: 'File cabinet', search: 1, bias: { book: 2, tech: 1.3 }, items: 1, gear: 1, gun: 0 },
  case: { name: 'Display case', search: 1.3, bias: { art: 2, relic: 2 }, items: 1, luck: 0.3, gear: 1, gun: 0 },
  safe: { name: 'Safe', search: 2.2, bias: {}, items: 2, luck: 0.8, gear: 4, gun: 0.15, cash: [20, 90], coins: [1, 3] },
  cache: { name: 'Hidden cache', search: 1.4, bias: {}, items: 2, luck: 0.5, gear: 2, gun: 0 },
};
