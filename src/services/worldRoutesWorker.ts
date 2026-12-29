import { worldRoutingJson } from '../data/worldRouting';
import { placeRoutes } from '../domain/travel/entrances';
import { isOverworld } from '../domain/travel/instances';
import { actsOnWalk, apartOnFoot, foesOnWalk, walkCorners, walkingMap, type Foe } from '../domain/travel/worldRouting';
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
  const { id, scope, from, targets, corners: line, walker: { level, plain, agility } = {}, more } = event.data;
  try {
    if (line) {
      const map = await (isOverworld(from) ? topology : below ??= walkingMap({ ...worldRoutingJson.below, source: worldRoutingJson.source }));
      const foes = level ? FOES.filter(foe => level <= foe.level * 2 && isOverworld(foe) === isOverworld(from)) : [], corners = walkCorners(map, from, targets[0], plain ? [] : foes, agility);
      self.postMessage({ id, result: { scope, from, targets, routes: [], corners, apart: !corners && apartOnFoot(map, from, targets[0]), cave: corners ? map.isHole(corners[corners.length - 1]) : false, acts: corners ? actsOnWalk(map, corners, targets[0]) : [], foes: corners ? foesOnWalk(corners, targets[0], foes) : null } satisfies RouteBatch });
      return;
    }
    const map = await topology;
    // Travel advice needs up to 7 searches, and only the one from the player's own place changes.
    const [routes, ...others] = [{ from, targets }, ...more ?? []].map((search) => {
      const key = JSON.stringify([search, agility]), found = cache.get(key) ?? placeRoutes(map, search.from, search.targets, agility);
      cache.delete(key);
      if (cache.size >= 32) cache.delete(cache.keys().next().value!);
      cache.set(key, found);
      return found;
    });
    self.postMessage({ id, result: { scope, from, targets, routes, more: others } satisfies RouteBatch });
  } catch { self.postMessage({ id, result: null }); }
});
