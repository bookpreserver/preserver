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

add('drone', 'Scanner drone', 'valu', 20, 0, 2.5, 0.6, 0.50, 0.3, [0.02, 0], 0, 10, drop('dcore', 0.3), ammo('cell', 0.05));
add('contractor', 'Contractor', 'valu', 42, 0.10, 5, 1.2, 0.55, 0.3, [0.04, 0.01], 0.01, 15, drop('badge', 0.1), ammo('pistol'));
add('hound', 'Hound', 'valu', 55, 0.05, 7, 1.0, 0.70, 0.2, [0.10, 0.02], 0.05, 25, drop('servo', 0.3), null, TOUGH);
add('shieldc', 'Shield contractor', 'valu', 85, 0.45, 6, 1.4, 0.55, 0.4, [0.04, 0.01], 0.02, 30, drop('gel', 0.2), ammo('cell', 0.25), TOUGH);

add('enforcer', 'Enforcer', 'directorate', 40, 0.15, 5, 1.3, 0.55, 0.05, [0.14, 0.04], 0.06, 15, drop('badge', 0.35), ammo('light'));
add('riot', 'Riot trooper', 'directorate', 90, 0.45, 6, 1.5, 0.55, 0.05, [0.10, 0.05], 0.10, 30, drop('badge', 0.5), ammo('shell'), TOUGH);
add('marksman', 'Marksman', 'directorate', 32, 0.05, 18, 3.2, 0.85, 0.35, [0.20, 0.15], 0.15, 30, drop('scope', 0.25), ammo('heavy'), TOUGH);
// `heal` mends the most hurt ally by `hp` every `every` seconds.
add('medic', 'Field medic', 'directorate', 45, 0.10, 3, 1.5, 0.50, 0, [0.10, 0.02], 0.03, 25, drop('gel', 0.3), ammo('light'), { heal: { hp: 14, every: 3 } });
