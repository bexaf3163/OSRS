import { num, templates } from './wiki.ts';
import type { WikiArticle } from './wiki.ts';
import type { QuestFact } from '../../src/domain/planning/catalogue.ts';

/** Factual fields only. Guide length is not a measured duration; lamps never become assigned XP. */
export function questFacts(article: WikiArticle, stepIds: string[], retrievedAt: string) {
  const details = templates(article.wikitext, 'Quest details')[0];
  // Miniquests (Alfred Grimhand's Barcrawl) have no rewards box and give no quest points.
  const reward = templates(article.wikitext, 'Quest rewards')[0]
    ?? (templates(article.wikitext, 'Infobox Miniquest').length ? { qp: '0' } : undefined);
  if (!details || !reward || !Number.isInteger(num(reward.qp))) throw new Error(`${article.title}: missing quest facts`);
  // Editor comments (<!-- ... -->) are notes to Wiki editors, not requirements.
  const requirements = (details.requirements ?? '').replace(/<!--[\s\S]*?-->/g, '');
  const skills: Record<string, number> = {}, xp: Record<string, number> = {};
  let questPoints = 0;
  for (const t of templates(requirements, 'SCP')) {
    const skill = t['1']?.toLowerCase(), min = num(t['2']);
    // "{{SCP|Quest}} [[Gertrude's Cat]]" is only the quest icon before a quest name.
    if (skill === 'quest' && t['2'] === undefined) continue;
    if (!skill || !Number.isInteger(min) || min < 1) throw new Error(`${article.title}: unparsed skill requirement`);
    if (skill === 'quest') questPoints = Math.max(questPoints, min);
    else skills[skill] = Math.max(skills[skill] ?? 0, min);
  }
  // SCP also annotates skill requirements inside unlock descriptions (e.g. Sailing 60), not just XP.
  const xpLines = (reward.rewards ?? '').split(/\r?\n/).filter(line => /^\*+\s*\{\{SCP\|/i.test(line) && /experience|\bXP\b/i.test(line));
  for (const t of templates(xpLines.join('\n'), 'SCP')) {
    const skill = t['1']?.toLowerCase(), amount = num(t['2']);
    if (!skill || !Number.isFinite(amount) || amount < 0) throw new Error(`${article.title}: unparsed XP reward`);
    xp[skill] = (xp[skill] ?? 0) + amount;
  }
  // Only a direct reward bullet is immediate cash. Chest access, retrieval fees and later claims are not liquid quest rewards.
  let coins: number | null = 0;
  for (const line of (reward.rewards ?? '').split(/\r?\n/).filter(line => /\bcoins\b/i.test(line))) {
    const direct = line.match(/^\*+\s*([\d,]+)\s+(?:\[\[coins(?:\|coins)?]]|coins)\s*\.?$/i);
    if (!direct) { coins = null; break; }
    const amount = num(direct[1]);
    if (!Number.isSafeInteger(amount) || amount < 0 || !Number.isSafeInteger(coins + amount)) throw new Error(`${article.title}: unparsed cash reward`);
    coins += amount;
  }
  // Members cards write "Completion of [[A]]" or "Completion of the following quests:" with "** [[A]]" under it;
  // deeper "***" lines are the prerequisites' own prerequisites.
  const lines = requirements.split(/\r?\n/);
  // Only exact forms are read (and left out of `unparsed`); a clause with anything more stays unparsed.
  const firstLink = (line: string) => /\[\[([^\]|#]+)/.exec(line)?.[1] ?? [];
  const consumed = new Set<number>();
  const listed = lines.flatMap((line, i) => {
    // A partial start (Creature of Fenkenstrain's Restless Ghost) is kept as the whole quest: stricter, and its keepsakes count.
    // The quest icon ({{SCP|Quest}}) and the start marker ({{Questreqstart|..}}) around the link add nothing.
    const bare = line.replace(/\{\{(?:SCP\|Quest|Questreqstart\|[^{}]*)\}\}/gi, '').replace(/ +/g, ' ');
    if (/^\*\s*(?:Partial c|C)omplet(?:ion of|ed) \[\[[^\]]+\]\](?: quest)?\.?\s*$/i.test(bare)) return consumed.add(i), firstLink(bare);
    // "Started [[Legends' Quest]]" (Freeing Sir Amik Varze), at any depth, is met by the route's step for that quest, a start-only one too.
    if (/^\*+\s*Started \[\[[^\]]+\]\]\.?\s*$/i.test(bare)) return consumed.add(i), firstLink(bare);
    if (/^\*\s*(?:Completion of|Must have completed) the following quests?:?\s*$/i.test(line)) return consumed.add(i), [];
    const head = lines.slice(0, i).reverse().find(l => /^\*(?!\*)/.test(l)) ?? '';
    if (!/^\*\*+\s*\[\[[^\]]+\]\]\s*$/.test(line) || !/(?:Completion of|completed) the following quests?/i.test(head)) return [];
    consumed.add(i);
    return /^\*\*(?!\*)/.test(line) ? firstLink(line) : [];
  });
  const quests = [...new Set([...templates(requirements, 'Questreq').map(t => t['1']).filter((v): v is string => !!v), ...listed])];
  const manual = /\b(?:trustworthy friend or )?partner\b/i.test(requirements) ? ['partner'] : [];
  const capabilities: string[] = [];
  const alternativeEscape = /\b(?:defeat|killing) or run(?:ning)? away\b/i.test(requirements);
  if (alternativeEscape) capabilities.push('survival'); // Fighting OR escaping, never an invented requirement to do both.
  else if (/\b(?:defeat|killing|defend)\b/i.test(requirements)) capabilities.push('combat');
  if (!alternativeEscape && /\b(?:running away|run from|run past|get past|evade)\b/i.test(requirements)) capabilities.push('evasion');
  if (/\bhealth (?:recovery|regeneration)\b/i.test(requirements)) capabilities.push('regeneration');
  // Review each clause: recognising one skill must not hide another, unsupported prerequisite.
  const unparsed = lines.filter((_, i) => !consumed.has(i)).map(line => line.replace(/^\*+\s*/, '').trim()).filter(Boolean).filter(line => {
    if (/^none\.?$/i.test(line)) return false;
    // A bare {{Questreqstart}} (no parameter) marks a line too (The Writing's on the Wall); a footnote is about another quest
    // (The Great Brain Robbery: Cabin Fever's own Crafting level), which that quest's card states itself.
    const structure = line.replace(/\{\{(?:SCP|Questreq|Boostable|Questreqstart)(?:\|[^{}]*)?}}/gi, '')
      .replace(/<ref>[\s\S]*?<\/ref>/gi, '').replace(/\[\[(?:Quest points)(?:\|[^\]]*)?]]/gi, '').trim();
    if (!structure) return false;
    // Exact reviewed clauses deliberately fail closed if the source introduces another mechanic.
    return !REVIEWED_CLAUSES.has(structure.toLowerCase());
  }).join('\n') || null;
  return {
    id: article.title, stepIds, members: /^yes$/i.test(details.members ?? 'no'),
    requirements: { skills, questPoints, quests, manual, capabilities, unparsed, text: requirements },
    rewards: { questPoints: num(reward.qp), xp, coins },
    // A changed revision needs review; item requirements alone do not establish consumption or guaranteed rewards.
    resourceFlow: REVIEWED_FLOWS[article.title]?.revision === article.revision ? REVIEWED_FLOWS[article.title].flow : null,
    length: details.length ?? null,
    // Raw requirements remain available for source review. No text heuristic silently declares them satisfied.
    source: { url: `https://oldschool.runescape.wiki/w/Special:Redirect/revision/${article.revision}`, title: article.title, revision: article.revision, retrievedAt },
  };
}

/** Reviewed walkthrough deliveries, not inferred from item names or the reusable-equipment registry. */
const REVIEWED_FLOWS: Record<string, { revision: number; flow: NonNullable<QuestFact['resourceFlow']> }> = {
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
  'Rune Mysteries': { revision: 15412972, flow: {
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
  'Nature Spirit': { revision: 15372142, flow: {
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
  'The Depths of Despair': { revision: 15365598, flow: {
    consumes: [], receives: [], unknownItems: ['The Varlamore Envoy'], partialDelivery: false, fromStartOnly: true,
  } },
  // The address label and the totem are quest items; only boat fares are paid.
  'Tribal Totem': { revision: 15240951, flow: {
    consumes: [], receives: [], unknownItems: ['Address label', 'Totem'], partialDelivery: false, fromStartOnly: true,
  } },
  // The bellows take the leather and thread; four coal smelt the elemental ore. The knife and needle are kept.
  'Elemental Workshop I': { revision: 15421930, flow: {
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
  'The Tourist Trap': { revision: 15421894, flow: {
    consumes: [{ name: 'Desert shirt', count: 1 }, { name: 'Desert robe', count: 1 }, { name: 'Bronze bar', count: 1 }, { name: 'Feather', count: 10 }, { name: 'Shantay pass', count: 1 }], receives: [],
    unknownItems: ['Metal key', 'Slave shirt', 'Slave robe', 'Slave boots', 'Technical plans', 'Prototype dart tip', 'Prototype dart', 'Barrel', 'Ana in a barrel', 'Wrought iron key', 'Bedabin key'],
    uncertainReceipts: ['Bronze bar'], partialDelivery: true, fromStartOnly: true,
  } },
  // A short Varlamore tale: nothing is brought or used up.
  'Children of the Sun': { revision: 15391674, flow: {
    consumes: [], receives: [], unknownItems: [], partialDelivery: false, fromStartOnly: true,
  } },
  // The pickaxe and lit candle are kept; the brooch, book, key and silverware stay quest items.
  'The Lost Tribe': { revision: 15392360, flow: {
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
  "Alfred Grimhand's Barcrawl": { revision: 15366023, flow: {
    consumes: [{ name: 'Coins', count: 208 }], receives: [], unknownItems: ['Barcrawl card'], partialDelivery: true, fromStartOnly: true,
  } },
  // Thormac lends the cage; the jail key opens Velrak's cell and Velrak's dusty key is kept.
  'Scorpion Catcher': { revision: 15418532, flow: {
    consumes: [], receives: [], unknownItems: ['Scorpion cage', 'Jail key'], partialDelivery: false, fromStartOnly: true,
  } },
  // The logs, salt, sap, linen and a waterskin go into the embalming and the guardian; the gate keeps the pass; the kitten stays yours and the catspeak amulet is the reward.
  "Icthlarin's Little Helper": { revision: 15401465, flow: {
    consumes: [{ name: 'Willow logs', count: 1 }, { name: 'Bag of salt', count: 1 }, { name: 'Bucket of sap', count: 1 }, { name: 'Linen', count: 1 },
      { name: 'Waterskin(4)', count: 1 }, { name: 'Shantay pass', count: 1 }], receives: [{ name: 'Catspeak amulet', count: 1, when: 'complete' }],
    unknownItems: ['Holy symbol', 'Canopic jar', 'Crondis canopic jar', 'Het canopic jar', 'Apmeken canopic jar', 'Scabaras canopic jar'], partialDelivery: true, fromStartOnly: true,
  } },
  // The coins buy the clothes; the runes cast Telekinetic Grab; logs, coal and the bar feed the spinning machine and the axe; the pie and sapphires are handed in.
  'The Giant Dwarf': { revision: 15412711, flow: {
    consumes: [{ name: 'Coins', count: 200 }, { name: 'Air rune', count: 1 }, { name: 'Law rune', count: 1 }, { name: 'Logs', count: 1 }, { name: 'Coal', count: 1 },
      { name: 'Iron bar', count: 1 }, { name: 'Sapphire', count: 3 }, { name: 'Redberry pie', count: 1 }], receives: [],
    unknownItems: ['Book on costumes', 'Exquisite clothes', 'Exquisite boots', 'Dwarven battleaxe', 'Left boot', 'Right boot'], partialDelivery: true, fromStartOnly: true,
  } },
  // Nothing is brought; the poison, scrolls, key and armour are quest items.
  'Hazeel Cult': { revision: 15328196, flow: {
    consumes: [], receives: [], unknownItems: ['Poison', 'Hazeel scroll', 'Chest key', 'Carnillean armour'], partialDelivery: false, fromStartOnly: true,
  } },
  // The climbing boots are kept; the prison and cell keys are quest items.
  'Troll Stronghold': { revision: 15410562, flow: {
    consumes: [], receives: [], unknownItems: ['Prison key', 'Cell key 1', 'Cell key 2'], partialDelivery: false, fromStartOnly: true,
  } },
  // Nothing is brought (the Wilderness visit carries nothing to lose); the scrying orb is a quest item.
  'Enter the Abyss': { revision: 15292255, flow: {
    consumes: [], receives: [], unknownItems: ['Scrying orb'], partialDelivery: false, fromStartOnly: true,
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
  'Ghosts Ahoy': { revision: 15360836, flow: {
    consumes: [{ name: 'Bucket of milk', count: 1 }, { name: 'Nettle tea', count: 1 }, { name: 'Silk', count: 1 }, { name: 'Thread', count: 1 },
      { name: 'Bucket of slime', count: 1 }, { name: 'Oak longbow', count: 1 }],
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
  'Making History': { revision: 15315243, flow: {
    consumes: [{ name: 'Sapphire amulet', count: 1 }], receives: [],
    unknownItems: ['Ecto-token', 'Enchanted key', 'Chest', 'Journal', 'Scroll', 'Letter'],
    partialDelivery: true, fromStartOnly: true,
  } },
  // The pot is filled with flour and kept; the thread, flypaper, prints and items of the suspects are quest items.
  'Murder Mystery': { revision: 15421935, flow: {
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
  'Haunted Mine': { revision: 15413380, flow: {
    consumes: [], receives: [],
    unknownItems: ["Zealot's key", 'Glowing fungus', 'Innocent-looking key', 'Crystal'],
    uncertainReceipts: ['Lobster'],
    partialDelivery: false, fromStartOnly: true,
  } },
  // Planks, cloth and nails become furniture; the hammer, saw and waxwood are free quest items.
  "Daddy's Home": { revision: 15418248, flow: {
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
  'What Lies Below': { revision: 15410882, flow: {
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
  'The Fremennik Trials': { revision: 15414071, flow: {
    consumes: [{ name: 'Coins', count: 5252 }, { name: 'Raw shark', count: 1 }], receives: [],
    unknownItems: ['Golden fleece', 'Golden wool', 'Branch', 'Unstrung lyre', 'Lyre', 'Enchanted lyre', 'Strange object', 'Lit strange object', 'Low alcohol keg', 'Hunters talisman', 'Charged hunters talisman', 'Fremennik ballad', 'Exotic flower', 'Warriors contract', 'Weather forecast', 'Sea fishing map', 'Promissory note', 'Legendary cocktail', 'Champions token', 'Unusual fish', 'Custom bow string', 'Tracking map', 'Fiscal statement', 'Fremennik blade', 'Pet rock', 'Lalli stew'],
    uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The logs, damp planks, barrels, ropes and keys are found in the caverns; the axe, tinderbox and spade are kept.
  "Olaf's Quest": { revision: 15396084, flow: {
    consumes: [], receives: [], unknownItems: ['Windswept logs', 'Damp planks', 'Unusual fish', 'Rotten barrel', 'Rope', 'Key'],
    uncertainReceipts: ['Lobster', 'Chaos rune', 'Air rune'], partialDelivery: false, fromStartOnly: false,
  } },
  // The repairs, Aurel's crate and the silvthrill rod use up the materials; the tools and the sickle are kept.
  'In Aid of the Myreque': { revision: 15419156, flow: {
    consumes: [{ name: 'Plank', count: 11 }, { name: 'Steel nails', count: 44 }, { name: 'Swamp paste', count: 1 }, { name: 'Raw mackerel', count: 10 },
      { name: 'Bronze axe', count: 10 }, { name: 'Tinderbox', count: 4 }, { name: 'Steel bar', count: 2 }, { name: 'Coal', count: 1 }, { name: 'Soft clay', count: 1 },
      { name: 'Rope', count: 1 }, { name: 'Silver bar', count: 1 }, { name: 'Mithril bar', count: 1 }, { name: 'Sapphire', count: 1 }, { name: 'Cosmic rune', count: 1 },
      { name: 'Water rune', count: 1 }, { name: 'Salmon', count: 1 }],
    receives: [], unknownItems: ['Rod mould', 'Silvthrill rod', 'Rod of Ivandis', 'Book of the Sleeping Seven', 'Library key', 'Crate'],
    uncertainReceipts: ['Salmon'], partialDelivery: false, fromStartOnly: false,
  } },
  // The slop of compromise uses every ingredient; the knife is kept.
  'Recipe for Disaster/Freeing the Goblin generals': { revision: 15361105, flow: {
    consumes: [{ name: 'Bread', count: 1 }, { name: 'Orange', count: 1 }, { name: 'Blue dye', count: 1 }, { name: 'Spice', count: 1 }, { name: 'Fishing bait', count: 1 }, { name: 'Bucket of water', count: 1 }, { name: 'Charcoal', count: 1 }],
    receives: [], unknownItems: ['Soggy bread', 'Orange slices', 'Blue orange slices', 'Spicy maggots', 'Slop of compromise'],
    uncertainReceipts: ['Bucket'], partialDelivery: false, fromStartOnly: false,
  } },
  // Rohak drinks the ales and bakes the rock cake from the ingredients and 300 coins; the gloves are kept.
  'Recipe for Disaster/Freeing the Mountain Dwarf': { revision: 15389712, flow: {
    consumes: [{ name: 'Bucket of milk', count: 1 }, { name: 'Pot of flour', count: 1 }, { name: 'Egg', count: 1 }, { name: 'Bowl of water', count: 1 }, { name: 'Asgarnian ale', count: 4 }, { name: 'Coins', count: 304 }],
    receives: [], unknownItems: ['Asgoldian ale', 'Dwarven rock cake'],
    uncertainReceipts: ['Asgarnian ale', 'Coins', 'Bucket', 'Pot', 'Bowl', 'Trout'], partialDelivery: false, fromStartOnly: false,
  } },
  // Nung makes the diving helmet from the fishbowl and wire; one cod and one bread become the fishcake.
  'Recipe for Disaster/Freeing Pirate Pete': { revision: 15420223, flow: {
    consumes: [{ name: 'Empty fishbowl', count: 1 }, { name: 'Bronze wire', count: 3 }, { name: 'Raw cod', count: 1 }, { name: 'Bread', count: 1 }],
    receives: [], ensures: ['Fishbowl helmet', 'Diving apparatus'], unknownItems: ['Mudskipper hide', 'Kelp', 'Ground kelp', 'Crab meat', 'Ground crab meat', 'Ground cod', 'Breadcrumbs', 'Raw fishcake', 'Cooked fishcake', 'Rock'],
    uncertainReceipts: ['Raw cod', 'Bread', 'Trout'], partialDelivery: false, fromStartOnly: false,
  } },
  // The chompy is cooked on Karamja and handed to Rantz's kids; one log burns; the Jubbly goes to Skrach; bow, bellows and tools stay.
  'Recipe for Disaster/Freeing Skrach Uglogwee': { revision: 15381314, flow: {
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
  'Creature of Fenkenstrain': { revision: 15385731, flow: {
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
  // The water brews the strong tea; the chisel and pickaxe stay.
  'Temple of the Eye': { revision: 15304735, flow: {
    consumes: [{ name: 'Bucket of water', count: 1 }], receives: [],
    unknownItems: ['Strong tea', 'Abyssal incantation', 'Unstrung lyre', 'Eye of the abyss'],
    uncertainReceipts: ['Chisel', 'Bronze pickaxe'], partialDelivery: false, fromStartOnly: false,
  } },
  // Traiborn enchants the milk, egg and flour, which become the guide's cake; the tin may come back.
  'Recipe for Disaster/Freeing the Lumbridge Guide': { revision: 15375111, flow: {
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
  'Lunar Diplomacy': { revision: 15400334, flow: {
    consumes: [{ name: 'Dramen staff', count: 1 }, { name: 'Guam leaf', count: 1 }, { name: 'Marrentill', count: 1 }, { name: 'Thread', count: 2 }],
    receives: [],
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
  'Family Crest': { revision: 15403894, flow: {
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
  'Contact!': { revision: 15327950, flow: {
    consumes: [], receives: [{ name: 'Keris', count: 1, when: 'complete' }], unknownItems: ["Kaleef's parchment"], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // Hild's enchantment takes the death runes; the cake, milk, logs and seeds go into Unferth's chores; tools, clothes, cat and amulet stay.
  'A Tail of Two Cats': { revision: 15394232, flow: {
    consumes: [{ name: 'Death rune', count: 5 }, { name: 'Chocolate cake', count: 1 }, { name: 'Bucket of milk', count: 1 }, { name: 'Logs', count: 1 }, { name: 'Potato seed', count: 4 }],
    receives: [], unknownItems: ['Catspeak amulet (e)', "Doctor's hat", 'Nurse hat'], uncertainReceipts: ['Vial of water'], partialDelivery: false, fromStartOnly: false,
  } },
  // The cat's hell-rat spices season the stew, which Dave eats; the cat stays yours.
  'Recipe for Disaster/Freeing Evil Dave': { revision: 15366289, flow: {
    consumes: [{ name: 'Stew', count: 1 }], receives: [],
    unknownItems: ['Red spice', 'Orange spice', 'Brown spice', 'Yellow spice', 'Spicy stew'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The water douses Skippy and he drinks the nettle tea; the dust, milk and snape grass make the hangover cure; gloves stay.
  'Skippy and the Mogres': { revision: 15396629, flow: {
    consumes: [{ name: 'Bucket of water', count: 1 }, { name: 'Nettle tea', count: 1 }, { name: 'Chocolate dust', count: 1 }, { name: 'Bucket of milk', count: 1 }, { name: 'Snape grass', count: 1 }],
    receives: [], unknownItems: ['Nettle-water', 'Chocolatey milk', 'Hangover cure'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // Sir Tiffy takes 10,000 coins for the Commorb; the Mage of Zamorak takes the essence; the lantern stays.
  'Wanted!': { revision: 15391809, flow: {
    consumes: [{ name: 'Coins', count: 10000 }, { name: 'Rune essence', count: 20 }],
    receives: [], ensures: ['Commorb'], unknownItems: ["Solus's hat"], uncertainReceipts: ['Lobster'], partialDelivery: false, fromStartOnly: false,
  } },
  // The test rooms allow no items: everything used is found inside and stays there.
  'Recruitment Drive': { revision: 15395322, flow: {
    consumes: [], receives: [], unknownItems: ['Steel warhammer', 'Grain', 'Chicken', 'Fox', 'Vial', 'Cake tin', 'Gypsum', 'Knife', 'Spade', 'Key', 'Bronze key', 'Initiate sallet'],
    uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The six elemental runes go on the pillars; Golrie's pebble is kept for Roving Elves (Wiki tip); the rope may stay.
  'Waterfall Quest': { revision: 15357907, flow: {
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
  "Mourning's End Part I": { revision: 15366066, flow: {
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
  'Underground Pass': { revision: 15392817, flow: {
    consumes: [{ name: 'Bronze arrow', count: 1 }, { name: 'Rope', count: 1 }],
    receives: [], unknownItems: ['Fire arrow', 'Plank', 'Orb of light', 'Railing', 'Unicorn horn', "Paladin's badge", "Witch's cat", 'Amulet of Doomion', 'Amulet of Holthion', 'Amulet of Othainian',
      'Bucket of dwarf brew', "Klank's gauntlets", "Iban's dove", "Zamorak robe", 'Doll of Iban', "Iban's shadow", "Iban's conscience", "Iban's ashes"],
    uncertainReceipts: ['Rope', 'Bronze arrow', 'Bucket', 'Lobster'], partialDelivery: false, fromStartOnly: false,
  } },
  // Dunstan builds the sled from the maple logs, iron bar and rope; the tar and wax are mixed in the cake tin and spread on it.
  'Troll Romance': { revision: 15375194, flow: {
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
  'Defender of Varrock': { revision: 15405355, flow: {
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
  'The Birds and the Wasps': { revision: 15407112, flow: {
    consumes: [], receives: [],
    unknownItems: ['Wasp sting', 'Brown feather', 'Wasp dart', 'Killer wasp dart'],
    uncertainReceipts: ['Insect repellent', "Beekeeper's hat", 'Magic insect net', 'Bird snare'], partialDelivery: false, fromStartOnly: false,
  } },
  // A mystery: nothing is brought or used up; the letters, knife, certificate and cutting are clues.
  "The Writing's on the Wall": { revision: 15422494, flow: {
    consumes: [], receives: [],
    unknownItems: ['Letter (Bernard Holland)', 'Letter (Jack Holland)', "Bloody knife (The Writing's on the Wall)", "Certificate (The Writing's on the Wall)", 'Newspaper cutting'],
    uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The rope stays tied on the rocks; the death talisman charges the crystal and is kept, the chisel and mourner set stay.
  "Mourning's End Part II": { revision: 15351344, flow: {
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
  'The Great Brain Robbery': { revision: 15405353, flow: {
    consumes: [{ name: 'Wooden cat', count: 10 }, { name: 'Plank', count: 8 }, { name: 'Steel nails', count: 38 }],
    receives: [{ name: 'Barrelchest anchor', count: 1, when: 'complete' }, { name: 'Prayer book', count: 1, when: 'complete' }],
    unknownItems: ['Wolf whistle', 'Crate part'], uncertainReceipts: ['Steel nails'], partialDelivery: false, fromStartOnly: false,
  } },
  // Five essences become the empty runes that the altars charge; spare essence, the swamp paste, chisel, talismans and Commorb stay.
  'The Slug Menace': { revision: 15420282, flow: {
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
  'Recipe for Disaster/Freeing Sir Amik Varze': { revision: 15410427, flow: {
    consumes: [{ name: 'Bucket of milk', count: 1 }, { name: 'Pot of cream', count: 1 }, { name: 'Pot of cornflour', count: 1 },
      { name: 'Raw chicken', count: 1 }, { name: 'Water rune', count: 300 }, { name: 'Air rune', count: 300 }, { name: 'Death rune', count: 100 }], receives: [],
    unknownItems: ['Vanilla pod', 'Dramen branch'], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // Planks and nails mend the bridge, glass and swamp tar the light; the strange wall keeps a longsword, an arrow and one rune of each element.
  'Horror from the Deep': { revision: 15401658, flow: {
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
  'Rag and Bone Man I': { revision: 15411580, flow: {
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
  'The Heart of Darkness': { revision: 15391669, flow: {
    consumes: [{ name: 'Coins', count: 30 }], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The bird hide, the clockwork penguin, the bongos and the penguins' fees use the kit up; the coins, 4 planks and the glass build the workshop table.
  'Cold War': { revision: 15315223, flow: {
    consumes: [{ name: 'Coins', count: 10000 }, { name: 'Oak plank', count: 14 }, { name: 'Steel nails', count: 10 }, { name: 'Molten glass', count: 3 },
      { name: 'Clockwork', count: 1 }, { name: 'Plank', count: 1 }, { name: 'Silk', count: 1 }, { name: 'Raw cod', count: 1 }, { name: 'Swamp tar', count: 1 },
      { name: 'Feather', count: 5 }, { name: 'Mahogany plank', count: 1 }, { name: 'Leather', count: 1 }], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The two unfinished tarromin potions become shrinking potions; the dibber, the watering can, the axe and the gloves stay.
  'Grim Tales': { revision: 15414083, flow: {
    consumes: [{ name: 'Tarromin potion (unf)', count: 2 }], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // The coffin takes the planks and the cloth, the Apothecary the berries, the tree the rope; the saw, hammer, pickaxe and boots stay.
  'Making Friends with My Arm': { revision: 15375040, flow: {
    consumes: [{ name: 'Mahogany plank', count: 5 }, { name: 'Bolt of cloth', count: 1 }, { name: 'Cadava berries', count: 1 }, { name: 'Rope', count: 1 }], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false,
  } },
  // Eblis takes the coins and supplies for the mirrors; the pot, the troll's cake and Dunstan's boots use the rest; the chest breaks lockpicks;
  // the desert takes the Shantay passes. The ice gloves, facemask and tinderbox stay.
  'Desert Treasure I': { revision: 15421589, flow: {
    consumes: [{ name: 'Coins', count: 650 }, { name: 'Magic logs', count: 12 }, { name: 'Steel bar', count: 6 }, { name: 'Molten glass', count: 6 },
      { name: 'Ashes', count: 1 }, { name: 'Charcoal', count: 1 }, { name: 'Blood rune', count: 1 }, { name: 'Bones', count: 1 }, { name: 'Silver bar', count: 1 },
      { name: 'Garlic powder', count: 1 }, { name: 'Spice', count: 1 }, { name: 'Cake', count: 1 }, { name: 'Climbing boots', count: 1 }, { name: 'Iron bar', count: 1 },
      { name: 'Lockpick', count: 20 }, { name: 'Shantay pass', count: 10 }], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The dwellberries and the ring of life go in the canopic jar; the pickaxe, crossbow, grapple and boots stay.
  'The Curse of Arrav': { revision: 15409921, flow: {
    consumes: [{ name: 'Dwellberries', count: 3 }, { name: 'Ring of life', count: 1 }], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The gold bar and wool become the M'speak amulet, the arrows go into the Jungle Demon; the amulet and the Karamjan greegree are kept.
  'Monkey Madness I': { revision: 15422949, flow: {
    consumes: [{ name: 'Gold bar', count: 1 }, { name: 'Ball of wool', count: 1 }, { name: 'Mithril arrow', count: 100 }],
    receives: [{ name: 'M\'speak amulet', count: 1, when: 'complete' }, { name: 'Karamjan monkey greegree', count: 1, when: 'complete' }],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // The talismans cost the coins and the rope stays on the tree; the greegrees Zooknock makes are kept.
  'Recipe for Disaster/Freeing King Awowogei': { revision: 15371864, flow: {
    consumes: [{ name: 'Coins', count: 3000 }, { name: 'Rope', count: 1 }], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
  // Only food and potions are used up in the six fights; the ice gloves stay.
  'Recipe for Disaster/Defeating the Culinaromancer': { revision: 15419175, flow: {
    consumes: [], receives: [],
    unknownItems: [], uncertainReceipts: [], partialDelivery: false, fromStartOnly: false } },
};

// Source wording is retained here so changed/new prerequisite prose requires a source review,
// rather than an increasingly permissive text heuristic silently asserting eligibility.
const REVIEWED_CLAUSES = new Set([
  'The ability to defeat a level 84 [[Big Snake]]',
  // The Culinaromancer: the Barcrawl is a prerequisite of Horror from the Deep; the bosses' fights carry no prayer (fightMechanics.json).
  "[[Alfred Grimhand's Barcrawl]] miniquest",
  "The ability to defeat '''all''' enemies without [[Prayer]]",
  // Cold War: the step builds the workshop and the crafting table 3 in the player's house from its own coins, planks and glass.
  'Access to a [[crafting table 3]]',
  // Desert Treasure I: the facemask in the step stands in for the gas mask; Priest in Peril opens the graveyard.
  "'''or''' the [[gas mask]] from [[Plague City]]",
  'Access to [[Morytania Graveyard]]',
  'Ability to defeat a level 138 cloud giant—[[Glod]]',
  'It is beneficial to have a higher [[Agility]] level.',
  'Capable of killing or running away from a [[combat level]] 13 [[skeleton]].',
  'Able to defeat a [[combat level]] 34 [[Count Draynor|vampyre]] with a very high health recovery rate.',
  'Able to defeat or run away from a [[Combat level]] 4 [[gardener]].',
  'The ability to run from [[combat level|level]] 57 [[ice warrior]]s and level 53 [[ice giant]]s could help.',
  'The ability to get past [[aggressive]] [[combat level]] 26 [[jail guard]]s.',
  'The ability to defend from a level 22 [[Skeleton]].',
  'The ability to evade level 33 [[Black Knight]]s',
  'The ability to defeat a level 111 [[Tanglefoot]] with limited weaponry',
  'The ability to defeat a level 195 [[Jungle Demon]]',
  'The ability to defeat 4 monsters from level 19 to 53 without a break.',
  'Ability to kill a level 36 [[Sand Snake]]',
  // Feldip Hills: the route passes the wolves and ogres without fighting them (step threats, combat ledger S9-12).
  'The ability to defend against level 64 [[wolves]] and level 53 [[ogre]]s',
  // The note only says another player may mine the rock; Mining 20 stays required.
  '{{Refn|This requirement can be bypassed if another player mines the rock.|group=t}}',
  'The ability to run past two level 14 thieves, and one level 26.',
  'The ability to defend against level 53 [[Jogre]]s and level 46 [[Harpie Bug Swarm]]s.',
  'The ability to run past level 53 [[Ogre]]s',
  'The ability to withstand and evade attacks from level 86 [[Fire Giant]]s and level 84 [[Moss Guardian]] without any equipment.',
  'The ability to defeat level 44, 63 and 137 enemies (all can be [[safespot]]ted)',
  // The Tourist Trap: the level 47 Mercenary Captain (step foes, combat ledger).
  'The ability to defeat a level 47 enemy',
  // Scorpion Catcher: the demons and spiders of Taverley Dungeon are walked past (step threats).
  'The ability to run past level 172 [[black demon]]s and level 64 [[poison spider]]s',
  // Icthlarin's Little Helper: the Possessed Priest (step foes, combat ledger).
  'The ability to defeat a level 91 monster.',
  // Hazeel Cult: the route sides with Ceril and kills Alomone (step foes, combat ledger).
  "Able to defeat a level 13 cultist (this applies only if you're taking Ceril's side)",
  // Troll Stronghold: Agility 15 is the requirement; the Troll General is in the step foes and combat ledger.
  '(47 is recommended)',
  'The ability to defeat a level 113 [[Troll General]] (can be [[safespot]]ted)',
  // Tears of Guthix: the route buys a finished sapphire lantern, so the boost note does not apply.
  '<ref>Adding the sapphire lens to a [[Bullseye lantern (unf)]] is boostable. Adding it to a [[Bullseye lantern (empty)]] or [[Bullseye lantern]] is not boostable.</ref>',
  // Mountain Daughter: the note sits under Agility 20, which covers it; the Kendal is in the step foes and combat ledger.
  '<ref>Entering the Mountain Camp initially requires 10 Agility.</ref>',
  // Tai Bwo Wannai Trio: the route buys the raw karambwan, so Fishing 65 is not needed.
  '<ref>Level 65 is required if you wish to catch the [[Raw karambwan]] yourself.</ref>',
  'The ability to defeat a level 70 [[The Kendal|monster]] (can be [[safespot|safespotted]])',
  'The ability to defeat a level 112 [[Khazard warlord]]',
  // Watchtower: Gorad is in the step foes and the combat ledger; the blue dragons of the enclave are walked past (ledger runPast).
  'The ability to defeat a level 68 [[Ogre]] and run past level 111 [[Blue dragons]]',
  // Watchtower: the route asks for Agility 25, above the trellis's 18.
  '<ref name="Note">Climbing the trellis to begin the quest requires 18 Agility.</ref>',
  // Enakhra's Lament: the route still reaches Firemaking 45 (the skill line), and the planned account stays on the standard spellbook.
  '- bypassable {{Refn|Although Firemaking is listed as a requirement, it is only used during the quest to identify what item needs to go in what brazier. Investigating the braziers is not required, meaning that it is possible to just guess and check which item goes in what brazier, so the Firemaking level is not actually required.|group=q}}',
  'Must be on the [[standard spellbook]]',
  // The Feud: the Tough Guy and the Bandit champion are in the step foes and the combat ledger.
  'The ability to kill a level 70 [[Bandit champion|bandit]] and a level 75 [[Tough Guy|Menaphite]] (both can be safespotted).',
  // Shilo Village: Nazastarool is safespotted with Magic (step foes, fight mechanics, ledger); the undead ones are walked past with food.
  'Must be able to defend from many [[Undead one]]s (level 61-73) and able to defeat three monsters that are about level 90.',
  // Haunted Mine: Treus Dayth is in the step foes and the combat ledger; Priest in Peril (a prerequisite) opens Morytania and the mine.
  'The ability to defeat a level 95 enemy',
  'Access to [[Abandoned Mine]]',
  // Death to the Dorgeshuun: Sigmund is in the step foes and the combat ledger, fought in melee.
  'The ability to defeat a level 50 enemy with [[Melee]] or [[Magic]]',
  'The ability to defeat a level 172 [[Black demon (The Grand Tree)|Black demon]] (safespottable for Ranged and Magic or melee using a [[halberd]]).',
  'Ability to kill a level 101 [[Tree spirit (Lost City)|Tree spirit]] with limited [[armour]] and [[weapons]].',
  'The ability to defeat a level 27 [[Delrith|demon]] aided by three level 20 [[Dark wizard]]s and two level 7 Dark wizards using the [[Silverlight]] in melee.',
  'The ability to defeat a level 83 [[Elvarg|dragon]]',
  'Must be able to defeat a level 39 enemy.',
  "You do not need to have an Attack level of 20 to free Merlin, you can 'Use' Excalibur on the crystal to free him.",
  'Must be able to defeat a level 120 [[Black Knight Titan]] (can be [[safespot]]ted or [[flinch]]ed)',
  'Able to defeat a level 51 monster and run past level 72 monsters',
  'Must be able to defeat 5 level-40 [[Loar Shade]]s.',
  // The onslaught is the temple's shade attacks, fought with the same kit and food; Mort'ton opens with Priest in Peril.
  'Must be able to survive an onslaught when rebuilding the Temple (Being surrounded by many players makes this much easier).',
  "Access to [[Mort'ton]]",
  'The ability to defeat a level 97 foe ([[safespot]]table)',
  'A trustworthy friend or partner. Players can join the official [[chat-channel]] "OSRS SOA" to look for a partner.',
  "to enter the Champions' Guild",
  'Ability to defeat a level-69 [[Draugen]]',
  'The ability to defeat a level 100 monster',
  'The ability to defeat a level 100 demon',
  'The ability to defeat a level 113 [[Arrg|troll]]',
  'The ability to defeat a level 110 [[Tyras guard]] (can be [[safespotted]])',
  "The ability to defeat a level 84 enemy unarmed, with [[Glarial's Tomb#Restricted items|heavy restrictions]]",
  ', unless travelling with a [[charter ship]] to the elven woods',
  'The ability to defeat a level 11 enemy with your combat stats set to 20 each.',
  'The ability to defeat a level 32 [[Black Knight (Wanted!)|Black Knight]].',
  'The ability to defeat 5 level 30 monsters.',
  "The ability to defeat a level 13 [[icefiend]] if you don't have the [[ice gloves]].",
  'Ability to defeat a [[Koschei|fairly strong warrior]] without [[armour]], [[weapons]], or [[spells]]',
  'The ability to kill multiple level 111 monsters.',
  'A partner',
  '- bypassable',
  'The ability to defeat a level 84 enemy with Ranged',
  'You must be able to defeat a level 111 enemy.',
  'The ability to defeat a level 170 [[Demons|demon]] (can be [[safespot]]ted)',
  'The ability to defeat a level 64 (using any combat style) and two level 30 enemies using either [[Ranged]] or [[Magic]].',
  'Access to each of the elemental [[runic altars]] ([[Air Altar|Air]], [[Fire Altar|Fire]], [[Water Altar|Water]], [[Earth Altar|Earth]])',
  // Rum Deal: the route trains Fishing 50 rather than the Karamthulhu bypass; the Evil spirit is in the step foes and combat ledger.
  'The ability to kill a [[combat level]] 150 [[Evil spirit|monster]] (can be [[safespotted]])',
  // Swan Song: the Sea Troll Queen is in the step foes and combat ledger.
  'The ability to defeat a [[combat level]] 170 monster, which is able to use [[Magic]], [[Melee]] and can drain [[Prayer]].',
  // The Great Brain Robbery: wooden cats are bought on the Grand Exchange; the Barrelchest is in the step foes and combat ledger.
  "Access to a [[player-owned house]] [[workshop]] and [[Clockmaking space|crafting table]] '''or''' the [[Grand Exchange]]",
  'Be able to kill a level 190 monster that can disable [[Prayer]]s (can be safespotted without taking damage).',
  // The Slug Menace: the Slug Prince is in the step foes and combat ledger; Wanted! keeps the Commorb, a required item.
  'The ability to defeat a level 62 enemy with [[Melee]].',
  'You must have the [[Commorb]] in your inventory to start the quest.',
  // Bone Voyage: the step requires five Kudos quests (25), and its first line sends the player to the quiz (28) and finds (50).
  '100 [[Kudos]]',
  // My Arm's Big Adventure: the first line sends the player to the cleanup minigame with a machete; the diary is not on the route.
  'At least 60% favour in the [[Tai Bwo Wannai Cleanup]] [[minigame]] before starting this quest - this will be subtracted from the total favour',
  'Acquiring 100% Tai Bwo Favour rating is a requirement for the [[Medium Karamja Diary]]. If completion of the medium diary is desired, it is recommended to get 100% prior to starting this quest',
  // Legends' Quest: the route only starts it (no fights); Nezikchened belongs to the rest of the quest, which is held.
  'The ability to defeat a level 187 demon',
  // Freeing Sir Amik Varze: the Legends' Quest start (Radimus notes) opens the jungle; the black dragon is in combatFoes.json.
  'Access to the [[Kharazi Jungle]]',
  'The ability to defeat a level 227 [[Black dragon]]',
  // Darkness of Hallowvale: Vanstrom Klause attacks five times and cannot be hurt (fightMechanics.json withstand, Protect from Melee).
  'The ability to withstand several melee attacks from a level 169 enemy.',
  // Spirits of the Elid: each golem fought with the weapon of its weak style (fightMechanics.json weapon).
  'Ability to defeat three level 75 golems',
  // A Soul's Bane and The Fremennik Isles: every room's foes are in combatFoes.json, their counts in fightMechanics.json kills.
  'The ability to defeat level 45+ enemies.',
  'The ability to kill a level 122 [[Ice Troll King|Troll King]] (Damage can be reduced) and, separately, 10 rock throwing [[ice troll]]s in a [[multicombat area]].',
  // Rag and Bone Man II: the step brings the mirror shield, and all 28 foes are in combatFoes.json and the combat ledger.
  'to wield a [[mirror shield]] to kill a [[basilisk]] (though not necessary; see below)',
  'The ability to kill several high-level monsters',
  // Between a Rock...: the step mines 15 gold ore, so the avatar is level 75 (fightMechanics.json version).
  "The ability to defeat a level 75-125 enemy ''(depends on how much gold you mine)''",
].map(clause => clause.toLowerCase()));
