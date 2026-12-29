// Every way an account has open (fairy rings, spirit trees, gliders, quetzals, ships, teleports in the bag) as one graph with the walks between them.
// The planner asks it for the quickest trip, so a plan never runs across the sea when a ring is open. Solved once for a set of open ways.

import { STAIRS_TILES_PER_FLOOR, dist } from './banks';
import { BOAT_SECONDS, NET, TRANSPORT, type Point, type StopCondition } from './network';
import { TILES_PER_SECOND, readyTeleports, type TravelInput } from './travel';

/** Seconds of a trip: on foot at a run along the straight line, and riding or casting. */
export interface Trip { foot: number; ride: number; via: string }
type Edge = [from: number, to: number, ride: number, via: string];

/** Seconds to use a ring, a boat or a teleport, with its menu. */
const RIDE = { ring: 6, boat: BOAT_SECONDS, cast: 4 };
const seconds = (a: Point, b: Point) => (dist(a, b) + Math.abs(a.plane - b.plane) * STAIRS_TILES_PER_FLOOR) / TILES_PER_SECOND;
/** Straight lines hide the way around walls and water: the walk counts twice, as everywhere off the walking map (planning/trip.ts). */
const DETOUR = 2;

export type NetInput = Pick<TravelInput, 'members' | 'questsDone' | 'fairyRings'> & Parameters<typeof readyTeleports>[0];

/** The quests that open the fairy rings: the start alone is enough (transport.json, unlocks). */
export const RING_QUESTS: readonly string[] = TRANSPORT.unlocks?.fairyRings?.quests ?? [];
const conditions: StopCondition[] = [...NET.fairyRings, ...NET.spells, ...NET.items.flatMap((i) => i.dests), ...TRANSPORT.boats, ...[TRANSPORT.spiritTrees, NET.quetzals].flatMap((n) => (n ? [{ quest: n.quest }, ...n.trees, ...n.trees.map((t) => ({ quest: t.departQuest }))] : [])),
  ...(TRANSPORT.gliders ? [{ quest: TRANSPORT.gliders.quest }, ...TRANSPORT.gliders.stations] : [])];
/** Every quest that opens a way: the other quests leave the network as it is. */
export const NET_QUESTS: readonly string[] = [...new Set([...RING_QUESTS, ...conditions.flatMap((c) => [c.quest, ...(c.proof ?? [])])].filter((q): q is string => Boolean(q)))];

function openWays(inp: NetInput): { nodes: Point[]; edges: Edge[]; key: string } {
  const nodes: Point[] = [], edges: Edge[] = [], ids: string[] = [];
  const done = (quest: string | undefined) => !quest || Boolean(inp.questsDone?.includes(quest));
  const open = (c: StopCondition) => done(c.quest) && (!c.proof || c.proof.some(done));
  const add = (id: string, { x, y, plane }: Point) => { ids.push(id); return nodes.push({ x, y, plane }) - 1; };
  /** Ships from one pier share its node: the search time grows with the cube of the nodes. */
  const docks = new Map<string, number>(), dock = ({ x, y, plane }: Point) => {
    const at = docks.get(`${x},${y},${plane}`) ?? nodes.push({ x, y, plane }) - 1;
    docks.set(`${x},${y},${plane}`, at);
    return at;
  };
  const members = inp.members === true;
  if (members && inp.fairyRings) {
    const rings = NET.fairyRings.filter((r) => !r.underground && open(r)).map((r) => ({ code: r.code, i: add(r.code, { ...r, plane: 0 }) }));
    for (const a of rings) for (const b of rings) if (a !== b) edges.push([a.i, b.i, RIDE.ring, `fairy ring ${b.code}`]);
  }
  for (const [net, what] of [[TRANSPORT.spiritTrees, 'spirit tree'], [NET.quetzals, 'quetzal']] as const) {
    if (!members || !net || !done(net.quest)) continue;
    const stops = net.trees.filter((n) => done(n.quest) && !n.check).map((n) => ({ n, i: add(n.id, n) }));
    for (const a of stops) for (const b of stops) if (a !== b && !a.n.arriveOnly && done(a.n.departQuest)) edges.push([a.i, b.i, net.overheadSeconds + ((a.n.extraTiles ?? 0) + (b.n.extraTiles ?? 0)) / TILES_PER_SECOND, `${what} to ${b.n.name}`]);
  }
  const gliders = TRANSPORT.gliders;
  if (members && gliders && done(gliders.quest)) {
    const stops = gliders.stations.filter((n) => done(n.quest) && !n.check).map((n) => ({ n, i: add(n.id, n) }));
    for (const a of stops) for (const b of stops) if (a !== b && !a.n.arriveOnly && (a.n.id === gliders.hub || b.n.id === gliders.hub)) edges.push([a.i, b.i, gliders.overheadSeconds, `glider to ${b.n.name}`]);
  }
  for (const b of TRANSPORT.boats) if (open(b) && !(b.needs?.length && !b.proof) && (members || !(b.quest || b.members))) {
    ids.push(b.id);
    edges.push([dock(b.from), dock(b.to), RIDE.boat, `${b.name.startsWith('Boat') ? 'ship' : b.name.split(':')[0].toLowerCase()} to ${b.to.label}`]);
  }
  // A teleport starts anywhere: its landing is a node the trip can begin at (casts below).
  return { nodes, edges, key: `${ids.join()}|${members}` };
}

/** Best typical seconds between every two nodes, walks between them included, with the riding part and the last ride of the way. */
function solve(nodes: Point[], edges: Edge[]) {
  const n = nodes.length, cost = new Float64Array(n * n), ride = new Float64Array(n * n), via: string[] = new Array(n * n).fill('');
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) cost[i * n + j] = i === j ? 0 : DETOUR * seconds(nodes[i], nodes[j]);
  for (const [i, j, s, what] of edges) if (s < cost[i * n + j]) { cost[i * n + j] = s; ride[i * n + j] = s; via[i * n + j] = what; }
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) {
    const ik = cost[i * n + k];
    for (let j = 0; j < n; j++) if (ik + cost[k * n + j] < cost[i * n + j]) {
      cost[i * n + j] = ik + cost[k * n + j]; ride[i * n + j] = ride[i * n + k] + ride[k * n + j];
      via[i * n + j] = [via[i * n + k], via[k * n + j]].filter(Boolean).join(', ');
    }
  }
  return { cost, ride, via };
}

const solved = new Map<string, ReturnType<typeof solve>>();

/** The quickest trip that uses at least one open way; null when none is open. */
export function openNet(inp: NetInput): (from: Point, to: Point) => Trip | null {
  const { nodes, edges, key } = openWays(inp), n = nodes.length;
  const casts = readyTeleports(inp);
  if (!n && !casts.length) return () => null;
  let all = solved.get(key);
  if (!all) {
    if (solved.size > 40) solved.clear();
    solved.set(key, all = solve(nodes, edges));
  }
  const { cost, ride, via } = all;
  /** From a point: the best arrival at each node, on foot or by a cast first. */
  const starts = new Map<string, { cost: Float64Array; ride: Float64Array; via: string[] }>();
  const startAt = (from: Point) => {
    const at = `${from.x},${from.y},${from.plane}`, kept = starts.get(at);
    if (kept) return kept;
    const best = { cost: new Float64Array(n).fill(Infinity), ride: new Float64Array(n), via: new Array<string>(n).fill('') };
    const origins = [{ p: from, s: 0, what: '' }, ...casts.map((c) => ({ p: c.dest, s: RIDE.cast, what: c.via }))];
    for (const o of origins) for (let a = 0; a < n; a++) {
      const reach = o.s + DETOUR * seconds(o.p, nodes[a]);
      for (let b = 0; b < n; b++) {
        const c = reach + cost[a * n + b];
        if (c < best.cost[b] && (o.s || ride[a * n + b])) { best.cost[b] = c; best.ride[b] = o.s + ride[a * n + b]; best.via[b] = [o.what, via[a * n + b]].filter(Boolean).join(', '); }
      }
    }
    starts.set(at, best);
    return best;
  };
  return (from, to) => {
    const start = startAt(from);
    let total = Infinity, rode = 0, what = '';
    for (const c of casts) { const s = RIDE.cast + DETOUR * seconds(c.dest, to); if (s < total) { total = s; rode = RIDE.cast; what = c.via; } }
    for (let b = 0; b < n; b++) { const s = start.cost[b] + DETOUR * seconds(nodes[b], to); if (s < total) { total = s; rode = start.ride[b]; what = start.via[b]; } }
    return total === Infinity ? null : { foot: (total - rode) / DETOUR, ride: rode, via: what };
  };
}
