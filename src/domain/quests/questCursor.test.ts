import { describe, expect, it } from 'vitest';
import { stepById } from '../../data';
import { allSteps } from '../../data';
import { nameKey } from '../items/itemKey';
import { countedText, cursorFromValues, parseQuestInstruction, questManualProof, questVars, stepAtQuestCursor, validatedQuestCursor } from './questCursor';
import { instructionSubStep } from './subStep';

describe('shared validated quest cursor', () => {
  it('says the words the game picked for this player', () => {
    // Demon Slayer's lines told the player to remember what Aris said; Shadow of the Storm needs the words in both orders.
    const line = (id: string, k: string, ...values: number[]) => {
      const step = stepById.get(id)!, stage = step.questStages!.stages.find((s) => s.do.some((l) => l.k === k))!;
      const all = [stage.at, ...questVars(step.questStages!).slice(1).map(() => -1)]; all.splice(all.length - values.length, values.length, ...values);
      return instructionSubStep(step, { ...cursorFromValues(step, all)!, lineIndex: stage.do.findIndex((l) => l.k === k) })!.title;
    };
    expect(line('S3-03', 'killDelrithStep', 2, 0, 4, 1, 3)).toContain('Camerinthum, Carlem, Gabindo, Aber, Purchai');
    expect(line('S3-03', 'killDelrithStep', 0, 0, 0, 0, 0)).toContain('the words Aris gave you'); // not told yet
    expect(line('S9-64', 'pwReadIncantation', 4, 3, 2, 1, 0, 0, 1, 2, 3, 4)).toContain('Tarren, Camerinthum, Agrith-Naar, Nahudu, Caldar');
    expect(line('S9-64', 'pwIncantRitual', 4, 3, 2, 1, 0, 0, 1, 2, 3, 4)).toContain('Caldar, Nahudu, Agrith-Naar, Camerinthum, Tarren');
    expect(line('S9-70', 'sirRenStep.pwEnterDoorCode', 9, 3, 9)).toContain('Set the lock to RAIN');
  });
  it('names the items an NPC picked for this player', () => {
    // Fairytale I sent the player to a list of 31 items on the Wiki; the game keeps which 3 Mortifer named.
    const step = stepById.get('S9-02')!, at = (...values: number[]) => stepAtQuestCursor(step, cursorFromValues(step, values));
    const names = (s: typeof step) => s.itemsRequired!.map((i) => i.nameEn);
    expect(names(at(60, 99, 5, 6, 7)).slice(-3)).toEqual(['Avantoe', 'Irit leaf', 'Blue dragon scale']);
    expect(instructionSubStep(step, cursorFromValues(step, [60, 99, 5, 6, 7]))!.title).toContain('Avantoe, Irit leaf and Blue dragon scale');
    expect(at(60, 99, 5, 6, 7).questStages!.stages.find((s) => s.at === 60)!.items!.map((i) => i.name)).toContain('Irit leaf');
    // Not named yet, an older plugin's values, and handed in.
    for (const now of [at(60, 0, 0, 0, 0), at(60), at(70, 99, 5, 6, 7)]) expect(names(now)).not.toContain('Avantoe');
  });
  it('rejects malformed, peeking and nonexistent authored stages or lines', () => {
    const step = stepById.get('S3-04')!, cursor = { stepId: step.id, stageAt: 40, lineIndex: 0, peeking: false };
    expect(validatedQuestCursor(step, cursor)).toEqual(cursor);
    for (const changed of [{ ...cursor, peeking: true }, { ...cursor, stageAt: 999 }, { ...cursor, lineIndex: 999 }, { ...cursor, stepId: 'S3-01' }]) {
      expect(validatedQuestCursor(step, changed)).toBeNull();
      expect(stepAtQuestCursor(step, changed)).toBe(step);
    }
    expect(parseQuestInstruction({ ...cursor, lineIndex: Number.MAX_SAFE_INTEGER + 1 })).toBeNull();
  });
  it('asks only for what the game still counts as due', () => {
    // Priest in Peril: after a first trip with 28 essence the plan still asked for all 50.
    const due = (id: string, values: number[], item: string) => {
      const step = stepById.get(id)!, cursor = cursorFromValues(step, values)!;
      return stepAtQuestCursor(step, cursor).itemsRequired!.find((i) => i.nameEn === item)?.amount;
    };
    expect([due('S8-01', [4, 4], 'Rune essence'), due('S8-01', [10, 10], 'Rune essence'), due('S8-01', [38, 38], 'Rune essence')]).toEqual([50, 25, 22]); // 50 do not fit in one bag
    expect([due('S1-04', [1, 1], 'Ball of wool'), due('S1-04', [13, 13], 'Ball of wool')]).toEqual([20, 8]);
    // Traiborn's bones: nothing said yet, 15 more, and none left.
    expect([-1, 15, 0].map((left) => due('S3-03', [2, left, 0, 0, 0, 0, 0], 'Bones'))).toEqual([25, 15, undefined]);
    const priest = stepById.get('S8-01')!;
    expect(instructionSubStep(priest, cursorFromValues(priest, [38, 38]))!.title).toContain('Bring Drezel 22 unnoted essence');
    // Values of an older list are not taken for these counts.
    expect(cursorFromValues(priest, [38])!.left).toBeUndefined();
  });
  it('drops the levels of the fights with the last of them', () => {
    const secrets = stepById.get('S9-157')!, levels = (value: number) => stepAtQuestCursor(secrets, cursorFromValues(secrets, [value])).requirements;
    expect([levels(46)!.length, levels(88)]).toEqual([1, []]);
  });
  it('counts items of the quest, in words of its lines', () => {
    for (const step of allSteps) for (const [key, count] of Object.entries(step.questStages?.counts ?? {})) {
      expect(step.itemsRequired!.map((i) => nameKey(i.nameEn)), step.id).toContain(key);
      expect(questVars(step.questStages!).length).toBeGreaterThan(1);
      const lines = step.questStages!.stages.flatMap((s) => s.do.flatMap((l) => [l.t, l.s ?? '']));
      for (const words of count.say ?? []) expect(lines.some((l) => l.includes(words)), `${step.id} ${words}`).toBe(true);
      expect(countedText(count.say?.[0] ?? '', step, { ...Object.fromEntries(Object.keys(step.questStages!.counts!).map((k) => [k, 0])), [key]: count.of ?? count.from })).toBe(count.say?.[0] ?? '');
    }
  });
  it('does not repurchase consumed quest ingredients after a real stage transition', () => {
    const step = stepById.get('S3-04')!;
    const scoped = stepAtQuestCursor(step, { stepId: step.id, stageAt: 40, lineIndex: 0, peeking: false });
    expect(step.itemsRequired!.some(item => item.nameEn === 'Beer')).toBe(true);
    expect(scoped.itemsRequired).toEqual([]);
    expect(scoped.id).toBe(step.id);
    expect(scoped.questStages).toBe(step.questStages);
    expect(step.itemsRequired!.some(item => item.nameEn === 'Beer')).toBe(true);
  });
  it('gives confirmed entry food the entry amount as a recommendation and drops it on the following line', () => {
    const step = stepById.get('S9-01')!;
    const entering = stepAtQuestCursor(step, { stepId: step.id, stageAt: 2, lineIndex: 0, peeking: false });
    // Guide food is never a requirement on its own (owner rule 2026-11-08); the entry amount is the suggestion.
    expect(entering.itemsRecommended?.find(item => item.nameEn === 'Tuna')?.amount).toBe(4);
    expect(entering.itemsRequired?.some(item => item.nameEn === 'Tuna')).toBe(false);
    const inside = stepAtQuestCursor(step, { stepId: step.id, stageAt: 2, lineIndex: 2, peeking: false });
    expect(inside.itemsRequired?.some(item => item.nameEn === 'Tuna')).toBe(false);
    expect(inside.itemsRecommended?.find(item => item.nameEn === 'Tuna')?.amount).toBe(step.itemsRecommended?.find(item => item.nameEn === 'Tuna')?.amount);
    expect(step.itemsRequired?.some(item => item.nameEn === 'Tuna')).toBe(false);
  });
  it('drops a used item, asks for fewer of a counted one and retires a won fight (Watchtower)', () => {
    const step = stepById.get('S9-39')!;
    const at = (stageAt: number, lineIndex: number) => stepAtQuestCursor(step, { stepId: step.id, stageAt, lineIndex, peeking: false });
    const amount = (from: typeof step, name: string) => from.itemsRequired!.find(item => item.nameEn === name)?.amount;
    expect([amount(at(2, 0), 'Rope'), amount(at(2, 5), 'Rope'), amount(at(3, 0), 'Rope')]).toEqual([2, 1, undefined]);
    expect([amount(at(6, 0), 'Gold bar'), amount(at(7, 0), 'Gold bar')]).toEqual([1, undefined]);
    expect([at(2, 0).foes, at(6, 0).foes]).toEqual([['Gorad'], []]);
  });
  it('retires only declared encounters strictly before an observed authored cursor', () => {
    const step = stepById.get('S3-04')!;
    const at = (stageAt: number) => stepAtQuestCursor(step, { stepId: step.id, stageAt, lineIndex: 0, peeking: false });
    expect(at(35).threats).toContain('Ancient Guardian');
    expect(at(40).threats).not.toContain('Ancient Guardian');
    expect(step.threats).toContain('Ancient Guardian');
    for (const candidate of [{ ...step, threats: [...step.threats!, 'New unclassified foe'] },
      { ...step, questStages: { ...step.questStages!, encounters: [{ foe: 'Ancient Guardian', throughLine: 'absent' }] } }]) {
      expect(stepAtQuestCursor(candidate, { stepId: step.id, stageAt: 40, lineIndex: 0, peeking: false }).threats)
        .toContain(candidate.threats!.at(-1));
    }
  });
  it('distinguishes two fights within one quest variable without accepting display peeks as proof', () => {
    const step = stepById.get('S5-03')!;
    const at = (lineIndex: number, peeking = false) => stepAtQuestCursor(step, { stepId: step.id, stageAt: 0, lineIndex, peeking });
    expect(at(14).threats).toEqual(step.threats);
    expect(at(15).threats).toEqual(['Lesser demon']);
    expect(at(16).threats).toEqual(['Lesser demon']);
    expect(at(17).threats).toEqual([]);
    expect(at(17, true)).toBe(step);
  });
  it('accepts exact live partner proof on either final branch, never a later stage number or a certificate half', () => {
    const step = stepById.get('S3-05')!, certificate = { id: 769, name: 'Certificate', count: 1 };
    const at = (stageAt: number, lineIndex: number, peeking = false) => ({ stepId: step.id, stageAt, lineIndex, peeking });
    for (const cursor of [at(3, 14), at(9, 4)]) expect(questManualProof(step, 'partner', cursor, [certificate])).toBe(true);
    for (const cursor of [at(9, 3), at(3, 13), at(9, 4, true), at(99, 0)]) expect(questManualProof(step, 'partner', cursor, [certificate])).toBe(false);
    for (const inventory of [null, [], [{ ...certificate, id: 11173 }], [{ ...certificate, count: 0 }], [{ ...certificate, noted: true }]]) {
      expect(questManualProof(step, 'partner', at(9, 4), inventory)).toBe(false);
    }
    expect(questManualProof(step, 'another prerequisite', at(9, 4), [certificate])).toBe(false);
  });
});
