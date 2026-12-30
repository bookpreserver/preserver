// Gear and its perks. Stats a piece can have:
//   block: share of damage stopped, per body part covered
//   acc: added accuracy          walk, reload, searchAll: multipliers
//   opens: the locked container types it opens
//   extra: the chance of one more thing in those, times LOCKED.extra for its rarity
//   rigGrid, packGrid: its squares, as [width, height]
//   fractureLeg: leg fracture chance multiplier
//   noSlow: cancels every walk penalty from gear
// A penalty is a walk below 1, or a reload or searchAll above 1.

export const GEAR = {};

const LEVELS = [1, 4, 9]; // shop level by size

function add(slot, size, name, price, stats) {
  const id = `${slot}${size}`;
  GEAR[id] = { id, name, slot, size, price, level: LEVELS[size - 1], ...stats };
}

const body = (n) => ({ chest: n, stomach: n, armL: n, armR: n, legL: n, legR: n });

add('helmet', 1, 'Level 1 helmet', 40, { block: { head: 0.35 } });
add('helmet', 2, 'Level 2 helmet', 120, { block: { head: 0.62 }, acc: 0.03 });
add('helmet', 3, 'Level 3 helmet', 360, { block: { head: 0.75 }, searchAll: 1.15 });

add('armor', 1, 'Level 1 armor', 50, { block: { chest: 0.35 } });
add('armor', 2, 'Level 2 armor', 140, { block: { chest: 0.62, stomach: 0.62 } });
add('armor', 3, 'Level 3 armor', 450, { block: body(0.75), walk: 0.8 });

add('rig', 1, 'Small rig', 30, { rigGrid: [4, 3] });
add('rig', 2, 'Medium rig', 90, { rigGrid: [4, 4] });
add('rig', 3, 'Large rig', 260, { rigGrid: [4, 5], reload: 1.2 });

add('backpack', 1, 'Small backpack', 30, { packGrid: [4, 4] });
add('backpack', 2, 'Medium backpack', 100, { packGrid: [5, 5] });
add('backpack', 3, 'Large backpack', 300, { packGrid: [6, 6], walk: 0.88 });

add('boots', 1, 'Light boots', 25, { walk: 1.15 });
add('boots', 2, 'Standard boots', 80, { fractureLeg: 0.5 });
add('boots', 3, 'Heavy boots', 240, { walk: 1, noSlow: true });

add('tool', 1, 'Pry bar', 20, { opens: ['crate', 'locker'], extra: 1 });
add('tool', 2, 'Lockpicks', 70, { opens: ['register', 'cabinet'], extra: 1 });
add('tool', 3, 'Cutter', 210, { opens: ['safe', 'case'], extra: 1 });

// `fits` lists gear slots; `size` limits a perk to that size, and `needsPenalty` to pieces that have a penalty.
export const GEAR_PERKS = {
  padded: { name: 'Padded', text: 'Fewer bleeds', fits: ['helmet', 'armor'] },
  braced: { name: 'Braced', text: 'Fewer fractures', fits: ['armor', 'boots'] },
  medic: { name: 'Medic', text: 'Treats injuries faster', fits: ['rig'] },
  insulated: { name: 'Insulated', text: 'Food and water drain slower', fits: ['backpack'] },
  lucky: { name: 'Lucky', text: 'Slightly rarer loot', fits: ['backpack', 'tool'] },
  light: { name: 'Light', text: 'Halves the slowdown from this item', fits: ['helmet', 'armor', 'rig', 'backpack', 'boots', 'tool'], size: 3, needsPenalty: true },
};
