// Where a shop stands and who sells there (generated/shops.json, npm run build-shops).
import { shopsJson } from '../../data';
import { nameKey } from '../items/itemKey';
import { matchStrict, type ResolvedPoint } from './locations';

interface Shop { x: number; y: number; plane: number; sellers?: string[]; page: string }
const key = (name: string) => nameKey(name).replace(/\.$/, '');
const SHOPS = new Map(Object.entries(shopsJson.shops as Record<string, Shop>).map(([name, shop]) => [key(name), { name: name.replace(/\.$/, ''), shop }]));
/** A branch farther than this from the named town is another branch (Slayer Equipment is sold by every master). */
const BRANCH = 200;
/** A dungeon lies 6,400 tiles north of the ground above it. */
const ground = (y: number) => (y > 6400 ? y - 6400 : y);

/** The shop's own tile and sellers; the town's tile when only that is known. */
export function shopPlace(name: string, town = ''): (ResolvedPoint & { sellers?: string[] }) | null {
  const at = town ? matchStrict(town) : null, known = SHOPS.get(key(name));
  if (known && (!at || Math.max(Math.abs(known.shop.x - at.x), Math.abs(ground(known.shop.y) - ground(at.y))) <= BRANCH)) {
    const { x, y, plane, sellers, page } = known.shop;
    return { x, y, plane, label: known.name, source: 'dictionary', match: 'exact', page, ...(sellers ? { sellers } : {}) };
  }
  return matchStrict(name) ?? at;
}
