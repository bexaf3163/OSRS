import { describe, expect, it } from 'vitest';
import { herbRun, openPatches } from './cropRuns';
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
