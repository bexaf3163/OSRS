import { stepById } from '../../data';
import { questCatalogue, questSkillTargets } from './catalogue';
import type { Progress } from '../../types';
import { isClosed } from '../quests/next-step';

/** The in-game skill tab, read row by row: the Members skill grid's order. */
export const SKILL_TAB_ORDER = ['attack', 'hitpoints', 'mining', 'strength', 'agility', 'smithing', 'defence', 'herblore', 'fishing',
  'ranged', 'thieving', 'cooking', 'prayer', 'crafting', 'firemaking', 'magic', 'fletching', 'woodcutting', 'runecraft', 'slayer',
  'farming', 'construction', 'hunter'];

/** The highest level each skill needs for a quest the route has not finished: the guide's minima and its steps' own requirements. */
export function questLevelNeeds(progress: Progress, members: boolean): ReadonlyMap<string, number> {
  return new Map([...questSkillNeeds(progress, members)].map(([skill, need]) => [skill, need.level]));
}

/** The same highest need with the first open quest, in catalogue order, that asks for it: the reason a Members skill checkpoint names. */
export function questSkillNeeds(progress: Progress, members: boolean): ReadonlyMap<string, { level: number; quest: string }> {
  const out = new Map<string, { level: number; quest: string }>();
  for (const { quest, targets } of openQuestTargets(progress, members)) {
    for (const [skill, level] of Object.entries(targets)) if (level > (out.get(skill)?.level ?? 0)) out.set(skill, { level, quest });
  }
  return out;
}

/** Every open quest that needs this skill, highest level first, with its first step: the Members skill page's quest list. */
export function questsNeedingSkill(progress: Progress, members: boolean, skill: string): { quest: string; step: string; level: number }[] {
  return openQuestTargets(progress, members).flatMap(({ quest, step, targets }) => (targets[skill] ? [{ quest, step, level: targets[skill] }] : []))
    .sort((a, b) => b.level - a.level);
}

function openQuestTargets(progress: Progress, members: boolean): { quest: string; step: string; targets: Readonly<Record<string, number>> }[] {
  return questCatalogue.filter((q) => !(q.members && !members) && !q.stepIds.every((id) => isClosed(progress, id)))
    .map((q) => ({ quest: q.id, step: q.stepIds[0], targets: questSkillTargets(q, q.stepIds.flatMap((id) => stepById.get(id) ?? [])) }));
}

/** The Members tile's status line, in the free-to-play tile's marks. */
export function questNeedLabel(need: number | undefined, level: number | undefined): string {
  if (!need) return '· No quest needs it';
  return level !== undefined && level >= need ? `✓ ${need} for quests` : `→ ${need} for quests`;
}
