// The fight training a planning branch no longer needs, because the quests it finishes first trained those skills already.
import type { Minutes } from '../contracts';
import { sideXp, xpForLevel } from '../../player/xp';

type Target = { skill: string; level: number };

/** The XP a branch ends with in each skill its quests trained: their targets, and the XP that training gives other skills (Slayer's melee). */
export function branchXp(trained: readonly Target[], xpOf: (skill: string) => number): Record<string, number> {
  const floor: Record<string, number> = {}, side: Record<string, number> = {};
  for (const { skill, level } of trained) floor[skill] = Math.max(floor[skill] ?? 0, xpForLevel(level));
  for (const [skill, xp] of Object.entries(floor)) for (const [other, gained] of Object.entries(sideXp(skill, xp - xpOf(skill)))) side[other] = (side[other] ?? 0) + gained;
  return Object.fromEntries([...new Set([...Object.keys(floor), ...Object.keys(side)])].map((skill) => [skill, Math.max(floor[skill] ?? 0, xpOf(skill) + (side[skill] ?? 0))]));
}

/** The preparation less the training a branch has done. shortcut: by share of XP; a new forecast per branch doubled the decision time of part 2. */
export function leftToPrepare(minutes: Minutes | null, targets: readonly Target[], train: (skill: string, level: number) => Minutes | null,
  xpOf: (skill: string) => number, branch: Readonly<Record<string, number>>): Minutes | null {
  return targets.reduce<Minutes | null>((left, { skill, level }) => {
    const start = xpOf(skill), need = xpForLevel(level) - start, share = Math.min(1, ((branch[skill] ?? start) - start) / need);
    const all = left && need > 0 && share > 0 ? train(skill, level) : null;
    if (!left || !all) return left;
    const fast = Math.max(0, left.fast - all.fast * share), typical = Math.max(fast, left.typical - all.typical * share);
    return { ...left, fast, typical, slow: Math.max(typical, left.slow - all.slow * share) };
  }, minutes);
}
