import { describe, expect, it, vi } from 'vitest';
import { createLegTimes, type Leg } from './legTimes';
import type { RouteBatch } from './worldRoutes';

const point = (x: number) => ({ x, y: 3200, plane: 0 });
const leg = (from: number, to: number): Leg => ({ from: point(from), to: point(to) });
type Search = (scope: RouteBatch['scope'], from: RouteBatch['from'], targets: RouteBatch['targets']) => Promise<RouteBatch | null>;
const answer: Search = async (scope, from, targets) => ({ scope, from, targets, routes: targets.map(to => {
  const path = Array.from({ length: Math.abs(to.x - from.x) + 1 }, (_, i) => point(from.x + Math.sign(to.x - from.x) * i));
  return { status: 'ESTIMATED' as const, tiles: path.length - 1, path, source: 'Synthetic topology', reason: 'Fixture' };
}) });
const wanted = (times: ReturnType<typeof createLegTimes>, legs: Leg[]) => new Promise<void>(done => times.want(legs, done));

describe('walking times of the planner', () => {
  it('asks each start once, in parts the worker takes, and keeps the answers', async () => {
    const search = vi.fn(answer), times = createLegTimes(search);
    const legs = [...Array.from({ length: 130 }, (_, i) => leg(3000, 3001 + i)), leg(3500, 3001)];
    await wanted(times, legs);
    expect(search.mock.calls.map(([, from, targets]) => [from.x, targets.length])).toEqual([[3000, 128], [3000, 2], [3500, 1]]);
    expect(legs.every(one => times.get(one)!.typical > 0)).toBe(true);
    times.want([legs[0]], () => { throw Error('nothing new to tell'); });
    expect(search).toHaveBeenCalledTimes(3);
  });

  it('loses no leg when the facts change during a search', async () => {
    let finish!: () => void;
    const search = vi.fn(answer).mockImplementationOnce((...args) => new Promise(resolve => { finish = () => resolve(answer(...args)); }));
    const times = createLegTimes(search), first = vi.fn();
    times.want([leg(3000, 3001)], first);
    const second = wanted(times, [leg(3000, 3001), leg(3000, 3002), leg(3100, 3002)]);
    finish();
    await second;
    expect([leg(3000, 3001), leg(3000, 3002), leg(3100, 3002)].map(one => times.get(one) != null)).toEqual([true, true, true]);
    expect(first).not.toHaveBeenCalled();
  });

  it('gives up on a leg after two failed searches, and only on that one', async () => {
    const search = vi.fn<Search>((scope, from, targets) => (from.x === 3000 ? Promise.reject(Error('Worker unavailable')) : answer(scope, from, targets)));
    const times = createLegTimes(search);
    await wanted(times, [leg(3000, 3001), leg(3100, 3001)]);
    expect([times.get(leg(3000, 3001)), times.get(leg(3100, 3001))?.typical, search.mock.calls.length]).toEqual([null, expect.any(Number), 3]);
    expect(times.get(leg(3200, 3001))).toBeUndefined();
  });
});
