// The planner between plans: it keeps the last plan and the money rankings, and reads only plain facts, so it can run on its own thread.
import type { GameMode, PlayerStats, Progress, Step } from '../../../types';
import type { GearState, QuestInstruction } from '../../../services/runeliteBridge';
import type { AccountFacts, PaceFacts } from '../../economy/funding/evalBase';
import type { TradeRestriction } from '../../market/tradeRestriction';
import type { FoodPick } from '../../combat/foodPlan';
import type { QuestObservation } from '../../player/questObservation';
import type { PlanningIntent } from '../intent';
import type { CommittedDecision, Minutes } from '../contracts';
import { itemById, stepsFor } from '../../../data';
import { withFoodPlan } from '../../combat/foodPlan';
import { evalBase, moneySnapshot } from '../../economy/funding/evalBase';
import { liquidOf } from '../../economy/funding/snapshot';
import { buildPriceView, type ViewInput } from '../../market/quotes';
import { levelOf, type PlayerState, type WorldPoint } from '../../player/playerState';
import { levelForXp } from '../../player/xp';
import { createReadinessEngine } from '../../readiness/readinessEngine';
import { herbRun } from '../../training/cropRuns';
import { fairyRingsUnlocked, travelInputOf } from '../../travel/travelInput';
import { RING_QUESTS } from '../../travel/openNet';
import { questCatalogue } from '../catalogue';
import { noTime } from '../cost';
import { legKey, type Leg } from './legTimes';
import { bestEarnRate, earnAction, earnTarget, gatherTime, herbRunRate, levelledEarnRates, productSaleRate, richerEarn, trainingEarnRate, type EarnRate, type LevelledRate, type SupplyBase } from '../earn';
import { runtimeDecision } from '../runtime';
import { buildPlanningSnapshot, manualMarks } from '../snapshot';
import { decisionStep, planningWindow } from '../window';

export interface PlanFacts {
  state: PlayerState; mode: GameMode; progress: Progress; foodPicks: Record<string, FoodPick>;
  stats: PlayerStats | null; xp: PlayerStats | null; gear: GearState | null; foes: PaceFacts['foes']; observed: PaceFacts['observed'];
  questStates: QuestObservation | null; questInstruction: QuestInstruction | null; activeStepId: string | null;
  questPoints: number | null; totalLevel: number | null; accountType: AccountFacts['accountType'];
  board: ViewInput['board']; mapping: ViewInput['mapping'];
  trade: TradeRestriction['state']; intent: PlanningIntent | null; waits: Readonly<Record<string, number>>;
}
export interface Plan {
  decision: CommittedDecision | null; window: readonly Step[];
  /** Legs nobody has searched yet: the plan is a guess until they are. */
  missed: readonly Leg[];
  /** The new step changes the money rankings, so another plan with the same facts follows. */
  again: boolean;
}

/** How far the player walks before the plan's legs start from the new place (about 10 s of running). */
const START_TILES = 32;
const samePoint = (a: WorldPoint, b: WorldPoint) => a.x === b.x && a.y === b.y && a.plane === b.plane;

/** Keeps a value while everything it is made of stays the same object. */
function kept<T>() {
  let last: { deps: readonly unknown[]; value: T } | null = null;
  return (deps: readonly unknown[], make: () => T): T => {
    if (!last || last.deps.some((dep, i) => dep !== deps[i])) last = { deps, value: make() };
    return last.value;
  };
}

export function createPlanner(minutesOf: (leg: Leg) => Minutes | null | undefined): (facts: PlanFacts) => Plan {
  let previous: CommittedDecision | undefined, window: readonly Step[] = [], start: WorldPoint | null = null, revision = 0;
  const keepSteps = kept<Step[]>(), keepPrices = kept<ReturnType<typeof buildPriceView>>(), keepTeleports = kept<Omit<ReturnType<typeof travelInputOf>, 'from' | 'to'>>(),
    keepSnapshot = kept<ReturnType<typeof buildPlanningSnapshot>>(), keepMoney = kept<ReturnType<typeof money>>();

  /** The Money ranking and the gathering estimates are heavy, so they run only when the plan first asks for them. */
  function money(facts: PlanFacts, steps: Step[], prices: ReturnType<typeof buildPriceView>, step: Step | null, cash: number | null) {
    const { state, progress, mode } = facts;
    let supply: SupplyBase | undefined, unlocks: LevelledRate[] | undefined;
    const base = () => {
      if (supply) return supply;
      const engine = createReadinessEngine({ steps, progress, qp: facts.questPoints ?? 0, mode, state, prices, questInstruction: facts.questInstruction, window: [...window] });
      return supply = evalBase({ ...facts, window }, step, moneySnapshot(facts, engine, step?.id ?? null, state.position.known ? state.position.value : null), prices);
    };
    const known = new Map<string, Minutes | null>(), rates = new Map<string, EarnRate | null>();
    return {
      gather(name: string, count: number, goalId: string | undefined, train: (skill: string, level: number) => Minutes | null) {
        const key = `${name}:${count}:${goalId}`;
        if (!known.has(key)) known.set(key, gatherTime(base(), new Map([[name, count]]), cash, train, goalId));
        return known.get(key) ?? null;
      },
      // The best rate for a shortfall, with the coins held or (`coins`) with the start money a better method needs.
      rateFor(short: number, coins?: number) {
        const key = `${earnTarget(short)}|${coins ?? ''}`;
        const at = coins === undefined ? state : { ...state, coins: { bag: { known: true as const, value: coins, source: 'game' as const }, bank: { known: true as const, value: 0, source: 'game' as const } } };
        if (!rates.has(key)) rates.set(key, richerEarn(bestEarnRate(base(), coins ?? cash, earnTarget(short)), trainingEarnRate(at, { prices, restriction: facts.trade })));
        return rates.get(key)!;
      },
      levelled: () => (unlocks ??= levelledEarnRates(base(), cash)),
    };
  }

  let staged: string | undefined;
  return facts => {
    // The plan before the plugin read where the started quests stopped was half blind, so its goal does not hold the next one.
    const read = facts.questStates?.values && facts.questStates.sessionId;
    if (read && read !== staged) { staged = read; previous = undefined; }
    const { state, mode, progress, gear, stats, xp, questStates, questInstruction } = facts;
    const steps = keepSteps([mode, facts.foodPicks], () => stepsFor(mode).map(step => withFoodPlan(step, facts.foodPicks[step.id])));
    const prices = keepPrices([facts.board, facts.mapping], () => buildPriceView({ board: facts.board, mapping: facts.mapping, baked: new Map(), now: Date.now() }));
    // The snapshot changes only with the facts, so a plan redone for its walking times keeps its revision.
    const snapshot = keepSnapshot([state, questStates, xp, facts.questPoints, questInstruction, gear, steps, progress.tasksDone, progress.steps], () => buildPlanningSnapshot({
      scope: { characterId: state.player ?? 'offline', mode: state.mode, gameSessionId: questStates?.sessionId ?? (state.connected ? 'live' : 'offline'), snapshotRevision: ++revision },
      player: state, catalogue: questCatalogue, observation: questStates, xp, questPoints: facts.questPoints, instruction: questInstruction, gear, steps,
      manual: manualMarks(questCatalogue, progress.tasksDone), stepsDone: progress.steps,
    }));
    // The teleports this character can cast now; the from/to of the shared travel input are filled per leg by the planner.
    const rings = fairyRingsUnlocked(progress) || RING_QUESTS.some((q) => ['IN_PROGRESS', 'COMPLETED'].includes(snapshot?.quests[q]?.state ?? ''));
    const teleports = keepTeleports([progress.levels, stats, gear, state.owned, state.mode, state.quests, rings], () => {
      const here = { x: 0, y: 0, plane: 0 }, { from: _from, to: _to, ...rest } = travelInputOf({ from: here, to: here, levels: progress.levels, stats, gear, owned: state.owned, mode: state.mode, questsDone: state.quests.known ? state.quests.value : null, fairyRings: rings });
      return rest;
    });
    // shortcut: the funding rate is ranked at the previous Decision's step (else the step the game shows; none before either, never
    // the old guide's first open step) because the method barely depends on the step; replace when Money ranks per objective.
    const rateStep = () => decisionStep(previous ?? null, steps) ?? steps.find(step => step.id === facts.activeStepId) ?? null;
    const cash = liquidOf(state).amount;
    // Redone only on a material change: the step, a level, the mode, the trade limit, new prices, a thousand coins, the bank, a quest or the worn gear.
    const material = () => [rateStep()?.id, Object.entries(xp ?? {}).map(([skill, value]) => `${skill}${levelForXp(value ?? 0)}`).join() + JSON.stringify(progress.levels), state.mode, facts.trade, prices,
      cash === null ? null : Math.round(cash / 1000), state.owned?.bankSeen, state.position.known, state.quests.known ? state.quests.value.length : null, JSON.stringify(state.equipment)];
    const before = material();
    const { gather, rateFor, levelled } = keepMoney(before, () => money(facts, steps, prices, rateStep(), cash));
    if (!snapshot) return { decision: null, window: window = [], missed: [], again: false };

    // A few steps keep the start of the legs: a new tile every 2 s would be a new search each time.
    const here = snapshot.player.position.known ? snapshot.player.position.value : null;
    if (!here || !start || here.plane !== start.plane || Math.max(Math.abs(here.x - start.x), Math.abs(here.y - start.y)) > START_TILES) start = here;
    // Every leg nobody has searched yet is recorded, so the next pass can ask for exactly those.
    const missed = new Map<string, Leg>();
    const walk = (from: WorldPoint | null, to: WorldPoint) => {
      if (!from) return null;
      const leg = { from: here && samePoint(from, here) ? start! : from, to };
      if (samePoint(leg.from, to)) return noTime();
      const minutes = minutesOf(leg);
      if (minutes === undefined) missed.set(legKey(leg), leg);
      return minutes ?? null;
    };
    // A herb run pays when the herbs of the last one (the Herb run card's Planted) have grown and the coins buy its seeds.
    const herbs = snapshot.scope.mode === 'members' ? herbRun(levelOf(snapshot.player, 'farming') ?? 1, new Set(Object.entries(snapshot.quests).flatMap(([id, q]) => (q.state === 'COMPLETED' ? [id] : []))), prices) : null;
    const ripe = herbs && !(Date.parse(progress.runReadyAt?.herb ?? '') > Date.now()) ? herbs : null;
    const decision = runtimeDecision({
      snapshot, intent: facts.intent, previous, progress, prices, steps, waits: facts.waits,
      detail: id => itemById.get(id), ironman: facts.accountType === 'ironman', restriction: facts.trade, walk, teleports, gather,
      earn: (step, gp, budget, goalId, train) => budget.liquid.amount === null || !budget.liquid.complete ? null
        : earnAction(snapshot, step, goalId, Math.max(0, gp - budget.liquid.amount),
          richerEarn(richerEarn(rateFor(Math.max(0, gp - budget.liquid.amount)), productSaleRate(snapshot.player, step, Math.max(0, gp - budget.liquid.amount), { prices, restriction: facts.trade })),
            herbRunRate(ripe, Math.max(0, gp - budget.liquid.amount), budget.liquid.amount)), train ? { levelled: levelled(), train } : undefined, coins => rateFor(Math.max(0, gp - budget.liquid.amount!), coins)),
    });
    const current = decisionStep(decision, steps);
    // A plan still waiting for walking times is a guess: it must not become the objective the next one keeps.
    if (missed.size) return { decision, window, missed: [...missed.values()], again: false };
    if (decision) previous = decision;
    window = decision && current ? planningWindow({ snapshot, decision, current, catalogue: questCatalogue, steps }) : [];
    return { decision, window, missed: [], again: material().some((value, i) => value !== before[i]) };
  };
}
