// Builds src/data/generated/shops.json: the tile and the seller of every shop the item data sells from (OSRS Wiki shop pages: {{Map}} and owner).
// Without it the arrow led to the middle of the town. It needs a network. Run: npm run build-shops (a few seconds).
// A shop is no place name: "Food Store" must not match any text with "food", so these stay out of majorLocations.json.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { articleMapPoint } from '../../src/services/wikiApi.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const OUT = `${root}src/data/generated/shops.json`;
const API = 'https://oldschool.runescape.wiki/api.php';

const names = new Set<string>();
const collect = (o: unknown): void => {
  if (Array.isArray(o)) o.forEach(collect);
  else if (o && typeof o === 'object') {
    const { shopName, kind, shop } = o as { shopName?: unknown; kind?: unknown; shop?: unknown };
    if (typeof shopName === 'string') names.add(shopName);
    if (kind === 'shop' && typeof shop === 'string') names.add(shop);
    Object.values(o).forEach(collect);
  }
};
for (const file of ['f2p-items', 'itemFacts', 'gear']) collect(JSON.parse(readFileSync(`${root}src/data/generated/${file}.json`, 'utf8')));

interface Reply { query: { normalized?: { from: string; to: string }[]; redirects?: { from: string; to: string }[]; pages: { title: string; revisions?: { slots: { main: { content: string } } }[] }[] } }
/** "[[Shop keeper (Al Kharid)|Shop keeper]]": the name the game shows. */
const sellers = (text: string) => [...(/\|\s*owner\s*=\s*([^\n]*)/i.exec(text)?.[1] ?? '').matchAll(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g)]
  .map((m) => (m[2] ?? m[1]).replace(/ \([^)]*\)$/, '').trim());

const out: Record<string, { x: number; y: number; plane: number; sellers?: string[]; page: string }> = {}, missing: string[] = [];
const all = [...names].sort();
for (let i = 0; i < all.length; i += 40) {
  const batch = all.slice(i, i + 40);
  const url = `${API}?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', redirects: '1', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: batch.join('|') })}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'osrs-route-money-builder' }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`shops: HTTP ${res.status}`);
  const { query } = await res.json() as Reply;
  const renamed = new Map([...query.normalized ?? [], ...query.redirects ?? []].map((r) => [r.from, r.to]));
  const pages = new Map(query.pages.map((p) => [p.title, p.revisions?.[0].slots.main.content]));
  for (const name of batch) {
    const first = renamed.get(name) ?? name, page = renamed.get(first) ?? first, text = pages.get(page), person = !!text && !/\{\{Infobox Shop/i.test(text) && /\{\{Infobox NPC/i.test(text);
    const at = text && (person || /\{\{Infobox Shop/i.test(text)) ? articleMapPoint(text) : null;
    if (!text || !at) { missing.push(name); continue; }
    const who = person ? [page.replace(/ \([^)]*\)$/, '')] : [...new Set(sellers(text))].slice(0, 4); // some sell without a shop (Karim)
    out[name] = { ...at, ...(who.length ? { sellers: who } : {}), page };
  }
}
// Every Slayer master sells the same: Krystilia stands nearest to the exchange (build-items.ts names her too).
out['Slayer Equipment (shop)'] = { x: 3109, y: 3516, plane: 0, sellers: ['Krystilia'], page: 'Krystilia' };
writeFileSync(OUT, `{\n  "source": "OSRS Wiki shop pages, the {{Map}} and the owner of the card",\n  "shops": {\n${Object.entries(out).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n  }\n}\n`);
console.log(`Shops: ${Object.keys(out).length} of ${all.length}. Without a tile: ${missing.join('; ') || 'none'}`);
