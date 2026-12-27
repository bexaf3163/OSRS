import { describe, expect, it } from 'vitest';
import { questFactsJson, questLampsJson } from '../../data';
import { allSteps } from '../../data';
import { lampAdvice, lampText, lampUseText, lampXp, withLampUse, type LampView } from './lamps';

const view = (levels: Record<string, number>, goals: Record<string, number>): LampView => ({ level: (s) => levels[s] ?? 1, xp: () => 0, goals });

describe('XP a quest lets the player assign', () => {
  it('goes to the needed skill that trains slowest, and on to the next once that need is met', () => {
    // Level 61 is 302,288 XP: Slayer takes six lamps of 15,000; at level 45 (61,512 XP) it takes four and Herblore the rest.
    expect(lampXp('Sins of the Father', view({ slayer: 60, herblore: 60, cooking: 60 }, { slayer: 61, herblore: 61, cooking: 61 }))).toEqual({ slayer: 90_000 });
    expect(lampXp('Sins of the Father', view({ slayer: 60, herblore: 60 }, { slayer: 45, herblore: 61 }))).toEqual({ slayer: 60_000, herblore: 30_000 });
  });

  it('respects the lamp level, stays open without a need, and always takes a fixed reward', () => {
    expect(lampXp('Sins of the Father', view({ slayer: 59, herblore: 60 }, { slayer: 75, herblore: 61 }))).toEqual({ herblore: 90_000 });
    expect(lampXp('X Marks the Spot', view({}, {}))).toEqual({});
    expect(lampXp('Rag and Bone Man III', view({}, {}))).toEqual({ prayer: 10_000, slayer: 10_000 });
    expect(lampXp('Monkey Madness I', view({}, { strength: 40 }))).toMatchObject({ strength: 35_000, attack: 20_000 });
  });

  it('tells how to use a lamp from the bag', () => {
    const text = (id: number, name: string, levels: Record<string, number>, goals: Record<string, number>) => lampAdvice(id, name, view(levels, goals))?.text;
    expect(text(34748, 'Antique lamp', {}, { strength: 40, mining: 40 })).toBe('rub it for 1,000 Strength XP');
    expect(text(34748, 'Antique lamp', {}, {})).toBe('rub it for 1,000 XP in any combat skill or Prayer');
    expect(text(22415, 'Tome of experience', { herblore: 20 }, { herblore: 50 })).toBe('read it for 2,500 XP in any skill from level 35');
    expect(text(2528, 'Lamp', { herblore: 20 }, { herblore: 50 })).toBe('rub it for 200 Herblore XP');
    expect(lampAdvice(28587, 'Magic lamp', view({}, {}))).toEqual({ text: 'rub it for 30,000 Strength XP', needed: false });
    expect(lampAdvice(1522, 'Oak logs', view({}, {}))).toBeNull();
    for (const item of Object.values(questLampsJson.items)) if (typeof item === 'string') expect(questLampsJson.quests).toHaveProperty([item]);
  });

  it('the last line of the quest says where the lamps go, before its dialogue', () => {
    const step = (id: string) => allSteps.find((s) => s.id === id)!, last = (id: string, uses: Record<string, Record<string, number>>) => withLampUse(step(id), uses).questStages!.stages.at(-1)!.do.at(-1)!;
    expect(last('S1-05', { 'X Marks the Spot': { attack: 300 } }).t).toMatch(/to finish the quest\. Then take the XP reward in Attack\.$/);
    expect(last('S1-14', { "Mudfoot's Big Adventure": { attack: 2_000 } }).t).toMatch(/Then take the XP reward in Attack\. Dialogue: "/);
    expect(withLampUse(step('S1-05'), {})).toBe(step('S1-05'));
  });

  it('names real quests and reads as a sentence', () => {
    const ids = new Set(questFactsJson.items.map((q) => q.id));
    expect(Object.keys(questLampsJson.quests).filter((id) => !ids.has(id))).toEqual([]);
    expect(lampText('Sins of the Father')).toBe('6 lamps of 15,000 XP for any skill from level 60');
    expect(lampText('Cook\'s Assistant')).toBeNull();
    expect(lampUseText({ slayer: 60_000, herblore: 30_000 })).toBe('60,000 XP in Slayer and 30,000 XP in Herblore');
  });
});
