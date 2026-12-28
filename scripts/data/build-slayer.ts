// Builds src/data/generated/slayer.json from the OSRS Wiki: each Slayer master's task list (monster, weight and
// the levels and quests a task needs) and the Slayer training page's on-task XP an hour for melee. Tasks that
// need Slayer reward points to unlock are left out, because a master never assigns them until bought. The
// masters' own requirements are checked against the sl-* methods of trainingMethods.json. It needs a network.
// Run: npm run build-slayer
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bucket, num, templates, wikiArticle, wikitables, wikitext, wikitexts } from './wiki.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const OUT = `${root}src/data/generated/slayer.json`;
const MASTERS = [
  { method: 'sl-mazchna', name: 'Mazchna', page: 'Mazchna/Slayer assignments' },
  { method: 'sl-vannaka', name: 'Vannaka', page: 'Vannaka' },
  { method: 'sl-chaeldar', name: 'Chaeldar', page: 'Chaeldar' },
  { method: 'sl-konar', name: 'Konar quo Maten', page: 'Konar quo Maten' },
  { method: 'sl-nieve', name: 'Nieve', page: 'Nieve/Slayer assignments' },
  { method: 'sl-duradel', name: 'Duradel', page: 'Duradel/Slayer assignments' },
];

/** What a cell shows: "[[A|B]]s" is "Bs", templates and tags dropped. */
const shown = (cell: string) => cell.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\{\{[^}]*\}\}|<[^>]*>/g, '').trim();
// A plural 's' is dropped: master tables say "Kalphite" and "Suqahs" where the rate table says "Kalphites" and "Suqah".
const key = (monster: string) => shown(monster).toLowerCase().replace(/s$/, '');

/** The melee rate of a "Approx. XP/h" cell: the "(Melee)" figure, else the first one whose label names no other
 *  style or tool (cannon, Magic, a bow). Null when every figure needs something melee does not. */
function meleeRate(cell: string): [number, number] | null {
  const parts = cell.split(/<br\s*\/?>/).map((p) => /([\d,]+)(?:\s*[–-]\s*([\d,]+))?\s*(?:\(([^)]*)\))?/.exec(shown(p))).filter((m) => m !== null);
  const pick = parts.find((m) => /^melee$/i.test(m[3] ?? '')) ?? parts.find((m) => !/magic|cannon|venator|bow|barrage|burst|ranged|melee/i.test(m[3] ?? ''));
  return pick ? [num(pick[1]), num(pick[2] ?? pick[1])] : null;
}

const problems: string[] = [];
const training = await wikitext('Slayer training');
const summary = wikitables(training).find((t) => t.headers.some((h) => /XP\/h/.test(h)));
if (!summary) throw new Error('Slayer training: no task summary table');
const rates: Record<string, [number, number]> = {};
for (const row of summary.rows) {
  const rate = meleeRate(row.at(-1) ?? '');
  if (rate?.[0]) rates[key(row[0])] = rate;
}

const access = wikitables(training)[0].rows;
const methods = (JSON.parse(readFileSync(`${root}src/data/authored/trainingMethods.json`, 'utf8')) as { methods: { id: string; needs?: { type: string; skill?: string; min?: number; quest?: string }[] }[] }).methods;
const masters: Record<string, { name: string; tasks: { monster: string; weight: number; skills: Record<string, number>; quests: string[]; anyQuest?: true; foe?: string }[] }> = {};
for (const master of MASTERS) {
  // The master's own requirements ("[[Lost City]], 70 combat or 99 Slayer") against the method's needs.
  const use = access.find((r) => shown(r[0]).startsWith(master.name))?.[2].split(' or ')[0] ?? '';
  const wants = { combat: num(/(\d+) combat/.exec(use)?.[1]) || 0, slayer: num(/\+(\d+) Slayer/.exec(use)?.[1]) || 0, quests: [...use.matchAll(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g)].map((q) => q[1]) };
  const needs = methods.find((m) => m.id === master.method)?.needs ?? [];
  const has = (skill: string) => needs.find((n) => n.type === 'skill' && n.skill === skill)?.min ?? 0;
  if (has('combat') !== wants.combat || has('slayer') !== wants.slayer || wants.quests.some((q) => !needs.some((n) => n.quest === q))) problems.push(`${master.method}: needs differ from the Wiki's "${use}"`);

  const table = wikitables(await wikitext(master.page)).find((t) => t.headers.some((h) => /weight/i.test(h)));
  if (!table) { problems.push(`${master.page}: no task table`); continue; }
  const col = (re: RegExp) => table.headers.findIndex((h) => re.test(h));
  const [mon, req] = [col(/Monster/), col(/Unlock requirement/)];
  const tasks = table.rows.flatMap((row) => {
    const text = row[req] ?? '';
    const last = row.at(-1) ?? '';
    const weight = num(/weight\|(\d+)/.exec(last)?.[1] ?? last);
    if (!weight) { problems.push(`${master.name}: no weight for ${row[mon]}`); return []; }
    if (/unlocked/i.test(text)) return [];
    const skills = Object.fromEntries([...text.matchAll(/\{\{SCP\|(\w+)\|(\d+)\}\}/g)].map((s) => [s[1].toLowerCase(), Number(s[2])]));
    const quests = [...text.matchAll(/(?:completion of|started|or|and) \[\[([^\]|#]+)/g)].map((q) => q[1]);
    return [{ monster: shown(row[mon]), weight, skills, quests, ...(/\]\] or \[\[/.test(text) ? { anyQuest: true as const } : {}) }];
  });
  masters[master.method] = { name: master.name, tasks };
}
/** A task's monster article, which times its kills when the Wiki gives the task no rate (slayerRates.ts): the master's name in the singular ("Hill Giants" is "Hill Giant"), or for a task of mixed monsters the one players train on. */
const FOES: Record<string, string> = { bear: 'Grizzly bear', dog: 'Guard dog', crab: 'Sand Crab', elve: 'Elf Warrior', kalphite: 'Kalphite Worker', shade: 'Loar Shade', 'spiritual creature': 'Spiritual warrior', 'sea snake': 'Sea Snake Young', troll: 'Mountain troll', vampyre: 'Feral Vampyre' };
const foes = new Map<string, string | null>();
for (const t of Object.values(masters).flatMap(m => m.tasks)) {
  const k = key(t.monster);
  if (!foes.has(k)) foes.set(k, await wikiArticle(FOES[k] ?? shown(t.monster).replace(/ies$/, 'y').replace(/ves$/, 'f').replace(/([^s])s$/, '$1'))
    .then(a => /\{\{\s*Infobox Monster/i.test(a.wikitext) ? a.title : null, () => null));
  const foe = foes.get(k);
  if (foe) t.foe = foe;
}
// Where each task is killed: the reviewed places of slayer.defs.json, with the tile and the monsters of the Wiki's own location rows.
interface Place { url: string; also?: string[]; quests?: string[]; skills?: Record<string, number>; items?: string[][]; note?: string; /** Where the Wiki has no location row. */ spot?: { x: number; y: number; plane: number; npcs: string[]; level: number } }
const defs = JSON.parse(readFileSync(`${root}scripts/data/slayer.defs.json`, 'utf8')) as { places: Record<string, Place>; tasks: Record<string, { at: string[]; items?: string[][]; per?: number }> };
const kinds = await bucket("bucket('infobox_monster').select('page_name','slayer_category')") as { page_name: string; slayer_category?: string[] }[];
// A boss counts for its task too, but the task is not to fight it.
const bosses = new Set(kinds.filter((k) => k.slayer_category?.includes('Bosses')).map((k) => k.page_name));
const pagesOf = (task: string) => [...new Set(kinds.filter((k) => k.slayer_category?.includes(task) && !bosses.has(k.page_name)).map((k) => k.page_name))];
const texts = await wikitexts([...new Set(Object.keys(defs.tasks).flatMap(pagesOf))]);
const levelsOf = (text = '') => [...text.matchAll(/\d+/g)].map((m) => Number(m[0]));
const tasks = Object.fromEntries(Object.entries(defs.tasks).map(([task, { at, ...needs }]) => {
  const rows = pagesOf(task).flatMap((page) => templates(texts.get(page) ?? '', 'LocLine').map((line) => ({ line, page })));
  const places = at.flatMap((name) => {
    const { also = [], spot, url: _url, ...rule } = defs.places[name];
    if (spot) return [{ label: name, ...spot, ...rule }];
    const here = rows.filter(({ line }) => [name, ...also].includes(/\[\[([^\]|#]+)/.exec(line.location ?? '')?.[1].trim() ?? ''))
      .map(({ line, page }) => ({ name: shown(line.name ?? page).replace(/ \(.*\)$/, ''), levels: levelsOf(line.levels), plane: Number(line.plane) || 0, tiles: [...Object.values(line).join('|').matchAll(/x:(\d+),y:(\d+)/g)].map((m) => [Number(m[1]), Number(m[2])]) }))
      .filter((r) => r.tiles.length > 0);
    if (!here.length) { problems.push(`${task}: no monster at ${name}`); return []; }
    // The largest group, without stairs when there is one, at its spawn nearest to the middle.
    const low = here.filter((r) => r.plane === 0 && r.tiles.length > 3);
    const main = (low.length ? low : here).reduce((a, b) => (b.tiles.length > a.tiles.length ? b : a)), mid = [0, 1].map((i) => main.tiles.reduce((sum, t) => sum + t[i], 0) / main.tiles.length);
    const [x, y] = main.tiles.reduce((a, b) => (Math.hypot(b[0] - mid[0], b[1] - mid[1]) < Math.hypot(a[0] - mid[0], a[1] - mid[1]) ? b : a));
    return [{ label: name.replace(/ \(location\)$/, ''), x, y, plane: main.plane, npcs: [...new Set(here.map((r) => r.name))], level: Math.min(...main.levels), ...rule }];
  });
  return [task, { places, ...needs }];
}));
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }

writeFileSync(OUT, JSON.stringify({
  source: 'OSRS Wiki Slayer master assignment tables and Slayer training task summary (melee XP an hour), scripts/data/build-slayer.ts',
  generatedAt: new Date().toISOString().slice(0, 10),
  masters,
  rates,
  tasks,
}, null, 2) + '\n');
for (const [id, m] of Object.entries(masters)) {
  const all = m.tasks.reduce((a, t) => a + t.weight, 0), known = m.tasks.reduce((a, t) => a + (rates[key(t.monster)] ? t.weight : 0), 0);
  const timed = m.tasks.reduce((a, t) => a + (!rates[key(t.monster)] && t.foe ? t.weight : 0), 0);
  console.log(`${id}: ${m.tasks.length} tasks, ${Math.round((known / all) * 100)}% of the weight has a melee rate, ${Math.round((timed / all) * 100)}% more a monster article`);
}
