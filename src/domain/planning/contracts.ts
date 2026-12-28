import type { GameMode, PlayerStats, Step } from '../../types';
import type { GearState } from '../../services/runeliteBridge';
import type { QuestInstruction } from '../quests/questCursor';
import type { Known, PlayerState, WorldPoint } from '../player/playerState';

export type ActionKind = 'QUEST' | 'TRAIN' | 'WITHDRAW' | 'BUY' | 'EARN' | 'GATHER' | 'EQUIP' | 'TRAVEL' | 'VERIFY' | 'MANUAL_WAIT';
export type Feasibility = 'READY' | 'PREP_REQUIRED' | 'BLOCKED' | 'UNKNOWN';
export type Confidence = 'HIGH' | 'MEDIUM' | 'LOW' | 'UNKNOWN';

/** Identity belongs to the observation transaction, not the page displaying it. */
export interface DecisionScope {
  characterId: string;
  mode: GameMode;
  gameSessionId: string;
  snapshotRevision: number;
}
export interface Evidence {
  source: string;
  snapshotRevision: number;
  /** A predicate still to observe; never an assertion that the action succeeded. */
  predicate: string;
}
export interface ActionRequirement {
  id: string;
  hard: boolean;
  state: 'met' | 'missing' | 'unknown';
  evidence: readonly Evidence[];
}
export interface Minutes {
  typical: number;
  fast: number;
  slow: number;
  source: string;
  /** The gathering method behind the time: items of one spot come together. */
  spot?: string;
}
/** Unmeasured terms may cancel only when their identity and multiplicity are identical in both complete plans. */
export interface CostExpression { known: Minutes; unresolved: readonly string[] }
/** Each component occurs once. Benefits and penalties must also be minutes, never arbitrary points. */
export interface ActionCost {
  prepare: Minutes | null;
  travel: Minutes | null;
  work: Minutes | null;
  banking: Minutes | null;
  exchange: Minutes | null;
  switching: Minutes | null;
}
export interface ResourceQuantity { floor: number; complete: boolean }
export interface ConditionalResources {
  /** The whole bank was read, so an item that is not listed is not owned. */
  complete?: true;
  items: Readonly<Record<string, ResourceQuantity>>;
  gp: ResourceQuantity;
  /** Observed starting position or a conditional post-action destination; never arrival evidence. */
  position: WorldPoint | null;
  /** Surviving lower bounds of the originally observed worn kit. Purchases/rewards never add to it. */
  worn?: Readonly<Record<string, number>> | null;
}
/** Physical names/quantities resolved by the existing allocators; never equivalent healing or generic tool tiers. */
export interface ResourceChange {
  /** Unmodelled consumption/exchanges retire only these named lower bounds; unrelated stock and GP remain usable. */
  unknownItems?: readonly string[];
  items: readonly {
    name: string; delta: number;
    /** Preserve the lower bound but retire an exact total. Never strengthens certainty. */
    uncertain?: true;
    /** The lower bound is at least this many afterwards (a quest that ends with the item held). */
    atLeast?: number;
  }[];
  gp: number;
  /** null explicitly retires an unmodelled end position; omission preserves the previous position. */
  destination?: WorldPoint | null;
  source: string;
}
export type ExpectedEffect =
  | { kind: 'xp'; skill: string; amount: number; afterSuccessOnly: true }
  | { kind: 'skill-floor'; skill: string; level: number; afterSuccessOnly: true }
  | { kind: 'quest'; questId: string; afterSuccessOnly: true }
  | { kind: 'unlock'; id: string; afterSuccessOnly: true }
  /** A macro's unmodelled consumption cannot leave its starting balances available to later objectives. */
  | { kind: 'resources-unknown'; source: string; afterSuccessOnly: true; /** Items the objective asks for: it may hand them in. */ items?: readonly string[] }
  | { kind: 'resources'; change: ResourceChange; afterSuccessOnly: true };
export interface CandidateAction {
  /** Skills and levels that the chosen way to win a fight trains; the next plan keeps them unless another way is clearly faster. */
  trains?: readonly { skill: string; level: number }[];
  /** Everything worn in that way to win, kept for the same reason. */
  kit?: readonly string[];
  /** Transient execution kit from the chosen tactical strategy; never a saved step, future possession or observed level. */
  executionStep?: Step;
  /** The training step of a TRAIN action or of its preparation, for the page and the game: it is not on the route list. */
  trainingStep?: Step;
  /** Coins an earning trip starts from (or was last seen with) and ends at. */
  earning?: { seen: number; to: number };
  id: string;
  kind: ActionKind;
  goalId: string;
  title: string;
  feasibility: Feasibility;
  prerequisites: readonly ActionRequirement[];
  completionEvidence: readonly Evidence[];
  expectedEffects: readonly ExpectedEffect[];
  time: Minutes | null;
  /** pieces: how many items a purchase's amount buys, at the shop or exchange price the plan chose. */
  gpCost: { amount: number; pieces?: number; confidence: Confidence; source: string } | null;
  /** Authored execution content to display; it does not determine objective order. */
  stepId?: string;
  destination?: WorldPoint;
  sourceIds: readonly string[];
  reasons: readonly string[];
}
export interface QuestEvidence {
  state: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'UNKNOWN';
  source: string;
  /** A validated local walkthrough cursor; absent for an unknown in-progress stage. */
  stepId?: string;
}
export interface PlanningSnapshot {
  scope: DecisionScope;
  player: PlayerState;
  xp: Readonly<Record<string, Known<number>>>;
  quests: Readonly<Record<string, QuestEvidence>>;
  questPoints: Known<number>;
  manual: Readonly<Record<string, boolean | undefined>>;
  bankRead?: { kind: 'current' | 'remembered' | 'unread'; at?: number };
  /** Raw worn item IDs and real levels from the same admitted transaction; absent is unassessed, never default gear. */
  combat?: { gear: GearState | null; stats: PlayerStats | null };
  instruction?: QuestInstruction | null;
  /** By step: the stage of the started quests the game does not follow now. */
  cursors?: Readonly<Record<string, QuestInstruction>>;
}
/** Search-only state. It cannot replace observed PlayerState, bank stock, equipment or spendable GP. */
export interface Projection {
  scope?: DecisionScope;
  completed: ReadonlySet<string>;
  xp: Readonly<Record<string, number>>;
  /** Proven starting levels / conditional prerequisite floors; not fabricated exact XP. */
  levels?: Readonly<Record<string, number>>;
  /** A known level implies a range of XP, never an exact made-up starting value. */
  xpBounds?: Readonly<Record<string, { min: number; max: number }>>;
  unlocks: ReadonlySet<string>;
  /** Search-only balances. These never become PlayerState, observed GP or executable ownership evidence. */
  resources?: ConditionalResources;
  /** A model spent resources without modelling acquisition/earning first. Such a branch is not executable. */
  invalidResources?: boolean;
}
export interface ObjectiveEvaluation {
  objectiveId: string;
  activeAction: CandidateAction;
  /** Full time until this objective succeeds, including its prerequisites and travel. */
  cost: ActionCost;
  effects: readonly ExpectedEffect[];
  confidence: Confidence;
  /** Actual game/partner/safety blocker; it is never subject to preference hysteresis. */
  hardBlocked: boolean;
  comparisonCost?: CostExpression;
  /** Minutes of training for a later fight of this goal, which `cost` leaves out: other quests wait for it too.
   *  `order` ranks the goals and `shown` is the closer time for the player: ranking by it made the Members route 10 h longer (494 h).
   * A function, because only goals that are compared need it; `chosen` asks for the closest time. */
  ahead?: (chosen?: boolean) => { order: number; shown: number };
  /** Minutes the shown time drops because the training to win this fight is done together, less the coins its kit takes: Strength 1 and Attack 20 to 45 alone took 25 h, not 8. */
  together?: (chosen?: boolean) => number;
  /** Minutes of fight training that the Slayer other open goals need gives for free: the goal is better after it. */
  wasted?: number;
  /** The part of cost.prepare that trains for its fight. PlannerModel.remaining leaves it out, so a second goal is compared without it. */
  fightTraining?: number;
}
export interface PlannerModel {
  objectiveIds: readonly string[];
  /** Required frontier of an explicit final goal (including endogenous quest-point prerequisites). */
  prerequisitesFor?: (id: string, projection: Projection) => readonly string[];
  evaluate: (id: string, projection: Projection) => ObjectiveEvaluation | null;
  /** Joint remaining cost: shared training/resources counted once, not once per quest. */
  remaining: (projection: Projection) => Minutes | null;
  /** The same cost for the player to read: training left for later starts from everything the open quests give, not only the XP of
   * its own skill. A new account read 720 h for a route of 481 h. Ranking by it made the Members route 4 to 8 h longer. */
  remainingShown?: (projection: Projection) => Minutes | null;
  /** Optional accounting of common unmeasured work; it never fabricates an absolute duration. */
  remainingExpression?: (projection: Projection) => CostExpression | null;
}
export interface CandidateRow {
  id: string;
  action: ActionKind;
  /** Typical minutes of this objective's own action costs; null when any part is unknown. */
  minutes: number | null;
  /** Typical minutes of the known parts only. */
  knownMinutes: number;
  /** Own cost parts with no estimate (prepare, travel, work, ...). */
  unknown: readonly string[];
  /** XP the objective's success grants, by skill. */
  xp: Readonly<Record<string, number>>;
  /** Unmeasured terms of the whole remaining route after this choice (search branch dropped), e.g. `quest-work:Shield of Arrav`. */
  laterUnknown: readonly string[];
  /** Position in the planner's order (1 = chosen); null when it was not ranked. */
  rank: number | null;
  verdict: string;
}

export interface CommittedDecision extends DecisionScope {
  revision: number;
  objectiveId: string;
  requestedObjectiveId?: string;
  activeAction: CandidateAction;
  /** The second macro actually selected by bounded lookahead; absent when the next objective is unresolved. */
  followingObjectiveId?: string;
  alternatives: readonly { id: string; minutes: number | null; comparisonReason: string }[];
  expectedNext: { effects: readonly ExpectedEffect[]; evidenceRequired: readonly Evidence[] };
  /** Every open objective the planner looked at, with its own costs and why it was or was not chosen. */
  candidates?: readonly CandidateRow[];
  confidence: Confidence;
  why: readonly string[];
  estimatedRemaining: Minutes | null;
  /** Per open quest, the skills its lamps and other assignable XP save the most time in. */
  lamps?: Readonly<Record<string, Readonly<Record<string, number>>>>;
  /** The highest level the open quests need, by skill: an XP lamp in the bag goes there. */
  goals?: Readonly<Record<string, number>>;
}
