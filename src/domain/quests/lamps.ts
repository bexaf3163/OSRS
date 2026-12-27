// XP a quest lets the player assign (lamps, tomes, Daero's training): it goes where it saves the most training for the quests after it.
import { questFactsJson, questLampsJson } from '../../data';
import { SKILL_NAMES } from '../../data/skillNames';
import { xpForLevel } from '../player/xp';
import type { Step } from '../../types';

interface RawLamp { xp?: number; perLevel?: number; count?: number; skills?: string | string[]; min?: number; options?: Record<string, number>[] }
const PACE: Readonly<Record<string, number>> = questLampsJson.pace.xph;
const GROUPS: Readonly<Record<string, readonly string[]>> = { ...questLampsJson.groups, any: SKILL_NAMES };
const QUESTS = questLampsJson.quests as Record<string, RawLamp[]>;
const skillsOf = (l: RawLamp): readonly string[] => typeof l.skills === 'string' ? GROUPS[l.skills] : l.skills ?? [];
const LAMPS = new Map(Object.entries(QUESTS).map(([quest, lamps]) => [quest, lamps.flatMap((l) =>
  Array.from({ length: l.count ?? 1 }, () => ({ min: l.min ?? 1, options: l.options ?? skillsOf(l).map((skill): Record<string, number> => ({ [skill]: l.xp! })) })))]));

export interface LampView {
  level: (skill: string) => number;
  xp: (skill: string) => number;
  /** The levels the quests after this one need. */
  goals: Readonly<Record<string, number>>;
}

/** The XP by skill a quest's lamps should give; a plain lamp no later quest needs stays open. */
export const lampXp = (quest: string, view: LampView): Record<string, number> => bestXp(LAMPS.get(quest) ?? [], view);

function bestXp(lamps: readonly { min: number; options: Record<string, number>[] }[], view: LampView): Record<string, number> {
  const given: Record<string, number> = {};
  for (const lamp of lamps) {
    let best: Record<string, number> | null = null, most = -1;
    for (const option of lamp.options) {
      if (Object.keys(option).some((skill) => view.level(skill) < lamp.min)) continue;
      let hours = 0;
      for (const [skill, xp] of Object.entries(option)) {
        const left = xpForLevel(view.goals[skill] ?? 1) - view.xp(skill) - (given[skill] ?? 0);
        if (left > 0) hours += Math.min(xp, left) / PACE[skill];
      }
      if (hours > most) { best = option; most = hours; }
    }
    if (!best || most <= 0 && Object.keys(best).length === 1) continue;
    for (const [skill, xp] of Object.entries(best)) given[skill] = (given[skill] ?? 0) + xp;
  }
  return given;
}

const named = (skill: string) => skill[0].toUpperCase() + skill.slice(1);
const listed = (names: readonly string[], word: string) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${word} ${names[names.length - 1]}`;
const GROUP_TEXT: Readonly<Record<string, string>> = { any: 'any skill', combat: 'any combat skill except Prayer', 'combat or Prayer': 'any combat skill or Prayer' };

const ITEMS: Readonly<Record<string, string | RawLamp>> = questLampsJson.items;

/** How to use an XP item: "rub it for 1,000 Strength XP", and whether a quest ahead chose the skill; null for any other item. */
export function lampAdvice(id: number | undefined, name: string, view: LampView): { text: string; needed: boolean } | null {
  const item = ITEMS[id ?? ''];
  if (!item) return null;
  const lamp = typeof item === 'string' ? QUESTS[item][0] : item, skills = skillsOf(lamp);
  const xpOf = (skill: string) => lamp.xp ?? lamp.perLevel! * view.level(skill);
  const [best] = skills.length === 1 ? skills : Object.keys(bestXp([{ min: lamp.min ?? 1, options: skills.map((skill) => ({ [skill]: xpOf(skill) })) }], view));
  const from = lamp.min ? ` from level ${lamp.min}` : '';
  return {
    text: `${/tome|book/i.test(name) ? 'read' : 'rub'} it for ${best ? `${xpOf(best).toLocaleString('en-US')} ${named(best)} XP`
      : `${lamp.xp ? `${lamp.xp.toLocaleString('en-US')} ` : ''}XP in ${typeof lamp.skills === 'string' ? GROUP_TEXT[lamp.skills] : listed(skills.map(named), 'or')}${from}`}`,
    needed: !!best && skills.length > 1,
  };
}

/** False where the reward is fixed (The Path of Glouphrie). */
export const hasLampChoice = (quest: string): boolean => !!LAMPS.get(quest)?.some((lamp) => lamp.options.length > 1);

/** What a quest lets the player assign: "2 lamps of 10,000 XP for any skill from level 30". */
export function lampText(quest: string): string | null {
  const lamps = (questLampsJson.quests as Record<string, RawLamp[]>)[quest];
  return lamps ? lamps.map(({ xp, count = 1, skills, min, options }) => options
    ? options.map((option) => `${listed(Object.entries(option).map(([skill, amount]) => `${amount.toLocaleString('en-US')} ${named(skill)}`), 'and')} XP`).join(', or ')
    : `${count > 1 ? `${count} lamps` : 'a lamp'} of ${xp!.toLocaleString('en-US')} XP for ${typeof skills === 'string' ? GROUP_TEXT[skills] : listed(skills!.map(named), 'or')}${min ? ` from level ${min}` : ''}`).join(', ') : null;
}

/** Where the plan puts them: "Slayer", or the amounts when it splits them. */
export function lampUseText(uses: Readonly<Record<string, number>>): string {
  const parts = Object.entries(uses);
  return parts.length === 1 ? named(parts[0][0]) : listed(parts.map(([skill, xp]) => `${xp.toLocaleString('en-US')} XP in ${named(skill)}`), 'and');
}

const QUEST_OF = new Map(questFactsJson.items.map((q) => [q.stepIds[q.stepIds.length - 1], q.id]));
/** The quest whose reward a step hands out: its last one. */
export const rewardQuest = (stepId: string): string | undefined => QUEST_OF.get(stepId);

const hinted = new WeakMap<Step, { use: string; step: Step }>();
/** The last line of a quest also says, in the game too, where its lamps go. */
export function withLampUse(step: Step, lamps: Readonly<Record<string, Readonly<Record<string, number>>>> | undefined): Step {
  const quest = rewardQuest(step.id) ?? '', uses = lamps?.[quest], stages = step.questStages?.stages;
  if (!uses || !stages?.length || !hasLampChoice(quest)) return step;
  const use = lampUseText(uses), kept = hinted.get(step);
  if (kept?.use === use) return kept.step;
  const last = stages.reduce((a, b) => b.at > a.at ? b : a), line = last.do[last.do.length - 1];
  const [text, ...dialogue] = line.t.split(' Dialogue:'), short = `${line.s ?? line.t} XP: ${use}`;
  const told = { ...line, t: [`${text} Then take the XP reward in ${use.replace(/ XP in /g, ' ')}.`, ...dialogue].join(' Dialogue:'), ...(short.length <= 70 ? { s: short } : {}) };
  const out = { ...step, questStages: { ...step.questStages!, stages: stages.map((stage) => stage === last ? { ...stage, do: [...stage.do.slice(0, -1), told] } : stage) } };
  hinted.set(step, { use, step: out });
  return out;
}
