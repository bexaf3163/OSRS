// Declared, interchangeable non-food supplies share physical stock across preparation lines.
// Healing equivalents, equipment and tool tiers keep their existing specialised accounting.
import { ownedRow, type OwnedItem } from '../items/checklist';
import { nameKey } from '../items/itemKey';
import { doseKind } from '../items/doses';
import type { HeldUnits } from './heldUnits';
import { heldExact, wearableNames, type Held, type PlayerState } from './playerState';
import { toolFamilyOf } from '../items/toolTiers';

type StockState = Pick<PlayerState, 'owned' | 'equipment' | 'equipmentItems' | 'manual' | 'bankSeen'> & Partial<Pick<PlayerState, 'levels'>>;
interface Demand { key: string; manualKey?: string; nameEn: string; count: number; anyOf?: readonly string[]; heals?: number; equip?: boolean; reservedCount?: number }
export interface MaterialHolding extends HeldUnits {
  parts: { name: string; held: Held }[];
  bankLower: number;
}
export interface MaterialTake { name: string; count: number; noted: boolean }

const material = (line: Demand) => Boolean(line.anyOf?.length && !line.heals && !line.equip && !doseKind(line.nameEn) && !toolFamilyOf(line.nameEn));

/** Positive counts are lower bounds; an unread accepted alternative cannot prove a shortage. */
function holding(state: StockState, line: Demand, reserved: ReadonlyMap<string, number>): MaterialHolding {
  const primary = nameKey(line.nameEn);
  const names = new Map<string, string>();
  for (const name of wearableNames(state, [line.nameEn, ...(line.anyOf ?? [])])) if (!names.has(nameKey(name))) names.set(nameKey(name), name);
  const parts = [...names.values()].map(name => {
    const h = heldExact(state, name, nameKey(name) === primary ? line.manualKey ?? line.key : undefined);
    const reserve = reserved.get(nameKey(name)) ?? 0;
    let keep = reserve;
    const bank = h.bank === null ? null : Math.max(0, h.bank - keep);
    keep = Math.max(0, keep - (h.bank ?? 0));
    const noted = Math.max(0, h.noted - keep);
    keep = Math.max(0, keep - h.noted);
    const bag = h.bag === null ? null : Math.max(0, h.bag - keep);
    const total = h.total === null ? null : Math.max(0, h.total - reserve);
    return { name, held: { ...h, bag, noted, bank, total } };
  });
  // An explicit primary ownership mark that covers the demand needs no unobserved alternatives.
  const marked = parts[0];
  const physical = parts.reduce((sum, part) => sum + (part.held.bag ?? 0) + part.held.noted + (part.held.bank ?? 0), 0);
  if (marked.held.source === 'manual' && (marked.held.total ?? 0) >= line.count && physical < line.count) {
    return { ...marked.held, unit: 'piece', parts: [marked], bankLower: 0 };
  }
  const sum = (field: 'bag' | 'noted' | 'bank' | 'total') => parts.reduce((n, p) => n + (p.held[field] ?? 0), 0);
  const bagKnown = parts.some(p => p.held.bag !== null);
  const bankKnown = parts.every(p => p.held.bank !== null);
  const complete = parts.every(p => p.held.bank !== null || p.held.source === 'manual');
  const total = sum('total');
  const known = total > 0 || complete;
  return { unit: 'piece', parts, bag: bagKnown ? sum('bag') : null, noted: sum('noted'),
    bank: bankKnown ? sum('bank') : null, bankLower: sum('bank'), total: known ? total : null, equipped: 0,
    presence: total > 0 ? 'PRESENT' : complete ? 'MISSING' : 'UNKNOWN',
    source: complete && physical < line.count && parts.some(p => p.held.source === 'manual') ? 'manual' : parts.some(p => p.held.source !== 'none') ? 'game' : 'none' };
}

/** Required primary stacks are reserved before alternatives are allocated, then physical pieces are spent once. */
export function allocateMaterialStock(state: StockState, lines: readonly Demand[], reservations?: ReadonlyMap<string, number>): Map<string, MaterialHolding> {
  return allocateStock(state, lines, reservations);
}

/** Cost projections use the same physical allocation as preparation, including primary reservations and alternatives. */
export function consumeMaterialStock(state: StockState, demands: readonly { name: string; count: number; anyOf?: readonly string[] }[]): { name: string; count: number }[] | null {
  const total = demands.reduce((sum, d) => sum + d.count, 0);
  if (!Number.isSafeInteger(total) || demands.some(d => !nameKey(d.name) || !Number.isSafeInteger(d.count) || d.count <= 0 || d.anyOf?.some(n => !nameKey(n)))) return null;
  const lines = demands.map((d, index) => ({ key: `consume:${index}`, nameEn: d.name, count: d.count, anyOf: d.anyOf }));
  const used = new Map<string, { name: string; count: number }>();
  let allocated = 0;
  allocateStock({ ...state, manual: {} }, lines, undefined, (name, count) => {
    const key = nameKey(name);
    used.set(key, { name, count: (used.get(key)?.count ?? 0) + count });
    allocated += count;
  });
  return allocated === total && [...used.values()].every(item => Number.isSafeInteger(item.count)) ? [...used.values()] : null;
}

function allocateStock(state: StockState, lines: readonly Demand[], reservations?: ReadonlyMap<string, number>, spent?: (name: string, count: number) => void): Map<string, MaterialHolding> {
  const eligible = (line: Demand) => spent !== undefined || material(line);
  if (!lines.some(eligible)) return new Map();
  const names = new Set(lines.filter(eligible).flatMap(line => [line.nameEn, ...(line.anyOf ?? [])]).map(nameKey));
  const items = new Map<string, OwnedItem>([...names].flatMap(key => {
    const value = ownedRow(state.owned, key);
    return value ? [[key, { ...value }] as [string, OwnedItem]] : [];
  }));
  const pool = { ...state, manual: { ...state.manual }, owned: state.owned ? { ...state.owned, items } : null };
  const reserved = new Map(reservations);
  if (!reservations) for (const line of lines) reserved.set(nameKey(line.nameEn), (reserved.get(nameKey(line.nameEn)) ?? 0) + line.count);
  const result = new Map<string, MaterialHolding>();
  for (const line of lines) {
    if (!eligible(line)) continue;
    const primary = nameKey(line.nameEn);
    reserved.set(primary, Math.max(0, (reserved.get(primary) ?? 0) - (line.reservedCount ?? line.count)));
    const held = holding(pool, line, reserved);
    result.set(line.key, held);
    let left = line.count;
    let primaryUsed = 0;
    for (const where of ['bag', 'noted', 'bank'] as const) for (const part of held.parts) {
      const take = Math.min(left, part.held[where] ?? 0);
      const record = items.get(nameKey(part.name));
      if (record && take > 0) {
        const field = where === 'bag' ? 'carried' : where;
        record[field] = Math.max(0, (record[field] ?? 0) - take);
        left -= take;
        spent?.(part.name, take);
        if (nameKey(part.name) === primary) primaryUsed += take;
      }
    }
    const manualKey = line.manualKey ?? line.key;
    if (pool.manual[manualKey] !== undefined) pool.manual[manualKey] = Math.max(0, pool.manual[manualKey] - primaryUsed - left);
  }
  return result;
}

type Named = { name: string };
/** The items a bank visit really takes out for this line: its food, tool tier or potion size, else the item it names. */
export const takenNames = (line: { name: string; itemTake?: Named[]; foodTake?: Named[]; potions?: Named[] }): string[] => {
  const names = [...line.itemTake ?? [], ...line.foodTake ?? [], ...line.potions ?? []].map(take => take.name);
  return names.length ? [...new Set(names)] : [line.name];
};

/** Exact physical withdrawals after the usable bag has been spent; notes must be unnoted. */
export function materialTake(held: MaterialHolding, count: number): MaterialTake[] {
  const physical = held.parts.reduce((sum, part) => sum + (part.held.bag ?? 0) + part.held.noted + (part.held.bank ?? 0), 0);
  if (physical < count && held.parts.some(p => p.held.source === 'manual')) return [];
  let left = Math.max(0, count - (held.bag ?? 0));
  const take: MaterialTake[] = [];
  for (const where of ['noted', 'bank'] as const) for (const part of held.parts) {
    const n = Math.min(left, part.held[where] ?? 0);
    if (n > 0) { take.push({ name: part.name, count: n, noted: where === 'noted' }); left -= n; }
  }
  return take;
}
