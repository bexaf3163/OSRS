import { describe, expect, it } from 'vitest';
import { emptyProgress } from '../domain/persistence/progress';
import type { Step } from '../types';
import { decisionStep, objectiveTitle, plannerOrder, type useDecision } from './decision';

describe('planner order titles', () => {
  it('names a training objective in words and keeps a quest name', () => {
    expect(objectiveTitle('training:ranged:40')).toBe('Train Ranged to 40');
    expect(objectiveTitle("Cook's Assistant")).toBe("Cook's Assistant");
  });
});

describe('a training action of a quest', () => {
  const training = { id: 'S0-15', stage: 0, type: 'skill', title: 'Mining to 10', requires: [], doneWhen: '', followsMethod: 'mining' } as Step;
  const decision = { objectiveId: "The Knight's Sword", candidates: [{ id: "The Knight's Sword" }], activeAction: { stepId: training.id, trainingStep: training } } as unknown as ReturnType<typeof useDecision>;

  it('carries its own step for the page and the game, and its row still opens the quest', () => {
    expect(decisionStep(decision, [])).toBe(training);
    expect(plannerOrder(decision, emptyProgress())[0]!.stepId).toBe('S2-07');
  });
});
