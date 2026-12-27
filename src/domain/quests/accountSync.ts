// Account sync only offers goals directly proved by current quest/level facts.
// Ownership and carryover goals need separate evidence and remain unverified here.

import type { PlayerStats, Progress, Step } from '../../types';
import { isClosed } from './next-step';
import type { ObservedQuestState } from '../player/questObservation';

export interface SyncCandidate {
  step: Step;
  /** Why it can be ticked: "quest complete", "all levels reached". */
  why: string;
}

const START = ' (the start only)';
/** The whole quest of a step or goal that only starts it ("Legends' Quest (the start only)"); null for any other. */
export const wholeQuest = (title: string): string | null => (title.endsWith(START) ? title.slice(0, -START.length) : null);

/** The quest name as a comparison key: case, apostrophes and punctuation do not matter. */
export const questKey = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '');

export function syncCandidates(steps: readonly Step[], p: Progress, questsDone: readonly string[] | null, levels: PlayerStats | null): SyncCandidate[] {
  const done = new Set((questsDone ?? []).map(questKey));
  const out: SyncCandidate[] = [];
  for (const step of steps) {
    if (isClosed(p, step.id)) continue;
    const t = step.inGame?.completionTrigger;
    if (!t || t.items?.length || (t.type === 'SKILL_LEVEL' && step.carryover?.length)) continue;
    const levelsMet = (goals: NonNullable<typeof t.levels>) => !!levels && goals.every(l =>
      Number.isFinite(levels[l.skill]) && levels[l.skill] >= l.level);
    if (t.type === 'QUEST_COMPLETED' && t.questName && done.has(questKey(t.questName))) {
      out.push({ step, why: `quest ${t.questName} complete` });
    } else if (t.type === 'VARBIT_CHANGED' && done.has(questKey(wholeQuest(step.title) ?? ''))) {
      out.push({ step, why: `quest ${wholeQuest(step.title)} complete` });
    } else if (t.type === 'SKILL_LEVEL' && t.levels?.length && levelsMet(t.levels)) {
      out.push({ step, why: 'the required levels are already reached' });
    }
  }
  return out;
}

/** Steps marked done whose quest the game reads as not started or in progress: the game is the truth, so these marks come off. A quest the game could not read (UNKNOWN) keeps its mark. */
export function contradictedMarks(steps: readonly Step[], p: Progress, states: Readonly<Record<string, ObservedQuestState>>): Step[] {
  return steps.filter((step) => p.steps[step.id] === 'done' && gameReadsOpen(step, states));
}

/** The step finishes a quest that the game reads as not started or in progress. */
export function gameReadsOpen(step: Step, states: Readonly<Record<string, ObservedQuestState>>): boolean {
  const t = step.inGame?.completionTrigger;
  if (t?.type !== 'QUEST_COMPLETED' || !t.questName) return false;
  const name = questKey(t.questName);
  return Object.entries(states).some(([q, s]) => (s === 'NOT_STARTED' || s === 'IN_PROGRESS') && questKey(q) === name);
}

/**
 * Steps BEFORE the furthest step that is closed or confirmed by the game and that the game can neither confirm nor deny:
 * no in-game signal (setting up the client, banking, buying) or only items (they were used or sold on the way). They are
 * offered separately and honestly labelled as unverified. A step whose quest or levels the game says are NOT done is never
 * offered: the game contradicts it.
 */
export function earlierUnverified(
  steps: readonly Step[],
  p: Progress,
  confirmed: readonly SyncCandidate[],
  questsDone: readonly string[] | null,
  levels: PlayerStats | null,
): SyncCandidate[] {
  if (questsDone === null) return [];
  const taken = new Set(confirmed.map((c) => c.step.id));
  let frontier = -1;
  steps.forEach((s, i) => { if (taken.has(s.id) || isClosed(p, s.id)) frontier = i; });
  const done = new Set(questsDone.map(questKey));
  const out: SyncCandidate[] = [];
  steps.forEach((step, i) => {
    if (i >= frontier || taken.has(step.id) || isClosed(p, step.id)) return;
    const t = step.inGame?.completionTrigger;
    if (t?.type === 'QUEST_COMPLETED' && t.questName && !done.has(questKey(t.questName))) return;
    if (t?.type === 'SKILL_LEVEL' && t.levels?.length && levels && !t.levels.every((l) => (levels[l.skill] ?? 0) >= l.level)) return;
    out.push({ step, why: 'the game has no signal for it, and you are already past it' });
  });
  return out;
}
