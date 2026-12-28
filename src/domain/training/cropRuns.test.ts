import { describe, expect, it } from 'vitest';
import { herbKit, herbRun, openPatches, xpKit, xpRuns } from './cropRuns';
import { fakePrices } from '../../../tests/funding/helpers';

describe('herb runs', () => {
  const none = new Set<string>();
  it('opens the free patches, and a quest patch once the quest is done', () => {
    expect(openPatches(9, none).map((p) => p.name)).toEqual(['Falador', 'Catherby', 'Ardougne', 'Hosidius']);
    expect(openPatches(9, new Set(['Priest in Peril'])).map((p) => p.name)).toContain('Port Phasmatys');
    expect(openPatches(65, none).map((p) => p.name)).toContain('Farming Guild');
  });

  it('grows the herb with the most net coins at the level, and none that loses', () => {
    const prices = fakePrices({
      Ultracompost: { buy: 400, sell: 380 },
      'Guam seed': { buy: 10, sell: 8 }, 'Grimy guam leaf': { buy: 20, sell: 15 },
      'Ranarr seed': { buy: 60000, sell: 58000 }, 'Grimy ranarr weed': { buy: 7000, sell: 6900 },
      'Toadflax seed': { buy: 100, sell: 90 }, 'Grimy toadflax': { buy: 1200, sell: 1100 },
    });
    // Guam loses (15 gp herbs against 400 gp ultracompost), Ranarr loses on its seed price, so Toadflax wins at 38.
    const run = herbRun(38, none, prices)!;
    expect(run.herb.seed).toBe('Toadflax seed');
    expect(run.patches).toHaveLength(4);
    expect(run.net).toBeGreaterThan(0);
    expect(run.everyMinutes).toBe(80);
    expect(herbRun(9, none, prices)).toBeNull();
  });
});

describe('runs that give XP', () => {
  const prices = fakePrices({ 'Oak sapling': { buy: 600, sell: 500 }, 'Tomatoes(5)': { buy: 800, sell: 700 }, 'Willow sapling': { buy: 600, sell: 500 }, 'Apples(5)': { buy: 1000, sell: 900 },
    'Maple sapling': { buy: 90_000, sell: 80_000 }, 'Oranges(5)': { buy: 2500, sell: 2400 }, 'Maple bird house': { buy: 800, sell: 700 }, 'Potato seed': { buy: 1, sell: 1 } });
  it('plants the tree with the most XP for the time of a stop and its coins', () => {
    const [tree, ...rest] = xpRuns('farming', 45, new Set(), prices, 2000);
    expect(rest).toEqual([]);
    expect([tree!.crop.name, tree!.places.length, tree!.xp, tree!.cost]).toEqual(['Willow tree', 5, 7408, 9000]);
    expect(xpRuns('farming', 65, new Set(['Children of the Sun']), prices, 2000)[0]!.places.map(p => p.name)).toEqual(expect.arrayContaining(['Farming Guild', 'Nemus Retreat']));
  });
  it('takes the kit of a place, the gardener\'s coins and the tools', () => {
    const [tree] = xpRuns('farming', 45, new Set(), prices, 2000);
    expect(xpKit(tree!).each).toEqual([{ name: 'Willow sapling', count: 1 }, { name: 'Apples(5)', count: 1 }, { name: 'Coins', count: 200 }]);
    expect(xpKit(tree!).tools).toEqual(['Spade', 'Rake']);
    expect(herbKit('Ranarr seed', new Set()).tools).not.toContain('Magic secateurs');
    expect(herbKit('Ranarr seed', new Set(['Fairytale I - Growing Pains'])).tools).toContain('Magic secateurs');
  });
  it('opens the bird houses after Bone Voyage', () => {
    expect(xpRuns('hunter', 50, new Set(), prices, 2000)).toEqual([]);
    expect(xpRuns('hunter', 50, new Set(['Bone Voyage']), prices, 2000)[0]).toMatchObject({ crop: { name: 'Maple bird house' }, xp: 1476, cost: 3240 });
  });
});
