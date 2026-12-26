// Shared asynchronous route service. Static topology work stays off the renderer thread.
import type { DecisionScope } from '../domain/planning/contracts';
import type { WorldPoint } from '../domain/player/playerState';
import type { WalkRoute } from '../domain/travel/worldRouting';

export interface RouteBatch { scope: DecisionScope; from: WorldPoint; targets: readonly WorldPoint[]; routes: readonly WalkRoute[] }
export interface RouteRequest { id: number; scope: DecisionScope; from: WorldPoint; targets: readonly WorldPoint[] }
type Reply = { id: number; result: RouteBatch | null };
const TIMEOUT_MS = 15_000;
export const WORLD_ROUTE_TARGET_LIMIT = 128;
let worker: Worker | null = null, sequence = 0;
let inFlight: number | null = null;
let queued: RouteRequest | null = null;
const pending = new Map<number, { resolve: (value: RouteBatch | null) => void; timer: ReturnType<typeof setTimeout> }>();

function finish(id: number, result: RouteBatch | null) {
  const request = pending.get(id);
  if (!request) return;
  clearTimeout(request.timer);
  pending.delete(id);
  request.resolve(result);
}
function dispatch() {
  if (!worker || inFlight !== null || !queued) return;
  const request = queued;
  queued = null;
  inFlight = request.id;
  try { worker.postMessage(request); }
  catch { releaseWorldRoutes(); }
}
export function releaseWorldRoutes(): void {
  worker?.terminate();
  worker = null;
  inFlight = null;
  queued = null;
  for (const id of [...pending.keys()]) finish(id, null);
}

/** A timeout/unavailable worker is UNKNOWN. It never supplies straight-line distances as walking cost. */
export function requestWorldRoutes(scope: DecisionScope, from: WorldPoint, targets: readonly WorldPoint[]): Promise<RouteBatch | null> {
  if (!targets.length || targets.length > WORLD_ROUTE_TARGET_LIMIT) return Promise.resolve(null);
  try {
    if (!worker) {
      const instance = new Worker(new URL('./worldRoutesWorker.ts', import.meta.url), { type: 'module' });
      worker = instance;
      instance.onmessage = (event: MessageEvent<Reply>) => {
        if (worker !== instance || event.data.id !== inFlight) return;
        finish(event.data.id, event.data.result);
        inFlight = null;
        dispatch();
      };
      instance.onerror = () => { if (worker === instance) releaseWorldRoutes(); };
    }
    // Coalesce before posting: one running search and one latest request, rather than a worker message backlog.
    if (queued) finish(queued.id, null);
    const id = ++sequence;
    return new Promise(resolve => {
      const timer = setTimeout(() => { if (pending.has(id)) releaseWorldRoutes(); }, TIMEOUT_MS);
      pending.set(id, { resolve, timer });
      queued = { id, scope: { ...scope }, from: { ...from }, targets: targets.map(target => ({ ...target })) };
      dispatch();
    });
  } catch { return Promise.resolve(null); }
}
