import { describe, expect, it, vi } from 'vitest';
import { NO_WALK } from '../domain/travel/travel';
import type { RouteBatch, RouteSearch } from './worldRoutes';

const request = vi.fn();
vi.mock('./worldRoutes', () => ({ WORLD_ROUTE_TARGET_LIMIT: 128, requestWorldRoutes: (...args: unknown[]) => request(...args) }));
const { routedWalk } = await import('./routedWalk');

const at = (x: number, y: number, plane = 0) => ({ x, y, plane });
const scope = { characterId: 'fixture', mode: 'f2p' as const, gameSessionId: 'login', snapshotRevision: 1 };

describe('real walks for the live travel advice', () => {
  it('asks from the player and from the target, and keeps the straight line where no route is known', async () => {
    const from = at(3200, 3200), to = at(3300, 3300), landing = at(3290, 3290), island = at(3100, 3100);
    request.mockImplementation(async (_s: unknown, origin: typeof from, targets: (typeof from)[], _k: unknown, _w: unknown, more: RouteSearch[]): Promise<RouteBatch> => {
      const routes = (list: readonly (typeof from)[]): RouteBatch['routes'] => list.map((t) => t === island
          ? { status: 'UNKNOWN', source: 'test', tiles: null, reason: 'water', apart: true }
          : t.x === landing.x ? { status: 'UNKNOWN', source: 'test', tiles: null, reason: 'door', nearest: { tiles: 30, gap: 4 } }
            : { status: 'ESTIMATED', source: 'test', tiles: 180, reason: 'route' });
      return { scope, from: origin, targets, routes: routes(targets), more: more.map((search) => routes(search.targets)) };
    });
    const walk = await routedWalk(scope, from, to, (w) => { w(from, to); w(landing, to); w(island, to); }, 5);
    // One question, so a newer one never answers half of it.
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(scope, from, [to], 'routes', { agility: 5 }, [{ from: to, targets: [landing, island] }]);
    expect(walk(from, to)).toBe(180);
    expect(walk(landing, to)).toBe(34);
    expect(walk(island, to)).toBe(NO_WALK); // no teleport to the other side of the water
    expect(walk(at(1, 1), at(2, 2))).toBeNull();
  });
  it('measures the ways to the pier of a boat too', async () => {
    const from = at(3200, 3200), to = at(2407, 3804), ring = at(2744, 3719), pier = at(2644, 3709);
    request.mockReset();
    const routes = ({ from: origin, targets }: RouteSearch): RouteBatch['routes'] => targets.map(() => ({ status: 'ESTIMATED', source: 'test', tiles: origin.x === pier.x ? 150 : 9, reason: 'route' }));
    request.mockImplementation(async (_s: unknown, origin: typeof from, targets: (typeof from)[], _k: unknown, _w: unknown, more: RouteSearch[]): Promise<RouteBatch> => ({ scope, from: origin, targets, routes: routes({ from: origin, targets }), more: more.map(routes) }));
    const walk = await routedWalk(scope, from, to, (w) => { w(from, ring); w(ring, pier); w(ring, at(1, 1)); });
    expect(walk(ring, pier)).toBe(150);
    expect(walk(ring, at(1, 1))).toBeNull();
  });
});
