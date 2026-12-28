import type { Step } from '../../types';
import { stepAtQuestCursor } from '../quests/questCursor';
import { instructionOf } from './snapshot';
import type { QuestFact } from './catalogue';
import { canSupplyQuestDelivery, projectedQuestPoints, questSkillTargets, remainingQuestSteps } from './catalogue';
import type { ActionCost, CandidateAction, CostExpression, ExpectedEffect, Minutes, ObjectiveEvaluation, PlannerModel, PlanningSnapshot, Projection, QuestEvidence, ResourceChange } from './contracts';
import { noTime, sumExpressions, sumMinutes } from './cost';
import { meleeTargets, xpForLevel } from '../player/xp';
import { levelOf } from '../player/playerState';
import { prerequisiteFrontier, questGraph } from './questGraph';
import { acceptsDecision } from './scope';
import { projectSuccess } from './decision';
import { questManualProof } from '../quests/questCursor';

export interface QuestModelAdapters {
  /** Shared pipeline: one current subaction plus ALL remaining non-training preparation time for this quest. */
  prepare(step: Step, goal: QuestFact, snapshot: PlanningSnapshot, projection: Projection): {
    action: CandidateAction | null; minutes: Minutes | null;
    capabilities: Readonly<Record<string, 'met' | 'missing' | 'unknown'>>;
    /** Full physical flow: null is unmodelled; [] explicitly proves no flow. Direct quest cash follows these costs; nothing is observed success. */
    resources: readonly ResourceChange[] | null;
    executionStep?: Step;
    reasons?: readonly string[];
    uncertain?: boolean;
    /** See ObjectiveEvaluation.ahead. */
    ahead?: ObjectiveEvaluation['ahead'];
    wasted?: ObjectiveEvaluation['wasted'];
    fightTraining?: ObjectiveEvaluation['fightTraining'];
    together?: ObjectiveEvaluation['together'];
  };
  /** Remaining quest work and actual route cost are separate, each included once. Unknown remains null. */
  work(step: Step, goal: QuestFact, projection: Projection): Minutes | null;
  /** Source-backed, order-independent work only. Unknown combat/recovery time must not be labelled constant. */
  sharedUnmeasuredWork?(step: Step, goal: QuestFact): string | null;
  travel(step: Step, goal: QuestFact, projection: Projection): Minutes | null;
  /** Existing training estimator at observed stats, with hypothetical XP kept in the cost branch only. */
  training(skill: string, target: number, projection: Projection): Minutes | null;
  /** One joint stock/budget allocation for the remaining goals, including procurement and bank/GE cycles, excluding training. */
  remainingPreparation(goals: readonly QuestFact[], projection: Projection): Minutes | null;
  /** One quest's preparation from the current facts alone (not the projection). When present it replaces the joint term per quest. */
  preparationOf?(goal: QuestFact): Minutes | null;
  /** A started step still waiting (Step.activity.wait): other work goes first. */
  waiting?(step: Step): boolean;
}

function effectsOf(quest: QuestFact): ExpectedEffect[] {
  const coins = quest.rewards.coins;
  return [{ kind: 'quest', questId: quest.id, afterSuccessOnly: true },
    // Horror from the Deep gives 4,662.5 XP: projections take whole XP only, so such rewards counted as nothing.
    ...Object.entries(quest.rewards.xp).map(([skill, amount]) => ({ kind: 'xp' as const, skill, amount: Math.floor(amount), afterSuccessOnly: true as const })),
    ...(coins != null && Number.isSafeInteger(coins) && coins > 0 ? [{ kind: 'resources' as const, afterSuccessOnly: true as const,
      change: { items: [], gp: coins, source: quest.source.url } }] : [])];
}

/** Combat and Hitpoints levels are reached through the melee levels, so their targets name those instead (meleeTargets); unreachable keeps them for the check. */
export function viaMelee(t: Readonly<Record<string, number>>, levelAt: (skill: string) => number): Record<string, number> {
  const { combat, hitpoints } = t, rest: Record<string, number> = { ...t };
  delete rest.combat; delete rest.hitpoints;
  const melee = combat === undefined && hitpoints === undefined ? null
    : meleeTargets(Object.fromEntries(['attack', 'strength', 'defence', 'hitpoints', 'prayer', 'ranged', 'magic'].map(s => [s, levelAt(s)])), combat ?? 0, hitpoints);
  if (!melee) return { ...t };
  for (const [skill, min] of Object.entries(melee)) rest[skill] = Math.max(rest[skill] ?? 0, min);
  return rest;
}

/** Attack is trained first and opens better weapons (Sulphur blades), so Strength and Defence of the same goal are timed with it raised. */
function attackFirst(projection: Projection, targets: Readonly<Record<string, number>>, now: number): (skill: string) => Projection {
  const raised = (targets.attack ?? 0) > now ? projectSuccess(projection, [{ kind: 'skill-floor', skill: 'attack', level: targets.attack, afterSuccessOnly: true }]) : projection;
  return skill => (skill === 'strength' || skill === 'defence' ? raised : projection);
}

/** Generate quest and prerequisite candidates from facts; authored array positions never rank objectives. */
export function createQuestModel(snapshot: PlanningSnapshot, catalogue: readonly QuestFact[], steps: readonly Step[], adapters: QuestModelAdapters): PlannerModel {
  const facts = catalogue.filter(q => snapshot.scope.mode === 'members' || !q.members);
  const graph = questGraph(facts.map(q => ({ id: q.id, requires: q.requirements.quests })));
  const byId = new Map(facts.map(q => [q.id, q])), byStep = new Map(steps.map(step => [step.id, step]));
  // The XP that quests give in each skill, with the level they need in it themselves.
  const gifts = new Map<string, { id: string; need: number; effect: ExpectedEffect }[]>();
  const rewards = new Map(facts.map(q => [q.id, effectsOf(q)]));
  for (const q of facts) for (const effect of rewards.get(q.id)!) {
    if (effect.kind === 'xp') gifts.set(effect.skill, [...(gifts.get(effect.skill) ?? []), { id: q.id, need: q.requirements.skills[effect.skill] ?? 0, effect }]);
  }
  // Projection objects are immutable search branches; identity avoids serializing the entire bank per candidate.
  const cache = new WeakMap<Projection, Map<string, ObjectiveEvaluation | null>>();
  const remainingCache = new WeakMap<Projection, CostExpression | null>(), shownCache = new WeakMap<Projection, CostExpression | null>(), openedStates = new Map<string, Projection>();
  const branchIds = new WeakMap<Projection, number>();
  let sequence = 0;
  function branch(p: Projection) {
    if (!branchIds.has(p)) branchIds.set(p, ++sequence);
    return branchIds.get(p)!;
  }
  const term = (time: Minutes | null, key: string): CostExpression => ({ known: time ?? noTime(), unresolved: time ? [] : [key] });
  const workKey = (quest: QuestFact, projection: Projection, step?: Step) => {
    const shared = step && adapters.sharedUnmeasuredWork?.(step, quest);
    return shared ? `shared-quest-work:${quest.id}:${step.id}:${shared}` : `quest-work:${quest.id}:branch${branch(projection)}`;
  };
  const level = (p: Projection, skill: string) => Math.max(p.levels?.[skill] ?? -1, levelOf(snapshot.player, skill) ?? -1);
  const points = (p: Projection) => projectedQuestPoints(snapshot, p, facts);

  function checkAction(quest: QuestFact, kind: 'VERIFY' | 'MANUAL_WAIT', title: string, predicate: string, stepId?: string): CandidateAction {
    return { id: `${quest.id}:${kind}:${predicate}`, goalId: quest.id, kind, title, feasibility: kind === 'VERIFY' ? 'UNKNOWN' : 'PREP_REQUIRED', ...(stepId ? { stepId } : {}),
      prerequisites: [], completionEvidence: [{ source: quest.source.url, snapshotRevision: snapshot.scope.snapshotRevision, predicate }],
      expectedEffects: [], time: null, gpCost: null, sourceIds: [quest.source.url], reasons: [title] };
  }
  const emptyCost = (): ActionCost => ({ prepare: noTime(), travel: noTime(), work: noTime(), banking: noTime(), exchange: noTime(), switching: noTime() });
  function check(quest: QuestFact, kind: 'VERIFY' | 'MANUAL_WAIT', title: string, predicate: string, stepId?: string): ObjectiveEvaluation {
    return { objectiveId: quest.id, activeAction: checkAction(quest, kind, title, predicate, stepId), cost: { ...emptyCost(), work: null },
      effects: [], confidence: 'UNKNOWN', hardBlocked: false };
  }
  /** The quest's manual requirements (Shield of Arrav's partner) neither confirmed by the player nor proven by the current stage. */
  const unconfirmed = (quest: QuestFact, evidence: QuestEvidence) => (quest.requirements.manual ?? []).filter(key => snapshot.manual[`${quest.id}:${key}`] !== true
    && !(snapshot.player.connected && evidence.state === 'IN_PROGRESS' && evidence.stepId && byStep.has(evidence.stepId)
      && questManualProof(byStep.get(evidence.stepId)!, key, instructionOf(snapshot, evidence.stepId), snapshot.combat?.gear?.inventory ?? null)));
  function evaluate(id: string, projection: Projection): ObjectiveEvaluation | null {
    if (!projection.scope || !acceptsDecision(snapshot.scope, projection.scope)) return null;
    const cached = cache.get(projection);
    if (cached?.has(id)) return cached.get(id)!;
    const quest = byId.get(id);
    if (!quest || projection.completed.has(id) || projection.invalidResources) return null;
    const evidence = snapshot.quests[id];
    let result: ObjectiveEvaluation;
    if (!evidence || evidence.state === 'UNKNOWN') {
      result = check(quest, 'VERIFY', `Read ${quest.id} in the quest journal`, `Quest state for ${quest.id} is verified`);
    } else if (evidence.state === 'IN_PROGRESS' && !evidence.stepId) {
      // A one-step quest's check points the game at that step: the plugin reads the stage there (questStages var) and the check resolves.
      result = check(quest, 'VERIFY', `Verify the current stage of ${quest.id}`, `Validated stage evidence for ${quest.id}`,
        quest.stepIds.length === 1 ? quest.stepIds[0] : undefined);
    } else if (evidence.state === 'IN_PROGRESS' && quest.resourceFlow?.partialDelivery && !canSupplyQuestDelivery(quest, snapshot.player, byStep.get(evidence.stepId!), instructionOf(snapshot, evidence.stepId))) {
      result = check(quest, 'VERIFY', `Verify the remaining deliveries for ${quest.id}`, 'Observed remaining hand-in quantity; never repurchase an unknown full delivery', evidence.stepId);
    } else if (quest.requirements.unparsed) {
      result = check(quest, 'VERIFY', `Review the source prerequisites of ${quest.id}`, 'Unmodelled source requirement verified');
    } else if (unconfirmed(quest, evidence).length) {
      result = check(quest, 'MANUAL_WAIT', `Confirm the ${unconfirmed(quest, evidence).join(' and ')} for ${quest.id}`, 'Manual quest requirement confirmed');
    } else if (quest.requirements.quests.some(id => !projection.completed.has(id))) {
      // Predecessors are their own macro candidates. No route mark or skip proves a quest prerequisite.
      const frontier = prerequisiteFrontier(graph, id, projection.completed);
      result = check(quest, 'MANUAL_WAIT', `Complete ${frontier.join(', ')} first`, `Quest prerequisites of ${id} completed`);
    } else if (quest.requirements.questPoints && !snapshot.questPoints.known) {
      result = check(quest, 'VERIFY', 'Read your quest points', 'Observed quest-point total');
    } else if (points(projection) !== null && quest.requirements.questPoints > points(projection)!) {
      result = check(quest, 'MANUAL_WAIT', `More quest points are needed for ${id}`, `Quest points >= ${quest.requirements.questPoints}`);
    } else {
      const at = evidence.stepId ? quest.stepIds.indexOf(evidence.stepId) : 0;
      const remaining = at < 0 ? [] : quest.stepIds.slice(at);
      const step = byStep.get(remaining[0]);
      result = step && adapters.waiting?.(step) ? check(quest, 'MANUAL_WAIT', `Come back when ${step.title} is ready`, `${step.id} is ready`, step.id)
        : step && remaining.every(id => byStep.has(id)) ? evaluateStep(quest, step, projection)
        : check(quest, 'VERIFY', 'The authored quest stage needs review', `Execution content for ${id} is available`);
    }
    const evaluations = cached ?? new Map<string, ObjectiveEvaluation | null>();
    evaluations.set(id, result);
    cache.set(projection, evaluations);
    return result;
  }

  function evaluateStep(quest: QuestFact, step: Step, projection: Projection): ObjectiveEvaluation {
    const now = (s: Step) => stepAtQuestCursor(s, instructionOf(snapshot, s.id)), { requirements } = now(step);
    const questSteps = remainingQuestSteps(quest, byStep, snapshot.quests[quest.id]).map(now);
    const targets = viaMelee(questSkillTargets(quest, questSteps), s => level(projection, s));
    const hardTargets = { ...quest.requirements.skills };
    for (const skill of Object.keys(hardTargets)) {
      const declarations = requirements?.filter(r => r.type === 'skill' && r.skill === skill) ?? [];
      if (declarations.length && declarations.every(r => r.type === 'skill' && r.when === 'during')) delete hardTargets[skill];
    }
    for (const requirement of requirements ?? []) if (requirement.type === 'skill' && requirement.when !== 'during') {
      hardTargets[requirement.skill] = Math.max(hardTargets[requirement.skill] ?? 0, requirement.min);
    }
    const hardMelee = viaMelee(hardTargets, s => level(projection, s));
    for (const skill of ['combat', 'hitpoints']) if (!(skill in hardMelee)) delete hardTargets[skill];
    Object.assign(hardTargets, hardMelee);
    const unknownSkill = Object.keys(hardTargets).find(skill => levelOf(snapshot.player, skill) === undefined);
    if (unknownSkill) return check(quest, 'VERIFY', `Read your ${unknownSkill} level`, `Observed ${unknownSkill} level`);
    const from = attackFirst(projection, targets, level(projection, 'attack'));
    const training = Object.entries(targets).map(([skill, target]) => {
      const current = projection.xp[skill];
      const met = level(projection, skill) >= target || (current !== undefined && current >= xpForLevel(target));
      return met ? noTime() : adapters.training(skill, target, from(skill));
    });
    const prepared = adapters.prepare(step, quest, snapshot, projection);
    const unchecked = quest.requirements.capabilities?.find(key => prepared.capabilities[key] !== 'met');
    if (unchecked && !prepared.action) return check(quest, 'VERIFY', `Verify ${unchecked} readiness for ${quest.id}`, `${unchecked} capability verified`);
    const missingSkills = Object.entries(hardTargets).filter(([skill, target]) => level(projection, skill) < target
      && (projection.xp[skill] === undefined || projection.xp[skill] < xpForLevel(target)));
    if (missingSkills.length && !prepared.action) return check(quest, 'VERIFY', `Prepare ${missingSkills.map(([skill, target]) => `${skill} ${target}`).join(', ')}`, 'A supported prerequisite training action is available');
    // Preparation may start while a capability is unverified, but its time is then unknown (the fight may need training), never cheap.
    const work = adapters.work(step, quest, projection), travel = adapters.travel(step, quest, projection), prepare = unchecked ? null : sumMinutes([prepared.minutes, ...training]);
    // The action is one step of the work left: with all of it on each step, the 8 steps of Dragon Slayer I took 3 h instead of 40 min.
    const left = quest.stepIds.length - Math.max(0, quest.stepIds.indexOf(step.id));
    const stepWork = work && { ...work, fast: work.fast / left, typical: work.typical / left, slow: work.slow / left };
    const action = prepared.action ?? {
      id: `${quest.id}:QUEST:${step.id}`, kind: 'QUEST' as const, goalId: quest.id, title: step.title, stepId: step.id,
      ...(prepared.executionStep ? { executionStep: prepared.executionStep } : {}),
      feasibility: 'READY' as const, prerequisites: [], completionEvidence: [{ source: 'RuneLite quest state', snapshotRevision: snapshot.scope.snapshotRevision,
        predicate: `${quest.id} is complete in the game` }], expectedEffects: effectsOf(quest), time: stepWork,
      gpCost: null, sourceIds: [quest.source.url], reasons: [`This is the next step of ${quest.id}`, ...prepared.reasons ?? []],
      ...(step.mapLocation ? { destination: { x: step.mapLocation.x, y: step.mapLocation.y, plane: step.mapLocation.plane } } : {}),
    };
    // Completing this macro also entails its prerequisite training. Later quests must not train that gap twice.
    const effects: ExpectedEffect[] = [...Object.entries(targets).map(([skill, level]) => ({ kind: 'skill-floor' as const, skill, level, afterSuccessOnly: true as const })),
      ...(prepared.resources == null ? [{ kind: 'resources-unknown' as const, source: quest.source.url, afterSuccessOnly: true as const,
        // A reviewed flow names what the quest hands in (Curse of the Empty Lord keeps the Ring of visibility); without one, any step item may go.
        items: quest.resourceFlow ? quest.resourceFlow.consumes.map(item => item.name)
          : questSteps.flatMap(s => (s.itemsRequired ?? []).flatMap(item => [item.nameEn, ...(item.anyOf ?? [])])) }]
        : prepared.resources.map(change => ({ kind: 'resources' as const, change, afterSuccessOnly: true as const }))), ...effectsOf(quest)];
    const comparisonCost = sumExpressions([term(prepare, `prepare:${quest.id}:branch${branch(projection)}`),
      term(travel, `travel:${quest.id}:branch${branch(projection)}`), term(work, workKey(quest, projection, step))]);
    return { objectiveId: quest.id, activeAction: action,
      cost: { prepare, travel, work,
        banking: noTime(), exchange: noTime(), switching: noTime() }, effects,
      ...(comparisonCost ? { comparisonCost } : {}),
      confidence: prepare && travel && work && !prepared.uncertain ? 'MEDIUM' : 'LOW', hardBlocked: false, ahead: prepared.ahead, wasted: prepared.wasted, fightTraining: prepared.fightTraining, together: prepared.together };
  }

  // Work, walks and preparation are the same for the ranking and the shown total.
  const workCache = new WeakMap<Projection, CostExpression | null>();
  function workTerms(projection: Projection, unfinished: readonly QuestFact[]): CostExpression | null {
    if (workCache.has(projection)) return workCache.get(projection)!;
    const terms = unfinished.flatMap(q => {
      const id = snapshot.quests[q.id]?.stepId ?? q.stepIds[0], step = byStep.get(id);
      return [term(step ? adapters.work(step, q, projection) : null, workKey(q, projection, step)),
        term(step ? adapters.travel(step, q, projection) : null, `remaining-travel:${q.id}:branch${branch(projection)}`)];
    });
    // A per-quest estimate from the current facts is the same in every branch, so a quest whose preparation is unknown cancels between alternatives.
    if (adapters.preparationOf) for (const q of unfinished) terms.push(term(adapters.preparationOf(q), `preparation:${q.id}`));
    else terms.push(term(adapters.remainingPreparation(unfinished, projection), `joint-preparation:branch${branch(projection)}`));
    const sum = sumExpressions(terms);
    workCache.set(projection, sum);
    return sum;
  }
  const measured = (cost: CostExpression | null): Minutes | null => (cost && !cost.unresolved.length ? cost.known : null);
  function remainingExpression(projection: Projection, shown = false): CostExpression | null {
    if (!projection.scope || !acceptsDecision(snapshot.scope, projection.scope) || projection.invalidResources) return null;
    const kept = shown ? shownCache : remainingCache;
    if (kept.has(projection)) return kept.get(projection)!;
    const unfinished = facts.filter(q => !projection.completed.has(q.id));
    const maximum: Record<string, number> = {};
    for (const q of unfinished) for (const [skill, target] of Object.entries(questSkillTargets(q, remainingQuestSteps(q, byStep, snapshot.quests[q.id])))) {
      maximum[skill] = Math.max(maximum[skill] ?? 0, target);
    }
    const terms = [workTerms(projection, unfinished)];
    // The observed levels split a combat target, so every branch of a turn asks for the same melee targets and reuses their forecasts.
    const targets = viaMelee(maximum, s => levelOf(snapshot.player, s) ?? level(projection, s));
    // Every order finishes these quests, so training left for later may use what they open and the XP they give before the level is
    // needed. Counted at today's spots, a 30 min quest before Perilous Moons (the Sulphur Naguas) looked 26 h slower.
    const after = projectSuccess(projection, unfinished.flatMap((q): ExpectedEffect[] => (shown
      ? rewards.get(q.id)!.filter(effect => effect.kind !== 'xp' || (q.requirements.skills[effect.skill] ?? 0) < (targets[effect.skill] ?? 100))
      : [{ kind: 'quest', questId: q.id, afterSuccessOnly: true }])));
    // Every order ends with the same quests done, so most rows share one state and its training times.
    // shortcut: items a row leaves over are not in the key, replace with the whole state if a shown total ever depends on them.
    const key = shown ? JSON.stringify([after.xp, after.levels, after.resources?.gp]) : '', opened = shown ? openedStates.get(key) ?? after : after;
    if (shown) openedStates.set(key, opened);
    const from = attackFirst(opened, targets, level(projection, 'attack'));
    for (const [skill, target] of Object.entries(targets)) {
      const xp = projection.xp[skill];
      // Herblore too is trained after Druidic Ritual: without it no order but the one that starts with it had a time.
      const at = shown ? from(skill) : projectSuccess(from(skill), (gifts.get(skill) ?? []).flatMap(gift => (gift.need < target && !projection.completed.has(gift.id) ? [gift.effect] : [])));
      const time = level(projection, skill) >= target || (xp !== undefined && xp >= xpForLevel(target)) ? noTime() : adapters.training(skill, target, at);
      terms.push(term(time, `training:${skill}:${target}:branch${branch(projection)}`));
    }
    const expression = sumExpressions(terms);
    kept.set(projection, expression);
    return expression;
  }

  return { objectiveIds: facts.map(q => q.id), evaluate,
    prerequisitesFor(id, projection) {
      const quest = byId.get(id);
      if (!quest) return [];
      const frontier = prerequisiteFrontier(graph, id, projection.completed);
      if (!frontier.includes(id)) return frontier;
      const qp = points(projection);
      if (qp !== null && quest.requirements.questPoints > qp) {
        return facts.filter(q => q.id !== id && !projection.completed.has(q.id) && q.rewards.questPoints > 0).map(q => q.id);
      }
      return [id];
    },
    remaining: projection => measured(remainingExpression(projection)), remainingShown: projection => measured(remainingExpression(projection, true)), remainingExpression };
}
