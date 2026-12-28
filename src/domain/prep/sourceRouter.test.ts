import { describe, expect, it } from 'vitest';
import { itemById, reclaimsJson } from '../../data';
import { questCatalogue } from '../planning/catalogue';
import { buildPlayerState } from '../player/playerState';
import { planSources } from './sourceRouter';
import { matchStrict } from '../travel/locations';
import { spawnPlace } from '../travel/shops';

const player = () => buildPlayerState({ mode: 'f2p', connected: true, progress: { levels: {} }, questsDone: [],
  stats: { mining: 1, crafting: 1 }, position: { x: 3222, y: 3218, plane: 0 },
  owned: { bankSeen: true, items: new Map() }, gear: { equipment: [], inventory: [], coins: 1000, bankCoins: 0 } });

describe('usable acquisition sources before unlocated references', () => {
  // The hammer left this case in 2026-11: the wiki added a located free spawn in Lumbridge.
  it('offers a located shop for the real pickaxe instead of stalling on an unlocated free spawn', () => {
    for (const id of [1265]) {
      const detail = { ...itemById.get(id)!, freeSpawns: ['Nowhere on the map'] };
      const plan = planSources({ name: detail.nameEn, need: 1, shortage: true, detail, gePrice: 20 }, player());
      expect(plan.primary).toMatchObject({ kind: 'shop', access: 'open', price: 1, point: { plane: 0 } });
      expect(plan.total).toBeGreaterThan(1);
      expect(plan.satisfied).toBe(false); // A source recommendation never proves acquisition.
    }
  });

  it('a cheaper shop across the map wins only when it saves more than the walk is worth', () => {
    const state = player(), detail = itemById.get(307)!; // A fishing rod: 5 gp at Port Sarim, about 270 tiles from the exchange.
    state.position = { known: true, value: matchStrict('Grand Exchange')!, source: 'game' };
    const rod = (gePrice: number, coinRate?: number) => planSources({ name: detail.nameEn, need: 1, shortage: true, detail, gePrice, coinRate }, state).primary?.kind;
    expect([rod(431), rod(431, 500), rod(5_000, 500)]).toEqual(['shop', 'ge', 'shop']);
  });

  it('gathers an item that only an item-only money method yields (the large pouch from abyssal walkers)', () => {
    const plan = planSources({ name: 'Large pouch', need: 1, shortage: true, detail: itemById.get(5512) }, player());
    expect(plan.primary).toMatchObject({ kind: 'drop', label: 'Kill abyssal walkers for a large pouch' });
  });

  it('retains unlocated free sources when they are the only allowed strategy, without making up a tile', () => {
    const detail = { ...itemById.get(1265)!, freeSpawns: ['Nowhere on the map'] };
    const result = planSources({ name: detail.nameEn, need: 1, shortage: true, detail, kinds: ['free'] }, player());
    expect(result.primary).toMatchObject({ kind: 'free', price: 0 });
    expect(result.primary?.point).toBeUndefined();
    expect(result.total).toBeGreaterThan(0);
  });

  it('keeps a located nearby free pickup ahead of buying and leaves observed ownership untouched', () => {
    const state = player();
    const point = spawnPlace('Bucket', 'Draynor Manor')!;
    state.position = { known: true, value: point, source: 'game' };
    const detail = { ...itemById.get(1925)!, freeSpawns: ['Lumbridge Castle cellar', 'Draynor Manor'] }; // the nearest, not the first
    const result = planSources({ name: 'Bucket', need: 1, shortage: true, detail, gePrice: 20 }, state);
    expect(result.primary).toMatchObject({ kind: 'free', point: { x: point.x, y: point.y, plane: point.plane } });
    expect(state.owned?.items.size).toBe(0);
  });

  it('buys several pieces rather than wait on one spawn: its respawn time is not measured, a purchase\'s is', () => {
    const state = player();
    const point = matchStrict('Draynor Manor')!;
    state.position = { known: true, value: point, source: 'game' };
    const detail = { ...itemById.get(1925)!, freeSpawns: ['Draynor Manor'] };
    expect(planSources({ name: 'Bucket', need: 3, shortage: true, detail, gePrice: 20 }, state).primary?.kind).not.toBe('free');
    // With no other source the spawn is still offered.
    expect(planSources({ name: 'Bucket', need: 3, shortage: true, detail, kinds: ['free'] }, state).primary?.kind).toBe('free');
  });

  it('makes an item nothing sells, from its recipe: 5 Ecto-tokens a worship', () => {
    const detail = [...itemById.values()].find((i) => i.nameEn === 'Ecto-token')!;
    const plan = planSources({ name: 'Ecto-token', need: 20, shortage: true, detail }, player());
    expect(plan.primary).toMatchObject({ kind: 'make', price: 0, make: { seconds: 60, yield: 5 } });
  });
});

describe('untradeable items taken from an object', () => {
  it('sends the player to search the bed in Otto\'s Grotto for a Barbarian rod, for free', () => {
    const plan = planSources({ name: 'Barbarian rod', need: 1, shortage: true }, player());
    expect(plan.primary).toMatchObject({ kind: 'free', price: 0, point: { x: matchStrict("Otto's Grotto")!.x } });
  });
});

it('an item with two drop sources names both', () => {
  const plan = planSources({ name: 'Fremennik shield', need: 1, shortage: true }, player());
  expect([plan.primary, ...plan.alternatives].map((o) => o?.label)).toEqual([expect.stringContaining('dagannoth'), expect.stringContaining('market guards')]);
});

describe('quest items a player lost', () => {
  const after = (...questsDone: string[]) => ({ ...player(), quests: { known: true as const, value: questsDone, source: 'game' as const } });
  const source = (name: string, ...done: string[]) => planSources({ name, need: 1, shortage: true }, after(...done)).primary;
  it('come from the person who replaces them, not from the exchange', () => {
    expect(source('Ghostspeak amulet', 'The Restless Ghost')).toMatchObject({ kind: 'free', price: 0, point: { x: 3148, y: 3176 }, questAccess: { quest: 'The Restless Ghost' } });
    expect(source('Excalibur', "Merlin's Crystal")).toMatchObject({ kind: 'shop', price: 500, point: { x: 2924, y: 3404 } });
    expect(source('Excalibur')).toBeNull(); // Nobody sells it before the quest.
    expect(source('Dramen staff', 'Lost City')).toMatchObject({ kind: 'make', label: expect.stringContaining('Dramen tree'), point: { x: 3047 }, make: { seconds: 300 } });
    expect(source("M'speak amulet", 'Monkey Madness I', 'Monkey Madness II')).toMatchObject({ kind: 'free', point: { plane: 1 } });
    expect(source("M'speak amulet", 'Monkey Madness I')).toMatchObject({ kind: 'make', point: { x: 2484 } });
  });
  it('name a quest of the route and the Wiki page behind them', () => {
    const quests = new Set(questCatalogue.map((q) => q.id));
    for (const r of reclaimsJson.items) expect([r.item, quests.has(r.quest), /^https:\/\/oldschool\.runescape\.wiki\/w\//.test(r.url)]).toEqual([r.item, true, true]);
  });
});
