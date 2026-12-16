// The game is the truth for finished quests: a route mark on a step whose quest the game says is not completed comes off.
// Undo puts it back for this session; the next start checks again.
import { useEffect, useRef } from 'react';
import { useBridge } from '../../state/bridge';
import { contradictedMarks } from '../../domain/quests/accountSync';
import { gateAllows } from '../../domain/persistence/profiles';
import { withStep } from '../../domain/persistence/progress';
import { useStore } from '../../state/store';

export function QuestSync() {
  const { steps, progress, markSteps } = useStore();
  const { state, questStates, gate } = useBridge();
  const undone = useRef(new Set<string>());
  useEffect(() => {
    if (state !== 'online' || !gateAllows(gate) || !questStates) return;
    const wrong = contradictedMarks(steps, progress, questStates.states).filter((s) => !undone.current.has(s.id));
    if (!wrong.length) return;
    for (const s of wrong) undone.current.add(s.id);
    markSteps(wrong.reduce((p, s) => withStep(p, s.id, null), progress), `Not finished in the game, mark removed: ${wrong.map((s) => s.title).join(', ')}`);
  }, [state, gate, questStates, steps, progress, markSteps]);
  return null;
}
