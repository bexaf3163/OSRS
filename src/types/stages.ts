// Quest stages and stage requirements.

import type { StepItemRequirement } from './route';
/** An item needed in a quest stage. */
export interface QuestStageItem {
  name: string;
  id?: number;
  count?: number;
  where?: string;
  /** Obtained during the stage: not needed in advance. */
  inStep?: boolean;
  /** Other items that count in its place: every pickaxe tier for "Pickaxe". */
  alt?: string[];
}

/** A stage point: an NPC from the place dictionary or explicit tiles. */
export type QuestStageGo = string | { x: number; y: number; plane: number; label: string; npc?: string };

/** A stage step: what to do and (if known) where: the player goes through the steps by place, and the plugin ticks off the passed ones itself. */
export interface QuestStageLine {
  t: string;
  /** Short text for a line of the in-game list (up to ~70 characters, without the dialogue); the full t is in the hint and the panel. */
  s?: string;
  /** x, y, plane: the step's tile (Quest Helper). */
  at?: [number, number, number];
  /** An item: if it is already in the bag the step is done (the plugin moves on to the next step itself). */
  has?: string;
  /** An item without which the step is not counted by position ("return the ore to Thurgo" is not done just by standing next to him). */
  need?: string;
  /** What to highlight in the game on this step, as Quest Helper does: NPCs and objects by ID, objects by name, items in the bag. */
  hl?: StageHighlight;
  /** The step's name in Quest Helper: the plugin matches the state machine's choice to a line by it. */
  k?: string;
  /** Items that must be in the bag (or worn) before this step: the plugin turns the arrow back to where to get a missing one instead of leading on. */
  pre?: StagePre[];
  /** The strongest usual hit of what attacks the player on this line (from the wiki): the health warning uses it only while this line is current. */
  mh?: number;
  /** The line's fights with the chosen kit, and the words of t that say the same (fightNotes.ts). */
  f?: StageFight[];
  fn?: string;
}

/** How the chosen kit wins one fight: the game's card shows it as rows with their live state. */
export interface StageFight {
  foe: string;
  /** Taken from the bag for this fight: a bow with its bolts, a staff, dragonhide. */
  wear?: string[];
  cast?: string;
  pray?: string[];
  /** "about 4 min, 8 Shark, hits up to 20". */
  about?: string;
  /** The step's own note about this fight: its safespot or special attack. */
  tip?: string;
}

/** One pre-flight item. With an id only that exact item counts (the Draynor Manor cabbage has the name Cabbage too). */
export interface StagePre {
  item: string;
  id?: number;
  /** How many are needed; 1 when absent. */
  n?: number;
  /** Where to get it when it is not in the bank: a tile; absent means the Grand Exchange. */
  at?: [number, number, number];
  /** The instruction shown while going there. */
  t?: string;
  /** Object names to highlight at that place (the cabbage patch). */
  on?: string[];
  /** The NPC to highlight at that place. */
  npc?: string;
  /** Other items that count in its place: every pickaxe tier for "Pickaxe". */
  alt?: string[];
}

/** A stage step's highlight: from the Quest Helper sources (scripts outside the repository, data in questStages.json). */
export interface StageHighlight {
  npc?: number[];
  obj?: number[];
  /** Object names: when Quest Helper has no ID or the object changes its look ("Banana tree"). */
  on?: string[];
  item?: string[];
}

/** One quest stage: in effect while the quest variable is at least at and has not reached the next stage. */
export interface QuestStage {
  at: number;
  /** What to do in this stage: steps in order, as in Quest Helper (go, climb, talk, dialogue). */
  do: QuestStageLine[];
  go?: QuestStageGo;
  /** What is needed in this very stage. No field means the step's item list; [] means nothing. */
  items?: QuestStageItem[];
}

/** An item is needed up to this line of this stage; count when fewer than the listed amount are. The next row takes over after it. */
export type ItemUntil = readonly [stageAt: number, line: number, count?: number];

/** A value the game keeps for a quest: a variable, or the number an NPC last said after these words ("I still need 15 more."). */
export interface QuestVar { varp?: number; varbit?: number; said?: string }
/**
 * An answer in words: the place of the name after `said` in this list, and 0 again after the words `until` (plugin 2.321.0 and later).
 * Names may be patterns, and notes, books and message boxes count too (plugin 2.323.0 and later).
 */
export interface AssignedVar extends QuestVar { names?: string[]; until?: string }
/**
 * What a quest still takes of an item handed in by portions: `from` less the variables and never more than `of`, or the number said.
 * `say` is the words of the quest's lines whose number goes down with it ("50 unnoted").
 */
export interface QuestCount { of?: number; from: number; vars: QuestVar[]; say?: string[] }

/**
 * A quest variable in the game (a varp or varbit, numbers from Quest Helper) and stages by its values. The plugin reads the value
 * and shows only the current stage in the "What you need" list. A quest is complete by Quest.getState, not by the value.
 */
/**
 * Items an NPC picks at random for each player (Mortifer's 3 of 31): each variable holds the place of one in `items`, and
 * `said` is above 0 once they are named. They belong to stage `at`, and replace the words `say` in its lines.
 */
export interface QuestAsked { said: QuestVar; vars: QuestVar[]; at: number; say: string; items: StepItemRequirement[] }

/**
 * Words the game picks for each player (Demon Slayer's incantation): each variable holds the place of one in `words`, and
 * together they replace the phrase `say` in the quest's lines. Not picked yet while one is empty or while several are the
 * same. `start` is what the player says or clicks before the words are asked one by one as dialogue options.
 */
export interface QuestTold { say: string; vars: AssignedVar[]; words: string[]; start?: string }

export interface QuestStages {
  var: ['varp' | 'varbit', number];
  stages: QuestStage[];
  /** Last authored line requiring an encounter. Only a validated later game cursor can retire that fight. */
  encounters?: { foe: string; throughLine: string }[];
  /** Source-backed manual prerequisite already fulfilled, proven by an exact live carried item at these authored lines. */
  manualProofs?: { requirement: string; carriedId: number; atLines: string[]; source: string }[];
  /** By item key: until which line the item is needed (src/data/generated/stageItems.json). */
  until?: Readonly<Record<string, readonly ItemUntil[]>>;
  /** By item key: what the game itself counts of the hand-ins (Quest Helper's variables). */
  counts?: Readonly<Record<string, QuestCount>>;
  asked?: QuestAsked;
  told?: QuestTold[];
  /** Items (keys) the quest takes in portions: how many are still due is only known from `counts`. */
  portions?: readonly string[];
  /** By foe: the last line that fights it; a foe without one is never taken as beaten. */
  foesUntil?: Readonly<Record<string, readonly [stageAt: number, line: number]>>;
  /** The whole quest by sections (like the Quest Helper panel): the step's "Walkthrough" is built from it. */
  route?: { title: string; steps: string[]; /** What to carry for this part. */ items?: string; /** The details under a line, by its index: who to talk to, puzzle answers, boss attacks. */ notes?: Record<number, string[]> }[];
}

/** A step requirement. when: 'during' means needed during the quest, you can start without it. */
export type StepRequirement =
  | { type: 'skill'; skill: string; min: number; when?: 'start' | 'during'; boostable?: boolean }
  | { type: 'quest'; quest: string };
