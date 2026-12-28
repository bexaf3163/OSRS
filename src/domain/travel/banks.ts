// Which banks an account can open, and the nearest of them: one rule for the planner, the preparation, the travel advice and the game's arrow.

import { majorLocationsJson as locationsJson } from '../../data';
import { isSeparateArea } from './instances';
import { inOneCave, surfaceOf } from './entrances';
import { layerOf } from './portals';
import type { Point } from './network';
import type { PlayerState } from '../player/playerState';

export interface Bank extends Point { label: string; members?: boolean; quest?: string }
/** Who asks: a members' bank is for a known member, and a bank behind a quest opens once the game reports the quest done. */
export interface BankAccess { members?: boolean | null; questsDone?: readonly string[] | null }
export const bankAccess = (s: Pick<PlayerState, 'mode' | 'quests'>): BankAccess => ({ members: s.mode === 'members', questsDone: s.quests.known ? s.quests.value : null });

/** Every bank that is open by itself or after a quest. One with another condition (a level, a chest to build, a boat) is only named by a spot. */
const ALL: Bank[] = Object.values((locationsJson as unknown as { locations: Record<string, Bank & { kind: string; needs?: string }> }).locations)
  .filter((l) => l.kind === 'bank' && !l.needs).map(({ x, y, plane, label, members, quest }) => ({ x, y, plane, label, ...(members ? { members } : {}), ...(quest ? { quest } : {}) }));
/** The banks every account has. */
export const BANKS: Bank[] = ALL.filter((b) => !b.members && !b.quest);
export const banksFor = (who: BankAccess): Bank[] => ALL.filter((b) => (!b.members || who.members) && (!b.quest || who.questsDone?.includes(b.quest)));

/** The stairs to a bank on an upper floor and back down, as tiles of running per floor: a straight line on the map does not see them. */
export const STAIRS_TILES_PER_FLOOR = 15;
const straight = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
/** The straight line, and through the entrance to a cave or a separate area: those are drawn thousands of tiles away from it. */
export const dist = (a: Point, b: Point): number => {
  const from = layerOf(a.y), to = layerOf(b.y), line = straight(a, b);
  if ((!from && !to) || inOneCave(a, b)) return line;
  const up = surfaceOf(a), down = surfaceOf(b);
  return up.inside + straight(up, down) + down.inside + (Number(from > 0) + Number(to > 0)) * STAIRS_TILES_PER_FLOOR;
};
/** The walk to a bank as a stop: the straight line over the ground, and the stairs or the ladder between the player's level and the bank's. */
export const bankTiles = (from: Point, bank: Point): number =>
  dist(from, bank) + Math.abs(bank.plane - from.plane) * STAIRS_TILES_PER_FLOOR;

/** The banks by their walk from a point. A bank in a separate area (Zanaris, TzHaar) counts only for a player in such an area. */
export function banksNear(from: Point, who: BankAccess): Bank[] {
  return banksFor(who).filter((b) => !isSeparateArea(b) || isSeparateArea(from)).map((bank) => ({ bank, tiles: bankTiles(from, bank) })).sort((a, b) => a.tiles - b.tiles).map(({ bank }) => bank);
}
/** The nearest banks by the real walk, where the straight line is wrong (npm run build-bank-walks). */
const BANK_OF = (locationsJson as unknown as { bankOf: Record<string, string> }).bankOf;
/** The bank whose walk is the shortest from a place where the straight line names another one; null elsewhere. */
export const walkedBank = (from: Point, who: BankAccess): Bank | null => {
  const open = banksFor(who);
  return BANK_OF[`${from.x},${from.y}`]?.split('|').map((label) => open.find((b) => b.label === label)).find((b) => b !== undefined) ?? null;
};
/** How many of the nearest banks get a real walk from the player. */
const WALKED_BANKS = 8;
/** The nearest bank: by the known walks from the player, else by the table of the quest places, else in a straight line. */
export const nearestBank = (from: Point, who: BankAccess, walk?: (a: Point, b: Point) => number | null): Bank | null => {
  const near = banksNear(from, who);
  if (!walk) return walkedBank(from, who) ?? near[0] ?? null;
  const tiles = new Map(near.slice(0, WALKED_BANKS).map((b) => [b, walk(from, b) ?? bankTiles(from, b)]));
  return [...tiles.keys()].sort((a, b) => tiles.get(a)! - tiles.get(b)!)[0] ?? null;
};

/** The bank that costs the least extra walk on the way from one place to another (the straight line through it is the shortest). */
export function bankOnRoute(from: Point, to: Point, who: BankAccess): Bank | null {
  let best: { bank: Bank; extra: number } | null = null;
  for (const b of banksFor(who)) {
    if (b.plane !== from.plane) continue;
    const extra = dist(from, b) + dist(b, to) - dist(from, to);
    if (!best || extra < best.extra) best = { bank: b, extra };
  }
  return best?.bank ?? null;
}
