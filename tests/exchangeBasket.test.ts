import { describe, expect, it } from 'vitest';
import { itemById } from '../src/data';
import { buildPlayerState } from '../src/domain/player/playerState';
import { emptyProgress } from '../src/domain/persistence/progress';
import { planOneTrip } from '../src/domain/prep/oneTrip';
import { readinessOf } from '../src/domain/readiness/readiness';
import { buildPrepPlan } from '../src/domain/prep/prepPlan';
import type { PriceView } from '../src/domain/market/quotes';
import type { Step } from '../src/types';
import { retiredStep } from './fixtures/retiredSteps';

const q = (price: number) => ({ price, basis: 'side' as const, confidence: 'HIGH' as const, ageMinutes: 0, volumePerHour: null, notes: [] });
const prices: PriceView = { status: 'live', at: 1, idOf: () => undefined, limitOf: () => undefined, buy: () => q(20), sell: () => q(15) } as never;
const item = (id: number) => ({ nameEn: itemById.get(id)!.nameEn, amount: 1, howToGet: 'General store', wikiItemId: id, iconUrl: '' });
const step: Step = { ...retiredStep('S8-06')!, itemsRequired: [item(946), item(1925)], itemsRecommended: [] };
const shopDetail = (id: number) => { const d = itemById.get(id); return d ? { ...d, freeSpawns: [] } : undefined; };
const buys = (x: number, y: number) => {
  const state = buildPlayerState({ mode: 'f2p', connected: true, position: { x, y, plane: 0 }, stats: null, progress: { ...emptyProgress(), levels: {} }, questsDone: [],
    owned: { bankSeen: true, items: new Map(['knife', 'bucket'].map((n) => [n, { name: n, carried: 0, noted: 0, bank: 0 }])) }, gear: { equipment: [], inventory: [], coins: 1000, bankCoins: 0 } } as never);
  const progress = emptyProgress();
  const trip = planOneTrip([step], progress, step.id, state);
  const prep = buildPrepPlan({ step, steps: [step], progress, state, trip, detail: shopDetail, prices, readiness: readinessOf(step, { steps: [step], progress, qp: 0, mode: 'f2p', state }) } as never);
  return prep.lines.filter((l) => l.action?.kind === 'BUY').map((l) => `${l.name}: ${(l.action as { label: string }).label}`);
};

describe('one exchange stop for several shop purchases', () => {
  it('buys at the exchange together when its walk beats the shops chained, and keeps shops that chain shorter', () => {
    // South of Edgeville the Dwarven Mine and Edgeville shops are each nearer than the exchange, but not both in one walk.
    expect(buys(3060, 3400)).toEqual(['Bucket: Buy: Grand Exchange, 20 gp', 'Knife: Buy: Grand Exchange, 20 gp']);
    expect(buys(3030, 3480)).toEqual(['Bucket: Buy: Dwarven shopping store — Dwarven Mine, 2 gp', 'Knife: Buy: Edgeville General Store — Edgeville, 7 gp']);
  });
});
