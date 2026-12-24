import { describe, expect, it } from 'vitest';
import { buildPlayerState } from '../player/playerState';
import { emptyProgress } from '../persistence/progress';
import { scopedRateKeyOf } from './methodRates';
import { trainingItemScope } from './trainingRouter';
import { combatLevel } from '../player/xp';

const stateOf = (levels: Record<string, number>, items: Record<string, number>, quests: string[] = []) => buildPlayerState({
  mode: 'members', connected: true, player: 'P', stats: { attack: 40, strength: 40, defence: 40, hitpoints: 40, ranged: 40, magic: 40, prayer: 40, crafting: 20, woodcutting: 20, ...levels },
  progress: emptyProgress(), questsDone: quests, owned: { bankSeen: true, items: new Map(Object.entries(items).map(([k, n]) => [k.toLowerCase(), { carried: n, noted: 0, bank: 0 }])) },
  gear: { equipment: [], inventory: [], coins: 0, bankCoins: 1000 },
} as never);

describe('scopedRateKeyOf', () => {
  const crafting = trainingItemScope('crafting');
  const key = (levels: Record<string, number>, items: Record<string, number>, quests?: string[]) => scopedRateKeyOf(stateOf(levels, items, quests), crafting);

  it('ignores items, levels and quests Crafting training never reads', () => {
    expect(key({}, { 'Leather': 5, 'Logs': 1 }, ['Cook\'s Assistant'])).toBe(key({ woodcutting: 30 }, { 'Leather': 5, 'Logs': 9 }));
  });

  it('keeps what Crafting reads: its materials, its own level, combat level tiers and quests an engine checks', () => {
    const base = key({}, { 'Leather': 5 });
    expect(key({}, { 'Leather': 6 })).not.toBe(base);
    expect(key({ crafting: 21 }, { 'Leather': 5 })).not.toBe(base);
    // Crafting does not fight: a combat level counts by its tier (gear, spot danger), so 41 keeps the key and 50 changes it.
    expect(key({ attack: 41 }, { 'Leather': 5 })).toBe(base);
    expect(key({ attack: 50 }, { 'Leather': 5 })).not.toBe(base);
    expect(key({}, { 'Leather': 5 }, ['Dragon Slayer I'])).not.toBe(base);
  });

  it('leaves shop rules, combat levels and other quests out of the forecasts of a skill without fights', () => {
    const key = (scope: ReturnType<typeof trainingItemScope>, levels: Record<string, number>, quests?: string[]) => scopedRateKeyOf(stateOf(levels, {}, quests), scope);
    const rates = trainingItemScope('woodcutting', true), whole = trainingItemScope('woodcutting');
    const base = key(rates, {});
    expect(key(rates, { mining: 60, attack: 50 }, ['Lost City'])).toBe(base);
    expect(key(rates, {}, ['Dragon Slayer I'])).not.toBe(base);
    expect(key(rates, { woodcutting: 21 })).not.toBe(base);
    expect(key(whole, { mining: 60 })).not.toBe(key(whole, {}));
    // Superheat Item needs Smithing 15: only reaching it changes a Magic forecast.
    const magic = (smithing: number) => key(trainingItemScope('magic', true), { smithing });
    expect(magic(14)).toBe(magic(2));
    expect(magic(15)).not.toBe(magic(14));
    expect(magic(60)).toBe(magic(15));
    // Runes change no melee rate, but a Magic rate.
    const runes = (skill: string, n: number) => scopedRateKeyOf(stateOf({}, { 'Fire rune': n }), trainingItemScope(skill, true));
    expect(runes('attack', 5)).toBe(runes('attack', 6));
    expect(runes('magic', 5)).not.toBe(runes('magic', 6));
    // A fight with a protection prayer buys potions by the Prayer level and the doses held.
    const melee = (levels: Record<string, number>, items: Record<string, number>) => scopedRateKeyOf(stateOf(levels, items), trainingItemScope('strength', true));
    expect(melee({ prayer: 44 }, {})).not.toBe(melee({ prayer: 48 }, {}));
    expect(melee({}, { 'Prayer potion(3)': 1 })).not.toBe(melee({}, {}));
  });
  it('keeps the exact combat level where monsters at a mining spot start or stop attacking', () => {
    const mining = trainingItemScope('mining');
    // Defence 10 to 19 is one tier, so only the spot monsters' attack range can split the key: combat 27 to 29 crosses
    // the level 14 monsters' range (28) at Defence 17.
    const levels = (defence: number) => ({ attack: 35, strength: 34, defence, hitpoints: 10, ranged: 1, magic: 1, prayer: 1 });
    const attacked = (defence: number) => JSON.stringify(mining.danger!.map((t) => (combatLevel(levels(defence) as never) ?? 0) <= t));
    const key = (defence: number) => scopedRateKeyOf(stateOf(levels(defence), {}), mining);
    expect(mining.danger?.length).toBeGreaterThan(0);
    for (let defence = 11; defence < 20; defence++) expect(key(defence) === key(10)).toBe(attacked(defence) === attacked(10));
    expect(key(17)).not.toBe(key(10));
  });
});
