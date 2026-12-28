// The runtime composition of the one planner: real adapters over the existing engines (tactical preparation, quest resource
// forecasts, the shared training cost) feed planIntent. Nothing here estimates on its own; what no engine models stays null,
// which the planner keeps UNKNOWN rather than zero.
import type { Step, WikiItemDetail } from '../../types';
import { combatAuditJson } from '../../data';
import type { PriceView } from '../market/quotes';
import type { TradeRestriction } from '../market/tradeRestriction';
import type { Progress } from '../../types';
import type { CommittedDecision, ObjectiveEvaluation, PlanningSnapshot, Projection } from './contracts';
import type { PlanningIntent } from './intent';
import { planIntent } from './planner';
import { questCatalogue, questExecutionSteps, questPrerequisites, questSkillTargets, remainingQuestSteps, setAsideQuests, type QuestFact } from './catalogue';
import { lampXp } from '../quests/lamps';
import { nameKey } from '../items/itemKey';
import { createTacticalResolver, type TacticalInput } from './tactical';
import { createTrainingCost, prerequisiteTraining, sideEffects } from './training';
import { levelForXp, xpForLevel } from '../player/xp';
import { observedProjection, projectSuccess } from './decision';
import { viaMelee } from './questModel';
import { forecastQuestResources } from './questResources';
import { planningWindow } from './window';
import { noTime, sumMinutes } from './cost';
import { purchaseHere } from './preparation';
import { preparationTime } from './preparationTime';
import { bankAccess } from '../travel/banks';
import { walksAfter, withTeleports, type TeleportInput } from './teleportWalk';
import type { Minutes } from './contracts';
import { coinsOf, levelOf, type WorldPoint } from '../player/playerState';
import { graveAction } from '../travel/grave';
import { EXCHANGE, HERE_TILES } from '../travel/travel';
import { earnTarget, fullEarningTrip } from './earn';
import { liquidOf } from '../economy/funding/snapshot';
import { linesDone, placeAt, type QuestInstruction } from '../quests/questCursor';
import { instructionOf } from './snapshot';
import { modelsRegeneration, stepFightNames } from '../combat/fightEstimate';
import { gearPieceByName } from '../combat/gearAdvisor';
import { encounterSetups, evaluateSetups, laterFightKey, type EncounterSetup } from './encounter/setups';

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
  gather?: (name: string, count: number, goalId: string | undefined, train: (skill: string, level: number) => Minutes | null) => Minutes | null;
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

const QUEST_LENGTH: Readonly<Record<string, readonly [fast: number, typical: number, slow: number]>> = {
  'Very Short': [5, 10, 20], Short: [10, 20, 40], Medium: [20, 40, 80], Long: [40, 80, 160], 'Very Long': [80, 160, 320],
};

/** The quest's remaining work from this step: its share of the Wiki length band by the steps and the lines still ahead. An unknown length stays null. */
export function questWork(step: Step, goal: QuestFact, pace = 1, cursor: QuestInstruction | null = null): Minutes | null {
  const band = goal.length ? QUEST_LENGTH[goal.length] : undefined;
  const at = goal.stepIds.indexOf(step.id);
  if (!band || at < 0) return null;
  const share = (goal.stepIds.length - at - linesDone(step, cursor)) / goal.stepIds.length * pace;
  return { fast: band[0] * share, typical: band[1] * share, slow: band[2] * share, source: `OSRS Wiki quest length "${goal.length}" (estimated band${pace === 1 ? '' : ' at your own pace'})` };
}

/** The player's quest time against the Wiki band: the median of the quests finished in the game with a count, from 3 on; else 1. */
export function questPace(minutes: Readonly<Record<string, number>> = {}, quests: PlanningSnapshot['quests'], catalogue: readonly QuestFact[]): number {
  const ratios = catalogue.flatMap(q => (q.length && QUEST_LENGTH[q.length] && minutes[q.id] && quests[q.id]?.state === 'COMPLETED'
    ? [minutes[q.id] / QUEST_LENGTH[q.length][1]] : [])).sort((a, b) => a - b);
  // A long break or a quest left half counted moves one ratio, not the median; the bounds are the band's own fast and slow ends.
  return ratios.length < 3 ? 1 : Math.min(2, Math.max(.5, ratios[Math.floor(ratios.length / 2)]));
}

/** Training to win each fight, by its fight state (laterFightKey), across decisions. */
/**
 * Time for the melee levels as the plan trains them, the lowest skill 10 levels at a time: one by one, Defence to 45 was timed with
 * 10 Strength, and Dragon Slayer I got 26 hours of training instead of 7.
 */
export function trainedTogether(targets: readonly { skill: string; level: number }[], from: Projection, cost: ReturnType<typeof createTrainingCost>): Minutes | null {
  const at: Record<string, number> = Object.fromEntries(targets.map(t => [t.skill, from.levels?.[t.skill] ?? 1])), parts: (Minutes | null)[] = [];
  for (let state = from; ;) {
    const open = targets.filter(t => at[t.skill] < t.level).sort((a, b) => at[a.skill] - at[b.skill])[0];
    if (!open) return sumMinutes(parts);
    const { skill } = open, level = ['attack', 'strength', 'defence'].includes(skill) ? Math.min(open.level, Math.floor(at[skill] / 10) * 10 + 10) : open.level;
    parts.push(cost(skill, level, state));
    state = projectSuccess(state, [{ kind: 'skill-floor', skill, level, afterSuccessOnly: true }, ...sideEffects(skill, xpForLevel(level) - xpForLevel(at[skill]))]);
    at[skill] = level;
  }
}

/**
 * The projection and combat stats once a quest's own levels are trained. Slayer gives melee XP too: without it Monkey Madness II
 * (Slayer 69) was timed at 57 h, took 36, and came after Secrets of the North.
 */
export function afterOwnLevels(from: Projection, required: readonly (readonly [string, number])[], stats: Readonly<Record<string, number | undefined>>) {
  const projection = projectSuccess(from, required.flatMap(([skill, level]) => [
    ...sideEffects(skill, Math.max(0, xpForLevel(level) - (from.xp[skill] ?? xpForLevel(from.levels?.[skill] ?? stats[skill] ?? 1)))),
    { kind: 'skill-floor' as const, skill, level, afterSuccessOnly: true as const }]));
  const reached = (skill: string) => Math.max(stats[skill] ?? 1, projection.levels?.[skill] ?? 1, levelForXp(projection.xp[skill] ?? 0));
  return { projection, stats: Object.fromEntries(Object.keys(stats).map(skill => [skill, reached(skill)])) };
}

type WayToWin = { time: Minutes; targets: EncounterSetup['targets']; gp: number; share?: number };
/** Minutes of the shortest way to win, the coins missing for its kit included: 867,000 gp made The Fremennik Exiles 5.7 h, not 3.9. */
export const withKitCoins = (ways: readonly WayToWin[], cash: number, rate: number | null, share: number): number =>
  Math.min(...ways.map(way => way.time.typical * (way.share ?? share) + (rate ? Math.max(0, way.gp - cash) / rate : 0)));

/** `time` ranks the setups and goals, `shownToWin` is what the player reads (ObjectiveEvaluation.ahead). */
type ToWin = { time: Minutes; share: number; wasted: number; ways: WayToWin[] } | null;
/** How many of the next goals one visit buys for. */
const STOCK_GOALS = 6;
const toWinMemo = new WeakMap<PriceView, Map<string, ToWin>>();
const shareMemo = new WeakMap<PriceView, Map<string, number>>();

const MELEE_FLOOR: [string, number][] = [['attack', 40], ['strength', 40], ['defence', 40]];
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
  const pace = questPace(input.progress.questMinutes, snapshot.quests, input.catalogue ?? questCatalogue);
  const catalogue = (input.catalogue ?? questCatalogue).filter(quest => !aside.has(quest.id) || (input.intent?.kind === 'quest' && input.intent.questId === quest.id));
  const current = input.previous?.activeAction.executionStep ?? (input.previous && steps.find(step => step.id === input.previous!.activeAction.stepId));
  const window = input.previous && current ? planningWindow({ snapshot, decision: input.previous, current, catalogue, steps }) : [];
  const walk = withTeleports(input.walk ?? (() => null), input.teleports ?? null), walkAfter = walksAfter(input.walk ?? (() => null), input.teleports ?? null);
  const origin = snapshot.player.position.known ? snapshot.player.position.value : null;
  // The steps as the quest model plans them, one object each: another copy of a step prepares its fight again.
  const stepOf = new Map(questExecutionSteps(steps, catalogue, snapshot.quests).map(step => [step.id, step]));
  const options = { prices, restriction: input.restriction };
  // Training time to a level from the shared training cost, measured from the observed state (train-then-earn, S61).
  const trainingCost = createTrainingCost(snapshot, options), observed = observedProjection(snapshot);
  const train = (skill: string, level: number) => trainingCost(skill, level, observed);
  const open = catalogue.filter((q) => (snapshot.scope.mode === 'members' || !q.members) && snapshot.quests[q.id]?.state !== 'COMPLETED').map((q) => ({ id: q.id, key: nameKey(q.id), targets: questSkillTargets(q, remainingQuestSteps(q, stepOf, snapshot.quests[q.id])) }));
  const goalsOf = (quests: typeof open) => {
    const goals: Record<string, number> = {};
    for (const q of quests) {
      // Fights ask for melee levels no quest card lists: every plan for Dragon Slayer I trains them to 40 and above.
      for (const [skill, target] of [...Object.entries(q.targets), ...(q.id === 'Dragon Slayer I' ? MELEE_FLOOR : [])]) goals[skill] = Math.max(goals[skill] ?? 1, target);
    }
    return goals;
  };
  const lamps = Object.fromEntries(open.flatMap(({ id }) => {
    const before = questPrerequisites(id), goals = goalsOf(open.filter((q) => q.id !== id && !before.has(q.key)));
    const level = (skill: string) => levelOf(snapshot.player, skill) ?? 1, xpNow = (skill: string) => observed.xp[skill] ?? xpForLevel(level(skill));
    const uses = lampXp(id, { level, xp: xpNow, goals });
    return Object.keys(uses).length ? [[id, uses]] : [];
  }));
  const rewarded = catalogue.map((q) => !lamps[q.id] ? q : { ...q, rewards: { ...q.rewards, xp: Object.fromEntries([...new Set([...Object.keys(q.rewards.xp), ...Object.keys(lamps[q.id])])].map((skill) => [skill, (q.rewards.xp[skill] ?? 0) + (lamps[q.id][skill] ?? 0)])) } });
  const gather = input.gather && ((name: string, count: number, goalId?: string) => input.gather!(name, count, goalId, train));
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
  const toWin = new Map<string, ToWin>();
  const slayerNeeded = Math.max(0, ...catalogue.filter(q => snapshot.quests[q.id]?.state !== 'COMPLETED').map(q => q.requirements.skills.slayer ?? 0));
  // `finer` has only the ways with uneven levels or just a new weapon. Only the chosen goal's shown time asks for it: for every goal it
  // made F2P decisions 20% longer.
  const trainingToWin = (step: Step, goal: QuestFact, finer = false): ToWin => {
    const key = `${step.id}|${finer}`;
    if (!toWin.has(key)) toWin.set(key, trainingToWinFresh(step, goal, finer));
    return toWin.get(key)!;
  };
  const trainingToWinFresh = (step: Step, goal: QuestFact, finer: boolean): ToWin => {
    const stats = snapshot.combat?.stats;
    const required = stats ? Object.entries(viaMelee(questSkillTargets(goal, [step]), s => stats[s] ?? 1)).filter(([skill, min]) => (stats[skill] ?? 0) < min) : [];
    const own = afterOwnLevels(observed, required, stats ?? {}), trained = own.projection;
    const after = required.length && stats ? { ...snapshot, combat: { ...snapshot.combat!, stats: { ...stats, ...own.stats } } } : snapshot;
    // Only a time, never an action: reused across decisions while the fight state stays (laterFightKey).
    const memo = toWinMemo.get(prices) ?? new Map<string, ToWin>();
    toWinMemo.set(prices, memo);
    const key = `${finer}|${slayerNeeded}|${laterFightKey(step, after, ironman)}`;
    if (memo.has(key)) return memo.get(key)!;
    const times = evaluateSetups(encounterSetups(step, after, prices, ironman, { uneven: finer }), snapshot,
      // shortcut: Strength is timed with today's Attack here; attackFirst made the Members route 10 h longer (494 h), retry with a better goal order.
      setup => {
        const time = sumMinutes(setup.targets.map(target => trainingCost(target.skill, target.level, trained)));
        return time && { time, targets: setup.targets, gp: setup.kit.reduce((n, a) => n + (a.how === 'buy' ? a.cost ?? 0 : 0), 0) };
      },
      ({ time }) => ({ train: time.typical, total: time.typical }));
    const shareOf = (way: { time: Minutes; targets: EncounterSetup['targets'] }) => {
      const together = trainedTogether(way.targets, trained, trainingCost);
      return together && way.time.typical ? together.typical / way.time.typical : 1;
    };
    if (finer) {
      // The share follows the levels, not the kit. It is the slow part, so only the 2 sets of levels with the least training get it.
      const levelsOf = (way: typeof times[number]) => JSON.stringify(way.targets);
      const quickest = [...new Set([...times].sort((a, b) => a.time.typical - b.time.typical).map(levelsOf))].slice(0, 2);
      const shares = new Map(quickest.map(levels => [levels, shareOf(times.find(way => levelsOf(way) === levels)!)]));
      const ways = times.flatMap(way => shares.has(levelsOf(way)) ? [{ ...way, share: shares.get(levelsOf(way)) }] : []);
      const all = ways.length ? { time: ways[0].time, share: 1, wasted: 0, ways } : null;
      memo.set(key, all);
      return all;
    }
    const row = times.length ? times.reduce((a, b) => (b.time.typical < a.time.typical ? b : a)) : null;
    // Slayer trained for other quests gives melee XP: Secrets of the North trained melee for 24 h that Slayer 74 gives for free.
    const later = row && slayerNeeded > (observed.levels?.slayer ?? 1) ? afterOwnLevels(observed, [...required, ['slayer', slayerNeeded]], stats ?? {}).projection : null;
    const cheaper = later && sumMinutes(row!.targets.map(target => trainingCost(target.skill, target.level, later)));
    // Trained together, the levels take less than one by one; the quickest way's share counts for every way.
    const best = row && { time: row.time, share: shareOf(row), wasted: cheaper ? Math.max(0, row.time.typical - cheaper.typical) : 0, ways: times };
    // shortcut: clearing at 2,000 keys only loses reuse over a whole route; replace with an LRU if it shows in a profile.
    if (memo.size >= 2000) memo.clear();
    memo.set(key, best);
    return best;
  };
  // Weapons shift the share, armour does not: a full gear key made F2P decisions 40% longer.
  const weapons = [...snapshot.player.owned?.items.values() ?? []].filter(i => i.carried + (i.bank ?? 0) > 0 && gearPieceByName(i.name)?.slot === 'weapon').map(i => i.name).sort();
  const trainShare = (targets: readonly { skill: string; level: number }[]): number => {
    const memo = shareMemo.get(prices) ?? new Map<string, number>();
    shareMemo.set(prices, memo);
    const key = JSON.stringify([snapshot.scope.mode, targets, weapons, ...['attack', 'strength', 'defence'].map((skill) => observed.levels?.[skill])]);
    if (!memo.has(key)) {
      const alone = sumMinutes(targets.map((target) => trainingCost(target.skill, target.level, observed))), together = trainedTogether(targets, observed, trainingCost);
      memo.set(key, alone?.typical && together ? Math.min(1, together.typical / alone.typical) : 1);
    }
    return memo.get(key)!;
  };
  // The pace of the player's own earning method: the cowhide baseline (455 gp a minute) showed Dragon Slayer I 1 h too long.
  const cash = coinsOf(snapshot.player).total ?? 0, paces = new Map<number, number | null>();
  const shownToWin = (win: NonNullable<ToWin>, step: Step, goal: QuestFact) => {
    const short = Math.max(...win.ways.map(way => way.gp)) - cash, sum = earnTarget(short);
    if (short > 0 && !paces.has(sum)) {
      const time = input.earn(step, cash + short, tactical.resolve(step, goal.id).budget, goal.id)?.time;
      paces.set(sum, time ? short / time.typical : null);
    }
    return withKitCoins(win.ways, cash, paces.get(sum) ?? null, win.share);
  };
  const tactical = createTacticalResolver({
    trainShare, lastAction: input.previous?.activeAction,
    snapshot, progress: input.progress, prices, window,
    restriction: input.restriction, ironman, walk,
    earn: (step, gp, budget, goalId) => input.earn(step, gp, budget, goalId, train),
    gather,
    preparationTime: frame => preparationTime(frame, origin, walk, gather, undefined, snapshot.quests, bankAccess(snapshot.player)),
  });
  // Unknown quests and steps without an encounter need only the original length/route estimate. Resolving their full
  // preparation here would eagerly scan every unopened quest on each STATS event, before any candidate can use it.
  const encounterOf = (step: Step, goal: QuestFact) => snapshot.quests[goal.id]?.state !== 'UNKNOWN'
    && snapshot.quests[goal.id] && stepFightNames(step).length && snapshot.combat?.stats && snapshot.combat.gear?.equipment
    ? tactical.resolve(stepOf.get(step.id)!, goal.id).encounter : undefined;
  // A fight ahead of the quest's current step: proven by a modelled way to win it, its training and kit unpriced.
  const laterFight = (step: Step, goal: QuestFact) => stepFightNames(step).length > 0 && remainingQuestSteps(goal, stepOf, snapshot.quests[goal.id])[0]?.id !== step.id;
  const preparationOf = (goal: QuestFact) => {
    const id = snapshot.quests[goal.id]?.stepId ?? goal.stepIds[0];
    // The training of a skill still locked (Herblore before Druidic Ritual) is timed on its own: then only the step's kit counts here.
    const minutesOf = (step?: Step) => (step ? tactical.resolve(step, goal.id).preparationMinutes : null);
    return minutesOf(stepOf.get(id)) ?? minutesOf(steps.find(step => step.id === id));
  };
  const planned = planIntent({
    snapshot, intent: input.intent, previous: input.previous,
    quests: {
      catalogue: rewarded, steps,
      adapters: {
        prepare: (step, goal, observed, projection) => {
          const frame = tactical.resolve(stepOf.get(step.id)!, goal.id);
          const forecast = forecastQuestResources({ snapshot: observed, projection, steps, prices, ironman, detail: input.detail, goal });
          // Combat and survival are proven by the quest's own fight steps, not by the step in hand: each must be ready now.
          const fights = goal.stepIds.flatMap(id => {
            const fight = stepOf.get(id);
            return fight && (fight.foes?.length || fight.threats?.length) ? [fight] : [];
          });
          const remaining = new Set(remainingQuestSteps(goal, stepOf, snapshot.quests[goal.id]).map(step => step.id));
          // No encounter metadata is not proof of safe combat. A validated cursor may retire an earlier known encounter.
          let trainFirst: Minutes | null = null, wasted = 0, together: ObjectiveEvaluation['together'];
          const shownFor = (fight: Step, finer: boolean) => { const win = trainingToWin(fight, goal, finer); return win ? shownToWin(win, fight, goal) : Infinity; };
          const shownBest = (fight: Step, chosen?: boolean) => Math.min(shownFor(fight, false), chosen ? shownFor(fight, true) : Infinity);
          const met = fights.length > 0 && fights.filter(fight => remaining.has(fight.id)).every(fight => {
            // Comparing every way to win a later fight took 14% of an F2P decision for this yes.
            if (laterFight(fight, goal) && winnable(fight)) return true;
            const frame = tactical.resolve(fight, goal.id);
            // A later fight is prepared when it is reached, with kit the quest hands over on the way (a maze key, a shield):
            // a modelled, safe way to win it is the proof now. The current one, still buying its kit, is proven when the current
            // levels and gear already win it: the purchases are then the whole preparation, and they are priced. When they do
            // not, the cheapest training to a winning setup joins the preparation and is priced with it.
            // The plan chosen now trains evenly and buys its whole kit; the shown time takes the shorter way of trainingToWin here too.
            const planned = frame.encounter && frame.action?.trains && frame.preparationMinutes?.typical;
            if (planned) together = chosen => chosen ? Math.max(0, planned - shownFor(fight, true)) : 0;
            if (frame.action === null || frame.encounter || laterFight(fight, goal)) return frame.action === null || !!frame.encounter || winnable(fight);
            if (winnable(fight, true)) return true;
            const win = trainingToWin(fight, goal);
            trainFirst = win?.time ?? null;
            wasted = win?.wasted ?? 0;
            together = chosen => win ? win.time.typical - shownBest(fight, chosen) : 0;
            return trainFirst !== null;
          });
          const dangers = [...remaining].filter(id => DANGER.has(id));
          const escaped = dangers.length > 0 && dangers.every(id => RUN_PAST.has(id));
          const regenerating = fights.some(fight => remaining.has(fight.id) && modelsRegeneration(fight));
          const proven = (key: string) => (ASSESSED.has(key) && met) || (key === 'regeneration' && met && regenerating) || (ESCAPABLE.has(key) && escaped);
          return {
            ahead: chosen => {
              const later = fights.filter(fight => remaining.has(fight.id) && laterFight(fight, goal));
              return { order: Math.max(0, ...later.map(fight => trainingToWin(fight, goal)?.time.typical ?? 0)), shown: Math.max(0, ...later.map(fight => shownBest(fight, chosen)).filter(Number.isFinite)) };
            },
            together, wasted, fightTraining: (trainFirst as Minutes | null)?.typical, action: frame.action, minutes: trainFirst ? sumMinutes([frame.preparationMinutes, trainFirst]) : frame.preparationMinutes,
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
          const band = withWait(questWork(step, goal, pace, instructionOf(snapshot, step.id)), step, input.waits);
          if (!encounter || !band) return band;
          // The length band is a prepared player's quest, fight included: its allowance is the fight as prepared (the chosen setup), not the
          // current kit's longer one; the training and kit are preparation. Never add the fight twice, never price a negative remainder:
          // a fight longer than the whole band (no food affordable yet, so it waits to regenerate) is itself the floor.
          const rest = { fast: Math.max(0, band.fast - encounter.work.typical), typical: Math.max(0, band.typical - encounter.work.typical),
            slow: Math.max(0, band.slow - encounter.work.typical), source: `${band.source}; unmeasured non-combat remainder after the prepared fight` };
          return sumMinutes([rest, encounter.work]);
        },
        // Walking comes only from the trip worker's routes; without an observed start or an answer it stays UNKNOWN.
        travel: (step, _goal, projection) => {
          if (encounterOf(step, _goal)) return noTime(); // Complete preparation trip already ends at the fight.
          const from = projection.resources?.position ?? origin;
          const to = placeAt(step, instructionOf(snapshot, step.id));
          return from && to ? walkAfter(projection.completed)(from, { x: to.x, y: to.y, plane: to.plane }) : null;
        },
        // shortcut: each quest's preparation is resolved from the current facts, so stock two quests share is counted for both; replace with forecastProcurement's joint allocation.
        preparationOf,
        remainingPreparation: goals => sumMinutes(goals.map(preparationOf)),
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
  const action = planned && fullEarningTrip(planned, input.previous, liquidOf(snapshot.player).amount);
  const decision = planned && action && { ...planned, lamps, goals: goalsOf(open), ...(action === planned.activeAction ? {} : { activeAction: action, expectedNext: { ...planned.expectedNext, evidenceRequired: action.completionEvidence } }) };
  if (!decision || !origin || ironman !== false) return decision;
  const grave = snapshot.combat?.gear?.grave;
  if (grave) {
    const activeAction = graveAction(decision.activeAction, grave, origin, snapshot.scope.snapshotRevision, walk);
    return { ...decision, why: [...activeAction.reasons, ...decision.why], expectedNext: { effects: [], evidenceRequired: activeAction.completionEvidence }, activeAction };
  }
  // The tools of the goal's training, its next stages too: the route went back for a talisman, an axe and a lockpick.
  const trainingTools = (id: string) => {
    const goal = catalogue.find(quest => quest.id === id);
    return Object.entries(goal ? questSkillTargets(goal, remainingQuestSteps(goal, stepOf, snapshot.quests[id])) : {}).flatMap(([skill, target]) => {
      const training = prerequisiteTraining({ snapshot, goalId: id, skill, target, prices, restriction: input.restriction });
      const tools = training?.tools?.() ?? [];
      return training?.step && tools.length ? [{ id, step: { ...training.step, itemsRequired: tools.map(tool => ({ nameEn: tool.name, amount: tool.count, howToGet: '' })), itemsRecommended: [] } }] : [];
    });
  };
  // One visit serves several quests: before leaving, buy here what this goal needs after its training, and what the next goals need.
  // Trips for each of these took 30 h of the Members route.
  const own = decision.activeAction, here = (p?: WorldPoint) => !!p && p.plane === origin.plane && Math.max(Math.abs(p.x - origin.x), Math.abs(p.y - origin.y)) <= HERE_TILES;
  // Only when this place has nothing left for the plan itself: while kit is put on, more of it may still have to be bought.
  if (['EARN', 'EQUIP', 'VERIFY', 'MANUAL_WAIT'].includes(own.kind) || (own.kind === 'BUY' && here(own.destination))) return decision;
  // The choice leads the candidates.
  const next = (decision.candidates ?? []).filter(row => row.action !== 'VERIFY' && row.action !== 'MANUAL_WAIT').slice(0, STOCK_GOALS);
  const kits = next.flatMap(({ id }) => {
    const goal = catalogue.find(quest => quest.id === id), step = goal && stepOf.get(snapshot.quests[id]?.stepId ?? goal.stepIds[0]);
    return step ? [{ id, step }] : [];
  });
  const coins = kits[0]?.id === decision.objectiveId ? tactical.resolve(kits[0].step, decision.objectiveId).budget.spendable ?? 0 : 0;
  if (coins <= 0) return decision;
  for (const { id, step } of [...kits.slice(0, 1), ...(here(EXCHANGE) ? trainingTools(decision.objectiveId) : []), ...kits.slice(1)]) {
    const frame = tactical.resolve(step, id), found = purchaseHere(frame.own ?? frame.plan, coins, origin);
    if (!found) continue;
    const { line, price, pieces } = found, later = id !== decision.objectiveId;
    const evidence = [{ source: 'Shared readiness and physical stock allocation', snapshotRevision: snapshot.scope.snapshotRevision, predicate: `${line.name} in your bag` }];
    const reason = `${id} needs ${line.name} later, and it is sold where you are: this saves a trip`;
    // The rest of the action stays: the next plan reads the fight kit and training chosen for the goal in hand from it.
    return { ...decision, why: [reason, ...decision.why.filter((w) => !own.reasons.includes(w))], expectedNext: { effects: [], evidenceRequired: evidence }, activeAction: {
      ...own, id: `${id}:BUY:${line.key}`, kind: 'BUY', title: `Get ${line.name}${later ? ` for ${id}` : ''}`, feasibility: 'READY', prerequisites: [], expectedEffects: [], completionEvidence: evidence,
      time: noTime(), gpCost: { amount: price, pieces, confidence: 'MEDIUM', source: line.action?.purchase?.source ?? 'Shared acquisition quote' }, destination: origin, reasons: [reason],
    } };
  }
  return decision;
}
