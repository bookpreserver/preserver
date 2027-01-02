// Maps and containers.
// Area `rect` is [x, y, width, height] in map units.
// Area `guards` is [minGroups, maxGroups, minSize, maxSize, weights].
// Area `place` is its short name in "a locker in ValuMart".
// Area `stocks` is an item type that at least one of its containers always holds.
// Area `finds` is how many finds its locked containers have, in place of the one in LOCKED.
// `ground` is the part of the map that everything but inner rooms is on, and `bounds` all of it, with them. Both are
// [x, y, width, height], like `rect`, and `bounds` starts above 0.

// Inner rooms are built on to the back of an area's floor, the area's `rect`. `door` is where they are entered, [x, y] in
// a wall. It takes `need` of the item `piece` to open, and [min, max] `spare` ones are hidden too. Those lie in `from`:
// 'area', or the id of the room before this one. `containers`, `guards` and `loot` are as for an area, but nothing in a
// room is locked: its door is the lock. The guards stand in the middle, and the containers in some of the `spots`.

// The streets are wide enough that no container across them is within `run.detour` of the way to the exit.

export const MAPS = {
  blocks: {
    id: 'blocks',
    name: 'Market blocks',
    ground: [0, 0, 144, 94],
    bounds: [0, -4, 144, 105],
    exit: [72, 47],
    areas: [
      {
        id: 'valu', name: 'ValuMart ruins', place: 'ValuMart', side: 'valu', level: 1,
        rect: [4, 5, 58, 36],
        stocks: 'drink',
        containers: { shelf: 7, crate: 5, register: 1, locker: 1 },
        loot: {
          cloth: 130, wire: 40, beans: 50, bread: 68, scrapm: 4, water: 8, ramen: 0.6, juice: 0.4, phone: 0.1, spam: 1.2, walkie: 0.5,
          choc: 1.25, honey: 0.9, spices: 0.6, cheese: 0.3, wine: 0.3, jammer: 0.1,
        },
        guards: [5, 5, 1, 1, { contractor: 9, drone: 2 }],
        rooms: [
          {
            id: 'office', name: 'Manager\'s office', rect: [22, -3, 20, 9], door: [32, 6], piece: 'halfcard', need: 2, spare: [1, 2], from: 'area',
            spots: [[24.2, -0.8], [39.8, -0.8], [24.2, 3.8], [39.8, 3.8]],
            containers: { safe: 1, register: 1, cabinet: 1 },
            guards: [1, 1, 2, 2, { drone: 3, contractor: 1 }],
            loot: { choc: 10, honey: 8, cheese: 6, wine: 6, coffee: 8, phone: 6, walkie: 6, camera: 4, jammer: 2, watch: 2, laptop: 1, whisky: 0.2 },
          },
        ],
      },
      {
        id: 'gallery', name: 'Shuttered gallery', place: 'the gallery', side: 'valu', level: 2,
        rect: [82, 5, 58, 36],
        containers: { case: 5, crate: 3, locker: 1, register: 1 },
        loot: {
          cloth: 560, wire: 240, scrapm: 60, coin: 3, sketch: 1, poster: 1, photo: 1, zine: 1, cassette: 3, gparts: 14.7, walkie: 1.47, camera: 0.218, woodcut: 0.218, vase: 0.218,
          vinyl: 0.147, radio: 0.147, typew: 0.11, globe: 0.11, oil: 0.11, kevf: 0.423, watch: 0.1, mbox: 0.4, jammer: 0.15, wine: 0.8, bust: 0.0188, glass: 0.0188, icon: 0.0188, sculpt: 0.0374, gramo: 0.0124,
          film: 0.0188, laptop: 0.0251, gpu: 0.0251, satphone: 0.0251, tele: 0.0226, ballot: 0.0125, tapestry: 0.00754, master: 0.0063, moonrock: 0.00435, sunflower: 0.00145, mural: 0.00291,
        },
        guards: [3, 3, 1, 1, { drone: 7, contractor: 3, hound: 1.5, shieldc: 0.5 }],
        rooms: [
          {
            id: 'collection', name: 'Private collection', rect: [100, -3, 22, 9], door: [111, 6], piece: 'artcard', need: 2, spare: [1, 2], from: 'area',
            spots: [[102.2, -0.8], [119.8, -0.8], [102.2, 3.8], [119.8, 3.8]],
            containers: { case: 3 },
            guards: [1, 1, 2, 2, { hound: 3, shieldc: 1 }],
            loot: {
              oil: 20, woodcut: 20, vase: 20, vinyl: 12, globe: 12, typew: 12, mbox: 6, bust: 4, glass: 4, icon: 4, sculpt: 4, film: 3, watch: 3, gramo: 2,
              ballot: 0.4, tele: 0.4, tapestry: 0.3, master: 0.3, mural: 0.05, sunflower: 0.05,
            },
          },
        ],
      },
      {
        id: 'depot', name: 'Ration Depot 7', place: 'Depot 7', side: 'directorate', level: 4,
        rect: [4, 53, 58, 36],
        containers: { crate: 4, locker: 2, shelf: 4, cabinet: 1, safe: 1 },
        finds: 3,
        loot: {
          cloth: 513, sardines: 170, wire: 140, beans: 65, cseed: 54, scrapm: 20, spud: 11.2, water: 8, fuel: 3, rice: 1.79, oats: 9, paper: 3, gparts: 12, powder: 10,
          tseed: 7.55, tea: 5.07, coffee: 5.07, spam: 7.55, tomato: 5.07, mre: 5.07, chems: 2.53, news: 1.01, poetry: 1.01, chem: 1.01, manual: 1.01, cookbook: 1.01, choc: 4, honey: 4.8,
          spices: 6.4, kevf: 4.9, berryr: 3.9, herbs: 3.9, wine: 1.5, cheese: 0.9, gel: 2.6, history: 1.75, encyc: 1.75, samizdat: 1.75, shakes: 1.75, origin: 1.75, press: 1.2, orange: 0.85,
          seeds: 1.5, saffron: 1.7, firsted: 0.85, gray: 0.85, whisky: 0.28, diary: 0.16, gutenberg: 0.16,
        },
        guards: [7, 7, 2, 2, { enforcer: 6, riot: 0.3 }],
        rooms: [
          {
            id: 'armory', name: 'Armory', rect: [8, 88, 24, 10], door: [20, 88], piece: 'fuse', need: 3, spare: [1, 2], from: 'area',
            spots: [[10.2, 90.2], [29.8, 90.2], [10.2, 95.8], [29.8, 95.8]],
            containers: { locker: 2, crate: 1, safe: 1 },
            guards: [1, 1, 3, 3, { enforcer: 4, riot: 1 }],
            loot: { gparts: 30, powder: 20, mre: 15, chems: 15, badge: 10, walkie: 10, kevf: 12, gel: 5, scope: 4, jammer: 3, gpu: 1, satphone: 0.3 },
          },
        ],
      },
      {
        id: 'culture', name: 'Ministry of Culture vaults', place: 'the Ministry vaults', side: 'directorate', level: 12,
        rect: [82, 53, 58, 36],
        containers: { case: 4, safe: 2, crate: 3, locker: 2, cabinet: 2 },
        loot: {
          cloth: 460, wire: 185, scrapm: 158, paper: 30, coin: 13, scope: 1.66, oil: 11, bust: 8.92, glass: 8.13, mbox: 7.73, master: 4.38, mural: 0.692, icon: 6.94, sculpt: 8.92,
          tapestry: 3.56, vase: 7.88, globe: 4.56, tele: 2.75, sunflower: 0.396, whisky: 0.454, kevf: 2.52, crocus: 1.2,
        },
        guards: [4, 4, 3, 3, { enforcer: 5, riot: 1.5, marksman: 0.8, medic: 0.6 }],
        rooms: [
          {
            id: 'evidence', name: 'Evidence room', rect: [88, 88, 24, 12], door: [100, 88], piece: 'seal', need: 3, spare: [1, 2], from: 'area',
            spots: [[90.2, 90.2], [109.8, 90.2], [90.2, 94], [90.2, 97.8], [109.8, 97.8]],
            containers: { locker: 2, cabinet: 1, safe: 1 },
            guards: [1, 1, 4, 4, { enforcer: 4, riot: 1 }],
            loot: {
              kevf: 20, scope: 12, gel: 10, jammer: 10, laptop: 8, gpu: 6, samizdat: 8, history: 6, film: 6, press: 6, glass: 6, sculpt: 6,
              satphone: 2, ballot: 2, firsted: 2, gray: 2,
            },
          },
          {
            id: 'archive', name: 'Black archive', rect: [112, 88, 24, 10], door: [112, 93], piece: 'akey', need: 1, spare: [0, 0], from: 'evidence',
            spots: [[114.2, 90.2], [133.8, 90.2], [114.2, 95.8], [118.2, 95.8], [129.8, 95.8], [133.8, 95.8]],
            containers: { case: 2, cabinet: 1, safe: 1 },
            guards: [1, 1, 1, 1, { warden: 1 }],
            loot: {
              bust: 10, glass: 10, icon: 10, sculpt: 10, press: 10, origin: 8, encyc: 8, master: 6, tapestry: 5, tele: 4, satphone: 4, ballot: 4, firsted: 4,
              gray: 4, mural: 0.8, sunflower: 0.6, moonrock: 0.4, gutenberg: 0.8, diary: 0.8,
            },
          },
        ],
      },
    ],
  },
};

// grid: [width, height] in squares, which can get more rows. bias: loot weight multiplier by item type.
// items: [fewest, most] things inside. sparse: chance that it is nearly empty instead, with `loot.sparseItems` things.
// lock: some are locked. luck: added loot luck. gear: gear chance multiplier. gun: gun chance. cash, coins: [min, max].
export const CONTAINERS = {
  shelf: { name: 'Shelf', grid: [5, 2], bias: { food: 1.6, book: 1.6, seed: 1.3 }, items: [4, 6], sparse: 0.08, gear: 1, gun: 0 },
  crate: { name: 'Crate', lock: true, grid: [5, 4], bias: { food: 1.5, mat: 2, seed: 1.5 }, items: [5, 6], sparse: 0.08, gear: 1, gun: 0 },
  register: { name: 'Register', lock: true, grid: [3, 2], bias: { relic: 1.5, tech: 1.3 }, items: [3, 6], sparse: 0.08, gear: 1, gun: 0, cash: [27, 68] },
  locker: { name: 'Locker', lock: true, grid: [5, 4], bias: { tech: 1.6, mat: 1.6 }, items: [4, 6], sparse: 0.08, gear: 3, gun: 0.0195 },
  cabinet: { name: 'File cabinet', lock: true, grid: [4, 3], bias: { book: 2, tech: 1.3 }, items: [4, 6], sparse: 0.08, gear: 1, gun: 0 },
  case: { name: 'Display case', lock: true, grid: [5, 3], bias: { art: 2, relic: 2 }, items: [4, 6], sparse: 0.08, luck: 0.3, gear: 1, gun: 0 },
  safe: { name: 'Safe', lock: true, grid: [5, 3], bias: {}, items: [4, 6], sparse: 0, luck: 0.8, gear: 4, gun: 0.11, cash: [155, 370], coins: [1, 3] },
  // For a later step: no area has one yet.
  cache: { name: 'Hidden cache', grid: [5, 3], bias: {}, items: [4, 6], sparse: 0, luck: 0.5, gear: 2, gun: 0 },
};

/**
 * Locked containers. `share`: how many of the kinds with a `lock` are. `finds`: how many things, each Uncommon or better,
 * one has on top of the usual; an area can have its own. `extra`: the chance of one more, a Rare one, by the rarity of the
 * tool that opens it. The bonus that every new Uncommon and Epic tool has adds 8% of it, so those give 0.216 and 0.972.
 */
export const LOCKED = { share: 0.2, finds: 1, extra: [0, 0.2, 0.6, 0.9] };

// What guards drop is searched like a container.
export const DROPS = { name: 'Dropped by guards', grid: [4, 2] };
