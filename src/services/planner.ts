// The page's side of the planner thread. Only the facts that changed are sent: the rest keep their caches there.
import type { PlanFacts } from '../domain/planning/session/session';
import type { PlanReply } from './plannerWorker';

export function openPlanner(answered: (reply: PlanReply) => void, failed: (error: Error) => void) {
  const worker = new Worker(new URL('./plannerWorker.ts', import.meta.url), { type: 'module' });
  let sent: Partial<PlanFacts> = {};
  worker.onmessage = (event: MessageEvent<PlanReply>) => answered(event.data);
  worker.onerror = event => failed(new Error(`Planner: ${event.message}`));
  return {
    plan(facts: PlanFacts) {
      worker.postMessage(Object.fromEntries(Object.entries(facts).filter(([key, value]) => value !== sent[key as keyof PlanFacts])));
      sent = facts;
    },
    close: () => worker.terminate(),
  };
}
