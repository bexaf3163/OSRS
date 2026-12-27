// The planner's earn adapter: a coin shortfall becomes one EARN action timed by the character's best dependable earning
// method (the Money section's own ranking). The local funding machine still runs the method; this only prices the wait.
import type { Step } from '../../types';
import { evaluate, type EvalContext, type Range3 } from '../economy/funding/evaluate';
import { METHODS, SUPPLY_METHODS } from '../economy/funding/methods';
import type { FundingMethod } from '../economy/funding/types';
import type { Minutes } from './contracts';
import { noTime, sumMinutes } from './cost';
import { questPrerequisites } from './catalogue';
import { nameKey } from '../items/itemKey';
import { rankMethods } from '../economy/funding/rank';
import { BROWSE_TARGET } from '../economy/funding/browse';
import type { CandidateAction, CommittedDecision, PlanningSnapshot } from './contracts';
import { liquidOf } from '../economy/funding/snapshot';
import { trainingEarners } from '../training/trackedTraining';
import type { PlayerState } from '../player/playerState';
import type { Market } from '../training/methodRates';
import { heldProducts } from '../training/processingRates';
import { trainingMethodIdOf } from '../training/methodStep';
import type { HerbRun } from '../training/cropRuns';

export interface EarnRate { methodId: string; title: string; netPerHour: Range3; /** Where the figure comes from when not the Money ranking. */ source?: string }

/** A better earning method one skill's levels away, judged as if the level were reached (S61). */
export interface LevelledRate extends EarnRate { skill: string; level: number }

/** Training time to a level, from the shared training cost the quest planner uses. */
export interface TrainFirst { levelled: readonly LevelledRate[]; train: (skill: string, level: number) => Minutes | null }

/** The best rate with these coins in hand: a better method often needs a first batch of materials. */
export type RateAt = (cash: number) => EarnRate | null;
const SEEDS = [1_000, 2_000, 5_000, 10_000, 20_000, 50_000, 100_000];
/** Shorter earning is not worth a second method. */
const SEED_WORTH_MINUTES = 10;

/** Earns the start money of a better method first when both parts together are faster than the method open now for the whole sum. */
function seedThenEarn(snapshot: PlanningSnapshot, requiredGp: number, now: CandidateAction | null, rate: EarnRate | null, rateAt?: RateAt): CandidateAction | null {
  const cash = liquidOf(snapshot.player).amount;
  if (!now?.time || !rateAt || cash === null || now.time.typical < SEED_WORTH_MINUTES) return now;
  const best = SEEDS.filter((seed) => seed > cash && seed < cash + requiredGp).flatMap((seed) => {
    const next = rateAt(seed), time = sumMinutes([earnTime(seed - cash, rate), earnTime(cash + requiredGp - seed, next)]);
    return next && next.methodId !== rate?.methodId && time ? [{ seed, next, time }] : [];
  }).sort((a, b) => a.time.typical - b.time.typical)[0];
  if (!best || best.time.typical >= now.time.typical) return now;
  return { ...now, title: `${now.title} up to ${best.seed.toLocaleString('en-US')} gp, then ${best.next.title}`, time: best.time, reasons: [...now.reasons, `Once you have ${best.seed.toLocaleString('en-US')} gp, switch to a faster method: ${best.next.title}`] };
}

/** Coins for a shortfall: earn now with the best open method, or train a skill first when the method it unlocks gets the
 * coins sooner in total wall-clock time (S61). */
export function earnAction(snapshot: PlanningSnapshot, step: Step, goalId: string, requiredGp: number, rate: EarnRate | null, first?: TrainFirst, rateAt?: RateAt): CandidateAction | null {
  const now = seedThenEarn(snapshot, requiredGp, earnNow(snapshot, step, goalId, requiredGp, rate), rate, rateAt);
  const trained = first ? trainThenEarn(snapshot, step, goalId, requiredGp, first) : null;
  return trained && (!now?.time || trained.time!.typical < now.time.typical) ? trained : now;
}

function trainThenEarn(snapshot: PlanningSnapshot, step: Step, goalId: string, requiredGp: number, { levelled, train }: TrainFirst): CandidateAction | null {
  const best = levelled.flatMap(alt => {
    const training = train(alt.skill, alt.level), time = sumMinutes([training, earnNow(snapshot, step, goalId, requiredGp, alt)?.time ?? null]);
    return training && time ? [{ alt, training, time }] : [];
  }).sort((a, b) => a.time.typical - b.time.typical || (a.alt.methodId < b.alt.methodId ? -1 : 1))[0];
  if (!best) return null;
  const { alt, training, time } = best, gp = Math.ceil(requiredGp);
  return {
    id: `${goalId}:TRAIN-TO-EARN:${step.id}:${alt.methodId}`, goalId, kind: 'TRAIN', title: `Train ${alt.skill} to ${alt.level}, then earn ${gp.toLocaleString('en-US')} gp: ${alt.title}`, stepId: step.id,
    feasibility: 'READY', prerequisites: [],
    completionEvidence: [{ source: 'Observed skill level', snapshotRevision: snapshot.scope.snapshotRevision, predicate: `${alt.skill} ${alt.level} reached` }],
    expectedEffects: [], gpCost: null, sourceIds: [`funding:${alt.methodId}`, 'trainingRouter'], time,
    reasons: [`Short of ${gp.toLocaleString('en-US')} gp for ${step.title}`, `Training ${alt.skill} to ${alt.level} first (about ${Math.round(training.typical)} min) unlocks ${alt.title}, which gets the coins sooner than any method open now`],
  };
}

function earnNow(snapshot: PlanningSnapshot, step: Step, goalId: string, requiredGp: number, rate: EarnRate | null): CandidateAction | null {
  const time = earnTime(requiredGp, rate);
  if (!rate || !time) return null;
  const gp = Math.ceil(requiredGp);
  const liquid = liquidOf(snapshot.player);
  const predicate = liquid.complete && liquid.amount !== null ? `you have ${Math.ceil(liquid.amount + gp).toLocaleString('en-US')} gp`
    : `you have earned ${gp.toLocaleString('en-US')} gp more`;
  return {
    id: `${goalId}:EARN:${step.id}:${rate.methodId}`, goalId, kind: 'EARN', title: `Earn ${gp.toLocaleString('en-US')} gp: ${rate.title}`, stepId: step.id,
    feasibility: 'READY', prerequisites: [],
    completionEvidence: [{ source: 'Observed liquid GP', snapshotRevision: snapshot.scope.snapshotRevision, predicate }],
    expectedEffects: [], gpCost: null, sourceIds: [rate.source ?? `funding:${rate.methodId}`],
    time, ...(liquid.complete && liquid.amount !== null ? { earning: { seen: Math.ceil(liquid.amount), to: Math.ceil(liquid.amount + gp) } } : {}),
    reasons: [`Short of ${gp.toLocaleString('en-US')} gp for ${step.title}`, 'Earning time from the best dependable method for this character'],
  };
}

/** The walk to the spot is the same for 16 gp and for 3,000: a trip lasts at least this long, and the next purchases use the rest.
 * Near the end little is left to buy, so it stays under a share of the time to go. */
const TRIP_MINUTES = 10, TRIP_SHARE = 0.05;

/** The chosen action with an earning trip worth its walk. One under way goes on until its sum, unless the player spent from it. */
export function fullEarningTrip(decision: CommittedDecision, previous?: CommittedDecision | null, coins?: number | null): CandidateAction {
  const own = decision.activeAction, before = previous?.activeAction;
  if (before?.earning && coins != null && previous!.objectiveId === decision.objectiveId && coins >= before.earning.seen && coins < before.earning.to) {
    return { ...before, earning: { ...before.earning, seen: coins } };
  }
  const { earning, time } = own, left = decision.estimatedRemaining;
  const share = time ? Math.min(TRIP_MINUTES, left ? left.typical * TRIP_SHARE : TRIP_MINUTES) / time.typical : 0;
  if (!earning || !time || share <= 1 || own.id.endsWith(':herb-run')) return own;
  const gp = Math.ceil((earning.to - earning.seen) * share / 100) * 100, to = earning.seen + gp, scale = gp / (earning.to - earning.seen);
  return { ...own, earning: { ...earning, to }, title: own.title.replace(/^Earn [\d,]+ gp/, `Earn ${gp.toLocaleString('en-US')} gp`),
    time: { ...time, fast: time.fast * scale, typical: time.typical * scale, slow: time.slow * scale },
    completionEvidence: own.completionEvidence.map((proof) => ({ ...proof, predicate: `you have ${to.toLocaleString('en-US')} gp` })),
    reasons: [...own.reasons, 'One trip also pays for the next purchases'] };
}

/** Minutes to earn the coins at the rate, or null when either is unknown. */
function earnTime(requiredGp: number, rate: EarnRate | null): Minutes | null {
  if (!rate || !Number.isFinite(requiredGp) || requiredGp <= 0) return null;
  const rates = [rate.netPerHour.fast, rate.netPerHour.typical, rate.netPerHour.slow];
  if (rates.some(perHour => !Number.isFinite(perHour) || perHour <= 0)) return null;
  const minutes = (perHour: number) => requiredGp / perHour * 60;
  return { fast: minutes(Math.max(...rates)), typical: minutes(rate.netPerHour.typical), slow: minutes(Math.min(...rates)), source: `${rate.title}: net coins an hour from the Money ranking` };
}

/** The sum methods are compared for: start-up time decides a small one, the steady pace a large one. */
export const earnTarget = (requiredGp: number) => (requiredGp > 100_000 ? 300_000 : BROWSE_TARGET);

/** The character's best dependable earning method, ranked as the Money section ranks it (rankMethods over the earn mode). */
export function bestEarnRate(base: Omit<EvalContext, 'cash' | 'mode' | 'target' | 'needItems'>, cash: number | null, target = BROWSE_TARGET): EarnRate | null {
  const best = rankMethods(METHODS.map(m => evaluate(m, { ...base, cash, mode: 'earn', target })), {}).best;
  return best?.netPerHour ? { methodId: best.method.id, title: best.method.title, netPerHour: best.netPerHour } : null;
}

/** The richest training method that pays (the Money page's "Earn while you train") whose first batch the coins cover.
 * Its coins follow its pace, so the slow and fast ends scale with its XP range. */
export function trainingEarnRate(observed: PlayerState, market: Market): EarnRate | null {
  const top = trainingEarners(observed, market)[0];
  if (!top) return null;
  const [low, high] = top.method.xph ?? [0, 0], mid = (low + high) / 2;
  const at = (xp: number) => mid > 0 ? top.net * xp / mid : top.net;
  return { methodId: top.method.id, title: top.method.name, netPerHour: { fast: at(high), typical: top.net, slow: at(low) }, source: 'trainingRouter' };
}

/** The earner with more typical net coins an hour. */
export const richerEarn = (a: EarnRate | null, b: EarnRate | null) => !a || (b && b.netPerHour.typical > a.netPerHour.typical) ? b : a;

// Gathering quest items yourself, timed by the Money engine's supply mode (the same evaluator, walk and combat model as the
// Money section's "Gather it yourself"). Each item takes the fastest eligible method that yields it; an item no method
// yields keeps the whole gathering UNKNOWN for the planner.
export type SupplyBase = Omit<EvalContext, 'cash' | 'mode' | 'target' | 'needItems'>;

function gatherOne(base: SupplyBase, name: string, count: number, cash: number | null, methods: readonly FundingMethod[], train?: TrainFirst['train']): Minutes | null {
  const ctx: EvalContext = { ...base, cash, mode: 'supply', target: 0, needItems: new Map([[name, count]]) };
  const best = methods.filter(m => m.outputs.some(out => out.item.name === name)).flatMap(m => {
    const here = funded(m, ctx);
    // A gather blocked only by one skill's level counts the training to it first, as earning does (S61).
    const up = here.eligible || !train ? null : levelled(m, ctx, true), e = up?.raised ?? here;
    if (!e.eligible || !e.minutes) return [];
    // A gather short of coins to start earns them first at the best dependable rate.
    const missing = cash === null ? 0 : e.upfront.minimum - cash;
    const minutes = sumMinutes([up ? train!(up.skill, up.level) : noTime(), missing > 0 ? earnTime(missing, bestEarnRate(base, cash)) : noTime(), { ...e.minutes, source: m.title }]);
    const first = [...(up ? [`${up.skill} ${up.level}`] : []), ...(missing > 0 ? [`earning ${Math.ceil(missing)} gp`] : [])].join(' and ');
    return minutes ? [{ id: m.id, title: first ? `${m.title} after ${first}` : m.title, minutes }] : [];
  }).sort((a, b) => a.minutes.slow - b.minutes.slow || (a.id < b.id ? -1 : 1))[0];
  return best ? { ...best.minutes, spot: best.id, source: `${best.title} for ${name} (Money engine, supply mode)` } : null;
}

/** Items of one spot come from the same kills or catches (the 3 tattered pages of the red dragons): only the longest of them counts. */
export function perSpot(times: readonly Minutes[]): Minutes[] {
  const longest = new Map<string | Minutes, Minutes>();
  for (const time of times) {
    const key = time.spot ?? time, before = longest.get(key);
    if (!before || time.typical > before.typical) longest.set(key, time);
  }
  return [...longest.values()];
}

export function gatherTime(facts: SupplyBase, items: ReadonlyMap<string, number>, cash: number | null, train?: TrainFirst['train'], goalId = '', methods: readonly FundingMethod[] = SUPPLY_METHODS): Minutes | null {
  // The goal's own prerequisites are done by then: without Enter the Abyss the pouch of Devious Minds left every total unknown.
  const before = questPrerequisites(goalId);
  const base = { ...facts, snap: { ...facts.snap, quest: (name: string) => (before.has(nameKey(name)) ? 'DONE' as const : facts.snap.quest(name)) } };
  const each = [...items].map(([name, count]) => gatherOne(base, name, count, cash, methods, train));
  return each.length === 1 ? each[0] : each.length ? sumMinutes(each.every(one => one !== null) ? perSpot(each) : each) : null;
}

/** Methods blocked only by levels in one skill, each re-judged as if that level were reached. */
export function levelledEarnRates(base: SupplyBase, cash: number | null): LevelledRate[] {
  const ctx = { ...base, cash, mode: 'earn' as const, target: BROWSE_TARGET };
  return METHODS.flatMap(m => {
    const up = levelled(m, ctx), net = up?.raised.netPerHour;
    return up && net && net.slow > 0 ? [{ methodId: m.id, title: m.title, netPerHour: net, skill: up.skill, level: up.level }] : [];
  });
}

/** The method judged with the coins it starts with, when only they are missing. */
function funded(m: FundingMethod, ctx: EvalContext) {
  const e = evaluate(m, ctx);
  return e.eligible || ctx.cash === null || e.blockers.some(b => b.kind !== 'capital') ? e : evaluate(m, { ...ctx, cash: e.upfront.minimum });
}

/** The method re-judged at the level of the one skill whose levels alone block it, or null; with `coins`, missing start money does not count. */
function levelled(m: FundingMethod, ctx: EvalContext, coins = false) {
  const e = evaluate(m, ctx), levels = e.blockers.filter(b => !coins || b.kind !== 'capital').map(b => b.levels);
  if (e.eligible || !levels.length || levels.some(l => !l) || new Set(levels.map(l => l!.skill)).size !== 1) return null;
  const skill = levels[0]!.skill, current = ctx.snap.level(skill);
  if (current === undefined) return null;
  const level = current + Math.max(...levels.map(l => l!.missing));
  const raised = (coins ? funded : evaluate)(m, { ...ctx, snap: { ...ctx.snap, level: (s: string) => (s === skill ? level : ctx.snap.level(s)) } });
  return raised.eligible ? { skill, level, raised } : null;
}

/** Minutes for a sale at the exchange. shortcut: fixed, replace with the walk to the Grand Exchange once the earn step has a place. */
const SALE_MINUTES = 5;

/**
 * A training step short of coins first sells what its own processing loop made (the 220 diamond necklaces in the bank) when
 * that covers the shortfall: a trip to the exchange, not hours of another method.
 */
export function productSaleRate(player: PlayerState, step: Step, requiredGp: number, market: Market): EarnRate | null {
  const methodId = trainingMethodIdOf(step);
  const held = methodId ? heldProducts(methodId, player, market.prices, market.restriction) : [];
  const value = held.reduce((sum, p) => sum + p.value, 0);
  if (!held.length || value < requiredGp) return null;
  const perHour = value * 60 / SALE_MINUTES;
  return { methodId: `sell:${methodId}`, title: `Sell ${held.map((p) => `${p.count} ${p.name}`).join(', ')}`, netPerHour: { fast: perHour, typical: perHour, slow: perHour }, source: 'heldProducts' };
}

/** A ready herb run (OSRS Wiki Farming runs) pays a shortfall its net covers when the cash at hand buys its seeds and compost.
 * The run takes its own minutes whatever the shortfall, so its rate is the shortfall over the run, and the growing costs nothing. */
export function herbRunRate(run: HerbRun | null, requiredGp: number, cash: number | null): EarnRate | null {
  if (!run || cash === null || requiredGp <= 0 || run.net < requiredGp || cash < run.cost) return null;
  const perHour = (minutes: number) => requiredGp * 60 / minutes;
  return { methodId: 'herb-run', title: `Herb run (${run.herb.product})`, source: 'cropRuns',
    netPerHour: { fast: perHour(run.minutes.fast), typical: perHour(run.minutes.typical), slow: perHour(run.minutes.slow) } };
}
