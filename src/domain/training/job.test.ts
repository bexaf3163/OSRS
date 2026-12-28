import { describe, expect, it } from 'vitest';
import { trainingMethodsJson } from '../../data';
import { buildPlayerState } from '../player/playerState';
import { ALL_SKILLS } from '../market/tradeRestriction';
import { jobVars, withJob } from './job';
import { trackedTraining } from './trackedTraining';
import { withTrainingMethod } from './methodStep';

const state = (read?: Record<string, number[]>) => buildPlayerState({ mode: 'members', connected: true, stats: Object.fromEntries(ALL_SKILLS.map(s => [s, 60])), progress: { levels: {} }, questsDone: [],
  owned: { bankSeen: true, complete: true, items: new Map() }, gear: { equipment: [], inventory: [], coins: 0, bankCoins: 0 }, position: { x: 3222, y: 3218, plane: 0 }, read });
const construction = (read?: Record<string, number[]>) => trackedTraining({ skill: 'construction', target: 70, mode: 'fast' } as never, state(read), 'members')!.step;

describe('work the game assigns', () => {
  it('leads to the customer once the contract named them', () => {
    const giver = construction(), names = jobVars(giver)![0].names!;
    expect(giver.inGame?.npcNames).toEqual(['Amy']);
    const at = construction({ [giver.id]: [names.indexOf('Barbara') + 1] });
    expect([at.inGame?.npcNames, at.mapLocation?.x]).toEqual([['Barbara'], 1750]);
    // Nothing heard yet (-1) or the contract finished (0): Amy again.
    for (const value of [-1, 0]) expect(construction({ [giver.id]: [value] }).inGame?.npcNames).toEqual(['Amy']);
  });

  it('leads to the house of the burglary, then back to Captain Khaled', () => {
    const base = construction(), step = withTrainingMethod({ ...base, followsMethod: 'thieving', inGame: { completionTrigger: { type: 'SKILL_LEVEL', levels: [{ skill: 'thieving', level: 70 }] } } }, 'th-artefacts');
    expect(jobVars(step)).toEqual([{ varbit: 4903 }]);
    expect([1, 7, 8].map(v => withJob(step, { [step.id]: [v] }).inGame?.worldPoint?.label)).toEqual(['Northern house', step.inGame?.worldPoint?.label, 'Captain Khaled']);
  });

  it('tells the moulds of the sword Kovac wants', () => {
    const step = withTrainingMethod({ ...construction(), followsMethod: 'smithing', inGame: { completionTrigger: { type: 'SKILL_LEVEL', levels: [{ skill: 'smithing', level: 70 }] } } }, 'sm-foundry-50');
    const at = withJob(step, { [step.id]: [5, 4] });
    expect(at.how).toContain('Broad and Heavy sword. Set Medusa Ricasso, Medusa Blade and Saw Tip');
    expect(at.inGame).toMatchObject({ worldPoint: step.inGame!.worldPoint, objectNames: step.inGame!.objectNames });
    expect(withJob(step, { [step.id]: [0, 0] })).toBe(step);
  });

  it('knows the job of every method that has one', () => {
    for (const m of trainingMethodsJson.methods as { id: string; job?: string }[]) if (m.job) expect(Object.keys(trainingMethodsJson.jobs), m.id).toContain(m.job);
  });
});
