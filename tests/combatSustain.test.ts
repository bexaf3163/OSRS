import { describe, expect, it } from 'vitest';
import { attackCounts, attacksToKill, combatRecovery, foeVariants } from '../src/domain/combat/combatEstimate';
import { combatRate, meleeDamagePerHour } from '../src/domain/combat/combatRates';
import { slayerRate } from '../src/domain/combat/slayerRates';
import { rangedNeeds } from '../src/domain/combat/rangedLoadout';
import { goalArrows } from '../src/domain/combat/rangedAmmo';
import { xpForLevel } from '../src/domain/player/xp';
import { buildPlayerState } from '../src/domain/player/playerState';
import { emptyProgress } from '../src/domain/persistence/progress';
import { trainingMethods } from '../src/domain/training/trainingRouter';
import type { PriceView } from '../src/domain/market/quotes';
import { gearPieceByName } from '../src/domain/combat/gearAdvisor';

const method = (id: string) => trainingMethods.find((m) => m.id === id)!;
const quote = (price: number) => ({ price, basis: 'side' as const, confidence: 'HIGH' as const, ageMinutes: 0, volumePerHour: null, notes: [] });
const market: PriceView = { status: 'live', at: 1, idOf: () => undefined, limitOf: () => undefined,
  buy: (n) => / rune$/.test(n) ? quote(5) : / arrow$/.test(n) ? quote(3) : ['Salmon', 'Trout'].includes(n) ? quote(40) : null,
  sell: (n) => n === 'Cowhide' ? quote(120) : n === 'Big bones' ? quote(200) : null };
const state = (levels: Record<string, number> = { ranged: 30, magic: 13, defence: 1, hitpoints: 30 }) => buildPlayerState({
  mode: 'f2p', stats: levels, progress: emptyProgress(), questsDone: [], connected: true,
  gear: { equipment: [{ id: 841, name: 'Shortbow', slot: 'weapon' }, { id: 882, name: 'Bronze arrow', count: 100, slot: 'ammo' }], inventory: [], coins: 1000, bankCoins: 0 }, owned: null,
});

describe('one recovery model for every combat style', () => {
  it('a banked bow replaces the worn melee weapon and shield in both food and ammunition predictions', () => {
    const build = (melee: boolean) => buildPlayerState({
      mode: 'f2p', stats: { ranged: 30, defence: 10, hitpoints: 30 }, progress: emptyProgress(), connected: true, questsDone: [],
      gear: { inventory: [], coins: 100, bankCoins: 0, equipment: melee
        ? [{ id: 1329, name: 'Mithril scimitar', slot: 'weapon' }, { id: 1191, name: 'Iron kiteshield', slot: 'shield' }]
        : [{ id: 841, name: 'Shortbow', slot: 'weapon' }] },
      owned: { bankSeen: true, items: new Map([
        ['shortbow', { name: 'Shortbow', carried: 0, noted: 0, bank: melee ? 1 : 0 }],
        ['bronze arrow', { name: 'Bronze arrow', carried: 100, noted: 0, bank: 0 }],
      ]) },
    });
    const banked = build(true), equipped = build(false);
    const before = { ...banked.equipment };
    expect(combatRate(method('ra-frog'), 'ranged', banked, { prices: market })).toEqual(combatRate(method('ra-frog'), 'ranged', equipped, { prices: market }));
    const legs = [{ method: method('ra-frog'), fromLevel: 30, toLevel: 35 }];
    expect(goalArrows(legs, banked, xpForLevel(30))).toEqual(goalArrows(legs, equipped, xpForLevel(30)));
    expect(banked.equipment).toEqual(before);
  });

  it('ranged food costs are real and more Defence improves the same fight', () => {
    const low = combatRate(method('ra-frog'), 'ranged', state(), { prices: market })!;
    const high = combatRate(method('ra-frog'), 'ranged', state({ ranged: 30, defence: 99, hitpoints: 30 }), { prices: market })!;
    expect(low.costName).toContain('salmon');
    expect(high.xph[0]).toBeGreaterThan(low.xph[0]);
    expect(high.costPerHour!).toBeLessThan(low.costPerHour!);
    const unpriced = combatRate(method('ra-frog'), 'ranged', state(), { prices: { ...market, buy: (n) => n === 'Salmon' ? null : market.buy(n) } })!;
    expect(unpriced.costPerHour).toBeNull();
  });
  it('monks use healing time rather than inventing a food bill', () => {
    const r = combatRate(method('ra-monk'), 'ranged', state(), { prices: market })!;
    expect(r.costName).toBe('arrows');
    expect(r.costPerHour).toBeGreaterThan(0);
  });
  it('an unread defensive level/HP or unsafe Magic target is not a safe personalized estimate', () => {
    expect(combatRate(method('ra-frog'), 'ranged', state({ ranged: 30, hitpoints: 30 }))).toBeNull();
    const s = state({ magic: 13, defence: 1 }); s.equipment = {};
    expect(combatRate(method('ma-strike'), 'magic', s)).toBeNull();
    const unsafe = state({ magic: 13, defence: 1, hitpoints: 10 }); unsafe.equipment = {};
    expect(combatRate({ ...method('ma-strike'), npcNames: ['Elvarg'] }, 'magic', unsafe)).toBeNull();
  });
  it('unknown Ranged level produces an unchecked requirement, not a loadout crash', () => {
    const needs = rangedNeeds(state({ defence: 1, hitpoints: 10 }));
    expect(needs).toContainEqual({ type: 'skill', skill: 'ranged', min: 1 });
    expect(needs).toContainEqual(expect.objectContaining({ name: 'Shortbow', equip: true }));
  });
  it('longer bank trips and smaller bags cost time for the same damage', () => {
    const inp = { foe: foeVariants('Giant frog')[0], hitpoints: 30, food: { name: 'Salmon', heals: 9 }, kills: 100,
      fightMean: 1000, fightVar: 0, damageMean: 1000, damageVar: 0, margin: 0.15, foodSlots: 10, tripMinutes: [1, 1] as [number, number] };
    const base = combatRecovery(inp);
    expect(combatRecovery({ ...inp, tripMinutes: [5, 5] }).totalMinutes.mid).toBeGreaterThan(base.totalMinutes.mid);
    expect(combatRecovery({ ...inp, foodSlots: 5 }).totalMinutes.mid).toBeGreaterThan(base.totalMinutes.mid);
  });
  it('Magic count distributions include successful zeroes, matching the shared timing moments', () => {
    const counts = attackCounts(8, 2, 0.8, false);
    const total = counts.reduce((a, p) => a + p, 0);
    const mean = counts.reduce((a, p, n) => a + p * n, 0) / total;
    expect(mean).toBeCloseTo(attacksToKill(8, 2, 0.8, false).mean, 3);
  });
  it('Magic earns banked loot under the same rule, and pickup time slows both XP and rune spending', () => {
    const s = state(); s.equipment = {}; s.equipmentItems = [];
    const bare = combatRate(method('ma-strike'), 'magic', s, { prices: market, restriction: 'RESTRICTED' })!;
    const loot = combatRate(method('ma-strike'), 'magic', s, { prices: market, restriction: 'LIFTED' })!;
    expect(loot.loot).toBe('Cowhide');
    expect(loot.lootPerHour).toBeGreaterThan(0);
    expect(loot.xph[1]).toBeLessThan(bare.xph[1]);
    expect(loot.costPerHour).toBeLessThan(bare.costPerHour!);
    expect(loot.costPerHour! / bare.costPerHour!).toBeCloseTo(loot.xph[1] / bare.xph[1]);
  });
});

describe('Slayer', () => {
  it("Turael's tasks earn a quarter of the melee XP of the same kills, in the best style", () => {
    const s = buildPlayerState({ mode: 'members', stats: { attack: 20, strength: 20, defence: 20, hitpoints: 20 }, progress: emptyProgress(), questsDone: [],
      connected: true, gear: { inventory: [], coins: 100, bankCoins: 0, equipment: [{ id: 1329, name: 'Mithril scimitar', slot: 'weapon' }] }, owned: null });
    const slayer = combatRate(method('sl-turael'), 'slayer', s, { prices: market })!;
    const melee = (['attack', 'strength', 'defence'] as const).map(skill => combatRate(method('me-cow'), skill, s, { prices: market })!.xph[1]);
    expect(slayer.xph[1]).toBeCloseTo(Math.max(...melee) / 4, 0);
  });

  it("a master's rate weighs the Wiki melee rates of the tasks the player can get, none above the player's own damage", () => {
    const at = (level: number, slayer: number) => buildPlayerState({ mode: 'members', stats: { attack: level, strength: level, defence: level, hitpoints: level, prayer: 43, ranged: 1, magic: 1, slayer }, progress: emptyProgress(), questsDone: ['Priest in Peril'], connected: true,
      gear: { inventory: [], coins: 100, bankCoins: 0, equipment: [{ id: 1333, name: 'Rune scimitar', slot: 'weapon' }] }, owned: null });
    const rate = (level: number, slayer: number) => slayerRate(method('sl-nieve'), 'slayer', at(level, slayer))!;
    const strong = rate(99, 85), weak = rate(70, 85);
    expect(strong.xph[1]).toBeLessThanOrEqual(meleeDamagePerHour(at(99, 85))! + 1);
    expect(weak.xph[1]).toBeLessThan(strong.xph[1]);
    expect(slayerRate(method('sl-nieve'), 'slayer', { ...at(99, 85), mode: 'f2p' })).toBeNull();
    // Vannaka's low tasks have no Wiki rate: the player's own kills of each task's monster time them.
    const vannaka = slayerRate(method('sl-vannaka'), 'slayer', at(50, 20), { prices: market })!;
    expect(vannaka.xph[1]).toBeGreaterThan(0);
    expect(vannaka.xph[1]).toBeLessThanOrEqual(meleeDamagePerHour(at(50, 20))! + 1);
    expect(slayerRate(method('sl-mazchna'), 'slayer', at(30, 1), { prices: market })!.xph[1]).toBeGreaterThan(0);
  });

  it('a Slayer plan wears the melee kit it buys all the way to 99, as a melee plan does', async () => {
    const { adviseTraining } = await import('../src/domain/training/trainingRouter');
    const { questCatalogue } = await import('../src/domain/planning/catalogue');
    const { fakePrices } = await import('./funding/helpers');
    const { readFileSync } = await import('node:fs');
    const prices = fakePrices(JSON.parse(readFileSync('tests/fixtures/gePrices.json', 'utf8')).prices);
    const hours = (coins: number | null) => adviseTraining({ skill: 'slayer', target: 99, mode: 'members', prices, state: buildPlayerState({ mode: 'members', connected: true,
      stats: { attack: 60, strength: 60, defence: 60, hitpoints: 60, ranged: 60, magic: 60, prayer: 60, slayer: 1 }, progress: emptyProgress(), questsDone: questCatalogue.map((q) => q.id),
      gear: { equipment: [], inventory: [], coins, bankCoins: coins }, owned: { bankSeen: true, items: new Map() } }) } as never).time!.maxHours;
    // Unknown coins buy nothing; 0 gp are earned first.
    for (const coins of [0, 50_000_000]) expect(hours(coins)).toBeLessThan(hours(null) * 0.8);
  });

  it('Ranged is trained on Slayer tasks while an open quest still needs Slayer, and at the best Ranged spot otherwise', async () => {
    const { adviseTraining } = await import('../src/domain/training/trainingRouter');
    const { questCatalogue } = await import('../src/domain/planning/catalogue');
    const { fakePrices } = await import('./funding/helpers');
    const { readFileSync } = await import('node:fs');
    const prices = fakePrices(JSON.parse(readFileSync('tests/fixtures/gePrices.json', 'utf8')).prices);
    const best = (open: string[]) => adviseTraining({ skill: 'ranged', target: 75, mode: 'members', prices, state: buildPlayerState({ mode: 'members', connected: true,
      stats: { attack: 75, strength: 75, defence: 74, hitpoints: 75, ranged: 61, magic: 80, prayer: 70, slayer: 69 }, progress: emptyProgress(), questsDone: questCatalogue.map((q) => q.id).filter((id) => !open.includes(id)),
      gear: { equipment: [{ id: 11838, name: 'Saradomin sword', slot: 'weapon' }], inventory: [], coins: 5_000_000, bankCoins: 0 }, owned: { bankSeen: true, complete: true, items: new Map() } } as never) }).best?.method.id;
    expect(best(['The Blood Moon Rises'])).toBe('sl-nieve-bow');
    expect(best([])).toBe('ra-gc');
  });

  it('a black mask is bought for enough Slayer XP, and an owned one is worn whatever helmet protects better', async () => {
    const { adviseTraining, preparationNeeds } = await import('../src/domain/training/trainingRouter');
    const { questCatalogue } = await import('../src/domain/planning/catalogue');
    const { fakePrices } = await import('./funding/helpers');
    const { readFileSync } = await import('node:fs');
    const prices = fakePrices(JSON.parse(readFileSync('tests/fixtures/gePrices.json', 'utf8')).prices);
    const plan = (target: number, coins: number, head: string, banked: string[] = []) => { const state = buildPlayerState({ mode: 'members', connected: true,
      stats: { attack: 70, strength: 70, defence: 68, hitpoints: 71, ranged: 60, magic: 60, prayer: 60, slayer: 60 }, progress: emptyProgress(), questsDone: questCatalogue.map((q) => q.id),
      gear: { equipment: [{ id: 11838, name: 'Saradomin sword', slot: 'weapon' }, { id: gearPieceByName(head)!.id, name: head, slot: 'head' }], inventory: [], coins, bankCoins: 0 },
      owned: { bankSeen: true, complete: true, items: new Map(banked.map((name) => [name.toLowerCase(), { name, carried: 0, bank: 1, noted: 0 }])) } } as never);
      const advice = adviseTraining({ skill: 'slayer', target, mode: 'members', prices, state });
      return { ...advice, worn: preparationNeeds(advice, state, prices).flatMap((n) => n.type === 'item' && gearPieceByName(n.name)?.slot === 'head' ? [n.name] : []) }; };
    const rich = plan(74, 5_000_000, 'Dragon med helm');
    const owned = plan(74, 0, 'Dragon med helm', ['Black mask (10)']);
    expect(rich.upgrade?.tool).toBe('Black mask');
    expect(rich.worn).toEqual(['Black mask']);
    expect(plan(61, 5_000_000, 'Dragon med helm').upgrade?.tool).not.toBe('Black mask');
    expect(owned.worn).toEqual(['Black mask (10)']);
  });

  it('a plan trains at a fight with a known rate, and never with a bow in melee', async () => {
    const { adviseTraining } = await import('../src/domain/training/trainingRouter');
    const { fakePrices } = await import('./funding/helpers');
    const { readFileSync } = await import('node:fs');
    const prices = fakePrices(JSON.parse(readFileSync('tests/fixtures/gePrices.json', 'utf8')).prices);
    const best = (skill: string, stats: Record<string, number>, worn: string[], bag: [string, number][]) => adviseTraining({ skill, target: 21, mode: 'f2p', prices, state: buildPlayerState({ mode: 'f2p', connected: true,
      stats: { attack: 3, strength: 3, defence: 3, hitpoints: 13, ranged: 1, magic: 1, prayer: 1, ...stats }, progress: emptyProgress(), questsDone: ['The Ides of Milk'],
      gear: { equipment: worn.map((name) => ({ id: gearPieceByName(name)?.id ?? 1, name, slot: gearPieceByName(name)?.slot ?? 'ammo', count: 100 })), inventory: bag.map(([name, count]) => ({ id: 1, name, count })), coins: 696, bankCoins: 0 },
      owned: { bankSeen: true, items: new Map([...worn.map((name): [string, number] => [name, 100]), ...bag].map(([name, carried]) => [name.toLowerCase(), { name, carried, bank: 0, noted: 0 }])) } }) } as never).best!;
    // Brutus has no rate for this kit; chosen before Giant frogs, he left Ranged without a plan and two kits replaced each other.
    expect(best('ranged', { ranged: 15 }, ['Leather boots', 'Leather vambraces', 'Leather chaps', 'Leather cowl', 'Amulet of accuracy', 'Steel arrow', 'Oak shortbow', 'Iron platebody'], [['Bronze arrow', 100], ['Leather body', 1]]).method.rateSource).toBe('model');
    // The Corsair Curse: a Shortbow was the only weapon this account could use, so the plan put it on to train Attack.
    expect(best('attack', { hitpoints: 10 }, ['Iron full helm'], [['Shortbow', 1], ['Rune scimitar', 1]]).missing.map((n) => n.label)).not.toContain('Shortbow');
  });

  it('a melee plan keeps its weapon when it buys armour, and counts the gear it earns for', async () => {
    const { adviseTraining } = await import('../src/domain/training/trainingRouter');
    const { fakePrices } = await import('./funding/helpers');
    const { readFileSync } = await import('node:fs');
    const prices = fakePrices(JSON.parse(readFileSync('tests/fixtures/gePrices.json', 'utf8')).prices);
    const path = (weapon: string, coins: number) => adviseTraining({ skill: 'defence', target: 60, mode: 'f2p', prices, state: buildPlayerState({ mode: 'f2p', connected: true,
      stats: { attack: 50, strength: 50, defence: 30, hitpoints: 50, ranged: 1, magic: 1, prayer: 1 }, progress: emptyProgress(), questsDone: [],
      gear: { equipment: [{ id: 1, name: weapon, slot: 'weapon' }], inventory: [], coins, bankCoins: 0 },
      owned: { bankSeen: true, items: new Map([['iron scimitar', { name: 'Iron scimitar', carried: 0, bank: 1, noted: 0 }]]) } }) } as never).path;
    // Rune armour at Defence 40 took the scimitar out of the forecast's hand.
    for (const legs of [path('Rune scimitar', 100_000), path('Bronze scimitar', 0)]) {
      expect(legs.at(-1)!.fromLevel).toBeGreaterThanOrEqual(40);
      for (const leg of legs) expect(leg.needs!.map((n) => n.type === 'item' && n.name)).toContain('Rune scimitar');
    }
  });
});

describe('a prayer that blocks all a foe does at range', () => {
  it('the Jungle Demon: no damage with Protect from Magic, and none of it below Prayer 37', async () => {
    const { allSteps } = await import('../src/data');
    const { estimateStepFights } = await import('../src/domain/combat/fightEstimate');
    const step = allSteps.find((s) => s.id === 'S9-04')!;
    const fight = (prayer: number) => estimateStepFights(step, { attack: 60, strength: 60, defence: 60, hitpoints: 60, ranged: 50, magic: 1, prayer } as never, { equipment: [], inventory: [] } as never)[0];
    expect(fight(43)).toMatchObject({ worstHit: 0, damage: { low: 0, mid: 0, high: 0 } });
    expect(fight(43).cannot).toBeUndefined();
    expect(fight(30).cannot).toBe('Protect from Magic needs Prayer 37');
  });

  it('Scurrius: Protect from Melee leaves his magic, and the prayer potions are a cost', () => {
    const at = (prayer: number) => buildPlayerState({ mode: 'members', stats: { attack: 60, strength: 60, defence: 60, hitpoints: 60, prayer, ranged: 1, magic: 1 }, progress: emptyProgress(), questsDone: [], connected: true,
      gear: { inventory: [], coins: 100, bankCoins: 0, equipment: [{ id: 1333, name: 'Rune scimitar', slot: 'weapon' }] }, owned: null });
    const prices: PriceView = { ...market, buy: (n) => (n === 'Prayer potion(4)' ? quote(8_000) : market.buy(n)) };
    const r = combatRate(method('me-scurrius'), 'strength', at(43), { prices });
    expect(r?.costName).toContain('prayer potions');
    expect(r!.costPerHour).toBeGreaterThan(0);
    const unprayed = combatRate(method('me-scurrius'), 'strength', at(42), { prices })!;
    expect(unprayed.costName).toBe('salmon');
    expect(unprayed.xph![1]).toBeLessThan(r!.xph![1]);
  });
});

describe('a monster fought in consecutive forms', () => {
  it("the Witch's experiment: every form is a fight of the step, in order", async () => {
    const { allSteps } = await import('../src/data');
    const { estimateStepFights, stepFightCount, stepFightFoes } = await import('../src/domain/combat/fightEstimate');
    const step = allSteps.find((s) => s.id === 'S7-07')!;
    expect(stepFightFoes(step).map((f) => f.combat)).toEqual([19, 30, 42, 53]);
    expect(stepFightCount(step)).toBe(4);
    const stats = { attack: 40, strength: 40, defence: 40, hitpoints: 40, ranged: 1, magic: 1, prayer: 1 } as never;
    expect(estimateStepFights(step, stats, { equipment: [], inventory: [] } as never)).toHaveLength(4);
  });
});
