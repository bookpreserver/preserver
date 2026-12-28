// Guns and their perks. `rate` is seconds between shots or bursts, `use` is ammo per shot.
// `reload` is seconds per magazine, or per shell for guns with a `tube`.

export const GUNS = {};

function add(id, name, slot, ammo, dmg, rate, acc, ap, reload, price, level, extra = {}) {
  GUNS[id] = { id, name, slot, ammo, dmg, rate, acc, ap, crit: 0.06, reload, pellets: 1, burst: 1, use: 1, price, level, ...extra };
}

add('pistol', 'Pistol', 'sidearm', 'pistol', 8, 0.35, 0.80, 0, 1.3, 80, 1, { crit: 0.08 });
add('mpistol', 'Machine pistol', 'sidearm', 'pistol', 5, 0.10, 0.58, 0, 1.6, 220, 2);
add('smg', 'SMG', 'primary', 'pistol', 6, 0.14, 0.70, 0, 1.9, 150, 1);
add('hsmg', 'Heavy SMG', 'primary', 'pistol', 8, 0.16, 0.68, 0.05, 2.4, 520, 5);
add('arifle', 'Assault rifle', 'primary', 'light', 11, 0.24, 0.80, 0.15, 2.1, 420, 3);
add('burst', 'Burst rifle', 'primary', 'light', 12, 0.80, 0.84, 0.20, 2.0, 520, 4, { burst: 3 });
add('lmg', 'LMG', 'primary', 'light', 10, 0.13, 0.62, 0.15, 3.6, 1200, 10);
add('hcannon', 'Hand cannon', 'sidearm', 'heavy', 30, 0.90, 0.82, 0.35, 1.9, 560, 5);
add('brifle', 'Battle rifle', 'primary', 'heavy', 24, 0.50, 0.84, 0.40, 2.4, 820, 7);
add('sniper', 'Sniper rifle', 'primary', 'heavy', 75, 2.0, 0.95, 0.60, 2.8, 1300, 11, { opening: 2 });
add('pump', 'Pump shotgun', 'primary', 'shell', 7, 0.95, 0.58, 0, 0.5, 300, 2, { pellets: 8, tube: 6 });
add('ashotgun', 'Auto shotgun', 'primary', 'shell', 6, 0.45, 0.52, 0, 0.45, 900, 8, { pellets: 8, tube: 10 });
add('lpistol', 'Laser pistol', 'sidearm', 'cell', 12, 0.40, 0.93, 0.50, 1.5, 480, 4);
add('lrifle', 'Laser rifle', 'primary', 'cell', 10, 0.20, 0.92, 0.50, 1.8, 1050, 9);
// Damage climbs to `to` times over `over` seconds on one target.
add('beam', 'Beam rifle', 'primary', 'cell', 14, 0.50, 0.98, 0.50, 1.8, 1500, 13, { ramp: { to: 2.5, over: 3 } });
add('rail', 'Railgun', 'primary', 'cell', 70, 1.5, 0.96, 0.80, 2.2, 1900, 15, { use: 2, pierce: true });

export const GUN_PERKS = {
  fast: { name: 'Fast reload', text: 'Reloads 25% faster' },
  ap: { name: 'Armor piercing', text: 'Ignores more armor' },
  opening: { name: 'Opening shot', text: 'First shot of each fight deals double damage' },
  finisher: { name: 'Finisher', text: 'More damage to badly hurt guards' },
  steady: { name: 'Steady', text: "Pain and arm injuries don't affect aim" },
  saver: { name: 'Saver', text: '20% chance a shot uses no ammo' },
  crowd: { name: 'Crowd control', text: 'More damage when facing three or more guards' },
};
