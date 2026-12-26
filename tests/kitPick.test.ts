import { describe, expect, it } from 'vitest';
import { pickKit } from '../src/domain/combat/kitPick';
import { adviseGear, gearData, gearPieceByName } from '../src/domain/combat/gearAdvisor';
import fixture from './fixtures/gePrices.json';
import { combatFoesJson } from '../src/data';
import type { Foe } from '../src/types';
import { methodNeeds, trainingMethods } from '../src/domain/training/trainingRouter';
import { buildPlayerState } from '../src/domain/player/playerState';
import { emptyProgress } from '../src/domain/persistence/progress';
import { nameKey } from '../src/domain/items/itemKey';
import { fakePrices } from './funding/helpers';

describe('pickKit', () => {
  const prices: Record<string, number> = { 'Dragon kiteshield': 58_498_000, 'Rune kiteshield': 32_000 };
  const kit = (budget: number, mode: 'f2p' | 'members' = 'members') => pickKit({
    mode,
    slots: [{ slot: 'shield', names: ['Rune kiteshield', 'Dragon kiteshield'] }],
    rank: (name) => [name.startsWith('Dragon') ? 2 : 1], owned: () => false, price: (name) => prices[name] ?? null, budget,
  });

  it('earns the shortfall for a cheap piece, and buys a dear one only with a small share of the coins in hand', () => {
    expect(kit(22)).toEqual([{ slot: 'shield', name: 'Rune kiteshield', buy: true }]);
    expect(kit(100_000_000)).toEqual([{ slot: 'shield', name: 'Rune kiteshield', buy: true }]);
    // In F2P 32,000 gp is over an hour of cowhides: there it is bought from coins in hand too.
    expect(kit(22, 'f2p')).toEqual([]);
    expect(kit(40_000, 'f2p')).toEqual([]);
    expect(kit(80_000, 'f2p')).toEqual([{ slot: 'shield', name: 'Rune kiteshield', buy: true }]);
  });

  it('the Gear page saves up for the same pieces', () => {
    const gePrices = new Map(gearData.items.filter((p) => prices[p.name]).map((p) => [p.id, prices[p.name]]));
    const shield = (coins: number) => {
      const a = adviseGear({ mode: 'members', levels: { attack: 60, strength: 60, defence: 60, hitpoints: 60 }, gePrices,
        gear: { equipment: [], inventory: [], coins, bankCoins: 0 } });
      return [...a.armour, ...a.goals].filter((g) => g.slot === 'shield').map((g) => g.item.name);
    };
    expect(shield(0)).toEqual(['Rune kiteshield']);
    expect(shield(100_000_000)).toEqual(['Rune kiteshield']);
  });

  it('never advises a shield beside a two-handed weapon', () => {
    const live = new Map(Object.entries(fixture.prices).map(([name, p]) => [name.toLowerCase(), p.buy]));
    const gePrices = new Map(gearData.items.flatMap((p) => live.has(p.name.toLowerCase()) ? [[p.id, live.get(p.name.toLowerCase())!] as const] : []));
    const scimitar = gearData.items.find((p) => p.name === 'Rune scimitar')!;
    // The Contact! fight where the route first paired a dragon 2h sword with a kiteshield.
    const scarab = (combatFoesJson as unknown as { foes: Foe[] }).foes.find((f) => f.name === 'Giant Scarab')!;
    let twoHanded = 0;
    for (const mode of ['f2p', 'members'] as const) for (const lv of [40, 60, 80, 99]) for (const coins of [0, 1_000_000, 100_000_000]) {
      const a = adviseGear({ mode, levels: { attack: lv, strength: lv, defence: lv, hitpoints: lv }, gePrices, foes: [scarab],
        gear: { equipment: [{ id: scimitar.id, name: scimitar.name, slot: 'weapon' }], inventory: [], coins, bankCoins: 0 } });
      const kit = [...a.actions, ...a.armour, ...a.goals];
      if (kit.some((g) => g.slot === 'weapon' && g.item.twoHanded) && ++twoHanded) expect(kit.filter((g) => g.slot === 'shield'), `${mode} ${lv} ${coins}`).toEqual([]);
    }
    expect(twoHanded).toBeGreaterThan(0);
  });
});

describe('the melee training kit', () => {
  it('buys no armour against the Gemstone Crab, which hits 1', () => {
    const state = buildPlayerState({ mode: 'members', connected: true, progress: emptyProgress(), questsDone: ['Children of the Sun'], stats: { attack: 60, strength: 50, defence: 58, hitpoints: 65 },
      gear: { equipment: [{ id: 4587, name: 'Dragon scimitar', slot: 'weapon', count: 1 }], inventory: [], coins: 500_000, bankCoins: 0 }, owned: { bankSeen: true, complete: true, items: new Map() } } as never);
    const slots = (id: string) => methodNeeds(trainingMethods.find((m) => m.id === id)!, state, fakePrices(fixture.prices)).flatMap((n) => (n.type === 'item' && n.equip ? [gearPieceByName(n.name)?.slot] : []));
    expect(slots('me-cow')).toContain('body');
    expect(slots(trainingMethods.find((m) => m.npcNames?.includes('Gemstone Crab') && m.skills.includes('strength'))!.id)).toEqual(['neck']);
  });
  // By strength bonus alone the kit wore the slow Rune 2h sword while the Gear page wore the scimitar, so a plan swapped them each turn.
  it.each(['f2p', 'members'] as const)('wears the weapon with the most damage per second, whichever is in the hand (%s)', (mode) => {
    const cow = trainingMethods.find((m) => m.id === 'me-cow')!, own = ['Rune scimitar', 'Rune 2h sword', 'Rune kiteshield'];
    for (const worn of [['Rune scimitar', 'Rune kiteshield'], ['Rune 2h sword']]) {
      const equipment = worn.map((name) => ({ id: 0, name, slot: name.endsWith('shield') ? 'shield' : 'weapon', count: 1 }));
      const state = buildPlayerState({ mode, connected: true, progress: emptyProgress(), questsDone: [], stats: { attack: 45, strength: 45, defence: 45, hitpoints: 45 },
        gear: { equipment, inventory: [], coins: 0, bankCoins: 0 }, owned: { bankSeen: true, items: new Map(own.map((name) => [nameKey(name), { name, carried: worn.includes(name) ? 0 : 1, noted: 0, bank: 0 }])) } } as never);
      const kit = methodNeeds(cow, state).flatMap((n) => n.type === 'item' && n.equip ? [n.name] : []);
      expect(kit).toEqual(expect.arrayContaining(['Rune scimitar', 'Rune kiteshield']));
      expect(kit).not.toContain('Rune 2h sword');
    }
  });
});
