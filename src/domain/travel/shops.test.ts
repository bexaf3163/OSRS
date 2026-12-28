import { describe, expect, it } from 'vitest';
import { shopsJson } from '../../data';
import { shopPlace } from './shops';

describe('where a shop stands', () => {
  it('gives the shop, not the middle of the town, and names the seller', () => {
    expect(shopPlace("Gerrant's Fishy Business.", 'Port Sarim')).toMatchObject({ x: 3015, y: 3225, sellers: ['Gerrant'] });
    expect(shopPlace('Food Store', 'Port Sarim')).toMatchObject({ label: 'Food Store', sellers: ['Wydin'] });
    expect(shopPlace('Karim', 'Al Kharid')?.sellers).toEqual(['Karim']);
  });

  it('keeps the town when the known branch is another one, and nothing for an unknown shop', () => {
    expect(shopPlace('Slayer Equipment (shop)', 'Mount Karuulm')?.label).toBe('Mount Karuulm');
    expect(shopPlace('No such shop')).toBeNull();
  });

  it('knows nearly every shop of the item data', () => {
    expect(Object.keys(shopsJson.shops).length).toBeGreaterThan(340);
  });
});
