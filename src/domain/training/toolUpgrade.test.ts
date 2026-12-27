import { describe, expect, it } from 'vitest';
import { adviseTraining } from './trainingRouter';
import { toolReplacedAt } from './stages';
import { buildPlayerState } from '../player/playerState';
import { emptyProgress } from '../persistence/progress';
import { fakePrices } from '../../../tests/funding/helpers';
import { prerequisiteTraining } from '../planning/training';
import { createTacticalResolver } from '../planning/tactical';
import type { PlanningSnapshot } from '../planning/contracts';
import { toInGameTarget } from '../guide/inGameTarget';
import { equipmentLine } from './trainingKit';
import { atExchange, toolUpgrade } from './toolUpgrade';

// Owner report 2026-11-10: at Woodcutting 31 the app did not advise the Adamant axe. A tool tier keeps serving the skill after the current
// method and after the F2P checkpoint until the next tier unlocks, and the trip to buy it is a walk to the exchange, not a fixed quarter hour.
// Grand Exchange prices of 2026-11-10 (prices.runescape.wiki), the cowhide baseline included.
const prices = fakePrices({ 'Bronze axe': { buy: 88 }, 'Iron axe': { buy: 125 }, 'Steel axe': { buy: 180 }, 'Black axe': { buy: 1064 }, 'Mithril axe': { buy: 200 },
  'Adamant axe': { buy: 517 }, 'Rune axe': { buy: 7390 }, 'Bronze pickaxe': { buy: 110 }, 'Iron pickaxe': { buy: 219 }, 'Steel pickaxe': { buy: 144 },
  'Black pickaxe': { buy: 2547 }, 'Mithril pickaxe': { buy: 453 }, 'Adamant pickaxe': { buy: 1508 }, 'Rune pickaxe': { buy: 19009 },
  Logs: { buy: 19, sell: 18 }, 'Oak logs': { buy: 29, sell: 28 }, 'Willow logs': { buy: 22, sell: 20 }, Cowhide: { buy: 120, sell: 107 } });
const TOOLS = ['Bronze axe', 'Iron axe', 'Steel axe', 'Black axe', 'Mithril axe', 'Adamant axe', 'Rune axe',
  'Bronze pickaxe', 'Iron pickaxe', 'Steel pickaxe', 'Black pickaxe', 'Mithril pickaxe', 'Adamant pickaxe', 'Rune pickaxe'];
// The owner's character from the report, at Draynor Village.
const character = (levels: Record<string, number>, tool: string) => {
  const stats = { attack: 40, strength: 44, defence: 44, hitpoints: 43, woodcutting: 31, firemaking: 30, mining: 18, ...levels };
  const owned = { bankSeen: true, items: new Map(TOOLS.map(n => [n.toLowerCase(), { name: n, carried: n === tool ? 1 : 0, bank: 0, noted: 0 }])) };
  const gear = { equipment: [], inventory: [{ id: 1, name: tool, count: 1 }], coins: 50_000, bankCoins: 0 };
  return { stats, gear, state: buildPlayerState({ mode: 'f2p', connected: true, player: 'Owner', stats, progress: emptyProgress(), questsDone: [], owned, gear, position: { x: 3087, y: 3235, plane: 0 } }) };
};
const advise = (skill: string, level: number, target: number, tool: string) =>
  adviseTraining({ skill, target, state: character({ [skill]: level }, tool).state, mode: 'f2p', prices });

describe('a better tool tier is weighed over its whole use', () => {
  it('a tier is replaced where the path plans the next one: the last F2P tier is never replaced on a free account', () => {
    expect([toolReplacedAt('Steel axe', 'f2p'), toolReplacedAt('Adamant axe', 'f2p'), toolReplacedAt('Rune axe', 'f2p'), toolReplacedAt('Rune axe', 'members'), toolReplacedAt('Dragon axe', 'members')]).toEqual([21, 41, null, 61, null]);
    expect(toolReplacedAt('Rune scimitar', 'f2p')).toBeNull();
  });

  it('Woodcutting 31 with a Steel axe: the Adamant axe is advised for the F2P checkpoint 36 too, and the saving stops at the Rune axe', () => {
    const at36 = advise('woodcutting', 31, 36, 'Steel axe'), at60 = advise('woodcutting', 31, 60, 'Steel axe');
    expect(at36.upgrade).toMatchObject({ tool: 'Adamant axe', price: 517 });
    // The same stretch (31 to the Rune axe at 41) whatever the goal: past 41 the Rune axe does the work, before 41 the checkpoint is not its end.
    expect(at60.upgrade?.hours).toBeCloseTo(at36.upgrade!.hours, 6);
    expect(at36.reason).toMatch(/an Adamant axe \(≈ 517 gp\) saves ≈ \d+ min, the trip to buy it included/);
  });

  it('offers the cheap older tier when the newest costs far more than it saves', () => {
    const { state } = character({ mining: 66 }, 'Bronze pickaxe');
    const market = fakePrices({ 'Rune pickaxe': { buy: 19_009 }, 'Dragon pickaxe': { buy: 641_548 }, Cowhide: { buy: 120, sell: 107 } });
    expect(adviseTraining({ skill: 'mining', target: 72, state: { ...state, mode: 'members' }, mode: 'members', prices: market }).upgrade).toMatchObject({ tool: 'Rune pickaxe' });
  });

  it('a small step up is not worth the walk: a Mithril axe at 31 keeps working', () => {
    expect(advise('woodcutting', 31, 36, 'Mithril axe').upgrade).toBeNull();
  });

  it('the Rune axe at 41 and better pickaxes use the same rule', () => {
    expect(advise('woodcutting', 41, 60, 'Adamant axe').upgrade).toMatchObject({ tool: 'Rune axe' });
    expect(advise('mining', 21, 45, 'Bronze pickaxe').upgrade).toMatchObject({ tool: 'Mithril pickaxe' });
    expect(advise('mining', 31, 45, 'Steel pickaxe').upgrade).toMatchObject({ tool: 'Adamant pickaxe' });
  });

  it('the advised tool is the planner\'s next action and the HUD\'s item, not only a line of text', () => {
    const { stats, gear, state } = character({}, 'Steel axe');
    const snapshot = { scope: { characterId: 'Owner', mode: 'f2p', gameSessionId: 's', snapshotRevision: 1 }, player: state, combat: { stats, gear },
      xp: {}, quests: {}, questPoints: { known: true, value: 20, source: 'game' }, manual: {} } as unknown as PlanningSnapshot;
    const candidate = prerequisiteTraining({ snapshot, goalId: 'Woodcutting', skill: 'woodcutting', target: 36, prices })!;
    const frame = createTacticalResolver({ snapshot, progress: emptyProgress(), prices, window: [], ironman: false, earn: () => null }).resolve(candidate.step!, 'Woodcutting');
    expect(frame.action).toMatchObject({ kind: 'BUY', title: 'Get Adamant axe' });
    expect(toInGameTarget(frame.step)?.checklist?.map(item => item.name)).toContain('Adamant axe');
    // With a walk model the purchase carries its walk to the shop and one visit there.
    const walk = () => ({ fast: 2, typical: 3, slow: 4, source: 'test walk' });
    const timed = createTacticalResolver({ snapshot, progress: emptyProgress(), prices, window: [], ironman: false, earn: () => null, walk }).resolve(candidate.step!, 'Woodcutting');
    expect(frame.action?.time).toBeNull();
    expect(timed.action?.time?.typical).toBeGreaterThan(3);
  });

  it('the Skills card states the engine\'s own equipment decision, never a fixed note', () => {
    const line = (level: number, tool: string) => {
      const { state } = character({ woodcutting: level }, tool);
      return equipmentLine(adviseTraining({ skill: 'woodcutting', target: 60, state, mode: 'f2p', prices }), state, prices);
    };
    expect(line(31, 'Steel axe')).toMatch(/^Buy an Adamant axe \(≈ 517 gp\): it saves about \d+ min, the trip to buy it included\.$/);
    expect(line(31, 'Mithril axe')).toBe('Keep your Mithril axe: an Adamant axe saves too little here to pay for the trip to buy it.');
    expect(line(31, 'Adamant axe')).toBe('Your Adamant axe is the best tier your level allows.');
    expect(line(31, 'Rope')).toMatch(/^Get an? \w+ axe: the rate counts on it\.$/);  });
});

it('a purchase costs no trip while the player stands at the exchange', () => {
  const at = (x: number, y: number) => atExchange({ position: { known: true, value: { x, y, plane: 0 } } } as never);
  expect([at(3165, 3487), at(3222, 3218), atExchange({ position: { known: false } } as never)]).toEqual([true, false, false]);
});

it('coins still to be earned weigh more than coins in the bank', () => {
  // 10,000 XP at 1,000 against 2,000 an hour saves 5 h, worth 300,000 gp at 1,000 a minute.
  const method = { xph: [1_000, 1_000], costPerHour: 0, skills: ['mining'], upgrades: [{ tool: 'Rune pickaxe', price: 200_000, xph: [2_000, 2_000], costPerHour: 0 }] } as never;
  expect(toolUpgrade(method, 10_000, 1_000, 0, 200_000)?.tool).toBe('Rune pickaxe');
  expect(toolUpgrade(method, 10_000, 1_000, 0, 0)).toBeNull();
});
