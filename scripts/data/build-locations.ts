// Builds src/data/generated/majorLocations.json — a dictionary of key places for the "📍" in the item inspector and the map.
// It needs a network. Run: npm run build-locations (about a minute).
//
// The coordinates are not written by hand: for each place an OSRS Wiki article and its map ({{Map}} in the card) are taken.
// By hand here are only the list of places, their kind and synonyms — how they are called in the shop and spawn lines.
// Stronghold of Security and Varrock Sewers are left out: their articles have a picture as the map, not {{Map}}.
// The fishing and ore places are taken not from the article (there the map shows the whole area) but from the {{ObjectLocLine}} lines
// on the page of the fishing or ore place itself — these are the points where they stand in the game.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { articleMapPoint, fetchWikitext, locLinePoint, type WikiPoint } from '../../src/services/wikiApi.ts';
import { wikitables } from './wiki.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const OUT = `${root}src/data/generated/majorLocations.json`;
const UA = 'osrs-route-money-builder';

type Kind = 'city' | 'bank' | 'shop' | 'npc' | 'guild' | 'landmark' | 'dungeon' | 'transport' | 'fishing' | 'mine' | 'box';

/** [name, kind, synonyms, the wiki article (if different from the name)]. */
const PLACES: [string, Kind, string[], string?][] = [
  // Towns and areas
  ['Lumbridge', 'city', []],
  ['Lumbridge Castle', 'landmark', ['Lumbridge castle']],
  ['Lumbridge Swamp', 'landmark', ['Lumbridge swamp']],
  ['Varrock', 'city', []],
  ['Varrock Square', 'landmark', ['Varrock Center', 'Varrock centre', 'Varrock town square']],
  ['Grand Exchange', 'landmark', ['GE', 'Grand exchange']],
  ['Falador', 'city', []],
  ['Draynor Village', 'city', ['Draynor']],
  ['Draynor Manor', 'landmark', []],
  ['Port Sarim', 'city', []],
  ['Rimmington', 'city', []],
  ['Al Kharid', 'city', ['Al-Kharid']],
  ['Edgeville', 'city', []],
  ['Barbarian Village', 'city', []],
  ['Musa Point', 'city', ['Musa Point (Karamja)', 'Karamja']],
  ['Brimhaven', 'city', []],
  ['Catherby', 'city', []],
  ["Seers' Village", 'city', ['Seers Village']],
  ['Camelot', 'city', ['Camelot Castle']],
  ['Taverley', 'city', []],
  ['Burthorpe', 'city', []],
  ['East Ardougne', 'city', ['Ardougne']],
  ['West Ardougne', 'city', []],
  ['Mourner Headquarters', 'landmark', ['West Ardougne - Mourner Headquarters and nearby']],
  ['Yanille', 'city', []],
  ['Canifis', 'city', []],
  ['Rellekka', 'city', []],
  ['Grand Exchange bank', 'bank', ['GE bank'], 'Grand Exchange'],
  ['Varrock Museum', 'landmark', ['Museum']],
  ['Feldip Hunter area', 'landmark', []],
  ['Rellekka Hunter area', 'landmark', []],
  ['Piscatoris Hunter area', 'landmark', []],
  ['Piscatoris falconry area', 'landmark', []],
  ['Entrana', 'city', []],
  ['Tree Gnome Stronghold', 'city', ['Gnome Stronghold']],
  ['Tree Gnome Village', 'city', []],
  ['Shilo Village', 'city', []],
  ['Pollnivneach', 'city', []],
  ['Hosidius', 'city', []],
  ['Nardah', 'city', []],
  ['Shantay Pass', 'landmark', []],
  ['Ferox Enclave', 'city', []],
  ['Corsair Cove', 'city', []],
  ['Wizards\' Tower', 'landmark', ['Wizards Tower', "Wizard's Tower"]],
  ['Ice Mountain', 'landmark', []],
  ['Ruins of Camdozaal', 'dungeon', ['Camdozaal']],
  ['Goblin Village', 'city', []],
  ['Edgeville Monastery', 'landmark', ['Monastery']],
  ['Mudskipper Point', 'landmark', []],
  ['Crandor', 'landmark', []],
  ['Draynor jail', 'landmark', ['Draynor Village jail', 'Draynor Jail']],
  ['Port Sarim jail', 'landmark', ['Port Sarim Jail']],
  ['Lighthouse', 'landmark', []],
  // Guilds
  ["Champions' Guild", 'guild', ['Champions Guild']],
  ["Cooks' Guild", 'guild', ['Cooking Guild', "Cook's Guild"]],
  ['Crafting Guild', 'guild', []],
  ['Mining Guild', 'guild', []],
  ['Fishing Guild', 'guild', []],
  ['Ranging Guild', 'guild', []],
  ["Warriors' Guild", 'guild', ['Warriors Guild']],
  ["Wizards' Guild", 'guild', ['Wizards Guild']],
  ['Woodcutting Guild', 'guild', []],
  ['Farming Guild', 'guild', []],
  // Dungeons
  ['Dwarven Mine', 'dungeon', ['Dwarven Mines']],
  ['Edgeville Dungeon', 'dungeon', []],
  ['Karamja Volcano', 'dungeon', []],
  ['Tlati Rainforest', 'landmark', []],
  ['Locus Oasis', 'landmark', []],
  ['Volcanic Mine', 'landmark', []],
  ['Dense essence mine', 'mine', ['Arceuus essence mine']],
  ['Dark Altar', 'landmark', []],
  ['Port Piscarilius', 'city', []],
  ['Aldarin', 'city', []],
  ['Civitas illa Fortis', 'city', ['Civitas']],
  ['Mushroom Forest', 'landmark', []],
  ['Tar Swamp', 'landmark', []],
  ['Neypotzli', 'dungeon', []],
  ["Kruk's Dungeon", 'dungeon', []],
  ['Teomat', 'landmark', []],
  ['Wilderness Chaos Temple', 'landmark', [], 'Chaos Temple (Wilderness)'],
  ['Zanaris', 'city', []],
  ['Mount Karuulm', 'landmark', []],
  ['Air Altar', 'landmark', []],
  ['Earth Altar', 'landmark', []],
  ['Fire Altar', 'landmark', []],
  ['Body Altar', 'landmark', []],
  ["Otto's Grotto", 'landmark', []],
  ['Nature Grotto', 'landmark', []],
  ['Wintertodt Camp', 'landmark', []],
  ["Giants' Foundry", 'landmark', []],
  ['Tithe Farm', 'landmark', []],
  ['Isle of Souls', 'landmark', []],
  ['Asgarnian Ice Dungeon', 'dungeon', []],
  // Banks
  ['Varrock West Bank', 'bank', []],
  ['Varrock East Bank', 'bank', []],
  ['Falador East Bank', 'bank', []],
  ['Falador West Bank', 'bank', []],
  ['Draynor Bank', 'bank', ['Draynor Village bank'], 'Draynor bank'],
  ['Al Kharid Bank', 'bank', [], 'Al Kharid bank'],
  ['Edgeville Bank', 'bank', [], 'Edgeville bank'],
  ['Corsair Cove Bank', 'bank', ['Corsair bank'], 'Corsair Cove bank'],
  // Shops
  ["Bob's Brilliant Axes", 'shop', ["Bob's Brilliant Axes."]],
  ['Lumbridge General Store', 'shop', []],
  ["Gerrant's Fishy Business", 'shop', ["Gerrant's Fishy Business."]],
  ["Zeke's Superior Scimitars", 'shop', ["Zeke's Superior Scimitars."]],
  ["Nurmof's Pickaxe Shop", 'shop', ["Nurmof's Pickaxe Shop."]],
  ['Varrock General Store', 'shop', []],
  ["Horvik's Armour Shop", 'shop', ["Horvik's Armour Shop."]],
  ["Aubury's Rune Shop", 'shop', ["Aubury's Rune Shop."]],
  ["Betty's Magic Emporium", 'shop', ["Betty's Magic Emporium."]],
  ["Diango's Toy Store", 'shop', []],
  ["Wydin's Food Store", 'shop', []],
  ["Brian's Archery Supplies", 'shop', ["Brian's Archery Supplies."]],
  ["Lowe's Archery Emporium", 'shop', ["Lowe's Archery Emporium."]],
  ["Thessalia's Fine Clothes", 'shop', []],
  ["Herquin's Gems", 'shop', []],
  ["Wayne's Chains", 'shop', ["Wayne's Chains - Chainmail Specialist"]],
  ["Cassie's Shield Shop", 'shop', []],
  ["Peksa's Helmet Shop", 'shop', ['Helmet Shop']],
  ["Dommik's Crafting Store", 'shop', []],
  ["Louie's Armoured Legs Bazaar", 'shop', []],
  ["Ranael's Super Skirt Store", 'shop', []],
  ['Al Kharid General Store', 'shop', []],
  ['Varrock Swordshop', 'shop', ['Varrock Sword Shop']],
  ["Zaff's Superior Staffs!", 'shop', ["Zaff's Superior Staffs"]],
  ["Grum's Gold Exchange", 'shop', []],
  ['Blue Moon Inn', 'shop', []],
  ['Rising Sun Inn', 'shop', []],
  ['Jolly Boar Inn', 'shop', []],
  ['Multicannon parts for sale', 'shop', ['Ice Mountain workshop']],
  // Route NPCs and sellers
  ['Fishing tutor', 'npc', ['Fishing Tutor']],
  ['Father Aereck', 'npc', []],
  ['Father Urhney', 'npc', []],
  ['Fred the Farmer', 'npc', []],
  ['Bob', 'npc', ['Bob (Lumbridge)']],
  ['Zeke', 'npc', []],
  ['Nurmof', 'npc', []],
  ['Gerrant', 'npc', []],
  ['Aubury', 'npc', []],
  ['Hans', 'npc', []],
  ['Duke Horacio', 'npc', []],
  ['Sedridor', 'npc', ['Archmage Sedridor']],
  ['Ned', 'npc', []],
  ['Count Check', 'npc', []],
  ['Veos', 'npc', []],
  ['Diango', 'npc', []],
  ['Horvik', 'npc', []],
  ['Thessalia', 'npc', []],
  // Transport
  ['Barfy Bill', 'transport', ['Lumbridge canoe station']],
  ['Tarquin', 'transport', ["Champions' Guild canoe station"]],
  ['Sigurd', 'transport', ['Barbarian Village canoe station']],
  // Mines with their own article and map
  ['South-east Varrock mine', 'mine', ['Varrock east mine', 'Varrock East Mine']],
  ['South-west Varrock mine', 'mine', ['Varrock west mine', 'Varrock West Mine']],
  ['Al Kharid mine', 'mine', ['Al Kharid Mine']],
  ['Rimmington mine', 'mine', ['Rimmington Mine']],
  ['Barbarian Village mine', 'mine', []],
];

/** [name, kind, synonyms, the fishing or ore place page, the place in its {{ObjectLocLine}}]. */
const SPOTS: [string, Kind, string[], string, string][] = [
  ['Lumbridge Swamp fishing spots', 'fishing', ['Lumbridge Swamp by Fishing tutor', 'Lumbridge Swamp fishing'], 'Fishing spot (small net, bait)', 'Lumbridge Swamp'],
  ['Draynor Village fishing spots', 'fishing', ['Draynor fishing', 'Draynor Village fishing'], 'Fishing spot (small net, bait)', 'Draynor Village'],
  ['Al Kharid fishing spots', 'fishing', ['Al Kharid fishing'], 'Fishing spot (small net, bait)', 'Al Kharid'],
  ['Barbarian Village fishing spots', 'fishing', ['Barbarian Village fly fishing', 'Barbarian Village fishing'], 'Rod Fishing spot (lure, bait)', 'Barbarian Village'],
  ['River Lum fishing spots', 'fishing', ['Lumbridge in the river Lum', 'River Lum fishing'], 'Rod Fishing spot (lure, bait)', 'Lumbridge in the river Lum'],
  ['Musa Point fishing spots', 'fishing', ['Musa Point fishing', 'Karamja fishing'], 'Fishing spot (cage, harpoon)', 'Musa Point'],
  ['Catherby fishing spots', 'fishing', ['Catherby fishing'], 'Fishing spot (big net, harpoon)', 'Catherby'],
  ['East Lumbridge Swamp mine', 'mine', ['Lumbridge Swamp mine', 'Lumbridge swamp mine'], 'Copper rocks', 'East Lumbridge Swamp mine'],
];

interface Entry extends WikiPoint {
  label: string;
  kind: Kind;
  aliases?: string[];
  page: string;
  /** A bank that opens after this quest: a "nearest bank" only once the game reports it done. */
  quest?: string;
  /** A Members bank (the Wiki's List of banks): a "nearest bank" for members only. */
  members?: true;
  /** Another condition of a Members bank (a level, a chest to build): only named by a spot, never the nearest. */
  needs?: string;
}

const fetchFn = (url: string) => fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20_000) });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const out: Record<string, Entry> = {};
const failed: string[] = [];
for (const [name, kind, aliases, page] of PLACES) {
  const article = await fetchWikitext(fetchFn, page ?? name).catch(() => null);
  const point = article ? articleMapPoint(article.text) : null;
  if (!article || !point) {
    failed.push(`${name}${article ? ' (no {{Map}})' : ' (no article)'}`);
  } else {
    out[name] = { x: point.x, y: point.y, plane: point.plane, label: name, kind, ...(aliases.length ? { aliases } : {}), page: article.title };
  }
  await sleep(250);
}

const pages = new Map<string, { title: string; text: string } | null>();
for (const [name, kind, aliases, page, location] of SPOTS) {
  if (!pages.has(page)) {
    pages.set(page, await fetchWikitext(fetchFn, page).catch(() => null));
    await sleep(250);
  }
  const article = pages.get(page);
  const point = article ? locLinePoint(article.text, location) : null;
  if (!article || !point) failed.push(`${name}${article ? ` (no "${location}" in ObjectLocLine)` : ' (no article)'}`);
  else out[name] = { x: point.x, y: point.y, plane: point.plane, label: name, kind, ...(aliases.length ? { aliases } : {}), page: article.title };
}

// The earlier entries do not vanish because of a network failure — they stay until their article answers again.
let previous: Record<string, Entry> = {}, bankOf: Record<string, string> = {};
try {
  // bankOf comes from build-bank-walks.ts, which runs after this.
  ({ locations: previous, bankOf } = JSON.parse(readFileSync(OUT, 'utf8')) as { locations: Record<string, Entry>; bankOf: Record<string, string> });
} catch {
  // The first run.
}
for (const name of failed.map((f) => f.replace(/ \(.*\)$/, ''))) if (previous[name]) out[name] = previous[name];
/** The quest titles of the route: the bank list says "Fremennik Isles" for The Fremennik Isles. */
const TITLES = new Set((JSON.parse(readFileSync(new URL('../../src/data/authored/steps.json', import.meta.url), 'utf8')) as { title: string }[]).map((s) => s.title));
// Members banks from the Wiki's List of banks: the name, the {{Map}} point (or the first corner of its area) and a quest requirement.
const banks = await fetchWikitext(fetchFn, 'List of banks').catch(() => null);
const bankTable = banks ? wikitables(banks.text).find((t) => t.headers.some((h) => /Members/.test(h)) && t.headers.some((h) => /Requirements/.test(h))) : undefined;
if (!bankTable) failed.push('List of banks (no table)');
for (const [nameCell = '', mapCell = '', , releasedCell = '', membersCell = '', reqCell = ''] of bankTable?.rows ?? []) {
  const link = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/.exec(nameCell);
  const map = /\{\{Map\|([^}]*)\}\}/.exec(mapCell)?.[1];
  if (!/\{\{Members\|Yes\}\}/i.test(membersCell) || !link || !map) continue;
  const arg = (k: string) => new RegExp(`(?:^|\\|)${k}=([^|]*)`).exec(map)?.[1];
  const corner = /\|(?:x:)?(\d{3,5}),(?:y:)?(\d{3,5})/.exec(`|${map}`);
  const [x, y] = arg('x') && arg('y') ? [Number(arg('x')), Number(arg('y'))] : [Number(corner?.[1]), Number(corner?.[2])];
  const name = (link[2] ?? link[1]).trim().replace(/\u2019/g, "'").replace(/ bank$/, ' Bank');
  if (!Number.isInteger(x) || !Number.isInteger(y) || out[name]) continue;
  // "None", one quest, or anything else: a level, a chest to build, a PvP world.
  const only = /^(?:Started )?\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]$/.exec(reqCell.trim())?.[1], quest = only && TITLES.has(`The ${only}`) ? `The ${only}` : only;
  const needs = link[1] === 'PvP world' ? 'a PvP world' : /Sailing is OUT/.test(releasedCell) ? 'a boat' : quest || /^None$/i.test(reqCell.trim()) ? undefined : reqCell.replace(/\{\{SCP\|(\w+)\|(\d+)[^}]*\}\}/g, '$1 $2').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').trim();
  out[name] = { x, y, plane: Number(arg('plane') ?? 0) || 0, label: name, kind: 'bank', page: link[1], members: true, ...(quest ? { quest } : {}), ...(needs ? { needs } : {}) };
}

// The Corsair Cove bank is usable only after The Corsair Curse (the wiki's Corsair Cove article).
if (out['Corsair Cove Bank']) out['Corsair Cove Bank'].quest = 'The Corsair Curse';
// The castle bank is on the top floor (plane 2), which no article map gives; placed in 2.53.0 from the game.
out['Lumbridge Bank'] = { x: 3208, y: 3220, plane: 2, label: 'Lumbridge Bank (castle top floor)', kind: 'bank', aliases: ['Lumbridge Castle bank'], page: 'Lumbridge' };
// The Varrock Sewers and the Stronghold of Security articles have no map: their surface entrances (manhole east of the palace, Barbarian Village hole).
out['Varrock Sewers'] = { x: 3237, y: 3458, plane: 0, label: 'Varrock Sewers (manhole east of Varrock Palace)', kind: 'dungeon', page: 'Varrock Sewers' };
out['Stronghold of Security'] = { x: 3081, y: 3421, plane: 0, label: 'Stronghold of Security (Barbarian Village entrance)', kind: 'dungeon', page: 'Stronghold of Security' };
// The south docks' box from the wiki's table of deposit boxes: everybody may use it, but nothing can be withdrawn.
out['Port Sarim Deposit Box'] = { x: 3029, y: 3210, plane: 0, label: 'Port Sarim Deposit Box', kind: 'box', page: 'Bank Deposit Box' };
// The other ways under Falador, from the ways table (portals.json).
out['Dwarven Mine staircase'] = { x: 3061, y: 3376, plane: 0, label: 'Dwarven Mine staircase (Falador)', kind: 'dungeon', page: 'Dwarven Mine' };
out['Mining Guild ladder'] = { x: 3019, y: 3339, plane: 0, label: 'Mining Guild ladder (Falador)', kind: 'dungeon', page: 'Mining Guild' };

const date = new Date().toISOString().slice(0, 10);
writeFileSync(OUT, JSON.stringify({ source: 'OSRS Wiki, the {{Map}} template in the article', updated: date, locations: out, bankOf }, null, 2) + '\n');
console.log(`Places: ${Object.keys(out).length} of ${PLACES.length + SPOTS.length}`);
if (failed.length) console.log(`Without coordinates: ${failed.join('; ')}`);
