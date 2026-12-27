// The lamps and other XP a quest lets the player assign, with the skills the plan would put them in.
import { questFactsJson } from '../../data';
import { hasLampChoice, lampText, lampUseText } from '../../domain/planning/lamps';
import { useDecision } from '../../state/decision';
import type { Step } from '../../types';

const QUEST_OF = new Map(questFactsJson.items.map((q) => [q.stepIds[q.stepIds.length - 1], q.id]));

export function LampLine({ step }: { step: Step }) {
  const quest = QUEST_OF.get(step.id) ?? '', uses = useDecision()?.lamps?.[quest], text = lampText(quest);
  if (!text) return null;
  return <p className="step-reward"><span className="muted">Also gives: </span>{text}.{uses && hasLampChoice(quest) && <> <strong>Best use now: {lampUseText(uses)}</strong>, which your open quests need most.</>}</p>;
}
