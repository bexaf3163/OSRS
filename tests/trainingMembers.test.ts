import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { adviseTraining, trainingMethods } from '../src/domain/training/trainingRouter';
import { processRate } from '../src/domain/training/processingRates';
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
    ['cooking', 30, 'ck-karambwan'], ['cooking', 65, 'ck-pineapple-pizza'], ['crafting', 13, 'cr-semi-gems'], ['crafting', 53, 'cr-snakeskin'], ['cooking', 75, 'ck-members-fish'],
    ['runecraft', 30, 'rc-lava'], ['runecraft', 40, 'rc-gotr'], ['fishing', 40, 'fi-tempoross'], ['fishing', 50, 'fi-barb'], ['firemaking', 55, 'fm-wintertodt'], ['smithing', 20, 'sm-foundry'], ['magic', 7, 'ma-jewellery'], ['magic', 30, 'ma-bolts'], ['prayer', 30, 'pr-gilded']] as const)('%s %i offers %s with a known rate', (skill, level, id) => {
    const stats = Object.fromEntries(allLevelSkills.map((s) => [s.id, s.id === skill ? level : 40]));
    const state = buildPlayerState({ mode: 'members', stats, progress: emptyProgress(), gear: null, questsDone: questCatalogue.map((q) => q.id), owned: null } as never);
    const a = adviseTraining({ skill, target: level + 5, state, mode: 'members', prices } as never);
    const offered = [a.best, ...a.others].find((m) => m?.method.id === id);
    expect(offered?.method.xph?.[0]).toBeGreaterThan(0);
  });
});

it('names no carried weapon as something to get first', () => {
  const stats = { ...Object.fromEntries(allLevelSkills.map((s) => [s.id, 25])), attack: 28, strength: 16, hitpoints: 19, slayer: 20 };
  const gear = { equipment: [{ id: 0, name: 'Iron 2h sword', slot: 'weapon' }], inventory: [{ id: 1, name: 'Bronze pickaxe', count: 1 }], coins: 1_300_000, bankCoins: 0 };
  const owned = { bankSeen: true, complete: true, items: new Map(['Iron 2h sword', 'Bronze pickaxe'].map((name) => [name.toLowerCase(), { name, carried: 1, noted: 0, bank: 0 }])) };
  const state = buildPlayerState({ mode: 'members', connected: true, player: 'P', stats, progress: emptyProgress(), gear, questsDone: questCatalogue.map((q) => q.id), owned } as never);
  const advice = adviseTraining({ skill: 'slayer', target: 74, state, mode: 'members', prices } as never);
  expect(advice.others.length).toBeGreaterThan(0);
  expect(advice.others.flatMap((v) => v.missing.map((n) => n.label))).not.toContain('Bronze pickaxe');
});

it('ensouled heads are timed by the player own kills, under the wiki limit of 220 an hour', () => {
  const heads = (level: number, weapon: string) => {
    const stats = { ...Object.fromEntries(allLevelSkills.map((s) => [s.id, level])), hitpoints: level };
    const gear = { equipment: [{ id: 0, name: weapon, slot: 'weapon' }], inventory: [], coins: 0, bankCoins: 2_000_000 };
    const state = buildPlayerState({ mode: 'members', stats, progress: emptyProgress(), gear, questsDone: [], owned: null } as never);
    return processRate(trainingMethods.find((m) => m.id === 'pr-heads')!, 'prayer', state, { prices } as never)!;
  };
  const weak = heads(45, 'Iron scimitar'), strong = heads(80, 'Dragon scimitar');
  expect(strong.xph[1]).toBeGreaterThan(weak.xph[1]);
  expect(strong.xph[1]).toBeLessThanOrEqual(220 * strong.xpPerAction!);
  expect(strong.needs!.some((n) => n.type === 'item' && /^Ensouled .* head$/.test(n.name))).toBe(true);
  expect(strong.costPerHour).toBeGreaterThan(0);
  // Unread gear gives no kill time, so a method with a known pace is advised.
  const unread = buildPlayerState({ mode: 'members', stats: { prayer: 43, magic: 75 }, progress: emptyProgress(), gear: null, questsDone: [], owned: null } as never);
  expect(adviseTraining({ skill: 'prayer', target: 70, state: unread, mode: 'members', prices } as never).best!.method.xph).not.toBeNull();
});

it('one held ingredient does not raise what a method earns an hour', () => {
  const stats = Object.fromEntries(allLevelSkills.map((s) => [s.id, 70]));
  const pizza = (held: string[]) => trainingEarners(buildPlayerState({
    mode: 'members', stats, progress: emptyProgress(), gear: { equipment: [], inventory: [], coins: 0, bankCoins: 2_000_000 }, questsDone: questCatalogue.map((q) => q.id),
    owned: { bankSeen: true, items: new Map(held.map((name) => [name.toLowerCase(), { name, carried: 0, noted: 0, bank: 1 }])) },
  } as never), { prices } as never).find((r) => r.method.id === 'ck-pineapple-pizza')!.net;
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
  const net = (volume: number) => trainingEarners(state, { prices: at(volume) } as never).find((r) => r.method.id === 'cr-snakeskin')!.net;
  expect(net(76)).toBeLessThan(net(1_000_000) / 5);
});

it('a method that trains with a weapon needs the levels to wield it', async () => {
  const { trainingMethods } = await import('../src/domain/training/trainingRouter');
  const { gearPieceByName } = await import('../src/domain/combat/gearAdvisor');
  // OSRS Wiki Hallowfell: 75 Attack. Strength was trained with it at 65 Attack.
  expect(trainingMethods.find((m) => m.id === 'me-monkey')!.needs).toContainEqual({ type: 'skill', skill: 'attack', min: 75 });
  const open = trainingMethods.flatMap((m) => m.needs.flatMap((n) => (n.type === 'item' && n.equip && !n.anyOf ? Object.entries(gearPieceByName(n.name)?.req ?? {}) : [])
    .filter(([skill, min]) => typeof min === 'number' && !m.needs.some((o) => o.type === 'skill' && o.skill === skill && o.min >= min)).map(() => m.id)));
  expect(open).toEqual([]);
});
