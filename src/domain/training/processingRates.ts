// The processing engine (2.79): one rate model for every skill that turns materials into a product at a station — Smithing at an anvil, Crafting at a
// furnace or by a bank, Cooking at a fire. A recipe is the wiki's own (data/processing.json, built by scripts/data/build-processing.ts): level, XP, ticks at the
// Make-X pace, tools, materials, output, success chance. The rate is the actions a bag allows between bank trips, each at the recipe's ticks, plus the
// trip to the bank (the wiki's distance from a furnace or anvil; the walk from a fire), times the chance it succeeds. Materials are a cost at their
// price, the product a gain at its sale value after tax; a recipe, station or account rule added to the data reaches every method that lists it.

import { processingJson } from '../../data';
import { bankTrip, tripMinutes } from '../travel/bankTrip';
import { skillChance } from '../player/skillChance';
import { coinsPerMinute, coinTimeShare, dropValue, losing } from '../market/lootValue';
import { coinsOf, heldExact, heldOf, levelOf, type PlayerState } from '../player/playerState';
import { itemRequirement } from '../player/requirements';
import { requirementCost } from '../market/needPrice';
import { isRestrictedItem } from '../market/tradeRestriction';
import { supplyPrice } from '../market/itemPrice';
import { marketView, type PriceView } from '../market/quotes';
import { matchStrict } from '../travel/locations';
import { canWear, gearPieceByName } from '../combat/gearAdvisor';
import { ownMelee } from '../combat/combatRates';
import type { Market, ModelRate, RateSpot } from './methodRates';
import type { TrainingMethod, MethodNeed } from './trainingRouter';
import type { Point } from '../travel/travel';

type Facility = 'furnace' | 'anvil' | 'fire' | 'altar';
interface Station { objectNames?: string[]; kind: Facility; label: string; place: Point & { label: string }; bankTiles?: number; walk?: number; bank?: string; members: boolean; entry?: Point; portal?: Point;
  /** A fire the player lights by a bank (the Grand Exchange): one log and its lighting each trip, a tinderbox in the bag. */
  lit?: boolean }
import { actionsForQuantity, quantityForActions, type Consumption } from '../items/consumption';

/** The method named by what the player does: grimy herbs are cleaned, uncut gems cut and jewellery enchanted; the rest is cooked or made. */
function actionName(r: Recipe): string {
  const from = r.inputs[0].name, to = r.output!.name;
  if (to === 'Coins') return `Alch ${from}`;
  if (r.skill === 'magic') return `Enchant ${from}`;
  if (r.skill === 'cooking') return `${r.facility === 'fire' ? 'Cook' : 'Make'} ${to.replace(/^Cooked\s+/, '')}`;
  return `${from.startsWith('Grimy ') ? 'Clean' : from.startsWith('Uncut ') ? 'Cut' : 'Make'} ${to}`;
}

/** The Magic level of the 7 jewellery enchantments. */
const ENCHANT = [7, 27, 49, 57, 68, 87, 93];

/** What the player clicks for the recipe: the product in its window, and before it the spell. The two enchantment spells open a list of their own. */
function clicksOf(r: Recipe): string[] {
  const made = r.output ? [r.output.name] : [];
  if (r.skill !== 'magic') return made;
  if (r.id.startsWith('alch-')) return ['High Level Alchemy'];
  if (r.id.startsWith('superheat-')) return ['Superheat Item'];
  return r.output?.name.endsWith('(e)') ? [...made, 'Crossbow Bolt Enchantments'] : [`Lvl-${ENCHANT.indexOf(r.level) + 1} Enchant`, 'Jewellery Enchantments'];
}

interface Recipe {
  id: string; skill: string; level: number; xp: number; ticks: number; facility: Facility | null; tools: string[];
  /** output: null - nothing kept (logs burnt). retry: a failed attempt keeps the material and costs only its time (lighting a log). */
  inputs: (Consumption & { name: string; stacks: boolean; staff?: string; anyOf?: string[] })[]; output: { name: string; qty: number } | null; retry?: boolean;
  /** The wiki guide's pace with its bank trips included (a house-party altar), used instead of ticks, and the coins paid per action. */
  perHour?: number;
  fee?: number;
  /** The skilling success formula's low and high (cooking: the food is not burnt), or a flat chance (an iron bar); neither - always. */
  success?: { low: number; high: number }; chance?: number; members?: boolean;
  /** Plan-specific batch size and one shared wait after the batch, not a delay on every input. */
  batchSize?: number; batchWaitTicks?: number;
  requires?: { skill: string; level: number }[];
  source?: string;
  wholeBatch?: boolean; multiplierEvery?: number; access?: { carried: string; equipped: string }; station?: string;
  /** Cooked on a range only, never a fire (Plain pizza). */
  range?: boolean;
  /** Each action raises this foe, which the player then kills (an ensouled head), at most this many an hour (the wiki guide). */
  foe?: string;
  mostPerHour?: number;
}
/** The processing registry: data/processing.json in the app; a test may pass its own (synthetic content never enters the app's data). */
export interface ProcessingRegistry { stations: Station[]; recipes: Recipe[]; methods: Record<string, string[]> }

export const PROCESSING = processingJson as unknown as ProcessingRegistry;

const TICK = 0.6;
const BAG = 28;
/** The margin at the slow end: misclicks, a dialogue to confirm, attention elsewhere. */
const MARGIN = 0.1;
/**
 * Seconds at the bank on a processing trip (deposit the products, withdraw the next materials), fast and slow. Calibrated against the wiki's own
 * guide rates, which the tests hold the model to: steel platebodies at the Varrock West anvil "150,000 Smithing XP per hour constantly running", gold
 * rings at the Edgeville furnace 1,350 an hour (Free-to-play Smithing / Crafting training). A fighter's visit (food, loot) is longer: bankTrip.ts.
 */
const BANK_VISIT: [number, number] = [3, 15];

/** Where the recipe is made and the minutes of one bank trip from there: a station of its kind, or (no facility) by the bank itself. */
function placesFor(r: Recipe, state: PlayerState, reg: ProcessingRegistry): { spot: RateSpot | null; trip: [number, number]; lit?: boolean }[] {
  if (!r.facility) return [{ spot: null, trip: tripMinutes(0, 0, BANK_VISIT) }];
  return reg.stations.filter((s) => s.kind === r.facility && (!r.station || r.station === s.label) && (!r.range || !!s.objectNames?.includes('Range')) && !(s.members && state.mode !== 'members')
    // An own fire only for a player who holds a tinderbox: the plan never buys one just to skip a walk, and owned food stays first.
    && !(s.lit && !((heldOf(state, 'Tinderbox').total ?? 0) > 0))).flatMap((s) => {
    const walk = s.bankTiles !== undefined ? { minutes: tripMinutes(s.bankTiles, 0, BANK_VISIT), bank: undefined } : s.bank ? bankTrip({ place: s.place, bank: s.bank, ...(s.walk !== undefined ? { walk: s.walk } : {}),
      ...(s.entry && s.portal ? { waypoints: [s.entry, s.portal, s.place] } : {}) }, BANK_VISIT) : null;
    if (!walk) return [];
    return [{ spot: { label: s.label, place: s.place, ...(s.objectNames?.length ? { objectNames: [...s.objectNames] } : {}), how: 'bank' as const, ...(walk.bank ? { bank: walk.bank.label } : {}),
      ...(s.entry ? { waypoints: [s.entry, s.place] } : {}) }, trip: walk.minutes, ...(s.lit ? { lit: true } : {}) }];
  });
}

/** Confirmed executable batches first, uncertain kits next, proven unfundable kits last. */
interface Option { rate: ModelRate; score: number; fundingRank: 0 | 1 | 2 }

/** Known coins can prove a purchase is affordable without pretending an unread balance is zero. */
function batchFunding(needs: readonly MethodNeed[], state: PlayerState, prices?: Market['prices'], products = 0): Option['fundingRank'] {
  const cost = requirementCost(needs.flatMap(n => n.type === 'item' ? [itemRequirement(n)] : []), state, prices);
  const cash = coinsOf(state);
  const minimum = (cash.bag ?? 0) + (cash.bank ?? 0) + products;
  if (cost !== null && cost <= minimum) return 0;
  return cost !== null && cash.total !== null ? 2 : 1;
}

/** An authored mixture is valid only when every variant has identical XP, timing and access mechanics. */
function mixableRecipe(r: Recipe, method: TrainingMethod, ids: readonly string[], reg: ProcessingRegistry): Recipe | null {
  if (r.inputs.length !== 1 || r.inputs[0].anyOf?.length) return null;
  const need = method.needs?.find(n => n.type === 'item' && n.anyOf?.length && [n.name, ...n.anyOf].includes(r.inputs[0].name));
  if (need?.type !== 'item' || !need.anyOf?.length) return null;
  const shape = (q: Recipe) => JSON.stringify([
    q.skill, q.level, q.xp, q.ticks, q.facility, q.tools,
    q.success ? [q.success.low, q.success.high] : null, q.chance ?? 1, q.retry ?? false, q.members ?? false,
    q.batchSize, q.batchWaitTicks, q.requires, q.wholeBatch, q.multiplierEvery, q.access, q.station,
    q.inputs.map(i => [i.qty, i.stacks, i.staff, i.initialReserve]), q.output?.qty ?? 0, q.perHour ?? 0, q.fee ?? 0,
  ]);
  const expected = shape(r);
  const names = [...new Set([need.name, ...need.anyOf])];
  if (!names.every(name => reg.recipes.some(q => ids.includes(q.id) && q.inputs.length === 1 && q.inputs[0].name === name && shape(q) === expected))) return null;
  return { ...r, inputs: [{ ...r.inputs[0], name: need.name, anyOf: names.filter(n => n !== need.name) }] };
}

function recipeBag(r: Recipe, state: PlayerState, market: Market, method?: TrainingMethod, lit = false) {
  const staves = r.inputs.filter((i) => {
    if (!i.staff) return false;
    const staff = gearPieceByName(i.staff);
    if (!staff || staff.reqUnverified || (staff.members && state.mode !== 'members') || !canWear(staff, {
      attack: levelOf(state, 'attack') ?? 1, strength: levelOf(state, 'strength') ?? 1, defence: levelOf(state, 'defence') ?? 1,
      magic: levelOf(state, 'magic'), ranged: levelOf(state, 'ranged'),
    }, state.quests.known ? new Set(state.quests.value) : undefined)) return false;
    // A held staff replaces its rune; without one, held runes are used first, and with neither one staff (under 1k gp) is planned
    // instead of buying thousands of runes.
    const held = heldOf(state, i.staff);
    return held.presence === 'PRESENT' || held.equipped > 0 || (heldOf(state, i.name).total ?? 0) <= 0;
  });
  // One hand holds one staff: the worn one, then a held one, then one to buy. The other rune is bought.
  const staffRank = (i: { staff?: string }) => { const held = heldOf(state, i.staff!); return held.equipped > 0 ? 0 : held.presence === 'PRESENT' ? 1 : 2; };
  const substituted = staves.sort((a, b) => staffRank(a) - staffRank(b)).slice(0, 1);
  const fight = r.foe ? ownMelee(r.foe, state, market.prices) : undefined;
  // shortcut: the food the melee model names, not the held kind; replace when foods share one healing need here.
  const meals = fight?.foodPerKill ? [{ name: fight.food!, qty: fight.foodPerKill, stacks: false }] : [];
  const inputs = [...r.inputs, ...meals].filter((i) => !substituted.includes(i)).map((i: Recipe['inputs'][number]) => {
    if (!i.anyOf?.length) return i;
    const names = [i.name, ...i.anyOf];
    const name = names.find((n) => (heldOf(state, n).total ?? 0) > 0)
      ?? names.map((n) => ({ name: n, price: supplyPrice(n, market.prices, state.mode) })).filter((n) => n.price !== null).sort((a, b) => a.price! - b.price!)[0]?.name ?? i.name;
    return { ...i, name, anyOf: names.filter((n) => n !== name) };
  });
  const tiara = r.access ? heldOf(state, r.access.equipped) : null;
  const wearsAccess = tiara !== null && (tiara.presence === 'PRESENT' || tiara.equipped > 0);
  const accessNeed: MethodNeed | null = r.access ? wearsAccess
    ? { type: 'item', name: r.access.equipped, count: 1, equip: true }
    : { type: 'item', name: r.access.carried, count: 1, anyOf: [r.access.equipped] } : null;
  // The bag: a slot for each tool and each stackable material, the rest for the materials one action uses.
  const perAction = inputs.filter((i) => !i.stacks).reduce((a, i) => a + i.qty, 0);
  const free = BAG - r.tools.length - (lit ? 2 : 0) - inputs.filter((i) => i.stacks).length - (r.access && !wearsAccess ? 1 : 0);
  const planned = inputs.flatMap((i) => {
    const n = method?.needs?.find((n) => n.type === 'item' && (n.name === i.name || n.anyOf?.includes(i.name) || i.anyOf?.includes(n.name)));
    return n?.type === 'item' && n.count !== undefined && n.count > 0 ? [actionsForQuantity(i, n.count)] : [];
  });
  const capacity = fight === null ? 0 : Math.min(r.batchSize ?? Infinity, ...planned, perAction > 0 ? Math.floor(free / perAction) : free);
  const needsAt = (actions: number): MethodNeed[] => [
    ...r.tools.map(name => ({ type: 'item' as const, name, count: 1 })),
    ...(lit ? [{ type: 'item' as const, name: 'Tinderbox', count: 1 }, { type: 'item' as const, name: 'Logs', count: 1 }] : []),
    ...(accessNeed ? [accessNeed] : []),
    ...substituted.map(i => ({ type: 'item' as const, name: i.staff!, count: 1, equip: true })),
    ...inputs.map(i => ({ type: 'item' as const, name: i.name, count: quantityForActions(i, actions), ...(i.anyOf?.length ? { anyOf: i.anyOf } : {}) })),
  ];
  let actions = capacity;
  if (method && capacity > 1) {
    const confirmed = (n: number) => batchFunding(needsAt(n), state, market.prices) === 0;
    if (!confirmed(capacity)) {
      // A kit short at one action is short at every size, so the search starts there.
      let lo = confirmed(1) ? 1 : 0;
      let hi = lo ? capacity - 1 : 0;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (confirmed(mid)) lo = mid; else hi = mid - 1;
      }
      // No proven smaller batch: retain the original requirement and its missing/unknown state.
      if (lo > 0) actions = lo;
    }
  }
  return { actions, capacity, inputs, needs: needsAt(actions), capped: actions < capacity, fightSeconds: fight?.fightSeconds ?? 0 };
}

/** Seconds to light one log for an own fire: 4 ticks an attempt at the normal log's Firemaking chance (data/processing.json fm-logs). */
function lightSeconds(state: PlayerState): number {
  const logs = PROCESSING.recipes.find((x) => x.id === 'fm-logs');
  const chance = logs?.success ? skillChance(logs.success.low, logs.success.high, levelOf(state, 'firemaking') ?? 1) : 1;
  return (logs?.ticks ?? 4) * TICK / Math.max(chance, 0.05);
}

function option(r: Recipe, at: { spot: RateSpot | null; trip: [number, number]; lit?: boolean }, level: number, state: PlayerState, market: Market, coinRate: number | null, products: number, bagOf: (r: Recipe, lit?: boolean) => ReturnType<typeof recipeBag>): Option | null {
  const { actions, capacity, inputs, needs, capped, fightSeconds } = bagOf(r, at.lit);
  if (actions <= 0) return null;
  const chance = r.success ? skillChance(r.success.low, r.success.high, level) : r.chance ?? 1;
  // A retried action (a log that did not light) is tried again: the failures cost time, and every action ends in a success.
  const tries = r.retry ? 1 / chance : 1;
  const success = r.retry ? 1 : chance;
  const seconds = (i: 0 | 1, n: number) => fightSeconds + r.ticks * TICK * tries / (r.wholeBatch ? n : 1) + (at.trip[i] * 60 + (at.lit ? lightSeconds(state) : 0) + (r.batchWaitTicks ?? 0) * TICK) / n;
  // Materials at the price to replace them; a material the player already holds costs what selling it would bring, so 62 rubies
  // in the bank are not priced as rubies to buy and the pick does not send the player to buy sapphires instead.
  // shortcut: held stock is priced at its sale value for the whole rate, even past the held quantity; re-picked when it runs out.
  // The product at its sale value after tax, a failed one (burnt) at none.
  const outputQty = (r.output?.qty ?? 0) * (r.multiplierEvery ? 1 + Math.floor(level / r.multiplierEvery) : 1);
  // Recipes are compared at market prices; the planning margin (buy high, sell low) stays in the shown costs and the funding check,
  // or every expensive recipe loses to the cheapest one (sapphire necklaces from Crafting 22 to 99).
  const priced = (prices: PriceView | null | undefined, done: number, refill = false) => {
    const each = inputs.reduce<number | null>((a, i) => {
      const held = !refill && (heldOf(state, i.name).total ?? 0) > 0 ? prices?.sell(i.name)?.price : undefined;
      const p = held ?? supplyPrice(i.name, prices, state.mode);
      return a === null || p === null ? null : a + p * i.qty;
    }, r.fee ?? 0);
    const sale = r.output ? dropValue(r.output.name, prices, market.restriction) : 0;
    // A product the trade rules keep from being sold is worth nothing to sell; one with no price is unknown, and then so are the coins.
    const value = sale ?? (market.restriction === 'RESTRICTED' && isRestrictedItem(r.output!.name) ? 0 : null);
    // An own fire burns one log a trip.
    const logPrice = at.lit ? supplyPrice('Logs', prices, state.mode) : 0;
    const costPerHour = each === null || value === null || logPrice === null ? null : each * done + logPrice * done / actions;
    // The product's value is shown only with its materials' cost: a gain without the cost would read as profit.
    const lootPerHour = costPerHour === null || !r.output ? 0 : value! * outputQty * success * done;
    return { costPerHour, lootPerHour };
  };
  const view = market.prices && marketView(market.prices);
  // A first batch cut to the coins at hand buys a larger next one when it earns: Magic 75 to 80 with 723 gp was timed at one
  // bracelet a trip, 12 h, though it earns 4.6M gp on the way.
  const each = capped ? priced(view, 1, true) : null, grows = each?.costPerHour ? each.lootPerHour / each.costPerHour : 1;
  const firstHour = (i: 0 | 1): number => {
    let made = 0, time = 0;
    for (let n = actions; time < 3600; n = Math.min(capacity, n * grows)) { made += Math.floor(n); time += Math.floor(n) * seconds(i, Math.floor(n)); }
    return made * 3600 / time;
  };
  const perHour = (i: 0 | 1) => r.perHour ?? Math.min(r.mostPerHour ?? Infinity, grows > 1 ? firstHour(i) : 3600 / seconds(i, actions));
  const xph: [number, number] = [(r.xp * success * perHour(1)) / (1 + MARGIN), r.xp * success * perHour(0)];
  const done = (perHour(0) + perHour(1)) / 2;
  const { costPerHour, lootPerHour } = priced(market.prices, done);
  const atMarket = priced(view, done);
  const refill = inputs.some((i) => (heldOf(state, i.name).total ?? 0) > 0) ? priced(view, done, true) : atMarket;
  const rate: ModelRate = {
    xph, costPerHour, basis: r.output?.name ?? r.inputs[0].name, xpPerAction: r.xp * success, exactNeeds: true, batchActions: actions,
    needs, consumables: inputs.map(({ name, qty, initialReserve, anyOf }) => ({ name, qty, ...(initialReserve !== undefined ? { initialReserve } : {}), ...(anyOf?.length ? { anyOf: [...anyOf] } : {}) })),
    ...(costPerHour !== null ? { costName: inputs.map((i) => i.name.toLowerCase()).join(', ') } : {}),
    ...(lootPerHour > 0 && r.output ? { lootPerHour, loot: r.output.name } : {}),
    ...(atMarket.costPerHour !== null ? { marketNetPerHour: atMarket.lootPerHour - atMarket.costPerHour } : {}),
    ...(refill !== atMarket && refill.costPerHour !== null ? { refillNetPerHour: refill.lootPerHour - refill.costPerHour } : {}),
    ...(at.spot ? { spot: at.spot } : {}),
    ...(capped ? { walletCapped: true as const } : {}),
    ...((capped || r.wholeBatch) ? { warning: [
      ...(capped ? [`First batch: ${actions} actions. ${grows > 1 ? 'The pace counts the larger batches that its profit buys.' : 'Recheck supplies before refilling; replenishment is not assumed.'}`] : []),
      ...(r.wholeBatch ? ['Walking and banking estimate; no teleports or essence pouches.'] : []),
    ].join(' ') } : {}),
  };
  // Time per XP less what the coins are worth in time (lootValue): a loss counts in full, a gain at most half; unknown coins are left out.
  const saved = atMarket.costPerHour === null ? 0 : coinTimeShare(atMarket.lootPerHour - atMarket.costPerHour, coinRate);
  // What the method made and still holds sells for its next batch (heldProducts), so 260 diamond necklaces fund diamonds.
  const fundingRank = batchFunding(needs, state, market.prices, products);
  return { rate, score: (1 - saved) / ((xph[0] + xph[1]) / 2), fundingRank };
}

/**
 * The rate of a processing method for this player: the best of its recipes the level allows, at the best station of each, or null — not a processing
 * method, the level is not known, or no recipe is open at it.
 */
export function processRate(m: TrainingMethod, skill: string, state: PlayerState, market: Market = {}, reg: ProcessingRegistry = PROCESSING): ModelRate | null {
  const ids = reg.methods[m.id];
  if (!ids || m.kind !== 'method' || !m.skills.includes(skill) || (m.members && state.mode !== 'members')) return null;
  const level = levelOf(state, skill);
  if (level === undefined) return null;
  const coinRate = coinsPerMinute(market.prices, state.mode);
  const home = m.place ? matchStrict(m.place) : null;
  // The method's held products are the same for every recipe and station, so they are valued once.
  const products = heldProducts(m.id, state, market.prices, market.restriction).reduce((sum, p) => sum + p.value, 0);
  // A recipe's bag is the same at every station; only lighting an own fire changes it.
  const bags = new Map<Recipe, Map<boolean, ReturnType<typeof recipeBag>>>();
  const bagOf = (r: Recipe, lit = false) => {
    let byLit = bags.get(r);
    if (!byLit) bags.set(r, byLit = new Map());
    let bag = byLit.get(lit);
    if (!bag) byLit.set(lit, bag = recipeBag(r, state, market, m, lit));
    return bag;
  };
  let best: Option | null = null;
  for (const id of ids) {
    const r = reg.recipes.find((x) => x.id === id);
    if (!r || r.skill !== skill || level < r.level || (r.members && state.mode !== 'members')) continue;
    if (r.requires?.some((q) => (levelOf(state, q.skill) ?? 0) < q.level)) continue;
    const mixed = mixableRecipe(r, m, ids, reg);
    for (const at of placesFor(r, state, reg)) {
      const o = option(mixed ?? r, at, level, state, market, coinRate, products, bagOf);
      if (!o) continue;
      const made = (mixed ? ids.map((x) => reg.recipes.find((y) => y.id === x)) : [r]).flatMap((x) => (x ? clicksOf(x) : []));
      if (made.length) o.rate.makes = [...new Set(made)].join('|');
      if (mixed) {
        // The XP mechanics match, but a mixture must not inherit one product's sale value or input price.
        o.rate.methodName = m.name;
        o.rate.basis = m.name;
        // A buyer holding none of the alternatives buys the cheapest: priced as that recipe, so money still ranks it. Owned stock
        // of a mixture stays unpriced.
        const chosen = o.rate.needs?.find((n) => n.type === 'item' && n.anyOf?.length);
        const names = chosen && 'name' in chosen ? [chosen.name, ...(chosen.anyOf ?? [])] : [];
        const holdsAny = names.some((n) => (heldOf(state, n).total ?? 0) > 0);
        const own = chosen && 'name' in chosen && !holdsAny ? ids.map((x) => reg.recipes.find((y) => y.id === x)).find((y) => y?.inputs.some((i) => i.name === chosen.name)) : undefined;
        const priced = own ? option(own, at, level, state, market, coinRate, products, bagOf) : null;
        o.rate.costPerHour = priced?.rate.costPerHour ?? null;
        delete o.rate.lootPerHour;
        delete o.rate.loot;
        delete o.rate.costName;
        if (priced && priced.rate.costPerHour !== null) {
          for (const k of ['lootPerHour', 'loot', 'costName'] as const) if (priced.rate[k] !== undefined) Object.assign(o.rate, { [k]: priced.rate[k] });
          o.score = priced.score;
        } else o.score = 1 / ((o.rate.xph[0] + o.rate.xph[1]) / 2);
      } else if (ids.length > 1 && r.output) o.rate.methodName = actionName(r);
      // A tie (within 2%) goes to the station nearer the method's own place, so the advice does not hop between equal stations.
      const far = (x: Option) => (home && x.rate.spot ? Math.max(Math.abs(x.rate.spot.place.x - home.x), Math.abs(x.rate.spot.place.y - home.y)) : 0);
      // Kit feasibility precedes XP; an uncertain wallet is neither zero cash nor confirmed buying power.
      const funding = best ? o.fundingRank - best.fundingRank : 0;
      const byRate = best !== null && (o.score < best.score * 0.98 || (o.score <= best.score * 1.02 && far(o) < far(best)));
      // Plus-or-zero (owner, 2026-11-23) holds between recipes too: one that loses coins yields to one that does not.
      const loses = (x: Option) => x.rate.marketNetPerHour !== undefined && losing(x.rate.marketNetPerHour, coinRate);
      // A batch cut to the coins at hand proves no small loss, but a gain at any size (losesTo).
      const proven = (x: Option) => !x.rate.walletCapped || loses(x) || (x.rate.marketNetPerHour ?? -1) >= 0;
      const loss = best && proven(o) && proven(best) ? Number(loses(o)) - Number(loses(best)) : 0;
      if (!best || funding < 0 || (!funding && (loss < 0 || (!loss && byRate)))) best = o;
    }
  }
  return best?.rate ?? null;
}

/** A station further than this from the place another engine names is not that place's station, tiles. */
const SAME_PLACE = 30;

/**
 * The pace of one product of the registry at the station of the place another engine names (the money methods: "Smelt steel bars" at the Edgeville
 * furnace), for this player's level, so the Money and Skills pages time the same work the same way. Seconds per unit at the station, without banking
 * (the caller has its own trips); a recipe made by a bank needs no station. null when no free recipe makes the product, the account may not use it, the
 * level is not known or too low, or no station of its kind is at the place.
 */
export function processPace(product: string, near: Point, state: PlayerState, reg: ProcessingRegistry = PROCESSING):
  { seconds: { fast: number; typical: number; slow: number }; recipe: string; station: string | null } | null {
  const r = reg.recipes.find((x) => x.output?.name.toLowerCase() === product.toLowerCase() && !(x.members && state.mode !== 'members'));
  if (!r) return null;
  const level = levelOf(state, r.skill);
  if (level === undefined || level < r.level) return null;
  if (r.requires?.some((q) => (levelOf(state, q.skill) ?? 0) < q.level)) return null;
  const station = r.facility
    ? reg.stations.filter((s) => s.kind === r.facility && (!r.station || r.station === s.label) && !(s.members && state.mode !== 'members') && !s.lit && s.place.plane === near.plane)
      .map((s) => ({ s, far: Math.max(Math.abs(s.place.x - near.x), Math.abs(s.place.y - near.y)) })).filter((x) => x.far <= SAME_PLACE)
      .sort((a, b) => a.far - b.far)[0]?.s ?? null
    : null;
  if (r.facility && !station) return null;
  const chance = r.success ? skillChance(r.success.low, r.success.high, level) : r.chance ?? 1;
  const { actions } = recipeBag(r, state, {});
  if (actions <= 0) return null;
  const outputQty = r.output!.qty * (r.multiplierEvery ? 1 + Math.floor(level / r.multiplierEvery) : 1);
  const fast = ((r.ticks / (r.wholeBatch ? actions : 1) + (r.batchWaitTicks ?? 0) / actions) * TICK) / (chance * outputQty);
  const slow = fast * (1 + MARGIN);
  return { seconds: { fast, typical: (fast + slow) / 2, slow }, recipe: r.output!.name, station: station?.label ?? null };
}

const productsOf = new Map<string, string[]>();
/**
 * A processing loop sells what it made to fund its next batch: its own products held (bag and bank) at their sale value after tax.
 * A product the same skill's recipes use (bronze bars for smithing) is the next material, not something to sell.
 */
export function heldProducts(methodId: string, state: PlayerState, prices: PriceView | null | undefined, restriction?: Market['restriction']): { name: string; count: number; value: number }[] {
  let names = productsOf.get(methodId);
  if (!names) {
    const recipes = (PROCESSING.methods[methodId] ?? []).flatMap((id) => PROCESSING.recipes.find((r) => r.id === id) ?? []);
    const skills = new Set(recipes.map((r) => r.skill));
    const materials = new Set(PROCESSING.recipes.filter((r) => skills.has(r.skill)).flatMap((r) => r.inputs.map((i) => i.name)));
    productsOf.set(methodId, names = [...new Set(recipes.flatMap((r) => r.output && !materials.has(r.output.name) ? [r.output.name] : []))]);
  }
  return names.flatMap((name) => {
    // By its own name: a held mithril axe also counts as a bronze axe, but does not sell as one.
    const count = heldExact(state, name).total ?? 0;
    const each = count > 0 ? dropValue(name, prices, restriction) : null;
    return each ? [{ name, count, value: each * count }] : [];
  });
}
