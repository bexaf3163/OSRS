// The gathering engine (2.78): the wiki's own formula and worked examples, the tool the player really has, bank or drop by the shared keep rule and the
// objective, the best of every candidate spot, and the registry kept in step with the Skills catalogue. Synthetic spots below exist only in this test.

import { describe, expect, it } from 'vitest';
import { buildPlayerState, type PlayerState } from '../player/playerState';
import { emptyProgress } from '../persistence/progress';
import { nameKey } from '../items/itemKey';
import { cascade, skillChance } from '../player/skillChance';
import { gatherPace, gatherRate, SKILLING, withOwnPickaxe, type SkillingRegistry } from './skillingRates';
import { trainingNav } from './trainingNav';
import { withTrainingMethod } from './methodStep';
import { adviseTraining, trainingMethods, viewMethod, type TrainingMethod } from './trainingRouter';
import { toolUpgrade } from './toolUpgrade';
import type { PriceView } from '../market/quotes';
import { market } from '../../../tests/funding/market';
import { retiredStep } from '../../../tests/fixtures/retiredSteps';

const method = (id: string) => trainingMethods.find((m) => m.id === id) as TrainingMethod;
/** A state with these levels and these items (bank checked): name → [carried, bank]. */
function stateOf(levels: Record<string, number>, items: Record<string, [number, number]>, mode: 'f2p' | 'members' = 'f2p', bankSeen = true, questsDone: string[] = []): PlayerState {
  const owned = { bankSeen, items: new Map(Object.entries(items).map(([name, [carried, bank]]) => [nameKey(name), { name, carried, noted: 0, bank: bankSeen ? bank : null }])) };
  return buildPlayerState({ mode, stats: levels as never, progress: { ...emptyProgress(), levels }, owned: owned as never, gear: { equipment: [], inventory: [], coins: 0, bankCoins: 0 } as never, questsDone, connected: true });
}
/** A fixed exchange: these sell prices, and cowhides at 116 (the earning rate the keep rule compares with). */
// Combat above 28, so the level-14 Al Kharid scorpions leave the miner alone.
const FIGHTER = { attack: 40, strength: 40, defence: 40, hitpoints: 40 };
const prices = (sell: Record<string, number>): PriceView => ({
  status: 'live', at: 1, idOf: () => undefined, limitOf: () => undefined, buy: () => null,
  sell: (name) => {
    const p = { Cowhide: 116, ...sell }[name];
    return p === undefined ? null : { price: p, basis: 'side', confidence: 'HIGH', ageMinutes: 0, volumePerHour: null, notes: [] };
  },
});
const mid = (r: { xph: [number, number] }) => (r.xph[0] + r.xph[1]) / 2;

describe('Members gathering through the shared resource model', () => {
  it('models ordinary teak chopping using the usable axe, without a tick-manipulation fallback', () => {
    const m = method('wc-teak');
    expect(m.xph).toBeNull();
    const bronze = gatherRate(m, 'woodcutting', stateOf({ woodcutting: 55, attack: 40 }, { 'Bronze axe': [1, 0] }, 'members'))!;
    const rune = gatherRate(m, 'woodcutting', stateOf({ woodcutting: 55, attack: 40 }, { 'Rune axe': [1, 0] }, 'members'))!;
    expect(bronze.basis).toBe('Bronze axe');
    expect(rune.basis).toBe('Rune axe');
    expect(mid(rune)).toBeGreaterThan(mid(bronze));
    expect(rune.spot).toMatchObject({ label: 'Isle of Souls', how: 'drop' });
    expect(rune.spot?.bank).toBeUndefined();
    expect(rune.lootPerHour).toBeUndefined();
    expect(rune.xph[0]).toBeGreaterThan(0);
    expect(rune.xph[1]).toBeLessThan(93000);
  });

  it('preserves source-verified tree rolls, timers and membership for new resources and approximate locations', () => {
    expect(SKILLING.resources.find(r => r.id === 'teak')).toMatchObject({
      ticks: 4, lifetime: 50, products: [{ name: 'Teak logs', level: 35, xp: 85, respawn: [9, 9] }],
    });
    expect(SKILLING.spots.find(s => s.resource === 'teak')).toMatchObject({ members: true, count: 3 });
    expect(SKILLING.spots.find(s => s.resource === 'oak' && s.label === "Seers' Village")).toMatchObject({ members: true });
    expect(gatherRate(method('wc-oak-p2p'), 'woodcutting', stateOf({ woodcutting: 20 }, { 'Iron axe': [1, 0] }, 'members'))).not.toBeNull();
  });

  it('rates the Members maple, mahogany, magic and redwood trees at their wiki spots, each from its own level', () => {
    const at = (id: string, woodcutting: number) => gatherRate(method(id), 'woodcutting', stateOf({ woodcutting, attack: 40 }, { 'Rune axe': [1, 0] }, 'members'));
    expect(at('wc-maple', 60)?.spot).toMatchObject({ label: "Seers' Village" });
    expect(at('wc-mahogany', 60)?.spot).toMatchObject({ label: 'Isle of Souls' });
    expect(at('wc-magic', 80)?.spot).toMatchObject({ label: "Sorcerer's Tower" });
    expect(at('wc-magic', 60)).toBeNull();
    expect(at('wc-redwood', 92)?.spot).toMatchObject({ label: 'Woodcutting Guild, first floor' });
    expect(at('wc-redwood', 85)).toBeNull();
    expect(mid(at('wc-magic', 80)!)).toBeLessThan(mid(at('wc-teak', 80)!));
  });

  // The Wiki's figures carry the lumberjack outfit's 2.5%.
  it('gives sulliusceps the Wiki rate at both ends, the walk to the next mushroom counted', () => {
    const at = (level: number, axe: string) => gatherRate(method('wc-sulliuscep'), 'woodcutting', stateOf({ woodcutting: level, attack: 70 }, { [axe]: [1, 0] }, 'members'))!;
    for (const [level, wiki] of [[65, 82_700], [99, 101_900]]) expect(Math.abs(at(level, 'Dragon axe').xph[1] * 1.025 / wiki - 1)).toBeLessThan(0.01);
    expect(mid(at(65, 'Rune axe'))).toBeLessThan(mid(at(65, 'Dragon axe')));
    expect(at(65, 'Rune axe').spot).toMatchObject({ label: 'Tar Swamp', how: 'drop' });
  });

  it('opens the free maples at Corsair Cove with their quests', () => {
    const at = (done: string[]) => gatherRate(method('wc-maple-f2p'), 'woodcutting', { ...stateOf({ woodcutting: 60, attack: 40 }, { 'Rune axe': [1, 0] }), quests: { known: true, value: done, source: 'plugin' } } as never);
    expect(at(['Dragon Slayer I'])).toBeNull();
    expect(at(['Dragon Slayer I', 'The Corsair Curse'])?.spot).toMatchObject({ label: 'Corsair Cove Resource Area' });
  });

  it('does not estimate a Members method on a free account, even when its resource also has free locations', () => {
    const free = stateOf({ woodcutting: 55 }, { 'Rune axe': [1, 0] });
    expect(gatherRate(method('wc-oak-p2p'), 'woodcutting', free)).toBeNull();
    expect(gatherRate(method('wc-teak'), 'woodcutting', free)).toBeNull();
    // A newly declared Members method reusing a free resource must inherit the same protection.
    const reg = { ...SKILLING, methods: { ...SKILLING.methods, 'future-members-oak': ['oak'] } };
    expect(gatherRate({ ...method('wc-oak'), id: 'future-members-oak', members: true }, 'woodcutting', free, {}, reg)).toBeNull();
    expect(gatherRate(method('wc-oak'), 'woodcutting', free)).not.toBeNull();
  });

  it('keeps an unread axe unknown instead of using authored maximum rates', () => {
    const unread = stateOf({ woodcutting: 55 }, {}, 'members', false);
    expect(gatherRate(method('wc-teak'), 'woodcutting', unread)).toBeNull();
    const a = adviseTraining({ skill: 'woodcutting', target: 60, state: unread, mode: 'members', methods: [method('wc-teak')] });
    expect(a.best?.method.xph).toBeNull();
    expect(a.best?.unchecked.length).toBeGreaterThan(0);
  });

  it('rates a held tier without its own rates as the best modelled tier its level allows, never a Bronze axe', () => {
    // No rate for a held tier dropped teaks for willows at 75.
    const s = stateOf({ woodcutting: 75, attack: 60 }, { 'Infernal axe': [1, 0] }, 'members');
    const dragon = stateOf({ woodcutting: 75, attack: 60 }, { 'Dragon axe': [1, 0] }, 'members');
    const rate = gatherRate(method('wc-teak'), 'woodcutting', s);
    expect(rate?.selectedTool).toBe('Infernal axe');
    expect(rate?.xph).toEqual(gatherRate(method('wc-teak'), 'woodcutting', dragon)?.xph);
  });

  it('does not time an unavailable explicitly planned tool, or silently substitute a different tier', () => {
    const yew = SKILLING.spots.find(s => s.resource === 'yew')!;
    const free = stateOf({ woodcutting: 75 }, { 'Rune axe': [1, 0] });
    expect(gatherPace('Yew logs', yew.place, free, 'Dragon axe')).toBeNull();
    expect(gatherPace('Yew logs', yew.place, free, 'Unmodelled axe')).toBeNull();
    expect(gatherPace('Yew logs', yew.place, free, 'Rune axe')?.tool).toBe('Rune axe');
    const teak = SKILLING.spots.find(s => s.resource === 'teak')!;
    expect(gatherPace('Teak logs', teak.place, stateOf({ woodcutting: 35 }, { 'Bronze axe': [1, 0] }, 'members'), 'Rune axe')).toBeNull();
  });
});

describe('the skilling success function', () => {
  it('reproduces the wiki worked examples', () => {
    // "Skilling success rate": raw monkfish (48/90) at level 74 is 80/256; a leaping sturgeon (8/64) at 85 is 57/256.
    expect(skillChance(48, 90, 74)).toBeCloseTo(80 / 256, 6);
    expect(skillChance(8, 64, 85)).toBeCloseTo(57 / 256, 6);
    // The cascade: the salmon roll comes only after a failed sturgeon roll (wiki: 86/256 given that failure).
    const [sturgeon, salmon] = cascade([{ low: 8, high: 64, level: 70 }, { low: 16, high: 96, level: 58 }], 85);
    expect(sturgeon).toBeCloseTo(57 / 256, 6);
    expect(salmon).toBeCloseTo((1 - 57 / 256) * (86 / 256), 6);
    // A catch above the level is never rolled.
    expect(cascade([{ low: 8, high: 64, level: 70 }, { low: 16, high: 96, level: 58 }], 60)[0]).toBe(0);
  });
});

describe('the gathering engine on the real registry', () => {
  it('iron at 61 with a rune pickaxe, dropping: the wiki\'s "three ores every 12 ticks", about 50,000 XP an hour', () => {
    const r = gatherRate(method('mi-iron'), 'mining', stateOf({ mining: 61, ...FIGHTER }, { 'Rune pickaxe': [1, 0] }), {})!;
    expect(r.basis).toBe('Rune pickaxe');
    expect(r.spot?.how).toBe('drop');
    expect(r.xph[1]).toBeGreaterThan(52_000);
    expect(r.xph[1]).toBeLessThanOrEqual(52_500);
  });
  it('iron at 41 with a rune pickaxe at the Al Kharid triangle: the wiki\'s "around 50,000" an hour', () => {
    const r = gatherRate(method('mi-iron'), 'mining', stateOf({ mining: 41, ...FIGHTER }, { 'Rune pickaxe': [1, 0] }), {})!;
    expect(r.spot?.label).toBe('Al Kharid mine');
    expect(r.xph[1]).toBeGreaterThan(45_000);
    expect(r.xph[1]).toBeLessThan(55_000);
  });
  it('members mine iron in the Mining Guild from 60, where rocks respawn twice as fast: the wiki\'s 70,000-80,000 an hour', () => {
    const at = (mining: number, mode: 'f2p' | 'members', pickaxe: string) =>
      gatherRate(method('mi-iron'), 'mining', stateOf({ mining, ...FIGHTER }, { [pickaxe]: [1, 0] }, mode), {})!;
    expect(at(65, 'members', 'Dragon pickaxe').spot?.label).toBe('Mining Guild (P2P)');
    expect(at(65, 'members', 'Dragon pickaxe').xph[1]).toBeGreaterThan(70_000);
    expect(at(65, 'members', 'Dragon pickaxe').xph[1]).toBeLessThan(80_000);
    expect(at(65, 'f2p', 'Rune pickaxe').xph[1]).toBeLessThanOrEqual(52_500);
    expect(at(59, 'members', 'Rune pickaxe').spot?.label).toBe('Al Kharid mine');
  });

  it('the tool the player has: a better axe is faster; while the bank is unread, no rate at all', () => {
    const bronze = gatherRate(method('wc-willow'), 'woodcutting', stateOf({ woodcutting: 45, attack: 40 }, { 'Bronze axe': [1, 0] }))!;
    const rune = gatherRate(method('wc-willow'), 'woodcutting', stateOf({ woodcutting: 45, attack: 40 }, { 'Rune axe': [1, 0] }))!;
    expect(mid(rune)).toBeGreaterThan(mid(bronze) * 1.5);
    // A Rune axe at Woodcutting 30 cannot be used: the bronze one it also has is the rate.
    expect(gatherRate(method('wc-willow'), 'woodcutting', stateOf({ woodcutting: 30 }, { 'Rune axe': [0, 1], 'Bronze axe': [1, 0] }))!.basis).toBe('Bronze axe');
    // Nothing seen and the bank never opened: an axe may be there, so the rate is unknown (the wiki's guide stays), not a Bronze axe guessed.
    expect(gatherRate(method('wc-willow'), 'woodcutting', stateOf({ woodcutting: 45 }, {}, 'f2p', false))).toBeNull();
    // A members tier kept from an old membership is not the tool on a free account.
    expect(gatherRate(method('wc-yew'), 'woodcutting', stateOf({ woodcutting: 70 }, { 'Dragon axe': [1, 0], 'Rune axe': [0, 1] }))!.basis).toBe('Rune axe');
    expect(gatherRate(method('wc-yew'), 'woodcutting', stateOf({ woodcutting: 70 }, { 'Dragon axe': [1, 0], 'Rune axe': [0, 1] }, 'members'))!.basis).toBe('Dragon axe');
  });

  it('yews pay for the bank; a restricted account cannot sell them', () => {
    const s = stateOf({ woodcutting: 70, attack: 40 }, { 'Rune axe': [1, 0] });
    const balanced = gatherRate(method('wc-yew'), 'woodcutting', s, { prices: market(), restriction: 'LIFTED' })!;
    expect(balanced.spot?.how).toBe('bank');
    expect(balanced.loot).toBe('Yew logs');
    expect(balanced.lootPerHour!).toBeGreaterThan(1000);
    const restricted = gatherRate(method('wc-yew'), 'woodcutting', s, { prices: market(), restriction: 'RESTRICTED' })!;
    expect(restricted.lootPerHour).toBeUndefined();
  });

  it('no prices: nothing is banked for coins nobody can count', () => {
    const r = gatherRate(method('wc-yew'), 'woodcutting', stateOf({ woodcutting: 70, attack: 40 }, { 'Rune axe': [1, 0] }), {})!;
    expect(r.spot?.how).toBe('drop');
  });

  it('the Skills page carries the engine\'s spot, the time and the reason', () => {
    const s = stateOf({ fishing: 30, cooking: 30 }, { 'Fly fishing rod': [1, 0], Feather: [500, 0] });
    const a = adviseTraining({ skill: 'fishing', target: 40, state: s, mode: 'f2p' });
    expect(a.best?.method.id).toBe('fi-fly');
    expect(a.best?.method.rateSource).toBe('model');
    expect(a.best?.method.spot).toBeDefined();
    expect(a.reason).toMatch(/XP per hour for you/);
    expect(a.time?.source).toBe('model');
  });
});

// A synthetic tree: one product, one tool, two spots of the same size, one by a real bank and one far from it. Not game data.
const SYNTHETIC: SkillingRegistry = {
  tools: { axe: { skill: 'woodcutting', tiers: [{ item: 'Bronze axe', level: 1, wield: 1 }] } },
  resources: [{ id: 'test-tree', skill: 'woodcutting', object: 'Test tree', tool: 'axe', ticks: 4, cascade: false, lifetime: 'one',
    products: [{ name: 'Test logs', level: 1, xp: 50, respawn: [10, 10] }], byTool: { 'Bronze axe': { low: 128, high: 256 } } }],
  spots: [
    { resource: 'test-tree', label: 'Far grove', place: { x: 3093, y: 3100, plane: 0, label: 'Far grove' }, count: 6, members: false, bank: 'Draynor Bank' },
    { resource: 'test-tree', label: 'Bank grove', place: { x: 3095, y: 3200, plane: 0, label: 'Bank grove' }, count: 6, members: false, bank: 'Draynor Bank' },
    { resource: 'test-tree', label: 'Members grove', place: { x: 3095, y: 3240, plane: 0, label: 'Members grove' }, count: 12, members: true, bank: 'Draynor Bank' },
  ],
  methods: { 'wc-test': ['test-tree'] },
};
const TEST_METHOD = { id: 'wc-test', kind: 'method', skills: ['woodcutting'] } as unknown as TrainingMethod;

describe('a new gathering spot inherits the rules (synthetic registry)', () => {
  const s = (mode: 'f2p' | 'members' = 'f2p') => stateOf({ woodcutting: 40, attack: 40 }, { 'Bronze axe': [1, 0] }, mode);
  it('an axe consumes a bag slot until actually worn, even if the player can wield it', () => {
    const carried = s(), before = structuredClone(carried);
    const worn = { ...carried, equipment: { weapon: 'Bronze axe' }, equipmentItems: [{ name: 'Bronze axe', count: 1 }] };
    const market = { prices: prices({ 'Test logs': 400 }) };
    const a = gatherRate(TEST_METHOD, 'woodcutting', carried, market, SYNTHETIC)!;
    const b = gatherRate(TEST_METHOD, 'woodcutting', worn, market, SYNTHETIC)!;
    expect(a.spot?.how).toBe('bank');
    expect(mid(b)).toBeGreaterThan(mid(a));
    expect(carried).toEqual(before);
  });
  it('a proposed unworn upgrade uses the same capacity as the actual purchased-and-carried tool', () => {
    const reg: SkillingRegistry = { ...SYNTHETIC, tools: { axe: { skill: 'woodcutting', tiers: [
      ...SYNTHETIC.tools.axe.tiers, { item: 'Steel axe', level: 6, wield: 5 },
    ] } }, resources: SYNTHETIC.resources.map(r => ({ ...r, byTool: { ...r.byTool, 'Steel axe': { low: 192, high: 256 } } })) };
    const quote = { price: 1, basis: 'side' as const, confidence: 'HIGH' as const, ageMinutes: 0, volumePerHour: null, notes: [] };
    const market = { prices: { ...prices({ 'Test logs': 400 }), buy: () => quote } as const };
    const before = gatherRate(TEST_METHOD, 'woodcutting', s(), market, reg)!;
    const purchased = stateOf({ woodcutting: 40, attack: 40 }, { 'Steel axe': [1, 0] });
    const after = gatherRate(TEST_METHOD, 'woodcutting', purchased, market, reg)!;
    expect(before.upgrades?.find(u => u.tool === 'Steel axe')?.xph).toEqual(after.xph);
  });
  it('a valuable product: the spot by its bank wins, and banks', () => {
    const r = gatherRate(TEST_METHOD, 'woodcutting', s(), { prices: prices({ 'Test logs': 400 }) }, SYNTHETIC)!;
    expect(r.spot).toMatchObject({ label: 'Bank grove', how: 'bank' });
  });
  it('a cheap product: dropped, and then the bank distance does not decide', () => {
    const r = gatherRate(TEST_METHOD, 'woodcutting', s(), { prices: prices({ 'Test logs': 1 }) }, SYNTHETIC)!;
    expect(r.spot?.how).toBe('drop');
    expect(r.lootPerHour).toBeUndefined();
  });
  it('a members spot is offered only to members', () => {
    expect(gatherRate(TEST_METHOD, 'woodcutting', s('f2p'), { prices: prices({ 'Test logs': 400 }) }, SYNTHETIC)!.spot?.label).not.toBe('Members grove');
    expect(gatherRate(TEST_METHOD, 'woodcutting', s('members'), { prices: prices({ 'Test logs': 400 }) }, SYNTHETIC)!.spot?.label).toBe('Members grove');
  });
  it('a level below every product gives no rate', () => {
    const low: SkillingRegistry = { ...SYNTHETIC, resources: [{ ...SYNTHETIC.resources[0], products: [{ ...SYNTHETIC.resources[0].products[0], level: 50 }] }] };
    expect(gatherRate(TEST_METHOD, 'woodcutting', s(), {}, low)).toBeNull();
  });
});

describe('S94: two methods with the same XP, one far from its bank (synthetic registry)', () => {
  // Same tree, same spot size, same product; only the walk to the bank differs.
  const [far, near] = SYNTHETIC.spots.filter(spot => !spot.members);
  const reg: SkillingRegistry = {
    ...SYNTHETIC,
    resources: [{ ...SYNTHETIC.resources[0], id: 'far-tree' }, { ...SYNTHETIC.resources[0], id: 'near-tree' }],
    spots: [{ ...far, resource: 'far-tree' }, { ...near, resource: 'near-tree' }],
    methods: { 'wc-far': ['far-tree'], 'wc-near': ['near-tree'] },
  };
  const s = () => stateOf({ woodcutting: 40, attack: 40 }, { 'Bronze axe': [1, 0] }, 'f2p');
  const rate = (id: string, sell: number) => gatherRate({ ...TEST_METHOD, id }, 'woodcutting', s(), { prices: prices({ 'Test logs': sell }) }, reg)!;

  it('the recurring bank walk of a banked product ranks the near method first', () => {
    const [n, f] = [rate('wc-near', 400), rate('wc-far', 400)];
    expect([n.spot?.how, f.spot?.how]).toEqual(['bank', 'bank']);
    expect(n.xph[0]).toBeGreaterThan(f.xph[0]);
    expect(mid(n)).toBeGreaterThan(mid(f));
  });

  it('a dropped product has no bank trip, so the two stay equal', () => {
    expect(rate('wc-near', 1).xph).toEqual(rate('wc-far', 1).xph);
  });
});

describe('a spot under the ground (synthetic): the way in is walked, followed in the game and pointed at', () => {
  // The same grove twice: once on the surface by the bank, once in the dungeon space under a point further from it, entered there.
  const door = { x: 3093, y: 3150, plane: 0, label: 'Test hatch' };
  const below = { x: 3093, y: 3150 + 6400, plane: 0, label: 'Test cave' };
  const reg: SkillingRegistry = { ...SYNTHETIC, spots: [
    { resource: 'test-tree', label: 'Test cave', place: below, waypoints: [door, below], count: 6, members: false, bank: 'Draynor Bank' },
  ] };
  const st = stateOf({ woodcutting: 40, attack: 40 }, { 'Bronze axe': [1, 0] });
  const valuable = { prices: prices({ 'Test logs': 400 }) };
  it('the bank trip goes through the way in: the rate carries it, and it is slower than the same grove by the bank', () => {
    const cave = gatherRate(TEST_METHOD, 'woodcutting', st, valuable, reg)!;
    expect(cave.spot?.waypoints?.[0]).toMatchObject({ x: door.x, y: door.y });
    const surface = gatherRate(TEST_METHOD, 'woodcutting', st, valuable, { ...SYNTHETIC, spots: [SYNTHETIC.spots[1]] })!;
    expect(mid(cave)).toBeLessThan(mid(surface));
  });
  it('the step follows the way in and the arrow points at it', () => {
    const r = gatherRate(TEST_METHOD, 'woodcutting', st, valuable, reg)!;
    expect(trainingNav({ spot: r.spot })).toMatchObject({ x: door.x, y: door.y, label: 'Test cave (way in)' });
    const fishing = retiredStep('S6-01')!;
    const step = withTrainingMethod(fishing, { methodId: 'fi-fly', needs: [], spot: { label: 'Test cave', x: below.x, y: below.y, plane: 0, waypoints: [door, below] } });
    expect(step.inGame?.pathWaypoints).toEqual([{ x: door.x, y: door.y, plane: 0 }, { x: below.x, y: below.y, plane: 0 }]);
  });
  it('a money method that names the way in finds the spot below it', () => {
    expect(gatherPace('Test logs', door, st, null, reg)).not.toBeNull();
  });
});

describe('aggressive NPCs at a spot (the wiki aggression rule, one rule for every spot)', () => {
  const pick = { 'Rune pickaxe': [1, 0] as [number, number] };
  it('a better spot with monsters that attack the player loses to a safe one; a player they ignore may use it (synthetic)', () => {
    // The bank grove is better (by the bank) but has level 10 brutes: they attack combat 20 or lower.
    const reg: SkillingRegistry = { ...SYNTHETIC, spots: SYNTHETIC.spots.filter((x) => !x.members).map((x) => (x.label === 'Bank grove' ? { ...x, hostiles: [{ npc: 'Test brute', levels: [10], count: 3 }] } : x)) };
    const at = (lv: number) => gatherRate(TEST_METHOD, 'woodcutting', stateOf({ woodcutting: 40, attack: lv, strength: lv, defence: lv, hitpoints: lv }, { 'Bronze axe': [1, 0] }), { prices: prices({ 'Test logs': 400 }) }, reg)!;
    expect(at(5).spot?.label).toBe('Far grove');
    expect(at(5).warning).toBeUndefined();
    expect(at(40).spot?.label).toBe('Bank grove');
  });
  it('on the real registry a weak player is never sent among the Al Kharid scorpions, at any Mining level', () => {
    for (let mining = 1; mining < 99; mining += 7) {
      for (const id of ['mi-ore', 'mi-iron']) {
        const r = gatherRate(method(id), 'mining', stateOf({ mining, attack: 3, strength: 3, defence: 3, hitpoints: 10 }, pick), {});
        if (r) expect(r.spot?.label, `${id} at ${mining}`).not.toBe('Al Kharid mine');
      }
    }
  });
  it('an unknown combat level is never taken as safe', () => {
    const r = gatherRate(method('mi-iron'), 'mining', stateOf({ mining: 45 }, pick), {})!;
    expect(r.spot?.label).not.toBe('Al Kharid mine');
  });
  it('when every spot has them, the best one is kept and says so once', () => {
    const hostile: SkillingRegistry = { ...SYNTHETIC, spots: SYNTHETIC.spots.filter((x) => !x.members).map((x) => ({ ...x, hostiles: [{ npc: 'Test brute', levels: [30], count: 2 }] })) };
    const r = gatherRate(TEST_METHOD, 'woodcutting', stateOf({ woodcutting: 40, attack: 1, strength: 1, defence: 1 }, { 'Bronze axe': [1, 0] }), {}, hostile)!;
    expect(r.warning).toBe('Test brutes (level 30) attack players of combat level 60 or lower');
  });
});

describe('the gathering registry and the Skills catalogue', () => {
  it('every free gathering method has resources with spots, and every listed method is a method of that skill', () => {
    const gathering = trainingMethods.filter((m) => m.kind === 'method' && !m.members && ['woodcutting', 'fishing', 'mining'].some((k) => m.skills.includes(k)));
    expect(gathering.filter((m) => !SKILLING.methods[m.id]).map((m) => m.id)).toEqual([]);
    for (const [id, list] of Object.entries(SKILLING.methods)) {
      const m = method(id);
      expect(m, id).toBeDefined();
      for (const rid of list) {
        const r = SKILLING.resources.find((x) => x.id === rid)!;
        expect(m.skills).toContain(r.skill);
        expect(SKILLING.spots.some((sp) => sp.resource === rid), `${rid} has a spot`).toBe(true);
      }
    }
  });
});

describe('the cowhide baseline is bounded', () => {
  it('banked coins never count for more than half the time, so a rich spot cannot outrank a much faster one on coins alone', async () => {
    const { coinTimeShare, COIN_SHARE_CAP } = await import('../market/lootValue');
    expect(COIN_SHARE_CAP).toBe(0.5);
    expect(coinTimeShare(1e9, 100)).toBe(0.5);
    expect(coinTimeShare(3000, 100)).toBeCloseTo(0.5, 6);
    expect(coinTimeShare(600, 100)).toBeCloseTo(0.1, 6);
    expect(coinTimeShare(600, null)).toBe(0);
  });
});

describe('the path forecasts with the rates of the levels it reaches', () => {
  it('a later leg is rated by the model at its own level, not by the wiki next to today\'s model rates', () => {
    const s = stateOf({ woodcutting: 55, attack: 40 }, { 'Rune axe': [1, 0] });
    const a = adviseTraining({ skill: 'woodcutting', target: 75, state: s, mode: 'f2p' });
    expect(a.path.length).toBeGreaterThan(0);
    for (const leg of a.path) expect(leg.method.rateSource, `${leg.method.id} from ${leg.fromLevel}`).toBe('model');
  });
});

describe('a better tool is weighed against its price over the hours left', () => {
  it('the suggestion says when the known coins fall short of the price, and nothing when the coins are unknown', () => {
    const p: PriceView = { ...prices({}), buy: (n) => (n === 'Rune pickaxe' ? { price: 12000, basis: 'side', confidence: 'HIGH', ageMinutes: 0, volumePerHour: null, notes: [] } : null) };
    const poor = stateOf({ mining: 41, attack: 1 }, { 'Iron pickaxe': [1, 0] });
    const a = adviseTraining({ skill: 'mining', target: 70, state: poor, mode: 'f2p', prices: p });
    expect(a.upgrade).toMatchObject({ tool: 'Rune pickaxe', short: 0 });
    expect(a.reason).toMatch(/Rune pickaxe \(≈ 12k gp; you have 0\)/);
    const unknown = buildPlayerState({ mode: 'f2p', stats: { mining: 41 } as never, progress: { ...emptyProgress(), levels: { mining: 41 } }, owned: { bankSeen: true, items: new Map([['iron pickaxe', { name: 'Iron pickaxe', carried: 1, noted: 0, bank: 0 }]]) } as never, gear: null, questsDone: [], connected: true });
    expect(adviseTraining({ skill: 'mining', target: 70, state: unknown, mode: 'f2p', prices: p }).upgrade?.short).toBeUndefined();
  });
  const buying = (buy: Record<string, number>): PriceView => ({
    ...prices({}), buy: (name) => (buy[name] === undefined ? null : { price: buy[name], basis: 'side', confidence: 'HIGH', ageMinutes: 0, volumePerHour: null, notes: [] }),
  });
  it('offers only better tiers this account can use, does not own, and has a price for', () => {
    const r = gatherRate(method('mi-iron'), 'mining', stateOf({ mining: 41, attack: 1 }, { 'Iron pickaxe': [1, 0], 'Mithril pickaxe': [0, 1] }), { prices: buying({ 'Adamant pickaxe': 1200, 'Rune pickaxe': 12000 }) })!;
    const tools = (r.upgrades ?? []).map((u) => u.tool);
    // The Mithril one is owned (the rate already uses it), Rune needs Mining 41 and is priced, Dragon is members.
    expect(r.basis).toBe('Mithril pickaxe');
    expect(tools).toEqual(['Adamant pickaxe', 'Rune pickaxe']);
    expect(mid({ xph: r.upgrades![1].xph })).toBeGreaterThan(mid({ xph: r.upgrades![0].xph }));
    expect(mid({ xph: r.upgrades![0].xph })).toBeGreaterThan(mid(r));
  });
  it('buys it when the hours saved are worth more than it costs', () => {
    const m = { ...method('mi-iron'), xph: [20_000, 20_000], upgrades: [{ tool: 'Rune pickaxe', price: 12_000, xph: [30_000, 30_000] }] } as TrainingMethod;
    // 300k XP: 15 h now, 10 h with it: 5 h saved. At 100 coins a minute that is 30,000 coins of time, more than the 12,000 it costs.
    expect(toolUpgrade(m, 300_000, 100)).toMatchObject({ tool: 'Rune pickaxe', hours: 5 });
    // 30k XP saves half an hour: 3,000 coins of time, not worth 12,000.
    expect(toolUpgrade(m, 30_000, 100)).toBeNull();
    // Without prices the coins cannot be weighed: nothing is bought.
    expect(toolUpgrade(m, 300_000, null)).toBeNull();
  });
});

describe('guide-only gathering methods use the shared manual-setup boundary', () => {
  const state = () => stateOf({ fishing: 70, mining: 50, attack: 40 }, {
    'Small fishing net': [1, 0], 'Karambwan vessel': [1, 0], 'Raw karambwanji': [100, 0], 'Rune pickaxe': [1, 0],
  }, 'members', true, ['Swan Song', 'Tai Bwo Wannai Trio']);
  it.each(['fi-monk', 'fi-karambwan'])('%s stays available as reference, without an unsupported default route', id => {
    const m = method(id), s = state(), skill = m.skills[0];
    expect(gatherRate(m, skill, s)).toBeNull();
    expect(m.manualSetup).toBeTruthy();
    // Confirm that missing ordinary kit or quest facts are not what makes the reference manual.
    expect(viewMethod({ ...m, manualSetup: undefined }, s).status).toBe('READY');
    {
      const advice = adviseTraining({ skill, target: 80, mode: 'members', state: s, methods: [m] });
      expect(advice.best).toBeNull();
      expect(advice.path).toEqual([]);
      expect(advice.others[0]?.method.id).toBe(id);
      expect(advice.others[0]?.unchecked).toContainEqual(expect.objectContaining({ label: m.manualSetup }));
      const mixed = adviseTraining({ skill, target: 80, mode: 'members', state: s });
      expect(mixed.best?.method.id).not.toBe(id);
      expect(mixed.path.every(leg => leg.method.id !== id)).toBe(true);
    }
  });
  it('a new manual activity inherits the same protection without an ID-specific selector', () => {
    const future = { ...method('fi-monk'), id: 'future-manual-fishing' };
    const advice = adviseTraining({ skill: 'fishing', target: 80, mode: 'members', state: state(), methods: [future] });
    expect(advice.best).toBeNull();
    expect(advice.others[0]?.method.id).toBe(future.id);
  });
});

describe('a Wiki mining rate without a model', () => {
  const pace = (pickaxe: string) => withOwnPickaxe(method('mi-motherlode-61'), 'mining', stateOf({ mining: 66 }, { [pickaxe]: [1, 0] }, 'members'), { prices: prices({}) });
  it('follows the pickaxe the player owns, coins too', () => {
    const [bronze, dragon] = [pace('Bronze pickaxe'), pace('Dragon pickaxe')];
    expect(dragon.xph).toEqual([45_000, 48_000]);
    expect(bronze.xph![0] / dragon.xph![0]).toBeCloseTo(17 / 6 / 8, 2);
    expect(bronze.perHour!.makes![0]!.qty).toBeLessThan(dragon.perHour!.makes![0]!.qty / 2);
    expect(withOwnPickaxe(method('wc-willow'), 'woodcutting', stateOf({ woodcutting: 66 }, {}, 'members'), {}).xph).toEqual(method('wc-willow').xph);
  });
});
