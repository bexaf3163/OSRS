import { questFactsJson } from '../../data';
import type { GameMode, Step } from '../../types';
import type { QuestInstruction } from '../../services/runeliteBridge';
import type { PlanningSnapshot, Projection, QuestEvidence } from './contracts';
import type { QuestObservation } from '../player/questObservation';
import { nameKey } from '../items/itemKey';
import { currentBankView } from '../player/playerState';
import type { PlayerState } from '../player/playerState';
import { consumeMaterialStock } from '../player/materialStock';
import type { Progress } from '../../types';
import { isClosed } from '../quests/next-step';
import { isOutOfStage, stageScope } from '../quests/stageScope';
import { wholeQuest } from '../quests/accountSync';
import { methodsFor } from '../training/trainingRouter';

export interface QuestFact {
  id: string;
  stepIds: readonly string[];
  members: boolean;
  requirements: { skills: Readonly<Record<string, number>>; questPoints: number; quests: readonly string[]; text: string;
    manual?: readonly string[]; capabilities?: readonly string[]; unparsed?: string | null };
  rewards: { questPoints: number; xp: Readonly<Record<string, number>>;
    /** Direct immediate cash only; null/absent is unmodelled, never a chest, later claim or expected sale. */
    coins?: number | null };
  /** Reviewed physical inputs and guaranteed gifts, tied to this source revision. Unknown quests keep this null/absent. */
  resourceFlow?: {
    consumes: readonly { name: string; count: number; anyOf?: readonly string[] }[];
    receives: readonly { name: string; count: number; when: 'start' | 'complete' }[];
    /** Needed only when gathering the delivery locally, not when using owned/bought finished inputs. */
    acquisitionTools?: readonly string[];
    /** Potential returns are not counted as stock; only these item totals lose certainty. */
    uncertainReceipts?: readonly string[];
    /** Held at completion (the quest needs it held), so at least one is owned; a giver may reuse an existing one. */
    ensures?: readonly string[];
    /** Quest-local exchanges whose exact internal timing/quantities are not a reusable stock guarantee. */
    unknownItems?: readonly string[];
    /** A whole-quest boundary flow does not describe an arbitrary resumed stage. */
    fromStartOnly?: boolean;
    /** Without an observed remaining quantity, an in-progress partial hand-in has no exact remaining cost. */
    partialDelivery: boolean;
  } | null;
  length: string | null;
  source: { url: string; revision: number; retrievedAt: string };
}
// Quests the plan needs first though the Wiki card does not list them. The mithril dragons need the Anti-dragon shield, which is worn
// only once Dragon Slayer I has started (https://oldschool.runescape.wiki/w/Anti-dragon_shield); without it the quest had no time.
const GEAR_QUESTS: Record<string, readonly string[]> = { 'Barbarian Training': ['Dragon Slayer I'] };
/** The quests every method of a skill needs: Herblore opens with Druidic Ritual, the other skills with none. */
export function skillQuests(skill: string): string[] {
  const needs = methodsFor(skill).filter((m) => m.kind === 'method').map((m) => (m.needs ?? []).flatMap((n) => (n.type === 'quest' ? [n.quest] : [])));
  return (needs[0] ?? []).filter((quest) => needs.every((list) => list.includes(quest)));
}
const FACTS = questFactsJson.items as unknown as readonly QuestFact[];
export const questCatalogue: readonly QuestFact[] = FACTS.map(q => {
  // The Dig Site needs Herblore 10, so Druidic Ritual comes first too.
  // Its start, when that is a goal of its own (Fairytale II for the fairy rings), comes before the whole quest.
  const start = FACTS.filter(f => f.id === `${q.id} (the start only)`).map(f => f.id);
  const first = [...start, ...GEAR_QUESTS[q.id] ?? [], ...Object.keys(q.requirements.skills).flatMap(skillQuests)].filter(id => !q.requirements.quests.includes(id));
  return first.length ? { ...q, requirements: { ...q.requirements, quests: [...q.requirements.quests, ...first] } } : q;
});

const prerequisitesOf = new Map<string, ReadonlySet<string>>();
/** Every prerequisite of a quest, however deep, by name key: the quests finished before it is reached. */
export function questPrerequisites(id: string): ReadonlySet<string> {
  const cached = prerequisitesOf.get(id);
  if (cached) return cached;
  const out = new Set<string>();
  const visit = (quest: string) => {
    for (const r of questCatalogue.find((q) => q.id === quest)?.requirements.quests ?? []) if (!out.has(nameKey(r))) out.add(nameKey(r)), visit(r);
  };
  visit(id);
  prerequisitesOf.set(id, out);
  return out;
}

/** What every unfinished prerequisite of a quest, however deep, gives or leaves held (reviewed flows only). */
export function prerequisiteKeepsakes(id: string, done: (id: string) => boolean): string[] {
  const seen = new Set<string>(), out: string[] = [];
  const visit = (quest: string) => {
    for (const r of questCatalogue.find(q => q.id === quest)?.requirements.quests ?? []) {
      if (done(r) || seen.has(r)) continue;
      seen.add(r);
      visit(r);
      const flow = questCatalogue.find(q => q.id === r)?.resourceFlow;
      out.push(...(flow?.ensures ?? []), ...(flow?.receives ?? []).map(item => item.name));
    }
  };
  visit(id);
  return out;
}

/** What the quest still takes from its cursor on; without a cursor that is everything. */
export function remainingHandIns(quest: QuestFact, step: Step | undefined, cursor: QuestInstruction | null) {
  const scope = step ? stageScope(step, cursor) : null;
  return (quest.resourceFlow?.consumes ?? []).filter(item => !isOutOfStage(scope, item.name))
    .map(item => ({ ...item, count: Math.min(item.count, scope?.left.get(nameKey(item.name)) ?? item.count) }));
}
/** Sufficient physical stock for every hand-in that may be partly delivered: one with no known line, or one the quest takes in portions.
 * Any other hand-in still ahead of the cursor is whole. Does not infer how much was already delivered. */
export function canSupplyQuestDelivery(quest: QuestFact, state: PlayerState, step?: Step, cursor: QuestInstruction | null = null): boolean {
  const doubtful = remainingHandIns(quest, step, cursor).filter(item => {
    const key = nameKey(item.name), rows = step?.questStages?.until?.[key];
    if (cursor?.left?.[key] !== undefined) return false;
    return !cursor || !rows || (step!.questStages!.portions?.includes(key) && rows.some(([at]) => at === cursor.stageAt));
  });
  return Boolean(quest.resourceFlow && consumeMaterialStock(currentBankView(state), doubtful) !== null);
}

/** Conditional quest points are shared by prerequisite and acquisition forecasts; never a replacement for observed QP. */
export function projectedQuestPoints(snapshot: PlanningSnapshot, projection: Projection, catalogue: readonly QuestFact[] = questCatalogue): number | null {
  if (!snapshot.questPoints.known) return null;
  return snapshot.questPoints.value + catalogue.filter(quest => projection.completed.has(quest.id) && snapshot.quests[quest.id]?.state !== 'COMPLETED')
    .reduce((total, quest) => total + quest.rewards.questPoints, 0);
}

/** Only validated game stage evidence removes earlier quest parts from future cost. */
/**
 * Optional quests the player closed in the route (its steps marked done or skipped: "the quest is green, or knowingly skipped"), that the
 * game does not count complete and no other unfinished quest needs (Shield of Arrav without a partner). They are not objectives; removing
 * the mark brings the quest back. Never a completion: quest points and prerequisites still come from the game.
 */
export function setAsideQuests(catalogue: readonly QuestFact[], steps: readonly Step[], progress: Progress, quests: Readonly<Record<string, Pick<QuestEvidence, 'state'>>>): Set<string> {
  const byId = new Map(steps.map(step => [step.id, step]));
  // Only quests on this route count: a Members quest (Heroes' Quest) does not hold Shield of Arrav open on the F2P route.
  const open = catalogue.filter(quest => quests[quest.id]?.state !== 'COMPLETED' && quest.stepIds.some(id => byId.has(id)));
  return new Set(open.filter(quest => quest.stepIds.length > 0 && quest.stepIds.every(id => byId.get(id)?.optional && isClosed(progress, id))
    && !open.some(other => other.requirements.quests.includes(quest.id))).map(quest => quest.id));
}

/** Every quest of the mode complete in the game, waiting on a check (`waiting`) or set aside in the route: the skill checkpoints come
 *  next, naming the optional quest left. */
export function modeQuestsDone(mode: GameMode, steps: readonly Step[], progress: Progress, evidence: Readonly<Record<string, Pick<QuestEvidence, 'state'>>>,
  waiting: string | null = null): { done: boolean; optional: string | null } {
  const aside = setAsideQuests(questCatalogue, steps, progress, evidence), own = questCatalogue.filter(q => mode === 'members' || !q.members);
  return { done: own.every(q => evidence[q.id]?.state === 'COMPLETED' || q.id === waiting || aside.has(q.id)),
    optional: waiting ?? own.find(q => aside.has(q.id))?.id ?? null };
}

export function remainingQuestSteps(quest: QuestFact, steps: ReadonlyMap<string, Step>, evidence?: QuestEvidence): Step[] {
  const at = evidence?.state === 'IN_PROGRESS' && evidence.stepId ? quest.stepIds.indexOf(evidence.stepId) : 0;
  return quest.stepIds.slice(Math.max(0, at)).flatMap(id => { const step = steps.get(id); return step ? [step] : []; });
}

/** Wiki minima plus the selected execution strategy; a low article minimum cannot erase a pillar/tool strategy. */
export function questSkillTargets(quest: QuestFact, remaining: readonly Step[]): Readonly<Record<string, number>> {
  const targets = { ...quest.requirements.skills };
  for (const step of remaining) for (const requirement of step.requirements ?? []) if (requirement.type === 'skill') {
    targets[requirement.skill] = Math.max(targets[requirement.skill] ?? 0, requirement.min);
  }
  return targets;
}

/** Reviewed deliveries replace a historical gathering strategy's spare quantities and entry kit, not its walkthrough or IDs. */
export function questPreparationSteps(steps: readonly Step[], quest: QuestFact, evidence?: QuestEvidence): Step[] {
  const flow = quest.resourceFlow;
  if (!flow || !steps.length || (flow.fromStartOnly && evidence?.state === 'IN_PROGRESS')) return [...steps];
  const consumed = new Set(flow.consumes.map(item => nameKey(item.name)));
  const tools = new Set(flow.acquisitionTools?.map(nameKey));
  const declared = steps.flatMap(step => step.itemsRequired ?? []);
  const result: Step[] = steps.map(step => ({ ...step,
    itemsRequired: step.itemsRequired?.filter(item => !consumed.has(nameKey(item.nameEn)) && !tools.has(nameKey(item.nameEn))), goalItemsRequired: undefined }));
  result[0] = { ...result[0], itemsRequired: [...result[0].itemsRequired ?? [], ...flow.consumes.map(item => {
    const original = declared.find(row => nameKey(row.nameEn) === nameKey(item.name));
    return { ...original, nameEn: item.name, amount: item.count, howToGet: original?.howToGet ?? '', inStep: false,
      anyOf: item.anyOf ? [...item.anyOf] : undefined, heals: undefined, equip: undefined, totalAmount: undefined };
  })] };
  return result;
}

/** Retain authored intra-quest order/content, replace only inferred global shopping/training/quest order. */
export function questExecutionSteps(steps: readonly Step[], catalogue: readonly QuestFact[] = questCatalogue, evidence?: PlanningSnapshot['quests']): Step[] {
  const byId = new Map(steps.map(step => [step.id, step]));
  const prepared = new Map(catalogue.flatMap(quest => questPreparationSteps(quest.stepIds.flatMap(id => byId.get(id) ?? []), quest, evidence?.[quest.id])).map(step => [step.id, step]));
  const questForStep = new Map(catalogue.flatMap(q => q.stepIds.map((id, index) => [id, { quest: q, index }] as const)));
  const completion = new Map(catalogue.map(q => [q.id, q.stepIds[q.stepIds.length - 1]]));
  return steps.map(original => {
    const step = prepared.get(original.id) ?? original;
    const entry = questForStep.get(step.id);
    if (!entry) return step;
    const { quest, index } = entry;
    const requires = index ? [quest.stepIds[index - 1]] : quest.requirements.quests.map(id => completion.get(id)).filter((id): id is string => !!id);
    const requirements = [...step.requirements ?? []];
    for (const [skill, min] of Object.entries(quest.requirements.skills)) {
      if (!requirements.some(r => r.type === 'skill' && r.skill === skill && r.min >= min)) requirements.push({ type: 'skill', skill, min });
    }
    for (const requiredQuest of quest.requirements.quests) if (!requirements.some(r => r.type === 'quest' && r.quest === requiredQuest)) requirements.push({ type: 'quest', quest: requiredQuest });
    return { ...step, requires, minQp: quest.requirements.questPoints,
      requirements };
  });
}

/** Completion, global started state and validated local cursor are separate facts. `reached`: the game's trigger closed the step. */
export function questEvidence(catalogue: readonly QuestFact[], observation: QuestObservation | null,
  completed: readonly string[] | null, instruction: QuestInstruction | null, reached: (stepId: string) => boolean = () => false,
  cursors: Readonly<Record<string, QuestInstruction>> = {}): Record<string, QuestEvidence> {
  const done = completed ? new Set(completed.map(nameKey)) : null;
  const states = new Map(Object.entries(observation?.states ?? {}).map(([id, state]) => [nameKey(id), state]));
  return Object.fromEntries(catalogue.map(quest => {
    // The game knows only the whole quest: started is enough for a started-only goal, unless its step waits for a later stage (the fairy rings).
    const start = wholeQuest(quest.id), name = nameKey(start ?? quest.id);
    const whole = states.get(name) ?? (done?.has(name) ? 'COMPLETED' : 'UNKNOWN');
    const state = start && whole === 'IN_PROGRESS' && reached(quest.stepIds[0]) ? 'COMPLETED' : whole;
    if (start && state === 'IN_PROGRESS') return [quest.id, { state, source: 'RuneLite quest state', stepId: quest.stepIds[0] }];
    const cursor = state === 'IN_PROGRESS' && instruction && !instruction.peeking && quest.stepIds.includes(instruction.stepId) ? instruction.stepId
      : state === 'IN_PROGRESS' ? quest.stepIds.find(id => cursors[id]) : undefined;
    return [quest.id, { state, source: observation ? `RuneLite quest observation ${observation.sessionId}:${observation.revision}` : 'RuneLite completed-quest list',
      ...(cursor ? { stepId: cursor } : {}) }];
  }));
}
