import { describe, expect, it } from 'vitest';
import { allSteps, questStagesJson as raw } from '../src/data';
import { stagesForPlugin, stepGuide, toInGameTarget, WATCH_MAX } from '../src/domain/guide/inGameTarget';

const quests = (raw as unknown as { quests: Record<string, import('../src/types').QuestStages> }).quests;
const withStages = allSteps.filter((s) => s.questStages);

describe('quest stages (Quest Helper)', () => {
  it('every quest with stages has a route step, a variable and ascending stages', () => {
    expect(Object.keys(quests).length).toBeGreaterThanOrEqual(30);
    for (const [id, q] of Object.entries(quests)) {
      expect(allSteps.some((s) => s.id === id), id).toBe(true);
      expect(['varp', 'varbit']).toContain(q.var[0]);
      expect(q.var[1]).toBeGreaterThanOrEqual(0); // Dwarf Cannon is varp 0 (RuneLite QUEST_DWARF_CANNON).
      const ats = q.stages.map((s) => s.at);
      expect(ats, id).toEqual([...ats].sort((a, b) => a - b));
      expect(new Set(ats).size, id).toBe(ats.length);
      expect(ats[0], `${id}: the first stage must start at zero`).toBe(0);
    }
  });

  it('no line sends the player to the panel of Quest Helper, which this plugin does not have', () => {
    const lines = allSteps.flatMap((s) => s.questStages?.stages.flatMap((st) => st.do.flatMap((l) => [l.t, l.s ?? ''])) ?? []);
    expect(lines.filter((t) => /sidebar|Quest Helper/i.test(t))).toEqual([]);
    // Its answers are on that panel too: "Solve the disc puzzle." alone helps nobody.
    expect(lines.filter((t, i) => i % 2 === 0 && /^(Solve|Complete|Work out|Figure out)\b.{0,60}\b(puzzle|challenge|riddle|code|words)\b/.test(t))).toEqual([]);
  });

  it('a quest without a written route lists its game texts on the card', () => {
    const quest = allSteps.find((s) => s.id === 'S9-59')!;
    expect(quests['S9-59'].route).toEqual([]);
    expect(quest.quickSteps?.slice(0, 3)).toEqual(['Go inspect the dwarf.', 'Inspect the dwarf.', 'Talk to Kaylee in the pub in Falador.']);
    expect(allSteps.filter((s) => s.questStages && !s.quickSteps?.length).map((s) => s.id)).toEqual([]);
  });

  it('plugin limits: stages <= 80, steps per stage <= 280, text <= 500 characters, coordinates within the map', () => {
    for (const [id, q] of Object.entries(quests)) {
      expect(q.stages.length, id).toBeLessThanOrEqual(80);
      for (const st of q.stages) {
        expect(st.do.length, `${id}#${st.at}`).toBeGreaterThan(0);
        expect(st.do.length, `${id}#${st.at}`).toBeLessThanOrEqual(280);
        for (const l of st.do) {
          expect(l.t.trim().length, `${id}#${st.at}`).toBeGreaterThan(0);
          expect(l.t.length, `${id}#${st.at}: ${l.t.slice(0, 40)}`).toBeLessThanOrEqual(500);
          if (l.at) {
            expect(l.at[2]).toBeGreaterThanOrEqual(0);
            expect(l.at[2]).toBeLessThanOrEqual(3);
            expect(l.at[0]).toBeGreaterThan(0);
            expect(l.at[1]).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it('every route section has a title, and no step text contains Cyrillic', () => {
    for (const [id, q] of Object.entries(quests)) {
      for (const p of q.route ?? []) {
        expect(p.title.trim().length, id).toBeGreaterThan(0);
        expect(/[А-Яа-яЁё]/.test(p.title), `${id}: ${p.title}`).toBe(false);
        for (const t of p.steps) expect(/[А-Яа-яЁё]/.test(t), `${id}: ${t.slice(0, 50)}`).toBe(false);
      }
    }
  });

  it('the step walkthrough is the whole Quest Helper route, not the old short list', () => {
    for (const s of withStages) {
      const flat = (s.questStages!.route ?? []).flatMap((p) => p.steps);
      if (flat.length) expect(s.quickSteps, s.id).toEqual(flat);
    }
  });

  it('every note of a walkthrough stands under a line of its part', () => {
    for (const s of withStages) for (const part of s.questStages!.route ?? []) for (const line of Object.keys(part.notes ?? {})) expect(part.steps[Number(line)], `${s.id} ${part.title} ${line}`).toBeTruthy();
  });

  it('Knight’s Sword: between Imcando and the portrait there is a talk with the Squire and a climb up the stairs', () => {
    const route = (quests['S2-07'].route ?? []).flatMap((p) => p.steps).join('\n');
    expect(route).toMatch(/Squire/);
    expect(route).toMatch(/staircase/);
    expect(route.indexOf('Squire')).toBeLessThan(route.indexOf('Thurgo', route.indexOf('Squire')));
  });

  it('Knight’s Sword: the steps before the portrait are skipped when the Portrait is already in the bag; the mining stage needs a pickaxe', () => {
    const q = quests['S2-07'];
    const stage = q.stages.find((s) => s.do.some((l) => l.has === 'Portrait'))!;
    expect(stage.do.filter((l) => l.has === 'Portrait').length).toBe(3);
    expect(stage.do[stage.do.length - 1].has).toBeUndefined();
    const mining = q.stages.find((s) => s.items?.some((i) => i.name === 'Bronze pickaxe'));
    expect(mining, 'the pickaxe is named on the Blurite mining stage').toBeDefined();
    const sent = stepGuide(allSteps.find((s) => s.id === 'S2-07')!).stage!;
    expect(sent.stages.some((st) => st.steps.some((l) => l.has === 'Portrait'))).toBe(true);
  });

  it('the words the game picks have their place in a line', () => {
    // A rewritten riddle line of Recruitment Drive lost them.
    const lost = withStages.flatMap((s) => (s.questStages!.told ?? []).filter((e) => ![...s.questStages!.stages.flatMap((st) => st.do.flatMap((l) => [l.t, l.s ?? ''])), ...s.questStages!.told!.flatMap((o) => o.words)]
      .some((text) => text.includes(e.say))).map((e) => `${s.id}: ${e.say}`));
    expect(lost).toEqual([]);
  });

  it('the payload for the plugin fits the request body limit and contains the stages', () => {
    for (const s of withStages) {
      const g = stepGuide(s);
      expect(g.stage, s.id).toBeDefined();
      expect(g.stage!.kind).toBe(s.questStages!.var[0]);
      expect(g.stage!.id).toBe(s.questStages!.var[1]);
      expect(g.stage!.stages.length, s.id).toBe(s.questStages!.stages.length);
      // Desert Treasure II has 273 lines in one stage; a cut at 120 hid the rest from the game.
      const lines = (stages: readonly { at: number }[], count: (i: number) => number) => stages.map((st, i) => `${st.at}:${count(i)}`).sort();
      expect(lines(g.stage!.stages, (i) => g.stage!.stages[i]!.steps.length), s.id).toEqual(lines(s.questStages!.stages, (i) => s.questStages!.stages[i]!.do.length));
      // Song of the Elves needs 65 KB; the plugin reads 96 KB (BridgeServer.MAX_BODY).
      expect(JSON.stringify(g).length, s.id).toBeLessThan(72 * 1024);
      for (const st of g.stage!.stages) if (st.go !== undefined) expect(g.places[st.go], `${s.id}#${st.at}`).toBeDefined();
    }
  });

  it('every list of a step target fits the plugin (ActiveTarget.MAX_LIST)', () => {
    for (const s of allSteps) {
      for (const [k, v] of Object.entries(toInGameTarget(s) ?? {})) if (Array.isArray(v)) expect(v.length, `${s.id} ${k}`).toBeLessThanOrEqual(WATCH_MAX);
    }
  });

  it('a protocol 7 plugin gets the first 40 stages of a longer quest, protocol 8 gets them all', () => {
    const t = toInGameTarget(allSteps.find((s) => s.id === 'S9-85')!)!;
    expect(t.guide!.stage!.stages.length).toBeGreaterThan(40);
    expect(stagesForPlugin(t, 7).guide!.stage!.stages).toEqual(t.guide!.stage!.stages.slice(0, 40));
    expect(stagesForPlugin(t, 8)).toBe(t);
  });
});
