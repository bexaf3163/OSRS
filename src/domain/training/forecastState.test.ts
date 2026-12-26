import { expect, it } from 'vitest';
import { emptyProgress } from '../persistence/progress';
import { buildPlayerState, coinsOf } from '../player/playerState';
import { withEarned } from './forecastState';

it('pays for the next method with the coins that training earned, in powers of ten', () => {
  const state = (coins: number) => buildPlayerState({ mode: 'f2p', connected: true, stats: {}, progress: emptyProgress(), owned: { bankSeen: true, items: new Map() },
    gear: { equipment: [], inventory: [], coins, bankCoins: 0 }, questsDone: [] } as never);
  const after = (coins: number, earned: number) => { const [next, left] = withEarned(state(coins), earned); return [coinsOf(next).total, left]; };
  expect(after(900, 200_000)).toEqual([100_000, 100_900]);
  expect(after(45_000, 10_000)).toEqual([45_000, 10_000]);
  expect(after(900, -50)).toEqual([900, -50]);
});
