import { describe, expect, it } from 'vitest';
import type { PlanFacts } from './session';
import type { Minutes } from '../contracts';
import { emptyProgress } from '../../persistence/progress';
import { buildPlayerState } from '../../player/playerState';
import { ALL_SKILLS } from '../../market/tradeRestriction';
import { createPlanner } from './session';

const levels = Object.fromEntries(ALL_SKILLS.map(skill => [skill, skill === 'hitpoints' ? 10 : 1]));
const gear = { equipment: [], inventory: [], coins: 500, bankCoins: 0 };
const facts = (over: Partial<PlanFacts> = {}): PlanFacts => ({
  state: buildPlayerState({ mode: 'f2p', connected: true, player: 'P', stats: levels, progress: { levels: {} }, questsDone: [], owned: { bankSeen: true, complete: true, items: new Map() }, gear, position: { x: 3222, y: 3218, plane: 0 } }),
  mode: 'f2p', progress: emptyProgress(), foodPicks: {}, stats: levels, xp: Object.fromEntries(Object.entries(levels).map(([skill, level]) => [skill, level === 10 ? 1154 : 0])),
  gear, foes: null, observed: undefined, questStates: null, questInstruction: null, activeStepId: null, questPoints: 0, totalLevel: 32, accountType: 'normal',
  board: null, mapping: null, trade: 'RESTRICTED', intent: { kind: 'auto' }, waits: {}, ...over,
});
const minute: Minutes = { fast: 1, typical: 1, slow: 1, source: 'Test' };

describe('the planner between plans', () => {
  it('asks for unknown walking times first, then settles on a plan that can cross threads', () => {
    let known = false;
    const plan = createPlanner(() => (known ? minute : undefined)), first = facts();
    expect(plan(first).missed.length).toBeGreaterThan(0);
    known = true;
    const done = plan(first);
    expect(done.missed).toEqual([]);
    expect(structuredClone(done.decision)).toEqual(done.decision);
    expect(done.window[0]?.id).toBe(done.decision!.activeAction.stepId);
  });

  it('keeps the objective and asks for no second plan when only XP inside a level changes', () => {
    const plan = createPlanner(() => minute), first = facts();
    let last = plan(first);
    for (let i = 0; last.again && i < 5; i++) last = plan(first);
    const next = plan({ ...first, xp: { ...first.xp, attack: 40 } });
    expect(next.decision!.objectiveId).toBe(last.decision!.objectiveId);
    expect(next.again).toBe(false);
    expect(next.decision!.snapshotRevision).toBe(last.decision!.snapshotRevision + 1);
  });

  it('decides freely once the plugin has read where the started quests stopped', () => {
    const settled = (plan: ReturnType<typeof createPlanner>, input: PlanFacts) => {
      let last = plan(input);
      for (let i = 0; last.again && i < 5; i++) last = plan(input);
      return last.decision!.objectiveId;
    };
    const quest = { player: 'P', sessionId: 'login', revision: 1, states: { "Sheep Shearer": 'IN_PROGRESS' as const } };
    const blind = facts({ questStates: quest }), read = facts({ questStates: { ...quest, revision: 2, values: { 'S1-04': [13, 13] } } });
    const plan = createPlanner(() => minute), held = settled(plan, blind);
    expect(settled(createPlanner(() => minute), read)).not.toBe(held);
    expect(settled(plan, read)).not.toBe(held);
  });
});
