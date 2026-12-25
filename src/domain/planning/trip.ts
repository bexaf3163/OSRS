import type { RouteBatch } from '../../services/worldRoutes';
import type { WorldPoint } from '../player/playerState';
import { TILES_PER_SECOND } from '../travel/travel';
import { surfaceTile } from '../travel/worldRouting';
import { acceptsDecision } from './scope';
import type { ActionCost, DecisionScope, Minutes } from './contracts';
import { noTime, sumMinutes } from './cost';

/** Tiles counted for one floor change by stairs or a ladder. */
const STAIRS_TILES = 15;
const pointKey =(p: WorldPoint) => `${p.x},${p.y},${p.plane}`;
const samePoint = (a: WorldPoint, b: WorldPoint) => pointKey(a) === pointKey(b);
const validPoint = (p: WorldPoint) => Number.isSafeInteger(p.x) && Number.isSafeInteger(p.y) && p.x >= 0 && p.y >= 0 && [0, 1, 2, 3].includes(p.plane);

/** Read worker evidence once. No path search or transport invention occurs here; a destination the search ended within 10 tiles of gets a labelled door/stairs allowance. */
export function createWalkingCosts(scope: DecisionScope, batches: readonly RouteBatch[]) {
  const costs = new Map<string, Minutes | null>();
  for (const batch of batches) {
    if (!acceptsDecision(scope, batch.scope) || batch.targets.length !== batch.routes.length || !validPoint(batch.from)) continue;
    batch.targets.forEach((target, index) => {
      const key = `${pointKey(batch.from)}>${pointKey(target)}`, route = batch.routes[index];
      // shortcut: door and stairs edges are not in the routing data, so the last few tiles from the nearest reached tile are an allowance; replace with sourced door/stairs edges.
      const near = route.status === 'UNKNOWN' ? route.nearest : undefined;
      if (near && validPoint(target) && Number.isSafeInteger(near.tiles) && near.tiles >= 0 && Number.isSafeInteger(near.gap) && near.gap >= 0) {
        const fast = (near.tiles + near.gap + STAIRS_TILES * Math.abs(target.plane - batch.from.plane)) / TILES_PER_SECOND / 60, slow = fast * 2;
        costs.set(key, { fast, typical: (fast + slow) / 2, slow, source: `${route.source}; the last ${near.gap} tiles (door or stairs) are an allowance, not a checked path` });
        return;
      }
      // Off the walking map (most Members places) or across water the search has no answer. A labelled straight line stands in,
      // as on the travel card: without it no Members plan had a time, and the quests were not chosen by time.
      if (validPoint(target) && route.status === 'UNKNOWN') {
        const a = surfaceTile(batch.from), b = surfaceTile(target), fast = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) / TILES_PER_SECOND / 60;
        costs.set(key, { fast, typical: fast * 2, slow: fast * 4, source: `${route.source}; no known path, so a straight line with a wide range` });
        return;
      }
      if (!validPoint(target) || route.status !== 'ESTIMATED' || route.tiles === null || !Number.isSafeInteger(route.tiles) || route.tiles < 0
        || route.path.length !== route.tiles + 1 || !route.source.trim() || !samePoint(route.path[0], batch.from)
        || !samePoint(route.path[route.path.length - 1], target) || batch.from.plane !== target.plane
        || route.path.some((point, i, path) => !validPoint(point) || point.plane !== batch.from.plane
          || (i > 0 && Math.max(Math.abs(point.x - path[i - 1].x), Math.abs(point.y - path[i - 1].y)) !== 1))) {
        costs.set(key, null);
        return;
      }
      const fast = route.tiles / TILES_PER_SECOND / 60, slow = fast * 2;
      costs.set(key, { fast, typical: (fast + slow) / 2, slow,
        source: `${route.source}; cached topology estimate, continuous running to walking; run energy is not predicted` });
    });
  }
  return (from: WorldPoint | null, to: WorldPoint): Minutes | null => {
    if (!from || !validPoint(from) || !validPoint(to)) return null;
    return samePoint(from, to) ? noTime() : costs.get(`${pointKey(from)}>${pointKey(to)}`) ?? null;
  };
}

export interface TripStop {
  at: WorldPoint;
  /** Omit only when this is an intermediate waypoint with no action. Unknown action duration is explicitly null. */
  service?: { component: Exclude<keyof ActionCost, 'travel'>; time: Minutes | null };
  /** Already priced by the shared acquisition engine, including the once-only planning margin and any fee. */
  payment?: number | null;
}

export interface TripItinerary { origin: WorldPoint | null; stops: readonly TripStop[] }

/** Most legs of one request; the caller asks for the rest once these are answered. */
export const MAX_LEGS = 512;

/** Distinct directed legs, grouped by origin for the existing worker. No geometric shortcut proves a connection. */
export function tripRouteRequests(trips: readonly TripItinerary[]): { from: WorldPoint; targets: WorldPoint[] }[] | null {
  const origins = new Map<string, { from: WorldPoint; targets: Map<string, WorldPoint> }>();
  let legs = 0;
  for (const trip of trips) {
    let from = trip.origin;
    if (from && !validPoint(from)) return null;
    for (const stop of trip.stops) {
      if (!validPoint(stop.at)) return null;
      if (from && !samePoint(from, stop.at)) {
        const key = pointKey(from), group = origins.get(key) ?? { from: { ...from }, targets: new Map<string, WorldPoint>() };
        const target = pointKey(stop.at);
        if (!group.targets.has(target)) {
          if (++legs > MAX_LEGS) return null; // Bound a whole planning transaction, not just one worker message.
          group.targets.set(target, { ...stop.at });
        }
        origins.set(key, group);
      }
      from = stop.at;
    }
  }
  return [...origins.values()].map(group => ({ from: group.from, targets: [...group.targets.values()] }));
}

/** One ordered itinerary for preparation, training, quests or funding. Every walk/service/payment occurs exactly once. */
export function costTrip(origin: WorldPoint | null, stops: readonly TripStop[], walk: ReturnType<typeof createWalkingCosts>): {
  cost: ActionCost; payment: number | null; destination: WorldPoint | null;
} {
  const parts: Record<keyof ActionCost, (Minutes | null)[]> = { prepare: [], travel: [], work: [], banking: [], exchange: [], switching: [] };
  let position = origin, payment: number | null = 0;
  for (const stop of stops) {
    parts.travel.push(walk(position, stop.at));
    if (stop.service) parts[stop.service.component].push(stop.service.time);
    if (stop.payment !== undefined) {
      payment = payment !== null && stop.payment !== null && Number.isSafeInteger(stop.payment) && stop.payment >= 0
        && Number.isSafeInteger(payment + stop.payment) ? payment + stop.payment : null;
    }
    position = stop.at;
  }
  return { cost: { prepare: sumMinutes(parts.prepare), travel: sumMinutes(parts.travel), work: sumMinutes(parts.work),
    banking: sumMinutes(parts.banking), exchange: sumMinutes(parts.exchange), switching: sumMinutes(parts.switching) }, payment, destination: position };
}
