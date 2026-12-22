// Builds src/data/generated/processing.json from scripts/data/processing.defs.json: what the processing engine (src/domain/training/processingRates.ts) needs, read from the OSRS
// Wiki and checked, so a new recipe, furnace, anvil or fire is an entry in the definitions and a run of this script, not a change of code:
//   - each recipe: the product page's free {{Recipe}} for the skill (level, XP, ticks at the Make-X pace, tools, materials and their amounts, output);
//   - its success chance: the page's {{Skilling success chart}} line for a fire or range (cooking), or the recipe's "N% chance" note (an iron bar);
//   - whether each material stacks (one bag slot for all of it): its {{Infobox Item}};
//   - each furnace and anvil: its row of the article's location table (the map point, free or members, and the wiki's distance from the bank);
//   - each fire: its {{ObjectLocLine}} spawn nearest a named place, and the bank players use from it.
// Run: npm run build-processing. Needs a network.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chebyshev, locLines, mapPoint, middleOf, num, recipeTicks, successCharts, templates, wikitables, wikitext, type Pt } from './wiki.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const OUT = `${root}src/data/generated/processing.json`;

type Kind = 'furnace' | 'anvil' | 'fire' | 'altar';
interface StationDef { objectName?: string; kind: Kind; page: string; row?: string; location?: string; near?: string; bank?: string;
  /** An altar in the open, with no ruins to enter (the Dark Altar). */
  open?: boolean;
  /** A fire the player lights a few tiles from a bank (the Grand Exchange, where its building forbids fires): bankTiles away from it. */
  lit?: boolean; bankTiles?: number;
  /** A range from the page's list of the ranges closest to a bank ("* 22 spaces - [[Al Kharid]] - Range north of bank"): the tiles come from that line. */
  listed?: string }
interface TickEvidence { page: string; evidence: string; ticks: number }
/** A house-party gilded altar: the guide's sentences for the XP bonus, the hourly pace (bank trips included) and the unnoting fee. */
interface AltarDef { page: string; bonus: string; percent: number; pace: string; perHour: number; fee: string; coins: number;
  /** The guide's sentence for the share of offerings not consumed (the Chaos altar): each used bone then gives its XP 1 / (1 - share) times. */
  saved?: { evidence: string; percent: number } }
/**
 * The libation bowl: a blessed bone breaks into `shards` blessed bone shards (the shards page's table), each offered for `xpEach` with blessed
 * sunfire wine; one jug serves `perJug` shards and takes `splinters` sunfire splinters. The guide gives the pace and the unnoting fee.
 */
interface LibationDef { page: string; level: number; shards: number; shardsEvidence: string; xpEach: number; xpEvidence: string; perJug: number; jugEvidence: string;
  splinters: number; splintersEvidence: string; guide: string; pace: string; perHour: number; fee: string; coins: number }
interface RecipeDef { id: string; page: string; skill: string; facility: Kind | null; members?: boolean; /** Lit with a tinderbox (Firemaking): read from the log's {{Firemaking info}}. */ light?: boolean;
  consume?: { level: number; xp: number; xpEvidence: string; action: TickEvidence; samePace?: { page: string; evidence: string }; altar?: AltarDef; libation?: LibationDef };
  spell?: { page: string; materialPage: string; successEvidence: string; batchSize: number };
  /** The item (the page) alched with this spell for coins. */
  alch?: { spell: string };
  wholeBatch?: boolean;
  /** A worn item that makes every action succeed (Ring of forging: iron bars), proven by its page; one charge per action. */
  forging?: { item: string; evidence: string };
  /** An ensouled head (the page) raised by this spell at the Dark Altar and killed; the guide gives the most an hour. */
  reanimate?: { spell: string; monster: string; guide: string; evidence: string; perHour: number };
  /** Batch size is an app preparation choice. Work/wait ticks must match the Wiki recipe's timing note and total. */
  batch?: { size: number; workTicks: number; waitTicks: number; workEvidence: string; waitEvidence: string }; successLabel?: string;
  /** An instant action (its recipe has 0 ticks, like cleaning a herb) takes the guide sentence's count per hour as its pace. */
  pace?: { page: string; evidence: string; perHour: number };
  /** No-XP steps made first, last step first (Plain pizza: "Uncooked pizza", then "Incomplete pizza"): each page's {{Recipe}} materials
   * replace its product among the inputs and its Make-X ticks add to the action. */
  prep?: string[];
}
/** Lighting logs: the action length (checked against its evidence line) and the lighting success chart, one for every log. */
interface LightDef { ticks: { page: string; evidence: string; ticks: number }; chart: { page: string; label: string; line: string } }
interface Defs { consumableUses?: { name: string; page: string; uses: number; evidence: string }[]; stations: StationDef[]; recipes: RecipeDef[]; methods: Record<string, string[]>; light?: LightDef }

const defs = JSON.parse(readFileSync(`${root}scripts/data/processing.defs.json`, 'utf8')) as Defs;
const places = (JSON.parse(readFileSync(`${root}src/data/generated/majorLocations.json`, 'utf8')) as { locations: Record<string, Pt & { label: string; kind: string }> }).locations;
const methods = (JSON.parse(readFileSync(`${root}src/data/authored/trainingMethods.json`, 'utf8')) as { methods: { id: string; skill: string; members: boolean }[] }).methods;

const problems: string[] = [];
const fail = (what: string, why: string) => problems.push(`${what}: ${why}`);
const plain = (s: string) => s.replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g, '$2').trim();

// Stations.
const stations = [];
const pages = new Map<string, string>();
const page = async (p: string) => { if (!pages.has(p)) pages.set(p, await wikitext(p)); return pages.get(p)!; };
for (const s of defs.stations) {
  const what = `${s.kind} @ ${s.row ?? s.location ?? s.listed}`;
  const text = await page(s.page);
  const sceneNames = [...new Set(templates(text, 'Infobox Scenery').flatMap(box => Object.entries(box)
    .filter(([key]) => /^name\d*$/.test(key)).map(([, value]) => plain(value)).filter(Boolean)))];
  const scene = s.objectName ?? (sceneNames.length === 1 ? sceneNames[0] : undefined);
  if (!scene || !sceneNames.includes(scene)) { fail(what, 'select a verified scene object name from the station page'); continue; }
  const objectNames = [scene];
  if (s.lit) {
    const bank = s.bank ? places[s.bank] : undefined;
    if (!bank || bank.kind !== 'bank' || !s.bankTiles) { fail(what, 'a lit fire needs a bank of majorLocations.json and its distance in tiles'); continue; }
    const label = `Your own fire by the ${s.bank}`;
    stations.push({ kind: s.kind, objectNames, label, place: { x: bank.x, y: bank.y, plane: bank.plane, label }, bankTiles: s.bankTiles, lit: true, members: false });
    continue;
  }
  if (s.listed) {
    const line = text.split('\n').map(plain).find((l) => new RegExp(`^\\*\\s*\\d+ spaces - ${s.listed} - `).test(l));
    const tiles = Number(/(\d+) spaces/.exec(line ?? '')?.[1]);
    const bank = s.bank ? places[s.bank] : undefined;
    if (!(tiles > 0)) { fail(what, `no "N spaces - ${s.listed} - ..." line on ${s.page}`); continue; }
    if (!bank || bank.kind !== 'bank') { fail(what, `${s.bank} is not a bank of majorLocations.json`); continue; }
    stations.push({ kind: s.kind, objectNames, label: `${s.listed} ${s.page.toLowerCase()}`, place: { x: bank.x, y: bank.y, plane: bank.plane, label: s.bank },
      bankTiles: tiles, members: false });
    continue;
  }
  if (s.kind === 'altar') {
    const box = templates(text, 'Infobox Scenery')[0] ?? {};
    const at = mapPoint(box.map ?? '');
    if (s.open) {
      if (!at || !s.bank || places[s.bank]?.kind !== 'bank' || chebyshev(at, places[s.bank]) > 500) { fail(s.page, 'altar map or bank is missing'); continue; }
      stations.push({ kind: s.kind, objectNames, label: s.page, place: { ...at, label: s.page }, bank: s.bank, members: /^yes$/i.test(box.members ?? '') });
      continue;
    }
    const outside = templates(text, 'Map').find((m) => /mysterious ruins/i.test(m.caption ?? ''));
    const entry = outside ? mapPoint(`{{Map|x=${outside.x}|y=${outside.y}}}`) : null;
    const portals = templates(await page('Portal (Runecrafting)'), 'Infobox Scenery')[0] ?? {};
    const version = Object.entries(portals).find(([k, v]) => /^version\d+$/.test(k) && `${v} Altar` === s.page)?.[0].slice(7);
    const portal = version ? mapPoint(portals[`map${version}`] ?? '') : null;
    if (!at || !entry || !portal || chebyshev(at, portal) > 100 || !s.bank || places[s.bank]?.kind !== 'bank' || chebyshev(entry, places[s.bank]) > 500) {
      fail(s.page, 'altar/ruins/exit-portal maps or bank are missing/inconsistent'); continue;
    }
    stations.push({ kind: s.kind, objectNames, label: s.page, place: { ...at, label: s.page }, entry: { ...entry, label: `${s.page}: mysterious ruins` }, portal,
      bank: s.bank, members: /^yes$/i.test(box.members ?? '') });
    continue;
  }
  if (s.row) {
    // The article's location table: the row whose first cell is exactly the location, with a {{Map}} point and a distance from the bank in tiles.
    const row = wikitables(text).flatMap((t) => t.rows).find((r) => r[0] === s.row);
    if (!row) { fail(what, `no row "${s.row}" in the tables of ${s.page}`); continue; }
    const at = mapPoint(row.join(' '));
    const tiles = num(/^\s*(\d+)/.exec(row[1] ?? '')?.[1]);
    const members = /\{\{Members\|\s*yes/i.test(row.join(' '));
    if (!at) { fail(what, 'the row has no map point'); continue; }
    if (!(tiles > 0)) { fail(what, `the row has no distance from the bank ("${row[1]}")`); continue; }
    const label = new RegExp(s.kind, 'i').test(plain(s.row)) ? plain(s.row) : `${plain(s.row)} ${s.kind}`;
    stations.push({ kind: s.kind, objectNames, label, place: { ...at, label }, bankTiles: tiles, members });
    continue;
  }
  // A spawn group of the object near a named place (the fire west of the Barbarian Village fishing spots), banked at a named bank.
  const near = s.near ? places[s.near] : undefined;
  if (!near) { fail(what, `${s.near} is not in majorLocations.json`); continue; }
  if (!s.bank || places[s.bank]?.kind !== 'bank') { fail(what, `${s.bank} is not a bank of majorLocations.json`); continue; }
  const groups = locLines(text, 'ObjectLocLine').filter((l) => l.location === s.location && l.pts.length);
  const best = groups.map((g) => ({ g, mid: middleOf(g.pts) })).sort((a, b) => chebyshev(a.mid, near) - chebyshev(b.mid, near))[0];
  if (!best || chebyshev(best.mid, near) > 30) { fail(what, `no ObjectLocLine "${s.location}" on ${s.page} within 30 tiles of ${s.near}`); continue; }
  const label = `${plain(s.location ?? '')} ${s.kind}`;
  stations.push({ kind: s.kind, objectNames, label, place: { ...best.mid, label }, bank: s.bank, members: best.g.members });
}

// Recipes.
const stackCache = new Map<string, boolean>();
async function stacks(item: string): Promise<boolean> {
  if (!stackCache.has(item)) {
    const box = templates(await wikitext(item), 'Infobox Item')[0] ?? {};
    const v = box.stackable ?? box.stackable1 ?? '';
    if (!/^(yes|no)$/i.test(v.trim())) fail(item, `its Infobox Item does not say stackable yes or no ("${v}")`);
    stackCache.set(item, /^yes$/i.test(v.trim()));
  }
  return stackCache.get(item)!;
}
/** The ticks of one action at the Make-X pace: the note's "increases to N" or "N ticks for the rest" when the first action is quicker. */
const FACILITY: Record<Kind, RegExp> = { furnace: /furnace/i, anvil: /anvil/i, fire: /range|fire/i, altar: /altar/i };

// Lighting logs: one action length and one success chart for every log (Firemaking), checked on the wiki once.
let light: { ticks: number; low: number; high: number } | null = null;
if (defs.light) {
  const L = defs.light;
  const line = (await wikitext(L.ticks.page)).split('\n').find((l) => l.includes(L.ticks.evidence));
  const chart = successCharts(await wikitext(L.chart.page)).find((c) => c.label === L.chart.label)?.lines.find((l) => l.label === L.chart.line);
  if (!line || !new RegExp(`\\b${L.ticks.ticks} ticks`).test(line)) fail('light', `no "${L.ticks.evidence}" line saying ${L.ticks.ticks} ticks on ${L.ticks.page}`);
  else if (!chart) fail('light', `no "${L.chart.line}" line in the "${L.chart.label}" chart on ${L.chart.page}`);
  else light = { ticks: L.ticks.ticks, low: chart.low, high: chart.high };
}

const recipes = [];
for (const d of defs.recipes) {
  const text = await wikitext(d.page);
  if (d.spell) {
    const s = d.spell;
    const box = templates(text, 'Infobox Spell')[0] ?? {};
    const mat = templates(await wikitext(s.materialPage), 'Recipe').find((r) => !/^yes$/i.test(r.members ?? ''));
    const runes = templates(box.cost ?? '', 'RuneReq')[0] ?? {};
    const ticks = /^(\d+) ticks$/.exec(box.speed ?? '');
    if (!mat || !text.includes(s.successEvidence) || !ticks || !(num(box.level) > 0) || !(num(box.exp) > 0)
      || !Object.keys(runes).length || !(s.batchSize > 0) || !Number.isInteger(s.batchSize) || !mat.output1
      || !mat.skill1 || !(num(mat.skill1lvl) > 0)) { fail(d.id, 'spell/material evidence incomplete'); continue; }
    const staffData = (JSON.parse(readFileSync(`${root}src/data/authored/spells.json`, 'utf8')) as { staffs: Record<string, { name: string }> }).staffs;
    const inputs = [];
    for (let i = 1; mat[`mat${i}`]; i++) {
      const name = plain(mat[`mat${i}`]);
      inputs.push({ name, qty: num(mat[`mat${i}quantity`]) || 1, stacks: await stacks(name) });
    }
    for (const [element, qty] of Object.entries(runes)) {
      if (!(num(qty) > 0)) { fail(d.id, `invalid ${element} rune quantity`); continue; }
      const name = `${element} rune`;
      inputs.push({ name, qty: num(qty), stacks: await stacks(name), ...(staffData[element.toLowerCase()] ? { staff: staffData[element.toLowerCase()].name } : {}) });
    }
    recipes.push({ id: d.id, skill: d.skill, level: num(box.level), xp: num(box.exp), ticks: Number(ticks[1]), facility: null, tools: [], inputs,
      output: { name: plain(mat.output1), qty: num(mat.output1quantity) || 1 }, batchSize: s.batchSize,
      requires: [{ skill: (mat.skill1 ?? '').toLowerCase(), level: num(mat.skill1lvl) }], members: /^yes$/i.test(box.members ?? ''),
      source: `https://oldschool.runescape.wiki/w/${encodeURIComponent(s.page.replace(/ /g, '_'))}` });
    continue;
  }
  if (d.reanimate) {
    const q = d.reanimate, box = templates(await wikitext(q.spell), 'Infobox Spell')[0] ?? {}, runes = templates(box.cost ?? '', 'RuneReq')[0] ?? {};
    const prayer = templates(await wikitext(q.monster), 'Prayer info')[0] ?? {}, guided = plain(await page(q.guide)).includes(q.evidence) && q.evidence.includes(`${q.perHour}`);
    if (!guided || !(num(box.level)! > 0) || !(num(box.speed)! > 0) || !(num(prayer.xp)! > 0) || !Object.keys(runes).length) { fail(d.id, 'spell, Prayer XP or guide evidence incomplete'); continue; }
    const inputs = [{ name: plain(d.page), qty: 1, stacks: await stacks(d.page) }];
    for (const [rune, qty] of Object.entries(runes)) inputs.push({ name: `${rune} rune`, qty: num(qty)!, stacks: await stacks(`${rune} rune`) });
    recipes.push({ id: d.id, skill: d.skill, level: num(prayer.level) ?? 1, xp: num(prayer.xp), ticks: num(box.speed), facility: d.facility, station: 'Dark Altar', tools: [], inputs, output: null,
      requires: [{ skill: 'magic', level: num(box.level)! }], foe: q.monster, mostPerHour: q.perHour, members: true,
      source: `https://oldschool.runescape.wiki/w/${encodeURIComponent(d.page.replace(/ /g, '_'))}` });
    continue;
  }
  if (d.alch) {
    // Alchemy: the item and the spell's runes in, 60% of the item's value in coins out (the Wiki's high alchemy rule).
    const box = templates(await wikitext(d.alch.spell), 'Infobox Spell')[0] ?? {};
    const runes = templates(box.cost ?? '', 'RuneReq')[0] ?? {};
    const ticks = /^(\d+) ticks$/.exec(box.speed ?? '');
    const item = templates(text, 'Infobox Item')[0];
    const value = num(item?.value);
    if (!item || !(value > 0) || !ticks || !(num(box.level) > 0) || !(num(box.exp) > 0) || !Object.keys(runes).length) { fail(d.id, 'alchemy evidence incomplete'); continue; }
    const staffData = (JSON.parse(readFileSync(`${root}src/data/authored/spells.json`, 'utf8')) as { staffs: Record<string, { name: string }> }).staffs;
    const inputs = [{ name: plain(d.page), qty: 1, stacks: await stacks(d.page) }];
    for (const [element, qty] of Object.entries(runes)) {
      const name = `${element} rune`;
      inputs.push({ name, qty: num(qty), stacks: await stacks(name), ...(staffData[element.toLowerCase()] ? { staff: staffData[element.toLowerCase()].name } : {}) });
    }
    recipes.push({ id: d.id, skill: d.skill, level: num(box.level), xp: num(box.exp), ticks: Number(ticks[1]), facility: null, tools: [], inputs,
      output: { name: 'Coins', qty: Math.floor(value * 0.6) }, members: /^yes$/i.test(item.members ?? ''),
      source: `https://oldschool.runescape.wiki/w/${encodeURIComponent(d.page.replace(/ /g, '_'))}` });
    continue;
  }
  if (d.consume) {
    const c = d.consume;
    const action = (await wikitext(c.action.page)).split('\n').find((l) => l.includes(c.action.evidence));
    const item = templates(text, 'Infobox Item')[0];
    const xpMatch = /give (\d+(?:\.\d+)?) \[\[Prayer\]\] experience when (?:buried|scattered)/.exec(c.xpEvidence);
    // Ashes: the Wiki times scattering only alongside burying (the same pace), so the burying line carries the ticks.
    const paced = !c.samePace || (await wikitext(c.samePace.page)).includes(c.samePace.evidence);
      const guide = c.altar ? plain(await page(c.altar.page)) : '';
      const altarOk = !c.altar || [[c.altar.bonus, `${c.altar.percent}%`], [c.altar.pace, c.altar.perHour.toLocaleString('en-US')], [c.altar.fee, `${c.altar.coins} coins`],
        ...(c.altar.saved ? [[c.altar.saved.evidence, `${c.altar.saved.percent}%`]] : [])]
        .every(([line, value]) => guide.includes(line) && line.includes(value));
      // Offerings not consumed: the hourly pace counts offerings, the recipe counts the bones used.
      const used = 1 - (c.altar?.saved?.percent ?? 0) / 100;
      const lib = c.libation;
      const says = (line: string, value: number) => line.includes(value.toLocaleString('en-US')) || line.includes(['zero', 'one', 'two', 'three', 'four'][value] ?? '-');
      const shardText = lib ? await wikitext(lib.page) : '', libGuide = lib ? plain(await page(lib.guide)) : '';
      const libOk = !lib || ([[lib.shardsEvidence, lib.shards], [lib.xpEvidence, lib.xpEach], [lib.jugEvidence, lib.perJug]] as const).every(([line, value]) => shardText.includes(line) && says(line, value))
        && ([[lib.splintersEvidence, lib.splinters], [lib.pace, lib.perHour], [lib.fee, lib.coins]] as const).every(([line, value]) => libGuide.includes(line) && says(line, value));
    if (!item || !text.includes(c.xpEvidence) || !xpMatch || Number(xpMatch[1]) !== c.xp || d.skill !== 'prayer'
      || !action || !paced || !altarOk || !libOk || !action.includes(`${c.action.ticks} ticks per bone`) || !(c.level > 0) || !(c.xp > 0) || !(c.action.ticks > 0)) {
      fail(d.id, 'consumption XP/action evidence does not match the source'); continue;
    }
    recipes.push({ id: d.id, skill: d.skill, level: lib?.level ?? c.level, xp: lib ? lib.shards * lib.xpEach : c.xp * (c.altar?.percent ?? 100) / 100 / used, ticks: c.action.ticks,
      ...(c.altar ? { perHour: c.altar.perHour * used, fee: c.altar.coins } : lib ? { perHour: lib.perHour, fee: lib.coins } : {}), facility: null, tools: [],
      inputs: [{ name: plain(d.page), qty: 1, stacks: await stacks(d.page) },
        ...(lib ? [{ name: 'Sunfire splinters', qty: lib.shards * lib.splinters / lib.perJug, stacks: true }, { name: 'Jug of wine', qty: lib.shards / lib.perJug, stacks: false }] : [])],
      output: null, members: !!c.altar || !!lib || /^yes$/i.test(item.members ?? ''),
      source: `https://oldschool.runescape.wiki/w/${encodeURIComponent(d.page.replace(/ /g, '_'))}` });
    continue;
  }
  if (d.light) {
    // The log's {{Firemaking info}}: the tinderbox version's level and XP. A failed light keeps the log (retry): it costs time, not the log.
    const fi = templates(text, 'Firemaking info')[0] ?? {};
    const k = Object.entries(fi).find(([key, v]) => /^version\d+$/.test(key) && /^tinderbox$/i.test(v.trim()))?.[0].slice(7);
    // Since 2026 the template gives the tinderbox light as plain level and xp; older pages name a Tinderbox version.
    const level = num(k ? fi[`skill1lvl${k}`] : fi.level);
    const xp = num(k ? fi[`skill1exp${k}`] : fi.xp);
    if (!light || !(level > 0) || !(xp > 0)) { fail(d.id, `no tinderbox level and XP in the {{Firemaking info}} of ${d.page}`); continue; }
    const log = plain(d.page);
    recipes.push({
      id: d.id, skill: d.skill, level, xp, ticks: light.ticks, facility: null, tools: ['Tinderbox'], inputs: [{ name: log, qty: 1, stacks: await stacks(log) }],
      output: null, success: { low: light.low, high: light.high }, retry: true,
      source: `https://oldschool.runescape.wiki/w/${encodeURIComponent(d.page.replace(/ /g, '_'))}`,
    });
    continue;
  }
  const r = templates(text, 'Recipe').find((x) => (x.skill1 ?? '').toLowerCase() === d.skill && /^yes$/i.test(x.members ?? '') === Boolean(d.members));
  if (!r) { fail(d.id, `no ${d.members ? 'members' : 'free'} {{Recipe}} for ${d.skill} on ${d.page}`); continue; }
  if (d.facility ? !FACILITY[d.facility].test(r.facilities ?? '') : (r.facilities ?? '').trim()) {
    fail(d.id, `the recipe's facilities are "${r.facilities ?? ''}", not ${d.facility ?? 'none'}`); continue;
  }
  const inputs = [];
  for (let i = 1; r[`mat${i}`]; i++) {
    const name = plain(r[`mat${i}`]);
    // An elemental rune in a recipe (Enchant amulets) is replaced by its staff, as the spell recipes above do.
    const element = /^(air|water|earth|fire) rune$/i.exec(name)?.[1].toLowerCase();
    const staff = element ? (JSON.parse(readFileSync(`${root}src/data/authored/spells.json`, 'utf8')) as { staffs: Record<string, { name: string }> }).staffs[element] : undefined;
    inputs.push({ name, qty: num(r[`mat${i}quantity`]) || 1, stacks: await stacks(name), ...(staff ? { staff: staff.name } : {}) });
  }
  const tools = (r.tools ?? '').split(/,|<br\s*\/?>/).map(plain).filter(Boolean);
  const carried = d.wholeBatch ? tools.find((n) => / talisman$/i.test(n)) : undefined;
  const equipped = d.wholeBatch ? tools.find((n) => / tiara$/i.test(n)) : undefined;
  const every = d.wholeBatch ? /every (\d+)(?:st|nd|rd|th) level/i.exec(r.notes ?? '') : null;
  if (d.wholeBatch) {
    const guide = plain(await page('Free-to-play Runecraft training')).toLowerCase();
    if (d.skill !== 'runecraft' || !carried || !equipped || !every || inputs.length !== 1 || inputs[0].name !== 'Rune essence'
      || !guide.includes('pure essence or rune essence')) { fail(d.id, 'whole-inventory crafting/access/essence evidence incomplete'); continue; }
  }
  // shortcut: the raw materials ride in the bag (9 pizzas a trip) while players combine at the bank and carry 28 uncooked pizzas,
  // so the rate is a little slow; replace with bank-side prep timing if that difference ever decides a plan.
  let prepTicks = 0;
  for (const p of d.prep ?? []) {
    const pr = templates(await page(p), 'Recipe').find((x) => (x.skill1 ?? '').toLowerCase() === d.skill);
    const at = pr ? inputs.findIndex((i) => i.name === plain(pr.output1 ?? '')) : -1;
    if (!pr || at < 0 || !(recipeTicks(pr) > 0) || num(pr.skill1exp) !== 0) { fail(d.id, `${p} is not a no-XP step making an input of ${d.page}`); prepTicks = NaN; break; }
    const mats = [];
    // The wiki may skip a number (Uncooked pizza: mat1 and mat3), so every slot is read.
    for (let i = 1; i <= 10; i++) if (pr[`mat${i}`]) mats.push({ name: plain(pr[`mat${i}`]), qty: num(pr[`mat${i}quantity`]) || 1, stacks: await stacks(plain(pr[`mat${i}`])) });
    inputs.splice(at, 1, ...mats);
    prepTicks += recipeTicks(pr);
  }
  if (Number.isNaN(prepTicks)) continue;
  // An hour is 6,000 ticks.
  const paced = d.pace && plain(await page(d.pace.page)).includes(d.pace.evidence) && d.pace.evidence.includes(d.pace.perHour.toLocaleString('en-US')) ? 6000 / d.pace.perHour : null;
  if (d.pace && !paced) { fail(d.id, 'pace evidence not found'); continue; }
  const ticks = (paced ?? d.batch?.workTicks ?? recipeTicks(r)) + prepTicks;
  if (d.batch && (!(d.batch.size > 0) || !Number.isInteger(d.batch.size) || !(d.batch.workTicks > 0) || !(d.batch.waitTicks >= 0)
    || num(r.ticks) !== d.batch.workTicks + d.batch.waitTicks || !(r.ticksnote ?? '').includes(d.batch.workEvidence)
    || !(r.ticksnote ?? '').includes(d.batch.waitEvidence))) { fail(d.id, 'batch work/wait evidence does not match the recipe'); continue; }
  const level = num(r.skill1lvl);
  const xp = num(r.skill1exp);
  if (!(ticks > 0) || !(level > 0) || !(xp > 0) || !inputs.length || !r.output1) { fail(d.id, `incomplete recipe ${JSON.stringify(r)}`); continue; }
  // Success: a cooking chart's fire-or-range line (low/high of the skilling success formula, burning stops where it reaches 1), or a flat "N% chance".
  const chart = successCharts(text).flatMap((c) => c.lines).find((l) => d.successLabel ? l.label === d.successLabel : /fire or range/i.test(l.label));
  const pct = /(\d+)% chance/.exec(r.output1quantitynote ?? '');
  // A semi-precious gem may crush: the page's "Cutting chance" is (level-1)*a/98+b out of 256, which skillChance rolls one lower.
  const cut = /\(\\text\{level\}-1\)\*(\d+)\/98\+(\d+)(?:\\rfloor)?\}\{256\}/.exec(text);
  if (/Cutting chance/.test(text) && !cut) { fail(d.id, 'cutting chance formula not read'); continue; }
  if (d.forging && !(await wikitext(d.forging.item)).includes(d.forging.evidence)) { fail(d.id, `${d.forging.item} evidence not found`); continue; }
  if (d.skill === 'cooking' && !chart && d.facility !== null) { fail(d.id, 'no fire-or-range line in its skilling success chart'); continue; }
  recipes.push({
    id: d.id, skill: d.skill, level, xp, ticks, facility: d.facility, tools: d.wholeBatch ? [] : tools,
    ...(d.members ? { members: true } : {}),
    // Cooked on a range only when the wiki's burn chart has a "Range" line and no fire one (a pizza never goes on a fire).
    ...(d.facility === 'fire' && chart && /^range$/i.test(chart.label) ? { range: true } : {}),
    inputs: d.wholeBatch ? inputs.map((i) => ({ ...i, anyOf: ['Pure essence'] })) : d.forging ? [...inputs, { name: d.forging.item, qty: 1, stacks: true }] : inputs,
    output: { name: plain(r.output1), qty: num(r.output1quantity) || 1 },
    ...(d.wholeBatch ? { wholeBatch: true, multiplierEvery: Number(every![1]), access: { carried, equipped }, station: plain(r.facilities) } : {}),
    ...(d.batch ? { batchSize: d.batch.size, batchWaitTicks: d.batch.waitTicks } : {}),
    ...(chart ? { success: { low: chart.low, high: chart.high } } : cut ? { success: { low: Number(cut[2]) - 1, high: Number(cut[1]) + Number(cut[2]) - 1 } } : d.forging ? { chance: 1 } : pct ? { chance: Number(pct[1]) / 100 } : {}),
    source: `https://oldschool.runescape.wiki/w/${encodeURIComponent(d.page.replace(/ /g, '_'))}`,
  });
}

// A charged ingredient is shared by every recipe that uses it; facts need explicit source evidence.
/** The count a sentence states: "5 uses" or "used five times" (the Thread page since 2026). */
function statedCount(text: string): number {
  const words = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const m = /\b(\d+|two|three|four|five|six|seven|eight|nine|ten) (?:uses|times|charges)\b/i.exec(text)?.[1]?.toLowerCase();
  return m === undefined ? NaN : /^\d+$/.test(m) ? Number(m) : words.indexOf(m) + 2;
}
const usesByName = new Map<string, number>();
for (const fact of defs.consumableUses ?? []) {
  if (!Number.isSafeInteger(fact.uses) || fact.uses <= 1 || !fact.evidence || statedCount(fact.evidence) !== fact.uses || !plain(await page(fact.page)).includes(fact.evidence) || usesByName.has(fact.name)) {
    fail(fact.name, 'invalid or unverified consumable uses'); continue;
  }
  usesByName.set(fact.name, fact.uses);
}
const builtRecipes = recipes.map(r => ({ ...r, inputs: r.inputs.map(i => {
  const uses = usesByName.get(i.name);
  if (!uses) return i;
  if (!i.stacks) fail(i.name, 'multi-use materials must be stackable');
  // The bridge cannot read the first spool's remaining uses; allow its worst-case partial use once.
  return { ...i, qty: i.qty / uses, initialReserve: (uses - 1) / uses };
}) }));

// Methods: each lists recipes of its own skill; every recipe with a facility has a station of that kind.
for (const [id, list] of Object.entries(defs.methods)) {
  const m = methods.find((x) => x.id === id);
  if (!m) { fail(id, 'not in trainingMethods.json'); continue; }
  for (const rid of list) {
    const r = recipes.find((x) => x.id === rid);
    if (!r) { fail(id, `${rid} is not a built recipe`); continue; }
    if (r.skill !== m.skill) fail(id, `${rid} trains ${r.skill}, the method ${m.skill}`);
    if (r.facility && !stations.some((s) => s.kind === r.facility)) fail(id, `${rid} needs a ${r.facility} and there is none`);
    if ('station' in r && !stations.some((s) => s.label === r.station)) fail(id, `${rid} has no matching station`);
  }
}

if (problems.length) {
  console.error(`Not written: ${problems.length} problem(s)\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
writeFileSync(OUT, `${JSON.stringify({
  about: 'Built by scripts/data/build-processing.ts from scripts/data/processing.defs.json and the OSRS Wiki; edit the definitions and rebuild.',
  stations, recipes: builtRecipes, methods: defs.methods,
}, null, 2)}\n`);
console.log(`Written ${recipes.length} recipes, ${stations.length} stations, ${Object.keys(defs.methods).length} methods to ${OUT}`);
