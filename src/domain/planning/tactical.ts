import type { Progress, Step } from '../../types';
import { instructionOf } from './snapshot';
import type { PriceView } from '../market/quotes';
import type { TradeRestriction } from '../market/tradeRestriction';
import { createReadinessEngine } from '../readiness/readinessEngine';
import type { StepReadiness } from '../readiness/readiness';
import { safetyBlockers } from '../prep/prepPlan';
import type { PrepPlan } from '../prep/prepPlan';
import { buildNeed } from '../economy/funding/need';
import { buildBudget } from '../economy/funding/budget';
import type { Budget } from '../economy/funding/budget';
import { buildSnapshot } from '../economy/funding/snapshot';
import { levelOf } from '../player/playerState';
import { noTime, sumMinutes } from './cost';
import { nearestBank, SERVICE } from './preparationTime';
import { bankAccess } from '../travel/banks';
import type { CandidateAction, Minutes, PlanningSnapshot } from './contracts';
import { resolvePreparation } from './preparation';
import { prerequisiteTraining } from './training';
import type { TrainingCandidate } from './training';
import { assessStepReadiness } from '../readiness/stepAssessment';
import { combatPlanView } from '../combat/combatPlan';
import { stepFightNames, withAmmunition } from '../combat/fightEstimate';
import { chooseEncounter } from './encounter/strategy';
import { completedQuests } from './encounter/setups';
import type { WorldPoint } from '../player/playerState';
import { stepAtQuestCursor } from '../quests/questCursor';
import { PLANNING_WINDOW_SIZE } from './window';
import { prerequisiteKeepsakes } from './catalogue';
import { nameKey } from '../items/itemKey';

export interface TacticalFrame {
  encounter?: { work: Minutes; reasons: readonly string[]; uncertain: boolean };
  step: Step;
  plan: PrepPlan;
  /** The step's own kit, also while `plan` prepares a training for it. */
  own?: PrepPlan;
  readiness: StepReadiness;
  budget: Budget;
  action: CandidateAction | null;
  /** Acquisition/setup only: training work is owned by the training estimator. */
  preparationMinutes: Minutes | null;
}
export interface TacticalInput {
  snapshot: PlanningSnapshot;
  progress: Progress;
  prices: PriceView;
  /** The action of the plan before this one. */
  lastAction?: CandidateAction;
  /** Current committed action and at most two successors. Never an authored global route slice. */
  window: readonly Step[];
  restriction?: TradeRestriction['state'];
  ironman: boolean | null;
  walk?: (from: WorldPoint | null, to: WorldPoint) => Minutes | null;
  /** The runtime adds the shared training time, so a skill unlock can be weighed against earning now (S61). */
  earn(step: Step, requiredLiquidGp: number, budget: Budget, goalId: string, train?: (skill: string, level: number) => Minutes | null): CandidateAction | null;
  /** Minutes to gather pieces of an item yourself; absent or null keeps that gathering UNKNOWN. */
  gather?: (name: string, count: number, goalId?: string) => Minutes | null;
  /** The part of their separate training times that a fight's skills take when they are trained together; absent means all of it. */
  trainShare?: (targets: readonly { skill: string; level: number }[]) => number;
  /** A shared route/trip estimate, when available. An unresolved setup never defaults to zero minutes. */
  preparationTime?(frame: Omit<TacticalFrame, 'preparationMinutes'>): Minutes | null;
}

/** One current-facts pipeline for quest, training and funding preparation; it never selects the global objective. */
export function createTacticalResolver(input: TacticalInput) {
  const { snapshot } = input;
  const frames = new Map<Step, Map<string, TacticalFrame>>();
  const training = new Map<string, TrainingCandidate | null>();
  function check(step: Step, goalId: string, title: string): CandidateAction {
    return { id: `${goalId}:VERIFY:${step.id}`, goalId, stepId: step.id, kind: 'VERIFY', title, feasibility: 'UNKNOWN',
      prerequisites: [], completionEvidence: [{ source: 'Shared preparation', snapshotRevision: snapshot.scope.snapshotRevision, predicate: title }],
      expectedEffects: [], time: null, gpCost: null, sourceIds: ['readinessEngine', 'prepPlan'], reasons: [title] };
  }
  /** A purchase carries the walk to its shop and a withdrawal the walk to the nearest bank, each with one visit there, so the route clock counts every trip (preparationTime.ts times the whole trip). */
  function timed(action: CandidateAction): CandidateAction {
    const at = snapshot.player.position, { walk } = input;
    if (action.time !== null || !walk || !at.known) return action;
    const stop = action.kind === 'WITHDRAW' ? nearestBank(at.value, walk, bankAccess(snapshot.player))?.bank : action.kind === 'BUY' ? action.destination : undefined, walked = stop && walk(at.value, stop);
    return walked ? { ...action, destination: stop, time: sumMinutes([walked, SERVICE]) } : action;
  }
  function resolve(step: Step, goalId: string, ancestors: ReadonlySet<string> = new Set()): TacticalFrame {
    const cached = frames.get(step)?.get(goalId);
    if (cached) return cached;
    const execution = { ...withAmmunition(stepAtQuestCursor(step, instructionOf(snapshot, step.id)), snapshot.combat?.stats ?? null), requires: [] }; // Global DAG/stage evidence is validated first.
    // A virtual skill step may reuse an ID at another target. Give each candidate its own immutable engine context.
    const suppliedAt = input.window.indexOf(step);
    // questExecutionSteps clones authored quest entries. Replace that one committed phase, or inserting it twice drops
    // the third phase (and its reserved payment). Virtual same-ID training phases still keep their identity semantics.
    const questAt = step.type === 'quest' ? input.window.findIndex(s => s.id === step.id && s.type === 'quest') : -1;
    const replaceAt = suppliedAt >= 0 ? suppliedAt : questAt >= 0 ? questAt : input.window[0]?.id === step.id ? 0 : -1;
    const window = [execution, ...input.window.filter((_, index) => index !== replaceAt)].slice(0, PLANNING_WINDOW_SIZE);
    // Validated stage/DAG evidence chooses the current action. Saved route marks never prove its game prerequisites.
    const progress = { ...input.progress, steps: {} };
    // Unfinished prerequisites come first, so what they give or leave held (Lost City's Dramen staff) is planned as carried;
    // once they are done the real inventory answers.
    const kept = prerequisiteKeepsakes(goalId, id => snapshot.quests[id]?.state === 'COMPLETED');
    const owned = snapshot.player.owned;
    const player = !kept.length || !owned ? snapshot.player : { ...snapshot.player, owned: { ...owned, items: new Map([...owned.items,
      ...kept.map(name => { const key = nameKey(name), have = owned.items.get(key); return [key, { name, noted: 0, ...have, carried: Math.max(1, have?.carried ?? 0) }] as const; })]) } };
    const engine = createReadinessEngine({ steps: window, window, progress, qp: snapshot.questPoints.known ? snapshot.questPoints.value : 0,
      mode: snapshot.scope.mode, state: player, prices: input.prices, questInstruction: instructionOf(snapshot, step.id) });
    const plan = engine.plan(execution, { ahead: 2 }), readiness = engine.readiness(execution);
    const need = buildNeed({ step: execution, prep: plan, prices: input.prices, owned: player.owned, manual: snapshot.player.manual,
      hitpoints: levelOf(snapshot.player, 'hitpoints') });
    const snap = buildSnapshot({ state: player, window, questPoints: snapshot.questPoints.known ? snapshot.questPoints.value : null,
      ironman: input.ironman, position: snapshot.player.position.known ? snapshot.player.position.value : null });
    const budget = buildBudget({ snap, need, prices: input.prices, recs: [], bankValue: null, committedWindow: true });
    const chain = new Set(ancestors);
    const trace = `${goalId}:${step.id}`;
    chain.add(trace);
    let nested: TacticalFrame | null = null;
    const candidateFor = (skill: string, target: number): TrainingCandidate | null => {
      const key = `${skill}:${target}`;
      if (!training.has(key)) training.set(key, prerequisiteTraining({ snapshot, goalId, skill, target, prices: input.prices,
        restriction: input.restriction }));
      const candidate = training.get(key);
      if (!candidate) return null;
      return candidate.action.goalId === goalId ? candidate : { ...candidate, action: { ...candidate.action, goalId,
        id: goalId + candidate.action.id.slice(candidate.action.goalId.length) } };
    };
    const train = (skill: string, target: number): CandidateAction | null => {
      const candidate = candidateFor(skill, target);
      if (!candidate) return null;
      if (!candidate.step) return candidate.action;
      if (chain.size >= 4 || chain.has(`${goalId}:${candidate.step.id}`)) return check(step, goalId, 'Review circular or unsupported training prerequisites');
      const prepared = resolve(candidate.step, goalId, chain);
      nested = prepared;
      return prepared.action ?? { ...candidate.action, feasibility: 'READY' };
    };
    // A quest fight's protection is put on by the encounter strategy after any training (or here, when no strategy is found).
    const fight = execution.type === 'quest' && stepFightNames(execution).length > 0;
    const prepare = (encounter: boolean) => resolvePreparation({ snapshot, goalId, step: execution, plan, readiness, budget, ironman: input.ironman,
      coinsRequired: need.fees.now, encounter,
      reservedPurchases: plan.lines.filter(line => (line.timing === 'NOW' || line.timing === 'SOON') && line.where === 'MISSING')
        .map(line => ({ fee: line.action?.purchase?.fee })),
      minimum: fight ? new Map(plan.lines.filter(line => (execution.itemsRequired ?? []).some(item => item.heals && item.nameEn === line.name)).map(line => [line.key, 0])) : undefined,
      train,
      earn: required => input.earn(step, required, budget, goalId), gather: input.gather,
    });
    let action = prepare(fight);
    // A fight's protection waits for its encounter strategy below: putting a shield on now would undo training kit worn before the fight
    // (The Fremennik Exiles: Equip Mirror shield against Equip Sulphur blades for Sulphur Nagua training, looping).
    if (!action && !fight && safetyBlockers(plan.safety ?? [], plan.lines, fight).length) {
      action = check(step, goalId, 'Verify the mandatory protection for this activity');
    }
    if (!action && !snapshot.questPoints.known && (step.minQp ?? 0) > 0) action = check(step, goalId, 'Read your quest points before starting');
    if (!action) {
      const live = snapshot.combat ?? { stats: null, gear: null };
      const view = combatPlanView(execution, { ...live, owned: snapshot.player.owned });
      const assessment = assessStepReadiness({ step: execution, plan, connected: snapshot.player.connected, owned: snapshot.player.owned, ...live, view, quests: completedQuests(snapshot) });
      // Quest points and prerequisite quests are the planner's order (preparation.ts), not this step's readiness.
      const order = new Set(readiness.requirements.filter(req => req.kind === 'qp' || req.kind === 'quest').map(req => req.label));
      const ready = !assessment.unassessedFights.length && (['READY', 'READY_CAUTIONS'].includes(assessment.verdict.level)
        || (assessment.verdict.level === 'NOT_MET' && plan.blockers.every(blocker => order.has(blocker.label))));
      // A worn kit that cannot fight (a bow without arrows, a quest tool in the weapon slot) leaves the fights unassessed; the encounter
      // strategies plan their own kit, so they still try. Setups need every fight modelled, so unmodelled foes stay a review.
      if (fight) {
        const encounter = chooseEncounter(player === snapshot.player ? input : { ...input, snapshot: { ...snapshot, player } }, execution, goalId, trainingStep => resolve(trainingStep, goalId, chain), candidateFor, budget.reserve);
        if (encounter) {
          const byGoal = frames.get(step) ?? new Map<string, TacticalFrame>();
          const fought = { ...encounter, own: plan, action: encounter.action && timed(encounter.action) };
          byGoal.set(goalId, fought);
          frames.set(step, byGoal);
          return fought;
        }
        if (!assessment.unassessedFights.length) action = prepare(false) ?? check(step, goalId, 'Verify a safe, feasible combat preparation strategy');
      }
      if (!action && fight) action = prepare(false);
      if (!action && assessment.unassessedFights.length) action = check(step, goalId, `Review the combat strategy for ${assessment.unassessedFights.join(', ')}`);
      else if (!action && !ready) action = check(step, goalId, assessment.verdict.headline);
    }
    // A detour carries its own kit, stock and budget, not the parent quest's shopping card.
    if (action) action = timed(action);
    if (action && step.followsMethod && action.stepId === step.id) action = { ...action, trainingStep: step };
    const child = nested as TacticalFrame | null;
    const base = child ? { step: child.step, plan: child.plan, readiness: child.readiness, budget: child.budget, action }
      : { step: execution, plan, readiness, budget, action };
    // Training for the step does not replace its own shopping: The Curse of Arrav was shown an hour too short while Ranged was trained.
    const own = child && input.preparationTime?.({ step: execution, plan, readiness, budget, action: null });
    const frame: TacticalFrame = { ...base, own: plan, preparationMinutes: child ? own && child.preparationMinutes ? sumMinutes([child.preparationMinutes, own]) : child.preparationMinutes
      : action ? input.preparationTime?.(base) ?? null : noTime() };
    const byGoal = frames.get(step) ?? new Map<string, TacticalFrame>();
    byGoal.set(goalId, frame);
    frames.set(step, byGoal);
    return frame;
  }
  return { resolve };
}
