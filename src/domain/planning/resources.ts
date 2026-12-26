import { nameKey } from '../items/itemKey';
import { currentBankView, heldExact, withYou, wornItemsOf } from '../player/playerState';
import { countWorn } from '../items/equipmentCount';
import type { PlayerState } from '../player/playerState';
import { levelForXp } from '../player/xp';
import { liquidOf } from '../economy/funding/snapshot';
import type { ConditionalResources, PlanningSnapshot, Projection, ResourceChange, ResourceQuantity } from './contracts';
import { acceptsDecision } from './scope';

const validCount = (value: number) => Number.isSafeInteger(value) && value >= 0;
const validQuantity = (value: ResourceQuantity) => validCount(value.floor) && typeof value.complete === 'boolean';
const unread = (): ResourceQuantity => ({ floor: 0, complete: false });
// Branches that only add levels or quests keep their resources, so they share one map; nobody changes it.
const itemMaps = new WeakMap<ConditionalResources, NonNullable<PlayerState['owned']>['items']>();
const stocks = new Map<string, NonNullable<PlayerState['owned']>['items']>();
const calculatorCache = new WeakMap<Projection, { snapshot: PlanningSnapshot; state: PlayerState }>();
const trainingCache = new WeakMap<Projection, { snapshot: PlanningSnapshot; state: PlayerState | null }>();
let calculatorRevision = 0;

/** Total-stock input for procurement pricing only. Never use for combat rates, live readiness, location proof, saves or bridge payloads. */
export function projectedProcurementState(snapshot: PlanningSnapshot, projection: Projection): PlayerState | null {
  if (!projection.scope || !acceptsDecision(snapshot.scope, projection.scope) || projection.invalidResources || !projection.resources) return null;
  const cached = calculatorCache.get(projection);
  if (cached?.snapshot === snapshot) return cached.state;
  const { resources } = projection;
  let items = itemMaps.get(resources);
  if (!items) {
    if (!validQuantity(resources.gp) || Object.values(resources.items).some(quantity => !validQuantity(quantity))) return null;
    items = new Map(Object.entries(resources.items).map(([name, quantity]) => [nameKey(name), {
      name, carried: quantity.floor, noted: 0, ...(quantity.complete ? { bank: 0 } : {}),
    }]));
    itemMaps.set(resources, items);
  }
  const levels = { ...snapshot.player.levels };
  for (const [skill, floor] of Object.entries(projection.levels ?? {})) {
    if (Number.isInteger(floor) && floor >= 1 && floor <= 99) levels[skill] = { known: true, value: floor, source: 'profile' };
  }
  for (const [skill, xp] of Object.entries(projection.xp)) if (validCount(xp) && xp <= 200_000_000) {
    levels[skill] = { known: true, value: levelForXp(xp), source: 'profile' };
  }
  const state: PlayerState = { ...snapshot.player, levels, manual: {},
    // Total physical quantities only. Their bag/bank locations are intentionally unavailable to execution.
    equipment: {}, equipmentItems: [], equipmentKnown: false, owned: { bankSeen: true, items, ...(resources.complete ? { complete: true as const } : {}) }, bankSeen: true,
    coins: { bag: { known: true, value: resources.gp.floor, source: 'profile' },
      bank: resources.gp.complete ? { known: true, value: 0, source: 'profile' } : { known: false } },
    quests: snapshot.player.quests.known ? { known: true, value: [...new Set([...snapshot.player.quests.value, ...projection.completed])], source: 'profile' } : snapshot.player.quests,
    position: resources.position ? { known: true, value: resources.position, source: 'profile' } : { known: false },
    fingerprint: `${snapshot.player.fingerprint}:conditional-cost:${++calculatorRevision}` };
  calculatorCache.set(projection, { snapshot, state });
  return state;
}

const stockCache = new WeakMap<ConditionalResources, { snapshot: PlanningSnapshot; lost: ReadonlySet<string>; shared: NonNullable<PlayerState['owned']>['items'] }>();
/** The unworn items of a branch and the worn ones it lost; branches that only add levels keep their resources, so they share one. */
function trainingStock(snapshot: PlanningSnapshot, resources: ConditionalResources, stock: PlayerState) {
  const cached = stockCache.get(resources);
  if (cached?.snapshot === snapshot) return cached;
  const worn = wornItemsOf(snapshot.player);
  // No stock counts as proven empty: a player with 77 gp got 1.5 h for Herblore 64 to 70 by a method nobody could fund, and it took 11 h.
  const items = new Map([...stock.owned?.items ?? []].map(([key, { bank: _bank, ...item }]) => [key, item]));
  const lost = new Set<string>();
  for (const key of new Set(worn?.map(item => nameKey(item.name)) ?? [])) {
    const amount = countWorn(worn, name => nameKey(name) === key).count;
    const row = items.get(key);
    // The branch no longer proves this worn kit survived (a quest may hand it in): train without it, never resurrect it
    // or equip a future purchase.
    if (!row || row.carried < amount || (resources.worn?.[key] ?? 0) < amount) {
      lost.add(key);
      if (row) items.set(key, { ...row, carried: Math.max(0, row.carried - amount) });
      continue;
    }
    items.set(key, { ...row, carried: row.carried - amount });
  }
  // The rate caches keep their texts by item map, so branches with the same stock share one.
  const text = [...items].map(([key, item]) => `${key}:${item.carried}`).join(';');
  const shared = stocks.get(text) ?? items;
  if (stocks.size > 50) stocks.clear(); // 0.8 MB each with its cached texts: 2,000 ran the full route out of memory
  stocks.set(text, shared);
  const out = { snapshot, lost, shared };
  stockCache.set(resources, out);
  return out;
}

/**
 * Training-cost input: conditional stock/cash/stats with only the original observed worn kit. Never executable readiness.
 * Coins of a branch are unknown once a quest without a modelled cost is done: today's coins count then, as nothing says they were spent.
 * With 0 coins, Slayer to 74 took 106 h after any other quest and 86 h now, so the longest goal went first.
 */
export function projectedTrainingState(snapshot: PlanningSnapshot, projection: Projection): PlayerState | null {
  const cached = trainingCache.get(projection);
  if (cached?.snapshot === snapshot) return cached.state;
  const stock = projectedProcurementState(snapshot, projection), cash = liquidOf(snapshot.player);
  if (!stock) return null;
  const { gp } = projection.resources!, held = gp.complete ? gp.floor : Math.max(cash.amount ?? 0, gp.floor);
  // shortcut: coins count by powers of ten, less than 1,000 as 0. With the exact sum each purchase renewed every forecast and early Members
  // plans took 1.7 times as long; use finer steps once forecasts are reused by what they read.
  const value = held < 1000 ? 0 : 10 ** Math.floor(Math.log10(held)), read = stock.coins.bank.known || cash.amount !== null;
  const coins: PlayerState['coins'] = { bag: { known: true, value, source: 'profile' }, bank: read ? { known: true, value: 0, source: 'profile' } : stock.coins.bank };
  const { lost, shared } = trainingStock(snapshot, projection.resources!, stock);
  const keep = (name: string) => !lost.has(nameKey(name));
  const state: PlayerState = { ...stock, coins,
    equipment: lost.size ? Object.fromEntries(Object.entries(snapshot.player.equipment).filter(([, name]) => keep(name))) : snapshot.player.equipment,
    equipmentItems: lost.size ? snapshot.player.equipmentItems?.filter(item => keep(item.name)) : snapshot.player.equipmentItems,
    equipmentKnown: snapshot.player.equipmentKnown, owned: { bankSeen: true, items: shared } };
  trainingCache.set(projection, { snapshot, state });
  return state;
}

/** Seed search from physical observations, with lower bounds when the bank/row was not read. No allocation is duplicated here. */
export function observedResources(snapshot: PlanningSnapshot): ConditionalResources {
  const player = currentBankView(snapshot.player);
  const names = new Set([...[...player.owned?.items.values() ?? []].map(item => item.name), ...Object.values(player.equipment)]);
  const items = Object.fromEntries([...names].flatMap(name => {
    if (nameKey(name) === 'coins') return []; // Cash has one pool, never an additional item balance.
    const held = heldExact(player, name);
    const floor = (held.total ?? ((held.bag ?? 0) + held.noted + (held.bank ?? 0))) - (held.bag ?? 0) + withYou(held);
    return validCount(floor) ? [[nameKey(name), { floor, complete: held.bank !== null }]] : [];
  }));
  const cash = liquidOf(player);
  const cashKnown = cash.amount !== null && validCount(cash.amount);
  const worn = wornItemsOf(player);
  const surviving = worn ? Object.fromEntries([...new Set(worn.map(item => nameKey(item.name)))].map(key => [key,
    countWorn(worn, name => nameKey(name) === key).count])) : null;
  return { ...(player.owned?.complete && player.owned.bankSeen ? { complete: true as const } : {}), items, gp: { floor: cashKnown ? cash.amount! : 0, complete: cashKnown && cash.complete },
    position: player.position.known ? player.position.value : null, worn: surviving };
}

/** Apply an already costed, hypothetical transaction atomically. A missing acquisition cannot make negative stock or free money. */
export function projectResources(before: ConditionalResources, changes: readonly ResourceChange[]): ConditionalResources | null {
  const items = { ...before.items };
  let gp = { ...before.gp }, position = before.position;
  const worn = before.worn ? { ...before.worn } : before.worn;
  if (!validQuantity(gp) || Object.values(worn ?? {}).some(count => !validCount(count))) return null;
  for (const change of changes) {
    if (!change.source.trim() || !Number.isSafeInteger(change.gp)) return null;
    const cash = gp.floor + change.gp;
    if (!validCount(cash)) return null;
    gp = { ...gp, floor: cash };
    for (const name of change.unknownItems ?? []) {
      const key = nameKey(name);
      if (!key || key === 'coins') return null; // Cash has one pool, never an item alias.
      items[key] = unread();
      if (worn) worn[key] = 0; // No original worn unit can be promised to have survived this exchange.
    }
    // Aggregate one transaction's repeated physical names before changing balances.
    const deltas = new Map<string, { delta: number; spent: number; uncertain: boolean; atLeast: number }>();
    for (const item of change.items) {
      const key = nameKey(item.name);
      if (!key || key === 'coins' || !Number.isSafeInteger(item.delta) || (item.uncertain !== undefined && item.uncertain !== true)
        || (item.atLeast !== undefined && !validCount(item.atLeast))) return null;
      const previous = deltas.get(key), delta = (previous?.delta ?? 0) + item.delta;
      if (!Number.isSafeInteger(delta)) return null;
      const spent = (previous?.spent ?? 0) + Math.max(0, -item.delta);
      if (!Number.isSafeInteger(spent)) return null;
      deltas.set(key, { delta, spent, uncertain: Boolean(previous?.uncertain || item.uncertain), atLeast: Math.max(previous?.atLeast ?? 0, item.atLeast ?? 0) });
    }
    for (const [key, { delta, spent, uncertain, atLeast }] of deltas) {
      const prior = items[key] ?? { floor: 0, complete: before.complete ?? false }, floor = Math.max(prior.floor + delta, atLeast);
      if (!validQuantity(prior) || !validCount(floor) || spent > prior.floor) return null;
      if (worn?.[key]) {
        // Unworn stock is used first. A consumed original cannot become worn again through a later purchase/reward of the same name.
        const unworn = Math.max(0, prior.floor - worn[key]);
        worn[key] = Math.max(0, worn[key] - Math.max(0, spent - unworn));
      }
      items[key] = { floor, complete: prior.complete && !uncertain };
    }
    if (change.destination === null) position = null;
    else if (change.destination) {
      const { x, y, plane } = change.destination;
      if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 0 || y < 0 || ![0, 1, 2, 3].includes(plane)) return null;
      position = { x, y, plane };
    }
  }
  return { ...(before.complete ? { complete: true as const } : {}), items, gp, position, ...(worn !== undefined ? { worn } : {}) };
}
