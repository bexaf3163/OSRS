// Counts the minutes played on a quest's own steps while the game shows it in progress; questPace turns them into the
// player's own quest times. Shopping, training and walking to the start are planned apart, so they are not counted.
import { useEffect } from 'react';
import { useBridge } from '../../state/bridge';
import { useDecision } from '../../state/decision';
import { useStore } from '../../state/store';

export function QuestTimeSync() {
  const { inGame, questStates } = useBridge();
  const { addQuestMinutes } = useStore();
  const decision = useDecision();
  const quest = inGame && decision?.activeAction.kind === 'QUEST' ? decision.objectiveId : null;
  const state = quest ? questStates?.states[quest] : undefined;
  useEffect(() => {
    if (!quest) return;
    if (state === 'NOT_STARTED') addQuestMinutes(quest, 0);
    if (state !== 'IN_PROGRESS') return;
    const timer = setInterval(() => addQuestMinutes(quest, 1), 60_000);
    return () => clearInterval(timer);
  }, [quest, state, addQuestMinutes]);
  return null;
}
