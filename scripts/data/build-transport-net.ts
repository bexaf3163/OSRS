// Builds src/data/generated/transportNet.json — the transport networks the route planner (src/domain/travel/travel.ts) uses besides the hand-written transport.json:
// fairy rings (code and tile), charter ship ports with the full fare table, the members' city spells, teleport items (rings, necklaces), quetzals and
// the teleport tablets.
// It needs a network. Run: npm run build-transport-net (a few seconds).
//
// Nothing here is typed from memory: the rings come from the {{Map}} pins of the "Fairy ring" article, the ports and requirements from the
// "Charter ship" map, the fares from {{Charter ship fares}}. A row that cannot be read is skipped and counted, never guessed.
// By hand here are only the lists: the spells and items to read, and the tablets (item name -> the spell whose destination it shares).

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fetchWikitext } from '../../src/services/wikiApi.ts';
import { middleOf, num, pointsOf, templates, wikitext, type Pt } from './wiki.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const OUT = `${root}src/data/generated/transportNet.json`;
const UA = 'osrs-route-money-builder';
const fetchFn = (url: string) => fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20_000) });

/** [[Link|Shown]] -> Shown, [[Link]] -> Link, '''bold''' and templates removed. */
function plain(s: string): string {
  return s
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/'{2,}/g, '')
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** What a stop needs: a completed quest, or a first visit, which a completed quest of that land proves. */
interface Condition { note: string; quest?: string; proof?: string[] }
/** Quests that start in a land the player must have visited once: by hand. */
const VISITS: [RegExp, string[]][] = [
  [/Great Kourend/, ['Client of Kourend', 'The Depths of Despair', 'The Queen of Thieves', 'Tale of the Righteous', 'The Forsaken Tower', 'The Ascent of Arceuus', 'Getting Ahead', 'The Garden of Death', 'A Kingdom Divided']],
  [/Civitas illa Fortis|Children of the Sun/, ["Twilight's Promise", 'Perilous Moons', 'At First Light', 'The Ribbiting Tale of a Lily Pad Labour Dispute', 'Death on the Isle', 'Meat and Greet', 'Ethically Acquired Antiquities', 'The Heart of Darkness', 'Shadows of Custodia', 'Scrambled!', 'The Final Dawn']],
];
function condition(note: string): Condition {
  const quest = /^(?:Requires (?:completion of )?(?:the )?|Completion of |.*after completion of )((?!partial|having|visiting)[A-Z].*?)(?: quest)?(?: is required.*)?\.?$/.exec(note)?.[1];
  // A place only a ship of one's own reaches (Port Roberts) has no proof, so it stays closed.
  const proof = VISITS.find(([land]) => land.test(note))?.[1] ?? (/visit/.test(note) ? [] : undefined);
  return { note, ...(quest ? { quest } : {}), ...(proof ? { proof } : {}) };
}

interface FairyRing extends Condition { code: string; x: number; y: number; place: string; underground: boolean }

function parseFairyRings(text: string): { rings: FairyRing[]; skipped: string[] } {
  const rings: FairyRing[] = [];
  const skipped: string[] = [];
  // Each ring is a table row: |- id="AIQ" | code | {{Map|...|x,y|...}} | location | notes
  for (const row of text.split(/\n\|- id="/).slice(1)) {
    const code = /^([A-Z]{3})"/.exec(row)?.[1];
    if (!code) continue;
    const pin = /\{\{Map\|[^}]*?\|(\d{3,5}),(\d{3,5})\|/.exec(row);
    const cells = row.split(/\n\|(?!\||-)/).slice(1);
    const place = cells[2] ? plain(cells[2]) : '';
    if (!pin || !place) {
      skipped.push(code);
      continue;
    }
    const y = Number(pin[2]);
    const note = cells[3] ? plain(cells[3]) : '';
    // The first sentence that names a condition, if there is one.
    const cond = note.split(/(?<=[.!?])\s+/).find((t) => /\b(Requires?|Completion|Having|must|needed)\b/i.test(t)) ?? '';
    rings.push({ code, x: Number(pin[1]), y, place, ...condition(cond.slice(0, 200)), underground: y >= 4000 });
  }
  return { rings, skipped };
}

interface Port extends Condition { id: string; name: string; x: number; y: number }

function parseCharter(map: string, fares: string): { ports: Port[]; fares: (number | null)[][]; skipped: string[] } {
  const ports: Port[] = [];
  const skipped: string[] = [];
  for (const line of map.split('\n')) {
    const m = /^\|x:(\d+),y:(\d+),title:(.+?),desc:(.*?)(?:,icon:\w+)?$/.exec(line.trim());
    if (!m) continue;
    const name = plain(m[3]);
    ports.push({ id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), name, x: Number(m[1]), y: Number(m[2]), ...condition(plain(m[4])) });
  }
  // The fare table: the header row names the destinations, each following row starts with the origin.
  const header = fares.split('\n|-\n')[1] ?? '';
  const order = [...header.matchAll(/^!\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/gm)].map((x) => plain(x[1]));
  const matrix: (number | null)[][] = [];
  const rows = fares.split('\n|-\n').slice(2);
  const originOrder: string[] = [];
  for (const r of rows) {
    const origin = /!\s*(?:style="[^"]*"\s*\|)?\s*\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/.exec(r)?.[1];
    if (!origin) continue;
    const cells = [...r.matchAll(/^\|(.*)$/gm)].map((c) => c[1].trim());
    if (cells.length !== order.length) {
      skipped.push(plain(origin));
      continue;
    }
    originOrder.push(plain(origin));
    matrix.push(cells.map((c) => (/^\{\{NA\}\}/.test(c) ? null : Number(c.replace(/[,*]/g, '')) || null)));
  }
  // Put the matrix in the order of the ports list: fares[i][j] is from ports[i] to ports[j]; null — no such route.
  const index = (name: string) => ports.findIndex((p) => p.name === name);
  const out: (number | null)[][] = ports.map(() => ports.map(() => null));
  originOrder.forEach((o, ri) => {
    const i = index(o);
    if (i < 0) return;
    order.forEach((d, ci) => {
      const j = index(d);
      if (j >= 0) out[i][j] = matrix[ri][ci];
    });
  });
  return { ports, fares: out, skipped };
}

/** The members' city spells: the article and the name of the place. */
const SPELLS: [string, string][] = [['Camelot Teleport', 'Camelot'], ['Ardougne Teleport', 'Ardougne'], ['Trollheim Teleport', 'Trollheim'], ['Kourend Castle Teleport', 'Kourend Castle'], ['Civitas illa Fortis Teleport', 'Civitas illa Fortis']];
/** Teleport items: rings and necklaces with charges, and quest rewards. */
const ITEMS = ['Ring of dueling', 'Games necklace', 'Amulet of glory', 'Combat bracelet', 'Skills necklace', 'Ring of wealth', 'Necklace of passage', 'Digsite pendant', 'Teleport crystal', "Drakan's medallion", 'Ectophial'];

const link = (s: string | undefined) => /\[\[([^\]|]+)/.exec(s ?? '')?.[1];
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const mapPoint = (text: string): Pt | null => { const pts = templates(text, 'Map').map((m) => pointsOf(m, 0)).find((p) => p.length); return pts ? middleOf(pts) : null; };

async function spellOf(page: string, label: string) {
  const text = await wikitext(page), box = templates(text, 'Infobox Spell')[0], cost = templates(box?.cost ?? '', 'RuneReq')[0], at = mapPoint(text);
  if (!box || !cost || !at || !(num(box.level) > 0)) throw new Error(`${page}: the spell was not understood, nothing was written.`);
  const quest = link(box.quest);
  return { id: slug(page), kind: 'spell', name: page, magic: num(box.level), runes: Object.fromEntries(Object.entries(cost).map(([r, n]) => [r.toLowerCase(), num(n)])), dest: { ...at, label }, members: true, ...(quest ? { quest } : {}) };
}

/** A teleport item: its names, the most charges first, and its surface landings. One that has to be unlocked by hand is left out: the game does not tell. */
async function itemOf(page: string, skipped: string[]) {
  const text = await wikitext(page), box = templates(text, 'Infobox Item')[0] ?? {};
  const names = [...new Set(Object.entries(box).filter(([k]) => /^name\d*$/.test(k)).map(([, v]) => v))];
  const charged = names.filter((n) => /\(\d\)$/.test(n)).sort((a, b) => Number(b.at(-2)) - Number(a.at(-2)));
  const dests = [];
  for (const t of templates(text, 'TeleportLocationLine')) {
    const label = plain(t.name ?? ''), note = t.note ?? '', y = num(t.y);
    const quest = /(?:completion of|completing|Once)\s+\[\[([^\]|]+)/.exec(note)?.[1];
    if (y > 4200 || /unlocked (?:after|by) using|Unlocked upon/.test(note)) { skipped.push(`${page}: ${label}`); continue; }
    dests.push({ x: num(t.x), y, plane: 0, label, ...(quest ? { quest } : {}), ...(num(t.x) < 1950 ? { note: 'Requires a first visit to Great Kourend', proof: VISITS[0][1] } : {}) });
  }
  const at = dests.length ? null : mapPoint(text);
  if (at) dests.push({ ...at, label: 'Port Phasmatys' });
  if (!names.length || !dests.length) throw new Error(`${page}: no names or no landing, nothing was written.`);
  return { id: slug(page), names: charged.length ? charged : names, traded: Object.entries(box).some(([k, v]) => /^tradeable\d*$/.test(k) && /^yes/i.test(v)), dests };
}

/** The landing sites every player has: the other six are built by hand, and the game does not tell which are. */
async function quetzals() {
  const text = await wikitext('Quetzal Transport System');
  return text.split(/\n\|-/).filter((r) => /\|\|\s*Built/.test(r)).map((r) => {
    const at = /x:(\d+),y:(\d+)/.exec(r), name = link(r)!;
    return { id: slug(name), name, x: Number(at![1]), y: Number(at![2]), plane: 0 };
  });
}

async function main() {
  const fr = await fetchWikitext(fetchFn, 'Fairy ring');
  const ch = await fetchWikitext(fetchFn, 'Charter ship');
  const ff = await fetchWikitext(fetchFn, 'Template:Charter ship fares');
  if (!fr || !ch || !ff) throw new Error('A wiki page did not load: nothing was written.');
  const rings = parseFairyRings(fr.text);
  const mapBlock = /\{\{Map\n([\s\S]*?)\n\|mtype=pin/.exec(ch.text)?.[1] ?? '';
  const charter = parseCharter(mapBlock, ff.text);
  if (rings.rings.length < 45) throw new Error(`Only ${rings.rings.length} fairy rings were read: the article changed, nothing was written.`);
  if (charter.ports.length < 15) throw new Error(`Only ${charter.ports.length} charter ports were read: the article changed, nothing was written.`);

  const skipped: string[] = [], items = [];
  const spells = await Promise.all(SPELLS.map(([page, label]) => spellOf(page, label)));
  for (const page of ITEMS) items.push(await itemOf(page, skipped));
  const landings = await quetzals();
  if (landings.length < 8) throw new Error(`Only ${landings.length} quetzal landing sites were read: the article changed, nothing was written.`);

  const data = {
    source: 'OSRS Wiki: "Fairy ring" ({{Map}} pins), "Charter ship" (map), Template:Charter ship fares',
    checked: new Date().toISOString().slice(0, 10),
    note: 'Generated by scripts/data/build-transport-net.ts; do not edit by hand. Tiles are the wiki pins (x, y); y >= 4000 is underground. A fare of null means there is no such route. The tablets are the only hand-written part.',
    fairyRings: rings.rings,
    charter: { ports: charter.ports, fares: charter.fares },
    tablets: [
      { id: 'varrock-tab', item: 'Varrock teleport', spell: 'varrock-teleport' },
      { id: 'lumbridge-tab', item: 'Lumbridge teleport', spell: 'lumbridge-teleport' },
      { id: 'falador-tab', item: 'Falador teleport', spell: 'falador-teleport' },
      { id: 'camelot-tab', item: 'Camelot teleport', spell: 'camelot-teleport' },
      { id: 'ardougne-tab', item: 'Ardougne teleport', spell: 'ardougne-teleport' },
      { id: 'kourend-tab', item: 'Kourend castle teleport', spell: 'kourend-castle-teleport' },
      { id: 'fortis-tab', item: 'Civitas illa fortis teleport', spell: 'civitas-illa-fortis-teleport' },
    ],
    spells, items,
    quetzals: { quest: "Twilight's Promise", overheadSeconds: 5, trees: landings, note: 'Any site to any other on Renu, the quetzal of the quest. The six sites a player has to build are left out.' },
  };
  writeFileSync(OUT, `${JSON.stringify(data, null, 1)}\n`);
  console.log(`fairy rings: ${rings.rings.length} (${rings.rings.filter((r) => r.underground).length} underground), skipped: ${rings.skipped.join(', ') || 'none'}`);
  console.log(`spells: ${spells.length}, teleport items: ${items.length} with ${items.reduce((n, i) => n + i.dests.length, 0)} landings, left out: ${skipped.join('; ')}; quetzal sites: ${landings.length}`);
  console.log(`charter ports: ${charter.ports.length}, fare rows skipped: ${charter.skipped.join(', ') || 'none'}`);
}

main().catch((e) => {
  console.error(String(e instanceof Error ? e.message : e));
  process.exit(1);
});
