import { worldRoutingJson } from '../data/worldRouting';
import { placeRoutes } from '../domain/travel/entrances';
import { isOverworld } from '../domain/travel/instances';
import { apartOnFoot, foesOnWalk, walkCorners, walkingMap, type Foe } from '../domain/travel/worldRouting';
import type { RouteBatch, RouteRequest } from './worldRoutes';

const topology = walkingMap(worldRoutingJson);
/** Caves and separate areas: only the arrow's walk needs them, so they are unpacked with its first question down there. */
let below: typeof topology | undefined;
/** Monsters attack players up to twice their level (npm run build-hostiles). */
const FOES = Object.entries(worldRoutingJson.hostiles as Record<string, number[]>).flatMap(([key, at]) => {
  const [, level, name] = /^(\d+) (.*)$/.exec(key)!;
  return at.flatMap((x, i): Foe[] => (i % 2 ? [] : [{ x, y: at[i + 1], level: Number(level), name }]));
});
// Bounded geometry cache has no player facts, balances or conditional transport access.
const cache = new Map<string, RouteBatch['routes']>();
self.addEventListener('message', async (event: MessageEvent<RouteRequest>) => {
  const { id, scope, from, targets, corners: line, walker: { level, plain } = {} } = event.data;
  try {
    if (line) {
      const map = await (isOverworld(from) ? topology : below ??= walkingMap({ ...worldRoutingJson.below, source: worldRoutingJson.source }));
      const foes = level ? FOES.filter(foe => level <= foe.level * 2 && isOverworld(foe) === isOverworld(from)) : [], corners = walkCorners(map, from, targets[0], plain ? [] : foes);
      self.postMessage({ id, result: { scope, from, targets, routes: [], corners, apart: !corners && apartOnFoot(map, from, targets[0]), cave: corners ? map.isHole(corners[corners.length - 1]) : false, foes: corners ? foesOnWalk(corners, targets[0], foes) : null } satisfies RouteBatch });
      return;
    }
    const key = JSON.stringify([from, targets]);
    let routes = cache.get(key);
    if (routes) cache.delete(key);
    else routes = placeRoutes(await topology, from, targets);
    // One question for travel advice asks up to 7 times, and only the player's own place changes.
    if (cache.size >= 32) cache.delete(cache.keys().next().value!);
    cache.set(key, routes);
    self.postMessage({ id, result: { scope, from, targets, routes } satisfies RouteBatch });
  } catch { self.postMessage({ id, result: null }); }
});
