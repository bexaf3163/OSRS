// The processing engine (2.79): the wiki's recipes at the wiki's stations, held to the wiki's own guide rates; costs and gains by the shared rules; a
// new recipe or station inherits them. Synthetic recipes below exist only in this test.

import { describe, expect, it } from 'vitest';
import { PROCESSING, processPace, processRate, type ProcessingRegistry } from './processingRates';
import { personalize, trainingMethods, type TrainingMethod } from './trainingRouter';
import { buildPlayerState } from '../player/playerState';
import { emptyProgress } from '../persistence/progress';
import type { PriceView } from '../market/quotes';

const method = (id: string) => trainingMethods.find((m) => m.id === id) as TrainingMethod;
const stateOf = (levels: Record<string, number>, mode: 'f2p' | 'members' = 'f2p') =>
  buildPlayerState({ mode, stats: null, progress: { ...emptyProgress(), levels }, owned: null, gear: null, questsDone: [], connected: false });
const unit = (price: number) => ({ price, basis: 'side' as const, confidence: 'HIGH' as const, ageMinutes: 0, volumePerHour: null, notes: [] });
const prices = (buy: Record<string, number>, sell: Record<string, number>): PriceView => ({
  status: 'live', at: 1, idOf: () => undefined, limitOf: () => undefined,
  buy: (n) => (buy[n] === undefined ? null : unit(buy[n])), sell: (n) => (n === 'Cowhide' ? unit(116) : sell[n] === undefined ? null : unit(sell[n])),
});

describe('the processing engine against the wiki', () => {
  // Free-to-play Smithing training (the anvil south of Varrock West bank) and Free-to-play Crafting training (1,350 gold items an hour).
  const guide: [string, string, number, number][] = [
    ['sm-bronze-items', 'smithing', 2, 13_500], ['sm-bronze-items', 'smithing', 6, 25_500], ['sm-bronze-items', 'smithing', 10, 36_000],
    ['sm-iron', 'smithing', 40, 100_000], ['sm-steel', 'smithing', 50, 150_000], ['sm-mithril', 'smithing', 70, 200_000], ['sm-adamant', 'smithing', 90, 250_000],
    ['cr-gold', 'crafting', 5, 20_250],
  ];
  it.each(guide)('%s at %s %i: the wiki guide rate %i lies inside the range (within 10% of its fast end)', (id, skill, level, wiki) => {
    const r = processRate(method(id), skill, stateOf({ [skill]: level }))!;
    expect(r.xph[0]).toBeLessThanOrEqual(wiki);
    expect(r.xph[1] * 1.1).toBeGreaterThanOrEqual(wiki);
  });
  it('a bag holds the materials of whole actions: five bars a platebody, a hammer in the bag', () => {
    // 27 slots for bars: 5 platebodies a trip. The trip is the wiki's 10 tiles from the anvil to the bank.
    const r = processRate(method('sm-steel'), 'smithing', stateOf({ smithing: 50 }))!;
    expect(r.spot?.label).toBe('Varrock anvil building');
    expect(r.basis).toBe('Steel platebody');
  });
  it('cooking burns less as the level rises (the wiki success chart): more XP an hour on the same food', () => {
    const at = (lv: number) => processRate(method('ck-trout'), 'cooking', stateOf({ cooking: lv }))!.xph[1];
    expect(at(25)).toBeGreaterThan(at(16));
    expect(processRate(method('ck-trout'), 'cooking', stateOf({ cooking: 25 }))!.spot).toMatchObject({ label: 'Al Kharid range', how: 'bank', objectNames: ['Range'] });
  });
  it('cleaning grimy herbs keeps the Herblore guide pace of 3,000 an hour, bank trips included', () => {
    const r = processRate(method('he-clean'), 'herblore', stateOf({ herblore: 11 }, 'members'))!;
    expect(r.basis).toBe('Tarromin');
    expect(r.xph[0]).toBeLessThanOrEqual(15_000);
    expect(r.xph[1] * 1.1).toBeGreaterThanOrEqual(15_000);
  });

  it('the best recipe open at the level: gold amulets from 8, gems by their level', () => {
    expect(processRate(method('cr-gold'), 'crafting', stateOf({ crafting: 8 }))!.basis).toBe('Gold amulet (u)');
    expect(processRate(method('cr-gems'), 'crafting', stateOf({ crafting: 34 }))!.basis).toBe('Ruby');
    expect(processRate(method('cr-gems'), 'crafting', stateOf({ crafting: 19 }))).toBeNull();
  });
  it('every registry method is a catalogue method of the same skill, and every recipe it lists is built', () => {
    for (const [id, list] of Object.entries(PROCESSING.methods)) {
      const m = method(id);
      expect(m, id).toBeTruthy();
      for (const rid of list) expect(PROCESSING.recipes.find((r) => r.id === rid)?.skill, `${id} ${rid}`).toBe(m.skills[0]);
    }
  });
  it('every generated recipe has usable timing, quantities and an explicit source, including new mechanics', () => {
    for (const r of PROCESSING.recipes) {
      expect(r.ticks, r.id).toBeGreaterThan(0);
      expect(Number.isFinite(r.ticks), r.id).toBe(true);
      expect(r.xp, r.id).toBeGreaterThan(0);
      expect(r.level, r.id).toBeGreaterThanOrEqual(1);
      expect(r.inputs.length, r.id).toBeGreaterThan(0);
      expect(r.source, r.id).toMatch(/^https:\/\/oldschool\.runescape\.wiki\/w\//);
      for (const i of r.inputs) {
        expect(i.qty, `${r.id}: ${i.name}`).toBeGreaterThan(0);
        expect(Number.isFinite(i.qty), r.id).toBe(true);
        expect(typeof i.stacks, r.id).toBe('boolean');
      }
      if (r.batchSize !== undefined) expect(r.batchSize, r.id).toBeLessThanOrEqual(28);
      if (r.batchWaitTicks !== undefined) expect(r.batchWaitTicks, r.id).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('costs and gains by the shared rules', () => {
  const steel = (p: PriceView, restriction?: 'RESTRICTED' | 'LIFTED') => processRate(method('sm-steel'), 'smithing', stateOf({ smithing: 50 }), { prices: p, restriction }, { ...PROCESSING, methods: { ...PROCESSING.methods, 'sm-steel': ['steel-platebody'] } })!;
  it('materials are a cost, the product a gain after tax; both known', () => {
    const r = steel(prices({ 'Steel bar': 500 }, { 'Steel platebody': 2_400 }));
    expect(r.costPerHour).toBeGreaterThan(0);
    expect(r.lootPerHour).toBeGreaterThan(0);
    // 5 bars at 500 against one platebody at 2,400 less 2% tax: a loss each.
    expect(r.lootPerHour!).toBeLessThan(r.costPerHour!);
  });
  it('a material or product without a price leaves the coins unknown: no cost, and no gain shown as profit', () => {
    const r = steel(prices({}, { 'Steel platebody': 2_600 }));
    expect(r.costPerHour).toBeNull();
    expect(r.lootPerHour).toBeUndefined();
    expect(steel(prices({ 'Steel bar': 500 }, {})).costPerHour).toBeNull();
  });
  it('a house-party altar keeps the guide pace of 2,550 bones an hour and adds the 5-coin unnoting fee to each bone', () => {
    const reg = { ...PROCESSING, methods: { ...PROCESSING.methods, 'pr-gilded': ['offer-dragon-bones'] } };
    const r = processRate(method('pr-gilded'), 'prayer', stateOf({ prayer: 1 }, 'members'), { prices: prices({ 'Dragon bones': 3_000 }, {}) }, reg)!;
    expect(r.xph[1]).toBeCloseTo(252 * 2_550);
    expect(r.costPerHour).toBeCloseTo(3_005 * 2_550);
  });
});

// A synthetic recipe and stations: two furnaces, one far and one members-only near the bank. Not game data.
const SYNTHETIC: ProcessingRegistry = {
  stations: [
    { kind: 'furnace', label: 'Far furnace', place: { x: 3200, y: 3200, plane: 0, label: 'Far furnace' }, bankTiles: 60, members: false },
    { kind: 'furnace', label: 'Members furnace', place: { x: 3210, y: 3210, plane: 0, label: 'Members furnace' }, bankTiles: 5, members: true },
  ],
  recipes: [{ id: 'test-bar', skill: 'smithing', level: 1, xp: 10, ticks: 4, facility: 'furnace', tools: [], inputs: [{ name: 'Test ore', qty: 1, stacks: false }], output: { name: 'Test bar', qty: 1 }, chance: 0.5 }],
  methods: { 'sm-test': ['test-bar'] },
};
const TEST = { id: 'sm-test', kind: 'method', skills: ['smithing'] } as unknown as TrainingMethod;

describe('a recipe must be feasible with the player’s current kit and budget', () => {
  const reg: ProcessingRegistry = {
    stations: [],
    recipes: [
      { id: 'future-fast', skill: 'smithing', level: 1, xp: 1000, ticks: 4, facility: null, tools: [], inputs: [{ name: 'Expensive input', qty: 1, stacks: false }], output: { name: 'Fast product', qty: 1 } },
      { id: 'future-owned', skill: 'smithing', level: 1, xp: 10, ticks: 4, facility: null, tools: [], inputs: [{ name: 'Owned input', qty: 1, stacks: false }], output: null },
    ], methods: { 'future-budget-method': ['future-fast', 'future-owned'] },
  };
  const m = { ...TEST, id: 'future-budget-method' };
  const state = (cash: number | null, stock: boolean) => buildPlayerState({
    mode: 'f2p', stats: null, progress: { ...emptyProgress(), levels: { smithing: 10 } }, questsDone: [], connected: true,
    gear: cash === null ? null : { equipment: [], inventory: [], coins: cash, bankCoins: 0 } as never,
    owned: { bankSeen: stock, items: new Map([
      ['expensive input', { name: 'Expensive input', carried: 0, noted: 0, bank: stock ? 0 : undefined }],
      ['owned input', { name: 'Owned input', carried: 0, noted: 0, bank: stock ? 28 : undefined }],
    ]) },
  });
  // The fast recipe earns (its product sells above its input) and the owned one breaks even, so plus-or-zero leaves the choice to kit and budget.
  const quotes = prices({ 'Expensive input': 100, 'Owned input': 1 }, { 'Fast product': 150 });

  it('picks a recipe that loses coins only when every other one loses too (plus-or-zero)', () => {
    const unsold = { ...reg, recipes: reg.recipes.map((r) => (r.id === 'future-fast' ? { ...r, output: null } : r)) };
    expect(processRate(m, 'smithing', state(2800, true), { prices: quotes }, unsold)?.basis).toBe('Owned input');
    expect(processRate(m, 'smithing', state(2800, true), { prices: quotes }, reg)?.basis).toBe('Fast product');
  });

  it('chooses owned inputs over a kit the known wallet cannot buy', () => {
    expect(processRate(m, 'smithing', state(0, true), { prices: quotes }, reg)?.basis).toBe('Owned input');
  });

  it('sizes a faster first batch to the known wallet without assuming future income', () => {
    expect(processRate(m, 'smithing', state(99, true), { prices: quotes }, reg)?.basis).toBe('Owned input');
    const small = processRate(m, 'smithing', state(100, true), { prices: quotes }, reg);
    expect(small?.basis).toBe('Fast product');
    expect(small?.batchActions).toBe(1);
    expect(small?.needs).toContainEqual({ type: 'item', name: 'Expensive input', count: 1 });
    expect(small?.warning).toContain('its profit buys');
    expect(processRate(m, 'smithing', state(2800, true), { prices: quotes }, reg)?.needs).toContainEqual({ type: 'item', name: 'Expensive input', count: 28 });
  });

  it('counts the larger batches that a profit buys within the first hour, and none without a profit', () => {
    // Magic 75 to 80 with 723 gp was timed at one bracelet a trip, 12 h, though it earns 4.6M gp on the way.
    const only = { ...reg, methods: { [m.id]: ['future-fast'] } }, unsold = { ...only, recipes: reg.recipes.map((r) => ({ ...r, output: null })) };
    const pace = (coins: number, registry: typeof only) => processRate(m, 'smithing', state(coins, true), { prices: quotes }, registry)!.xph[1];
    expect(pace(100, only) / pace(2800, only)).toBeGreaterThan(0.95);
    expect(pace(100, unsold) / pace(2800, unsold)).toBeLessThan(0.5);
  });

  it('prefers a confirmed owned batch to a faster recipe whose starting capital is unread', () => {
    expect(processRate(m, 'smithing', state(null, true), { prices: quotes }, reg)?.basis).toBe('Owned input');
  });

  it('can fund a first batch from observed bag coins while the bank balance remains unread', () => {
    const st = state(100, true);
    st.coins.bank = { known: false };
    const r = processRate(m, 'smithing', st, { prices: quotes }, reg);
    expect(r?.basis).toBe('Fast product');
    expect(r?.needs).toContainEqual({ type: 'item', name: 'Expensive input', count: 1 });
    expect(st.coins.bank.known).toBe(false);
  });

  it('prices the bank visits for the actual small batch and never changes observed stock or cash', () => {
    const st = state(100, true);
    const before = structuredClone(st);
    const small = processRate(m, 'smithing', st, { prices: quotes }, reg)!;
    const full = processRate(m, 'smithing', state(2800, true), { prices: quotes }, reg)!;
    expect(small.xph[1]).toBeLessThan(full.xph[1]);
    expect(st).toEqual(before);
  });

  it('allows declared mixtures for newly added identical recipes, without inventing mixed sale income', () => {
    const mixed = { ...m, name: 'Mixed future inputs', needs: [{ type: 'item' as const, name: 'Expensive input', count: 28, anyOf: ['Owned input'] }] };
    const same = { ...reg, recipes: reg.recipes.map(r => ({ ...r, xp: 10, output: null })) };
    const st = state(0, true);
    st.owned!.items.set('expensive input', { name: 'Expensive input', carried: 14, noted: 0, bank: 0 });
    st.owned!.items.set('owned input', { name: 'Owned input', carried: 14, noted: 0, bank: 0 });
    const r = processRate(mixed, 'smithing', st, { prices: quotes }, same)!;
    expect(r.needs).toContainEqual({ type: 'item', name: 'Expensive input', count: 28, anyOf: ['Owned input'] });
    expect(r.xpPerAction).toBe(10);
    expect(r.costPerHour).toBeNull();
    expect(r.lootPerHour).toBeUndefined();
    expect(r.warning).toBeUndefined();
  });

  it('does not turn a different-XP recipe into an interchangeable material', () => {
    const different = { ...m, needs: [{ type: 'item' as const, name: 'Expensive input', count: 28, anyOf: ['Owned input'] }] };
    const r = processRate(different, 'smithing', state(0, true), { prices: quotes }, reg)!;
    expect(r.needs).toContainEqual({ type: 'item', name: 'Owned input', count: 28 });
    expect(r.needs?.some(n => n.type === 'item' && n.anyOf?.includes('Expensive input'))).toBe(false);
    expect(r.xpPerAction).toBe(10);
  });

  it('keeps uncertain recipes available when no confirmed alternative exists', () => {
    expect(processRate(m, 'smithing', state(0, false), { prices: quotes }, reg)?.basis).toBe('Fast product');
    const only = { ...reg, methods: { [m.id]: ['future-fast'] } };
    expect(processRate(m, 'smithing', state(null, true), { prices: quotes }, only)?.basis).toBe('Fast product');
  });

  it('does not invent a kit price when a required purchase is unpriced', () => {
    const only = { ...reg, methods: { [m.id]: ['future-fast'] } };
    expect(processRate(m, 'smithing', state(0, true), { prices: prices({}, {}) }, only)?.costPerHour).toBeNull();
    expect(processRate(m, 'smithing', state(0, true), { prices: prices({}, {}) }, reg)?.basis).toBe('Owned input');
  });

  it('does not use forecast sale proceeds as starting capital', () => {
    const profitable = { ...reg, recipes: [{ ...reg.recipes[0], output: { name: 'Future product', qty: 1 } }, reg.recipes[1]] };
    expect(processRate(m, 'smithing', state(0, true), { prices: prices({ 'Expensive input': 100, 'Owned input': 1 }, { 'Future product': 10000 }) }, profitable)?.basis).toBe('Owned input');
  });

  it('prices required tools as well as inputs and counts banked tools before buying', () => {
    const tools = { ...reg, recipes: [{ ...reg.recipes[0], inputs: reg.recipes[1].inputs, tools: ['Future tool'] }, reg.recipes[1]] };
    const st = state(0, true);
    st.owned!.items.set('future tool', { name: 'Future tool', carried: 0, noted: 0, bank: 0 });
    const p = prices({ 'Owned input': 1, 'Future tool': 100 }, {});
    expect(processRate(m, 'smithing', st, { prices: p }, tools)?.xpPerAction).toBe(10);
    st.owned!.items.set('future tool', { name: 'Future tool', carried: 0, noted: 0, bank: 1 });
    expect(processRate(m, 'smithing', st, { prices: p }, tools)?.xpPerAction).toBe(1000);
  });

  it('uses owned oak logs before demanding willow purchases, and refreshes the recipe after earning cash', () => {
    const st = buildPlayerState({ mode: 'members', stats: null, progress: { ...emptyProgress(), levels: { fletching: 40 } }, questsDone: [], connected: true,
      gear: { equipment: [], inventory: [], coins: 0, bankCoins: 0 } as never,
      owned: { bankSeen: true, items: new Map([
        ['oak logs', { name: 'Oak logs', carried: 0, noted: 0, bank: 28 }],
        ['willow logs', { name: 'Willow logs', carried: 0, noted: 0, bank: 0 }],
        ['knife', { name: 'Knife', carried: 1, noted: 0, bank: 0 }],
      ]) } });
    const p = prices({ 'Oak logs': 50, 'Willow logs': 50 }, {});
    const r = processRate(method('fl-oak-willow'), 'fletching', st, { prices: p });
    expect(r?.basis).toBe('Oak longbow (u)');
    expect(r?.needs).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'item', name: 'Oak logs' })]));
    const count = r?.needs?.find(n => n.type === 'item' && n.name === 'Oak logs');
    expect(count?.type === 'item' && count.count! > 0 && count.count! <= 28).toBe(true);
    const selected = (s: typeof st) => personalize([method('fl-oak-willow')], 'fletching', s, p)[0];
    expect(selected(st).needs).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Oak logs' })]));
    expect(selected(st).batchActions).toBe(r?.batchActions);
    const richer = { ...st, coins: { ...st.coins, bag: { known: true as const, value: 10000, source: 'game' as const } } };
    expect(selected(richer).needs).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Willow logs' })]));
  });
});

describe('a new recipe or station inherits the rules (synthetic registry)', () => {
  it('uses the scene target declared by a new station, not a guess from its cooking facility', () => {
    const reg: ProcessingRegistry = { stations: [{ kind: 'fire', label: 'Future kitchen', objectNames: ['Cooking range'],
      place: { x: 3095, y: 3240, plane: 0, label: 'Future kitchen' }, bankTiles: 5, members: false }],
      recipes: [{ id: 'future-food', skill: 'cooking', level: 1, xp: 30, ticks: 4, facility: 'fire', tools: [],
        inputs: [{ name: 'Future raw food', qty: 1, stacks: false }], output: { name: 'Future food', qty: 1 } }],
      methods: { 'future-kitchen': ['future-food'] } };
    const m = { ...method('ck-meat'), id: 'future-kitchen', needs: [] };
    expect(processRate(m, 'cooking', stateOf({ cooking: 20 }), {}, reg)?.spot?.objectNames).toEqual(['Cooking range']);
  });
  it('a members station is offered only to members, and the nearer bank makes it faster', () => {
    const f2p = processRate(TEST, 'smithing', stateOf({ smithing: 10 }), {}, SYNTHETIC)!;
    const members = processRate(TEST, 'smithing', stateOf({ smithing: 10 }, 'members'), {}, SYNTHETIC)!;
    expect(f2p.spot?.label).toBe('Far furnace');
    expect(members.spot?.label).toBe('Members furnace');
    expect(members.xph[1]).toBeGreaterThan(f2p.xph[1]);
  });
  it('a flat success chance halves the XP of every action', () => {
    const sure = processRate(TEST, 'smithing', stateOf({ smithing: 10 }), {}, { ...SYNTHETIC, recipes: [{ ...SYNTHETIC.recipes[0], chance: undefined }] })!;
    const half = processRate(TEST, 'smithing', stateOf({ smithing: 10 }), {}, SYNTHETIC)!;
    expect(half.xph[1]).toBeCloseTo(sure.xph[1] / 2, 6);
  });
  it('a level below the recipe gives no rate', () => {
    expect(processRate(TEST, 'smithing', stateOf({ smithing: 10 }), {}, { ...SYNTHETIC, recipes: [{ ...SYNTHETIC.recipes[0], level: 20 }] })).toBeNull();
  });
});

describe('Firemaking: logs lit by a bank (2.80.3)', () => {
  // Free-to-play Firemaking training assumes 1,485 logs an hour burnt in lines; the wiki's lighting chance is certain from level 43.
  it.each([['fm-willow', 45, 90], ['fm-maple', 50, 135], ['fm-yew', 70, 202.5]] as const)('%s at %i: the wiki guide rate lies inside the range', (id, level, xp) => {
    const r = processRate(method(id), 'firemaking', stateOf({ firemaking: level }))!;
    expect(r.xph[0]).toBeLessThanOrEqual(xp * 1485);
    expect(r.xph[1] * 1.1).toBeGreaterThanOrEqual(xp * 1485);
    expect(r.basis).toMatch(/logs$/i);
  });
  it('a failed light costs time, not the log: low levels are slower, and the logs used stay one a success', () => {
    const at = (lv: number) => processRate(method('fm-normal'), 'firemaking', stateOf({ firemaking: lv }), { prices: prices({ Logs: 50 }, {}) })!;
    expect(at(1).xph[1]).toBeLessThan(at(43).xph[1] / 2);
    // Logs used an hour = XP an hour / 40 at every level: no log is lost to a failure.
    for (const lv of [1, 43]) {
      const r = at(lv);
      const logs = r.costPerHour! / 50;
      expect(logs * 40).toBeCloseTo(((r.xph[0] * 1.1 + r.xph[1]) / 2), -2);
    }
  });
});

describe('shared batch waits and consumed supplies', () => {
  it('wine waits once after thirteen mixes, rather than charging fermentation for every jug', () => {
    const r = processRate(method('ck-wine'), 'cooking', stateOf({ cooking: 68 }), { prices: prices({ Grapes: 10, 'Jug of water': 5 }, { 'Jug of wine': 1 }) })!;
    // 13 mixes × 2 ticks + one 20-tick shared timer + the existing 3-second bank visit.
    expect(r.xph[1]).toBeCloseTo((13 * 200 * 3600) / ((13 * 2 + 20) * 0.6 + 3));
    expect(r.xpPerAction).toBe(200);
    expect(r.costPerHour).toBeGreaterThan(0);
  });
  it('failed wine uses ingredients without granting XP; rate and action count use the same success chart', () => {
    const low = processRate(method('ck-wine'), 'cooking', stateOf({ cooking: 35 }))!;
    const high = processRate(method('ck-wine'), 'cooking', stateOf({ cooking: 68 }))!;
    expect(low.xpPerAction).toBeGreaterThan(0);
    expect(low.xpPerAction).toBeLessThan(200);
    expect(low.xph[1] / high.xph[1]).toBeCloseTo(low.xpPerAction! / 200);
    expect(low.costPerHour).toBeNull();
  });
  it('paid bone burying includes bank visits and supply costs, while collecting combat drops has no invented rate', () => {
    const bones = processRate(method('pr-banked-bones'), 'prayer', stateOf({ prayer: 1 }), { prices: prices({ Bones: 50 }, {}) })!;
    const big = processRate(method('pr-banked-big-bones'), 'prayer', stateOf({ prayer: 1 }), { prices: prices({ 'Big bones': 200 }, {}) })!;
    expect(bones.xph[1]).toBeCloseTo((28 * 4.5 * 3600) / (28 * 2 * 0.6 + 3));
    expect(big.xph[1] / bones.xph[1]).toBeCloseTo(15 / 4.5);
    expect(bones.costPerHour).toBeGreaterThan(0);
    expect(big.costPerHour).toBeGreaterThan(bones.costPerHour!);
    expect(method('pr-bury').xph).toBeNull();
    expect(method('pr-banked-big-bones').cost).toBe('cost');
    expect(method('pr-banked-big-bones').needs).toContainEqual({ type: 'item', name: 'Big bones', count: 28 });
  });
  it('Superheat uses spell timing and guaranteed iron output, respects Smithing, and uses a staff instead of runes when no runes are held', () => {
    const m = method('ma-superheat');
    const market = { prices: prices({ 'Iron ore': 10, 'Nature rune': 100, 'Fire rune': 5 }, { 'Iron bar': 200 }) };
    expect(processRate(m, 'magic', stateOf({ magic: 43, smithing: 14 }), market)).toBeNull();
    expect(processRate(m, 'magic', stateOf({ magic: 43 }), market)).toBeNull();
    const normal = processRate(m, 'magic', stateOf({ magic: 43, smithing: 15 }), market)!;
    const withStaff = buildPlayerState({ mode: 'f2p', stats: { magic: 43, smithing: 15 }, progress: emptyProgress(), questsDone: [], owned: null, connected: true,
      gear: { equipment: [{ id: 1387, name: 'Staff of fire', slot: 'weapon' }], inventory: [], coins: 0, bankCoins: 0 } });
    const staff = processRate(m, 'magic', withStaff, market)!;
    expect(normal.xpPerAction).toBe(53);
    expect(normal.xph[1]).toBeCloseTo((25 * 53 * 3600) / (25 * 3 * 0.6 + 3));
    expect(staff.xph).toEqual(normal.xph);
    // With no fire runes held, the plan buys the staff too instead of thousands of runes.
    expect(staff.costPerHour!).toBe(normal.costPerHour!);
    expect(normal.needs).toContainEqual({ type: 'item', name: 'Staff of fire', count: 1, equip: true });
    expect(staff.needs).toContainEqual({ type: 'item', name: 'Staff of fire', count: 1, equip: true });
    expect(staff.needs?.some((n) => n.type === 'item' && n.name === 'Fire rune')).toBe(false);
    expect(staff.consumables?.some(n => n.name === 'Fire rune')).toBe(false);
    expect(staff.consumables?.some(n => n.name === 'Staff of fire')).toBe(false);
  });

  it('a spell of two elements plans one staff, the one in hand, and buys the other rune', () => {
    const recipe = PROCESSING.recipes.find((r) => r.id === 'enchant-skills-necklace')!;
    const m = { ...method('ma-jewellery'), id: 'one-staff' };
    const registry: ProcessingRegistry = { ...PROCESSING, recipes: [recipe], methods: { 'one-staff': [recipe.id] } };
    const market = { prices: prices(Object.fromEntries(recipe.inputs.map((i) => [i.name, 10])), { [recipe.output!.name]: 1_000 }) };
    for (const [worn, bought] of [['Staff of water', 'Earth rune'], ['Staff of earth', 'Water rune']]) {
      const state = buildPlayerState({ mode: 'members', stats: { magic: 99 }, progress: emptyProgress(), questsDone: [], owned: null, connected: true,
        gear: { equipment: [{ id: 0, name: worn, slot: 'weapon' }], inventory: [], coins: 0, bankCoins: 0 } });
      const needs = processRate(m, 'magic', state, market, registry)!.needs!.flatMap((n) => (n.type === 'item' ? [n] : []));
      expect(needs.filter((n) => n.equip).map((n) => n.name)).toEqual([worn]);
      expect(needs.some((n) => n.name === bought)).toBe(true);
    }
  });
});

describe('Runecraft uses an inventory action and the altar journey', () => {
  it('Money cannot borrow a neighbouring altar for a station-specific recipe', () => {
    const air = PROCESSING.stations.find((s) => s.label === 'Air Altar')!;
    const wrong = { ...air, label: 'Other altar' };
    const reg = { ...PROCESSING, stations: [wrong] };
    const state = stateOf({ runecraft: 1 });
    expect(processPace('Air rune', air.place, state, reg)).toBeNull();
    expect(processPace('Air rune', air.place, state)?.station).toBe('Air Altar');
    const two = processPace('Air rune', air.place, stateOf({ runecraft: 11 }))!;
    expect(two.seconds.fast).toBeCloseTo(processPace('Air rune', air.place, state)!.seconds.fast / 2);
  });
  it('keeps each rune at its own altar and directs the player to the surface ruins first', () => {
    for (const [id, level, label] of [['rc-air', 1, 'Air Altar'], ['rc-earth', 9, 'Earth Altar'], ['rc-fire', 14, 'Fire Altar'], ['rc-body', 20, 'Body Altar']] as const) {
      const r = processRate(method(id), 'runecraft', stateOf({ runecraft: level }))!;
      expect(r.spot?.label).toBe(label);
      expect(r.spot?.waypoints?.[0].y).toBeLessThan(4000);
      expect(r.spot?.place.y).toBeGreaterThan(4000);
      expect(r.spot?.bank).toBeTruthy();
      expect(r.xph[0]).toBeGreaterThan(0);
      expect(r.xph[1]).toBeLessThan(20000);
      expect(r.needs).toContainEqual(expect.objectContaining({ type: 'item', count: 27, anyOf: ['Pure essence'] }));
    }
  });
  it('a verified whole-batch action takes one tick for all essence, not a tick per essence', () => {
    const recipe = PROCESSING.recipes.find((r) => r.id === 'rc-air')!;
    const reg = { stations: [], recipes: [{ ...recipe, facility: null, access: undefined, station: undefined }], methods: { 'rc-air': ['rc-air'] } };
    const r = processRate(method('rc-air'), 'runecraft', stateOf({ runecraft: 1 }), {}, reg)!;
    expect(r.xph[1]).toBeCloseTo((28 * 5 * 3600) / (0.6 + 3));
  });
  it('an owned tiara is required worn and frees a slot; owned pure essence is reused', () => {
    const s = buildPlayerState({ mode: 'f2p', stats: { runecraft: 1 }, progress: emptyProgress(), questsDone: [], connected: true,
      gear: { equipment: [], inventory: [], coins: 0, bankCoins: 0 },
      owned: { bankSeen: true, items: new Map([
        ['air tiara', { name: 'Air tiara', carried: 0, noted: 0, bank: 1 }],
        ['pure essence', { name: 'Pure essence', carried: 0, noted: 0, bank: 100 }],
      ]) } });
    const r = processRate(method('rc-air'), 'runecraft', s)!;
    expect(r.needs).toContainEqual({ type: 'item', name: 'Air tiara', count: 1, equip: true });
    expect(r.needs).toContainEqual({ type: 'item', name: 'Pure essence', count: 28, anyOf: ['Rune essence'] });
  });
  it('multiple runes increase sale yield, never the XP per essence', () => {
    const p = { prices: prices({ 'Rune essence': 1, 'Pure essence': 2 }, { 'Air rune': 5 }) };
    const one = processRate(method('rc-air'), 'runecraft', stateOf({ runecraft: 1 }), p)!;
    const two = processRate(method('rc-air'), 'runecraft', stateOf({ runecraft: 11 }), p)!;
    expect(two.xph).toEqual(one.xph);
    expect(two.xpPerAction).toBe(5);
    expect(two.lootPerHour).toBeCloseTo(one.lootPerHour! * 2);
  });

  it('food bought on the exchange is cooked on your own fire by its bank: a tinderbox and a log a trip, the lighting timed', () => {
    const kit = new Map([['tinderbox', { name: 'Tinderbox', carried: 1, bank: 0, noted: 0 }]]);
    const at40 = buildPlayerState({ mode: 'f2p', connected: true, stats: { cooking: 40, firemaking: 30 }, progress: emptyProgress(), questsDone: [], gear: { equipment: [], inventory: [], coins: 50_000, bankCoins: 0 }, owned: { bankSeen: true, items: kit } } as never);
    expect(processRate(method('ck-tuna'), 'cooking', stateOf({ cooking: 40, firemaking: 30 }))?.spot?.label, 'no tinderbox: the range nearest a bank').toBe('Al Kharid range');
    const r = processRate(method('ck-tuna'), 'cooking', at40)!;
    expect(r.spot?.label).toBe('Your own fire by the Grand Exchange bank');
    expect(r.needs?.map((n) => (n.type === 'item' ? n.name : ''))).toEqual(expect.arrayContaining(['Tinderbox', 'Logs']));
    const permanent: ProcessingRegistry = { ...PROCESSING, stations: PROCESSING.stations.filter((s) => !s.lit) };
    expect(processRate(method('ck-tuna'), 'cooking', at40, {}, permanent)?.spot?.label).toBe('Al Kharid range');
  });
});

describe('held materials', () => {
  // App prices with the planning margin (2026-11-21): rubies lose money when bought, but a player holding them should use them.
  const market = { prices: prices(
    { Sapphire: 191, Ruby: 828, 'Gold bar': 99, 'Sapphire necklace': 387, 'Sapphire amulet (u)': 360, 'Sapphire ring': 360, 'Ruby necklace': 1120, 'Ruby amulet (u)': 1110, 'Ruby ring': 1100, Emerald: 420, 'Emerald ring': 640, 'Emerald necklace': 660, 'Emerald amulet (u)': 700, Diamond: 1802, 'Diamond ring': 2050 },
    { Sapphire: 147, Ruby: 654, 'Gold bar': 76, 'Sapphire necklace': 304, 'Sapphire amulet (u)': 300, 'Sapphire ring': 290, 'Ruby necklace': 882, 'Ruby amulet (u)': 841, 'Ruby ring': 850, Emerald: 330, 'Emerald ring': 520, 'Emerald necklace': 530, 'Emerald amulet (u)': 560, Diamond: 1444, 'Diamond ring': 1700 }) };
  const holding = (items: Record<string, number>) => buildPlayerState({ mode: 'f2p', stats: null, progress: { ...emptyProgress(), levels: { crafting: 55 } }, gear: null, questsDone: [], connected: true,
    owned: { bankSeen: true, items: new Map(Object.entries(items).map(([name, n]) => [name.toLowerCase(), { name, carried: 0, noted: 0, bank: n }])) } } as never);
  it('a player holding rubies makes ruby jewellery instead of being sent to buy sapphires', () => {
    expect(processRate(method('cr-gold'), 'crafting', holding({ Ruby: 62, 'Gold bar': 62, 'Necklace mould': 1 }), market)?.basis).toMatch(/^Ruby/);
    expect(processRate(method('cr-gold'), 'crafting', holding({ 'Necklace mould': 1 }), market)?.basis).not.toMatch(/^Ruby/);
  });
});
