import { describe, expect, it } from 'vitest';
import { createPlanner, type PlanFacts } from '../planning/session/session';
import { emptyProgress } from '../persistence/progress';
import { buildPlayerState } from '../player/playerState';
import { ALL_SKILLS } from '../market/tradeRestriction';
import { parseOwned } from '../items/checklist';
import { parseGear } from '../../services/bridgeEvents';
import { firstAction } from '../prep/prepEnvelope';
import { methodOf } from '../economy/funding/work';
import { graveAction, withGrave } from './grave';

const levels = Object.fromEntries(ALL_SKILLS.map(skill => [skill, 40]));
const KIT = ['Rune scimitar', 'Rune full helm', 'Rune platelegs', 'Rune kiteshield', 'Anti-dragon shield', 'Lobster'];
const died = { at: [2848, 9640, 0], since: 5_000, items: KIT.map((name, i) => ({ id: 2000 + i, name, count: 1, value: 9_000 })) };
const plan = (carried: string[], grave: unknown, dismissedAt = 0) => {
  const seen = withGrave(
    parseGear({ equipment: [], inventory: carried.map((name, i) => ({ id: 1000 + i, name, count: 1 })), coins: 0, bankCoins: 0, grave }),
    parseOwned({ bankSeen: true, complete: true, items: carried.map(name => ({ name, carried: 1, noted: 0, bank: 0 })) }), dismissedAt);
  const state = buildPlayerState({ mode: 'f2p', connected: true, player: 'P', stats: levels, progress: { levels: {} }, questsDone: [], owned: seen.owned, gear: seen.gear, position: { x: 3222, y: 3218, plane: 0 } });
  const facts: PlanFacts = {
    state, mode: 'f2p', progress: emptyProgress(), foodPicks: {}, stats: levels, xp: Object.fromEntries(ALL_SKILLS.map(skill => [skill, 37_224])),
    gear: seen.gear, foes: null, observed: undefined, questStates: null, questInstruction: null, activeStepId: null, questPoints: 0, totalLevel: 700,
    accountType: 'normal', board: null, mapping: null, trade: 'RESTRICTED', intent: { kind: 'auto' }, waits: {},
  };
  const planner = createPlanner(() => ({ fast: 1, typical: 1, slow: 1, source: 'Test' }));
  let last = planner(facts);
  for (let i = 0; last.again && i < 5; i++) last = planner(facts);
  return last.decision!;
};

describe('the grave after a death', () => {
  it('keeps the plan of the kit that lies in it and collects it first', () => {
    const before = plan(KIT, undefined), after = plan([], died);
    expect(after.objectiveId).toBe(before.objectiveId);
    expect(after.activeAction).toMatchObject({ id: 'grave:GATHER', kind: 'GATHER', destination: { x: 2848, y: 9640, plane: 0 } });
    // The card in the game leads there and outlines the grave.
    expect(firstAction(after.activeAction, 'S1-01', methodOf(after.activeAction.sourceIds))).toMatchObject({ place: { label: 'Your grave' }, clicks: { npcs: ['Grave'] }, why: after.activeAction.reasons[0] });
  });

  it('is over once the things are back, also in the middle of an earning trip', () => {
    const own = { ...plan(KIT, undefined).activeAction, earning: { seen: 0, to: 9_000 } };
    expect(graveAction(own, { ...died, at: undefined }, { x: 3222, y: 3218, plane: 0 }, 1, () => null).earning).toBeUndefined();
  });

  it('leads to the nearest door of Death once the grave is gone', () => {
    expect(plan([], { ...died, at: undefined }).activeAction).toMatchObject({ id: 'office:GATHER', destination: { x: 3238, y: 3194, label: "Death's Domain, Lumbridge" } });
  });

  it('leaves cheap things and those the player gave up', () => {
    const cheap = { ...died, items: [{ id: 1, name: 'Bread', count: 3, value: 30 }] };
    for (const decision of [plan([], cheap), plan([], died, 6_000)]) expect(decision.activeAction.id).not.toContain('grave');
    // Nothing on sale brings back a thing without a price.
    expect(plan([], { ...cheap, items: [{ id: 1, name: 'Ghostspeak amulet', count: 1, value: 0 }] }).activeAction.id).toBe('grave:GATHER');
  });
});
