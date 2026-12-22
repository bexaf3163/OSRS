import type { QuestFact } from '../../src/domain/planning/catalogue.ts';

/** Reviewed walkthrough deliveries, not inferred from item names or the reusable-equipment registry. */
export const REVIEWED_FLOWS: Record<string, { revision: number; flow: NonNullable<QuestFact['resourceFlow']> }> = {
  "Cook's Assistant": { revision: 15421926, flow: {
    consumes: [{ name: 'Egg', count: 1 }, { name: 'Bucket of milk', count: 1 }, { name: 'Pot of flour', count: 1 }],
    receives: [], uncertainReceipts: ['Bucket', 'Pot'], partialDelivery: true,
  } },
  "Doric's Quest": { revision: 15421947, flow: {
    consumes: [{ name: 'Clay', count: 6 }, { name: 'Copper ore', count: 4 }, { name: 'Iron ore', count: 2 }],
    receives: [{ name: 'Bronze pickaxe', count: 1, when: 'start' }], partialDelivery: false,
  } },
  'Imp Catcher': { revision: 15375330, flow: {
    consumes: ['Black bead', 'Yellow bead', 'Red bead', 'White bead'].map(name => ({ name, count: 1 })),
    receives: [{ name: 'Amulet of accuracy', count: 1, when: 'complete' }], partialDelivery: false,
  } },
  'Sheep Shearer': { revision: 15421927, flow: {
    consumes: [{ name: 'Ball of wool', count: 20 }], receives: [], acquisitionTools: ['Shears'], partialDelivery: true,
  } },
  'Rune Mysteries': { revision: 15430324, flow: {
    // The newly given talisman is handed over and returned: one net new talisman, never a purchase of the player's old one.
    consumes: [], receives: [{ name: 'Air talisman', count: 1, when: 'complete' }],
    unknownItems: ['Research package', 'Notes'], partialDelivery: false, fromStartOnly: true,
  } },
  'Romeo & Juliet': { revision: 15421921, flow: {
    consumes: [{ name: 'Cadava berries', count: 1 }], receives: [],
    unknownItems: ['Message', 'Cadava potion'], partialDelivery: false, fromStartOnly: true,
  } },
  'X Marks the Spot': { revision: 15367156, flow: {
    consumes: [], receives: [], unknownItems: ['Treasure scroll', 'Mysterious orb', 'Ancient casket'],
    // The lamp is not assigned XP; the beginner scroll box is conditional on existing possession.
    uncertainReceipts: ['Antique lamp', 'Scroll box (beginner)'], partialDelivery: false, fromStartOnly: true,
  } },
  'The Restless Ghost': { revision: 15422071, flow: {
    // Escape the skeleton; no bought ingredient or mandatory kill. The giver may reuse an existing amulet,
    // but the ghost is only talked to while it is worn, so one is held at the end.
    consumes: [], receives: [], unknownItems: ["Ghost's skull"], ensures: ['Ghostspeak amulet'],
    partialDelivery: false, fromStartOnly: true,
  } },
  'Lost City': { revision: 15398217, flow: {
    // The Dramen branch is cut after the Tree spirit and carved into the staff that opens Zanaris; the quest ends wielding it.
    consumes: [], receives: [], unknownItems: ['Dramen branch'], ensures: ['Dramen staff'], partialDelivery: false, fromStartOnly: true,
  } },
  "Merlin's Crystal": { revision: 15393586, flow: {
    // The beggar takes the bread; the wax becomes the black candle, which burns with the bat bones in the star; Excalibur is kept.
    consumes: [{ name: 'Bread', count: 1 }, { name: 'Bucket of wax', count: 1 }, { name: 'Bat bones', count: 1 }], receives: [], unknownItems: ['Black candle'],
    ensures: ['Excalibur'], partialDelivery: false, fromStartOnly: true,
  } },
  'Nature Spirit': { revision: 15438775, flow: {
    // The silver sickle is blessed at the grotto; the druid pouch is first obtained here (Wiki Druid pouch). Both are kept.
    consumes: [{ name: 'Silver sickle', count: 1 }], receives: [], unknownItems: [],
    ensures: ['Silver sickle (b)', 'Druid pouch'], partialDelivery: false, fromStartOnly: true,
  } },
  // The feather becomes the quill; the scroll, quill and orb are quest items. The two lamps are spent at once.
  'Client of Kourend': { revision: 15384473, flow: {
    consumes: [{ name: 'Feather', count: 1 }], receives: [], unknownItems: ['Enchanted scroll', 'Enchanted quill', 'Mysterious orb'],
    uncertainReceipts: ['Antique lamp'], partialDelivery: false, fromStartOnly: true,
  } },
  // Tenzing takes the food and the spiked boots (made from the bought climbing boots and the bar). The ale comes
  // from the pub's bar during the quest; lost bets with Harold are not counted. Steel claws are the reward.
  'Death Plateau': { revision: 15382205, flow: {
    consumes: [{ name: 'Bread', count: 10 }, { name: 'Trout', count: 10 }, { name: 'Iron bar', count: 1 }, { name: 'Coins', count: 12 }],
    receives: [{ name: 'Steel claws', count: 1, when: 'complete' }],
    unknownItems: ['Asgarnian ale', 'IOU', 'Combination', 'Stone ball', 'Certificate', 'Climbing boots', 'Spiked boots', 'Secret way map'],
    partialDelivery: false, fromStartOnly: true,
  } },
  // Nothing is used up; the Varlamore Envoy is a quest book. The reward coins are paid at the end.
  'The Depths of Despair': { revision: 15428000, flow: {
    consumes: [], receives: [], unknownItems: ['The Varlamore Envoy'], partialDelivery: false, fromStartOnly: true,
  } },
  // The address label and the totem are quest items; only boat fares are paid.
  'Tribal Totem': { revision: 15240951, flow: {
    consumes: [], receives: [], unknownItems: ['Address label', 'Totem'], partialDelivery: false, fromStartOnly: true,
  } },
  // The bellows take the leather and thread; four coal smelt the elemental ore. The knife and needle are kept.
  'Elemental Workshop I': { revision: 15432274, flow: {
    consumes: [{ name: 'Coal', count: 4 }, { name: 'Leather', count: 1 }, { name: 'Thread', count: 1 }],
    receives: [{ name: 'Elemental shield', count: 1, when: 'complete' }],
    unknownItems: ['Battered book', 'Battered key', 'Stone bowl', 'Elemental ore', 'Elemental metal'], partialDelivery: false, fromStartOnly: true,
  } },
  // Feathers and wolf bones become the ogre arrows Rantz keeps; you keep his ogre bow and the bellows (Freeing Skrach Uglogwee needs both).
  'Big Chompy Bird Hunting': { revision: 15411096, flow: {
    consumes: [{ name: 'Feather', count: 100 }, { name: 'Wolf bones', count: 4 }], receives: [{ name: 'Ogre bow', count: 1, when: 'complete' }, { name: 'Ogre bellows', count: 1, when: 'complete' }],
    unknownItems: ['Achey tree logs', 'Ogre arrow shaft', 'Ogre arrow', 'Bloated toad', 'Raw chompy', 'Seasoned chompy'],
    partialDelivery: true, fromStartOnly: true,
  } },
  // The beer, the berries and vial (the dye), the lens, the earth runes and the sand are all handed over or used up.
  'The Hand in the Sand': { revision: 15355846, flow: {
    consumes: [{ name: 'Beer', count: 1 }, { name: 'Vial', count: 1 }, { name: 'Redberries', count: 1 }, { name: 'White berries', count: 1 },
      { name: 'Lantern lens', count: 1 }, { name: 'Earth rune', count: 5 }, { name: 'Bucket of sand', count: 1 }],
    receives: [], unknownItems: ['Rota', 'Sand', "Wizard's head", 'Truth serum', 'Magical orb', 'Pink dye', 'Rose-tinted lens', "Sandy's rota"],
    partialDelivery: true, fromStartOnly: true,
  } },
  // Everything but the tinderbox goes into the balloon, its sandbags and the flight (logs burn on the way).
  'Enlightened Journey': { revision: 15375125, flow: {
    consumes: [{ name: 'Papyrus', count: 3 }, { name: 'Ball of wool', count: 1 }, { name: 'Potatoes(10)', count: 1 }, { name: 'Empty sack', count: 8 },
      { name: 'Candle', count: 1 }, { name: 'Yellow dye', count: 1 }, { name: 'Red dye', count: 1 }, { name: 'Silk', count: 10 },
      { name: 'Bowl', count: 1 }, { name: 'Logs', count: 10 }, { name: 'Willow branch', count: 12 }],
    receives: [], unknownItems: ['Balloon structure', 'Origami balloon', 'Sandbag'], partialDelivery: true, fromStartOnly: true,
  } },
  // Robert O'Reilly takes the stew; the poison, letter and chest contents stay quest items. The 2,000 coins come at the end.
  'The Queen of Thieves': { revision: 15380705, flow: {
    consumes: [{ name: 'Stew', count: 1 }], receives: [], unknownItems: ['Poison', 'Letter', "Hughes' letter"], partialDelivery: false, fromStartOnly: true,
  } },
  // The clay mends the golem; the vial becomes ink and the papyrus the program. The phoenix feather is grabbed in the quest; the gate keeps the pass.
  'The Golem': { revision: 15404399, flow: {
    consumes: [{ name: 'Soft clay', count: 4 }, { name: 'Vial', count: 1 }, { name: 'Papyrus', count: 1 }, { name: 'Shantay pass', count: 1 }], receives: [],
    unknownItems: ['Letter', 'Statuette', 'Black mushroom', 'Black mushroom ink', 'Phoenix quill', 'Golem program', 'Display cabinet key', 'Strange implement'], partialDelivery: true, fromStartOnly: true,
  } },
  // The Male Slave keeps the desert shirt and robe; one bar and the feathers become the prototype dart. Spare bars cover failed attempts.
  'The Tourist Trap': { revision: 15438146, flow: {
    consumes: [{ name: 'Desert shirt', count: 1 }, { name: 'Desert robe', count: 1 }, { name: 'Bronze bar', count: 1 }, { name: 'Feather', count: 10 }, { name: 'Shantay pass', count: 1 }], receives: [],
    unknownItems: ['Metal key', 'Slave shirt', 'Slave robe', 'Slave boots', 'Technical plans', 'Prototype dart tip', 'Prototype dart', 'Barrel', 'Ana in a barrel', 'Wrought iron key', 'Bedabin key'],
    uncertainReceipts: ['Bronze bar'], partialDelivery: true, fromStartOnly: true,
  } },
  // A short Varlamore tale: nothing is brought or used up.
  'Children of the Sun': { revision: 15431140, flow: {
    consumes: [], receives: [], unknownItems: [], partialDelivery: false, fromStartOnly: true,
  } },
  // The pickaxe and lit candle are kept; the brooch, book, key and silverware stay quest items.
  'The Lost Tribe': { revision: 15409910, flow: {
    consumes: [], receives: [], unknownItems: ['Brooch', 'Goblin symbol book', 'Key', 'Silverware', 'Peace treaty'], partialDelivery: false, fromStartOnly: true,
  } },
  // The rope stays on the boulder and the plank may stay at the flat stone; mud, fruit and rocks are quest items.
  'Mountain Daughter': { revision: 15389202, flow: {
    consumes: [{ name: 'Rope', count: 1 }, { name: 'Plank', count: 1 }], receives: [],
    unknownItems: ['Mud', 'Thorny bushes fruit', 'Necklace', 'Corpse of woman', 'Muddy rocks', 'Bearhead'], uncertainReceipts: ['Plank'], partialDelivery: true, fromStartOnly: true,
  } },
  // The bear fur goes into the fake head; the farm supplies the rest of the kit (inStep items).
  'Getting Ahead': { revision: 15408298, flow: {
    consumes: [{ name: 'Bear fur', count: 1 }], receives: [], unknownItems: ['Soft clay', 'Clay head', 'Fur head', 'Bloody head'], partialDelivery: true, fromStartOnly: true,
  } },
  // Each of the ten drinks is paid for at the bar; the card stays a quest item.
  "Alfred Grimhand's Barcrawl": { revision: 15438938, flow: {
    consumes: [{ name: 'Coins', count: 208 }], receives: [], unknownItems: ['Barcrawl card'], partialDelivery: true, fromStartOnly: true,
  } },
  // Thormac lends the cage; the jail key opens Velrak's cell and Velrak's dusty key is kept.
  'Scorpion Catcher': { revision: 15418532, flow: {
    consumes: [], receives: [], unknownItems: ['Scorpion cage', 'Jail key'], partialDelivery: false, fromStartOnly: true,
  } },
  // The logs, salt, sap, linen and a waterskin go into the embalming and the guardian; the gate keeps the pass; the kitten stays yours and the catspeak amulet is the reward.
  "Icthlarin's Little Helper": { revision: 15431048, flow: {
    consumes: [{ name: 'Willow logs', count: 1 }, { name: 'Bag of salt', count: 1 }, { name: 'Bucket of sap', count: 1 }, { name: 'Linen', count: 1 },
      { name: 'Waterskin(4)', count: 1 }, { name: 'Shantay pass', count: 1 }], receives: [{ name: 'Catspeak amulet', count: 1, when: 'complete' }],
    unknownItems: ['Holy symbol', 'Canopic jar', 'Crondis canopic jar', 'Het canopic jar', 'Apmeken canopic jar', 'Scabaras canopic jar'], partialDelivery: true, fromStartOnly: true,
  } },
  // The coins buy the clothes; the runes cast Telekinetic Grab; logs, coal and the bar feed the spinning machine and the axe; the pie and sapphires are handed in.
  'The Giant Dwarf': { revision: 15430115, flow: {
    consumes: [{ name: 'Coins', count: 200 }, { name: 'Air rune', count: 1 }, { name: 'Law rune', count: 1 }, { name: 'Logs', count: 1 }, { name: 'Coal', count: 1 },
      { name: 'Iron bar', count: 1 }, { name: 'Sapphire', count: 3 }, { name: 'Redberry pie', count: 1 }], receives: [],
    unknownItems: ['Book on costumes', 'Exquisite clothes', 'Exquisite boots', 'Dwarven battleaxe', 'Left boot', 'Right boot'], partialDelivery: true, fromStartOnly: true,
  } },
  // Nothing is brought; the poison, scrolls, key and armour are quest items.
  'Hazeel Cult': { revision: 15328196, flow: {
    consumes: [], receives: [], unknownItems: ['Poison', 'Hazeel scroll', 'Chest key', 'Carnillean armour'], partialDelivery: false, fromStartOnly: true,
  } },
  // The climbing boots are kept; the prison and cell keys are quest items.
  'Troll Stronghold': { revision: 15438720, flow: {
    consumes: [], receives: [], unknownItems: ['Prison key', 'Cell key 1', 'Cell key 2'], partialDelivery: false, fromStartOnly: true,
  } },
  // Nothing is brought (the Wilderness visit carries nothing to lose); the scrying orb is a quest item. The reward is the small pouch.
  'Enter the Abyss': { revision: 15292255, flow: {
    consumes: [], receives: [{ name: 'Small pouch', count: 1, when: 'complete' }], unknownItems: ['Scrying orb'], partialDelivery: false, fromStartOnly: true,
  } },
  // The vodka and pineapple make the drunk parrot; the logs, grain, chickens and ranarr potion go to Eadgar and Sanfew. The boots and pestle are kept.
  "Eadgar's Ruse": { revision: 15376618, flow: {
    consumes: [{ name: 'Vodka', count: 1 }, { name: 'Pineapple chunks', count: 1 }, { name: 'Logs', count: 1 }, { name: 'Grain', count: 10 },
      { name: 'Raw chicken', count: 5 }, { name: 'Ranarr potion (unf)', count: 1 }], receives: [],
    unknownItems: ['Parrot', 'Drunk parrot', 'Dirty robe', 'Fake man', 'Goutweed', 'Troll thistle', 'Dried thistle', 'Ground thistle', 'Troll potion'], partialDelivery: true, fromStartOnly: true,
  } },
  // The lantern, tools and rope are kept; the magic stone and stone bowl are quest items.
  'Tears of Guthix': { revision: 15292296, flow: {
    consumes: [], receives: [], unknownItems: ['Magic stone', 'Stone bowl'], partialDelivery: false, fromStartOnly: true,
  } },
  // The runes are cast at the Strange Device and the rope tied on the way; darts and food are spent in fights.
  'Tale of the Righteous': { revision: 15402882, flow: {
    consumes: [{ name: 'Air rune', count: 6 }, { name: 'Mind rune', count: 3 }, { name: 'Rope', count: 1 }], receives: [],
    unknownItems: [], uncertainReceipts: ['Bronze dart', 'Trout'], partialDelivery: true, fromStartOnly: true,
  } },
  // Nothing is brought or used up; the 2,000 coins are paid at the end.
  'The Ascent of Arceuus': { revision: 15366179, flow: {
    consumes: [], receives: [], unknownItems: ['Device'], partialDelivery: false, fromStartOnly: true,
  } },
  // The yellow dye, swamp tar and 50 coins pay for the eagle disguise in Varrock; the feathers and seed are quest items.
  "Eagles' Peak": { revision: 15389796, flow: {
    consumes: [{ name: 'Yellow dye', count: 1 }, { name: 'Swamp tar', count: 1 }, { name: 'Coins', count: 50 }], receives: [],
    unknownItems: ['Bird book', 'Metal feather', 'Bronze feather', 'Silver feather', 'Golden feather', 'Odd bird seed', 'Eagle feather', 'Eagle cape', 'Fake beak'],
    partialDelivery: false, fromStartOnly: true,
  } },
  // The milky nettle tea goes to the Old Crone, silk and thread repair the model ship, the slime dyes the bedsheet and the oak longbow
  // is signed for Ak-Haranu; the dyes left over and the tools are kept, the ecto-tokens pay the boat to Dragontooth Island.
  // Since the December 2026 update each Rune-Draw game with Robin costs 25 coins and takes at least four wins; the Wiki asks for about 400.
  'Ghosts Ahoy': { revision: 15437252, flow: {
    consumes: [{ name: 'Bucket of milk', count: 1 }, { name: 'Nettle tea', count: 1 }, { name: 'Silk', count: 1 }, { name: 'Thread', count: 1 },
      { name: 'Bucket of slime', count: 1 }, { name: 'Oak longbow', count: 1 }, { name: 'Coins', count: 400 }],
    receives: [],
    unknownItems: ['Ecto-token', 'Model ship', 'Map scrap', 'Treasure map', 'Book of haricanto', 'Translation manual', 'Bedsheet', 'Petition form', 'Bone key', 'Chest key', 'Robes'],
    uncertainReceipts: ['Red dye', 'Yellow dye', 'Blue dye'],
    partialDelivery: true, fromStartOnly: true,
  } },
  // Nothing is brought or used up; the tinderbox is found in the tower and the puzzle parts are quest items.
  'The Forsaken Tower': { revision: 15316647, flow: {
    consumes: [], receives: [],
    unknownItems: ['Generator crank', '5-gallon jug', '8-gallon jug', 'Old notes', 'Unknown fluid', 'Energy disk', "Dinh's hammer"],
    partialDelivery: false, fromStartOnly: true,
  } },
  // Melina keeps the sapphire amulet; the spade and the ghostspeak amulet are kept, the key, journal, scroll and letter are quest items.
  'Making History': { revision: 15423882, flow: {
    consumes: [{ name: 'Sapphire amulet', count: 1 }], receives: [],
    unknownItems: ['Ecto-token', 'Enchanted key', 'Chest', 'Journal', 'Scroll', 'Letter'],
    partialDelivery: true, fromStartOnly: true,
  } },
  // The pot is filled with flour and kept; the thread, flypaper, prints and items of the suspects are quest items.
  'Murder Mystery': { revision: 15430322, flow: {
    consumes: [], receives: [],
    unknownItems: ['Pungent pot', "Criminal's dagger", 'Flypaper', "Criminal's thread", 'Silver cup', 'Silver pot', 'Silver book', 'Silver bottle', 'Silver necklace', 'Silver needle', 'Killers print'],
    partialDelivery: false, fromStartOnly: true,
  } },
  // The oak logs, wool and nails repair the foundry; the hammer and chisel are kept, the bars and the sword are the foundry's.
  'Sleeping Giants': { revision: 15241064, flow: {
    consumes: [{ name: 'Oak logs', count: 3 }, { name: 'Wool', count: 1 }, { name: 'Steel nails', count: 10 }], receives: [],
    unknownItems: ['Preform', 'Bucket'],
    partialDelivery: true, fromStartOnly: true,
  } },
  // One H.A.M. set is worn by the player, the other goes to Zanik (counted as used up); the lantern and pickaxe are kept.
  'Death to the Dorgeshuun': { revision: 15396862, flow: {
    consumes: ['Ham hood', 'Ham shirt', 'Ham robe', 'Ham gloves', 'Ham boots', 'Ham cloak', 'Ham logo'].map((name) => ({ name, count: 1 })), receives: [],
    unknownItems: ['Zanik'],
    uncertainReceipts: ['Trout'],
    partialDelivery: false, fromStartOnly: true,
  } },
  // Coins, gold bar and death rune go to the guards, the bones to Toban, a rope to the tree and the potion parts into the ogre potion.
  Watchtower: { revision: 15367228, flow: {
    consumes: [{ name: 'Coins', count: 20 }, { name: 'Gold bar', count: 1 }, { name: 'Death rune', count: 1 }, { name: 'Dragon bones', count: 1 },
      { name: 'Rope', count: 1 }, { name: 'Guam potion (unf)', count: 1 }, { name: 'Jangerberries', count: 1 }, { name: 'Bat bones', count: 1 }],
    receives: [],
    unknownItems: ['Fingernails', 'Ogre tooth', 'Relic part 1', 'Relic part 2', 'Relic part 3', 'Ogre relic', 'Rock cake', 'Skavid map', 'Cave nightshade', 'Magic ogre potion', 'Crystal'],
    uncertainReceipts: ['Rope'],
    partialDelivery: true, fromStartOnly: true,
  } },
  // Sandstone and granite become the statue, the logs, candle and coal go on the braziers, the bread to Pentyn and the runes into
  // three spells; the chisel and tinderbox are kept, the spare granite piece too.
  "Enakhra's Lament": { revision: 15411975, flow: {
    consumes: [{ name: 'Sandstone (10kg)', count: 5 }, { name: 'Sandstone (2kg)', count: 1 }, { name: 'Granite (5kg)', count: 1 }, { name: 'Soft clay', count: 1 },
      { name: 'Bread', count: 1 }, { name: 'Candle', count: 1 }, { name: 'Logs', count: 1 }, { name: 'Oak logs', count: 1 }, { name: 'Willow logs', count: 1 },
      { name: 'Maple logs', count: 1 }, { name: 'Coal', count: 1 }, { name: 'Air rune', count: 7 }, { name: 'Fire rune', count: 4 }, { name: 'Earth rune', count: 2 },
      { name: 'Chaos rune', count: 3 }],
    receives: [],
    unknownItems: ['Camel mould', 'Stone head', 'Base', 'Body', 'Statue', 'M sigil', 'Z sigil', 'K sigil', 'R sigil', 'Sandstone base', 'Sandstone body'],
    partialDelivery: true, fromStartOnly: true,
  } },
  // The coal smelts the two elemental ores; the hammer and pickaxe are kept, the ore, bars, cogs, pipe and books are quest items.
  'Elemental Workshop II': { revision: 15271178, flow: {
    consumes: [{ name: 'Coal', count: 8 }], receives: [],
    unknownItems: ['Battered key', 'Elemental ore', 'Elemental metal', 'Primed bar', 'Primed mind bar', 'Mind bar', 'Claw', 'Cog', 'Pipe', 'Beaten book', 'Slashed book'],
    uncertainReceipts: ['Trout'],
    partialDelivery: true, fromStartOnly: true,
  } },
  // The coins pay the camels, beers, urchin and snake pot; headpiece and beard become the kept desert disguise, the bucket of dung
  // goes to the Hag; the gloves are kept, the blackjack, jewels, charm and basket are quest items.
  'The Feud': { revision: 15376145, flow: {
    consumes: [{ name: 'Coins', count: 517 }, { name: 'Kharidian headpiece', count: 1 }, { name: 'Fake beard', count: 1 }, { name: 'Bucket', count: 1 }],
    receives: [],
    unknownItems: ['Desert disguise', 'Oak blackjack', 'Willow blackjack', 'Jewels', 'Snake charm', 'Snake basket', 'Beer', 'Ugthanki dung', 'Poison'],
    uncertainReceipts: ['Trout'],
    partialDelivery: true, fromStartOnly: true,
  } },
  // The sap and mud rune become magic glue, the logs go into Oaknock's machine; the tools are kept, the discs and glue are quest items.
  'The Eyes of Glouphrie': { revision: 15292355, flow: {
    consumes: [{ name: 'Bucket of sap', count: 1 }, { name: 'Mud rune', count: 1 }, { name: 'Maple logs', count: 1 }, { name: 'Oak logs', count: 1 }],
    receives: [],
    unknownItems: ['Ground mud runes', 'Magic glue', 'Disc'],
    uncertainReceipts: ['Trout'],
    partialDelivery: true, fromStartOnly: true,
  } },
  // The candle and rope are lost at the fissure, the wire becomes the Beads of the Dead and the bones open the tomb doors; the spade,
  // chisel, tinderbox and staff are kept.
  'Shilo Village': { revision: 15402098, flow: {
    consumes: [{ name: 'Candle', count: 1 }, { name: 'Rope', count: 1 }, { name: 'Bronze wire', count: 1 }, { name: 'Bones', count: 3 }],
    receives: [],
    unknownItems: ['Wampum belt', 'Stone-plaque', 'Tattered scroll', 'Crumpled scroll', "Zadimus corpse", 'Bone shard', 'Bone key', 'Sword pommel', 'Bone beads', 'Beads of the dead', "Bervirius notes", 'Locating crystal'],
    uncertainReceipts: ['Chaos rune', 'Air rune', 'Trout'],
    partialDelivery: true, fromStartOnly: true,
  } },
  // Only the boat fare is spent; the gas mask, gowns, pigeon cage, apple, distillator and chemicals are free quest items.
  Biohazard: { revision: 15395681, flow: {
    consumes: [{ name: 'Coins', count: 30 }], receives: [],
    unknownItems: ['Gas mask', 'Medical gown', 'Priest gown', 'Pigeon cage', 'Bird feed', 'Rotten apple', 'Key', 'Distillator', 'Plague sample', 'Touch paper', 'Liquid honey', 'Ethenea', 'Sulphuric broline'],
    uncertainReceipts: ['Trout'],
    partialDelivery: true, fromStartOnly: true,
  } },
  // The chisel is kept; the Zealot's key, glowing fungus and crystal are quest items, the lobsters are eaten against Treus Dayth.
  'Haunted Mine': { revision: 15438585, flow: {
    consumes: [], receives: [],
    unknownItems: ["Zealot's key", 'Glowing fungus', 'Innocent-looking key', 'Crystal'],
    uncertainReceipts: ['Lobster'],
    partialDelivery: false, fromStartOnly: true,
  } },
  // Planks, cloth and nails become furniture; the hammer, saw and waxwood are free quest items.
  "Daddy's Home": { revision: 15430506, flow: {
    consumes: [{ name: 'Plank', count: 10 }, { name: 'Bolt of cloth', count: 5 }, { name: 'Steel nails', count: 100 }], receives: [],
    unknownItems: ['Hammer', 'Saw', 'Waxwood log', 'Waxwood plank'],
    uncertainReceipts: ['Lobster'], partialDelivery: false, fromStartOnly: false,
  } },
  // The axe lies next to Marcellus and the plushy is a quest item; nothing is bought or kept.
  'The Ribbiting Tale of a Lily Pad Labour Dispute': { revision: 15270097, flow: {
    consumes: [], receives: [], unknownItems: ['Bronze axe', 'Frog plushy'],
    uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The butler's uniform and the evidence are quest items; nothing is bought.
  'Death on the Isle': { revision: 15375163, flow: {
    consumes: [], receives: [], unknownItems: ["Butler's uniform", 'Shipping contract', 'Drinking flask', 'Threatening note', 'Wine labels'],
    uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The box trap is kept; the needle, hammer, jerboa tails and poultice are found during the quest.
  'At First Light': { revision: 15391671, flow: {
    consumes: [], receives: [], unknownItems: ['Needle', 'Hammer', 'Jerboa tail', 'Smooth leaf', 'Poultice', 'Toy mouse'],
    uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The secateurs are kept; the tablets, notes and translations are quest items.
  'The Garden of Death': { revision: 15413397, flow: {
    consumes: [], receives: [], unknownItems: ['Stone tablet', 'Note', 'Journal'],
    uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The chaos runes charge the wand and Surok keeps the bowl; the talisman is kept.
  'What Lies Below': { revision: 15433913, flow: {
    consumes: [{ name: 'Chaos rune', count: 15 }, { name: 'Bowl', count: 1 }], receives: [],
    unknownItems: ["Rat's letter", 'Wand', 'Infused wand', 'Folder', 'Used folder', 'Intel', "Surok's letter", 'Beacon ring'],
    uncertainReceipts: ['Trout'], partialDelivery: false, fromStartOnly: false,
  } },
  // Fire Bolts spend runes on the jaguar and the dragon; the tools and eggs are found in Tal Teklan.
  'Scrambled!': { revision: 15373706, flow: {
    consumes: [], receives: [], unknownItems: ['Planks', 'Nails', 'Saw', 'Hammer', 'Bowl of water', 'Damiana leaves', 'Large egg', 'Jaguar egg', 'Dragon egg'],
    uncertainReceipts: ['Trout', 'Chaos rune', 'Air rune'], partialDelivery: false, fromStartOnly: false,
  } },
  // The coins pay the merchants and the shark enchants the lyre; the lyre drops from Lanzig and the tinderbox is kept.
  'The Fremennik Trials': { revision: 15437795, flow: {
    consumes: [{ name: 'Coins', count: 5252 }, { name: 'Raw shark', count: 1 }], receives: [],
    unknownItems: ['Golden fleece', 'Golden wool', 'Branch', 'Unstrung lyre', 'Lyre', 'Enchanted lyre', 'Strange object', 'Lit strange object', 'Low alcohol keg', 'Hunters talisman', 'Charged hunters talisman', 'Fremennik ballad', 'Exotic flower', 'Warriors contract', 'Weather forecast', 'Sea fishing map', 'Promissory note', 'Legendary cocktail', 'Champions token', 'Unusual fish', 'Custom bow string', 'Tracking map', 'Fiscal statement', 'Fremennik blade', 'Pet rock', 'Lalli stew'],
    uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The logs, damp planks, barrels, ropes and keys are found in the caverns; the axe, tinderbox and spade are kept.
  "Olaf's Quest": { revision: 15423645, flow: {
    consumes: [], receives: [], unknownItems: ['Windswept logs', 'Damp planks', 'Unusual fish', 'Rotten barrel', 'Rope', 'Key'],
    uncertainReceipts: ['Lobster', 'Chaos rune', 'Air rune'], partialDelivery: false, fromStartOnly: false,
  } },
  // The repairs, Aurel's crate and the silvthrill rod use up the materials; the tools and the sickle are kept.
  'In Aid of the Myreque': { revision: 15438095, flow: {
    consumes: [{ name: 'Plank', count: 11 }, { name: 'Steel nails', count: 44 }, { name: 'Swamp paste', count: 1 }, { name: 'Raw mackerel', count: 10 },
      { name: 'Bronze axe', count: 10 }, { name: 'Tinderbox', count: 4 }, { name: 'Steel bar', count: 2 }, { name: 'Coal', count: 1 }, { name: 'Soft clay', count: 1 },
      { name: 'Rope', count: 1 }, { name: 'Silver bar', count: 1 }, { name: 'Mithril bar', count: 1 }, { name: 'Sapphire', count: 1 }, { name: 'Cosmic rune', count: 1 },
      { name: 'Water rune', count: 1 }, { name: 'Salmon', count: 1 }],
    receives: [], unknownItems: ['Rod mould', 'Silvthrill rod', 'Rod of Ivandis', 'Book of the Sleeping Seven', 'Library key', 'Crate'],
    uncertainReceipts: ['Salmon'], partialDelivery: false, fromStartOnly: false,
  } },
  // The slop of compromise uses every ingredient; the knife is kept.
  'Recipe for Disaster/Freeing the Goblin generals': { revision: 15432105, flow: {
    consumes: [{ name: 'Bread', count: 1 }, { name: 'Orange', count: 1 }, { name: 'Blue dye', count: 1 }, { name: 'Spice', count: 1 }, { name: 'Fishing bait', count: 1 }, { name: 'Bucket of water', count: 1 }, { name: 'Charcoal', count: 1 }],
    receives: [], unknownItems: ['Soggy bread', 'Orange slices', 'Blue orange slices', 'Spicy maggots', 'Slop of compromise'],
    uncertainReceipts: ['Bucket'], partialDelivery: false, fromStartOnly: false,
  } },
  // Rohak drinks the ales and bakes the rock cake from the ingredients and 300 coins; the gloves are kept.
  'Recipe for Disaster/Freeing the Mountain Dwarf': { revision: 15430315, flow: {
    consumes: [{ name: 'Bucket of milk', count: 1 }, { name: 'Pot of flour', count: 1 }, { name: 'Egg', count: 1 }, { name: 'Bowl of water', count: 1 }, { name: 'Asgarnian ale', count: 4 }, { name: 'Coins', count: 304 }],
    receives: [], unknownItems: ['Asgoldian ale', 'Dwarven rock cake'],
    uncertainReceipts: ['Asgarnian ale', 'Coins', 'Bucket', 'Pot', 'Bowl', 'Trout'], partialDelivery: false, fromStartOnly: false,
  } },
  // Nung makes the diving helmet from the fishbowl and wire; one cod and one bread become the fishcake.
  'Recipe for Disaster/Freeing Pirate Pete': { revision: 15431181, flow: {
    consumes: [{ name: 'Empty fishbowl', count: 1 }, { name: 'Bronze wire', count: 3 }, { name: 'Raw cod', count: 1 }, { name: 'Bread', count: 1 }],
    receives: [], ensures: ['Fishbowl helmet', 'Diving apparatus'], unknownItems: ['Mudskipper hide', 'Kelp', 'Ground kelp', 'Crab meat', 'Ground crab meat', 'Ground cod', 'Breadcrumbs', 'Raw fishcake', 'Cooked fishcake', 'Rock'],
    uncertainReceipts: ['Raw cod', 'Bread', 'Trout'], partialDelivery: false, fromStartOnly: false,
  } },
  // The chompy is cooked on Karamja and handed to Rantz's kids; one log burns; the Jubbly goes to Skrach; bow, bellows and tools stay.
  'Recipe for Disaster/Freeing Skrach Uglogwee': { revision: 15430316, flow: {
    consumes: [{ name: 'Raw chompy', count: 1 }, { name: 'Logs', count: 1 }, { name: 'Ball of wool', count: 1 }],
    receives: [], unknownItems: ['Skewered chompy', 'Cooked chompy', 'Bloated toad', 'Balloon toad', 'Rock', 'Raw jubbly', 'Cooked jubbly'],
    uncertainReceipts: ['Ball of wool', 'Ogre arrow'], partialDelivery: false, fromStartOnly: false,
  } },
  // Traiborn takes the 25 bones (in increments), the water goes down the drain and Aris takes a coin; you keep Silverlight (Shadow of the Storm needs it).
  'Demon Slayer': { revision: 15422068, flow: {
    consumes: [{ name: 'Bones', count: 25 }, { name: 'Bucket of water', count: 1 }, { name: 'Coins', count: 1 }],
    receives: [{ name: 'Silverlight', count: 1, when: 'complete' }], unknownItems: ['Silverlight key'],
    uncertainReceipts: ['Trout'], partialDelivery: true, fromStartOnly: false,
  } },
  // The silver bar, bronze wire and thread go into the creature and the coins to the gardener; you keep the Ring of Charos (Garden of Tranquillity needs it).
  'Creature of Fenkenstrain': { revision: 15438383, flow: {
    consumes: [{ name: 'Silver bar', count: 1 }, { name: 'Bronze wire', count: 3 }, { name: 'Thread', count: 5 }, { name: 'Coins', count: 50 }],
    receives: [{ name: 'Ring of Charos', count: 1, when: 'complete' }], unknownItems: ['Marble amulet', 'Obsidian amulet', 'Star amulet', 'Decapitated head', 'Pickled brain', 'Cavern key', 'Tower key', 'Conductor mould', 'Lightning conductor'],
    uncertainReceipts: ['Lobster'], partialDelivery: false, fromStartOnly: false,
  } },
  // The seeds, compost and cures grow the garden; the rune essence becomes the rune dust for the strong plant cure; tools stay.
  'Garden of Tranquillity': { revision: 15419128, flow: {
    consumes: [{ name: 'Marigold seed', count: 1 }, { name: 'Cabbage seed', count: 3 }, { name: 'Onion seed', count: 3 }, { name: 'Ultracompost', count: 2 }, { name: 'Rune essence', count: 1 }, { name: 'Filled plant pot', count: 1 }],
    receives: [], unknownItems: ['Ring of charos(a)', 'Orchid seed', 'Snowdrop seed', 'Delphinium seed', 'White tree shoot', 'White tree sapling', 'Rose seed', 'Vine seed', 'Rune shards', 'Rune dust', 'Magic plant cure', 'Trolley'],
    uncertainReceipts: ['Plant cure'], partialDelivery: false, fromStartOnly: false,
  } },
  // The water brews the strong tea; the chisel and pickaxe stay. The reward is a medium pouch when the player has none.
  'Temple of the Eye': { revision: 15304735, flow: {
    consumes: [{ name: 'Bucket of water', count: 1 }], receives: [{ name: 'Medium pouch', count: 1, when: 'complete' }],
    unknownItems: ['Strong tea', 'Abyssal incantation', 'Unstrung lyre', 'Eye of the abyss'],
    uncertainReceipts: ['Chisel', 'Bronze pickaxe'], partialDelivery: false, fromStartOnly: false,
  } },
  // Traiborn enchants the milk, egg and flour, which become the guide's cake; the tin may come back.
  'Recipe for Disaster/Freeing the Lumbridge Guide': { revision: 15430320, flow: {
    consumes: [{ name: 'Bucket of milk', count: 1 }, { name: 'Egg', count: 1 }, { name: 'Pot of flour', count: 1 }], receives: [],
    unknownItems: ['Enchanted milk', 'Enchanted egg', 'Enchanted flour', 'Raw guide cake', 'Cake of guidance'],
    uncertainReceipts: ['Cake tin'], partialDelivery: false, fromStartOnly: false,
  } },
  // The unfinished potion and slime make the oil that turns the rod oily; the bait catches the eel; the eel, feather and armband go to Achietties; gloves, key and armour stay.
  "Heroes' Quest": { revision: 15385698, flow: {
    consumes: [{ name: 'Harralander potion (unf)', count: 1 }, { name: 'Fishing rod', count: 1 }, { name: 'Fishing bait', count: 1 }],
    receives: [{ name: 'Ice gloves', count: 1, when: 'complete' }],
    unknownItems: ['Blamish snail slime', 'Blamish oil', 'Oily fishing rod', 'Raw lava eel', 'Lava eel', 'Fire feather', 'Jail key', 'Miscellaneous key', 'Candlestick', "Thieves' armband"],
    uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The coins buy the flowers and the support; the ring is given away; the bar becomes the nib and the logs the pen. Only the chosen royal keeps the bow or eats the cake.
  'Throne of Miscellania': { revision: 15414544, flow: {
    consumes: [{ name: 'Coins', count: 1905 }, { name: 'Gold ring', count: 1 }, { name: 'Iron bar', count: 1 }, { name: 'Logs', count: 1 }],
    receives: [], unknownItems: ['Flowers', 'Mixed flowers', 'Giant nib', 'Giant pen', 'Awful anthem', 'Good anthem', 'Treaty'],
    uncertainReceipts: ['Shortbow', 'Cake'], partialDelivery: false, fromStartOnly: false,
  } },
  // The altars turn the dramen staff into the lunar staff; the herbs go into the potion; the thread sews the clothes. Tools, talismans and the lantern stay.
  'Lunar Diplomacy': { revision: 15438701, flow: {
    consumes: [{ name: 'Dramen staff', count: 1 }, { name: 'Guam leaf', count: 1 }, { name: 'Marrentill', count: 1 }, { name: 'Thread', count: 2 }],
    receives: [{ name: 'Seal of passage', count: 1, when: 'start' }],
    unknownItems: ['Lunar staff', 'Emerald lens', 'Emerald lantern', 'Suqah tooth', 'Suqah hide', 'Suqah leather', 'Lunar ore', 'Lunar bar', 'Lunar helm', 'Lunar torso', 'Lunar gloves', 'Lunar boots', 'Lunar legs', 'Lunar amulet', 'Lunar ring', 'Lunar cape', 'Special vial', 'Waking sleep vial', 'Seal of passage'],
    uncertainReceipts: ['Coins'], partialDelivery: false, fromStartOnly: false,
  } },
  // The bars, herbs, hot water, pot and clay go into the favours (the Guthix rest tea, the pot lid, the weathervane); the landing lights' gems are cut and put back; tools stay.
  'One Small Favour': { revision: 15421826, flow: {
    consumes: [{ name: 'Steel bar', count: 4 }, { name: 'Bronze bar', count: 1 }, { name: 'Iron bar', count: 1 }, { name: 'Guam leaf', count: 2 }, { name: 'Marrentill', count: 1 }, { name: 'Harralander', count: 1 }, { name: 'Cup of hot water', count: 1 }, { name: 'Pot', count: 1 }, { name: 'Soft clay', count: 1 }],
    receives: [],
    unknownItems: ['Guthix rest', 'Pot lid', 'Unfired pot lid', 'Animate rock scroll', 'Weathervane pillar', 'Directionals', 'Ornament', 'Steel key ring', 'Uncut opal', 'Uncut jade', 'Uncut red topaz', 'Uncut sapphire'],
    uncertainReceipts: ['Pigeon cage'], partialDelivery: false, fromStartOnly: false,
  } },
  // Nothing the route buys is used up: the artefacts are dug and cleaned in place, and the generals give the ancient mace.
  'Another Slice of H.A.M.': { revision: 15292360, flow: {
    consumes: [], receives: [{ name: 'Ancient mace', count: 1, when: 'complete' }],
    unknownItems: ['Armour shard', 'Axe head', 'Helmet fragment', 'Shield fragment', 'Sword fragment', 'Mace', 'Artefact', 'Goblin symbol book'],
    uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The berries and the toadflax potion make the goblin potion, the dyes go on the goblin mail, the eel catches the whitefish and the gate takes 5 coins; the rod, pestle and lantern stay.
  'Land of the Goblins': { revision: 15397552, flow: {
    consumes: [{ name: 'Toadflax potion (unf)', count: 1 }, { name: 'Vial', count: 1 }, { name: 'Yellow dye', count: 1 }, { name: 'Blue dye', count: 1 }, { name: 'Orange dye', count: 1 },
      { name: 'Purple dye', count: 1 }, { name: 'Raw slimy eel', count: 1 }, { name: 'Coins', count: 5 }], receives: [],
    unknownItems: ['Pharmakos berries', 'Goblin potion', 'Black mushroom', 'Dorgesh-kaan sphere', 'Hemenster whitefish', 'Huzamogaarb key', 'Saragorgak key', 'Horogothgar key',
      'Narogoshuun key', 'Ekeleshuun key', 'Yurkolgokh key'],
    uncertainReceipts: ['Goblin mail', 'Black dye'], partialDelivery: false, fromStartOnly: false,
  } },
  // King Arthur's statue takes the granite and Cromperty's scroll (handed out in the quest), and Arthur keeps the guard disguise; the black armour stays. The knights' runes are cast on the guard.
  "King's Ransom": { revision: 15389125, flow: {
    consumes: [{ name: 'Granite (500g)', count: 1 }, { name: 'Bronze med helm', count: 1 }, { name: 'Iron chainbody', count: 1 }], receives: [],
    unknownItems: ['Animate rock scroll', 'Scrap paper', 'Address form', 'Black knight helm', 'Hair clip', 'Lockpick'],
    uncertainReceipts: ['Law rune', 'Air rune'], partialDelivery: false, fromStartOnly: false,
  } },
  // Caleb takes the five fish, the rubies go into the ring and necklace, Johnathon drinks the antipoison; the blasts burn runes; the steel gauntlets are the reward.
  'Family Crest': { revision: 15423476, flow: {
    consumes: [{ name: 'Shrimps', count: 1 }, { name: 'Salmon', count: 1 }, { name: 'Tuna', count: 1 }, { name: 'Bass', count: 1 }, { name: 'Swordfish', count: 1 }, { name: 'Ruby', count: 2 }, { name: 'Antipoison(4)', count: 1 }],
    receives: [{ name: 'Steel gauntlets', count: 1, when: 'complete' }],
    unknownItems: ['Crest part', 'Perfect gold ore', 'Perfect gold bar', 'Perfect ring', 'Perfect necklace', 'Family crest'],
    uncertainReceipts: ['Air rune', 'Death rune', 'Water rune', 'Earth rune'], partialDelivery: false, fromStartOnly: false,
  } },
  // Nothing the route buys is handed in: the brutal arrows are shot at Slash Bash (some are lost), the knife and ogre bow stay.
  'Zogre Flesh Eaters': { revision: 15395522, flow: {
    consumes: [], receives: [],
    unknownItems: ['Black prism', 'Dragon inn tankard', 'Torn page', 'Papyrus', 'Portrait', 'Signed portrait', 'Strange potion', 'Ogre artefact', 'Necromancy book', 'Book of HAM affairs'],
    uncertainReceipts: ['Bronze brutal'], partialDelivery: false, fromStartOnly: false,
  } },
  // Winelda takes the limpwurt roots for the shiny key; the ice arrows are shot at the Fire Warrior; the boots of lightness stay.
  'Temple of Ikov': { revision: 15363124, flow: {
    consumes: [{ name: 'Limpwurt root', count: 20 }], receives: [{ name: 'Boots of lightness', count: 1, when: 'complete' }],
    unknownItems: ['Lever', 'Shiny key', 'Pendant of Lucien', 'Armadyl pendant', 'Staff of Armadyl'], uncertainReceipts: ['Ice arrows'], partialDelivery: false, fromStartOnly: false,
  } },
  // Nothing is used up: the lantern and tinderbox stay, and the keris is the prize from the chasm.
  'Contact!': { revision: 15431017, flow: {
    consumes: [], receives: [{ name: 'Keris', count: 1, when: 'complete' }], unknownItems: ["Kaleef's parchment"], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // Hild's enchantment takes the death runes; the cake, milk, logs and seeds go into Unferth's chores; tools, clothes, cat and amulet stay.
  'A Tail of Two Cats': { revision: 15394232, flow: {
    consumes: [{ name: 'Death rune', count: 5 }, { name: 'Chocolate cake', count: 1 }, { name: 'Bucket of milk', count: 1 }, { name: 'Logs', count: 1 }, { name: 'Potato seed', count: 4 }],
    receives: [], unknownItems: ['Catspeak amulet (e)', "Doctor's hat", 'Nurse hat'], uncertainReceipts: ['Vial of water'], partialDelivery: false, fromStartOnly: false,
  } },
  // The cat's hell-rat spices season the stew, which Dave eats; the cat stays yours.
  'Recipe for Disaster/Freeing Evil Dave': { revision: 15430317, flow: {
    consumes: [{ name: 'Stew', count: 1 }], receives: [],
    unknownItems: ['Red spice', 'Orange spice', 'Brown spice', 'Yellow spice', 'Spicy stew'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The water douses Skippy and he drinks the nettle tea; the dust, milk and snape grass make the hangover cure; gloves stay.
  'Skippy and the Mogres': { revision: 15396629, flow: {
    consumes: [{ name: 'Bucket of water', count: 1 }, { name: 'Nettle tea', count: 1 }, { name: 'Chocolate dust', count: 1 }, { name: 'Bucket of milk', count: 1 }, { name: 'Snape grass', count: 1 }],
    receives: [], unknownItems: ['Nettle-water', 'Chocolatey milk', 'Hangover cure'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // Sir Tiffy takes 10,000 coins for the Commorb; the Mage of Zamorak takes the essence; the lantern stays.
  'Wanted!': { revision: 15430307, flow: {
    consumes: [{ name: 'Coins', count: 10000 }, { name: 'Rune essence', count: 20 }],
    receives: [], ensures: ['Commorb'], unknownItems: ["Solus's hat"], uncertainReceipts: ['Lobster'], partialDelivery: false, fromStartOnly: false,
  } },
  // The test rooms allow no items: everything used is found inside and stays there.
  'Recruitment Drive': { revision: 15438749, flow: {
    consumes: [], receives: [], unknownItems: ['Steel warhammer', 'Grain', 'Chicken', 'Fox', 'Vial', 'Cake tin', 'Gypsum', 'Knife', 'Spade', 'Key', 'Bronze key', 'Initiate sallet'],
    uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The six elemental runes go on the pillars; Golrie's pebble is kept for Roving Elves (Wiki tip); the rope may stay.
  'Waterfall Quest': { revision: 15438234, flow: {
    consumes: [{ name: 'Air rune', count: 6 }, { name: 'Earth rune', count: 6 }, { name: 'Water rune', count: 6 }],
    receives: [{ name: "Glarial's pebble", count: 1, when: 'complete' }],
    unknownItems: ['Book on baxtorian', 'Large key', "Glarial's amulet", "Glarial's urn", 'Key (Waterfall Dungeon)'],
    uncertainReceipts: ['Rope', 'Lobster'], partialDelivery: false, fromStartOnly: false,
  } },
  // The consecration seed is planted by the chalice; the pebble, rope and spade stay.
  'Roving Elves': { revision: 15401434, flow: {
    consumes: [], receives: [], unknownItems: ['Consecration seed', 'Key (Waterfall Dungeon)', 'Crystal bow', 'Crystal shield'],
    uncertainReceipts: ["Glarial's pebble", 'Rope', 'Spade', 'Lobster'], partialDelivery: false, fromStartOnly: false,
  } },
  // Oronwen sews the fur and silk, the gnome takes the crunchies, logs and leather, the dyes colour four toads,
  // the still burns the coal; the mourner gear stays for Part II and the bellows refill.
  "Mourning's End Part I": { revision: 15432886, flow: {
    consumes: [{ name: 'Bear fur', count: 1 }, { name: 'Silk', count: 2 }, { name: 'Red dye', count: 1 }, { name: 'Yellow dye', count: 1 }, { name: 'Green dye', count: 1 }, { name: 'Blue dye', count: 1 }, { name: 'Bucket of water', count: 1 }, { name: 'Feather', count: 1 }, { name: 'Toad crunchies', count: 1 }, { name: 'Magic logs', count: 1 }, { name: 'Leather', count: 1 }, { name: 'Coal', count: 9 }, { name: 'Rotten apple', count: 1 }],
    receives: [], ensures: ['Gas mask', 'Mourner top', 'Mourner trousers', 'Mourner gloves', 'Mourner boots', 'Mourner cloak'], unknownItems: ['Mourner letter', 'Bloody mourner top', 'Ripped mourner trousers', 'Soap', 'Fixed device', 'Red toad', 'Yellow toad', 'Green toad', 'Blue toad', 'Barrel', 'Apple barrel', 'Barrel of coal tar', 'Barrel of naphtha', 'Naphtha apple mix', 'Toxic naphtha', 'Toxic powder', 'Sieve', 'Teleport crystal'],
    uncertainReceipts: ['Ogre bellows'], partialDelivery: false, fromStartOnly: false,
  } },
  // The coal, quicklime (from the limestone) and sulphur fill the barrel bomb, lit with the cloth strip woven from the wool;
  // a lit arrow and a rope go in the pass again, and the rabbit distracts the guard; tools stay.
  'Regicide': { revision: 15422372, flow: {
    consumes: [{ name: 'Coal', count: 8 }, { name: 'Limestone', count: 1 }, { name: 'Ball of wool', count: 4 }, { name: 'Bronze arrow', count: 1 }, { name: 'Rope', count: 1 }, { name: 'Cooked rabbit', count: 1 }],
    receives: [], unknownItems: ['Strip of cloth', 'Fire arrow', 'Quicklime', 'Ground quicklime', 'Sulphur', 'Ground sulphur', 'Barrel', 'Barrel of naphtha', 'Naphtha mix', 'Barrel bomb', 'Big book of bangs', 'Pot of quicklime'],
    uncertainReceipts: ['Rope', 'Bronze arrow', 'Chaos rune', 'Air rune', 'Lobster'], partialDelivery: false, fromStartOnly: false,
  } },
  // One lit arrow cuts the guide rope and a rope stays over the pit; everything else is found and used inside the pass.
  'Underground Pass': { revision: 15438179, flow: {
    consumes: [{ name: 'Bronze arrow', count: 1 }, { name: 'Rope', count: 1 }],
    receives: [], unknownItems: ['Fire arrow', 'Plank', 'Orb of light', 'Railing', 'Unicorn horn', "Paladin's badge", "Witch's cat", 'Amulet of Doomion', 'Amulet of Holthion', 'Amulet of Othainian',
      'Bucket of dwarf brew', "Klank's gauntlets", "Iban's dove", "Zamorak robe", 'Doll of Iban', "Iban's shadow", "Iban's conscience", "Iban's ashes"],
    uncertainReceipts: ['Rope', 'Bronze arrow', 'Bucket', 'Lobster'], partialDelivery: false, fromStartOnly: false,
  } },
  // Dunstan builds the sled from the maple logs, iron bar and rope; the tar and wax are mixed in the cake tin and spread on it.
  'Troll Romance': { revision: 15433956, flow: {
    consumes: [{ name: 'Maple logs', count: 1 }, { name: 'Iron bar', count: 1 }, { name: 'Rope', count: 1 }, { name: 'Swamp tar', count: 1 }, { name: 'Bucket of wax', count: 1 }],
    receives: [], unknownItems: ['Wax', 'Sled', 'Trollweiss'],
    uncertainReceipts: ['Cake tin', 'Chaos rune', 'Air rune', 'Lobster'], partialDelivery: false, fromStartOnly: false,
  } },
  // The silver bar becomes the demonic sigil; two vials of black dye turn the desert shirt and robe black; Silverlight becomes Darklight, which you keep.
  'Shadow of the Storm': { revision: 15420238, flow: {
    consumes: [{ name: 'Silver bar', count: 1 }, { name: 'Shantay pass', count: 1 }, { name: 'Silverlight', count: 1 }, { name: 'Vial', count: 2 }, { name: 'Desert shirt', count: 1 }, { name: 'Desert robe', count: 1 }],
    receives: [{ name: 'Darklight', count: 1, when: 'complete' }], unknownItems: ['Black mushroom', 'Black dye', 'Black desert shirt', 'Black desert robe', 'Strange implement', 'Demonic sigil mould', 'Demonic sigil', 'Demonic tome'],
    uncertainReceipts: ['Lobster'], partialDelivery: false, fromStartOnly: false,
  } },
  // The rope stays in the hole; Spria's goggles and the Sourhog's foot are quest items.
  'A Porcine of Interest': { revision: 15367468, flow: {
    consumes: [{ name: 'Rope', count: 1 }], receives: [], unknownItems: ['Reinforced goggles', 'Sourhog foot'],
    uncertainReceipts: ['Trout'], partialDelivery: false, fromStartOnly: false,
  } },
  // The rum, sandwich and bones go to Tinsay, the potion and poisoned spear to Tamayu; the net, pestle, knife and tinderbox stay.
  'Tai Bwo Wannai Trio': { revision: 15385720, flow: {
    consumes: [{ name: 'Sliced banana', count: 1 }, { name: 'Karamjan rum', count: 1 }, { name: 'Logs', count: 2 }, { name: 'Jogre bones', count: 1 }, { name: 'Seaweed', count: 1 },
      { name: 'Raw karambwan', count: 1 }, { name: 'Agility potion(4)', count: 1 }, { name: 'Iron spear', count: 1 }],
    receives: [], unknownItems: ['Raw karambwanji', 'Karambwan vessel', 'Karambwanji paste', 'Burnt jogre bones', 'Pasty jogre bones', "Marinated j' bones", 'Poison karambwan', 'Karambwan paste', 'Monkey corpse', 'Monkey skin', 'Seaweed sandwich', 'Crafting manual'],
    uncertainReceipts: ['Air rune', 'Mind rune'], partialDelivery: false, fromStartOnly: false,
  } },
  'Ernest the Chicken': { revision: 15422072, flow: {
    // All puzzle parts are obtained within the manor; a spade is reused, not handed in.
    consumes: [], receives: [], unknownItems: ['Fish food', 'Poison', 'Poisoned fish food', 'Pressure gauge', 'Rubber tube', 'Oil can', 'Key'],
    uncertainReceipts: ['Spade', 'Antique lamp'], partialDelivery: false, fromStartOnly: true,
  } },
  // The coal goes into the lift's engine and both ropes stay tied (scaffold and rock); the plank is reused, so it stays.
  'Royal Trouble': { revision: 15375087, flow: {
    consumes: [{ name: 'Coal', count: 5 }, { name: 'Rope', count: 2 }], receives: [],
    unknownItems: ['Scroll (Royal Trouble)', 'Engine', 'Beam', 'Pulley beam', 'Burnt diary', 'Heavy box', 'Letter (Royal Trouble)'],
    uncertainReceipts: ['Coal', 'Rope', 'Plank', 'Pickaxe'], partialDelivery: false, fromStartOnly: false,
  } },
  // The quest's own golem drop and mined deposit become the imbued barronite for the Sacred Forge; bottles, key and shield are quest items too.
  'Defender of Varrock': { revision: 15437693, flow: {
    consumes: [], receives: [],
    unknownItems: ['Chaos core', 'Barronite deposit', 'Imbued barronite', 'Grubby key (Defender of Varrock)', 'Bottle (Defender of Varrock)', 'Bottle of mist', 'Shield of Arrav (item)'],
    uncertainReceipts: ['Antique lamp'], partialDelivery: false, fromStartOnly: false,
  } },
  // The stagnant water goes into the brew in its bucket; the rake and seed dibber stay. Seed, fishbowl, sluglings and carcass are quest items.
  'Rum Deal': { revision: 15375150, flow: {
    consumes: [{ name: 'Bucket', count: 1 }], receives: [],
    unknownItems: ['Blindweed seed', 'Blindweed', 'Bucket of water (Rum Deal)', 'Fishbowl and net', 'Sluglings', 'Holy wrench', 'Fever spider body'],
    uncertainReceipts: ['Rake', 'Seed dibber', 'Bucket'], partialDelivery: false, fromStartOnly: false,
  } },
  // Nothing of the player's is used up; the tools, sails, notes and storeroom key are quest items.
  'Ethically Acquired Antiquities': { revision: 15391666, flow: {
    consumes: [], receives: [],
    unknownItems: ['Tools (Ethically Acquired Antiquities)', 'Sails (Ethically Acquired Antiquities)', "Betty's notes", 'Storeroom key (Ethically Acquired Antiquities)'],
    uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The Wise Old Man takes the runes, the iron bars become wall sheets, the logs heat the press, Malignius takes the bones and the pot.
  // Franklin hands out the hammer, tinderbox and net; the monkfish, sheets and bone seeds are quest items.
  'Swan Song': { revision: 15377580, flow: {
    consumes: [{ name: 'Mist rune', count: 10 }, { name: 'Lava rune', count: 10 }, { name: 'Blood rune', count: 5 }, { name: 'Iron bar', count: 5 },
      { name: 'Logs', count: 1 }, { name: 'Bones', count: 7 }, { name: 'Airtight pot', count: 1 }], receives: [],
    unknownItems: ['Iron sheet', 'Small fishing net', 'Fresh monkfish', 'Monkfish', 'Bone seeds', 'Brown apron'],
    uncertainReceipts: ['Hammer', 'Tinderbox'], partialDelivery: false, fromStartOnly: false,
  } },
  // Nothing is brought: the ship's lockers give the rope, hammer, tinderbox, repair and cannon parts; plunder and parts are quest items.
  'Cabin Fever': { revision: 15365342, flow: {
    consumes: [], receives: [],
    unknownItems: ['Rope', 'Fuse (Cabin Fever)', 'Ramrod', 'Plunder', 'Cannon barrel (Cabin Fever)', 'Cannon ball', 'Canister', 'Tacks', 'Swamp paste', 'Repair plank', 'Gunpowder'],
    uncertainReceipts: ['Hammer', 'Tinderbox', "Book o' piracy"], partialDelivery: false, fromStartOnly: false,
  } },
  // Farmer Bea's equipment box gives the repellent, hat, net and snares; stings, feathers and darts are quest items.
  'The Birds and the Wasps': { revision: 15437956, flow: {
    consumes: [], receives: [],
    unknownItems: ['Wasp sting', 'Brown feather', 'Wasp dart', 'Killer wasp dart'],
    uncertainReceipts: ['Insect repellent', "Beekeeper's hat", 'Magic insect net', 'Bird snare'], partialDelivery: false, fromStartOnly: false,
  } },
  // A mystery: nothing is brought or used up; the letters, knife, certificate and cutting are clues.
  "The Writing's on the Wall": { revision: 15437819, flow: {
    consumes: [], receives: [],
    unknownItems: ['Letter (Bernard Holland)', 'Letter (Jack Holland)', "Bloody knife (The Writing's on the Wall)", "Certificate (The Writing's on the Wall)", 'Newspaper cutting'],
    uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The rope stays tied on the rocks; the death talisman charges the crystal and is kept, the chisel and mourner set stay.
  "Mourning's End Part II": { revision: 15432887, flow: {
    consumes: [{ name: 'Rope', count: 1 }], receives: [{ name: 'Crystal trinket', count: 1, when: 'complete' }],
    unknownItems: ['New key', 'Blackened crystal', 'Newly made crystal', 'Mirror', 'Yellow crystal', 'Cyan crystal', 'Blue crystal', 'Fractured crystal', 'Item list'],
    uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The maple logs reinforce the wall and Captain Ariadna keeps the longbows; the hammer and fishing rod stay.
  'Shadows of Custodia': { revision: 15391626, flow: {
    consumes: [{ name: 'Maple logs', count: 4 }, { name: 'Willow longbow', count: 4 }], receives: [],
    unknownItems: ['Wet fabric scrap'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // Planks and nails build the barricade and the crate, which holds the wooden cats; the holy symbol, underwater gear and
  // Ring of Charos stay. The Barrelchest drops its anchor and Brother Tranquility's prayer book is kept.
  'The Great Brain Robbery': { revision: 15433934, flow: {
    consumes: [{ name: 'Wooden cat', count: 10 }, { name: 'Plank', count: 8 }, { name: 'Steel nails', count: 38 }],
    receives: [{ name: 'Barrelchest anchor', count: 1, when: 'complete' }, { name: 'Prayer book', count: 1, when: 'complete' }],
    unknownItems: ['Wolf whistle', 'Crate part'], uncertainReceipts: ['Steel nails'], partialDelivery: false, fromStartOnly: false,
  } },
  // Five essences become the empty runes that the altars charge; spare essence, the swamp paste, chisel, talismans and Commorb stay.
  'The Slug Menace': { revision: 15437004, flow: {
    consumes: [{ name: 'Rune essence', count: 5 }], receives: [],
    unknownItems: ['Dead sea slug'], uncertainReceipts: ['Rune essence'], partialDelivery: false, fromStartOnly: false,
  } },
  // The Apothecary brews the vodka and unfinished marrentill potion into the sea legs potion; the bone charm is a quest item.
  'Bone Voyage': { revision: 15411977, flow: {
    consumes: [{ name: 'Vodka', count: 2 }, { name: 'Marrentill potion (unf)', count: 1 }], receives: [],
    unknownItems: ['Bone charm', 'Potion of sealegs'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The coal lights the furnace and the iron bar becomes the scarab emblem; tinderbox and spade stay.
  'Beneath Cursed Sands': { revision: 15375048, flow: {
    consumes: [{ name: 'Coal', count: 1 }, { name: 'Iron bar', count: 1 }],
    receives: [{ name: 'Keris partisan', count: 1, when: 'complete' }],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // Dung and supercompost go on My Arm's patch, the plant cure on his plant; the dung and its hot sauce are gathered on the way.
  // My Arm hands back the rake, spade and seed dibber; the cooking pot's bucket may not come back.
  "My Arm's Big Adventure": { revision: 15326710, flow: {
    consumes: [{ name: 'Supercompost', count: 7 }, { name: 'Plant cure', count: 1 }, { name: 'Bucket', count: 1 }], receives: [],
    unknownItems: ['Ugthanki dung', 'Red hot sauce'], uncertainReceipts: ['Bucket'], partialDelivery: false, fromStartOnly: false,
  } },
  // The route only starts Legends' Quest: Radimus Erkle hands over his notes, and the machete and papyrus lie in the guild.
  // Milk, cream, cornflour, the vanilla pod, cinnamon from the dramen branch and the evil chicken's egg become the brulee for Sir Amik.
  // The pod and branch are untradeable and fetched inside the quest, so they are not inputs brought in (like My Arm's dung).
  // Water Blast at the black dragon from its safespot spends up to 100 casts of runes.
  'Recipe for Disaster/Freeing Sir Amik Varze': { revision: 15430312, flow: {
    consumes: [{ name: 'Bucket of milk', count: 1 }, { name: 'Pot of cream', count: 1 }, { name: 'Pot of cornflour', count: 1 },
      { name: 'Raw chicken', count: 1 }, { name: 'Water rune', count: 300 }, { name: 'Air rune', count: 300 }, { name: 'Death rune', count: 100 }], receives: [],
    unknownItems: ['Vanilla pod', 'Dramen branch'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // Planks and nails mend the bridge, glass and swamp tar the light; the strange wall keeps a longsword, an arrow and one rune of each element.
  'Horror from the Deep': { revision: 15437798, flow: {
    consumes: [{ name: 'Plank', count: 2 }, { name: 'Steel nails', count: 60 }, { name: 'Molten glass', count: 1 }, { name: 'Swamp tar', count: 1 },
      { name: 'Bronze longsword', count: 1 }, { name: 'Bronze arrow', count: 1 }, { name: 'Fire rune', count: 1 }, { name: 'Air rune', count: 1 },
      { name: 'Water rune', count: 1 }, { name: 'Earth rune', count: 1 }],
    receives: [{ name: 'Rusty casket', count: 1, when: 'complete' }],
    unknownItems: [], uncertainReceipts: ['Steel nails'], partialDelivery: false, fromStartOnly: false,
  } },
  // Planks and nails mend the Meiyerditch way, and one Telekinetic Grab uses an air and a law rune; hammer and knife stay.
  'Darkness of Hallowvale': { revision: 15419221, flow: {
    consumes: [{ name: 'Plank', count: 2 }, { name: 'Steel nails', count: 8 }, { name: 'Air rune', count: 1 }, { name: 'Law rune', count: 1 }], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  "Legends' Quest": { revision: 15385832, flow: {
    consumes: [], receives: [], unknownItems: ['Radimus notes'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // One Telekinetic Grab, thread for the two robe halves, the rope on the crevice and arrows for the channel target; weapons, knife and candle stay.
  'Spirits of the Elid': { revision: 15420469, flow: {
    consumes: [{ name: 'Air rune', count: 1 }, { name: 'Law rune', count: 1 }, { name: 'Thread', count: 2 }, { name: 'Rope', count: 1 },
      { name: 'Bronze arrow', count: 10 }], receives: [],
    unknownItems: [], uncertainReceipts: ['Bronze arrow'], partialDelivery: false, fromStartOnly: false,
  } },
  // The rope stays tied to the rift; the anger weapons stay in the rage room.
  "A Soul's Bane": { revision: 15421011, flow: {
    consumes: [{ name: 'Rope', count: 1 }], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // Tuna for the cat, ores for the king (coal at Mining 2-54), ropes and split logs for the bridges; yak-hide armour and the shield stay.
  'The Fremennik Isles': { revision: 15413385, flow: {
    consumes: [{ name: 'Raw tuna', count: 1 }, { name: 'Coal', count: 7 }, { name: 'Rope', count: 8 }, { name: 'Split log', count: 8 }], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // 8 coins buy the vinegar and 60 pay the Karamja boats; the pots and logs go into the bones, the tinderbox stays.
  'Rag and Bone Man I': { revision: 15432885, flow: {
    consumes: [{ name: 'Coins', count: 68 }, { name: 'Pot', count: 8 }, { name: 'Logs', count: 8 }], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // One gold bar for the cannonball, three for the helmet; about 830 coins pay the minecart and the ferry. The mined gold ore vanishes.
  'Between a Rock...': { revision: 15409695, flow: {
    consumes: [{ name: 'Gold bar', count: 4 }, { name: 'Coins', count: 830 }], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The arrows of the second combat style are spent on the knight; the shortbow stays.
  "Twilight's Promise": { revision: 15391672, flow: {
    consumes: [{ name: 'Bronze arrow', count: 50 }], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The railing, toolkit and parts are handed out inside the quest; Nulodion gives the ammo mould at the end.
  'Dwarf Cannon': { revision: 15421952, flow: {
    consumes: [], receives: [{ name: 'Ammo mould', count: 1, when: 'complete' }],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The kebab, spices and test kebabs are made and handed out inside the quest; nothing is bought.
  'Meat and Greet': { revision: 15391667, flow: {
    consumes: [], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // Vinegar, Brimhaven's fee and boats take the coins; pots, logs, the rope on the swamp hole, the ice cooler and the explosive are used up.
  'Rag and Bone Man II': { revision: 15413780, flow: {
    consumes: [{ name: 'Coins', count: 1027 }, { name: 'Pot', count: 27 }, { name: 'Logs', count: 27 }, { name: 'Rope', count: 1 }, { name: 'Ice cooler', count: 1 }, { name: 'Fishing explosive', count: 1 }], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // 30 coins are spent on the way; the pickaxe stays and the landing site materials are optional.
  'The Heart of Darkness': { revision: 15438225, flow: {
    consumes: [{ name: 'Coins', count: 30 }], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The bird hide, the clockwork penguin, the bongos and the penguins' fees use the kit up; the coins, 4 planks and the glass build the workshop table.
  'Cold War': { revision: 15436517, flow: {
    consumes: [{ name: 'Coins', count: 10000 }, { name: 'Oak plank', count: 14 }, { name: 'Steel nails', count: 10 }, { name: 'Molten glass', count: 3 },
      { name: 'Clockwork', count: 1 }, { name: 'Plank', count: 1 }, { name: 'Silk', count: 1 }, { name: 'Raw cod', count: 1 }, { name: 'Swamp tar', count: 1 },
      { name: 'Feather', count: 5 }, { name: 'Mahogany plank', count: 1 }, { name: 'Leather', count: 1 }], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The two unfinished tarromin potions become shrinking potions; the dibber, the watering can, the axe and the gloves stay.
  'Grim Tales': { revision: 15414083, flow: {
    consumes: [{ name: 'Tarromin potion (unf)', count: 2 }], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The coffin takes the planks and the cloth, the Apothecary the berries, the tree the rope; the saw, hammer, pickaxe and boots stay.
  'Making Friends with My Arm': { revision: 15424676, flow: {
    consumes: [{ name: 'Mahogany plank', count: 5 }, { name: 'Bolt of cloth', count: 1 }, { name: 'Cadava berries', count: 1 }, { name: 'Rope', count: 1 }], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // Eblis takes the coins and supplies for the mirrors; the pot, the troll's cake and Dunstan's boots use the rest; the chest breaks lockpicks;
  // the desert takes the Shantay passes. The ice gloves, facemask and tinderbox stay, and Rasolo trades the gilded cross for the ring of visibility.
  'Desert Treasure I': { revision: 15436801, flow: {
    consumes: [{ name: 'Coins', count: 650 }, { name: 'Magic logs', count: 12 }, { name: 'Steel bar', count: 6 }, { name: 'Molten glass', count: 6 },
      { name: 'Ashes', count: 1 }, { name: 'Charcoal', count: 1 }, { name: 'Blood rune', count: 1 }, { name: 'Bones', count: 1 }, { name: 'Silver bar', count: 1 },
      { name: 'Garlic powder', count: 1 }, { name: 'Spice', count: 1 }, { name: 'Cake', count: 1 }, { name: 'Climbing boots', count: 1 }, { name: 'Iron bar', count: 1 },
      { name: 'Lockpick', count: 20 }, { name: 'Shantay pass', count: 10 }], receives: [{ name: 'Ring of visibility', count: 1, when: 'complete' }],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The dwellberries and the ring of life go in the canopic jar; the pickaxe, crossbow, grapple and boots stay.
  'The Curse of Arrav': { revision: 15429622, flow: {
    consumes: [{ name: 'Dwellberries', count: 3 }, { name: 'Ring of life', count: 1 }], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The gold bar and wool become the M'speak amulet, the arrows go into the Jungle Demon; the amulet and the Karamjan greegree are kept.
  'Monkey Madness I': { revision: 15435446, flow: {
    consumes: [{ name: 'Gold bar', count: 1 }, { name: 'Ball of wool', count: 1 }, { name: 'Mithril arrow', count: 100 }],
    receives: [{ name: 'M\'speak amulet', count: 1, when: 'complete' }, { name: 'Karamjan monkey greegree', count: 1, when: 'complete' }],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The talismans cost the coins and the rope stays on the tree; the greegrees Zooknock makes are kept.
  'Recipe for Disaster/Freeing King Awowogei': { revision: 15430311, flow: {
    consumes: [{ name: 'Coins', count: 3000 }, { name: 'Rope', count: 1 }], receives: [{ name: 'Ninja monkey greegree', count: 1, when: 'complete' }],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // Only food and potions are used up in the six fights; the ice gloves stay.
  'Recipe for Disaster/Defeating the Culinaromancer': { revision: 15430314, flow: {
    consumes: [], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The fur, grain and thread become the stuffed dog Picklenose keeps; the needle stays.
  'A Ruff Situation': { revision: 15438923, flow: { consumes: [{ name: 'Bear fur', count: 1 }, { name: 'Grain', count: 1 }, { name: 'Thread', count: 1 }],
    receives: [], unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // Jack poisons the cheese from the vial, kwuarm and eggs, the Apothecary takes the antipoison ingredients, the cat eats the sardines;
  // one of the coins buys the snake charm from Ali.
  Ratcatchers: { revision: 15430355, flow: { consumes: [{ name: 'Cheese', count: 4 }, { name: 'Vial', count: 1 }, { name: 'Kwuarm', count: 1 },
    { name: "Red spiders' eggs", count: 1 }, { name: 'Marrentill', count: 1 }, { name: 'Unicorn horn dust', count: 1 }, { name: 'Bucket of milk', count: 1 },
    { name: 'Pot', count: 1 }, { name: 'Weeds', count: 1 }, { name: 'Coins', count: 101 }, { name: 'Raw sardine', count: 8 }], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // Beers go to the drunken dwarf and Gauss, the cabbage to the rowdy dwarf (one item from his random list), the malts, water and
  // yeast into the vat; the glass is filled with kelda stout and drunk with the kebab at the end. The rake and dibber stay.
  'Forgettable Tale...': { revision: 15413443, flow: { consumes: [{ name: 'Beer', count: 2 }, { name: 'Cabbage', count: 1 },
    { name: 'Barley malt', count: 2 }, { name: 'Bucket of water', count: 2 }, { name: 'Ale yeast', count: 1 }, { name: 'Kebab', count: 1 },
    { name: 'Beer glass', count: 1 }], receives: [], unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The hammer and saw build the cargo hold and stay; the cargo is the quest's own crate, carried from Port Sarim and delivered.
  Pandemonium: { revision: 15432059, flow: { consumes: [], receives: [], unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The knife, net, rope and pestle come from the Neypotzli camp crates; the food and potions made there are eaten in the fights.
  'Perilous Moons': { revision: 15422216, flow: { consumes: [], receives: [], unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The sword and the bow string become the bow-sword the monk keeps; the large pouch is destroyed on the altar (a colossal pouch would survive).
  'Devious Minds': { revision: 15292315, flow: { consumes: [{ name: 'Mithril 2h sword', count: 1 }, { name: 'Bow string', count: 1 },
    { name: 'Large pouch', count: 1 }], receives: [], unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The Nature Spirit enchants the secateurs into the magic secateurs, which are kept. Mortifer's 3 random items are used up too; which
  // ones is only known in the game, so they are not listed (their time is in the quest's length band).
  'Fairytale I - Growing Pains': { revision: 15432795, flow: { consumes: [{ name: 'Secateurs', count: 1 }],
    receives: [{ name: 'Magic secateurs', count: 1, when: 'complete' }], unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // Harpert takes the coins, the tablet enchants the sickle and the rod becomes the flail. Vertida kills the abomination.
  'A Taste of Hope': { revision: 15438845, flow: { consumes: [{ name: 'Coins', count: 1000 }, { name: 'Emerald', count: 1 }, { name: 'Enchant emerald or jade', count: 1 }], receives: [{ name: 'Ivandis flail', count: 1, when: 'complete' }],
    unknownItems: ['Rod of Ivandis'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The crossbow and mith grapple only cross the river and are kept; the key, discs and crystal chime are made or found in the quest.
  'The Path of Glouphrie': { revision: 15438957, flow: { consumes: [], receives: [], unknownItems: ['Key (Tree Gnome Village Dungeon)', 'Crystal chime'],
    uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // Leaves, branches, dew and sticks are gathered on the island and the bronze axe lies there; nothing is bought or kept.
  'A Shell of a Friend': { revision: 15418709, flow: { consumes: [], receives: [], unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // Two wish-list bones come from a cow and a chicken; the dream runs take nothing, and the earmuffs lie in the asylum.
  'Rag and Bone Man III': { revision: 15438046, flow: { consumes: [], receives: [], unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // Cyrisus eats from the three sacks; the goutweed and astral rune go into the dream potion. The seal, tools and staff are kept.
  // The goutweed is untradeable and taken from the Troll Stronghold storeroom inside the quest, so it is not an input brought in (like Sir Amik's pod).
  'Dream Mentor': { revision: 15350904, flow: { consumes: [{ name: 'Cabbages(10)', count: 1 }, { name: 'Potatoes(10)', count: 1 }, { name: 'Onions(10)', count: 1 },
    { name: 'Astral rune', count: 1 }], receives: [], unknownItems: ['Goutweed'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The contract keeps the spade, rake and dibber; the seed pack's contents are random.
  'Farming contracts': { revision: 15396605, flow: { consumes: [], receives: [], uncertainReceipts: ['Seed pack'], partialDelivery: false, fromStartOnly: false } },
  // Dishop Dennis hands out the seeds, compost and prayer; the cabbages are picked or harvested and the bowls are in his crates.
  // The lamp is not assigned XP.
  'A New Leaf': { revision: 15427690, flow: { consumes: [{ name: 'Vial of water', count: 1 }], receives: [],
    unknownItems: ['Communication cabbage', 'Prayer to Brassica', 'Perfect cabbage stew', 'Brassican sentience potion', 'Sprout spy', 'Seed of growth'],
    uncertainReceipts: ['Antique lamp'], partialDelivery: false, fromStartOnly: false } },
  // Valdez gives the robe top at the start; the other five ghosts each give one piece on the way.
  'Curse of the Empty Lord': { revision: 15365488, flow: { consumes: [], receives: [{ name: 'Ghostly robe (top)', count: 1, when: 'start' },
    ...['Ghostly gloves', 'Ghostly boots', 'Ghostly robe (bottom)', 'Ghostly hood', 'Ghostly cloak'].map(name => ({ name, count: 1, when: 'complete' as const }))],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The Sin Seer takes 40 coins for her note; the severed leg is thrown at Bouncer.
  "The General's Shadow": { revision: 15404136, flow: { consumes: [{ name: 'Coins', count: 40 }], receives: [],
    unknownItems: ["Sin Seer's note", 'Severed leg'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // Otto's lessons use up a seed, the sapling, logs for the pyre, spear and hasta, the chewed bones, two bars, the potion and
  // its roe; the bait is spent while fishing, the runes on the mithril dragons, and the spirit's pyre reward is random.
  'Barbarian Training': { revision: 15422978, flow: { consumes: [{ name: 'Potato seed', count: 1 }, { name: 'Oak sapling', count: 1 },
    { name: 'Oak logs', count: 1 }, { name: 'Logs', count: 3 }, { name: 'Chewed bones', count: 1 }, { name: 'Bronze bar', count: 2 },
    { name: 'Attack potion(2)', count: 1 }, { name: 'Air rune', count: 650 }, { name: 'Blood rune', count: 130 }], receives: [],
    unknownItems: ['Roe', 'Barbarian rod', 'Bronze spear', 'Bronze hasta', 'Attack mix(2)', 'Leaping trout'],
    uncertainReceipts: ['Dragon full helm'], partialDelivery: false, fromStartOnly: false } },
  // The blasts burn runes; the player picks one god's cape at its statue and that god's staff from the Chamber Guardian.
  'Mage Arena I': { revision: 15397852, flow: { consumes: [], receives: [], unknownItems: [],
    uncertainReceipts: ['Saradomin cape', 'Guthix cape', 'Zamorak cape', 'Saradomin staff', 'Guthix staff', 'Zamorak staff'], partialDelivery: false, fromStartOnly: false } },
  // The runes pay for 100 casts of each god spell in the arena and the followers' casts; two staves cost 80,000 coins each. The symbol and the remains stay in the quest; the imbued cape is the chosen god's.
  'Mage Arena II': { revision: 15411195, flow: { consumes: [{ name: 'Coins', count: 160000 }, { name: 'Blood rune', count: 960 }, { name: 'Fire rune', count: 1120 }, { name: 'Air rune', count: 1440 }], receives: [],
    unknownItems: ['Enchanted symbol', "Justiciar's hand", "Demon's heart", "Ent's roots"], uncertainReceipts: ['Imbued saradomin cape', 'Imbued guthix cape', 'Imbued zamorak cape'], partialDelivery: false, fromStartOnly: false } },
  // Polmafi turns the Vyrewatch outfit into the noble one, Lvl-3 Enchant makes the ruby sickle and the Blisterwood sickle turns the Ivandis flail into the Blisterwood flail.
  'Sins of the Father': { revision: 15414134, flow: { consumes: [{ name: 'Vyrewatch top', count: 1 }, { name: 'Vyrewatch legs', count: 1 }, { name: 'Vyrewatch shoes', count: 1 },
    { name: 'Ruby', count: 1 }, { name: 'Cosmic rune', count: 1 }, { name: 'Fire rune', count: 5 }, { name: 'Ivandis flail', count: 1 }], receives: [{ name: 'Blisterwood flail', count: 1, when: 'complete' }],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The lemon and grapes make the juice, the log pays the balloon, and the coins buy a talisman for the Kruk greegree and cross Gu'Tanoth.
  'Monkey Madness II': { revision: 15430632, flow: { consumes: [{ name: 'Lemon', count: 1 }, { name: 'Grapes', count: 1 }, { name: 'Logs', count: 1 }, { name: 'Coins', count: 1020 }],
    receives: [], unknownItems: ['Royal seed pod', 'Kruk monkey greegree'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  'Balloon transport system': { revision: 15438622, flow: { consumes: [{ name: 'Magic logs', count: 3 }], receives: [], unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The boat takes the planks, paste and nails, the locator orb the dragonstone and glass, the dream potion the rune, and the heads 3 Fire Waves.
  'Dragon Slayer II': { revision: 15430767, flow: { consumes: [{ name: 'Oak plank', count: 8 }, { name: 'Swamp paste', count: 10 }, { name: 'Steel nails', count: 12 }, { name: 'Dragonstone', count: 1 },
    { name: 'Molten glass', count: 2 }, { name: 'Astral rune', count: 1 }, { name: 'Fire rune', count: 21 }, { name: 'Air rune', count: 15 }, { name: 'Blood rune', count: 3 }],
    receives: [], unknownItems: ['Goutweed'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The knight disguise takes the steel, dyes and silk, Baxtorian Falls the offerings, the potion the seed and vial, and the statue the bricks.
  'Song of the Elves': { revision: 15386173, flow: { consumes: [{ name: 'Steel full helm', count: 1 }, { name: 'Steel platebody', count: 1 }, { name: 'Red dye', count: 1 }, { name: 'Purple dye', count: 1 }, { name: 'Silk', count: 1 },
    { name: 'Nature rune', count: 1 }, { name: 'Irit leaf', count: 1 }, { name: 'Adamant chainbody', count: 1 }, { name: 'Wine of Zamorak', count: 1 }, { name: 'Cabbage', count: 1 }, { name: 'Black knife', count: 1 },
    { name: 'Cadantine seed', count: 1 }, { name: 'Vial of water', count: 1 }, { name: 'Runite bar', count: 1 }, { name: 'Limestone brick', count: 8 }],
    receives: [], unknownItems: ['Ardougne knight helm', 'Ardougne knight platebody', 'Crystal seed'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The launderer and Betty take the coins, the trap the logs, the orb spell its runes and orb, and Surok's fight the rest of the runes.
  'While Guthix Sleeps': { revision: 15431226, flow: { consumes: [{ name: 'Coins', count: 520 }, { name: 'Logs', count: 1 }, { name: 'Lantern lens', count: 1 }, { name: 'Unpowered orb', count: 1 }, { name: 'Astral rune', count: 4 }, { name: 'Cosmic rune', count: 7 },
    { name: 'Air rune', count: 1000 }, { name: 'Blood rune', count: 200 }, { name: 'Water rune', count: 130 }, { name: 'Earth rune', count: 100 }, { name: 'Nature rune', count: 30 }, { name: 'Law rune', count: 10 }, { name: 'Body rune', count: 10 }],
    receives: [], unknownItems: ['Mort myre fungus', 'Pink dye', 'Snapdragon seed', 'Papyrus', 'Charcoal', 'Restore potion', 'Death rune'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The four totems take the burst runes, and the Leviathan and The Whisperer the rest.
  'Desert Treasure II - The Fallen Empire': { revision: 15401542, flow: { consumes: [{ name: 'Death rune', count: 368 }, { name: 'Chaos rune', count: 36 }, { name: 'Fire rune', count: 2 },
    { name: 'Air rune', count: 13 }, { name: 'Water rune', count: 4 }, { name: 'Soul rune', count: 12 }, { name: 'Blood rune', count: 682 }],
    receives: [], unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // Quest Helper lists the kit of the raid as items; the quest itself hands out what it takes.
  'A Night at the Theatre': { revision: 15424739, flow: { consumes: [{ name: 'Mind rune', count: 150 }, { name: 'Air rune', count: 300 }],
    receives: [], unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The hallowed flail is made from the blisterwood one; every tool and the supplies in Vampyrium come from the quest.
  'The Blood Moon Rises': { revision: 15436903, flow: { consumes: [{ name: 'Blisterwood flail', count: 1 }, { name: 'Mind rune', count: 150 }, { name: 'Air rune', count: 300 }],
    receives: [{ name: 'Hallowed flail', count: 1, when: 'complete' }], unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  "Mudfoot's Big Adventure": { revision: 15420607, flow: { consumes: [], receives: [{ name: 'Shortbow', count: 1, when: 'complete' }, { name: 'Bronze arrow', count: 80, when: 'complete' },
    { name: 'Staff', count: 1, when: 'complete' }, { name: 'Mind rune', count: 80, when: 'complete' }, { name: 'Air rune', count: 80, when: 'complete' },
    { name: 'Iron scimitar', count: 1, when: 'complete' }, { name: 'Iron kiteshield', count: 1, when: 'complete' }],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // Dragon Slayer I has no entry: each of its eight steps buys its own part, and one list would ask for 12,000 coins at the start.
  // The bucket, knife and tinderbox lie in the manor; the gems are the reward.
  'Misthalin Mystery': { revision: 15367068, flow: { consumes: [],
    receives: [{ name: 'Uncut ruby', count: 1, when: 'complete' }, { name: 'Uncut emerald', count: 1, when: 'complete' }, { name: 'Uncut sapphire', count: 1, when: 'complete' }], unknownItems: ['Manor key', 'Ruby key', 'Emerald key', 'Sapphire key', "Killer's knife"], uncertainReceipts: ['Bucket', 'Knife', 'Tinderbox'], partialDelivery: false, fromStartOnly: true } },
  // All four ingredients are gathered around Hetty's house during the quest.
  "Witch's Potion": { revision: 15367062, flow: { consumes: [],
    receives: [], unknownItems: ['Onion', 'Eye of newt', "Rat's tail", 'Burnt meat'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // Thurgo takes the pie, then the bars with the blurite ore mined on the way. The pickaxe is kept.
  "The Knight's Sword": { revision: 15389667, flow: { consumes: [{ name: 'Redberry pie', count: 1 }, { name: 'Iron bar', count: 2 }],
    receives: [], unknownItems: ['Blurite ore', 'Portrait', 'Blurite sword'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // Dr Harlow takes a beer from the same pub and gives the stake. The hammer is kept.
  'Vampyre Slayer': { revision: 15422073, flow: { consumes: [],
    receives: [], unknownItems: ['Beer', 'Stake'], uncertainReceipts: ['Garlic'], partialDelivery: false, fromStartOnly: true } },
  // The boat there and the rum cost 30 coins each; Luthas pays the 30 for the way back. The casket is opened later.
  "Pirate's Treasure": { revision: 15430504, flow: { consumes: [{ name: 'Coins', count: 60 }],
    receives: [], unknownItems: ['Karamjan rum', 'Banana', 'Chest key', 'Pirate message'], uncertainReceipts: ['White apron', 'Casket', 'Gold ring', 'Emerald'], partialDelivery: false, fromStartOnly: true } },
  // Wig, paste, key, disguise and the guard's beers use everything up; the coins are the gate tolls.
  'Prince Ali Rescue': { revision: 15430752, flow: { consumes: [{ name: 'Ball of wool', count: 3 }, { name: 'Yellow dye', count: 1 }, { name: 'Soft clay', count: 1 }, { name: 'Bronze bar', count: 1 }, { name: 'Pink skirt', count: 1 }, { name: 'Ashes', count: 1 }, { name: 'Redberries', count: 1 }, { name: 'Pot of flour', count: 1 }, { name: 'Bucket of water', count: 1 }, { name: 'Beer', count: 3 }, { name: 'Rope', count: 1 }, { name: 'Coins', count: 40 }],
    receives: [], unknownItems: ['Wig', 'Paste', 'Key print', 'Bronze key'], uncertainReceipts: ['Pot', 'Bucket'], partialDelivery: false, fromStartOnly: true } },
  // The goblin mail comes from the village crates.
  'Goblin Diplomacy': { revision: 15422069, flow: { consumes: [{ name: 'Orange dye', count: 1 }, { name: 'Blue dye', count: 1 }],
    receives: [{ name: 'Gold bar', count: 1, when: 'complete' }], unknownItems: ['Goblin mail', 'Orange goblin mail', 'Blue goblin mail'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // Only the cabbage picked on the way is used up; the disguise is kept.
  "Black Knights' Fortress": { revision: 15412927, flow: { consumes: [],
    receives: [], unknownItems: ['Cabbage', 'Dossier'], uncertainReceipts: ['Antique lamp'], partialDelivery: false, fromStartOnly: true } },
  // The bread and meat become Marley's sandwich and Burntof drinks the beer. The knife and pickaxe are kept.
  'Below Ice Mountain': { revision: 15401472, flow: { consumes: [{ name: 'Cooked meat', count: 1 }, { name: 'Bread', count: 1 }, { name: 'Beer', count: 1 }],
    receives: [], unknownItems: ['Steak sandwich'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // Baraek takes 20 coins for the Phoenix Gang; the Black Arm Gang costs nothing.
  'Shield of Arrav': { revision: 15421875, flow: { consumes: [{ name: 'Coins', count: 20 }],
    receives: [], unknownItems: ['Intel report', 'Weapon store key', 'Phoenix crossbow', 'Broken shield', 'Certificate'], uncertainReceipts: ['Antique lamp'], partialDelivery: false, fromStartOnly: true } },
  // Nothing is used up. The spade and tinderbox lie in the cove for a player without them.
  'The Corsair Curse': { revision: 15401520, flow: { consumes: [],
    receives: [], unknownItems: ['Ogre artefact', 'Possessed doll'], uncertainReceipts: [],
    ensures: ['Spade', 'Tinderbox'], partialDelivery: false, fromStartOnly: true } },
  // Gillie gives the amulet and the lamp after the quest.
  'The Ides of Milk': { revision: 15401692, flow: { consumes: [],
    receives: [], unknownItems: ['The groats principles', 'Milk sample'], uncertainReceipts: ['Cowbell amulet', 'Magic lamp'], partialDelivery: false, fromStartOnly: true } },
  // The brew costs 5 coins; the spells of the fights use the runes. The Khazard armour is kept.
  'Fight Arena': { revision: 15438624, flow: { consumes: [{ name: 'Coins', count: 5 }, { name: 'Chaos rune', count: 60 }, { name: 'Air rune', count: 180 }],
    receives: [], unknownItems: ['Khali brew', 'Khazard helmet', 'Khazard armour'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // Montai takes the logs; the spells use the runes.
  'Tree Gnome Village': { revision: 15351851, flow: { consumes: [{ name: 'Logs', count: 6 }, { name: 'Chaos rune', count: 50 }, { name: 'Air rune', count: 150 }],
    receives: [{ name: 'Gnome amulet', count: 1, when: 'complete' }], unknownItems: ['Orb of protection', 'Orbs of protection'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // Only the spells use anything up.
  'The Grand Tree': { revision: 15343831, flow: { consumes: [{ name: 'Chaos rune', count: 50 }, { name: 'Air rune', count: 150 }],
    receives: [], unknownItems: ['Bark sample', 'Translation book', 'Lumber order', "Glough's key", 'Daconia rock'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // Sanfew takes the four meats after the cauldron.
  'Druidic Ritual': { revision: 15405943, flow: { consumes: [{ name: 'Raw bear meat', count: 1 }, { name: 'Raw rat meat', count: 1 }, { name: 'Raw beef', count: 1 }, { name: 'Raw chicken', count: 1 }],
    receives: [], unknownItems: ['Enchanted bear', 'Enchanted rat', 'Enchanted beef', 'Enchanted chicken'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // The mouse takes the cheese; the gloves are kept.
  "Witch's House": { revision: 15386155, flow: { consumes: [{ name: 'Cheese', count: 1 }],
    receives: [], unknownItems: ['Door key', 'Magnet', 'Ball'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // The mask, the mud, the pipe and the hangover cure use the items up; the spade is kept.
  'Plague City': { revision: 15421949, flow: { consumes: [{ name: 'Dwellberries', count: 1 }, { name: 'Rope', count: 1 }, { name: 'Bucket of water', count: 1 }, { name: 'Chocolate dust', count: 1 }, { name: 'Bucket of milk', count: 1 }, { name: 'Snape grass', count: 1 }],
    receives: [{ name: 'Ardougne teleport scroll', count: 1, when: 'complete' }], unknownItems: ['Hangover cure', 'Picture', 'Gas mask', 'Warrant'], uncertainReceipts: ['Bucket'], partialDelivery: false, fromStartOnly: true } },
  // Doctor Orbon sells the plague suit for 100 coins.
  'Sheep Herder': { revision: 15422087, flow: { consumes: [{ name: 'Coins', count: 100 }],
    receives: [], unknownItems: ['Plague jacket', 'Plague trousers', 'Sheep feed', 'Cattleprod'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // Cedric takes the water and the logs.
  "Monk's Friend": { revision: 15240952, flow: { consumes: [{ name: 'Jug of water', count: 1 }, { name: 'Logs', count: 1 }],
    receives: [{ name: 'Law rune', count: 8, when: 'complete' }], unknownItems: ["Child's blanket"], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // The boys take the coins and the cat takes the milk and the sardine.
  "Gertrude's Cat": { revision: 15374007, flow: { consumes: [{ name: 'Bucket of milk', count: 1 }, { name: 'Coins', count: 100 }, { name: 'Seasoned sardine', count: 1 }],
    receives: [{ name: 'Chocolate cake', count: 1, when: 'complete' }, { name: 'Stew', count: 1, when: 'complete' }], unknownItems: ["Fluffs' kitten", 'Pet kitten'], uncertainReceipts: ['Bucket'], partialDelivery: false, fromStartOnly: true } },
  // Bonzo takes 5 coins and the garlic goes into the pipe; the spade and rod are kept.
  'Fishing Contest': { revision: 15421950, flow: { consumes: [{ name: 'Coins', count: 5 }, { name: 'Garlic', count: 1 }],
    receives: [], unknownItems: ['Red vine worm', 'Fishing pass', 'Raw giant carp', 'Fishing trophy'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // Trufitus takes the herbs found during the quest.
  'Jungle Potion': { revision: 15390159, flow: { consumes: [],
    receives: [], unknownItems: ['Snake weed', 'Ardrigal', 'Sito foil', 'Volencia moss', "Rogue's purse"], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // Holgart mends the boat with the swamp paste.
  'Sea Slug': { revision: 15421953, flow: { consumes: [{ name: 'Swamp paste', count: 1 }],
    receives: [{ name: 'Oyster pearls', count: 1, when: 'complete' }], unknownItems: ['Unlit torch', 'Lit torch', 'Broken glass', 'Damp sticks', 'Dry sticks'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // The professor takes everything. The second reward depends on the star sign.
  'Observatory Quest': { revision: 15437719, flow: { consumes: [{ name: 'Plank', count: 3 }, { name: 'Bronze bar', count: 1 }, { name: 'Molten glass', count: 1 }],
    receives: [{ name: 'Uncut sapphire', count: 1, when: 'complete' }], unknownItems: ['Goblin kitchen key', 'Lens mould', 'Observatory lens'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // The guide takes the tea, a student the opal, the winches the ropes, and the explosive the vial and charcoal.
  'The Dig Site': { revision: 15438935, flow: { consumes: [{ name: 'Vial', count: 1 }, { name: 'Cup of tea', count: 1 }, { name: 'Rope', count: 2 }, { name: 'Opal', count: 1 }, { name: 'Charcoal', count: 1 }],
    receives: [{ name: 'Gold bar', count: 2, when: 'complete' }], unknownItems: ['Specimen brush', 'Specimen jar', 'Panning tray', 'Trowel', 'Invitation letter', 'Arcenia root'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // Excalibur is only held and stays yours.
  'Holy Grail': { revision: 15359857, flow: { consumes: [],
    receives: [], unknownItems: ['Holy table napkin', 'Magic whistle', 'Magic gold feather', 'Holy grail'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // Drezel takes 50 essence of either kind.
  'Priest in Peril': { revision: 15430313, flow: { consumes: [{ name: 'Rune essence', count: 50, anyOf: ['Pure essence'] }],
    receives: [{ name: 'Wolfbane', count: 1, when: 'complete' }], unknownItems: ['Golden key', 'Iron key', 'Murky water', 'Blessed water'], uncertainReceipts: ['Bucket'], partialDelivery: false, fromStartOnly: true } },
  // Turael takes the axe and the symbol, Ava the bars, Malcolm the tokens. Ava's device depends on the Ranged level.
  'Animal Magnetism': { revision: 15395095, flow: { consumes: [{ name: 'Mithril axe', count: 1 }, { name: 'Iron bar', count: 5 }, { name: 'Holy symbol', count: 1 }, { name: 'Hard leather', count: 1 }, { name: 'Ecto-token', count: 20 }],
    receives: [], unknownItems: ['Polished buttons', 'Undead chicken', 'Selected iron', 'Bar magnet', 'Undead twigs', 'Blessed axe'], uncertainReceipts: ["Ava's attractor", "Ava's accumulator"], partialDelivery: false, fromStartOnly: true } },
  // The coins buy oil and building materials in town: the exact cost depends on the temple.
  "Shades of Mort'ton": { revision: 15292280, flow: { consumes: [{ name: 'Coins', count: 1000 }, { name: 'Tarromin potion (unf)', count: 2 }, { name: 'Ashes', count: 2 }, { name: 'Logs', count: 1 }],
    receives: [], unknownItems: ['Serum 207', 'Loar remains', 'Olive oil', 'Sacred oil', 'Pyre logs', 'Timber beam', 'Limestone brick', 'Swamp paste'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // The Myreque take the weapons, the boat and bridge the planks and nails, the pouch the fungi.
  'In Search of the Myreque': { revision: 15399379, flow: { consumes: [{ name: 'Steel longsword', count: 1 }, { name: 'Steel shortsword', count: 2 }, { name: 'Steel mace', count: 1 }, { name: 'Steel warhammer', count: 1 }, { name: 'Steel dagger', count: 1 }, { name: 'Steel nails', count: 225 }, { name: 'Mort myre fungus', count: 6 }, { name: 'Plank', count: 6 }, { name: 'Coins', count: 10 }],
    receives: [], unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // The cook takes all four; the ashes go into the fruit blast.
  "Recipe for Disaster/Another Cook's Quest": { revision: 15430323, flow: { consumes: [{ name: 'Eye of newt', count: 1 }, { name: "Greenman's ale", count: 1 }, { name: 'Rotten tomato', count: 1 }, { name: 'Fruit blast', count: 1 }, { name: 'Ashes', count: 1 }],
    receives: [], unknownItems: ['Dirty blast'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // The water cools the black cog.
  'Clock Tower': { revision: 15411229, flow: { consumes: [{ name: 'Bucket of water', count: 1 }],
    receives: [], unknownItems: ['Red cog', 'Blue cog', 'White cog', 'Black cog', 'Rat poison'], uncertainReceipts: ['Bucket'], partialDelivery: false, fromStartOnly: true } },
  // A builder takes the beer; the hammer and saw are kept.
  'Tower of Life': { revision: 15405357, flow: { consumes: [{ name: 'Beer', count: 1 }],
    receives: [], unknownItems: ["Builder's hat", "Builder's shirt", "Builder's trousers", "Builder's boots"], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // One fire spell, the shielding potion and the lens use the items up; the axe is kept.
  'A Kingdom Divided': { revision: 15439116, flow: { consumes: [{ name: 'Air rune', count: 3 }, { name: 'Fire rune', count: 4 }, { name: 'Chaos rune', count: 1 }, { name: 'Defence potion(3)', count: 1 }, { name: 'Molten glass', count: 1 }],
    receives: [{ name: 'Book of the dead', count: 1, when: 'complete' }], unknownItems: ['Volcanic sulphur', 'Dark essence block'], uncertainReceipts: ['Antique lamp'], partialDelivery: false, fromStartOnly: true } },
  // The magic essence takes the vial; the staff, pestle and mortar are kept.
  'Fairytale II - Cure a Queen': { revision: 15372454, flow: { consumes: [{ name: 'Vial of water', count: 1 }],
    receives: [], unknownItems: ["Nuff's certificate", "Queen's secateurs", 'Star flower', 'Gorak claws', 'Gorak claw powder', 'Magic essence'], uncertainReceipts: ['Antique lamp'], partialDelivery: false, fromStartOnly: true } },
  // Only food is used.
  'Knight Waves Training Ground': { revision: 15385972, flow: { consumes: [],
    receives: [], unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // Only food is used.
  'Lair of Tarn Razorlor': { revision: 15422658, flow: { consumes: [],
    receives: [], unknownItems: ["Tarn's diary"], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // The Key Master repairs the bearer for free.
  'Bear Your Soul': { revision: 15413323, flow: { consumes: [],
    receives: [{ name: 'Soul bearer', count: 1, when: 'complete' }], unknownItems: ['Dusty key', 'Damaged soul bearer'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // The totem takes the logs and the four bows.
  'Vale Totems (miniquest)': { revision: 15319442, flow: { consumes: [{ name: 'Oak logs', count: 1 }, { name: 'Oak shortbow (u)', count: 4 }],
    receives: [], unknownItems: ['Sacraments of Ent Folk'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // Only food is used; the spade is kept.
  'His Faithful Servants': { revision: 15167680, flow: { consumes: [],
    receives: [], unknownItems: ['Strange icon'], uncertainReceipts: ['Dusty lamp', 'Crypt map'], partialDelivery: false, fromStartOnly: true } },
  // Dimintheis takes the coins.
  'Family Pest': { revision: 15237154, flow: { consumes: [{ name: 'Coins', count: 500000 }],
    receives: [], unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // The dog takes the bones; everything else lies on the way.
  'The Final Dawn': { revision: 15437928, flow: { consumes: [{ name: 'Bones', count: 1 }],
    receives: [{ name: 'Arkan blade', count: 1, when: 'complete' }], unknownItems: ['Knife', 'Beer', 'Empty sack', "Wizard's mind bomb", 'Steamforge brew', 'Dwarven stout', 'Beer glass'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // The goblin potion takes the toadflax and the fights the other potions; the amulet, ring and staff are kept.
  "Hopespear's Will": { revision: 15431271, flow: { consumes: [{ name: 'Toadflax potion (unf)', count: 2 }, { name: 'Super combat potion(4)', count: 1 }, { name: 'Prayer potion(4)', count: 3 }],
    receives: [], unknownItems: ['Goblin potion(3)'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // Brother Aimeri takes the food and Logosia the pages.
  'In Search of Knowledge': { revision: 15404530, flow: { consumes: [{ name: 'Shrimps', count: 5 }, { name: 'Tattered sun page', count: 4 }, { name: 'Tattered moon page', count: 4 }, { name: 'Tattered temple page', count: 4 }],
    receives: [], unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // Bardur takes the kegs; V's shield takes the Fremennik shield, the glass and the runes. The tools and mirror shield are kept.
  'The Fremennik Exiles': { revision: 15415518, flow: { consumes: [{ name: 'Keg of beer', count: 2 }, { name: 'Molten glass', count: 1 }, { name: 'Astral rune', count: 100 }, { name: 'Fremennik shield', count: 1 }],
    receives: [{ name: "V's shield", count: 1, when: 'complete' }], unknownItems: ['Pet rock', 'Lunar ore', 'Lunar bar', 'Lunar glass', 'V sigil', 'Polishing rock'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
  // The barman takes the coins and the last fight the bolts and potions.
  'Secrets of the North': { revision: 15430818, flow: { consumes: [{ name: 'Coins', count: 100 }, { name: 'Ruby bolts (e)', count: 200 }, { name: 'Super combat potion(4)', count: 1 }, { name: 'Prayer potion(4)', count: 4 }],
    receives: [], unknownItems: ['Ancient map', 'Numbers note', 'Settlements note', 'Jewel shard', 'Icy key'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: true } },
};
