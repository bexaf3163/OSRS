// Builds src/data/generated/wornGear.json from the OSRS Wiki: the bonuses of every wearable item, so gear that
// the app never advises (an Abyssal whip, Bandos armour, a trimmed platebody) still counts when the player has it.
// Needs a network. Run: npm run build-worn-gear (about a minute).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { GearData, GearSlot } from '../../src/types/index.ts';
import { requirementsFromText } from './gear-requirements.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const API = 'https://oldschool.runescape.wiki/api.php?format=json&formatversion=2&action=';
const SLOTS: Record<string, GearSlot> = { weapon: 'weapon', '2h': 'weapon', head: 'head', body: 'body', legs: 'legs', shield: 'shield', neck: 'neck', hands: 'hands', feet: 'feet', ring: 'ring', cape: 'cape' };
/** Copies that never leave a minigame or a test world, and pieces that are too worn out to wear. */
const NOT_WORN = /Last Man Standing|Deadman|beta|Emir's Arena|Tournament|broken|unobtainable/i;

async function get(query: string): Promise<any> {
  const res = await fetch(API + query, { headers: { 'User-Agent': 'osrs-route-money-builder' } });
  if (!res.ok) throw new Error(`${res.status} for ${query.slice(0, 120)}`);
  await new Promise((r) => setTimeout(r, 350));
  return res.json();
}

const ITEM = ['item_name', 'item_id', 'is_members_only', 'tradeable', 'page_name'];
const BONUS = ['page_name_sub', 'equipment_slot', 'combat_style', 'weapon_attack_speed', 'strength_bonus', 'prayer_bonus',
  ...['attack', 'defence'].flatMap((side) => ['stab', 'slash', 'crush', 'magic', 'range'].map((s) => `${s}_${side}_bonus`))];
const rows: Record<string, any>[] = [];
for (let offset = 0; ; offset += 1000) {
  const fields = [...ITEM.map((f) => `'infobox_item.${f}'`), ...BONUS.map((f) => `'infobox_bonuses.${f}'`)].join(',');
  const page = (await get(`bucket&query=${encodeURIComponent(`bucket('infobox_bonuses').join('infobox_item','infobox_bonuses.page_name_sub','infobox_item.page_name_sub').select(${fields}).limit(1000).offset(${offset}).run()`)}`)).bucket;
  rows.push(...page.map((r: object) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.replace(/^infobox_\w+\./, ''), v]))));
  if (page.length < 1000) break;
}

const known = new Set((JSON.parse(readFileSync(`${root}src/data/generated/gear.json`, 'utf8')) as GearData).items.map((p) => p.name));
// Ammunition stays with the Ranged data (rangedGear.json): here only its names, for "the plugin lists all owned gear".
const ammo = [...new Set(rows.filter((r) => String(r.equipment_slot).toLowerCase() === 'ammo' && r.item_name && !NOT_WORN.test(r.page_name_sub)).map((r) => String(r.item_name)))].sort();
const wanted = new Map<string, Record<string, any>>();
for (const r of rows) {
  const slot = SLOTS[String(r.equipment_slot).toLowerCase()], name = r.item_name?.replace(/<sup.*?<\/sup>/g, ''); // "Lovley [sic] jubbly bib"
  if (slot && name && r.item_id?.length && !known.has(name) && !wanted.has(name) && !NOT_WORN.test(r.page_name_sub)) wanted.set(name, { ...r, slot });
}

// Wear requirements stand in the article text only: 50 articles a request.
const text = new Map<string, string>(), pages = [...new Set([...wanted.values()].map((r) => String(r.page_name)))];
for (let i = 0; i < pages.length; i += 50) {
  const found = await get(`query&prop=revisions&rvprop=content&rvslots=main&titles=${encodeURIComponent(pages.slice(i, i + 50).join('|'))}`);
  for (const p of found.query.pages) text.set(p.title, p.revisions?.[0].slots.main.content ?? '');
}

const n = (r: Record<string, any>, k: string) => Number(r[k] ?? 0);
/** The Bucket API returns a set flag as true or an empty text, and leaves an unset one out. */
const flag = (v: unknown) => (v === true || v === '' ? 1 : 0);
const side = (r: Record<string, any>, s: string) => ['stab', 'slash', 'crush', 'magic', 'range'].map((t) => n(r, `${t}_${s}_bonus`));
const plain: Partial<Record<GearSlot, string[]>> = {}, items: unknown[][] = [];
for (const [name, r] of [...wanted].sort(([a], [b]) => (a < b ? -1 : 1))) {
  const attack = side(r, 'attack'), defence = side(r, 'defence');
  // Clothes without any bonus need only their name and slot.
  if (r.slot !== 'weapon' && ![...attack, ...defence, n(r, 'strength_bonus'), n(r, 'prayer_bonus')].some(Boolean)) { (plain[r.slot as GearSlot] ??= []).push(name); continue; }
  const req = requirementsFromText(text.get(r.page_name) ?? '');
  items.push([Number(r.item_id[0]), name, r.slot, flag(r.is_members_only), flag(r.tradeable), attack, defence, n(r, 'strength_bonus'), n(r, 'prayer_bonus'), req === 'none' ? {} : req,
    ...(r.slot === 'weapon' ? [n(r, 'weapon_attack_speed'), String(r.combat_style ?? '').toLowerCase(), /2h/i.test(r.equipment_slot) ? 1 : 0] : [])]);
}
const head = JSON.stringify({ source: 'OSRS Wiki: Bucket infobox_bonuses and infobox_item, wear requirements from the articles', generatedAt: new Date().toISOString().slice(0, 10), columns: ['id', 'name', 'slot', 'members', 'tradeable', 'attack', 'defence', 'strength', 'prayer', 'req', 'speed', 'category', 'twoHanded'], ammo, plain }, null, 1).replace(/\n\}$/, '');
writeFileSync(`${root}src/data/generated/wornGear.json`, `${head},\n "items": [\n${items.map((r) => `  ${JSON.stringify(r)}`).join(',\n')}\n ]\n}\n`);
console.log(`${items.length} items with bonuses, ${Object.values(plain).flat().length} without, ${items.filter((r) => r[9] === null).length} without a stated requirement`);
