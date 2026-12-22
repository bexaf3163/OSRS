import type { QuestFact } from '../../src/domain/planning/catalogue.ts';

/** The F2P part of REVIEWED_FLOWS. */
export const F2P_FLOWS: Record<string, { revision: number; flow: NonNullable<QuestFact['resourceFlow']> }> = {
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
  // Traiborn takes the 25 bones (in increments), the water goes down the drain and Aris takes a coin; you keep Silverlight (Shadow of the Storm needs it).
  'Demon Slayer': { revision: 15422068, flow: {
    consumes: [{ name: 'Bones', count: 25 }, { name: 'Bucket of water', count: 1 }, { name: 'Coins', count: 1 }],
    receives: [{ name: 'Silverlight', count: 1, when: 'complete' }], unknownItems: ['Silverlight key'],
    uncertainReceipts: ['Trout'], partialDelivery: true, fromStartOnly: false,
  } },
  'Ernest the Chicken': { revision: 15422072, flow: {
    // All puzzle parts are obtained within the manor; a spade is reused, not handed in.
    consumes: [], receives: [], unknownItems: ['Fish food', 'Poison', 'Poisoned fish food', 'Pressure gauge', 'Rubber tube', 'Oil can', 'Key'],
    uncertainReceipts: ['Spade', 'Antique lamp'], partialDelivery: false, fromStartOnly: true,
  } },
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
};
