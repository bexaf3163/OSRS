import { expect, it } from 'vitest';
import { nameKey } from './itemKey';

it('gives a teleport tablet one key for its game name and its exchange name', () => {
  expect(nameKey('Varrock teleport (tablet)')).toBe(nameKey('Varrock teleport'));
});

it('knows a watering can with and without water', () => {
  expect(nameKey('Watering can(8)')).toBe(nameKey('Watering can'));
  expect(nameKey('Prayer potion(4)')).not.toBe(nameKey('Prayer potion(3)'));
});
