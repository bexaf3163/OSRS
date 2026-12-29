import { expect, it } from 'vitest';
import { dist } from './banks';
import { hasWayOut, inOneCave, surfaceOf, tripEnd } from './entrances';

const at = (x: number, y: number, plane = 0) => ({ x, y, plane });
const EXCHANGE = at(3165, 3487);

it('the way to a cave or a separate area goes through its entrance, not across the world map', () => {
  // The Motherlode Mine starts in the Dwarven Mine, whose stairs are by Falador: about 200 tiles from the exchange, not 2,200.
  expect(dist(EXCHANGE, at(3744, 5664))).toBeLessThan(330);
  // The Ice Queen's lair is under White Wolf Mountain, next to Catherby.
  expect(dist(at(2807, 3441), at(2866, 9956))).toBeLessThan(200);
  // Zanaris and the crop circle in it: the shed in Lumbridge Swamp.
  expect(dist(at(3202, 3169), at(2407, 4417))).toBeLessThan(100);
  expect(dist(at(3202, 3169), at(2592, 4320))).toBeLessThan(80);
  // Inside one area the straight line stays, and so it does above ground.
  expect(dist(at(3744, 5664), at(3760, 5666))).toBe(16);
  expect(dist(EXCHANGE, at(3093, 3495))).toBe(72);
  // The Dorgeshuun mine is reached from the castle cellar: 200 steps, not the well under the desert.
  expect(surfaceOf(at(3319, 9615))).toMatchObject({ x: 3210, y: 3216, known: true });
  // A cave with no known way lies under the same place.
  expect(dist(at(1000, 3000), at(1000, 9400))).toBe(15);
});

it('a trip to a place below ends at its way in; an unknown way stays unknown', () => {
  // Rune Mysteries: Sedridor in the Wizards' Tower basement had no travel advice at all.
  const sedridor = { x: 3104, y: 9571, plane: 0, label: 'Sedridor' };
  const end = tripEnd(sedridor);
  expect(end).toMatchObject({ plane: 0, label: 'Sedridor' });
  expect(Math.max(Math.abs(end.x - 3105), Math.abs(end.y - 3162))).toBeLessThanOrEqual(3);
  const outdoors = { x: 3222, y: 3218, plane: 0 }, nowhere = { x: 2400, y: 7000, plane: 0 };
  expect(tripEnd(outdoors)).toBe(outdoors);
  expect(tripEnd(nowhere)).toBe(nowhere);
});

it('a trip starts in a cave whose way out is known, and never inside the right cave', () => {
  const mine = at(3060, 9776), shop = at(2996, 9830), sewers = at(3237, 9858);
  expect([mine, at(3222, 3218), at(1650, 4820), at(1000, 9400)].map(hasWayOut)).toEqual([true, true, false, false]);
  expect([inOneCave(mine, shop), inOneCave(mine, sewers), inOneCave(mine, at(3061, 3376))]).toEqual([true, false, false]);
});

it('a cave no table leads to starts where its quest sent you last', () => {
  // Perilous Moons: the antechamber behind Cam Torum is on the map, on an upper floor.
  expect(surfaceOf(at(1433, 9632))).toEqual({ x: 1435, y: 3128, inside: 119, known: true });
  // Rum Deal: Pirate Pete takes you to Braindeath Island.
  expect(surfaceOf(at(2145, 5108))).toMatchObject({ x: 3680, y: 3537, known: true });
  // Rag and Bone Man III: the dream after another dream.
  expect(hasWayOut(at(3179, 5727))).toBe(false);
});
