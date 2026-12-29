// Real walking tiles for the live "how to get there" advice (2.82.7): the legs from the player and to the target come from
// the shared route worker, so a teleport is not judged against a straight line through rivers and walls. The legs are
// listed by running the options once with a recording walk; one search from the player and one from the target answer
// them (walking is taken as the same both ways). A leg without a route keeps the straight line, which its option names.
// A leg between two lands that no walk joins counts as NO_WALK, so a teleport across the water is not offered.
import { requestWorldRoutes, WORLD_ROUTE_TARGET_LIMIT, type RouteBatch } from './worldRoutes';
import { NET, NO_WALK, STAIRS_TILES_PER_FLOOR, TRANSPORT, type Point, type TravelInput } from '../domain/travel/travel';
import type { DecisionScope } from '../domain/planning/contracts';

type Walk = NonNullable<TravelInput['walk']>;
const key = (p: Point) => `${p.x},${p.y},${p.plane}`;

const PIERS = new Set([...TRANSPORT.boats.map((boat) => boat.from), ...NET.fairyRings.map((ring) => ({ ...ring, plane: 0 })), ...TRANSPORT.spiritTrees?.trees ?? [], ...NET.quetzals?.trees ?? [], ...TRANSPORT.gliders?.stations ?? []].map(key));
/** Tiles per routed target: the route, or for an enclosed target the nearest reached tile plus its labelled allowance. */
function tilesOf(batch: RouteBatch | null, from: Point): Map<string, number> {
  const out = new Map<string, number>();
  batch?.targets.forEach((target, index) => {
    const route = batch.routes[index];
    const tiles = route?.status === 'ESTIMATED' ? route.tiles
      : route?.nearest ? route.nearest.tiles + route.nearest.gap + STAIRS_TILES_PER_FLOOR * Math.abs(target.plane - from.plane) : route?.apart ? NO_WALK : null;
    if (tiles !== null && tiles !== undefined) out.set(key(target), tiles);
  });
  return out;
}

/** The walk lookup for `run`'s legs between `from` and `to`; `run` is called once with a recorder to list them. A pier or a station gets a search of its own. */
export async function routedWalk(scope: DecisionScope, from: Point, to: Point, run: (walk: Walk) => unknown): Promise<Walk> {
  const ends = new Map<string, Point>(), starts = new Map([[key(to), new Map<string, Point>()]]), places = new Map([[key(to), to]]);
  run((a, b) => {
    if (key(a) === key(from)) ends.set(key(b), b);
    else if (key(b) === key(to) || PIERS.has(key(b))) {
      starts.set(key(b), (starts.get(key(b)) ?? new Map<string, Point>()).set(key(a), a));
      places.set(key(b), b);
    }
    return null;
  });
  const here = tilesOf(await requestWorldRoutes(scope, from, [...ends.values()].slice(0, WORLD_ROUTE_TARGET_LIMIT)), from), there = new Map<string, Map<string, number>>();
  for (const [place, list] of starts) there.set(place, tilesOf(await requestWorldRoutes(scope, places.get(place)!, [...list.values()].slice(0, WORLD_ROUTE_TARGET_LIMIT)), places.get(place)!));
  return (a, b) => (key(a) === key(from) ? here.get(key(b)) : there.get(key(b))?.get(key(a))) ?? null;
}
