// Builds src/data/generated/gear.json from the OSRS Wiki: the free-version melee weapons and armor, amulets and what
// is handed out on Tutorial Island. And src/data/generated/monsters.json — the defence of the opponents from the route steps (foes),
// which the weapons are compared against. It needs a network. Run: npm run build-gear (about a minute).
//
// The data is from the wiki only: ID, bonuses and speed (Bucket infobox_bonuses), shops and prices (storeline),
// the requirements from the item article text, and if it is silent — from the set article ("Adamant equipment") or the overview
// "Free-to-play PvP equipment" (scripts/data/gear-requirements.ts), the monsters — Bucket infobox_monster. Only the
// list of items is from us.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchBonuses, fetchItemInfobox, fetchStores, fetchWikitext, type ItemBonuses } from '../../src/services/wikiApi.ts';
import type { GearData, GearPiece, GearRequirements, GearSlot } from '../../src/types/index.ts';
import { listedWithoutRequirements, requirementsFromText, setRule } from './gear-requirements.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const OUT = `${root}src/data/generated/gear.json`;
const styles = JSON.parse(readFileSync(`${root}src/data/generated/styleGear.json`, 'utf8')) as Record<'magic' | 'ranged', { weapon: { names: string[]; reqs: { skill: string; level: number }[]; quests: string[] }[] }>;
const UA = 'osrs-route-money-builder';

// Dragon is the Members tier after rune: its pieces carry their own quest requirements (Lost City, Monkey Madness I...).
const METALS = ['bronze', 'iron', 'steel', 'black', 'mithril', 'adamant', 'rune', 'dragon'] as const;
type Metal = typeof METALS[number];
/** The metal requirement per the wiki ("Players require 5 Attack to wield steel weapons"): a cross-check of what the article says. */
const METAL_LEVEL: Record<Metal, number> = { bronze: 1, iron: 1, steel: 5, black: 10, mithril: 20, adamant: 30, rune: 40, dragon: 60 };

/** The item kind: the suffix in the name, the slot and the name itself. */
const KINDS: { kind: string; en: string; slot: GearSlot }[] = [
  { kind: 'dagger', en: 'dagger', slot: 'weapon' },
  { kind: 'sword', en: 'shortsword', slot: 'weapon' },
  { kind: 'scimitar', en: 'scimitar', slot: 'weapon' },
  { kind: 'longsword', en: 'longsword', slot: 'weapon' },
  { kind: 'mace', en: 'mace', slot: 'weapon' },
  { kind: 'warhammer', en: 'warhammer', slot: 'weapon' },
  { kind: 'battleaxe', en: 'battleaxe', slot: 'weapon' },
  { kind: '2h sword', en: '2h sword', slot: 'weapon' },
  { kind: 'axe', en: 'axe', slot: 'weapon' },
  { kind: 'pickaxe', en: 'pickaxe', slot: 'weapon' },
  { kind: 'full helm', en: 'full helm', slot: 'head' },
  { kind: 'med helm', en: 'med helm', slot: 'head' },
  { kind: 'platebody', en: 'platebody', slot: 'body' },
  { kind: 'chainbody', en: 'chainbody', slot: 'body' },
  { kind: 'platelegs', en: 'platelegs', slot: 'legs' },
  { kind: 'plateskirt', en: 'plateskirt', slot: 'legs' },
  { kind: 'kiteshield', en: 'kiteshield', slot: 'shield' },
  { kind: 'sq shield', en: 'sq shield', slot: 'shield' },
];

/** Without a metal: amulets and things from Tutorial Island and the start of the path. */
const EXTRA: { name: string; kind: string; set?: string; req?: GearRequirements; shops?: GearPiece['shops'] }[] = [
  // Gloves, boots, ring and cape with melee bonuses. The Wiki states no wear requirement for the 'tool' ones: counted when worn, never advised.
  { name: 'Combat bracelet', kind: 'tool' },
  // The article gives the full price and what opens it; the store data has the diary's discount.
  { name: 'Barrows gloves', kind: 'gloves', req: { quests: ['Recipe for Disaster/Defeating the Culinaromancer'] }, shops: [{ shop: "Culinaromancer's Chest", location: 'Lumbridge Castle basement', price: 130_000 }] },
  // Members weapons above dragon that the exchange sells; the kind names their combat styles.
  { name: 'Abyssal whip', kind: 'whip' }, { name: 'Saradomin sword', kind: '2h sword' }, { name: 'Sarachnis cudgel', kind: 'mace' },
  { name: 'Zombie axe', kind: 'battleaxe' }, { name: 'Tzhaar-ket-om', kind: 'warhammer' }, { name: 'Abyssal dagger', kind: 'dagger' },
  { name: 'Climbing boots', kind: 'boots' },
  { name: 'Rune boots', kind: 'boots' },
  { name: 'Dragon boots', kind: 'boots' },
  { name: 'Berserker ring', kind: 'tool' },
  { name: 'Obsidian cape', kind: 'tool' },
  { name: 'Fire cape', kind: 'tool' },
  // Free worlds: anyone can wear these.
  { name: 'Leather gloves', kind: 'gloves', req: {} },
  { name: 'Leather boots', kind: 'boots', req: {} },
  { name: 'Fighting boots', kind: 'tool' },
  { name: 'Fancy boots', kind: 'tool' },
  { name: 'Black cape', kind: 'tool' },
  { name: 'Team-1 cape', kind: 'tool' },
  { name: 'Amulet of accuracy', kind: 'amulet' },
  { name: 'Amulet of defence', kind: 'amulet' },
  { name: 'Amulet of strength', kind: 'amulet' },
  { name: 'Amulet of power', kind: 'amulet' },
  { name: 'Amulet of magic', kind: 'amulet' },
  { name: 'Blue wizard hat', kind: 'robe' },
  { name: 'Blue wizard robe', kind: 'robe' },
  { name: 'Black robe', kind: 'robe' },
  { name: 'Wooden shield', kind: 'shield' },
  { name: 'Leather body', kind: 'leather', set: 'Leather armour' },
  { name: 'Leather chaps', kind: 'leather', set: 'Leather armour' },
  { name: 'Coif', kind: 'leather' },
  { name: 'Hardleather body', kind: 'leather' },
  { name: 'Leather cowl', kind: 'leather' },
  { name: 'Studded body', kind: 'leather' },
  { name: "Black d'hide body", kind: 'leather' },
  { name: "Black d'hide chaps", kind: 'leather' },
  { name: 'Studded chaps', kind: 'leather' },
  { name: "Green d'hide body", kind: 'leather' },
  { name: "Green d'hide chaps", kind: 'leather' },
  // The free bows (rangedGear.json keeps their arrows): with their full bonuses a fight can be estimated with them. The plain
  // Longbow is left out: no article states its requirements.
  ...['Shortbow', 'Oak shortbow', 'Oak longbow', 'Willow shortbow', 'Willow longbow', 'Maple shortbow', 'Maple longbow'].map((name) => ({ name, kind: 'bow' })),
  { name: 'Staff', kind: 'staff' },
  { name: 'Magic staff', kind: 'staff' },
  { name: 'Staff of air', kind: 'staff' },
  { name: 'Staff of water', kind: 'staff' },
  { name: 'Staff of earth', kind: 'staff' },
  { name: 'Staff of fire', kind: 'staff' },
  // Handed out in a quest and worn for its fight (fightMechanics.json): never advised as a purchase.
  { name: 'Silverlight', kind: 'quest' },
  { name: 'Anti-dragon shield', kind: 'quest' },
  { name: 'Magic secateurs', kind: 'quest' },
  { name: 'Silver sickle (b)', kind: 'quest' },
  { name: 'Anger sword', kind: 'quest' },
  // Hunter tools wielded in the weapon slot: with their bonuses a fight after training can still be estimated. Never advised for combat.
  { name: 'Noose wand', kind: 'tool' },
  // Worn for the Fragment of Seren's magic fight alone, never advised.
  { name: 'Mystic robe top', kind: 'tool', req: { magic: 40, defence: 20 } },
  { name: 'Mystic robe bottom', kind: 'tool', req: { magic: 40, defence: 20 } },
  { name: 'Mystic hat', kind: 'tool', req: { magic: 40, defence: 20 } },
  { name: 'Ancient staff', kind: 'tool', req: { attack: 50, magic: 50, quests: ['Desert Treasure I'] } },
  // A training method's kit, worn while it trains (Sulphur Naguas): fights met while it is wielded must still be estimated.
  { name: 'Sulphur blades', kind: 'tool', req: { attack: 55 } },
  { name: 'Hallowfell', kind: 'tool', req: { attack: 75 } },
  { name: 'Ivandis flail', kind: 'quest' },
  { name: 'Blisterwood flail', kind: 'quest' },
  { name: 'Hallowed flail', kind: 'quest' },
  // Sins of the Father: a ring without bonuses of its own (fightMechanics.json aid).
  { name: "Efaritay's aid", kind: 'quest' },
  // Mage Arena II: each god follower is harmed only by its god's spell, cast with that god's staff.
  { name: 'Saradomin staff', kind: 'quest' },
  { name: 'Guthix staff', kind: 'quest' },
  { name: 'Zamorak staff', kind: 'quest' },
  // The Fremennik Exiles: the shields that turn a basilisk's gaze (fightMechanics.json protections).
  { name: 'Mirror shield', kind: 'quest' },
  { name: "V's shield", kind: 'quest' },
  { name: 'Insect net', kind: 'tool' },
  // Worn on Slayer tasks for its attack and strength (combatRates.ts taskBoost), never for its armour.
  { name: 'Black mask', kind: 'tool', req: { strength: 20, defence: 10 } },
];

const SLOT: Record<string, GearSlot> = { weapon: 'weapon', '2h': 'weapon', head: 'head', body: 'body', legs: 'legs', shield: 'shield', neck: 'neck', hands: 'hands', feet: 'feet', ring: 'ring', cape: 'cape' };

// The wiki asks not to hurry: no more than one request per 350 ms, on a 429 — wait and repeat.
let lastRequest = 0;
const fetchFn = async (url: string) => {
  for (let attempt = 1; ; attempt++) {
    const wait = lastRequest + 350 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequest = Date.now();
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (res.ok || attempt >= 6 || (res.status !== 429 && res.status < 500)) return res;
    const retryAfter = Number(res.headers.get('retry-after')) || 5 * attempt;
    await new Promise((r) => setTimeout(r, retryAfter * 1000));
  }
};

// v2: the requirements of all combat skills and the quests (reqFrom) — the old cache does not know them.
const CACHE = `${root}node_modules/.cache/osrs-put-gear-v2.json`;
const cache: Record<string, GearPiece> = (() => {
  if (process.argv.includes('--fresh') || !existsSync(CACHE)) return {};
  try { return JSON.parse(readFileSync(CACHE, 'utf8')); } catch { return {}; }
})();
const saveCache = () => { mkdirSync(dirname(CACHE), { recursive: true }); writeFileSync(CACHE, JSON.stringify(cache)); };

const OVERVIEW = 'Free-to-play PvP equipment';
const pages = new Map<string, string | null>();
/** The article of a set or an overview — one load for all the items. */
async function pageText(name: string): Promise<string | null> {
  if (!pages.has(name)) pages.set(name, (await fetchWikitext(fetchFn, name))?.text ?? null);
  return pages.get(name)!;
}

const wanted: { name: string; kind: string; metal?: Metal; slot?: GearSlot; set?: string; req?: GearRequirements; shops?: GearPiece['shops'] }[] = [
  ...METALS.flatMap((metal) => KINDS.map((k) => ({
    name: `${metal[0].toUpperCase()}${metal.slice(1)} ${k.en}`,
    kind: k.kind, metal, slot: k.slot, set: `${metal[0].toUpperCase()}${metal.slice(1)} equipment`,
  }))).filter((w) => w.name !== 'Dragon shortsword'), // the game has a Dragon sword, no Dragon shortsword
  ...EXTRA,
];

const problems: string[] = [];
const items: GearPiece[] = [];
const fresh = wanted.filter((w) => !cache[w.name]);
console.log(`Items: ${wanted.length}, from the cache ${wanted.length - fresh.length}`);

// The bonuses — in a batch by articles; the item card, shops and text — one by one.
const boxes = new Map<string, Awaited<ReturnType<typeof fetchItemInfobox>>>();
for (const w of fresh) boxes.set(w.name, await fetchItemInfobox(fetchFn, w.name));
const bonuses: Map<string, ItemBonuses> = fresh.length
  ? await fetchBonuses(fetchFn, [...boxes.values()].filter(Boolean).map((b) => b!.pageName))
  : new Map();

for (const w of wanted) {
  if (cache[w.name]) { items.push(cache[w.name]); continue; }
  const box = boxes.get(w.name);
  if (!box) { problems.push(`${w.name}: no item card`); continue; }
  const b = bonuses.get(box.pageName);
  if (!b) { problems.push(`${w.name}: no bonuses`); continue; }
  const slot = SLOT[b.slot];
  if (!slot || (w.slot && w.slot !== slot)) { problems.push(`${w.name}: slot "${b.slot}"`); continue; }
  // The requirements: the item article → the set article → the free equipment overview. None anywhere — "not verified".
  const page = await fetchWikitext(fetchFn, box.pageName);
  const own = page ? requirementsFromText(page.text) : null;
  // Hunter tools have no wield requirement; their articles list unrelated levels (Insect net read as Magic 71).
  let req: GearRequirements | null = w.req ?? (w.kind === 'tool' || own === 'none' ? {} : own);
  let reqFrom = req ? box.pageName : undefined;
  if (!req && w.set) {
    const set = await pageText(w.set);
    const r = set ? setRule(set, slot === 'weapon' ? 'weapons' : 'armour', w.kind) : null;
    if (r) { req = r === 'none' ? {} : r; reqFrom = w.set; }
  }
  if (!req) {
    // Reuse the Wiki training guide's verified equipment row rather than infer no requirements from silent item prose.
    for (const style of ['magic', 'ranged'] as const) {
      const option = styles[style].weapon.find((o) => o.names.includes(box.name));
      if (!option) continue;
      req = Object.fromEntries(option.reqs.map((r) => [r.skill, r.level])) as GearRequirements;
      if (option.quests.length) req.quests = option.quests;
      reqFrom = `Free-to-play ${style === 'magic' ? 'Magic' : 'Ranged'} training`;
      break;
    }
  }
  if (!req) {
    const overview = await pageText(OVERVIEW);
    if (overview && listedWithoutRequirements(overview, box.name)) { req = {}; reqFrom = OVERVIEW; }
  }
  // Quest kit is handed out in its quest and never advised as a purchase: an article that states no wield
  // requirement (Magic secateurs) is read as none.
  if (!req && w.kind === 'quest') { req = {}; reqFrom = box.pageName; }
  if (!req) problems.push(`${w.name}: the requirements are found neither in the article nor in the set article — it will not go into the advice`);
  // A cross-check with the metal rule ("Players require 5 Attack to wield steel weapons"): a discrepancy goes for review.
  const top = Math.max(1, ...Object.entries(req ?? {}).filter(([k]) => k !== 'quests').map(([, v]) => v as number));
  if (req && w.metal && top !== METAL_LEVEL[w.metal]) problems.push(`${w.name}: the article says ${JSON.stringify(req)}, by the metal ${METAL_LEVEL[w.metal]}`);
  const stores = (await fetchStores(fetchFn, box.name).catch(() => [])).filter((s) => !s.members);
  const item: GearPiece = {
    id: box.id,
    name: box.name,
    slot,
    kind: w.kind,
    // Quest kit and tools name no weapon kind, so the Wiki's combat style set tells which attack types they swing.
    ...((w.kind === 'quest' || w.kind === 'tool') && b.style ? { category: b.style } : {}),
    ...(w.metal ? { metal: w.metal } : {}),
    ...(b.slot === '2h' ? { twoHanded: true } : {}),
    ...(req && Object.keys(req).length ? { req } : {}),
    ...(req ? { reqFrom } : { reqUnverified: true }),
    members: box.members,
    tradeable: box.tradeable,
    attack: b.attack,
    defence: b.defence,
    strength: b.strength,
    ...(b.prayer ? { prayer: b.prayer } : {}),
    ...(b.speed !== undefined && slot === 'weapon' ? { speed: b.speed } : {}),
    ...(w.shops ? { shops: w.shops } : stores.length ? { shops: stores.map((s) => ({ shop: s.shopName.replace(/\.$/, ''), location: s.location, price: s.price, ...(s.owner ? { owner: s.owner } : {}) })) } : {}),
    iconUrl: box.iconUrl,
  };
  items.push(item);
  cache[w.name] = item;
  saveCache();
}

if (problems.length) console.log(`\nFor review:\n  ${problems.join('\n  ')}`);
const hard = problems.filter((p) => /no item card|no bonuses|slot/.test(p));
if (hard.length) {
  console.error('\ngear.json was not written: there is no data for the items above.');
  process.exit(1);
}

const data: GearData = {
  source: 'OSRS Wiki: item and bonus infoboxes (Bucket infobox_item, infobox_bonuses), shops (storeline, infobox_shop), requirements from the articles',
  updated: new Date().toISOString().slice(0, 10),
  items,
};
writeFileSync(OUT, JSON.stringify(data, null, 2) + '\n');
console.log(`\nWritten ${items.length} items to ${OUT}; members: ${items.filter((i) => i.members).map((i) => i.name).join(', ') || 'none'}`);

