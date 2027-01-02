// Loot, food, drinks, meds, ammo and magazines, and the pieces that open inner rooms.

const STACK = { mat: 10, seed: 10, food: 5, drink: 5, book: 3, tech: 3, art: 1, relic: 1, med: 3, mag: 3, piece: 1 };
const ROUND_STACK = { pistol: 60, light: 60, heavy: 30, shell: 20 };
// Food restored, by rarity.
const FOOD = [20, 30, 40, 50, 60];

export const ITEMS = {};

function add(id, name, type, rarity, value, icon, text, extra = {}) {
  const stack = rarity >= 3 ? 1 : type === 'ammo' ? ROUND_STACK[extra.ammo] : STACK[type];
  ITEMS[id] = { id, name, type, rarity, value, icon, text, stack, ...extra };
}

// Loot and food: id, name, type, rarity, value, icon, text. For a later step, and not to be found yet:
// drive, charter, comic, atlas, potato, carrot, strawb, spring and ckey.
[
  ['beans','Canned beans','food',0,1,'can','Dented, label scraped off. Still sealed, which is what counts.'],
  ['bread','Stale bread','food',0,1,'bread','Hard enough to knock on. Soak it and it feeds two.'],
  ['rice','Rice sack','food',1,4,'sack','Five kilos of unrationed grain. The depot ledger says it never existed.'],
  ['coffee','Coffee tin','drink',1,6,'cup','Real coffee, not the grey substitute. People will trade a week of work for it.'],
  ['choc','Real chocolate','food',2,30,'bar','Foil-wrapped, from before the import ban. A child has never tasted this.'],
  ['honey','Jar of honey','food',2,35,'jar','Crystallised at the edges. Honey keeps forever, which is longer than the regime.'],
  ['orange','Fresh oranges','food',3,80,'fruit','A crate from an officials-only shipment. The colour alone draws a crowd.'],
  ['paper','Water-stained paperback','book',0,3,'book','Half the pages swollen, the ending missing. Someone will write a new one.'],
  ['poetry','Banned poetry','book',1,20,'open','A slim volume whose author was erased from the census.'],
  ['chem','Chemistry textbook','book',1,24,'book','Margins full of a student\'s notes. The chapters the curriculum removed.'],
  ['history','Unredacted history','book',2,90,'book','The republic\'s history with the black bars missing. It reads very differently.'],
  ['encyc','Encyclopedia volume','book',2,105,'book','Volume M to N. Maps, Medicine, Music, Newspapers. Everything they took.'],
  ['firsted','First-edition novel','book',3,270,'book','Signed by an author whose name is now illegal to say out loud.'],
  ['diary','Founder\'s diary','book',4,750,'page','Handwritten by one of the founders. It shows what they promised before they forgot.'],
  ['sketch','Charcoal sketch','art',0,12,'frame','A street scene, drawn fast by someone who expected to be stopped.'],
  ['poster','Protest poster','art',0,10,'poster','Torn from a wall during the first curfew. The ink is still bright.'],
  ['oil','Oil landscape','art',1,40,'frame','A field with no wall in it. Landscapes were banned for being too hopeful.'],
  ['bust','Bronze bust','art',2,150,'bust','A poet\'s face. The plaque was pried off, but people still remember the name.'],
  ['glass','Stained glass panel','art',2,180,'glass','Rescued from a chapel before the demolition crews came.'],
  ['master','Lost master portrait','art',3,540,'frame','Officially burned forty years ago. The cultural ministry kept it for themselves.'],
  ['mural','Mural sketchbook','art',4,1200,'open','Studies for the great mural they painted over. Every face is a real citizen.'],
  ['radio','Old radio','relic',1,30,'radio','Shortwave, unlicensed. It can still hear voices from outside the wall.'],
  ['vinyl','Vinyl record','relic',1,28,'disc','Music from before the approved playlist. The grooves are worn from love.'],
  ['mbox','Music box','relic',2,95,'mbox','It plays a lullaby the state anthem was built from.'],
  ['film','Film reel','relic',2,120,'reel','Newsreel footage of the first protests. The official archive says it never happened.'],
  ['drive','Pre-ban hard drive','relic',2,165,'drive','A whole library\'s worth of files, if anyone can still read the format.'],
  ['ballot','Old ballot box','relic',3,360,'box','From the last free election. It still has a few ballots inside.'],
  ['charter','The Founding Charter','relic',4,1800,'charter','The original charter, with the clauses on free speech intact. Proof they are lying.'],
  ['ramen','Instant noodles','food',0,1,'noodle','A brick of fried noodles and a flavour packet. Still the currency of every dorm.'],
  ['sardines','Tin of sardines','food',0,1,'can','Packed in oil, key on the lid. Protein that lasts a decade.'],
  ['oats','Rolled oats','food',0,1,'sack','Porridge for a hundred mornings.'],
  ['spam','Canned luncheon meat','food',1,7,'can','Pink, salty and immortal. It fed armies.'],
  ['tea','Loose-leaf tea','drink',1,8,'jar','Black tea from a real plantation, not the state-issue dust.'],
  ['mre','Army field ration','food',1,9,'box','Twelve hundred calories in a brown plastic pouch, with a flameless heater.'],
  ['cheese','Wheel of aged cheese','food',2,50,'cheese','Waxed rind, two years old. The smell alone is contraband.'],
  ['spices','Spice tin','food',2,45,'jar','Cumin, cardamom and pepper. Ration food finally tastes like something.'],
  ['wine','Pre-ban red wine','food',2,55,'bottle','A vintage from before the vineyards were turned to soy.'],
  ['seeds','Heirloom seed vault','seed',3,140,'seed','Envelopes of tomato, bean and squash varieties the ration farms stopped selling. The ban never reached these.'],
  ['saffron','Saffron threads','food',3,160,'jar','A gram of red threads worth more than its weight in silver.'],
  ['whisky','30-year single malt','food',4,440,'bottle','Bottled before the regime was born. Officials kill for this.'],
  ['comic','Old comic books','book',0,10,'book','Heroes in capes fighting tyrants. You can see why they were pulped.'],
  ['atlas','Road atlas','book',0,12,'open','Every road out of the city, including the ones they bulldozed.'],
  ['cookbook','Grandmother\'s cookbook','book',1,18,'book','Handwritten recipes for dishes nobody can make on rations.'],
  ['news','Last free newspaper','book',1,24,'page','The final edition before the presses were seized. The headline is one word: NO.'],
  ['manual','Radio repair manual','book',1,28,'book','Schematics for building a receiver from scrap. Dangerous in the right hands.'],
  ['samizdat','Samizdat bundle','book',2,115,'page','Carbon copies of banned essays, typed and retyped by hand.'],
  ['shakes','Complete works of Shakespeare','book',2,120,'book','Thirty-seven plays about kings who lie and the people who see through them.'],
  ['origin','On the Origin of Species','book',2,135,'book','An 1859 edition. The curriculum replaced it with a single approved paragraph.'],
  ['gray','1858 anatomy textbook','book',3,280,'book','Engraved plates of the human body. Medics in the network need it.'],
  ['gutenberg','Gutenberg Bible leaf','book',4,960,'page','A single printed page from the 1450s, from the press that put books in ordinary hands.'],
  ['zine','Punk zines','art',0,8,'poster','Photocopied, stapled, furious. The scene that would not shut up.'],
  ['photo','Darkroom photographs','art',0,14,'frame','Silver prints of the city before the wall. Faces, markets, a parade.'],
  ['woodcut','Woodcut print','art',1,32,'frame','A carved block print of workers with raised fists. Old style, same message.'],
  ['vase','Glazed ceramic vase','art',1,36,'jar','Hand-thrown, with a crackle glaze. Somebody made it just to be beautiful.'],
  ['icon','Painted icon','art',2,165,'frame','Gold leaf and tempera on wood, three hundred years old.'],
  ['sculpt','Marble hand fragment','art',2,195,'bust','A hand broken from a statue of a forgotten senator. Still reaching.'],
  ['tapestry','Woven tapestry','art',3,450,'frame','Wool and silk, the whole history of the river city told in thread.'],
  ['sunflower','Van Gogh sunflower study','art',4,1440,'frame','An oil sketch of sunflowers in a jug, signed Vincent. The ministry said it was lost in a fire.'],
  ['coin','Silver dollar','relic',0,12,'coin','Real silver, from when money was money. Heavy in the hand.'],
  ['cassette','Mixtape cassettes','relic',0,10,'tape','Handwritten labels: "songs for the long night". All unlicensed.'],
  ['camera','35mm film camera','relic',1,40,'camera','A fully mechanical camera. No chip, no upload, no record of what it saw.'],
  ['typew','Manual typewriter','relic',1,48,'typew','Untraceable. No network, no logs, just ink on paper.'],
  ['globe','School globe','relic',1,36,'globe','A globe showing countries that the official maps no longer admit exist.'],
  ['watch','Pocket watch','relic',2,125,'watch','A wind-up watch, engraved "for forty years of service". Still keeps time.'],
  ['gramo','Gramophone','relic',2,150,'gramo','A hand-cranked record player with a brass horn. No electricity needed.'],
  ['press','Printing press plate','relic',2,180,'box','A lead type tray from an underground press, set with the first line of a pamphlet.'],
  ['tele','Brass telescope','relic',3,330,'tele','A ship captain\'s telescope. The state says the stars are not worth looking at.'],
  ['moonrock','Lunar sample display','relic',4,1650,'rock','A chip of moon rock in a lucite block, a gift from the first landing. Proof of what people can do.'],
  ['phone','Pre-ban smartphone','tech',0,12,'phone','A cracked phone from before the network was locked. The photo roll is still full.'],
  ['walkie','Encrypted walkie-talkie','tech',1,36,'radio','A pair of radios with scrambler chips. The network talks on these.'],
  ['jammer','Signal jammer','tech',2,135,'chip','A pocket jammer that blinds trackers for a few hundred metres.'],
  ['laptop','Air-gapped laptop','tech',2,150,'laptop','A laptop that has never touched the network. Clean, and full of files.'],
  ['satphone','Satellite phone','tech',3,420,'phone','It can call outside the wall. One call could change everything.'],
  ['potato','Potatoes','food',0,2,'potato','Dug from a secret patch of soil on a rooftop.'],
  ['carrot','Carrots','food',0,2,'carrot','Crooked, sweet, and nobody rationed them.'],
  ['tomato','Tomatoes','food',1,6,'tomato','Real tomatoes that taste like summer, not the grey paste from the depot.'],
  ['strawb','Strawberries','food',2,30,'berry','A punnet of red. Kids line up for one each.'],
  ['spud','Seed potatoes','seed',0,1,'seed','Small, knobbly and full of eyes. A variety the ration farms dropped.'],
  ['cseed','Carrot seeds','seed',0,1,'seed','A paper twist of tiny seeds, dated before the ban.'],
  ['tseed','Tomato seeds','seed',1,10,'seed','Saved from an heirloom variety the ration farms dropped.'],
  ['berryr','Strawberry runners','seed',2,55,'seed','Rooted cuttings in damp newspaper.'],
  ['herbs','Herb cuttings','seed',2,60,'seed','Rosemary, thyme and basil, wrapped in wet cloth. Still fragrant.'],
  ['crocus','Saffron crocus bulbs','seed',3,180,'seed','Purple flowers with three red threads each. Rare, and worth it.'],
  ['scrapm','Scrap metal','mat',0,1,'ingot','Bent steel, hinges, a car door. Everything gets used.'],
  ['cloth','Cloth scraps','mat',0,1,'cloth','Old curtains and uniforms, cut into usable strips.'],
  ['spring','Gun springs','mat',1,6,'spring','Recoil and magazine springs, sorted by size in a biscuit tin.'],
  ['powder','Gunpowder','mat',1,7,'jar','A tin of smokeless powder. Keep it far from the stove.'],
  ['chems','Medical supplies','mat',1,8,'med','Gauze, antiseptic and painkillers from a clinic storeroom.'],
  ['gparts','Gun parts','mat',1,9,'cog','Bolts, triggers and barrels stripped from captured weapons.'],
  ['kevf','Kevlar fibre','mat',2,60,'weave','A roll of aramid cloth. Stops what thread cannot.'],
  ['badge','Enforcer badge','tech',0,5,'badge','Stamped with a number, not a name. Enforcers are not allowed names.'],
  ['dcore','Drone core','tech',1,44,'chip','The cognition chip from a scanner drone. Still warm, still listening.'],
  ['servo','Hound servo','tech',1,56,'core','A leg actuator from a hound unit. Engineers in the resistance pay well for these.'],
  ['gel','Nanogel vial','tech',2,120,'stim','Military-grade healing gel. Field medics carry three. You took one.'],
  ['scope','Marksman optic','tech',2,135,'scope2','A smart scope that tags heartbeats through walls.'],
  ['wcore','Warden reactor','tech',3,480,'core','The glowing heart of a Warden mech. It could power a whole block for a winter.'],
  ['ckey','Censor\'s master key','tech',4,1500,'chip','A key that opens every sealed archive in the city. The Directorate will want it back.'],
  ['fuel','Fuel can','mat',0,2,'jerrycan','Five litres of diesel, siphoned from an abandoned patrol car.'],
  ['wire','Copper wire','mat',0,1,'spring','Stripped from dead walls. Someone always needs it.'],
  ['gpu','Graphics card','tech',2,180,'chip','A pre-ban graphics card. Nobody is allowed to make them like this any more.']
].forEach(([id, name, type, rarity, value, icon, text]) => {
  const extra = type === 'food' ? { food: FOOD[rarity] } : type === 'drink' ? { water: 25 } : {};
  add(id, name, type, rarity, value, icon, text, extra);
});

add('water', 'Water bottle', 'drink', 0, 4, 'bottle', 'Sealed, clean and not from a Directorate tap.', { water: 45 });
add('juice', 'Juice carton', 'drink', 0, 5, 'carton', 'Mostly sugar and Valu branding. It still goes down well.', { water: 30, food: 10 });
add('canteen', 'Full canteen', 'drink', 1, 12, 'canteen', 'A dented steel canteen, filled to the neck.', { water: 80 });

add('bandage', 'Bandage', 'med', 0, 5, 'bandage', 'A roll of clean gauze. Stops a light bleed.');
add('tourniquet', 'Tourniquet', 'med', 1, 10, 'tourniquet', 'A strap and a windlass. Stops a heavy bleed.');
add('splint', 'Splint', 'med', 0, 10, 'splint', 'Two slats and webbing. Holds a fractured limb together.');
add('medkit', 'Medkit', 'med', 1, 20, 'med', 'Restores lost health, worst wound first.');
add('painkiller', 'Painkillers', 'med', 1, 12, 'pill', 'A strip of pills. The pain can wait a few minutes.');
add('surgery', 'Surgery kit', 'med', 2, 60, 'surgery', 'Clamps, sutures and a steady hand. Gets a ruined part working again.');

// Rounds are valued one at a time.
add('r_pistol', 'Pistol rounds', 'ammo', 0, 1, 'rounds', 'Cheap, common and weak against armor.', { ammo: 'pistol' });
add('r_light', 'Light rounds', 'ammo', 0, 1, 'rounds', 'The accurate all-rounder.', { ammo: 'light' });
add('r_heavy', 'Heavy rounds', 'ammo', 0, 3, 'rounds', 'Big, slow to fire and good through armor.', { ammo: 'heavy' });
add('r_shell', 'Shells', 'ammo', 0, 2, 'shell', 'Devastating up close, poor against armor.', { ammo: 'shell' });

add('m_pistol', 'Pistol magazine', 'mag', 0, 6, 'mag', 'Fits every gun that takes pistol rounds.', { ammo: 'pistol', rounds: 18 });
add('m_light', 'Light magazine', 'mag', 0, 10, 'mag', 'Fits every gun that takes light rounds.', { ammo: 'light', rounds: 30 });
add('m_heavy', 'Heavy magazine', 'mag', 0, 12, 'mag', 'Fits every gun that takes heavy rounds.', { ammo: 'heavy', rounds: 10 });
add('m_pistol_x', 'Extended pistol magazine', 'mag', 1, 20, 'mag', 'Twice the pistol rounds between reloads.', { ammo: 'pistol', rounds: 36 });
add('m_light_x', 'Extended light magazine', 'mag', 1, 30, 'mag', 'Twice the light rounds between reloads.', { ammo: 'light', rounds: 60 });
add('m_heavy_x', 'Extended heavy magazine', 'mag', 1, 35, 'mag', 'Twice the heavy rounds between reloads.', { ammo: 'heavy', rounds: 20 });
add('cell', 'Charge cell', 'mag', 1, 30, 'cell', 'Powers a laser, beam or rail weapon. Recharges at home.', { ammo: 'cell', rounds: 20 });

// Pieces only open a door of the map they are found on. They are Rare for looks, and never in a loot table.
add('halfcard', 'Manager\'s keycard half', 'piece', 2, 0, 'chip', 'Snapped down the middle. The other half opens an office.');
add('artcard', 'Collection keycard half', 'piece', 2, 0, 'chip', 'Half of a gold card for a collection that is on no list.');
add('fuse', 'Armory fuse', 'piece', 2, 0, 'cell', 'The armory door has no power without these.');
add('seal', 'Evidence seal', 'piece', 2, 0, 'badge', 'A stamped disc that the evidence room\'s lock reads.');
add('akey', 'Archive key', 'piece', 2, 0, 'core', 'Heavy, black and not numbered. There is only one.');
