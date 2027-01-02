import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS } from '../../src/data/items.js';
import { GUNS, GUN_PERKS } from '../../src/data/guns.js';
import { GEAR, GEAR_PERKS } from '../../src/data/gear.js';
import { GUARDS } from '../../src/data/guards.js';
import { MAPS, CONTAINERS, DROPS } from '../../src/data/maps.js';
import { SHAPES, shapeOf } from '../../src/data/shapes.js';
import { MASTERIES } from '../../src/data/skills.js';
import B from '../../src/data/balance.js';

const SLOTS = ['helmet', 'armor', 'rig', 'backpack', 'boots', 'tool'];
const AREAS = MAPS.blocks.areas;
const ROOMS = AREAS.flatMap(({ rooms }) => rooms);
const ids = (table) => Object.keys(table).sort();
const words = (text) => text.trim().split(/\s+/).sort();

test('every definition is filed under its own id and has a name', () => {
  for (const table of [ITEMS, GUNS, GEAR, GUARDS]) {
    for (const [id, def] of Object.entries(table)) {
      assert.equal(def.id, id);
      assert.ok(def.name, `${id} has no name`);
    }
  }
});

test('items have a known type, a loot rarity, a value, an icon, a text and a stack', () => {
  const types = words('food drink book art relic tech seed mat med ammo mag piece');
  for (const item of Object.values(ITEMS)) {
    assert.ok(types.includes(item.type), `${item.id} type ${item.type}`);
    assert.ok([0, 1, 2, 3, 4].includes(item.rarity), `${item.id} rarity`);
    assert.ok(item.type === 'piece' ? item.value === 0 : item.value > 0, `${item.id} value`);
    assert.ok(item.icon, `${item.id} icon`);
    assert.ok(item.text, `${item.id} text`);
    assert.ok(Number.isInteger(item.stack) && item.stack > 0, `${item.id} stack`);
  }
});

test('all of 1.0 loot except the ghost coin is ported', () => {
  const ported = words(`beans bread rice coffee choc honey orange paper poetry chem history encyc
    firsted diary sketch poster oil bust glass master mural radio vinyl mbox film drive ballot
    charter ramen sardines oats spam tea mre cheese spices wine seeds saffron whisky comic atlas
    cookbook news manual samizdat shakes origin gray gutenberg zine photo woodcut vase icon sculpt
    tapestry sunflower coin cassette camera typew globe watch gramo press tele moonrock phone
    walkie jammer laptop satphone potato carrot tomato strawb spud cseed tseed berryr herbs crocus
    scrapm cloth spring powder chems gparts kevf badge dcore servo gel scope wcore ckey fuel wire
    gpu`);
  const supplies = words(`water juice canteen bandage tourniquet splint medkit painkiller surgery
    r_pistol r_light r_heavy r_shell m_pistol m_light m_heavy m_pistol_x m_light_x m_heavy_x cell`);
  const pieces = words('halfcard artcard fuse seal akey');
  assert.deepEqual(ids(ITEMS), [...ported, ...supplies, ...pieces].sort());
});

test('supplies have the right types and rarities', () => {
  const expected = {
    drink: 'water:0 juice:0 canteen:1 coffee:1 tea:1',
    med: 'bandage:0 tourniquet:1 splint:0 medkit:1 painkiller:1 surgery:2',
    ammo: 'r_pistol:0 r_light:0 r_heavy:0 r_shell:0',
    mag: 'm_pistol:0 m_light:0 m_heavy:0 m_pistol_x:1 m_light_x:1 m_heavy_x:1 cell:1',
  };
  for (const [type, list] of Object.entries(expected)) {
    const found = Object.values(ITEMS)
      .filter((item) => item.type === type)
      .map((item) => `${item.id}:${item.rarity}`);
    assert.deepEqual(found.sort(), words(list));
  }
});

test('food restores food and drinks restore water', () => {
  for (const item of Object.values(ITEMS)) {
    if (item.type === 'food') assert.ok(item.food > 0, item.id);
    if (item.type === 'drink') assert.ok(item.water > 0, item.id);
  }
});

test('ammo and magazines name their ammo type, and magazines hold more than none', () => {
  for (const type of ['pistol', 'light', 'heavy', 'shell']) assert.equal(ITEMS[`r_${type}`].ammo, type);
  for (const type of ['pistol', 'light', 'heavy']) {
    const small = ITEMS[`m_${type}`];
    const extended = ITEMS[`m_${type}_x`];
    assert.equal(small.ammo, type);
    assert.equal(extended.ammo, type);
    assert.ok(extended.rounds > small.rounds && small.rounds > 0, type);
  }
  assert.equal(ITEMS.cell.ammo, 'cell');
  assert.ok(ITEMS.cell.rounds > 0);
});

test('item text mentions no removed system', () => {
  const removed = /knowledge|\bcrew\b|stealth|\bheat\b|craft(ing|ed)|\bplant(ing|ed)?\b|\bgr[eo]w|garden|hideout|generator|miner\b|ghost coin/i;
  for (const item of Object.values(ITEMS)) assert.doesNotMatch(item.text, removed, item.id);
});

test('16 guns with the right ammo split', () => {
  const by = {};
  for (const g of Object.values(GUNS)) by[g.ammo] = (by[g.ammo] || 0) + 1;
  assert.deepEqual(by, { pistol: 4, light: 3, heavy: 3, shell: 2, cell: 4 });
});

test('each gun has its slot and shop level', () => {
  const found = Object.values(GUNS).map((g) => `${g.id}:${g.slot}:${g.level}`);
  assert.deepEqual(found, [
    'pistol:sidearm:1', 'mpistol:sidearm:2', 'smg:primary:1', 'hsmg:primary:5',
    'arifle:primary:3', 'burst:primary:4', 'lmg:primary:10', 'hcannon:sidearm:5',
    'brifle:primary:7', 'sniper:primary:11', 'pump:primary:2', 'ashotgun:primary:8',
    'lpistol:sidearm:4', 'lrifle:primary:9', 'beam:primary:13', 'rail:primary:15',
  ]);
});

test('every gun has a full set of stats', () => {
  for (const g of Object.values(GUNS)) {
    for (const key of ['dmg', 'rate', 'acc', 'crit', 'reload', 'pellets', 'burst', 'use', 'price']) {
      assert.ok(g[key] > 0, `${g.id} ${key}`);
    }
    assert.ok(g.ap >= 0 && g.ap < 1, `${g.id} ap`);
  }
});

test('every gun has a mastery, and energy weapons no recoil', () => {
  const by = {};
  for (const { id, type } of Object.values(GUNS)) (by[type] ??= []).push(id);
  assert.deepEqual(by, {
    pistol: ['pistol', 'mpistol', 'hcannon'], smg: ['smg', 'hsmg'], rifle: ['arifle', 'burst'], marksman: ['brifle', 'sniper'],
    shotgun: ['pump', 'ashotgun'], lmg: ['lmg'], energy: ['lpistol', 'lrifle', 'beam', 'rail'],
  });
  assert.deepEqual(Object.keys(by).sort(), Object.keys(MASTERIES).sort());
  for (const { id, type, recoil } of Object.values(GUNS)) {
    assert.ok(recoil >= 0, id);
    if (type === 'energy' || id === 'pump' || id === 'sniper') assert.equal(recoil, 0, id);
  }
});

test('a fast gun kicks more than wears off between shots, and a reload gives it all back', () => {
  const { max, recover } = B.fight.recoil;
  for (const id of ['mpistol', 'smg', 'hsmg', 'arifle', 'lmg', 'ashotgun']) assert.ok(GUNS[id].recoil > recover * GUNS[id].rate, id);
  assert.ok(max / recover <= GUNS.arifle.reload);
});

test('only shotguns have tubes and several pellets, and only the special guns have special traits', () => {
  const having = (matches) => Object.values(GUNS).filter(matches).map((g) => g.id);
  assert.deepEqual(having((g) => g.tube), ['pump', 'ashotgun']);
  assert.deepEqual(having((g) => g.pellets > 1), ['pump', 'ashotgun']);
  assert.deepEqual(having((g) => g.burst > 1), ['burst']);
  assert.deepEqual(having((g) => g.opening), ['sniper']);
  assert.deepEqual(having((g) => g.ramp), ['beam']);
  assert.deepEqual(having((g) => g.pierce), ['rail']);
  assert.deepEqual(having((g) => g.use > 1), ['rail']);
});

test('18 gear pieces, three per slot', () => {
  assert.equal(Object.keys(GEAR).length, 18);
  for (const slot of SLOTS) {
    const sizes = [1, 2, 3].map((size) => GEAR[`${slot}${size}`]);
    assert.deepEqual(sizes.map((g) => [g.slot, g.size, g.level]), [[slot, 1, 1], [slot, 2, 4], [slot, 3, 9]]);
    for (const g of sizes) assert.ok(g.price > 0, g.id);
  }
});

test('gear is named as in the design', () => {
  assert.deepEqual(Object.values(GEAR).map((g) => g.name), [
    'Level 1 helmet', 'Level 2 helmet', 'Level 3 helmet',
    'Level 1 armor', 'Level 2 armor', 'Level 3 armor',
    'Small rig', 'Medium rig', 'Large rig',
    'Small backpack', 'Medium backpack', 'Large backpack',
    'Light boots', 'Standard boots', 'Heavy boots',
    'Pry bar', 'Lockpicks', 'Cutter',
  ]);
});

test('each gear piece changes the stats its row says', () => {
  const stats = (g) => Object.keys(g).filter((k) => !['id', 'name', 'slot', 'size', 'price', 'level'].includes(k)).sort();
  const expected = {
    helmet1: 'block', helmet2: 'acc block', helmet3: 'block searchAll',
    armor1: 'block', armor2: 'block', armor3: 'block walk',
    rig1: 'rigGrid', rig2: 'rigGrid', rig3: 'reload rigGrid',
    backpack1: 'packGrid', backpack2: 'packGrid', backpack3: 'packGrid walk',
    boots1: 'walk', boots2: 'fractureLeg', boots3: 'noSlow walk',
    tool1: 'extra opens', tool2: 'extra opens', tool3: 'extra opens',
  };
  for (const [id, list] of Object.entries(expected)) assert.deepEqual(stats(GEAR[id]), words(list), id);
});

test('helmets and armor cover the parts in their rows', () => {
  for (const size of [1, 2, 3]) assert.deepEqual(ids(GEAR[`helmet${size}`].block), ['head']);
  assert.deepEqual(ids(GEAR.armor1.block), ['chest']);
  assert.deepEqual(ids(GEAR.armor2.block), ['chest', 'stomach']);
  assert.deepEqual(ids(GEAR.armor3.block), words('chest stomach armL armR legL legR'));
});

test('each kind that can be locked is opened by one tool', () => {
  assert.deepEqual(GEAR.tool1.opens, ['crate', 'locker']);
  assert.deepEqual(GEAR.tool2.opens, ['register', 'cabinet']);
  assert.deepEqual(GEAR.tool3.opens, ['safe', 'case']);
  assert.deepEqual(ids(CONTAINERS).filter((type) => CONTAINERS[type].lock).sort(), Object.values(GEAR).flatMap(({ opens }) => opens ?? []).sort());
});

test('gun and gear perks have names, wording and the right fits', () => {
  assert.deepEqual(ids(GUN_PERKS), words('fast ap opening finisher steady saver crowd'));
  assert.deepEqual(ids(GEAR_PERKS), words('padded braced medic insulated lucky light'));
  for (const perk of [...Object.values(GUN_PERKS), ...Object.values(GEAR_PERKS)]) {
    assert.ok(perk.name && perk.text);
  }
  assert.deepEqual(GEAR_PERKS.padded.fits, ['helmet', 'armor']);
  assert.deepEqual(GEAR_PERKS.braced.fits, ['armor', 'boots']);
  assert.deepEqual(GEAR_PERKS.medic.fits, ['rig']);
  assert.deepEqual(GEAR_PERKS.insulated.fits, ['backpack']);
  assert.deepEqual(GEAR_PERKS.lucky.fits, ['backpack', 'tool']);
  assert.deepEqual(GEAR_PERKS.light.fits, SLOTS);
  assert.equal(GEAR_PERKS.light.size, 3);
});

test('8 guard types, 4 per side, and the Warden mech', () => {
  const bySide = (side) => Object.values(GUARDS).filter((g) => g.side === side).map((g) => g.id).sort();
  assert.equal(Object.keys(GUARDS).length, 9);
  assert.deepEqual(bySide('valu'), words('drone contractor hound shieldc'));
  assert.deepEqual(bySide('directorate'), words('enforcer riot marksman medic warden'));
});

test('Valu cuts through armor; the Directorate, marksmen and the Warden mech apart, causes bleeds and fractures instead', () => {
  const side = (name) => Object.values(GUARDS).filter((g) => g.side === name);
  const valu = side('valu');
  const directorate = side('directorate');
  const bleeds = ({ bleed: [light, heavy] }) => light + heavy;
  const least = (guards, stat) => Math.min(...guards.map(stat));
  const most = (guards, stat) => Math.max(...guards.map(stat));
  const others = directorate.filter((g) => !['marksman', 'warden'].includes(g.id));
  assert.ok(least(valu, (g) => g.ap) >= most(others, (g) => g.ap) + 0.1, 'piercing');
  assert.ok(most(valu, bleeds) <= least(directorate, bleeds) / 2, 'bleeds');
  assert.ok(most(valu, (g) => g.bleed[1]) <= least(directorate, (g) => g.bleed[1]) / 2, 'heavy bleeds');
  assert.ok(most(valu, (g) => g.fracture) < least(directorate, (g) => g.fracture), 'fractures');
});

test('every guard has a full set of stats, and only the field medic heals', () => {
  for (const g of Object.values(GUARDS)) {
    for (const key of ['hp', 'dmg', 'rate', 'acc', 'xp']) assert.ok(g[key] > 0, `${g.id} ${key}`);
    for (const key of ['arm', 'ap', 'fracture']) assert.ok(g[key] >= 0 && g[key] < 1, `${g.id} ${key}`);
    assert.ok(g.coins >= 0 && g.coins <= 1, `${g.id} coins`);
    assert.equal(g.bleed.length, 2, g.id);
  }
  assert.deepEqual(Object.values(GUARDS).filter((g) => g.heal).map((g) => g.id), ['medic']);
  assert.ok(GUARDS.medic.heal.hp > 0 && GUARDS.medic.heal.every > 0);
});

test('every guard has health and damage within 15% of what they were before containers held several things', () => {
  // [health, damage] at commit 18fac4e. How hard an area is follows from how many guards it has and where. The Warden mech is newer.
  const before = {
    drone: [75, 8], contractor: [150, 14], hound: [130, 9], shieldc: [165, 10],
    enforcer: [150, 14], riot: [160, 15], marksman: [90, 30], medic: [100, 6],
  };
  assert.deepEqual([...Object.keys(before), 'warden'].sort(), Object.keys(GUARDS).sort());
  for (const [id, [hp, dmg]] of Object.entries(before)) {
    for (const [now, then] of [[GUARDS[id].hp, hp], [GUARDS[id].dmg, dmg]]) {
      assert.ok(Math.abs(now - then) <= 0.15 * then + 1e-9, `${id}: ${now}, was ${then}`);
    }
  }
});

test('only the tougher guards carry ghost coins', () => {
  const carriers = Object.values(GUARDS).filter((g) => g.coins > 0).map((g) => g.id).sort();
  assert.deepEqual(carriers, words('hound shieldc riot marksman warden'));
});

test('every id used by loot tables, drops and guard ammo exists', () => {
  for (const area of [...AREAS, ...ROOMS]) {
    for (const [id, weight] of Object.entries(area.loot)) {
      assert.ok(ITEMS[id], `${area.id} loot ${id}`);
      assert.ok(weight > 0, `${area.id} loot ${id} weight`);
    }
    for (const kind of Object.keys(area.guards[4])) assert.ok(GUARDS[kind], `${area.id} guard ${kind}`);
    for (const type of Object.keys(area.containers)) assert.ok(CONTAINERS[type], `${area.id} ${type}`);
  }
  for (const g of Object.values(GUARDS)) {
    assert.ok(ITEMS[g.drop.id], `${g.id} drop`);
    assert.ok(g.drop.chance > 0 && g.drop.chance <= 1, `${g.id} drop chance`);
    if (!g.ammo) continue;
    assert.ok(ITEMS[g.ammo.type === 'cell' ? 'cell' : `r_${g.ammo.type}`], `${g.id} ammo`);
    assert.ok(g.ammo.chance > 0 && g.ammo.chance <= 1, `${g.id} ammo chance`);
  }
});

test('guards carry their side\'s ammo, and the hound none', () => {
  const carried = Object.fromEntries(Object.values(GUARDS).map((g) => [g.id, g.ammo?.type ?? null]));
  assert.deepEqual(carried, {
    drone: 'cell', contractor: 'pistol', hound: null, shieldc: 'cell',
    enforcer: 'light', riot: 'shell', marksman: 'heavy', medic: 'light', warden: 'heavy',
  });
});

test('loot tables hold no ghost coin, and ValuMart and the Depot stock drinks', () => {
  for (const place of [...AREAS, ...ROOMS]) assert.ok(!('gcoin' in place.loot), place.id);
  const [valu, , depot] = AREAS;
  assert.ok(valu.loot.water > 0 && valu.loot.juice > 0);
  assert.ok(depot.loot.water > 0);
});

test('the loot of the 1.0 tables can still be found, and ValuMart has some Uncommon loot', () => {
  const found = new Set(AREAS.flatMap((area) => Object.keys(area.loot)));
  for (const id of words('fuel wire oats spud cseed tseed sardines rice coffee choc')) assert.ok(found.has(id), id);
  assert.ok(Object.keys(AREAS[0].loot).some((id) => ITEMS[id].rarity === 1));
});

test('only what waits for a later step cannot be found or bought', () => {
  const { loot, shop, kit } = B;
  const places = [...AREAS, ...ROOMS];
  const placed = new Set(places.flatMap((area) => Object.keys(area.containers)));
  const holds = (kind) => [...placed].some((type) => loot.supplies[type]?.[kind] > 0);
  const found = new Set([
    ...places.flatMap((area) => Object.keys(area.loot)), ...ROOMS.map(({ piece }) => piece),
    ...places.flatMap((area) => Object.keys(area.guards[4])).map((kind) => GUARDS[kind].drop.id),
    ...(holds('med') ? Object.keys(loot.meds) : []),
    ...(holds('ammo') ? Object.values(loot.sideAmmo).flatMap(Object.keys).map((ammo) => (ammo === 'cell' ? 'cell' : `r_${ammo}`)) : []),
    ...shop.items, ...Object.keys(kit.rig), ...Object.keys(kit.pack),
  ]);
  const missing = ids(ITEMS).filter((id) => !found.has(id));
  assert.deepEqual(missing, words('drive charter comic atlas potato carrot strawb spring ckey'));
  assert.deepEqual(ids(CONTAINERS).filter((type) => !placed.has(type)), ['cache']);
  const kinds = new Set(places.flatMap((area) => Object.keys(area.guards[4])));
  assert.deepEqual(ids(GUARDS).filter((kind) => !kinds.has(kind)), []);
});

test('areas open at levels 1, 2, 4, 12 and belong to valu, valu, directorate, directorate', () => {
  assert.deepEqual(AREAS.map((a) => a.id), ['valu', 'gallery', 'depot', 'culture']);
  assert.deepEqual(AREAS.map((a) => a.level), [1, 2, 4, 12]);
  assert.deepEqual(AREAS.map((a) => a.side), ['valu', 'valu', 'directorate', 'directorate']);
});

test('guard groups, also in rooms, are well formed and drawn from the area\'s own side', () => {
  for (const area of AREAS.flatMap((each) => [each, ...each.rooms.map((room) => ({ ...room, side: each.side }))])) {
    const [minGroups, maxGroups, minSize, maxSize, weights] = area.guards;
    assert.ok(minGroups >= 1 && minGroups <= maxGroups, area.id);
    assert.ok(minSize >= 1 && minSize <= maxSize, area.id);
    for (const kind of Object.keys(weights)) assert.equal(GUARDS[kind].side, area.side, `${area.id} ${kind}`);
  }
});

test('areas lie inside the 144 x 94 map without overlapping, and the exit is on it', () => {
  const { id, ground, exit } = MAPS.blocks;
  const [, , w, h] = ground;
  assert.deepEqual([id, ground], ['blocks', [0, 0, 144, 94]]);
  assert.ok(exit[0] >= 0 && exit[0] <= w && exit[1] >= 0 && exit[1] <= h);
  AREAS.forEach((a, i) => {
    const [x, y, aw, ah] = a.rect;
    assert.ok(x >= 0 && y >= 0 && x + aw <= w && y + ah <= h, `${a.id} is off the map`);
    for (const b of AREAS.slice(i + 1)) {
      const [bx, by, bw, bh] = b.rect;
      assert.ok(x + aw <= bx || bx + bw <= x || y + ah <= by || by + bh <= y, `${a.id} overlaps ${b.id}`);
    }
  });
});

test('areas hold 14, 10, 12 and 13 containers', () => {
  const totals = AREAS.map((a) => Object.values(a.containers).reduce((sum, n) => sum + n, 0));
  assert.deepEqual(totals, [14, 10, 12, 13]);
});

test('the eight container types have bias, item counts and odds, and no noise or time of their own', () => {
  assert.deepEqual(ids(CONTAINERS), words('shelf crate register locker cabinet case safe cache'));
  for (const [type, c] of Object.entries(CONTAINERS)) {
    assert.ok(c.name && c.gear > 0 && c.gun >= 0 && c.sparse >= 0 && c.sparse < 1, type);
    const [fewest, most] = c.items;
    assert.ok(fewest >= 3 && fewest <= most && most <= 6, type);
    assert.ok(Object.keys(c.bias).every((t) => Object.values(ITEMS).some((i) => i.type === t)), type);
    assert.ok(!('h' in c) && !('noise' in c) && !('search' in c), type);
  }
  assert.deepEqual(Object.keys(CONTAINERS).filter((t) => CONTAINERS[t].cash), ['register', 'safe']);
  assert.deepEqual(Object.keys(CONTAINERS).filter((t) => CONTAINERS[t].gun > 0), ['locker', 'safe']);
});

test('container grids are at most 5 by 4, and every single thing that can be inside fits', () => {
  const fits = ([w, h], id) => [shapeOf(id), [...shapeOf(id)].reverse()].some(([iw, ih]) => iw <= w && ih <= Math.max(h, B.search.maxHeight));
  for (const [type, { grid: [w, h], gun }] of Object.entries(CONTAINERS)) {
    assert.ok(w >= 3 && w <= 5 && h >= 2 && h <= 4, type);
    for (const id of [...ids(ITEMS), ...ids(GEAR), ...(gun ? ids(GUNS) : [])]) assert.ok(fits([w, h], id), `${id} in a ${type}`);
  }
  const squares = (type) => CONTAINERS[type].grid[0] * CONTAINERS[type].grid[1];
  assert.ok(squares('register') < squares('shelf') && squares('shelf') < squares('crate') && squares('crate') === squares('locker'));
  assert.ok(squares('crate') === 20 && DROPS.grid[0] * DROPS.grid[1] < squares('shelf'));
});

test('no 1.0 leftovers', () => {
  for (const id of ['gcoin', 'sneak', 'hood', 'cloak']) assert.ok(!ITEMS[id] && !GEAR[id]);
});

test('stack limits', () => {
  assert.equal(ITEMS.scrapm.stack, 10); assert.equal(ITEMS.beans.stack, 5);
  assert.equal(ITEMS.history.stack, 3); assert.equal(ITEMS.sketch.stack, 1);
  assert.equal(ITEMS.whisky.stack, 1);  // Legendary never stacks
  assert.equal(ITEMS.r_light.stack, 60); assert.equal(ITEMS.r_heavy.stack, 30);
  assert.equal(ITEMS.r_shell.stack, 20); assert.equal(ITEMS.m_light.stack, 3); assert.equal(ITEMS.medkit.stack, 3);
});

test('stack limits follow type, and Epic or better never stacks', () => {
  const byType = { mat: 10, seed: 10, food: 5, drink: 5, book: 3, tech: 3, art: 1, relic: 1, med: 3, mag: 3, piece: 1 };
  const rounds = { pistol: 60, light: 60, heavy: 30, shell: 20 };
  for (const item of Object.values(ITEMS)) {
    const limit = item.rarity >= 3 ? 1 : item.type === 'ammo' ? rounds[item.ammo] : byType[item.type];
    assert.equal(item.stack, limit, item.id);
  }
});

test('every item, gun and piece of gear has a size from the spec', () => {
  assert.deepEqual(ids(SHAPES), [ITEMS, GUNS, GEAR].flatMap(Object.keys).sort());
  const sizes = words('1x1 1x2 2x1 2x2 2x3 3x2 4x2 5x2');
  for (const id of ids(SHAPES)) assert.ok(sizes.includes(shapeOf(id).join('x')), `${id} is ${shapeOf(id)}`);
});

test('things have the size the spec gives their kind', () => {
  const expected = {
    '1x1': `beans choc cseed coin dcore spring r_pistol r_light r_heavy r_shell cell bandage tourniquet painkiller`,
    '1x2': `water wine whisky history poetry m_pistol m_light m_heavy m_pistol_x m_light_x m_heavy_x splint sketch`,
    '2x1': 'pistol mpistol hcannon lpistol tool1 tool2',
    '2x2': 'rice medkit surgery bust laptop helmet1 helmet2 helmet3 boots1 boots2 boots3 rig1 backpack1',
    '2x3': 'oil master sunflower armor1 armor2 armor3 rig2 rig3 backpack2 backpack3',
    '3x2': 'smg hsmg',
    '4x2': 'arifle burst lmg brifle lrifle beam pump ashotgun',
    '5x2': 'sniper rail',
  };
  for (const [size, list] of Object.entries(expected)) {
    for (const id of words(list)) assert.equal(shapeOf(id).join('x'), size, id);
  }
});
