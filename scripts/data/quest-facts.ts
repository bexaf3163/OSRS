import { num, templates } from './wiki.ts';
import type { WikiArticle } from './wiki.ts';
import { REVIEWED_FLOWS } from './reviewed-flows.ts';

/** Wiki prerequisite clauses that name an activity the route models as a step of its own: the clause becomes that step's Wiki title. */
const ACTIVITY_CLAUSES: Record<string, string> = {
  'have completed at least one farming contract': 'Farming contracts',
  '[[balloon transport system#grand tree|balloon flight route]] to [[gnome stronghold]] must be unlocked to start the quest': 'Balloon transport system',
  'started the [[barbarian_training#pyre_ships|pyre ship]] portion of the [[barbarian training]] [[miniquest]] to gain access to the [[ancient cavern]]': 'Barbarian Training',
};

/** An activity step's facts: its Wiki page has no quest details, so its prerequisites and length band come from the step (Step.activity). */
export function activityFacts(article: WikiArticle, stepIds: string[], retrievedAt: string, activity: { skills: Record<string, number>; quests?: string[]; length: string }) {
  return {
    id: article.title, stepIds, members: true,
    requirements: { skills: activity.skills, questPoints: 0, quests: activity.quests ?? [], manual: [], capabilities: [], unparsed: null,
      text: Object.entries(activity.skills).map(([skill, level]) => `${level} ${skill}`).join(', ') },
    rewards: { questPoints: 0, xp: rewardXp(rewardsSection(article.wikitext), article.title), coins: 0 },
    resourceFlow: REVIEWED_FLOWS[article.title]?.revision === article.revision ? REVIEWED_FLOWS[article.title].flow : null,
    length: activity.length,
    source: { url: `https://oldschool.runescape.wiki/w/Special:Redirect/revision/${article.revision}`, title: article.title, revision: article.revision, retrievedAt },
  };
}

const SKILLS = new Set(['attack', 'strength', 'defence', 'ranged', 'prayer', 'magic', 'runecraft', 'construction', 'hitpoints', 'agility', 'herblore', 'thieving', 'crafting', 'fletching', 'slayer', 'hunter', 'mining', 'smithing', 'fishing', 'cooking', 'firemaking', 'woodcutting', 'farming', 'sailing']);

/** The page's ==Rewards== section, for a page with no rewards box. */
const rewardsSection = (wikitext: string) => /^==\s*Rewards?\s*==\s*$([\s\S]*?)(?=^==[^=]|(?![\s\S]))/m.exec(wikitext)?.[1] ?? '';

/** Reward XP bullets ("*{{SCP|Attack|20,000}} [[Attack]] experience"): a quest rewards box, or an activity's Rewards section. */
function rewardXp(text: string, title: string): Record<string, number> {
  const xp: Record<string, number> = {};
  const lines = text.split(/\r?\n/).filter(line => /^\*+\s*\{\{SCP\|/i.test(line) && /experience|\bXP\b/i.test(line));
  for (const t of templates(lines.join('\n'), 'SCP')) {
    const skill = t['1']?.toLowerCase(), amount = num(t['2']);
    if (!skill || !Number.isFinite(amount) || amount < 0) throw new Error(`${title}: unparsed XP reward`);
    xp[skill] = (xp[skill] ?? 0) + amount;
  }
  // A lamp of one named skill is that skill's XP: "A [[dusty lamp]], which awards 20,000 [[Prayer]] experience" (His Faithful Servants).
  for (const line of text.split(/\r?\n/)) {
    const m = /^\*+(?!.*\{\{SCP\|).*?([\d,]+) \[\[(\w+)\]\] experience/i.exec(line), skill = m?.[2].toLowerCase();
    if (m && /\blamp\b/i.test(line) && SKILLS.has(skill!)) xp[skill!] = (xp[skill!] ?? 0) + num(m[1]);
  }
  return xp;
}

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
  // While Guthix Sleeps: Attack and Strength must add up to 130 for the Warriors' Guild, or one of them be 99.
  // shortcut: 65 each, which can ask for more of one than the guild does; replace when a requirement can be a sum.
  const guild = /^\*+\s*Ability to enter the \[\[Warriors' Guild\]\].*$/gim;
  if (guild.test(requirements)) for (const skill of ['attack', 'strength']) skills[skill] = 65;
  for (const t of templates(requirements.replace(guild, ''), 'SCP')) {
    const skill = t['1']?.toLowerCase(), min = num(t['2']);
    // "{{SCP|Quest}} [[Gertrude's Cat]]" is only the quest icon before a quest name.
    if (skill === 'quest' && t['2'] === undefined) continue;
    if (!skill || !Number.isInteger(min) || min < 1) throw new Error(`${article.title}: unparsed skill requirement`);
    if (skill === 'quest') questPoints = Math.max(questPoints, min);
    else skills[skill] = Math.max(skills[skill] ?? 0, min);
  }
  // SCP also annotates skill requirements inside unlock descriptions (e.g. Sailing 60), not just XP.
  // A miniquest with no rewards box (Lair of Tarn Razorlor) lists its XP in the Rewards section.
  Object.assign(xp, rewardXp(reward.rewards ?? rewardsSection(article.wikitext), article.title));
  // With no rewards anywhere else, an XP table's total row is the reward (Hopespear's Will: "!colspan=2|Total||{{SCP|Prayer|38,750}}").
  if (!Object.keys(xp).length) for (const m of article.wikitext.matchAll(/^!.*\|Total\|\|\{\{SCP\|(\w+)\|([\d,]+)\}\}/gim)) if (SKILLS.has(m[1].toLowerCase())) xp[m[1].toLowerCase()] = num(m[2]);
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
    // The General's Shadow: "[[Curse of the Empty Lord]], for full [[ghostly robes]]" names why; the quest is the requirement.
    const bare = line.replace(/\{\{(?:SCP\|Quest|Questreqstart\|[^{}]*)\}\}/gi, '').replace(/ +/g, ' ').replace(/, for (?:the |full )?\[\[[^\]]+\]\]\s*$/i, '');
    const activity = ACTIVITY_CLAUSES[bare.replace(/^\*+\s*/, '').replace(/[.\s]+$/, '').toLowerCase()];
    if (activity) return consumed.add(i), [activity];
    // Family Pest writes its one requirement without a bullet: "Completion of [[Family Crest]]".
    if (/^\**\s*(?:Partial c|C)omplet(?:ion of|ed) \[\[[^\]]+\]\](?: quest)?\.?\s*$/i.test(bare)) return consumed.add(i), firstLink(bare);
    // Barbarian Training: "Completion of [[Tai Bwo Wannai Trio]] and collection of [[Tamayu]]'s post-quest combat experience
    // reward (for the Smithing lesson)": the quest is the requirement; its own reward is collected with it.
    if (/^\*+\s*Completion of \[\[[^\]]+\]\] and collection of \[\[[^\]]+\]\]'s [a-z -]+ reward(?: \([^)]*\))?\.?\s*$/i.test(bare)) return consumed.add(i), firstLink(bare);
    // "Started [[Legends' Quest]]" (Freeing Sir Amik Varze) or "[[The Giant Dwarf]] started" (Ratcatchers), at any depth, is met by the
    // route's step for that quest, a start-only one too.
    if (/^\*+\s*(Started \[\[[^\]]+\]\]|\[\[[^\]]+\]\] started)\.?\s*$/i.test(bare)) return consumed.add(i), firstLink(bare);
    // Curse of the Empty Lord: "Started [[Desert Treasure I]] and [[The Restless Ghost]]" names both.
    const both = /^\*+\s*Started \[\[([^\]|#]+)[^\]]*\]\] and \[\[([^\]|#]+)[^\]]*\]\]\.?\s*$/i.exec(bare);
    if (both) return consumed.add(i), [both[1], both[2]];
    // Monkey Madness II: "[[Recipe for Disaster/Freeing_King_Awowogei|Recipe for Disaster]] (Freeing King [[Awowogei]])".
    if (/^\*+\s*\[\[[^\]]+\]\] \(Freeing [^)]+\)$/i.test(bare)) return consumed.add(i), String(firstLink(bare)).replace(/_/g, ' ');
    // Lair of Tarn Razorlor: "The [[Haunted Mine]] quest is required to access [[Tarn's Lair]]."
    if (/^\*+\s*The \[\[[^\]]+\]\] quest is required to access \[\[[^\]]+\]\]\.?\s*$/i.test(bare)) return consumed.add(i), firstLink(bare);
    // His Faithful Servants lists its one prerequisite as a bare link: "*[[Priest in Peril]]".
    if (/^\*\s*\[\[[^\]|]+\]\]\s*$/.test(bare)) return consumed.add(i), firstLink(bare);
    // Vale Totems writes "Completions of the following quests:".
    if (/^\*\s*(?:Completions? of|Must have completed) the following quests?:?\s*$/i.test(line)) return consumed.add(i), [];
    // A Kingdom Divided: "**The above quests all require the following quests to be completed:" heads the prerequisites' own prerequisites.
    if (/^\*+\s*The above quests all require the following quests to be completed:?\s*$/i.test(line)) return consumed.add(i), [];
    const head = lines.slice(0, i).reverse().find(l => /^\*(?!\*)/.test(l)) ?? '';
    if (!/^\*\*+\s*\[\[[^\]]+\]\]\s*$/.test(bare) || !/(?:Completions? of|completed) the following quests?/i.test(head)) return [];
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
    // A recommendation after "None" is no requirement (In Search of Knowledge: "None - but a high [[combat level]] is recommended.").
    if (/^none\b(?:\s*-\s*but .* recommended)?\.?$/i.test(line)) return false;
    // A bare {{Questreqstart}} (no parameter) marks a line too (The Writing's on the Wall); a footnote is about another quest
    // (The Great Brain Robbery: Cabin Fever's own Crafting level), which that quest's card states itself.
    const structure = line.replace(/\{\{(?:SCP|Questreq|Boostable|Questreqstart)(?:\|[^{}]*)?}}/gi, '')
      // {{Refn|...}} is a footnote too (Forgettable Tale: the game lists Cooking 20, the stout needs 22).
      .replace(/<ref>[\s\S]*?<\/ref>/gi, '').replace(/\{\{Refn\|[^{}]*\}\}/gi, '').replace(/\[\[(?:Quest points)(?:\|[^\]]*)?]]/gi, '').trim();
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

// Source wording is retained here so changed/new prerequisite prose requires a source review,
// rather than an increasingly permissive text heuristic silently asserting eligibility.
const REVIEWED_CLAUSES = new Set([
  // Fairytale II: the skills below the note are for the whole quest; its start-only step leads to the fairy rings without them.
  "'''Note:''' The following skill levels are required to complete the quest. These skills are '''not''' required to unlock access to [[fairy rings]], for which you only need to progress the quest up to a [[#Unlocking fairy rings|certain point]]. However, building fairy rings in the [[player-owned house]] requires full quest completion.",
  // Dream Mentor: the four dream bosses are fought in a row with no prayer, which fightMechanics.json gives them none.
  'The ability to defeat 4 powerful monsters without the use of prayer',
  // While Guthix Sleeps: Firemaking 49 is read as a skill, and the guild line as Attack and Strength.
  '(To light the [[Sapphire Lantern]])',
  "Ability to enter the [[Warriors' Guild]] (the sum of your [[Attack]] and [[Strength]] must be at or above 130; OR , OR )",
  // Dream Mentor's combat level 85 is read as skills.combat; the planner reaches it through Attack and Strength (meleeTargets).
  '[[Combat level|Combat]]',
  // Monkey Madness II: Firemaking 60 is read as a skill, and the route is its own step.
  '(for [[Gnome Stronghold]] [[Balloon transport system#Grand Tree|Route]])',
  'It is beneficial to have a high [[Combat]] and [[Agility]] level.',
  // Ratcatchers: Keldagrim opens once The Giant Dwarf is started, which the next clause requires.
  'Access to [[Keldagrim]]',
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
  // Curse of the Empty Lord: the Thieving level starts Desert Treasure I for the ring of visibility; the Prayer level opens the monastery's
  // upper floor on one ghost path. Both are plain skill requirements.
  'to obtain the [[Ring of visibility]]',
  '(Some players will need this to access the 2nd floor of the [[Edgeville Monastery]])',
  // Mage Arena II: the step first casts each god spell 100 times in the arena, and its runes are the step's items.
  'Cast [[Claws of Guthix]], [[Flames of Zamorak]], and [[Saradomin Strike]] each 100 times inside the Mage Arena.',
].map(clause => clause.toLowerCase()));
