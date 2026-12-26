// What the money engine reads for one step, built from plain facts: the screens and the planner's own thread share it.
import type { Progress, GameMode, PlayerStats, Step } from '../../../types';
import type { GearState } from '../../../services/runeliteBridge';
import type { PlayerState } from '../../player/playerState';
import type { QuestObservation } from '../../player/questObservation';
import type { ReadinessEngine } from '../../readiness/readinessEngine';
import type { PriceView } from '../../market/quotes';
import type { EvalContext } from './evaluate';
import type { FundingMethod } from './types';
import { roadFrom, tripWindow } from '../../prep/oneTrip';
import { isClosed } from '../../quests/next-step';
import { reachTiles } from '../../travel/travel';
import { travelInputOf } from '../../travel/travelInput';
import { combatPersonaliser } from './combatAdapter';
import { gatherPersonaliser } from './gatherAdapter';
import { processPersonaliser } from './processAdapter';
import { GRAND_EXCHANGE } from './plan';
import { buildSnapshot, type FundingSnapshot } from './snapshot';

type Pos = { x: number; y: number; plane: number } | null;
type Live = Parameters<typeof combatPersonaliser>[0];
export type EvalBase = Omit<EvalContext, 'cash' | 'mode' | 'target' | 'needItems'>;

export interface AccountFacts {
  state: PlayerState; progress: Progress;
  questPoints: number | null; totalLevel: number | null; accountType: 'normal' | 'ironman' | null; questStates?: QuestObservation | null;
}
export interface PaceFacts {
  state: PlayerState; progress: Progress; mode: GameMode;
  stats: PlayerStats | null; xp: PlayerStats | null; gear: GearState | null; foes: Live['fights'];
  observed: EvalContext['observed'];
  /** The planner's committed window of steps. */
  window: readonly Step[];
}

/** The one funding snapshot for a step: the player's state, the account facts and what the steps around it protect. Before the first Decision there is no step. */
export function moneySnapshot(facts: AccountFacts, engine: Pick<ReadinessEngine, 'ctx' | 'road'>, stepId: string | null, position: Pos): FundingSnapshot {
  const { state, progress, accountType } = facts;
  // Preserve actual occurrences: distinct virtual phases may retain the same saved step ID.
  const step = engine.ctx.steps.find((s) => s.id === stepId);
  const window = step ? tripWindow(engine.road(step), progress, step) : [];
  return buildSnapshot({
    state, window, questPoints: facts.questPoints, questObservation: facts.questStates, totalLevel: facts.totalLevel,
    ironman: accountType === null ? null : accountType === 'ironman', sellOverride: progress.sellRestrictions, position: state.connected ? position : null,
  });
}

/** The first melee skill an open combat step on the planner's road trains: the player's style, which a detour for money does not change. */
function trainingSkill(road: readonly Step[], progress: Progress): 'attack' | 'strength' | 'defence' | null {
  const MELEE = new Set(['attack', 'strength', 'defence']);
  for (const s of road) {
    if (isClosed(progress, s.id)) continue;
    const skill = s.pacing?.skill;
    if (skill && MELEE.has(skill) && (s.foes?.length ?? 0) > 0) return skill as 'attack' | 'strength' | 'defence';
  }
  return null;
}

/**
 * What the evaluator needs besides the money and the target, for one step: the walk with the player's teleports, the combat model from the live levels
 * and gear, the player's own pace. The coin card and the Money section take it from here, so the two never judge a method differently.
 */
export function evalBase(facts: PaceFacts, step: Step | null, snap: FundingSnapshot, prices: PriceView): EvalBase {
  const { state, progress, mode, gear } = facts, stats = facts.stats as Live['stats'];
  // The road is the planner's window from this step (2.82.2), not the guide's next steps.
  const road = step ? roadFrom(facts.window, step) : [];
  const reach: EvalBase['reach'] = (from, to) => (from ? reachTiles(travelInputOf({ from, to, levels: progress.levels, stats: facts.stats, gear, owned: state.owned, mode }), to).tiles : null);
  const combat = combatPersonaliser({ stats, xp: facts.xp as Live['xp'], gear, state, fights: facts.foes, train: trainingSkill(road, progress) }, prices);
  const gather = gatherPersonaliser(state);
  const process = processPersonaliser(state);
  const personalise = (m: FundingMethod, tool?: string | null) => combat(m) ?? gather(m, tool) ?? process(m);
  return { now: Date.now(), prices, snap, reach, exchange: GRAND_EXCHANGE, personalise, observed: facts.observed, active: { foes: step?.foes } };
}
