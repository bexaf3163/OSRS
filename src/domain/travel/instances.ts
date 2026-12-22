// Instanced areas: the game shows them at template coordinates that are not places on the overworld map.
// A point there is good for the arrow and the highlights inside the instance, and never for a route over the world map.

import type { Point } from './travel';

/**
 * Template regions of the instances on the route: the Misthalin Mystery manor, Defender of Varrock's Varrock under attack, Cabin Fever's ships and The Heart
 * of Darkness's Amoxliatl arena. Two quest-only areas are added too: Grim Tales' shrunk-down rooms (only the quest's potion reaches them) and Making
 * Friends with My Arm's cave below Weiss (only the quest's hole leads in, and its exit is mined out). The deck of the player's boat is the last
 * (Pandemonium's helm and salvage tiles): the boat sails the sea, so no walk reaches it. Rag and Bone Man III's dream copy of Tutorial Island and
 * its asylum come after: only the Odd Old Man sends you there. Bear Your Soul's Key Master waits in a room off the map that
 * only the cave in Taverley Dungeon leads to. The General's Shadow fights Bouncer's ghost past a crack in the Goblin Cave.
 * Song of the Elves comes next: Lletya after the attack and burning, the Grand Library, the dwarven camp and the Enchanted Valley.
 * While Guthix Sleeps is the last six: Movario's base, the catacombs, the Chasm of Tears, its recesses, the temple and the Stone of Jas.
 */
const INSTANCES: { x0: number; x1: number; y0: number; y1: number }[] = [
  { x0: 1600, x1: 1700, y0: 4800, y1: 4880 },
  { x0: 3904, x1: 3967, y0: 4864, y1: 4991 },
  { x0: 1792, x1: 1855, y0: 4800, y1: 4863 },
  { x0: 1344, x1: 1407, y0: 4480, y1: 4543 },
  { x0: 2262, x1: 2286, y0: 5513, y1: 5560 },
  { x0: 2699, x1: 2741, y0: 5777, y1: 5816 },
  { x0: 3840, x1: 3903, y0: 6400, y1: 6463 },
  { x0: 1344, x1: 1407, y0: 4608, y1: 4671 },
  { x0: 1344, x1: 1407, y0: 4736, y1: 4863 },
  { x0: 1280, x1: 1343, y0: 1216, y1: 1279 },
  { x0: 8960, x1: 8991, y0: 2176, y1: 2207 },
  { x0: 2752, x1: 2815, y0: 6080, y1: 6143 },
  { x0: 2880, x1: 2943, y0: 6144, y1: 6207 },
  { x0: 2560, x1: 2687, y0: 6080, y1: 6207 },
  { x0: 2432, x1: 2495, y0: 6080, y1: 6143 },
  { x0: 3008, x1: 3071, y0: 4480, y1: 4543 },
  { x0: 4096, x1: 4223, y0: 4928, y1: 4991 },
  { x0: 4096, x1: 4159, y0: 4672, y1: 4863 },
  { x0: 4032, x1: 4095, y0: 4544, y1: 4607 },
  { x0: 4096, x1: 4159, y0: 5056, y1: 5119 },
  { x0: 4032, x1: 4095, y0: 4416, y1: 4479 },
  { x0: 4096, x1: 4159, y0: 4352, y1: 4415 },
];

export function isInstancedPoint(p: Pick<Point, 'x' | 'y'> | null | undefined): boolean {
  return !!p && INSTANCES.some((r) => p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1);
}

/**
 * The surface of the world map. Dungeons and caves are drawn on a copy of the map far to the north (the same x, y + 6400), and the special areas lie
 * between the two: a straight line from the surface to any of them is not a distance, so nothing is routed over it.
 */
export const OVERWORLD_MAX_Y = 4200;
export function isOverworld(p: Pick<Point, 'y'> | null | undefined): boolean {
  return !!p && p.y < OVERWORLD_MAX_Y;
}

/** A separate area between the surface and the dungeons (the Stronghold of Security floors and their minotaurs): not a place on the world map. */
export function isSeparateArea(p: Pick<Point, 'y'> | null | undefined): boolean {
  return !!p && p.y >= OVERWORLD_MAX_Y && p.y <= 6400;
}
