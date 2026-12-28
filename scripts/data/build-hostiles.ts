// Writes `hostiles` into worldRouting.json: the tiles above ground and in the caves where monsters attack a passing player, by level and name.
// A monster attacks players up to twice its level, so the walk in the game goes around the ones that attack this player
// (walkCorners). Source: the OSRS Wiki's monster table and the {{LocLine}}s of its articles. Run: npm run build-hostiles.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { walkingMap } from '../../src/domain/travel/worldRouting.ts';
import { bucket, num, pointsOf, templates, wikitexts } from './wiki.ts';

/** Weaker monsters do no harm. */
const MIN_LEVEL = 7;
/** Spawns closer than this are one mark. */
const GRID = 4;
const file = `${fileURLToPath(new URL('../..', import.meta.url))}src/data/generated/worldRouting.json`;
const world = JSON.parse(readFileSync(file, 'utf8')), map = await walkingMap(world), caves = await walkingMap({ ...world.below, source: world.source });
const levels = new Map<string, number[]>();
for (const row of await bucket("bucket('infobox_monster').select('page_name','combat_level','is_aggressive')")) {
  const { page_name: page, combat_level: level, is_aggressive: aggressive } = row as { page_name: string; combat_level?: number; is_aggressive?: string };
  if (/^yes\s*$/i.test(aggressive ?? '') && level && level >= MIN_LEVEL && !/deadman|historical|league|beta/i.test(page)) levels.set(page, [...(levels.get(page) ?? []), level]);
}
const marks = new Map<string, { level: number; name: string }>();
for (const [page, text] of await wikitexts([...levels.keys()])) for (const line of templates(text, 'LocLine')) {
  const plane = num(line.plane) ?? 0, own = levels.get(page) ?? [];
  if (plane) continue;
  const here = (line.levels ?? '').match(/\d+/g)?.map(Number).filter(level => own.includes(level)) ?? [];
  if (line.levels && !here.length) continue;
  const level = Math.max(...(here.length ? here : own));
  for (const { x, y } of pointsOf(line, 0)) if ((y < 4200 ? map : caves).covers({ x, y, plane: 0 })) {
    const key = `${Math.round(x / GRID) * GRID},${Math.round(y / GRID) * GRID}`;
    if (level > (marks.get(key)?.level ?? 0)) marks.set(key, { level, name: page.replace(/ \(.*\)$/, '') });
  }
}
const byName: Record<string, number[]> = {};
for (const [key, { level, name }] of [...marks].sort(([a], [b]) => (a < b ? -1 : 1))) (byName[`${level} ${name}`] ??= []).push(...key.split(',').map(Number));
world.source.monsters = 'OSRS Wiki: https://oldschool.runescape.wiki/w/Bucket:Infobox_monster and the LocLines of the articles';
world.hostiles = byName;
writeFileSync(file, `${JSON.stringify(world)}\n`);
console.log(`${levels.size} monsters attack, ${marks.size} marks, ${JSON.stringify(byName).length} bytes`);
