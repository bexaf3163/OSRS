import { worldRoutingJson } from '../data/worldRouting';
import { placeRoutes } from '../domain/travel/entrances';
import { isOverworld } from '../domain/travel/instances';
import { apartOnFoot, walkCorners, walkingMap } from '../domain/travel/worldRouting';
import type { RouteBatch, RouteRequest } from './worldRoutes';

const topology = walkingMap(worldRoutingJson);
/** Caves and separate areas: only the arrow's walk needs them, so they are unpacked with its first question down there. */
let below: typeof topology | undefined;
// Bounded geometry cache has no player facts, balances or conditional transport access.
const cache = new Map<string, RouteBatch['routes']>();
self.addEventListener('message', async (event: MessageEvent<RouteRequest>) => {
  const { id, scope, from, targets, corners } = event.data;
  try {
    if (corners) {
      const map = await (isOverworld(from) ? topology : below ??= walkingMap({ ...worldRoutingJson.below, source: worldRoutingJson.source }));
      self.postMessage({ id, result: { scope, from, targets, routes: [], corners: walkCorners(map, from, targets[0]), apart: apartOnFoot(map, from, targets[0]) } satisfies RouteBatch });
      return;
    }
    const key = JSON.stringify([from, targets]);
    let routes = cache.get(key);
    if (!routes) {
      routes = placeRoutes(await topology, from, targets);
      if (cache.size >= 8) cache.delete(cache.keys().next().value!);
      cache.set(key, routes);
    }
    self.postMessage({ id, result: { scope, from, targets, routes } satisfies RouteBatch });
  } catch { self.postMessage({ id, result: null }); }
});
