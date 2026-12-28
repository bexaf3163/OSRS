// The planner on its own thread: one Members plan takes up to a second, and the page must stay usable meanwhile.
import type { Step } from '../types';
import type { CommittedDecision } from '../domain/planning/contracts';
import { worldRoutingJson } from '../data/worldRouting';
import { createLegTimes } from '../domain/planning/session/legTimes';
import { createPlanner, type PlanFacts } from '../domain/planning/session/session';
import { placeRoutes } from '../domain/travel/entrances';
import { walkingMap } from '../domain/travel/worldRouting';

export interface PlanReply { decision: CommittedDecision | null; window: readonly Step[]; /** How long the plan took. */ ms: number }

const topology = walkingMap(worldRoutingJson);
const legs = createLegTimes(async (scope, from, targets) => ({ scope, from, targets, routes: placeRoutes(await topology, from, targets) }));
const plan = createPlanner(leg => legs.get(leg));
let facts = {} as PlanFacts, timer: ReturnType<typeof setTimeout> | undefined, ms = 0;

// Facts that arrive during a plan share the next one.
const schedule = () => { timer ??= setTimeout(run); };
function run() {
  timer = undefined;
  const began = performance.now(), { decision, window, missed, again } = plan(facts);
  ms += performance.now() - began;
  if (missed.length) return legs.want(missed, schedule);
  self.postMessage({ decision, window, ms } satisfies PlanReply);
  ms = 0;
  if (again) schedule();
}
self.addEventListener('message', (event: MessageEvent<Partial<PlanFacts>>) => { facts = { ...facts, ...event.data }; schedule(); });
