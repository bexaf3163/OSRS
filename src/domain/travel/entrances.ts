// The surface tile above every cave and separate area: where its way in starts. The world map draws both thousands of tiles away.
import { portalsJson, questStagesJson } from '../../data';
import type { WorldPoint } from '../player/playerState';
import { isInstancedPoint, isOverworld } from './instances';
import { AREA_REACH, DUNGEON_REACH, fromRow, layerOf, squareOf, type Portal, type PortalRow } from './portals';
import { walkRoutes, type SurfaceTopology, type WalkRoute } from './worldRouting';

/** A way the transport table lacks: Puro-Puro through Zanaris (its shed in Lumbridge Swamp). */
const MORE_WAYS: PortalRow[] = [[3202, 3169, 0, 2592, 4320, 0, 0, '', '']];
const WAYS = [...portalsJson.portals as unknown as PortalRow[], ...MORE_WAYS].map(fromRow);
const tilesTo = (w: Portal, p: { x: number; y: number }) => Math.max(Math.abs(w.toX - p.x), Math.abs(w.toY - p.y));
type Surface = { x: number; y: number; inside: number; /** The way in is in the table, not guessed. */ known: boolean };
const surfaces = new Map<number, Surface>();
/** The way in by the walk through the cave, for each square of it (npm run build-ways-in). */
const WALKED = new Map(Object.entries((portalsJson as unknown as { waysIn: Record<string, number[]> }).waysIn).flatMap(([hole, squares]) => {
  const [x, y] = hole.split(',').map(Number);
  return squares.flatMap((square, i): [number, Surface][] => (i % 2 ? [] : [[square, { x, y, inside: squares[i + 1], known: true }]]));
}));

/**
 * Regions no table leads to (Lunar Isle's dream, Braindeath Island): the last known place a quest names before its
 * first line there, as the plugin's arrow does (Portals.entrance).
 */
let led: Map<number, Surface> | undefined;
const regionOf = (p: { x: number; y: number }): number => (p.x >> 6) * 1024 + (p.y >> 6);
function ledBy(p: { x: number; y: number }): Surface | undefined {
  if (!led) {
    led = new Map();
    for (const { stages } of Object.values(questStagesJson.quests as unknown as Record<string, { stages: { do: { at?: number[] }[] }[] }>)) {
      let last: Surface | null = null;
      for (const { at } of stages.flatMap(stage => stage.do)) {
        if (!at) continue;
        const spot = { x: at[0], y: at[1] }, here = surfaceOf(spot);
        if (isInstancedPoint(spot)) last = null;
        else if (here.known) last = here;
        else if (last) led.set(regionOf(spot), last);
      }
    }
    surfaces.clear();
  }
  return led.get(regionOf(p));
}

/** Where the way down to a cave or a separate area starts above ground, and the tiles from its end to the point. The Motherlode Mine starts in a cave itself. */
export function surfaceOf(p: { x: number; y: number }, nested = true): Surface {
  const layer = layerOf(p.y);
  if (!layer) return { x: p.x, y: p.y, inside: 0, known: true };
  const walked = WALKED.get(squareOf(p));
  if (walked) return walked;
  const key = (p.x * 20_000 + p.y) * 2 + Number(nested), known = surfaces.get(key);
  if (known) return known;
  const nearest = (fits: (w: Portal) => boolean) => WAYS.filter((w) => layerOf(w.toY) === layer && fits(w) && tilesTo(w, p) <= (layer === 1 ? AREA_REACH : DUNGEON_REACH))
    .sort((a, b) => tilesTo(a, p) - tilesTo(b, p))[0];
  const way = nearest((w) => !layerOf(w.y)) ?? (nested ? nearest((w) => layerOf(w.y) !== layer) : undefined);
  // Without a known way a cave is taken to lie under the same place.
  const up = way ? surfaceOf(way, false) : ledBy(p) ?? { x: p.x, y: layer === 2 ? p.y - 6400 : p.y, inside: 0, known: false };
  const out = { ...up, inside: up.inside + (way ? tilesTo(way, p) : 0) };
  surfaces.set(key, out);
  return out;
}

/** Where a trip over the surface ends: the place itself, or the way into its cave or separate area. A place without a known way stays as it is. */
export function tripEnd<P extends { x: number; y: number; plane: number }>(p: P): P {
  if (isOverworld(p) || isInstancedPoint(p)) return p;
  const up = surfaceOf(p);
  return up.known ? { ...p, x: up.x, y: up.y, plane: 0 } : p;
}

/** The room of each square of the caves: free passages join its squares (npm run build-ways-in). */
const ROOMS = new Map((portalsJson as unknown as { rooms: [number[], number[]][] }).rooms.flatMap(([, squares], room) => squares.map((square): [number, number] => [square, room])));
/** Two places of an unknown cave this close count as one cave. */
const ONE_CAVE = 200;
/** Whether two places lie in one cave, so no trip over the surface leads from one to the other. */
export function inOneCave(a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  if (!layerOf(a.y) || layerOf(a.y) !== layerOf(b.y)) return false;
  const from = surfaceOf(a), to = surfaceOf(b), rooms = [ROOMS.get(squareOf(a)), ROOMS.get(squareOf(b))];
  // Rooms behind a locked door share the hole.
  if (from.known && to.known && from.x === to.x && from.y === to.y) return true;
  return rooms.includes(undefined) ? Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= ONE_CAVE : rooms[0] === rooms[1];
}
/** The part of a trip above ground and the steps below it; null inside one cave. */
export function overground(from: WorldPoint, to: WorldPoint): { from: WorldPoint; to: WorldPoint; inside: number } | null {
  if (inOneCave(from, to)) return null;
  const end = (p: WorldPoint) => (layerOf(p.y) ? { x: surfaceOf(p).x, y: surfaceOf(p).y, plane: 0 } : p);
  return { from: end(from), to: end(to), inside: surfaceOf(from).inside + surfaceOf(to).inside };
}

/** Whether a trip over the surface can start here: above ground, or in a cave whose way out is known. */
export const hasWayOut = (p: { x: number; y: number }): boolean => !isInstancedPoint(p) && surfaceOf(p).known;
/** The walks from a place to others, each through the way into its cave. Inside one cave no walk is known. */
export function placeRoutes(topology: SurfaceTopology, from: WorldPoint, targets: readonly WorldPoint[], agility = 0): WalkRoute[] {
  const trips = targets.map((to) => overground(from, to)), out = trips.find((t) => t !== null);
  const routes = out ? walkRoutes(topology, out.from, trips.map((t) => t?.to ?? out.from), agility) : [];
  return trips.map((trip, i): WalkRoute => {
    if (!trip) return { status: 'UNKNOWN', source: topology.source, tiles: null, reason: 'Both places are in one cave' };
    const route = routes[i], known = route.nearest ?? (route.tiles === null ? null : { tiles: route.tiles, gap: 0 });
    if (!trip.inside || !known) return route;
    return { status: 'UNKNOWN', source: route.source, tiles: null, reason: 'The last tiles lead through a cave', nearest: { ...known, tiles: known.tiles + trip.inside } };
  });
}
