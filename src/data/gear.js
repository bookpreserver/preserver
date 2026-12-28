// Gear and its perks. Stats a piece can have:
//   block: share of damage stopped, per body part covered
//   acc: added accuracy          walk, reload, searchAll: multipliers
//   search: search time multiplier per container type
//   rigSlots, packSlots: extra slots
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

add('helmet', 1, 'Level 1 helmet', 90, { block: { head: 0.20 } });
add('helmet', 2, 'Level 2 helmet', 350, { block: { head: 0.40 }, acc: 0.03 });
add('helmet', 3, 'Level 3 helmet', 1100, { block: { head: 0.55 }, searchAll: 1.15 });

add('armor', 1, 'Level 1 armor', 110, { block: { chest: 0.20 } });
add('armor', 2, 'Level 2 armor', 420, { block: { chest: 0.32, stomach: 0.32 } });
add('armor', 3, 'Level 3 armor', 1400, { block: body(0.42), walk: 0.75 });

add('rig', 1, 'Small rig', 60, { rigSlots: 2 });
add('rig', 2, 'Medium rig', 260, { rigSlots: 4 });
add('rig', 3, 'Large rig', 800, { rigSlots: 6, reload: 1.2 });

add('backpack', 1, 'Small backpack', 60, { packSlots: 4 });
add('backpack', 2, 'Medium backpack', 280, { packSlots: 8 });
add('backpack', 3, 'Large backpack', 900, { packSlots: 14, walk: 0.88 });

add('boots', 1, 'Light boots', 50, { walk: 1.15 });
add('boots', 2, 'Standard boots', 220, { fractureLeg: 0.5 });
add('boots', 3, 'Heavy boots', 700, { walk: 1, noSlow: true });

add('tool', 1, 'Pry bar', 40, { search: { crate: 0.65, locker: 0.65 } });
add('tool', 2, 'Lockpicks', 200, { search: { register: 0.65, cabinet: 0.65 } });
add('tool', 3, 'Cutter', 650, { search: { safe: 0.45, case: 0.45 } });

// `fits` lists gear slots; `size` limits a perk to that size, and `needsPenalty` to pieces that have a penalty.
export const GEAR_PERKS = {
  padded: { name: 'Padded', text: 'Fewer bleeds', fits: ['helmet', 'armor'] },
  braced: { name: 'Braced', text: 'Fewer fractures', fits: ['armor', 'boots'] },
  medic: { name: 'Medic', text: 'Treats injuries faster', fits: ['rig'] },
  insulated: { name: 'Insulated', text: 'Food and water drain slower', fits: ['backpack'] },
  lucky: { name: 'Lucky', text: 'Slightly rarer loot', fits: ['backpack', 'tool'] },
  light: { name: 'Light', text: 'Halves the slowdown from this item', fits: ['helmet', 'armor', 'rig', 'backpack', 'boots', 'tool'], size: 3, needsPenalty: true },
};
