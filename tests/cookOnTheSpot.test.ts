// Cook on the spot (2.80): a gathering method whose catches a processing recipe takes, at a station beside the spot, trains both skills at once
// (skillingRates.alongRate). The step with both goals takes it when it reaches both goals sooner (methodPick), and says so in one line.

import { stagesForPlugin, toInGameTarget } from '../src/domain/guide/inGameTarget';
import { describe, expect, it } from 'vitest';
import { alongRate, gatherRate } from '../src/domain/training/skillingRates';
import { pickTraining } from '../src/domain/training/methodPick';
import { withTrainingMethod } from '../src/domain/training/methodStep';
import { trainingMethods, type TrainingMethod } from '../src/domain/training/trainingRouter';
import { buildPlayerState } from '../src/domain/player/playerState';
import { emptyProgress } from '../src/domain/persistence/progress';
import { nameKey } from '../src/domain/items/itemKey';
import { market } from './funding/market';
import { retiredStep } from './fixtures/retiredSteps';

const fly = trainingMethods.find((m) => m.id === 'fi-fly') as TrainingMethod;
const stateOf = (fishing: number, cooking: number) => buildPlayerState({
  mode: 'f2p', stats: { fishing, cooking } as never, progress: emptyProgress(), gear: null, questsDone: [], connected: true,
  owned: { bankSeen: true, items: new Map([['Fly fishing rod', 1], ['Feather', 1000]].map(([n, q]) => [nameKey(n as string), { name: n as string, carried: q as number, noted: 0, bank: 0 }])) } as never,
});
const s602 = retiredStep('S6-01')!;
const pickFor = (fishing: number, cooking: number) => pickTraining(s602, stateOf(fishing, cooking), 'f2p', { prices: market() }).pick!;

describe('fishing and cooking the same catches at the fire beside the spot', () => {
  it('the Barbarian Village fly spot has the fire beside it: both skills train, fishing a little slower than fishing alone', () => {
    const along = alongRate(fly, 'fishing', 'cooking', stateOf(30, 20), { prices: market() })!;
    const alone = gatherRate(fly, 'fishing', stateOf(30, 20), { prices: market() })!;
    expect(along.station.label).toBe('Barbarian Village fire');
    expect(along.gather[1]).toBeLessThan(alone.xph[1]);
    expect(along.process[0]).toBeGreaterThan(0);
  });
  it('only what the cooking level allows is cooked: salmon from 25 (the wiki recipe), trout from 15', () => {
    expect(alongRate(fly, 'fishing', 'cooking', stateOf(35, 20), { prices: market() })!.products).toEqual(['Trout']);
    expect(alongRate(fly, 'fishing', 'cooking', stateOf(35, 30), { prices: market() })!.products).toEqual(['Salmon', 'Trout']);
    expect(alongRate(fly, 'fishing', 'cooking', stateOf(30, 10), { prices: market() })).toBeNull();
  });
  it('S6-01 (Fishing 50 and Cooking 50) takes it while it reaches both goals sooner, and the step says it in one line', () => {
    const pick = pickFor(30, 20);
    expect(typeof pick === 'string' ? null : pick.along?.station.label).toBe('Barbarian Village fire');
    const step = withTrainingMethod(s602, pick);
    expect(step.quickSteps?.at(-1)).toMatch(/^Train fishing to 35: Trout and salmon.* Cook the trout on the Barbarian Village fire beside the spot, then (drop|bank) them/);
    expect(step.inGame?.objectNames).toContain('Fire');
    // The game counts the XP of any method; before protocol 9 only of 7 skills.
    const target = toInGameTarget({ ...step, pacing: undefined, trains: { skill: 'hunter', level: 40, xph: 36_000 } })!;
    expect(target.pacing).toEqual({ skill: 'hunter', targetLevel: 40, targetExp: 37_224, actionName: 'XP', expPerAction: 1, secondsPerAction: 0.1 });
    expect([stagesForPlugin(target, 8).pacing, stagesForPlugin(target, 9).pacing?.skill]).toEqual([undefined, 'hunter']);
  });
  it('the game leads a full bag to the bank of the spot, or says to drop the catch', () => {
    const pick = pickFor(30, 45), full = (over: object) => toInGameTarget(withTrainingMethod(s602, typeof pick === 'string' ? pick : { ...pick, spot: { ...pick.spot!, ...over } }))!.bagFull;
    const bankAt = { x: 3093, y: 3243, plane: 0 };
    expect(full({ how: 'bank', bank: 'Draynor Bank', bankAt })).toEqual({ label: 'Draynor Bank', ...bankAt });
    expect(full({ how: 'drop', bank: undefined, bankAt: undefined })).toEqual({ label: 'drop the fish' });
    // The catch goes to the fire beside the spot first.
    expect(toInGameTarget(withTrainingMethod(s602, pickFor(30, 20)))!.bagFull).toBeUndefined();
  });
  it('not when cooking alone is faster later (wine from Cooking 35): Fishing 45 / Cooking 40 just fishes', () => {
    const pick = pickFor(45, 40);
    expect(typeof pick === 'string' ? undefined : pick.along).toBeUndefined();
  });
});
