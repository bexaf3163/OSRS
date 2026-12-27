// Shared equipment facts; lower-level travel and combat use the same source and indexes.
import type { GearData, GearPiece, GearRequirements, GearSlot, GearStats } from '../../types';
import { gearJson, wornGearJson } from '../../data';
import { nameKey } from './itemKey';

export const gearData = gearJson as GearData;
type WornRow = [number, string, GearSlot, 0 | 1, 0 | 1, number[], number[], number, number, GearRequirements | null, number?, string?, (0 | 1)?];
const stats = ([stab, slash, crush, magic, ranged]: number[]): GearStats => ({ stab, slash, crush, magic, ranged });
const other = ([id, name, slot, members, tradeable, attack, defence, strength, prayer, req, speed, category, twoHanded]: WornRow): GearPiece => ({
  id, name, slot, kind: 'worn', members: members === 1, tradeable: tradeable === 1, attack: stats(attack), defence: stats(defence), strength,
  ...(prayer ? { prayer } : {}), ...(req ? { req, reqFrom: name } : { reqUnverified: true }), ...(slot === 'weapon' ? { speed, category } : {}), ...(twoHanded ? { twoHanded: true } : {}),
  iconUrl: `https://oldschool.runescape.wiki/images/${encodeURIComponent(name.replace(/ /g, '_'))}.png`,
});
/** Every other wearable item (npm run build-worn-gear): it counts when worn or owned and is never advised as a purchase. */
const OTHERS = [
  ...(wornGearJson.items as unknown as WornRow[]),
  ...Object.entries(wornGearJson.plain).flatMap(([slot, names]) => names.map((name): WornRow => [0, name, slot as GearSlot, 0, 0, [0, 0, 0, 0, 0], [0, 0, 0, 0, 0], 0, 0, null])),
].map(other);
export const gearById = new Map([...OTHERS.filter(piece => piece.id), ...gearData.items].map(piece => [piece.id, piece]));
export const gearByName = new Map([...OTHERS, ...gearData.items].map(piece => [nameKey(piece.name), piece]));
export const gearPieceByName = (name: string): GearPiece | null => gearByName.get(nameKey(name)) ?? null;
const AMMO = new Set(wornGearJson.ammo.map(nameKey));
/** Whether the game can wear the item, by its nameKey: gear and ammunition. */
export const isWearable = (key: string): boolean => gearByName.has(key) || AMMO.has(key);
const ownedCache = new WeakMap<object, GearPiece[]>();
/** The owned pieces of that list whose wear requirements the Wiki states. */
export function ownedOthers(owned: { items: ReadonlyMap<string, { carried?: number; bank?: number | null }> } | null | undefined): GearPiece[] {
  if (!owned) return [];
  let out = ownedCache.get(owned.items);
  if (!out) ownedCache.set(owned.items, out = [...owned.items].flatMap(([key, item]) => {
    const piece = (item.carried ?? 0) + (item.bank ?? 0) > 0 ? gearByName.get(key) : undefined;
    return piece?.kind === 'worn' && !piece.reqUnverified ? [piece] : [];
  }));
  return out;
}
/** A black mask or slayer helmet: a sixth more melee accuracy and damage on a Slayer task (OSRS Wiki Black mask). */
export const isTaskHead = (name: string): boolean => /^black mask\b|slayer helmet/i.test(name);
/** A weapon without a melee hit (a bow, a trident, a greegree, whose Wiki speed is -1): a melee estimate never uses it. */
export const shootsOnly = (piece: GearPiece | null | undefined): boolean =>
  Boolean(piece) && (piece!.attack.ranged > Math.max(0, piece!.attack.stab, piece!.attack.slash, piece!.attack.crush) || Boolean(piece!.category?.startsWith('powered')) || (piece!.speed ?? 1) <= 0);
