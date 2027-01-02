// How many squares everything takes: [width, height], upright. Sizes go by what each thing is, not by its type.

const SIZES = {
  // Tins, jars, seeds, small parts, loose rounds.
  '1x1': `beans bread choc honey ramen sardines spam strawb potato carrot tomato spices saffron coffee tea
    seeds spud cseed tseed berryr herbs crocus coin cassette watch mbox moonrock drive
    phone jammer badge dcore gel ckey cloth spring powder gparts wire
    bandage tourniquet painkiller r_pistol r_light r_heavy r_shell cell halfcard artcard fuse seal akey`,
  // Bottles, books and papers, small art, magazines, and other long things that stand up.
  '1x2': `wine whisky water juice canteen mre
    paper poetry chem history encyc firsted diary comic atlas cookbook news manual samizdat shakes origin gray
    gutenberg charter sketch poster zine photo woodcut mural vase sculpt
    tele walkie satphone servo scrapm kevf chems
    splint m_pistol m_light m_heavy m_pistol_x m_light_x m_heavy_x`,
  // Sidearms, hand tools, and what lies flat.
  '2x1': 'pistol mpistol hcannon lpistol tool1 tool2 tool3 camera scope gpu',
  // Sacks, crates, busts, larger tech, kits, and gear that packs small.
  '2x2': `rice oats orange cheese fuel bust icon radio vinyl film ballot typew globe press laptop wcore
    medkit surgery helmet1 helmet2 helmet3 boots1 boots2 boots3 rig1 backpack1`,
  // Paintings and panels, and large gear.
  '2x3': 'oil glass master tapestry sunflower gramo armor1 armor2 armor3 rig2 rig3 backpack2 backpack3',
  '3x2': 'smg hsmg',
  '4x2': 'arifle burst lmg brifle pump ashotgun lrifle beam',
  '5x2': 'sniper rail',
};

export const SHAPES = {};

for (const [size, ids] of Object.entries(SIZES)) {
  for (const id of ids.trim().split(/\s+/)) SHAPES[id] = size.split('x').map(Number);
}

/** The upright [width, height] of an item, gun or piece of gear. */
export const shapeOf = (id) => SHAPES[id];
