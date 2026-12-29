// Shared asynchronous route service. Static topology work stays off the renderer thread.
import type { DecisionScope } from '../domain/planning/contracts';
import type { WorldPoint } from '../domain/player/playerState';
import type { Act, FoesOnWalk, WalkRoute } from '../domain/travel/worldRouting';

/** The walks from one place to others. */
export interface RouteSearch { from: WorldPoint; targets: readonly WorldPoint[] }
export interface RouteBatch { scope: DecisionScope; from: WorldPoint; targets: readonly WorldPoint[]; routes: readonly WalkRoute[]; /** The answers of the other searches asked for with it. */ more?: readonly (readonly WalkRoute[])[]; /** The bends of the walk to the first target, when asked for. */ corners?: readonly WorldPoint[] | null; /** No passage joins the two. */ apart?: boolean; /** The bends end at a hole: the way goes on through its cave. */ cave?: boolean; /** The passages on it. */ acts?: readonly Act[]; /** Monsters the walk cannot avoid. */ foes?: FoesOnWalk | null }
export interface RouteRequest { id: number; scope: DecisionScope; from: WorldPoint; targets: readonly WorldPoint[]; corners?: true; walker?: Walker; more?: readonly RouteSearch[] }
/** The player's combat level, for the monsters that would attack. `plain` when another plugin draws the way: the shortest one, whoever stands there. `agility` opens the shortcuts. */
export interface Walker { level?: number; plain?: boolean; agility?: number }
type Reply = { id: number; result: RouteBatch | null };
const TIMEOUT_MS = 15_000;
export const WORLD_ROUTE_TARGET_LIMIT = 256;
let worker: Worker | null = null, sequence = 0;
let inFlight: number | null = null;
/** The newest request of each kind: the arrow's walk does not push out the planner's distances. */
const queued = new Map<'routes' | 'corners', RouteRequest>();
const pending = new Map<number, { resolve: (value: RouteBatch | null) => void; timer: ReturnType<typeof setTimeout> }>();

function finish(id: number, result: RouteBatch | null) {
  const request = pending.get(id);
  if (!request) return;
  clearTimeout(request.timer);
  pending.delete(id);
  request.resolve(result);
}
function dispatch() {
  const [next] = queued;
  if (!worker || inFlight !== null || !next) return;
  const [kind, request] = next;
  queued.delete(kind);
  inFlight = request.id;
  try { worker.postMessage(request); }
  catch { releaseWorldRoutes(); }
}
export function releaseWorldRoutes(): void {
  worker?.terminate();
  worker = null;
  inFlight = null;
  queued.clear();
  for (const id of [...pending.keys()]) finish(id, null);
}

/** A timeout/unavailable worker is UNKNOWN. It never supplies straight-line distances as walking cost. */
export function requestWorldRoutes(scope: DecisionScope, from: WorldPoint, targets: readonly WorldPoint[], kind: 'routes' | 'corners' = 'routes', walker?: Walker, more?: readonly RouteSearch[]): Promise<RouteBatch | null> {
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
    const older = queued.get(kind);
    if (older) finish(older.id, null);
    const id = ++sequence;
    return new Promise(resolve => {
      const timer = setTimeout(() => { if (pending.has(id)) releaseWorldRoutes(); }, TIMEOUT_MS);
      pending.set(id, { resolve, timer });
      queued.set(kind, { id, scope: { ...scope }, from: { ...from }, targets: targets.map(target => ({ ...target })), ...(kind === 'corners' ? { corners: true as const } : {}), walker, more });
      dispatch();
    });
  } catch { return Promise.resolve(null); }
}
