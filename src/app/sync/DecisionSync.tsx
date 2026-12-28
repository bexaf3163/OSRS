// The game shows the committed Decision's step (v14). A step the player follows in the game stays while it belongs to the
// Decision's objective, or its quest has started, or the plugin confirms the player inside it; a leftover step of another
// quest, a closed one or none is replaced by the Decision's open step, sent once.
// Before 2.82.1 any open game step stayed, so a step left from the old route order outranked the planner.
import { useEffect, useMemo, useRef } from 'react';
import { questCatalogue } from '../../domain/planning/catalogue';
import { startedQuestVars } from '../../domain/planning/snapshot';
import { decisionWatch } from '../../domain/planning/watch';
import { stepById } from '../../data';
import { afterText, firstAction } from '../../domain/prep/prepEnvelope';
import { methodOf } from '../../domain/economy/funding/work';
import { useBridge } from '../../state/bridge';
import { useStore } from '../../state/store';
import { decisionStep, followedSteps, objectiveSteps, plannerOrder, useDecision } from '../../state/decision';
import { isClosed } from '../../domain/quests/next-step';
import { stepResendKey } from '../../domain/combat/foodPlan';
import { jobVars } from '../../domain/training/job';
import { useTrackedTraining } from '../../state/readinessContext';
import type { AssignedVar } from '../../types';

export function DecisionSync() {
  const { inGame, activeStepId, pointInGame, clear, setPrepPart, questStates, questInstruction } = useBridge();
  const { progress, steps } = useStore();
  const decision = useDecision();
  const decided = decisionStep(decision, steps);
  const training = !!decided && decided.id === decision?.activeAction.trainingStep?.id;
  // SkillSync sends the skill the player follows, whose objective is the training itself.
  const step = training && decision!.objectiveId.startsWith('training:') ? null : decided;
  // A training step's amounts change with every action: useStepFollow sends those, here only the step counts.
  const executionKey = training && step ? step.id : step ? JSON.stringify([step.id, stepResendKey(step), step.itemsRequired, step.pacing]) : null;
  const id = decision?.activeAction.id ?? null;
  const objectiveId = decision?.objectiveId ?? null;
  const watch = useMemo(() => decisionWatch(steps, progress), [steps, progress]);
  const tracked = useTrackedTraining()?.step;
  const work = JSON.stringify(Object.fromEntries([decided, tracked].flatMap(s => { const vars = s && jobVars(s); return vars ? [[s.id, vars]] : []; })));
  const quests = useMemo(() => ({ ...startedQuestVars(questCatalogue, questStates ?? null, stepById), ...JSON.parse(work) as Record<string, AssignedVar[]> }), [questStates, work]);
  // The snapshot names the Decision it carries out, so the plugin can tell a superseded action from the current one.
  // The title goes too: with no route step (a quest-journal check) the HUD shows it instead of nothing.
  const title = decision?.activeAction.title.slice(0, 200);
  const first = useMemo(() => firstAction(decision?.activeAction, decided?.id, methodOf(decision?.activeAction?.sourceIds)), [decision, decided?.id]);
  const order = useMemo(() => afterText(plannerOrder(decision, progress)), [decision, progress]);
  // A step of another quest that the player follows has another end.
  const after = activeStepId && (activeStepId === decided?.id || objectiveSteps(decision).has(activeStepId)) ? order : undefined;
  useEffect(() => { setPrepPart('decision', id && objectiveId ? { id, objectiveId, watch, quests, ...(title ? { title } : {}), ...(first ? { first } : {}), ...(after ? { after } : {}) } : null); }, [id, objectiveId, watch, quests, title, first, after, setPrepPart]);
  const sent = useRef<string | null>(null);
  useEffect(() => {
    if (!inGame) { sent.current = null; return; }
    // The game keeps a step of the objective, a started quest or a confirmed position; a leftover step is replaced.
    const changedKit = !!step && (training || !!decision?.activeAction.executionStep) && (activeStepId !== step?.id || sent.current !== executionKey);
    if (!changedKit && activeStepId !== null && !isClosed(progress, activeStepId) && (activeStepId === step?.id || followedSteps(decision, activeStepId, questStates ?? null, questInstruction).has(activeStepId))) return;
    if (!step || (step.stage !== 0 && isClosed(progress, step.id))) {
      if (activeStepId !== null) void clear();
      return;
    }
    // Sent once per Decision step: a player who took the arrow down is not overridden by the same choice again.
    if (sent.current === executionKey) return;
    sent.current = executionKey;
    // A send that did not reach the game is tried again on the next change, as in GearHintSync.
    void pointInGame(step).then(result => { if (result === 'empty') void clear(); else if (result === 'offline') sent.current = null; });
  }, [inGame, activeStepId, progress, step, executionKey, decision, questStates, questInstruction, pointInGame, clear]);
  return null;
}
