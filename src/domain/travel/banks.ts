// Which banks an account can open, and the nearest of them: one rule for the planner, the preparation, the travel advice and the game's arrow.

import { majorLocationsJson as locationsJson } from '../../data';
import { isSeparateArea } from './instances';
import { surfaceOf } from './entrances';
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
  if (from === to && (!from || line <= 200)) return line;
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
export const nearestBank = (from: Point, who: BankAccess): Bank | null => banksNear(from, who)[0] ?? null;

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
