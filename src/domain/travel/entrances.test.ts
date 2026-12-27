import { expect, it } from 'vitest';
import { dist } from './banks';

const at = (x: number, y: number, plane = 0) => ({ x, y, plane });
const EXCHANGE = at(3165, 3487);

it('the way to a cave or a separate area goes through its entrance, not across the world map', () => {
  // The Motherlode Mine starts in the Dwarven Mine, whose stairs are by Falador: about 200 tiles from the exchange, not 2,200.
  expect(dist(EXCHANGE, at(3744, 5664))).toBeLessThan(330);
  // The Ice Queen's lair is under White Wolf Mountain, next to Catherby.
  expect(dist(at(2807, 3441), at(2866, 9956))).toBeLessThan(160);
  // Zanaris and the crop circle in it: the shed in Lumbridge Swamp.
  expect(dist(at(3202, 3169), at(2407, 4417))).toBeLessThan(80);
  expect(dist(at(3202, 3169), at(2592, 4320))).toBeLessThan(40);
  // Inside one area the straight line stays, and so it does above ground.
  expect(dist(at(3744, 5664), at(3760, 5666))).toBe(16);
  expect(dist(EXCHANGE, at(3093, 3495))).toBe(72);
  // A cave with no known way lies under the same place.
  expect(dist(at(1000, 3000), at(1000, 9400))).toBe(15);
});
