// The surface tile above every cave and separate area: where its way in starts. The world map draws both thousands of tiles away.
import { portalsJson } from '../../data';
import { isInstancedPoint, isOverworld } from './instances';
import { AREA_REACH, DUNGEON_REACH, fromRow, layerOf, type Portal, type PortalRow } from './portals';

/** A way the transport table lacks: Puro-Puro through Zanaris (its shed in Lumbridge Swamp). */
const MORE_WAYS: PortalRow[] = [[3202, 3169, 0, 2592, 4320, 0, 0, '', '']];
const WAYS = [...portalsJson.portals as unknown as PortalRow[], ...MORE_WAYS].map(fromRow);
const tilesTo = (w: Portal, p: { x: number; y: number }) => Math.max(Math.abs(w.toX - p.x), Math.abs(w.toY - p.y));
type Surface = { x: number; y: number; inside: number; /** The way in is in the table, not guessed. */ known: boolean };
const surfaces = new Map<number, Surface>();

/** Where the way down to a cave or a separate area starts above ground, and the tiles from its end to the point. The Motherlode Mine starts in a cave itself. */
export function surfaceOf(p: { x: number; y: number }, nested = true): Surface {
  const layer = layerOf(p.y);
  if (!layer) return { x: p.x, y: p.y, inside: 0, known: true };
  const key = (p.x * 20_000 + p.y) * 2 + Number(nested), known = surfaces.get(key);
  if (known) return known;
  const nearest = (fits: (w: Portal) => boolean) => WAYS.filter((w) => layerOf(w.toY) === layer && fits(w) && tilesTo(w, p) <= (layer === 1 ? AREA_REACH : DUNGEON_REACH))
    .sort((a, b) => tilesTo(a, p) - tilesTo(b, p))[0];
  const way = nearest((w) => !layerOf(w.y)) ?? (nested ? nearest((w) => layerOf(w.y) !== layer) : undefined);
  // Without a known way a cave is taken to lie under the same place.
  const up = way ? surfaceOf(way, false) : { x: p.x, y: layer === 2 ? p.y - 6400 : p.y, inside: 0, known: false };
  const out = { ...up, inside: up.inside + (way ? tilesTo(way, p) : 0) };
  surfaces.set(key, out);
  return out;
}

/** Where a trip over the surface ends: the place itself, or the way into its cave or separate area. A place without a known way stays as it is. */
export function tripEnd<P extends { x: number; y: number; plane: number }>(p: P): P {
  if (isOverworld(p) || isInstancedPoint(p)) return p;
  const up = surfaceOf(p);
  return up.known ? { ...p, x: up.x, y: up.y, plane: 0 } : p;
}
