import { expect, it } from 'vitest';
import { nameKey } from './itemKey';

it('gives a teleport tablet one key for its game name and its exchange name', () => {
  expect(nameKey('Varrock teleport (tablet)')).toBe(nameKey('Varrock teleport'));
});
