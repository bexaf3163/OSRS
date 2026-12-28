// A followed skill is an ordinary training step: selection, preparation and funding use the existing engines.
import type { GameMode, Step } from '../../types';
import type { PlayerState } from '../player/playerState';
import { coinsOf, levelOf } from '../player/playerState';
import { SKILL_NAMES, type SkillName } from './skillTrack';
import type { TrackedSkill } from './skillTrack';
import { freeOnlyOf, trackedTrainingContext } from './skillTrack';
import { f2pAdviceFor, f2pPhaseOf, F2P_ORDER } from './f2pSkillAdvice';
import { adviseTraining, methodsFor, personalize, priceKeyOf, trainingItemScope, trainingMethods, viewMethod, type TimeEstimate, type TrainingAdvice, type TrainingMethod } from './trainingRouter';
import { pickTraining } from './methodPick';
import { atExchange } from './toolUpgrade';
import { netCoinsPerHour, practicalRate } from './trainingGoal';
import { withJob } from './job';
import { withTrainingMethod } from './methodStep';
import { slayerTitle, withSlayerTask } from './slayerTask';
import { scopedMemo, scopedRateKeyOf, type Market } from './methodRates';
import { needsRate } from '../combat/combatRates';
import { requirementCost } from '../market/needPrice';
import { ABSORB_SHARE, absorbs } from '../market/quotes';
import { itemRequirement } from '../player/requirements';

export interface TrackedTraining { step: Step; target: number; complete: boolean; advice?: TrainingAdvice | null; /** The Slayer task the step stands for. */ task?: string }

// Every observation asks again for each quest's skill requirements; a chopped log or another quest's item changes nothing here.
// Whole advice is large, so at most 2,000 are kept.
const tracks = new Map<string, { out: TrackedTraining | null; state?: PlayerState }>();
export function trackedTraining(tracked: TrackedSkill | null, observed: PlayerState, mode: GameMode,
  market: Market = {}, xp?: Readonly<Record<string, number>>): TrackedTraining | null {
  if (!tracked || !methodsFor(tracked.skill).length) return null;
  const key = [JSON.stringify(tracked), scopedRateKeyOf(observed, trainingItemScope(tracked.skill)), observed.connected ? 1 : 0, mode,
    priceKeyOf(market.prices), market.restriction ?? '-', xp ? JSON.stringify(xp) : '-', atExchange(observed)].join('|');
  const out = scopedMemo(tracks, key, observed, `${tracked.skill} followed`, () => trackedTrainingFresh(tracked, observed, mode, market, xp), 2_000);
  // Outside the memo: what the game assigns changes no rate.
  if (out && observed.slayer && out.advice?.best?.method.id.startsWith('sl-')) return { ...out, step: withSlayerTask(out.step, observed.slayer, observed, market), task: slayerTitle(observed.slayer) };
  const step = out && withJob(out.step, observed.read);
  return !out || step === out.step ? out : { ...out, step: step! };
}
function trackedTrainingFresh(tracked: TrackedSkill, observed: PlayerState, mode: GameMode,
  market: Market, xp?: Readonly<Record<string, number>>): TrackedTraining | null {
  if (!tracked || !methodsFor(tracked.skill).length) return null;
  const context = trackedTrainingContext(tracked, tracked.skill, observed, mode);
  const state = context.state, free = context.mode === 'f2p';
  const target = tracked.target ?? (free ? f2pAdviceFor(tracked.skill)?.target : 99);
  // A passive/prefer-members marker is not an instruction to grind to 99.
  if (target == null || !Number.isInteger(target) || target < 2 || target > 99) return null;
  const skill = tracked.skill, name = skill[0].toUpperCase() + skill.slice(1);
  const facts = ['attack', 'strength', 'defence'].includes(skill) ? ['attack', 'strength', 'defence', 'hitpoints']
    : ['ranged', 'magic'].includes(skill) ? [skill, 'defence', 'hitpoints'] : [skill];
  const id = `S0-${String(SKILL_NAMES.indexOf(skill) + 1).padStart(2, '0')}`;
  const base: Step = {
    id, stage: 0, type: 'skill', title: `${name} to ${target}`, requires: [], followsMethod: skill,
    doneWhen: `${name} reaches ${target}.`, bondBranch: free,
    requirements: facts.map(skill => ({ type: 'skill', skill, min: 1 })),
    how: `Check your ${skill} level before choosing a training stage.`,
    inGame: { completionTrigger: { type: 'SKILL_LEVEL', levels: [{ skill, level: target }] } },
  };
  const { pick, advice } = pickTraining(base, state, context.mode, market, xp);
  const step = withTrainingMethod(base, pick);
  if (typeof pick === 'object' && step.inGame) step.inGame = { ...step.inGame, goal: `${pick.name ?? name}: train ${skill} to ${pick.untilLevel ?? target}` };
  const method = typeof pick === 'object' ? methodsFor(skill).find(method => method.id === pick.methodId) : null;
  const combat = method && needsRate(method);
  if (combat && typeof pick === 'object' && !pick.modelled) {
    const warning = 'Combat preparation is not checked for this setup. Read your stats and equipment in RuneLite; unsupported gear or mechanics need manual review.';
    step.stockItems = undefined;
    step.goalItemsRequired = undefined;
    step.warning = warning;
    step.mapLocation = undefined;
    step.resourceSpots = [];
    step.how = warning;
    step.quickSteps = [warning];
    step.inGame = { ...step.inGame, goal: 'Check combat preparation before training', worldPoint: undefined, groundTiles: [], pathWaypoints: undefined, npcNames: [], npcIds: [], objectNames: [], objectIds: [] };
  }
  return { step, target, complete: (levelOf(state, skill) ?? -1) >= target, advice };
}

export interface SkillCheckpoint {
  skill: SkillName; level: number; target: number; priority: 'good' | 'optional'; phase: number; method: string | null; time: TimeEstimate | null;
  /** Why no method trains it yet (the engine's reason, such as a quest to do first) when method is null. */
  opens?: string;
  /** Coins the plan earns (+) or spends (-) on the way, [worst, best]; null or missing when a leg's price is unknown. */
  coins?: [number, number] | null;
}

/** The coin balance after each checkpoint, done in list order from `start`, by each plan's worst case; a row with unknown coins adds nothing. */
export function cashFlow(rows: readonly SkillCheckpoint[], start: number): number[] {
  let balance = start;
  return rows.map((r) => (balance += r.coins?.[0] ?? 0));
}

/**
 * What to train once the F2P quests are done: the unfinished F2P checkpoints in the owner's phase order (F2P_PHASES),
 * one skill at a time, each with the training engine's own forecast for this character. A list to choose from, not a forced grind (S105).
 */
export function f2pCheckpoints(observed: PlayerState, market: Market = {}, xp: Readonly<Record<string, number>> = {}): SkillCheckpoint[] {
  return F2P_ORDER.flatMap((skill): SkillCheckpoint[] => {
    const advice = f2pAdviceFor(skill), level = levelOf(observed, skill);
    if (!advice?.target || (advice.priority !== 'good' && advice.priority !== 'optional') || level === undefined || level >= advice.target) return [];
    const plan = adviseTraining({ skill, target: advice.target, state: observed, mode: 'f2p', ...market, xp: xp[skill] });
    return [{ skill, level, target: advice.target, priority: advice.priority, phase: f2pPhaseOf(skill), method: plan.best?.method.name ?? null, time: plan.time, coins: plan.coins ?? null }];
  });
}

/** A followed goal that is reached hands over by itself. While the route still has open steps it goes back to the
 *  route (null); after it, a free-only goal goes on to the next unfinished F2P checkpoint (the list's own order). */
/**
 * Members (owner, 2026-11-23: earn, then spend): the skill levels the open quests still need, each with the training engine's own
 * forecast, the plans that earn coins first so the ones that spend are paid from them; a plan with unknown coins counts as spending.
 */
export function membersCheckpoints(observed: PlayerState, needs: ReadonlyMap<string, number>, market: Market = {}, xp: Readonly<Record<string, number>> = {}): SkillCheckpoint[] {
  const rows = [...needs].flatMap(([skill, target]): SkillCheckpoint[] => {
    const level = levelOf(observed, skill);
    if (level === undefined || level >= target || !methodsFor(skill).length) return [];
    const plan = adviseTraining({ skill, target, state: observed, mode: 'members', ...market, xp: xp[skill] });
    return [{ skill: skill as SkillName, level, target, priority: 'good', phase: 0, method: plan.best?.method.name ?? null, ...(plan.best ? {} : { opens: plan.reason }), time: plan.time, coins: plan.coins ?? null }];
  });
  const earns = (r: SkillCheckpoint) => (r.coins?.[0] ?? -1) >= 0;
  return [...rows.filter(earns), ...rows.filter((r) => !earns(r))];
}

/** After the last quest of the mode: the F2P checkpoints, or each Members skill to its next ten levels, then to 99. */
export function checkpointsAfterQuests(observed: PlayerState, market: Market = {}, xp: Readonly<Record<string, number>> = {}): SkillCheckpoint[] {
  if (observed.mode === 'f2p') return f2pCheckpoints(observed, market, xp);
  const next = (level: number) => Math.min(99, (Math.floor(level / 10) + 1) * 10);
  return membersCheckpoints(observed, new Map(SKILL_NAMES.map((skill) => [skill, next(levelOf(observed, skill) ?? 0)])), market, xp);
}

interface TrainingEarner { skill: SkillName; method: TrainingMethod; net: number; /** The exchange buys only part of an hour's output. */ thin: boolean }

/**
 * Training methods that earn coins for this character now, most coins an hour first (owner, 2026-11-24: the Money page lists them beside the
 * money guides, because crafting or enchanting can out-earn the guides at the same levels). One row per method, under its first open skill.
 */
export function trainingEarners(observed: PlayerState, market: Market = {}): TrainingEarner[] {
  const rows = new Map<string, TrainingEarner>();
  const cash = coinsOf(observed).total;
  for (const skill of SKILL_NAMES) {
    const level = levelOf(observed, skill);
    if (level === undefined || rows.size > 200) continue;
    for (const m of personalize(trainingMethods, skill, observed, market.prices, market.restriction)) {
      const full = m.coinsUnknown ? null : m.refillNetPerHour ?? m.marketNetPerHour ?? netCoinsPerHour(m);
      // A thin market takes only a share of an hour's output, as on the Money page (evaluate.ts): the rest of the hour earns nothing.
      const price = m.lootName && m.lootPerHour ? market.prices?.sell(m.lootName) : null;
      const sale = price && absorbs(price, m.lootPerHour! / price.price);
      const thin = sale?.plausible === false, net = full !== null && thin ? full * ABSORB_SHARE / sale.share! : full;
      if (rows.has(m.id) || !m.skills.includes(skill) || m.kind !== 'method' || m.from > level || (m.members && observed.mode !== 'members') || net === null || net <= 0) continue;
      if (viewMethod(m, observed, market.prices).status === 'LOCKED') continue;
      // Known coins must buy the first batch; stock the plugin does not report counts as none.
      const kit = requirementCost((m.needs ?? []).flatMap((n) => n.type === 'item' ? [itemRequirement(n)] : []), observed, market.prices, true);
      if (cash !== null && kit !== null && kit > cash) continue;
      rows.set(m.id, { skill, method: m, net, thin: !!thin });
    }
  }
  return [...rows.values()].sort((a, b) => b.net - a.net);
}

/** The earners without those that bring fewer coins and less XP than another way in their skill: 4 levels of Motherlode Mine filled half the list. */
export const worthwhileEarners = (sorted: readonly TrainingEarner[]): TrainingEarner[] => sorted.filter((row, i) =>
  !sorted.slice(0, i).some((other) => other.skill === row.skill && (practicalRate(other.method) ?? 0) >= (practicalRate(row.method) ?? 0)));

export function nextAfterReached(tracked: TrackedSkill, rows: readonly SkillCheckpoint[], routeOpen: boolean): TrackedSkill | null {
  const next = !routeOpen && freeOnlyOf(tracked) ? rows.find((row) => row.skill !== tracked.skill) : undefined;
  return next ? { skill: next.skill, mode: 'fast', freeOnly: true, target: next.target } : null;
}
