// What a training method gives this player per hour: the one entry point the Skills page uses (trainingRouter.personalize), dispatching to the engine
// that models the method - combat (combatRates.ts: melee, Ranged, Magic) or gathering (skillingRates.ts: Woodcutting, Fishing, Mining). Each engine
// answers null when it has nothing honest to say; then the wiki's guide stays.

import { coinsOf, levelOf, type PlayerState } from '../player/playerState';
import { combatLevel } from '../player/xp';
import { nameKey } from '../items/itemKey';
import type { PriceView } from '../market/quotes';
import type { TradeRestriction } from '../market/tradeRestriction';
import type { TrainingMethod, MethodNeed } from './trainingRouter';
import type { Point } from '../travel/travel';
import type { Consumption } from '../items/consumption';
import { combatRate } from '../combat/combatRates';
import { slayerRate } from '../combat/slayerRates';
import { gatherRate } from './skillingRates';
import { processRate } from './processingRates';

/** Where a modelled method is done: the spot the engine picked among the candidates, and what happens with a full bag there. */
export interface RateSpot {
  label: string;
  /** Scene objects at the selected station; existing entrance/access hints remain available. */
  objectNames?: string[];
  place: Point & { label: string };
  /** The way to a spot under the ground: its entrance first, then the spot (the plugin's path and the bank trip follow it). */
  waypoints?: (Point & { label?: string })[];
  /** bank - the bank trip pays (bank named); drop - dropping is faster than the walk, or there is no bank on foot. */
  how: 'bank' | 'drop';
  bank?: string;
  /** Where that bank stands: the game leads there with a full bag. */
  bankAt?: Point;
  /** The dock of the boat to that bank. */
  bankVia?: Point & { label: string };
}

export interface ModelRate {
  /** A concrete recipe when a catalogue method spans several products. */
  methodName?: string;
  /** What to click for the recipe, "|" between several: the product in the "make" window or the spell. */
  makes?: string;
  /** XP per hour in the trained skill now: the slow and the fast end. */
  xph: [number, number];
  /** Coins an hour the training uses up (arrows broken, runes, bait, food), at exchange prices; 0 - nothing is used up; null - used up, price unknown. */
  costPerHour: number | null;
  /** Expected XP per input action, including failed/burnt attempts when relevant. */
  xpPerAction?: number;
  /** Physical supplies for the recipe actually selected by the model. */
  needs?: MethodNeed[];
  /** Selected recipe ingredients must not regain substitutes from a different recipe. */
  exactNeeds?: boolean;
  /** Executable initial processing actions, not supplies for the entire goal. */
  batchActions?: number;
  /** The first batch is cut to the coins at hand, so its small hourly cost is no proof of breaking even (losesTo). */
  walletCapped?: true;
  /** Expected inputs per XP action; initialReserve covers an unread partly used first unit. Tools/staff are excluded. */
  consumables?: (Consumption & { name: string; anyOf?: string[] })[];
  /** What the cost is spent on, when it is not arrows (Ranged) or runes (Magic): "feathers". */
  costName?: string;
  /** Hours of other training that open quests need, saved in an hour of this one. */
  sideShare?: number;
  /** What it was worked out for, in a few words: "Shortbow, Bronze arrows", "Rune axe". */
  basis: string;
  /** The exact usable tool selected by the gathering model, not text parsed from its display basis. */
  selectedTool?: string;
  /** Cheaper arrows than the kit's, when the kit's would lose coins here (the plus-or-zero rule, combatRates keepCoins). */
  ammo?: string;
  /** Coins an hour from what is banked and sold, when it pays for its time; then xph already has its pickups and bank trips in it. */
  lootPerHour?: number;
  /** Coins an hour at market prices, without the planning margin: what methods are ranked by (processRates). */
  marketNetPerHour?: number;
  /** The same with every material bought: what earning coins this way keeps paying once the held stock runs out. */
  refillNetPerHour?: number;
  /** The coins cannot be judged: the bait has a price, the catch none, so a dropped catch is no proof of a loss (F2P no-loss rule). */
  coinsUnknown?: true;
  /** What is banked: "Big bones", "Willow logs". */
  loot?: string;
  /** What a fight leaves on the ground that is worth the pickup. */
  drops?: string[];
  /** One safety line when the picked spot has NPCs that attack this player (every safer spot was worse or absent). */
  warning?: string;
  /** The spot the engine picked (gathering); absent for the combat engines, whose spot is the method's own. */
  spot?: RateSpot;
  /** Better tools the player could buy, with the price and the rate each would give here (gathering): weighed by the caller over the hours left. */
  upgrades?: { tool: string; price: number; xph: [number, number]; costPerHour?: number | null; needs?: MethodNeed[] }[];
}

/** What the trade allows: the exchange prices and the account's trade restriction. */
export interface Market { prices?: PriceView | null; restriction?: TradeRestriction['state'] }

/** The rate of one method for this player in this skill, or null when no engine has anything honest to say. */
export function methodRate(m: TrainingMethod, skill: string, state: PlayerState, market: Market = {}): ModelRate | null {
  return combatRate(m, skill, state, market) ?? slayerRate(m, skill, state, market) ?? gatherRate(m, skill, state, market) ?? processRate(m, skill, state, market);
}

// Planning copies a state per level (atLevel) but shares its items, gear and quests, so each part's text is kept per object, and the
// whole key becomes a short number: method caches then compare a few characters instead of the bank's contents (route gate profile).
// shortcut: a state part must not be changed in place after it was keyed; replace with explicit versions if the store ever mutates parts.
// Unbounded on purpose: emptying the maps gives equal texts new ids and every method cache misses (2.189.0 tried a
// 5,000 cap and the Members route gate's median decision went from 2.1 s to 10.4 s).
const partIds = new WeakMap<object, string>();
const textIds = new Map<string, string>();
const part = <T extends object>(o: T, text: (o: T) => string): string => {
  let id = partIds.get(o);
  if (id === undefined) {
    const t = text(o);
    id = textIds.get(t);
    if (id === undefined) textIds.set(t, id = `p${textIds.size}`);
    partIds.set(o, id);
  }
  return id;
};
const stateIds = new Map<string, string>();
const stateKeys = new WeakMap<PlayerState, string>();
// Projected states share unchanged item rows, so each row's text is built once.
const itemTexts = new WeakMap<object, string>();
type ItemRow = NonNullable<PlayerState['owned']>['items'] extends Map<string, infer O> ? O : never;
function itemText(k: string, o: ItemRow): string {
  let t = itemTexts.get(o);
  if (t === undefined) itemTexts.set(o, t = `${k}:${o.carried}/${o.noted}/${o.bank ?? '?'}/${o.legacyToolCount ? 'legacy' : 'exact'}`);
  return t;
}

/** What the rates depend on, without the position (a step on the map must not recompute every method): levels, mode, items, worn quantities, coins and unlock proofs. */
export function rateKeyOf(s: PlayerState): string {
  const kept = stateKeys.get(s);
  if (kept !== undefined) return kept;
  const lv = part(s.levels, l => Object.entries(l).map(([k, v]) => `${k}${v.known ? v.value : '?'}`).sort().join(','));
  const items = s.owned ? part(s.owned.items, m => [...m.entries()].map(([k, o]) => itemText(k, o)).sort().join(';')) : '-';
  const eq = part(s.equipment, e => Object.entries(e).map(([k, v]) => `${k}=${v}`).sort().join(','));
  const cash = coinsOf(s);
  const quests = s.quests?.known ? part(s.quests.value, q => JSON.stringify([...q].sort())) : '?';
  const counts = s.equipmentItems ? part(s.equipmentItems, l => l.map(i => `${i.name}:${i.count ?? '?'}`).sort().join(',')) : '?';
  const manual = s.manual ? part(s.manual, m => JSON.stringify(Object.entries(m).sort(([a], [b]) => a.localeCompare(b)))) : '[]';
  const full = [s.mode, s.equipmentKnown ? 1 : 0, s.bankSeen ? 1 : 0, s.owned?.complete ? 1 : 0, lv, eq, items, cash.bag ?? '?', cash.bank ?? '?', quests, counts, manual].join('|');
  let id = stateIds.get(full);
  if (id === undefined) stateIds.set(full, id = `s${stateIds.size}`);
  stateKeys.set(s, id);
  return id;
}

/** What one skill's training reads of the state: these owned items (by name key), these levels and these quests (by name key). */
export interface ItemScope { id: string; has: (key: string) => boolean; /** Fights read all worn gear. */ worn?: boolean; levels: ReadonlySet<string>; quests: ReadonlySet<string>;
  /** Levels the scope reads only against thresholds (gear tiers, spot danger, protection prayers): keyed by tier, so a level-up
   * inside a tier keeps the forecast (a Magic level-up no longer recomputes every Crafting forecast). */
  tiers?: ReadonlyMap<string, readonly number[]>;
  /** Twice the levels of monsters at the scope's spots: a combat level at or below one is attacked, so these flags (and just under each combat level a method needs) key the exact
   * combat level that tiered stats would hide (route gate part 2, 2.206.0: iron mining spot safety). */
  danger?: readonly number[] }
export const TIERS = [1, 5, 10, 20, 30, 37, 40, 43, 50, 55, 60, 70, 75, 80, 85, 90, 99];
const dangerFlags = (s: PlayerState, scope: ItemScope) => {
  if (!scope.danger?.length) return '';
  const combat = combatLevel(Object.fromEntries(Object.keys(s.levels).map((k) => [k, levelOf(s, k)])) as never);
  return scope.danger.map((t) => (combat !== null && combat <= t ? 1 : 0)).join('');
};
const tierOf = (level: number, tiers: readonly number[]) => Math.max(0, ...tiers.filter((t) => t <= level));
const scopedKeys = new WeakMap<PlayerState, Map<string, string>>();
/** rateKeyOf with only the scope's owned items, levels and quests: states that differ elsewhere (a log chopped or a Woodcutting
 * level while training Crafting, a quest no training reads) share training forecasts. Worn gear is kept by the same scope; coins stay whole. */
export function scopedRateKeyOf(s: PlayerState, scope: ItemScope): string {
  let byScope = scopedKeys.get(s);
  if (!byScope) scopedKeys.set(s, byScope = new Map());
  let id = byScope.get(scope.id);
  if (id === undefined) {
    const rest = rateKeyOf({ ...s, levels: picked(s.levels, scope, l => Object.fromEntries(Object.entries(l).filter(([k]) => scope.levels.has(k))
      .map(([k, v]) => [k, !v.known ? v : scope.tiers?.has(k) ? { ...v, value: tierOf(v.value, scope.tiers.get(k)!) } : v]))),
      quests: picked(s.quests, scope, q => (q.known ? { ...q, value: q.value.filter(x => scope.quests.has(nameKey(x))) } : q)),
      owned: s.owned && { ...s.owned, items: NO_ITEMS },
      // Worn gear by the same scope: a skill that fights keeps all of it (worn), others only their tools (route gate part 2, 2.191.0).
      equipment: scope.worn ? s.equipment : picked(s.equipment, scope, e => Object.fromEntries(Object.entries(e).filter(([, v]) => scope.has(nameKey(v))))),
      equipmentItems: scope.worn ? s.equipmentItems : s.equipmentItems && picked(s.equipmentItems, scope, w => w.filter(i => scope.has(nameKey(i.name)))) });
    const full =`${scope.id}|${rest}|${s.owned ? scopedItemsOf(s.owned.items, scope) : '-'}|${dangerFlags(s, scope)}`;
    id = scopedIds.get(full);
    if (id === undefined) {
      // Ids keep counting after a clear, so a key never takes an id another key's cached result still holds.
      if (scopedIds.size > 200_000) scopedIds.clear();
      scopedIds.set(full, id = `k${nextScopedId++}`);
    }
    byScope.set(scope.id, id);
  }
  return id;
}
/** The route gate sets every: each Nth reused scoped result is recomputed and any difference fails (something the scope missed);
 * 1 checks every reuse and names what differs. */
export const scopeCheck = { every: 0 };
let reuses = 0;
/** A result kept by an item-scoped key (scopedRateKeyOf). shortcut: callers must not change a returned value in place. */
export function scopedMemo<T>(cache: Map<string, { out: T; state?: PlayerState }>, key: string, state: PlayerState, label: string, fresh: () => T, cap = 100_000): T {
  const kept = cache.get(key);
  if (kept && !(scopeCheck.every && ++reuses % scopeCheck.every === 0)) return kept.out;
  const out = fresh();
  if (kept && JSON.stringify(kept.out) !== JSON.stringify(out)) {
    const items = (s?: PlayerState) => new Map([...s?.owned?.items ?? []].map(([k, o]) => [k, `${o.carried}/${o.noted}/${o.bank}`]));
    const a = items(kept.state), b = items(state);
    const lv = (x?: PlayerState) => Object.entries(x?.levels ?? {}).map(([k, v]) => `${k} ${v.known ? v.value : '?'}`);
    const qs = (x?: PlayerState) => (x?.quests.known ? x.quests.value : []);
    const only = (p: string[], q: string[]) => p.filter(v => !q.includes(v));
    if (!kept.state) throw new Error(`${label}: a reused training forecast differs from a fresh one; rerun the gate with TRAINING_SCOPE_VERIFY=1 to see what the scope misses`);
    throw new Error(`${label}: the scope misses one of items ${[...new Set([...a.keys(), ...b.keys()])].filter(k => a.get(k) !== b.get(k)).join(', ')}; levels ${only(lv(kept.state), lv(state)).join(', ')} -> ${only(lv(state), lv(kept.state)).join(', ')}; quests ${[...only(qs(kept.state), qs(state)), ...only(qs(state), qs(kept.state))].join(', ')}`);
  }
  // A checked entry holds its whole state, so far fewer are kept.
  if (cache.size > (scopeCheck.every === 1 ? Math.min(cap, 2_000) : cap)) cache.clear();
  if (!kept) cache.set(key, { out, ...(scopeCheck.every === 1 ? { state } : {}) });
  return out;
}
const NO_ITEMS: NonNullable<PlayerState['owned']>['items'] = new Map();
// One narrowed copy per source object and scope, so rateKeyOf's per-object part cache still hits across level copies.
const pickedParts = new WeakMap<object, Map<string, object>>();
function picked<T extends object>(o: T, scope: ItemScope, pick: (o: T) => T): T {
  let byScope = pickedParts.get(o);
  if (!byScope) pickedParts.set(o, byScope = new Map());
  let out = byScope.get(scope.id) as T | undefined;
  if (!out) byScope.set(scope.id, out = pick(o));
  return out;
}
const scopedIds = new Map<string, string>();
let nextScopedId = 0;
// Projected states often share one item map: it is sorted once, and each name is tested against a scope once.
const sortedItems = new WeakMap<object, [string, string][]>();
const scopedItems = new WeakMap<object, Map<string, string>>();
const scopeTests = new Map<string, Map<string, boolean>>();
const itemListIds = new Map<string, string>();
let nextItemListId = 0;
function scopedItemsOf(items: NonNullable<PlayerState['owned']>['items'], scope: ItemScope): string {
  let byScope = scopedItems.get(items);
  if (!byScope) scopedItems.set(items, byScope = new Map());
  let out = byScope.get(scope.id);
  if (out !== undefined) return out;
  let sorted = sortedItems.get(items);
  if (!sorted) sortedItems.set(items, sorted = [...items].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, o]) => [k, `${k}:${o.carried}/${o.noted}/${o.bank ?? '?'}${o.legacyToolCount ? 'legacy' : 'exact'}`]));
  let tests = scopeTests.get(scope.id);
  if (!tests) scopeTests.set(scope.id, tests = new Map());
  const inScope = (k: string) => { let v = tests!.get(k); if (v === undefined) tests!.set(k, v = scope.has(nameKey(k))); return v; };
  // A fight's scope lists hundreds of gear rows: the key holds a short id for the list, from a bounded table that never reuses one.
  const text = sorted.filter(([k]) => inScope(k)).map(([, row]) => row).join(';');
  out = itemListIds.get(text);
  if (out === undefined) {
    if (itemListIds.size > 20_000) itemListIds.clear();
    itemListIds.set(text, out = `i${nextItemListId++}`);
  }
  byScope.set(scope.id, out);
  return out;
}
