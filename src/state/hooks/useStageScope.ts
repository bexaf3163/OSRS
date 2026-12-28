import { useMemo } from 'react';
import type { Step } from '../../types';
import { useBridge } from '../bridge';
import { useReadiness } from '../readinessContext';
import { scopeReadiness, stageScope, type StageScope } from '../../domain/quests/stageScope';
import { cursorFromValues, type QuestInstruction } from '../../domain/quests/questCursor';
import { questCatalogue } from '../../domain/planning/catalogue';
import type { StepReadiness } from '../../domain/readiness/readiness';

/** Where a quest goes on: the line the game follows now (live), or the stage of a started quest while the game follows another step. */
export function useQuestCursor(step: Step): { cursor: QuestInstruction | null; live: boolean } {
  const { questInstruction, questStates, state, inGame, activeStepId } = useBridge();
  return useMemo(() => {
    if (state !== 'online' || !inGame) return { cursor: null, live: false };
    if (activeStepId === step.id && questInstruction) return { cursor: questInstruction, live: true };
    // Dragon Slayer I has 8 steps on one variable, which does not tell the step.
    const alone = questCatalogue.some((quest) => quest.stepIds.length === 1 && quest.stepIds[0] === step.id);
    return { cursor: alone ? cursorFromValues(step, questStates?.values?.[step.id]) : null, live: false };
  }, [step, questInstruction, questStates, state, inGame, activeStepId]);
}

/** The stage scope of this step, only while the game tells the quest's stage (the same condition as "What to do now"). */
export function useStageScope(step: Step): StageScope | null {
  const { cursor } = useQuestCursor(step);
  return useMemo(() => stageScope(step, cursor), [step, cursor]);
}

/** A step's readiness without the quest items its current stage does not ask for; everything else is the shared engine's answer. */
export function useScopedReadiness(step: Step | null): StepReadiness | null {
  const r = useReadiness(step);
  const scope = useStageScope(step ?? EMPTY);
  return useMemo(() => (r ? scopeReadiness(r, step ? scope : null) : null), [r, scope, step]);
}

const EMPTY = { id: '' } as Step;
