import type { WorldPoint } from '../player/playerState';
import { isUnderground } from './map.ts';

export interface CollisionSubset {
  source: { revision: string };
  regions: readonly { x: number; y: number; bits: string }[];
}
export interface WalkRoute {
  status: 'ESTIMATED' | 'UNKNOWN';
  source: string;
  tiles: number | null;
  path: readonly WorldPoint[];
  reason: string;
  /** UNKNOWN only: the reached tile closest to the target, so a cost layer may add a labelled door/stairs allowance. */
  nearest?: { tiles: number; gap: number };
}
const DELTAS = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]] as const;

/** Regions of 64 by 64 tiles and tiles inside them, as numbers: the search asks for them millions of times. */
const regionOf = (x: number, y: number) => (x >> 6) * 256 + (y >> 6), tileOf = (x: number, y: number) => (y & 63) * 64 + (x & 63);

/** Static surface topology only. Structural doors/walls remain blocked even when the dump opens them. */
export function collisionSubset(data: CollisionSubset) {
  const regions = new Map<number, Uint8Array>();
  for (const region of data.regions) {
    const bytes = Uint8Array.from(atob(region.bits), char => char.charCodeAt(0));
    if (bytes.length !== 2048 || !Number.isInteger(region.x) || !Number.isInteger(region.y)) throw new Error('Invalid collision subset');
    const key = region.x * 256 + region.y;
    if (regions.has(key)) throw new Error('Duplicate collision region');
    regions.set(key, bytes);
  }
  function flags(x: number, y: number): number | null {
    const bytes = regions.get(regionOf(x, y));
    if (!bytes) return null;
    const tile = tileOf(x, y);
    return (bytes[tile >> 1] >> ((tile & 1) * 4)) & 15;
  }
  const north = (x: number, y: number) => { const f = flags(x, y); return f !== null && (f & 1) !== 0 && (f & 4) === 0 && flags(x, y + 1) !== null; };
  const east = (x: number, y: number) => { const f = flags(x, y); return f !== null && (f & 2) !== 0 && (f & 8) === 0 && flags(x + 1, y) !== null; };
  const cardinal = (x: number, y: number, dx: number, dy: number) => dx === 1 ? east(x, y) : dx === -1 ? east(x - 1, y) : dy === 1 ? north(x, y) : north(x, y - 1);
  function canStep(x: number, y: number, dx: number, dy: number): boolean {
    if (flags(x, y) === null || Math.abs(dx) > 1 || Math.abs(dy) > 1 || !(dx || dy)) return false;
    if (!dx || !dy) return cardinal(x, y, dx, dy);
    // All four flanking cardinal edges must be open; never cut a wall corner diagonally.
    return cardinal(x, y, dx, 0) && cardinal(x, y, 0, dy) && cardinal(x + dx, y, 0, dy) && cardinal(x, y + dy, dx, 0);
  }
  const KNOWN = 256, masks = new Map<number, Uint16Array>();
  return {
    source: `Shortest Path collision subset ${data.source.revision}`,
    covers: (p: WorldPoint) => p.plane === 0 && Number.isInteger(p.x) && Number.isInteger(p.y) && flags(p.x, p.y) !== null,
    canStep,
    /** The open steps of a tile as bits in DELTAS order, worked out once. */
    steps(x: number, y: number): number {
      const region = regionOf(x, y), tile = tileOf(x, y);
      let known = masks.get(region);
      if (!known) masks.set(region, known = new Uint16Array(4096));
      return known[tile] ||= DELTAS.reduce((bits, [dx, dy], i) => (canStep(x, y, dx, dy) ? bits | (1 << i) : bits), KNOWN);
    },
  };
}
export type SurfaceTopology = ReturnType<typeof collisionSubset>;

const DOOR_REACH = 10;

/** The tile outdoors that a place is reached from: the ground floor below it, or the ground above a dungeon. */
export const surfaceTile = (p: WorldPoint): WorldPoint => ({ x: p.x, y: isUnderground(p) ? p.y - 6400 : p.y, plane: 0 });

/** One bounded flood for all requested targets. Run in a worker, never a React render or RuneLite tick. */
export function walkRoutes(topology: SurfaceTopology, from: WorldPoint, targets: readonly WorldPoint[], limit = 150_000): WalkRoute[] {
  const unknown = (reason: string): WalkRoute => ({ status: 'UNKNOWN', source: topology.source, tiles: null, path: [], reason });
  // A quest that ends upstairs or in a dungeon left the player without any walking time.
  const start = surfaceTile(from), indoors = from.plane !== 0 || start.y !== from.y;
  if (!topology.covers(start)) return targets.map(() => unknown('Origin is outside the sourced surface coverage'));
  // Uncovered targets (upstairs, behind a door) are searched on the ground floor too, for the nearest reached tile.
  // Targets off the map are left out, or the search would flood the whole map for them.
  const key = (x: number, y: number) => regionOf(x, y) * 4096 + tileOf(x, y);
  const remaining = new Set(targets.map(surfaceTile).filter(topology.covers).map(p => key(p.x, p.y)));
  // Order of discovery per tile, one table per region: 0 is a tile not reached.
  const found = new Map<number, Int32Array>();
  const xs: number[] = [], ys: number[] = [], parents: number[] = [], depth: number[] = [];
  const table = (x: number, y: number) => {
    const region = regionOf(x, y);
    let known = found.get(region);
    if (!known) found.set(region, known = new Int32Array(4096));
    return known;
  };
  const visit = (x: number, y: number, parent: number, tiles: number) => {
    xs.push(x); ys.push(y); parents.push(parent); depth.push(tiles);
    table(x, y)[tileOf(x, y)] = xs.length;
  };
  const visited = (x: number, y: number): number | undefined => (found.get(regionOf(x, y))?.[tileOf(x, y)] || undefined);
  const stuck = (x: number, y: number) => (topology.steps(x, y) & 255) === 0;
  visit(start.x, start.y, -1, 0);
  // An origin inside furniture or a booth ring (the Grand Exchange centre) cannot step anywhere: the search starts from the
  // nearest tiles that can, and every leg from it is only an allowance (UNKNOWN with `nearest`), never a checked path.
  const enclosed = stuck(start.x, start.y);
  for (let r = 1; enclosed && r <= DOOR_REACH && xs.length === 1; r++) {
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
      const x = start.x + dx, y = start.y + dy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) === r && !stuck(x, y)) visit(x, y, -1, r);
    }
  }
  let at = 0;
  while (at < xs.length && at < limit && remaining.size) {
    const x = xs[at], y = ys[at], open = topology.steps(x, y);
    remaining.delete(key(x, y));
    for (let i = 0; i < DELTAS.length; i++) {
      if (!(open & (1 << i))) continue;
      const nx = x + DELTAS[i][0], ny = y + DELTAS[i][1];
      if (!table(nx, ny)[tileOf(nx, ny)]) visit(nx, ny, at, depth[at] + 1);
    }
    at++;
  }
  // A door or stairs ends most unreached legs within a few tiles of a reached one.
  const nearest = (place: WorldPoint) => {
    const target = surfaceTile(place);
    let best: { tiles: number; gap: number } | undefined;
    for (let dx = -DOOR_REACH; dx <= DOOR_REACH; dx++) for (let dy = -DOOR_REACH; dy <= DOOR_REACH; dy++) {
      const n = visited(target.x + dx, target.y + dy), gap = Math.max(Math.abs(dx), Math.abs(dy));
      if (n === undefined) continue;
      const i = n - 1, total = gap + depth[i], bestTotal = best ? best.gap + best.tiles : Infinity;
      // Shortest estimate first; on a tie, the fewest unchecked tiles.
      if (total < bestTotal || (total === bestTotal && gap < best!.gap)) best = { tiles: depth[i], gap };
    }
    return best;
  };
  const miss = (target: WorldPoint, reason: string): WalkRoute => {
    const near = nearest(target);
    return near ? { ...unknown(reason), nearest: near } : unknown(reason);
  };
  return targets.map(target => {
    if (!topology.covers(target)) return miss(target, 'Destination needs an entrance, floor change or another data source');
    const n = visited(target.x, target.y);
    if (n === undefined || enclosed || indoors) return miss(target, enclosed ? 'The origin tile is enclosed; the route starts from the nearest open tile' : at >= limit ? 'Bounded route search reached its work limit' : 'No sourced outdoor connection; doors and transports may be required');
    const path: WorldPoint[] = [];
    for (let i = n - 1; i >= 0; i = parents[i]) path.push({ x: xs[i], y: ys[i], plane: 0 });
    path.reverse();
    return { status: 'ESTIMATED', source: topology.source, tiles: path.length - 1, path,
      reason: 'Collision-checked cached outdoor topology; current game-cache match, dynamic obstacles and movement speed are not verified' };
  });
}
