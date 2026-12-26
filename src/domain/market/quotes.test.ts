import { describe, expect, it } from 'vitest';
import type { Quote, QuoteBoard } from '../../services/pricesApi';
import { absorbs, buildPriceView, buyOf, sellOf, planningQuote, THIN_VOLUME } from './quotes';

const NOW = 1_792_000_000_000;
const min = (m: number) => NOW - m * 60_000;

const quote = (id: number, high: [number | null, number | null], low: [number | null, number | null], hour: Quote['hour'] = null): Quote => ({
  id,
  high: { price: high[0], at: high[1] },
  low: { price: low[0], at: low[1] },
  hour,
});

// Real shapes seen on 2026-10-18 (Big bones 334/325 with a deep market; Black scimitar 3050/1744 with almost no trades).
const bigBones = quote(532, [334, min(1)], [325, min(2)], { avgHigh: 344.87, avgLow: 331.74, highVolume: 19738, lowVolume: 13046 });
const blackScimitar = quote(1327, [3050, min(40)], [1744, min(300)], { avgHigh: 3000, avgLow: 1800, highVolume: 3, lowVolume: 2 });

describe('once-only conservative planning policy', () => {
  it('retains the reference and metadata, rounds correctly and never compounds the margin', () => {
    const raw = buyOf(quote(1, [170, min(2)], [170, min(2)]), NOW)!;
    const buy = planningQuote(raw, 'buy')!;
    expect(buy.price).toBe(187); // 170*1.1 can exceed187 slightly in binary floating point.
    expect(buy.referencePrice).toBe(170);
    expect(buy.ageMinutes).toBe(raw.ageMinutes);
    expect(buy.confidence).toBe(raw.confidence);
    expect(planningQuote(buy, 'buy')).toBe(buy);
    expect(planningQuote(buy, 'sell')).toMatchObject({ price: 153, referencePrice: 170 });
    expect(raw.price).toBe(170);
    expect(raw.planningPolicy).toBeUndefined();
  });
  it('S96: a 1,000 GP reference plans a 1,100 buy and a 900 sell; low confidence adds no second haircut', () => {
    const raw = buyOf(quote(1, [1000, min(2)], [1000, min(2)]), NOW)!;
    for (const confidence of ['HIGH', 'LOW'] as const) {
      const buy = planningQuote({ ...raw, confidence }, 'buy')!, sell = planningQuote({ ...raw, confidence }, 'sell')!;
      expect([buy.price, sell.price, buy.confidence, sell.referencePrice]).toEqual([1100, 900, confidence, 1000]);
      expect(planningQuote(sell, 'sell')!.price).toBe(900);
    }
  });

  it('uses the same single reference for a missing side and refuses invalid prices', () => {
    const only = quote(2, [501, min(1)], [null, null]);
    expect(planningQuote(buyOf(only, NOW), 'buy')?.price).toBe(552);
    expect(planningQuote(sellOf(only, NOW), 'sell')?.price).toBe(450);
    expect(planningQuote(null, 'buy')).toBeNull();
    const raw = buyOf(only, NOW)!;
    for (const price of [NaN, Infinity, -1, 0, Number.MAX_SAFE_INTEGER]) expect(planningQuote({ ...raw, price }, 'buy')).toBeNull();
  });
});

describe('buying and selling prices', () => {
  it('a deep, fresh market is HIGH confidence with no notes', () => {
    const b = buyOf(bigBones, NOW)!;
    expect(b).toMatchObject({ price: 334, confidence: 'HIGH', basis: 'side', ageMinutes: 1 });
    expect(b.notes).toEqual([]);
    // Selling never counts on more than the hour's average low: 325 < 331.74, so the latest low stands.
    expect(sellOf(bigBones, NOW)).toMatchObject({ price: 325, confidence: 'HIGH', volumePerHour: 32784 });
  });

  it('sell uses the hour average when the latest low is above it (a lucky print is not income)', () => {
    const lucky = quote(1, [400, min(1)], [390, min(1)], { avgHigh: 380, avgLow: 360.9, highVolume: 500, lowVolume: 500 });
    const s = sellOf(lucky, NOW)!;
    expect(s.price).toBe(360);
    expect(s.basis).toBe('average');
  });

  it('buy uses the hour average when the latest high is more than 25% above it (a spike)', () => {
    const spike = quote(1, [500, min(1)], [380, min(1)], { avgHigh: 390.4, avgLow: 385, highVolume: 500, lowVolume: 500 });
    const b = buyOf(spike, NOW)!;
    expect(b.price).toBe(390);
    expect(b.basis).toBe('average');
    expect(b.confidence).toBe('MEDIUM');
    expect(b.notes.join(' ')).toMatch(/spike|far above/i);
  });

  it('an old side lowers the confidence and says how old', () => {
    const old = quote(1, [100, min(60 * 8)], [90, min(1)], { avgHigh: 100, avgLow: 90, highVolume: 500, lowVolume: 500 });
    const b = buyOf(old, NOW)!;
    expect(b.confidence).toBe('LOW');
    expect(b.notes.join(' ')).toMatch(/8 h ago/);
    // The sell side of the same item is fresh: one side must not vouch for the other.
    expect(sellOf(old, NOW)!.confidence).toBe('HIGH');
  });

  it('a dated side (30 min to 6 h) is MEDIUM', () => {
    const q = quote(1, [100, min(120)], [90, min(1)], { avgHigh: 100, avgLow: 90, highVolume: 500, lowVolume: 500 });
    expect(buyOf(q, NOW)!.confidence).toBe('MEDIUM');
  });

  it('a missing side is never silently filled: the substitute is LOW and says so', () => {
    const onlyHigh = quote(2, [500, min(1)], [null, null], { avgHigh: 500, avgLow: null, highVolume: 200, lowVolume: 0 });
    const s = sellOf(onlyHigh, NOW)!;
    expect(s.basis).toBe('other-side');
    expect(s.confidence).toBe('LOW');
    expect(s.price).toBe(500); // The raw substitute has no second arbitrary haircut.
    expect(planningQuote(s, 'sell')?.price).toBe(450);
    expect(s.notes[0]).toMatch(/No recent sell price/);
    const onlyLow = quote(3, [null, null], [40, min(1)], null);
    const b = buyOf(onlyLow, NOW)!;
    expect(b).toMatchObject({ price: 40, basis: 'other-side', confidence: 'LOW' });
    expect(buyOf(quote(4, [null, null], [null, null]), NOW)).toBeNull();
    expect(sellOf(undefined, NOW)).toBeNull();
  });

  it('a thin market with a huge gap between the sides cannot be HIGH or MEDIUM', () => {
    const b = buyOf(blackScimitar, NOW)!;
    const s = sellOf(blackScimitar, NOW)!;
    expect(b.confidence).toBe('LOW');
    expect(s.confidence).toBe('LOW');
    expect(s.notes.join(' ')).toMatch(/Thin market/);
    expect(s.notes.join(' ')).toMatch(/% apart/);
    expect(5).toBeLessThan(THIN_VOLUME);
  });

  it('a thin market with a small gap is at best MEDIUM', () => {
    const q = quote(5, [100, min(1)], [98, min(1)], { avgHigh: 100, avgLow: 98, highVolume: 6, lowVolume: 4 });
    expect(buyOf(q, NOW)!.confidence).toBe('MEDIUM');
  });
});

describe('can the market take this many', () => {
  it('compares the quantity with an hour of trades, and unknown volume stays unknown', () => {
    const p = sellOf(bigBones, NOW)!;
    expect(absorbs(p, 100).plausible).toBe(true);
    expect(absorbs(p, 100).share).toBeCloseTo(100 / 32784, 6);
    expect(absorbs(p, 10_000).plausible).toBe(false);
    const noVolume = sellOf(quote(9, [100, min(1)], [95, min(1)], null), NOW)!;
    expect(absorbs(noVolume, 5)).toEqual({ share: null, plausible: null });
    expect(absorbs(sellOf(blackScimitar, NOW)!, 3).plausible).toBe(false);
  });
});

describe('the price view', () => {
  const board = (status: QuoteBoard['status'], quotes: Quote[]): QuoteBoard => ({ at: NOW - 60_000, hourAt: NOW - 60_000, quotes: new Map(quotes.map((q) => [q.id, q])), status });
  const mapping = new Map([[532, { name: 'Big bones', limit: 3000 }], [1327, { name: 'Black scimitar', limit: 70 }]]);
  const baked = new Map([['salmon', { buy: 30, sell: 28 }], ['big bones', { buy: 300, sell: 290 }]]);

  it('prices by name from the board', () => {
    const v = buildPriceView({ board: board('live', [bigBones]), mapping, baked, now: NOW });
    expect(v.status).toBe('live');
    expect(v.buy('Big bones')!.price).toBe(368);
    expect(v.buy('BIG BONES')).toBe(v.buy('Big bones'));
    expect(v.idOf('big BONES')).toBe(532);
    expect(v.sell('Nothing named this')).toBeNull();
  });

  it('gives the reference High Alchemy value, and none for an item it does not know', () => {
    const v = buildPriceView({ board: board('live', [bigBones]), mapping: new Map([[1373, { name: 'Rune battleaxe', limit: 70, highalch: 24_960 }]]), baked, now: NOW });
    expect(v.alchOf?.('rune battleaxe')).toBe(24_960);
    expect(v.alchOf?.('Big bones')).toBeUndefined();
  });
  it('a known item ID can use its real quote even when the name mapping is unavailable', () => {
    const v = buildPriceView({ board: board('live', [bigBones]), mapping: null, baked, now: NOW });
    expect(v.status).toBe('live');
    expect(v.buy('Different display label', 532)).toMatchObject({ price: 368, referencePrice: 334, basis: 'side' });
    expect(v.buy('Big bones')).toMatchObject({ basis: 'baked' });
    expect(v.idOf('Big bones')).toBeUndefined();
  });

  it('a number the exchange does not trade falls back to the name (ensouled heads had the untradeable one)', () => {
    const v = buildPriceView({ board: board('live', [bigBones]), mapping, baked: new Map(), now: NOW });
    expect(v.buy('Big bones', 999_999)?.price).toBe(368);
    expect(v.limitOf('Big bones', 999_999)).toBe(v.limitOf('Big bones'));
    expect(v.buy('Nothing named this', 999_999)).toBeNull();
  });

  it('a name the board does not know falls back to the guide database, marked LOW', () => {
    const v = buildPriceView({ board: board('live', [bigBones]), mapping, baked, now: NOW });
    expect(v.buy('Salmon')).toMatchObject({ price: 33, referencePrice: 30, basis: 'baked', confidence: 'LOW' });
  });

  it('an offline board is baked prices only, and says so', () => {
    const v = buildPriceView({ board: { at: 0, hourAt: null, quotes: new Map(), status: 'offline', error: 'x' }, mapping: null, baked, now: NOW });
    expect(v.status).toBe('baked');
    expect(v.at).toBeNull();
    expect(v.sell('Big bones')).toMatchObject({ price: 261, referencePrice: 290, confidence: 'LOW', basis: 'baked' });
  });
  it('a runtime view without planning fallbacks remains offline with no buy or sale estimate', () => {
    const v = buildPriceView({ board: null, mapping, baked: new Map(), now: NOW });
    expect(v.status).toBe('offline');
    expect(v.buy('Big bones', 532)).toBeNull();
    expect(v.sell('Big bones', 532)).toBeNull();
  });

  it('a stale board is capped at LOW even for a deep market', () => {
    const v = buildPriceView({ board: board('stale', [bigBones]), mapping, baked, now: NOW });
    expect(v.status).toBe('stale');
    expect(v.buy('Big bones')!.confidence).toBe('LOW');
    expect(v.buy('Big bones')!.notes[0]).toMatch(/did not answer/);
  });

  it('one name for several items picks the tradeable one with the larger limit', () => {
    const m = new Map([[1, { name: 'Bones', limit: 0 }], [2, { name: 'Bones', limit: 25000 }]]);
    const v = buildPriceView({ board: board('live', [quote(2, [90, min(1)], [80, min(1)])]), mapping: m, baked, now: NOW });
    expect(v.idOf('Bones')).toBe(2);
  });
});
