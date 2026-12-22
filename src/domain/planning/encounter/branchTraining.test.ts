import { expect, it } from 'vitest';
import { branchXp, leftToPrepare } from './branchTraining';
import { xpForLevel } from '../../player/xp';

const minutes = (n: number) => ({ fast: n, typical: n, slow: n, source: 'test' });
const xpOf = () => xpForLevel(60);

it('Slayer training of an earlier quest shortens the melee training of a later fight (Monkey Madness II, Secrets of the North)', () => {
  const fight = [{ skill: 'defence', level: 70 }], train = () => minutes(600);
  const left = (trained: { skill: string; level: number }[]) => leftToPrepare(minutes(700), fight, train, xpOf, branchXp(trained, xpOf))!.typical;
  expect(left([])).toBe(700);
  expect(left([{ skill: 'mining', level: 80 }])).toBe(700);
  // A small gain covers part of it, and enough Slayer all 600 minutes of training, but never the other 100.
  expect(left([{ skill: 'slayer', level: 62 }])).toBeGreaterThan(100);
  expect(left([{ skill: 'slayer', level: 62 }])).toBeLessThan(700);
  expect(left([{ skill: 'slayer', level: 75 }])).toBe(100);
  expect(left([{ skill: 'defence', level: 70 }])).toBe(100);
});
