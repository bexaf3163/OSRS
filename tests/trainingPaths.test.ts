import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { adviseTraining, preparationNeeds, trainingMethods, type PathLeg } from '../src/domain/training/trainingRouter';
import { supplyPrice } from '../src/domain/market/itemPrice';
import { planSources } from '../src/domain/prep/sourceRouter';
import { coinsPerMinute, coinTimeShare, ZERO_SHARE } from '../src/domain/market/lootValue';
import { buildPlayerState } from '../src/domain/player/playerState';
import { emptyProgress } from '../src/domain/persistence/progress';
import { fakePrices } from './funding/helpers';
import { nameKey } from '../src/domain/items/itemKey';
import { questCatalogue } from '../src/domain/planning/catalogue';
import { SKILL_NAMES } from '../src/domain/training/skillTrack';
import { methodPoint } from '../src/domain/training/methodStep';
import { levelForXp, xpForLevel } from '../src/domain/player/xp';

const table = JSON.parse(readFileSync('tests/fixtures/gePrices.json', 'utf8')).prices;
const prices = fakePrices(table);
const net = (m: PathLeg['method']) => m.marketNetPerHour
  ?? (m.costPerHour === null || (m.costPerHour === undefined && m.cost === 'cost') ? null : (m.lootPerHour ?? 0) - (m.costPerHour ?? 0));
// The plus-or-zero rule (owner, 2026-11-23): a loss under ZERO_SHARE of the coin rate is break-even.
const losing = (m: PathLeg['method'], mode: 'f2p' | 'members') => { const n = net(m); return n !== null && coinTimeShare(n, coinsPerMinute(prices, mode)) < -ZERO_SHARE; };
// A slower next leg is a planning error unless the faster one began to lose coins there and the plus-or-zero rule left it.
const slowerLegs = (legs: readonly PathLeg[]) => legs.slice(1).flatMap((leg, i) => {
  const paid = ({ xph, sideShare = 0 }: PathLeg['method']) => xph?.map((x) => x * (1 + sideShare)), before = paid(legs[i].method), now = paid(leg.method);
  return before && now && (now[0] + now[1]) < 0.7 * (before[0] + before[1]) && !leg.leftLoss
    ? [`${legs[i].fromLevel}-${legs[i].toLevel} ${legs[i].method.id} ${before} -> ${leg.fromLevel}-${leg.toLevel} ${leg.method.id} ${now}`] : [];
});
// A leg below its method's level, or a Members method in a free-to-play plan, is a plan the player cannot follow.
const unusableLegs = (legs: readonly PathLeg[], mode: string) => legs
  .filter((l) => l.fromLevel < l.method.from || (mode === 'f2p' && l.method.members)).map((l) => `${l.fromLevel}-${l.toLevel} ${l.method.id}`);
const SKILLS = ['attack', 'strength', 'defence', 'ranged', 'magic', 'prayer', 'cooking', 'woodcutting', 'fishing', 'firemaking', 'crafting', 'smithing', 'mining', 'runecraft'];

// A plan whose next leg is much slower than the one before is a planning error (a mixed wiki and model rate, an unmodelled tool,
// a cheap recipe beating a better one): levels only make the same method faster.
describe('F2P training plans from 1 to 99 never slow down from one leg to the next', () => {
  it.each(SKILLS)('%s', (skill) => {
    const stats = { attack: 40, strength: 40, defence: 40, hitpoints: 40, ranged: 40, magic: 40, prayer: 40, [skill]: 1 };
    const state = buildPlayerState({ mode: 'f2p', connected: true, player: 'P', stats, progress: emptyProgress(), questsDone: null,
      owned: { bankSeen: true, items: new Map() }, gear: { equipment: [], inventory: [], coins: 0, bankCoins: 5_000_000 } } as never);
    const advice = adviseTraining({ skill, target: 99, state, mode: 'f2p', prices } as never);
    expect(advice.time).not.toBeNull();
    expect(slowerLegs(advice.path)).toEqual([]);
    expect(unusableLegs(advice.path, 'f2p')).toEqual([]);
  });
});

// The owner's F2P rule (2026-11-23): a leg loses coins only where no free or earning method is open at its level (Prayer buys its bones).
describe('F2P training plans never lose coins while a free or earning method is open', () => {
  const f2pState = (skill: string, level: number) => buildPlayerState({ mode: 'f2p', connected: true, player: 'P', progress: emptyProgress(), questsDone: null,
    stats: { attack: 40, strength: 40, defence: 40, hitpoints: 40, ranged: 40, magic: 40, prayer: 40, [skill]: level },
    owned: { bankSeen: true, items: new Map() }, gear: { equipment: [], inventory: [], coins: 0, bankCoins: 5_000_000 } } as never);
  it.each(SKILLS)('%s', (skill) => {
    const advise = (level: number) => adviseTraining({ skill, target: 99, state: f2pState(skill, level), mode: 'f2p', prices } as never);
    const lossLegs = advise(1).path.filter((l) => losing(l.method, 'f2p'));
    const avoidable = lossLegs.filter((l) => !losing(advise(l.fromLevel).best!.method, 'f2p')).map((l) => `${l.fromLevel}-${l.toLevel} ${l.method.id}`);
    expect(avoidable).toEqual([]);
  });
});

describe('Members training plans from 1 to 99 never slow down from one leg to the next', () => {
  const MEMBERS = (SKILL_NAMES as readonly string[]).filter((s) => s !== 'hitpoints');
  it.each(MEMBERS)('%s', (skill) => {
    // Druidic Ritual, done here, already brings Herblore to 3.
    const stats = Object.fromEntries((SKILL_NAMES as readonly string[]).map((s) => [s, s === skill ? (skill === 'herblore' ? 3 : 1) : 50]));
    const state = buildPlayerState({ mode: 'members', connected: true, player: 'P', stats, progress: emptyProgress(), questsDone: questCatalogue.map((q) => q.id),
      owned: { bankSeen: true, items: new Map() }, gear: { equipment: [], inventory: [], coins: 0, bankCoins: 50_000_000 } } as never);
    const advice = adviseTraining({ skill, target: 99, state, mode: 'members', prices } as never);
    expect(advice.time).not.toBeNull();
    expect(slowerLegs(advice.path)).toEqual([]);
    expect(unusableLegs(advice.path, 'members')).toEqual([]);
  });
});

// With few coins the first batch is cut to the wallet: Crafting, Smithing and Herblore plans lost coins while an earning method was open.
describe('a small wallet does not make a plan lose coins while an earning method is open', () => {
  const stock = new Map(Object.keys(table).map((name) => [nameKey(name), { name, carried: 0, noted: 0, bank: 0 }]));
  const cases = (['f2p', 'members'] as const).flatMap((mode) => (mode === 'f2p' ? SKILLS : (SKILL_NAMES as readonly string[]).filter((s) => s !== 'hitpoints')).map((skill) => [mode, skill] as const));
  it.each(cases)('%s %s', (mode, skill) => {
    const lost: string[] = [];
    for (const level of [10, 20, 30, 40, 50, 60, 70, 80, 90]) for (const coins of [500, 2000, 10_000]) {
      const state = buildPlayerState({ mode, connected: true, player: 'P', progress: emptyProgress(), questsDone: questCatalogue.filter((q) => mode === 'members' || !q.members).map((q) => q.id),
        stats: Object.fromEntries((SKILL_NAMES as readonly string[]).map((s) => [s, level])), owned: { bankSeen: true, items: stock }, gear: { equipment: [], inventory: [], coins, bankCoins: 0 } } as never);
      const { best, others } = adviseTraining({ skill, target: Math.min(99, level + 9), state, mode, prices } as never);
      const earner = others.find((v) => v.status !== 'LOCKED' && v.method.xph && !v.method.coinsUnknown && (net(v.method) ?? -1) >= 0);
      if (best && earner && !best.method.paid && losing(best.method, mode)) lost.push(`${level} with ${coins} gp: ${best.method.name}, not ${earner.method.name}`);
    }
    expect(lost).toEqual([]);
  });
});

// The player's goal (owner, 2026-11-23) changes only the method choice: Fastest XP the fastest, Most coins the best earner, both plus or zero.
describe('the training goal picks the fastest or the best-earning method, never a losing one', () => {
  const base = { ...trainingMethods.find((m) => m.id === 'wc-tree')!, skills: ['crafting'], from: 1, to: 99, needs: [], objectNames: undefined, place: undefined };
  // A small break-even cost, a slower earner, and the fastest of all that loses far more than the break-even share.
  const methods = [
    { ...base, id: 'goal-fast', xph: [20000, 20000] as [number, number], cost: 'cost' as const, costPerHour: 500, lootPerHour: 0 },
    { ...base, id: 'goal-rich', xph: [10000, 10000] as [number, number], cost: 'profit' as const, costPerHour: 0, lootPerHour: 50000 },
    { ...base, id: 'goal-loss', xph: [40000, 40000] as [number, number], cost: 'cost' as const, costPerHour: 30000, lootPerHour: 0 },
    // The richest, but under a third of the fastest method that does not lose coins: Most coins still trains (owner, 2026-11-24).
    { ...base, id: 'goal-crawl', xph: [3000, 3000] as [number, number], cost: 'profit' as const, costPerHour: 0, lootPerHour: 200000 },
  ];
  const pick = (goal: 'xp' | 'coins') => adviseTraining({ skill: 'crafting', target: 50, mode: 'f2p', prices, methods, state: buildPlayerState({ mode: 'f2p', connected: true, player: 'P',
    stats: { crafting: 1 }, progress: { ...emptyProgress(), trainingGoals: { crafting: goal } }, questsDone: null,
    owned: { bankSeen: true, items: new Map() }, gear: { equipment: [], inventory: [], coins: 0, bankCoins: 5_000_000 } } as never) } as never).best!.method;
  it.each([['xp', 'goal-fast'], ['coins', 'goal-rich']] as const)('%s', (goal, id) => {
    expect(pick(goal).id).toBe(id);
    expect(losing(pick(goal), 'f2p')).toBe(false);
  });
});

// The plus-or-zero rule also picks the arrows: a method whose kit arrows would lose coins fires the strongest cheaper ones that do not.
describe('a Ranged method fires cheaper arrows when the kit arrows would lose coins', () => {
  // The Gemstone Crab never dies, so its rate has its own path: with Amethyst arrows it cost 54,400 gp an hour and was ruled out.
  // Brutus drops enough to pay for them.
  it.each([['ra-gc', '', true], ['ra-brutus', 'Children of the Sun', false]])('Members Ranged 50 on %s', (id, open, cheaper) => {
    const stats = Object.fromEntries((SKILL_NAMES as readonly string[]).map((s) => [s, 50]));
    const state = buildPlayerState({ mode: 'members', connected: true, player: 'P', stats, progress: emptyProgress(), questsDone: questCatalogue.map((q) => q.id).filter((q) => q !== open),
      owned: { bankSeen: true, items: new Map() }, gear: { equipment: [], inventory: [], coins: 0, bankCoins: 50_000_000 } } as never);
    const best = adviseTraining({ skill: 'ranged', target: 55, state, mode: 'members', prices } as never).best!.method;
    expect(best.id).toBe(id);
    expect(best.ammo !== undefined).toBe(cheaper);
    expect(losing(best, 'members')).toBe(false);
  });
});

// A melee plan wears what the Gear page would buy with the coins at hand, as a Ranged plan buys its bows: never unarmed to 99.
describe('F2P melee plans buy the weapon the gear advisor recommends', () => {
  it.each(['attack', 'strength', 'defence'])('%s', (skill) => {
    const state = buildPlayerState({ mode: 'f2p', connected: true, player: 'P', progress: emptyProgress(), questsDone: null,
      stats: { attack: 40, strength: 40, defence: 40, hitpoints: 40, [skill]: 1 },
      owned: { bankSeen: true, items: new Map() }, gear: { equipment: [], inventory: [], coins: 0, bankCoins: 5_000_000 } } as never);
    const advice = adviseTraining({ skill, target: 99, state, mode: 'f2p', prices } as never);
    expect(advice.path.filter((l) => l.method.rateBasis === 'unarmed').map((l) => `${l.fromLevel}-${l.toLevel}`)).toEqual([]);
  });
});

// The audit sweep (owner, 2026-11-24): from any start level, on a fresh or a trained account, in both modes, the plan
// reaches 99 through methods the player can use, each with a place the route can send them to, a time and no avoidable loss.
describe('every start level gets a whole plan the route can walk', () => {
  const profiles = [['f2p', 1, 0], ['f2p', 40, 5_000_000], ['members', 1, 0], ['members', 50, 50_000_000]] as const;
  const cases = profiles.flatMap(([mode, base, coins]) => (SKILL_NAMES as readonly string[])
    .filter((s) => trainingMethods.some((m) => m.kind === 'method' && m.skills.includes(s) && (mode === 'members' || !m.members)))
    .map((skill) => [mode, base, coins, skill] as const));
  it.each(cases)('%s, other skills %i, %i coins: %s', (mode, base, coins, skill) => {
    const stateAt = (level: number) => {
      // Melee and Ranged XP brings a third as much Hitpoints XP, so a fresh account at Ranged 60 is no longer at 10 Hitpoints.
      const hp = Math.max(10, base, ['attack', 'strength', 'defence', 'ranged'].includes(skill) ? levelForXp(xpForLevel(10) + xpForLevel(level) / 3) : 0);
      const stats = Object.fromEntries(SKILL_NAMES.map((s) => [s, s === skill ? level : s === 'hitpoints' ? hp : base]));
      const state = buildPlayerState({ mode, connected: true, player: 'P', stats, progress: emptyProgress(), questsDone: base > 1 ? questCatalogue.map((q) => q.id) : [],
        owned: { bankSeen: true, items: new Map() }, gear: { equipment: [], inventory: [], coins: 0, bankCoins: coins } } as never);
      return state;
    };
    const at = (level: number) => adviseTraining({ skill, target: 99, state: stateAt(level), mode, prices } as never);
    const bad: string[] = [];
    for (let level = 1; level < 99; level += 7) {
      const advice = at(level), legs = advice.path;
      if (!advice.best) { if (!/opens at level|^Finish .+ first/.test(advice.reason)) bad.push(`${level}: ${advice.reason}`); continue; }
      // The forecast keeps today's Hitpoints (forecasting them reshuffled the Members route and broke the speed budget, 2.179.0),
      // so a plan from 10 Hitpoints may reach a foe it cannot fight safely there: that leg, and only that, stays untimed.
      if (advice.time === null && !legs.some((l) => !l.method.xph && l.method.npcNames?.length)) bad.push(`${level}: untimed`);
      if (legs[0]?.method.id !== advice.best.method.id) bad.push(`${level}: Train ${advice.best.method.id}, plan ${legs[0]?.method.id}`);
      if (legs[0]?.fromLevel !== level || legs.at(-1)?.toLevel !== 99 || legs.some((l, i) => i > 0 && legs[i - 1].toLevel !== l.fromLevel)) bad.push(`${level}: gap`);
      bad.push(...slowerLegs(legs), ...unusableLegs(legs, mode));
      // Every item the first method needs can be bought, or taken for free somewhere the route knows.
      for (const n of preparationNeeds(advice, stateAt(level), prices)) if (n.type === 'item' && ![n.name, ...(n.anyOf ?? [])].some((x) => supplyPrice(x, prices, mode) !== null || planSources({ name: x, need: 1, shortage: true }, stateAt(level)).primary?.kind === 'free')) bad.push(`${level}: no source for ${n.name}`);
      for (const l of legs) {
        if (!l.method.spot && !methodPoint(l.method.id)) bad.push(`${l.fromLevel}-${l.toLevel} ${l.method.id}: no place`);
        if (losing(l.method, mode) && !losing(at(l.fromLevel).best!.method, mode)) bad.push(`${l.fromLevel}-${l.toLevel} ${l.method.id}: avoidable loss`);
      }
    }
    expect(bad).toEqual([]);
  });
});
