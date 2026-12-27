// The lamps and other XP a quest lets the player assign, with the skills the plan would put them in.
import { hasLampChoice, lampText, lampUseText, rewardQuest } from '../../domain/quests/lamps';
import { useDecision } from '../../state/decision';
import type { Step } from '../../types';

export function LampLine({ step }: { step: Step }) {
  const quest = rewardQuest(step.id) ?? '', uses = useDecision()?.lamps?.[quest], text = lampText(quest);
  if (!text) return null;
  return <p className="step-reward"><span className="muted">Also gives: </span>{text}.{uses && hasLampChoice(quest) && <> <strong>Best use now: {lampUseText(uses)}</strong>, which your open quests need most.</>}</p>;
}
