import { describe, expect, it } from 'vitest';
import { buildPlayerState } from '../player/playerState';
import { observedProjection, projectSuccess, decide } from './decision';
import { projectedTrainingState, projectResources } from './resources';
import type { ExpectedEffect, Minutes, ObjectiveEvaluation, PlannerModel, PlanningSnapshot, ResourceChange } from './contracts';
import { nameKey } from '../items/itemKey';
import { noTime } from './cost';

/** A branch that lost the worn sword trains without it: not worn, not carried, never resurrected. */
function trainsWithoutSword(state: ReturnType<typeof projectedTrainingState>) {
  expect(state).not.toBeNull();
  expect(Object.values(state!.equipment)).not.toContain('Bronze shortsword');
  expect(state!.equipmentItems?.some((item) => nameKey(item.name) === 'bronze shortsword') ?? false).toBe(false);
  expect(state!.owned?.items.get('bronze shortsword')?.carried ?? 0).toBe(0);
}

function snapshot(bankSeen = true): PlanningSnapshot {
  return { scope: { characterId: 'fixture', mode: 'f2p', gameSessionId: 'login', snapshotRevision: 1 }, quests: {}, xp: {}, manual: {},
    questPoints: { known: true, value: 0, source: 'game' },
    player: buildPlayerState({ mode: 'f2p', connected: true, player: 'Fixture', progress: { levels: {} }, stats: {}, questsDone: [],
      owned: { bankSeen, items: new Map([['bucket', { name: 'Bucket', carried: 1, noted: 1, bank: bankSeen ? 2 : undefined }]]) },
      gear: { coins: 50, bankCoins: bankSeen ? 50 : null, equipment: [{ id: 1277, name: 'Bronze shortsword', slot: 'weapon', count: 1 }], inventory: [] } }) };
}
const change = (gp = 0, items: ResourceChange['items'] = []): ResourceChange => ({ gp, items, source: 'Synthetic resolved physical allocation' });
const effect = (c: ResourceChange): ExpectedEffect => ({ kind: 'resources', change: c, afterSuccessOnly: true });
const minute = (typical: number): Minutes => ({ typical, fast: typical, slow: typical, source: 'Synthetic full-trip model' });

describe('conditional resource accounting', () => {
  it('retires only unmodelled item exchanges, without preserving worn proof or converting unknown stock into confirmed absence', () => {
    const observed = snapshot(), start = observedProjection(observed);
    const after = projectSuccess(start, [effect({ ...change(0), unknownItems: ['Bucket', 'Bronze shortsword'] })]);
    expect(after.resources?.items.bucket).toEqual({ floor: 0, complete: false });
    expect(after.resources?.items['bronze shortsword']).toEqual({ floor: 0, complete: false });
    expect(after.resources?.worn?.['bronze shortsword']).toBe(0);
    expect(after.resources?.gp).toEqual(start.resources?.gp);
    trainsWithoutSword(projectedTrainingState(observed, after));
    const received = projectSuccess(after, [effect(change(0, [{ name: 'Bucket', delta: 1 }]))]);
    expect(received.resources?.items.bucket).toEqual({ floor: 1, complete: false });
    expect(projectSuccess(after, [effect(change(0, [{ name: 'Bucket', delta: -1 }]))]).invalidResources).toBe(true);
    expect(start.resources?.items.bucket).toEqual({ floor: 4, complete: true });
    for (const name of ['', 'Coins']) expect(projectResources(start.resources!, [{ ...change(0), unknownItems: [name] }])).toBeNull();
  });

  it('raises an uncertain item to the count a quest ends holding, never lowering a larger proven stock', () => {
    const start = observedProjection(snapshot()).resources!;
    const held = (name: string) => projectResources(start, [change(0, [{ name, delta: 0, uncertain: true, atLeast: 1 }])])!.items[nameKey(name)];
    expect(held('Dramen staff')).toEqual({ floor: 1, complete: false });
    expect(held('Bucket')).toEqual({ floor: 4, complete: false });
    expect(projectResources(start, [change(0, [{ name: 'Bucket', delta: 0, atLeast: -1 }])])).toBeNull();
  });
  it('weakens only an uncertain item total, preserving its proven stock, other items and cash without later restoring certainty', () => {
    const start = observedProjection(snapshot()).resources!;
    const partial = projectResources(start, [change(0, [{ name: 'Bucket', delta: 0, uncertain: true }])])!;
    expect(partial.items.bucket).toEqual({ floor: 4, complete: false });
    expect(partial.gp).toEqual(start.gp);
    expect(partial.items['bronze shortsword']).toEqual(start.items['bronze shortsword']);
    expect(projectResources(partial, [change(0, [{ name: 'Bucket', delta: 1 }])])?.items.bucket).toEqual({ floor: 5, complete: false });
    expect(start.items.bucket).toEqual({ floor: 4, complete: true });
    expect(projectResources(start, [change(0, [{ name: 'Bucket', delta: -5, uncertain: true }])])).toBeNull();
  });

  it('times training with the coins held now when a quest without a modelled cost is done first', () => {
    // Slayer to 74 took 86 h now and 106 h after any other quest, so a quest of 100 h went before dozens of half an hour.
    const observed = snapshot();
    observed.player.coins = { bag: { known: true, value: 80_000, source: 'game' }, bank: { known: true, value: 0, source: 'game' } };
    const start = observedProjection(observed);
    const after = projectSuccess(start, [{ kind: 'resources-unknown', source: 'fixture', afterSuccessOnly: true }]);
    expect(after.resources!.gp).toEqual({ floor: 0, complete: false });
    expect(projectedTrainingState(observed, after)!.coins.bag).toMatchObject({ value: 10_000 }); // 80,000 by powers of ten;
  });

  it('times training the same before and after a quest: missing stock is unknown, never proven empty', () => {
    // Herblore 64 to 70 took 1.5 h now and 11 h after any other quest, so Song of the Elves (36 h) went first.
    const observed = snapshot(), start = observedProjection(observed);
    const after = projectSuccess(start, [{ kind: 'resources-unknown', source: 'fixture', afterSuccessOnly: true }]);
    for (const branch of [start, after]) expect([...projectedTrainingState(observed, branch)!.owned!.items.values()].filter(row => row.bank !== undefined)).toEqual([]);
    // Another branch with the same stock shares its item map, so the rate caches read it once.
    const items = (branch: typeof start) => projectedTrainingState(observed, branch)!.owned!.items;
    expect(items(projectSuccess(start, []))).toBe(items(start));
    expect(projectedTrainingState(observed, start)!.coins).toEqual(projectedTrainingState(observed, after)!.coins);
  });

  it('costs training from conditional stock and cash without counting worn stock twice or equipping future purchases', () => {
    const observed = snapshot(), start = observedProjection(observed);
    const acquired = projectSuccess(start, [effect(change(-40, [{ name: 'Amulet of accuracy', delta: 1 }]))]);
    const cost = projectedTrainingState(observed, acquired)!;
    expect(acquired.resources!.gp.floor).toBe(60);
    expect(cost.coins.bag).toMatchObject({ value: 0 }); // less than 1,000 counts as 0
    expect(cost.owned?.items.get('bronze shortsword')?.carried).toBe(0);
    expect(cost.equipment).toBe(observed.player.equipment);
    expect(cost.equipmentItems).toBe(observed.player.equipmentItems);
    expect(cost.owned?.items.get('amulet of accuracy')?.carried).toBe(1);
    expect(Object.values(cost.equipment)).not.toContain('Amulet of accuracy');
    expect(projectedTrainingState(observed, acquired)).toBe(cost);
    const lostKit = projectSuccess(acquired, [effect(change(0, [{ name: 'Bronze shortsword', delta: -1 }]))]);
    trainsWithoutSword(projectedTrainingState(observed, lostKit));
    expect(observed.player.coins.bag).toMatchObject({ value: 50 });
    expect(observed.player.owned?.items.get('amulet of accuracy')).toBeUndefined();
  });
  it('never treats a same-name replacement as the original worn item, even in an atomic exchange', () => {
    const observed = snapshot(), start = observedProjection(observed);
    const replaced = projectSuccess(start, [effect(change(0, [{ name: 'Bronze shortsword', delta: -1 }])),
      effect(change(0, [{ name: 'Bronze shortsword', delta: 1 }]))]);
    expect(replaced.resources?.items['bronze shortsword'].floor).toBe(1);
    expect(replaced.resources?.worn?.['bronze shortsword']).toBe(0);
    trainsWithoutSword(projectedTrainingState(observed, replaced));
    const exchanged = projectResources(start.resources!, [change(0, [{ name: 'Bronze shortsword', delta: -1 }, { name: 'Bronze shortsword', delta: 1 }])])!;
    expect(exchanged.worn?.['bronze shortsword']).toBe(0);
    const spare = projectSuccess(start, [effect(change(0, [{ name: 'Bronze shortsword', delta: 1 }])),
      effect(change(0, [{ name: 'Bronze shortsword', delta: -1 }]))]);
    expect(spare.resources?.worn?.['bronze shortsword']).toBe(1); // A known unworn spare is spent before the original worn unit.
    expect(projectedTrainingState(observed, spare)).not.toBeNull();
    expect(start.resources?.worn?.['bronze shortsword']).toBe(1);
  });

  it('does not carry unmodelled macro consumption into later spending, while retaining a subsequent direct cash reward as a lower bound', () => {
    const observed = snapshot(), start = observedProjection(observed);
    const unknown: ExpectedEffect = { kind: 'resources-unknown', source: 'Synthetic unmodelled quest flow', afterSuccessOnly: true };
    const after = projectSuccess(start, [unknown, effect(change(50))]);
    expect(after.resources?.items.bucket).toEqual({ floor: 0, complete: false });
    expect(after.resources?.gp).toEqual({ floor: 50, complete: false });
    expect(projectSuccess(after, [effect(change(-51))]).invalidResources).toBe(true);
    expect(projectSuccess(start, [effect(change(-101)), unknown, effect(change(200))]).invalidResources).toBe(true);
    expect(start.resources?.items.bucket).toEqual({ floor: 4, complete: true });
    expect(observed.player.coins.bag).toMatchObject({ value: 50 });
  });
  it('keeps a carried quest-given item (a Dramen staff) through unmodelled consumption, but never supplies', () => {
    const start = observedProjection(snapshot());
    const owned = { ...start, resources: projectResources(start.resources!, [change(0, [{ name: 'Dramen staff', delta: 1 }])])! };
    const after = projectSuccess(owned, [{ kind: 'resources-unknown', source: 'Synthetic unmodelled fight', afterSuccessOnly: true }]);
    expect(after.resources?.items['dramen staff']).toEqual({ floor: 1, complete: false });
    expect(after.resources?.items.bucket).toEqual({ floor: 0, complete: false });
  });
  it('keeps a single worn piece through unmodelled consumption unless the objective names it', () => {
    const observed = snapshot(), start = observedProjection(observed);
    const unknown = (items?: string[]): ExpectedEffect => ({ kind: 'resources-unknown', source: 'Synthetic unmodelled quest flow', afterSuccessOnly: true, ...(items ? { items } : {}) });
    const after = projectSuccess(start, [unknown()]);
    expect(after.resources?.items['bronze shortsword']).toEqual({ floor: 1, complete: false });
    expect(projectedTrainingState(observed, after)).not.toBeNull();
    const handedIn = projectSuccess(start, [unknown(['Bronze shortsword'])]);
    expect(handedIn.resources?.worn?.['bronze shortsword']).toBeUndefined();
    trainsWithoutSword(projectedTrainingState(observed, handedIn));
    // A second unmodelled quest shares the stock of the first, unless it names what was kept.
    expect(projectSuccess(after, [unknown()]).resources).toBe(after.resources);
    expect(projectSuccess(after, [unknown(['Bronze shortsword'])]).resources?.items['bronze shortsword'].floor).toBe(0);
  });
  it('keeps exact named stock, worn quantities and money separate from observed state', () => {
    const observed = snapshot(), start = observedProjection(observed);
    expect(start.resources?.items.bucket).toEqual({ floor: 4, complete: true });
    expect(start.resources?.items['bronze shortsword']).toEqual({ floor: 1, complete: false });
    expect(start.resources?.gp).toEqual({ floor: 100, complete: true });
    const after = projectSuccess(start, [effect(change(-60, [{ name: 'Bucket', delta: -3 }]))]);
    expect(after.resources?.items.bucket.floor).toBe(1);
    expect(after.resources?.gp.floor).toBe(40);
    expect(start.resources?.items.bucket.floor).toBe(4);
    expect(start.resources?.gp.floor).toBe(100);
    expect(observed.player.owned?.items.get('bucket')?.bank).toBe(2);
    expect(observed.player.coins.bag).toMatchObject({ value: 50 });
  });
  it('does not spend the same stock or GP in two hypothetical objectives', () => {
    const start = observedProjection(snapshot());
    const after = projectSuccess(start, [effect(change(-60, [{ name: 'Bucket', delta: -3 }]))]);
    expect(projectSuccess(after, [effect(change(-60))]).invalidResources).toBe(true);
    expect(projectSuccess(after, [effect(change(0, [{ name: 'Bucket', delta: -2 }]))]).invalidResources).toBe(true);
    const acquired = projectSuccess(after, [effect(change(0, [{ name: 'Bucket', delta: 1 }]))]);
    expect(projectSuccess(acquired, [effect(change(0, [{ name: 'Bucket', delta: -2 }]))]).resources?.items.bucket.floor).toBe(0);
  });
  it('preserves unread balances as lower bounds even after a conditional purchase or reward', () => {
    const start = observedProjection(snapshot(false));
    expect(start.resources?.items.bucket).toEqual({ floor: 2, complete: false });
    expect(start.resources?.gp).toEqual({ floor: 50, complete: false });
    const after = projectSuccess(start, [effect(change(20, [{ name: 'Untracked item', delta: 1 }]))]);
    expect(after.resources?.items['untracked item']).toEqual({ floor: 1, complete: false });
    expect(after.resources?.gp).toEqual({ floor: 70, complete: false });
    expect(projectSuccess(start, [effect(change(0, [{ name: 'Untracked item', delta: -1 }]))]).invalidResources).toBe(true);
  });
  it('applies transactions atomically, validates units and never treats a named coin stack as a second cash pool', () => {
    const start = observedProjection(snapshot()).resources!;
    for (const c of [change(NaN), change(.5), change(-101), change(0, [{ name: 'Bucket', delta: -5 }]),
      change(0, [{ name: 'Coins', delta: 5 }]), { ...change(), destination: { x: 3000, y: 3000, plane: 4 } }]) {
      expect(projectResources(start, [c])).toBeNull();
    }
    expect(projectResources(start, [change(-5), change(-100)])).toBeNull();
    expect(projectResources(start, [change(0, [{ name: 'Unowned input', delta: -1 }, { name: 'Unowned input', delta: 2 }])])).toBeNull();
    expect(start.gp.floor).toBe(100);
    const combined = projectResources(start, [change(0, [{ name: 'Bucket', delta: -3 }, { name: 'bucket', delta: 1 }])]);
    expect(combined?.items.bucket.floor).toBe(2);
  });
  it('retains the conditional end position and does not award a quest reward twice', () => {
    const start = observedProjection(snapshot());
    const effects: ExpectedEffect[] = [{ kind: 'quest', questId: 'Synthetic quest', afterSuccessOnly: true },
      effect({ ...change(100), destination: { x: 3000, y: 3200, plane: 0 } })];
    const after = projectSuccess(start, effects);
    expect(after.resources?.gp.floor).toBe(200);
    expect(after.resources?.position).toEqual({ x: 3000, y: 3200, plane: 0 });
    expect(projectSuccess(after, effects)).toBe(after);
    expect(start.resources?.position).toBeNull();
  });
  it('rejects a cheap-looking branch with uncosted shortages instead of publishing an impossible action', () => {
    const evaluation = (id: string): ObjectiveEvaluation => ({ objectiveId: id,
      activeAction: { id, kind: 'QUEST', goalId: id, title: id, feasibility: 'READY', prerequisites: [],
        completionEvidence: [{ source: 'fixture', snapshotRevision: 1, predicate: 'Completed in game' }],
        expectedEffects: [], time: minute(1), gpCost: null, sourceIds: ['fixture'], reasons: ['fixture'] },
      effects: [effect(change(id === 'overspend' ? -101 : -50))], confidence: 'HIGH', hardBlocked: false,
      cost: { prepare: noTime(), travel: noTime(), work: minute(id === 'overspend' ? 1 : 5), banking: noTime(), exchange: noTime(), switching: noTime() } });
    const model: PlannerModel = { objectiveIds: ['overspend', 'feasible'], evaluate: evaluation, remaining: () => noTime() };
    expect(decide(snapshot(), model)?.objectiveId).toBe('feasible');
  });
});
