// Guard types for both sides.
//   bleed: [light, heavy] chance per damaging hit     fracture: chance on a limb hit
//   drop: { id, chance }     ammo: { type, chance } or null     coins: chance of one ghost coin

export const GUARDS = {};

function add(id, name, side, hp, arm, dmg, rate, acc, ap, bleed, fracture, xp, drop, ammo, extra = {}) {
  GUARDS[id] = { id, name, side, hp, arm, dmg, rate, acc, ap, bleed, fracture, xp, drop, ammo, coins: 0, ...extra };
}

const drop = (id, chance) => ({ id, chance });
const ammo = (type, chance = 0.5) => ({ type, chance });
const TOUGH = { coins: 0.15 };

add('drone', 'Scanner drone', 'valu', 86, 0, 9, 0.6, 0.50, 0.25, [0.02, 0], 0, 10, drop('dcore', 0.08), ammo('cell', 0.05));
add('contractor', 'Contractor', 'valu', 172, 0.10, 16, 1.2, 0.55, 0.25, [0.03, 0.005], 0.01, 15, drop('badge', 0.1), ammo('pistol', 0.1));
add('hound', 'Hound', 'valu', 145, 0.05, 10, 1.0, 0.70, 0.2, [0.03, 0.0075], 0.02, 25, drop('servo', 0.3), null, TOUGH);
add('shieldc', 'Shield contractor', 'valu', 185, 0.45, 11, 1.4, 0.55, 0.35, [0.03, 0.005], 0.01, 30, drop('gel', 0.2), ammo('cell', 0.25), TOUGH);

add('enforcer', 'Enforcer', 'directorate', 165, 0.15, 16, 1.3, 0.55, 0.05, [0.06, 0.015], 0.06, 24, drop('badge', 0.35), ammo('light'));
add('riot', 'Riot trooper', 'directorate', 175, 0.45, 17, 1.5, 0.55, 0.05, [0.06, 0.015], 0.10, 28, drop('badge', 0.5), ammo('shell'), TOUGH);
add('marksman', 'Marksman', 'directorate', 80, 0.05, 26, 3.2, 0.85, 0.35, [0.35, 0.25], 0.15, 30, drop('scope', 0.25), ammo('heavy'), TOUGH);
// `heal` mends the most hurt ally by `hp` every `every` seconds.
add('medic', 'Field medic', 'directorate', 90, 0.10, 6, 1.5, 0.50, 0, [0.10, 0.025], 0.04, 25, drop('gel', 0.3), ammo('light'), { heal: { hp: 14, every: 3 } });
// Only in the Black archive: a walking checkpoint that fires slowly, but hits harder than anything else.
add('warden', 'Warden mech', 'directorate', 950, 0.40, 50, 3.0, 0.70, 0.30, [0.25, 0.2], 0.15, 200, drop('wcore', 0.8), ammo('heavy', 1), { coins: 1 });
