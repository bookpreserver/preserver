// Guns and their perks. `rate` is seconds between shots or bursts, `use` is ammo per shot.
// `reload` is seconds per magazine, or per shell for guns with a `tube`. `type` is the mastery it trains. `recoil` is
// the aim lost with each pull of the trigger, of which `fight.recoil` in balance.js gives some back every second.

export const GUNS = {};

function add(id, name, type, slot, ammo, dmg, rate, acc, ap, reload, price, level, extra = {}) {
  GUNS[id] = {
    id, name, type, slot, ammo, dmg, rate, acc, ap, crit: 0.06, reload, recoil: 0, pellets: 1, burst: 1, use: 1, price, level, ...extra,
  };
}

add('pistol', 'Pistol', 'pistol', 'sidearm', 'pistol', 18, 0.60, 0.80, 0, 1.3, 40, 1, { crit: 0.08 });
add('mpistol', 'Machine pistol', 'pistol', 'sidearm', 'pistol', 12, 0.11, 0.60, 0, 1.5, 90, 2, { recoil: 0.015 });
add('smg', 'SMG', 'smg', 'primary', 'pistol', 10, 0.12, 0.70, 0, 1.5, 80, 1, { recoil: 0.015 });
add('hsmg', 'Heavy SMG', 'smg', 'primary', 'pistol', 20, 0.15, 0.72, 0.05, 2.0, 220, 5, { recoil: 0.019 });
add('arifle', 'Assault rifle', 'rifle', 'primary', 'light', 7, 0.08, 0.84, 0.25, 1.5, 180, 3, { recoil: 0.011 });
add('burst', 'Burst rifle', 'rifle', 'primary', 'light', 15, 0.65, 0.84, 0.20, 2.0, 200, 4, { recoil: 0.073, burst: 3 });
add('lmg', 'LMG', 'lmg', 'primary', 'light', 26, 0.10, 0.62, 0.25, 3.0, 480, 10, { recoil: 0.014 });
add('hcannon', 'Hand cannon', 'pistol', 'sidearm', 'heavy', 44, 0.80, 0.82, 0.35, 1.9, 220, 5);
add('brifle', 'Battle rifle', 'marksman', 'primary', 'heavy', 45, 0.45, 0.84, 0.40, 2.4, 320, 7, { recoil: 0.048 });
add('sniper', 'Sniper rifle', 'marksman', 'primary', 'heavy', 110, 1.6, 0.95, 0.60, 2.8, 520, 11, { opening: 2 });
add('pump', 'Pump shotgun', 'shotgun', 'primary', 'shell', 7, 1.0, 0.58, 0, 0.7, 140, 2, { pellets: 8, tube: 6 });
add('ashotgun', 'Auto shotgun', 'shotgun', 'primary', 'shell', 9, 0.45, 0.52, 0, 0.45, 350, 8, { recoil: 0.053, pellets: 8, tube: 10 });
add('lpistol', 'Laser pistol', 'energy', 'sidearm', 'cell', 13, 0.40, 0.93, 0.50, 1.5, 200, 4);
add('lrifle', 'Laser rifle', 'energy', 'primary', 'cell', 12, 0.20, 0.92, 0.50, 1.8, 420, 9);
// Damage climbs to `to` times over `over` seconds on one target.
add('beam', 'Beam rifle', 'energy', 'primary', 'cell', 30, 0.50, 0.98, 0.50, 1.8, 600, 13, { ramp: { to: 2.5, over: 3 } });
add('rail', 'Railgun', 'energy', 'primary', 'cell', 100, 1.5, 0.96, 0.80, 2.2, 760, 15, { use: 2, pierce: true });

export const GUN_PERKS = {
  fast: { name: 'Fast reload', text: 'Reloads 25% faster' },
  ap: { name: 'Armor piercing', text: 'Ignores more armor' },
  opening: { name: 'Opening shot', text: 'First shot of each fight deals double damage' },
  finisher: { name: 'Finisher', text: 'More damage to badly hurt guards' },
  steady: { name: 'Steady', text: "Pain and arm injuries don't affect aim" },
  saver: { name: 'Saver', text: '20% chance a shot uses no ammo' },
  crowd: { name: 'Crowd control', text: 'More damage when facing three or more guards' },
};
