// A leg of the plan is the quicker of the known walk and a trip over the ways this account has open now (travel/openNet.ts): teleports it can really
// cast, rings, trees, gliders, quetzals and ships. A leg stays UNKNOWN until the route worker has its walk.
import type { Minutes } from './contracts';
import type { WorldPoint } from '../player/playerState';
import { NET_QUESTS, RING_QUESTS, openNet, type NetInput } from '../travel/openNet';
import { overground } from '../travel/entrances';
import { TILES_PER_SECOND } from '../travel/travel';

type Walk = (from: WorldPoint | null, to: WorldPoint) => Minutes | null;
export type TeleportInput = NetInput;

export function withTeleports(walk: Walk, input: TeleportInput | null): Walk {
  if (!input) return walk;
  const net = openNet(input);
  return (from, to) => {
    const foot = walk(from, to);
    const ground = from && foot && overground(from, to), trip = ground && net(ground.from, ground.to);
    if (!trip) return foot;
    // Steps inside a cave are real ones.
    const inside = ground.inside / TILES_PER_SECOND;
    // The walks of a trip are straight lines, with the same wide range as a walk off the map (trip.ts).
    const way = { fast: (trip.foot + inside + trip.ride) / 60, typical: (trip.foot * 2 + inside * 1.5 + trip.ride) / 60, slow: (trip.foot * 4 + inside * 2 + trip.ride * 2) / 60, source: `${trip.via}, straight lines between` };
    return foot.typical <= way.typical ? foot : way;
  };
}

/** The same legs once more quests are done: a quest that opens a network (Children of the Sun, the start of Fairytale II) shortens every later trip. */
export function walksAfter(walk: Walk, input: TeleportInput | null): (completed: ReadonlySet<string>) => Walk {
  const known = new Map<string, Walk>();
  return (completed) => {
    if (!input) return walk;
    const done = NET_QUESTS.filter((q) => completed.has(q)), key = done.join('|');
    let found = known.get(key);
    if (!found) {
      const legs = withTeleports(walk, { ...input, questsDone: done, fairyRings: input.fairyRings || RING_QUESTS.some((q) => completed.has(q)) }), kept = new Map<string, Minutes | null>();
      // One plan asks for the same legs in hundreds of branches.
      known.set(key, found = (from, to) => {
        if (!from) return null;
        const leg = `${from.x},${from.y},${from.plane}>${to.x},${to.y},${to.plane}`;
        if (!kept.has(leg)) kept.set(leg, legs(from, to));
        return kept.get(leg)!;
      });
    }
    return found;
  };
}
