import type { QuestStages, QuestVar, Step, StepItemRequirement } from '../../types';
import type { GearItem } from '../../services/runeliteBridge';
import { nameKey } from '../items/itemKey';
import { entryFoodStep } from './loadoutPhase';
import { isOutOfStage, stageScope } from './stageScope';

export interface QuestInstruction {
  stepId: string; stageAt: number; lineIndex: number; peeking: boolean;
  /** What the quest still takes of the items it counts itself (QuestStages.counts). */
  left?: Readonly<Record<string, number>>;
  /** The items picked for this player (QuestStages.asked). */
  asked?: readonly StepItemRequirement[];
  /** The words picked for this player, by their place in QuestStages.told. */
  told?: readonly (string | null)[];
}

/** What the plugin reads of a started quest: its stage, then what its counts go by. */
export const questVars = ({ var: [kind, id], counts, told, asked }: QuestStages): QuestVar[] =>
  [{ [kind]: id }, ...Object.values(counts ?? {}).flatMap((count) => count.vars), ...(told ?? []).flatMap((t) => t.vars), ...(asked ? [asked.said, ...asked.vars] : [])];

/** What the plugin's values of questVars tell beside the stage. */
export const questValues = (step: Step, values: readonly number[] | undefined): Pick<QuestInstruction, 'left' | 'asked' | 'told'> => {
  const left = countsLeft(step, values), asked = itemsAsked(step, values), told = wordsTold(step, values);
  return { ...(left ? { left } : {}), ...(asked ? { asked } : {}), ...(told ? { told } : {}) };
};

function itemsAsked(step: Step, values: readonly number[] | undefined): QuestInstruction['asked'] {
  const asked = step.questStages?.asked;
  if (!asked || values?.length !== questVars(step.questStages!).length) return undefined;
  const [said, ...places] = values.slice(-asked.vars.length - 1);
  return said! > 0 ? places.flatMap((place) => asked.items[place] ?? []) : undefined;
}

function wordsTold(step: Step, values: readonly number[] | undefined): QuestInstruction['told'] {
  const { told, counts } = step.questStages ?? {};
  if (!told || values?.length !== questVars(step.questStages!).length) return undefined;
  let at = 1 + Object.values(counts ?? {}).reduce((n, count) => n + count.vars.length, 0);
  return told.map(({ vars, words }) => {
    const read = values.slice(at, at += vars.length), picked = read.map((v) => words[v]);
    return picked.every(Boolean) && (read.length < 2 || vars[0]!.said || new Set(read).size > 1) ? picked.join(', ') : null;
  });
}

/** The step with the items picked for this player, in its list, its stage and its lines. */
export function withAsked(step: Step, items: QuestInstruction['asked']): Step {
  const { asked, stages } = step.questStages ?? {};
  if (!asked || !items?.length) return step;
  const names = items.map((item) => item.nameEn), text = (t: string) => t.replace(asked.say, `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
  return {
    ...step, itemsRequired: [...(step.itemsRequired ?? []), ...items],
    questStages: { ...step.questStages!, stages: stages!.map((stage) => (stage.at !== asked.at ? stage : {
      ...stage, items: [...(stage.items ?? []), ...items.map((item) => ({ name: item.nameEn, id: item.wikiItemId, where: item.howToGet }))],
      do: stage.do.map((line) => ({ ...line, t: text(line.t), ...(line.s ? { s: text(line.s) } : {}) })),
    })) },
  };
}

/** What the quest still takes of its counted items, by the plugin's values of questVars. */
export function countsLeft(step: Step, values: readonly number[] | undefined): QuestInstruction['left'] {
  const counts = Object.entries(step.questStages?.counts ?? {});
  if (!values || !counts.length || values.length !== questVars(step.questStages!).length) return undefined;
  let at = 1;
  return Object.fromEntries(counts.map(([key, { from, of = from, vars }]) => {
    const read = values.slice(at, at += vars.length);
    const left = vars[0].said ? (read[0] < 0 ? from : read[0]) : from - read.reduce((a, b) => a + b, 0);
    return [key, Math.max(0, Math.min(of, left))];
  }));
}

const linesOf = (step: Step, cursor: QuestInstruction | null) => (cursor?.stepId === step.id ? step.questStages?.stages.find((s) => s.at === cursor.stageAt)?.do ?? [] : []);

/** The share of a quest's lines that lie behind the cursor. */
export function linesDone(step: Step, cursor: QuestInstruction | null): number {
  if (!linesOf(step, cursor).length) return 0;
  const count = (stages: QuestStages['stages']) => stages.reduce((n, s) => n + s.do.length, 0), { stages } = step.questStages!;
  return (count(stages.filter((s) => s.at < cursor!.stageAt)) + cursor!.lineIndex) / count(stages);
}

/** Where a started quest goes on: the tile of the current line, else the step's own place. */
export function placeAt(step: Step, cursor: QuestInstruction | null): { x: number; y: number; plane: number } | undefined {
  const at = linesOf(step, cursor)[cursor?.lineIndex ?? 0]?.at;
  return at ? { x: at[0], y: at[1], plane: at[2] } : step.mapLocation;
}

/** A line with the numbers still due, as the plugin shows it (TargetStages.count): after 28 essence Drezel is brought "22 unnoted". */
export function countedText(text: string, step: Step, { left, told }: Pick<QuestInstruction, 'left' | 'told'>): string {
  told?.forEach((words, i) => { if (words) text = text.replace(step.questStages!.told![i]!.say, words); });
  for (const [key, { from, of = from, say }] of Object.entries(left ? step.questStages?.counts ?? {} : {})) {
    for (const words of say ?? []) text = text.replace(words, words.replace(/\d+/, (n) => String(Math.max(0, Number(n) - of + left![key]))));
  }
  return text;
}

/** A started quest that the game does not follow now: the first line of the stage its variable tells. */
export function cursorFromValues(step: Step, values: readonly number[] | undefined): QuestInstruction | null {
  const stage = values?.length ? step.questStages?.stages.filter((s) => s.at <= values[0]).sort((a, b) => b.at - a.at)[0] : undefined;
  return stage ? validatedQuestCursor(step, { stepId: step.id, stageAt: stage.at, lineIndex: 0, peeking: false, ...questValues(step, values) }) : null;
}

export function parseQuestInstruction(raw: unknown): QuestInstruction | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.stepId !== 'string' || !value.stepId || value.stepId.length > 100 || !Number.isSafeInteger(value.stageAt)
    || !Number.isSafeInteger(value.lineIndex) || (value.stageAt as number) < 0 || (value.lineIndex as number) < 0 || typeof value.peeking !== 'boolean') return null;
  return { stepId: value.stepId, stageAt: value.stageAt as number, lineIndex: value.lineIndex as number, peeking: value.peeking };
}

/** A display peek or a coordinate outside authored execution content is not game-stage evidence. */
export function validatedQuestCursor(step: Step, raw: unknown): QuestInstruction | null {
  const cursor = parseQuestInstruction(raw);
  return cursor && !cursor.peeking && cursor.stepId === step.id
    && step.questStages?.stages.find(stage => stage.at === cursor.stageAt)?.do[cursor.lineIndex] ? { ...cursor, left: (raw as QuestInstruction).left, asked: (raw as QuestInstruction).asked, told: (raw as QuestInstruction).told } : null;
}

/** Branch-local proof only: a later numeric stage in another branch proves nothing about a partner or other manual requirement. */
export function questManualProof(step: Step, requirement: string, cursor: QuestInstruction | null, inventory: readonly GearItem[] | null): boolean {
  const validated = validatedQuestCursor(step, cursor);
  if (!validated || !inventory) return false;
  const key = step.questStages!.stages.find(stage => stage.at === validated.stageAt)!.do[validated.lineIndex].k;
  return !!key && !!step.questStages?.manualProofs?.some(proof => proof.requirement === requirement && !!proof.source && proof.atLines.includes(key)
    && inventory.some(item => item.id === proof.carriedId && !item.noted && Number.isSafeInteger(item.count ?? 1) && (item.count ?? 1) > 0));
}

/** Inherit current-line entry guards and consumed-item scoping without modifying authored IDs or the saved walkthrough. */
export function stepAtQuestCursor(step: Step, cursor: QuestInstruction | null): Step {
  if (!validatedQuestCursor(step, cursor)) return step;
  const entry = entryFoodStep(withAsked(step, cursor!.asked), cursor), scope = stageScope(entry, cursor);
  const stillNeeded = (foe: string) => {
    const declarations = step.questStages!.encounters?.filter(encounter => encounter.foe === foe);
    if (!declarations?.length) {
      const last = step.questStages!.foesUntil?.[foe];
      // Unclassified content is never silently made safe.
      return !last || last[0] > cursor!.stageAt || (last[0] === cursor!.stageAt && last[1] >= cursor!.lineIndex);
    }
    return declarations.some(encounter => {
      const positions = step.questStages!.stages.flatMap(stage => stage.do.flatMap((line, index) => line.k === encounter.throughLine ? [{ at: stage.at, index }] : []));
      return !positions.length || positions.some(position => position.at > cursor!.stageAt || (position.at === cursor!.stageAt && position.index >= cursor!.lineIndex));
    });
  };
  const foes = entry.foes?.filter(stillNeeded), threats = entry.threats?.filter(stillNeeded);
  const changed = foes?.length !== entry.foes?.length || threats?.length !== entry.threats?.length;
  if (!scope && !changed) return entry;
  // The levels asked for the fights go with the last of them; the quest's own ones stay in its facts (Ranged 61 at the last talk of Secrets of the North).
  const won = changed && !foes?.length && !threats?.length && entry.requirements;
  return { ...entry, ...(changed ? { foes, threats } : {}), ...(won ? { requirements: won.filter(r => r.type !== 'skill' || r.when !== 'start') } : {}),
    ...(scope ? { itemsRequired: entry.itemsRequired?.filter(item => !isOutOfStage(scope, item.nameEn))
      .map(item => ({ ...item, amount: scope.left.get(nameKey(item.nameEn)) ?? item.amount })),
      goalItemsRequired: entry.goalItemsRequired?.filter(item => !isOutOfStage(scope, item.nameEn)) } : {}) };
}
