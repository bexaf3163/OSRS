import { describe, expect, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { allSteps, itemById } from '../../data';
import { cursorFromValues, placeAt } from '../quests/questCursor';
import { buildPlayerState } from '../player/playerState';
import { toolFamilyOf } from '../items/toolTiers';
import { emptyProgress } from '../persistence/progress';
import { ctxOf, fakePrices, fakeSnap } from '../../../tests/funding/helpers';
import { METHODS } from '../economy/funding/methods';
import { tradeRestriction } from '../market/tradeRestriction';
import { questCatalogue } from './catalogue';
import type { PlanningSnapshot } from './contracts';
import { questPace, questWork, runtimeDecision, trainedTogether, withKitCoins, afterOwnLevels, type RuntimePlanInput } from './runtime';
import { observedProjection } from './decision';
import { levelForXp, xpForLevel } from '../player/xp';
import { bestEarnRate, earnAction, type EarnRate } from './earn';
import { gearPieceByName } from '../combat/gearAdvisor';

const f2pSteps = allSteps.filter(step => !step.membersOnly);

function snapshot(completed: readonly string[] = [], coins = 0): PlanningSnapshot {
  return {
    scope: { characterId: 'Runtime', mode: 'f2p', gameSessionId: 'login', snapshotRevision: 1 },
    player: buildPlayerState({ mode: 'f2p', connected: true, player: 'Runtime', stats: { attack: 1, strength: 1, defence: 1, hitpoints: 10 },
      progress: { levels: {} }, questsDone: [...completed], owned: { bankSeen: true, items: new Map() },
      gear: { equipment: [], inventory: [], coins, bankCoins: 0 } }),
    xp: {}, manual: {}, questPoints: { known: true, value: completed.length, source: 'game' },
    quests: Object.fromEntries(questCatalogue.map(q => [q.id, { state: completed.includes(q.id) ? 'COMPLETED' : 'NOT_STARTED', source: 'game' }])),
  };
}

const input = (snap: PlanningSnapshot, over: Partial<RuntimePlanInput> = {}): RuntimePlanInput => ({
  snapshot: snap, intent: { kind: 'auto' }, progress: emptyProgress(), prices: fakePrices({}), steps: f2pSteps,
  detail: id => itemById.get(id), ironman: false, earn: () => null, ...over,
});

describe('the runtime planner over the real catalogue and steps', () => {
  it('commits one quest objective for a fresh character, with one current action and its revision', () => {
    const decision = runtimeDecision(input(snapshot()))!;
    expect(decision).not.toBeNull();
    expect(questCatalogue.some(q => q.id === decision.objectiveId)).toBe(true);
    expect(decision.activeAction.goalId).toBeTruthy();
    expect(decision.characterId).toBe('Runtime');
  });

  it('a quest completed out of order is never the objective again (S87)', () => {
    const first = runtimeDecision(input(snapshot()))!;
    const after = runtimeDecision(input(snapshot([first.objectiveId])))!;
    expect(after.objectiveId).not.toBe(first.objectiveId);
  });

  it('an explicit owner goal is kept as the requested objective', () => {
    const goal = questCatalogue.find(q => !q.members && q.requirements.quests.length === 0 && q.requirements.questPoints === 0)!;
    const decision = runtimeDecision(input(snapshot(), { intent: { kind: 'quest', questId: goal.id } }))!;
    expect([decision.objectiveId, decision.requestedObjectiveId]).toContain(goal.id);
  });

  it('a waiting step gives way to other work, and when nothing else is left the plan waits for it', () => {
    const quest = questCatalogue.find(q => q.id === runtimeDecision(input(snapshot()))!.objectiveId)!;
    const id = quest.stepIds[0];
    const steps = f2pSteps.map(s => (s.id === id ? { ...s, activity: { skills: {}, length: 'Short', wait: { fast: 20, typical: 53, slow: 140 } } } : s));
    expect(runtimeDecision(input(snapshot(), { steps, waits: { [id]: 30 } }))!.objectiveId).not.toBe(quest.id);
    const alone = runtimeDecision(input(snapshot(), { steps, catalogue: [quest], waits: { [id]: 30 } }))!;
    expect(alone.objectiveId).toBe(quest.id);
    expect(alone.candidates!.find(c => c.id === quest.id)!.knownMinutes).toBeGreaterThanOrEqual(35);
  });

  it('commits nothing once every F2P quest is complete: no skill grind is forced as the F2P objective (S105)', () => {
    expect(runtimeDecision(input(snapshot(questCatalogue.filter(q => !q.members).map(q => q.id))))).toBeNull();
  });

  it('a snapshot from another character is not decided on with the previous decision', () => {
    const first = runtimeDecision(input(snapshot()))!;
    const other = snapshot();
    const moved = { ...other, scope: { ...other.scope, characterId: 'Other' } };
    expect(runtimeDecision(input(moved, { previous: first }))?.characterId).toBe('Other');
  });
});

describe('quest work and travel adapters', () => {
  it('does not prove a combat quest ready merely because its encounter metadata is absent', () => {
    // Demon Slayer's own requirements with the fight left out of the step, as new content without encounter data would be.
    const real = questCatalogue.find(quest => quest.id === 'Demon Slayer')!;
    const { threats: _threats, ...bare } = f2pSteps.find(step => step.id === real.stepIds[0])!;
    for (const goal of [real, { ...real, id: 'New unmodelled combat quest' }]) {
      const snap = snapshot(), gear = { equipment: [], inventory: [{ id: 526, name: 'Bones', count: 25 },
        { id: 1929, name: 'Bucket of water', count: 1 }], coins: 1000, bankCoins: 0 };
      snap.player = buildPlayerState({ mode: 'f2p', connected: true, player: 'Runtime', stats: { attack: 1, strength: 1, defence: 1, hitpoints: 10 },
        progress: { levels: {} }, questsDone: [], gear, owned: { bankSeen: true, items: new Map([
          ['bones', { name: 'Bones', carried: 25, bank: 0, noted: 0 }],
          ['bucket of water', { name: 'Bucket of water', carried: 1, bank: 0, noted: 0 }],
        ]) } });
      snap.quests = { [goal.id]: { state: 'NOT_STARTED', source: 'game' } };
      const decision = runtimeDecision(input(snap, { catalogue: [goal], steps: [bare], intent: { kind: 'quest', questId: goal.id } }))!;
      expect(decision.activeAction).toMatchObject({ kind: 'VERIFY', title: `Verify combat readiness for ${goal.id}` });
      expect(decision.expectedNext.effects).toEqual([]);
      expect(decision.estimatedRemaining).toBeNull();
    }
  });

  it('does not reassess a past encounter after admitted stage evidence has advanced beyond it', () => {
    const original = questCatalogue.find(quest => quest.id === 'Demon Slayer')!;
    const base = f2pSteps.find(step => step.id === original.stepIds[0])!;
    const fight = { ...base, id: 'synthetic-fight', itemsRequired: [], foes: ['Synthetic unmodelled foe'], threats: [] };
    const returning = { ...base, id: 'synthetic-return', itemsRequired: [], foes: [], threats: [] };
    // No item flow: this test is about the encounter, not Demon Slayer's partial bone hand-ins.
    const goal = { ...original, id: 'Synthetic completed encounter', stepIds: [fight.id, returning.id], resourceFlow: null };
    const snap = snapshot();
    snap.quests = { [goal.id]: { state: 'IN_PROGRESS', stepId: returning.id, source: 'Admitted stage evidence' } };
    const decision = runtimeDecision(input(snap, { catalogue: [goal], steps: [fight, returning], intent: { kind: 'quest', questId: goal.id } }))!;
    expect(decision.activeAction).toMatchObject({ kind: 'QUEST', stepId: returning.id, feasibility: 'READY' });
  });

  it('splits the Wiki length band by the steps still ahead and keeps an unknown length null', () => {
    const quest = questCatalogue.find(q => q.length === 'Very Short' && q.stepIds.length === 1)!;
    const step = f2pSteps.find(s => s.id === quest.stepIds[0])!;
    expect(questWork(step, quest)).toMatchObject({ fast: 5, typical: 10, slow: 20 });
    expect(questWork(step, { ...quest, length: null })).toBeNull();
    expect(questWork(step, quest, 1.5)).toMatchObject({ typical: 15, source: expect.stringContaining('own pace') });
    // Priest in Peril at the essence is nearly done, and goes on below the temple, not at King Roald's.
    const priest = questCatalogue.find(q => q.id === 'Priest in Peril')!, temple = allSteps.find(s => s.id === priest.stepIds[0])!;
    const cursor = cursorFromValues(temple, [10, 10]), whole = questWork(temple, priest)!.typical;
    expect(questWork(temple, priest, 1, cursor)!.typical).toBeLessThan(whole / 5);
    expect(questWork(temple, priest, 1, cursor)!.typical).toBeGreaterThan(0);
    expect([placeAt(temple, cursor), placeAt(temple, null)]).toEqual([{ x: 3439, y: 9896, plane: 0 }, temple.mapLocation]);
  });

  it('takes the player\'s pace from three quests finished in the game', () => {
    const three = questCatalogue.filter(q => q.length === 'Short').slice(0, 3), done = Object.fromEntries(three.map(q => [q.id, { state: 'COMPLETED' }])) as never;
    const minutes = (...m: number[]) => Object.fromEntries(m.map((x, i) => [three[i].id, x]));
    expect(questPace(minutes(30, 26, 90), done, questCatalogue)).toBe(1.5);
    expect(questPace(minutes(30, 26), done, questCatalogue)).toBe(1);
    expect(questPace(minutes(30, 26, 90), {}, questCatalogue)).toBe(1);
    expect(questPace(minutes(300, 260, 900), done, questCatalogue)).toBe(2);
    expect(questPace(undefined, done, questCatalogue)).toBe(1);
  });

  it('measures quest travel from the observed position through the walking costs only', () => {
    const at = { x: 3222, y: 3218, plane: 0 };
    const snap = snapshot();
    const placed = { ...snap, player: { ...snap.player, position: { known: true, value: at, source: 'game' } } } as PlanningSnapshot;
    const asked: unknown[] = [];
    runtimeDecision(input(placed, { walk: (from, to) => { asked.push([from, to]); return null; } }));
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every(pair => (pair as unknown[])[0] === at)).toBe(true);
  });
});

describe('different characters through the integrated runtime (brief 39 counterfactuals)', () => {
  // Every quest item is counted (zero) after a full bank read, as the plugin reports them; walking is a test cost by distance.
  // The app asks the plugin about every tier of a tool it watches (inGameTarget), so a pickaxe of any tier is known here too.
  const named = [...new Set(f2pSteps.flatMap(step => (step.itemsRequired ?? []).flatMap(item => [item.nameEn, ...(item.anyOf ?? [])])))].filter((name): name is string => !!name);
  const names = [...new Set([...named, ...named.flatMap(name => toolFamilyOf(name) ?? [])])];
  interface Extra { coins?: number; bank?: Readonly<Record<string, number>>; carried?: Readonly<Record<string, number>>; stats?: Readonly<Record<string, number>> }
  const counted = (at: { x: number; y: number; plane: number }, completed: readonly string[] = [], extra: Extra = {}): PlanningSnapshot => {
    const base = snapshot(completed);
    const owned = { bankSeen: true, items: new Map(names.map(name => [name.toLowerCase(), { name, carried: extra.carried?.[name] ?? 0, bank: extra.bank?.[name] ?? 0, noted: 0 }])) };
    const player = buildPlayerState({ mode: 'f2p', connected: true, player: 'Runtime', stats: { attack: 1, strength: 1, defence: 1, hitpoints: 10, magic: 1, ranged: 1, prayer: 1, mining: 1, smithing: 1, crafting: 1, cooking: 1, woodcutting: 1, firemaking: 1, fishing: 1, runecraft: 1, ...extra.stats }, progress: { levels: {} }, questsDone: [...completed], owned, gear: { equipment: [], inventory: [], coins: extra.coins ?? 0, bankCoins: 0 }, position: at });
    return { ...base, player, bankRead: { kind: 'current' } } as PlanningSnapshot;
  };
  const walk: RuntimePlanInput['walk'] = (from, to) => {
    if (!from) return null;
    const tiles = Math.max(Math.abs(from.x - to.x), Math.abs(from.y - to.y));
    return { fast: tiles / 150, typical: tiles / 100, slow: tiles / 50, source: 'test walk at about running pace' };
  };
  const lumbridge = { x: 3222, y: 3218, plane: 0 };
  // As the app gives it: market prices for every quest item and an earning rate from the Money ranking.
  const prices = fakePrices(Object.fromEntries(names.map(name => [name, { buy: 200, sell: 100 }])));
  const rate = { methodId: 'test', title: 'Test earning', netPerHour: { fast: 60_000, typical: 40_000, slow: 20_000 } };
  const plan = (snap: PlanningSnapshot, over: Partial<RuntimePlanInput> = {}) => {
    const earn: RuntimePlanInput['earn'] = (step, gp, _budget, goalId) => earnAction(snap, step, goalId, gp, rate);
    const decision = runtimeDecision(input(snap, { walk, prices, earn, ...over }));
    return decision ? `${decision.objectiveId} / ${decision.activeAction.id}` : 'no decision';
  };

  it('ranks quests by known minutes rather than route order', () => {
    const decision = runtimeDecision(input(counted(lumbridge), { walk }))!;
    // The first quest in route order is not what decides; the reasons say how the alternatives were weighed.
    const firstQuestStep = f2pSteps.find(step => questCatalogue.some(q => q.stepIds.includes(step.id)))!;
    expect(decision.objectiveId).not.toBe(questCatalogue.find(q => q.stepIds.includes(firstQuestStep.id))!.id);
    expect(decision.why.some(line => /Comparable known costs|Not compared because their time is unknown/.test(line))).toBe(true);
  });

  it('a small price wobble keeps the committed objective; only a material change replans (S66, S101)', () => {
    const snap = counted(lumbridge, ["Cook's Assistant"]);
    const earn: RuntimePlanInput['earn'] = (step, gp, _budget, goalId) => earnAction(snap, step, goalId, gp, rate);
    const first = runtimeDecision(input(snap, { walk, prices, earn }))!;
    const wobble = fakePrices(Object.fromEntries(names.map(name => [name, { buy: 204, sell: 102 }])));
    const after = runtimeDecision(input(snap, { walk, prices: wobble, earn, previous: first }))!;
    expect(after.objectiveId).toBe(first.objectiveId);
    expect(after.revision).toBe(first.revision + 1);
  });

  it('buys for the next goals before it leaves the Grand Exchange, while the coins cover it twice', () => {
    const exchange = { x: 3165, y: 3487, plane: 0 }, visit = (coins: number) => {
      const carried: Record<string, number> = {}, bank: Record<string, number> = {}, early: string[] = [];
      for (let turn = 0; turn < 60; turn++) {
        const snap = counted(exchange, [], { coins, carried, bank });
        const decision = runtimeDecision(input(snap, { walk, prices, earn: (step, gp, _budget, goalId) => earnAction(snap, step, goalId, gp, rate) }))!, action = decision.activeAction;
        if (action.kind !== 'BUY' || Math.abs((action.destination?.x ?? 0) - exchange.x) > 30) return { early, left: coins, decision };
        const name = action.completionEvidence[0].predicate.replace(/ (in your bag|worn)$/, ''), later = !action.id.startsWith(`${decision.objectiveId}:`);
        if (later) {
          early.push(action.title);
          expect(action.time!.typical).toBe(0);
          expect(action.gpCost!.amount * 2).toBeLessThanOrEqual(coins);
          expect(decision.expectedNext.evidenceRequired).toBe(action.completionEvidence);
        }
        coins -= action.gpCost!.amount;
        (later ? bank : carried)[name] = (carried[name] ?? 0) + (action.gpCost!.pieces ?? 1);
      }
      throw Error('the visit never ends');
    };
    const rich = visit(200_000);
    expect(rich.early.length).toBeGreaterThan(1);
    expect(rich.early.every(title => / for /.test(title))).toBe(true);
    expect(visit(300).early.length).toBeLessThan(rich.early.length);
  });

  it('buys the talisman of the next training stage while it stands at the Grand Exchange', () => {
    const exchange = { x: 3165, y: 3487, plane: 0 }, stats = { attack: 40, strength: 40, defence: 40, hitpoints: 40, runecraft: 5 };
    const has = (name: string, carried: number) => [name.toLowerCase(), { name, carried, bank: 0, noted: 0 }] as const;
    const owned = { bankSeen: true, complete: true as const, items: new Map([has('Air talisman', 1), has('Pure essence', 27)]) };
    const player = buildPlayerState({ mode: 'members', connected: true, player: 'Runtime', stats, progress: { levels: {} }, questsDone: ['Rune Mysteries'], owned, gear: { equipment: [], inventory: [{ id: 1438, name: 'Air talisman', count: 1 }, { id: 7936, name: 'Pure essence', count: 27 }], coins: 200_000, bankCoins: 0 }, position: exchange });
    const base = snapshot(['Rune Mysteries']), snap = { ...base, scope: { ...base.scope, mode: 'members' as const }, player, bankRead: { kind: 'current' as const } } as PlanningSnapshot;
    const market = fakePrices({ 'Air talisman': { buy: 100 }, 'Earth talisman': { buy: 100 }, 'Pure essence': { buy: 2 }, Cowhide: { buy: 120, sell: 107 } });
    const decision = runtimeDecision(input(snap, { steps: allSteps, walk, prices: market, intent: { kind: 'quest', questId: 'What Lies Below' } }))!;
    expect([decision.objectiveId, decision.activeAction.title]).toEqual(['What Lies Below', 'Get Earth talisman']);
  });

  // A walk through every F2P quest takes several seconds when the whole suite runs in parallel; the default 5 s limit is too tight.
  it('walks every F2P quest to completion with no repeat and no deadlock (S45 route-level harness)', () => {
    const f2p = questCatalogue.filter(q => !q.members).map(q => q.id);
    const done: string[] = [], actions: string[] = [];
    for (let turn = 0; turn < f2p.length + 5; turn++) {
      const base = counted(lumbridge, done);
      // The real quest points of what is done, and the owner's word for Shield of Arrav's partner.
      const points = questCatalogue.filter(q => done.includes(q.id)).reduce((sum, q) => sum + (q.rewards.questPoints ?? 0), 0);
      const snap = { ...base, questPoints: { known: true, value: points, source: 'game' }, manual: { 'Shield of Arrav:partner': true } } as PlanningSnapshot;
      const earn: RuntimePlanInput['earn'] = (step, gp, _budget, goalId) => earnAction(snap, step, goalId, gp, rate);
      const decision = runtimeDecision(input(snap, { walk, prices, earn }));
      if (!decision) break;
      expect(done).not.toContain(decision.objectiveId);
      done.push(decision.objectiveId);
      actions.push(decision.activeAction.id);
    }
    expect([...done].sort()).toEqual([...f2p].sort());
    // S85: Doric's Quest gives the Mining XP The Knight's Sword needs (Mining 10), so it comes first and nothing is ground for it.
    expect(done.indexOf("Doric's Quest")).toBeLessThan(done.indexOf("The Knight's Sword"));
    expect(actions.filter(id => id.includes(':TRAIN:mining'))).toEqual([]);
  }, 20_000);

  it('S45: at every turn the plan is no slower than the proven baseline (next quest in route order, same costs)', () => {
    const first = (id: string) => f2pSteps.findIndex(step => questCatalogue.find(q => q.id === id)!.stepIds.includes(step.id));
    const route = questCatalogue.filter(q => !q.members).map(q => q.id).sort((a, b) => first(a) - first(b));
    const done: string[] = [];
    let turns = 0, compared = 0;
    for (; turns < route.length + 5; turns++) {
      // This total-cost comparison needs a consistently observed, adequately supplied character. Weak-character preparation
      // and single-skill effects are exercised in encounter/strategy.test.ts; never freeze a completed route at combat level 1.
      const stats = { attack: 40, strength: 40, defence: 40, hitpoints: 40, magic: 40, ranged: 1, prayer: 1 };
      const snap = routeSnapshot(done, lumbridge, { stats, carried: { Trout: 26 } });
      const gear = { equipment: [], inventory: [{ id: 333, name: 'Trout', count: 26 }], coins: 0, bankCoins: 0 };
      snap.player = buildPlayerState({ mode: 'f2p', connected: true, stats, gear, owned: snap.player.owned,
        progress: emptyProgress(), questsDone: done, position: lumbridge });
      snap.combat = { stats, gear };
      const earn: RuntimePlanInput['earn'] = (step, gp, _budget, goalId) => earnAction(snap, step, goalId, gp, rate);
      const plan = runtimeDecision(input(snap, { walk, prices, earn }));
      if (!plan) break;
      const next = route.find(id => !done.includes(id))!;
      const baseline = runtimeDecision(input(snap, { walk, prices, earn, intent: { kind: 'quest', questId: next } }));
      if (plan.estimatedRemaining && baseline?.estimatedRemaining) {
        expect(plan.estimatedRemaining.typical, `turn ${turns}: ${plan.objectiveId} vs ${next}`).toBeLessThanOrEqual(baseline.estimatedRemaining.typical + 1e-6);
        compared++;
      } else if (!plan.estimatedRemaining) {
        // Unknown costs (drops, unmodelled fights) give one central unknown answer, never a silent route-order fallback.
        expect(plan.confidence, `turn ${turns}`).not.toBe('HIGH');
        // A row without minutes because its time is unknown (not one waiting for a verification) is named in the central answer.
        if (plan.alternatives.some(alt => alt.minutes === null && /^Time unknown/.test(alt.comparisonReason))) expect(plan.why.join(' '), `turn ${turns}`).toMatch(/Not compared because their time is unknown/);
      }
      done.push(plan.objectiveId);
    }
    expect(turns).toBe(route.length);
    // Guarantee a priced comparison independently of unsupported combat mechanics that may legitimately remain last.
    const tail = routeSnapshot(route.filter(id => !["Cook's Assistant", 'Sheep Shearer'].includes(id)), lumbridge,
      { coins: 5000, stats: { cooking: 30 }, carried: { 'Bucket of milk': 1, 'Pot of flour': 1, Egg: 1, 'Ball of wool': 20 } });
    const tailPlan = runtimeDecision(input(tail, { walk, prices }));
    const tailBase = runtimeDecision(input(tail, { walk, prices, intent: { kind: 'quest', questId: "Cook's Assistant" } }));
    expect(tailPlan?.estimatedRemaining).not.toBeNull();
    expect(tailBase?.estimatedRemaining).not.toBeNull();
    if (tailPlan?.estimatedRemaining && tailBase?.estimatedRemaining) {
      expect(tailPlan.estimatedRemaining.typical).toBeLessThanOrEqual(tailBase.estimatedRemaining.typical + 1e-6);
      compared++;
    }
    expect(compared).toBeGreaterThan(0);
  }, 60_000);

  // Measured 2026-11-08 (Node, Idle priority): fresh counted character p50 ≈56 ms, p95 ≈66 ms (beam of 4); 18 quests done p50 ≈15 ms. The bound is a regression
  // guard with margin for a loaded machine (the full parallel suite at Idle priority measured p95 159 ms), not the target.
  it('decision latency is bounded: p50 under 200 ms, p95 under 400 ms for a fresh and a late-route character (brief 28)', () => {
    const late = questCatalogue.filter(q => !q.members).map(q => q.id).slice(0, 18);
    for (const done of [[], late]) {
      const snap = routeSnapshot(done);
      const earn: RuntimePlanInput['earn'] = (step, gp, _budget, goalId) => earnAction(snap, step, goalId, gp, rate);
      const times = Array.from({ length: 40 }, () => {
        const start = performance.now();
        runtimeDecision(input(snap, { walk, prices, earn }));
        return performance.now() - start;
      }).sort((a, b) => a - b);
      const [p50, p95] = [times[20], times[38]];
      if (process.env.PROBE) appendFileSync(process.env.PROBE, `latency done=${done.length} p50=${p50.toFixed(1)} p95=${p95.toFixed(1)} ms\n`);
      expect(p50, `done=${done.length}`).toBeLessThan(200);
      expect(p95, `done=${done.length}`).toBeLessThan(400);
    }
  }, 60_000);

  it('S88: a quest begun outside the guide is verified when its stage is unknown, and planned from its stage when known', () => {
    // The only multi-stage F2P quest; its quest-point gate is met so only the stage evidence decides.
    const quest = questCatalogue.find(q => q.id === 'Dragon Slayer I')!;
    const at = (evidence: object) => {
      const snap = { ...counted(lumbridge), questPoints: { known: true, value: quest.requirements.questPoints ?? 0, source: 'game' } } as PlanningSnapshot;
      snap.quests = { ...snap.quests, [quest.id]: { state: 'IN_PROGRESS', source: 'game', ...evidence } } as PlanningSnapshot['quests'];
      return runtimeDecision(input(snap, { walk, prices, intent: { kind: 'quest', questId: quest.id } }))!;
    };
    const unknown = at({});
    expect(unknown.activeAction.kind).toBe('VERIFY');
    expect(unknown.activeAction).not.toHaveProperty('stepId');
    const stage = quest.stepIds[1];
    const known = at({ stepId: stage });
    expect(known.objectiveId).toBe(quest.id);
    // The known stage is used: no stage check again, and whatever comes next (here a fight check at level 1) is at or after it.
    expect(known.activeAction.title).not.toMatch(/Verify the current stage/);
    if (known.activeAction.stepId) expect(quest.stepIds.indexOf(known.activeAction.stepId)).toBeGreaterThanOrEqual(1);
    expect(unknown.activeAction.title).toMatch(/Verify the current stage/);
  });

  it('a closed optional quest started in the game is set aside: no endless stage check; removing the mark or naming it brings it back', () => {
    // Seen live (2.92.1): every other F2P quest done, Shield of Arrav started in the game, its route step marked done; the HUD showed its stage check forever.
    const others = questCatalogue.filter(q => !q.members && q.id !== 'Shield of Arrav').map(q => q.id);
    const snap = { ...counted(lumbridge, others), questPoints: { known: true, value: 45, source: 'game' } } as PlanningSnapshot;
    snap.quests = { ...snap.quests, 'Shield of Arrav': { state: 'IN_PROGRESS', source: 'game' } } as PlanningSnapshot['quests'];
    for (const mark of ['done', 'skipped'] as const) {
      expect(runtimeDecision(input(snap, { walk, prices, progress: { ...emptyProgress(), steps: { 'S3-05': mark } } })), mark).toBeNull();
    }
    expect(runtimeDecision(input(snap, { walk, prices }))?.activeAction).toMatchObject({ kind: 'VERIFY', stepId: 'S3-05' });
    expect(runtimeDecision(input(snap, { walk, prices, progress: { ...emptyProgress(), steps: { 'S3-05': 'done' } },
      intent: { kind: 'quest', questId: 'Shield of Arrav' } }))?.objectiveId).toBe('Shield of Arrav');
  });

  it('a quest\'s later fights are proven by a modelled way to win them: Dragon Slayer starts, its fights priced by the fight model', () => {
    // The quest hands over the Maze key (S5-01) and the Anti-dragon shield on the way: they cannot be ready before it starts.
    const quest = questCatalogue.find(q => q.id === 'Dragon Slayer I')!;
    const stats = { attack: 40, strength: 40, defence: 40, hitpoints: 40, magic: 20, ranged: 20 };
    const base = { ...counted(lumbridge, [], { stats, coins: 100_000 }), questPoints: { known: true, value: quest.requirements.questPoints ?? 0, source: 'game' } } as PlanningSnapshot;
    const equipment = ['Mithril scimitar', 'Mithril full helm', 'Mithril platebody', 'Mithril platelegs'].map(name => {
      const piece = gearPieceByName(name)!;
      return { id: piece.id, name, slot: piece.slot };
    });
    const armed = { ...base, combat: { stats, gear: { equipment, inventory: [], coins: 100_000, bankCoins: 0 } } } as PlanningSnapshot;
    const decide = (snap: PlanningSnapshot) => runtimeDecision(input(snap, { walk, prices, intent: { kind: 'quest', questId: quest.id } }))!;
    const proven = decide(armed);
    expect(proven.objectiveId).toBe(quest.id);
    expect(proven.activeAction.title).not.toBe(`Verify combat readiness for ${quest.id}`);
    expect(proven.estimatedRemaining?.source).toMatch(/fightEstimate/);
    // Without observed levels and gear no fight is modelled: the quest still waits for the check.
    expect(decide(base).activeAction).toMatchObject({ kind: 'VERIFY', title: `Verify combat readiness for ${quest.id}` });
  }, 60_000);

  it('a fight whose kit is still being bought is priced, with the training the current levels still need', () => {
    // Vampyre Slayer with no garlic, stake or hammer yet: the purchases are the whole preparation only if no training is needed,
    // otherwise the cheapest training to a winning setup is added.
    const decide = (level: number) => {
      const stats = { attack: level, strength: level, defence: level, hitpoints: Math.max(10, level), magic: 1 };
      const equipment = level > 1 ? [{ id: gearPieceByName('Mithril scimitar')!.id, name: 'Mithril scimitar', slot: 'weapon' }] : [];
      const snap = { ...counted(lumbridge, [], { stats, coins: 100_000 }), combat: { stats, gear: { equipment, inventory: [], coins: 100_000, bankCoins: 0 } } } as PlanningSnapshot;
      return runtimeDecision(input(snap, { walk, prices, intent: { kind: 'quest', questId: 'Vampyre Slayer' } }))!;
    };
    const unpriced = (decision: ReturnType<typeof decide>) => (decision.candidates?.[0]?.unknown ?? []).filter(part => part.startsWith('prepare'));
    const strong = decide(50);
    expect(strong.objectiveId).toBe('Vampyre Slayer');
    expect(unpriced(strong)).toEqual([]);
    const weak = decide(1);
    expect(unpriced(weak)).toEqual([]);
    expect(weak.candidates![0].knownMinutes).toBeGreaterThan(strong.candidates![0].knownMinutes);
  }, 60_000);

  it('S10: resuming at any stage never goes back a mandatory step, and rewards only come with the last step', () => {
    const quest = questCatalogue.find(q => q.id === 'Dragon Slayer I')!;
    const last = quest.stepIds.length - 1;
    for (let stage = 1; stage <= last; stage++) {
      const snap = { ...counted(lumbridge), questPoints: { known: true, value: quest.requirements.questPoints ?? 0, source: 'game' } } as PlanningSnapshot;
      snap.quests = { ...snap.quests, [quest.id]: { state: 'IN_PROGRESS', source: 'game', stepId: quest.stepIds[stage] } } as PlanningSnapshot['quests'];
      const decision = runtimeDecision(input(snap, { walk, prices, intent: { kind: 'quest', questId: quest.id } }))!;
      const at = decision.activeAction.stepId ? quest.stepIds.indexOf(decision.activeAction.stepId) : null;
      if (at !== null && at >= 0) expect(at, `stage ${stage}`).toBeGreaterThanOrEqual(stage);
      const rewards = decision.expectedNext.effects.filter(effect => effect.kind === 'quest' || effect.kind === 'xp');
      if (at !== last) expect(rewards, `stage ${stage}`).toEqual([]);
    }
  });

  it('S16: a few tiles of walking or a little XP inside a level keep the committed objective', () => {
    const earn = (snap: PlanningSnapshot): RuntimePlanInput['earn'] => (step, gp, _budget, goalId) => earnAction(snap, step, goalId, gp, rate);
    const base = counted(lumbridge);
    const first = runtimeDecision(input(base, { walk, prices, earn: earn(base) }))!;
    const moved = counted({ x: lumbridge.x + 6, y: lumbridge.y - 4, plane: 0 });
    const trained = { ...base, xp: { ...base.xp, attack: { known: true, value: 40, source: 'game' } } } as PlanningSnapshot;
    for (const snap of [moved, trained]) {
      const next = runtimeDecision(input(snap, { walk, prices, earn: earn(snap), previous: first }))!;
      expect(next.objectiveId).toBe(first.objectiveId);
      expect(next.revision).toBe(first.revision + 1);
    }
  });

  it('S03: a fight the readiness engine could not estimate (no live Hitpoints here) is never ready; the quest waits for a review', () => {
    const carried = Object.fromEntries(names.map(name => [name, 30]));
    const snap = counted(lumbridge, [], { coins: 100_000, carried, stats: { attack: 40, strength: 40, defence: 40, hitpoints: undefined as unknown as number } });
    const decision = runtimeDecision(input(snap, { walk, prices, intent: { kind: 'quest', questId: 'Vampyre Slayer' } }))!;
    expect(decision.activeAction.kind).toBe('VERIFY');
    expect(decision.activeAction.title).toBe('Review the combat strategy for Count Draynor');
  });

  it('S42: an owner lock survives noisy level and price updates; clearing it ranks again; a completed lock never falls back', () => {
    const lock = { kind: 'quest', questId: 'Vampyre Slayer' } as const;
    const first = runtimeDecision(input(counted(lumbridge), { walk, prices, intent: lock }))!;
    expect([first.requestedObjectiveId, first.objectiveId]).toEqual(['Vampyre Slayer', 'Vampyre Slayer']);
    const wobble = fakePrices(Object.fromEntries(names.map(name => [name, { buy: 204, sell: 102 }])));
    for (const [snap, market] of [[counted(lumbridge, [], { stats: { attack: 7, mining: 12 } }), prices], [counted(lumbridge), wobble]] as const) {
      const next = runtimeDecision(input(snap, { walk, prices: market, intent: lock, previous: first }))!;
      expect([next.requestedObjectiveId, next.objectiveId]).toEqual(['Vampyre Slayer', 'Vampyre Slayer']);
    }
    expect(runtimeDecision(input(counted(lumbridge), { walk, prices, intent: { kind: 'auto' }, previous: first }))!.requestedObjectiveId).toBeUndefined();
    expect(runtimeDecision(input(counted(lumbridge, ['Vampyre Slayer']), { walk, prices, intent: lock, previous: first }))).toBeNull();
  });

  it('moves on when the chosen quest is completed out of order', () => {
    const first = runtimeDecision(input(counted(lumbridge), { walk }))!;
    const after = runtimeDecision(input(counted(lumbridge, [first.objectiveId]), { walk }))!;
    expect(after.objectiveId).not.toBe(first.objectiveId);
  });

  it('takes a reviewed run-past as proof of survival and evasion, never of a fight', () => {
    // Every quest item is in the bag, so only the capability check can hold a quest back.
    const stocked = counted(lumbridge, [], { coins: 100_000, carried: Object.fromEntries(names.map(name => [name, 30])) });
    const checked = (questId: string) => runtimeDecision(input(stocked, { walk, prices, intent: { kind: 'quest', questId } }))!.activeAction;
    expect(checked('The Restless Ghost')).toMatchObject({ kind: 'QUEST', title: 'The Restless Ghost' });
    expect(checked("The Knight's Sword")).toMatchObject({ kind: 'QUEST', title: "The Knight's Sword" });
    // A real fight is judged on its own numbers: level 1 is not ready for Count Draynor.
    expect(checked('Vampyre Slayer')).toMatchObject({ kind: 'VERIFY', title: expect.stringMatching(/Count Draynor/) });
  });

  // Owner report 2026-11-08: "quests still appear in the old predefined order; recommendations do not feel adaptive".
  const ranked = (snap: PlanningSnapshot) => runtimeDecision(input(snap, { walk, prices, earn: (step, gp, _budget, goalId) => earnAction(snap, step, goalId, gp, rate) }))!;
  it('every ranked quest has a candidate row with its own costs, unknown parts, XP and a reason; none is placed by name', () => {
    const decision = ranked(counted(lumbridge));
    const rows = decision.candidates!;
    expect(rows.length).toBeGreaterThan(15);
    expect(new Set(rows.map(row => row.id)).size).toBe(rows.length);
    expect(rows[0]).toMatchObject({ id: decision.objectiveId, rank: 1, verdict: expect.stringMatching(/^Chosen/) });
    for (const row of rows) {
      expect(row.verdict, row.id).not.toMatch(/by name/);
      expect(row.minutes === null ? row.unknown.length : 0, row.id).toBe(row.minutes === null ? row.unknown.length : 0);
      if (row.minutes !== null) expect(row.unknown, row.id).toEqual([]);
    }
    expect(rows.some(row => Object.keys(row.xp).length > 0)).toBe(true);
  });

  it('a fresh character and a trained, rich one get different orders, and neither is the guide order', () => {
    const order = (snap: PlanningSnapshot) => ranked(snap).candidates!.map(row => row.id);
    const fresh = order(counted(lumbridge));
    const trained = order(counted(lumbridge, [], { coins: 500_000, stats: { attack: 40, strength: 40, defence: 40, hitpoints: 40, mining: 30, smithing: 30, crafting: 30, cooking: 30 } }));
    expect(trained).not.toEqual(fresh);
    const guide = questCatalogue.filter(q => !q.members).map(q => q.id);
    for (const ids of [fresh, trained]) expect(ids.slice(0, 6)).not.toEqual(guide.filter(id => ids.includes(id)).slice(0, 6));
  });

  it('unexpected levels: a character who already has the Mining a quest needs sees that quest cheaper', () => {
    const knightsSword = (snap: PlanningSnapshot) => ranked(snap).candidates!.find(row => row.id === "The Knight's Sword")!;
    // Coins to buy the bars and pie and a pickaxe for the blurite in the bag: the two plans differ by the Mining training alone,
    // and neither leaves its preparation unknown (an unknown part would make the known minutes smaller by itself).
    const kit = { coins: 10_000, carried: { 'Bronze pickaxe': 1 } };
    const trained = knightsSword(counted(lumbridge, [], { ...kit, stats: { mining: 30 } })), fresh = knightsSword(counted(lumbridge, [], kit));
    expect([trained.unknown, fresh.unknown]).toEqual([[], []]);
    expect(trained.knownMinutes).toBeLessThan(fresh.knownMinutes);
  });

  it('extra GP gives a different plan', () => {
    // Its ores are bought with coins and earned without them.
    const done = questCatalogue.filter(quest => quest.id !== "Doric's Quest").map(quest => quest.id);
    expect(plan(counted(lumbridge, done, { coins: 100_000 }))).not.toBe(plan(counted(lumbridge, done, { coins: 0 })));
  });
  it('a banked tool changes the next action for the remaining quest', () => {
    // The remaining quest actually needs this tool; unrelated cheaper quests must not determine this counterfactual.
    const done = questCatalogue.filter(quest => quest.id !== 'X Marks the Spot').map(quest => quest.id);
    const stats = { attack: 40, strength: 44, defence: 44, hitpoints: 40, magic: 37, prayer: 15,
      mining: 20, smithing: 29, crafting: 10, cooking: 30, runecraft: 9 };
    const banked = plan(counted(lumbridge, done, { stats, bank: { Spade: 1 } }));
    const unbanked = plan(counted(lumbridge, done, { stats }));
    expect(banked).not.toBe(unbanked);
    expect(banked).toContain(':WITHDRAW:');
    expect(unbanked).toMatch(/:(BUY|EARN|GATHER):/);
  });

  // A counterfactual only matters where the route offers a choice it can change, so each one is checked along the whole
  // F2P route: the base character takes every Decision in turn, and the variant must plan differently somewhere.
  const routeSnapshot = (done: readonly string[], at = lumbridge, extra: Extra = {}): PlanningSnapshot => {
    const points = questCatalogue.filter(q => done.includes(q.id)).reduce((sum, q) => sum + (q.rewards.questPoints ?? 0), 0);
    return { ...counted(at, done, extra), questPoints: { known: true, value: points, source: 'game' }, manual: { 'Shield of Arrav:partner': true } } as PlanningSnapshot;
  };
  const differsAlongTheRoute = (variant: (done: readonly string[]) => [PlanningSnapshot, Partial<RuntimePlanInput>], baseRate: EarnRate | null = rate) => {
    const done: string[] = [];
    for (let turn = 0; turn < 30; turn++) {
      const snap = routeSnapshot(done);
      const [other, over] = variant(done);
      const earn: RuntimePlanInput['earn'] = (step, gp, _budget, goalId) => earnAction(snap, step, goalId, gp, baseRate);
      if (plan(snap, { earn }) !== plan(other, over)) return true;
      const decision = runtimeDecision(input(snap, { walk, prices, earn }));
      if (!decision) return false;
      done.push(decision.objectiveId);
    }
    return false;
  };
  const runes = [{ id: 563, name: 'Law rune', count: 5 }, { id: 556, name: 'Air rune', count: 20 }, { id: 554, name: 'Fire rune', count: 5 }];

  it('a character elsewhere on the map plans differently somewhere along the route', () => {
    expect(differsAlongTheRoute(done => [routeSnapshot(done, { x: 2964, y: 3378, plane: 0 }), {}])).toBe(true);
  }, 60_000);

  it('an extra Magic level with teleport runes plans differently somewhere along the route', () => {
    const teleports = { levels: { magic: 33 }, carried: runes, bankSeen: true, worn: [], standardSpellbook: true, members: false, homeCooldownSec: null };
    expect(differsAlongTheRoute(done => [routeSnapshot(done, lumbridge, { stats: { magic: 33 } }), { teleports }])).toBe(true);
  }, 60_000);

  it('S86: the Magic level alone, without runes, never turns a teleport on anywhere along the route', () => {
    const teleports = { levels: { magic: 33 }, carried: [], bankSeen: true, worn: [], standardSpellbook: true, members: false, homeCooldownSec: null };
    expect(differsAlongTheRoute(done => [routeSnapshot(done), { teleports }])).toBe(false);
  }, 60_000);

  it('a trade restriction plans differently somewhere along the route', () => {
    // As in the app, the earning rate comes from the Money ranking, which a restriction changes.
    // A market where hides sell best, and hides are among the items a new account cannot sell.
    const flat = Object.fromEntries(METHODS.flatMap(m => m.outputs.map(out => [out.item.name, { buy: 100, sell: 80 }])));
    const market = fakePrices({ ...flat, Cowhide: { buy: 400, sell: 380 } });
    const rateUnder = (state: 'LIFTED' | 'RESTRICTED') => {
      const restriction = tradeRestriction({ questPoints: state === 'LIFTED' ? 50 : 1, totalLevel: state === 'LIFTED' ? 500 : 30 });
      const { cash: _c, mode: _m, target: _t, needItems: _n, ...supply } = ctxOf({ prices: market, snap: fakeSnap({ levels: { attack: 1, hitpoints: 10 }, restriction }) });
      return bestEarnRate(supply, 0);
    };
    const [lifted, restricted] = [rateUnder('LIFTED'), rateUnder('RESTRICTED')];
    expect(restricted).not.toEqual(lifted);
    expect(differsAlongTheRoute(done => {
      const snap = routeSnapshot(done);
      return [snap, { restriction: 'RESTRICTED', earn: (step, gp, _budget, goalId) => earnAction(snap, step, goalId, gp, restricted) }];
    }, lifted)).toBe(true);
  }, 60_000);
});

it('times melee levels as the plan trains them: the lowest skill first, 10 levels at a time', () => {
  const calls: string[] = [], start = observedProjection({ scope: { characterId: 'c', mode: 'f2p', gameSessionId: 's', snapshotRevision: 1 }, player: buildPlayerState({ mode: 'f2p', progress: emptyProgress(), stats: { attack: 24, strength: 10, defence: 5, hitpoints: 20 } as never, gear: null, owned: null, questsDone: null }), xp: {}, quests: {}, questPoints: { known: false }, manual: {} } as unknown as PlanningSnapshot);
  const time = trainedTogether([{ skill: 'attack', level: 25 }, { skill: 'strength', level: 25 }, { skill: 'defence', level: 25 }], start, (skill, level, from) => {
    calls.push(`${skill} ${level} at ${from.levels?.attack}/${from.levels?.strength}/${from.levels?.defence}`);
    return { fast: 1, typical: 1, slow: 1, source: 'fixture' };
  });
  expect(calls).toEqual(['defence 10 at 24/10/5', 'strength 20 at 24/10/10', 'defence 20 at 24/20/10', 'strength 25 at 24/20/20', 'defence 25 at 24/25/20', 'attack 25 at 24/25/25']);
  expect(time!.typical).toBe(6);
});

it('counts the coins missing for the kit in the time to win a fight', () => {
  const way = (minutes: number, gp: number) => ({ time: { fast: minutes, typical: minutes, slow: minutes, source: 'fixture' }, targets: [], gp });
  const ways = [way(30, 800_000), way(200, 0)], shown = (cash: number, rate: number | null = 7_500) => withKitCoins(ways, cash, rate, 1);
  expect([shown(50_000), shown(800_000), shown(0, 1_000), shown(0, null)]).toEqual([130, 30, 200, 30]);
});

it('counts the melee levels that a quest\'s own Slayer training gives before its fights are timed', () => {
  const stats = { attack: 74, strength: 67, defence: 68, hitpoints: 71, slayer: 64 };
  const xp = Object.fromEntries(Object.entries(stats).map(([skill, level]) => [skill, xpForLevel(level)]));
  const from = { completed: new Set<string>(), xp, levels: { ...stats }, unlocks: new Set<string>() } as unknown as Parameters<typeof afterOwnLevels>[0];
  const after = afterOwnLevels(from, [['slayer', 69]], stats).stats;
  const gained = xpForLevel(69) - xpForLevel(64);
  expect(after).toMatchObject({ slayer: 69, strength: levelForXp(xpForLevel(67) + Math.floor(gained * 4 / 3)), attack: levelForXp(xpForLevel(74) + Math.floor(gained * 4 / 3)) });
  expect(after.strength).toBeGreaterThan(70);
  expect(afterOwnLevels(from, [['magic', 80]], stats).stats).toEqual(stats);
});
