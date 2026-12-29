import type { WorldPoint } from '../player/playerState';
import { isUnderground } from './map.ts';
import { layerOf, squareOf, type Portal } from './portals.ts';

/** The walking map: 2 bits a tile (north open, east open), 1,024 bytes a region of 64 by 64 tiles. */
export interface CollisionSubset {
  source: { revision: string };
  /** Region numbers (x * 256 + y), in the order of `bits`. An upper floor of a cave lies 64 regions east for each floor up. */
  regions: readonly number[];
  bits: Uint8Array;
  /** Free passages that are no plain step: stiles, rope bridges, the Shantay Pass. [x, y, x, y], both ways; a 1 at the end is one way (a slide). */
  links?: readonly (readonly number[])[];
  /** Ways through a cave, one way each: [x, y, x, y, steps] from the hole to the way out (npm run build-ways-in). */
  tunnels?: readonly (readonly number[])[];
  /** Passages with a requirement (a quest, a level, an item): walked only to a place that nothing else leads to. */
  gated?: readonly (readonly number[])[];
  /** Agility shortcuts, one way each: [x, y, x, y, level, steps]. */
  climbs?: readonly (readonly number[])[];
  /** The game's words for a passage and its object, "Climb-over Stile 7527", with the tiles it starts at: x, y, x, y. */
  acts?: Readonly<Record<string, readonly number[]>>;
}
export interface WalkRoute {
  status: 'ESTIMATED' | 'UNKNOWN'; source: string; tiles: number | null; reason: string;
  /** UNKNOWN only: the reached tile closest to the target, so a cost layer may add a labelled door/stairs allowance. */
  nearest?: { tiles: number; gap: number };
  /** UNKNOWN only: both ends are on the map, on lands that no walk joins, or only a long one through a locked passage. */
  apart?: true;
}

const DELTAS = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]] as const;
/** Marks on a tile: a passage starts here, a searched target lies here. */
const LINKED = 4, GOAL = 8;
/** Guilds with doors on two sides that need a level, so nobody crosses one to somewhere else: the box [x, y, x, y] and the y of its western doors.
 * https://oldschool.runescape.wiki/w/Wizards%27_Guild and https://oldschool.runescape.wiki/w/Woodcutting_Guild */
const GUILDS = [[2585, 3083, 2596, 3092, 3087, 3088], [1563, 3472, 1657, 3518, 3487, 3488]];
/** Deeper than any walk. */
const NEVER = 65_535;
/** A walk through a passage with a requirement is at most this long: from farther away the player rides, as a free player must to Corsair Cove. */
const LOCKED_WALK = 400;
/** An object, a counter or a wide tree keeps you at most this far from the tile of a place. */
const REACH = 10;

/** Static outdoor topology. Doors and gates count as open; passages with a requirement are not on it. */
export function collisionSubset(data: CollisionSubset) {
  if (data.bits.length !== data.regions.length * 1024) throw new Error('Invalid collision subset');
  if (new Set(data.regions).size !== data.regions.length) throw new Error('Duplicate collision region');
  // Tiles are numbered region by region: 4,096 each, a column of 64 after the other. -1 is off the map.
  const slots = new Int16Array(65_536).fill(-1), size = data.regions.length * 4096;
  data.regions.forEach((region, slot) => { slots[region] = slot; });
  const index = (x: number, y: number, plane = 0) => {
    const slot = slots[((x >> 6) + plane * 64) * 256 + (y >> 6)];
    return slot < 0 ? -1 : slot * 4096 + (x & 63) * 64 + (y & 63);
  };
  const pointOf = (tile: number): WorldPoint => {
    const region = data.regions[tile >> 12];
    return { x: (region >> 8 & 63) * 64 + (tile >> 6 & 63), y: (region & 255) * 64 + (tile & 63), plane: region >> 14 };
  };
  const moves = DELTAS.map(([dx, dy]) => dx * 64 + dy);
  /** The tile one step away in a direction of DELTAS, also across the border of a region. */
  const inner = (tile: number) => { const x = tile >> 6 & 63, y = tile & 63; return x > 0 && x < 63 && y > 0 && y < 63; };
  const beside = (tile: number, i: number) => {
    if (inner(tile)) return tile + moves[i];
    const p = pointOf(tile);
    return index(p.x + DELTAS[i][0], p.y + DELTAS[i][1], p.plane);
  };
  const edges = new Uint8Array(size);
  for (let slot = 0; slot < data.regions.length; slot++) for (let tile = 0; tile < 4096; tile++) {
    edges[slot * 4096 + (tile & 63) * 64 + (tile >> 6)] = (data.bits[slot * 1024 + (tile >> 2)] >> ((tile & 3) * 2)) & 3;
  }
  const north = (i: number) => i >= 0 && (edges[i] & 1) !== 0, east = (i: number) => i >= 0 && (edges[i] & 2) !== 0;
  /** The open steps of a tile as bits in DELTAS order. All four edges around a corner must be open. */
  const steps = new Uint8Array(size);
  let open = 0;
  for (let i = 0; i < size; i++) {
    const n = north(i), e = east(i), below = beside(i, 4), left = beside(i, 6), s = north(below), w = east(left);
    if (!n && !e && !s && !w) continue;
    open++;
    const above = beside(i, 0), right = beside(i, 2), corner = beside(i, 5);
    steps[i] = (n ? 1 : 0) | (e ? 4 : 0) | (s ? 16 : 0) | (w ? 64 : 0)
      | (n && e && east(above) && north(right) ? 2 : 0) | (s && e && east(below) && north(beside(i, 3)) ? 8 : 0)
      | (s && w && east(corner) && north(corner) ? 32 : 0) | (n && w && east(beside(i, 7)) && north(left) ? 128 : 0);
  }
  const links = new Map<number, number[]>();
  for (const [ax, ay, bx, by] of [...data.links ?? [], ...data.tunnels ?? []]) for (const [a, b] of [[index(ax, ay), index(bx, by)], [index(bx, by), index(ax, ay)]]) {
    links.set(a, [...links.get(a) ?? [], b]);
    edges[a] |= LINKED;
  }
  for (const [ax, ay] of data.climbs ?? []) edges[index(ax, ay)] |= LINKED;
  const queue = new Int32Array(open + 2 * (links.size + (data.climbs ?? []).length) + 512), depth = new Uint16Array(size);
  let reached = 0;
  let shut: Iterable<number> = [];
  /** The way out of each cave that begins at a tile, and the steps to it; `holes` is the same from the way out. */
  const caves = new Map<number, [tile: number, steps: number][]>(), holes = new Map<number, [tile: number, steps: number][]>();
  /** The shortcuts of an Agility level, from each end: [other end, steps]. */
  type Climbs = Map<number, [tile: number, steps: number, level: number][]>;
  const levels = new Map<number, { out: Climbs; back: Climbs }>();
  const climbsOf = (agility: number) => {
    const known = levels.get(agility);
    if (known) return known;
    const out: Climbs = new Map(), back: Climbs = new Map();
    for (const [ax, ay, bx, by, level, steps] of data.climbs ?? []) if (level <= agility) {
      const a = index(ax, ay), b = index(bx, by);
      out.set(a, [...out.get(a) ?? [], [b, steps, level]]);
      back.set(b, [...back.get(b) ?? [], [a, steps, level]]);
    }
    levels.set(agility, { out, back });
    return { out, back };
  };
  let climbs = climbsOf(0), words: Map<number, string> | undefined;
  /** The ways out ahead of a flood, with their depth. */
  let ahead: [tile: number, depth: number][] = [];
  const comeOut = (now: number, tail: number) => {
    for (const [tile, d] of ahead) if (d === now && depth[tile] === 0) { depth[tile] = d; queue[tail++] = tile; }
    ahead = ahead.filter(([, d]) => d > now);
    return tail;
  };
  /** Walks from the open tiles in `starts` until every goal tile is `found`, or everywhere without goals. Depth is 1 at a start, 0 where nobody came.
   * Nobody enters the tiles in `closed`. `over` is `everyWay` to use the passages with a requirement too.
   * `agility` opens the shortcuts up to that level. */
  function flood(starts: readonly number[], goals: Iterable<number> = [], found: (tile: number) => boolean = () => false, closed: Iterable<number> = [], over: ReadonlyMap<number, readonly number[]> = links, agility = 0) {
    climbs = climbsOf(agility);
    // The planner runs this over the whole mainland for each new position, so the loop works on locals and spells out open ground.
    const [up, upRight, right, downRight, down, downLeft, left, upLeft] = moves;
    let tail = 0, due = NEVER;
    ahead = [];
    for (let i = 0; i < reached; i++) depth[queue[i]] = 0;
    for (const tile of shut) depth[tile] = 0;
    shut = closed;
    for (const tile of closed) depth[tile] = 65_535;
    for (const tile of starts) { depth[tile] = 1; queue[tail++] = tile; }
    for (const tile of goals) edges[tile] |= GOAL;
    for (let at = 0; at < tail || due < NEVER; at++) {
      if (at === tail || depth[queue[at]] >= due) {
        tail = comeOut(due, tail);
        due = Math.min(NEVER, ...ahead.map(([, d]) => d));
        if (at === tail) { at--; continue; }
      }
      const tile = queue[at], open = steps[tile], d = depth[tile] + 1, marks = edges[tile];
      if (marks & GOAL && found(tile)) break;
      if (inner(tile)) {
        let next = tile + up;
        if (open & 1 && depth[next] === 0) { depth[next] = d; queue[tail++] = next; }
        next = tile + right;
        if (open & 4 && depth[next] === 0) { depth[next] = d; queue[tail++] = next; }
        next = tile + down;
        if (open & 16 && depth[next] === 0) { depth[next] = d; queue[tail++] = next; }
        next = tile + left;
        if (open & 64 && depth[next] === 0) { depth[next] = d; queue[tail++] = next; }
        if (open & 0b10101010) {
          next = tile + upRight;
          if (open & 2 && depth[next] === 0) { depth[next] = d; queue[tail++] = next; }
          next = tile + downRight;
          if (open & 8 && depth[next] === 0) { depth[next] = d; queue[tail++] = next; }
          next = tile + downLeft;
          if (open & 32 && depth[next] === 0) { depth[next] = d; queue[tail++] = next; }
          next = tile + upLeft;
          if (open & 128 && depth[next] === 0) { depth[next] = d; queue[tail++] = next; }
        }
      } else for (let i = 0; i < 8; i++) if (open & (1 << i)) {
        const next = beside(tile, i);
        if (depth[next] === 0) { depth[next] = d; queue[tail++] = next; }
      }
      if (marks & LINKED) {
        for (const next of over.get(tile) ?? []) if (depth[next] === 0) { depth[next] = d; queue[tail++] = next; }
        for (const ways of [caves, climbs.out]) for (const [next, steps] of ways.get(tile) ?? []) { ahead.push([next, d + steps - 1]); due = Math.min(due, d + steps - 1); }
      }
    }
    reached = tail;
    for (const tile of goals) edges[tile] &= ~GOAL;
  }
  /** The land of a tile (0: blocked), so a target across water costs no search. */
  const land = new Uint16Array(size), group = [0];
  for (let start = 0; start < size; start++) {
    if (land[start] || !steps[start]) continue;
    const id = group.length;
    flood([start]);
    for (let i = 0; i < reached; i++) land[queue[i]] = id;
    group.push(id);
  }
  // Both ways while the lands are counted; from here on nobody climbs a slide.
  const into = new Map(links), cut = (ways: Map<number, number[]>, a: number, b: number) => ways.set(a, ways.get(a)!.filter(tile => tile !== b));
  for (const [ax, ay, bx, by, oneWay] of data.links ?? []) if (oneWay) {
    const a = index(ax, ay), b = index(bx, by);
    cut(links, b, a); cut(into, a, b);
  }
  for (const [ax, ay, bx, by, steps] of data.tunnels ?? []) {
    const a = index(ax, ay), b = index(bx, by);
    for (const ways of [links, into]) { cut(ways, a, b); cut(ways, b, a); }
    caves.set(a, [...caves.get(a) ?? [], [b, steps]]);
    holes.set(b, [...holes.get(b) ?? [], [a, steps]]);
  }
  /** Lands joined by passages with a requirement carry one group number. */
  const everyWay = new Map(links), slides = (data.links ?? []).filter(row => row[4]);
  for (const [ax, ay, bx, by, oneWay] of data.gated ?? []) {
    // The locked way back of a slide lies on one land with it.
    const back = slides.some(([x, y, toX, toY]) => near({ x, y }, { x: bx, y: by }, MOUTH) && near({ x: toX, y: toY }, { x: ax, y: ay }, MOUTH));
    for (const [from, to] of oneWay ? [[index(ax, ay), index(bx, by)]] : [[index(ax, ay), index(bx, by)], [index(bx, by), index(ax, ay)]]) {
      if (land[from] === land[to] && !back) continue;
      everyWay.set(from, [...everyWay.get(from) ?? [], to]);
      into.set(to, [...into.get(to) ?? [], from]);
      edges[from] |= LINKED;
    }
    const a = group[land[index(ax, ay)]], b = group[land[index(bx, by)]];
    if (a && b && a !== b) group.forEach((g, id) => { if (g === b) group[id] = a; });
  }
  return {
    source: `Walking map ${data.source.revision}`,
    covers: (p: WorldPoint) => Number.isInteger(p.x) && Number.isInteger(p.y) && index(p.x, p.y, p.plane) >= 0,
    index, pointOf, flood, depth, land, everyWay,
    /** The tile one step nearer to the start of the last flood, and its direction: the one of the step before where it can be. */
    back(tile: number, before: number): [tile: number, direction: number] {
      const nearer = (next: number) => depth[next] === depth[tile] - 1;
      for (const i of [before, 0, 1, 2, 3, 4, 5, 6, 7]) if (i >= 0 && steps[tile] & (1 << i) && nearer(beside(tile, i))) return [beside(tile, i), i];
      const hole = [...holes.get(tile) ?? [], ...climbs.back.get(tile) ?? []].find(([from, steps]) => depth[from] > 0 && depth[from] + steps === depth[tile]);
      return [(into.get(tile) ?? []).find(nearer) ?? hole?.[0] ?? tile, -1];
    },
    /** Whether a walk goes on through a cave from here. */
    isHole: (p: WorldPoint) => caves.has(index(p.x, p.y)),
    throughCave: (a: number, b: number) => caves.get(a)?.some(([tile]) => tile === b) ?? false,
    groupOf: (tile: number) => group[land[tile]],
    /** The Agility level that the passage from `a` to `b` asks for and the last search did not have. */
    needAt(a: WorldPoint, b?: WorldPoint): number | undefined {
      const at = index(a.x, a.y, a.plane), end = b && index(b.x, b.y, b.plane);
      if (links.get(at)?.some((to) => to === end) || climbs.out.get(at)?.some(([to]) => to === end)) return undefined;
      return climbsOf(99).out.get(at)?.find(([to]) => to === end)?.[2];
    },
    /** What the player does at the passage from `a` to `b`, or to somewhere far; null for a plain step. */
    actAt(a: WorldPoint, b?: WorldPoint): string | null {
      const at = index(a.x, a.y, a.plane), ends = [...everyWay.get(at) ?? [], ...(climbs.out.get(at) ?? []).map(([end]) => end)];
      if (b && !ends.includes(index(b.x, b.y, b.plane))) return null;
      words ??= new Map(Object.entries(data.acts ?? {}).flatMap(([act, starts]) => starts.flatMap((x, i): [number, string][] => (i % 2 ? [] : [[index(x, starts[i + 1]), act]]))));
      return words.get(at) ?? null;
    },
    /** The doors of the guilds that hold none of these places. */
    guildDoors: (places: readonly { x: number; y: number }[]): number[] => GUILDS.filter(([left, bottom, right, top]) => (
      !places.some(p => p.x >= left && p.x <= right && p.y >= bottom && p.y <= top))).flatMap(([left, , , , ...doors]) => doors.map(y => index(left, y))).filter(tile => tile >= 0),
    canStep(x: number, y: number, dx: number, dy: number, plane = 0): boolean {
      const i = DELTAS.findIndex(([ex, ey]) => ex === dx && ey === dy);
      const tile = index(x, y, plane);
      return i >= 0 && tile >= 0 && (steps[tile] & (1 << i)) !== 0;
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
const surfaceTile = (p: WorldPoint): WorldPoint => ({ x: p.x, y: isUnderground(p) ? p.y - 6400 : p.y, plane: 0 });

/** The open tiles nearest to a place, all at one distance. Above ground that is on the ground floor. */
function around(topology: SurfaceTopology, p: WorldPoint) {
  for (let r = 0; r <= REACH; r++) {
    const ring: number[] = [];
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
      const q = { x: p.x + dx, y: p.y + dy, plane: layerOf(p.y) ? p.plane : 0 };
      if (Math.max(Math.abs(dx), Math.abs(dy)) === r && topology.covers(q) && topology.land[topology.index(q.x, q.y, q.plane)]) ring.push(topology.index(q.x, q.y, q.plane));
    }
    if (ring.length) return { gap: r, ring };
  }
  return null;
}

/** One flood for all requested targets. Run in a worker, never a React render or RuneLite tick. */
export function walkRoutes(topology: SurfaceTopology, from: WorldPoint, targets: readonly WorldPoint[], agility = 0): WalkRoute[] {
  const unknown = (reason: string): WalkRoute => ({ status: 'UNKNOWN', source: topology.source, tiles: null, reason });
  // A quest that ends upstairs or in a dungeon left the player without any walking time.
  const start = surfaceTile(from);
  if (!topology.covers(start)) return targets.map(() => unknown('Origin is outside the walking map'));
  // An origin inside furniture or a booth ring (the Grand Exchange centre) starts from the open tiles next to it.
  const out = around(topology, start);
  if (!out) return targets.map(() => unknown('The origin tile is enclosed'));
  const lands = new Set(out.ring.map(tile => topology.land[tile])), groups = new Set(out.ring.map(tile => topology.groupOf(tile)));
  const goals = targets.map(target => {
    const place = surfaceTile(target);
    if (!topology.covers(place)) return null;
    const { gap, ring } = around(topology, place) ?? { gap: 0, ring: [] }, joined = ring.filter(tile => lands.has(topology.land[tile]));
    // A place that is too far in a straight line needs no search.
    const locked = joined.length || !near(place, start, LOCKED_WALK) ? [] : ring.filter(tile => groups.has(topology.groupOf(tile)));
    return { gap, ring: joined.length ? joined : locked, locked: locked.length > 0, apart: !joined.length };
  });
  const tiles = new Map<number, number>(), doors = topology.guildDoors([start, ...targets]);
  for (const locked of [false, true]) {
    const open = new Map<number, number[]>();
    goals.forEach((goal, i) => { if (goal?.locked === locked) for (const tile of goal.ring) open.set(tile, [...open.get(tile) ?? [], i]); });
    const wanted = new Set([...open.values()].flat());
    if (wanted.size) topology.flood(out.ring, [...open.keys()], tile => {
      for (const i of open.get(tile)!) if (wanted.delete(i)) tiles.set(i, topology.depth[tile] - 1);
      return !wanted.size;
    }, doors, locked ? topology.everyWay : undefined, agility);
  }
  return targets.map((target, i) => {
    const goal = goals[i], walked = tiles.get(i);
    if (goal === null) return unknown('Destination is outside the walking map');
    if (walked === undefined || (goal.locked && walked > LOCKED_WALK)) return { ...unknown('No free walk joins the two places'), ...(goal.apart ? { apart: true as const } : {}) };
    const gap = goal.gap + out.gap;
    if (goal.locked) return { ...unknown('A passage on the way needs a quest, a level or an item'), nearest: { tiles: walked, gap } };
    if (gap || from.plane !== 0 || target.plane !== 0 || start.y !== from.y || surfaceTile(target).y !== target.y) {
      return { ...unknown('The last tiles lead through a door, stairs or an entrance'), nearest: { tiles: walked, gap } };
    }
    return { status: 'ESTIMATED', source: topology.source, tiles: walked, reason: 'Real steps on the map of the installed game; doors count as open, movement speed is not verified' };
  });
}

/** Whether two places are on different lands. */
export function apartOnFoot(topology: SurfaceTopology, from: WorldPoint, to: WorldPoint): boolean {
  const start = around(topology, from), goal = around(topology, to);
  if (!start || !goal) return false;
  const lands = new Set(start.ring.map(tile => topology.land[tile]));
  return !goal.ring.some(tile => lands.has(topology.land[tile]));
}

/** Corners the game gets at once; near the last one it asks again. */
const MAX_CORNERS = 120;
/** A longer jump is a ladder or a tunnel: the arrow leads to it, and the way goes on from its other end. */
const JUMP = 12;

const near = (a: { x: number; y: number }, b: { x: number; y: number }, reach: number): boolean => Math.abs(a.x - b.x) <= reach && Math.abs(a.y - b.y) <= reach;
/** The place on the map: an upper floor of a cave lies 4,096 tiles east for each floor up. */
export const lifted = (p: WorldPoint): { x: number; y: number } => ({ x: p.x + p.plane * 4096, y: p.y });
/** A place on the map where a monster attacks players up to twice its level. */
export interface Foe { x: number; y: number; level: number; name: string }
/** The monsters a walk passes, strongest first, and the steps left after the last of them. */
export interface FoesOnWalk { text: string; left: number }
/** A monster notices a player this near. At an end of the walk it cannot be avoided. */
const NOTICE = 4, AT_THE_END = 8;
/** The way around monsters may be this much longer. */
const DETOUR = 1.5, DETOUR_TILES = 15;

/** The corners of the walk between two places of one map, for the arrow in the game; null where no walk is known.
 * It goes around `foes`, the marks of monsters that would attack, where the way around is not much longer. */
export function walkCorners(topology: SurfaceTopology, from: WorldPoint, to: WorldPoint, foes: readonly { x: number; y: number }[] = [], agility = 0): WorldPoint[] | null {
  if (!topology.covers(from) || !topology.covers(to)) return null;
  const start = around(topology, from), goal = around(topology, to);
  if (!start || !goal) return null;
  const doors = topology.guildDoors([from, to]);
  const search = (closed: Iterable<number>, over?: typeof topology.everyWay): number[] | null => {
    let end = -1;
    topology.flood(start.ring, goal.ring, tile => { end = tile; return true; }, closed, over, agility);
    if (end < 0) return null;
    const tiles = [end];
    for (let tile = end, direction = -1; topology.depth[tile] > 1;) {
      [tile, direction] = topology.back(tile, direction);
      tiles.push(tile);
    }
    return tiles.reverse();
  };
  let tiles = search(doors), over: typeof topology.everyWay | undefined;
  if (!tiles && near(from, to, LOCKED_WALK)) tiles = search(doors, over = topology.everyWay);
  if (!tiles || (over && tiles.length > LOCKED_WALK)) return null;
  const noticed = new Set(foes.filter(foe => !near(foe, lifted(from), AT_THE_END) && !near(foe, lifted(to), AT_THE_END)).flatMap(foe => {
    const out: number[] = [];
    for (let x = foe.x - NOTICE; x <= foe.x + NOTICE; x++) for (let y = foe.y - NOTICE; y <= foe.y + NOTICE; y++) out.push(topology.index(x, y));
    return out.filter(tile => tile >= 0);
  }));
  if (tiles.some(tile => noticed.has(tile))) {
    const around = search([...noticed, ...doors], over);
    if (around && around.length <= tiles.length * DETOUR + DETOUR_TILES) tiles = around;
    else noticed.clear();
  }
  const walk = tiles.map(topology.pointOf);
  if (walk.length === 1) return null;
  /** Whether the straight line the game draws between two tiles crosses no wall. */
  const clear = (a: WorldPoint, b: WorldPoint) => {
    if (a.plane !== b.plane) return false;
    const dx = b.x - a.x, dy = b.y - a.y, n = Math.max(Math.abs(dx), Math.abs(dy));
    for (let k = 0, x = a.x, y = a.y; k < n; k++) {
      const nx = a.x + Math.round(dx * (k + 1) / n), ny = a.y + Math.round(dy * (k + 1) / n);
      if (!topology.canStep(x, y, nx - x, ny - y, a.plane) || noticed.has(topology.index(nx, ny, a.plane))) return false;
      x = nx; y = ny;
    }
    return true;
  };
  const corners = [walk[0]];
  for (let i = 1; i < walk.length && corners.length < MAX_CORNERS; i++) {
    if (walk[i].plane !== walk[i - 1].plane || !near(walk[i], walk[i - 1], JUMP) || topology.throughCave(tiles[i - 1], tiles[i])) break;
    if (i + 1 === walk.length || !clear(corners[corners.length - 1], walk[i + 1])) corners.push(walk[i]);
  }
  // On a ladder's own tile the line is that tile.
  return corners.length > 1 ? corners : [walk[0], walk[0]];
}

/** A passage on a walk: the bend it starts at, the object and what the player does with it. */
export interface Act { i: number; id: number; action: string }
export function actsOnWalk(topology: SurfaceTopology, corners: readonly WorldPoint[], to: WorldPoint): Act[] {
  return corners.flatMap((at, i) => {
    // The last bend is one only when the walk goes on from the other end of it.
    if (i + 1 === corners.length && at.plane === to.plane && near(at, to, REACH)) return [];
    const words = /^(.*) (\d+)$/.exec(topology.actAt(at, corners[i + 1]) ?? ''), need = topology.needAt(at, corners[i + 1]);
    return words ? [{ i, id: Number(words[2]), action: `${words[1]}${need ? ` (${need} Agility)` : ''}` }] : [];
  });
}

/** The monsters beside a walk that the way around could not avoid; null for none. Those at its ends are no surprise, nor more of the kind at the target. */
export function foesOnWalk(bends: readonly WorldPoint[], to: WorldPoint, foes: readonly Foe[]): FoesOnWalk | null {
  const corners = bends.map(lifted);
  const there = new Set(foes.filter(foe => near(foe, lifted(to), AT_THE_END)).map(foe => foe.name));
  const passing = foes.filter(foe => !near(foe, corners[0], AT_THE_END) && !there.has(foe.name)), met = new Map<string, number>();
  let steps = 0, last = 0;
  for (let i = 1; i < corners.length; i++) {
    const a = corners[i - 1], b = corners[i], n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    for (let k = 1; k <= n; k++) {
      const at = { x: a.x + Math.round((b.x - a.x) * k / n), y: a.y + Math.round((b.y - a.y) * k / n) };
      steps++;
      for (const foe of passing) if (near(foe, at, NOTICE)) { met.set(foe.name, Math.max(foe.level, met.get(foe.name) ?? 0)); last = steps; }
    }
  }
  if (!met.size) return null;
  return { text: [...met].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([name, level]) => `${name} (level ${level})`).join(', '), left: steps - last };
}

/** Real steps between the way in of a spot and its bank; null in a dungeon or where no walk is known. The stairs to the bank are not counted. */
export function bankWalks(topology: SurfaceTopology, spots: readonly { place: WorldPoint; entry?: WorldPoint; waypoints?: readonly WorldPoint[]; bank?: string; ferry?: string }[], places: Readonly<Record<string, WorldPoint>>, boats: readonly { id: string; from: WorldPoint; to: WorldPoint }[]): (number | null)[] {
  const steps = (a: WorldPoint, b: WorldPoint) => {
    if (![a, b].every(p => topology.covers({ ...p, plane: 0 }))) return null;
    const [route] = walkRoutes(topology, a, [b]);
    return route.tiles ?? (route.nearest ? route.nearest.tiles + route.nearest.gap : null);
  };
  return spots.map(spot => {
    const way = spot.waypoints?.[0] ?? spot.entry ?? spot.place, bank = spot.bank ? places[spot.bank] : undefined;
    const boat = spot.ferry ? boats.find(b => b.id === spot.ferry) : undefined;
    if (!bank) return null;
    if (!boat) return steps(way, bank);
    const there = steps(way, boat.from), on = steps(boat.to, bank);
    return there === null || on === null ? null : there + on;
  });
}

type NamedBank = WorldPoint & { label: string; members?: boolean; quest?: string };
/** A bank this much farther than the nearest one is still a fine answer. */
const FINE_TILES = 15;

/** The places where the straight line names a clearly worse bank, with the right ones in order: "x,y" -> "Draynor Bank|Lumbridge Bank".
 * That is each nearer bank behind a quest, the first one of a member and the first one of everybody. */
export function bankTable(topology: SurfaceTopology, places: readonly WorldPoint[], banks: readonly NamedBank[], floorTiles: number): Record<string, string> {
  const out: Record<string, string> = {};
  for (const place of places) {
    const from = { ...place, plane: 0 };
    if (!topology.covers(from) || out[`${place.x},${place.y}`]) continue;
    const rows = walkRoutes(topology, from, banks).map((route, i) => {
      const bank = banks[i], stairs = bank.plane * floorTiles;
      return { bank, line: Math.max(Math.abs(bank.x - place.x), Math.abs(bank.y - place.y)) + stairs, walk: (route.tiles ?? (route.nearest ? route.nearest.tiles + route.nearest.gap : Infinity)) + stairs };
    }).sort((a, b) => a.walk - b.walk);
    const open = (row: (typeof rows)[number]) => !row.bank.members && !row.bank.quest;
    // For a free account, a member and a member with the quests done alike.
    const wrong = [rows.filter(open), rows.filter(row => !row.bank.quest), rows].some(own => {
      const lined = own.reduce((best, row) => (row.line < best.line ? row : best));
      return Number.isFinite(own[0].walk) && topology.covers({ ...lined.bank, plane: 0 }) && lined.walk > own[0].walk + FINE_TILES;
    });
    const reached = rows.filter(row => Number.isFinite(row.walk)), member = reached.findIndex(row => !row.bank.quest), free = reached.find(open);
    if (wrong) out[`${place.x},${place.y}`] = [...new Set([...reached.slice(0, member + 1), ...(free ? [free] : [])])].map(row => row.bank.label).join('|');
  }
  return out;
}

/** Where the quests lead: the start of each step and the tile of each stage line. */
export function questPlaces(steps: readonly { mapLocation?: WorldPoint | null }[], quests: Readonly<Record<string, { stages: readonly { do: readonly { at?: readonly number[] }[] }[] }>>): WorldPoint[] {
  const lines = Object.values(quests).flatMap(quest => quest.stages.flatMap(stage => stage.do.flatMap(line => (line.at ? [{ x: line.at[0], y: line.at[1], plane: line.at[2] }] : []))));
  return [...steps.flatMap(step => (step.mapLocation ? [step.mapLocation] : [])), ...lines];
}

/** Ground smaller than this is an islet that only a cave leads to. */
const MIN_GROUND = 1_500;
/** A hole in the Wilderness is taken only when no other one leads to the cave. */
const inWilderness = (p: { x: number; y: number }) => p.x >= 2944 && p.x < 3392 && p.y >= 3520 && p.y < 3968;
const LAST_CHOICE = 5_000;

/** The hole above ground that leads to each square of the caves by the shortest walk: "x,y" -> square, steps, square, steps.
 * `gated` is the same cave map with the passages that need something: used where nothing else leads. */
export function waysIn(surface: SurfaceTopology, caves: SurfaceTopology, gated: SurfaceTopology, portals: readonly Portal[]): Record<string, number[]> {
  const ground = new Map<number, number>();
  for (const land of surface.land) ground.set(land, (ground.get(land) ?? 0) + 1);
  const holes = portals.filter(way => {
    const from = !layerOf(way.y) && layerOf(way.toY) ? around(surface, { ...way, plane: 0 }) : null;
    return from && ground.get(surface.land[from.ring[0]])! >= MIN_GROUND;
  });
  const hole = new Int16Array(caves.depth.length).fill(-1), walk = new Uint16Array(hole.length).fill(65_535);
  for (const [map, open] of [[caves, holes.filter(way => !way.req)], [gated, holes]] as const) {
    const known = hole.slice();
    for (const way of open) {
      const to = around(map, { x: way.toX, y: way.toY, plane: way.toPlane });
      if (!to) continue;
      map.flood(to.ring);
      const extra = inWilderness(way) ? LAST_CHOICE : 0, at = holes.indexOf(way);
      for (let tile = 0; tile < hole.length; tile++) if (known[tile] < 0 && map.depth[tile] && map.depth[tile] + extra < walk[tile]) {
        walk[tile] = map.depth[tile] + extra;
        hole[tile] = at;
      }
    }
  }
  const squares = new Map<number, Map<number, { tiles: number; steps: number }>>();
  hole.forEach((at, tile) => {
    if (at < 0) return;
    const square = squareOf(caves.pointOf(tile)), votes = squares.get(square) ?? new Map<number, { tiles: number; steps: number }>();
    const { tiles, steps } = votes.get(at) ?? { tiles: 0, steps: 0 };
    squares.set(square, votes.set(at, { tiles: tiles + 1, steps: steps + walk[tile] % LAST_CHOICE }));
  });
  const out: Record<string, number[]> = {};
  for (const [square, votes] of [...squares].sort((a, b) => a[0] - b[0])) {
    const [at, { tiles, steps }] = [...votes].sort((a, b) => b[1].tiles - a[1].tiles)[0];
    (out[`${holes[at].x},${holes[at].y}`] ??= []).push(square, Math.round(steps / tiles));
  }
  return out;
}

/** A passage with a requirement from one tile to the next is a door: the map has it open. */
const isDoor = ([ax, ay, bx, by]: readonly number[]) => near({ x: ax, y: ay }, { x: bx, y: by }, 1);
/** Holes and ways out this far from open ground belong to an upper floor or an islet. */
const MOUTH = 3;
/** The secret wall under Crandor opens for the player who came by ship, so no walk leads to the island. */
const CRANDOR = { x: 2834, y: 3258 };
/** The free ways through a cave between two lands, the shortest for each pair: [x, y, x, y, steps]. `surface` has no tunnels yet, `locked` are the doors below that need something. */
export function tunnelsOf(surface: SurfaceTopology, caves: SurfaceTopology, portals: readonly Portal[], locked: readonly (readonly number[])[]): number[][] {
  const shut = locked.filter(isDoor).map(([x, y]) => caves.index(x, y));
  const mouth = (map: SurfaceTopology, p: WorldPoint) => {
    const spot = around(map, p);
    return spot && spot.gap <= MOUTH ? spot.ring[0] : -1;
  };
  const free = portals.filter(way => !way.req && (layerOf(way.y) || !way.plane) && (layerOf(way.toY) || !way.toPlane)).map(way => ({ way, down: !layerOf(way.y) && layerOf(way.toY) > 0, up: layerOf(way.y) > 0 && !layerOf(way.toY) }));
  const outs = free.filter(({ way, up }) => up && !inWilderness({ x: way.toX, y: way.toY }) && !near({ x: way.toX, y: way.toY }, CRANDOR, REACH))
    .map(({ way }) => ({ from: mouth(caves, way), to: mouth(surface, { x: way.toX, y: way.toY, plane: 0 }) })).filter(out => out.from >= 0 && out.to >= 0);
  const best = new Map<string, number[]>();
  for (const { way, down } of free) {
    const hole = down && !inWilderness(way) && !near(way, CRANDOR, REACH) ? mouth(surface, way) : -1, inside = hole < 0 ? -1 : mouth(caves, { x: way.toX, y: way.toY, plane: way.toPlane });
    if (inside < 0) continue;
    caves.flood([inside], [], undefined, shut);
    for (const out of outs) {
      const lands = [surface.land[hole], surface.land[out.to]], steps = caves.depth[out.from] + 1, pair = lands.join(' ');
      if (lands[0] === lands[1] || !caves.depth[out.from] || steps >= (best.get(pair)?.[4] ?? NEVER)) continue;
      const a = surface.pointOf(hole), b = surface.pointOf(out.to);
      best.set(pair, [a.x, a.y, b.x, b.y, steps]);
    }
  }
  return [...best.values()];
}

/** The rooms of the caves that free passages join: the rows of the portals that leave the room, and its squares. */
export function caveRooms(caves: SurfaceTopology, portals: readonly Portal[]): [number[], number[]][] {
  const votes = new Map<number, Map<number, number>>();
  caves.land.forEach((land, tile) => {
    if (!land) return;
    const square = squareOf(caves.pointOf(tile)), lands = votes.get(square) ?? new Map<number, number>();
    votes.set(square, lands.set(land, (lands.get(land) ?? 0) + 1));
  });
  const roomOf = new Map([...votes].map(([square, lands]) => [square, [...lands].sort((a, b) => b[1] - a[1])[0][0]]));
  const rooms = new Map<number, [number[], number[]]>();
  portals.forEach((way, row) => {
    if (!layerOf(way.y)) return;
    const ring = around(caves, way)?.ring.map(tile => caves.land[tile]);
    for (const land of new Set(ring ?? [roomOf.get(squareOf(way)) ?? 0])) if (land) rooms.set(land, [[...(rooms.get(land)?.[0] ?? []), row], []]);
  });
  for (const [square, land] of [...roomOf].sort((a, b) => a[0] - b[0])) rooms.get(land)?.[1].push(square);
  return [...rooms.values()].filter(([, squares]) => squares.length);
}
