import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { liquidOf } from '../economy/funding/snapshot';
import { bestEarnRate, earnAction, earnTarget, fullEarningTrip, gatherTime, herbRunRate, levelledEarnRates, richerEarn, trainingEarnRate } from './earn';
import type { HerbRun } from '../training/cropRuns';
import { emptyProgress } from '../persistence/progress';
import { ctxOf, fakePrices, fakeSnap } from '../../../tests/funding/helpers';
import { METHODS } from '../economy/funding/methods';
import { buildPlayerState } from '../player/playerState';
import type { CandidateAction, CommittedDecision, PlanningSnapshot } from './contracts';

const snapshot: PlanningSnapshot = { scope: { characterId: 'c', mode: 'f2p', gameSessionId: 's', snapshotRevision: 4 },
  player: buildPlayerState({ mode: 'f2p', connected: true, stats: {}, progress: { levels: {} }, questsDone: [],
    gear: { equipment: [], inventory: [], coins: 0, bankCoins: 0 }, owned: { bankSeen: true, items: new Map() } }),
  xp: {}, quests: {}, manual: {}, questPoints: { known: false } };
const step = { id: 'S1-01', title: 'Buy a skirt' } as never;
const rate = { methodId: 'cowhides', title: 'Collect cowhides', netPerHour: { fast: 60_000, typical: 30_000, slow: 15_000 } };

describe('the earn adapter', () => {
  it('times the shortfall by the best dependable rate, fastest at the highest rate', () => {
    const action = earnAction(snapshot, step, 'Prince Ali Rescue', 1_500, rate)!;
    expect(action).toMatchObject({ kind: 'EARN', goalId: 'Prince Ali Rescue', stepId: 'S1-01', feasibility: 'READY' });
    expect(action.time).toMatchObject({ fast: 1.5, typical: 3, slow: 6 });
    expect(action.completionEvidence[0].snapshotRevision).toBe(4);
  });

  it('gives nothing without a rate, a positive shortfall or a positive income', () => {
    expect(earnAction(snapshot, step, 'g', 1_500, null)).toBeNull();
    expect(earnAction(snapshot, step, 'g', 0, rate)).toBeNull();
    expect(earnAction(snapshot, step, 'g', 100, { ...rate, netPerHour: { fast: 10, typical: 0, slow: 0 } })).toBeNull();
  });
});

const prices = fakePrices(Object.fromEntries(METHODS.flatMap(m => m.outputs.map(out => [out.item.name, { buy: 100, sell: 80 }]))));
const base = (levels: Record<string, number>, members = false) => {
  const { cash: _cash, mode: _mode, target: _target, needItems: _need, ...rest } = ctxOf({ prices, snap: fakeSnap({ levels, bankSeen: true, members }) });
  return rest;
};

describe('gathering quest items yourself (Money engine supply mode)', () => {
  const all = Object.fromEntries(['attack', 'strength', 'defence', 'hitpoints', 'mining', 'woodcutting', 'fishing', 'crafting', 'smithing', 'cooking', 'magic', 'ranged', 'prayer', 'firemaking'].map(s => [s, 99]));
  it('times an item a method yields and keeps one no method yields UNKNOWN', () => {
    const one = gatherTime(base(all), new Map([['Cowhide', 1]]), 5_000);
    expect(one?.source).toContain('for Cowhide');
    expect(one!.typical).toBeGreaterThan(0);
    // More hides take longer, and two items cost the sum of their own trips.
    expect(gatherTime(base(all), new Map([['Cowhide', 20]]), 5_000)!.typical).toBeGreaterThan(one!.typical);
    const both = gatherTime(base(all), new Map([['Cowhide', 1], ['Iron ore', 1]]), 5_000);
    expect(both!.typical).toBeCloseTo(one!.typical + gatherTime(base(all), new Map([['Iron ore', 1]]), 5_000)!.typical, 5);
    expect(gatherTime(base(all), new Map([['Nothing yields this item', 1]]), 5_000)).toBeNull();
    expect(gatherTime(base(all), new Map(), 5_000)).toBeNull();
  });

  it('times an item behind a prerequisite quest of its goal, not behind another quest', () => {
    const { cash: _cash, mode: _mode, target: _target, needItems: _need, ...locked } = ctxOf({ prices, snap: fakeSnap({ levels: all, bankSeen: true, members: true, quests: { 'Enter the Abyss': 'NOT_DONE' } }) });
    const pouch = (goalId?: string) => gatherTime(locked, new Map([['Large pouch', 1]]), 5_000, undefined, goalId);
    expect(pouch('Devious Minds')!.typical).toBeGreaterThan(0);
    expect([pouch(), pouch('Dragon Slayer I')]).toEqual([null, null]);
  });

  it('counts the training or the coins to start first when that alone blocks the gather', () => {
    const gloves = new Map([['Ice gloves', 1]]), train = () => ({ fast: 60, typical: 90, slow: 120, source: 'Training' });
    expect(gatherTime(base({ ...all, mining: 40 }, true), gloves, 5_000)).toBeNull();
    expect(gatherTime(base({ ...all, mining: 40 }, true), gloves, 5_000, train)!.typical).toBeGreaterThan(90);
    // Without coins for the pickaxe the gather earns them first.
    expect(gatherTime(base(all, true), gloves, 0)!.typical).toBeGreaterThan(gatherTime(base(all, true), gloves, 5_000)!.typical);
    // Both at once: a level and the coins missing left Desert Treasure I, and so every total, without a time.
    const low = base({ ...all, mining: 40 }, true);
    expect(gatherTime(low, gloves, 0, train)!.typical).toBeGreaterThan(gatherTime(low, gloves, 5_000, train)!.typical);
  });
});

describe('the best dependable earning rate', () => {
  it('is a positive net rate from the Money ranking, or nothing', () => {
    const rate = bestEarnRate(base({ attack: 40, strength: 40, defence: 40, hitpoints: 40 }), 5_000);
    expect(rate?.netPerHour.slow).toBeGreaterThan(0);
    expect(METHODS.some(m => m.id === rate!.methodId)).toBe(true);
  });
});

it('a large sum is earned by the steady pace, a small one by the start-up time too', async () => {
  const { market } = await import('../../../tests/funding/market');
  const { cash: _c, mode: _m, target: _t, needItems: _n, ...supply } = ctxOf({ prices: market(), snap: fakeSnap({ levels: { attack: 40, strength: 40, defence: 40, hitpoints: 40 } }) });
  const pace = (gp: number) => bestEarnRate(supply, 1_000_000, earnTarget(gp))!.netPerHour.typical;
  expect(earnTarget(5_000)).toBeLessThan(earnTarget(800_000));
  expect(pace(800_000)).toBeGreaterThanOrEqual(pace(5_000));
});

describe('start money for a better method', () => {
  const better = { methodId: 'better', title: 'Better method', netPerHour: { fast: 600_000, typical: 600_000, slow: 600_000 } };
  const cash = liquidOf(snapshot.player).amount!;
  const at = (seed: number) => (coins: number) => (coins >= seed ? better : rate);
  const plain = (gp: number) => earnAction(snapshot, step, 'g', gp, rate)!;

  it('is earned first when both parts together are faster, and the plan says so', () => {
    const seed = [1_000, 2_000, 5_000, 10_000, 20_000, 50_000, 100_000].find((n) => n > cash)!;
    const action = earnAction(snapshot, step, 'g', 300_000, rate, undefined, at(seed))!;
    expect(action.time!.typical).toBeCloseTo(earnAction(snapshot, step, 'g', seed - cash, rate)!.time!.typical + (300_000 + cash - seed) / 600_000 * 60, 5);
    // Perilous Moons said only Kill Giant frogs for 752,050 gp, though the frogs were just the start money.
    expect(action.title).toBe(`${plain(300_000).title} up to ${seed.toLocaleString('en-US')} gp, then Better method`);
    expect(action.reasons.join(' ')).toMatch(/switch to a faster method: Better method/);
  });

  it('changes nothing for a short trip or without a better method', () => {
    expect(earnAction(snapshot, step, 'g', 1_500, rate, undefined, at(0))).toEqual(plain(1_500));
    expect(earnAction(snapshot, step, 'g', 300_000, rate, undefined, () => rate)).toEqual(plain(300_000));
  });
});

describe('S61: earn now or train first, by total wall-clock time', () => {
  const unlock = { methodId: 'faster', title: 'Faster method', netPerHour: { fast: 600_000, typical: 600_000, slow: 600_000 }, skill: 'mining', level: 15 };
  const train = (minutes: number) => () => ({ fast: minutes, typical: minutes, slow: minutes, source: 'test training' });

  it('trains first when the unlocked method gets 4,300 GP sooner in total, and says why', () => {
    // Earn now: 4,300 GP at 30k/h is about 8.6 min; train 2 min + 4,300 at 600k/h ≈ 0.4 min.
    const action = earnAction(snapshot, step, 'Prince Ali Rescue', 4_300, rate, { levelled: [unlock], train: train(2) })!;
    expect(action).toMatchObject({ kind: 'TRAIN', title: 'Train mining to 15, then earn 4,300 gp: Faster method', stepId: 'S1-01' });
    expect(action.time!.typical).toBeCloseTo(2 + 4_300 / 600_000 * 60, 5);
    expect(action.reasons.join(' ')).toMatch(/unlocks Faster method/);
  });

  it('earns now when the training costs more time than it saves, or its time is unknown', () => {
    expect(earnAction(snapshot, step, 'g', 4_300, rate, { levelled: [unlock], train: train(30) })!.kind).toBe('EARN');
    expect(earnAction(snapshot, step, 'g', 4_300, rate, { levelled: [unlock], train: () => null })!.kind).toBe('EARN');
  });

  it('with no open method at all, training first is the only way to the coins', () => {
    expect(earnAction(snapshot, step, 'g', 4_300, null, { levelled: [unlock], train: train(30) })!.kind).toBe('TRAIN');
  });

  it('lists methods blocked only by one skill level, judged at that level', () => {
    const levelled = levelledEarnRates(base({ attack: 1, strength: 1, defence: 1, hitpoints: 10, mining: 1, woodcutting: 1, fishing: 1, smithing: 1, crafting: 1, cooking: 1 }), 5_000);
    expect(levelled.length).toBeGreaterThan(0);
    for (const row of levelled) {
      const level = METHODS.find(m => m.id === row.methodId)!.requirements.find(r => r.kind === 'level' && r.skill === row.skill);
      expect(row.level, row.methodId).toBeGreaterThan(1);
      if (level && 'level' in level) expect(row.level).toBeGreaterThanOrEqual(level.level as number);
      expect(row.netPerHour.slow).toBeGreaterThan(0);
    }
  });
});

describe('S06: the money ranking compares every family by net GP/h for this character (real 2026-10-18 market)', () => {
  it('high melee earns by combat, a woodcutter gets a different method, and Woodcutting is never the default', async () => {
    const { market, MARKET_NOW } = await import('../../../tests/funding/market');
    const { gearById } = await import('../combat/gearAdvisor');
    const { combatPersonaliser } = await import('../economy/funding/combatAdapter');
    const { gatherPersonaliser } = await import('../economy/funding/gatherAdapter');
    const { processPersonaliser } = await import('../economy/funding/processAdapter');
    const { buildPlayerState } = await import('../player/playerState');
    const id = (n: string) => [...gearById.values()].find(p => p.name === n)!.id;
    const prices = market();
    const picks: { id?: string; family?: string; net: number }[] = [];
    for (const [melee, wc, kit] of [[70, 1, ['Rune scimitar', 'Rune full helm', 'Rune platebody', 'Rune platelegs', 'Rune kiteshield']], [1, 70, ['Rune axe']]] as const) {
      const levels = { attack: melee, strength: melee, defence: melee, hitpoints: Math.max(10, melee), woodcutting: wc };
      const gear = { equipment: kit.map(n => ({ id: id(n), name: n })), inventory: [], coins: 100_000, bankCoins: 0 };
      const state = buildPlayerState({ mode: 'f2p', connected: true, player: 'P', stats: levels, progress: { levels: {} }, questsDone: [], owned: { bankSeen: true, items: new Map(kit.map(n => [n.toLowerCase(), { name: n, carried: 1, bank: 0, noted: 0 }])) }, gear, position: { x: 3222, y: 3218, plane: 0 } } as never);
      const combat = combatPersonaliser({ stats: levels, xp: null, gear: gear as never, fights: null, train: null }, prices), gather = gatherPersonaliser(state), proc = processPersonaliser(state);
      const { cash: _c, mode: _m, target: _t, needItems: _n, ...b } = ctxOf({ prices, now: MARKET_NOW, snap: fakeSnap({ levels, bankSeen: true }), personalise: (m, tool) => combat(m) ?? gather(m, tool) ?? proc(m) });
      const r = bestEarnRate(b, 100_000);
      picks.push({ id: r?.methodId, family: METHODS.find(x => x.id === r?.methodId)?.family, net: r?.netPerHour.slow ?? 0 });
    }
    expect(picks[0].family).toBe('combat');
    expect(picks[1].family).not.toBe(picks[0].family);
    // Woodcutting methods (chop-oak-draynor, chop-yew-edgeville) exist, but a Woodcutting 70 player is not sent there by default.
    expect(picks.filter(p => p.id?.startsWith('chop-'))).toEqual([]);
    expect(picks.every(p => p.net > 0)).toBe(true);
  });
});

describe('earning by training', () => {
  const ge = fakePrices(JSON.parse(readFileSync('tests/fixtures/gePrices.json', 'utf8')).prices);
  const at = (bankCoins: number) => buildPlayerState({ mode: 'f2p', connected: true, progress: emptyProgress(), questsDone: [],
    stats: { attack: 40, strength: 40, defence: 40, hitpoints: 40, ranged: 40, magic: 40, prayer: 40, crafting: 40, smithing: 40, cooking: 40, fishing: 40, mining: 40 },
    gear: { equipment: [], inventory: [], coins: 0, bankCoins }, owned: { bankSeen: true, items: new Map() } });

  it('the richest paying training method is an earn rate only while the coins cover its first batch', () => {
    const rich = trainingEarnRate(at(5_000_000), { prices: ge })!;
    expect(rich.source).toBe('trainingRouter');
    expect(rich.netPerHour.slow).toBeLessThanOrEqual(rich.netPerHour.typical);
    expect(rich.netPerHour.typical).toBeLessThanOrEqual(rich.netPerHour.fast);
    expect(trainingEarnRate(at(0), { prices: ge })?.netPerHour.typical ?? 0).toBeLessThan(rich.netPerHour.typical);
    expect(richerEarn(rate, rich)).toBe(rich);
    expect(earnAction(snapshot, step, 'g', 1_500, rich)!.sourceIds).toEqual(['trainingRouter']);
  });
});

describe('herb run earning', () => {
  const run = { herb: { product: 'Grimy toadflax' }, net: 20_000, cost: 1_000, minutes: { fast: 5, typical: 7.5, slow: 10 } } as HerbRun;
  it('pays a shortfall its net covers in the minutes of a whole run, so a small shortfall is a slow rate', () => {
    expect(herbRunRate(run, 10_000, 5_000)!.netPerHour.typical).toBe(80_000);
    expect(herbRunRate(run, 20_000, 5_000)!.netPerHour.typical).toBe(160_000);
  });
  it('needs the cash for its seeds and a net that covers the shortfall', () => {
    expect(herbRunRate(run, 10_000, 500)).toBeNull();
    expect(herbRunRate(run, 30_000, 5_000)).toBeNull();
    expect(herbRunRate(null, 10_000, 5_000)).toBeNull();
  });
});

describe('an earning trip is worth its walk', () => {
  const decisionOf = (action: CandidateAction) => ({ objectiveId: 'g', activeAction: action }) as CommittedDecision;
  const short = { ...earnAction(snapshot, step, 'g', 16, rate)!, earning: { seen: 0, to: 16 } };

  it('earns for 10 minutes instead of 16 gp, at the same pace', () => {
    const trip = fullEarningTrip(decisionOf(short));
    expect(trip.title).toBe('Earn 5,000 gp: Collect cowhides');
    expect(trip.time!.typical).toBeCloseTo(10, 5);
    expect(trip.completionEvidence[0]!.predicate).toBe('you have 5,000 gp');
    const late = { ...decisionOf(short), estimatedRemaining: { fast: 40, typical: 60, slow: 90, source: 'test' } };
    expect(fullEarningTrip(late).time!.typical).toBeCloseTo(3, 5);
    const long = { ...earnAction(snapshot, step, 'g', 300_000, rate)!, earning: { seen: 0, to: 300_000 } };
    expect(fullEarningTrip(decisionOf(long))).toBe(long);
  });

  it('goes on until the sum, unless the player spends from it', () => {
    const trip = fullEarningTrip(decisionOf(short)), buy = { ...short, kind: 'BUY' as const, earning: undefined };
    const half = fullEarningTrip(decisionOf(buy), decisionOf(trip), 2_000);
    expect(half).toMatchObject({ kind: 'EARN', earning: { seen: 2_000, to: 5_000 } });
    expect(fullEarningTrip(decisionOf(buy), decisionOf(half), 1_990)).toBe(buy);
    expect(fullEarningTrip(decisionOf(buy), decisionOf(half), 5_000)).toBe(buy);
  });
});
