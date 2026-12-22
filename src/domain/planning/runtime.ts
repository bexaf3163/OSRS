// The runtime composition of the one planner: real adapters over the existing engines (tactical preparation, quest resource
// forecasts, the shared training cost) feed planIntent. Nothing here estimates on its own; what no engine models stays null,
// which the planner keeps UNKNOWN rather than zero.
import type { Step, WikiItemDetail } from '../../types';
import { combatAuditJson } from '../../data';
import type { PriceView } from '../market/quotes';
import type { TradeRestriction } from '../market/tradeRestriction';
import type { Progress } from '../../types';
import type { CommittedDecision, PlanningSnapshot, Projection } from './contracts';
import type { PlanningIntent } from './intent';
import { planIntent } from './planner';
import { questCatalogue, questSkillTargets, remainingQuestSteps, setAsideQuests, type QuestFact } from './catalogue';
import { branchXp, leftToPrepare } from './encounter/branchTraining';
import { xpForLevel } from '../player/xp';
import { createTacticalResolver, type TacticalInput } from './tactical';
import { createTrainingCost } from './training';
import { observedProjection } from './decision';
import { forecastQuestResources } from './questResources';
import { planningWindow } from './window';
import { noTime, sumMinutes } from './cost';
import { preparationTime } from './preparationTime';
import { withTeleports, type TeleportInput } from './teleportWalk';
import type { Minutes } from './contracts';
import type { WorldPoint } from '../player/playerState';
import { modelsRegeneration, stepFightNames } from '../combat/fightEstimate';
import { encounterSetups, laterFightKey } from './encounter/setups';

export interface RuntimePlanInput {
  snapshot: PlanningSnapshot;
  intent: PlanningIntent | null;
  previous?: CommittedDecision;
  progress: Progress;
  prices: PriceView;
  /** Authored execution steps of the account's mode; they say HOW, never which objective comes next. */
  steps: readonly Step[];
  detail: (id: number) => WikiItemDetail | undefined;
  ironman: boolean;
  earn: TacticalInput['earn'];
  restriction?: TradeRestriction['state'];
  catalogue?: readonly QuestFact[];
  /** Walking minutes from the trip worker's routes (createWalkingCosts); absent keeps quest travel UNKNOWN. */
  walk?: (from: WorldPoint | null, to: WorldPoint) => Minutes | null;
  /** What the character can teleport with now (levels, carried runes or tablets); absent means walking only. */
  teleports?: TeleportInput | null;
  /** Minutes to gather pieces of an item yourself (gatherTime over the Money engine); absent keeps gathering UNKNOWN. */
  gather?: (name: string, count: number, train: (skill: string, level: number) => Minutes | null) => Minutes | null;
  /** Minutes left on each started step that waits (0 or less: ready to finish); absent means the caller tracks no timers. */
  waits?: Readonly<Record<string, number>>;
}

// shortcut: a fixed collection after the wait (harvest, hand in); replace with step data when a second waiting step differs.
const COLLECT: Minutes = { fast: 2, typical: 5, slow: 10, source: 'collect after the wait' };

/** A step that waits (Step.activity.wait): a caller that tracks timers counts its start as the band, and once started the minutes
 * left plus the collection; one that tracks none counts the whole wait as work. */
function withWait(band: Minutes | null, step: Step, waits: RuntimePlanInput['waits']): Minutes | null {
  const wait = step.activity?.wait;
  if (!band || !wait) return band;
  if (!waits) return sumMinutes([band, { ...wait, source: 'OSRS Wiki growth time' }]);
  const left = waits[step.id];
  if (left === undefined) return band;
  const rest = Math.max(0, left);
  return { fast: COLLECT.fast + rest, typical: COLLECT.typical + rest, slow: COLLECT.slow + rest, source: COLLECT.source };
}

/** Capabilities the readiness engine proves: a step whose fights it assessed is combat-ready and survivable. Regeneration is
 * proven only where the assessed fight models it (fightMechanics.json); elsewhere it stays unknown and the quest waits for verification. */
const ASSESSED = new Set(['combat', 'survival']);
/** The combat audit's reviewed stages (danger on the route) and those whose plan is to run past the danger. When every
 * audited danger still ahead in a quest is a run-past, survival and evasion are proven by that reviewed escape. */
const AUDITED = (combatAuditJson as unknown as { stages: { stepId: string; method: string; runPast?: boolean }[] }).stages.filter(stage => stage.method !== 'none');
const DANGER = new Set(AUDITED.map(stage => stage.stepId));
// runPast: a fought stage whose other dangers are run past (Creature of Fenkenstrain's level 72 experiments).
const RUN_PAST = new Set(AUDITED.filter(stage => stage.method === 'run' || stage.runPast).map(stage => stage.stepId));
const ESCAPABLE = new Set(['survival', 'evasion']);

// shortcut: the Wiki length category is a band, not a measurement; replace it with measured quest durations (brief 10) once sessions record them.
const QUEST_LENGTH: Readonly<Record<string, readonly [fast: number, typical: number, slow: number]>> = {
  'Very Short': [5, 10, 20], Short: [10, 20, 40], Medium: [20, 40, 80], Long: [40, 80, 160], 'Very Long': [80, 160, 320],
};

/** The quest's remaining work from this step: its share of the Wiki length band by the steps still ahead. An unknown length stays null. */
export function questWork(step: Step, goal: QuestFact): Minutes | null {
  const band = goal.length ? QUEST_LENGTH[goal.length] : undefined;
  const at = goal.stepIds.indexOf(step.id);
  if (!band || at < 0) return null;
  const share = (goal.stepIds.length - at) / goal.stepIds.length;
  return { fast: band[0] * share, typical: band[1] * share, slow: band[2] * share, source: `OSRS Wiki quest length "${goal.length}" (estimated band)` };
}

/** Training to win each fight, by its fight state (laterFightKey), across decisions. */
const toWinMemo = new WeakMap<PriceView, Map<string, Minutes | null>>();

export function runtimeDecision(input: RuntimePlanInput): CommittedDecision | null {
  // A quest whose step is waiting gives way to other work; when nothing else can be done, waiting for it is the plan.
  const waiting = Object.values(input.waits ?? {}).some(left => left > 0);
  const first = decideRuntime(input, waiting);
  const workable = !waiting || (first && first.activeAction.kind !== 'VERIFY' && first.activeAction.kind !== 'MANUAL_WAIT');
  return workable ? first : decideRuntime(input, false);
}

function decideRuntime(input: RuntimePlanInput, waiting: boolean): CommittedDecision | null {
  const { snapshot, prices, steps, ironman } = input;
  // A closed optional quest is set aside unless the player asks for it by name.
  const aside = setAsideQuests(input.catalogue ?? questCatalogue, steps, input.progress, snapshot.quests);
  const catalogue = (input.catalogue ?? questCatalogue).filter(quest => !aside.has(quest.id) || (input.intent?.kind === 'quest' && input.intent.questId === quest.id));
  const current = input.previous?.activeAction.executionStep ?? (input.previous && steps.find(step => step.id === input.previous!.activeAction.stepId));
  const window = input.previous && current ? planningWindow({ snapshot, decision: input.previous, current, catalogue, steps }) : [];
  const walk = withTeleports(input.walk ?? (() => null), input.teleports ?? null);
  const origin = snapshot.player.position.known ? snapshot.player.position.value : null;
  const stepOf = new Map(steps.map(step => [step.id, step]));
  const options = { prices, restriction: input.restriction };
  // Training time to a level from the shared training cost, measured from the observed state (train-then-earn, S61).
  const trainingCost = createTrainingCost(snapshot, options), observed = observedProjection(snapshot);
  const train = (skill: string, level: number) => trainingCost(skill, level, observed);
  const gather = input.gather && ((name: string, count: number) => input.gather!(name, count, train));
  // A fight the encounter engine can win: now, with the current levels and gear, or after some training and kit.
  const winnings = new Map<string, boolean>();
  const winnable = (step: Step, currentOnly = false): boolean => {
    const key = `${step.id}:${currentOnly}`;
    if (!winnings.has(key)) winnings.set(key, encounterSetups(step, snapshot, prices, ironman, { currentOnly }).length > 0);
    return winnings.get(key)!;
  };
  // The cheapest training after which a fight is won (none when the current levels win it, null when no setup does).
  // The quest's own skill requirements (Prayer 43 in Monkey Madness I) are trained and timed by the quest model first.
  // Every projected quest asks for its fights again; the answer reads only the observed snapshot, so once per fight a decision.
  const toWin = new Map<string, Minutes | null>();
  const trainingToWin = (step: Step): Minutes | null => {
    if (!toWin.has(step.id)) toWin.set(step.id, trainingToWinFresh(step));
    return toWin.get(step.id)!;
  };
  const trainingToWinFresh = (step: Step): Minutes | null => {
    const stats = snapshot.combat?.stats;
    const required = (step.requirements ?? []).flatMap(r => (r.type === 'skill' && stats && (stats[r.skill] ?? 0) < r.min ? [[r.skill, r.min] as const] : []));
    const after = required.length && stats ? { ...snapshot, combat: { ...snapshot.combat!, stats: { ...stats, ...Object.fromEntries(required) } } } : snapshot;
    // Only a time, never an action: reused across decisions while the fight state stays (laterFightKey).
    const memo = toWinMemo.get(prices) ?? new Map<string, Minutes | null>();
    toWinMemo.set(prices, memo);
    const key = laterFightKey(step, after, ironman);
    if (memo.has(key)) return memo.get(key)!;
    const times = encounterSetups(step, after, prices, ironman)
      .map(setup => sumMinutes(setup.targets.map(target => train(target.skill, target.level))))
      .filter((time): time is Minutes => time !== null);
    const best = times.length ? times.reduce((a, time) => (time.typical < a.typical ? time : a)) : null;
    // shortcut: clearing at 2,000 keys only loses reuse over a whole route; replace with an LRU if it shows in a profile.
    if (memo.size >= 2000) memo.clear();
    memo.set(key, best);
    return best;
  };
  const tactical = createTacticalResolver({
    snapshot, progress: input.progress, prices, window,
    restriction: input.restriction, ironman, walk,
    earn: (step, gp, budget, goalId) => input.earn(step, gp, budget, goalId, train),
    gather,
    preparationTime: frame => preparationTime(frame, origin, walk, gather, undefined, snapshot.quests),
  });
  // Unknown quests and steps without an encounter need only the original length/route estimate. Resolving their full
  // preparation here would eagerly scan every unopened quest on each STATS event, before any candidate can use it.
  const encounterOf = (step: Step, goal: QuestFact) => snapshot.quests[goal.id]?.state !== 'UNKNOWN'
    && snapshot.quests[goal.id] && stepFightNames(step).length && snapshot.combat?.stats && snapshot.combat.gear?.equipment
    ? tactical.resolve(step, goal.id).encounter : undefined;
  // A fight ahead of the quest's current step that is not ready now: proven by a modelled way to win it, its training and kit unpriced.
  const laterFight = (step: Step, goal: QuestFact) => stepFightNames(step).length > 0
    && remainingQuestSteps(goal, stepOf, snapshot.quests[goal.id])[0]?.id !== step.id && tactical.resolve(step, goal.id).action !== null;
  const firstFrame = (goal: QuestFact) => { const step = stepOf.get(snapshot.quests[goal.id]?.stepId ?? goal.stepIds[0]); return step ? tactical.resolve(step, goal.id) : null; };
  // A fight's preparation is priced from the observed levels, so what the branch's own quests train comes off (Slayer before Secrets of the North).
  const xpOf = (skill: string) => observed.xp[skill] ?? xpForLevel(observed.levels?.[skill] ?? 1), branches = new WeakMap<Projection, Record<string, number>>();
  const prepared = (frame: ReturnType<typeof tactical.resolve>, projection: Projection): Minutes | null => {
    if (!frame.encounter?.targets.length) return frame.preparationMinutes;
    let branch = branches.get(projection);
    if (!branch) branches.set(projection, branch = branchXp(catalogue.filter(q => projection.completed.has(q.id) && !observed.completed.has(q.id)).flatMap(q => [
      ...Object.entries(questSkillTargets(q, remainingQuestSteps(q, stepOf, snapshot.quests[q.id]))).map(([skill, level]) => ({ skill, level })), ...(firstFrame(q)?.encounter?.targets ?? [])]), xpOf));
    return leftToPrepare(frame.preparationMinutes, frame.encounter.targets, train, xpOf, branch);
  };
  const preparationOf = (goal: QuestFact, projection: Projection) => {
    const frame = firstFrame(goal);
    return frame && prepared(frame, projection);
  };
  return planIntent({
    snapshot, intent: input.intent, previous: input.previous,
    quests: {
      catalogue, steps,
      adapters: {
        prepare: (step, goal, observed, projection) => {
          const frame = tactical.resolve(step, goal.id);
          const forecast = forecastQuestResources({ snapshot: observed, projection, steps, prices, ironman, detail: input.detail, goal });
          // Combat and survival are proven by the quest's own fight steps, not by the step in hand: each must be ready now.
          const fights = goal.stepIds.flatMap(id => {
            const step = stepOf.get(id);
            return step && (step.foes?.length || step.threats?.length) ? [step] : [];
          });
          const remaining = new Set(remainingQuestSteps(goal, stepOf, snapshot.quests[goal.id]).map(step => step.id));
          // No encounter metadata is not proof of safe combat. A validated cursor may retire an earlier known encounter.
          let trainFirst: Minutes | null = null;
          const met = fights.length > 0 && fights.filter(fight => remaining.has(fight.id)).every(fight => {
            const frame = tactical.resolve(fight, goal.id);
            // A later fight is prepared when it is reached, with kit the quest hands over on the way (a maze key, a shield):
            // a modelled, safe way to win it is the proof now. The current one, still buying its kit, is proven when the current
            // levels and gear already win it: the purchases are then the whole preparation, and they are priced. When they do
            // not, the cheapest training to a winning setup joins the preparation and is priced with it.
            if (frame.action === null || frame.encounter || laterFight(fight, goal)) return frame.action === null || !!frame.encounter || winnable(fight);
            if (winnable(fight, true)) return true;
            trainFirst = trainingToWin(fight);
            return trainFirst !== null;
          });
          const dangers = [...remaining].filter(id => DANGER.has(id));
          const escaped = dangers.length > 0 && dangers.every(id => RUN_PAST.has(id));
          const regenerating = fights.some(fight => remaining.has(fight.id) && modelsRegeneration(fight));
          const proven = (key: string) => (ASSESSED.has(key) && met) || (key === 'regeneration' && met && regenerating) || (ESCAPABLE.has(key) && escaped);
          return {
            action: frame.action, minutes: trainFirst ? sumMinutes([prepared(frame, projection), trainFirst]) : prepared(frame, projection),
            ...(frame.encounter ? { executionStep: frame.step, reasons: frame.encounter.reasons, uncertain: frame.encounter.uncertain } : {}),
            capabilities: Object.fromEntries((goal.requirements.capabilities ?? []).map(key => [key, proven(key) ? 'met' : 'unknown'] as const)),
            // The authored quest flow does not account for tactical kit acquisition, training or stochastic food use.
            // Retire projected balances rather than granting later quests unspent cash or uneaten supplies.
            resources: frame.encounter ? null : forecast ? forecast.changes : null,
          };
        },
        work: (step, goal) => {
          const encounter = encounterOf(step, goal);
          if (!encounter && laterFight(step, goal)) return null;
          const band = withWait(questWork(step, goal), step, input.waits);
          if (!encounter || !band) return band;
          // The length band is a prepared player's quest, fight included: its allowance is the fight as prepared (the chosen setup), not the
          // current kit's longer one; the training and kit are preparation. Never add the fight twice, never price a negative remainder:
          // a fight longer than the whole band (no food affordable yet, so it waits to regenerate) is itself the floor.
          const rest = { fast: Math.max(0, band.fast - encounter.work.typical), typical: Math.max(0, band.typical - encounter.work.typical),
            slow: Math.max(0, band.slow - encounter.work.typical), source: `${band.source}; unmeasured non-combat remainder after the prepared fight` };
          return sumMinutes([rest, encounter.work]);
        },
        // Walking comes only from the trip worker's routes; without an observed start or a route it stays UNKNOWN.
        travel: (step, _goal, projection) => {
          if (encounterOf(step, _goal)) return noTime(); // Complete preparation trip already ends at the fight.
          const from = projection.resources?.position ?? origin;
          const to = step.mapLocation;
          return from && to ? walk(from, { x: to.x, y: to.y, plane: to.plane }) : null;
        },
        // shortcut: each quest's preparation is resolved from the current facts, so stock two quests share is counted for both; replace with forecastProcurement's joint allocation.
        preparationOf,
        remainingPreparation: (goals, projection) => sumMinutes(goals.map(goal => preparationOf(goal, projection))),
        waiting: waiting ? step => (input.waits?.[step.id] ?? 0) > 0 : undefined,
      },
    },
    training: {
      adapters: {
        prepare: candidate => ({
          action: candidate.step ? tactical.resolve(candidate.step, candidate.action.goalId).action : null,
          minutes: candidate.step ? null : noTime(), resources: null,
        }),
        travel: () => null,
      },
      options,
    },
  });
}
