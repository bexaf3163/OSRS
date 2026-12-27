// The surface tile above every cave and separate area: where its way in starts. The world map draws both thousands of tiles away.
import { portalsJson } from '../../data';
import { AREA_REACH, DUNGEON_REACH, fromRow, layerOf, type Portal, type PortalRow } from './portals';

/** Ways the transport table lacks: Puro-Puro through Zanaris (its shed in Lumbridge Swamp), the Temple of the Eye through the Wizards' Tower. */
const MORE_WAYS: PortalRow[] = [[3202, 3169, 0, 2592, 4320, 0, 0, '', ''], [3105, 3162, 0, 3616, 9485, 0, 0, '', '']];
const WAYS = [...portalsJson.portals as unknown as PortalRow[], ...MORE_WAYS].map(fromRow);
const tilesTo = (w: Portal, p: { x: number; y: number }) => Math.max(Math.abs(w.toX - p.x), Math.abs(w.toY - p.y));
const surfaces = new Map<number, { x: number; y: number; inside: number }>();

/** Where the way down to a cave or a separate area starts above ground, and the tiles from its end to the point. The Motherlode Mine starts in a cave itself. */
export function surfaceOf(p: { x: number; y: number }, nested = true): { x: number; y: number; inside: number } {
  const layer = layerOf(p.y);
  if (!layer) return { x: p.x, y: p.y, inside: 0 };
  const key = (p.x * 20_000 + p.y) * 2 + Number(nested), known = surfaces.get(key);
  if (known) return known;
  const nearest = (fits: (w: Portal) => boolean) => WAYS.filter((w) => layerOf(w.toY) === layer && fits(w) && tilesTo(w, p) <= (layer === 1 ? AREA_REACH : DUNGEON_REACH))
    .sort((a, b) => tilesTo(a, p) - tilesTo(b, p))[0];
  const way = nearest((w) => !layerOf(w.y)) ?? (nested ? nearest((w) => layerOf(w.y) !== layer) : undefined);
  // Without a known way a cave is taken to lie under the same place.
  const up = way ? surfaceOf(way, false) : { x: p.x, y: layer === 2 ? p.y - 6400 : p.y, inside: 0 };
  const out = { ...up, inside: up.inside + (way ? tilesTo(way, p) : 0) };
  surfaces.set(key, out);
  return out;
}
