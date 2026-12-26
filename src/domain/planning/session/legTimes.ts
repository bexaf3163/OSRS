// Walking minutes of the planner's legs. The map never changes, so an answer stays good for every later state of the game: asking again
// after each change of the facts (every 2 s of play) left most Members quests with no travel time.
import { createWalkingCosts } from '../trip';
import type { DecisionScope, Minutes } from '../contracts';
import type { WorldPoint } from '../../player/playerState';
import type { RouteBatch } from '../../../services/worldRoutes';

export interface Leg { from: WorldPoint; to: WorldPoint }
/** Geometry belongs to no character or snapshot. */
const SCOPE = { characterId: 'map', mode: 'members' as const, gameSessionId: 'map', snapshotRevision: 0 };
/** A leg whose search fails this often stays UNKNOWN for the session. */
const TRIES = 2;

const pointKey = (p: WorldPoint) => `${p.x},${p.y},${p.plane}`;
export const legKey = (leg: Leg) => `${pointKey(leg.from)}>${pointKey(leg.to)}`;

export interface LegTimes {
  /** Minutes, null when no search can tell, undefined while nobody has asked. */
  get(leg: Leg): Minutes | null | undefined;
  /** The legs the current plan lacks; they replace the ones still waiting. `answered` runs once when none is left. */
  want(legs: readonly Leg[], answered: () => void): void;
}

type Search = (scope: DecisionScope, from: WorldPoint, targets: readonly WorldPoint[]) => Promise<RouteBatch | null>;

export function createLegTimes(search: Search): LegTimes {
  const known = new Map<string, Minutes | null>(), failed = new Map<string, number>();
  let waiting: readonly Leg[] = [], tell = () => {}, running = false;
  async function run() {
    running = true;
    let grown = false;
    for (;;) {
      const open = waiting.filter(leg => !known.has(legKey(leg)));
      if (!open.length) break;
      const { from } = open[0], legs = open.filter(leg => pointKey(leg.from) === pointKey(from));
      const batch = await search(SCOPE, from, legs.map(leg => leg.to)).catch(() => null);
      const cost = batch && createWalkingCosts(SCOPE, [batch]);
      for (const leg of legs) {
        const key = legKey(leg), tries = (failed.get(key) ?? 0) + 1;
        if (cost) known.set(key, cost(leg.from, leg.to));
        else if (tries < TRIES) failed.set(key, tries);
        else known.set(key, null);
      }
      grown = true;
    }
    running = false;
    if (grown) tell();
  }
  return {
    get: leg => known.get(legKey(leg)),
    want(legs, answered) {
      waiting = legs;
      tell = answered;
      if (!running && legs.length) void run();
    },
  };
}
