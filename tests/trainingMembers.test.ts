import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { adviseTraining } from '../src/domain/training/trainingRouter';
import { trainingEarners } from '../src/domain/training/trackedTraining';
import { buildPlayerState } from '../src/domain/player/playerState';
import { emptyProgress } from '../src/domain/persistence/progress';
import { allLevelSkills } from '../src/data';
import { questCatalogue } from '../src/domain/planning/catalogue';
import { fakePrices } from './funding/helpers';

const prices = fakePrices(JSON.parse(readFileSync('tests/fixtures/gePrices.json', 'utf8')).prices);

// D'hide bodies (63), glassblowing (46) and battlestaves (54) rank below the 4 shown Crafting methods at these prices, so the build's recipe check covers them.
describe('Members training methods from Wiki recipes', () => {
  it.each([['smithing', 35, 'sm-cannonball'],
    ['cooking', 30, 'ck-karambwan'], ['cooking', 65, 'ck-pineapple-pizza'], ['crafting', 13, 'cr-semi-gems'], ['crafting', 53, 'cr-snakeskin'], ['cooking', 62, 'ck-members-fish'],
    ['runecraft', 30, 'rc-lava'], ['runecraft', 40, 'rc-gotr'], ['fishing', 40, 'fi-tempoross'], ['fishing', 50, 'fi-barb'], ['firemaking', 55, 'fm-wintertodt'], ['smithing', 20, 'sm-foundry'], ['magic', 7, 'ma-jewellery'], ['magic', 30, 'ma-bolts'], ['prayer', 30, 'pr-gilded']] as const)('%s %i offers %s with a known rate', (skill, level, id) => {
    const stats = Object.fromEntries(allLevelSkills.map((s) => [s.id, s.id === skill ? level : 40]));
    const state = buildPlayerState({ mode: 'members', stats, progress: emptyProgress(), gear: null, questsDone: questCatalogue.map((q) => q.id), owned: null } as never);
    const a = adviseTraining({ skill, target: level + 5, state, mode: 'members', prices } as never);
    const offered = [a.best, ...a.others].find((m) => m?.method.id === id);
    expect(offered?.method.xph?.[0]).toBeGreaterThan(0);
  });
});

it('one held ingredient does not raise what a method earns an hour', () => {
  const stats = Object.fromEntries(allLevelSkills.map((s) => [s.id, 70]));
  const pizza = (held: string[]) => trainingEarners(buildPlayerState({
    mode: 'members', stats, progress: emptyProgress(), gear: { equipment: [], inventory: [], coins: 0, bankCoins: 2_000_000 }, questsDone: questCatalogue.map((q) => q.id),
    owned: { bankSeen: true, items: new Map(held.map((name) => [name.toLowerCase(), { name, carried: 0, noted: 0, bank: 1 }])) },
  } as never), { prices } as never, 99).find((r) => r.method.id === 'ck-pineapple-pizza')!.net;
  expect(pizza(['Plain pizza', 'Pineapple ring'])).toBe(pizza([]));
});

it('a thin market caps what a method earns an hour at the share it can take', () => {
  const table = JSON.parse(readFileSync('tests/fixtures/gePrices.json', 'utf8')).prices;
  const stats = Object.fromEntries(allLevelSkills.map((s) => [s.id, 70]));
  const state = buildPlayerState({
    mode: 'members', stats, progress: emptyProgress(), gear: { equipment: [], inventory: [], coins: 0, bankCoins: 2_000_000 }, questsDone: questCatalogue.map((q) => q.id),
    owned: { bankSeen: true, items: new Map() },
  } as never);
  const at = (volume: number) => fakePrices({ ...table, ...Object.fromEntries(['boots', 'bandana', 'chaps', 'body'].map((p) => [`Snakeskin ${p}`, { ...table[`Snakeskin ${p}`], volume }])) });
  const net = (volume: number) => trainingEarners(state, { prices: at(volume) } as never, 99).find((r) => r.method.id === 'cr-snakeskin')!.net;
  expect(net(76)).toBeLessThan(net(1_000_000) / 5);
});
