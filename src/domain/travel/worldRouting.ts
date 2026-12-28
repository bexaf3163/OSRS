import type { WorldPoint } from '../player/playerState';
import { isUnderground } from './map.ts';

/** The walking map: 2 bits a tile (north open, east open), 1,024 bytes a region of 64 by 64 tiles. */
export interface CollisionSubset {
  source: { revision: string };
  /** Region numbers (x * 256 + y), in the order of `bits`. */
  regions: readonly number[];
  bits: Uint8Array;
  /** Free passages that are no plain step: stiles, rope bridges, the Shantay Pass. [x, y, x, y], both ways. */
  links?: readonly (readonly number[])[];
  /** Passages with a requirement (a quest, a level, an item): never walked, but they keep two lands from counting as apart. */
  gated?: readonly (readonly number[])[];
}
export interface WalkRoute {
  status: 'ESTIMATED' | 'UNKNOWN'; source: string; tiles: number | null; reason: string;
  /** UNKNOWN only: the reached tile closest to the target, so a cost layer may add a labelled door/stairs allowance. */
  nearest?: { tiles: number; gap: number };
  /** UNKNOWN only: both ends are on the map, on lands that no walk joins. */
  apart?: true;
}

const DELTAS = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]] as const;
/** Marks on a tile: a passage starts here, a searched target lies here. */
const LINKED = 4, GOAL = 8;
/** An object, a counter or a wide tree keeps you at most this far from the tile of a place. */
const REACH = 10;

/** Static outdoor topology. Doors and gates count as open; passages with a requirement are not on it. */
export function collisionSubset(data: CollisionSubset) {
  if (data.bits.length !== data.regions.length * 1024) throw new Error('Invalid collision subset');
  if (new Set(data.regions).size !== data.regions.length) throw new Error('Duplicate collision region');
  const xs = data.regions.map(r => r >> 8), ys = data.regions.map(r => r & 255);
  // One tile of margin on each side, so a step never wraps to another column.
  const x0 = Math.min(...xs) * 64 - 1, y0 = Math.min(...ys) * 64 - 1;
  const height = (Math.max(...ys) + 1) * 64 - y0 + 1, size = ((Math.max(...xs) + 1) * 64 - x0 + 1) * height;
  const index = (x: number, y: number) => (x - x0) * height + y - y0;
  const regions = new Set(data.regions), edges = new Uint8Array(size);
  data.regions.forEach((region, r) => {
    const base = index((region >> 8) * 64, (region & 255) * 64);
    for (let tile = 0; tile < 4096; tile++) edges[base + (tile & 63) * height + (tile >> 6)] = (data.bits[r * 1024 + (tile >> 2)] >> ((tile & 3) * 2)) & 3;
  });
  const north = (i: number) => (edges[i] & 1) !== 0, east = (i: number) => (edges[i] & 2) !== 0;
  const moves = DELTAS.map(([dx, dy]) => dx * height + dy);
  /** The open steps of a tile as bits in DELTAS order. All four edges around a corner must be open. */
  const steps = new Uint8Array(size);
  for (const region of data.regions) for (let x = 0; x < 64; x++) for (let y = 0; y < 64; y++) {
    const i = index((region >> 8) * 64 + x, (region & 255) * 64 + y);
    const n = north(i), e = east(i), s = north(i - 1), w = east(i - height);
    steps[i] = (n ? 1 : 0) | (e ? 4 : 0) | (s ? 16 : 0) | (w ? 64 : 0)
      | (n && e && east(i + 1) && north(i + height) ? 2 : 0) | (s && e && east(i - 1) && north(i + height - 1) ? 8 : 0)
      | (s && w && east(i - height - 1) && north(i - height - 1) ? 32 : 0) | (n && w && east(i - height + 1) && north(i - height) ? 128 : 0);
  }
  const links = new Map<number, number[]>();
  for (const [ax, ay, bx, by] of data.links ?? []) for (const [a, b] of [[index(ax, ay), index(bx, by)], [index(bx, by), index(ax, ay)]]) {
    links.set(a, [...links.get(a) ?? [], b]);
    edges[a] |= LINKED;
  }
  const queue = new Int32Array(size), depth = new Uint16Array(size);
  let reached = 0;
  /** Walks from the open tiles in `starts` until every goal tile is `found`, or everywhere without goals. Depth is 1 at a start, 0 where nobody came. */
  function flood(starts: readonly number[], goals: Iterable<number> = [], found: (tile: number) => boolean = () => false) {
    for (let i = 0; i < reached; i++) depth[queue[i]] = 0;
    reached = 0;
    for (const tile of starts) { depth[tile] = 1; queue[reached++] = tile; }
    for (const tile of goals) edges[tile] |= GOAL;
    for (let at = 0; at < reached; at++) {
      const tile = queue[at], open = steps[tile], d = depth[tile] + 1;
      if (edges[tile] & GOAL && found(tile)) break;
      for (let i = 0; i < 8; i++) if (open & (1 << i)) {
        const next = tile + moves[i];
        if (depth[next] === 0) { depth[next] = d; queue[reached++] = next; }
      }
      if (edges[tile] & LINKED) for (const next of links.get(tile)!) if (depth[next] === 0) { depth[next] = d; queue[reached++] = next; }
    }
    for (const tile of goals) edges[tile] &= ~GOAL;
  }
  /** The land of a tile (0: blocked), so a target across water costs no search. */
  const land = new Uint16Array(size), group = [0];
  for (const region of data.regions) for (let tile = 0; tile < 4096; tile++) {
    const start = index((region >> 8) * 64 + (tile & 63), (region & 255) * 64 + (tile >> 6));
    if (land[start] || !steps[start]) continue;
    const id = group.length;
    flood([start]);
    for (let i = 0; i < reached; i++) land[queue[i]] = id;
    group.push(id);
  }
  /** Lands joined by passages with a requirement carry one group number. */
  for (const [ax, ay, bx, by] of data.gated ?? []) {
    const a = group[land[index(ax, ay)]], b = group[land[index(bx, by)]];
    if (a && b && a !== b) group.forEach((g, id) => { if (g === b) group[id] = a; });
  }
  return {
    source: `Walking map ${data.source.revision}`,
    covers: (p: WorldPoint) => p.plane === 0 && Number.isInteger(p.x) && Number.isInteger(p.y) && regions.has((p.x >> 6) * 256 + (p.y >> 6)),
    index, flood, depth, land,
    groupOf: (tile: number) => group[land[tile]],
    canStep(x: number, y: number, dx: number, dy: number): boolean {
      const i = DELTAS.findIndex(([ex, ey]) => ex === dx && ey === dy);
      return i >= 0 && (steps[index(x, y)] & (1 << i)) !== 0;
    },
  };
}
export type SurfaceTopology = ReturnType<typeof collisionSubset>;

/** The topology of the generated file, whose bits are packed. */
export async function walkingMap(file: Omit<CollisionSubset, 'bits'> & { bits: string }): Promise<SurfaceTopology> {
  const packed = Uint8Array.from(atob(file.bits), char => char.charCodeAt(0));
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return collisionSubset({ ...file, bits: new Uint8Array(await new Response(stream).arrayBuffer()) });
}

/** The tile outdoors that a place is reached from: the ground floor below it, or the ground above a dungeon. */
export const surfaceTile = (p: WorldPoint): WorldPoint => ({ x: p.x, y: isUnderground(p) ? p.y - 6400 : p.y, plane: 0 });

/** One flood for all requested targets. Run in a worker, never a React render or RuneLite tick. */
export function walkRoutes(topology: SurfaceTopology, from: WorldPoint, targets: readonly WorldPoint[]): WalkRoute[] {
  const unknown = (reason: string): WalkRoute => ({ status: 'UNKNOWN', source: topology.source, tiles: null, reason });
  // A quest that ends upstairs or in a dungeon left the player without any walking time.
  const start = surfaceTile(from);
  if (!topology.covers(start)) return targets.map(() => unknown('Origin is outside the walking map'));
  /** The open tiles nearest to a place, all at one distance. */
  const around = (p: WorldPoint) => {
    for (let r = 0; r <= REACH; r++) {
      const ring: number[] = [];
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
        const q = { x: p.x + dx, y: p.y + dy, plane: 0 };
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r && topology.covers(q) && topology.land[topology.index(q.x, q.y)]) ring.push(topology.index(q.x, q.y));
      }
      if (ring.length) return { gap: r, ring };
    }
    return null;
  };
  // An origin inside furniture or a booth ring (the Grand Exchange centre) starts from the open tiles next to it.
  const out = around(start);
  if (!out) return targets.map(() => unknown('The origin tile is enclosed'));
  const lands = new Set(out.ring.map(tile => topology.land[tile])), groups = new Set(out.ring.map(tile => topology.groupOf(tile)));
  const goals = targets.map(target => {
    const place = surfaceTile(target);
    if (!topology.covers(place)) return null;
    const { gap, ring } = around(place) ?? { gap: 0, ring: [] }, joined = ring.filter(tile => lands.has(topology.land[tile]));
    return { gap, ring: joined, apart: !ring.some(tile => groups.has(topology.groupOf(tile))) };
  });
  const open = new Map<number, number[]>();
  goals.forEach((goal, i) => { for (const tile of goal?.ring ?? []) open.set(tile, [...open.get(tile) ?? [], i]); });
  const tiles = new Map<number, number>();
  const wanted = goals.filter(goal => goal?.ring.length).length;
  if (wanted) topology.flood(out.ring, [...open.keys()], tile => {
    for (const i of open.get(tile)!) if (!tiles.has(i)) tiles.set(i, topology.depth[tile] - 1);
    return tiles.size === wanted;
  });
  return targets.map((target, i) => {
    const goal = goals[i], walked = tiles.get(i);
    if (goal === null) return unknown('Destination is outside the walking map');
    if (walked === undefined) return { ...unknown('No free walk joins the two places'), ...(goal.apart ? { apart: true as const } : {}) };
    const gap = goal.gap + out.gap;
    if (gap || from.plane !== 0 || target.plane !== 0 || start.y !== from.y || surfaceTile(target).y !== target.y) {
      return { ...unknown('The last tiles lead through a door, stairs or an entrance'), nearest: { tiles: walked, gap } };
    }
    return { status: 'ESTIMATED', source: topology.source, tiles: walked, reason: 'Real steps on the map of the installed game; doors count as open, movement speed is not verified' };
  });
}
