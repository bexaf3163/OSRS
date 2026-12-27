// The player's saved progress.
import type { GameMode } from './route';

export type StepStatus = 'done' | 'skipped';

/** How a training plan picks its methods: the fastest XP, XP and coins together, or the most coins an hour. */
export type TrainingGoal = 'xp' | 'balanced' | 'coins';

export interface Progress {
  version: 3;
  steps: Record<string, StepStatus>;
  levels: Record<string, number>;
  notes: Record<string, string>;
  updatedAt: string;
  /** When a step was marked done (ISO), for the time splits; absent for steps marked in bulk from the game or before splits existed. */
  doneAt?: Record<string, string>;
  gameMode?: GameMode;
  /** Steps an older save returned to active after the V2 guide update (retired in 2.94.5): their quest points were earned in the game and stay. */
  qpKept?: string[];
  /** Historical route marks/notes retained across migrations or content retirement; never current quest facts. */
  legacy?: { steps: Record<string, StepStatus>; notes: Record<string, string>; doneAt?: Record<string, string> };
  /** Steps where the player pressed "✕ Skip" on a gear upgrade hint. */
  upgradeDismissedForSteps?: string[];
  /**
   * "I already have it" in the bulk purchase: how much of an item there is by the player's own words. The key is the list row
   * (`id:1725` by item ID, `name:...` for items without an ID). Data from the game wins if it is complete.
   */
  ownedManual?: Record<string, ManualOwned>;
  /**
   * The player's own word on a new account's Grand Exchange sale restrictions: "lifted" - they can sell the restricted items, "active" - they cannot.
   * Absent means the app decides from the game's quest points and total level (lib/tradeRestriction.ts).
   */
  sellRestrictions?: 'lifted' | 'active';
  /** When the crops of each run (herb, tree, fruit, bird) have grown (ISO): the next run is due then. */
  runReadyAt?: Record<string, string>;
  /** When the game first showed each waiting step (Step.activity.wait) started (ISO), by step ID: its timer runs from here. */
  waitStartedAt?: Record<string, string>;
  /** Minutes played on each quest's own steps, for the quests the app saw from their start: the player's pace. */
  questMinutes?: Record<string, number>;
  /** The player's training goal per skill (absent: balanced): the fastest XP or the most coins, always without losing coins. */
  trainingGoals?: Partial<Record<string, TrainingGoal>>;
  /** The player's ticks of tasks that have no game check: "<stepId>:<taskId>" to true (a task with a game check is not stored here). */
  tasksDone?: Record<string, true>;
}

export interface ManualOwned {
  count: number;
  /** When the player gave the quantity (ISO). */
  updatedAt: string;
}
