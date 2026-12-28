// Builds src/data/generated/spawns.json: the tile of every free item that lies in the free-to-play world (OSRS Wiki item pages, {{ItemSpawnLine}}).
// Without it a spawn had a tile only where its whole line was a known place (13 of 403). It needs a network. Run: npm run build-spawns (a few seconds).
// Members areas stay out: many open only after a quest that the spawn line does not name.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnPoint } from '../../src/services/wikiApi.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const OUT = `${root}src/data/generated/spawns.json`;
const LEFT_OUT = /members only|wilderness|inaccessible|telegrab|telekinetic|task-only|tutorial island|castle wars|realm of memories|phoenix gang/i;

const wanted = new Map<string, Set<string>>();
const collect = (o: unknown): void => {
  if (Array.isArray(o)) o.forEach(collect);
  else if (o && typeof o === 'object') {
    const { nameEn, freeSpawns } = o as { nameEn?: string; freeSpawns?: string[] };
    for (const spawn of nameEn ? freeSpawns ?? [] : []) if (!LEFT_OUT.test(spawn)) wanted.set(nameEn!, (wanted.get(nameEn!) ?? new Set()).add(spawn));
    Object.values(o).forEach(collect);
  }
};
for (const file of ['f2p-items', 'itemFacts']) collect(JSON.parse(readFileSync(`${root}src/data/generated/${file}.json`, 'utf8')));

const out: Record<string, Record<string, number[]>> = {}, missing: string[] = [];
const names = [...wanted.keys()].sort();
for (let i = 0; i < names.length; i += 40) {
  const batch = names.slice(i, i + 40);
  const url = `https://oldschool.runescape.wiki/api.php?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', redirects: '1', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: batch.join('|') })}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'osrs-route-money-builder' }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`spawns: HTTP ${res.status}`);
  const { query } = await res.json() as { query: { redirects?: { from: string; to: string }[]; pages: { title: string; revisions?: { slots: { main: { content: string } } }[] }[] } };
  const to = new Map((query.redirects ?? []).map((r) => [r.from, r.to])), pages = new Map(query.pages.map((p) => [p.title, p.revisions?.[0].slots.main.content ?? '']));
  for (const name of batch) for (const spawn of wanted.get(name)!) {
    const at = spawnPoint(pages.get(to.get(name) ?? name) ?? '', name, spawn);
    if (at) (out[name] ??= {})[spawn] = [at.x, at.y, at.plane];
    else missing.push(`${name}: ${spawn}`);
  }
}
writeFileSync(OUT, `{\n  "source": "OSRS Wiki item pages, {{ItemSpawnLine}}",\n  "spawns": {\n${Object.entries(out).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n  }\n}\n`);
console.log(`Spawns: ${Object.values(out).reduce((n, o) => n + Object.keys(o).length, 0)} of ${names.length} items' lines. Without a tile: ${missing.join('; ') || 'none'}`);
