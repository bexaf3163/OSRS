import { describe, expect, it } from 'vitest';
import { allSteps, questStagesJson as stagesFile } from '../src/data';
import { navigationTarget } from '../src/domain/guide/navigation';
import { stepGuide } from '../src/domain/guide/inGameTarget';

// The whole guide, F2P and members, from S1-01 to the last step. The F2P route audit (fullF2pRouteAudit.test.ts) stops at the Dragon Slayer
// finale and only looks at the quests that have a stage table, so a quest without one passed unseen: Shield of Arrav's card stayed on "Talk to
// Reldo" after Reldo was talked to (live game, 2.53). What a player needs from every step: the card knows where they are in it, and says where to go.

type Line = { t: string; at?: number[]; has?: string; need?: string; hl?: unknown };
type Row = { at: number; do: Line[]; go?: unknown };
const quests = (stagesFile as unknown as { quests: Record<string, { var: [string, number]; stages: Row[] }> }).quests;

/** Steps with no place in the world, by name and why. A new one must be added here on purpose. */
const NO_PLACE: Record<string, string> = {};

/** Stage rows whose first line has no place: an action in the bag or an interface, or waiting. Known, and the list must not grow. */
const ROW_WITHOUT_PLACE = new Set(['S9-55#1', 'S9-132#18', 'S8-02#75', 'S8-05#200', 'S8-05#220', 'S9-03#5', 'S9-08#55', 'S9-09#3', 'S9-14#20', 'S9-28#10', 'S9-28#20', 'S9-28#30', 'S9-28#40', 'S9-30#10', 'S9-30#15', 'S9-30#20', 'S9-30#25', 'S9-39#2', 'S9-39#9', 'S9-138#38', 'S9-138#46', 'S9-138#48', 'S9-138#50', 'S9-138#64', 'S9-138#70', 'S9-138#72', 'S9-138#76', 'S9-138#90', 'S9-138#136', 'S9-138#146', 'S9-139#15', 'S9-140#5', 'S9-139#40', 'S9-139#45', 'S9-41#1', 'S9-41#2', 'S9-43#20', 'S9-43#21', 'S9-43#22', 'S9-43#23', 'S9-43#27', 'S9-50#38', 'S9-51#2', 'S9-53#50', 'S9-57#165', 'S9-58#30', 'S9-60#100', 'S9-61#80', 'S9-63#3', 'S9-64#124', 'S9-65#22', 'S9-68#11', 'S9-71#8', 'S9-71#10', 'S9-72#2', 'S9-73#95', 'S9-74#3', 'S9-74#4', 'S9-78#3', 'S9-80#90', 'S9-82#30', 'S9-82#20', 'S9-82#10', 'S9-81#175', 'S9-81#170', 'S9-81#165', 'S9-81#160', 'S9-81#118', 'S9-81#116', 'S9-81#114', 'S9-81#112', 'S9-81#110', 'S9-76#60', 'S9-76#30', 'S9-76#15', 'S9-85#80', 'S9-85#81', 'S9-85#82', 'S9-85#83', 'S9-85#84', 'S9-113#40', 'S9-113#80', 'S9-115#8', 'S9-118#25', 'S9-118#115', 'S9-120#185', 'S9-120#186', 'S9-120#195', 'S9-121#9', 'S9-122#16', 'S9-125#25', 'S9-125#30', 'S9-126#60', 'S9-127#119', 'S9-130#30', 'S9-130#40', 'S9-137#25', 'S9-155#2', 'S9-156#106', 'S9-156#108', 'S9-156#110', 'S9-159#6', 'S9-159#66', 'S9-159#140', 'S9-165#176']);

describe('the whole guide: every quest is followed by the game', () => {
  it('every quest step has a stage table on a quest variable, so the card moves with the quest', () => {
    const quest = allSteps.filter((s) => s.type === 'quest');
    expect(quest.length).toBeGreaterThanOrEqual(40);
    const without = quest.filter((s) => !quests[s.id]).map((s) => s.id);
    expect(without).toEqual([]);
    for (const s of quest) {
      const q = quests[s.id];
      expect(['varp', 'varbit'], s.id).toContain(q.var[0]);
      expect(Number.isInteger(q.var[1]) && q.var[1] >= 0, s.id).toBe(true);
      const g = stepGuide(s);
      expect(g.stage, `${s.id}: the table reaches the game`).toMatchObject({ kind: q.var[0], id: q.var[1] });
    }
  });

  it('the rows of a table are in order and the first one starts at 0, so every value of the variable has a row', () => {
    for (const [id, q] of Object.entries(quests)) {
      const at = q.stages.map((r) => r.at);
      expect(at, id).toEqual([...at].sort((a, b) => a - b));
      expect(new Set(at).size, id).toBe(at.length);
      // Dragon Slayer is split over several route steps on one variable: only its first part starts at 0.
      if (!/^S5-0[2-9]$/.test(id)) expect(at[0], id).toBe(0);
    }
  });

  it('a stage row starts with a place to go (a tile, a highlighted NPC or object, or the row\'s own place), except the known in-bag and waiting rows', () => {
    const rows: string[] = [];
    for (const [id, q] of Object.entries(quests)) {
      for (const r of q.stages) if (!r.do[0].at && !r.do[0].hl && !r.go) rows.push(`${id}#${r.at}`);
    }
    for (const r of rows) expect(ROW_WITHOUT_PLACE.has(r), `${r}: the row starts with no place to go`).toBe(true);
  });
});

describe('the whole guide: every step says where to go', () => {
  it('every step has a point the arrow leads to, or is on the short list of steps with no place, with the reason', () => {
    const missing = allSteps.filter((s) => !navigationTarget(s)).map((s) => s.id);
    expect(missing).toEqual(Object.keys(NO_PLACE));
    for (const [id, why] of Object.entries(NO_PLACE)) expect(why.length, id).toBeGreaterThan(20);
  });

  it('the places a step sends to the game are on a real plane and labelled', () => {
    for (const s of allSteps) {
      for (const p of stepGuide(s).places) {
        expect([p.x, p.y, p.plane].every(Number.isInteger), s.id).toBe(true);
        expect(p.plane >= 0 && p.plane <= 3, s.id).toBe(true);
        expect(p.label.trim().length, s.id).toBeGreaterThan(3);
      }
    }
  });
});

describe('the whole guide: an item the player holds does not keep the "get it" line', () => {
  it('a line that fetches an item and a line that uses it are two lines, so the card moves on once the item is in the bag (Shield of Arrav\'s book, live game)', () => {
    const obtain = /^(Search|Pick up|Pick|Take|Grab|Get|Buy|Purchase|Mine|Collect|Obtain|Gather|Steal|Dig|Cut|Shear|Fill|Make|Craft|Loot)\b/i;
    const then = /\b(and|then)\s+(read|use|give|bring|wear|equip|drink|eat|light|put|hand|return|deliver|smith|cook|mix|combine|burn|plant|offer|sell|show)\b/i;
    const known = new Set([
      'S1-07#100:pwSolveFireplacePuzzle', 'S2-08#2:openCoffin', 'S2-09#1:smuggleRum.talkToLuthas', 'S2-09#3:digUpTreasure', 'S9-01#2:goToEntrana',
      'S9-02#60:enterGrotto', 'S9-04#3:goDownFromDentures', 'S9-04#3:goUpToDaeroForAmuletRun', 'S9-04#3:goUpToDaeroForAmuletMake',
      'S9-04#3:goUpToDaeroForTalismanRun', 'S7-05#100:findInvasionPlans', 'S5-03#0:openMelzarChest', 'S7-07#3:readDiary', 'S7-07#5:readDiary', 'S9-149#0:useFoodOnAimeri',
    ]);
    const found: string[] = [];
    for (const [id, q] of Object.entries(quests)) {
      for (const r of q.stages) {
        for (const l of r.do as (Line & { k?: string })[]) {
          if (obtain.test(l.t) && then.test(l.t.replace(/Dialogue:.*/, '')) && !l.has && !l.need) found.push(`${id}#${r.at}:${l.k}`);
        }
      }
    }
    expect(found.filter((f) => !known.has(f)), 'a new "fetch it and use it" line: split it in two with a has on the first').toEqual([]);
  });
});
