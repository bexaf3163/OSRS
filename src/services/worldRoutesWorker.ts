import { worldRoutingJson } from '../data/worldRouting';
import { walkCorners, walkingMap, walkRoutes } from '../domain/travel/worldRouting';
import type { RouteBatch, RouteRequest } from './worldRoutes';

const topology = walkingMap(worldRoutingJson);
// Bounded geometry cache has no player facts, balances or conditional transport access.
const cache = new Map<string, RouteBatch['routes']>();
self.addEventListener('message', async (event: MessageEvent<RouteRequest>) => {
  const { id, scope, from, targets, corners } = event.data;
  try {
    if (corners) {
      self.postMessage({ id, result: { scope, from, targets, routes: [], corners: walkCorners(await topology, from, targets[0]) } satisfies RouteBatch });
      return;
    }
    const key = JSON.stringify([from, targets]);
    let routes = cache.get(key);
    if (!routes) {
      routes = walkRoutes(await topology, from, targets);
      if (cache.size >= 8) cache.delete(cache.keys().next().value!);
      cache.set(key, routes);
    }
    self.postMessage({ id, result: { scope, from, targets, routes } satisfies RouteBatch });
  } catch { self.postMessage({ id, result: null }); }
});
