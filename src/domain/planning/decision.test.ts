import { describe, expect, it } from 'vitest';
import { buildPlayerState } from '../player/playerState';
import type { CandidateAction, Minutes, ObjectiveEvaluation, PlannerModel, PlanningSnapshot } from './contracts';
import { decide, observedProjection, projectSuccess } from './decision';
import { acceptsDecision } from './scope';
import { noTime, sumMinutes } from './cost';
import { prerequisiteFrontier, questGraph } from './questGraph';

const minutes = (n: number): Minutes => ({ fast: n, typical: n, slow: n, source: 'Synthetic model fixture' });
const snapshot = (): PlanningSnapshot => ({ scope: { characterId: 'fixture', mode: 'f2p', gameSessionId: 'login-1', snapshotRevision: 1 },
  player: buildPlayerState({ mode: 'f2p', progress: { levels: {} }, stats: null, gear: null, owned: null, questsDone: null }),
  xp: { mining: { known: true, value: 0, source: 'game' } }, quests: {}, questPoints: { known: true, value: 0, source: 'game' }, manual: {} });
const action = (id: string, kind: CandidateAction['kind'] = 'QUEST'): CandidateAction => ({ id: `${id}:${kind}`, kind, goalId: id, title: id,
  feasibility: 'READY', prerequisites: [], completionEvidence: [{ source: 'fixture game evidence', snapshotRevision: 1, predicate: `${id} completed` }],
  expectedEffects: [{ kind: 'quest', questId: id, afterSuccessOnly: true }], time: minutes(1), gpCost: { amount: 0, confidence: 'HIGH', source: 'fixture' }, sourceIds: ['fixture'], reasons: ['Fixture'] });
const evaluation = (id: string, n: number, kind: CandidateAction['kind'] = 'QUEST'): ObjectiveEvaluation => ({ objectiveId: id, activeAction: action(id, kind),
  cost: { prepare: noTime(), travel: noTime(), work: minutes(n), banking: noTime(), exchange: noTime(), switching: noTime() },
  effects: [{ kind: 'quest', questId: id, afterSuccessOnly: true }], confidence: 'HIGH', hardBlocked: false });

describe('canonical decision and source isolation', () => {
  it('keeps the second horizon inside the selected goal frontier instead of queuing an unrelated cheap quest', () => {
    const graph = questGraph([{ id: 'goal', requires: ['a', 'b'] }, { id: 'a', requires: [] }, { id: 'b', requires: [] }, { id: 'unrelated', requires: [] }]);
    const model: PlannerModel = { objectiveIds: ['unrelated', 'b', 'goal', 'a'],
      prerequisitesFor: (id, p) => prerequisiteFrontier(graph, id, p.completed),
      evaluate: (id, p) => id === 'goal' && (!p.completed.has('a') || !p.completed.has('b')) ? null : evaluation(id, id === 'unrelated' ? 0.1 : id === 'b' ? 20 : 1),
      remaining: () => noTime() };
    const decision = decide(snapshot(), model, { lockedObjectiveId: 'goal' });
    expect(decision).toMatchObject({ objectiveId: 'a', requestedObjectiveId: 'goal', followingObjectiveId: 'b' });
  });

  it('selects by full time rather than catalogue order and exposes comparable alternatives', () => {
    const model: PlannerModel = { objectiveIds: ['slow', 'fast'], evaluate: id => evaluation(id, id === 'fast' ? 2 : 20),
      remaining: p => minutes(p.completed.has('fast') ? 20 : 2) };
    // Both eventually required; the future model can distinguish travel/unlock consequences.
    model.remaining = p => minutes(p.completed.has('fast') ? 1 : 30);
    expect(decide(snapshot(), model)?.objectiveId).toBe('fast');
    expect(decide(snapshot(), { ...model, objectiveIds: ['fast', 'slow'] })?.objectiveId).toBe('fast');
    expect(decide(snapshot(), model)?.alternatives[0]).toMatchObject({ id: 'slow', comparisonReason: expect.stringContaining('minutes') });
  });

  it('lets a long goal go first only when it saves more than 5% of its own time, later fight training included', () => {
    // Song of the Elves (86 h) went before dozens of 1 h quests to save 1.6 h of 290.
    const first = (saves: number, own: number, ahead = 0) => {
      const short = (done: ReadonlySet<string>) => 1000 - (done.has('long') ? saves : 0);
      const model: PlannerModel = { objectiveIds: ['long', 'short'], evaluate: (id, p) => (id === 'long' ? { ...evaluation(id, own), ahead: () => ({ order: ahead, shown: 0 }) } : evaluation(id, short(p.completed))),
        remaining: (p) => minutes((p.completed.has('long') ? 0 : own) + (p.completed.has('short') ? 0 : short(p.completed))) };
      return decide(snapshot(), model)?.objectiveId;
    };
    expect([first(100, 5000), first(400, 5000)]).toEqual(['short', 'long']);
    expect([first(20, 1000), first(20, 1000, 2000)]).toEqual(['long', 'short']);
  });

  it('asks only the chosen goal for its closest time, which is slow to work out', () => {
    const asked: string[] = [];
    const model: PlannerModel = { objectiveIds: ['long', 'short'], remaining: () => minutes(100), evaluate: id => ({ ...evaluation(id, id === 'long' ? 40 : 20),
      ahead: chosen => { if (chosen) asked.push(id); return { order: 0, shown: 0 }; }, together: chosen => { if (chosen) asked.push(id); return chosen ? 5 : 0; } }) };
    const decision = decide(snapshot(), model)!;
    expect(new Set(asked)).toEqual(new Set([decision.objectiveId]));
    expect(decision.candidates!.map(row => row.minutes).sort()).toEqual([15, 40]);
  });
  it('shows the training for later fights in the time of the quest and of all open quests', () => {
    // Dragon Slayer I was shown as 40 minutes and took 11 hours.
    const model: PlannerModel = { objectiveIds: ['long', 'short'], evaluate: id => (id === 'long' ? { ...evaluation(id, 40), ahead: () => ({ order: 0, shown: 600 }), together: () => 30 } : evaluation(id, 20)), remaining: () => minutes(100) };
    // Its own fight's skills take 30 min less when they are trained together.
    const rows = decide(snapshot(), model)!.candidates!;
    expect(rows.find(row => row.id === 'long')!.minutes).toBe(610);
    expect(rows.find(row => row.id === 'short')).toMatchObject({ minutes: 20, verdict: expect.stringMatching(/about 1[23] h to finish the open quests/) });
  });

  it('prefers a ready early Members quest within the margin of the fastest route', () => {
    const model: PlannerModel = { objectiveIds: ['fast', 'A Taste of Hope'], evaluate: id => evaluation(id, id === 'fast' ? 2 : 20), remaining: p => minutes((p.completed.has('fast') ? 0 : 2) + (p.completed.has('A Taste of Hope') ? 0 : 20)) };
    expect(decide(snapshot(), model)?.objectiveId).toBe('A Taste of Hope');
    expect(decide(snapshot(), { ...model, evaluate: id => evaluation(id, id === 'fast' ? 2 : 20, id === 'fast' ? 'QUEST' : 'VERIFY') })?.objectiveId).toBe('fast');
  });

  it('says why a faster goal waits for an early Members quest', () => {
    const chosen = decide(snapshot(), { objectiveIds: ['fast', 'other', 'A Taste of Hope'], evaluate: id => evaluation(id, id === 'A Taste of Hope' ? 20 : 2),
      remaining: p => minutes(p.completed.has('A Taste of Hope') ? 96 - 8 * p.completed.size : 110 - 10 * p.completed.size) })!;
    expect(chosen.objectiveId).toBe('A Taste of Hope');
    expect(chosen.candidates!.find(row => row.id === 'fast')!.verdict).toBe('The early Members quests go first');
  });

  it('lets a quick quest go before an early goal of more than 5 hours only', () => {
    const chosen = (early: number, other: number) => decide(snapshot(), { objectiveIds: ['other', 'Perilous Moons'], evaluate: id => evaluation(id, id === 'other' ? other : early),
      remaining: p => minutes(5000 + (p.completed.has('other') ? 0 : other) + (p.completed.has('Perilous Moons') ? 0 : early)) })?.objectiveId;
    expect(chosen(2000, 20)).toBe('other');
    expect(chosen(200, 20)).toBe('Perilous Moons');
    expect(chosen(2000, 500)).toBe('Perilous Moons');
  });

  it('lets any quick quest that costs nothing go before a long early goal, also once that goal is running', () => {
    // Haunted Mine (21 min) saved 20 h of the training for Perilous Moons, but a 3 h quest was ranked first and 20 h is no 10% of the route.
    const own: Record<string, number> = { 'three hours': 180, quick: 21, 'Perilous Moons': 1800 };
    const model = (saves: number): PlannerModel => ({ objectiveIds: Object.keys(own), evaluate: (id) => evaluation(id, own[id]),
      remaining: (p) => minutes(20_000 + Object.keys(own).reduce((n, id) => n + (p.completed.has(id) ? 0 : own[id]), 0) - (p.completed.has('three hours') ? 50 : 0) - (p.completed.has('quick') ? saves : 0)) });
    expect(decide(snapshot(), model(10))?.objectiveId).toBe('quick');
    const running = decide(snapshot(), { ...model(0), objectiveIds: ['Perilous Moons'] })!;
    expect(decide(snapshot(), model(1200), { previous: running })?.objectiveId).toBe('quick');
    expect(decide(snapshot(), model(10), { previous: running })?.objectiveId).toBe('Perilous Moons'); // saves less than it takes
  });

  it('starts with the shortest early Members quest', () => {
    // Perilous Moons (45 h) went before 5 short quests that A Taste of Hope needs.
    const model: PlannerModel = { objectiveIds: ['Perilous Moons', 'Forgettable Tale...'], evaluate: id => evaluation(id, id === 'Perilous Moons' ? 100 : 20),
      remaining: p => minutes(p.completed.has('Perilous Moons') ? 1000 : 1100) };
    expect(decide(snapshot(), model)?.objectiveId).toBe('Forgettable Tale...');
  });

  it('measures early quests by the same estimate, also those that the look-ahead leaves out', () => {
    // Only the 4 best goals get the lower two-quest estimate: with it Perilous Moons (41 h) went before Nature Spirit (24 min).
    const own: Record<string, number> = { a: 10, b: 10, c: 10, 'Perilous Moons': 100, 'Forgettable Tale...': 20 };
    const saves: Record<string, number> = { a: 40, b: 40, c: 40, 'Perilous Moons': 30 };
    const model: PlannerModel = { objectiveIds: Object.keys(own), evaluate: id => evaluation(id, own[id]),
      remaining: p => minutes(1000 + Object.keys(own).reduce((n, id) => n + (p.completed.has(id) ? -(saves[id] ?? 0) : own[id]), 0) - (p.completed.size > 1 ? 200 : 0)) };
    expect(decide(snapshot(), model)?.objectiveId).toBe('Forgettable Tale...');
  });
  it('puts a goal later when Slayer for other goals gives its fight training for free', () => {
    const first = (wasted: number) => decide(snapshot(), { objectiveIds: ['fight', 'slayer'], evaluate: id => (id === 'fight' ? { ...evaluation(id, 100), wasted } : evaluation(id, 120)),
      remaining: p => minutes((p.completed.has('fight') ? 0 : 100) + (p.completed.has('slayer') ? 0 : 120)) })?.objectiveId;
    expect([first(0), first(90)]).toEqual(['fight', 'slayer']);
  });

  it('puts a short goal before a long one that saves the same afterwards', () => {
    // Dream Mentor makes later training cheaper, but no short quest was compared with doing it next.
    const small = ['a', 'b', 'c', 'd', 'e', 'f', 'g'], cost: Record<string, number> = { long: 100, short: 40 };
    const model: PlannerModel = { objectiveIds: ['long', 'short', ...small], evaluate: id => evaluation(id, cost[id] ?? 10),
      remaining: p => minutes(1000 - (p.completed.has('long') ? 400 : 0) - (p.completed.has('short') ? 100 : 0)) };
    expect(decide(snapshot(), model)?.objectiveId).toBe('short');
  });

  it('compares the second goal without its fight training, which the remaining time leaves out', () => {
    // Secrets of the North opens a quest without fight training, so it looked cheaper than Monkey Madness II.
    const total = (fightTraining?: number) => decide(snapshot(), { objectiveIds: ['a', 'b'], evaluate: id => (id === 'a' ? evaluation(id, 10) : { ...evaluation(id, 100), fightTraining }),
      remaining: p => minutes(p.completed.size === 2 ? 0 : 500) })!.estimatedRemaining!.typical;
    expect(total() - total(60)).toBe(60);
  });

  it('never drops a feasible objective silently because its time is unknown', () => {
    const model: PlannerModel = {
      objectiveIds: ['known', 'mystery'],
      evaluate: id => id === 'known' ? evaluation(id, 20) : { ...evaluation(id, 1), cost: { ...evaluation(id, 1).cost, work: null } },
      remaining: () => noTime(),
    };
    const decision = decide(snapshot(), model)!;
    expect(decision.objectiveId).toBe('known');
    expect(decision.alternatives[0]).toMatchObject({ id: 'mystery', minutes: null, comparisonReason: expect.stringContaining('could be faster') });
    expect(decision.why).toContain('Not compared because their time is unknown: mystery');
    expect(decision.confidence).toBe('LOW');
    // Its row says which part is unknown in the player's words, not the cost key.
    expect(decision.candidates?.find(row => row.id === 'mystery')?.verdict).toBe('Time unknown: quest work');
  });

  it('never ranks by the text of unknown terms: a fully timed quest beats one whose own preparation is unknown, which is named as uncompared (2.82.0 regression)', () => {
    const later = { known: minutes(0), unresolved: ['preparation:Later quest'] };
    const model: PlannerModel = {
      objectiveIds: ['a-unmeasured', 'b-measured'],
      evaluate: id => id === 'a-unmeasured'
        ? { ...evaluation(id, 5), cost: { ...evaluation(id, 5).cost, prepare: null }, comparisonCost: { known: minutes(5), unresolved: ['prepare:a-unmeasured:branch1'] } }
        : evaluation(id, 30),
      remaining: () => null,
      remainingExpression: () => later,
    };
    const decision = decide(snapshot(), model)!;
    // 2.82.0 chose 'a-unmeasured' only because "prepare:" sorts before "preparation:".
    expect(decision.objectiveId).toBe('b-measured');
    expect(decision.confidence).toBe('LOW');
    expect(decision.candidates).toMatchObject([
      { id: 'b-measured', rank: 1, minutes: 30, unknown: [], laterUnknown: ['prepare:a-unmeasured', 'preparation:Later quest'], verdict: expect.stringMatching(/^Chosen/) },
      { id: 'a-unmeasured', rank: 2, minutes: null, unknown: ['prepare'], verdict: 'Same known total as the choice (about 35 min); ranked lower by its own time (unknown preparation)' },
    ]);
  });

  it('counts quest reward XP in hypothetical lookahead without awarding it to observed state', () => {
    const observed = snapshot();
    const model: PlannerModel = { objectiveIds: ['training-quest', 'xp-quest'], evaluate: (id, p) => {
      const result = evaluation(id, id === 'xp-quest' ? 4 : 1 + Math.max(0, 2000 - p.xp.mining) / 100);
      if (id === 'xp-quest') result.effects = [...result.effects, { kind: 'xp', skill: 'mining', amount: 2000, afterSuccessOnly: true }];
      return result;
    }, remaining: p => minutes((p.completed.has('xp-quest') ? 0 : 4) + (p.completed.has('training-quest') ? 0 : 1 + Math.max(0, 2000 - p.xp.mining) / 100)) };
    const decision = decide(observed, model)!;
    expect(decision.objectiveId).toBe('xp-quest');
    expect(decision.followingObjectiveId).toBe('training-quest');
    expect(decision.estimatedRemaining?.typical).toBe(5);
    expect(observed.xp.mining).toEqual({ known: true, value: 0, source: 'game' });
    const effects = model.evaluate('xp-quest', observedProjection(observed))!.effects;
    const projected = projectSuccess(observedProjection(observed), effects);
    expect(projectSuccess(projected, effects)).toBe(projected); // The same quest reward is never credited twice.
    const unknown = { completed: new Set<string>(), xp: {}, unlocks: new Set<string>() };
    expect(projectSuccess(unknown, [{ kind: 'xp', skill: 'mining', amount: 2000, afterSuccessOnly: true }]).xp).toEqual({});
  });

  it('keeps unknown cost unknown and rejects invalid ranges', () => {
    expect(sumMinutes([minutes(2), null])).toBeNull();
    expect(sumMinutes([{ ...minutes(2), slow: 1 }])).toBeNull();
    const model: PlannerModel = { objectiveIds: ['unknown'], evaluate: id => ({ ...evaluation(id, 3), cost: { ...evaluation(id, 3).cost, travel: null } }), remaining: () => minutes(0) };
    expect(decide(snapshot(), model)?.estimatedRemaining).toBeNull();
  });
  it('uses guaranteed XP bounds for quest rewards without inventing exact XP from a level', () => {
    const observed = snapshot();
    observed.xp = {};
    observed.player.levels.mining = { known: true, value: 1, source: 'profile' };
    const start = observedProjection(observed);
    expect(start.xp).toEqual({});
    expect(start.xpBounds?.mining).toEqual({ min: 0, max: 82 });
    const future = projectSuccess(start, [{ kind: 'quest', questId: 'reward', afterSuccessOnly: true }, { kind: 'xp', skill: 'mining', amount: 1300, afterSuccessOnly: true }]);
    expect(future.xp).toEqual({});
    expect(future.xpBounds?.mining).toEqual({ min: 1300, max: 1382 });
    expect(future.levels?.mining).toBe(10);
    expect(observed.player.levels.mining).toMatchObject({ value: 1 });
    expect(projectSuccess({ ...start, levels: {}, xpBounds: {} }, [{ kind: 'xp', skill: 'mining', amount: 1300, afterSuccessOnly: true }]).levels).toEqual({});
  });

  it('does not mistake a waiting partner or unknown stage for a completed quest effect', () => {
    const model: PlannerModel = { objectiveIds: ['partner', 'stage', 'independent'],
      evaluate: id => evaluation(id, 1, id === 'partner' ? 'MANUAL_WAIT' : id === 'stage' ? 'VERIFY' : 'QUEST'), remaining: () => minutes(0) };
    expect(decide(snapshot(), model)?.objectiveId).toBe('independent');
    expect(decide(snapshot(), model, { lockedObjectiveId: 'stage' })?.activeAction.kind).toBe('VERIFY');
    const p = observedProjection(snapshot());
    expect(p.completed.size).toBe(0);
  });
  it('never applies hypothetical macro costs or rewards to a verification or waiting action', () => {
    for (const kind of ['VERIFY', 'MANUAL_WAIT'] as const) {
      const observed = snapshot(), check = evaluation('check', 1, kind);
      check.effects = [...check.effects, { kind: 'resources', afterSuccessOnly: true, change: { items: [], gp: -100, source: 'Unfunded future prerequisite' } }];
      const model: PlannerModel = { objectiveIds: ['check'], evaluate: () => check, remaining: projection => {
        expect(projection.completed.size).toBe(0);
        expect(projection.resources?.gp.floor).toBe(0);
        return minutes(5);
      } };
      const result = decide(observed, model, { lockedObjectiveId: 'check' });
      expect(result?.activeAction.kind).toBe(kind);
      expect(result?.followingObjectiveId).toBeUndefined();
      expect(result?.expectedNext.effects).toEqual([]);
    }
  });
  it('does not invent exact XP after training or discard a real balance for an already met floor', () => {
    const start = observedProjection(snapshot());
    const trained = projectSuccess(start, [{ kind: 'skill-floor', skill: 'mining', level: 10, afterSuccessOnly: true }]);
    expect(trained.xp.mining).toBeUndefined();
    expect(trained.xpBounds?.mining).toEqual({ min: 1154, max: 200_000_000 });
    expect(trained.levels?.mining).toBe(10);
    const rewarded = projectSuccess(trained, [{ kind: 'xp', skill: 'mining', amount: 100, afterSuccessOnly: true }]);
    expect(rewarded.xp.mining).toBeUndefined();
    expect(rewarded.xpBounds?.mining.min).toBe(1254);
    const reached = { ...start, xp: { mining: 1300 }, levels: { mining: 10 }, xpBounds: { mining: { min: 1300, max: 1300 } } };
    const same = projectSuccess(reached, [{ kind: 'skill-floor', skill: 'mining', level: 10, afterSuccessOnly: true }]);
    expect(same.xp.mining).toBe(1300);
    expect(same.xpBounds?.mining).toEqual({ min: 1300, max: 1300 });
  });

  it('refuses execution with an unmet or unknown hard prerequisite, but not an ordinary supply suggestion', () => {
    const model: PlannerModel = { objectiveIds: ['quest'], evaluate: id => {
      const result = evaluation(id, 1);
      result.activeAction.prerequisites = [{ id: 'protection', hard: true, state: 'unknown', evidence: [] }];
      return result;
    }, remaining: () => minutes(0) };
    expect(decide(snapshot(), model)).toBeNull();
    const evaluate = model.evaluate;
    model.evaluate = (id, p) => { const result = evaluate(id, p)!; result.activeAction.prerequisites = [{ id: 'extra food', hard: false, state: 'missing', evidence: [] }]; return result; };
    expect(decide(snapshot(), model)?.activeAction.kind).toBe('QUEST');
  });

  it('uses hysteresis for preference changes while immediately leaving a blocked objective', () => {
    let blocked = false, fast = 10;
    const model: PlannerModel = { objectiveIds: ['a', 'b'], evaluate: id => ({ ...evaluation(id, id === 'a' ? 10 : fast), hardBlocked: id === 'a' && blocked }), remaining: () => minutes(0) };
    const first = decide(snapshot(), model)!;
    fast = 9.5;
    expect(decide(snapshot(), model, { previous: first })?.objectiveId).toBe('a');
    blocked = true;
    expect(decide(snapshot(), model, { previous: first })?.objectiveId).toBe('b');
    expect(decide(snapshot(), model, { previous: first, lockedObjectiveId: 'b' })?.objectiveId).toBe('b');
  });
  it('rejects a subaction from another goal or an older observation transaction', () => {
    const model: PlannerModel = { objectiveIds: ['quest'], evaluate: id => evaluation(id, 1), remaining: () => noTime() };
    expect(decide(snapshot(), model)?.objectiveId).toBe('quest');
    model.evaluate = id => ({ ...evaluation(id, 1), activeAction: { ...action(id), goalId: 'another quest' } });
    expect(decide(snapshot(), model)).toBeNull();
    model.evaluate = id => ({ ...evaluation(id, 1), activeAction: { ...action(id), completionEvidence: [{ source: 'old bank read', snapshotRevision: 0, predicate: 'Stock verified' }] } });
    expect(decide(snapshot(), model)).toBeNull();
    model.evaluate = id => ({ ...evaluation(id, 1), activeAction: { ...action(id), prerequisites: [{ id: 'access', hard: true, state: 'met',
      evidence: [{ source: 'old access check', snapshotRevision: 0, predicate: 'Access verified' }] }] } });
    expect(decide(snapshot(), model)).toBeNull();
  });

  it('rejects stale async publication after a profile, mode, login or snapshot change', () => {
    const current = snapshot().scope;
    expect(acceptsDecision(current, current)).toBe(true);
    for (const change of [{ characterId: 'other' }, { mode: 'members' as const }, { gameSessionId: 'login-2' }, { snapshotRevision: 2 }]) {
      expect(acceptsDecision(current, { ...current, ...change })).toBe(false);
    }
  });
});

describe('hard quest DAG', () => {
  it('finds independent lowest unmet prerequisites without imposing authored route order', () => {
    const graph = questGraph([{ id: 'last', requires: ['b', 'a'] }, { id: 'a', requires: [] }, { id: 'b', requires: [] }]);
    expect(prerequisiteFrontier(graph, 'last', new Set())).toEqual(['a', 'b']);
    expect(prerequisiteFrontier(graph, 'last', new Set(['a', 'b']))).toEqual(['last']);
  });
  it('refuses cycles, missing predecessors and duplicate IDs', () => {
    expect(() => questGraph([{ id: 'a', requires: ['b'] }, { id: 'b', requires: ['a'] }])).toThrow(/Cyclic/);
    expect(() => questGraph([{ id: 'a', requires: ['missing'] }])).toThrow(/Unknown/);
    expect(() => questGraph([{ id: 'a', requires: [] }, { id: 'a', requires: [] }])).toThrow(/Duplicate/);
  });

  it('keeps the running objective when no other one is proven clearly faster: unknown times never trade places on each observation', () => {
    // No total is known (remaining work unmeasured), so the order comes only from each objective's own unknown parts, which change
    // with every equip or bank read. Before 2.86.1 the two swapped on each such observation (fresh-account simulation).
    // Each has one unknown part of its own; the known parts change with each observation.
    const own = (id: string, known: number): ObjectiveEvaluation => ({ ...evaluation(id, known),
      cost: { ...evaluation(id, known).cost, ...(id === 'ides' ? { prepare: null } : { travel: null }) } });
    const flips = (ides: number, corsair: number): PlannerModel => ({ objectiveIds: ['ides', 'corsair'], remaining: () => null,
      evaluate: id => own(id, id === 'ides' ? ides : corsair) });
    const before = decide(snapshot(), flips(5, 6))!;
    expect(before.objectiveId).toBe('ides');
    expect(decide(snapshot(), flips(7, 6))!.objectiveId).toBe('corsair');
    const after = decide(snapshot(), flips(7, 6), { previous: before })!;
    expect(after.objectiveId).toBe('ides');
    expect(after.why).toContain('Keep the current objective unless a material improvement or hard blocker requires a change');
  });
});
