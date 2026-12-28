// Where to get an item: one queue of sources for any thing (not only gear), in order:
// in the bank, already in the bag, free nearby, a shop or the exchange, a drop from opponents. A price gap under SAVE_GP does
// not decide, the walk does (owner 2026-11-09): the nearer of the two goes first, the exchange when a distance is unknown. A
// bigger saving goes to the cheaper one; a shop leads when the exchange has no usable price. It buys nothing.

import type { WikiItemDetail } from '../../types';
import { matchStrict } from '../travel/locations';
import { shopPlace, spawnPlace } from '../travel/shops';
import { bankAccess, nearestBank, dist } from '../travel/banks';
import { TILES_PER_SECOND } from '../travel/travel';
import { heldOf, levelOf, questOf, type PlayerState, type WorldPoint } from '../player/playerState';
import { SHOP_TOWN, accessSuffix, shopAccess, shopKey, spawnAccess, type AccessState } from '../market/shopAccess';
import { nameKey } from '../items/itemKey';
import { fundingMethodsJson, reclaimsJson, recipesJson, stepsJson } from '../../data';
import { purchaseCost, type PurchaseFee } from '../items/purchaseCost';
import { SAVE_GP } from '../market/shopConstants';

export type SourceKind = 'bag' | 'bank' | 'free' | 'shop' | 'ge' | 'drop' | 'make';

/** A made item (recipes.json); its ingredients are planned as their own lines (prepPlan). */
export interface Recipe {
  makeAt: string;
  note?: string;
  manualSeconds: number;
  /** Items one make gives (5 Ecto-tokens a worship); 1 when absent. */
  yield?: number;
  from: { nameEn: string; count: number; how: string; npc?: string }[];
}
export const RECIPES = (recipesJson as { recipes: Record<string, Recipe> }).recipes;
/** Items an item-only money method yields (fundingMethods.json supplyOnly: the abyssal walkers' large pouch), which no drop table names. */
const SUPPLY_ONLY = (fundingMethodsJson as unknown as { methods: { supplyOnly?: boolean; title: string; outputs: { item: { name: string } }[] }[] }).methods
  .filter((m) => m.supplyOnly).flatMap((m) => m.outputs.map((o) => ({ name: o.item.name, title: m.title })));

export interface SourceOption {
  kind: SourceKind;
  label: string;
  /** The price per piece; for a free one and an "already have" one it is 0; unknown means undefined. */
  price?: number;
  fee?: PurchaseFee;
  /** Tiles from the player; undefined means the position is unknown. */
  distance?: number;
  point?: WorldPoint & { label: string };
  /** Who sells there: the game outlines them. */
  sellers?: string[];
  note?: string;
  /** A shop: whether the player may walk in (shopAccess.ts). Only an open shop is ever the primary source. */
  access?: AccessState;
  /** A free quest giver is not an unconditional spawn. Rich started-state evidence is checked by the planner. */
  questAccess?: { quest: string; state: 'started' | 'completed' };
  /** An NPC who gives the item for free (FREE_GIVERS): first after what the player already has, whatever the distance. */
  giver?: boolean;
  /** A made item: seconds of one make and the items it gives. */
  make?: { seconds: number; yield: number };
}

export interface SourcePlan {
  /** Already enough: nothing to look for. */
  satisfied: boolean;
  primary: SourceOption | null;
  /** No more than two spare ones. */
  alternatives: SourceOption[];
  /** All the options, including the hidden ones. */
  total: number;
}

/** A free one farther than this counts as "not nearby". */
export const FREE_NEAR = 150;




export interface SourceInput {
  name: string;
  need: number;
  /** need is already the shortage after ownership was allocated. */
  shortage?: boolean;
  /** An item card from the database (shops, spawns, drops, the exchange price). */
  detail?: WikiItemDetail;
  /** The exchange price, if fresher than the one in the card. */
  gePrice?: number | null;
  manualKey?: string;
  /** The Al Kharid toll gate is free. */
  freeToll?: boolean;
  /** Coins a minute of the player's time is worth (lootValue.coinsPerMinute): a saving is weighed against the longer walk. */
  coinRate?: number | null;
  /** Only these kinds of source are considered (a teleport's runes are bought, not picked up one by one at a spawn). Absent: all of them. */
  kinds?: readonly SourceKind[];
  /** The game's quest points, for the guild shops; absent or null: not known, and such a shop is only "if …". */
  qp?: number | null;
}

/**
 * Items an NPC hands out for free, from the route step that already sends the player to that NPC (its place is the step's, never a second copy):
 * Duke Horacio gives the Anti-dragon shield during Dragon Slayer I and after it (OSRS Wiki, "Duke Horacio", "Anti-dragon shield"). Lumbridge is also
 * where the free Home Teleport lands, so the giver comes before any shop or the exchange however far the player is.
 */
export const FREE_GIVERS: Record<string, { npc: string; note: string; questAccess?: SourceOption['questAccess'] }> = {
  'anti-dragon shield': { npc: 'Duke Horacio', note: 'during or after Dragon Slayer I; Home Teleport takes you to Lumbridge', questAccess: { quest: 'Dragon Slayer I', state: 'started' } },
};

/** Untradeable items taken for free from an object at a place (OSRS Wiki). Otto Godblessed lets you take a Barbarian rod
 * from under the bed in his cabin once you ask about barbarian fishing, and the bed gives another if it is lost. */
const FREE_SEARCHES: Record<string, { place: string; note: string }> = {
  'barbarian rod': { place: "Otto's Grotto", note: "ask Otto Godblessed about barbarian fishing, then search the bed in his cabin" },
};

/** The route step that visits an NPC: the first whose own NPC it is. */
export const giverStepOf = (npc: string) =>
  (stepsJson as { id: string; npc?: { nameEn?: string }; mapLocation?: WorldPoint & { label: string } }[]).find((x) => x.npc?.nameEn === npc && x.mapLocation);

function freeGiver(name: string, here: WorldPoint | undefined): SourceOption | null {
  const g = FREE_GIVERS[nameKey(name)];
  const step = g && giverStepOf(g.npc);
  if (!g || !step?.mapLocation) return null;
  const p = step.mapLocation;
  return {
    kind: 'free', label: `Free: ${p.label}`, price: 0, note: g.note, giver: true, ...(g.questAccess ? { questAccess: g.questAccess } : {}),
    point: { x: p.x, y: p.y, plane: p.plane, label: p.label }, ...(here ? { distance: dist(p, here) } : {}),
  };
}

/**
 * Quest items the player lost and gets again from a person or place (reclaims.json), once the quest is far enough.
 * Before, the plan sent them to the exchange, which does not sell quest items.
 */
interface Reclaim { item: string; from: string; x?: number; y?: number; plane?: number; quest: string; state: string; coins?: number; seconds?: number; note?: string; url: string }
function reclaims(name: string, here: WorldPoint | undefined, s: PlayerState): SourceOption[] {
  return (reclaimsJson.items as Reclaim[]).filter((r) => nameKey(r.item) === nameKey(name)).flatMap((r): SourceOption[] => {
    const done = questOf(s, r.quest) === 'DONE', note = r.note ? { note: r.note } : {};
    // Made again on a trip without a known time: the instruction only.
    if (r.x === undefined) return done ? [{ kind: 'drop', label: r.from, ...note }] : [];
    const point = { x: r.x, y: r.y!, plane: r.plane!, label: r.from }, at = { point, ...(here ? { distance: dist(point, here) } : {}), ...note };
    if (r.seconds) return done ? [{ kind: 'make', label: r.from, price: 0, make: { seconds: r.seconds, yield: 1 }, ...at }] : [];
    if (r.coins) return done ? [{ kind: 'shop', label: r.from, price: r.coins, access: 'open', ...at }] : [];
    return [{ kind: 'free', label: `Free: ${r.from}`, price: 0, giver: true, questAccess: { quest: r.quest, state: r.state as 'started' | 'completed' }, ...at }];
  });
}

export function planSources(input: SourceInput, s: PlayerState): SourcePlan {
  const here = s.position.known ? s.position.value : undefined;
  const held = heldOf(s, input.name, input.manualKey);
  const have = (held.bag ?? 0) + held.noted;
  const out: SourceOption[] = [];
  if (!input.shortage && have >= input.need) {
    return { satisfied: true, primary: { kind: 'bag', label: `In the bag: ${have}`, price: 0 }, alternatives: [], total: 1 };
  }
  if (!input.shortage && (held.bank ?? 0) > 0 && have + (held.bank ?? 0) >= input.need) {
    const b = here ? nearestBank(here, bankAccess(s)) : null;
    out.push({
      kind: 'bank', label: `In the bank: ${held.bank}`, price: 0,
      ...(b ? { point: { x: b.x, y: b.y, plane: b.plane, label: b.label }, distance: here ? dist(b, here) : undefined } : {}),
    });
  }
  const d = input.detail;
  // null explicitly means that the current market has no usable quote: never revive the baked card price.
  const ge = input.gePrice === null ? undefined : input.gePrice ?? d?.gePrice?.buyPrice;
  const geAt = matchStrict('Grand Exchange');
  const geOption: SourceOption | null = d?.gePrice || typeof input.gePrice === 'number'
    ? {
      kind: 'ge', label: 'Grand Exchange', ...(ge !== undefined ? { price: ge } : {}),
      ...(geAt ? { point: { x: geAt.x, y: geAt.y, plane: geAt.plane, label: geAt.label }, distance: here ? dist(geAt, here) : undefined } : {}),
      note: 'the deal may take time',
    }
    : null;
  // Who may walk in: a guild's door, a quest, a members area, the Wilderness (shopAccess.ts). The Al Kharid toll is free once the game counts Prince Ali Rescue.
  const quests = s.quests;
  const freeToll = input.freeToll || (quests.known && quests.value.some((q) => nameKey(q) === 'prince ali rescue'));
  const ctx = { mode: s.mode, quests, qp: input.qp ?? null, level: (skill: string) => levelOf(s, skill) ?? null };
  for (const spawn of d?.freeSpawns ?? []) {
    // A free item is free only where the player may stand: the Crafting Guild's hammer needs Crafting 40, Crandor's planks Dragon Slayer I.
    const access = spawnAccess(spawn, ctx);
    if (access.state === 'blocked') continue;
    const p = spawnPlace(d?.nameEn ?? input.name, spawn);
    out.push({
      kind: 'free', label: `Free: ${spawn.replace(' (members only)', '')}${accessSuffix(access)}`, price: 0, access: access.state,
      ...(p ? { point: { x: p.x, y: p.y, plane: p.plane, label: p.label }, distance: here ? dist(p, here) : undefined } : {}),
    });
  }
  const giver = freeGiver(input.name, here);
  if (giver) out.push(giver);
  const search = FREE_SEARCHES[nameKey(input.name)], sp = search ? matchStrict(search.place) : null;
  if (search && sp) out.push({ kind: 'free', label: `Free: ${search.note}`, price: 0, point: { x: sp.x, y: sp.y, plane: sp.plane, label: sp.label }, ...(here ? { distance: dist(sp, here) } : {}) });
  const again = reclaims(input.name, here, s);
  out.push(...again.filter((o) => o.kind !== 'shop'));
  const shops: SourceOption[] = again.filter((o) => o.kind === 'shop');
  for (const b of d?.buyLocations ?? []) {
    if (b.members && s.mode === 'f2p') continue;
    if (typeof b.stock === 'number' && b.stock === 0) continue;
    const town = b.location.trim() || SHOP_TOWN[shopKey(b.shopName)] || '';
    const access = shopAccess(b.shopName, town, ctx);
    if (access.state === 'blocked') continue;
    // The shop's own tile when the place dictionary has it; the town it stands in otherwise.
    const p = shopPlace(b.shopName, town);
    const toll = town === 'Al Kharid' && !freeToll ? 10 : 0;
    // Some shops in the item data have no town: the name alone, not "Silk trader — ".
    const name = b.shopName.replace(/\.$/, '');
    const notes = [toll ? `gate toll ${toll} gp` : '', access.fare ? access.note ?? '' : '', access.state !== 'open' ? access.note ?? '' : ''].filter(Boolean);
    shops.push({
      kind: 'shop', label: `${town ? `${name} — ${town}` : name}${accessSuffix(access)}`, price: b.price, access: access.state,
      ...(toll ? { fee: { key: 'al-kharid-toll', coins: toll, label: 'gate toll allowance' } }
        : access.fare ? { fee: { key: 'karamja-boat', coins: access.fare, label: 'standard Karamja boat fare allowance' } } : {}),
      ...(p ? { point: { x: p.x, y: p.y, plane: p.plane, label: p.label }, distance: here ? dist(p, here) : undefined } : {}), ...(p?.sellers ? { sellers: p.sellers } : {}),
      ...(notes.length ? { note: notes.join('; ') } : {}),
    });
  }
  // The nearest open shop; among equal ones — the cheaper. A shop the player may not be able to enter comes after the exchange, never first.
  shops.sort((a, b) => Number(a.access !== 'open') - Number(b.access !== 'open') || (a.distance ?? Infinity) - (b.distance ?? Infinity) || (a.price ?? 0) - (b.price ?? 0));
  const shop = shops[0];
  const quantity = Math.max(1, input.need);
  const gap = shop && ge !== undefined ? (purchaseCost(shop, quantity) ?? Infinity) - ge * quantity : 0;
  const nearer = shop?.distance !== undefined && geOption?.distance !== undefined && shop.distance < geOption.distance;
  // The dearer one that is nearer wins unless the price gap is worth more than the extra walk.
  const extraMinutes = shop?.distance === undefined || geOption?.distance === undefined ? 0 : Math.abs(shop.distance - geOption.distance) / TILES_PER_SECOND / 60;
  const shopFirst = shop && shop.access === 'open' && (ge === undefined || (Math.abs(gap) < Math.max(SAVE_GP, extraMinutes * (input.coinRate ?? 0)) ? nearer : gap < 0));
  if (shop && shopFirst) out.push(shop);
  if (geOption) out.push(geOption);
  if (shop && !shopFirst) out.push(shop);
  for (const sh of shops.slice(1, 2)) out.push(sh);
  if (d?.dropSources?.length) {
    const top = d.dropSources[0];
    // The wiki names some drop tables with an anchor ("Scurrius#non-MVP"): the monster is the part before it.
    out.push({ kind: 'drop', label: `Dropped by ${top.monster.replace(/#.*/, '')}`, note: top.rate });
  } else out.push(...SUPPLY_ONLY.filter((o) => o.name === input.name).map((o): SourceOption => ({ kind: 'drop', label: o.title })));
  // Made last of all: its ingredients are their own lines (prepPlan), its time is the recipe's.
  const recipe = RECIPES[input.name];
  if (recipe) {
    const p = matchStrict(recipe.makeAt);
    out.push({ kind: 'make', label: `Make at ${recipe.makeAt}: ${recipe.from.map((f) => `${f.count} ${f.nameEn}`).join(' + ')}`, price: 0,
      make: { seconds: recipe.manualSeconds, yield: recipe.yield ?? 1 },
      ...(p ? { point: { x: p.x, y: p.y, plane: p.plane, label: p.label }, distance: here ? dist(p, here) : undefined } : {}) });
  }
  // An unlocated acquisition is a reference, not a nearby free trip. Prefer a usable placed source before it.
  // Already owned stock stays first even when the current position/bank destination is unread.
  // "Free nearby" is no farther than FREE_NEAR tiles; farther, the free one goes on a par with the shop and the exchange. A spawn gives one
  // piece per visit: for more, its respawn waits are unmeasured time, and a purchase (known time) goes first.
  const rank = (o: SourceOption): number =>
    o.kind === 'bag' || o.kind === 'bank' ? 0
      // A gift whose quest is still ahead comes after what works now (Zooknock's amulet before Monkey Madness II).
      : o.questAccess?.state === 'completed' && questOf(s, o.questAccess.quest) !== 'DONE' ? 3.6
      : o.access !== undefined && o.access !== 'open' ? 2.6
      // A drop has no known time, a made item has one.
      : o.kind === 'make' ? 3 : o.kind === 'drop' ? 3.5 : !o.point ? 2.75
        : o.kind === 'free' ? (o.giver || (input.need <= 1 && (o.distance === undefined || o.distance <= FREE_NEAR)) ? 1 : 2.5) : 2;
  const ordered = out
    .filter((o) => !input.kinds || input.kinds.includes(o.kind))
    .map((o, i) => ({ o, i }))
    // Of several spawns the nearest: the item page lists them by name.
    .sort((a, b) => rank(a.o) - rank(b.o) || (a.o.kind === 'free' && b.o.kind === 'free' ? (a.o.distance ?? 0) - (b.o.distance ?? 0) : 0) || a.i - b.i)
    .map((x) => x.o);
  // The primary source is always one the player can use: a shop that needs an unconfirmed unlock (or that this app has not checked) is only ever an
  // alternative, labelled with its condition.
  const primary = ordered.find((o) => o.access === undefined || o.access === 'open') ?? null;
  return { satisfied: false, primary, alternatives: ordered.filter((o) => o !== primary).slice(0, 2), total: ordered.length };
}
